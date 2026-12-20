'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const site = 'https://costa-blanca-invest.com';
const routes = [
  ['/', 'index.html'],
  ['/pl/new-developments/', 'pl/new-developments/index.html'],
  ['/pl/resale/', 'pl/resale/index.html'],
  ['/pl/build-house/', 'pl/build-house/index.html'],
  ['/pl/partners/', 'pl/partners/index.html']
];
const exists = file => fs.statSync(path.join(root, file)).isFile();
for (const [, file] of routes) if (!exists(file)) throw new Error('Missing public page: ' + file);
if (!exists('pl/property/index.html')) throw new Error('Missing property template');
const urls = routes.map(([url]) => site + url);
for (const category of ['new-developments', 'resale']) {
  const data = JSON.parse(fs.readFileSync(path.join(root, 'pl', category, 'projects.json'), 'utf8'));
  if (!Array.isArray(data)) throw new Error('Invalid catalog: ' + category);
  const slugs = new Set();
  for (const project of data) {
    const status = String(project.status || '').trim().toLowerCase();
    const quality = project.dataQuality || {};
    const publicListing = category === 'resale'
      ? ['active', 'available', 'published'].includes(status)
        && quality.photoRightsVerified === true
        && quality.legalStatusVerified !== false
      : status === 'active';
    if (!publicListing) continue;
    const slug = String(project.slug || '').trim();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug) || slugs.has(slug)) {
      throw new Error('Invalid or duplicate active slug: ' + category + '/' + slug);
    }
    slugs.add(slug);
    urls.push(site + '/pl/property/?category=' + category + '&slug=' + encodeURIComponent(slug));
  }
}
if (new Set(urls).size !== urls.length) throw new Error('Duplicate sitemap URL');
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
  + urls.map(url => '  <url>\n    <loc>' + esc(url) + '</loc>\n  </url>').join('\n')
  + '\n</urlset>\n';
fs.writeFileSync(path.join(root, 'sitemap.xml'), xml);
console.log('Sitemap generated:', urls.length, 'public URLs');
