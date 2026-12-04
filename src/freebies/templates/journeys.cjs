'use strict';

const { escapeHtml, escapeAttr } = require('../escape.cjs');
const {
  VA_FREELANCE_HUB_URL,
  renderRiverPageShell,
  renderResourceGlanceCard,
  renderEmptyOrQuietBanner
} = require('./layout.cjs');

const JOURNEY_GUIDED_STEPS = Object.freeze({
  learn: {
    kicker: 'Journey 01 · Learn',
    headline: 'Learn AI Fundamentals & Open Curricula',
    lead: 'Structured university courses, open textbooks, and free certifications — no paywalled hype.',
    steps: [
      {
        num: '01',
        title: 'Build core mental models first',
        description: 'Start with beginner-friendly courses or open guides that explain how models work in plain language.',
        filter: (r) => r.skill_level === 'beginner' || r.skill_level === 'all_levels',
        reason: 'Accessible starting point with beginner or all-levels documentation.'
      },
      {
        num: '02',
        title: 'Earn verifiable free knowledge',
        description: 'Explore official certifications, university pathways, and documented curricula with upfront exam or certificate terms.',
        filter: (r) =>
          r.resource_type === 'public_course' ||
          r.resource_type === 'free_certification_opportunity' ||
          r.resource_type === 'professional_pathway',
        reason: 'Public course or pathway with verified access conditions.'
      }
    ]
  },
  create: {
    kicker: 'Journey 02 · Create',
    headline: 'Create Video, Design, Writing & Prompts',
    lead: 'Practical creative workflows, storyboarding helpers, and audio/visual tools with transparent hardware and tier limits.',
    steps: [
      {
        num: '01',
        title: 'Low-friction creative tools & prompt workflows',
        description: 'Start with browser or lightweight tools that work without a dedicated GPU.',
        filter: (r) => r.requirements && (r.requirements.phone_friendly || r.requirements.gpu_required === false),
        reason: 'Works on standard laptops or phones without a dedicated GPU.'
      },
      {
        num: '02',
        title: 'Open creative pipelines & filmmaking tools',
        description: 'Explore open-source and creator-shared creative suites with clear license terms.',
        filter: () => true,
        reason: 'Verified creative resource with clear license and usage caps.'
      }
    ]
  },
  build: {
    kicker: 'Journey 03 · Build',
    headline: 'Build with Open-Source Repos, Agents & Local Models',
    lead: 'Inspect SPDX licenses, code vs. weights terms, hardware needs, and maintenance signals before adopting developer tools.',
    steps: [
      {
        num: '01',
        title: 'Open-source repositories & developer tooling',
        description: 'Verified codebases and frameworks with explicit OSI or source-available licenses.',
        filter: (r) => r.resource_type === 'repo' || r.resource_type === 'tool',
        reason: 'Includes repository metadata, license terms, and setup requirements.'
      },
      {
        num: '02',
        title: 'Agents, MCP & local automation',
        description: 'Self-hosted models, workflows, and integration protocols with upfront compute notes.',
        filter: () => true,
        reason: 'Documented setup and hardware expectations.'
      }
    ]
  },
  earn: {
    kicker: 'Journey 04 · Earn',
    headline: 'Earn with Practical AI & VA Readiness',
    lead: 'Develop marketable digital and VA skills, assemble real portfolio proof, and discover opportunities via VA Freelance Hub.',
    steps: [
      {
        num: '01',
        title: 'Skill up for VA, small business & client delivery',
        description: 'Practical training, free guides, and low-barrier workflows you can practice on everyday devices.',
        filter: (r) => r.requirements && r.requirements.gpu_required !== true,
        reason: 'Practical skill-building resource usable without specialized hardware.'
      },
      {
        num: '02',
        title: 'Build credible portfolio deliverables',
        description: 'Templates, prompts, and workflows to create real sample work before pitching clients.',
        filter: () => true,
        reason: 'Actionable workflow for client or freelance readiness.'
      }
    ]
  },
  connect: {
    kicker: 'Journey 05 · Connect',
    headline: 'Connect with Free Communities & Public Events',
    lead: 'Genuinely free communities and public webinars — with external account, application, and upsell terms disclosed upfront.',
    steps: [
      {
        num: '01',
        title: 'Public communities & peer learning spaces',
        description: 'Open groups with transparent registration and free-tier boundaries.',
        filter: (r) => r.resource_type === 'free_community' || r.access.class === 'genuinely_free_membership',
        reason: 'Public community with upfront account and upsell disclosure.'
      },
      {
        num: '02',
        title: 'Upcoming public events & creator channels',
        description: 'Time-bounded webinars and public creator resources vetted for active dates.',
        filter: () => true,
        reason: 'Verified public access and active event window.'
      }
    ]
  }
});

