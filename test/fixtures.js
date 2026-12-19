// Hand-written SERP HTML fixtures mimicking each engine's markup.
// Bing's /ck/a?u=a1<base64url> links are generated so the expected target is exact.

const bingTarget = 'https://example.com/bing-article';
const bingB64 = Buffer.from(bingTarget).toString('base64url');

export const googleHtml = `
<!DOCTYPE html><html><body>
<div id="search">
  <div class="g">
    <a href="/url?q=https://example.com/google-article&amp;sa=U"><h3>Google Article Title</h3></a>
    <div class="VwiC3b">This is the Google snippet describing the article in detail.</div>
  </div>
  <div class="g">
    <a href="https://second.example.org/page?utm_source=x"><h3>Second Result</h3></a>
    <div class="IsZvec">Another snippet from the second result page.</div>
  </div>
</div>
<div id="rso">
  <div class="kp-wholepage">AI overview: The capital of France is Paris. Paris is known for the Eiffel Tower and its rich cultural history spanning centuries of art and science. This long AI generated overview continues with more useful details for the user.</div>
</div>
</body></html>`;

export const googleCaptchaHtml = `
<!DOCTYPE html><html><body>
<h1>Our systems have detected unusual traffic from your computer network.</h1>
<a href="https://www.google.com/sorry/index?continue=https://www.google.com/search">sorry</a>
</body></html>`;

export const bingHtml = `
<!DOCTYPE html><html><body>
<ul id="b_results">
  <li class="b_algo">
    <h2><a href="/ck/a?u=a1${bingB64}&amp;ntb=1">Bing Article Title</a></h2>
    <div class="b_caption"><p>Bing snippet about the article content.</p></div>
  </li>
  <li class="b_algo">
    <h2><a href="https://third.example.net/info">Third Result</a></h2>
    <div class="b_caption"><p class="b_lineclamp3">Snippet for the third result from Bing.</p></div>
  </li>
</ul>
<div id="b_content">
  <div class="b_ans">Bing AI answer block: Paris is the capital and most populous city of France, with a history that includes the Roman era and the French Revolution.</div>
</div>
</body></html>`;

export const ddgHtml = `
<!DOCTYPE html><html><body>
<div class="results">
  <div class="result results_links">
    <a class="result__a" href="https://duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fddg-article&amp;rut=abc">DDG Article Title</a>
    <div class="result__snippet">DuckDuckGo snippet for the first result.</div>
  </div>
  <div class="result results_links">
    <a class="result__a" href="https://fourth.example.com/doc">Fourth Result</a>
    <div class="result__snippet">Another DuckDuckGo snippet.</div>
  </div>
</div>
<div id="zero_click_wrapper">
  <div class="zero-click-answer">Instant answer: HTML is the standard markup language for web pages designed to be displayed in a browser.</div>
</div>
</body></html>`;

export const braveHtml = `
<!DOCTYPE html><html><body>
<div class="results">
  <div class="snippet" data-type="web">
    <a class="result-header" href="https://example.com/brave-article"><span class="title">Brave Article Title</span></a>
    <div class="snippet-description">Brave search snippet text for the article.</div>
  </div>
  <div class="snippet" data-type="web">
    <a class="result-header" href="https://fifth.example.io/post">Fifth Result</a>
    <div class="snippet-description">Brave snippet number two.</div>
  </div>
</div>
<div class="answer">Brave AI answer: Photosynthesis is the process by which plants convert sunlight, water and carbon dioxide into glucose and oxygen.</div>
</body></html>`;

export const mojeekHtml = `
<!DOCTYPE html><html><body>
<ul class="results-standard">
  <li>
    <a class="ob" href="https://example.com/mojeek-article">Mojeek Article Title</a>
    <p class="s">Mojeek snippet for this result.</p>
  </li>
  <li>
    <a class="ob" href="https://sixth.example.co/notes">Sixth Result</a>
    <p class="s">Mojeek second snippet.</p>
  </li>
</ul>
</body></html>`;

// Plain links only — parsers should fall back to the generic extractor.
export const genericHtml = `
<!DOCTYPE html><html><body>
<div id="main">
  <a href="https://seventh.example.dev/alpha">A very generic result title here</a>
  <p>Some surrounding text that could be a snippet for generic parsing.</p>
</div>
</body></html>`;

export const pageHtml = `
<!DOCTYPE html><html>
<head><title>  My Test Page  </title></head>
<body>
  <nav>Home | About | Contact navigation junk</nav>
  <article>
    <h1>Main heading</h1>
    <p>${'This is the main article body. '.repeat(12)}</p>
  </article>
  <footer>Copyright footer junk that should be stripped away completely.</footer>
  <script>var tracking = "should be removed";</script>
</body></html>`;
