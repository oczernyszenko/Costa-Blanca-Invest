const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const sharp = require('sharp');
const fetch = (...args) => import('node-fetch').then(({default: fetch}) => fetch(...args));
const SITE = 'https://costa-blanca-invest.com';
const root = path.resolve(__dirname, '../../..');
const base = path.resolve(__dirname, '..');
const projects = JSON.parse(fs.readFileSync(path.join(base, 'projects.json'), 'utf8'));
const shareDir = path.join(base, 'share');
const imagesDir = path.join(base, 'share-images');
for (const dir of [shareDir, imagesDir]) fs.mkdirSync(dir, {recursive:true});
const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
async function downloadImage(value) {
  const url = new URL(value, SITE + '/');
  if (url.origin === SITE) {
    const local = path.resolve(root, '.' + decodeURIComponent(url.pathname));
    if (local.startsWith(root + path.sep) && fs.existsSync(local)) return fs.readFileSync(local);
  }
  const res = await fetch(url.href, {signal: AbortSignal.timeout(30000)});
  if (!res.ok) throw new Error(`Image HTTP ${res.status}: ${url.href}`);
  return Buffer.from(await res.arrayBuffer());
}
function locationOf(p) {
  const l = p.location;
  if (typeof l === 'string') return l;
  const city = l?.city || l?.town || l?.municipality;
  if (typeof city === 'string' && city) return city;
  if (typeof p.filterLocation === 'string' && p.filterLocation) return p.filterLocation.replace(/[-_]/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
  return 'Costa Blanca';
}
function fontSize(s, max, min) { return Math.max(min, Math.min(max, Math.floor(1900 / Math.max(1,String(s).length)))); }
async function generateOne(p) {
  const slug = p.slug;
  if (!/^[a-zA-Z0-9_-]+$/.test(slug || '')) throw new Error('Invalid slug');
  const title = p.title || 'Costa Blanca Invest';
  const price = p.price || '';
  const location = locationOf(p);
  const image = p.image || p.images?.[0];
  if (typeof image !== 'string' || !image) throw new Error('Missing main image');
  const buffer = await downloadImage(image);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <defs><linearGradient id="g" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#000" stop-opacity=".35"/><stop offset="35%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity=".78"/></linearGradient></defs>
  <rect width="1200" height="630" fill="url(#g)"/>
  <g font-family="DejaVu Sans, sans-serif"><text x="60" y="75" font-size="26" fill="white">COSTA BLANCA INVEST</text>
  <text x="60" y="440" font-size="${fontSize(title,56,22)}" fill="white" font-weight="700">${esc(title)}</text>
  <text x="60" y="510" font-size="${fontSize(price,48,22)}" fill="#D9B56D" font-weight="700">${esc(price)}</text>
  <text x="60" y="565" font-size="28" fill="white">${esc(location)}</text></g></svg>`;
  const jpg = await sharp(buffer).rotate().resize(1200,630,{fit:'cover',position:'centre'}).composite([{input:Buffer.from(svg)}]).jpeg({quality:92}).toBuffer();
  const hash = crypto.createHash('sha256').update(jpg).digest('hex').slice(0,12);
  const ogImage = `${SITE}/pl/new-developments/share-images/${slug}.jpg?v=${hash}`;
  const shareUrl = `${SITE}/pl/new-developments/share/${slug}.html`;
  const targetUrl = `${SITE}/pl/new-developments/xml-catalog/?slug=${encodeURIComponent(slug)}`;
  const description = [price, location, p.translations?.pl?.seoDescription || p.seoDescription || p.desc || ''].filter(x=>typeof x==='string' && x).join(' · ').slice(0,300);
  const html = `<!DOCTYPE html>
<html lang="pl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(description)}"><link rel="canonical" href="${shareUrl}"><link rel="image_src" href="${ogImage}">
<meta property="og:type" content="website"><meta property="og:locale" content="pl_PL"><meta property="og:site_name" content="Costa Blanca Invest"><meta property="og:url" content="${shareUrl}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:image" content="${ogImage}"><meta property="og:image:secure_url" content="${ogImage}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:type" content="image/jpeg"><meta property="og:image:alt" content="${esc(title)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(description)}"><meta name="twitter:image" content="${ogImage}">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f3ee;font-family:Arial,sans-serif;color:#183746}.card{box-sizing:border-box;width:min(92vw,760px);background:white;border-radius:28px;padding:24px;text-align:center;box-shadow:0 20px 60px rgba(15,23,42,.12)}img{width:100%;border-radius:22px}a{display:inline-block;padding:14px 28px;border-radius:999px;background:#183746;color:white;text-decoration:none;font-weight:700}</style></head>
<body><main class="card"><img src="${ogImage}" alt="${esc(title)}"><h1>${esc(title)}</h1><p>${esc(price)}</p><a href="${targetUrl}">Otwórz ofertę</a></main><script>if(!/facebookexternalhit|Facebot|Twitterbot|LinkedInBot|WhatsApp|TelegramBot|Slackbot|Discordbot/i.test(navigator.userAgent)){window.location.replace(${JSON.stringify(targetUrl)});}</script></body></html>`;
  fs.writeFileSync(path.join(imagesDir,slug+'.jpg'),jpg);
  fs.writeFileSync(path.join(shareDir,slug+'.html'),html);
  console.log(`OK ${slug}: ${price}`);
}
async function main(){
  if (!Array.isArray(projects) || !projects.length) throw new Error('Invalid or empty projects.json');
  const errors=[];
  for(const p of projects){try{await generateOne(p);}catch(e){errors.push(`${p.slug}: ${e.message}`);console.error(errors.at(-1));}}
  if(errors.length === projects.length) throw new Error('All previews failed; nothing to publish');
  if(errors.length) console.warn(`${errors.length} previews skipped; successful previews will be saved.\n${errors.join('\n')}`);
}
main().catch(e=>{console.error(e);process.exitCode=1;});
