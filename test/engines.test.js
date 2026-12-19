import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as google from '../src/engines/google.js';
import * as bing from '../src/engines/bing.js';
import * as duckduckgo from '../src/engines/duckduckgo.js';
import * as brave from '../src/engines/brave.js';
import * as mojeek from '../src/engines/mojeek.js';
import { ENGINES } from '../src/engines/index.js';
import { extractText } from '../src/extract.js';
import {
  googleHtml,
  googleCaptchaHtml,
  bingHtml,
  ddgHtml,
  braveHtml,
  mojeekHtml,
  genericHtml,
  pageHtml,
} from './fixtures.js';

// Parsers are pure functions of the HTML — run them through the engine module
// by stubbing the network layer (global fetch).

function withStubbedFetch(html, impl) {
  const original = globalThis.fetch;
  globalThis.fetch = impl || (async () => new Response(html, { status: 200 }));
  return () => {
    globalThis.fetch = original;
  };
}

test('google parser extracts results, snippets, and AI overview', async () => {
  const restore = withStubbedFetch(googleHtml);
  try {
    const { results, aiAnswer } = await google.search('test query');
    assert.equal(results.length, 2);
    assert.equal(results[0].title, 'Google Article Title');
    assert.equal(results[0].url, 'https://example.com/google-article');
    assert.match(results[0].snippet, /Google snippet/);
    assert.equal(results[1].url, 'https://second.example.org/page');
    assert.ok(aiAnswer && aiAnswer.includes('AI overview'));
    assert.ok(aiAnswer.includes('Eiffel Tower'));
  } finally {
    restore();
  }
});

test('google parser detects CAPTCHA pages and throws', async () => {
  const restore = withStubbedFetch(googleCaptchaHtml);
  try {
    await assert.rejects(() => google.search('test'), /CAPTCHA/);
  } finally {
    restore();
  }
});

test('google parser falls back to generic extraction on unknown markup', async () => {
  const restore = withStubbedFetch(genericHtml);
  try {
    const { results } = await google.search('test');
    assert.ok(results.length >= 1);
    assert.equal(results[0].url, 'https://seventh.example.dev/alpha');
  } finally {
    restore();
  }
});

test('bing parser decodes ck/a redirects and finds AI answer', async () => {
  const restore = withStubbedFetch(bingHtml);
  try {
    const { results, aiAnswer } = await bing.search('test');
    assert.equal(results.length, 2);
    assert.equal(results[0].url, 'https://example.com/bing-article');
    assert.equal(results[0].title, 'Bing Article Title');
    assert.match(results[0].snippet, /Bing snippet/);
    assert.equal(results[1].url, 'https://third.example.net/info');
    assert.ok(aiAnswer && aiAnswer.includes('capital and most populous'));
  } finally {
    restore();
  }
});

test('duckduckgo parser decodes uddg redirects and finds instant answer', async () => {
  const restore = withStubbedFetch(ddgHtml);
  try {
    const { results, aiAnswer } = await duckduckgo.search('test');
    assert.equal(results.length, 2);
    assert.equal(results[0].url, 'https://example.com/ddg-article');
    assert.equal(results[0].title, 'DDG Article Title');
    assert.equal(results[1].url, 'https://fourth.example.com/doc');
    assert.ok(aiAnswer && aiAnswer.includes('standard markup language'));
  } finally {
    restore();
  }
});

test('brave parser extracts results and AI answer', async () => {
  const restore = withStubbedFetch(braveHtml);
  try {
    const { results, aiAnswer } = await brave.search('test');
    assert.equal(results.length, 2);
    assert.equal(results[0].url, 'https://example.com/brave-article');
    assert.equal(results[0].title, 'Brave Article Title');
    assert.ok(aiAnswer && aiAnswer.includes('Photosynthesis'));
  } finally {
    restore();
  }
});

test('mojeek parser extracts results', async () => {
  const restore = withStubbedFetch(mojeekHtml);
  try {
    const { results } = await mojeek.search('test');
    assert.equal(results.length, 2);
    assert.equal(results[0].url, 'https://example.com/mojeek-article');
    assert.match(results[0].snippet, /Mojeek snippet/);
  } finally {
    restore();
  }
});

test('registry exposes only Google and Bing (product decision)', () => {
  assert.deepEqual(
    ENGINES.map((e) => e.name),
    ['google', 'bing'],
  );
});

test('extractText keeps article body, drops nav/footer/script, gets title', () => {
  const { title, text } = extractText(pageHtml);
  assert.equal(title, 'My Test Page');
  assert.ok(text.includes('main article body'));
  assert.ok(!text.includes('Copyright footer'));
  assert.ok(!text.includes('tracking'));
  assert.ok(!text.includes('navigation junk'));
});
