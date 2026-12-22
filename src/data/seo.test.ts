import assert from 'node:assert/strict';
import test from 'node:test';
import { LANGUAGES, SEO, languageFromPath, pathForLanguage } from './seo.ts';

test('every language has share text and a round-trippable path', () => {
  for (const lang of LANGUAGES) {
    assert.ok(SEO[lang].description.length > 80 && SEO[lang].description.length < 320);
    assert.ok(SEO[lang].ogTitle && SEO[lang].ogImageAlt);
    assert.equal(languageFromPath(pathForLanguage(lang)) ?? 'ru', lang);
  }
});
