'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  escapeHtml,
  escapeAttr,
  safeHref,
  formatUnknown,
  formatDateHuman,
  formatDateIso
} = require('../escape.cjs');
const {
  ACCESS_LABELS,
  VERIFICATION_LABELS
} = require('../data.cjs');
const {
  renderRiverPageShell,
  renderEmptyOrQuietBanner,
  getAccessToneClass
} = require('./layout.cjs');

let cachedValidLabPaths = null;
function getValidLabPaths() {
  if (cachedValidLabPaths) return cachedValidLabPaths;
  const valid = new Set(['/freebies/lab/']);
  try {
    const labPagesPath = path.join(__dirname, '..', 'lab', 'pages.cjs');
    if (fs.existsSync(labPagesPath)) {
      const labPages = require(labPagesPath);
      if (Array.isArray(labPages)) {
        for (const page of labPages) {
          if (page && typeof page.path === 'string') {
            valid.add(page.path);
          }
        }
      }
    }
  } catch (_) {
    // Fallback to /freebies/lab/ only
  }
  cachedValidLabPaths = valid;
  return cachedValidLabPaths;
}

function renderEligibleResourceReference(stableId, data) {
  const res = data.eligibleById.get(stableId);
  if (!res) {
    return `<div class="river-ref-unavailable">
  <span class="river-badge river-badge-unknown">Unavailable / Pending</span>
  <span>Reference <code>${escapeHtml(stableId)}</code> is not currently active in the verified snapshot.</span>
</div>`;
  }
  const detailHref = `/freebies/r/${encodeURIComponent(res.slug)}/`;
  const accessClass = res.access && res.access.class ? res.access.class : 'unknown';
  const accessLabel = Object.hasOwn(ACCESS_LABELS, accessClass) ? ACCESS_LABELS[accessClass] : accessClass;
  const verLevel = res.verification && res.verification.level ? res.verification.level : 'discovered';
  const verLabel = Object.hasOwn(VERIFICATION_LABELS, verLevel) ? VERIFICATION_LABELS[verLevel] : verLevel;
  const accessTone = getAccessToneClass(accessClass);

  return `<div class="river-ref-row">
  <div class="river-ref-info">
    <a class="river-ref-title" href="${escapeAttr(detailHref)}">${escapeHtml(res.title)}</a>
    <span class="river-badge ${escapeAttr(accessTone)}">${escapeHtml(accessLabel)}</span>
    <span class="river-badge river-badge-ver">${escapeHtml(verLabel)}</span>
  </div>
  <div class="river-ref-actions">
    <a class="river-btn river-btn-secondary" href="${escapeAttr(detailHref)}">Details</a>
    <a class="river-btn river-btn-primary" href="${escapeAttr(safeHref(res.canonical_url))}" target="_blank" rel="noopener noreferrer">Visit original ↗</a>
  </div>
</div>`;
}

function renderPromptPanel(prompt) {
  const placeholdersHtml = Array.isArray(prompt.placeholders) && prompt.placeholders.length > 0
    ? `<dl class="river-prompt-legend">
  ${prompt.placeholders
    .map(
      (p) => `<div><dt><code>{{${escapeHtml(p.name)}}}</code></dt><dd>${escapeHtml(p.description)} (e.g. <em>${escapeHtml(p.example)}</em>)</dd></div>`
    )
    .join('')}
</dl>`
    : '';

  return `<article class="river-prompt-panel">
  <div class="river-prompt-header">
    <div>
      <span class="river-badge river-badge-free">Original River Prompt</span>
      <h3>${escapeHtml(prompt.title)}</h3>
    </div>
    <button type="button" class="river-btn river-btn-secondary" data-copy-prompt="${escapeAttr(prompt.prompt_text)}">Copy prompt</button>
  </div>
  <pre class="river-prompt-code"><code>${escapeHtml(prompt.prompt_text)}</code></pre>
  <div class="river-copy-status" data-copy-status aria-live="polite"></div>
  ${placeholdersHtml}
  <div class="river-prompt-examples">
    <div>
      <h4>Example input</h4>
      <pre class="river-prompt-io">${escapeHtml(prompt.example_input)}</pre>
    </div>
    <div>
      <h4>Example output</h4>
      <pre class="river-prompt-io">${escapeHtml(prompt.example_output)}</pre>
    </div>
  </div>
</article>`;
}

