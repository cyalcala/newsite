'use strict';

const {
  escapeHtml,
  escapeAttr,
  safeHref,
  formatUnknown,
  formatDateHuman,
  formatDateIso
} = require('../escape.cjs');
const { renderRiverPageShell } = require('./layout.cjs');

const PRIVACY_LABELS = Object.freeze({
  local_browser_zero_upload: 'Runs locally in browser · 0 bytes uploaded',
  local_desktop_zero_upload: 'Runs locally on desktop · 0 bytes uploaded',
  external_upload_explicit: 'External site · explicit user transfer only',
  public_host_publish: 'Public static web publish (do not publish private data)'
});

const TOOL_KIND_LABELS = Object.freeze({
  native_deterministic: 'River local utility (deterministic, not AI)',
  external_local_oss: 'Open-source desktop / local tool',
  external_hosted: 'External hosted free tier',
  manual_review: 'Manual verification step'
});

function actionVerbForResource(resource, dossier) {
  if (dossier && dossier.action_verb) return dossier.action_verb;
  const setup = String(resource?.requirements?.setup || '').toLowerCase();
  const type = String(resource?.resource_type || '');
  if (type === 'free_guide' || type === 'tutorial' || type === 'public_course') return 'Read guide';
  if (type === 'repo' || /local_|desktop_installer|docker|pip_/i.test(setup)) return 'Download from source';
  return 'Open provider';
}

function formatTriState(val, trueLabel = 'Yes', falseLabel = 'No') {
  if (val === true) return `<span>${escapeHtml(trueLabel)}</span>`;
  if (val === false) return `<span>${escapeHtml(falseLabel)}</span>`;
  return '<span class="river-claim-unknown">Unknown</span>';
}

function renderOfferEvidencePanel(offer) {
  if (!offer || typeof offer !== 'object') return '';
  const gates = offer.start_gates || {};
  const zpo = offer.zero_payment_output || {};
  const allow = offer.allowance || {};
  const exp = offer.export || {};
  const dev = offer.device || {};
  const priv = offer.privacy || {};
  const rights = offer.rights || {};
  const assertions = Array.isArray(offer.assertions) ? offer.assertions : [];

  const allowSummary = allow.unit === 'unlimited_local'
    ? 'Unlimited local (hardware-bound)'
    : (allow.quantity != null ? `${allow.quantity} ${allow.unit || ''} (${allow.reset_period || 'limit'})` : (allow.model_restrictions || 'Unknown'));

  const assertionRows = assertions.length > 0
    ? `<details class="river-offer-assertions"><summary>Dated claim assertions (${assertions.length})</summary><ul>${assertions
        .map((a) => `<li><strong>${escapeHtml(a.claim)}:</strong> ${escapeHtml(String(a.value))} (${escapeHtml(a.scope || 'scoped')}) — checked <time datetime="${escapeAttr(formatDateIso(a.observed_at) || '')}">${escapeHtml(formatDateHuman(a.observed_at))}</time> via ${escapeHtml(a.method || 'source_check')}${a.evidence_url ? ` · <a href="${escapeAttr(safeHref(a.evidence_url))}" target="_blank" rel="noopener noreferrer">Source ↗</a>` : ''}</li>`)
        .join('')}</ul></details>`
    : '';

  return `<section class="river-offer-section" aria-label="Structured offer evidence">
    <div class="river-container">
      <div class="river-detail-panel river-offer-panel">
        <h3>Structured Free-Tier &amp; Offer Evidence</h3>
        <p class="river-muted-text">Tri-state scoped claims (verified / negated / unknown). Unknown cells are never guessed or inferred.</p>
        <div class="river-table-scroll">
          <table class="river-offer-table">
            <thead>
              <tr>
                <th scope="col">Plan &amp; Region</th>
                <th scope="col">Allowance</th>
                <th scope="col">No watermark</th>
                <th scope="col">No card</th>
                <th scope="col">Commercial client use</th>
                <th scope="col">Offline / local</th>
                <th scope="col">Data stays local</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>${escapeHtml(offer.plan || 'Free Offer')}</strong><br><small>Region: ${escapeHtml(formatUnknown(offer.region))}</small></td>
                <td>${escapeHtml(allowSummary)}</td>
                <td>${formatTriState(exp.no_watermark, 'Verified watermark-free', 'Watermarked')}</td>
                <td>${formatTriState(gates.no_card, 'No card required', 'Card required')}</td>
                <td>${formatTriState(rights.client_use_allowed, 'Allowed', 'Not allowed on free')}</td>
                <td>${formatTriState(dev.works_offline, 'Offline capable', 'Online required')}</td>
                <td>${priv.leaves_device === false ? '<span>0 bytes uploaded</span>' : (priv.leaves_device === true ? '<span>External upload</span>' : '<span class="river-claim-unknown">Unknown</span>')}</td>
              </tr>
            </tbody>
          </table>
        </div>
        ${zpo.summary ? `<p class="river-offer-paywall"><strong>Zero-payment output:</strong> ${escapeHtml(zpo.summary)}</p>` : ''}
        <p class="river-offer-paywall"><strong>First paid boundary:</strong> ${escapeHtml(zpo.first_paywall || 'None documented on this free offer')}</p>
        ${assertionRows}
      </div>
    </div>
  </section>`;
}

