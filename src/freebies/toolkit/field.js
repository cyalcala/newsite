'use strict';
(() => {
  const byId = id => document.getElementById(id);
  const get = id => byId(id).value.trim();
  const create = (tag, text) => {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  };
  const on = (id, event, handler) => byId(id).addEventListener(event, handler);
  function save(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function textFile(value, filename, mime='text/plain;charset=utf-8') {
    save(new Blob([value], {type:mime}), filename);
  }
  function xml(value) {
    return value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  }
  function setupBrief() {
    const editor = byId('notice');
    const list = byId('brief-rows');
    const entries = new Map();
    const sampleNotes = new Map(Object.entries(JSON.parse(list.dataset.example)));
    const types = ['Information','Action','Deadline or condition','Open question'];
    let rows = [];
    function refresh() {
      list.replaceChildren();
      rows = editor.value.split('\n').map(s => s.trim()).filter(Boolean);
      if (!rows.length || rows.length > 80) {
        list.textContent = 'Enter between 1 and 80 nonempty lines.';
        rows = [];
        return;
      }
      for (const [index, source] of rows.entries()) {
        const key=index+'\n'+source;
        const saved=entries.get(key);
        const suggested=/still to be|unknown|unconfirmed|\?$|to be confirmed/i.test(source) ? 3 :
          /\b(by|unless|if|deadline)\b/i.test(source) ? 2 : /\b(bring|please|must|submit|send|register)\b/i.test(source) ? 1 : 0;
        const row=create('div','');row.className='brief-line';
        const ref=create('button','Source '+(index+1)); ref.type='button';
        ref.onclick=()=>{
          const lines=editor.value.split('\n');
          let offset=0, count=0;
          for (const line of lines) {
            if (line.trim() && ++count === index+1) {
              editor.focus(); editor.setSelectionRange(offset,offset+line.length);break;
            }
            offset+=line.length+1;
          }
        };
        const category=create('select','');category.setAttribute('aria-label','Category for line '+(index+1));
        for (const type of types) category.add(new Option(type,type));
        category.value=saved?.type || types[suggested];
        const wording=create('textarea','');wording.rows=2;wording.maxLength=18000;
        wording.setAttribute('aria-label','Brief wording for line '+(index+1));
        wording.value=saved?.note ?? sampleNotes.get(source) ?? source;
        const remember=()=>entries.set(key,{type:category.value,note:wording.value});
        category.onchange=remember;wording.oninput=remember;
        row.append(ref,category,wording);list.append(row);
      }
    }
    editor.addEventListener('change',refresh);
    refresh();
    return {
      export() {
        if(!rows.length) throw Error('Add a notice with 1–80 lines first.');
        const notes=[...list.children].map((r,i)=>'['+(i+1)+'] '+r.querySelector('select').value+' — '+r.querySelector('textarea').value);
        textFile(['ACTION BRIEF',...notes,'ORIGINAL NOTICE',...rows.map((s,i)=>'['+(i+1)+'] '+s)].join('\n\n'),'action-brief.txt');
      },
      prompt:()=> 'Turn the numbered notice into an action brief. For each audience list actions, deadlines, exceptions and unknowns. Cite each line. Retain relative dates exactly.\n\n'+get('notice').split('\n').filter(s=>s.trim()).map((s,i)=>'['+(i+1)+'] '+s).join('\n')
    };
  }
  function setupMessage() {
    function compose(){
      const recipient=get('recipient');
      const greeting={Warm:'Hi',Formal:'Dear',Direct:'For'}[get('tone')];
      return [recipient && greeting+' '+recipient+(get('tone')==='Direct'?' —':','),get('facts'),get('ask')].filter(Boolean).join('\n\n');
    }
    function draft(){byId('letter').value=compose(); byId('draft-note').textContent='';}
    draft(); on('draft','click',draft);
    byId('message').querySelector('.inputs').addEventListener('input',()=>{byId('draft-note').textContent='Inputs changed. Build draft to replace the editable message.';});
    return {export(){
      if(!get('letter'))throw Error('Write a message before downloading.');
      textFile(get('letter'),'message.txt');
    },prompt:()=> 'Polish this message in a '+get('tone').toLowerCase()+' tone. Keep every agreed fact, deadline and request. Flag ambiguity and do not add promises.\n\n'+(get('letter')||compose())};
  }
  function setupStudy(){
    let deck=[],index=0;
    const area=byId('practice');
    function render(){
      area.replaceChildren();
      if(!deck.length){area.textContent='Each nonempty line needs a question and an answer separated by |.';return;}
      const progress=create('p','Card '+(index+1)+' of '+deck.length);
      const question=create('h3',deck[index][0]);
      const reveal=create('details','');reveal.append(create('summary','Reveal answer'),create('p',deck[index][1]));
      const next=create('button',index===deck.length-1?'Start again':'Next card');next.type='button';
      next.onclick=()=>{index=(index+1)%deck.length;render();area.querySelector('h3').focus();};question.tabIndex=-1;
      area.append(progress,question,reveal,next);
    }
    function parse(){
      deck=get('pairs').split('\n').filter(s=>s.trim()).map(line=>{
        const at=line.indexOf('|');return at<0?[]:[line.slice(0,at).trim(),line.slice(at+1).trim()];
      });
      if(deck.some(pair=>pair.length!==2||!pair[0]||!pair[1]))deck=[];
      index=0;render();
    }
    on('pairs','input',parse);parse();
    return {export(){
      if(!deck.length)throw Error('Finish each question and answer first.');
      const cards=deck.map(([q,a])=>'<section><h2>'+xml(q)+'</h2><details><summary>Answer</summary><p>'+xml(a)+'</p></details></section>');
      const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>My practice deck</title><style>body{max-width:42rem;margin:auto;padding:1rem;font:18px/1.5 system-ui;color:#143b35}section{border-top:1px solid;padding:.5rem;break-inside:avoid}@media print{details::details-content{display:contents}}</style><h1>My practice deck</h1>'+cards.join('')+'<script>window.addEventListener("beforeprint",()=>document.querySelectorAll("details").forEach(d=>d.open=true))<\/script></html>';
      textFile(html,'practice-deck.html','text/html');
    },prompt:()=> 'Teach the concepts in these notes with a new example. Create three transfer questions with separate answers, check arithmetic and flag uncertain facts.\n\n'+get('pairs')};
  }
  function setupPoster(){
    const canvas=byId('poster-image'),ctx=canvas.getContext('2d'),art=byId('poster-art');
    const status=byId('poster').querySelector('.status');
    let photo, request=0;
    function wrap(text,size,maxWidth,maxLines,font){
      let lines;
      for(;size>=12;size-=2){
        ctx.font=font.replace('SIZE',size);
        lines=[''];
        for(const word of text.split(/\s+/)){
          const last=lines.length-1,candidate=[lines[last],word].filter(Boolean).join(' ');
          if(lines[last] && ctx.measureText(candidate).width>maxWidth)lines.push(word);
          else lines[last]=candidate;
        }
        if(lines.length<=maxLines && lines.every(s=>ctx.measureText(s).width<=maxWidth))break;
      }
      return {lines,size:Math.max(size,12)};
    }
    function draw(){
      const bg={Evergreen:'#153c35','After hours':'#161635',Clay:'#662e2a'}[get('palette')];
      ctx.fillStyle=bg;ctx.fillRect(0,0,1080,1080);
      const img=photo||art;
      if(img.naturalWidth){
        const ratio=Math.max(1080/img.naturalWidth,560/img.naturalHeight);
        const w=1080/ratio,h=560/ratio;
        ctx.drawImage(img,(img.naturalWidth-w)/2,(img.naturalHeight-h)/2,w,h,0,0,1080,560);
      }
      ctx.fillStyle='#f5e9ad';ctx.fillRect(52,605,80,8);ctx.fillStyle='#fffdf0';
      const title=wrap(get('poster-title'),106,976,3,'bold SIZEpx Georgia');
      title.lines.forEach((line,i)=>ctx.fillText(line,52,670+title.size*.7+i*title.size,976));
      const meta=wrap(get('poster-detail'),36,976,2,'SIZEpx Arial');
      meta.lines.forEach((line,i)=>ctx.fillText(line,52,993+i*meta.size,976));
      canvas.setAttribute('aria-label',[get('poster-title'),get('poster-detail'),get('palette')+' poster'].join('. '));
    }
    for(const id of ['poster-title','poster-detail','palette'])on(id,'input',draw);
    on('poster-art','load',draw);
    on('photo','change',async()=>{
      const seq=++request,file=byId('photo').files[0];
      if(!file)return;
      try {
        if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>8*1024*1024)throw Error('Choose a JPEG, PNG or WebP under 8 MB.');
        const reader=new FileReader();const data=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});
        const img=new Image();img.src=data;await img.decode();
        if(seq!==request)return;
        photo=img;status.textContent='Photo ready.';draw();
      }catch(e){if(seq===request)status.textContent=e.message||'Unable to read this image.';}
    });
    on('reset-photo','click',()=>{request++;photo=null;byId('photo').value='';status.textContent='River illustration selected.';draw();});draw();
    return {async export(){
      if(!get('poster-title'))throw Error('Add a poster title first.');
      if(!photo && !art.naturalWidth)await art.decode();
      draw();
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      if(!blob)throw Error('Unable to export this poster.');
      save(blob,'poster.png');
    },prompt:()=> 'Propose three visual directions for a square event poster. Keep the supplied wording and facts exact. Describe the image and layout separately.\n\n'+[get('poster-title'),get('poster-detail'),get('palette')].join('\n')};
  }
  function setupCompare(){
    let report='';
    function calculate(){
      const area=byId('comparison');area.replaceChildren();report='';
      const inputs=[...byId('compare').querySelectorAll('input')];
      if(inputs.some(f=>!f.validity.valid)){area.textContent='Enter a whole quantity from 1 to 1,000,000 and nonnegative prices with up to two decimals.';return;}
      const qty=Number(get('units')), cents=id=>Math.round(Number(get(id))*100);
      const a=cents('unitA'),b=cents('unitB'),fa=cents('feeA'),fb=cents('feeB');
      const money=n=>new Intl.NumberFormat(undefined,{style:'currency',currency:get('currency')}).format(n/100);
      const ta=qty*a+fa,tb=qty*b+fb;
      const winner=ta===tb?'The offers tie.':'Offer '+(ta<tb?'A':'B')+' saves '+money(Math.abs(ta-tb))+'.';
      let threshold;
      if(a===b)threshold='Equal unit prices. The one-time fees determine the result at every quantity.';
      else {
        const cross=(fb-fa)/(a-b),cheaper=a<b?'A':'B';
        if(cross<1) threshold='Offer '+cheaper+' is cheaper at every positive whole quantity.';
        else threshold=(Number.isInteger(cross)?'At '+cross+' units the offers tie. ':'')+'Offer '+cheaper+' is cheaper from '+(Math.floor(cross)+1)+' units.';
      }
      const costs=['Offer A · '+qty+' × '+money(a)+' + '+money(fa)+' = '+money(ta),'Offer B · '+qty+' × '+money(b)+' + '+money(fb)+' = '+money(tb)];
      report=[winner,...costs,threshold].join('\n\n');
      area.append(create('h3',winner),...costs.map(s=>create('p',s)),create('p',threshold));
    }
    byId('compare').querySelector('.inputs').addEventListener('input',calculate);calculate();
    return {export(){if(!report)throw Error('Complete both valid quotes first.');textFile(report,'offer-comparison.txt');},prompt:()=>{if(!report)throw Error('Complete both valid quotes first.');return 'Review this price comparison. Identify non-price questions that could change a decision, including timing and scope. Do not invent vendor terms.\n\n'+report;}};
  }
  const factories={'action-brief':setupBrief,message:setupMessage,study:setupStudy,poster:setupPoster,compare:setupCompare};
  const panels=[...document.querySelectorAll('[data-tool]')];
  for(const panel of panels){
    const actions=factories[panel.id]();
    const status=panel.querySelector('.status');
    panel.querySelector('[data-export]').onclick=async()=>{
      try{await actions.export();status.textContent='Download prepared.';}catch(e){status.textContent=e.message;}
    };
    const prompt=panel.querySelector('.prompt textarea');
    panel.addEventListener('input',()=>{prompt.hidden=true;prompt.value='';});
    panel.querySelector('[data-prompt]').onclick=()=>{
      try{prompt.value=actions.prompt();prompt.hidden=false;prompt.focus();prompt.select();}catch(e){status.textContent=e.message;}
    };
  }
  const links=[...document.querySelectorAll('.tabs a')];
  function select(){
    if(!links.length)return;
    const current=panels.find(p=>location.hash==='#'+p.id) || (location.hash && panels.find(p=>!p.hidden)) || panels[0];
    panels.forEach(p=>p.hidden=p!==current);
    for(const link of links){if(link.hash==='#'+current.id)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');}
  }
  select();window.addEventListener('hashchange',select);
  document.documentElement.classList.add('ready');
})();
