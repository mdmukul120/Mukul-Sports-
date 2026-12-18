# Mukul AI — Multi Search-Engine AI Answer

ইউজার প্রশ্ন করলে এটি **একসাথে ৫টি সার্চ ইঞ্জিনে** (Google, Bing, DuckDuckGo, Brave, Mojeek) সার্চ করে — প্রতিটি ইঞ্জিনের **AI-mode / featured উত্তর**, সার্চ স্নিপেট এবং প্রথম কয়েকটি ওয়েবপেজের পূর্ণ বিষয়বস্তু বিশ্লেষণ করে — তারপর সুন্দর করে একটি কাঠামোবদ্ধ উত্তর দেয়। প্রশ্ন বাংলায় হলে উত্তর বাংলায়, ইংরেজিতে হলে ইংরেজিতে।

## কীভাবে কাজ করে

```
প্রশ্ন
  │
  ├─► Google ─┐
  ├─► Bing ───┤   সব ইঞ্জিন প্যারালালে সার্চ
  ├─► DuckDuckGo ┤  (প্রতিটির AI-answer ব্লক আলাদা করে তোলা)
  ├─► Brave ──┤
  └─► Mojeek ─┘
        │
        ▼
  ফলাফল মার্জ + ডিউপ্লিকেট দূর (একই পাতা অনেক ইঞ্জিনে পেলেও একবার)
        │
        ▼
  সেরা ৬টি পাতার কনটেন্ট পড়া হয় (extraction)
        │
        ▼
  LLM দিয়ে বিশ্লেষণ + সোর্স-সহ সুন্দর উত্তর (স্ট্রিমিং)
  (LLM key না থাকলে → ফ্রি ব্যাকআপ সারাংশ)
```

## ফিচার

- **৫টি সার্চ ইঞ্জিন একসাথে** — একটি ডাউন হলেও বাকিগুলো থেকে উত্তর আসবে
- **AI-mode বিশ্লেষণ** — Google AI-overview, Bing answer, DuckDuckGo instant answer ইত্যাদি ব্লক সংগ্রহ করে উত্তরে অন্তর্ভুক্ত
- **সোর্স-সহ উত্তর** — প্রতিটি দাবির সাথে `[1] [2]` রেফারেন্স ও শেষে সোর্স তালিকা
- **লাইভ স্ট্রিমিং** — ইঞ্জিন-ইঞ্জিন স্ট্যাটাস চিপ ও উত্তর টোকেন-টোকে আসে
- **ভাষা অটো-ডিটেক্ট** — বাংলা প্রশ্নে বাংলা উত্তর, ইংরেজিতে ইংরেজি
- **বিনা key-তেও চলে** — LLM key না থাকলে সব ইঞ্জিনের AI-উত্তর ও স্নিপেট মিলিয়ে ফ্রি সারাংশ দেয়

## লাইভ (Vercel)

- **Production:** https://mukul-ai-mdmukul120s-projects.vercel.app
- প্রজেক্ট: Vercel → `mdmukul120's projects` → **mukul-ai** (GitHub রিপোর্ট `mdmukul120/Mukul-Sports-` এর `main` ব্রান্চ থেকে ডিপ্লয় হয়)

## দ্রুত শুরু

```bash
npm install
npm start          # http://localhost:3000
npm test           # পার্সার/ইউটিলিটি টেস্ট (২৪টি)
```

## AI উত্তরের জন্য LLM key (ঐচ্ছিক, তবে সুপারিশকৃত)

`.env` ফাইল বানিয়ে যেকোনো **একটি** key সেট করুন (`.env.example` দেখুন):

| প্রোভাইডার | ভেরিয়েবল | নোট |
|---|---|---|
| যেকোনো OpenAI-compatible | `AI_API_KEY` + ঐচ্ছিক `AI_BASE_URL`, `AI_MODEL` | OpenRouter, local Ollama ইত্যাদি |
| OpenAI | `OPENAI_API_KEY` | ডিফল্ট মডেল `gpt-4o-mini` |
| Google Gemini | `GEMINI_API_KEY` | ডিফল্ট `gemini-2.0-flash` |
| Groq | `GROQ_API_KEY` | ডিফল্ট `llama-3.3-70b-versatile` |
| DeepSeek | `DEEPSEEK_API_KEY` | ডিফল্ট `deepseek-chat` |

