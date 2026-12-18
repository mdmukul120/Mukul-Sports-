// Answer synthesis: LLM (OpenAI-compatible, streaming) with a no-key fallback.
import { detectLang, cleanText } from './util.js';

/** Resolve an OpenAI-compatible endpoint from env (generic first, then providers). */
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
    `You are "Mukul AI", a search-analysis assistant. You are given aggregated data from multiple search engines (Google, Bing, DuckDuckGo, Brave, Mojeek), including their AI-mode / featured answers and the full text of the top result pages.`,
    ``,
    `User question: """${query}"""`,
    ``,
    `Write the best possible answer.`,
    `Rules:`,
    `- Answer in ${langName} — the same language as the user's question. Never switch languages.`,
    `- Base the answer ONLY on the provided data. If sources disagree, mention both sides briefly.`,
    `- Lead with a short direct answer (2-4 sentences), then add well-structured details with markdown headings/bullets where useful.`,
    `- Cite important claims with [1], [2] style markers matching the numbered search results list.`,
    `- Do NOT invent facts, numbers, or URLs. If the data is insufficient, say so honestly.`,
    `- End with a "উৎস / Sources" or "Sources" section listing the 3-6 most relevant URLs as a markdown list (the numbers matching your citations).`,
    `- Output markdown only, no preamble like "Here is the answer".`,
    ``,
    `--- DATA FROM SEARCH ENGINES ---`,
    context,
  ].join('\n');
}

/** Stream the LLM answer; calls onDelta(textChunk) as tokens arrive. */
async function streamLlm({ llm, prompt, onDelta }) {
  const controller = new AbortController();
  const llmTimeout = process.env.VERCEL ? 45000 : 60000;
  const timer = setTimeout(() => controller.abort(), llmTimeout);
  try {
    const res = await fetch(`${llm.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${llm.key}`,
        'Content-Type': 'application/json',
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
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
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
    if (!full) throw new Error('LLM returned empty response');
    return full;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fallback (no API key): extractive answer assembled from AI-mode answers,
 * snippets and page content. Works offline; quality is basic but honest.
 */
export function fallbackAnswer({ query, results, pages, aiAnswers, lang }, { llmError } = {}) {
  const bn = lang === 'bn';
  const parts = [];

  parts.push(bn ? '## সংক্ষিপ্ত সারাংশ' : '## Quick summary');
  if (aiAnswers.length) {
    // Prefer the longest AI-mode answer, mention which engines provided one.
    const enginesWithAi = aiAnswers.map((a) => a.engine).join(', ');
    parts.push(aiAnswers[0].text);
    if (aiAnswers.length > 1) {
      parts.push(
        bn
          ? `\n_(${enginesWithAi} — সব সার্চ ইঞ্জিনের AI উত্তর মিলিয়ে দেখা হয়েছে; পূর্ণ বিশ্লেষণ LLM key যুক্ত করলে পাওয়া যাবে।)_`
          : `\n_(AI answers from ${enginesWithAi} were combined; add an LLM key for a fully synthesized answer.)_`,
      );
    }
  } else if (results.length) {
    const lead = results
      .slice(0, 3)
      .map((r) => r.snippet || r.title)
      .filter(Boolean)
      .join(' ');
    parts.push(cleanText(lead, 900));
  } else {
    parts.push(bn ? 'কোনো সার্চ ইঞ্জিন থেকে ফলাফল পাওয়া যায়নি।' : 'No results could be retrieved from any search engine.');
  }

  parts.push(bn ? '\n## প্রধান তথ্য (সার্চ রেজাল্ট থেকে)' : '\n## Key findings (from search results)');
  const bullets = [];
  const seen = new Set();
  for (const r of results.slice(0, 6)) {
    const s = r.snippet || r.title;
    if (!s || seen.has(s.slice(0, 60))) continue;
    seen.add(s.slice(0, 60));
    bullets.push(`- ${s} ([${r.engines.join('+')}])`);
  }
  if (bullets.length) parts.push(bullets.join('\n'));
  else parts.push(bn ? '- কোনো বিশদ পাওয়া যায়নি।' : '- No details found.');

  if (pages.length) {
    parts.push(bn ? '\n## পৃষ্ঠা থেকে উদ্ধৃতি' : '\n## From the source pages');
    for (const p of pages.slice(0, 3)) {
      const excerpt = cleanText(p.text, 450);
      parts.push(`- **${p.title || p.url}** — ${excerpt}`);
    }
  }

  parts.push(bn ? '\n## উৎস' : '\n## Sources');
  for (const r of results.slice(0, 6)) {
    parts.push(`- [${r.title || r.url}](${r.url})`);
  }
  if (!results.length) parts.push('- —');

  if (llmError) {
    parts.push(
      bn
        ? `\n> ⚠️ AI মডেলে সমস্যা হয়েছে (${llmError.slice(0, 160)}) — তাই ফ্রি ব্যাকআপ সারাংশ দেখানো হচ্ছে।`
        : `\n> ⚠️ The AI model failed (${llmError.slice(0, 160)}) — showing the free backup summary instead.`,
    );
  } else {
    parts.push(
      bn
        ? '\n> ℹ️ এটি ফ্রি ব্যাকআপ সারাংশ। খুব সুন্দর ও বিশ্লেষণমূলক উত্তরের জন্য সার্ভারে একটি LLM API key যুক্ত করুন (README দেখুন)।'
        : '\n> ℹ️ This is the free backup summary. Add an LLM API key on the server for a fully synthesized answer (see README).',
    );
  }

  return parts.join('\n');
}

/**
 * Produce the final answer.
 * @param {object} data {query, results, pages, aiAnswers, lang}
 * @param {(delta: string) => void} onDelta streamed output
 * @returns {Promise<{mode: 'llm'|'fallback', provider?: string, text: string}>}
 */
export async function produceAnswer(data, onDelta = () => {}) {
  const llm = resolveLlm();
  if (llm) {
    try {
      const prompt = buildPrompt(data.query, data.lang, buildContext(data));
      const text = await streamLlm({ llm, prompt, onDelta });
      return { mode: 'llm', provider: llm.provider, model: llm.model, text };
    } catch (err) {
      // Fall back gracefully; surface the reason to the caller.
      const llmError = err?.message || String(err);
      return {
        mode: 'fallback',
        provider: llm.provider,
        llmError,
        text: fallbackAnswer(data, { llmError }),
      };
    }
  }
  return { mode: 'fallback', text: fallbackAnswer(data) };
}

export { buildPrompt, buildContext, detectLang };
