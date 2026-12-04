'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { assessUsefulness } = require('../../../src/freebies/library/usefulness.cjs');
const packs = require('../../../src/freebies/library/packs.json');
const topics = require('../../../src/freebies/library/topics.json');
const dir = 'assets/freebies-sharing/river-library/';
const read = file => fs.readFileSync(dir+file,'utf8');

test('Every practice file has a worked prompt and all twelve skills have catalog sources', () => {
  assert.equal(Object.keys(packs).length,6);
  for (const [slug,p] of Object.entries(packs)) {
    assert.ok(read(p.file).length > 100);
    const kit = JSON.parse(fs.readFileSync('content/freebies/kits/'+slug+'.json'));
    assert.ok(kit.prompts.some(item => item.title === p.title && item.example_input && item.example_output));
  }
  assert.equal(topics.length,12);
  for (const [,,,,slugs] of topics) for (const s of slugs) assert.ok(fs.existsSync('content/freebies/resources/'+s+'.json'),s);
});

test('The shipped original intake workflow produces the expected rows and handles a changed input', () => {
  const flow = JSON.parse(read('enquiry-workflow.json'));
  assert.deepEqual(flow.nodes.map(n=>n.type),['n8n-nodes-base.manualTrigger','n8n-nodes-base.code']);
  assert.equal(flow.connections[flow.nodes[0].name].main[0][0].node,flow.nodes[1].name);
  const code = flow.nodes[1].parameters.jsCode;
  // Only the checked-in River-authored example is executed.
  const statuses = source => Array.from(vm.runInNewContext('(function(){'+source+'})()',{}, {timeout:1000}),row=>row.json.status);
  assert.deepEqual(statuses(code),['ready','needs email','duplicate']);
  assert.deepEqual(statuses(code.replace("name: 'Ana again', email: 'ana@", "name: 'Jo again', email: 'jo@")),['ready','needs email','ready']);
});

test('Timed assets, FAQ references and peso calculations agree with the examples', () => {
  const shots = read('storyboard.csv').trim().split('\n').slice(1).map(row => row.split(',').slice(0,2).map(Number));
  assert.deepEqual(shots,[[0,4],[4,10],[10,15]]);
  const srt = read('captions.srt').trim().split(/\n\n/);
  assert.deepEqual(srt.map(cue => cue.split('\n')[1]),['00:00:00,000 --> 00:00:04,000','00:00:04,000 --> 00:00:08,000','00:00:08,000 --> 00:00:12,000']);
  const faq = JSON.parse(read('faq-checks.json'));
  assert.equal(faq.cases.filter(c=>Object.hasOwn(faq.sources,c.source)).length,2);
  assert.equal(faq.cases.filter(c=>c.source===null && c.expected.includes('organizer')).length,2);
  for (const n of [66,67,80]) for (const result of [12*n,9*n+200]) assert.ok(read('work-sample.md').includes('₱'+result));
});

test('Usefulness discloses the difference between unknown, limited and verified', () => {
  const r = {access:{class:'free_credits_expiring',free_portion:'Trial units',evidence_url:'https://example.org'}, verification:{last_verified_at:'2035-01-01'},license:{commercial_use:'unknown'}};
  const factors = assessUsefulness(r,new Date('2026-11-28'));
  const value = key => factors.find(f=>f.label===key).value;
  assert.equal(factors.length,10);
  assert.equal(value('Commercial applicability'),0);
  assert.equal(value('Actual cost'),1);
  assert.equal(value('Recency'),0);
  assert.equal(value('Advantage over a paid alternative'),0);
});

test('The tested n8n release earns reproduction credit only for its canonical catalog resource', () => {
  const resource = require('../../../content/freebies/resources/n8n.json');
  const kit = require('../../../content/freebies/kits/no-code-automation-starter.json');
  const evidence = require('../../../docs/freebies/evidence/library-n8n.json');
  assert.equal(evidence.status,'success');
  assert.deepEqual(evidence.rows.map(row => row.status),['ready','needs email','duplicate']);
  const reproduction = r => assessUsefulness(r,new Date('2026-11-28'),[kit]).find(item => item.label==='Reproducibility');
  assert.equal(reproduction(resource).value,2);
  assert.ok(reproduction(resource).evidence.includes(evidence.version));
  assert.equal(reproduction({...resource,canonical_url:'https://example.org/'}).value,1);
});
