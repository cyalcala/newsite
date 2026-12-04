'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { isPublicEligible, isSafePublicHttpsUrl, isReviewOverdue } = require('../river/shared/eligibility.cjs');

const SCHEMA_FILES = [
  'catalog.snapshot.schema.json',
  'resource.schema.json',
  'sources.registry.schema.json',
  'kit.schema.json',
  'track.schema.json',
  'version.schema.json',
  'effort-modes.schema.json',
  'quick-wins.schema.json',
  'alternatives.schema.json',
  'ranking-config.schema.json'
];

const ISO_DATE_TIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|([+-])(\d{2}):(\d{2}))$/;

const PLACEHOLDER_TEXT_RE = /\b(?:TODO|TBD|FIXME|lorem\s+ipsum)\b/i;
const PLACEHOLDER_HOST_RE =
  /(?:^|[^a-z0-9.-])(?:[a-z0-9-]+\.)*example\.(?:com|org|net)(?=$|[^a-z0-9.-]|\.(?:$|[^a-z0-9-]))/i;

function isValidIsoDateTime(value) {
  const m = ISO_DATE_TIME_RE.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6]);

  if (month < 1 || month > 12) return false;
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInMonth = [31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (day < 1 || day > daysInMonth) return false;
  if (hour < 0 || hour > 23) return false;
  if (minute < 0 || minute > 59) return false;
  if (second < 0 || second > 59) return false;

  if (m[7]) {
    const tzHour = Number(m[8]);
    const tzMin = Number(m[9]);
    if (tzHour < 0 || tzHour > 23 || tzMin < 0 || tzMin > 59) return false;
  }

  return Number.isFinite(Date.parse(value));
}

function getJsonType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  return typeof value;
}

function matchesType(value, expectedType) {
  const actual = getJsonType(value);
  if (expectedType === 'number') return actual === 'number' || actual === 'integer';
  return actual === expectedType;
}

function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    return a.every((item, i) => deepEqual(item, b[i]));
  }
  if (typeof a === 'object') {
    const keysA = Object.keys(a).sort();
    const keysB = Object.keys(b).sort();
    if (keysA.length !== keysB.length) return false;
    return keysA.every((k, i) => k === keysB[i] && deepEqual(a[k], b[k]));
  }
  return false;
}

function resolveRef(ref, currentSchemaDir, schemaIndex) {
  if (typeof ref !== 'string') return null;
  if (schemaIndex.byId.has(ref)) return schemaIndex.byId.get(ref);
  if (ref.startsWith('./') || ref.startsWith('../')) {
    const resolved = path.basename(ref);
    if (schemaIndex.byFile.has(resolved)) return schemaIndex.byFile.get(resolved);
  }
  if (schemaIndex.byFile.has(ref)) return schemaIndex.byFile.get(ref);
  const abs = path.resolve(currentSchemaDir, ref);
  if (schemaIndex.byPath.has(abs)) return schemaIndex.byPath.get(abs);
  return null;
}

