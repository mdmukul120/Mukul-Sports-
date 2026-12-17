// Google search engine adapter.
// 1) If SERPER_API_KEY is set → Serper API (reliable, JSON).
// 2) Otherwise → scrape google.com/search (best effort; may be blocked by CAPTCHA).
import { fetchHtml } from './http.js';
import { load, firstText, genericResults, engineHeaders } from './_helpers.js';
import { decodeGoogleUrl, cleanText, canonicalUrl } from '../util.js';

export const name = 'google';

async function searchSerper(query, { lang = 'en', timeout = 10000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      headers: {
        'X-API-KEY': process.env.SERPER_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ q: query, num: 10, hl: lang === 'bn' ? 'bn' : 'en' }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Serper HTTP ${res.status}`);
    const data = await res.json();
    const results = (data.organic || [])
      .map((r) => ({
        title: cleanText(r.title || '', 200),
        url: canonicalUrl(r.link),
        snippet: cleanText(r.snippet || '', 400),
        position: r.position || 99,
      }))
      .filter((r) => r.url && r.title);
    // Serper answer box / AI overview-ish content.
    let aiAnswer = '';
    if (data.answerBox?.snippet) aiAnswer += cleanText(data.answerBox.snippet, 800) + ' ';
    if (data.answerBox?.answer) aiAnswer += cleanText(data.answerBox.answer, 800) + ' ';
    if (data.aiOverview) {
      const t = typeof data.aiOverview === 'string' ? data.aiOverview : JSON.stringify(data.aiOverview);
      aiAnswer += cleanText(t, 1200);
    }
    return { results, aiAnswer: aiAnswer.trim() || null };
  } finally {
    clearTimeout(timer);
  }
}

function searchScrape(query, { lang = 'en', timeout = 12000 } = {}) {
  const url = `https://www.google.com/search?q=${encodeURIComponent(query)}&num=10&hl=${lang === 'bn' ? 'bn' : 'en'}`;
  return fetchHtml(url, { timeout, headers: engineHeaders(lang) }).then((html) => {
    if (/detected unusual traffic|captcha|sorry\/index/i.test(html)) {
      throw new Error('Google blocked this IP (CAPTCHA)');
    }
    const $ = load(html);
    const results = [];
    const seen = new Set();
    const containers = $('#search div.g, #rso div.g, #rso div[data-sokoban-container], div#search > div');
    containers.each((_, el) => {
      const node = $(el);
      // Google uses both absolute links and /url?q=… redirects — handle both.
      const h3Link = node.find('h3').first().closest('a[href]');
      const link = h3Link.length ? h3Link : node.find('a[href]').first();
      if (!link.length) return;
      const hrefRaw = link.attr('href') || '';
      const url2 = canonicalUrl(decodeGoogleUrl(hrefRaw));
      const title = node.find('h3').first().text().trim() || link.text().trim();
      if (!url2 || !title || title.length < 5 || seen.has(url2)) return;
      let host = '';
      try { host = new URL(url2).hostname.replace(/^www\./, ''); } catch { return; }
      if (host.endsWith('google.com') || host.endsWith('googleusercontent.com')) return;
      seen.add(url2);
      const snippet = node
        .find('.VwiC3b, .aCOpRe, [data-sncf], .st, .IsZvec, .yXK7lf')
        .first()
        .text()
        .trim();
      results.push({
        title: title.slice(0, 200),
        url: url2,
        snippet: cleanText(snippet || '', 400),
        position: results.length + 1,
      });
    });

    // Featured snippet / AI Overview block (markup changes often — try many selectors).
    let aiAnswer = '';
    const aiSel = [
      '#rso .kp-wholepage',
      '#rso .xpd',
      '#rso div[data-sncf="1"]',
      'div[data-attrid="shortanswer"]',
      '#rso .LGOjhe',
      '#rso .ywDecd',
    ];
    for (const sel of aiSel) {
      const t = $(sel).first().text().replace(/\s+/g, ' ').trim();
      if (t && t.length > 60) {
        aiAnswer = cleanText(t, 1500);
        break;
      }
    }

    if (!results.length) {
      const generic = genericResults($, { engineHosts: ['google.com', 'gstatic.com', 'googleusercontent.com'] });
      for (const r of generic.slice(0, 10)) {
        const u = canonicalUrl(r.url);
        if (u) results.push({ ...r, url: u, position: results.length + 1 });
      }
    }
    return { results, aiAnswer: aiAnswer || null };
  });
}

export async function search(query, opts = {}) {
  if (process.env.SERPER_API_KEY) {
    try {
      return await searchSerper(query, opts);
    } catch {
      // fall through to scraping
    }
  }
  return searchScrape(query, opts);
}