function renderDossierSection(resource, data) {
  const dossier = data.dossiersBySlug && data.dossiersBySlug.get(resource.slug);
  const offer = data.offersById && data.offersById.get(resource.stable_id);
  const depNode = data.dependencyMap && data.dependencyMap.nodes ? data.dependencyMap.nodes[resource.stable_id] : null;
  if (!dossier && !offer) return '';

  const parts = [];
  if (offer) {
    parts.push(renderOfferEvidencePanel(offer));
  }

  if (dossier) {
    const altSlug = dossier.competing_alternative_slug;
    const altRes = altSlug && data.eligibleBySlug ? data.eligibleBySlug.get(altSlug) : null;
    const stepsHtml = Array.isArray(dossier.steps) && dossier.steps.length
      ? `<ol class="river-dossier-steps">${dossier.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol>`
      : '';
    const failuresHtml = Array.isArray(dossier.failure_modes) && dossier.failure_modes.length
      ? `<ul class="river-dossier-failures">${dossier.failure_modes
          .map((f) => `<li><strong>${escapeHtml(f.mode)}</strong><br><span>Recovery: ${escapeHtml(f.recovery)}</span></li>`)
          .join('')}</ul>`
      : '';
    const sourcesHtml = Array.isArray(dossier.sources) && dossier.sources.length
      ? `<ul>${dossier.sources
          .map((u) => `<li><a href="${escapeAttr(safeHref(u))}" target="_blank" rel="noopener noreferrer">${escapeHtml(u)} ↗</a></li>`)
          .join('')}</ul>`
      : '';
    const linkedPathsHtml = depNode && depNode.paths.length > 0
      ? `<p><strong>Used in end-to-end paths:</strong> ${depNode.paths
          .map((pid) => {
            const p = data.dependencyMap.paths_index[pid];
            return p ? `<a href="/freebies/paths/#${escapeAttr(p.id)}">${escapeHtml(p.title)}</a>` : '';
          })
          .filter(Boolean)
          .join(' · ')}</p>`
      : '';

    parts.push(`<section class="river-detail-dossier" aria-labelledby="river-dossier-heading">
      <div class="river-container">
        <p class="river-kicker">Decision-Ready Guide · ${escapeHtml(dossier.task_family)}</p>
        <h2 id="river-dossier-heading">Practical Decision Guide: ${escapeHtml(resource.title)}</h2>
        <div class="river-detail-two-col">
          <div class="river-detail-panel">
            <h3>1. Fit, Output &amp; When to Skip</h3>
            <dl class="river-dl-grid">
              <div><dt>Concrete output</dt><dd>${escapeHtml(dossier.concrete_output)}</dd></div>
              <div><dt>Ideal user</dt><dd>${escapeHtml(dossier.ideal_user)}</dd></div>
              <div><dt>Reason to skip</dt><dd>${escapeHtml(dossier.reason_to_skip)}</dd></div>
              <div><dt>Recommended action</dt><dd>${escapeHtml(actionVerbForResource(resource, dossier))}</dd></div>
            </dl>
          </div>
          <div class="river-detail-panel">
            <h3>2. Free Path, Limits &amp; Unknowns</h3>
            <dl class="river-dl-grid">
              <div><dt>Exact free path</dt><dd>${escapeHtml(dossier.free_path)}</dd></div>
              <div><dt>Prerequisites</dt><dd>${escapeHtml(dossier.prerequisites)}</dd></div>
              <div><dt>First paid boundary</dt><dd>${escapeHtml(dossier.first_paid_boundary)}</dd></div>
              <div><dt>Meaningful unknowns</dt><dd>${escapeHtml(dossier.meaningful_unknowns)}</dd></div>
            </dl>
          </div>
        </div>

        <div class="river-detail-two-col river-dossier-spacer">
          <div class="river-detail-panel">
            <h3>3. Step-by-Step Workflow &amp; Sample Input</h3>
            <p class="river-dossier-sample"><strong>Public sample input:</strong> ${escapeHtml(dossier.sample_input)}</p>
            ${stepsHtml}
          </div>
          <div class="river-detail-panel">
            <h3>4. Expected Output &amp; Verification Check</h3>
            <dl class="river-dl-grid">
              <div><dt>Expected output format</dt><dd>${escapeHtml(dossier.expected_output_format)}</dd></div>
              <div><dt>Quality check</dt><dd>${escapeHtml(dossier.quality_check)}</dd></div>
            </dl>
            <h3>5. Likely Failure Modes &amp; Recovery</h3>
            ${failuresHtml}
          </div>
        </div>

        <div class="river-detail-two-col river-dossier-spacer">
          <div class="river-detail-panel">
            <h3>6. Rights, Privacy &amp; Dated Evidence</h3>
            <p>${escapeHtml(dossier.rights_and_privacy_note)}</p>
            <p class="river-muted-text"><strong>Evidence checked:</strong> <time datetime="${escapeAttr(dossier.evidence_date)}">${escapeHtml(dossier.evidence_date)}</time></p>
            <p class="river-muted-text"><strong>Untested boundaries:</strong> ${escapeHtml(dossier.untested_steps)}</p>
            ${sourcesHtml}
          </div>
          <div class="river-detail-panel">
            <h3>7. Next Actions &amp; Competing Alternative</h3>
            ${altRes
              ? `<p><strong>Competing alternative:</strong> <a href="/freebies/r/${encodeURIComponent(altRes.slug)}/">${escapeHtml(altRes.title)}</a> — ${escapeHtml(dossier.alternative_tradeoff)}</p>`
              : `<p><strong>Tradeoff note:</strong> ${escapeHtml(formatUnknown(dossier.alternative_tradeoff))}</p>`}
            ${linkedPathsHtml}
            <div class="river-detail-actions">
              <a class="river-btn river-btn-secondary" href="/freebies/compass/">Compare in Compass</a>
              <a class="river-btn river-btn-secondary" href="/freebies/paths/">End-to-End Paths</a>
              <a class="river-btn river-btn-ghost" href="/freebies/about/?item=${encodeURIComponent(resource.slug)}&amp;reason=paywall#corrections">Report paywall or issue</a>
            </div>
          </div>
        </div>
      </div>
    </section>`);
  }

  return parts.join('\n');
}

