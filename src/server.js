// Mukul AI Search — local Express server (dev / any Node host).
// Vercel uses api/*.js which share the same handlers via src/handler.js.
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { answerHandler, healthHandler } from './handler.js';
import { resolveLlm, resolveFreeLlm } from './answer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/api/health', healthHandler);
app.post('/api/answer', (req, res) => {
  answerHandler(req, res).catch((err) => {
    if (!res.headersSent) {
      res.status(500).json({ error: err?.message || 'Something went wrong' });
    } else {
      res.end();
    }
  });
});

app.listen(PORT, '0.0.0.0', () => {
  const llm = resolveLlm() || resolveFreeLlm();
  console.log(`Mukul AI Search running on http://0.0.0.0:${PORT}`);
  console.log(
    `AI: ${llm ? `${llm.provider} (${llm.model})${llm.free ? ' — free, no key' : ''}` : 'disabled'}`,
  );
  console.log(`Engines: Google${process.env.SERPER_API_KEY ? ' (Serper API)' : ' (scrape)'}, Bing (scrape)`);
});