function renderCollectionsIndexPage(data) {
  const kitsHtml = data.kits.length > 0
    ? `<div class="river-editorial-grid">
  ${data.kits
    .map((kit) => {
      const origin = kit.editorial_origin === 'editorial' ? 'Editorial' : 'Automated-assisted';
      const stepCount = Array.isArray(kit.steps) ? kit.steps.length : 0;
      const revIso = formatDateIso(kit.update_policy && kit.update_policy.last_reviewed_at) || '';
      const revHuman = formatDateHuman(kit.update_policy && kit.update_policy.last_reviewed_at);
      return `<article class="river-editorial-panel">
    <div class="river-card-badges">
      <span class="river-badge river-badge-free">${escapeHtml(origin)}</span>
      <span class="river-badge river-badge-neutral">${escapeHtml(String(stepCount))} steps</span>
    </div>
    <h3><a href="/freebies/kits/${escapeAttr(kit.slug)}/">${escapeHtml(kit.title)}</a></h3>
    <p>${escapeHtml(kit.summary)}</p>
    <p class="river-panel-meta">Goal: ${escapeHtml(kit.goal)}</p>
    <p class="river-panel-meta">Reviewed <time datetime="${escapeAttr(revIso)}">${escapeHtml(revHuman)}</time> · By ${escapeHtml(kit.authored_by)}</p>
    <div class="river-card-actions">
      <a class="river-btn river-btn-primary" href="/freebies/kits/${escapeAttr(kit.slug)}/">Open Outcome Kit</a>
    </div>
  </article>`;
    })
    .join('')}
</div>`
    : renderEmptyOrQuietBanner(
        'Outcome Kits are loading',
        'No editorial outcome kits are mounted in this build environment yet. Browse the catalog or Start Here guide in the meantime.',
        [{ label: 'Browse Catalog', href: '/freebies/catalog/' }, { label: 'Start Here', href: '/freebies/start/' }]
      );

  const tracksHtml = data.tracks.length > 0
    ? `<div class="river-editorial-grid">
  ${data.tracks
    .map((track) => {
      const lessonCount = Array.isArray(track.lessons) ? track.lessons.length : 0;
      const revIso = formatDateIso(track.last_reviewed_at) || '';
      const revHuman = formatDateHuman(track.last_reviewed_at);
      return `<article class="river-editorial-panel">
    <div class="river-card-badges">
      <span class="river-badge river-badge-info">${escapeHtml(formatUnknown(track.skill_level))}</span>
      <span class="river-badge river-badge-neutral">${escapeHtml(String(lessonCount))} lessons</span>
    </div>
    <h3><a href="/freebies/tracks/${escapeAttr(track.slug)}/">${escapeHtml(track.title)}</a></h3>
    <p>${escapeHtml(track.summary)}</p>
    <p class="river-panel-meta">Capstone: ${escapeHtml(track.project && track.project.title ? track.project.title : 'Hands-on project')}</p>
    <p class="river-panel-meta">Reviewed <time datetime="${escapeAttr(revIso)}">${escapeHtml(revHuman)}</time></p>
    <div class="river-card-actions">
      <a class="river-btn river-btn-primary" href="/freebies/tracks/${escapeAttr(track.slug)}/">Open Learning Track</a>
    </div>
  </article>`;
    })
    .join('')}
</div>`
    : renderEmptyOrQuietBanner(
        'Learning Tracks are loading',
        'No learning track manifests are mounted in this build environment yet.',
        [{ label: 'Browse Journeys', href: '/freebies/learn/' }]
      );

  const body = `
<section class="river-page-header" aria-labelledby="river-collections-heading">
  <div class="river-container">
    <p class="river-kicker">Curated Pathways · Kits &amp; Tracks</p>
    <h1 id="river-collections-heading">Outcome Kits &amp; Learning Tracks</h1>
    <p><a href="/freebies/library/">Find a downloadable practice file</a></p>
    <p class="river-lead">Step-by-step pathways and structured lessons combining verified free resources, phone/no-GPU alternatives, and original River prompts.</p>
  </div>
</section>

<section class="river-section" aria-labelledby="river-kits-heading">
  <div class="river-container">
    <div class="river-section-head river-section-head-inline">
      <div>
        <h2 id="river-kits-heading">Outcome Kits</h2>
        <p>Focused playbooks built around a real outcome.</p>
      </div>
      <a class="river-text-link" href="/freebies/kits/">View kits index →</a>
    </div>
    ${kitsHtml}
  </div>
</section>

<section class="river-section" aria-labelledby="river-tracks-heading">
  <div class="river-container">
    <div class="river-section-head river-section-head-inline">
      <div>
        <h2 id="river-tracks-heading">Learning Tracks</h2>
        <p>Numbered lessons with checklists, official sources, and capstone briefs.</p>
      </div>
      <a class="river-text-link" href="/freebies/tracks/">View tracks index →</a>
    </div>
    ${tracksHtml}
  </div>
</section>`;

  return renderRiverPageShell({
    currentPath: '/freebies/collections/',
    activeNav: 'collections',
    title: 'Collections — Outcome Kits & Learning Tracks',
    titleSuffix: '',
    description: 'Curated Outcome Kits and structured Learning Tracks with verified free resources and phone/no-GPU alternatives.',
    ogImage: '/freebies/og/home.png',
    body
  });
}

