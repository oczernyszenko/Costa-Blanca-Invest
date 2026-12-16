
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const sharp = require('sharp');

const fetch = (...args) =>
  import('node-fetch').then(({default: fetch}) => fetch(...args));

const SITE = 'https://costa-blanca-invest.com';
const root = path.resolve(__dirname, '../../..');
const categories = ['new-developments', 'resale'];

const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/"/g, '&quot;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;');

async function downloadImage(value) {
  const url = new URL(value, SITE + '/');

  if (url.origin === SITE) {
    const local = path.resolve(
      root, '.' + decodeURIComponent(url.pathname)
    );

    if (
      local.startsWith(root + path.sep) &&
      fs.existsSync(local)
    ) {
      return fs.readFileSync(local);
    }
  }

  const res = await fetch(url.href, {
    signal: AbortSignal.timeout(30000)
  });

  if (!res.ok) {
    throw new Error(`Image HTTP ${res.status}: ${url.href}`);
  }

  return Buffer.from(await res.arrayBuffer());
}

function locationOf(p) {
  const l = p.location;

  if (typeof l === 'string') return l;

  const city = l?.city || l?.town ||
    l?.municipality || p.city;

  if (typeof city === 'string' && city) return city;

  if (typeof p.filterLocation === 'string' && p.filterLocation) {
    return p.filterLocation
      .replace(/[-_]/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase());
  }

  return 'Costa Blanca';
}

function formatPrice(value) {
  return new Intl.NumberFormat('pl-PL')
    .format(value) + ' €';
}

function priceOf(p) {
  if (typeof p.price === 'string' && p.price.trim()) {
    return p.price;
  }

  const value = p.priceValue ?? p.pricing?.price ?? p.price;

  if (typeof value === 'number' && value > 0) {
    return formatPrice(value);
  }

  return typeof value === 'string' ? value : '';
}

function imageOf(p) {
  const candidates = [
    p.media?.mainImage,
    p.image,
    ...(Array.isArray(p.images) ? p.images : []),
    ...(Array.isArray(p.media?.images) ? p.media.images : [])
  ];

  for (const item of candidates) {
    const value = typeof item === 'string'
      ? item
      : item?.url || item?.src;

    if (typeof value === 'string' && value.trim()) {
      return value;
    }
  }

  throw new Error('Missing main image');
}

function fontSize(s, max, min) {
  return Math.max(
    min,
    Math.min(
      max,
      Math.floor(1900 / Math.max(1, String(s).length))
    )
  );
}

