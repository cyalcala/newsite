'use strict';

const { escapeHtml, escapeAttr } = require('../escape.cjs');
const { renderRiverPageShell } = require('./layout.cjs');

const LABELS_GLOSSARY = [
  ['Open Source (OSI)', 'Libre ang source code', 'Puwedeng i-download, gamitin, at i-audit nang libre (maaaring mangailangan ng sariling PC o server).'],
  ['Free Hosted (No Expiry)', 'Libreng web tool (walang expiration)', 'Gumagana sa browser na walang trial timer. Tingnan pa rin kung may daily limit o kailangang account.'],
  ['Free Tier (Limited)', 'May libreng quota', 'Libre hanggang sa takdang bilang ng credits o paggamit bawat araw/buwan.'],
  ['Free Credits (Expiring)', 'May paunang libreng credits', 'May limitadong credits na nauubos o nag-e-expire; hindi pang-matagalang unlimited free.'],
  ['Free Trial (Opt-in)', 'Trial lamang (nakatago by default)', 'Hindi kasama sa default catalog. Ipinapakita lang kapag pinili mong isama sa filter.'],
  ['Unknown', 'Hindi pa beripikado', 'Walang malinaw na tala mula sa opisyal na pahina—hindi namin hinuhulaan.']
];

function renderFilipinoGuidePage(data) {
  const getColCount = (slug) => (data.m2 && data.m2.collectionMembers && data.m2.collectionMembers.get(slug) ? data.m2.collectionMembers.get(slug).length : 0);
  const phoneCount = getColCount('works-on-a-phone');
  const noSignupCount = getColCount('no-signup');
  const commercialCount = getColCount('commercial-use-allowed');
  const phoneNoSignupCount = getColCount('phone-no-signup');

  const glossaryRows = LABELS_GLOSSARY.map(([en, fil, note]) => `<tr>
    <th scope="row">${escapeHtml(en)}</th>
    <td>${escapeHtml(fil)}</td>
    <td>${escapeHtml(note)}</td>
  </tr>`).join('');

  const body = `
<section class="river-page-header" aria-labelledby="river-fil-heading">
  <div class="river-container">
    <p class="river-kicker">Gabay sa Filipino &amp; English · Radical Accessibility</p>
    <h1 id="river-fil-heading">AI Freebies River sa Filipino &amp; Taglish</h1>
    <p class="river-lead">Walang bayad na paghahanap ng mga libreng AI tools, kurso, at templates—kahit Android phone lang o low-spec na laptop ang gamit mo. Walang mandatory login at malinaw kung kailan may limit o kailangan ng account.</p>
    <div class="river-hero-actions">
      <a class="river-btn river-btn-primary" href="/freebies/quick-wins/phone-no-signup/">Phone, walang sign-up (${escapeHtml(String(phoneNoSignupCount))})</a>
      <a class="river-btn river-btn-secondary" href="/freebies/catalog/?device=phone">Gumagana sa phone (${escapeHtml(String(phoneCount))})</a>
      <a class="river-btn river-btn-secondary" href="/freebies/kits/filipino-starter-path/">Filipino Starter Path</a>
    </div>
  </div>
</section>

<section class="river-section" aria-labelledby="river-fil-paths-heading">
  <div class="river-container">
    <h2 id="river-fil-paths-heading">Apat na mabilis na simula (Quick-win routes)</h2>
    <div class="river-editorial-grid">
      <article class="river-editorial-panel">
        <div class="river-card-badges"><span class="river-badge river-badge-free">${escapeHtml(String(noSignupCount))} browser tools</span></div>
        <h3 class="river-m2-h"><a href="/freebies/quick-wins/no-signup/">1. Buksan agad, walang sign-up</a></h3>
        <p>Mga web tool at gabay na puwedeng buksan agad sa browser nang hindi gumagawa ng bagong account.</p>
      </article>
      <article class="river-editorial-panel">
        <div class="river-card-badges"><span class="river-badge river-badge-info">Phone &amp; low-data</span></div>
        <h3 class="river-m2-h"><a href="/freebies/catalog/?device=no-gpu&amp;no_code=1">2. Walang coding &amp; walang mamahaling GPU</a></h3>
        <p>Piliin ang mga tool na hindi nangangailangan ng gaming PC o coding para sa trabaho, pag-aaral, at content.</p>
      </article>
      <article class="river-editorial-panel">
        <div class="river-card-badges"><span class="river-badge river-badge-free">VA &amp; Freelancing</span></div>
        <h3 class="river-m2-h"><a href="/freebies/earn/">3. Para sa Virtual Assistants at Freelancers</a></h3>
        <p>Libreng practice files, TESDA at Vibe Coders PH links, at handoff templates para makabuo ng sariling portfolio.</p>
      </article>
      <article class="river-editorial-panel">
        <div class="river-card-badges"><span class="river-badge river-badge-neutral">${escapeHtml(String(commercialCount))} commercial-allowed</span></div>
        <h3 class="river-m2-h"><a href="/freebies/quick-wins/commercial-use-allowed/">4. Puwedeng gamitin sa negosyo o kliyente</a></h3>
        <p>Mga resources na may naitalang lisensya na pumapayag sa commercial use. Basahin pa rin ang link ng orihinal na lisensya.</p>
      </article>
    </div>
  </div>
</section>

<section class="river-section" aria-labelledby="river-fil-glossary-heading">
  <div class="river-container">
    <h2 id="river-fil-glossary-heading">Kahulugan ng mga access label (Truthful free labels)</h2>
    <p>Hindi kami gumagamit ng nakalilitong generic na “FREE” badge. Ito ang totoong ibig sabihin ng bawat label:</p>
    <div class="river-m2-table-wrap" tabindex="0" role="region" aria-label="Filipino translation of River access labels">
      <table class="river-m2-table">
        <caption class="river-sr-only">Kahulugan ng mga access label sa AI Freebies River</caption>
        <thead><tr><th scope="col">English label</th><th scope="col">Sa Filipino</th><th scope="col">Ano ang dapat tandaan</th></tr></thead>
        <tbody>${glossaryRows}</tbody>
      </table>
    </div>
  </div>
</section>

<section class="river-section" aria-labelledby="river-fil-tips-heading">
  <div class="river-container">
    <div class="river-detail-panel">
      <h2 id="river-fil-tips-heading">Tip para sa mabagal na internet o prepaid data</h2>
      <p>Pindutin ang <strong>Data-saver mode</strong> sa ibaba ng kahit anong pahina ng River (o i-on ang Data Saver sa Chrome/Android) upang itago ang mga larawan at ihinto ang background update checks. Puwede ring i-download ang mga offline HTML tools sa <a href="/freebies/toolkit/">River Field Kit</a> at <a href="/freebies/lab/prompt-builder/pocket-guide/">AI Pocket Guide</a> para magamit kahit walang internet.</p>
      <div class="river-detail-actions">
        <a class="river-btn river-btn-primary" href="/freebies/catalog/">Buksan ang Full Catalog</a>
        <a class="river-btn river-btn-secondary" href="/freebies/start/">English Start Here</a>
      </div>
    </div>
  </div>
</section>`;

  return renderRiverPageShell({
    currentPath: '/freebies/filipino/',
    activeNav: 'discover',
    title: 'Filipino & Taglish Guide',
    description: 'Libreng gabay sa Filipino at English para sa AI tools, kurso, at templates na gumagana sa phone at low-spec na computer.',
    ogImage: '/freebies/og/home.png',
    body
  });
}

module.exports = { renderFilipinoGuidePage };
