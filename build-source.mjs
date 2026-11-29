// Builds border-beam-source.html: the whole library, line-numbered, with the
// SHA-256 of the exact bytes served from the CDN and a command to verify it.
// Run: node build-source.mjs
import fs from 'node:fs';
import crypto from 'node:crypto';
import zlib from 'node:zlib';

const CDN = 'https://app8601830087.tgcloud.ai/s';
const SRC = new URL('./border-beam.js', import.meta.url);
const src = fs.readFileSync(SRC, 'utf8');
const bytes = Buffer.byteLength(src);
const gz = zlib.gzipSync(Buffer.from(src), { level: 9 }).length;
const sha = crypto.createHash('sha256').update(src).digest('hex');
const version = (src.match(/version:\s*'([\d.]+)'/) || [])[1] || 'unknown';
const lines = src.split('\n').length;
const kb = (n) => (n / 1024 >= 10 ? String(Math.round(n / 1024)) : (n / 1024).toFixed(1));

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const listing = src.split('\n').map((l) => `<span class="l">${esc(l)}</span>`).join('\n');

const html = `<!doctype html>
<html lang="en" data-theme="auto">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>border-beam — the source, and how to check it</title>
<meta name="description" content="The complete border-beam source, unminified, with the SHA-256 of the file the CDN serves and one command to verify it yourself. MIT.">
<meta property="og:type" content="article">
<meta property="og:title" content="border-beam — the source, and how to check it">
<meta property="og:description" content="Every line, the exact hash of the served file, and a one-line command to confirm the copy you have is the copy that runs.">
<meta property="og:image" content="${CDN}/border-beam-cover.png">
<meta name="twitter:card" content="summary_large_image">
<style>
  :root{
    --bg:#f5f7fb; --surface:#ffffff; --surface-2:#eef2f7; --text:#0b0f14;
    --dim:rgba(11,15,20,.55); --border:#dbe1ea; --code-bg:#eef2f7; --code:#1f4fd1;
    --accent:#2f6fed; --accent-bg:#e7effe; --accent-fg:#1d4ed8;
    --ok-bg:#e3f5ec; --ok-border:#34a06b; --ok-fg:#1a7a4d;
    --shadow:0 1px 2px rgba(11,15,20,.06),0 4px 12px rgba(11,15,20,.05);
  }
  :root[data-theme="dark"]{
    --bg:#0b0e14; --surface:#12161f; --surface-2:#161b26; --text:#e6edf5;
    --dim:rgba(230,237,245,.55); --border:#232a38; --code-bg:#161b26; --code:#9ecbff;
    --accent:#5b8cff; --accent-bg:#1d3557; --accent-fg:#cfe1ff;
    --ok-bg:#173a2a; --ok-border:#2f9e6b; --ok-fg:#8ff0bf;
    --shadow:0 1px 2px rgba(0,0,0,.4),0 4px 14px rgba(0,0,0,.3);
  }
  @media (prefers-color-scheme: dark){
    :root[data-theme="auto"]{
      --bg:#0b0e14; --surface:#12161f; --surface-2:#161b26; --text:#e6edf5;
      --dim:rgba(230,237,245,.55); --border:#232a38; --code-bg:#161b26; --code:#9ecbff;
      --accent:#5b8cff; --accent-bg:#1d3557; --accent-fg:#cfe1ff;
      --ok-bg:#173a2a; --ok-border:#2f9e6b; --ok-fg:#8ff0bf;
      --shadow:0 1px 2px rgba(0,0,0,.4),0 4px 14px rgba(0,0,0,.3);
    }
  }
  *{box-sizing:border-box}
  body{margin:0;padding:36px 18px 80px;background:var(--bg);color:var(--text);
       font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
  main{max-width:920px;margin:0 auto}
  h1{font-size:24px;font-weight:650;margin:0 0 4px;letter-spacing:-.01em}
  p.sub{margin:0 0 22px;color:var(--dim);font-size:14px}
  .themebtns{display:inline-flex;gap:2px;padding:3px;border-radius:9px;background:var(--surface-2);
             margin-bottom:24px}
  .themebtns button{padding:6px 12px;border:0;border-radius:7px;background:transparent;
             color:var(--dim);font:500 12px/1 inherit;cursor:pointer}
  .themebtns button[aria-pressed="true"]{background:var(--surface);color:var(--text);
             box-shadow:var(--shadow);font-weight:600}
  section{background:var(--surface);border:1px solid var(--border);border-radius:14px;
          padding:16px 18px;margin:0 0 18px;box-shadow:var(--shadow)}
  section h2{font-size:12px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;
             color:var(--dim);margin:0 0 12px}
  dl{margin:0;display:grid;grid-template-columns:120px minmax(0,1fr);gap:6px 12px;font-size:13px}
  dt{color:var(--dim)}
  dd{margin:0;min-width:0;word-break:break-all}
  code,pre{font-family:ui-monospace,SFMono-Regular,monospace}
  .hash{font-size:12px;background:var(--code-bg);color:var(--code);padding:3px 6px;border-radius:5px}
  pre.cmd{margin:0 0 10px;padding:12px 14px;border-radius:9px;background:var(--code-bg);
          font-size:12px;line-height:1.6;white-space:pre-wrap;word-break:break-word;color:var(--text)}
  .hint{font-size:12.5px;color:var(--dim);margin:8px 0 0}
  .listing{background:var(--surface);border:1px solid var(--border);border-radius:14px;
           padding:10px 0;margin:0 0 18px;box-shadow:var(--shadow);overflow:hidden}
  .listing h2{font-size:12px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;
              color:var(--dim);margin:0;padding:6px 18px 12px}
  pre.code{margin:0;padding:0 0 6px;overflow-x:auto;font-size:11.5px;line-height:1.7;
           color:var(--text);counter-reset:line}
  pre.code .l{display:block;padding:0 18px 0 58px;position:relative;white-space:pre}
  pre.code .l::before{counter-increment:line;content:counter(line);position:absolute;left:0;
                      width:44px;text-align:right;color:var(--dim);opacity:.55;
                      user-select:none;-webkit-user-select:none}
  pre.code .l:hover{background:var(--surface-2)}
  ul{margin:0;padding-left:18px}
  li{font-size:13px;line-height:1.65;color:var(--dim);margin:0 0 6px}
  li:last-child{margin-bottom:0}
  a{color:var(--code)}
  .about{margin:22px 0 0;color:var(--dim);font-size:12px;line-height:1.6}
</style>
</head>
<body>
<main>
<header>
  <h1>&lt;border-beam&gt; — the source</h1>
  <p class="sub">Every line that runs, the exact hash of the file the CDN serves, and a command to
  check it. Nothing is minified, bundled or generated at load time.</p>
  <div class="themebtns" role="group" aria-label="Colour theme">
    <button data-set="auto" aria-pressed="true">Auto</button>
    <button data-set="light" aria-pressed="false">Day</button>
    <button data-set="dark" aria-pressed="false">Night</button>
  </div>
</header>

<section id="file" aria-labelledby="h-file">
  <h2 id="h-file">The file</h2>
  <dl>
    <dt>Version</dt><dd>${version}</dd>
    <dt>Size</dt><dd>${kb(bytes)} KB raw · ${kb(gz)} KB gzipped · ${lines} lines</dd>
    <dt>License</dt><dd>MIT — original by ismnoiet, web port by An Vo Tien (see <code>LICENSE</code>)</dd>
    <dt>SHA-256</dt><dd><span class="hash">${sha}</span></dd>
    <dt>Servers as</dt><dd><a href="${CDN}/border-beam.js">${CDN}/border-beam.js</a></dd>
  </dl>
</section>

<section id="verify" aria-labelledby="h-verify">
  <h2 id="h-verify">Check it yourself</h2>
  <pre class="cmd">curl -sL ${CDN}/border-beam.js | shasum -a 256
# must print: ${sha}</pre>
  <p class="hint">Same bytes, no build step in between. If the hash differs, the file changed —
  compare it against the listing below before trusting it.</p>
</section>

<section id="why" aria-labelledby="h-why">
  <h2 id="h-why">Why publish the source</h2>
  <ul>
    <li>It is one file. There is no build output to hide behind, so the code you read is the code
    the browser runs.</li>
    <li>A hash turns "trust me" into a check you can run in one line, and repeat whenever you like.</li>
    <li>The demo page loads this exact URL, not a private copy.</li>
  </ul>
</section>

<div class="listing">
  <h2>border-beam.js — ${lines} lines</h2>
  <pre class="code">${listing}</pre>
</div>

<section id="not" aria-labelledby="h-not">
  <h2 id="h-not">What this page is not</h2>
  <ul>
    <li>Not a security audit. The hash proves the file did not change; it says nothing about whether
    the code is good.</li>
    <li>History, issues and releases live in the repository:
    <a href="https://github.com/thiensubs/border-beam">github.com/thiensubs/border-beam</a>. This
    page exists for the hash check, not as a second home for the code.</li>
    <li>Not minified on purpose — 13 KB gzipped is small enough to read.</li>
  </ul>
</section>

<p class="about">MIT. Original library:
<a href="https://github.com/ismnoiet/border-beam-ios" target="_blank" rel="noopener">ismnoiet/border-beam-ios</a>.
Demo: <a href="${CDN}/border-beam-oneshot.html">border-beam-oneshot.html</a>.
Numbers on this page are computed by <code>build-source.mjs</code> at build time.</p>
</main>

<script>
  var root = document.documentElement;
  document.querySelectorAll(".themebtns button").forEach(function(btn){
    btn.addEventListener("click", function(){
      root.setAttribute("data-theme", btn.getAttribute("data-set"));
      document.querySelectorAll(".themebtns button").forEach(function(b){
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
    });
  });
</script>
</body>
</html>`;

fs.writeFileSync(new URL('./border-beam-source.html', import.meta.url), html);
console.log(`wrote border-beam-source.html  ${html.length} bytes  sha256=${sha}  v${version}  ${lines} lines`);
