// Shared parsing helpers for SERP HTML (defensive: multiple selector candidates).
import * as cheerio from 'cheerio';

export function load(html) {
  return cheerio.load(html);
}

/**
 * Try each selector in order; return the first that yields a non-empty result.
 * `fn($, el)` converts the matched element to a value (or null to keep trying).
 */
export function firstMatch($, selectors, fn) {
  for (const sel of selectors) {
    const els = $(sel).toArray();
    for (const el of els) {
      const val = fn($, el);
      if (val) return val;
    }
  }
  return null;
}

/** First non-empty text among candidate selectors. */
export function firstText($, selectors, max = 400) {
  const text = firstMatch($, selectors, ($, el) => {
    const t = $(el).text().replace(/\s+/g, ' ').trim();
    return t.length > 1 ? t.slice(0, max) : null;
  });
  return text;
}

/**
 * Fallback SERP parser: collect anchor → nearby text pairs from the page body,
 * skipping search-engine internal links. Used when a site changes its markup.
 */
export function genericResults($, { engineHosts = [], limit = 10 } = {}) {
  const results = [];
  const seen = new Set();
  $('a[href]').each((_, el) => {
    if (results.length >= limit) return false;
    const href = $(el).attr('href') || '';
    let abs = href;
    try {
      abs = new URL(href, 'https://example.com').href;
    } catch {
      return;
    }
    let host = '';
    try {
      host = new URL(abs).hostname.replace(/^www\./, '');
    } catch {
      return;
    }
    if (!/^https?:/.test(abs) || !host) return;
    if (engineHosts.some((h) => host === h || host.endsWith('.' + h))) return;
    const title = $(el).text().replace(/\s+/g, ' ').trim();
    if (title.length < 8 || seen.has(host + title)) return;
    // Snippet: nearest block of text after the link's container.
    let snippet = '';
    const container = $(el).closest('li, div, article, tr');
    if (container.length) {
      snippet = container.text().replace(/\s+/g, ' ').trim();
      if (snippet.startsWith(title)) snippet = snippet.slice(title.length).trim();
    }
    seen.add(host + title);
    results.push({ title: title.slice(0, 200), url: abs, snippet: snippet.slice(0, 400) });
  });
  return results;
}

/** Common browser headers so engines take us seriously. */
export function engineHeaders(lang = 'en') {
  const hl = lang === 'bn' ? 'bn-BD,bn;q=0.9,en;q=0.8' : 'en-US,en;q=0.9';
  return { 'Accept-Language': hl };
}
