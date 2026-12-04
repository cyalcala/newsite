import { openCatalogDb, type D1DatabaseLike } from '../publish/catalog-db.ts';
import { GATEWAY_AUTHORITY, publishResources } from '../publish/gateway.ts';
import { redactToString } from '../shared/redact.ts';

export interface RiverWorkerEnv {
  RIVER_CATALOG_DB?: D1DatabaseLike;
  RIVER_PUBLISH_ENABLED?: string;
  RIVER_CRON_SECRET?: string;
}

export interface ScheduledEventLike {
  scheduledTime: number;
  cron?: string;
}

export function timingSafeEqualAscii(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function handleScheduled(
  event: ScheduledEventLike,
  env: RiverWorkerEnv
): Promise<{ ok: boolean; status: string; scheduledAt: string }> {
  const scheduledAt = new Date(event.scheduledTime || Date.now()).toISOString();
  if (env.RIVER_PUBLISH_ENABLED === 'false') {
    return { ok: true, status: 'paused', scheduledAt };
  }
  if (!env.RIVER_CATALOG_DB) {
    return { ok: false, status: 'skipped_not_configured', scheduledAt };
  }

  const catalogDb = await openCatalogDb({
    d1: env.RIVER_CATALOG_DB,
    extraSecrets: env.RIVER_CRON_SECRET ? [env.RIVER_CRON_SECRET] : undefined
  });

  try {
    // Worker cron confirms D1 readiness & health without bypassing gateway authority;
    // full lake->D1 sync runs via scheduled CI/CLI or configured Turso adapter.
    const res = await publishResources(null, catalogDb, {
      authority: GATEWAY_AUTHORITY,
      publishEnabled: env.RIVER_PUBLISH_ENABLED !== 'false',
      now: scheduledAt
    });
    return { ok: true, status: res.status, scheduledAt };
  } catch (err) {
    return { ok: false, status: `error:${redactToString(err)}`, scheduledAt };
  } finally {
    await catalogDb.close();
  }
}

export default {
  async scheduled(event: ScheduledEventLike, env: RiverWorkerEnv): Promise<void> {
    await handleScheduled(event, env);
  },

  async fetch(request: Request, env: RiverWorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/health') {
      return new Response(
        JSON.stringify({
          ok: Boolean(env.RIVER_CATALOG_DB),
          configured: Boolean(env.RIVER_CATALOG_DB),
          publish_enabled: env.RIVER_PUBLISH_ENABLED !== 'false'
        }),
        { status: 200, headers: { 'content-type': 'application/json; charset=utf-8' } }
      );
    }

    if (request.method === 'POST' && url.pathname === '/trigger') {
      const secret = env.RIVER_CRON_SECRET ?? '';
      const headerSecret = request.headers.get('x-river-cron-secret') ?? '';
      if (!secret || !timingSafeEqualAscii(headerSecret, secret)) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { 'content-type': 'application/json; charset=utf-8' }
        });
      }
      const outcome = await handleScheduled({ scheduledTime: Date.now() }, env);
      return new Response(JSON.stringify(outcome), {
        status: outcome.ok ? 200 : 503,
        headers: { 'content-type': 'application/json; charset=utf-8' }
      });
    }

    return new Response('Not found', { status: 404 });
  }
};
