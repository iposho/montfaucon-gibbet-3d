import type { Language } from './data/i18n';
import { OG_IMAGE, SEO, pathForLanguage, urlForLanguage } from './data/seo';

function setMeta(selector: string, attr: 'content' | 'href', value: string) {
  document.head.querySelector(selector)?.setAttribute(attr, value);
}

/** Keep the address bar, canonical URL and share tags in step with the active UI language. */
export function applyLanguageToHead(lang: Language): void {
  const seo = SEO[lang];
  const url = urlForLanguage(lang);
  setMeta('meta[name="description"]', 'content', seo.description);
  setMeta('link[rel="canonical"]', 'href', url);
  setMeta('meta[property="og:url"]', 'content', url);
  setMeta('meta[property="og:title"]', 'content', seo.ogTitle);
  setMeta('meta[property="og:description"]', 'content', seo.ogDescription);
  setMeta('meta[property="og:image:alt"]', 'content', seo.ogImageAlt);
  setMeta('meta[property="og:locale"]', 'content', seo.ogLocale);
  setMeta('meta[name="twitter:title"]', 'content', seo.ogTitle);
  setMeta('meta[name="twitter:description"]', 'content', seo.ogDescription);
  setMeta('meta[name="twitter:image"]', 'content', OG_IMAGE);

  // Reflect the language in the path without a reload or a new history entry; keep ?query and #hash.
  const target = pathForLanguage(lang);
  if (window.location.pathname !== target) {
    try {
      window.history.replaceState(null, '', target + window.location.search + window.location.hash);
    } catch {
      // Sandboxed iframes may forbid history changes.
    }
  }
}
