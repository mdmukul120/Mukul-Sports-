// Vercel serverless function: POST /api/answer (SSE stream)
import { answerHandler } from '../src/handler.js';

export default answerHandler;

// Function config (Vercel reads this export on Node runtime).
export const config = { maxDuration: 60 };
