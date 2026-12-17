// Engine registry — order matters only for display.
import * as google from './google.js';
import * as bing from './bing.js';
import * as duckduckgo from './duckduckgo.js';
import * as brave from './brave.js';
import * as mojeek from './mojeek.js';

export const ENGINES = [google, bing, duckduckgo, brave, mojeek];
