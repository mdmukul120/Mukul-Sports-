// Mukul AI Search — Express server with SSE progress streaming.
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { searchAll } from './search.js';
import { produceAnswer, resolveLlm } from './answer.js';
import { detectLang } from './util.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, llm: resolveLlm() ? resolveLlm().provider : null });
});

function sse(res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  const send = (event, data) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };
  return send;
}

app.post('/api/answer', async (req, res) => {
  const query = String(req.body?.query || '').trim().slice(0, 500);
  if (!query) {
    return res.status(400).json({ error: 'query is required' });
  }

  const send = sse(res);
  const started = Date.now();
  let closed = false;
  // Detect premature client disconnect (NOT mere request completion —
  // req.on('close') fires as soon as the body has been read).
  res.on('close', () => {
    if (!res.writableEnded) closed = true;
  });

  try {
    send('start', { query, lang: detectLang(query), startedAt: started });

    // 1) Search across all engines (progress streamed per engine).
    const data = await searchAll(query, {
      onEngine: (info) => {
        if (!closed) send('engine', info);
      },
    });

    if (!closed) {
      send('searched', {
        results: data.results.slice(0, 12).map((r) => ({
          title: r.title,
          url: r.url,
          snippet: r.snippet,
          engines: r.engines,
          score: Math.round(r.score * 100) / 100,
        })),
        aiAnswers: data.aiAnswers.map((a) => ({ engine: a.engine, preview: a.text.slice(0, 300) })),
        pagesFetched: data.pages.length,
        engines: data.engines,
        searchMs: Date.now() - started,
      });

      // Sources list is shown immediately, before the answer streams in.
      send(
        'sources',
        data.results.slice(0, 8).map((r, i) => ({
          n: i + 1,
          title: r.title || r.url,
          url: r.url,
          engines: r.engines,
        })),
      );
    }

    // 2) Synthesize the answer (streamed token-by-token when LLM is configured).
    let answerText = '';
    const result = await produceAnswer(data, (delta) => {
      if (!closed) {
        answerText += delta;
        send('delta', { text: delta });
      }
    });

    // If the LLM path returned without streaming (fallback), send it as one delta.
    // A mid-stream LLM failure may have emitted partial tokens — reset the buffer
    // so the fallback text replaces them instead of appending.
    if (!closed && result.text && result.text !== answerText) {
      send('delta', { text: result.text, reset: true });
    }

    if (!closed) {
      send('done', {
        mode: result.mode,
        provider: result.provider || null,
        model: result.model || null,
        llmError: result.llmError || null,
        lang: data.lang,
        engines: data.engines,
        totalMs: Date.now() - started,
      });
    }
  } catch (err) {
    if (!closed) {
      send('error', { message: err?.message || 'Something went wrong' });
      res.end();
    }
    return;
  }
  if (!closed) res.end();
});

app.listen(PORT, '0.0.0.0', () => {
  const llm = resolveLlm();
  console.log(`Mukul AI Search running on http://0.0.0.0:${PORT}`);
  console.log(`LLM: ${llm ? `${llm.provider} (${llm.model})` : 'not configured — free fallback mode'}`);
  console.log(`Google: ${process.env.SERPER_API_KEY ? 'Serper API' : 'scrape mode'}`);
});
