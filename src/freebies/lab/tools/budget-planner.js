(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./common.js'));
  } else {
    root.RiverLab = root.RiverLab || {};
    root.RiverLab.BudgetPlanner = factory(root.RiverLab.Common);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (Common) {
  'use strict';

  var DISCLAIMER =
    'Editable planning estimate based on dated user assumptions — not guaranteed vendor pricing, live quotes, or projected ROI.';
  var MAX_BUDGET_INPUT = 1e12;

  function parseNonNegativeNumber(raw, fieldLabel, rowLabel, warnings) {
    if (raw === '' || raw === null || raw === undefined) {
      return 0;
    }
    var num = typeof raw === 'number' ? raw : Number(String(raw).trim());
    if (!Number.isFinite(num) || num < 0) {
      warnings.push(
        'Row "' + rowLabel + '" had an invalid or negative "' + fieldLabel + '" (' + String(raw) + '); treated safely as 0.'
      );
      return 0;
    }
    if (num > MAX_BUDGET_INPUT) {
      warnings.push(
        'Row "' + rowLabel + '" "' + fieldLabel + '" (' + String(raw) + ') exceeded the finite safety cap (' + MAX_BUDGET_INPUT + '); clamped to ' + MAX_BUDGET_INPUT + '.'
      );
      return MAX_BUDGET_INPUT;
    }
    return num;
  }

  function roundCurrency(val) {
    if (!Number.isFinite(val)) return 0;
    var scaled = (val + Number.EPSILON) * 10000;
    if (!Number.isFinite(scaled)) {
      return val;
    }
    var rounded = Math.round(scaled) / 10000;
    return Number.isFinite(rounded) ? rounded : val;
  }

  function normalizeRow(rawRow, index, warnings) {
    var src = rawRow && typeof rawRow === 'object' ? rawRow : {};
    var label = typeof src.label === 'string' && src.label.trim() ? src.label.trim() : 'Line item ' + (index + 1);
    var id = typeof src.id === 'string' && src.id.trim() ? src.id.trim() : 'item-' + (index + 1);
    var category = typeof src.category === 'string' && src.category.trim() ? src.category.trim() : 'General';
    var unitName = typeof src.unitName === 'string' && src.unitName.trim() ? src.unitName.trim() : 'units';
    var referenceDate = typeof src.referenceDate === 'string' && src.referenceDate.trim() ? src.referenceDate.trim() : 'Undated';
    var sourceLabel = typeof src.sourceLabel === 'string' && src.sourceLabel.trim() ? src.sourceLabel.trim() : 'User assumption';
    var rawUrl = typeof src.sourceUrl === 'string' ? src.sourceUrl.trim() : '';
    var safeSourceUrl = Common.isSafePublicHttpsUrl(rawUrl) ? rawUrl : '';
    if (rawUrl && !safeSourceUrl) {
      warnings.push('Row "' + label + '" sourceUrl rejected by safe public HTTPS policy.');
    }

    return {
      id: id,
      category: category,
      label: label,
      unitName: unitName,
      unitPriceUsd: parseNonNegativeNumber(src.unitPriceUsd, 'unitPriceUsd', label, warnings),
      freeTierUnits: parseNonNegativeNumber(src.freeTierUnits, 'freeTierUnits', label, warnings),
      unitsPerDeliverable: parseNonNegativeNumber(src.unitsPerDeliverable, 'unitsPerDeliverable', label, warnings),
      deliverablesPerMonth: parseNonNegativeNumber(src.deliverablesPerMonth, 'deliverablesPerMonth', label, warnings),
      referenceDate: referenceDate,
      sourceLabel: sourceLabel,
      sourceUrl: safeSourceUrl
    };
  }

  function calculateBudget(rowsInput) {
    var rows = Array.isArray(rowsInput) ? rowsInput : [];
    var warnings = [];
    var items = [];

    var totalMonthlyUsd = 0;
    var totalMonthlyUnits = 0;
    var totalBillableUnits = 0;
    var totalFreeTierApplied = 0;
    var totalDeliverablesPerMonth = 0;

    for (var i = 0; i < rows.length; i++) {
      var row = normalizeRow(rows[i], i, warnings);
      var monthlyUnits = roundCurrency(row.unitsPerDeliverable * row.deliverablesPerMonth);
      var freeTierApplied = roundCurrency(Math.min(monthlyUnits, row.freeTierUnits));
      var billableUnits = roundCurrency(Math.max(0, monthlyUnits - row.freeTierUnits));
      var monthlyCostUsd = roundCurrency(billableUnits * row.unitPriceUsd);
      var costPerDeliverableUsd = row.deliverablesPerMonth > 0
        ? roundCurrency(monthlyCostUsd / row.deliverablesPerMonth)
        : 0;

      totalMonthlyUsd += monthlyCostUsd;
      totalMonthlyUnits += monthlyUnits;
      totalBillableUnits += billableUnits;
      totalFreeTierApplied += freeTierApplied;
      totalDeliverablesPerMonth += row.deliverablesPerMonth;

      items.push({
        id: row.id,
        category: row.category,
        label: row.label,
        unitName: row.unitName,
        unitPriceUsd: row.unitPriceUsd,
        freeTierUnits: row.freeTierUnits,
        unitsPerDeliverable: row.unitsPerDeliverable,
        deliverablesPerMonth: row.deliverablesPerMonth,
        referenceDate: row.referenceDate,
        sourceLabel: row.sourceLabel,
        sourceUrl: row.sourceUrl,
        monthlyUnits: monthlyUnits,
        freeTierApplied: freeTierApplied,
        billableUnits: billableUnits,
        monthlyCostUsd: monthlyCostUsd,
        costPerDeliverableUsd: costPerDeliverableUsd
      });
    }

    totalMonthlyUsd = roundCurrency(totalMonthlyUsd);
    var totalAnnualUsd = roundCurrency(totalMonthlyUsd * 12);

    return {
      disclaimer: DISCLAIMER,
      items: items,
      totals: {
        rowCount: items.length,
        totalMonthlyUnits: roundCurrency(totalMonthlyUnits),
        totalFreeTierApplied: roundCurrency(totalFreeTierApplied),
        totalBillableUnits: roundCurrency(totalBillableUnits),
        totalDeliverablesPerMonth: roundCurrency(totalDeliverablesPerMonth),
        totalMonthlyUsd: totalMonthlyUsd,
        totalAnnualUsd: totalAnnualUsd
      },
      warnings: warnings
    };
  }

  function exportBudgetCsv(rowsOrResult) {
    var result = rowsOrResult && Array.isArray(rowsOrResult.items) && rowsOrResult.totals
      ? rowsOrResult
      : calculateBudget(rowsOrResult);

    var header = [
      'ID',
      'Category',
      'Label',
      'Unit',
      'Unit Price (USD)',
      'Free Tier Units',
      'Units / Deliverable',
      'Deliverables / Month',
      'Monthly Units',
      'Free Tier Applied',
      'Billable Units',
      'Monthly Cost (USD)',
      'Cost / Deliverable (USD)',
      'Reference Date',
      'Source Label',
      'Source URL'
    ];

    var lines = [header.map(Common.escapeCsvCell).join(',')];

    for (var i = 0; i < result.items.length; i++) {
      var item = result.items[i];
      var cols = [
        item.id,
        item.category,
        item.label,
        item.unitName,
        item.unitPriceUsd,
        item.freeTierUnits,
        item.unitsPerDeliverable,
        item.deliverablesPerMonth,
        item.monthlyUnits,
        item.freeTierApplied,
        item.billableUnits,
        item.monthlyCostUsd.toFixed(2),
        item.costPerDeliverableUsd.toFixed(4),
        item.referenceDate,
        item.sourceLabel,
        item.sourceUrl
      ];
      lines.push(cols.map(Common.escapeCsvCell).join(','));
    }

    lines.push([
      'TOTAL',
      'Summary',
      'Monthly & Annual Estimate',
      '',
      '',
      '',
      '',
      result.totals.totalDeliverablesPerMonth,
      result.totals.totalMonthlyUnits,
      result.totals.totalFreeTierApplied,
      result.totals.totalBillableUnits,
      result.totals.totalMonthlyUsd.toFixed(2),
      '',
      '',
      'Planning estimate only',
      ''
    ].map(Common.escapeCsvCell).join(','));

    lines.push([
      'NOTE',
      'Disclaimer',
      result.disclaimer
    ].map(Common.escapeCsvCell).join(','));

    return lines.join('\n') + '\n';
  }

  function exportBudgetJson(rowsOrResult) {
    var result = rowsOrResult && Array.isArray(rowsOrResult.items) && rowsOrResult.totals
      ? rowsOrResult
      : calculateBudget(rowsOrResult);

    return JSON.stringify({
      schema_version: '1.0.0',
      tool: 'budget-planner',
      disclaimer: result.disclaimer,
      totals: result.totals,
      items: result.items,
      warnings: result.warnings
    }, null, 2);
  }

  function getDefaultAssumptions() {
    return [
      {
        id: 'text-llm-drafting',
        category: 'Language Model API',
        label: 'Script & outline drafting (editable assumption, per 1K tokens)',
        unitName: '1K tokens',
        unitPriceUsd: 0.002,
        freeTierUnits: 0,
        unitsPerDeliverable: 12,
        deliverablesPerMonth: 20,
        referenceDate: '2026-11-28',
        sourceLabel: 'OpenAI API Pricing (verify current rates)',
        sourceUrl: 'https://openai.com/api/pricing/'
      },
      {
        id: 'claude-review-pass',
        category: 'Language Model API',
        label: 'Editorial & structured JSON check (editable assumption, per 1K tokens)',
        unitName: '1K tokens',
        unitPriceUsd: 0.003,
        freeTierUnits: 0,
        unitsPerDeliverable: 8,
        deliverablesPerMonth: 20,
        referenceDate: '2026-11-28',
        sourceLabel: 'Anthropic Pricing (verify current rates)',
        sourceUrl: 'https://www.anthropic.com/pricing'
      },
      {
        id: 'gemini-free-tier',
        category: 'Multimodal API',
        label: 'Caption / transcript cleanup (editable assumption, per 1K tokens)',
        unitName: '1K tokens',
        unitPriceUsd: 0.0005,
        freeTierUnits: 150,
        unitsPerDeliverable: 10,
        deliverablesPerMonth: 20,
        referenceDate: '2026-11-28',
        sourceLabel: 'Google AI Studio / Gemini Pricing (verify current rates)',
        sourceUrl: 'https://ai.google.dev/pricing'
      },
      {
        id: 'voice-narration',
        category: 'Audio / TTS',
        label: 'Voiceover narration (editable assumption, per 1K characters)',
        unitName: '1K chars',
        unitPriceUsd: 0.22,
        freeTierUnits: 10,
        unitsPerDeliverable: 1.5,
        deliverablesPerMonth: 12,
        referenceDate: '2026-11-28',
        sourceLabel: 'ElevenLabs Pricing (verify current rates)',
        sourceUrl: 'https://elevenlabs.io/pricing'
      },
      {
        id: 'cloud-gpu-render',
        category: 'GPU Compute',
        label: 'On-demand GPU batch render (editable assumption, per GPU minute)',
        unitName: 'GPU minutes',
        unitPriceUsd: 0.015,
        freeTierUnits: 0,
        unitsPerDeliverable: 15,
        deliverablesPerMonth: 8,
        referenceDate: '2026-11-28',
        sourceLabel: 'RunPod Pricing (verify current rates)',
        sourceUrl: 'https://runpod.io/pricing'
      },
      {
        id: 'serverless-worker-jobs',
        category: 'Serverless Compute',
        label: 'Batch media preprocessing (editable assumption, per compute minute)',
        unitName: 'compute mins',
        unitPriceUsd: 0.01,
        freeTierUnits: 100,
        unitsPerDeliverable: 6,
        deliverablesPerMonth: 20,
        referenceDate: '2026-11-28',
        sourceLabel: 'Modal Pricing (verify current rates)',
        sourceUrl: 'https://modal.com/pricing'
      }
    ];
  }

  function getExampleOutput() {
    var result = calculateBudget(getDefaultAssumptions());
    return {
      result: result,
      csv: exportBudgetCsv(result),
      json: exportBudgetJson(result)
    };
  }

  return {
    DISCLAIMER: DISCLAIMER,
    calculateBudget: calculateBudget,
    exportBudgetCsv: exportBudgetCsv,
    exportBudgetJson: exportBudgetJson,
    getDefaultAssumptions: getDefaultAssumptions,
    getExampleOutput: getExampleOutput
  };
}));
