import http from 'node:http';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_BUILD_DIR = path.resolve(__dirname, '../../../build');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.pdf': 'application/pdf',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8',
  '.srt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
};

const SINGLE_VALUE_HEADERS = new Set([
  'content-type',
  'content-security-policy',
  'content-security-policy-report-only',
  'cache-control',
  'x-frame-options',
  'x-content-type-options',
  'referrer-policy',
  'permissions-policy',
  'content-disposition',
  'content-length',
  'etag',
  'last-modified',
  'location',
  'allow',
  'strict-transport-security',
  'access-control-allow-origin',
  'cross-origin-opener-policy',
  'cross-origin-embedder-policy',
  'cross-origin-resource-policy',
]);

function parseHeadersFile(rawText) {
  const rules = [];
  let current = null;
  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+$/, '');
    if (!line || line.trim().startsWith('#')) continue;
    if (/^\s+/.test(rawLine)) {
      if (!current) continue;
      const trimmed = line.trim();
      if (trimmed.startsWith('!')) {
        const unsetName = trimmed.slice(1).trim();
        if (unsetName) {
          current.headers.push({ op: 'unset', name: unsetName });
        }
        continue;
      }
      const colonIdx = trimmed.indexOf(':');
      if (colonIdx > 0) {
        const name = trimmed.slice(0, colonIdx).trim();
        const value = trimmed.slice(colonIdx + 1).trim();
        if (name && value) {
          current.headers.push({ op: 'set', name, value });
        }
      }
    } else {
      const pattern = line.trim();
      current = { pattern, regex: compileHeaderPattern(pattern), headers: [] };
      rules.push(current);
    }
  }
  return rules;
}

function compileHeaderPattern(pattern) {
  let cleanPattern = pattern;
  if (/^https?:\/\//i.test(cleanPattern)) {
    try {
      cleanPattern = new URL(cleanPattern).pathname;
    } catch {
      cleanPattern = '/';
    }
  }
  const escaped = cleanPattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/:[A-Za-z0-9_]+/g, '[^/]+');
  return new RegExp(`^${escaped}$`);
}

function getMatchingHeaders(rules, reqPathnames) {
  const pathsToMatch = Array.isArray(reqPathnames) ? reqPathnames : [reqPathnames];
  const result = new Map();
  for (const rule of rules) {
    if (pathsToMatch.some((p) => rule.regex.test(p))) {
      for (const entry of rule.headers) {
        const lower = entry.name.toLowerCase();
        if (entry.op === 'unset') {
          result.delete(lower);
        } else if (SINGLE_VALUE_HEADERS.has(lower) || !result.has(lower)) {
          result.set(lower, { name: entry.name, values: [entry.value] });
        } else {
          result.get(lower).values.push(entry.value);
        }
      }
    }
  }
  const headersObj = {};
  for (const { name, values } of result.values()) {
    headersObj[name] = values.length === 1 ? values[0] : values;
  }
  return headersObj;
}

function mergeHeaders(...sources) {
  const merged = new Map();
  for (const src of sources) {
    if (!src) continue;
    for (const [name, value] of Object.entries(src)) {
      if (value === undefined || value === null) continue;
      merged.set(name.toLowerCase(), { name, value });
    }
  }
  const out = {};
  for (const { name, value } of merged.values()) {
    out[name] = value;
  }
  return out;
}

function computeEtag(stat) {
  const hash = crypto
    .createHash('sha256')
    .update(`${stat.size}:${Math.trunc(stat.mtimeMs)}:${stat.ino || 0}`)
    .digest('hex')
    .slice(0, 20);
  return `"${hash}"`;
}

