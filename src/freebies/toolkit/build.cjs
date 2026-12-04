'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {items,base,getPath,body,footer}=require('./pages.cjs');

module.exports=function buildToolkit(root){
  const dest=path.join(root,'build',base);
  const source=name=>fs.readFileSync(path.join(__dirname,name));
  const downloads=path.join(dest,'downloads');
  fs.mkdirSync(downloads,{recursive:true});
  const illustration=fs.readFileSync(path.join(root,'assets/freebies/reference-featured.webp'));
  const embedded='data:image/webp;base64,'+illustration.toString('base64');
  fs.writeFileSync(path.join(dest,'river.webp'),illustration);
  const css=source('field.css'),js=source('field.js');
  const files=['field.css','field.js','install.js','icon-192.png','icon-512.png'];
  for(const file of files)fs.writeFileSync(path.join(dest,file),source(file));
  const urls=[...files,'river.webp'].map(file=>base+file);
  for(const item of items){
    const url=getPath(item);
    const manifest={id:url,start_url:url,scope:url,display:'standalone',name:item.name+' · AI Freebies River',short_name:item.name,description:item.description,theme_color:'#153f43',background_color:'#efefe3',icons:[192,512].map(size=>({src:base+'icon-'+size+'.png',sizes:size+'x'+size,type:'image/png',purpose:'any maskable'}))};
    fs.writeFileSync(path.join(root,'build',url,'app.webmanifest'),JSON.stringify(manifest));
    const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${item.name} · AI Freebies River</title><style>${css}</style></head><body><main>${body(item,true,embedded)}</main>${footer}<script>${js}</script></body></html>`;
    fs.writeFileSync(path.join(downloads,item.id+'.txt'),html.replace(/^[ \t]+$/gm,''));
    urls.push(url,url+'app.webmanifest',base+'downloads/'+item.id+'.txt');
  }
  const worker=source('worker.js');
  const hash=crypto.createHash('sha256').update(worker);
  for(const url of urls)hash.update(url).update(fs.readFileSync(path.join(root,'build',url,url.endsWith('/')?'index.html':'')));
  const cache='river-field-kit-'+hash.digest('hex').slice(0,16);
  fs.writeFileSync(path.join(dest,'sw.js'),`const CACHE_NAME=${JSON.stringify(cache)};\nconst FILES=${JSON.stringify(urls)};\n${worker}`);
};
