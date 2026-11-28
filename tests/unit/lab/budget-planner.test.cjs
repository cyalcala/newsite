'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const Common = require('../../../src/freebies/lab/tools/common.js');
const BP = require('../../../src/freebies/lab/tools/budget-planner.js');

const fixtures = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../fixtures/m5/lab-fixtures.json'), 'utf8')
);

test('budget-planner: calculates free-tier deduction, monthly units, billable units, per-deliverable and annual totals', () => {
  const result = BP.calculateBudget([
    {
      id: 'item-1',
      category: 'LLM',
      label: 'Drafting',
      unitName: '1K tokens',
      unitPriceUsd: 0.002,
      freeTierUnits: 100,
      unitsPerDeliverable: 10,
      deliverablesPerMonth: 25,
      referenceDate: '2026-11-28',
      sourceLabel: 'OpenAI Pricing',
      sourceUrl: 'https://openai.com/api/pricing/'
    }
  ]);

  // 10 * 25 = 250 monthly units; 250 - 100 free = 150 billable; 150 * 0.002 = $0.30/mo; $3.60/yr
  assert.equal(result.items[0].monthlyUnits, 250);
  assert.equal(result.items[0].freeTierApplied, 100);
  assert.equal(result.items[0].billableUnits, 150);
  assert.equal(result.items[0].monthlyCostUsd, 0.3);
  assert.equal(result.items[0].costPerDeliverableUsd, 0.012);
  assert.equal(result.totals.totalMonthlyUsd, 0.3);
  assert.equal(result.totals.totalAnnualUsd, 3.6);
  assert.deepEqual(result.warnings, []);
});

test('budget-planner: safely handles zero, negative, NaN, and Infinity inputs without NaN/Infinity output', () => {
  const result = BP.calculateBudget([
    {
      id: 'bad-row',
      label: 'Bad Inputs',
      unitPriceUsd: -5,
      freeTierUnits: 'not-a-number',
      unitsPerDeliverable: Infinity,
      deliverablesPerMonth: 0,
      sourceUrl: 'javascript:alert(1)'
    }
  ]);

  assert.equal(result.items[0].monthlyCostUsd, 0);
  assert.equal(result.items[0].costPerDeliverableUsd, 0);
  assert.equal(result.items[0].sourceUrl, '');
  assert.equal(Number.isFinite(result.totals.totalMonthlyUsd), true);
  assert.equal(Number.isFinite(result.totals.totalAnnualUsd), true);
  assert.ok(result.warnings.length >= 4);
});

test('budget-planner: CSV export neutralizes formula injection and JSON export includes honest planning disclaimer', () => {
  assert.equal(Common.escapeCsvCell('=1+1'), "'=1+1");
  assert.equal(Common.escapeCsvCell('  +SUM(A1)'), "'  +SUM(A1)");
  assert.equal(Common.escapeCsvCell('-cmd'), "'-cmd");
  assert.equal(Common.escapeCsvCell('@evil'), "'@evil");

  const csv = BP.exportBudgetCsv(fixtures.budget.rows);
  // Label `=CMD|'/C calc'!A0` must be prefixed with `'` and safely quoted
  assert.ok(csv.includes("'=CMD|'/C calc'!A0"), 'CSV must neutralize leading = formula injection');
  assert.equal(/(?:^|,|\n)"?=/.test(csv), false, 'CSV must never start any cell with unescaped =');

  const json = JSON.parse(BP.exportBudgetJson(fixtures.budget.rows));
  assert.match(json.disclaimer, /editable planning estimate/i);
  assert.equal(json.tool, 'budget-planner');

  const defaults = BP.getDefaultAssumptions();
  assert.ok(defaults.length >= 5);
  for (const row of defaults) {
    assert.equal(Common.isSafePublicHttpsUrl(row.sourceUrl), true, `unsafe default sourceUrl: ${row.sourceUrl}`);
  }

  const example = BP.getExampleOutput();
  assert.ok(example.result.totals.totalMonthlyUsd > 0);
});

test('budget-planner: caps huge finite inputs (1e305) so monthlyCostUsd, totals, CSV, and JSON remain finite and consistent', () => {
  const result = BP.calculateBudget([
    {
      id: 'huge-row',
      label: 'Huge Price Test',
      unitPriceUsd: 1e305,
      freeTierUnits: 0,
      unitsPerDeliverable: 1,
      deliverablesPerMonth: 1
    }
  ]);

  assert.equal(Number.isFinite(result.items[0].monthlyCostUsd), true);
  assert.equal(Number.isFinite(result.totals.totalMonthlyUsd), true);
  assert.equal(Number.isFinite(result.totals.totalAnnualUsd), true);
  assert.equal(result.totals.totalMonthlyUsd, result.items[0].monthlyCostUsd);
  assert.ok(result.warnings.some((w) => /safety cap/i.test(w)));

  const csv = BP.exportBudgetCsv(result);
  assert.equal(csv.includes('Infinity'), false);

  const jsonParsed = JSON.parse(BP.exportBudgetJson(result));
  assert.equal(typeof jsonParsed.items[0].monthlyCostUsd, 'number');
  assert.equal(typeof jsonParsed.totals.totalMonthlyUsd, 'number');
});