function isEtagMatch(ifNoneMatchHeader, etag) {
  if (!ifNoneMatchHeader) return false;
  const trimmed = ifNoneMatchHeader.trim();
  if (trimmed === '*') return true;
  const stripWeak = (tag) => tag.trim().replace(/^W\//i, '');
  const target = stripWeak(etag);
  return trimmed.split(',').some((candidate) => stripWeak(candidate) === target);
}

async function isInsideRealBuildDir(realBuildDir, targetPath) {
  const realTarget = await fs.realpath(targetPath);
  return realTarget === realBuildDir || realTarget.startsWith(realBuildDir + path.sep);
}

async function resolveFilePath(buildDir, decodedPathname) {
  const safeRelative = decodedPathname.replace(/^\/+/, '');
  const candidate = path.resolve(buildDir, safeRelative);

  if (candidate !== buildDir && !candidate.startsWith(buildDir + path.sep)) {
    return { status: 403, filePath: null, isDirectoryIndex: false };
  }

  let realBuildDir;
  try {
    realBuildDir = await fs.realpath(buildDir);
  } catch {
    realBuildDir = buildDir;
  }

  try {
    const stat = await fs.stat(candidate);
    if (stat.isDirectory()) {
      const indexCandidate = path.join(candidate, 'index.html');
      const indexStat = await fs.stat(indexCandidate);
      if (indexStat.isFile()) {
        if (!(await isInsideRealBuildDir(realBuildDir, indexCandidate))) {
          return { status: 403, filePath: null, isDirectoryIndex: false };
        }
        return { status: 200, filePath: indexCandidate, stat: indexStat, isDirectoryIndex: true };
      }
      return { status: 404, filePath: null, isDirectoryIndex: false };
    }
    if (stat.isFile()) {
      if (!(await isInsideRealBuildDir(realBuildDir, candidate))) {
        return { status: 403, filePath: null, isDirectoryIndex: false };
      }
      return { status: 200, filePath: candidate, stat, isDirectoryIndex: false };
    }
  } catch {
    if (!path.extname(candidate)) {
      const indexCandidate = path.join(candidate, 'index.html');
      if (indexCandidate.startsWith(buildDir + path.sep)) {
        try {
          const indexStat = await fs.stat(indexCandidate);
          if (indexStat.isFile()) {
            if (!(await isInsideRealBuildDir(realBuildDir, indexCandidate))) {
              return { status: 403, filePath: null, isDirectoryIndex: false };
            }
            return { status: 200, filePath: indexCandidate, stat: indexStat, isDirectoryIndex: true };
          }
        } catch {
          // fall through to 404
        }
      }
    }
  }

  return { status: 404, filePath: null, isDirectoryIndex: false };
}

// Production (Cloudflare) serves text assets with brotli/gzip. Lab runs such as Lighthouse opt in
// with STATIC_COMPRESS=1 so measured transfer sizes match production; e2e runs stay uncompressed.
const COMPRESSIBLE = /^(text\/|application\/(json|xml|javascript)|image\/svg\+xml)/;

function pickEncoding(acceptEncoding) {
  const value = String(acceptEncoding || '').toLowerCase();
  if (/\bbr\b/.test(value)) return 'br';
  if (/\bgzip\b/.test(value)) return 'gzip';
  return null;
}

export function createStaticServer({
  buildDir = DEFAULT_BUILD_DIR,
  compress = process.env.STATIC_COMPRESS === '1'
} = {}) {
  const resolvedBuildDir = path.resolve(buildDir);
  const compressedCache = new Map();
  let headerRules = [];
  const headersFilePath = path.join(resolvedBuildDir, '_headers');

  const loadHeaderRules = async () => {
    try {
      if (existsSync(headersFilePath)) {
        const text = await fs.readFile(headersFilePath, 'utf8');
        headerRules = parseHeadersFile(text);
      } else {
        headerRules = [];
      }
    } catch {
      headerRules = [];
    }
  };

  let rulesPromise = null;
  const ensureHeaderRules = () => {
    if (!rulesPromise) {
      rulesPromise = loadHeaderRules();
    }
    return rulesPromise;
  };

  const server = http.createServer(async (req, res) => {
    try {
      await ensureHeaderRules();

      const method = (req.method || 'GET').toUpperCase();
      if (method !== 'GET' && method !== 'HEAD') {
        res.writeHead(405, {
          Allow: 'GET, HEAD',
          'Content-Type': 'text/plain; charset=utf-8',
        });
        res.end('Method Not Allowed');
        return;
      }

      const rawUrl = req.url || '/';
      const queryIdx = rawUrl.indexOf('?');
      const rawPath = queryIdx === -1 ? rawUrl : rawUrl.slice(0, queryIdx);

      let decodedPath;
      try {
        decodedPath = decodeURIComponent(rawPath);
      } catch {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Bad Request');
        return;
      }

      if (decodedPath.includes('\0')) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Bad Request');
        return;
      }

      // Reject explicit dot-segment traversal before path normalization
      const segments = decodedPath.split('/');
      if (segments.some((seg) => seg === '..')) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      const normalizedPathname = path.posix.normalize(decodedPath);
      const resolved = await resolveFilePath(resolvedBuildDir, normalizedPathname);

      if (resolved.status === 403) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      const pathsToMatch =
        resolved.isDirectoryIndex && !normalizedPathname.endsWith('/')
          ? [normalizedPathname, `${normalizedPathname}/`]
          : [normalizedPathname];
      const customHeaders = getMatchingHeaders(headerRules, pathsToMatch);

      if (resolved.status === 404) {
        const notFoundPath = path.join(resolvedBuildDir, '404.html');
        if (existsSync(notFoundPath)) {
          const body = await fs.readFile(notFoundPath);
          res.writeHead(
            404,
            mergeHeaders(customHeaders, {
              'Content-Type': MIME_TYPES['.html'],
              'Content-Length': String(body.length),
            })
          );
          res.end(method === 'HEAD' ? undefined : body);
        } else {
          res.writeHead(
            404,
            mergeHeaders(customHeaders, {
              'Content-Type': 'text/plain; charset=utf-8',
            })
          );
          res.end(method === 'HEAD' ? undefined : 'Not Found');
        }
        return;
      }

      const { filePath, stat } = resolved;
      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const etag = computeEtag(stat);

      if (isEtagMatch(req.headers['if-none-match'], etag)) {
        res.writeHead(304, mergeHeaders(customHeaders, { ETag: etag }));
        res.end();
        return;
      }

      let body = await fs.readFile(filePath);
      const extra = {};
      const encoding = compress && COMPRESSIBLE.test(contentType) ? pickEncoding(req.headers['accept-encoding']) : null;
      if (compress && COMPRESSIBLE.test(contentType)) extra.Vary = 'Accept-Encoding';
      if (encoding) {
        const key = `${encoding}:${filePath}:${etag}`;
        let encoded = compressedCache.get(key);
        if (!encoded) {
          encoded = encoding === 'br' ? zlib.brotliCompressSync(body) : zlib.gzipSync(body, { level: 9 });
          compressedCache.set(key, encoded);
        }
        body = encoded;
        extra['Content-Encoding'] = encoding;
      }
      res.writeHead(
        200,
        mergeHeaders({ 'Content-Type': contentType }, customHeaders, {
          'Content-Length': String(body.length),
          ETag: etag,
          'Last-Modified': stat.mtime.toUTCString(),
          ...extra,
        })
      );
      res.end(method === 'HEAD' ? undefined : body);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Internal Server Error: ${err?.message || 'unknown'}`);
    }
  });

  return server;
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  let parsedBaseUrl = null;
  if (process.env.E2E_BASE_URL) {
    try {
      parsedBaseUrl = new URL(process.env.E2E_BASE_URL);
    } catch {
      parsedBaseUrl = null;
    }
  }

  const host =
    process.env.E2E_HOST ||
    (parsedBaseUrl ? parsedBaseUrl.hostname.replace(/^\[|\]$/g, '') : '127.0.0.1');
  const portStr =
    process.env.E2E_PORT ||
    (parsedBaseUrl
      ? parsedBaseUrl.port || (parsedBaseUrl.protocol === 'https:' ? '443' : '80')
      : '4173');
  const port = Number.parseInt(portStr, 10);

  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    console.error(`[static-server] Invalid E2E_PORT: ${portStr}`);
    process.exit(1);
  }

  if (port === 3333) {
    console.error('[static-server] Refusing E2E_PORT=3333 (reserved for scripts/serve.cjs). Use 4173 or another free port.');
    process.exit(1);
  }

  const server = createStaticServer();

  const shutdown = (signal) => {
    console.log(`[static-server] Received ${signal}, shutting down cleanly...`);
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 1500).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  server.listen(port, host, () => {
    console.log(`[static-server] Serving ${DEFAULT_BUILD_DIR} at http://${host}:${port}`);
  });
}
