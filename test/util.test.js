import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalUrl,
  decodeDdgUrl,
  decodeGoogleUrl,
  decodeBingUrl,
  detectLang,
  isBengali,
  cleanText,
} from '../src/util.js';

test('canonicalUrl strips tracking params and normalizes', () => {
  const a = canonicalUrl('https://WWW.Example.com/path/?utm_source=x&b=2&a=1#frag');
  const b = canonicalUrl('https://example.com/path?a=1&b=2');
  assert.equal(a, b);
});

test('canonicalUrl rejects non-http and invalid urls', () => {
  assert.equal(canonicalUrl('javascript:alert(1)'), null);
  assert.equal(canonicalUrl('not a url'), null);
  assert.equal(canonicalUrl(null), null);
});

test('decodeDdgUrl resolves uddg redirect', () => {
  const out = decodeDdgUrl('https://duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fpage&rut=x');
  assert.equal(out, 'https://example.com/page');
});

test('decodeGoogleUrl resolves /url?q= redirect', () => {
  const out = decodeGoogleUrl('/url?q=https://example.com/dest&sa=U');
  assert.equal(out, 'https://example.com/dest');
});

test('decodeGoogleUrl passes through normal links', () => {
  assert.equal(decodeGoogleUrl('https://example.com/normal'), 'https://example.com/normal');
});

test('decodeBingUrl decodes a1+base64url ck links', () => {
  const target = 'https://example.com/bing-target';
  const b64 = Buffer.from(target).toString('base64url');
  assert.equal(decodeBingUrl(`/ck/a?u=a1${b64}&ntb=1`), target);
});

test('decodeBingUrl passes through normal links', () => {
  assert.equal(decodeBingUrl('https://example.com/normal'), 'https://example.com/normal');
});

test('detectLang distinguishes Bengali and English', () => {
  assert.equal(detectLang('বাংলাদেশের ইতিহাস কী?'), 'bn');
  assert.equal(detectLang('What is the history of Bangladesh?'), 'en');
  assert.equal(detectLang('কোন বছরে হয়েছিল? in English please'), 'bn');
  assert.equal(isBengali('হ্যাঁ'), true);
  assert.equal(isBengali('yes'), false);
});

test('cleanText collapses whitespace and caps length', () => {
  assert.equal(cleanText('  a   b \n c  '), 'a b c');
  assert.ok(cleanText('x'.repeat(100), 10).endsWith('…'));
  assert.equal(cleanText('x'.repeat(100), 10).length, 11);
});