function renderKitDetailPage(kit, data) {
  const kitPath = `/freebies/kits/${kit.slug}/`;
  const shareUrl = `https://cyrusalcala.com${kitPath}`;
  const revIso = formatDateIso(kit.update_policy && kit.update_policy.last_reviewed_at) || '';
  const revHuman = formatDateHuman(kit.update_policy && kit.update_policy.last_reviewed_at);

  const choicesHtml = kit.resource_choices
    .map(
      (choice) => `<li class="river-choice-item">
  <p class="river-choice-role"><strong>${escapeHtml(choice.role_in_kit)}:</strong> ${escapeHtml(choice.why_chosen)}</p>
  ${renderEligibleResourceReference(choice.stable_id, data)}
  ${choice.fallback_alternative ? `<p class="river-panel-meta">Fallback: ${escapeHtml(choice.fallback_alternative)}</p>` : ''}
</li>`
    )
    .join('');

  const stepsHtml = kit.steps
    .map((step) => {
      const refs = Array.isArray(step.resource_stable_ids)
        ? step.resource_stable_ids.map((id) => renderEligibleResourceReference(id, data)).join('')
        : '';
      return `<li class="river-ordered-step">
  <div class="river-step-num">${escapeHtml(String(step.step_number).padStart(2, '0'))}</div>
  <div class="river-step-body">
    <h3>${escapeHtml(step.title)}</h3>
    <p>${escapeHtml(step.instruction)}</p>
    ${refs ? `<div class="river-step-refs">${refs}</div>` : ''}
    <dl class="river-dl-grid">
      <div><dt>Actionable output</dt><dd>${escapeHtml(step.actionable_output)}</dd></div>
      <div><dt>Next action</dt><dd>${escapeHtml(step.next_action)}</dd></div>
      <div><dt>Phone / No-GPU option</dt><dd>${escapeHtml(step.phone_no_gpu_alternative || 'Not required for this step')}</dd></div>
    </dl>
  </div>
</li>`;
    })
    .join('');

  const promptsHtml = Array.isArray(kit.prompts) && kit.prompts.length > 0
    ? kit.prompts.map(renderPromptPanel).join('')
    : '';

  const extLinksHtml = Array.isArray(kit.external_links) && kit.external_links.length > 0
    ? `<ul>${kit.external_links
        .map((l) => `<li><a href="${escapeAttr(safeHref(l.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.label)} ↗</a>${l.note ? ` — ${escapeHtml(l.note)}` : ''}</li>`)
        .join('')}</ul>`
    : '';

  const body = `
<div class="river-container river-breadcrumbs">
  <a href="/freebies/collections/">← Back to collections</a>
</div>

