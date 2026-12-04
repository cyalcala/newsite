'use strict';
const cards = require('./cards.json');
const { escapeHtml } = require('../escape.cjs');

const path = '/freebies/lab/prompt-builder/pocket-guide/';
const assets = '/freebies/sharing/pocket/';
const title = 'The AI Pocket Guide';
const description = 'Six everyday ways to use AI. Start with a worked example, adapt the prompt to your own task, and check the answer.';
const footer = '<footer>AI Freebies River · Cyrus Alcala <span>Edition 1 · November 2026</span></footer>';

function card(item, index, offline) {
  const id = item.id;
  return `<article id="${id}" class="card" aria-labelledby="${id}-title">
    <div class="folio">FIELD NOTE ${String(index + 1).padStart(2, '0')} / 06 <span>${item.verb.toUpperCase()}</span></div>
    <h2 id="${id}-title">${escapeHtml(item.title)}</h2>
    <p class="example">Worked example · ${escapeHtml(item.example)}</p>
    <div class="spread"><div class="raw"><h3>What you have</h3><p>${escapeHtml(item.notes)}</p>
    <h3>The ask</h3><p class="ask">${escapeHtml(item.ask)}</p></div>
    <div class="result"><h3>A usable result</h3><p class="lines">${escapeHtml(item.answer)}</p></div></div>
    <div class="check"><h3>Check it yourself</h3><p>${escapeHtml(item.check)}</p></div>
    <details class="adapt"><summary>Use this with my own material</summary>
      <label for="${id}-notes">My notes or source text</label>
      <textarea id="${id}-notes" rows="4" maxlength="16000" placeholder="Paste only the details you’re comfortable putting into an AI chat."></textarea>
      <label for="${id}-context">Who is this for? What matters most? <small>(optional)</small></label>
      <input id="${id}-context" maxlength="500" placeholder="For example, a teammate who has five minutes">
      <button type="button" data-action="prompt">Prepare my prompt</button>
      <div class="out" hidden><label for="${id}-out">Your prompt · ready to paste into an AI chat you choose</label>
      <textarea id="${id}-out" rows="7" readonly></textarea>
      <button type="button" data-action="copy">Copy my prompt</button></div>
      <p class="privacy">Your notes stay in this tab. Closing it clears them. Using an outside AI chat is optional and its access terms apply.</p>
    </details>
    <details class="further"><summary>Take it further</summary><p>${escapeHtml(item.stretch)}</p></details>
    <div class="tools"><button type="button" data-action="example">Copy worked example</button>
      ${offline ? '' : '<button type="button" data-action="share">Copy link to this example</button>'}</div>
    <p role="status" class="status"></p>
    <div class="print-stretch"><h3>Take it further</h3><p>${escapeHtml(item.stretch)}</p></div>
    <p class="print-brand">The AI Pocket Guide · AI Freebies River · Cyrus Alcala<br>cyrusalcala.com/freebies/ · Edition 1 · November 2026</p>
  </article>`;
}

function body(offline = false) {
  return `<section class="cover"><p class="imprint">AI FREEBIES RIVER <span>/</span> FIELD GUIDES</p>
    <h1>The AI <em>Pocket Guide.</em></h1>
    <p>Pick something you need to do. See the rough notes, the ask, and a finished example. Then try it on your own work.</p>
    ${offline ? '' : `<a class="download" href="${assets}ai-pocket-guide.pdf" download>Download the field cards <small>PDF</small></a>`}
  </section>
  <nav aria-label="Choose a task" class="moves">${cards.map(item => `<a href="#${item.id}">${item.verb}</a>`).join('')}</nav>
  <div class="cards">${cards.map((item, index) => card(item, index, offline)).join('')}</div>
  ${offline ? '' : `<aside class="take"><p><strong>Taking it somewhere?</strong> The offline edition includes all six examples and the prompt editor.</p><a href="${assets}ai-pocket-guide.zip" download>Save the offline guide <small>ZIP</small></a></aside>`}`;
}

module.exports = {
  body, footer, title, description, path,
  page: {
    path, title, description, titleSuffix: ' · AI Freebies River', layout: 'river',
    headerHtml: '<header class="top"><a href="/freebies/">← AI Freebies River</a></header>',
    footerHtml: footer, includeSiteCss: false, bodyClass: 'pocket', body: body(),
    css: [assets + 'guide.css'], js: [assets + 'guide.js'], ogImage: assets + 'pocket-guide.png', jsonLd: null
  }
};
