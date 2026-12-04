'use strict';
(() => {
  const tip=document.getElementById('install-tip'), button=document.getElementById('install');
  if(!button)return;
  const installed=()=>window.matchMedia('(display-mode: standalone)').matches || navigator.standalone===true;
  let event;
  window.addEventListener('beforeinstallprompt', e=>{e.preventDefault();event=e;});
  window.addEventListener('appinstalled',()=>{event=null;tip.textContent='App installed.';});
  button.onclick=async()=>{
    if(installed()){tip.textContent='You’re already using the installed app.';return;}
    if(event){
      const current=event;event=null;
      try{await current.prompt();const choice=await current.userChoice;tip.textContent=choice.outcome==='accepted'?'Installation accepted.':'You can still download the offline HTML.';return;}catch{/* Browser may switch to its menu flow. */}
    }
    tip.textContent='On iPhone or iPad, open in Safari, tap Share, then Add to Home Screen. In Chrome or Edge, look for Install app in the browser menu. You can also download the HTML and open it in a browser.';
  };
  if('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/freebies/toolkit/sw.js',{scope:'/freebies/toolkit/'}).then(()=>navigator.serviceWorker.ready).then(()=>{
      const note=document.getElementById('offline-state');
      if(note)note.textContent='Ready to reopen offline on this browser.';
    }).catch(()=>{tip.textContent='For offline use in this browser, download the HTML file.';});
  }
})();
