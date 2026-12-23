import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { loadArticle, renderArticlePage } from '../../scripts/article.ts';
import { LANGUAGES } from './seo.ts';

test('the article has the same structure in every language and its images exist', () => {
  const ru = loadArticle('ru');
  assert.ok(ru.toc.length >= 8);
  for (const lang of LANGUAGES) {
    const doc = loadArticle(lang);
    assert.ok(doc.title.length > 20, `${lang}: title`);
    assert.ok(doc.description.length > 80 && doc.description.length < 320, `${lang}: description`);
    assert.equal(doc.toc.length, ru.toc.length, `${lang}: sections`);
    assert.equal(doc.codeBlocks, ru.codeBlocks, `${lang}: code blocks`);
    assert.deepEqual(doc.images, ru.images, `${lang}: images`);
    for (const src of doc.images) assert.ok(existsSync(join(process.cwd(), 'public', src)), `${lang}: missing ${src}`);
    const html = renderArticlePage(lang);
    assert.ok(html.includes(`<html lang="${lang}">`));
    assert.ok(!/\*\*|\u0000|<p>(#|\||```)/.test(html), `${lang}: unrendered markdown`);
  }
});
