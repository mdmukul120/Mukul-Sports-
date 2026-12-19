// Vercel serverless function: GET /api/health
import { healthHandler } from '../src/handler.js';

export default healthHandler;

export const config = { maxDuration: 10 };