const languages = {
 pl: ['pl_PL','GORĄCA OFERTA','GOTOWE DO ZAMIESZKANIA','OSTATNI LOKAL','Cena do uzgodnienia','Cena początkowa','ZOBACZ OFERTĘ','Otwórz ofertę'],
 es: ['es_ES','OFERTA DESTACADA','LISTO PARA ENTRAR A VIVIR','ÚLTIMA UNIDAD','Precio negociable','Precio anterior','VER OFERTA','Ver propiedad'],
 en: ['en_GB','HOT OFFER','READY TO MOVE IN','LAST UNIT','Negotiable price','Previous price','VIEW OFFER','View property'],
 ru: ['ru_RU','ГОРЯЧЕЕ ПРЕДЛОЖЕНИЕ','ГОТОВ К ЗАСЕЛЕНИЮ','ПОСЛЕДНИЙ ОБЪЕКТ','Цена обсуждается','Прежняя цена','СМОТРЕТЬ ОБЪЕКТ','Открыть объект'],
 uk: ['uk_UA','ГАРЯЧА ПРОПОЗИЦІЯ','ГОТОВИЙ ДО ЗАСЕЛЕННЯ','ОСТАННІЙ ОБ’ЄКТ','Ціна договірна','Попередня ціна','ПЕРЕГЛЯНУТИ ОБ’ЄКТ','Відкрити об’єкт']
};
async function generateOne(p, category, lang, buffer) {
  const t = languages[lang];
  const tr = p.translations?.[lang] || (lang === 'uk' ? p.translations?.ua : undefined);
  if (!tr && lang !== 'pl') return;
  const suffix = lang === 'pl' ? '' : '-' + lang;
  const slug = p.slug;

  if (!/^[a-zA-Z0-9_-]+$/.test(slug || '')) {
    throw new Error('Invalid slug');
  }

  const base = path.join(root, 'pl', category);
  const shareDir = path.join(base, 'share');
  const imagesDir = path.join(base, 'share-images');

  const title =
    tr?.title ||
    p.title ||
    'Costa Blanca Invest';

  const price = tr?.price || priceOf(p);
  const location = locationOf(p);


  const hot = p.hotOffer === true;
  const negotiable = p.priceNegotiable === true;

  const currentPrice = Number(
    p.priceValue ?? p.pricing?.price
  );

  const previousPrice = Number(p.previousPrice);

  const reduced =
    hot &&
    Number.isFinite(currentPrice) &&
    Number.isFinite(previousPrice) &&
    currentPrice > 0 &&
    previousPrice > currentPrice;

  const oldPrice = reduced
    ? formatPrice(previousPrice)
    : '';

  const savings = reduced
    ? previousPrice - currentPrice
    : 0;

  const discount = reduced
    ? new Intl.NumberFormat('pl-PL', {
        maximumFractionDigits: 1
      }).format(savings / previousPrice * 100)
    : '';



  const ready = p.readyToMove === true;
  const last = p.lastUnit === true;
  const badges = [
    hot ? t[1] : '',
    ready ? t[2] : '',
    last ? t[3] : ''
  ].filter(Boolean);

  const marketingTitle = tr?.marketingTitle || tr?.title || (lang === 'pl' ? p.marketingTitle : undefined) || title;
  const words = String(marketingTitle).split(/\s+/);
  const lines = [''];
  for (const word of words) {
    const i = lines.length - 1;
    if (lines[i] && (lines[i] + ' ' + word).length > 32 && i === 0) lines.push(word);
    else lines[i] += (lines[i] ? ' ' : '') + word;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
    <g font-family="DejaVu Sans, sans-serif">
      ${badges.map((label,i) => `<rect x="32" y="${28+i*49}" width="${Math.min(1136,Math.max(240,label.length*15+32))}" height="42" fill="${i===0 && hot ? '#82333d' : '#92774d'}"/>
      <text x="48" y="${56+i*49}" font-size="21" font-weight="700" fill="#ffffff">${esc(label)}</text>`).join('')}
      <rect y="425" width="1200" height="205" fill="#FAF9F6"/>
      <rect y="425" width="1200" height="3" fill="#B49A70"/>
      <text x="36" y="457" font-size="17" letter-spacing="3" fill="#78664b">COSTA BLANCA INVEST</text>
      ${lines.map((line,i) => `<text x="36" y="${496+i*38}" font-size="${Math.min(36,Math.floor(1100/Math.max(1,line.length)))}" font-weight="700" fill="#202020">${esc(line)}</text>`).join('')}
      <text x="36" y="584" font-size="23" fill="#555555">${esc(location)}</text>
      ${negotiable ? `<text x="36" y="612" font-size="17" fill="#555555">${esc(t[4])}</text>` : ''}
      ${reduced ? `<text x="1164" y="490" text-anchor="end" font-size="24" fill="#777777" text-decoration="line-through">${esc(oldPrice)}</text>
      <text x="1164" y="522" text-anchor="end" font-size="23" fill="#82333d">−${esc(discount)}%</text>` : ''}
      <text x="1164" y="575" text-anchor="end" font-size="${Math.min(48,Math.floor(650/Math.max(1,price.length)))}" font-weight="700" fill="#92774d">${esc(price)}</text>
      <text x="1164" y="610" text-anchor="end" font-size="17" fill="#555555">${esc(t[6])} ›</text>
    </g>
  </svg>`;

  const photo = await sharp(buffer).rotate().resize(1200,425,{
    fit:'cover', position:'centre'
  }).png().toBuffer();

  const jpg = await sharp({
    create:{width:1200,height:630,channels:3,background:'#FAF9F6'}
  }).composite([
    {input:photo,top:0,left:0},
    {input:Buffer.from(svg),top:0,left:0}
  ]).jpeg({quality:92}).toBuffer();

  const hash = crypto
    .createHash('sha256')
    .update(jpg)
    .digest('hex')
    .slice(0, 12);

  const ogImage =
    `${SITE}/pl/${category}/share-images/${slug}${suffix}.jpg?v=${hash}`;

  const shareUrl =
    `${SITE}/pl/${category}/share/${slug}${suffix}.html`;

  const targetUrl =
    `${SITE}/pl/property/?category=${category}&slug=${encodeURIComponent(slug)}&lang=${lang}`;

  const shareTitle = hot
    ? `🔥 ${t[1]} — ${marketingTitle}`
    : marketingTitle;

  const description = [
    hot ? t[1] : '',
    negotiable ? `${t[4]}: ${price}` : price,
    reduced ? `${t[5]}: ${oldPrice}` : '',
    location,
    tr?.seoDescription || tr?.desc ||
    p.seoDescription ||
    p.desc ||
    ''
  ]
    .filter(x => typeof x === 'string' && x)
    .join(' · ')
    .slice(0, 300);

  const html = `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">

<title>${esc(shareTitle)}</title>

<meta name="description" content="${esc(description)}">

<link rel="canonical" href="${esc(shareUrl)}">
<link rel="image_src" href="${esc(ogImage)}">

<meta property="og:type" content="website">
<meta property="og:locale" content="${t[0]}">
<meta property="og:site_name" content="Costa Blanca Invest">
<meta property="og:url" content="${esc(shareUrl)}">
<meta property="og:title" content="${esc(shareTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${esc(ogImage)}">
<meta property="og:image:secure_url" content="${esc(ogImage)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:alt" content="${esc(shareTitle)}">

<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(shareTitle)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(ogImage)}">

<style>
body{
  margin:0;
  min-height:100vh;
  display:grid;
  place-items:center;
  background:#f6f3ee;
  font-family:Arial,sans-serif;
  color:#183746
}
.card{
  box-sizing:border-box;
  width:min(92vw,760px);
  background:white;
  border-radius:28px;
  padding:24px;
  text-align:center;
  box-shadow:0 20px 60px rgba(15,23,42,.12)
}
img{
  width:100%;
  border-radius:22px
}
a{
  display:inline-block;
  padding:14px 28px;
  border-radius:999px;
  background:#183746;
  color:white;
  text-decoration:none;
  font-weight:700
}
.old-price{
  color:#89949a;
  text-decoration:line-through;
  font-size:20px
}
.current-price{
  font-size:30px;
  font-weight:700;
  margin:8px 0
}
.price-note{
  font-size:14px;
  color:#526773
}
</style>
</head>

<body>
<main class="card">
  <img src="${esc(ogImage)}" alt="${esc(shareTitle)}">
  <h1>${esc(marketingTitle)}</h1>

  ${reduced ? `
    <div class="old-price">${esc(oldPrice)}</div>
  ` : ''}

  <p class="${hot ? 'current-price' : ''}">${esc(price)}</p>

  ${negotiable ? `
    <p class="price-note">
      ${esc(t[4])}
    </p>
  ` : ''}

  <a href="${esc(targetUrl)}">${esc(t[7])}</a>
</main>

<script>
if (!/facebookexternalhit|Facebot|Twitterbot|LinkedInBot|WhatsApp|TelegramBot|Slackbot|Discordbot/i.test(navigator.userAgent)) {
  window.location.replace(${JSON.stringify(targetUrl)});
}
</script>

</body>
</html>`;

  fs.mkdirSync(shareDir, {recursive: true});
  fs.mkdirSync(imagesDir, {recursive: true});

  fs.writeFileSync(
    path.join(imagesDir, slug + suffix + '.jpg'),
    jpg
  );

  fs.writeFileSync(
    path.join(shareDir, slug + suffix + '.html'),
    html
  );

  console.log(
    `OK ${category}/${slug}: ${price}${hot ? ' [HOT OFFER]' : ''}`
  );
}

async function generatePartnerPreviews() {
  const dir = path.join(root, 'pl', 'partners', 'share-images');
  const tree = await sharp(await downloadImage('/images/christmas-tree.webp'))
    .rotate().resize(450, 600, {fit:'contain', background:'#ffffff'}).png().toBuffer();
  const copies = {
    ru: ['НОВЫЙ ГОД — НОВЫЕ ВОЗМОЖНОСТИ!', 'ЗАРАБАТЫВАЙТЕ С НАМИ!', 'КОМИССИЯ ОТ 5%', 'Агентствам недвижимости и риелторам', 'Недвижимость напрямую от застройщика', 'Для профессиональных посредников', 'по выбранным объектам', 'СТАНЬТЕ НАШИМ ПАРТНЁРОМ'],
    pl: ['NOWY ROK — NOWE MOŻLIWOŚCI!', 'ZARABIAJ Z NAMI!', 'PROWIZJA OD 5%', 'Dla agencji i agentów nieruchomości', 'Nieruchomości prosto od dewelopera', 'Dla profesjonalnych pośredników', 'w wybranych ofertach', 'ZOSTAŃ NASZYM PARTNEREM']
  };
  fs.mkdirSync(dir, {recursive:true});
  for (const [lang, t] of Object.entries(copies)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
      <g font-family="DejaVu Sans, sans-serif" fill="#20545b">
        <rect x="12" y="12" width="1176" height="606" rx="20" fill="none" stroke="#b49a70" stroke-width="2"/>
        <text x="48" y="65" font-size="22" letter-spacing="2" fill="#92774d">COSTA BLANCA INVEST</text>
        <text x="48" y="124" font-size="23" font-weight="700">${esc(t[0])}</text>
        <text x="48" y="190" font-size="39" font-weight="700">${esc(t[1])}</text>
        <text x="48" y="270" font-size="57" font-weight="700" fill="#92774d">${esc(t[2])}</text>
        <text x="48" y="328" font-size="25" font-weight="700">${esc(t[3])}</text>
        <text x="48" y="369" font-size="24">${esc(t[4])}</text>
        <text x="48" y="419" font-size="19">${esc(t[5])}</text>
        <text x="48" y="447" font-size="19">${esc(t[6])}</text>
        <rect x="48" y="492" width="650" height="65" rx="32" fill="#20545b"/>
        <text x="373" y="533" text-anchor="middle" font-size="25" font-weight="700" fill="#ffffff">${esc(t[7])} ›</text>
      </g></svg>`;
    await sharp({create:{width:1200,height:630,channels:3,background:'#ffffff'}})
      .composite([{input:tree,left:730,top:15},{input:Buffer.from(svg),left:0,top:0}])
      .jpeg({quality:92}).toFile(path.join(dir, `partners-${lang}.jpg`));
    console.log(`OK partners/${lang}`);
  }
}

