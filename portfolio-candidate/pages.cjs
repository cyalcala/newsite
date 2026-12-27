'use strict';

const contact = require('./contact.cjs');
const data = require('./data.cjs');

const esc = (s) => String(s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const NAV_ITEMS = [
  { label: 'Work', href: '/#work', match: '/work/' },
  { label: 'Projects', href: '/#projects', match: '/#projects' },
  { label: 'About', href: '/about/', match: '/about/' },
  { label: 'Résumé', href: contact.resumeUrl, match: '/hire/' }
];

function personSchema(currentUrl) {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: contact.ownerName,
    url: contact.siteUrl + '/',
    mainEntityOfPage: currentUrl,
    image: contact.siteUrl + data.PORTRAIT.src,
    jobTitle: 'Technical Writing & Customer Service',
    description: 'I write guides people can follow and help customers solve problems. I also build websites and edit videos.',
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Quezon City',
      addressCountry: 'PH'
    },
    knowsAbout: [
      'Technical writing',
      'Customer service',
      'Knowledge bases and documentation',
      'Web development',
      'Video editing'
    ],
    sameAs: [contact.githubUrl, contact.linkedinUrl]
  });
}

function renderShell({
  route,
  title,
  description,
  body,
  noindex = false,
  preloadPortrait = false
}) {
  const canonical = contact.siteUrl + (route === '/404.html' ? '/404/' : route);
  const ogImage = contact.siteUrl + '/assets/social-card-cyrus.png';
  const navLinks = NAV_ITEMS.map((item) => {
    const active = route === item.match ? ' aria-current="page"' : '';
    return `<a href="${esc(item.href)}"${active}>${esc(item.label)}</a>`;
  }).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  ${noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${esc(canonical)}">`}
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Cyrus Alcala">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${esc(canonical)}">
  <meta property="og:image" content="${esc(ogImage)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(description)}">
  <meta name="twitter:image" content="${esc(ogImage)}">
  ${preloadPortrait ? `<link rel="preload" as="image" href="${esc(data.PORTRAIT.src)}" fetchpriority="high">` : ''}
  <link rel="stylesheet" href="/fonts.css">
  <link rel="stylesheet" href="/site.css">
  <script type="application/ld+json">${personSchema(canonical)}</script>
</head>
<body>
  <a class="skip-link" href="#main">Skip to content</a>

  <header class="site-header">
    <div class="wrap">
      <div class="header-inner">
        <div class="header-id">
          <a class="brand-mark" href="/" aria-label="CA — Cyrus Alcala home">CA<span class="dot" aria-hidden="true">.</span></a>
          <span class="header-sep" aria-hidden="true"></span>
          <span class="header-loc">${esc(contact.locationShort)}</span>
        </div>

        <nav class="desktop-nav" aria-label="Primary">
          ${navLinks}
          <a class="btn-ink" href="/contact/"${route === '/contact/' ? ' aria-current="page"' : ''}>Contact <span class="arrow" aria-hidden="true">↗</span></a>
        </nav>

        <div class="header-mobile-actions">
          <a class="btn-ink" href="/contact/"${route === '/contact/' ? ' aria-current="page"' : ''}>Contact <span class="arrow" aria-hidden="true">↗</span></a>
          <button type="button" class="menu-btn" data-menu-toggle aria-expanded="false" aria-controls="mobile-menu" aria-label="Menu">
            <span class="menu-bars" aria-hidden="true"><span></span><span></span></span>
          </button>
        </div>
      </div>
    </div>

    <nav id="mobile-menu" class="mobile-drawer" aria-label="Mobile navigation" hidden>
      <div class="wrap">
        <ul>
          <li><a href="/">Home <span aria-hidden="true">↗</span></a></li>
          <li><a href="/#work">Work — Writing sample <span aria-hidden="true">↗</span></a></li>
          <li><a href="/#projects">Projects <span aria-hidden="true">↗</span></a></li>
          <li><a href="/about/">About <span aria-hidden="true">↗</span></a></li>
          <li><a href="/hire/">Experience &amp; Credentials <span aria-hidden="true">↗</span></a></li>
          <li><a href="${esc(contact.resumeUrl)}">View résumé (PDF) <span aria-hidden="true">↗</span></a></li>
          <li><a href="/freebies/">AI Freebies River <span aria-hidden="true">↗</span></a></li>
          <li><a href="/contact/">Contact <span aria-hidden="true">↗</span></a></li>
        </ul>
      </div>
    </nav>

    <noscript>
      <nav class="noscript-nav" aria-label="Site links">
        <div class="wrap">
          <ul>
            <li><a href="/">Home</a></li>
            <li><a href="/#work">Work</a></li>
            <li><a href="/#projects">Projects</a></li>
            <li><a href="/about/">About</a></li>
            <li><a href="/hire/">Experience</a></li>
            <li><a href="${esc(contact.resumeUrl)}">Résumé (PDF)</a></li>
            <li><a href="/contact/">Contact</a></li>
          </ul>
        </div>
      </nav>
    </noscript>
  </header>

  <main id="main">
    ${body}
  </main>

  <footer class="site-footer">
    <div class="wrap footer-inner">
      <p class="footer-id"><strong>Cyrus Alcala</strong> · Technical writing &amp; customer service · ${esc(contact.locationFull)}</p>
      <ul class="footer-links">
        <li><a href="/work/">Work</a></li>
        <li><a href="/freebies/">AI Freebies River</a></li>
        <li><a href="/about/">About</a></li>
        <li><a href="/hire/">Experience</a></li>
        <li><a href="${esc(contact.resumeUrl)}">Résumé (PDF)</a></li>
        <li><a href="/lab/">Lab</a></li>
        <li><a href="/contact/">Contact</a></li>
      </ul>
    </div>
  </footer>

  <script src="/site.js" defer></script>
</body>
</html>
`;
}

function renderContactBox({ headingTag = 'h2', id = 'contact' } = {}) {
  const Tag = headingTag;
  return `<div class="contact-box" id="${esc(id)}" data-contact-box>
    <${Tag}>What would you like help with?</${Tag}>
    <p>Send me the question, document, website or video you’re working on and tell me what you want people to understand.</p>
    <div class="contact-actions">
      <div class="contact-actions-primary">
        <a class="text-cta text-cta-light" href="${esc(contact.mailtoHref)}">Email Cyrus <span class="arrow" aria-hidden="true">↗</span></a>
        <button type="button" class="btn-outline-light" data-copy-email="${esc(contact.email)}">Copy email</button>
      </div>
      <a class="text-cta text-cta-light" href="${esc(contact.messengerUrl)}" target="_blank" rel="noopener noreferrer">Messenger <span class="arrow" aria-hidden="true">↗</span></a>
    </div>
    <p class="copy-status" role="status" aria-live="polite" data-copy-status></p>
    <div class="manual-email-box" data-manual-email hidden>
      <span>Email address:</span>
      <code>${esc(contact.email)}</code>
    </div>
    <noscript>
      <p class="manual-email-box">Email directly: <code>${esc(contact.email)}</code></p>
    </noscript>
  </div>`;
}

function renderWritingSample() {
  const s = data.WRITING_SAMPLE;
  const tabButtons = s.views.map((v, idx) =>
    `<button type="button" role="tab" class="sample-tab" id="sample-tab-${v.id}" aria-selected="${idx === 0 ? 'true' : 'false'}" aria-controls="sample-panel-${v.id}" tabindex="${idx === 0 ? '0' : '-1'}">${esc(v.label)}</button>`
  ).join('');

  const tabPanels = s.views.map((v, idx) => {
    const inner = v.steps
      ? `<ol class="sample-steps">${v.steps.map((step) => `<li><span>${esc(step)}</span></li>`).join('')}</ol>`
      : v.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('');
    const hideHeadingAttr = v.id !== 'article' ? ' data-hide-heading-when-tabs="true"' : '';
    return `<section class="sample-panel${idx === 0 ? ' is-active' : ''}" id="sample-panel-${v.id}" role="tabpanel" aria-labelledby="sample-tab-${v.id}" tabindex="0"${hideHeadingAttr}>
      <h3>${esc(v.heading)}</h3>
      ${inner}
    </section>`;
  }).join('');

  return `<section class="band-ink" id="work" aria-labelledby="sample-heading">
    <div class="wrap">
      <div class="sample-grid">
        <div>
          <p class="eyebrow">${esc(s.eyebrow)}</p>
          <h2 id="sample-heading" class="sample-question">${esc(s.questionBeforeItalic)} <em>${esc(s.questionItalic)}</em></h2>
          <p class="sample-note">${esc(s.clarification)}</p>
        </div>

        <div class="sample-widget" data-sample-tabs>
          <div class="sample-tablist" role="tablist" aria-label="Writing sample views">
            ${tabButtons}
          </div>
          ${tabPanels}
        </div>
      </div>

      <details class="compare-disclosure" id="portrait-comparison">
        <summary>See the before and after <span class="arrow" aria-hidden="true">↗</span></summary>
        <div class="compare-body">
          <p class="compare-lead">Both frames use the exact same 768 × 1365 portrait photograph. Only the CSS aspect ratio and vertical focal point changed — keeping the original file intact and keeping the entire hairline visible.</p>
          <div class="compare-pair">
            <figure class="compare-card">
              <p class="compare-tag">Before · Previous framing</p>
              <img class="portrait-before-crop" src="${esc(data.PORTRAIT.src)}" width="${data.PORTRAIT.width}" height="${data.PORTRAIT.height}" alt="Illustration of the previous 4:4.4 crop anchored at 34 percent vertical position, which clipped the top of Cyrus Alcala’s hair." loading="lazy" decoding="async">
              <figcaption>4 : 4.4 · object-position: 50% 34%<br>Clips ~177 source px at top (−6.4% headroom).</figcaption>
            </figure>
            <figure class="compare-card">
              <p class="compare-tag is-good">After · Updated framing</p>
              <img class="portrait-after-crop" src="${esc(data.PORTRAIT.src)}" width="${data.PORTRAIT.width}" height="${data.PORTRAIT.height}" alt="Updated 4:5 portrait framing anchored at 12 percent vertical position with clear space above the hair." loading="lazy" decoding="async">
              <figcaption>4 : 5 · object-position: 50% 12%<br>Keeps full hairline with ~7.8% headroom.</figcaption>
            </figure>
          </div>
        </div>
      </details>
    </div>
  </section>`;
}

function renderVideoCard(v) {
  return `<article class="video-card">
    <a class="video-poster-link" href="${esc(v.path)}" aria-label="Watch ${esc(v.title)} (${esc(v.duration)})">
      <img src="${esc(v.poster)}" width="${v.posterWidth}" height="${v.posterHeight}" alt="${esc(v.posterAlt)}" loading="lazy" decoding="async">
      <span class="video-play-badge" aria-hidden="true">▶</span>
    </a>
    <div class="video-meta">
      <a href="${esc(v.path)}">${esc(v.title)}</a>
      <span class="video-dur">${esc(v.duration)}</span>
    </div>
    <p>${esc(v.label)}</p>
  </article>`;
}

function renderProjectsSection({ headingTag = 'h2', showAllProjects = true } = {}) {
  const Tag = headingTag;
  const rows = (showAllProjects ? data.WEB_PROJECTS : data.WEB_PROJECTS.slice(0, 2)).map((p) => {
    const extPrimary = p.primaryHref.startsWith('http') ? ' target="_blank" rel="noopener noreferrer"' : '';
    const extSecondary = p.secondaryHref && p.secondaryHref.startsWith('http') ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<article class="project-row">
      <div>
        <p class="project-kind">${esc(p.kind)}</p>
        <h3>${esc(p.title)}</h3>
      </div>
      <div>
        <p class="project-desc">${esc(p.summary)}</p>
        <p class="project-role"><strong>Contribution:</strong> ${esc(p.contribution)}</p>
        ${p.sampleExample ? `<div class="project-sample-note">
          <p><strong>Sample check:</strong> “${esc(p.sampleExample.question)}” → ${esc(p.sampleExample.answer)}</p>
          <p>${esc(p.sampleExample.source)}</p>
        </div>` : ''}
        <div class="project-links">
          <a class="text-cta" href="${esc(p.primaryHref)}"${extPrimary}>${esc(p.primaryLabel)} <span class="arrow" aria-hidden="true">↗</span></a>
          ${p.secondaryHref ? `<a class="text-cta" href="${esc(p.secondaryHref)}"${extSecondary}>${esc(p.secondaryLabel)} <span class="arrow" aria-hidden="true">↗</span></a>` : ''}
          ${p.repoHref ? `<a class="text-cta" href="${esc(p.repoHref)}" target="_blank" rel="noopener noreferrer">Source on GitHub <span class="arrow" aria-hidden="true">↗</span></a>` : ''}
        </div>
      </div>
    </article>`;
  }).join('');

  return `<section class="section-paper" id="projects" aria-labelledby="projects-heading">
    <div class="wrap">
      <div class="section-head">
        <p class="eyebrow">02 / SELECTED PROJECTS</p>
        <${Tag} id="projects-heading" class="section-title">Websites, tools <em>and edits</em></${Tag}>
        <p class="section-lead">Documentation directories, writing tools and websites I built alongside my writing and customer service work — followed by a short collection of independent video editing concepts.</p>
      </div>

      <div class="project-list">
        ${rows}
      </div>

      <div class="video-block" id="video-collection">
        <div class="video-block-head">
          <div>
            <p class="eyebrow">VIDEO EDITING / INDEPENDENT CONCEPTS · FRAME / FORM</p>
            <h3>Short vertical video studies</h3>
          </div>
          <a class="text-cta" href="/work/#video-collection">View the video collection <span class="arrow" aria-hidden="true">↗</span></a>
        </div>
        <div class="video-grid">
          ${data.VIDEO_STUDIES.map(renderVideoCard).join('')}
        </div>
        <p class="video-footnote">FRAME / FORM is the collection label for these three 15-second vertical editing studies. Each piece is an independent personal concept focused on pacing, cut timing and reveal structure using Higgsfield-assisted motion clips — with no brand or agency affiliation.</p>
      </div>
    </div>
  </section>`;
}

