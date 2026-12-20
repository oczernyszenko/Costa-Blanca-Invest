'use strict';
// Neutral landing previews, independent of Facebook sharing and PDF.
// Run from GitHub Actions: node pl/partner-property/generate-preview.js
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '../..');
const SITE = 'https://costa-blanca-invest.com';
const OUTPUT = path.join(ROOT, 'p');
const ALLOWED_HOSTS = new Set(['costa-blanca-invest.com','www.costa-blanca-invest.com','alacantstar.pro','www.alacantstar.pro','www.celebrityalicante.com','celebrityalicante.com']);
const CATEGORIES = [['new-developments','n'],['resale','r']];
const VALID_ID = /^[a-zA-Z0-9_-]{1,100}$/;
const VALID_PAGE = /^[nr]\/[a-zA-Z0-9_-]{1,100}\.html$/;
const LIMIT = 20 * 1024 * 1024;
const arr = x => Array.isArray(x) ? x : [];

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function clean(s) {
  return String(s ?? '').replace(/<[^>]*>/g,' ')
    .replace(/(?:https?:\/\/|www\.|mailto:|tel:)[^\s<>()]+/gi,'')
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'')
    .replace(/(?:\+\d{1,3}|00\d{1,3})[\s().-]*(?:\d[\s().-]*){7,13}/g,'')
    .replace(/(?<![\d€])(?:[6789]\d{2})[ .-]?\d{3}[ .-]?\d{3}(?!\d)/g,'')
    .replace(/\bCosta Blanca Invest\b|\bCelebrity(?:\s+Alicante)?\b|\bAlacant\s*Star\b/gi,'')
    .replace(/\s+/g,' ').trim();
}
function publishable(p,category) {
  if(!p||p.isComingSoon)return false;
  const active=['active','available','published'].includes(p.status);
  if(category==='resale'){
    const q=p.dataQuality||{};
    return active && q.photoRightsVerified===true && q.legalStatusVerified!==false &&
      (q.availabilityVerified===true||q.publicationApproved===true);
  }
  return active||['reserved','sold'].includes(p.status);
}
function getId(p) {
  return String(p.publicCode||p.id||p.objectCode||p.slug||'').trim();
}
function amount(x) {
  const n=Number(x);
  return x!=null&&x!==''&&Number.isFinite(n)&&n>0
    ? n.toLocaleString('ru-RU',{maximumFractionDigits:2}).replace(/\s/g,' ')+' €' : '';
}
function publicPrice(p,category) {
  const q=p.pricing||{};
  if(category==='new-developments'){
    const start=amount(q.priceFrom),end=amount(q.priceTo);
    if(start)return end&&end!==start?start+' – '+end:end===start?start:'от '+start;
  }
  return amount(p.priceValue??q.price)||clean(p.translations?.ru?.price||p.price||q.priceText);
}
function getPhotoUrls(p,category) {
  const raw=[p.media?.mainImage,p.image,p.mainImage,...arr(p.galleryOrdered?.photos),
    ...arr(p.media?.gallery),...arr(p.media?.images),...arr(p.images),...arr(p.gallery),...arr(p.photos)];
  const plans=new Set([...arr(p.media?.floorPlans),...arr(p.floorPlans)].map(x=>typeof x==='string'?x:x?.url||x?.src));
  const result=[];
  for(const entry of raw){
    const value=typeof entry==='string'?entry:entry?.url||entry?.src||entry?.image;
    if(typeof value!=='string'||plans.has(value)||!value.trim())continue;
    try{
      const url=new URL(value,SITE+'/pl/'+category+'/');
      if(url.protocol!=='https:'||url.username||url.password||!ALLOWED_HOSTS.has(url.hostname))continue;
      if(!result.includes(url.href))result.push(url.href);
    }catch{}
  }
  return result.slice(0,7);
}
async function readPhoto(raw){
  let url=new URL(raw);
  if(url.hostname==='costa-blanca-invest.com'||url.hostname==='www.costa-blanca-invest.com'){
    const filename=path.resolve(ROOT,'.'+decodeURIComponent(url.pathname));
    if(filename.startsWith(ROOT+path.sep)){
      try {
        const f=await fs.stat(filename);
        if(f.isFile()&&f.size<=LIMIT)return await fs.readFile(filename);
      }catch{}
    }
  }
  for(let i=0;i<4;i++){
    if(url.protocol!=='https:'||url.username||url.password||!ALLOWED_HOSTS.has(url.hostname))throw Error('Unsupported image host');
    const res=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(12000),headers:{'User-Agent':'CostaBlancaInvest-Preview/1.0','Accept':'image/*'}});
    if(res.status>=300&&res.status<400&&res.headers.get('location')){
      await res.body?.cancel();url=new URL(res.headers.get('location'),url);continue;
    }
    if(!res.ok||Number(res.headers.get('content-length'))>LIMIT){await res.body?.cancel();throw Error('Image HTTP '+res.status);}
    if(!res.body)throw Error('Empty image');
    const reader=res.body.getReader(),chunks=[];let total=0;
    try {
      while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>LIMIT)throw Error('Image too large');chunks.push(Buffer.from(value));}
    } finally {await reader.cancel().catch(()=>{});}
    return Buffer.concat(chunks,total);
  }
  throw Error('Too many image redirects');
}
async function imageFor(p,category){
  for(const url of getPhotoUrls(p,category)){
    try{
      const input=await readPhoto(url);
      return await sharp(input,{limitInputPixels:80_000_000})
        .rotate().resize(1200,630,{fit:'cover',position:'centre'})
        .flatten({background:'white'}).jpeg({quality:82,mozjpeg:true}).toBuffer();
    }catch(e){console.warn('Photo unavailable:',getId(p),e.message);}
  }
  return null;
}
function makePage(p,category,key,imageHash){
  const id=getId(p);
  const title=(clean(p.translations?.ru?.title||p.title)||'Недвижимость в Испании').slice(0,150);
  const city=clean(p.location?.city||p.city);
  const price=publicPrice(p,category);
  const state=p.status==='sold'?'Продан':p.status==='reserved'?'Забронирован':'';
  const details=[state,city&&!title.toLowerCase().includes(city.toLowerCase())?city:'',price&&!title.includes(price)?price:'','Фото и характеристики объекта'].filter(Boolean).join(' · ');
  const url=SITE+'/p/'+key;
  const img=SITE+'/p/'+key.replace(/\.html$/,'.jpg')+'?v='+imageHash;
  const target=SITE+'/pl/partner-property/?category='+category+'&id='+encodeURIComponent(id)+'&lang=ru';
  return '<!doctype html>\n<html lang="ru"><head>\n'+
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">\n'+
    '<title>'+esc(title)+'</title>\n<meta name="description" content="'+esc(details)+'">\n'+
    '<meta name="robots" content="noindex, noarchive">\n'+
    '<meta property="og:type" content="website">\n<meta property="og:locale" content="ru_RU">\n'+
    '<meta property="og:title" content="'+esc(title)+'">\n<meta property="og:description" content="'+esc(details)+'">\n'+
    '<meta property="og:url" content="'+esc(url)+'">\n<meta property="og:image" content="'+esc(img)+'">\n'+
    '<meta property="og:image:secure_url" content="'+esc(img)+'">\n<meta property="og:image:type" content="image/jpeg">\n'+
    '<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n'+
    '<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:title" content="'+esc(title)+'">\n'+
    '<meta name="twitter:description" content="'+esc(details)+'">\n<meta name="twitter:image" content="'+esc(img)+'">\n'+
    '<link rel="canonical" href="'+esc(url)+'">\n'+
    '<script>if(!/^WhatsApp|facebookexternalhit|Facebot|Twitterbot|TelegramBot|LinkedInBot|Discordbot|Slackbot/i.test(navigator.userAgent)){window.location.replace('+JSON.stringify(target)+');}</script>\n'+
    '</head><body style="font:16px system-ui;margin:32px;text-align:center"><a href="'+esc(target)+'">'+esc(title)+'</a></body></html>\n';
}
async function generate(){
  // Read and validate both catalogues before writing anything.
  const entries=[];
  for(const [category,prefix] of CATEGORIES){
    const data=JSON.parse(await fs.readFile(path.join(ROOT,'pl',category,'projects.json'),'utf8'));
    if(!Array.isArray(data)||!data.length)throw Error('Empty catalogue: '+category);
    const used=new Set();
    for(const p of data.filter(p=>publishable(p,category))){
      const id=getId(p);
      if(!VALID_ID.test(id))throw Error('Invalid public ID: '+id);
      if(used.has(id))throw Error('Duplicate public ID: '+id);
      used.add(id);
      entries.push({p,category,key:prefix+'/'+id+'.html'});
    }
  }
  if(!entries.length)throw Error('No public properties');
  await fs.mkdir(OUTPUT,{recursive:true});
  const manifestPath=path.join(OUTPUT,'manifest.json');
  let previous=[];
  try {
    const m=JSON.parse(await fs.readFile(manifestPath,'utf8'));
    if(m.version===1&&Array.isArray(m.pages))previous=m.pages.filter(x=>typeof x==='string'&&VALID_PAGE.test(x));
  }catch(e){if(e.code!=='ENOENT')throw e;}
  const pages=[];let cursor=0;
  async function worker(){
    while(cursor<entries.length){
      const {p,category,key}=entries[cursor++];
      const image=await imageFor(p,category);
      if(!image){console.warn('Preview skipped:',key);continue;}
      const hash=crypto.createHash('sha256').update(image).digest('hex').slice(0,12);
      const htmlPath=path.join(OUTPUT,key),jpgPath=htmlPath.replace(/\.html$/,'.jpg');
      await fs.mkdir(path.dirname(htmlPath),{recursive:true});
      await fs.writeFile(jpgPath,image);
      await fs.writeFile(htmlPath,makePage(p,category,key,hash),'utf8');
      pages.push(key);
    }
  }
  await Promise.all(Array.from({length:5},worker));
  if(!pages.length)throw Error('No preview images generated; existing files not deleted');
  const current=new Set(pages);
  // Delete only files that our previous manifest explicitly owned.
  for(const key of previous){
    if(current.has(key))continue;
    const filename=path.join(OUTPUT,key);
    await fs.rm(filename,{force:true});
    await fs.rm(filename.replace(/\.html$/,'.jpg'),{force:true});
  }
  pages.sort();
  await fs.writeFile(manifestPath,JSON.stringify({version:1,pages},null,2)+'\n');
  console.log('Generated '+pages.length+' of '+entries.length+' public property previews.');
}
if(require.main===module)generate().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={generate,makePage,publishable,getId,publicPrice,getPhotoUrls};
