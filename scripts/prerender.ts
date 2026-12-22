/**
 * Build-time prerender: after `vite build`, writes dist/index.html (ru), dist/en/index.html and
 * dist/fr/index.html with per-language <title>, meta, canonical + hreflang, JSON-LD and the history
 * text inside #root, so crawlers see real content without running WebGL. React replaces #root on load.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LOCALES, type Language } from '../src/data/i18n.ts';
import { LANGUAGES, OG_IMAGE, SEO, SITE_URL, pathForLanguage, urlForLanguage } from '../src/data/seo.ts';

const dist = join(process.cwd(), 'dist');
const template = readFileSync(join(dist, 'index.html'), 'utf8');

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function headFor(lang: Language): string {
  const seo = SEO[lang];
  const title = LOCALES[lang].documentTitle;
  const url = urlForLanguage(lang);
  const alternates = LANGUAGES.map(
    (l) => `    <link rel="alternate" hreflang="${l}" href="${urlForLanguage(l)}" />`,
  ).join('\n');
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: SITE_URL + '/',
        name: 'Gibet de Montfaucon 3D',
        inLanguage: LANGUAGES,
      },
      {
        '@type': 'WebApplication',
        '@id': `${url}#app`,
        url,
        name: title,
        description: seo.description,
        inLanguage: seo.inLanguage,
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'Any (WebGL)',
        image: OG_IMAGE,
        isPartOf: { '@id': `${SITE_URL}/#website` },
        about: {
          '@type': 'Place',
          name: 'Gibet de Montfaucon',
          description: 'Medieval royal gallows of Paris (c. 1303–1760), Paris 10th arrondissement',
          geo: { '@type': 'GeoCoordinates', latitude: 48.8775, longitude: 2.3687 },
        },
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
      },
    ],
  };
  return `    <title>${esc(title)}</title>
    <link rel="canonical" href="${url}" />
${alternates}
    <link rel="alternate" hreflang="x-default" href="${urlForLanguage('ru')}" />
    <link rel="icon" type="image/png" sizes="64x64" href="/favicon.png" />
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
    <meta name="description" content="${esc(seo.description)}" />
    <meta property="og:site_name" content="Gibet de Montfaucon 3D" />
    <meta property="og:url" content="${url}" />
    <meta property="og:title" content="${esc(seo.ogTitle)}" />
    <meta property="og:description" content="${esc(seo.ogDescription)}" />
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="${seo.ogLocale}" />
    <meta property="og:image" content="${OG_IMAGE}" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${esc(seo.ogImageAlt)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(seo.ogTitle)}" />
    <meta name="twitter:description" content="${esc(seo.ogDescription)}" />
    <meta name="twitter:image" content="${OG_IMAGE}" />
    <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>
`;
}

function contentFor(lang: Language): string {
  const l = LOCALES[lang];
  const a = l.archiveModal;
  const li = (items: string[]) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
  return `<main style="max-width:56rem;margin:0 auto;padding:2rem 1.25rem;font-family:Georgia,serif;line-height:1.6;color:#eae6df">
<h1>${esc(l.header.title)} — ${esc(l.header.subtitle)}</h1>
<p>${esc(l.header.years)} · ${esc(l.header.location)}</p>
<p>${esc(SEO[lang].description)}</p>
<h2>${esc(a.title)}</h2>
<p>${esc(a.historyLead)}</p>
<h2>${esc(a.specsTitle)}</h2>
${li(a.specs.map((s) => `<strong>${esc(s.label)}:</strong> ${esc(s.value)}`))}
<h2>${esc(a.timelineTitle)}</h2>
${li(a.timeline.map((t) => `<strong>${esc(t.year)} — ${esc(t.title)}.</strong> ${esc(t.detail)}`))}
<h2>${esc(a.notableTitle)}</h2>
${li(a.notableFigures.map((n) => `<strong>${esc(n.year)} — ${esc(n.name)}</strong>, ${esc(n.role)}`))}
<h2>${esc(a.literatureTitle)}</h2>
<p>${esc(a.literatureText)}</p>
<p>${LANGUAGES.map((x) => `<a href="${pathForLanguage(x)}">${x.toUpperCase()}</a>`).join(' · ')}</p>
</main>`;
}

for (const lang of LANGUAGES) {
  let html = template.replace(/<html lang="[^"]*"/, `<html lang="${lang}"`);
  html = html.replace(/<title>[^<]*<\/title>\s*/, '');
  html = html.replace(/<!--seo:start-->[\s\S]*<!--seo:end-->\n?/, headFor(lang));
  html = html.replace('<!--seo:content-->', contentFor(lang));
  const outDir = lang === 'ru' ? dist : join(dist, lang);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'index.html'), html);
  console.log(`prerender: ${pathForLanguage(lang)} (${html.length} bytes)`);
}
