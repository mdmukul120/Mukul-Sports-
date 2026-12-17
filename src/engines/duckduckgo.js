// DuckDuckGo search engine adapter (html.duckduckgo.com — no API key needed).
import { fetchHtml } from './http.js';
import { load, firstText, genericResults, engineHeaders } from './_helpers.js';
import { decodeDdgUrl, cleanText, canonicalUrl } from '../util.js';

export const name = 'duckduckgo';

export async function search(query, { lang = 'en', timeout = 12000 } = {}) {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const html = await fetchHtml(url, {
    timeout,
    headers: { ...engineHeaders(lang), Referer: 'https://duckduckgo.com/' },
  });
  const $ = load(html);

  const results = [];
  const seen = new Set();
  $('div.result, div.results_links, div.web-result').each((_, el) => {
    if (results.length >= 12) return false;
    const node = $(el);
    const link = node.find('a.result__a, a.result-link, h2 a[href]').first();
    if (!link.length) return;
    const hrefRaw = link.attr('href') || '';
    const target = canonicalUrl(decodeDdgUrl(hrefRaw));
    const title = link.text().replace(/\s+/g, ' ').trim();
    if (!target || !title || title.length < 5 || seen.has(target)) return;
    let host = '';
    try { host = new URL(target).hostname; } catch { return; }
    if (host.endsWith('duckduckgo.com')) return;
    seen.add(target);
    const snippet = node
      .find('.result__snippet, .result__body, .snippet, .result__snippet')
      .first()
      .text();
    results.push({
      title: title.slice(0, 200),
      url: target,
      snippet: cleanText(snippet || '', 400),
      position: results.length + 1,
    });
  });

  // Instant-answer / zero-click block.
  let aiAnswer = '';
  for (const sel of ['#zero_click_wrapper', '.zero-click-answer', '#zero_click_abstract', '.c-border']) {
    const t = $(sel).first().text().replace(/\s+/g, ' ').trim();
    if (t && t.length > 60) {
      aiAnswer = cleanText(t, 1500);
      break;
    }
  }

  if (!results.length) {
    const generic = genericResults($, { engineHosts: ['duckduckgo.com'] });
    for (const r of generic.slice(0, 10)) {
      const u = canonicalUrl(r.url);
      if (u) results.push({ ...r, url: u, position: results.length + 1 });
    }
  }
  return { results, aiAnswer: aiAnswer || null };
}