function renderGuidesIndexPage(data) {
  const dossiers = Array.isArray(data.dossiersList) ? data.dossiersList : [];
  const grouped = new Map();
  for (const d of dossiers) {
    const fam = d.task_family || 'General';
    if (!grouped.has(fam)) grouped.set(fam, []);
    grouped.get(fam).push(d);
  }

  const sectionsHtml = [...grouped.entries()]
    .map(([family, list]) => {
      const cards = list
        .map((d) => {
          const res = data.eligibleBySlug.get(d.slug);
          const title = res ? res.title : d.slug;
          const href = `/freebies/r/${encodeURIComponent(d.slug)}/`;
          return `<article class="river-card river-guide-card">
            <div class="river-card-badges">
              <span class="river-badge river-badge-free">${escapeHtml(d.action_verb || 'Read guide')}</span>
              <span class="river-badge river-badge-neutral">Checked ${escapeHtml(d.evidence_date)}</span>
            </div>
            <h3 class="river-card-title"><a href="${href}">${escapeHtml(title)}</a></h3>
            <p class="river-card-summary"><strong>Produces:</strong> ${escapeHtml(d.concrete_output)}</p>
            <p class="river-card-summary"><strong>First paywall:</strong> ${escapeHtml(d.first_paid_boundary)}</p>
            <p class="river-card-summary"><strong>Skip if:</strong> ${escapeHtml(d.reason_to_skip)}</p>
            <div class="river-card-actions">
              <a class="river-btn river-btn-primary" href="${href}#river-dossier-heading">Read decision guide</a>
              ${d.competing_alternative_slug ? `<a class="river-btn river-btn-secondary" href="/freebies/r/${encodeURIComponent(d.competing_alternative_slug)}/">Compare alternative</a>` : ''}
            </div>
          </article>`;
        })
        .join('');
      return `<section class="river-section" aria-labelledby="fam-${escapeAttr(family.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}">
        <div class="river-container">
          <h2 id="fam-${escapeAttr(family.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}">${escapeHtml(family)} (${list.length})</h2>
          <div class="river-card-grid">${cards}</div>
        </div>
      </section>`;
    })
    .join('');

  const body = `
<section class="river-page-header" aria-labelledby="river-guides-heading">
  <div class="river-container">
    <p class="river-kicker">Decision-Ready Dossiers · ${dossiers.length} Guides across ${grouped.size} Task Families</p>
    <h1 id="river-guides-heading">Decision-Ready Free Tool Guides</h1>
    <p class="river-lead">Each guide documents concrete output, exact free path, first paid boundary, sample input, quality checks, two failure recoveries, rights/privacy scope, and a competing alternative — never filler or unverified hype.</p>
    <div class="river-detail-actions">
      <a class="river-btn river-btn-primary" href="/freebies/paths/">See 8 End-to-End Paths</a>
      <a class="river-btn river-btn-secondary" href="/freebies/compass/">Search by Outcome in Compass</a>
    </div>
  </div>
</section>
${sectionsHtml}`;

  return renderRiverPageShell({
    currentPath: '/freebies/guides/',
    activeNav: 'discover',
    title: 'Decision-Ready Free Tool Guides',
    description: `${dossiers.length} evidence-backed decision guides across ${grouped.size} task families with free limits, first paywalls, failure recovery, and alternatives.`,
    ogImage: '/freebies/og/catalog.png',
    body
  });
}

