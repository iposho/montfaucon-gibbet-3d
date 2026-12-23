/**
 * The long-form technical article: content/article/<lang>.md rendered to a standalone static page
 * (/article/, /en/article/, /fr/article/). Used by scripts/prerender.ts at build time and by the dev
 * server middleware in vite.config.ts. No WebGL and no React on these pages: just text for readers and crawlers.
 *
 * The Markdown subset is deliberately small (the article is ours): front matter (title, description),
 * # .. #### headings, paragraphs, "- " and "1. " lists, fenced code, "> " quotes, pipe tables, "---" rules,
 * a standalone image line optionally followed by an *italic caption* line, and inline code / bold / italic / links.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Language } from '../src/data/i18n.ts';
import { ARTICLE_UI, LANGUAGES, SITE_URL, articlePath, articleUrl, pathForLanguage } from '../src/data/seo.ts';

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface ArticleDoc {
  title: string;
  description: string;
  /** Rendered body (without the title). */
  html: string;
  /** Second-level headings, for the table of contents. */
  toc: { id: string; text: string }[];
  images: string[];
  codeBlocks: number;
}

function inline(src: string): string {
  const codes: string[] = [];
  let s = src.replace(/`([^`]+)`/g, (_m, c: string) => {
    codes.push(`<code>${esc(c)}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  s = esc(s);
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, text: string, url: string) => {
    const external = /^https?:/.test(url) && !url.startsWith(SITE_URL);
    return `<a href="${url}"${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${text}</a>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => codes[Number(i)]);
}

const isBlockStart = (line: string) =>
  /^(#{1,4}\s|```|> |- |\d+\.\s|\||!\[|---+$)/.test(line);

export function parseArticle(markdown: string): ArticleDoc {
  let text = markdown.replace(/\r\n/g, '\n');
  const meta: Record<string, string> = {};
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (fm) {
    for (const row of fm[1].split('\n')) {
      const i = row.indexOf(':');
      if (i > 0) meta[row.slice(0, i).trim()] = row.slice(i + 1).trim();
    }
    text = text.slice(fm[0].length);
  }

  const lines = text.split('\n');
  const out: string[] = [];
  const toc: ArticleDoc['toc'] = [];
  const images: string[] = [];
  let codeBlocks = 0;
  let title = meta.title ?? '';

  for (let i = 0; i < lines.length; ) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    const fence = /^```(\w*)\s*$/.exec(line);
    if (fence) {
      const body: string[] = [];
      for (i++; i < lines.length && !/^```\s*$/.test(lines[i]); i++) body.push(lines[i]);
      i++;
      codeBlocks++;
      out.push(`<pre${fence[1] ? ` data-lang="${fence[1]}"` : ''}><code>${esc(body.join('\n'))}</code></pre>`);
      continue;
    }

    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      i++;
      if (level === 1) {
        title = title || heading[2];
        continue;
      }
      if (level === 2) {
        const id = `s${toc.length + 1}`;
        toc.push({ id, text: heading[2].replace(/[`*]/g, '') });
        out.push(`<h2 id="${id}">${inline(heading[2])}</h2>`);
      } else {
        out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      }
      continue;
    }

    if (/^---+$/.test(line)) {
      out.push('<hr />');
      i++;
      continue;
    }

    const image = /^!\[(.*)\]\((\S+)\)$/.exec(line);
    if (image) {
      i++;
      let caption = '';
      const cap = i < lines.length ? /^\*(.+)\*$/.exec(lines[i]) : null;
      if (cap) {
        caption = cap[1];
        i++;
      }
      images.push(image[2]);
      out.push(
        `<figure><img src="${image[2]}" alt="${esc(image[1])}" loading="lazy" decoding="async" />` +
          (caption ? `<figcaption>${inline(caption)}</figcaption>` : '') +
          '</figure>',
      );
      continue;
    }

    if (line.startsWith('|')) {
      const rows: string[][] = [];
      for (; i < lines.length && lines[i].startsWith('|'); i++) {
        rows.push(
          lines[i]
            .replace(/^\||\|\s*$/g, '')
            .split('|')
            .map((c) => c.trim()),
        );
      }
      const [head, , ...body] = rows;
      out.push(
        '<div class="table-wrap"><table><thead><tr>' +
          head.map((c) => `<th>${inline(c)}</th>`).join('') +
          '</tr></thead><tbody>' +
          body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('') +
          '</tbody></table></div>',
      );
      continue;
    }

    if (line.startsWith('> ')) {
      const body: string[] = [];
      for (; i < lines.length && lines[i].startsWith('> '); i++) body.push(lines[i].slice(2));
      out.push(`<blockquote><p>${inline(body.join(' '))}</p></blockquote>`);
      continue;
    }

    const listKind = line.startsWith('- ') ? 'ul' : /^\d+\.\s/.test(line) ? 'ol' : null;
    if (listKind) {
      const marker = listKind === 'ul' ? /^- / : /^\d+\.\s/;
      const items: string[] = [];
      for (; i < lines.length && marker.test(lines[i]); i++) items.push(lines[i].replace(marker, ''));
      out.push(`<${listKind}>${items.map((it) => `<li>${inline(it)}</li>`).join('')}</${listKind}>`);
      continue;
    }

    const para: string[] = [];
    for (; i < lines.length && lines[i].trim() && !(para.length && isBlockStart(lines[i])); i++) para.push(lines[i]);
    out.push(`<p>${inline(para.join(' '))}</p>`);
  }

  return { title, description: meta.description ?? '', html: out.join('\n'), toc, images, codeBlocks };
}

export function loadArticle(lang: Language, root = process.cwd()): ArticleDoc {
  return parseArticle(readFileSync(join(root, 'content', 'article', `${lang}.md`), 'utf8'));
}

const CSS = `
html,body{height:auto;overflow:auto;margin:0;background:#0e0f11;color:#eae6df}
body{font-family:'Manrope',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:17px;line-height:1.7;-webkit-text-size-adjust:100%}
.mf{max-width:46rem;margin:0 auto;padding:1.25rem 1.25rem 5rem}
.mf a{color:#c8a26a;text-decoration:underline;text-decoration-color:rgba(200,162,106,.4);text-underline-offset:3px}
.mf a:hover{color:#e6c48c}
.mf-top{display:flex;flex-wrap:wrap;gap:.75rem 1.5rem;align-items:center;justify-content:space-between;padding-bottom:1rem;border-bottom:1px solid rgba(255,255,255,.1);font-size:.82rem}
.mf-top a{text-decoration:none}
.mf-langs{display:flex;gap:.25rem}
.mf-langs a,.mf-langs span{padding:.25rem .55rem;border-radius:.4rem;color:#a9a296;font-weight:600;letter-spacing:.04em}
.mf-langs span{background:rgba(200,162,106,.16);color:#f2eee7}
.mf h1,.mf h2,.mf h3{font-family:'Cormorant Garamond',Georgia,'Times New Roman',serif;font-weight:600;color:#f5f2ec;line-height:1.15;text-wrap:balance}
.mf h1{font-size:clamp(2.1rem,6vw,3.2rem);margin:2.5rem 0 1rem}
.mf h2{font-size:clamp(1.6rem,4.2vw,2.1rem);margin:3.25rem 0 .9rem;padding-top:1.25rem;border-top:1px solid rgba(255,255,255,.1);scroll-margin-top:1rem}
.mf h3{font-size:1.4rem;margin:2rem 0 .5rem}
.mf h4{font-size:1rem;margin:1.5rem 0 .4rem;color:#f2eee7}
.mf p{margin:0 0 1.1rem}
.mf-lead{font-size:1.14rem;color:#cfc9be}
.mf ul,.mf ol{margin:0 0 1.2rem;padding-left:1.35rem}
.mf ul{list-style:disc}.mf ol{list-style:decimal}
.mf li{margin:.4rem 0}.mf li::marker{color:#c8a26a}
.mf strong{color:#f5f2ec;font-weight:600}
.mf code{font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.84em;background:rgba(255,255,255,.07);padding:.08em .28em;border-radius:.3em;overflow-wrap:anywhere}
.mf pre{margin:0 0 1.4rem;padding:1rem 1.1rem;background:#15171b;border:1px solid rgba(255,255,255,.08);border-radius:.6rem;overflow-x:auto;line-height:1.55}
.mf pre code{background:none;padding:0;font-size:.8rem;overflow-wrap:normal;white-space:pre}
.mf blockquote{margin:0 0 1.4rem;padding:.2rem 0 .2rem 1.1rem;border-left:3px solid #c8a26a;color:#cfc9be}
.mf blockquote p{margin:.5rem 0}
.mf figure{margin:1.8rem 0}
.mf img{display:block;max-width:100%;height:auto;margin:0 auto;border-radius:.5rem;border:1px solid rgba(255,255,255,.08)}
.mf figcaption{margin-top:.6rem;font-size:.84rem;color:#968f83;text-align:center}
.mf hr{border:0;border-top:1px solid rgba(255,255,255,.1);margin:2.5rem 0}
.table-wrap{overflow-x:auto;margin:0 0 1.4rem}
.mf table{border-collapse:collapse;width:100%;font-size:.88rem}
.mf th,.mf td{text-align:left;padding:.5rem .7rem;border-bottom:1px solid rgba(255,255,255,.1);vertical-align:top}
.mf th{color:#a9a296;font-weight:600;font-size:.74rem;letter-spacing:.06em;text-transform:uppercase;white-space:nowrap}
.mf-toc{margin:2rem 0 0;padding:1rem 1.25rem;background:#15171b;border:1px solid rgba(255,255,255,.08);border-radius:.6rem;font-size:.92rem}
.mf-toc p{margin:0 0 .4rem;color:#a9a296;font-size:.74rem;font-weight:600;letter-spacing:.08em;text-transform:uppercase}
.mf-toc ol{margin:0;columns:2;column-gap:2rem}
.mf-toc a{text-decoration:none}
.mf-cta{display:inline-block;margin-top:.5rem;padding:.7rem 1.2rem;border:1px solid rgba(200,162,106,.55);border-radius:.55rem;text-decoration:none!important;font-weight:600;color:#f2eee7!important}
.mf-cta:hover{background:rgba(200,162,106,.14)}
@media (max-width:640px){body{font-size:16px}.mf-toc ol{columns:1}}
`;

export interface ArticlePageOptions {
  /** Extra tags for <head>, e.g. the app's stylesheet link so the self-hosted fonts apply. */
  headExtra?: string;
  root?: string;
}

export function renderArticlePage(lang: Language, opts: ArticlePageOptions = {}): string {
  const doc = loadArticle(lang, opts.root);
  const ui = ARTICLE_UI[lang];
  const url = articleUrl(lang);
  const cover = doc.images[0] ? `${SITE_URL}${doc.images[0]}` : `${SITE_URL}/assets/og-image.jpg`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'TechArticle',
    headline: doc.title,
    description: doc.description,
    inLanguage: lang,
    url,
    mainEntityOfPage: url,
    image: cover,
    author: { '@type': 'Person', name: 'Pavel Kuzyakin', url: 'https://kuzyak.in' },
    isPartOf: { '@id': `${SITE_URL}/#website` },
  };
  const alternates = LANGUAGES.map((l) => `    <link rel="alternate" hreflang="${l}" href="${articleUrl(l)}" />`).join('\n');
  const langs = LANGUAGES.map((l) =>
    l === lang ? `<span aria-current="page">${l.toUpperCase()}</span>` : `<a href="${articlePath(l)}" hreflang="${l}">${l.toUpperCase()}</a>`,
  ).join('');
  const tocHtml =
    `<nav class="mf-toc" aria-label="${esc(ui.contents)}"><p>${esc(ui.contents)}</p>` +
    `<ol>${doc.toc.map((t) => `<li><a href="#${t.id}">${esc(t.text)}</a></li>`).join('')}</ol></nav>\n`;
  // The first paragraph is the standfirst; the contents box sits just before the first section.
  const body = doc.html.replace('<p>', '<p class="mf-lead">').replace('<h2 id="s1">', `${tocHtml}<h2 id="s1">`);

  return `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#0e0f11" />
    <title>${esc(doc.title)}</title>
    <link rel="canonical" href="${url}" />
${alternates}
    <link rel="alternate" hreflang="x-default" href="${articleUrl('ru')}" />
    <link rel="icon" href="/favicon.ico" sizes="32x32" />
    <link rel="icon" type="image/png" sizes="64x64" href="/favicon.png" />
    <meta name="description" content="${esc(doc.description)}" />
    <meta property="og:site_name" content="Gibet de Montfaucon 3D" />
    <meta property="og:type" content="article" />
    <meta property="og:url" content="${url}" />
    <meta property="og:title" content="${esc(doc.title)}" />
    <meta property="og:description" content="${esc(doc.description)}" />
    <meta property="og:image" content="${cover}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(doc.title)}" />
    <meta name="twitter:description" content="${esc(doc.description)}" />
    <meta name="twitter:image" content="${cover}" />
    <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>
${opts.headExtra ?? ''}    <style>${CSS}</style>
  </head>
  <body>
    <div class="mf">
      <nav class="mf-top" aria-label="${esc(ui.navLabel)}">
        <a href="${pathForLanguage(lang)}">← ${esc(ui.back)}</a>
        <div class="mf-langs">${langs}</div>
      </nav>
      <article>
        <h1>${esc(doc.title)}</h1>
${body}
      </article>
      <p><a class="mf-cta" href="${pathForLanguage(lang)}">${esc(ui.open)} →</a></p>
    </div>
  </body>
</html>
`;
}
