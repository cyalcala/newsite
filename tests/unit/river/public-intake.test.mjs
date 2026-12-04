import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { compareIndex, reserveRun } from '../../../river/public-intake.ts';

test('Public intake deduplicates trusted paths and returns review-only changes', () => {
  const html = '<html><a href="/tools/keep">one</a><a href="/tools/new">two</a><a href="/tools/new">repeat</a><a href="https://other.invalid/tools/no">external</a><a href="/premium/thing">private</a></html>';
  const base = 'https://mcstumble.com/tools/';
  assert.deepEqual(compareIndex(html,[base+'keep',base+'gone']), {listed:2,addedForReview:[base+'new'],missingForReview:[base+'gone']});
  assert.throws(()=>compareIndex('<html>Sign in</html>',[base+'keep']));
  assert.throws(()=>compareIndex(html,Array.from({length:10},(_,i)=>base+i)));
  assert.throws(()=>compareIndex(html.replace('</html>',''),[]));
});
test('Only one intake attempt is reserved each week including failure and retry', () => {
  const db = new DatabaseSync(':memory:');
  const t = Date.now();
  assert.equal(reserveRun(db,t),true);
  assert.equal(reserveRun(db,t),false);
  assert.equal(reserveRun(db,t+6*86400000),false);
  assert.equal(reserveRun(db,t+7*86400000),true);
  db.close();
});