function renderHomePage() {
  const body = `
  <section class="hero-section" aria-label="Introduction">
    <div class="wrap">
      <div class="hero-grid">
        <figure class="hero-photo">
          <img
            class="profile-portrait"
            data-portrait="profile"
            src="${esc(data.PORTRAIT.src)}"
            width="${data.PORTRAIT.width}"
            height="${data.PORTRAIT.height}"
            alt="${esc(data.PORTRAIT.alt)}"
            fetchpriority="high"
            decoding="async"
          >
        </figure>

        <div class="hero-head">
          <p class="hero-role">
            <span>Technical writing</span>
            <span class="role-slash" aria-hidden="true">/</span>
            <span>Customer service</span>
          </p>
          <h1 class="hero-h1">Cyrus <span class="surname-wrap"><span class="surname">Alcala</span><span class="accent-dot" aria-hidden="true">.</span></span></h1>
        </div>

        <div class="hero-body">
          <p class="hero-intro">I write guides people can follow and help customers solve problems. I also build websites and edit videos.</p>
          <div class="hero-actions">
            <a class="btn-ink" href="/#work">See my work <span class="arrow" aria-hidden="true">↗</span></a>
            <a class="text-cta" href="${esc(contact.resumeUrl)}">View résumé <span class="arrow" aria-hidden="true">↗</span></a>
          </div>
        </div>
      </div>

      <nav class="summary-strip" aria-label="Areas of work">
        <a class="summary-item" href="/#work">
          <strong>Documentation</strong>
          <span>Guides, FAQs and procedures</span>
        </a>
        <a class="summary-item" href="/#work">
          <strong>Support</strong>
          <span>Customer replies and case notes</span>
        </a>
        <a class="summary-item" href="/#projects">
          <strong>Projects</strong>
          <span>Websites and video edits</span>
        </a>
      </nav>
    </div>
  </section>

  ${renderWritingSample()}

  ${renderProjectsSection({ showAllProjects: true })}

  <section class="section-paper" id="experience" aria-labelledby="experience-heading">
    <div class="wrap">
      <div class="section-head">
        <p class="eyebrow">03 / SELECTED EXPERIENCE</p>
        <h2 id="experience-heading" class="section-title">Background in <em>writing and support</em></h2>
      </div>
      <div class="exp-list">
        ${data.EXPERIENCE_HIGHLIGHTS.map((item) => `<div class="exp-row">
          <strong>${esc(item.area)}</strong>
          <p>${esc(item.summary)}</p>
        </div>`).join('')}
      </div>
      <div class="hero-actions" style="margin-top:24px;">
        <a class="text-cta" href="/hire/">Full experience &amp; credentials <span class="arrow" aria-hidden="true">↗</span></a>
        <a class="text-cta" href="/about/">About Cyrus <span class="arrow" aria-hidden="true">↗</span></a>
        <a class="text-cta" href="${esc(contact.resumeUrl)}">View résumé (PDF) <span class="arrow" aria-hidden="true">↗</span></a>
      </div>
    </div>
  </section>

  <section class="section-paper" aria-label="Contact">
    <div class="wrap">
      ${renderContactBox({ headingTag: 'h2', id: 'contact' })}
    </div>
  </section>
  `;

  return {
    route: '/',
    title: 'Cyrus Alcala | Technical Writing & Customer Service',
    description: 'Cyrus Alcala in Quezon City, Philippines — technical writing and customer service, plus web development and video editing examples.',
    body,
    preloadPortrait: true
  };
}

