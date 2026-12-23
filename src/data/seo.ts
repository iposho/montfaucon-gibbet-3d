import type { Language } from './i18n';

export const SITE_URL = 'https://monfaucon.kuzyak.in';
export const OG_IMAGE = `${SITE_URL}/assets/og-image.jpg`;

export interface SeoText {
  description: string;
  ogTitle: string;
  ogDescription: string;
  ogImageAlt: string;
  ogLocale: string;
  inLanguage: string;
}

/** Per-language search/share metadata. Used by the client (language switch) and the build-time prerender. */
export const SEO: Record<Language, SeoText> = {
  ru: {
    description:
      'Интерактивная 3D-панорама и реконструкция королевской виселицы Монфокон (Gibet de Montfaucon) средневекового Парижа по Совалю и Виолле-ле-Дюку: цоколь, 16 столбов, склеп-оссуарий, придорожный крест, силуэт Нотр-Дама.',
    ogTitle: 'Монфокон — интерактивная 3D-реконструкция виселицы Парижа',
    ogDescription:
      'Исследуйте королевскую виселицу Монфокон в реальном времени: каменные столбы, склеп с костями, придорожный крест и панораму средневекового Парижа.',
    ogImageAlt: '3D-модель виселицы Монфокон: П-образная колоннада каменных столбов с открытой лестницей',
    ogLocale: 'ru_RU',
    inLanguage: 'ru',
  },
  en: {
    description:
      'Interactive 3D reconstruction of the Gibbet of Montfaucon (Gibet de Montfaucon), the royal gallows of medieval Paris, after Sauval and Viollet-le-Duc: stone base, 16 pillars, vaulted charnel house, wayside cross and the Notre-Dame skyline.',
    ogTitle: 'Gibet de Montfaucon — Interactive 3D Historical Panorama',
    ogDescription:
      'Explore the medieval royal gallows of Paris, its vaulted charnel house, wayside cross, and distant Notre-Dame skyline in real-time WebGL.',
    ogImageAlt: '3D model of the Gibbet of Montfaucon: a U-shaped colonnade of stone pillars with an open stair',
    ogLocale: 'en_US',
    inLanguage: 'en',
  },
  fr: {
    description:
      'Reconstitution 3D interactive du gibet de Montfaucon, fourches patibulaires royales du Paris médiéval, d’après Sauval et Viollet-le-Duc : massif de pierre, 16 piliers, charnier voûté, croix de chemin et silhouette de Notre-Dame.',
    ogTitle: 'Gibet de Montfaucon — panorama historique 3D interactif',
    ogDescription:
      'Explorez le gibet royal du Paris médiéval en temps réel : piliers de pierre, charnier voûté, croix de chemin et panorama de la ville.',
    ogImageAlt: 'Modèle 3D du gibet de Montfaucon : colonnade en U de piliers de pierre avec escalier ouvert',
    ogLocale: 'fr_FR',
    inLanguage: 'fr',
  },
};

export const LANGUAGES: Language[] = ['ru', 'en', 'fr'];

/** Russian is the default language and lives at the site root; the others get a path prefix. */
export function pathForLanguage(lang: Language): string {
  return lang === 'ru' ? '/' : `/${lang}/`;
}

export function urlForLanguage(lang: Language): string {
  return `${SITE_URL}${pathForLanguage(lang)}`;
}

/** The technical article is a static prerendered page per language (see scripts/article.ts). */
export function articlePath(lang: Language): string {
  return `${pathForLanguage(lang)}article/`;
}

export function articleUrl(lang: Language): string {
  return `${SITE_URL}${articlePath(lang)}`;
}

/** Chrome of the article page and the link to it from the app. */
export const ARTICLE_UI: Record<Language, { link: string; tooltip: string; back: string; open: string; contents: string; navLabel: string }> = {
  ru: {
    link: 'Как это сделано',
    tooltip: 'Техническая статья о том, как устроена реконструкция',
    back: '3D-панорама Монфокона',
    open: 'Открыть 3D-панораму',
    contents: 'Содержание',
    navLabel: 'Навигация статьи',
  },
  en: {
    link: 'How it works',
    tooltip: 'Technical article on how the reconstruction is built',
    back: 'Montfaucon 3D panorama',
    open: 'Open the 3D panorama',
    contents: 'Contents',
    navLabel: 'Article navigation',
  },
  fr: {
    link: 'Les coulisses',
    tooltip: 'Article technique sur la fabrication de la reconstitution',
    back: 'Panorama 3D de Montfaucon',
    open: 'Ouvrir le panorama 3D',
    contents: 'Sommaire',
    navLabel: 'Navigation de l’article',
  },
};

export function languageFromPath(pathname: string): Language | null {
  const first = pathname.split('/').filter(Boolean)[0];
  return first === 'en' || first === 'fr' ? first : null;
}
