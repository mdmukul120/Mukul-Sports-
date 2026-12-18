// Framework-agnostic request handlers (plain Node req/res) so the same logic
// runs both in the local Express server (src/server.js) and as Vercel
// serverless functions (api/*.js). Must stay Express-free.
import { searchAll } from './search.js';
import { produceAnswer, resolveLlm } from './answer.js';
import { detectLang } from './util.js';

/** Read JSON body: works with pre-parsed req.body (Express/Vercel) or raw stream. */
function readBody(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  return new Promise((resolve, reject) => {
    let data = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 1_000_000) {
        reject(new Error('request body too large'));
        req.destroy?.();
        return;
      }
      data += chunk;
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        reject(new Error('invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function sseSend(res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  return (event, data) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };
}

/** GET /api/health */
export function healthHandler(_req, res) {
  const llm = resolveLlm();
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ ok: true, llm: llm ? llm.provider : null }));
}

/** POST /api/answer — SSE stream of search progress + answer. */
export async function answerHandler(req, res) {
  let body;
  try {
    body = await readBody(req);
  } catch (err) {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: err.message }));
    return;
  }

  const query = String(body?.query || '').trim().slice(0, 500);
  if (!query) {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'query is required' }));
    return;
  }

  const send = sseSend(res);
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
}