async function main() {
  let total = 0;
  let success = 0;
  let skipped = 0;

  const errors = [];

  for (const category of categories) {
    const file = path.join(
      root, 'pl', category, 'projects.json'
    );

    const projects = JSON.parse(
      fs.readFileSync(file, 'utf8')
    );

    if (!Array.isArray(projects)) {
      throw new Error(`Invalid JSON: ${category}`);
    }

    console.log(`Processing ${category}: ${projects.length}`);

    for (const p of projects) {
      const status = String(p.status || '')
        .trim()
        .toLowerCase();

      if (['draft', 'inactive', 'archived', 'sold', 'reserved'].includes(status)) {
        skipped++;
        console.log(`SKIP ${category}/${p.slug}: ${status}`);
        continue;
      }

      total++;

      try {
        const buffer = await downloadImage(imageOf(p));
        for (const lang of Object.keys(languages)) {
          await generateOne(p, category, lang, buffer);
        }
        success++;
      } catch (e) {
        const message = `${category}/${p.slug}: ${e.message}`;
        errors.push(message);
        console.error(message);
      }
    }
  }

  if (total > 0 && success === 0) {
    throw new Error('All previews failed; nothing to publish');
  }

  await generatePartnerPreviews();

  console.log(`Generated: ${success}/${total}`);
  console.log(`Skipped by status: ${skipped}`);

  if (errors.length) {
    console.warn(
      `${errors.length} previews failed. Existing previews preserved.\n` +
      errors.join('\n')
    );
  }
}

main().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
