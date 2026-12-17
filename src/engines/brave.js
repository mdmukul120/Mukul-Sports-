// Brave Search adapter (scrape search.brave.com).
import { fetchHtml } from './http.js';
import { load, genericResults, engineHeaders } from './_helpers.js';
import { cleanText, canonicalUrl } from '../util.js';

export const name = 'brave';

export async function search(query, { lang = 'en', timeout = 12000 } = {}) {
  const url = `https://search.brave.com/search?q=${encodeURIComponent(query)}&source=web`;
  const html = await fetchHtml(url, { timeout, headers: engineHeaders(lang) });
  const $ = load(html);

  const results = [];
  const seen = new Set();
  $('div.snippet, div[data-type="web"], article.snippet').each((_, el) => {
    if (results.length >= 12) return false;
    const node = $(el);
    const link = node.find('a.result-header[href], a[href]').first();
    if (!link.length) return;
    const target = canonicalUrl(link.attr('href') || '');
    const title =
      node.find('.title, .h-label, h3').first().text().trim() || link.text().trim();
    if (!target || !title || title.length < 5 || seen.has(target)) return;
    let host = '';
    try { host = new URL(target).hostname; } catch { return; }
    if (host.endsWith('brave.com')) return;
    seen.add(target);
    const snippet = node.find('.snippet-description, .snippet-content, .desc, p').first().text();
    results.push({
      title: title.slice(0, 200),
      url: target,
      snippet: cleanText(snippet || '', 400),
      position: results.length + 1,
    });
  });

  // Brave AI answer block.
  let aiAnswer = '';
  for (const sel of ['.answer', '#answer', '.ai-answer', 'div[data-type="answer"]']) {
    const t = $(sel).first().text().replace(/\s+/g, ' ').trim();
    if (t && t.length > 60) {
      aiAnswer = cleanText(t, 1500);
      break;
    }
  }

  if (!results.length) {
    const generic = genericResults($, { engineHosts: ['brave.com'] });
    for (const r of generic.slice(0, 10)) {
      const u = canonicalUrl(r.url);
      if (u) results.push({ ...r, url: u, position: results.length + 1 });
    }
  }
  return { results, aiAnswer: aiAnswer || null };
}
