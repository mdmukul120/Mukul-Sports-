# Mukul AI — Google + Bing AI Answer

ইউজার প্রশ্ন করলে এটি **Google ও Bing-এ একসাথে সার্চ** করে — প্রতিটি ইঞ্জিনের **AI-mode / featured উত্তর**, সার্চ স্নিপেট এবং প্রথম কয়েকটি ওয়েবপেজের পূর্ণ বিষয়বস্তু বিশ্লেষণ করে — তারপর **ব্রাউজারের Google AI Overview-এর মতো** একটি প্রবাহিত, কাঠামোবদ্ধ উত্তর দেয়। প্রশ্ন বাংলায় হলে উত্তর বাংলায়, ইংরেজিতে হলে ইংরেজিতে।

**কোনো API key ছাড়াই আসল AI উত্তর:** key সেট না থাকলে অ্যাপ নিজে থেকেই একটি keyless ফ্রি AI endpoint (Pollinations, OpenAI-compatible) ব্যবহার করে সিন্থেসাইজড উত্তর তৈরি করে; সেটাও ব্যর্থ হলে শেষ ফলব্যাক সারাংশ দেখায়।

## কীভাবে কাজ করে

```
প্রশ্ন
  │
  ├─► Google ─┐   দুই ইঞ্জিন প্যারালালে সার্চ
  └─► Bing ───┘   (প্রতিটির AI-answer ব্লক আলাদা করে তোলা)
        │
        ▼
  ফলাফল মার্জ + ডিউপ্লিকেট দূর
        │
        ▼
  সেরা পাতাগুলোর কনটেন্ট পড়া হয় (extraction)
        │
        ▼
  AI দিয়ে বিশ্লেষণ + সোর্স-সহ প্রবাহিত উত্তর (স্ট্রিমিং)
  (keyed LLM → ফ্রি Pollinations → এক্সট্র্যাক্টিভ সারাংশ)
```

## ফিচার

- **Google + Bing একসাথে** — একটি ডাউন হলেও অন্যটি থেকে উত্তর আসবে
- **ব্রাউজার AI Overview-স্টাইল উত্তর** — ইঞ্জিনগুলোর AI-mode ব্লক ও পৃষ্ঠার লেখা মিলিয়ে প্রবাহিত সিন্থেসাইজড উত্তর
- **বিনা key-তে আসল AI** — keyless ফ্রি AI endpoint ব্যবহার হয় (সেটা ফেল করলে স্বয়ংক্রিয়ভাবে সারাংশ মোড)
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

## AI উত্তর কীভাবে তৈরি হয়

প্রাধান্য অনুযায়ী (প্রথমটি পাওয়া গেলেই সেটাই ব্যবহার হয়):

1. **Keyed LLM** — `.env` ফাইল বানিয়ে যেকোনো **একটি** key সেট করুন (`.env.example` দেখুন):

| প্রোভাইডার | ভেরিয়েবল | নোট |
|---|---|---|
| যেকোনো OpenAI-compatible | `AI_API_KEY` + ঐচ্ছিক `AI_BASE_URL`, `AI_MODEL` | OpenRouter, local Ollama ইত্যাদি |
| OpenAI | `OPENAI_API_KEY` | ডিফল্ট মডেল `gpt-4o-mini` |
| Google Gemini | `GEMINI_API_KEY` | ডিফল্ট `gemini-2.0-flash` |
| Groq | `GROQ_API_KEY` | ডিফল্ট `llama-3.3-70b-versatile` |
| DeepSeek | `DEEPSEEK_API_KEY` | ডিফল্ট `deepseek-chat` |

2. **ফ্রি AI (ডিফল্ট, বিনা key)** — key না থাকলে [Pollinations](https://pollinations.ai)-এর OpenAI-compatible endpoint ব্যবহার হয় (`FREE_LLM_MODEL` দিয়ে মডেল বদলানো যায়, `DISABLE_FREE_LLM=1` দিয়ে বন্ধ করা যায়)।
3. **শেষ ফলব্যাক** — উপরের দুটোই ফেল করলে ইঞ্জিনের AI-ব্লক ও স্নিপেট মিলিয়ে এক্সট্র্যাক্টিভ সারাংশ।

> গোপনীয়তা নোট: ফ্রি AI ব্যবহার করলে আপনার প্রশ্নটি Pollinations-এর সার্ভারে পাঠানো হয়।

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
  server.js        Express + SSE endpoint (লোকাল/যেকোনো Node হোস্ট)
  handler.js       ফ্রেমওয়ার্ক-নিরপেক্ষ SSE হ্যান্ডলার (Vercel ও Express উভয়ে)
  search.js        Google+Bing প্যারালাল সার্চ, মার্জ-ডিউপ, র‍্যাঙ্কিং
  answer.js        keyed LLM → ফ্রি Pollinations → এক্সট্র্যাক্টিভ সারাংশ
  extract.js       ওয়েবপেজ থেকে পড়ার মতো টেক্সট বের করা
  util.js          URL canonicalize, ভাষা ডিটেক্ট, রিডিরেক্ট ডিকোড
  engines/         google ও bing অ্যাডাপ্টার (রजিস্ট্রিতে দুটোই আছে;
                   duckduckgo/brave/mojeek অ্যাডাপ্টার কোডে রাখা আছে কিন্তু বন্ধ)
api/               Vercel serverless functions (answer, health)
public/            বাংলা চ্যাট UI (SSE ক্লায়েন্ট, markdown রেন্ডারার)
test/              fixture-ভিত্তিক পার্সার ও ইউটিলিটি টেস্ট
```
