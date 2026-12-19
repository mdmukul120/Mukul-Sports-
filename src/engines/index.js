// Engine registry — only Google + Bing (per product decision).
// Other adapters (duckduckgo, brave, mojeek) remain in the codebase with
// their tests, but are not registered, so they never run in production.
import * as google from './google.js';
import * as bing from './bing.js';

export const ENGINES = [google, bing];
