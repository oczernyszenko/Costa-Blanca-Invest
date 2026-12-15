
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

async function generateOne(p, category) {
  const slug = p.slug;

  if (!/^[a-zA-Z0-9_-]+$/.test(slug || '')) {
    throw new Error('Invalid slug');
  }

  const base = path.join(root, 'pl', category);
  const shareDir = path.join(base, 'share');
  const imagesDir = path.join(base, 'share-images');

  const title =
    p.translations?.pl?.title ||
    p.title ||
    'Costa Blanca Invest';

  const price = priceOf(p);
  const location = locationOf(p);
  const image = imageOf(p);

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

  const buffer = await downloadImage(image);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg"
    width="1200" height="630">
    <defs>
      <linearGradient id="g"
        x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#000" stop-opacity=".35"/>
        <stop offset="35%" stop-color="#000" stop-opacity="0"/>
        <stop offset="100%" stop-color="#000" stop-opacity=".78"/>
      </linearGradient>
    </defs>

    <rect width="1200" height="630" fill="url(#g)"/>

    <g font-family="DejaVu Sans, sans-serif">

      ${hot ? `
        <rect x="40" y="35"
          width="345" height="66"
          rx="12" fill="#dc2626"/>

        <path
          d="M75 48 C80 62 68 64 77 73
             C83 67 85 61 85 57
             C101 72 96 88 82 90
             C66 92 59 81 63 69
             C66 61 72 57 75 48 Z"
          fill="#ffffff"/>

        <text x="110" y="78"
          font-size="29"
          font-weight="700"
          fill="white">GORĄCA OFERTA</text>
      ` : ''}

      <text
        x="${hot ? 1140 : 60}"
        y="75"
        text-anchor="${hot ? 'end' : 'start'}"
        font-size="26"
        fill="white">COSTA BLANCA INVEST</text>

      <text
        x="60"
        y="${reduced ? 385 : 440}"
        font-size="${fontSize(title,56,22)}"
        fill="white"
        font-weight="700">${esc(title)}</text>

      ${reduced ? `
        <text x="60" y="440"
          font-size="32"
          fill="#ffffff"
          text-decoration="line-through">${esc(oldPrice)}</text>

        <rect x="850" y="402"
          width="290" height="54"
          rx="10" fill="#dc2626"/>

        <text x="995" y="438"
          text-anchor="middle"
          font-size="25"
          font-weight="700"
          fill="white">−${esc(discount)}%</text>
      ` : ''}

      <text x="60" y="510"
        font-size="${fontSize(price,48,22)}"
        fill="#D9B56D"
        font-weight="700">${esc(price)}</text>

      ${negotiable ? `
        <text x="60" y="550"
          font-size="23"
          fill="white">Cena do uzgodnienia przy szybkiej transakcji</text>
      ` : ''}

      <text
        x="60"
        y="${negotiable ? 590 : 565}"
        font-size="28"
        fill="white">${esc(location)}</text>

    </g>
  </svg>`;

  const jpg = await sharp(buffer)
    .rotate()
    .resize(1200, 630, {
      fit: 'cover',
      position: 'centre'
    })
    .composite([{input: Buffer.from(svg)}])
    .jpeg({quality: 92})
    .toBuffer();

  const hash = crypto
    .createHash('sha256')
    .update(jpg)
    .digest('hex')
    .slice(0, 12);

  const ogImage =
    `${SITE}/pl/${category}/share-images/${slug}.jpg?v=${hash}`;

  const shareUrl =
    `${SITE}/pl/${category}/share/${slug}.html`;

  const targetUrl =
    `${SITE}/pl/property/?category=${category}&slug=${encodeURIComponent(slug)}`;

  const shareTitle = hot
    ? `🔥 Gorąca oferta — ${title}`
    : title;

  const description = [
    hot ? 'Gorąca oferta' : '',
    negotiable ? `Cena do uzgodnienia: ${price}` : price,
    reduced ? `Cena początkowa: ${oldPrice}` : '',
    location,
    p.translations?.pl?.seoDescription ||
    p.seoDescription ||
    p.desc ||
    ''
  ]
    .filter(x => typeof x === 'string' && x)
    .join(' · ')
    .slice(0, 300);

  const html = `<!DOCTYPE html>
<html lang="pl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">

<title>${esc(shareTitle)}</title>

<meta name="description" content="${esc(description)}">

<link rel="canonical" href="${esc(shareUrl)}">
<link rel="image_src" href="${esc(ogImage)}">

<meta property="og:type" content="website">
<meta property="og:locale" content="pl_PL">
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
  <h1>${esc(title)}</h1>

  ${reduced ? `
    <div class="old-price">${esc(oldPrice)}</div>
  ` : ''}

  <p class="${hot ? 'current-price' : ''}">${esc(price)}</p>

  ${negotiable ? `
    <p class="price-note">
      Cena do uzgodnienia przy szybkiej transakcji
    </p>
  ` : ''}

  <a href="${esc(targetUrl)}">Otwórz ofertę</a>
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
    path.join(imagesDir, slug + '.jpg'),
    jpg
  );

  fs.writeFileSync(
    path.join(shareDir, slug + '.html'),
    html
  );

  console.log(
    `OK ${category}/${slug}: ${price}${hot ? ' [HOT OFFER]' : ''}`
  );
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

      if (['draft', 'inactive', 'archived'].includes(status)) {
        skipped++;
        console.log(`SKIP ${category}/${p.slug}: ${status}`);
        continue;
      }

      total++;

      try {
        await generateOne(p, category);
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
