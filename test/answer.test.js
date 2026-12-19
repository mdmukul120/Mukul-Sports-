import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fallbackAnswer, produceAnswer, resolveLlm, resolveFreeLlm, buildPrompt } from '../src/answer.js';

// Ensure no LLM keys leak into tests from the environment, and disable the
// keyless free-AI attempt so tests never touch the network.
for (const k of [
  'AI_API_KEY', 'AI_BASE_URL', 'AI_MODEL',
  'OPENAI_API_KEY', 'GEMINI_API_KEY', 'GROQ_API_KEY', 'DEEPSEEK_API_KEY',
  'SERPER_API_KEY',
]) {
  delete process.env[k];
}
process.env.DISABLE_FREE_LLM = '1';

const sampleData = {
  query: 'বাংলাদেশের রাজধানী কোথা?',
  lang: 'bn',
  results: [
    {
      title: 'ঢাকা - উইকিপিডিয়া',
      url: 'https://bn.wikipedia.org/wiki/ঢাকা',
      snippet: 'ঢাকা বাংলাদেশের রাজধানী এবং বৃহত্তম শহর।',
      engines: ['google', 'bing'],
      score: 5,
    },
    {
      title: 'Dhaka Travel Guide',
      url: 'https://example.com/dhaka',
      snippet: 'Dhaka is the capital city of Bangladesh.',
      engines: ['duckduckgo'],
      score: 3,
    },
  ],
  pages: [
    { url: 'https://bn.wikipedia.org/wiki/ঢাকা', title: 'ঢাকা', text: 'ঢাকা বাংলাদেশের রাজধানী। '.repeat(10) },
  ],
  aiAnswers: [
    { engine: 'google', text: 'AI উত্তর: বাংলাদেশের রাজধানী ঢাকা।' },
    { engine: 'bing', text: 'AI answer: Dhaka is the capital of Bangladesh.' },
  ],
};

test('resolveLlm returns null when no keys are configured', () => {
  assert.equal(resolveLlm(), null);
});

test('resolveFreeLlm is disabled by env and defaults to pollinations', () => {
  assert.equal(resolveFreeLlm(), null); // DISABLE_FREE_LLM=1 set above
  delete process.env.DISABLE_FREE_LLM;
  try {
    const free = resolveFreeLlm();
    assert.equal(free.provider, 'pollinations');
    assert.equal(free.free, true);
    assert.ok(free.chatUrl.includes('pollinations.ai'));
  } finally {
    process.env.DISABLE_FREE_LLM = '1';
  }
});

test('fallback answer is AI-overview shaped: flowing lead, no engine tags', () => {
  const out = fallbackAnswer(sampleData);
  assert.ok(out.includes('## সংক্ষিপ্ত সারাংশ'));
  assert.ok(!out.includes('([google])'), 'should not show raw engine tags');
  assert.ok(!out.includes('([duckduckgo])'));
  assert.ok(out.includes('## মূল তথ্য'));
});

test('fallbackAnswer writes Bengali structure for Bengali queries', () => {
  const out = fallbackAnswer(sampleData);
  assert.ok(out.includes('সংক্ষিপ্ত সারাংশ'));
  assert.ok(out.includes('উৎস'));
  assert.ok(out.includes('https://bn.wikipedia.org/wiki/ঢাকা'));
  assert.ok(out.includes('AI উত্তর: বাংলাদেশের রাজধানী ঢাকা'));
});

test('fallbackAnswer writes English structure for English queries', () => {
  const out = fallbackAnswer({ ...sampleData, lang: 'en', query: 'What is the capital of Bangladesh?' });
  assert.ok(out.includes('Quick summary'));
  assert.ok(out.includes('Sources'));
  assert.ok(!out.includes('সংক্ষিপ্ত সারাংশ'));
});

test('fallbackAnswer with llmError shows the failure note', () => {
  const out = fallbackAnswer(sampleData, { llmError: 'HTTP 401 from model' });
  assert.ok(out.includes('HTTP 401 from model'));
});

test('produceAnswer uses fallback mode without any key', async () => {
  const chunks = [];
  const res = await produceAnswer(sampleData, (d) => chunks.push(d));
  assert.equal(res.mode, 'fallback');
  assert.ok(res.text.includes('সংক্ষিপ্ত সারাংশ'));
  // Fallback text is delivered via a single delta from the server; produceAnswer
  // itself does not stream it.
  assert.equal(chunks.length, 0);
});

test('buildPrompt pins the answer language and forbids invention', () => {
  const p = buildPrompt('প্রশ্ন', 'bn', 'context-here');
  assert.ok(p.includes('Bengali (বাংলা)'));
  assert.ok(p.includes('ONLY'));
  assert.ok(p.includes('Do NOT invent'));
  assert.ok(p.includes('context-here'));
});

test('buildPrompt enforces the Google AI Overview answer format', () => {
  const p = buildPrompt('q', 'en', 'ctx');
  assert.ok(p.includes('AI overview'), 'style reference');
  assert.ok(p.includes('direct-answer paragraph'), 'headline paragraph first');
  assert.ok(p.includes('bold label'), 'labeled bullets');
  assert.ok(p.includes('follow-up question'), 'closing follow-up question');
  assert.ok(p.includes('inline markdown links'), 'inline source links');
});
