// Answer synthesis:
// 1) Keyed LLM (OpenAI-compatible, streaming) when configured, else
// 2) Keyless free AI endpoint (Pollinations, OpenAI-compatible), else
// 3) Extractive fallback shaped like a browser "AI mode" summary.
import { detectLang, cleanText } from './util.js';

const IS_VERCEL = !!process.env.VERCEL;

/** Resolve a keyed OpenAI-compatible endpoint from env (generic first, then providers). */
export function resolveLlm() {
  const generic = process.env.AI_API_KEY;
  if (generic) {
    return {
      key: generic,
      baseUrl: (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
      model: process.env.AI_MODEL || 'gpt-4o-mini',
      provider: 'custom',
    };
  }
  if (process.env.OPENAI_API_KEY) {
    return {
      key: process.env.OPENAI_API_KEY,
      baseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      provider: 'openai',
    };
  }
  if (process.env.GEMINI_API_KEY) {
    return {
      key: process.env.GEMINI_API_KEY,
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
      model: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
      provider: 'gemini',
    };
  }
  if (process.env.GROQ_API_KEY) {
    return {
      key: process.env.GROQ_API_KEY,
      baseUrl: 'https://api.groq.com/openai/v1',
      model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
      provider: 'groq',
    };
  }
  if (process.env.DEEPSEEK_API_KEY) {
    return {
      key: process.env.DEEPSEEK_API_KEY,
      baseUrl: 'https://api.deepseek.com/v1',
      model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
      provider: 'deepseek',
    };
  }
  return null;
}

/**
 * Keyless free AI — Pollinations exposes an OpenAI-compatible endpoint that
 * works without an API key, so the app can produce real synthesized answers
 * out of the box (browser "AI mode" style). Any failure degrades gracefully
 * to the extractive fallback. Set DISABLE_FREE_LLM=1 to turn it off.
 */
export function resolveFreeLlm() {
  if (process.env.DISABLE_FREE_LLM === '1') return null;
  return {
    key: '',
    chatUrl: `https://text.pollinations.ai/openai?referrer=${encodeURIComponent(process.env.FREE_LLM_REFERRER || 'mukul-ai-search')}`,
    model: process.env.FREE_LLM_MODEL || 'openai',
    provider: 'pollinations',
    free: true,
  };
}

function buildContext({ query, results, pages, aiAnswers }) {
  const lines = [];
  lines.push('## AI-mode / featured answers extracted from search engines');
  if (aiAnswers.length) {
    for (const a of aiAnswers) lines.push(`### [${a.engine}]\n${a.text}`);
  } else {
    lines.push('(none found)');
  }

  lines.push('\n## Ranked search results (title / snippet / url)');
  results.slice(0, 10).forEach((r, i) => {
    lines.push(`${i + 1}. ${r.title}\n   ${r.snippet}\n   ${r.url}  (found on: ${r.engines.join(', ')})`);
  });

  if (pages.length) {
    lines.push('\n## Full content extracted from top pages');
    for (const p of pages) {
      lines.push(`### ${p.title} — ${p.url}\n${p.text}`);
    }
  }
  return lines.join('\n');
}

function buildPrompt(query, lang, context) {
  const langName = lang === 'bn' ? 'Bengali (বাংলা)' : 'English';
  return [
    `You are "Mukul AI", a search-analysis assistant. You are given aggregated data from multiple search engines (Google, Bing), including their AI-mode / featured answers and the full text of the top result pages.`,
    ``,
    `User question: """${query}"""`,
    ``,
    `Write the best possible answer, formatted exactly like a search engine's AI overview (e.g. Google's AI Overview).`,
    `Rules:`,
    `- Answer in ${langName} — the same language as the user's question. Never switch languages.`,
    `- Base the answer ONLY on the provided data. If sources disagree, mention both sides briefly.`,
    `- Structure (strict):`,
    `  1. Start with ONE direct-answer paragraph (2-4 sentences) that answers the question outright — this is the headline answer, make it self-contained.`,
    `  2. Then 2-4 bullet points, each beginning with a short bold label followed by a colon, e.g. "**Outdoor Feel:** ..." or "**প্রভাব:** ...".`,
    `  3. Then one short sources line: 2-5 of the most relevant sources as inline markdown links (use their real URLs from the data).`,
    `  4. End with ONE friendly follow-up question to the user about their topic.`,
    `- Do NOT invent facts, numbers, or URLs. If the data is insufficient, say so honestly.`,
    `- Output markdown only, no preamble like "Here is the answer".`,
    ``,
    `--- DATA FROM SEARCH ENGINES ---`,
    context,
  ].join('\n');
}

/** Stream the LLM answer; calls onDelta(textChunk) as tokens arrive.
 *  Retries once on failure — but only if nothing was streamed yet (so the
 *  client never sees duplicated text). */
async function streamLlm({ llm, prompt, onDelta }) {
  let emitted = 0;
  const guarded = (d) => {
    emitted += 1;
    onDelta(d);
  };
  try {
    return await streamOnce({ llm, prompt, onDelta: guarded });
  } catch (err) {
    if (emitted > 0) throw err;
    await new Promise((r) => setTimeout(r, 700));
    return await streamOnce({ llm, prompt, onDelta: guarded });
  }
}

async function streamOnce({ llm, prompt, onDelta }) {
  const controller = new AbortController();
  // Keep worst-case totals inside the Vercel 60s function limit.
  const llmTimeout = llm.free
    ? IS_VERCEL ? 30000 : 45000
    : IS_VERCEL ? 40000 : 60000;
  const timer = setTimeout(() => controller.abort(), llmTimeout);
  try {
    const url = llm.chatUrl || `${llm.baseUrl}/chat/completions`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(llm.key ? { Authorization: `Bearer ${llm.key}` } : {}),
      },
      body: JSON.stringify({
        model: llm.model,
        stream: true,
        temperature: 0.3,
        messages: [
          { role: 'system', content: 'You are a careful, citation-aware search analyst.' },
          { role: 'user', content: prompt },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`LLM HTTP ${res.status}: ${body.slice(0, 300)}`);
    }

    let full = '';
    let raw = '';
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const piece = decoder.decode(value, { stream: true });
      if (!full && raw.length < 2_000_000) raw += piece;
      buffer += piece;
      const parts = buffer.split('\n');
      buffer = parts.pop() || '';
      for (const line of parts) {
        const m = line.match(/^data:\s*(.+)$/);
        if (!m || m[1] === '[DONE]') continue;
        try {
          const json = JSON.parse(m[1]);
          const delta = json.choices?.[0]?.delta?.content || '';
          if (delta) {
            full += delta;
            onDelta(delta);
          }
        } catch {
          /* ignore partial lines */
        }
      }
    }

    // Some OpenAI-compatible endpoints ignore `stream` and return plain JSON
    // (or plain text) — recover the answer instead of failing.
    if (!full) {
      const trimmed = (raw || buffer).trim();
      if (trimmed.startsWith('{')) {
        try {
          const json = JSON.parse(trimmed);
          const content = json.choices?.[0]?.message?.content || json.choices?.[0]?.delta?.content || '';
          if (content) {
            full = content;
            onDelta(content);
          }
        } catch {
          /* fall through */
        }
      }
      if (!full && trimmed.length > 40 && !trimmed.startsWith('<') && !trimmed.startsWith('event:')) {
        full = trimmed;
        onDelta(trimmed);
      }
    }

    if (!full) throw new Error('LLM returned empty response');
    return full;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Extractive fallback (AI unavailable): shaped like a browser AI-mode box —
 * a flowing lead paragraph built from the engines' own AI/featured answers,
 * then clean key points and sources. Works offline; no engine tags or raw
 * plumbing shown to the user.
 */
export function fallbackAnswer({ query, results, pages, aiAnswers, lang }, { llmError } = {}) {
  const bn = lang === 'bn';
  const parts = [];

  parts.push(bn ? '## সংক্ষিপ্ত সারাংশ' : '## Quick summary');

  const lead = aiAnswers
    .map((a) => cleanText(a.text, 1200))
    .filter(Boolean)
    .join(' ');
  if (lead) {
    parts.push(lead);
    if (aiAnswers.length > 1) {
      parts.push(
        bn
          ? `\n_(Google ও Bing-এর AI উত্তর মিলিয়ে তৈরি।)_`
          : `\n_(Combined from Google and Bing AI answers.)_`,
      );
    }
  } else if (results.length) {
    const composed = results
      .slice(0, 3)
      .map((r) => r.snippet || r.title)
      .filter(Boolean)
      .join(' ');
    parts.push(cleanText(composed, 900));
  } else {
    parts.push(
      bn
        ? 'কোনো সার্চ ইঞ্জিন থেকে ফলাফল পাওয়া যায়নি — কিছুক্ষণ পর আবার চেষ্টা করুন।'
        : 'No results could be retrieved from any search engine — please try again in a moment.',
    );
  }

  if (results.length) {
    parts.push(bn ? '\n## মূল তথ্য' : '\n## Key points');
    const bullets = [];
    const seen = new Set();
    for (const r of results.slice(0, 5)) {
      const s = r.snippet || r.title;
      if (!s || seen.has(s.slice(0, 60))) continue;
      seen.add(s.slice(0, 60));
      bullets.push(`- ${s}`);
    }
    if (bullets.length) parts.push(bullets.join('\n'));
  }

  // When there were no engine AI-answers at all, quote the source pages so
  // the summary still carries substance.
  if (!aiAnswers.length && pages.length) {
    parts.push(bn ? '\n## বিস্তারিত (উৎস পাতা থেকে)' : '\n## In detail (from source pages)');
    for (const p of pages.slice(0, 3)) {
      parts.push(`- **${p.title || p.url}** — ${cleanText(p.text, 400)}`);
    }
  }

  parts.push(bn ? '\n## উৎস' : '\n## Sources');
  for (const r of results.slice(0, 6)) {
    parts.push(`- [${r.title || r.url}](${r.url})`);
  }
  if (!results.length) parts.push('- —');

  parts.push(
    bn
      ? '\n_আরও কিছু জানতে চান? প্রশ্ন করুন — আমি Google ও Bing থেকে খুঁজে উত্তর দেব।_'
      : '\n_Want to know more? Just ask — I will search Google and Bing for you._',
  );

  if (llmError) {
    parts.push(
      bn
        ? `\n> ℹ️ AI উত্তর তৈরি করা যায়নি (${llmError.slice(0, 160)}) — সার্চ তথ্য থেকে সারাংশ দেওয়া হচ্ছে।`
        : `\n> ℹ️ The AI answer could not be generated (${llmError.slice(0, 160)}) — showing a summary from the search data.`,
    );
  } else if (process.env.DISABLE_FREE_LLM === '1' && !resolveLlm()) {
    parts.push(
      bn
        ? '\n> ℹ️ AI উত্তর বন্ধ আছে (DISABLE_FREE_LLM)। সুন্দর সিন্থেসাইজড উত্তরের জন্য সার্ভারে একটি LLM API key যুক্ত করুন (README দেখুন)।'
        : '\n> ℹ️ AI answers are disabled (DISABLE_FREE_LLM). Add an LLM API key on the server for fully synthesized answers (see README).',
    );
  }

  return parts.join('\n');
}

/**
 * Produce the final answer.
 * @param {object} data {query, results, pages, aiAnswers, lang}
 * @param {(delta: string) => void} onDelta streamed output
 * @returns {Promise<{mode: 'llm'|'fallback', provider?: string, free?: boolean, text: string}>}
 */
export async function produceAnswer(data, onDelta = () => {}) {
  const llm = resolveLlm() || resolveFreeLlm();
  if (llm) {
    try {
      const prompt = buildPrompt(data.query, data.lang, buildContext(data));
      const text = await streamLlm({ llm, prompt, onDelta });
      return { mode: 'llm', provider: llm.provider, model: llm.model, free: !!llm.free, text };
    } catch (err) {
      const llmError = err?.message || String(err);
      return {
        mode: 'fallback',
        provider: llm.provider,
        free: !!llm.free,
        llmError,
        text: fallbackAnswer(data, { llmError }),
      };
    }
  }
  return { mode: 'fallback', text: fallbackAnswer(data) };
}

export { buildPrompt, buildContext, detectLang };
