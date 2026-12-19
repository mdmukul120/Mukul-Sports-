// Bing search engine adapter (scrape bing.com/search).
import { fetchHtml } from './http.js';
import { load, firstText, genericResults, engineHeaders } from './_helpers.js';
import { decodeBingUrl, cleanText, canonicalUrl } from '../util.js';

export const name = 'bing';

export async function search(query, { lang = 'en', timeout = 12000 } = {}) {
  const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&count=10&setmkt=${lang === 'bn' ? 'bn-BD' : 'en-US'}&setlang=en`;
  const html = await fetchHtml(url, { timeout, headers: engineHeaders(lang) });
  const $ = load(html);

  const results = [];
  const seen = new Set();
  $('li.b_algo, #b_results > li').each((_, el) => {
    if (results.length >= 12) return false;
    const node = $(el);
    const link = node.find('h2 a[href], a.h_accent[href], a[href]').first();
    if (!link.length) return;
    const hrefRaw = link.attr('href') || '';
    const target = canonicalUrl(decodeBingUrl(hrefRaw));
    const title = (node.find('h2').first().text() || link.text()).replace(/\s+/g, ' ').trim();
    if (!target || !title || title.length < 5 || seen.has(target)) return;
    // Skip bing internal / login links
    let host = '';
    try { host = new URL(target).hostname; } catch { return; }
    if (host.endsWith('bing.com') || host.endsWith('microsoft.com')) return;
    seen.add(target);
    const snippet = node
      .find('.b_caption p, p.b_lineclamp2, p.b_lineclamp3, p.b_lineclamp4, .b_snippet, .b_algoSlug')
      .first()
      .text();
    results.push({
      title: title.slice(0, 200),
      url: target,
      snippet: cleanText(snippet || '', 400),
      position: results.length + 1,
    });
  });

  // Bing answer / AI-mode block.
  let aiAnswer = '';
  const aiSel = [
    '#b_content .b_ans',
    '.b_focusTextLarge',
    '#b_serp .b_answer .b_paractrl',
    '#b_ans .b_paractrl',
    '.b_tween',
    '#b_pole',
  ];
  for (const sel of aiSel) {
    const t = $(sel).first().text().replace(/\s+/g, ' ').trim();
    if (t && t.length > 60) {
      aiAnswer = cleanText(t, 1500);
      break;
    }
  }

  if (!results.length) {
    const generic = genericResults($, { engineHosts: ['bing.com', 'microsoft.com', 'msn.com'] });
    for (const r of generic.slice(0, 10)) {
      const u = canonicalUrl(r.url);
      if (u) results.push({ ...r, url: u, position: results.length + 1 });
    }
  }
  return { results, aiAnswer: aiAnswer || null };
}
