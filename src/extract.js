// Fetch top result pages and extract readable text for analysis.
import * as cheerio from 'cheerio';
import { cleanText, canonicalUrl } from './util.js';

const IS_VERCEL = !!process.env.VERCEL;
const FETCH_TIMEOUT = IS_VERCEL ? 6000 : 9000;
const MAX_BYTES = IS_VERCEL ? 400_000 : 600_000;
const MAX_PAGES = IS_VERCEL ? 5 : 6;
const TEXT_PER_PAGE = IS_VERCEL ? 2800 : 3500;

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/124.0.0.0 Safari/537.36';

/** Pull the main readable text out of an HTML page (lightweight readability). */
export function extractText(html) {
  const $ = cheerio.load(html);
  const title = $('title').first().text().replace(/\s+/g, ' ').trim();
  for (const tag of ['script', 'style', 'noscript', 'svg', 'iframe', 'form', 'nav', 'footer', 'header', 'aside']) {
    $(tag).remove();
  }
  // Prefer semantic main content when present.
  let root = $('article, main, [role="main"], #content, .post-content, .article-body, .entry-content').first();
  if (!root.length || root.text().trim().length < 200) root = $('body');
  const text = root.text().replace(/\s+/g, ' ').trim();
  return { title: cleanText(title, 200), text: cleanText(text, TEXT_PER_PAGE) };
}

async function fetchOne(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9,bn;q=0.8',
      },
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const html = buf.subarray(0, MAX_BYTES).toString('utf8');
    const { title, text } = extractText(html);
    if (text.length < 150) throw new Error('page too short');
    return { url: canonicalUrl(url) || url, title, text };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch pages in parallel (bounded). Returns [{url,title,text}] for successes.
 * Never throws — individual failures are dropped.
 */
export async function fetchPages(urls, { limit = MAX_PAGES } = {}) {
  const targets = urls.slice(0, limit);
  const settled = await Promise.allSettled(targets.map((u) => fetchOne(u)));
  return settled
    .filter((s) => s.status === 'fulfilled')
    .map((s) => s.value)
    .filter((p) => p.text.length >= 150);
}