function validateAgainstSchema(value, schema, schemaIndex, loc = '$', currentSchemaDir = '') {
  const errors = [];
  if (!schema || typeof schema !== 'object') {
    errors.push(`${loc}: invalid schema node`);
    return errors;
  }

  if (schema.$ref) {
    const target = resolveRef(schema.$ref, currentSchemaDir, schemaIndex);
    if (!target) {
      errors.push(`${loc}: unresolved $ref ${schema.$ref}`);
      return errors;
    }
    return validateAgainstSchema(value, target.schema, schemaIndex, loc, target.dir);
  }

  if (Array.isArray(schema.oneOf)) {
    let matches = 0;
    const branchErrors = [];
    for (const branch of schema.oneOf) {
      const errs = validateAgainstSchema(value, branch, schemaIndex, loc, currentSchemaDir);
      if (errs.length === 0) matches += 1;
      else branchErrors.push(errs);
    }
    if (matches !== 1) {
      errors.push(`${loc}: expected value to match exactly 1 oneOf branch (matched ${matches})`);
    }
    return errors;
  }

  if (schema.type !== undefined) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
    const ok = allowed.some((t) => matchesType(value, t));
    if (!ok) {
      errors.push(`${loc}: expected type ${allowed.join('|')}, got ${getJsonType(value)}`);
      return errors;
    }
  }

  if (schema.const !== undefined && !deepEqual(value, schema.const)) {
    errors.push(`${loc}: expected const ${JSON.stringify(schema.const)}, got ${JSON.stringify(value)}`);
  }

  if (Array.isArray(schema.enum) && !schema.enum.some((e) => deepEqual(value, e))) {
    errors.push(`${loc}: value ${JSON.stringify(value)} not in enum [${schema.enum.join(', ')}]`);
  }

  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push(`${loc}: length ${value.length} < minLength ${schema.minLength}`);
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      errors.push(`${loc}: length ${value.length} > maxLength ${schema.maxLength}`);
    }
    if (schema.pattern !== undefined) {
      const re = new RegExp(schema.pattern);
      if (!re.test(value)) {
        errors.push(`${loc}: "${value}" does not match pattern ${schema.pattern}`);
      }
    }
    if (schema.format === 'date-time') {
      if (!isValidIsoDateTime(value)) {
        errors.push(`${loc}: "${value}" is not a valid ISO-8601 date-time`);
      }
    } else if (schema.format === 'uri') {
      try {
        new URL(value);
      } catch {
        errors.push(`${loc}: "${value}" is not a valid URI`);
      }
    }
  }

  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) {
      errors.push(`${loc}: ${value} < minimum ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      errors.push(`${loc}: ${value} > maximum ${schema.maximum}`);
    }
  }

  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push(`${loc}: array length ${value.length} < minItems ${schema.minItems}`);
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      errors.push(`${loc}: array length ${value.length} > maxItems ${schema.maxItems}`);
    }
    if (schema.uniqueItems) {
      for (let i = 0; i < value.length; i++) {
        for (let j = i + 1; j < value.length; j++) {
          if (deepEqual(value[i], value[j])) {
            errors.push(`${loc}[${j}]: duplicate item violates uniqueItems`);
            break;
          }
        }
      }
    }
    if (schema.items) {
      value.forEach((item, idx) => {
        errors.push(
          ...validateAgainstSchema(item, schema.items, schemaIndex, `${loc}[${idx}]`, currentSchemaDir)
        );
      });
    }
  }

  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const props = schema.properties || {};
    if (Array.isArray(schema.required)) {
      for (const key of schema.required) {
        if (!Object.prototype.hasOwnProperty.call(value, key)) {
          errors.push(`${loc}: missing required property "${key}"`);
        }
      }
    }
    for (const [key, propVal] of Object.entries(value)) {
      if (Object.prototype.hasOwnProperty.call(props, key)) {
        errors.push(
          ...validateAgainstSchema(propVal, props[key], schemaIndex, `${loc}.${key}`, currentSchemaDir)
        );
      } else if (schema.additionalProperties === false) {
        errors.push(`${loc}: unexpected additional property "${key}"`);
      } else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        errors.push(
          ...validateAgainstSchema(
            propVal,
            schema.additionalProperties,
            schemaIndex,
            `${loc}.${key}`,
            currentSchemaDir
          )
        );
      }
    }
  }

  return errors;
}

function loadSchemas(schemasDir) {
  const index = {
    byFile: new Map(),
    byId: new Map(),
    byPath: new Map()
  };
  const issues = [];

  for (const filename of SCHEMA_FILES) {
    const fullPath = path.join(schemasDir, filename);
    if (!fs.existsSync(fullPath)) {
      issues.push(`Missing schema file: ${fullPath}`);
      continue;
    }
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    } catch (err) {
      issues.push(`Invalid JSON in schema ${filename}: ${err.message}`);
      continue;
    }
    if (parsed.$schema !== 'https://json-schema.org/draft/2020-12/schema') {
      issues.push(`${filename}: expected JSON Schema Draft 2020-12 ($schema)`);
    }
    const entry = { filename, dir: schemasDir, path: fullPath, schema: parsed };
    index.byFile.set(filename, entry);
    index.byPath.set(fullPath, entry);
    if (typeof parsed.$id === 'string') {
      index.byId.set(parsed.$id, entry);
    }
  }

  return { index, issues };
}

function findPlaceholderStrings(value, loc = '$', out = []) {
  if (typeof value === 'string') {
    if (PLACEHOLDER_TEXT_RE.test(value) || PLACEHOLDER_HOST_RE.test(value)) {
      out.push(`${loc}: placeholder text detected ("${value.slice(0, 80)}")`);
    }
    return out;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => findPlaceholderStrings(v, `${loc}[${i}]`, out));
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      findPlaceholderStrings(v, `${loc}.${k}`, out);
    }
  }
  return out;
}

function extractRssLinks(xml) {
  const links = [];
  for (const m of xml.matchAll(/<item>[\s\S]*?<link>([^<]+)<\/link>[\s\S]*?<\/item>/g)) {
    links.push(m[1].trim());
  }
  return links;
}

function extractSitemapLocs(xml) {
  const locs = [];
  for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    locs.push(m[1].trim());
  }
  return locs;
}

function validateFreebies(rootDir = path.resolve(__dirname, '..')) {
  const issues = [];
  const schemasDir = path.join(rootDir, 'docs', 'freebies', 'schemas');
  const snapshotPath = path.join(rootDir, 'data', 'freebies', 'catalog.snapshot.json');
  const versionPath = path.join(rootDir, 'data', 'freebies', 'version.json');

  const { index: schemaIndex, issues: schemaIssues } = loadSchemas(schemasDir);
  issues.push(...schemaIssues);

  let snapshot = null;
  if (!fs.existsSync(snapshotPath)) {
    issues.push(`Missing snapshot file: ${snapshotPath}`);
  } else {
    try {
      snapshot = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
    } catch (err) {
      issues.push(`Invalid JSON in catalog.snapshot.json: ${err.message}`);
    }
  }

  let versionDoc = null;
  if (!fs.existsSync(versionPath)) {
    issues.push(`Missing version file: ${versionPath}`);
  } else {
    try {
      versionDoc = JSON.parse(fs.readFileSync(versionPath, 'utf8'));
    } catch (err) {
      issues.push(`Invalid JSON in version.json: ${err.message}`);
    }
  }

  if (snapshot && schemaIndex.byFile.has('catalog.snapshot.schema.json')) {
    const snapSchema = schemaIndex.byFile.get('catalog.snapshot.schema.json');
    issues.push(
      ...validateAgainstSchema(
        snapshot,
        snapSchema.schema,
        schemaIndex,
        'catalog.snapshot.json',
        snapSchema.dir
      )
    );
  }

  if (versionDoc && schemaIndex.byFile.has('version.schema.json')) {
    const verSchema = schemaIndex.byFile.get('version.schema.json');
    issues.push(
      ...validateAgainstSchema(
        versionDoc,
        verSchema.schema,
        schemaIndex,
        'version.json',
        verSchema.dir
      )
    );
  }

  if (snapshot && versionDoc) {
    for (const field of ['catalog_version', 'generated_at', 'last_success_at', 'pipeline_status']) {
      if (snapshot[field] !== versionDoc[field]) {
        issues.push(
          `version.json mismatch on "${field}": version.json=${JSON.stringify(versionDoc[field])}, snapshot=${JSON.stringify(snapshot[field])}`
        );
      }
    }
  }

  const m2Files = [
    ['effort-modes.json', 'effort-modes.schema.json'],
    ['quick-wins.json', 'quick-wins.schema.json'],
    ['alternatives.json', 'alternatives.schema.json'],
    ['ranking.config.json', 'ranking-config.schema.json']
  ];
  let m2FilesPresent = 0;
  for (const [file, schemaFile] of m2Files) {
    const full = path.join(rootDir, 'content', 'freebies', file);
    if (!fs.existsSync(full)) continue;
    m2FilesPresent += 1;
    let doc;
    try {
      doc = JSON.parse(fs.readFileSync(full, 'utf8'));
    } catch (err) {
      issues.push(`Invalid JSON in content/freebies/${file}: ${err.message}`);
      continue;
    }
    const entry = schemaIndex.byFile.get(schemaFile);
    if (entry) issues.push(...validateAgainstSchema(doc, entry.schema, schemaIndex, file, entry.dir));
    findPlaceholderStrings(doc, file, issues);
  }
  if (m2FilesPresent > 0 && snapshot) {
    try {
      const { loadFreebiesData } = require('../src/freebies/data.cjs');
      const { validateM2Content } = require('../src/freebies/m2.cjs');
      const data = loadFreebiesData({ rootDir });
      issues.push(...validateM2Content(data.m2, data.eligibleBySlug));
    } catch (err) {
      issues.push(`M2 content validation failed to run: ${err.message}`);
    }
  }

  const eligibleSlugs = new Set();
  const eligibleIds = new Set();
  const seenIds = new Set();
  const seenSlugs = new Set();
  const reviewOverdue = [];

  if (snapshot && Array.isArray(snapshot.resources)) {
    if (snapshot.counts && snapshot.counts.active !== snapshot.resources.length) {
      issues.push(
        `catalog.snapshot.json counts.active (${snapshot.counts.active}) !== resources.length (${snapshot.resources.length})`
      );
    }

    const evalNow = snapshot.generated_at || new Date();

    snapshot.resources.forEach((res, idx) => {
      const loc = `snapshot.resources[${idx}]`;
      if (res && typeof res === 'object') {
        if (seenIds.has(res.stable_id)) {
          issues.push(`${loc}: duplicate stable_id "${res.stable_id}"`);
        }
        seenIds.add(res.stable_id);
        eligibleIds.add(res.stable_id);

        if (seenSlugs.has(res.slug)) {
          issues.push(`${loc}: duplicate slug "${res.slug}"`);
        }
        seenSlugs.add(res.slug);
        eligibleSlugs.add(res.slug);

        if (!isPublicEligible(res, evalNow)) {
          issues.push(`${loc} (${res.stable_id || 'unknown'}): failed isPublicEligible()`);
        }
        if (res.status === 'active' && isReviewOverdue(res, evalNow)) {
          reviewOverdue.push(res.slug);
        }
        if (!isSafePublicHttpsUrl(res.canonical_url)) {
          issues.push(`${loc}: canonical_url is not a safe https:// URL`);
        }
        if (!res.contributor || !isSafePublicHttpsUrl(res.contributor.url)) {
          issues.push(`${loc}: contributor.url is not a safe https:// URL`);
        }
        if (!res.access || !isSafePublicHttpsUrl(res.access.evidence_url)) {
          issues.push(`${loc}: access.evidence_url is not a safe https:// URL`);
        }
        if (!res.license || !isSafePublicHttpsUrl(res.license.evidence_url)) {
          issues.push(`${loc}: license.evidence_url is not a safe https:// URL`);
        }
        if (
          !res.verification ||
          !Array.isArray(res.verification.evidence_urls) ||
          res.verification.evidence_urls.length === 0 ||
          !res.verification.evidence_urls.every((u) => isSafePublicHttpsUrl(u))
        ) {
          issues.push(`${loc}: verification.evidence_urls must contain at least one safe https:// URL`);
        }
        findPlaceholderStrings(res, loc, issues);
      }
    });
  }

  if (snapshot && Array.isArray(snapshot.unavailable)) {
    const seenUnavailIds = new Set();
    const seenUnavailSlugs = new Set();
    snapshot.unavailable.forEach((item, idx) => {
      const loc = `snapshot.unavailable[${idx}]`;
      if (item && typeof item === 'object') {
        if (seenIds.has(item.stable_id) || seenUnavailIds.has(item.stable_id)) {
          issues.push(`${loc}: duplicate or colliding stable_id "${item.stable_id}"`);
        }
        seenUnavailIds.add(item.stable_id);

        if (seenSlugs.has(item.slug) || seenUnavailSlugs.has(item.slug)) {
          issues.push(`${loc}: duplicate or colliding slug "${item.slug}"`);
        }
        seenUnavailSlugs.add(item.slug);
      }
    });
    findPlaceholderStrings(snapshot.unavailable, 'snapshot.unavailable', issues);
  }

  if (snapshot && Array.isArray(snapshot.changes)) {
    findPlaceholderStrings(snapshot.changes, 'snapshot.changes', issues);
  }

  // Validate built /freebies/ HTML & endpoints when present
  const pagesPath = path.join(rootDir, 'src', 'pages.cjs');
  const buildDir = path.join(rootDir, 'build');
  const sitemapPath = path.join(buildDir, 'sitemap.xml');

  if (fs.existsSync(pagesPath) && fs.existsSync(buildDir)) {
    const pages = require(pagesPath);
    const freebiesPages = pages.filter((p) => typeof p.path === 'string' && p.path.startsWith('/freebies/'));
    const sitemapLocs = fs.existsSync(sitemapPath)
      ? new Set(extractSitemapLocs(fs.readFileSync(sitemapPath, 'utf8')))
      : null;

    for (const page of freebiesPages) {
      const htmlPath = path.join(buildDir, page.path.slice(1), 'index.html');
      if (!fs.existsSync(htmlPath)) {
        issues.push(`Missing built freebies HTML: ${htmlPath}`);
        continue;
      }
      const html = fs.readFileSync(htmlPath, 'utf8');
      if (!html.includes(`<link rel="canonical" href="https://cyrusalcala.com${page.path}">`)) {
        issues.push(`${htmlPath}: missing exact canonical link for ${page.path}`);
      }
      if (!/<meta\s+property="og:title"\s+content="[^"]+"/i.test(html)) {
        issues.push(`${htmlPath}: missing og:title meta tag`);
      }
      if (!/<meta\s+property="og:image"\s+content="https:\/\/[^"]+"/i.test(html)) {
        issues.push(`${htmlPath}: missing https og:image meta tag`);
      }
      if (!/<meta\s+name="description"\s+content="[^"]+"/i.test(html)) {
        issues.push(`${htmlPath}: missing meta description`);
      }

      const isNoindex = Boolean(page.robots && /\bnoindex\b/i.test(page.robots));
      const fullUrl = `https://cyrusalcala.com${page.path}`;
      if (sitemapLocs) {
        if (isNoindex && sitemapLocs.has(fullUrl)) {
          issues.push(`${page.path}: noindex page must be excluded from build/sitemap.xml`);
        }
        if (!isNoindex && !sitemapLocs.has(fullUrl)) {
          issues.push(`${page.path}: indexable page missing from build/sitemap.xml`);
        }
      }
    }

    // Check built version.json parity if emitted
    const builtVersionPath = path.join(buildDir, 'freebies', 'data', 'version.json');
    if (fs.existsSync(builtVersionPath) && versionDoc) {
      try {
        const builtVer = JSON.parse(fs.readFileSync(builtVersionPath, 'utf8'));
        if (builtVer.catalog_version !== versionDoc.catalog_version) {
          issues.push(
            `build/freebies/data/version.json catalog_version (${builtVer.catalog_version}) !== data/freebies/version.json (${versionDoc.catalog_version})`
          );
        }
      } catch (err) {
        issues.push(`Invalid JSON in build/freebies/data/version.json: ${err.message}`);
      }
    }

    // Eligibility parity checks across catalog.json, feed.xml, and detail pages when present
    const builtCatalogPath = path.join(buildDir, 'freebies', 'data', 'catalog.json');
    if (fs.existsSync(builtCatalogPath) && snapshot) {
      try {
        const builtCatalog = JSON.parse(fs.readFileSync(builtCatalogPath, 'utf8'));
        const items = Array.isArray(builtCatalog.resources) ? builtCatalog.resources : (Array.isArray(builtCatalog) ? builtCatalog : []);
        for (const item of items) {
          if (!eligibleIds.has(item.stable_id)) {
            issues.push(`build/freebies/data/catalog.json contains non-snapshot/ineligible resource: ${item.stable_id}`);
          }
        }
      } catch (err) {
        issues.push(`Invalid JSON in build/freebies/data/catalog.json: ${err.message}`);
      }
    }

    const builtFeedPath = path.join(buildDir, 'freebies', 'feed.xml');
    if (fs.existsSync(builtFeedPath) && snapshot) {
      const rssXml = fs.readFileSync(builtFeedPath, 'utf8');
      for (const linkUrl of extractRssLinks(rssXml)) {
        const m = linkUrl.match(/\/freebies\/r\/([^/]+)\/?$/);
        if (m && !eligibleSlugs.has(m[1])) {
          issues.push(`build/freebies/feed.xml references ineligible or non-active slug: ${m[1]}`);
        }
      }
    }
  }

  return {
    ok: issues.length === 0,
    schemasChecked: SCHEMA_FILES.length,
    activeResources: snapshot && Array.isArray(snapshot.resources) ? snapshot.resources.length : 0,
    reviewOverdue,
    issues
  };
}

if (require.main === module) {
  const result = validateFreebies();
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) {
    process.exitCode = 1;
  }
}

module.exports = {
  SCHEMA_FILES,
  loadSchemas,
  validateAgainstSchema,
  validateFreebies
};
