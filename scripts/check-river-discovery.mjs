import { readFileSync } from 'node:fs';
import { safeFetch } from '../river/adapters/ssrf.ts';
import { evaluateSourcePolicy } from '../river/adapters/types.ts';

const registry = JSON.parse(readFileSync(new URL('../content/freebies/sources.registry.json', import.meta.url), 'utf8'));
const probes = [
  { id: 'github_api', url: 'https://api.github.com/repos/cyalcala/newsite', mime: 'application/json' },
  { id: 'mcstumble', url: 'https://mcstumble.com/robots.txt', mime: 'text/plain' },
];

function report(level, message) {
  console.log(process.env.GITHUB_ACTIONS === 'true' ? `::${level}::${message}` : message);
}

for (const { id, url, mime } of probes) {
  const source = registry.sources.find((entry) => entry.source_id === id);
  const policy = evaluateSourcePolicy(source);
  if (!policy.collectionAllowed || !policy.publicationAllowed) {
    report('error', `${id} is disabled or its source approval needs review`);
    process.exitCode = 1;
    continue;
  }

  try {
    const response = await safeFetch(url, {
      allowedHosts: source.allowed_hosts,
      allowedEndpoints: [url],
      maxRedirects: 0,
      timeoutMs: 10000,
      headers: { 'User-Agent': 'AI-Freebies-River/1.0 (+https://cyrusalcala.com/freebies/about/)' },
    });
    const contentType = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
    await response.body?.cancel();
    const passed = response.status === 200 && contentType === mime;
    report(passed ? 'notice' : 'error', `${id} ${passed ? 'PASS' : 'FAIL'} (HTTP ${response.status}${contentType === mime ? '' : ', unexpected content type'})`);
    if (!passed) process.exitCode = 1;
  } catch (error) {
    report('error', `${id} FAIL (${error.code ?? error.cause?.code ?? error.name})`);
    process.exitCode = 1;
  }
}