key ছাড়া সার্ভার "ফ্রি মোডে" চলবে — UI-তে সেটা ব্যাজ দিয়ে দেখাবে।

## Google ফলাফল আরও নির্ভরযোগ্য করা (ঐচ্ছিক)

বিনা key-তে Google scrape করা হয়, যা কখনো CAPTCHA দেখাতে পারে (সেক্ষেত্রে অন্য ৪টি ইঞ্জিন থেকেই উত্তর আসবে)। পুরোপুরি নির্ভরযোগ্য Google চাইলে [Serper](https://serper.dev)-এর key দিন:

```bash
SERPER_API_KEY=...
```

## API

`POST /api/answer` — body: `{"query": "..."}` — উত্তর `text/event-stream` (SSE):

| ইভেন্ট | কী আসে |
|---|---|
| `start` | প্রশ্ন ও শনাক্ত ভাষা |
| `engine` | প্রতিটি ইঞ্জিনের ফল (ok/count/ms/error) — লাইভ চিপ আপডেটের জন্য |
| `searched` | সব ফলাফল + পাওয়া AI-উত্তরগুলোর প্রিভিউ |
| `sources` | নম্বরযুক্ত সোর্স তালিকা |
| `delta` | উত্তরের টেক্সট খণ্ড (স্ট্রিমিং; `reset:true` মানে আগেরটা বাতিল) |
| `done` | মোড (llm/fallback), মডেল, মোট সময় |
| `error` | সার্ভার ত্রুটি |

`GET /api/health` — সার্ভার ও LLM কনফিগের অবস্থা।

## ডিপ্লয়

**Vercel (সহজ পদ্ধতি):** এই রিপোর্ট GitHub-এ যুক্ত থাকলে Vercel প্রজেক্ট `mukul-ai` নিজে থেকেই ডিপ্লয় করে — `vercel.json` ও `api/` ফাংশনগুলো সব কনফিগ সেট করে দেয় (static: `public/`, functions: `api/answer.js`, `api/health.js`, maxDuration 60s)।

**যেকোনো Node 18+ হোস্টে (VPS, Railway, Render ইত্যাদি):**

```bash
npm ci --omit=dev
PORT=3000 npm start
```

Env variable হিসেবে LLM key ও `SERPER_API_KEY` সেট করুন (Vercel: Project → Settings → Environment Variables)।

## সীমাবদ্ধতা

- সার্চ ইঞ্জিনগুলোর HTML মার্কআপ সময়ের সাথে বদলায় — পার্সার একাধিক সিলেক্টর ও generic ফলব্যাক দিয়ে সুরক্ষিত, তবু সমস্যা হলে সংশোধন করতে হতে পারে
- Google বিনা key-তে কখনো CAPTCHA দেখাতে পারে; তখও বাকি ইঞ্জিনগুলো কাজ করে
- ওয়েবসাইটগুলোর robots/scraping নীতি মেনে চলা উচিত — সার্ভার-সাইডে সংখ্যালঘু অনুরোধে ফেচ করা হয়

## প্রজেক্ট কাঠামো

```
src/
  server.js        Express + SSE endpoint
  search.js        সব ইঞ্জিন প্যারালাল চালানো, মার্জ-ডিউপ, র‍্যাঙ্কিং
  answer.js        LLM স্ট্রিমিং + ফ্রি ব্যাকআপ সারাংশ
  extract.js       ওয়েবপেজ থেকে পড়ার মতো টেক্সট বের করা
  util.js          URL canonicalize, ভাষা ডিটেক্ট, রিডিরেক্ট ডিকোড
  engines/         google, bing, duckduckgo, brave, mojeek অ্যাডাপ্টার
public/            বাংলা চ্যাট UI (SSE ক্লায়েন্ট, markdown রেন্ডারার)
test/              fixture-ভিত্তিক পার্সার ও ইউটিলিটি টেস্ট
```