function pickStepResources(pool, filterFn, usedIds, limit = 3) {
  const picked = [];
  for (const res of pool) {
    if (usedIds.has(res.stable_id)) continue;
    if (filterFn(res)) {
      picked.push(res);
      usedIds.add(res.stable_id);
      if (picked.length >= limit) break;
    }
  }
  return picked;
}

function renderJourneyPage(journey, data) {
  const config = Object.hasOwn(JOURNEY_GUIDED_STEPS, journey.id)
    ? JOURNEY_GUIDED_STEPS[journey.id]
    : {
        kicker: `Journey · ${journey.title}`,
        headline: journey.title,
        lead: journey.description || journey.subtitle || '',
        steps: []
      };
  const journeyPool = data.defaultVisibleResources
    .filter((r) => Array.isArray(r.journeys) && r.journeys.includes(journey.id))
    .sort((a, b) => (b.rank && b.rank.score ? b.rank.score : 0) - (a.rank && a.rank.score ? a.rank.score : 0));

  const usedIds = new Set();
  const stepBlocks = config.steps.map((step) => {
    const picked = pickStepResources(journeyPool, step.filter, usedIds, 3);
    const content = picked.length > 0
      ? `<div class="river-card-grid">
  ${picked.map((res) => renderResourceGlanceCard(res, { reason: step.reason })).join('')}
</div>`
      : renderEmptyOrQuietBanner(
          'No matching resources in this snapshot yet',
          'This guided step shows up to 3 verified picks when matching resources are active in the catalog snapshot.',
          [{ label: 'Browse Full Catalog', href: `/freebies/catalog/?journey=${journey.id}` }]
        );

    return `<section class="river-journey-step" data-journey-step aria-labelledby="step-${escapeAttr(journey.id)}-${escapeAttr(step.num)}">
  <div class="river-step-header">
    <span class="river-step-number">${escapeHtml(step.num)}</span>
    <div>
      <h2 id="step-${escapeAttr(journey.id)}-${escapeAttr(step.num)}">${escapeHtml(step.title)}</h2>
      <p>${escapeHtml(step.description)}</p>
    </div>
  </div>
  ${content}
  <div class="river-step-footer">
    <a class="river-text-link" href="/freebies/catalog/?journey=${escapeAttr(journey.id)}">Explore more ${escapeHtml(journey.title)} resources <span aria-hidden="true">→</span></a>
  </div>
</section>`;
  }).join('');

  const earnBridgeHtml = journey.id === 'earn'
    ? `<section class="river-earn-bridge" aria-labelledby="river-vafh-heading">
  <div class="river-container">
    <div class="river-highlight-panel">
      <div>
        <p class="river-kicker">External Partner Resource · Filipino &amp; Remote Talent</p>
        <h2 id="river-vafh-heading">VA Freelance Hub — Remote Jobs &amp; VA Opportunities</h2>
        <p>AI Freebies River helps you build skills and sample deliverables. When you are ready to browse remote openings and company profiles, continue directly to VA Freelance Hub — an independent job board by Cyrus Alcala.</p>
      </div>
      <div class="river-highlight-actions">
        <a class="river-btn river-btn-primary" href="${escapeAttr(VA_FREELANCE_HUB_URL)}" target="_blank" rel="noopener noreferrer">Open VA Freelance Hub <span aria-hidden="true">↗</span></a>
        ${data.kitsBySlug.has('filipino-starter-path')
          ? '<a class="river-btn river-btn-secondary" href="/freebies/kits/filipino-starter-path/">Open Filipino Starter Path</a>'
          : '<a class="river-btn river-btn-secondary" href="/freebies/start/">Open Start Here</a>'}
      </div>
    </div>
  </div>
</section>`
    : '';

  const matchingKits = data.kits.filter((k) => Array.isArray(k.journeys) && k.journeys.includes(journey.id));
  const matchingTracks = data.tracks.filter((t) => Array.isArray(t.journeys) && t.journeys.includes(journey.id));
  const relatedCollectionsHtml = (matchingKits.length > 0 || matchingTracks.length > 0)
    ? `<section class="river-section" aria-labelledby="river-journey-collections">
  <div class="river-container">
    <h2 id="river-journey-collections">Related Kits &amp; Tracks</h2>
    <div class="river-explore-grid">
      ${matchingKits.map((k) => `<a class="river-doorway" href="/freebies/kits/${escapeAttr(k.slug)}/"><h3>${escapeHtml(k.title)}</h3><p>${escapeHtml(k.summary)}</p></a>`).join('')}
      ${matchingTracks.map((t) => `<a class="river-doorway" href="/freebies/tracks/${escapeAttr(t.slug)}/"><h3>${escapeHtml(t.title)}</h3><p>${escapeHtml(t.summary)}</p></a>`).join('')}
    </div>
  </div>
</section>`
    : '';

  const body = `
<section class="river-page-header river-journey-header" aria-labelledby="river-journey-heading">
  <div class="river-container river-journey-hero-row">
    <img class="river-journey-hero-img" src="${escapeAttr(journey.icon)}" alt="" width="120" height="96">
    <div>
      <p class="river-kicker">${escapeHtml(config.kicker)}</p>
      <h1 id="river-journey-heading">${escapeHtml(config.headline)}</h1>
      <p class="river-lead">${escapeHtml(config.lead)}</p>
      <div class="river-hero-actions">
        <a class="river-btn river-btn-primary" href="/freebies/catalog/?journey=${escapeAttr(journey.id)}">Explore all ${escapeHtml(journey.title)} in catalog</a>
        ${journey.id === 'earn' ? '<a class="river-btn river-btn-secondary" href="/freebies/catalog/?journey=earn&amp;device=phone">Phone-only Earn resources</a>' : ''}
        <a class="river-btn river-btn-secondary" href="/freebies/start/">Start Here guide</a>
      </div>
    </div>
  </div>
</section>

${earnBridgeHtml}

<section class="river-section" aria-label="Guided steps">
  <div class="river-container">
    ${stepBlocks}
  </div>
</section>

${relatedCollectionsHtml}`;

  return renderRiverPageShell({
    currentPath: journey.href,
    activeNav: journey.id,
    title: `${journey.title} — AI Freebies River`,
    titleSuffix: '',
    description: config.lead,
    ogImage: `/freebies/og/journey-${journey.id}.png`,
    body
  });
}