<section class="river-page-header" aria-labelledby="river-kit-heading">
  <div class="river-container">
    <div class="river-card-badges">
      <span class="river-badge river-badge-free">${escapeHtml(kit.editorial_origin === 'editorial' ? 'Editorial Outcome Kit' : 'Automated-assisted Kit')}</span>
      <span class="river-badge river-badge-neutral">By ${escapeHtml(kit.authored_by)}</span>
      <span class="river-badge river-badge-neutral">Reviewed <time datetime="${escapeAttr(revIso)}">${escapeHtml(revHuman)}</time></span>
    </div>
    <h1 id="river-kit-heading">${escapeHtml(kit.title)}</h1>
    <p class="river-lead">${escapeHtml(kit.summary)}</p>
    ${require('../library/page.cjs').renderPack(kit.slug)}
    <p class="river-kit-goal"><strong>Goal:</strong> ${escapeHtml(kit.goal)}</p>
    <div class="river-detail-actions">
      <button type="button" class="river-btn river-btn-primary" data-share-url="${escapeAttr(shareUrl)}" data-share-title="${escapeAttr(kit.title)}">Share this kit</button>
      <span class="river-share-status" data-river-share-status aria-live="polite"></span>
    </div>
  </div>
</section>

<section class="river-section" aria-labelledby="river-kit-prereqs">
  <div class="river-container river-detail-two-col">
    <div class="river-detail-panel">
      <h2 id="river-kit-prereqs">Prerequisites &amp; Audience</h2>
      <p><strong>Intended for:</strong> ${escapeHtml(kit.audience.join(', '))}</p>
      <ul>${kit.prerequisites.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul>
    </div>
    <div class="river-detail-panel">
      <h2>Free Limitations &amp; Phone / No-GPU Options</h2>
      <ul>${kit.free_limitations.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>
      ${kit.phone_no_gpu_options.length ? `<h3>Phone / No-GPU options</h3><ul>${kit.phone_no_gpu_options.map((o) => `<li><strong>${escapeHtml(o.title)}:</strong> ${escapeHtml(o.notes)}</li>`).join('')}</ul>` : ''}
    </div>
  </div>
</section>

<section class="river-section" aria-labelledby="river-kit-steps">
  <div class="river-container">
    <h2 id="river-kit-steps">Step-by-step Pathway</h2>
    <ol class="river-ordered-list">
      ${stepsHtml}
    </ol>
  </div>
</section>

<section class="river-section" aria-labelledby="river-kit-resources">
  <div class="river-container">
    <h2 id="river-kit-resources">Verified Resources in This Kit</h2>
    <ul class="river-choice-list">
      ${choicesHtml}
    </ul>
  </div>
</section>

${promptsHtml ? `<section class="river-section" aria-labelledby="river-kit-prompts">
  <div class="river-container">
    <h2 id="river-kit-prompts">Original Prompts &amp; Templates</h2>
    ${promptsHtml}
  </div>
</section>` : ''}

${(kit.alternatives.length > 0 || extLinksHtml) ? `<section class="river-section" aria-labelledby="river-kit-alts">
  <div class="river-container river-detail-two-col">
    ${kit.alternatives.length ? `<div class="river-detail-panel">
      <h2 id="river-kit-alts">Alternatives</h2>
      <ul>${kit.alternatives.map((a) => `<li><strong>${escapeHtml(a.name)}:</strong> ${escapeHtml(a.when_to_use)} <em>(${escapeHtml(a.limitations)})</em></li>`).join('')}</ul>
    </div>` : ''}
    ${extLinksHtml ? `<div class="river-detail-panel">
      <h2>Official Next Links</h2>
      ${extLinksHtml}
    </div>` : ''}
  </div>
</section>` : ''}`;

  return renderRiverPageShell({
    currentPath: kitPath,
    activeNav: 'collections',
    title: kit.title,
    description: kit.summary,
    ogImage: `/freebies/og/kit-${kit.slug}.png`,
    body
  });
}

function renderTrackDetailPage(track, data) {
  const trackPath = `/freebies/tracks/${track.slug}/`;
  const shareUrl = `https://cyrusalcala.com${trackPath}`;
  const revIso = formatDateIso(track.last_reviewed_at) || '';
  const revHuman = formatDateHuman(track.last_reviewed_at);

  const lessonsHtml = track.lessons
    .map((lesson) => {
      const refs = Array.isArray(lesson.resource_stable_ids)
        ? lesson.resource_stable_ids.map((id) => renderEligibleResourceReference(id, data)).join('')
        : '';
      const sources = Array.isArray(lesson.official_sources)
        ? lesson.official_sources
            .map((s) => `<li><a href="${escapeAttr(safeHref(s.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.label)} ↗</a></li>`)
            .join('')
        : '';
      const checklist = Array.isArray(lesson.checklist)
        ? lesson.checklist.map((c) => `<li>${escapeHtml(c)}</li>`).join('')
        : '';
      return `<li class="river-ordered-step">
  <div class="river-step-num">${escapeHtml(String(lesson.lesson_number).padStart(2, '0'))}</div>
  <div class="river-step-body">
    <div class="river-step-meta">
      <h3>${escapeHtml(lesson.title)}</h3>
      ${lesson.duration_estimate ? `<span class="river-badge river-badge-neutral">${escapeHtml(lesson.duration_estimate)}</span>` : ''}
    </div>
    <p>${escapeHtml(lesson.objective)}</p>
    ${refs ? `<div class="river-step-refs">${refs}</div>` : ''}
    ${sources ? `<h4>Official sources</h4><ul>${sources}</ul>` : ''}
    ${checklist ? `<h4>Lesson checklist</h4><ul class="river-checklist">${checklist}</ul>` : ''}
    ${lesson.phone_no_gpu_note ? `<p class="river-panel-meta"><strong>Phone / No-GPU note:</strong> ${escapeHtml(lesson.phone_no_gpu_note)}</p>` : ''}
  </div>
</li>`;
    })
    .join('');

  const nextActionsHtml = track.next_actions
    .map((act) => {
      const isExternal = act.kind === 'external' || /^https:\/\//.test(act.href);
      let href = safeHref(act.href);
      // Avoid broken internal kit links when kits aren't loaded in build
      if (!isExternal && href.startsWith('/freebies/kits/')) {
        const slug = href.replace(/^\/freebies\/kits\/|\/$/g, '');
        if (!data.kitsBySlug.has(slug)) href = '/freebies/collections/';
      }
      if (!isExternal && href.startsWith('/freebies/lab/')) {
        const normalizedLab = href.endsWith('/') ? href : `${href}/`;
        if (!getValidLabPaths().has(normalizedLab)) {
          href = '/freebies/lab/';
        }
      }
      return isExternal
        ? `<a class="river-btn river-btn-primary" href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(act.label)} ↗</a>`
        : `<a class="river-btn river-btn-primary" href="${escapeAttr(href)}">${escapeHtml(act.label)}</a>`;
    })
    .join('');

  const body = `
<div class="river-container river-breadcrumbs">
  <a href="/freebies/collections/">← Back to collections</a>
</div>

<section class="river-page-header" aria-labelledby="river-track-heading">
  <div class="river-container">
    <div class="river-card-badges">
      <span class="river-badge river-badge-info">${escapeHtml(formatUnknown(track.skill_level))}</span>
      <span class="river-badge river-badge-free">${escapeHtml(track.editorial_origin === 'editorial' ? 'Editorial Track' : 'Automated-assisted Track')}</span>
      <span class="river-badge river-badge-neutral">Reviewed <time datetime="${escapeAttr(revIso)}">${escapeHtml(revHuman)}</time></span>
    </div>
    <h1 id="river-track-heading">${escapeHtml(track.title)}</h1>
    <p class="river-lead">${escapeHtml(track.summary)}</p>
    ${track.prerequisites?.length ? `<h2>Before you start</h2><ul>${track.prerequisites.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : ''}
    <div class="river-detail-actions">
      <button type="button" class="river-btn river-btn-primary" data-share-url="${escapeAttr(shareUrl)}" data-share-title="${escapeAttr(track.title)}">Share this track</button>
      <span class="river-share-status" data-river-share-status aria-live="polite"></span>
    </div>
  </div>
</section>

<section class="river-section" aria-labelledby="river-track-lessons">
  <div class="river-container">
    <h2 id="river-track-lessons">Curriculum Lessons</h2>
    <ol class="river-ordered-list">
      ${lessonsHtml}
    </ol>
  </div>
</section>

<section class="river-section" aria-labelledby="river-track-project">
  <div class="river-container river-detail-two-col">
    <div class="river-detail-panel">
      <h2 id="river-track-project">Capstone Project: ${escapeHtml(track.project.title)}</h2>
      <p>${escapeHtml(track.project.brief)}</p>
      <h3>Deliverables</h3>
      <ul>${track.project.deliverables.map((d) => `<li>${escapeHtml(d)}</li>`).join('')}</ul>
      <h3>Verification checklist</h3>
      <ul class="river-checklist">${track.project.verification_checklist.map((v) => `<li>${escapeHtml(v)}</li>`).join('')}</ul>
    </div>
    <div class="river-detail-panel">
      <h2>Official Sources &amp; Limitations</h2>
      <ul>${track.official_sources.map((s) => `<li><a href="${escapeAttr(safeHref(s.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.label)} ↗</a> — ${escapeHtml(s.attribution)}</li>`).join('')}</ul>
      <h3>Known limitations</h3>
      <ul>${track.limitations.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>
      <div class="river-detail-actions">${nextActionsHtml}</div>
    </div>
  </div>
</section>`;

  return renderRiverPageShell({
    currentPath: trackPath,
    activeNav: 'collections',
    title: track.title,
    description: track.summary,
    ogImage: `/freebies/og/track-${track.slug}.png`,
    body
  });
}

function renderKitsIndexPage(data) {
  const list = data.kits.length > 0
    ? `<h2 class="river-sr-only">Browse outcome kits</h2><div class="river-editorial-grid">${data.kits
        .map((kit) => `<article class="river-editorial-panel"><h3><a href="/freebies/kits/${escapeAttr(kit.slug)}/">${escapeHtml(kit.title)}</a></h3><p>${escapeHtml(kit.summary)}</p><a class="river-btn river-btn-primary" href="/freebies/kits/${escapeAttr(kit.slug)}/">Open kit</a></article>`)
        .join('')}</div>`
    : renderEmptyOrQuietBanner('Outcome Kits index', 'No outcome kits are mounted in this build environment yet.', [{ label: 'Collections', href: '/freebies/collections/' }]);

  return renderRiverPageShell({
    currentPath: '/freebies/kits/',
    activeNav: 'collections',
    title: 'Outcome Kits',
    description: 'Step-by-step Outcome Kits combining verified free AI resources and original prompts.',
    ogImage: '/freebies/og/home.png',
    body: `<section class="river-page-header"><div class="river-container"><p class="river-kicker">Collections · Outcome Kits</p><h1>Outcome Kits</h1><p class="river-lead">Goal-focused playbooks built around practical outcomes.</p></div></section><section class="river-section"><div class="river-container">${list}</div></section>`
  });
}

function renderTracksIndexPage(data) {
  const list = data.tracks.length > 0
    ? `<h2 class="river-sr-only">Browse learning tracks</h2><div class="river-editorial-grid">${data.tracks
        .map((track) => `<article class="river-editorial-panel"><h3><a href="/freebies/tracks/${escapeAttr(track.slug)}/">${escapeHtml(track.title)}</a></h3><p>${escapeHtml(track.summary)}</p><a class="river-btn river-btn-primary" href="/freebies/tracks/${escapeAttr(track.slug)}/">Open track</a></article>`)
        .join('')}</div>`
    : renderEmptyOrQuietBanner('Learning Tracks index', 'No learning tracks are mounted in this build environment yet.', [{ label: 'Collections', href: '/freebies/collections/' }]);

  return renderRiverPageShell({
    currentPath: '/freebies/tracks/',
    activeNav: 'collections',
    title: 'Learning Tracks',
    description: 'Structured Learning Tracks with official sources, checklists, and capstone deliverables.',
    ogImage: '/freebies/og/home.png',
    body: `<section class="river-page-header"><div class="river-container"><p class="river-kicker">Collections · Learning Tracks</p><h1>Learning Tracks</h1><p class="river-lead">Ordered lessons with verifiable checklists and project briefs.</p></div></section><section class="river-section"><div class="river-container">${list}</div></section>`
  });
}

module.exports = {
  renderCollectionsIndexPage,
  renderKitDetailPage,
  renderTrackDetailPage,
  renderKitsIndexPage,
  renderTracksIndexPage
};