function renderPathsPage(data) {
  const pathsList = Array.isArray(data.pathsList) ? data.pathsList : [];
  const navChips = pathsList
    .map((p) => `<a class="river-chip-link" href="#${escapeAttr(p.id)}">${escapeHtml(p.task_family)}: ${escapeHtml(p.title.split(' ').slice(0, 5).join(' '))}…</a>`)
    .join('');

  const cardsHtml = pathsList
    .map((p) => {
      const stepsHtml = (p.steps || [])
        .map((s) => {
          const privacyLabel = PRIVACY_LABELS[s.privacy_boundary] || s.privacy_boundary;
          const kindLabel = TOOL_KIND_LABELS[s.tool_kind] || s.tool_kind;
          const linkHtml = s.river_route
            ? `<a href="${escapeAttr(s.river_route)}">Open River utility →</a>`
            : (s.slug ? `<a href="/freebies/r/${encodeURIComponent(s.slug)}/">Read tool dossier →</a>` : '');
          const fbLink = s.fallback_slug
            ? `<a href="/freebies/r/${encodeURIComponent(s.fallback_slug)}/">${escapeHtml(s.fallback_label || s.fallback_slug)}</a>`
            : escapeHtml(s.fallback_label || 'Manual fallback');
          return `<li class="river-path-step">
            <div class="river-path-step-head">
              <span class="river-badge river-badge-neutral">Step ${escapeHtml(String(s.step))}</span>
              <span class="river-badge river-badge-info">${escapeHtml(kindLabel)}</span>
              <span class="river-badge ${s.privacy_boundary.startsWith('local_') ? 'river-badge-free' : 'river-badge-limited'}">${escapeHtml(privacyLabel)}</span>
            </div>
            <h3>${escapeHtml(s.title)}</h3>
            <p><strong>Tool:</strong> ${escapeHtml(s.tool_label)} ${linkHtml}</p>
            <p class="river-path-io"><strong>Formats:</strong> <code>${escapeHtml((s.input_formats || []).join(', '))}</code> → <code>${escapeHtml((s.output_formats || []).join(', '))}</code> · <strong>Free allowance:</strong> ${escapeHtml(s.allowance_consumed)}</p>
            <p><strong>Handoff:</strong> ${escapeHtml(s.handoff)}</p>
            <p class="river-muted-text"><strong>Fallback:</strong> ${fbLink}</p>
          </li>`;
        })
        .join('');

      const checksHtml = (p.quality_checks || []).map((c) => `<li>${escapeHtml(c)}</li>`).join('');
      const bn = p.bottleneck || {};
      return `<article class="river-detail-panel river-path-article" id="${escapeAttr(p.id)}">
        <div class="river-card-badges">
          <span class="river-badge river-badge-free">${escapeHtml(p.task_family)}</span>
          <span class="river-badge river-badge-neutral">${p.requires_commercial_use ? 'Commercial client ready' : 'Personal / educational'}</span>
        </div>
        <h2>${escapeHtml(p.title)}</h2>
        <p>${escapeHtml(p.summary)}</p>
        <dl class="river-dl-grid">
          <div><dt>Prerequisites</dt><dd>${escapeHtml(p.prerequisites)}</dd></div>
          <div><dt>Expected finished output</dt><dd>${escapeHtml(p.expected_output)}</dd></div>
          <div><dt>Monthly free bottleneck</dt><dd>${escapeHtml(formatUnknown(bn.finished_outputs_per_month))}</dd></div>
          <div><dt>Cost &amp; boundary notes</dt><dd>${escapeHtml(formatUnknown(bn.notes))}</dd></div>
        </dl>
        <ol class="river-path-steps">${stepsHtml}</ol>
        <div class="river-path-checks">
          <h3>Quality verification checklist</h3>
          <ul>${checksHtml}</ul>
        </div>
      </article>`;
    })
    .join('');

  const body = `
<section class="river-page-header" aria-labelledby="river-paths-heading">
  <div class="river-container">
    <p class="river-kicker">Finished Work · ${pathsList.length} End-to-End Paths</p>
    <h1 id="river-paths-heading">Connect Free Tools into Finished Work</h1>
    <p class="river-lead">Eight verified multi-step workflows linking River’s local deterministic utilities (explicitly labeled as non-AI) with verified open-source and hosted tools. Every path specifies compatible formats, privacy boundaries, free bottlenecks, quality checks, and fallbacks.</p>
    <div class="river-detail-actions">
      <a class="river-btn river-btn-primary" href="/freebies/tools/workflows/">Try 14 Built-In Browser Workflows</a>
      <a class="river-btn river-btn-secondary" href="/freebies/guides/">Browse Decision Guides</a>
    </div>
    <nav class="river-path-jump" aria-label="Jump to an end-to-end path">${navChips}</nav>
  </div>
</section>
<section class="river-section" aria-label="Curated end-to-end paths">
  <div class="river-container river-paths-stack">${cardsHtml}</div>
</section>`;

  return renderRiverPageShell({
    currentPath: '/freebies/paths/',
    activeNav: 'create',
    title: 'End-to-End Free Workflows & Paths',
    description: 'Eight step-by-step free workflows connecting local browser utilities with verified open-source tools, explicit privacy transitions, and fallbacks.',
    ogImage: '/freebies/og/catalog.png',
    body
  });
}

module.exports = {
  actionVerbForResource,
  renderOfferEvidencePanel,
  renderDossierSection,
  renderGuidesIndexPage,
  renderPathsPage
};
