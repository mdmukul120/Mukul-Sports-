// Shared helpers: URL canonicalization, language detection, HTML→text.

const BENGALI_RE = /[\u0980-\u09FF]/;
const BENGALI_G_RE = /[\u0980-\u09FF]/g;

/** Does the text contain Bengali script? */
export function isBengali(text = '') {
  return BENGALI_RE.test(text);
}

/** Language hint: 'bn' if the text is mostly Bengali, else 'en'. */
export function detectLang(text = '') {
  const bengali = (text.match(BENGALI_G_RE) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  return bengali > 0 && bengali >= latin * 0.4 ? 'bn' : 'en';
}

/** Strip tracking params & fragments so the same page dedupes across engines. */
export function canonicalUrl(raw) {
  if (!raw) return null;
  let u;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol)) return null;
  const drop = [
    'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
    'gclid', 'fbclid', 'yclid', 'msclkid', 'ref', 'ref_src', 'mc_cid', 'mc_eid',
  ];
  for (const p of drop) u.searchParams.delete(p);
  u.hash = '';
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const path = u.pathname.replace(/\/+$/, '') || '/';
  const params = [...u.searchParams.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
  return `https://${host}${path}${params ? '?' + params : ''}`;
}

/** Decode DuckDuckGo redirect links (//duckduckgo.com/l/?uddg=<encoded>). */
export function decodeDdgUrl(href) {
  try {
    const u = new URL(href, 'https://duckduckgo.com');
    const target = u.searchParams.get('uddg');
    return target ? decodeURIComponent(target) : u.toString();
  } catch {
    return href;
  }
}

/** Decode Google redirect links (/url?q=<encoded> or ?q=). */
export function decodeGoogleUrl(href) {
  try {
    const u = new URL(href, 'https://www.google.com');
    if (u.hostname.endsWith('google.com') && u.pathname === '/url') {
      return u.searchParams.get('q') || u.searchParams.get('url') || href;
    }
    return u.href;
  } catch {
    return href;
  }
}

/**
 * Decode Bing click-redirect links: /ck/a?...&u=a1<base64url>...
 * Falls back to the href itself.
 */
export function decodeBingUrl(href) {
  try {
    const u = new URL(href, 'https://www.bing.com');
    if (u.pathname.startsWith('/ck/')) {
      const packed = u.searchParams.get('u');
      if (packed && packed.startsWith('a1')) {
        const b64 = packed.slice(2).replace(/-/g, '+').replace(/_/g, '/');
        const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
        const decoded = Buffer.from(padded, 'base64').toString('utf8');
        if (/^https?:\/\//.test(decoded)) return decoded;
      }
    }
    return u.href;
  } catch {
    return href;
  }
}

/** Collapse whitespace and cap length. */
export function cleanText(text = '', max = 4000) {
  const t = String(text).replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max) + '…' : t;
}

/** Extract a readable text snippet from HTML (no DOM needed). */
export function htmlToText(html = '', max = 6000) {
  return cleanText(
    html
      .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))),
    max,
  );
}

/** Promise with timeout + clear error. */
export function withTimeout(promise, ms, label = 'operation') {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
