// Framework-agnostic request handlers (plain Node req/res) so the same logic
// runs both in the local Express server (src/server.js) and as Vercel
// serverless functions (api/*.js). Must stay Express-free.
//
// Design notes for serverless robustness:
// - SSE headers + a `start` event are sent IMMEDIATELY, so the client always
//   gets feedback even if body parsing or the search pipeline fails later.
// - Body reading has a hard timeout and handles pre-parsed bodies (Vercel may
//   populate req.body, a string, or leave the stream already consumed).
// - A keepalive comment is written every 8s so proxies don't stall the stream.
// - Every failure path emits `event: error` — never a silent hang.
import { searchAll } from './search.js';
import { produceAnswer, resolveLlm, resolveFreeLlm } from './answer.js';
import { detectLang } from './util.js';

const BODY_TIMEOUT = 8000;
const PING_INTERVAL = 8000;

function safeJson(str) {
  try {
    return JSON.parse(str);
  } catch {
    return null;
  }
}

/** Read JSON body: pre-parsed req.body (Express/Vercel), raw string, or stream. */
function readBody(req) {
  // Already parsed by the framework/platform.
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return Promise.resolve(req.body);
  }
  if (typeof req.body === 'string' && req.body.length) {
    return Promise.resolve(safeJson(req.body) || {});
  }
  // Stream already consumed without a parsed body — don't wait forever.
  if (req.readableEnded || req.destroyed) return Promise.resolve({});

  return new Promise((resolve) => {
    let data = '';
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };
    const timer = setTimeout(() => finish({}), BODY_TIMEOUT);
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1_000_000) finish({});
    });
    req.on('end', () => {
      if (!data) return finish({});
      finish(safeJson(data) || {});
    });
    req.on('error', () => finish({}));
    req.on('aborted', () => finish({}));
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
    if (res.writableEnded || res.destroyed) return;
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };
}

/** Live probe of the active AI endpoint (cached 60s). */
let probeCache = { at: 0, value: null };

async function runProbe() {
  const now = Date.now();
  if (probeCache.value && now - probeCache.at < 60_000) return probeCache.value;

  const keyed = resolveLlm();
  const active = keyed || resolveFreeLlm();
  let value;
  if (!active) {
    value = { ok: null, skipped: true };
  } else {
    const t0 = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const url = active.chatUrl || `${active.baseUrl}/chat/completions`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(active.key ? { Authorization: `Bearer ${active.key}` } : {}),
        },
        body: JSON.stringify({
          model: active.model,
          stream: false,
          max_tokens: 5,
          messages: [{ role: 'user', content: 'Reply with just: ok' }],
        }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json().catch(() => null);
      const text = json?.choices?.[0]?.message?.content || '';
      value = { ok: !!text.trim(), ms: Date.now() - t0, provider: active.provider };
    } catch (err) {
      value = {
        ok: false,
        ms: Date.now() - t0,
        provider: active.provider,
        error: (err?.message || String(err)).slice(0, 140),
      };
    } finally {
      clearTimeout(timer);
    }
  }
  probeCache = { at: now, value };
  return value;
}

/**
 * GET /api/health — config status. Add ?probe=1 to run a live 4s check of
 * the active AI endpoint (used by the UI badge).
 */
export async function healthHandler(req, res) {
  try {
    const keyed = resolveLlm();
    const active = keyed || resolveFreeLlm();
    const wantProbe = String(req?.url || '').includes('probe=1');
    const probe = wantProbe ? await runProbe() : null;
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        ok: true,
        llm: active ? active.provider : null,
        free: !keyed && !!active,
        model: active ? active.model : null,
        probe,
      }),
    );
  } catch (err) {
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: err?.message || 'health check failed' }));
    }
  }
}

/** POST /api/answer — SSE stream of search progress + answer. */
export async function answerHandler(req, res) {
  // 1) Open the stream FIRST so the client immediately sees progress.
  const send = sseSend(res);
  const started = Date.now();
  let closed = false;
  let finished = false;
  res.on('close', () => {
    if (!res.writableEnded) closed = true;
  });

  const ping = setInterval(() => {
    if (!closed && !res.writableEnded && !res.destroyed) res.write(': ping\n\n');
  }, PING_INTERVAL);

  const done = () => {
    if (finished) return;
    finished = true;
    clearInterval(ping);
    if (!closed && !res.writableEnded) res.end();
  };

  try {
    send('start', { startedAt: started });

    // 2) Read the query (bounded — cannot hang).
    const body = await readBody(req);
    const query = String(body?.query || '').trim().slice(0, 500);
    if (!query) {
      send('error', { message: 'query is required' });
      return done();
    }
    send('ready', { query, lang: detectLang(query) });

    // 3) Search across all engines (progress streamed per engine).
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

    // 4) Synthesize the answer (streamed token-by-token when LLM is configured).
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
        free: !!result.free,
        llmError: result.llmError || null,
        lang: data.lang,
        engines: data.engines,
        totalMs: Date.now() - started,
      });
    }
  } catch (err) {
    if (!closed) {
      send('error', { message: err?.message || 'Something went wrong' });
    }
  } finally {
    done();
  }
}
