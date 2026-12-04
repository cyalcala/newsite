'use strict';

const fs = require('node:fs');
const path = require('node:path');

const PromptBuilder = require('./tools/prompt-builder.js');
const ShotList = require('./tools/shot-list.js');
const TemplateValidator = require('./tools/template-validator.js');
const StackMatcher = require('./tools/stack-matcher.js');
const CaptionValidator = require('./tools/caption-validator.js');
const BudgetPlanner = require('./tools/budget-planner.js');

const TITLE_SUFFIX = ' — AI Freebies River · Cyrus Alcala';

function escapeHtml(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildCssList() {
  const list = [];
  if (fs.existsSync(path.join(__dirname, '../river.css'))) {
    list.push('/freebies/river.css');
  }
  list.push('/freebies/lab/lab.css');
  return list;
}

function buildJsList(toolScripts) {
  const list = [];
  if (fs.existsSync(path.join(__dirname, '../river.js'))) {
    list.push('/freebies/river.js');
  }
  list.push('/freebies/lab/tools/common.js');
  for (const scriptPath of toolScripts) {
    list.push(scriptPath);
  }
  list.push('/freebies/lab/lab.js');
  return list;
}

const LAB_TOOLS = [
  {
    id: 'prompt-builder',
    path: '/freebies/lab/prompt-builder/',
    shortLabel: 'L1 · Prompt Builder',
    title: 'Structured Prompt Builder',
    summary: 'Compose role, context, task, constraints, output schema, and {{variable}} placeholders into Plain Text, Markdown, or JSON.',
    outcome: 'Ready-to-paste structured prompt with resolved/unresolved variable checks.',
    script: '/freebies/lab/tools/prompt-builder.js'
  },
  {
    id: 'shot-list',
    path: '/freebies/lab/shot-list/',
    shortLabel: 'L2 · Shot-List Composer',
    title: 'Cinematic Shot-List & Image/Video Prompt Composer',
    summary: 'Build multi-shot sequences with framing, camera movement, lighting, lens style, negative constraints, aspect ratio, and runtime totals.',
    outcome: 'Per-shot image/video prompts plus Markdown table and JSON export.',
    script: '/freebies/lab/tools/shot-list.js'
  },
  {
    id: 'template-validator',
    path: '/freebies/lab/template-validator/',
    shortLabel: 'L3 · Template & Schema Validator',
    title: 'Template Variable Tester & JSON Schema Validator',
    summary: 'Detect missing or unused {{variables}} with single-pass rendering and validate JSON payloads against bounded JSON Schema rules.',
    outcome: 'Exact path/keyword error list and prototype-pollution-safe report.',
    script: '/freebies/lab/tools/template-validator.js'
  },
  {
    id: 'stack-matcher',
    path: '/freebies/lab/stack-matcher/',
    shortLabel: 'L4 · AI Stack Matcher',
    title: 'Deterministic AI Stack Matcher',
    summary: 'Filter published catalog entries by journey, free-access type, hardware/phone support, skill level, and commercial terms with shareable URLs.',
    outcome: 'Transparent, non-AI match reasons with upfront cost and account disclosures.',
    script: '/freebies/lab/tools/stack-matcher.js'
  },
  {
    id: 'caption-validator',
    path: '/freebies/lab/caption-validator/',
    shortLabel: 'L5 · Caption & SRT Validator',
    title: 'Caption & SRT Validator / Formatter',
    summary: 'Check SRT, VTT, and double-newline caption blocks for sequence gaps, syntax errors, overlaps, reading speed (CPS), and line length.',
    outcome: 'Validated diagnostics plus renumbered, shifted, wrapped .srt download.',
    script: '/freebies/lab/tools/caption-validator.js'
  },
  {
    id: 'budget-planner',
    path: '/freebies/lab/budget-planner/',
    shortLabel: 'L6 · Budget Planner',
    title: 'AI Production Budget Planner',
    summary: 'Model monthly and annual production costs from editable, dated assumptions linked to official vendor pricing pages.',
    outcome: 'Per-deliverable unit math with formula-safe CSV and JSON exports.',
    script: '/freebies/lab/tools/budget-planner.js'
  }
];

function renderBreadcrumb(currentLabel) {
  return `
    <nav class="lab-breadcrumb" aria-label="Breadcrumb">
      <a href="/freebies/">AI Freebies River</a>
      <span aria-hidden="true">/</span>
      <a href="/freebies/lab/">AI Lab</a>
      ${currentLabel ? `<span aria-hidden="true">/</span><span>${escapeHtml(currentLabel)}</span>` : ''}
    </nav>`;
}

function renderToolSwitcher(activePath) {
  const hubLink = `<a class="lab-switcher-link" href="/freebies/lab/"${activePath === '/freebies/lab/' ? ' aria-current="page"' : ''}>All 6 Lab Tools</a>`;
  const toolLinks = LAB_TOOLS.map((tool) => {
    const isCurrent = activePath === tool.path;
    return `<a class="lab-switcher-link" href="${escapeAttr(tool.path)}"${isCurrent ? ' aria-current="page"' : ''}>${escapeHtml(tool.shortLabel)}</a>`;
  }).join('');
  return `<nav class="lab-switcher" aria-label="AI Lab tool switcher">${hubLink}${toolLinks}</nav>`;
}

function renderSelectOptions(values, selected) {
  return values.map((val) => (
    `<option value="${escapeAttr(val)}"${val === selected ? ' selected' : ''}>${escapeHtml(val)}</option>`
  )).join('');
}

function buildHubPage() {
  const cardsHtml = LAB_TOOLS.map((tool) => `
    <article class="lab-card">
      <div>
        <span class="lab-eyebrow">${escapeHtml(tool.shortLabel)}</span>
        <h2>${escapeHtml(tool.title)}</h2>
        <p>${escapeHtml(tool.summary)}</p>
        <p class="lab-card-meta"><strong>Output:</strong> ${escapeHtml(tool.outcome)}</p>
      </div>
      <a class="lab-card-link" href="${escapeAttr(tool.path)}">Open ${escapeHtml(tool.title)}</a>
    </article>`).join('');

  const deferredCandidates = [
    {
      name: 'Storyboard Planner with Local Export',
      reason: 'Deferred to Phase 2 so L2 Shot-List Composer stays fast on mobile without multi-panel canvas weight.'
    },
    {
      name: 'Prompt Comparison & Version Diff',
      reason: 'Deferred to Phase 2; L1 Prompt Builder and L3 Template Validator cover core authoring and validation first.'
    },
    {
      name: 'Aspect-Ratio & Resolution Calculator',
      reason: 'Deferred to Phase 2; standard aspect ratios (16:9, 9:16, 1:1, 4:5, 21:9) are built directly into L2.'
    },
    {
      name: 'Batch Browser Image Resize / Compress',
      reason: 'Deferred to Phase 2 pending mobile memory benchmarking across mid-range Android browsers.'
    },
    {
      name: 'Workflow JSON Validator & Recipe Exporter',
      reason: 'Deferred to Phase 2 until upstream n8n/ComfyUI recipe schemas are pinned alongside M3 kits.'
    },
    {
      name: 'Local Model Memory Estimate',
      reason: 'Deferred to Phase 2 to keep quantization/KV-cache assumptions transparent and verified before publishing.'
    },
    {
      name: 'Approximate Token Length Estimator',
      reason: 'Deferred to Phase 2 because tokenizer vocabularies vary significantly across model families.'
    },
    {
      name: 'Local Transcription / Background Removal',
      reason: 'Deferred to Phase 2 pending model license, WASM asset size, and mobile performance checks.'
    }
  ];

  const deferredHtml = deferredCandidates.map((item) => `
    <div class="lab-list-item">
      <h3>${escapeHtml(item.name)}</h3>
      <p>${escapeHtml(item.reason)}</p>
    </div>`).join('');

  return {
    path: '/freebies/lab/',
    layout: 'river',
    title: 'AI Lab — 6 Browser-First Deterministic Tools',
    description: 'Six free, browser-first AI production utilities: prompt builder, shot-list composer, template and JSON schema validator, stack matcher, caption validator, and budget planner.',
    titleSuffix: TITLE_SUFFIX,
    css: buildCssList(),
    js: buildJsList([]),
    body: `
      <div class="lab-shell">
        ${renderBreadcrumb('')}
        <section class="lab-hero">
          <span class="lab-eyebrow">AI LAB · DETERMINISTIC WORKBENCH</span>
          <h1>AI Lab: Practical Browser-First Tools</h1>
          <p><a href="/freebies/toolkit/">Get the five installable River tools</a></p>
          <p>Turn AI Freebies River workflows into copy-ready prompts, shot lists, validated schemas, clean captions, and transparent budgets — directly in your browser.</p>
          <ul class="lab-promise-list">
            <li>Zero server uploads</li>
            <li>Zero API keys or LLM calls</li>
            <li>Zero account required</li>
            <li>Keyboard &amp; mobile friendly</li>
          </ul>
        </section>

        ${renderToolSwitcher('/freebies/lab/')}

        <section aria-label="Available AI Lab utilities">
          <div class="lab-grid">${cardsHtml}</div>
        </section>

        <section class="lab-deferred-section" aria-labelledby="l7-deferred-heading">
          <span class="lab-eyebrow">TRANSPARENT ROADMAP · L7 PHASE-TWO CANDIDATES</span>
          <h2 id="l7-deferred-heading">Deferred Phase-Two Tools</h2>
          <p>To keep the initial launch fast, lightweight, and reliable on phones and low-bandwidth connections, these candidate tools are intentionally deferred from MVP:</p>
          <div class="lab-deferred-grid">${deferredHtml}</div>
        </section>
      </div>`
  };
}

function buildPromptBuilderPage() {
  const sample = PromptBuilder.getSamplePrompt();
  const example = PromptBuilder.getExampleOutput();

  return {
    path: '/freebies/lab/prompt-builder/',
    layout: 'river',
    title: 'Structured Prompt Builder (L1)',
    description: 'Compose role, context, task, constraints, output schema, and {{variable}} placeholders deterministically in your browser.',
    titleSuffix: TITLE_SUFFIX,
    css: buildCssList(),
    js: buildJsList(['/freebies/lab/tools/prompt-builder.js']),
    body: `
      <div class="lab-shell">
        ${renderBreadcrumb('Prompt Builder')}
        <section class="lab-hero">
          <span class="lab-eyebrow">L1 · DETERMINISTIC PROMPT BUILDER</span>
          <h1>Structured Prompt Builder</h1>
          <p><a href="/freebies/lab/prompt-builder/pocket-guide/">Start with a worked example in the AI Pocket Guide</a></p>
          <p>Organize role, context, task, constraints, and output schema with safe single-pass <code>{{variable}}</code> substitution. Substituted values are never re-expanded.</p>
        </section>

        ${renderToolSwitcher('/freebies/lab/prompt-builder/')}

        <section class="lab-workspace" data-lab-tool="prompt-builder" aria-label="Structured Prompt Builder workspace">
          <div class="lab-panel">
            <div class="lab-panel-header">
              <h2>1. Prompt Structure &amp; Variables</h2>
              <div class="lab-toolbar">
                <button type="button" class="lab-btn" data-lab-action="load-sample">Load sample</button>
                <button type="button" class="lab-btn" data-lab-action="reset">Reset</button>
              </div>
            </div>

            <div class="lab-field">
              <label class="lab-label" for="l1-role">Role</label>
              <textarea class="lab-textarea" id="l1-role" rows="2">${escapeHtml(sample.role)}</textarea>
            </div>
            <div class="lab-field">
              <label class="lab-label" for="l1-context">Context</label>
              <textarea class="lab-textarea" id="l1-context" rows="2">${escapeHtml(sample.context)}</textarea>
            </div>
            <div class="lab-field">
              <label class="lab-label" for="l1-task">Task</label>
              <textarea class="lab-textarea" id="l1-task" rows="3">${escapeHtml(sample.task)}</textarea>
            </div>
            <div class="lab-field">
              <label class="lab-label" for="l1-constraints">Constraints (one per line)</label>
              <textarea class="lab-textarea" id="l1-constraints" rows="3">${escapeHtml(sample.constraints)}</textarea>
            </div>
            <div class="lab-field-row">
              <div class="lab-field">
                <label class="lab-label" for="l1-format">Output format</label>
                <select class="lab-select" id="l1-format">
                  ${renderSelectOptions(PromptBuilder.OUTPUT_FORMATS, sample.outputFormat)}
                </select>
              </div>
            </div>
            <div class="lab-field">
              <label class="lab-label" for="l1-schema">Output schema or template notes</label>
              <textarea class="lab-textarea lab-textarea-mono" id="l1-schema" rows="4">${escapeHtml(sample.outputSchema)}</textarea>
            </div>

            <div class="lab-field">
              <span class="lab-label">Detected {{variables}}</span>
              <div data-lab-el="l1-var-inputs"></div>
            </div>
          </div>

          <div class="lab-panel">
            <div class="lab-panel-header">
              <h2>2. Compiled Output</h2>
            </div>
            <div class="lab-status" data-lab-status role="status" aria-live="polite" aria-atomic="true">Ready — compiled locally in your browser.</div>
            <div class="lab-badge-row" data-lab-el="l1-var-status"></div>
            <div class="lab-toolbar" role="group" aria-label="Output format preview">
              <button type="button" class="lab-btn lab-btn-tab" data-lab-tab="markdown" aria-pressed="true">Markdown</button>
              <button type="button" class="lab-btn lab-btn-tab" data-lab-tab="plain_text" aria-pressed="false">Plain Text</button>
              <button type="button" class="lab-btn lab-btn-tab" data-lab-tab="json" aria-pressed="false">JSON</button>
            </div>
            <div class="lab-toolbar">
              <button type="button" class="lab-btn lab-btn-primary" data-lab-action="copy">Copy output</button>
              <button type="button" class="lab-btn" data-lab-action="download-txt">Download .txt</button>
              <button type="button" class="lab-btn" data-lab-action="download-md">Download .md</button>
              <button type="button" class="lab-btn" data-lab-action="download-json">Download .json</button>
            </div>
            <pre class="lab-pre" data-lab-el="l1-output" tabindex="0" role="region" aria-label="Compiled prompt output">${escapeHtml(example.markdown)}</pre>
          </div>
        </section>

        <section class="lab-example-box" aria-labelledby="l1-example-heading">
          <h2 id="l1-example-heading">Real Example Output (Plain Text Compilation)</h2>
          <p>Generated deterministically from the built-in sample prompt with all 3 placeholders resolved:</p>
          <pre class="lab-pre" tabindex="0" role="region" aria-label="Example compiled prompt output">${escapeHtml(example.plainText)}</pre>
        </section>
      </div>`
  };
}

function buildShotListPage() {
  const sample = ShotList.getSampleShotList();
  const example = ShotList.getExampleOutput();

  return {
    path: '/freebies/lab/shot-list/',
    layout: 'river',
    title: 'Cinematic Shot-List Composer (L2)',
    description: 'Plan multi-shot image and video prompt sequences with camera movement, lighting, negative constraints, aspect ratio, and total runtime.',
    titleSuffix: TITLE_SUFFIX,
    css: buildCssList(),
    js: buildJsList(['/freebies/lab/tools/shot-list.js']),
    body: `
      <div class="lab-shell">
        ${renderBreadcrumb('Shot-List Composer')}
        <section class="lab-hero">
          <span class="lab-eyebrow">L2 · SHOT-LIST &amp; PROMPT COMPOSER</span>
          <h1>Cinematic Shot-List &amp; Image/Video Prompt Composer</h1>
          <p>Structure shots with consistent framing, camera movement, lighting, aspect ratios, and negative constraints. Calculates shot count and total runtime locally.</p>
        </section>

        ${renderToolSwitcher('/freebies/lab/shot-list/')}

        <section class="lab-workspace" data-lab-tool="shot-list" aria-label="Shot-List Composer workspace">
          <div class="lab-panel">
            <div class="lab-panel-header">
              <h2>1. Sequence &amp; Shots</h2>
              <div class="lab-toolbar">
                <button type="button" class="lab-btn" data-lab-action="load-sample">Load sample</button>
                <button type="button" class="lab-btn" data-lab-action="reset">Reset</button>
              </div>
            </div>

            <div class="lab-field-row">
              <div class="lab-field">
                <label class="lab-label" for="l2-title">Project title</label>
                <input class="lab-input" id="l2-title" type="text" value="${escapeAttr(sample.projectTitle)}">
              </div>
              <div class="lab-field">
                <label class="lab-label" for="l2-ratio">Default aspect ratio</label>
                <select class="lab-select" id="l2-ratio">
                  ${renderSelectOptions(ShotList.ASPECT_RATIOS, sample.defaultAspectRatio)}
                </select>
              </div>
            </div>
            <div class="lab-field">
              <label class="lab-label" for="l2-style">Global look / film style</label>
              <input class="lab-input" id="l2-style" type="text" value="${escapeAttr(sample.globalStyle)}">
            </div>

            <div data-lab-el="l2-shots"></div>

            <div class="lab-toolbar">
              <button type="button" class="lab-btn lab-btn-primary" data-lab-action="add-shot">Add shot</button>
            </div>
          </div>

          <div class="lab-panel">
            <div class="lab-panel-header">
              <h2>2. Compiled Shot Sheet</h2>
            </div>
            <div class="lab-status" data-lab-status role="status" aria-live="polite" aria-atomic="true">Ready — sequence compiled locally.</div>
            <div class="lab-metrics-bar">
              <div class="lab-metric">
                <span class="lab-metric-label">Total shots</span>
                <span class="lab-metric-value" data-lab-el="l2-total-shots">${escapeHtml(String(example.totalShots))}</span>
              </div>
              <div class="lab-metric">
                <span class="lab-metric-label">Total runtime</span>
                <span class="lab-metric-value" data-lab-el="l2-total-duration">${escapeHtml(String(example.totalDurationSeconds))}s</span>
              </div>
            </div>
            <div class="lab-toolbar" role="group" aria-label="Shot-list export format">
              <button type="button" class="lab-btn lab-btn-tab" data-lab-tab="markdown" aria-pressed="true">Markdown</button>
              <button type="button" class="lab-btn lab-btn-tab" data-lab-tab="plain_text" aria-pressed="false">Plain Text</button>
              <button type="button" class="lab-btn lab-btn-tab" data-lab-tab="json" aria-pressed="false">JSON</button>
            </div>
            <div class="lab-toolbar">
              <button type="button" class="lab-btn lab-btn-primary" data-lab-action="copy">Copy shot list</button>
              <button type="button" class="lab-btn" data-lab-action="download-md">Download .md</button>
              <button type="button" class="lab-btn" data-lab-action="download-json">Download .json</button>
            </div>
            <pre class="lab-pre" data-lab-el="l2-output" tabindex="0" role="region" aria-label="Compiled shot-list output">${escapeHtml(example.markdown)}</pre>
          </div>
        </section>

        <section class="lab-example-box" aria-labelledby="l2-example-heading">
          <h2 id="l2-example-heading">Real Example Output (Plain Text Shot Prompts)</h2>
          <p>Sample 3-shot sequence showing deterministic image and video prompts per shot:</p>
          <pre class="lab-pre" tabindex="0" role="region" aria-label="Example shot-list output">${escapeHtml(example.plainText)}</pre>
        </section>
      </div>`
  };
}

function buildTemplateValidatorPage() {
  const sample = TemplateValidator.getSampleTemplateCase();
  const example = TemplateValidator.getExampleOutput();

  return {
    path: '/freebies/lab/template-validator/',
    layout: 'river',
    title: 'Template Variable Tester & JSON Schema Validator (L3)',
    description: 'Test {{variable}} interpolation for missing or unused keys and validate JSON payloads against bounded JSON Schema rules locally.',
    titleSuffix: TITLE_SUFFIX,
    css: buildCssList(),
    js: buildJsList(['/freebies/lab/tools/template-validator.js']),
    body: `
      <div class="lab-shell">
        ${renderBreadcrumb('Template & Schema Validator')}
        <section class="lab-hero">
          <span class="lab-eyebrow">L3 · TEMPLATE &amp; JSON SCHEMA VALIDATOR</span>
          <h1>Prompt Template Tester &amp; JSON Schema Validator</h1>
          <p>Verify <code>{{variable}}</code> completeness with single-pass rendering and validate structured JSON outputs with bounded recursion and prototype-pollution guards.</p>
        </section>

        ${renderToolSwitcher('/freebies/lab/template-validator/')}

        <section class="lab-workspace" data-lab-tool="template-validator" aria-label="Template and JSON Schema validator workspace">
          <div class="lab-panel">
            <div class="lab-panel-header">
              <h2>1. Template &amp; JSON Inputs</h2>
              <div class="lab-toolbar">
                <button type="button" class="lab-btn" data-lab-action="load-sample">Load sample</button>
                <button type="button" class="lab-btn" data-lab-action="reset">Reset</button>
              </div>
            </div>

            <div class="lab-field">
              <label class="lab-label" for="l3-template">Template text (<code>{{variables}}</code>)</label>
              <textarea class="lab-textarea lab-textarea-mono" id="l3-template" rows="4">${escapeHtml(sample.template)}</textarea>
            </div>
            <div class="lab-field">
              <label class="lab-label" for="l3-variables">Variable values (JSON object)</label>
              <textarea class="lab-textarea lab-textarea-mono" id="l3-variables" rows="5">${escapeHtml(sample.variablesJson)}</textarea>
            </div>
            <div class="lab-field">
              <label class="lab-label" for="l3-data">JSON data payload to validate</label>
              <textarea class="lab-textarea lab-textarea-mono" id="l3-data" rows="6">${escapeHtml(sample.dataJson)}</textarea>
            </div>
            <div class="lab-field">
              <label class="lab-label" for="l3-schema">JSON Schema</label>
              <textarea class="lab-textarea lab-textarea-mono" id="l3-schema" rows="8">${escapeHtml(sample.schemaJson)}</textarea>
            </div>
          </div>

          <div class="lab-panel">
            <div class="lab-panel-header">
              <h2>2. Validation Results</h2>
            </div>
            <div class="lab-status" data-lab-status role="status" aria-live="polite" aria-atomic="true">Ready — validation runs locally with depth and size caps.</div>
            <div class="lab-toolbar">
              <button type="button" class="lab-btn lab-btn-primary" data-lab-action="validate">Validate now</button>
              <button type="button" class="lab-btn" data-lab-action="copy-template">Copy rendered template</button>
              <button type="button" class="lab-btn" data-lab-action="download-report">Download report .json</button>
            </div>

            <h3>Template Variable Check</h3>
            <div class="lab-badge-row" data-lab-el="l3-template-badges"></div>
            <pre class="lab-pre" data-lab-el="l3-template-output" tabindex="0" role="region" aria-label="Rendered template output">${escapeHtml(example.templateResult.rendered)}</pre>

            <h3 style="margin-top:16px">JSON Schema Check</h3>
            <div class="lab-notice lab-notice-ok" data-lab-el="l3-schema-banner">${example.schemaResult.valid ? 'Valid JSON — matches schema with 0 errors.' : 'Invalid JSON'}</div>
            <ul class="lab-list" data-lab-el="l3-schema-errors"></ul>
          </div>
        </section>

        <section class="lab-example-box" aria-labelledby="l3-example-heading">
          <h2 id="l3-example-heading">Real Example Output (Template &amp; Schema Report)</h2>
          <p>Sample output demonstrating unused-variable detection (<code>notes</code>) alongside valid schema confirmation:</p>
          <pre class="lab-pre" tabindex="0" role="region" aria-label="Example template and schema validation report">${escapeHtml(JSON.stringify({
            template_missing: example.templateResult.missingVariables,
            template_unused: example.templateResult.unusedVariables,
            schema_valid: example.schemaResult.valid,
            schema_errors: example.schemaResult.errors
          }, null, 2))}</pre>
        </section>
      </div>`
  };
}

function buildStackMatcherPage() {
  const sampleCatalog = StackMatcher.getSampleCatalog();
  const sampleFiltered = StackMatcher.filterResources(sampleCatalog, {
    journey: 'learn',
    hardware: 'no_gpu',
    skill: 'beginner'
  });

  return {
    path: '/freebies/lab/stack-matcher/',
    layout: 'river',
    title: 'Deterministic AI Stack Matcher (L4)',
    description: 'Filter published AI Freebies River catalog resources by journey, access model, hardware/phone support, skill level, and commercial terms.',
    titleSuffix: TITLE_SUFFIX,
    css: buildCssList(),
    js: buildJsList(['/freebies/lab/tools/stack-matcher.js']),
    body: `
      <div class="lab-shell">
        ${renderBreadcrumb('AI Stack Matcher')}
        <section class="lab-hero">
          <span class="lab-eyebrow">L4 · DETERMINISTIC STACK MATCHER</span>
          <h1>Find My AI Stack (Deterministic Catalog Matcher)</h1>
          <p>Filter free AI resources by goal, free-access type, hardware limits, skill level, and commercial license. Match reasons are 100% deterministic rules — never AI-generated.</p>
        </section>

        ${renderToolSwitcher('/freebies/lab/stack-matcher/')}

        <section class="lab-workspace" data-lab-tool="stack-matcher" aria-label="AI Stack Matcher workspace">
          <div class="lab-panel">
            <div class="lab-panel-header">
              <h2>1. Filter Criteria</h2>
              <div class="lab-toolbar">
                <button type="button" class="lab-btn" data-lab-action="reset">Reset</button>
              </div>
            </div>

            <div class="lab-field">
              <label class="lab-label" for="l4-q">Search keywords (max 200 chars)</label>
              <input class="lab-input" id="l4-q" type="search" maxlength="200" placeholder="e.g. python, automation, local, course">
            </div>

            <div class="lab-field-row">
              <div class="lab-field">
                <label class="lab-label" for="l4-journey">Journey / Goal</label>
                <select class="lab-select" id="l4-journey">
                  <option value="all">All journeys</option>
                  <option value="learn">Learn (courses &amp; foundations)</option>
                  <option value="create">Create (video, audio, writing)</option>
                  <option value="build">Build (repos, agents, automation)</option>
                  <option value="earn">Earn (VA, freelancing, business)</option>
                  <option value="connect">Connect (free communities)</option>
                </select>
              </div>
              <div class="lab-field">
                <label class="lab-label" for="l4-access">Access model</label>
                <select class="lab-select" id="l4-access">
                  <option value="all">All eligible free access</option>
                  <option value="osi_open_source">Open source / self-hosted</option>
                  <option value="free_hosted">Free hosted (no stated expiry)</option>
                  <option value="free_tier">Free tier / credits / freemium</option>
                  <option value="community_course">Free course / community</option>
                </select>
              </div>
            </div>

            <div class="lab-field-row">
              <div class="lab-field">
                <label class="lab-label" for="l4-hardware">Device &amp; hardware</label>
                <select class="lab-select" id="l4-hardware">
                  <option value="all">Any hardware</option>
                  <option value="phone_friendly">Phone friendly only</option>
                  <option value="no_gpu">No GPU required</option>
                  <option value="desktop_gpu">Desktop / dedicated GPU</option>
                </select>
              </div>
              <div class="lab-field">
                <label class="lab-label" for="l4-skill">Skill level</label>
                <select class="lab-select" id="l4-skill">
                  <option value="all">Any skill level</option>
                  <option value="beginner">Beginner (incl. all levels)</option>
                  <option value="intermediate">Intermediate (incl. all levels)</option>
                  <option value="advanced">Advanced (incl. all levels)</option>
                </select>
              </div>
            </div>

            <div class="lab-field">
              <label class="lab-label" for="l4-commercial">Commercial use</label>
              <select class="lab-select" id="l4-commercial">
                <option value="all">Any commercial status</option>
                <option value="allowed">Commercial use allowed</option>
                <option value="noncommercial_only">Noncommercial only</option>
              </select>
            </div>

            <div class="lab-field">
              <label class="lab-checkbox-row" for="l4-trials">
                <input type="checkbox" id="l4-trials">
                <span>Include time-limited free trials (excluded by default)</span>
              </label>
            </div>

            <div class="lab-toolbar">
              <button type="button" class="lab-btn" data-lab-action="retry-catalog">Retry live catalog</button>
              <button type="button" class="lab-btn lab-btn-primary" data-lab-action="load-sample">Load sample catalog preview</button>
              <button type="button" class="lab-btn" data-lab-action="copy-link">Copy shareable link</button>
            </div>
          </div>

          <div class="lab-panel">
            <div class="lab-panel-header">
              <h2>2. Matched Stack</h2>
            </div>
            <div class="lab-status" data-lab-status role="status" aria-live="polite" aria-atomic="true">Checking published catalog (/freebies/data/catalog.json)...</div>
            <div class="lab-notice" data-lab-el="l4-source-banner">Loading published catalog...</div>
            <p class="lab-card-meta" data-lab-el="l4-summary"></p>
            <div data-lab-el="l4-results"></div>
          </div>
        </section>

        <section class="lab-example-box" aria-labelledby="l4-example-heading">
          <h2 id="l4-example-heading">Real Example Output (Sample Filter: Learn · No GPU · Beginner)</h2>
          <p>Illustration of deterministic matching over the built-in sample dataset (always clearly distinguished from the live published catalog):</p>
          <pre class="lab-pre" tabindex="0" role="region" aria-label="Example stack matcher output">${escapeHtml(JSON.stringify(sampleFiltered.matches.map((m) => ({
            title: m.display.title,
            access_class: m.display.accessClass,
            hardware: m.display.gpuRequired,
            license: m.display.licenseSpdx,
            match_reasons: m.matchReasons
          })), null, 2))}</pre>
        </section>
      </div>`
  };
}

function buildCaptionValidatorPage() {
  const sample = CaptionValidator.getSampleCaptions();
  const example = CaptionValidator.getExampleOutput();

  return {
    path: '/freebies/lab/caption-validator/',
    layout: 'river',
    title: 'Caption & SRT Validator and Formatter (L5)',
    description: 'Validate .srt, .vtt, and double-newline caption blocks for timecode syntax, overlaps, CPS reading speed, and line length, then auto-format to SRT.',
    titleSuffix: TITLE_SUFFIX,
    css: buildCssList(),
    js: buildJsList(['/freebies/lab/tools/caption-validator.js']),
    body: `
      <div class="lab-shell">
        ${renderBreadcrumb('Caption & SRT Validator')}
        <section class="lab-hero">
          <span class="lab-eyebrow">L5 · CAPTION &amp; SRT VALIDATOR</span>
          <h1>Caption / SRT Validator &amp; Formatter</h1>
          <p>Check <code>.srt</code>, <code>.vtt</code>, and plain double-newline caption blocks for skipped indices, invalid timestamps, overlaps, high reading speed (&gt;20 CPS), and long lines (&gt;42 chars).</p>
        </section>

        ${renderToolSwitcher('/freebies/lab/caption-validator/')}

        <section class="lab-workspace" data-lab-tool="caption-validator" aria-label="Caption validator workspace">
          <div class="lab-panel">
            <div class="lab-panel-header">
              <h2>1. Caption Input &amp; Formatting Options</h2>
              <div class="lab-toolbar">
                <button type="button" class="lab-btn" data-lab-action="load-sample">Load sample</button>
                <button type="button" class="lab-btn" data-lab-action="reset">Reset</button>
              </div>
            </div>

            <div class="lab-field">
              <label class="lab-label" for="l5-input">Paste .srt, .vtt, or double-newline caption text</label>
              <textarea class="lab-textarea lab-textarea-mono" id="l5-input" rows="10">${escapeHtml(sample)}</textarea>
            </div>

            <div class="lab-field-row">
              <div class="lab-field">
                <label class="lab-label" for="l5-shift">Time shift (milliseconds)</label>
                <input class="lab-input" id="l5-shift" type="number" step="100" value="0">
                <span class="lab-help">Negative shifts clamp safely at 00:00:00,000 with a warning.</span>
              </div>
              <div class="lab-field">
                <span class="lab-label">Line wrapping</span>
                <label class="lab-checkbox-row" for="l5-wrap">
                  <input type="checkbox" id="l5-wrap" checked>
                  <span>Wrap lines to &lt;= 42 characters</span>
                </label>
              </div>
            </div>

            <div class="lab-toolbar">
              <button type="button" class="lab-btn" data-lab-action="validate">Validate only</button>
              <button type="button" class="lab-btn lab-btn-primary" data-lab-action="format">Auto-format to SRT</button>
            </div>
          </div>

          <div class="lab-panel">
            <div class="lab-panel-header">
              <h2>2. Diagnostics &amp; Normalized SRT</h2>
            </div>
            <div class="lab-status" data-lab-status role="status" aria-live="polite" aria-atomic="true">Ready — validation runs locally in your browser.</div>

            <div class="lab-metrics-bar">
              <div class="lab-metric">
                <span class="lab-metric-label">Cues</span>
                <span class="lab-metric-value" data-lab-el="l5-cues">${escapeHtml(String(example.validation.cueCount))}</span>
              </div>
              <div class="lab-metric">
                <span class="lab-metric-label">Errors</span>
                <span class="lab-metric-value" data-lab-el="l5-errors">${escapeHtml(String(example.validation.errorCount))}</span>
              </div>
              <div class="lab-metric">
                <span class="lab-metric-label">Warnings</span>
                <span class="lab-metric-value" data-lab-el="l5-warnings">${escapeHtml(String(example.validation.warningCount))}</span>
              </div>
              <div class="lab-metric">
                <span class="lab-metric-label">Timeline end</span>
                <span class="lab-metric-value" data-lab-el="l5-duration">${escapeHtml((example.validation.totalDurationMs / 1000).toFixed(1))}s</span>
              </div>
            </div>

            <h3>Diagnostics</h3>
            <ul class="lab-list" data-lab-el="l5-diagnostics"></ul>

            <div class="lab-toolbar" style="margin-top:16px">
              <button type="button" class="lab-btn lab-btn-primary" data-lab-action="copy">Copy formatted SRT</button>
              <button type="button" class="lab-btn" data-lab-action="download-srt">Download .srt</button>
            </div>
            <pre class="lab-pre" data-lab-el="l5-output" tabindex="0" role="region" aria-label="Formatted SRT caption output">${escapeHtml(example.formatted.srt)}</pre>
          </div>
        </section>

        <section class="lab-example-box" aria-labelledby="l5-example-heading">
          <h2 id="l5-example-heading">Real Example Output (Sample Error Detection &amp; Auto-Fix)</h2>
          <p>Sample input intentionally includes skipped index <code>3</code>, an overlapping start time, and long lines; auto-format renumbers sequentially and wraps lines to &lt;= 42 chars:</p>
          <pre class="lab-pre" tabindex="0" role="region" aria-label="Example formatted SRT caption output">${escapeHtml(example.formatted.srt)}</pre>
        </section>
      </div>`
  };
}

function buildBudgetPlannerPage() {
  const example = BudgetPlanner.getExampleOutput();

  return {
    path: '/freebies/lab/budget-planner/',
    layout: 'river',
    title: 'AI Production Budget Planner (L6)',
    description: 'Estimate monthly and annual AI production spend using editable, dated assumptions linked to official vendor pricing pages, with CSV and JSON exports.',
    titleSuffix: TITLE_SUFFIX,
    css: buildCssList(),
    js: buildJsList(['/freebies/lab/tools/budget-planner.js']),
    body: `
      <div class="lab-shell">
        ${renderBreadcrumb('Budget Planner')}
        <section class="lab-hero">
          <span class="lab-eyebrow">L6 · AI PRODUCTION BUDGET PLANNER</span>
          <h1>AI Production Budget Planner</h1>
          <p>Model usage, free-tier deductions, monthly spend, and per-deliverable costs using transparent, editable assumptions. Verify current rates directly on each vendor’s official pricing page.</p>
        </section>

        ${renderToolSwitcher('/freebies/lab/budget-planner/')}

        <section class="lab-workspace lab-workspace-stack" data-lab-tool="budget-planner" aria-label="AI Production Budget Planner workspace">
          <div class="lab-panel">
            <div class="lab-panel-header">
              <h2>Editable Dated Assumptions</h2>
              <div class="lab-toolbar">
                <button type="button" class="lab-btn" data-lab-action="add-row">Add assumption row</button>
                <button type="button" class="lab-btn" data-lab-action="load-sample">Load default assumptions</button>
                <button type="button" class="lab-btn" data-lab-action="reset">Reset</button>
              </div>
            </div>

            <div class="lab-notice lab-notice-warn">
              <strong>Planning Estimate Disclaimer:</strong> ${escapeHtml(BudgetPlanner.DISCLAIMER)}
            </div>

            <div class="lab-status" data-lab-status role="status" aria-live="polite" aria-atomic="true">Ready — calculations run locally with your editable assumptions.</div>

            <div class="lab-metrics-bar">
              <div class="lab-metric">
                <span class="lab-metric-label">Estimated monthly total</span>
                <span class="lab-metric-value" data-lab-el="l6-monthly-total">$${escapeHtml(example.result.totals.totalMonthlyUsd.toFixed(2))}</span>
              </div>
              <div class="lab-metric">
                <span class="lab-metric-label">Estimated annual total</span>
                <span class="lab-metric-value" data-lab-el="l6-annual-total">$${escapeHtml(example.result.totals.totalAnnualUsd.toFixed(2))}</span>
              </div>
              <div class="lab-metric">
                <span class="lab-metric-label">Monthly deliverables sum</span>
                <span class="lab-metric-value" data-lab-el="l6-deliverables-total">${escapeHtml(String(example.result.totals.totalDeliverablesPerMonth))}</span>
              </div>
            </div>

            <div class="lab-table-wrap" tabindex="0" role="region" aria-label="Editable budget assumptions table">
              <table class="lab-table">
                <thead>
                  <tr>
                    <th scope="col">Assumption &amp; unit</th>
                    <th scope="col">Unit price (USD)</th>
                    <th scope="col">Free tier / mo</th>
                    <th scope="col">Units / deliverable</th>
                    <th scope="col">Deliverables / mo</th>
                    <th scope="col">Monthly units</th>
                    <th scope="col">Billable units</th>
                    <th scope="col">Monthly cost</th>
                    <th scope="col">Reference source</th>
                    <th scope="col">Action</th>
                  </tr>
                </thead>
                <tbody data-lab-el="l6-rows"></tbody>
              </table>
            </div>

            <ul class="lab-list" data-lab-el="l6-warnings" aria-label="Budget input validation warnings"></ul>

            <div class="lab-toolbar" style="margin-top:16px">
              <button type="button" class="lab-btn lab-btn-primary" data-lab-action="download-csv">Export CSV (formula-safe)</button>
              <button type="button" class="lab-btn" data-lab-action="download-json">Export JSON</button>
              <button type="button" class="lab-btn" data-lab-action="copy-json">Copy JSON summary</button>
            </div>
          </div>
        </section>

        <section class="lab-example-box" aria-labelledby="l6-example-heading">
          <h2 id="l6-example-heading">Real Example Output (JSON Export Preview)</h2>
          <p>Calculated from the dated sample assumptions above, including explicit disclaimer metadata:</p>
          <pre class="lab-pre" tabindex="0" role="region" aria-label="Example budget estimate JSON output">${escapeHtml(example.json)}</pre>
        </section>
      </div>`
  };
}

module.exports = [
  buildHubPage(),
  buildPromptBuilderPage(),
  buildShotListPage(),
  buildTemplateValidatorPage(),
  buildStackMatcherPage(),
  buildCaptionValidatorPage(),
  buildBudgetPlannerPage()
];
