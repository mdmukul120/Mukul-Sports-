// Test-only preload: stub globalThis.fetch so search engines and result pages
// return fixture HTML. Lets us run the server end-to-end inside the sandbox
// (where outbound internet is blocked). Usage:
//   node --import ./test/stub-fetch.mjs src/server.js
import {
  googleHtml, bingHtml, ddgHtml, braveHtml, mojeekHtml, pageHtml,
} from './fixtures.js';

const realFetch = globalThis.fetch.bind(globalThis);

function html(body) {
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/html' } });
}

// Optional LLM stub: emit a tiny OpenAI-style SSE stream when STUB_LLM=1.
function llmStream() {
  const chunks = [
    'data: {"choices":[{"delta":{"content":"## সংক্ষিপ্ত উত্তর\\n"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"বাংলাদেশের রাজধানী **ঢাকা** [1]।"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"\\n\\n## উৎস\\n- [উইকিপিডিয়া](https://bn.wikipedia.org/wiki/ঢাকা)"}}]}\n\n',
    'data: [DONE]\n\n',
  ];
  let i = 0;
  const stream = new ReadableStream({
    pull(controller) {
      if (i < chunks.length) controller.enqueue(new TextEncoder().encode(chunks[i++]));
      else controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input?.url || '';
  if (process.env.STUB_LLM === '1' && url.includes('/chat/completions')) {
    return llmStream();
  }
  if (url.includes('google.serper.dev')) {
    return new Response('{}', { status: 200 });
  }
  if (url.includes('google.com/search')) return html(googleHtml);
  if (url.includes('bing.com/search')) return html(bingHtml);
  if (url.includes('html.duckduckgo.com')) return html(ddgHtml);
  if (url.includes('search.brave.com')) return html(braveHtml);
  if (url.includes('mojeek.com')) return html(mojeekHtml);
  if (url.startsWith('http://') || url.startsWith('https://')) {
    // Result pages → generic article page.
    return html(pageHtml);
  }
  return realFetch(input, init);
};

console.log('[stub-fetch] search engines are stubbed with fixtures');