function renderAboutPage() {
  const body = `
  <section class="section-paper">
    <div class="wrap">
      <div class="about-grid">
        <figure class="about-portrait-wrap">
          <img
            class="profile-portrait"
            data-portrait="profile"
            src="${esc(data.PORTRAIT.src)}"
            width="${data.PORTRAIT.width}"
            height="${data.PORTRAIT.height}"
            alt="${esc(data.PORTRAIT.alt)}"
            fetchpriority="high"
            decoding="async"
          >
        </figure>
        <div class="about-copy">
          <p class="eyebrow">ABOUT / ${esc(contact.locationShort)}</p>
          <h1 class="section-title" style="margin-bottom:18px;">I’m Cyrus <em>Alcala.</em></h1>
          <p>I work in technical writing and customer service. When the same question keeps coming up, I look for the step that needs a clearer explanation.</p>
          <p>I also build websites and edit videos. Sometimes a short walkthrough is the easiest way to show someone what to do.</p>
          <div class="hero-actions" style="margin-top:24px;">
            <a class="btn-ink" href="/#work">Read the writing sample <span class="arrow" aria-hidden="true">↗</span></a>
            <a class="text-cta" href="${esc(contact.resumeUrl)}">View résumé <span class="arrow" aria-hidden="true">↗</span></a>
            <a class="text-cta" href="/hire/">Experience &amp; credentials <span class="arrow" aria-hidden="true">↗</span></a>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section class="section-paper" aria-labelledby="about-exp-heading">
    <div class="wrap">
      <p class="eyebrow">SELECTED EXPERIENCE / RÉSUMÉ HIGHLIGHTS</p>
      <h2 id="about-exp-heading" class="section-title" style="margin-bottom:24px;">Where the work comes from</h2>
      <div class="exp-list">
        ${data.EXPERIENCE_HIGHLIGHTS.map((item) => `<div class="exp-row">
          <strong>${esc(item.area)}</strong>
          <p>${esc(item.summary)}</p>
        </div>`).join('')}
      </div>
      <p style="margin-top:20px;"><a class="text-cta" href="/hire/">View full career timeline &amp; certificates <span class="arrow" aria-hidden="true">↗</span></a></p>
    </div>
  </section>

  <section class="section-paper" aria-label="Contact">
    <div class="wrap">
      ${renderContactBox({ headingTag: 'h2', id: 'contact' })}
    </div>
  </section>`;

  return {
    route: '/about/',
    title: 'About — Cyrus Alcala',
    description: 'Cyrus Alcala works in technical writing and customer service in Quezon City, Philippines, and also builds websites and edits videos.',
    body,
    preloadPortrait: true
  };
}

