'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { loadFreebiesData } = require('../../../src/freebies/data.cjs');
const { buildFreebiesPages } = require('../../../src/freebies/pages.cjs');
const {
  buildLicensingPayload,
  buildAgentIndexPayload,
  buildLlmsTxt
} = require('../../../src/freebies/assets.cjs');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const data = loadFreebiesData({ rootDir: ROOT });

test('M4 licensing manifest separates River-authored schedule from third-party licenses without relicensing', () => {
  const lic = buildLicensingPayload(data);
  assert.equal(lic.third_party_catalog_resources.relicensing_permitted, false);
  const sumCounts = Object.values(lic.third_party_catalog_resources.active_commercial_use_counts).reduce((a, b) => a + b, 0);
  assert.equal(sumCounts, data.activeResources.length);

  const spdxSet = new Set(lic.owned_original_materials.license_schedule.map((e) => e.proposed_spdx));
  assert.ok(spdxSet.has('CC0-1.0'));
  assert.ok(spdxSet.has('CC-BY-4.0'));
  assert.ok(spdxSet.has('MIT'));
  assert.equal(lic.owned_original_materials.authorization_status, 'proposed_pending_owner_signoff');
});

test('M4 agent-index.json and llms.txt document machine-readable endpoints, verification states, and MCP decision', () => {
  const idx = buildAgentIndexPayload(data);
  assert.equal(idx.active_count, data.activeResources.length);
  assert.equal(idx.mcp_evaluation.hosted_server_deployed, false);
  assert.ok(idx.endpoints.some((e) => e.path === '/freebies/data/catalog.json'));
  assert.ok(idx.endpoints.some((e) => e.path === '/freebies/data/licensing.json'));
  assert.ok(idx.endpoints.some((e) => e.path === '/freebies/llms.txt'));

  const llms = buildLlmsTxt(data);
  assert.match(llms, /https:\/\/cyrusalcala\.com\/freebies\/data\/agent-index\.json/);
  assert.match(llms, /https:\/\/cyrusalcala\.com\/freebies\/data\/licensing\.json/);
  assert.match(llms, /CC0-1\.0/);
  assert.doesNotMatch(llms, /example\.com|TODO|TBD/i);
});

test('M4 /freebies/about/ links llms.txt, agent-index.json, and licensing.json', () => {
  const about = buildFreebiesPages({ data }).find((p) => p.path === '/freebies/about/');
  assert.ok(about);
  assert.ok(about.body.includes('/freebies/llms.txt'));
  assert.ok(about.body.includes('/freebies/data/agent-index.json'));
  assert.ok(about.body.includes('/freebies/data/licensing.json'));
});
