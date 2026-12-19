import { test } from 'node:test';
import assert from 'node:assert/strict';
import { healthHandler, answerHandler } from '../src/handler.js';

// No keys + free AI disabled → health must answer instantly with no network.
process.env.DISABLE_FREE_LLM = '1';
for (const k of ['AI_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY', 'GROQ_API_KEY', 'DEEPSEEK_API_KEY']) {
  delete process.env[k];
}

function mockRes() {
  return {
    headersSent: false,
    statusCode: null,
    body: null,
    writeHead(code) {
      this.statusCode = code;
      this.headersSent = true;
    },
    end(chunk) {
      if (chunk !== undefined) this.body = chunk;
      this.writableEnded = true;
    },
    on() {},
    write() {},
    writableEnded: false,
    destroyed: false,
  };
}

test('health without probe returns config and no probe field', async () => {
  const res = mockRes();
  await healthHandler({ url: '/api/health' }, res);
  assert.equal(res.statusCode, 200);
  const json = JSON.parse(res.body);
  assert.equal(json.ok, true);
  assert.equal(json.llm, null);
  assert.equal(json.probe, null);
});

test('health with probe=1 reports skipped when no AI configured', async () => {
  const res = mockRes();
  await healthHandler({ url: '/api/health?probe=1' }, res);
  const json = JSON.parse(res.body);
  assert.equal(json.ok, true);
  assert.deepEqual(json.probe, { ok: null, skipped: true });
});

test('answer rejects empty query with an SSE error event (no hang)', async () => {
  const res = mockRes();
  const chunks = [];
  res.write = (c) => chunks.push(c);
  await answerHandler(
    {
      url: '/api/answer',
      method: 'POST',
      body: {},
      readableEnded: false,
      destroyed: false,
      on() {},
    },
    res,
  );
  const text = chunks.join('');
  assert.match(text, /^event: start/m);
  assert.match(text, /^event: error/m);
  assert.match(text, /query is required/);
  assert.equal(res.writableEnded, true);
});
