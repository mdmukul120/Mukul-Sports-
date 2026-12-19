// Mojeek search adapter (independent index, very scraper-friendly).
import { fetchHtml } from './http.js';
import { load, genericResults, engineHeaders } from './_helpers.js';
import { cleanText, canonicalUrl } from '../util.js';

export const name = 'mojeek';

export async function search(query, { lang = 'en', timeout = 10000 } = {}) {
  const url = `https://www.mojeek.com/search?q=${encodeURIComponent(query)}`;
  const html = await fetchHtml(url, { timeout, headers: engineHeaders(lang) });
  const $ = load(html);

  const results = [];
  const seen = new Set();
  $('ul.results-standard li, div.results-standard li, li.ob, div#results li').each((_, el) => {
    if (results.length >= 12) return false;
    const node = $(el);
    const link = node.find('a.ob, a.title, h2 a[href], a[href]').first();
    if (!link.length) return;
    const target = canonicalUrl(link.attr('href') || '');
    const title = link.text().replace(/\s+/g, ' ').trim();
    if (!target || !title || title.length < 5 || seen.has(target)) return;
    let host = '';
    try { host = new URL(target).hostname; } catch { return; }
    if (host.endsWith('mojeek.com')) return;
    seen.add(target);
    const snippet = node.find('p.s, .s, .snippet').first().text();
    results.push({
      title: title.slice(0, 200),
      url: target,
      snippet: cleanText(snippet || '', 400),
      position: results.length + 1,
    });
  });

  // Mojeek answer box.
  let aiAnswer = '';
  for (const sel of ['.answer', '#answer', '.featured', '.infobox']) {
    const t = $(sel).first().text().replace(/\s+/g, ' ').trim();
    if (t && t.length > 60) {
      aiAnswer = cleanText(t, 1500);
      break;
    }
  }

  if (!results.length) {
    const generic = genericResults($, { engineHosts: ['mojeek.com'] });
    for (const r of generic.slice(0, 10)) {
      const u = canonicalUrl(r.url);
      if (u) results.push({ ...r, url: u, position: results.length + 1 });
    }
  }
  return { results, aiAnswer: aiAnswer || null };
}
