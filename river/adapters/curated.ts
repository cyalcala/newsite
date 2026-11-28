import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { recordFetch, recordSightingAndCandidate, upsertSource } from '../lake/repository.ts';
import { getRiverConfig } from '../shared/config.ts';
import { computeCanonicalUrlHash } from '../shared/hash.ts';
import { redactToString } from '../shared/redact.ts';
import type {
  RawCandidateInput,
  Resource,
  SourceEntry,
  SourcesRegistry
} from '../shared/types.ts';
import { evaluateSourcePolicy } from './types.ts';
import type { Adapter, AdapterContext, AdapterIngestResult } from './types.ts';

const require = createRequire(import.meta.url);
const eligibility = require('../shared/eligibility.cjs') as {
  isPublicEligible: (resource: unknown, now?: Date | string) => boolean;
};
const validator = require('../../scripts/validate-freebies.cjs') as {
  loadSchemas: (schemasDir: string) => {
    index: { byFile: Map<string, { schema: unknown; dir: string }> };
    issues: string[];
  };
  validateAgainstSchema: (
    value: unknown,
    schema: unknown,
    index: unknown,
    loc?: string,
    currentSchemaDir?: string
  ) => string[];
};

export class CuratedAdapter implements Adapter {
  readonly id = 'curated';
  readonly kind = 'curated_allowlist' as const;

  async ingest(ctx: AdapterContext): Promise<AdapterIngestResult> {
    const config = getRiverConfig();
    const contentDir = ctx.contentDir ?? config.contentDir;
    const schemasDir = ctx.schemasDir ?? config.schemasDir;
    const nowIso =
      typeof ctx.now === 'string'
        ? ctx.now
        : ctx.now instanceof Date
          ? ctx.now.toISOString()
          : new Date().toISOString();

    const registryPath = path.join(contentDir, 'sources.registry.json');
    if (!fs.existsSync(contentDir) || !fs.existsSync(registryPath)) {
      return {
        adapterId: this.id,
        sourceId: 'curated',
        status: 'skipped_not_configured',
        reason: 'curated_content_dir_missing',
        fetched: 0,
        observed: 0,
        candidates: [],
        errors: []
      };
    }

    const { index: schemaIndex, issues: schemaIssues } = validator.loadSchemas(schemasDir);
    if (schemaIssues.length > 0) {
      return {
        adapterId: this.id,
        sourceId: 'curated',
        status: 'failed',
        reason: 'schema_load_error',
        fetched: 0,
        observed: 0,
        candidates: [],
        errors: schemaIssues.map((e) => redactToString(e))
      };
    }

    let registry: SourcesRegistry;
    try {
      registry = JSON.parse(fs.readFileSync(registryPath, 'utf8')) as SourcesRegistry;
    } catch (err) {
      return {
        adapterId: this.id,
        sourceId: 'curated',
        status: 'failed',
        reason: 'invalid_sources_registry_json',
        fetched: 0,
        observed: 0,
        candidates: [],
        errors: [redactToString(err)]
      };
    }

    const regSchema = schemaIndex.byFile.get('sources.registry.schema.json');
    if (!regSchema) {
      return {
        adapterId: this.id,
        sourceId: 'curated',
        status: 'failed',
        reason: 'missing_sources_registry_schema',
        fetched: 0,
        observed: 0,
        candidates: [],
        errors: ['sources.registry.schema.json not found']
      };
    }

    const regErrors = validator.validateAgainstSchema(
      registry,
      regSchema.schema,
      schemaIndex,
      'sources.registry.json',
      regSchema.dir
    );
    if (regErrors.length > 0) {
      return {
        adapterId: this.id,
        sourceId: 'curated',
        status: 'failed',
        reason: 'sources_registry_schema_invalid',
        fetched: 0,
        observed: 0,
        candidates: [],
        errors: regErrors.map((e) => redactToString(e))
      };
    }

    const sourceMap = new Map<string, SourceEntry>();
    for (const src of registry.sources) {
      sourceMap.set(src.source_id, src);
      if (ctx.db) {
        const policy = evaluateSourcePolicy(src, nowIso);
        await upsertSource(ctx.db, {
          sourceId: src.source_id,
          kind: src.kind,
          endpoint: src.allowed_endpoints?.[0] ?? `https://${src.allowed_hosts[0]}/`,
          collectionAllowed: policy.collectionAllowed,
          rateBudgetPerHour: src.rate_budget.requests_per_hour,
          paused: src.kill_switch || src.operational_state === 'paused',
          updatedAt: nowIso
        });
      }
    }

    const resourcesDir = path.join(contentDir, 'resources');
    if (!fs.existsSync(resourcesDir)) {
      return {
        adapterId: this.id,
        sourceId: 'curated',
        status: 'ok',
        reason: 'no_curated_resources_directory',
        fetched: 0,
        observed: 0,
        candidates: [],
        errors: []
      };
    }

    const resSchema = schemaIndex.byFile.get('resource.schema.json');
    if (!resSchema) {
      return {
        adapterId: this.id,
        sourceId: 'curated',
        status: 'failed',
        reason: 'missing_resource_schema',
        fetched: 0,
        observed: 0,
        candidates: [],
        errors: ['resource.schema.json not found']
      };
    }

    const files = fs
      .readdirSync(resourcesDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b));

