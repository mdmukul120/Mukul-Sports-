// Orchestrator: run all engines in parallel, collect AI-mode answers,
// dedupe & rank results across engines, then fetch page content.
import { ENGINES } from './engines/index.js';
import { canonicalUrl, detectLang } from './util.js';
import { fetchPages } from './extract.js';

// On serverless (Vercel) keep worst-case latency inside the function limit:
// search ≤ 8s + page fetch ≤ 6s + LLM ≤ 45s ≈ 59s < 60s maxDuration.
const IS_VERCEL = !!process.env.VERCEL;
const ENGINE_TIMEOUT = IS_VERCEL ? 8000 : 12000;

/**
 * Search every engine in parallel.
 * @param {string} query
 * @param {{onEngine?: (info: {engine: string, ok: boolean, count: number, ms: number, error?: string}) => void}} opts
 * @returns {Promise<{results: Array, aiAnswers: Array, engines: Array, lang: string}>}
 */
export async function searchAll(query, opts = {}) {
  const lang = detectLang(query);
  const onEngine = opts.onEngine || (() => {});

  const jobs = ENGINES.map(async (engine) => {
    const started = Date.now();
    try {
      const { results = [], aiAnswer = null } = await engine.search(query, {
        lang,
        timeout: ENGINE_TIMEOUT,
      });
      const info = { engine: engine.name, ok: true, count: results.length, ms: Date.now() - started };
      onEngine(info);
      return { engine: engine.name, ok: true, results, aiAnswer, ms: info.ms };
    } catch (err) {
      const info = {
        engine: engine.name,
        ok: false,
        count: 0,
        ms: Date.now() - started,
        error: err?.message || String(err),
      };
      onEngine(info);
      return { engine: engine.name, ok: false, results: [], aiAnswer: null, ms: info.ms, error: info.error };
    }
  });

  const settled = await Promise.all(jobs);

  // Merge AI-mode answers (featured snippets / AI overviews) from all engines.
  const aiAnswers = settled
    .filter((s) => s.ok && s.aiAnswer)
    .map((s) => ({ engine: s.engine, text: s.aiAnswer }));

  // Merge + dedupe results. Score: one vote per engine + earlier position bonus.
  const byUrl = new Map();
  for (const s of settled) {
    if (!s.ok) continue;
    for (const r of s.results) {
      const key = canonicalUrl(r.url);
      if (!key) continue;
      const existing = byUrl.get(key);
      if (existing) {
        existing.engines.push(s.engine);
        existing.score += 2;
        if (r.snippet && r.snippet.length > existing.snippet.length) existing.snippet = r.snippet;
        if (r.title && r.title.length > existing.title.length) existing.title = r.title;
      } else {
        byUrl.set(key, {
          url: key,
          originalUrl: r.url,
          title: r.title || '',
          snippet: r.snippet || '',
          engines: [s.engine],
          score: 2 + Math.max(0, 6 - (r.position || 6)) * 0.3,
        });
      }
    }
  }

  const results = [...byUrl.values()].sort((a, b) => b.score - a.score);

  // Fetch content of the best pages for deep analysis.
  const pages = await fetchPages(results.map((r) => r.originalUrl || r.url));

  const engines = settled.map(({ engine, ok, count, ms, error }) => ({ engine, ok, count, ms, error }));

  return { results, pages, aiAnswers, engines, lang };
}