function renderContactPage() {
  const body = `
  <section class="page-hero">
    <div class="wrap">
      <p class="eyebrow">CONTACT / ${esc(contact.locationShort)}</p>
      <h1>Let’s talk about <em>what you’re working on.</em></h1>
      <p class="lead">Reach out about technical writing, customer support documentation, a website build or a short video edit.</p>
    </div>
  </section>

  <section class="section-paper">
    <div class="wrap">
      ${renderContactBox({ headingTag: 'h2', id: 'direct-contact' })}

      <div class="prose" style="margin-top:36px;">
        <h2>Helpful context to include</h2>
        <ul>
          <li>The document, help topic, website or video clip you want to improve.</li>
          <li>Who the reader or customer is and what step usually slows them down.</li>
          <li>Any existing link, draft or deadline you are working around.</li>
        </ul>
        <p style="margin-top:20px;">Looking for credentials first? <a href="${esc(contact.resumeUrl)}">View the public résumé (PDF)</a> or read the <a href="/hire/">experience timeline</a>.</p>
      </div>
    </div>
  </section>`;

  return {
    route: '/contact/',
    title: 'Contact — Cyrus Alcala',
    description: 'Contact Cyrus Alcala by email or Messenger for technical writing, customer service documentation, websites or video editing.',
    body
  };
}