    const candidates: RawCandidateInput[] = [];
    const errors: string[] = [];
    const fetchedBySource = new Map<string, number>();
    let fetched = 0;

    for (const file of files) {
      const fullPath = path.join(resourcesDir, file);
      const rawText = fs.readFileSync(fullPath, 'utf8');
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch (err) {
        errors.push(`${file}: invalid JSON (${redactToString(err)})`);
        continue;
      }

      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i] as Resource;
        const loc = `${file}[${i}]`;
        const schemaErrors = validator.validateAgainstSchema(
          item,
          resSchema.schema,
          schemaIndex,
          loc,
          resSchema.dir
        );
        if (schemaErrors.length > 0) {
          errors.push(...schemaErrors.map((e) => redactToString(e)));
          continue;
        }

        const source = sourceMap.get(item.source_id) ?? null;
        const policy = evaluateSourcePolicy(source, nowIso);
        if (!policy.known) {
          errors.push(`${loc}: unknown source_id "${item.source_id}"`);
          continue;
        }
        if (!policy.collectionAllowed) {
          errors.push(
            `${loc}: collection blocked for "${item.source_id}" (${policy.reasons.join(',')})`
          );
          continue;
        }

        // Respect rate_budget.requests_per_run independently per source_id
        const sourceFetched = fetchedBySource.get(source!.source_id) ?? 0;
        if (source && sourceFetched >= source.rate_budget.requests_per_run) {
          errors.push(`${loc}: rate_budget.requests_per_run reached for "${source.source_id}"`);
          continue;
        }

        // Preserve editorial verification.level from curated files, never auto-assigning hands_on_tested.
        const verificationLevel = item.verification?.level ?? 'discovered';

        const candidate: RawCandidateInput = {
          stable_id: item.stable_id,
          slug: item.slug,
          title: item.title,
          summary: item.summary,
          canonical_url: item.canonical_url,
          source_id: item.source_id,
          contributor: item.contributor,
          resource_type: item.resource_type,
          journeys: item.journeys,
          categories: item.categories,
          tags: item.tags,
          use_cases: item.use_cases,
          skill_level: item.skill_level,
          audience: item.audience,
          access: item.access,
          license: item.license,
          requirements: item.requirements,
          event: item.event,
          verification: {
            ...item.verification,
            level: verificationLevel
          },
          first_discovered_at: item.first_discovered_at,
          upstream_updated_at: item.upstream_updated_at,
          first_published_at: item.first_published_at,
          updated_at: item.updated_at,
          metrics: item.metrics,
          related: item.related,
          status: item.status,
          suppressed: item.suppressed,
          content_version: item.content_version,
          safety_flags: item.safety_flags
        };

        // Ensure eligibility predicate runs cleanly without failing silently
        eligibility.isPublicEligible(item, nowIso);

        fetchedBySource.set(source!.source_id, sourceFetched + 1);
        fetched += 1;
        candidates.push(candidate);

        if (ctx.db) {
          const fetchRec = await recordFetch(ctx.db, {
            sourceId: item.source_id,
            fetchUrl: item.canonical_url,
            httpStatus: 200,
            fetchedAt: nowIso,
            payload: JSON.stringify(item),
            maxBytes: ctx.fetchMaxBytes,
            ttlDays: ctx.fetchTtlDays
          });
          await recordSightingAndCandidate(ctx.db, {
            stableId: item.stable_id,
            canonicalUrl: item.canonical_url,
            canonicalUrlHash: computeCanonicalUrlHash(item.canonical_url),
            sourceId: item.source_id,
            title: item.title,
            summary: item.summary,
            resourceType: item.resource_type,
            accessClass: item.access.class,
            licenseSpdx: item.license.spdx,
            licenseEvidenceUrl: item.license.evidence_url,
            freeAccessEvidenceUrl: item.access.evidence_url,
            discoveredAt: item.first_discovered_at,
            upstreamUpdatedAt: item.upstream_updated_at,
            verifiedAt: item.verification.last_verified_at,
            seenAt: nowIso,
            fetchId: fetchRec.id,
            initialState: 'observed',
            metadataJson: JSON.stringify(candidate)
          });
        }
      }
    }

    return {
      adapterId: this.id,
      sourceId: 'curated',
      status: errors.length > 0 && candidates.length === 0 ? 'failed' : errors.length > 0 ? 'partial' : 'ok',
      fetched,
      observed: candidates.length,
      candidates,
      errors
    };
  }
}
