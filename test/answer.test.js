import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fallbackAnswer, produceAnswer, resolveLlm, buildPrompt } from '../src/answer.js';

// Ensure no LLM keys leak into tests from the environment.
for (const k of [
  'AI_API_KEY', 'AI_BASE_URL', 'AI_MODEL',
  'OPENAI_API_KEY', 'GEMINI_API_KEY', 'GROQ_API_KEY', 'DEEPSEEK_API_KEY',
  'SERPER_API_KEY',
]) {
  delete process.env[k];
}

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
