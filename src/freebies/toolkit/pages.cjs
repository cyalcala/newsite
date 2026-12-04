'use strict';
const { escapeHtml } = require('../escape.cjs');
const base = '/freebies/toolkit/';
const kit = { id: 'river-field-kit', name: 'River Field Kit', description: 'Five free tools to make an action brief, a message, practice cards, a poster, or a price comparison.' };
const notice = [
  'Saturday’s repair workshop has moved from the hall to the library side room.',
  'Registered participants keep their places. If you can attend, there is no need to reply.',
  'If you cannot attend, email the organizer by Thursday at noon.',
  'Bring the item you want to repair. Tools are provided.',
  'The accessible entrance is still to be confirmed.'
].join('\n');

function field(id, label, value, options = {}) {
  const attrs = options.number ? 'type="number" required min="0" max="1000000" step="0.01"' : 'maxlength="240"';
  const input = options.rows ? `<textarea id="${id}" maxlength="18000" rows="${options.rows}">${escapeHtml(value)}</textarea>` :
    `<input id="${id}" ${attrs} value="${escapeHtml(value)}">`;
  return `<label for="${id}">${label}</label>${input}`;
}

const sampleNotes = [
  'New venue for Saturday: library side room.',
  'Still attending? Your place is held. No reply needed.',
  'Cancelling? Email the organizer by Thursday at noon.',
  'Bring your repair item. The workshop provides tools.',
  'Confirm the accessible entrance before travelling.'
];
const tools = [
  { id:'action-brief', name:'Action brief', title:'What do I need to do?', description:'Turn a notice into a checklist with the original wording attached.', output:'Download brief', sample:'A workshop moved rooms. People who can attend can keep their booking. Only people cancelling need to email by Thursday at noon.',
    inputs: field('notice','Original notice · one point per line',notice,{rows:8}),
    result:'<p class="small">Review each suggested category and edit the wording. Select a source number to check the original.</p><div id="brief-rows" data-example="'+escapeHtml(JSON.stringify(Object.fromEntries(notice.split('\n').map((line,i)=>[line,sampleNotes[i]]))))+'"></div>' },
  { id:'message', name:'Message writer', title:'Write a message you can send.', description:'Build a draft from the facts, choose a tone, then edit it in your own words.', output:'Download message', sample:'Hi repair café volunteers, the workshop is moving to the library. Please meet at the side room at 9:45 am.',
    inputs: field('recipient','Who is it for?','repair café volunteers')+field('facts','What should they know?','Saturday’s workshop is moving to the library side room. The start time is still 10 am.',{rows:3})+field('ask','What do they need to do?','Please arrive at 9:45 am so we can set up together.',{rows:2})+'<label for="tone">Tone</label><select id="tone"><option>Warm</option><option>Formal</option><option>Direct</option></select><button type="button" id="draft">Build draft</button>',
    result:'<label for="letter">Editable message</label><textarea id="letter" rows="9"></textarea><p id="draft-note" role="status"></p>' },
  { id:'study', name:'Practice cards', title:'Learn it. Then test yourself.', description:'Turn pairs of questions and answers into a practice deck. Reveal each answer when you’re ready.', output:'Download practice deck', sample:'When is the median useful? When an unusually large or small value would distort the mean.',
    inputs:field('pairs','Notes · one question | answer pair per line','What is the median? | The middle value in sorted data. For an even count, average the two middle values.\nWhat is the median of 2, 3, 3, 4, 18? | 3 minutes. The third number is the middle value.\nWhat if 18 becomes 28? | The mean increases by 2 minutes. The median stays at 3.',{rows:7}),
    result:'<div id="practice"></div><p class="small">The download is an offline deck with answers you can reveal or print.</p>' },
  { id:'poster', name:'Poster maker', title:'Make a poster worth passing around.', description:'Make a square poster from a photo or the River illustration. Set the title, date, and place, then save it as a PNG.', output:'Download poster', sample:'An illustrated poster for the Saturday Repair Café, 10 am at the library side room.',
    inputs:field('poster-title','Poster title','Saturday Repair Café')+field('poster-detail','Event details','10 AM  /  LIBRARY SIDE ROOM')+'<label for="palette">Color treatment</label><select id="palette"><option>Evergreen</option><option>After hours</option><option>Clay</option></select><label for="photo">Use your photo · JPEG, PNG or WebP, up to 8 MB</label><input type="file" id="photo" accept="image/jpeg,image/png,image/webp"><button id="reset-photo" type="button">Use River illustration</button>',
    result:'<canvas id="poster-image" width="1080" height="1080" aria-label="Poster preview"></canvas><img hidden id="poster-art" src="ART_SOURCE" alt="">' },
  { id:'compare', name:'Offer comparison', title:'Which offer works out cheaper?', description:'Enter two quotes in the same currency. Compare the total today and see when the cheaper option changes.', output:'Download comparison', sample:'For 80 programs, ₱12 each costs ₱960. At ₱9 each plus ₱200 delivery, the total is ₱920. The second offer is cheaper from 67 copies.',
    inputs:'<label for="units">How many units?</label><input type="number" id="units" value="80" min="1" max="1000000" step="1" required><label for="currency">Currency</label><select id="currency"><option>PHP</option><option>USD</option><option>EUR</option><option>GBP</option><option>INR</option></select>'+['A','B'].map((shop,i)=>`<fieldset><legend>Offer ${shop}</legend>${field('unit'+shop,'Price per unit',i?9:12,{number:true})}${field('fee'+shop,'One-time fee',i?200:0,{number:true})}</fieldset>`).join(''),
    result:'<div id="comparison" aria-live="polite"></div>' }
];
const getPath = item => item===kit ? base : base+item.id+'/';
const footer = '<footer>AI Freebies River · Cyrus Alcala</footer>';
function section(t, art){
  return `<section class="work" id="${t.id}" data-tool="${t.id}"><header><h2>${t.title}</h2><p>${t.description}</p></header><noscript><p>${t.sample} Enable JavaScript to edit and export your own version.</p></noscript><div class="grid"><div class="inputs interactive">${t.inputs}</div><div class="result interactive">${t.result.replace('ART_SOURCE',art)}<div class="actions"><button class="download" type="button" data-export>${t.output}</button></div><p class="status" role="status"></p></div></div><details class="interactive prompt"><summary>Use this material with an AI assistant</summary><p>Prepare a prompt here. You choose what to copy to an outside chat.</p><button data-prompt type="button">Prepare prompt</button><textarea aria-label="Prompt to copy" readonly hidden rows="6"></textarea></details></section>`;
}
function body(item, offline=false, art=base+'river.webp'){
  const all=item===kit;
  const items=all?tools:[item];
  return `<div class="cover"><div><p class="brand">AI FREEBIES RIVER</p><h1>${item.name}</h1><p class="lead">${all?'Make something you can use today. Pick a tool, try it with your own material, and keep the result.':item.description}</p>${offline ? '' : '<a href="#take-it">Install or download ↓</a>'}</div><img src="${art}" alt=""></div>
  ${all?`<nav class="tabs" aria-label="Choose a freebie">${tools.map(t=>`<a href="#${t.id}">${t.name}</a>`).join('')}</nav>`:''}
  ${items.map(t=>section(t,art)).join('')}
  ${offline?'':`<aside class="keep" id="take-it"><h2>Take ${all?'the kit':'this tool'} with you</h2><a class="download" href="${base}downloads/${item.id}.txt" download="${item.id}.html">Download offline HTML</a> <button type="button" id="install">Install app</button><p id="install-tip" role="status"></p><p class="small" id="offline-state"></p>
  <p class="small">The HTML file opens in a browser without an account or connection. Your edits stay in this tab. Export your work before closing.</p>
  ${all?`<details><summary>Get just one tool</summary><ul>${tools.map(t=>`<li><a href="${getPath(t)}">${t.name}</a></li>`).join('')}</ul></details>`:`<a href="${base}">See all five tools</a>`}</aside>`}`;
}
const items=[kit,...tools];
const pages=items.map(t=>({path:getPath(t),layout:'river',title:t.name,titleSuffix:' · AI Freebies River',description:t.description,ogImage:'/freebies/og/home.png',includeSiteCss:false,css:[base+'field.css'],js:[base+'field.js',base+'install.js'],jsonLd:null,headerHtml:'<header class="top"><a href="/freebies/">← AI Freebies River</a></header>',footerHtml:footer,headExtra:`<link rel="manifest" href="${getPath(t)}app.webmanifest"><link rel="apple-touch-icon" href="${base}icon-192.png">`,body:body(t)}));
module.exports={base,items,getPath,pages,body,footer};
