'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ShotList = require('../../../src/freebies/lab/tools/shot-list.js');

const fixtures = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../fixtures/m5/lab-fixtures.json'), 'utf8')
);

test('shot-list: compiles fixture shots with total count, runtime, and Markdown/Plain/JSON exports', () => {
  const compiled = ShotList.compileShotList(fixtures.shotList);

  assert.equal(compiled.totalShots, 2);
  assert.equal(compiled.totalDurationSeconds, 8);
  assert.equal(compiled.shots[0].shotNumber, 1);
  assert.equal(compiled.shots[1].shotNumber, 2);
  assert.match(compiled.shots[0].imagePrompt, /Close-Up framing/);
  assert.match(compiled.shots[0].imagePrompt, /Aspect ratio 9:16/);
  assert.match(compiled.shots[0].imagePrompt, /Avoid: watermarks, text overlays/);
  assert.match(compiled.shots[0].videoPrompt, /\[3\.5s\] Close-Up with Slow Push-In/);
  assert.match(compiled.markdown, /\| 1 \| Oven Reveal \|/);
  assert.match(compiled.plainText, /Total Shots: 2 \| Total Runtime: 8s/);
  assert.equal(compiled.json.total_shots, 2);
  assert.equal(compiled.json.total_duration_seconds, 8);
});

test('shot-list: pure add, remove, reorder, duplicate, and update helpers do not mutate input', () => {
  const initial = fixtures.shotList.shots.map((s, i) => ShotList.createShot(s, i + 1));
  Object.freeze(initial);

  const added = ShotList.addShot(initial, { title: 'Pour Detail', durationSeconds: 2.5, aspectRatio: '21:9' });
  assert.equal(initial.length, 2);
  assert.equal(added.length, 3);
  assert.equal(added[2].aspectRatio, '21:9');

  const duplicated = ShotList.duplicateShot(added, 0);
  assert.equal(duplicated.length, 4);
  assert.equal(duplicated[1].title, 'Oven Reveal (copy)');
  assert.notEqual(duplicated[0].id, duplicated[1].id);

  const reordered = ShotList.reorderShot(duplicated, 0, 1);
  assert.equal(reordered[0].title, 'Oven Reveal (copy)');
  assert.equal(reordered[1].title, 'Oven Reveal');

  const updated = ShotList.updateShot(reordered, 0, { durationSeconds: 6 });
  assert.equal(updated[0].durationSeconds, 6);

  const removed = ShotList.removeShot(updated, 0);
  assert.equal(removed.length, 3);
});

test('shot-list: validates aspect ratios and clamps/defaults invalid durations', () => {
  const shot = ShotList.createShot({ aspectRatio: 'invalid-ratio', durationSeconds: -5 }, 1);
  assert.equal(shot.aspectRatio, '16:9');
  assert.equal(shot.durationSeconds, 4);

  const sample = ShotList.getSampleShotList();
  const ex = ShotList.getExampleOutput();
  assert.equal(ex.totalShots, sample.shots.length);
  assert.ok(ex.totalDurationSeconds > 0);
});