function renderHirePage() {
  const body = `
  <section class="page-hero">
    <div class="wrap">
      <p class="eyebrow">EXPERIENCE &amp; CREDENTIALS</p>
      <h1>Experience <em>you can review.</em></h1>
      <p class="lead">Technical writing, customer service operations, knowledge management and hands-on web projects based in ${esc(contact.locationFull)}.</p>
      <div class="hero-actions" style="margin-top:24px;">
        <a class="btn-ink" href="${esc(contact.resumeUrl)}">View résumé (PDF) <span class="arrow" aria-hidden="true">↗</span></a>
        <a class="text-cta" href="/contact/">Contact Cyrus <span class="arrow" aria-hidden="true">↗</span></a>
      </div>
    </div>
  </section>

  <section class="section-paper" aria-labelledby="timeline-heading">
    <div class="wrap">
      <p class="eyebrow">CAREER TIMELINE</p>
      <h2 id="timeline-heading" class="section-title" style="margin-bottom:24px;">Verified roles</h2>
      <div class="exp-list">
        ${data.CAREER_TIMELINE.map((r) => `<div class="exp-row">
          <div>
            <span class="exp-dates">${esc(r.dates)}</span>
            <strong>${esc(r.role)}</strong>
          </div>
          <div>
            <p class="exp-org">${esc(r.org)}</p>
            <p>${esc(r.details)}</p>
          </div>
        </div>`).join('')}
      </div>
    </div>
  </section>

  <section class="section-paper" aria-labelledby="credentials-heading">
    <div class="wrap">
      <p class="eyebrow">EDUCATION &amp; CERTIFICATES</p>
      <h2 id="credentials-heading" class="section-title" style="margin-bottom:24px;">Credentials</h2>
      <div class="exp-list">
        ${data.CREDENTIALS.map((c) => `<div class="exp-row">
          <strong>${esc(c.title)}</strong>
          <div>
            <p class="exp-org">${esc(c.issuer)}</p>
            <p>${esc(c.details)}</p>
            ${c.links.length ? `<div class="project-links" style="margin-top:8px;">${c.links.map((l) => `<a class="text-cta" href="${esc(l.href)}"${l.external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${esc(l.label)} <span class="arrow" aria-hidden="true">↗</span></a>`).join('')}</div>` : ''}
          </div>
        </div>`).join('')}
      </div>
    </div>
  </section>

  <section class="section-paper">
    <div class="wrap">
      ${renderContactBox({ headingTag: 'h2', id: 'contact' })}
    </div>
  </section>`;

  return {
    route: '/hire/',
    title: 'Experience & Credentials — Cyrus Alcala',
    description: 'Verified career timeline in technical writing, customer service and operations, plus public résumé PDF and Google AI Professional Certificate.',
    body
  };
}

function renderWorkPage() {
  const body = `
  <section class="page-hero">
    <div class="wrap">
      <p class="eyebrow">SELECTED WORK</p>
      <h1>Writing, websites <em>and video edits.</em></h1>
      <p class="lead">Starting with documentation and customer support writing, followed by live web projects and a secondary collection of independent video editing studies.</p>
      <div class="hero-actions" style="margin-top:20px;">
        <a class="btn-ink" href="/#work">Read the writing sample <span class="arrow" aria-hidden="true">↗</span></a>
        <a class="text-cta" href="/freebies/">AI Freebies River <span class="arrow" aria-hidden="true">↗</span></a>
      </div>
    </div>
  </section>

  ${renderProjectsSection({ showAllProjects: true })}

  <section class="section-paper">
    <div class="wrap">
      ${renderContactBox({ headingTag: 'h2', id: 'contact' })}
    </div>
  </section>`;

  return {
    route: '/work/',
    title: 'Work — Cyrus Alcala',
    description: 'Selected technical writing samples, web projects (AI Freebies River, Technical Writer Bot, VA Freelance Hub) and independent video editing studies.',
    body
  };
}

function renderVideoStudyPage(study) {
  const lampHtml = study.sourceStillPreview ? `<section class="lamp-compare" aria-labelledby="lamp-compare-heading">
    <p class="eyebrow">SOURCE COMPARISON</p>
    <h2 id="lamp-compare-heading" class="section-title" style="font-size:clamp(1.7rem,2.8vw,2.2rem);">Original lamp still to finished edit</h2>
    <p class="section-lead">Comparing the original unlit reference photograph against the final lit frame from the 15-second vertical edit.</p>
    <div class="lamp-compare-grid">
      <figure>
        <img src="${esc(study.sourceStillPreview)}" width="540" height="960" alt="${esc(study.sourceStillAlt)}" loading="lazy" decoding="async">
        <figcaption>Original source still · <a href="${esc(study.sourceStillFull)}">Open full PNG</a></figcaption>
      </figure>
      <figure>
        <img src="${esc(study.poster)}" width="${study.posterWidth}" height="${study.posterHeight}" alt="${esc(study.posterAlt)}" loading="lazy" decoding="async">
        <figcaption>Finished edit frame (0:15 · 9:16 vertical)</figcaption>
      </figure>
    </div>
  </section>` : '';

  const others = data.VIDEO_STUDIES.filter((v) => v.slug !== study.slug);

  const body = `
  <section class="page-hero">
    <div class="wrap">
      <a class="back-link" href="/work/#video-collection">← All video editing studies</a>
      <p class="eyebrow">FRAME / FORM · ${esc(study.label)}</p>
      <h1>${esc(study.title)}</h1>
      <p class="lead">${esc(study.summary)}</p>
    </div>
  </section>

  <section class="section-paper">
    <div class="wrap">
      <div class="study-grid">
        <div>
          <div class="vertical-player-frame">
            <video
              controls
              playsinline
              preload="none"
              poster="${esc(study.poster)}"
              width="720"
              height="1280"
              aria-label="${esc(study.title)} — ${esc(study.duration)} vertical video study"
            >
              <source src="${esc(study.video)}" type="video/mp4">
              <p>Your browser cannot play embedded MP4 video. <a href="${esc(study.video)}">Open or download ${esc(study.title)} (MP4)</a>.</p>
            </video>
          </div>
          <p style="margin-top:12px;font-size:0.9rem;color:var(--ink-muted);">
            ${esc(study.audioNote)} <a href="${esc(study.video)}" download>Download MP4</a>
          </p>
        </div>

        <div>
          <dl class="study-meta-list">
            <div><dt>Collection</dt><dd>FRAME / FORM — Video editing (independent concept)</dd></div>
            <div><dt>Format</dt><dd>${esc(study.duration)} · ${esc(study.aspect)}</dd></div>
            <div><dt>Contribution</dt><dd>${esc(study.contribution)}</dd></div>
            <div><dt>Goal</dt><dd>${esc(study.goal)}</dd></div>
            <div><dt>Editing notes</dt><dd>${esc(study.approach)}</dd></div>
          </dl>

          <div class="hero-actions">
            <a class="btn-ink" href="/contact/">Ask about a similar edit <span class="arrow" aria-hidden="true">↗</span></a>
            <a class="text-cta" href="/work/">Back to all work <span class="arrow" aria-hidden="true">↗</span></a>
          </div>

          ${lampHtml}
        </div>
      </div>
    </div>
  </section>

  <section class="section-paper">
    <div class="wrap">
      <p class="eyebrow">MORE IN THIS COLLECTION</p>
      <div class="video-grid" style="grid-template-columns:repeat(auto-fit,minmax(240px,1fr));max-width:740px;">
        ${others.map(renderVideoCard).join('')}
      </div>
    </div>
  </section>`;

  return {
    route: study.path,
    title: `${study.title} — Video Editing Study · Cyrus Alcala`,
    description: `${study.title}: 15-second vertical independent video editing study by Cyrus Alcala (FRAME / FORM collection).`,
    body
  };
}

function renderWebCaseStudy(project, sectionsHtml) {
  const extPrimary = project.primaryHref.startsWith('http') ? ' target="_blank" rel="noopener noreferrer"' : '';
  const extSecondary = project.secondaryHref && project.secondaryHref.startsWith('http') ? ' target="_blank" rel="noopener noreferrer"' : '';
  const body = `
  <section class="page-hero">
    <div class="wrap">
      <a class="back-link" href="/work/">← All work</a>
      <p class="eyebrow">${esc(project.kind)}</p>
      <h1>${esc(project.title)}</h1>
      <p class="lead">${esc(project.summary)}</p>
      <div class="hero-actions" style="margin-top:20px;">
        <a class="btn-ink" href="${esc(project.primaryHref)}"${extPrimary}>${esc(project.primaryLabel)} <span class="arrow" aria-hidden="true">↗</span></a>
        ${project.secondaryHref && project.secondaryHref !== project.casePath ? `<a class="text-cta" href="${esc(project.secondaryHref)}"${extSecondary}>${esc(project.secondaryLabel)} <span class="arrow" aria-hidden="true">↗</span></a>` : ''}
        ${project.repoHref ? `<a class="text-cta" href="${esc(project.repoHref)}" target="_blank" rel="noopener noreferrer">Source on GitHub <span class="arrow" aria-hidden="true">↗</span></a>` : ''}
      </div>
    </div>
  </section>

  <section class="section-paper">
    <div class="wrap">
      ${project.screenshot ? `<figure class="case-figure">
        <img src="${esc(project.screenshot)}" width="1280" height="720" alt="${esc(project.screenshotAlt)}" loading="eager" decoding="async">
        <figcaption><span>${esc(project.title)} interface preview</span><a href="${esc(project.screenshot)}">View full image ↗</a></figcaption>
      </figure>` : ''}
      <div class="prose">
        <p><strong>Contribution:</strong> ${esc(project.contribution)}</p>
        ${sectionsHtml}
      </div>
    </div>
  </section>

  <section class="section-paper">
    <div class="wrap">
      ${renderContactBox({ headingTag: 'h2', id: 'contact' })}
    </div>
  </section>`;

  return {
    route: project.casePath,
    title: `${project.title} — Cyrus Alcala`,
    description: project.summary,
    body
  };
}

function renderPreservedRoute({ route, eyebrow, heading, lead, proseHtml, title, description }) {
  const body = `
  <section class="page-hero">
    <div class="wrap">
      <a class="back-link" href="/">← Cyrus Alcala</a>
      <p class="eyebrow">${esc(eyebrow)}</p>
      <h1>${heading}</h1>
      <p class="lead">${esc(lead)}</p>
    </div>
  </section>
  <section class="section-paper">
    <div class="wrap">
      <div class="prose">${proseHtml}</div>
    </div>
  </section>
  <section class="section-paper">
    <div class="wrap">
      ${renderContactBox({ headingTag: 'h2', id: 'contact' })}
    </div>
  </section>`;

  return { route, title, description, body };
}

function buildAllPages() {
  const tw = { ...data.WEB_PROJECTS.find((p) => p.id === 'techwriter-bot'), casePath: '/work/techwriter-bot/' };
  const va = { ...data.WEB_PROJECTS.find((p) => p.id === 'va-freelance-hub'), casePath: '/work/va-freelance-hub/' };
  const hvac = { ...data.WEB_PROJECTS.find((p) => p.id === 'hvac-ad-crew'), casePath: '/work/hvac-ad-crew/' };

  const pages = [
    renderHomePage(),
    renderAboutPage(),
    renderContactPage(),
    renderHirePage(),
    renderWorkPage(),
    ...data.VIDEO_STUDIES.map(renderVideoStudyPage),
    renderWebCaseStudy(tw, `
      <h2>What it solves</h2>
      <p>Technical drafts are only useful when a writer can trace each statement back to source material. Technical Writer Bot pairs document context with draft-review checks and technical diagram rendering in one open-session workspace.</p>
      <h2>What you can inspect live</h2>
      <p>Open <a href="https://tw-bot.pages.dev/" target="_blank" rel="noopener noreferrer">tw-bot.pages.dev</a> without creating an account and select <strong>Try sample data</strong> to test release-note drafting, clarity review and workflow diagram prompts. Session context clears on reload unless exported.</p>
    `),
    renderWebCaseStudy(va, `
      <h2>What it solves</h2>
      <p>Remote job seekers often sift through stale or recycled listings. VA Freelance Hub organizes remote boards and curated company career pages by clear categories with plain-language descriptions.</p>
      <h2>How it is structured</h2>
      <p>Built as a fast, mobile-first static directory with scannable filters and direct links to original employer pages so visitors can verify openings at the source.</p>
    `),
    renderWebCaseStudy(hvac, `
      <h2>What it solves</h2>
      <p>Small service teams often need a single landing page that states what they offer without filler. HVAC Ad Crew pairs plain scope copy with short sample previews and clear inquiry steps.</p>
    `),
    renderPreservedRoute({
      route: '/work/cyrusalcala/',
      eyebrow: 'PROJECT NOTES / THIS WEBSITE',
      heading: 'How this website <em>is built</em>',
      lead: 'A fast, static HTML/CSS/JS personal portfolio focused on clear technical writing, honest positioning and reliable phone usability.',
      title: 'About This Website — Cyrus Alcala',
      description: 'Architecture notes for cyrusalcala.com — static HTML, local fonts, accessible tabs, preserved portrait framing and separated AI Freebies River routes.',
      proseHtml: `
        <h2>Design and structure</h2>
        <p>Built as plain static HTML, CSS and progressive-enhancement JavaScript with local fonts and zero third-party tracking scripts. All writing samples, navigation links and video files stay usable even with JavaScript turned off.</p>
        <h2>Separate route ownership</h2>
        <p><a href="/freebies/">AI Freebies River</a> and its <a href="/work/ai-freebies-river/">case study</a> stay independently owned and preserved on their four dedicated route patterns.</p>
      `
    }),
    renderPreservedRoute({
      route: '/work/video/',
      eyebrow: 'FRAME / FORM · VIDEO COLLECTION',
      heading: 'Video editing <em>studies</em>',
      lead: 'Three 15-second vertical independent concepts showing pacing, cut timing and reveal edits.',
      title: 'Video Editing Studies — Cyrus Alcala',
      description: 'Independent 15-second vertical video editing concepts by Cyrus Alcala (FRAME / FORM collection).',
      proseHtml: `
        <div class="video-grid" style="margin-block:12px 24px;">${data.VIDEO_STUDIES.map(renderVideoCard).join('')}</div>
        <p>All three clips are independent personal concepts edited in 9:16 vertical format (720 × 1280, 15 seconds) with Higgsfield-assisted motion clips. None are client or brand campaigns.</p>
      `
    }),
    renderPreservedRoute({
      route: '/services/',
      eyebrow: 'HOW I CAN HELP',
      heading: 'Writing, support <em>and web help</em>',
      lead: 'Practical help with guides, help centers, support documentation, simple websites and short video edits.',
      title: 'How I Can Help — Cyrus Alcala',
      description: 'Technical writing, customer service documentation, static websites and short video editing by Cyrus Alcala.',
      proseHtml: `
        <h2>Technical writing &amp; documentation</h2>
        <p>Help articles, onboarding guides, internal SOPs, FAQs and documentation audits written so customers and team members can act on step 1 without guessing.</p>
        <h2>Customer service &amp; support workflows</h2>
        <p>Reusable reply templates, escalation notes, troubleshooting paths and knowledge-base updates grounded in real frontline support experience.</p>
        <h2>Websites &amp; video editing</h2>
        <p>Fast static websites (HTML/CSS/JS) and short vertical product or walkthrough edits where a visual clip explains something faster than a wall of text.</p>
        <p style="margin-top:20px;"><a class="text-cta" href="/#work">See the writing sample <span class="arrow" aria-hidden="true">↗</span></a></p>
      `
    }),
    renderPreservedRoute({
      route: '/industries/',
      eyebrow: 'EXPERIENCE AREAS',
      heading: 'Teams I have <em>supported</em>',
      lead: 'Hands-on experience across technology support, regulated financial and insurance claims operations, telecom and independent web projects.',
      title: 'Experience Areas — Cyrus Alcala',
      description: 'Domains Cyrus Alcala has supported in technical writing, customer service and operations.',
      proseHtml: `
        <ul>
          <li><strong>Knowledge &amp; technical support teams:</strong> turning subject-expert notes into searchable guides and procedures (Insight Direct).</li>
          <li><strong>Customer service &amp; regulated operations:</strong> handling multi-channel support, CRM records, compliance checks and escalations (WNS Global Services, Infosys BPM, IntouchCX, SYKES).</li>
          <li><strong>Independent web &amp; short-form projects:</strong> building free static directories, documentation tools and short product walkthrough clips.</li>
        </ul>
        <p style="margin-top:20px;"><a class="text-cta" href="/hire/">Review full career timeline <span class="arrow" aria-hidden="true">↗</span></a></p>
      `
    }),
    renderPreservedRoute({
      route: '/video-ads/',
      eyebrow: 'VIDEO EDITING / SHORT CLIPS',
      heading: 'Short vertical <em>video edits</em>',
      lead: 'Independent 15-second vertical product editing studies preserved from the FRAME / FORM collection.',
      title: 'Short Vertical Video Edits — Cyrus Alcala',
      description: 'Independent 15-second vertical video editing studies by Cyrus Alcala.',
      proseHtml: `
        <p>Video editing is a secondary skill alongside my technical writing and customer service work. Below are the three 15-second independent vertical concepts you can inspect directly:</p>
        <div class="video-grid" style="margin-block:20px;">${data.VIDEO_STUDIES.map(renderVideoCard).join('')}</div>
      `
    }),
    renderPreservedRoute({
      route: '/lab/',
      eyebrow: 'THE LAB',
      heading: 'Experiments <em>and notes</em>',
      lead: 'Working web builds, writing tools and visual studies kept reachable in one place.',
      title: 'Lab — Cyrus Alcala',
      description: 'Web experiments, technical writing tools and visual studies by Cyrus Alcala.',
      proseHtml: `
        <ul>
          <li><a href="/freebies/"><strong>AI Freebies River</strong></a> — curated directory of free AI tools and learning guides.</li>
          <li><a href="/work/techwriter-bot/"><strong>Technical Writer Bot</strong></a> — source-based drafting and diagram workspace (<a href="https://tw-bot.pages.dev/" target="_blank" rel="noopener noreferrer">live app</a>).</li>
          <li><a href="/lab/projects/"><strong>Project index</strong></a> — technical web builds and repositories.</li>
          <li><a href="/lab/lighting/"><strong>Lighting &amp; still-to-video study</strong></a> — comparing a single product still against a 15-second vertical motion edit.</li>
          <li><a href="/useful-stuff/"><strong>Useful stuff</strong></a> — small plain-language web checklists.</li>
        </ul>
      `
    }),
    renderPreservedRoute({
      route: '/lab/projects/',
      eyebrow: 'LAB / PROJECTS',
      heading: 'Technical <em>projects</em>',
      lead: 'Websites and documentation utilities built and maintained by Cyrus Alcala.',
      title: 'Technical Projects — Cyrus Alcala',
      description: 'Websites and documentation tools built by Cyrus Alcala.',
      proseHtml: `
        <ul>
          ${data.WEB_PROJECTS.map((p) => `<li><a href="${esc(p.primaryHref)}"><strong>${esc(p.title)}</strong></a> — ${esc(p.summary)}</li>`).join('')}
        </ul>
      `
    }),
    renderPreservedRoute({
      route: '/lab/services/',
      eyebrow: 'LAB / SCOPE',
      heading: 'Technical writing <em>&amp; web support</em>',
      lead: 'Preserved link to scope notes for documentation, customer support content and static web pages.',
      title: 'Technical Scope — Cyrus Alcala',
      description: 'Scope notes for technical writing, customer support documentation and static websites.',
      proseHtml: `
        <p>See the main <a href="/services/">How I can help</a> page for current documentation, customer support and web scopes, or review my <a href="/hire/">career timeline and résumé</a>.</p>
      `
    }),
    renderPreservedRoute({
      route: '/lab/lighting/',
      eyebrow: 'LAB / STILL COMPARISON',
      heading: 'Product lighting <em>study</em>',
      lead: 'Comparing a single still lamp photograph with a warm lighting reveal in a 15-second vertical edit.',
      title: 'Product Lighting Study — Cyrus Alcala',
      description: 'Original still vs warm light reveal video study by Cyrus Alcala.',
      proseHtml: `
        <p>Inspect the full 15-second vertical playback and side-by-side comparison on <a href="/work/still-to-story/"><strong>From still to story</strong></a>.</p>
        <div class="lamp-compare-grid">
          <figure>
            <img src="/assets/frame/still-source-preview.webp" width="540" height="960" alt="Original unlit brushed-brass table lamp photograph" loading="lazy" decoding="async">
            <figcaption>Original source still</figcaption>
          </figure>
          <figure>
            <img src="/assets/frame/from-still-to-story.webp" width="540" height="960" alt="Warm lit brushed-brass table lamp frame from finished edit" loading="lazy" decoding="async">
            <figcaption>Lit reveal frame</figcaption>
          </figure>
        </div>
      `
    }),
    renderPreservedRoute({
      route: '/useful-stuff/',
      eyebrow: 'USEFUL STUFF',
      heading: 'Small free <em>checklists</em>',
      lead: 'Plain-language guides and directories you can use right away.',
      title: 'Useful Stuff — Cyrus Alcala',
      description: 'Free directories and practical website clarity checklists from Cyrus Alcala.',
      proseHtml: `
        <ul>
          <li><a href="/freebies/"><strong>AI Freebies River</strong></a> — verified free AI tools, courses and local browser utilities.</li>
          <li><a href="/useful-stuff/website-clarity-check/"><strong>Website Clarity Check</strong></a> — a quick checklist to verify what visitors understand in the first five seconds.</li>
        </ul>
      `
    }),
    renderPreservedRoute({
      route: '/useful-stuff/website-clarity-check/',
      eyebrow: 'USEFUL STUFF / CHECKLIST',
      heading: 'Website <em>clarity check</em>',
      lead: 'Five plain questions to test whether a visitor understands your page on a phone.',
      title: 'Website Clarity Check — Cyrus Alcala',
      description: 'A five-point website clarity checklist by Cyrus Alcala.',
      proseHtml: `
        <ol class="sample-steps" style="color:var(--ink);">
          <li style="color:var(--ink-soft);"><span>Can a visitor name what you do within five seconds on a 390 px phone screen without scrolling past a giant banner?</span></li>
          <li style="color:var(--ink-soft);"><span>Is there one real sample of your work immediately reachable, not just claims?</span></li>
          <li style="color:var(--ink-soft);"><span>Are portraits framed with headroom so hair and faces are never accidentally sliced off?</span></li>
          <li style="color:var(--ink-soft);"><span>Does every primary button reach its real destination without requiring an account or desktop browser?</span></li>
          <li style="color:var(--ink-soft);"><span>Can someone read the core content and reach you even if scripts or sound are disabled?</span></li>
        </ol>
      `
    }),
    {
      route: '/resume/',
      title: 'Résumé — Cyrus Alcala',
      description: 'Direct link to Cyrus Alcala’s public résumé PDF.',
      body: `<section class="page-hero"><div class="wrap">
        <p class="eyebrow">PUBLIC RÉSUMÉ</p>
        <h1>Cyrus Alcala — <em>Résumé</em></h1>
        <p class="lead">Open the current public PDF résumé directly, or review the experience timeline on this site.</p>
        <div class="hero-actions" style="margin-top:24px;">
          <a class="btn-ink" href="${esc(contact.resumeUrl)}">Open résumé PDF <span class="arrow" aria-hidden="true">↗</span></a>
          <a class="text-cta" href="/hire/">View experience page <span class="arrow" aria-hidden="true">↗</span></a>
        </div>
      </div></section>`
    },
    {
      route: '/404.html',
      title: 'Page not found — Cyrus Alcala',
      description: 'The requested page could not be found on cyrusalcala.com.',
      noindex: true,
      body: `<section class="page-hero"><div class="wrap">
        <p class="eyebrow">404 / NOT FOUND</p>
        <h1>That page isn’t <em>here.</em></h1>
        <p class="lead">The link may have moved or been mistyped. Start from the homepage, writing sample or experience page.</p>
        <div class="hero-actions" style="margin-top:24px;">
          <a class="btn-ink" href="/">Go to homepage <span class="arrow" aria-hidden="true">↗</span></a>
          <a class="text-cta" href="/#work">Read writing sample <span class="arrow" aria-hidden="true">↗</span></a>
          <a class="text-cta" href="/contact/">Contact Cyrus <span class="arrow" aria-hidden="true">↗</span></a>
        </div>
      </div></section>`
    }
  ];

  return pages.map((page) => ({
    ...page,
    html: renderShell(page)
  }));
}

module.exports = { buildAllPages, renderShell };
