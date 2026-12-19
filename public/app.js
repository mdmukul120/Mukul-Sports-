// Mukul AI Search — frontend (chat UI + SSE client)
'use strict';

const ENGINES = ['google', 'bing'];
const ENGINE_LABELS = {
  google: 'Google',
  bing: 'Bing',
};

const chat = document.getElementById('chat');
const composer = document.getElementById('composer');
const input = document.getElementById('input');
const sendBtn = document.getElementById('sendBtn');

let busy = false;

/* ---------------- tiny markdown renderer ---------------- */
function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function inlineMd(s) {
  return s
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
}

function renderMarkdown(md) {
  const lines = escapeHtml(md).split('\n');
  const out = [];
  let list = null; // 'ul' | 'ol'
  let inCode = false;
  let codeBuf = [];
  let leadDone = false; // first paragraph = headline answer (AI-overview style)

  const closeList = () => {
    if (list) {
      out.push(list === 'ul' ? '</ul>' : '</ol>');
      list = null;
    }
  };

  for (const raw of lines) {
    const line = raw;

    if (/^```/.test(line.trim())) {
      if (inCode) {
        out.push(`<pre><code>${codeBuf.join('\n')}</code></pre>`);
        codeBuf = [];
        inCode = false;
      } else {
        closeList();
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      continue;
    }

    const h = line.match(/^(#{2,4})\s+(.*)$/);
    if (h) {
      closeList();
      const lvl = h[1].length;
      out.push(`<h${lvl}>${inlineMd(h[2])}</h${lvl}>`);
      continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      closeList();
      out.push('<hr/>');
      continue;
    }
    const q = line.match(/^&gt;\s?(.*)$/);
    if (q) {
      closeList();
      out.push(`<blockquote>${inlineMd(q[1])}</blockquote>`);
      continue;
    }
    const ul = line.match(/^\s*[-*]\s+(.*)$/);
    if (ul) {
      if (list !== 'ul') {
        closeList();
        out.push('<ul>');
        list = 'ul';
      }
      out.push(`<li>${inlineMd(ul[1])}</li>`);
      continue;
    }
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (ol) {
      if (list !== 'ol') {
        closeList();
        out.push('<ol>');
        list = 'ol';
      }
      out.push(`<li>${inlineMd(ol[1])}</li>`);
      continue;
    }
    if (line.trim() === '') {
      closeList();
      continue;
    }
    closeList();
    if (!leadDone) {
      leadDone = true;
      out.push(`<p class="lead">${inlineMd(line)}</p>`);
    } else {
      out.push(`<p>${inlineMd(line)}</p>`);
    }
  }
  if (inCode) out.push(`<pre><code>${codeBuf.join('\n')}</code></pre>`);
  closeList();
  return out.join('');
}

/* ---------------- UI helpers ---------------- */
function scrollDown() {
  chat.scrollTop = chat.scrollHeight;
}

function hideWelcome() {
  const w = document.getElementById('welcome');
  if (w) w.remove();
}

function addUserMessage(text) {
  const div = document.createElement('div');
  div.className = 'msg msg-user';
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = text;
  div.appendChild(bubble);
  chat.appendChild(div);
  scrollDown();
}

function createAiMessage() {
  const div = document.createElement('div');
  div.className = 'msg msg-ai';
  div.innerHTML = `
    <div class="who"><span class="dot"></span><span>Mukul AI</span></div>
    <div class="engines"></div>
    <div class="ai-badge">🤖 সার্চ ইঞ্জিনগুলোর AI-mode উত্তর পাওয়া গেছে: <b></b></div>
    <div class="status">সার্চ ইঞ্জিনে খোঁজা হচ্ছে…</div>
    <div class="sources" hidden><h4>উৎস (Sources)</h4><ol class="src-list"></ol></div>
    <div class="answer"></div>
    <div class="meta-line" hidden></div>
  `;
  chat.appendChild(div);
  scrollDown();
  return div;
}

function initEngineChips(container) {
  const wrap = container.querySelector('.engines');
  wrap.innerHTML = '';
  const map = {};
  for (const e of ENGINES) {
    const span = document.createElement('span');
    span.className = 'eng searching';
    span.innerHTML = `<span class="pip"></span>${ENGINE_LABELS[e]}`;
    wrap.appendChild(span);
    map[e] = span;
  }
  return map;
}

function updateEngineChip(chip, info) {
  if (!chip) return;
  chip.classList.remove('searching');
  if (info.ok) {
    chip.classList.add('ok');
    chip.title = `${info.count} results · ${info.ms}ms`;
    if (info.count > 0) chip.innerHTML = `<span class="pip"></span>${ENGINE_LABELS[info.engine] || info.engine} ${info.count}`;
    else {
      chip.classList.add('fail');
      chip.innerHTML = `<span class="pip"></span>${ENGINE_LABELS[info.engine] || info.engine} —`;
    }
  } else {
    chip.classList.add('fail');
    chip.title = info.error || 'failed';
    chip.innerHTML = `<span class="pip"></span>${ENGINE_LABELS[info.engine] || info.engine} ✕`;
  }
}

/* ---------------- SSE client ---------------- */
async function streamAnswer(query) {
  const controller = new AbortController();
  const overallTimer = setTimeout(() => controller.abort(), 120000);
  let res;
  try {
    res = await fetch('/api/answer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(overallTimer);
    throw new Error(
      err.name === 'AbortError'
        ? 'সার্ভার সাড়া দিচ্ছে না (২ মিনিট শেষ) — /api/health চেক করুন'
        : 'সার্ভারে সংযোগ করা যায়নি — কিছুক্ষণ পর আবার চেষ্টা করুন',
    );
  }

  // Non-SSE error response (e.g. 400/500 JSON) — surface its message.
  if (!res.ok) {
    clearTimeout(overallTimer);
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || err.message || `সার্ভার ত্রুটি (HTTP ${res.status})`);
  }

  const msg = createAiMessage();
  const chips = initEngineChips(msg);
  const statusEl = msg.querySelector('.status');
  const answerEl = msg.querySelector('.answer');
  const sourcesEl = msg.querySelector('.sources');
  const srcList = msg.querySelector('.src-list');
  const aiBadge = msg.querySelector('.ai-badge');
  const metaLine = msg.querySelector('.meta-line');

  let answerText = '';
  let engineCount = 0;
  let sourcesShown = false;
  let finished = false;
  let lastEventAt = Date.now();
  let watchdogWarned = false;
  const cursor = document.createElement('span');
  cursor.className = 'cursor';

  // If the server goes silent for 30s, tell the user instead of spinning forever.
  const watchdog = setInterval(() => {
    if (finished) return;
    if (Date.now() - lastEventAt > 30000 && !watchdogWarned) {
      watchdogWarned = true;
      statusEl.innerHTML =
        '<div class="error-box">⏳ সার্ভার থেকে ৩০ সেকেন্ড ধরে কোনো তথ্য আসছে না। ' +
        'সম্ভবত সার্ভার সমস্যা হয়েছে — <a href="/api/health" target="_blank" rel="noopener" style="color:var(--accent)">/api/health</a> খুলে দেখুন, তারপর আবার চেষ্টা করুন।</div>';
    }
  }, 5000);

  const paint = () => {
    answerEl.innerHTML = renderMarkdown(answerText);
    if (!finished) answerEl.appendChild(cursor);
    scrollDown();
  };

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let event = 'message';
  let dataStr = '';

  const handlePayload = (payload) => {
    lastEventAt = Date.now();
    switch (event) {
      case 'engine': {
        engineCount += 1;
        updateEngineChip(chips[payload.engine], payload);
        statusEl.innerHTML = `<b>${engineCount}/${ENGINES.length}</b> ইঞ্জিনে সার্চ শেষ — বিশ্লেষণ চলছে…`;
        break;
      }
      case 'searched': {
        statusEl.innerHTML = `সারাংশ তৈরি হচ্ছে… (${payload.results.length}টি ফলাফল, ${payload.pagesFetched}টি পৃষ্ঠা পড়া হয়েছে)`;
        if (payload.aiAnswers && payload.aiAnswers.length) {
          const names = payload.aiAnswers.map((a) => ENGINE_LABELS[a.engine] || a.engine).join(', ');
          aiBadge.querySelector('b').textContent = names;
          aiBadge.classList.add('show');
        }
        break;
      }
      case 'sources': {
        if (!payload.length) break;
        sourcesShown = true;
        for (const s of payload) {
          const li = document.createElement('li');
          const a = document.createElement('a');
          a.href = s.url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          const eng = (s.engines || []).map((e) => ENGINE_LABELS[e] || e).join(' · ');
          a.innerHTML = `<span class="n">${s.n}</span><span class="t"></span><span class="eng-tag">${escapeHtml(eng)}</span>`;
          a.querySelector('.t').textContent = s.title;
          li.appendChild(a);
          srcList.appendChild(li);
        }
        sourcesEl.hidden = false;
        break;
      }
      case 'delta': {
        if (payload.reset) answerText = '';
        answerText += payload.text;
        statusEl.textContent = '';
        paint();
        break;
      }
      case 'done': {
        finished = true;
        answerEl.innerHTML = renderMarkdown(answerText);
        statusEl.textContent = '';
        const mins = Math.round((payload.totalMs || 0) / 100) / 10;
        const modeTxt =
          payload.mode === 'llm'
            ? `AI উত্তর${payload.free ? ' (ফ্রি)' : ''}: ${payload.model || payload.provider}`
            : `<span class="warn">সার্চ তথ্য থেকে সারাংশ${payload.llmError ? ' (AI ব্যর্থ)' : ''}</span>`;
        metaLine.innerHTML = `${mins}s · ${modeTxt} · ইঞ্জিন: ${payload.engines.filter((e) => e.ok).length}/${payload.engines.length} সফল`;
        metaLine.hidden = false;
        if (payload.mode !== 'llm' && !sourcesShown) sourcesEl.hidden = true;
        scrollDown();
        break;
      }
      case 'error': {
        finished = true;
        statusEl.innerHTML = `<div class="error-box">❌ ${escapeHtml(payload.message)}</div>`;
        break;
      }
      default:
        break;
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const chunks = buffer.split('\n\n');
      buffer = chunks.pop() || '';
      for (const chunk of chunks) {
        event = 'message';
        dataStr = '';
        for (const line of chunk.split('\n')) {
          if (line.startsWith('event: ')) event = line.slice(7).trim();
          else if (line.startsWith('data: ')) dataStr += line.slice(6);
        }
        if (!dataStr) continue;
        try {
          handlePayload(JSON.parse(dataStr));
        } catch {
          /* skip malformed */
        }
      }
    }
  } catch (err) {
    if (err && (err.name === 'AbortError' || /abort/i.test(err.message || ''))) {
      statusEl.innerHTML =
        '<div class="error-box">⏳ সার্ভার দীর্ঘ সময় ধরে সাড়া দিচ্ছে না (২ মিনিট শেষ)। কিছুক্ষণ পর আবার চেষ্টা করুন।</div>';
      return msg;
    }
    throw err;
  } finally {
    clearTimeout(overallTimer);
    clearInterval(watchdog);
    finished = true;
  }

  if (answerEl.querySelector('.cursor')) answerEl.querySelector('.cursor').remove();
  if (!answerText) {
    statusEl.innerHTML =
      '<div class="error-box">❌ কোনো উত্তর আসেনি। আবার চেষ্টা করুন। ' +
      '(সমস্যা থাকলে <a href="/api/health" target="_blank" rel="noopener" style="color:var(--accent)">/api/health</a> খুলে দেখুন)</div>';
  }
  return msg;
}

/* ---------------- events ---------------- */
async function submit(query) {
  if (busy) return;
  query = query.trim();
  if (!query) return;

  busy = true;
  sendBtn.disabled = true;
  hideWelcome();
  addUserMessage(query);
  input.value = '';
  autoGrow();

  try {
    await streamAnswer(query);
  } catch (err) {
    const msg = createAiMessage();
    msg.querySelector('.status').innerHTML = `<div class="error-box">❌ ${escapeHtml(err.message || 'সার্ভারে সমস্যা হয়েছে')}</div>`;
  } finally {
    busy = false;
    sendBtn.disabled = false;
    input.focus();
  }
}

function autoGrow() {
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 140) + 'px';
}

composer.addEventListener('submit', (e) => {
  e.preventDefault();
  submit(input.value);
});

input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    submit(input.value);
  }
});
input.addEventListener('input', autoGrow);

document.querySelectorAll('.suggestions .chip').forEach((chip) => {
  chip.addEventListener('click', () => submit(chip.textContent));
});

/* health check (with live AI probe) → mode badge */
fetch('/api/health?probe=1')
  .then((r) => r.json())
  .then((h) => {
    const badge = document.getElementById('modeBadge');
    const note = document.getElementById('llmNote');
    if (h.probe && h.probe.ok === false) {
      badge.textContent = 'AI: সমস্যা';
      badge.classList.add('free');
      note.textContent = `AI সার্ভার সাড়া দিচ্ছে না (${h.probe.error || 'unknown'}) — সার্চ সারাংশ দেখাবে`;
    } else if (h.llm && h.free) {
      badge.textContent = 'AI: ফ্রি AI চালু ✓';
      badge.classList.add('llm');
      note.textContent = 'কোনো key ছাড়াই AI উত্তর তৈরি হচ্ছে';
    } else if (h.llm) {
      badge.textContent = 'AI: ON (' + h.llm + ')';
      badge.classList.add('llm');
      note.textContent = 'AI মডেল চালু আছে';
    } else {
      badge.textContent = 'AI: নেই';
      badge.classList.add('free');
      note.textContent = 'AI উত্তর বন্ধ — শুধু সার্চ সারাংশ';
    }
  })
  .catch(() => {});

input.focus();