function renderStartHerePage(data) {
  const starterKit = data.kitsBySlug.get('filipino-starter-path') || data.kits[0] || null;
  const firstPicks = ['elements-of-ai', 'adobe-podcast-enhance', 'tesda-ph']
    .map((slug) => data.defaultVisibleResources.find((resource) => resource.slug === slug))
    .filter(Boolean);
  const body = `
<section class="river-page-header" aria-labelledby="river-start-heading">
  <div class="river-container">
    <p class="river-kicker">Beginner Orientation · Zero Account Required</p>
    <h1 id="river-start-heading">Start Here: Find Your First Useful Free AI Resource</h1>
    <p class="river-lead">New to AI tools or working from a phone or basic laptop? Pick one calm path below — every resource shows access terms and device needs upfront. <a href="/freebies/filipino/">Basahin sa Filipino / Taglish →</a></p>
  </div>
</section>

${firstPicks.length ? `<section class="river-section" aria-labelledby="river-start-first-heading">
  <div class="river-container">
    <h2 id="river-start-first-heading">Try one resource today</h2>
    <div class="river-card-grid">${firstPicks.map((resource) => renderResourceGlanceCard(resource)).join('')}</div>
  </div>
</section>` : ''}

<section class="river-section" aria-labelledby="river-start-device-heading">
  <div class="river-container">
    <h2 id="river-start-device-heading">1. Pick by your device &amp; setup</h2>
    <div class="river-explore-grid">
      <a class="river-doorway" href="/freebies/catalog/?device=phone">
        <h3>Phone-only &amp; Browser-first</h3>
        <p>Resources documented to work smoothly on a mobile or web browser without desktop installs.</p>
      </a>
      <a class="river-doorway" href="/freebies/catalog/?device=no-gpu&amp;no_code=1">
        <h3>Standard Laptop (No GPU, No Coding)</h3>
        <p>Lightweight tools, hosted free tiers, and public courses requiring zero dedicated graphics card or coding.</p>
      </a>
      <a class="river-doorway" href="/freebies/catalog/?access=osi_open_source">
        <h3>Open Source Only</h3>
        <p>Repositories and tools with verified OSI-approved licenses you can inspect, run, and adapt.</p>
      </a>
      <a class="river-doorway" href="/freebies/filipino/">
        <h3>Filipino &amp; Taglish Guide</h3>
        <p>Gabay sa Filipino para sa cellphone users, students, freelancers, at low-data internet.</p>
      </a>
    </div>
  </div>
</section>

<section class="river-section" aria-labelledby="river-start-goals-heading">
  <div class="river-container">
    <h2 id="river-start-goals-heading">2. Or start with one of the 5 journeys</h2>
    <div class="river-journey-grid">
      ${data.journeys
        .map(
          (j) => `<a class="river-journey-tile" href="${escapeAttr(j.href)}">
  <img class="river-journey-icon" src="${escapeAttr(j.icon)}" alt="" width="120" height="96" loading="lazy">
  <span class="river-journey-name">${escapeHtml(j.title)}</span>
  <span class="river-journey-desc">${escapeHtml(j.subtitle)}</span>
</a>`
        )
        .join('')}
    </div>
  </div>
</section>

<section class="river-section" aria-labelledby="river-start-next-heading">
  <div class="river-container">
    <div class="river-highlight-panel">
      <div>
        <h2 id="river-start-next-heading">Need zero-install utilities right now?</h2>
        <p>Try the browser-first AI Lab tools or jump straight into a curated starter pathway.</p>
      </div>
      <div class="river-highlight-actions">
        <a class="river-btn river-btn-primary" href="/freebies/lab/">Open AI Lab</a>
        ${starterKit
          ? `<a class="river-btn river-btn-secondary" href="/freebies/kits/${escapeAttr(starterKit.slug)}/">${escapeHtml(starterKit.title)}</a>`
          : '<a class="river-btn river-btn-secondary" href="/freebies/collections/">Collections &amp; Tracks</a>'}
      </div>
    </div>
  </div>
</section>`;

  return renderRiverPageShell({
    currentPath: '/freebies/start/',
    activeNav: 'discover',
    title: 'Start Here',
    description: 'Beginner orientation for AI Freebies River: phone-only and no-GPU filters, five journeys, and zero-account starting points.',
    ogImage: '/freebies/og/home.png',
    body
  });
}

module.exports = {
  renderJourneyPage,
  renderStartHerePage
};
