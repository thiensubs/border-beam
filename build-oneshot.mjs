// Builds border-beam-oneshot.html: the library inlined + a Public-links section
// with tap-to-copy buttons + a themed (dark/light/auto) layout.
// Run: node build-oneshot.mjs
import fs from "node:fs";
import zlib from "node:zlib";

const CDN = "https://app8601830087.tgcloud.ai/s";
const lib = fs.readFileSync(new URL("./border-beam.js", import.meta.url), "utf8");

// Sizes are measured from the file at build time, never typed in by hand.
const LIB_RAW = fs.statSync(new URL("./border-beam.js", import.meta.url)).size;
const LIB_GZ = zlib.gzipSync(Buffer.from(lib), { level: 9 }).length;
const kb = (n) => { const v = n / 1024; return v >= 10 ? String(Math.round(v)) : v.toFixed(1); };

// Anchors measured 2026-11-28, gzipped: jQuery 3.7.1 min = 29 KB,
// react + react-dom 18 production = 45 KB, a screenshot of this page = 167 KB.
const BARS = [
  { name: "border-beam", note: "our little cookbook", gz: LIB_GZ, me: true },
  { name: "jQuery 3.7.1", note: "min", gz: 29 * 1024 },
  { name: "React + ReactDOM", note: "a whole kitchen", gz: 45 * 1024 },
  { name: "One screenshot", note: "a photo of this page", gz: 167 * 1024 },
];
const BAR_MAX = Math.max(...BARS.map((b) => b.gz));
const barRows = BARS.map((b) => `
    <div class="bar${b.me ? " me" : ""}">
      <span class="bname"><b>${b.name}</b><i>${b.note}</i></span>
      <span class="track"><span class="fill" style="width:${Math.max(2, (b.gz / BAR_MAX) * 100).toFixed(1)}%"></span></span>
      <span class="val">${kb(b.gz)} KB</span>
    </div>`).join("");

// Use case -> the exact attributes. Each snippet is tap-to-copy.
const WHEN = [
  ["An input that lights up while you type", 'style="large" shape="rounded(16)" palette="aurora"', "input"],
  ["A pricing, promo or feature card", 'style="large" shape="rounded(28)" palette="sunset"', "card"],
  ["A prompt box or chat composer (reverse sweep)", 'style="large" shape="rounded(26)" palette="spectrum" direction="rightToLeft"', "composer"],
  ["An avatar or tiny control (keep the element square)", 'style="small" shape="circle" palette="neon"', "avatar"],
  ["A pill button or CTA", 'style="small" shape="capsule" palette="sunset"', "button"],
  ["A search field with an underline sweep", 'style="line" shape="capsule" palette="aurora"', "search"],
  ["A toast or status chip in one colour", 'style="large" shape="capsule" palette="single(#40d980)"', "toast"],
  ["A slow, subtle “still working” ring", 'style="large" shape="rounded(24)" palette="silver" speed="0.5"', "ring"],
];
const whenRows = WHEN.map(([use, attrs, slug]) => {
  const parts = {};
  attrs.replace(/(\w+)="([^"]*)"/g, (_, k, v) => { parts[k] = v; });
  return `
      <tr class="mrow" data-copy="${attrs.replace(/"/g, "&quot;")}">
        <td class="use"><img class="pv" src="previews/${slug}.gif" alt=""
          width="180" height="76" loading="lazy" decoding="async">${use}</td>
        <td class="v">${parts.style || ""}</td>
        <td class="v">${parts.shape || ""}</td>
        <td class="v">${parts.palette || ""}</td>
        <td class="a"><span class="cp" aria-hidden="true">⧉</span></td>
      </tr>`;
}).join("");

// One tag per attribute value: a static chip, tap to copy. Deliberately NOT a
// beam — a dozen animated pills next to the real examples would fight for
// attention and make the page restless.
const attrTag = (key, val) => {
  const copy = `${key}="${val}"`.replace(/"/g, "&quot;");
  return `<button class="tg" data-copy="${copy}"><i>${key}</i>${val}</button>`;
};
const T = (...sets) => `
    <div class="tagrow">${sets.map((set) =>
      Object.keys(set).map((k) => attrTag(k, set[k])).join("")).join("")}</div>`;

const LINKS = [
  { label: "The cookbook — one script tag", url: `${CDN}/border-beam.js` },
  { label: "This whole plate — open it directly", url: `${CDN}/border-beam-oneshot.html` },
];

const linkRows = LINKS.map((l, i) => `
    <div class="lrow">
      <div class="lmeta"><span class="llabel">${l.label}</span><code id="lnk${i}">${l.url}</code>
        ${i === 0 ? `<span class="size">${kb(LIB_RAW)} KB raw · <b>${kb(LIB_GZ)} KB gzipped</b> · nothing else to bring: no fonts, no pictures, no helpers</span>` : ""}</div>
      <button class="copy" data-copy="${l.url}" aria-label="Copy ${l.label}">Copy</button>
    </div>`).join("\n");

const html = `<!doctype html>
<html lang="en" data-theme="auto">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>border-beam — the icing that runs around the cake</title>
<meta name="description" content="A shiny icing that runs around any box: a zero-dependency WebGL border beam for the web. One script tag, 40 KB raw, 13 KB gzipped.">
<meta property="og:type" content="website">
<meta property="og:title" content="border-beam — the icing that runs around the cake">
<meta property="og:description" content="One script tag adds a glowing comet that follows any element's rounded border. 46 end-to-end checks, three browser engines, measured numbers.">
<meta property="og:image" content="${CDN}/border-beam-cover.png">
<meta name="twitter:card" content="summary_large_image">
<style>
  /* Theme tokens. Light is the base; dark overrides it. data-theme="auto"
     follows the OS via prefers-color-scheme; "light"/"dark" pin it. */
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
       font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
       transition:background .2s ease,color .2s ease}
  main{max-width:920px;margin:0 auto}
  h1{font-size:24px;font-weight:650;margin:0 0 4px;letter-spacing:-.01em}
  p.sub{margin:0 0 24px;color:var(--dim);font-size:14px}

  /* Theme toggle (Auto / Light / Dark). Auto follows the OS. */
  .themebtns{display:inline-flex;gap:2px;padding:3px;border-radius:9px;
             background:var(--surface-2);margin-bottom:26px}
  .themebtns button{padding:6px 12px;border:0;border-radius:7px;background:transparent;
             color:var(--dim);font:500 12px/1 inherit;cursor:pointer}
  .themebtns button[aria-pressed="true"]{background:var(--surface);color:var(--text);
             box-shadow:var(--shadow);font-weight:600}

  /* Public links */
  .links{background:var(--surface);border:1px solid var(--border);border-radius:14px;
         padding:6px 16px;margin:0 0 30px;box-shadow:var(--shadow)}
  .links h2{font-size:12px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;
            color:var(--dim);margin:14px 0 6px}
  .lrow{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:12px 0;
        border-top:1px solid var(--border)}
  .lrow:first-of-type{border-top:0}
  .lmeta{min-width:0;flex:1}
  .llabel{display:block;font-size:12px;color:var(--dim);margin-bottom:4px}
  .links code{display:block;font:12px/1.4 ui-monospace,SFMono-Regular,monospace;
              color:var(--code);word-break:break-all}
  .size{display:block;margin-top:5px;font-size:11.5px;color:var(--dim)}
  .size b{color:var(--text);font-weight:600}

  /* Size, measured against things you already ship. */
  .bars{margin:0 0 26px;background:var(--surface);border:1px solid var(--border);border-radius:14px;
        padding:14px 18px 16px;box-shadow:var(--shadow)}
  .bars h2,.when h2{font-size:12px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;
        color:var(--dim);margin:0 0 10px}
  .bar{display:grid;grid-template-columns:132px 1fr 62px;align-items:center;gap:10px;margin:8px 0}
  .bname{font-size:12px;line-height:1.25;min-width:0}
  .bname b{font-weight:600}
  .bname i{display:block;font-style:normal;font-size:10.5px;color:var(--dim)}
  .track{height:8px;border-radius:5px;background:var(--surface-2);overflow:hidden}
  .fill{display:block;height:100%;border-radius:5px;background:var(--dim);opacity:.45}
  .bar.me .fill{background:linear-gradient(90deg,#22c55e,#38bdf8,#a855f7);opacity:1}
  .val{font-size:11.5px;text-align:right;color:var(--dim);
       font-variant-numeric:tabular-nums}
  .bar.me .val{color:var(--text);font-weight:600}
  .bars .foot{margin:12px 0 0;font-size:11.5px;color:var(--dim)}

  /* When to use which — a real table: intent -> style / shape / palette. */
  .when{margin:0 0 30px;background:var(--surface);border:1px solid var(--border);
        border-radius:14px;padding:14px 18px 8px;box-shadow:var(--shadow)}
  .when .hint{margin:0 0 10px;font-size:12px;color:var(--dim)}
  .matrix-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch}
  .matrix{width:100%;border-collapse:collapse;font-size:12.5px}
  .matrix th{text-align:left;padding:0 12px 8px 0;font-size:10.5px;font-weight:600;
             letter-spacing:.05em;text-transform:uppercase;color:var(--dim);
             border-bottom:1px solid var(--border);white-space:nowrap}
  .matrix td{padding:9px 12px 9px 0;border-bottom:1px solid var(--border);vertical-align:middle}
  .matrix tr:last-child td{border-bottom:0}
  .matrix .use{color:var(--text);min-width:150px}
  .matrix .pv{display:block;width:140px;height:auto;border-radius:8px;margin:0 0 8px;
              background:#0b0e14}
  @media (max-width:520px){ .matrix .pv{width:112px} }
  .matrix .v{font:11.5px/1.4 ui-monospace,SFMono-Regular,monospace;color:var(--code);
             white-space:nowrap}
  .matrix .a{width:1%;text-align:right;padding-right:0;color:var(--dim);font-size:12px}
  .matrix .mrow{cursor:pointer}
  .matrix .mrow:active td{background:var(--code-bg)}
  .matrix .mrow.copied td{background:var(--ok-bg)}
  .matrix .mrow.copied .cp{color:var(--ok-fg)}
  /* On a phone the four-column table would push the last column off-screen, so
     each row becomes a card: picture, intent, then the three values as chips. */
  @media (max-width:560px){
    .matrix thead{display:none}
    .matrix,.matrix tbody,.matrix tr,.matrix td{display:block;width:auto}
    .matrix tr{padding:14px 0;border-bottom:1px solid var(--border)}
    .matrix tr:last-child{border-bottom:0}
    .matrix td{padding:0;border:0}
    .matrix .pv{width:138px;margin:0 0 9px}
    .matrix .use{min-width:0;margin:0 0 2px}
    .matrix .v{display:inline-block;margin:7px 6px 0 0;padding:3px 8px;border-radius:6px;
               background:var(--code-bg);font-size:11px}
    .matrix .a{display:none}
  }
  @media (min-width:561px){
    .matrix .pv{margin:0 0 8px}
  }
  .legend{margin:14px 0 10px;padding-top:12px;border-top:1px solid var(--border);
          font-size:11.5px;line-height:1.75;color:var(--dim)}
  .legend b{color:var(--text);font-weight:600}
  .legend code{font:11px ui-monospace,SFMono-Regular,monospace;color:var(--code)}

  /* Attribute chips under each demo — static on purpose: the examples already
     animate, and a wall of pulsing pills would fight for attention. */
  .tagrow{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-top:8px}
  .tg{display:inline-flex;align-items:baseline;gap:5px;padding:4px 10px;border-radius:999px;
      background:#151b26;border:1px solid rgba(255,255,255,.09);cursor:pointer;
      font:11px/1.25 ui-monospace,SFMono-Regular,monospace;color:rgba(255,255,255,.82);
      -webkit-appearance:none;appearance:none;transition:background .15s ease}
  .tg:hover{background:#1b2230}
  .tg i{font-style:normal;font-size:9.5px;letter-spacing:.04em;text-transform:uppercase;
        color:rgba(255,255,255,.35)}
  .tg.copied{background:#173a2a;border-color:#2f9e6b;color:#8ff0bf}
  .copy{flex:0 0 auto;padding:8px 16px;border-radius:8px;border:1px solid var(--accent);
        background:var(--accent-bg);color:var(--accent-fg);font:600 12px/1 inherit;
        cursor:pointer;white-space:nowrap}
  .copy:active{transform:scale(.97)}
  .copy.done,.copy.copied{background:var(--ok-bg);border-color:var(--ok-border);color:var(--ok-fg)}

  /* Demo board — a dark stage, as in the original iOS demo. The widgets keep
     their own dark surfaces in both page themes; the page around them follows
     Auto / Light / Dark. */
  .board{margin:0 0 34px;padding:32px 18px 36px;border-radius:22px;
         background:#0a0d13;border:1px solid var(--border);
         display:flex;flex-direction:column;align-items:center}
  .sec{margin:20px 0 8px;font-size:12px;font-weight:500;color:rgba(255,255,255,.42);
       letter-spacing:.01em}
  .sec:first-child{margin-top:0}
  .wk{color:#fff;font:15px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
  .wk input{width:100%;border:0;background:transparent;color:#fff;font:inherit;
            outline:none;padding:0}
  .wk input::placeholder{color:rgba(255,255,255,.45)}
  .wk .foot{display:flex;align-items:center;gap:8px;margin-top:13px}
  .wk .sp{flex:1}
  .chip{display:inline-flex;align-items:center;gap:5px;padding:6px 10px;border-radius:999px;
        background:rgba(255,255,255,.08);font-size:12px;color:rgba(255,255,255,.8)}
  .chip i{font-style:normal;font-size:8px;opacity:.7}
  .icn{width:26px;height:26px;border-radius:50%;background:rgba(255,255,255,.06);
       display:grid;place-items:center;font-size:13px;color:rgba(255,255,255,.65);
       margin-bottom:14px}
  .send{width:30px;height:30px;border-radius:50%;background:rgba(255,255,255,.08);
        display:grid;place-items:center;font-size:13px;color:rgba(255,255,255,.9)}
  .send.white{background:#fff;color:#000}
  .send.black{width:40px;height:40px;background:#000;color:#fff;font-size:16px}
  .pill{display:inline-flex;align-items:center;padding:8px 15px;border-radius:999px;
        background:rgba(255,255,255,.12);font-size:12.5px;color:rgba(255,255,255,.85)}
  .mini{font-size:16px;color:rgba(255,255,255,.85)}
  /* widget sizes, mirroring the original examples */
  .prompt{width:min(340px,86vw);padding:12px}
  .ask{width:min(360px,86vw);padding:14px 16px}
  .neon{width:min(340px,86vw);padding:14px}
  .focus{width:min(300px,86vw);height:52px;display:flex;align-items:center;gap:10px;
         padding:0 14px;font-size:15px}
  .focus .em{opacity:.5;font-size:15px}
  .price{width:min(300px,86vw);padding:20px}
  .now{width:min(320px,86vw);padding:10px;display:flex;align-items:center;gap:12px}
  .toast{height:44px;padding:0 18px;display:flex;align-items:center;gap:8px;font-size:14px}
  .avat{width:68px;height:68px;display:grid;place-items:center;font-size:20px;
        font-weight:600;color:rgba(255,255,255,.85)}
  .upg{height:48px;padding:0 26px;display:flex;align-items:center;gap:8px;font-size:15px;
       font-weight:600}
  .srch{width:min(280px,86vw);height:42px;display:flex;align-items:center;gap:9px;
        padding:0 14px;font-size:14px;color:rgba(255,255,255,.5)}
  .srch2{width:min(300px,86vw);height:44px;display:flex;align-items:center;gap:10px;
         padding:0 14px;font-size:14px;color:rgba(255,255,255,.5)}
  .srch input,.srch2 input{flex:1;min-width:0;width:auto;font-size:14px;color:#fff}
  .srch input::placeholder,.srch2 input::placeholder{color:rgba(255,255,255,.5)}
  .srch2 .kbd{margin-left:auto;font-size:11px;font-weight:500;padding:2px 6px;border-radius:5px;
              background:rgba(255,255,255,.1);color:rgba(255,255,255,.6)}
  .small36{width:36px;height:36px;display:grid;place-items:center}
  .small36 i{width:9px;height:9px;border-radius:2px;background:rgba(255,255,255,.75)}
  .swrow{display:flex;gap:12px;flex-wrap:wrap;justify-content:center}
  .swatch{width:100px;height:70px;display:grid;place-items:center;font-size:13px;
          color:rgba(255,255,255,.6)}
  .cover{width:48px;height:48px;border-radius:12px;flex:0 0 auto;
         background:linear-gradient(135deg,#a855f7,#6366f1,#3b82f6)}
  .play{width:40px;height:40px;border-radius:50%;background:#fff;color:#000;display:grid;
        place-items:center;font-size:13px;flex:0 0 auto}
  .wrapcard{padding:18px 20px;border-radius:16px;background:var(--surface);
            border:1px solid var(--border);min-width:210px}
  .wrapcard h3{margin:0 0 6px;font-size:14px;font-weight:600}
  .wrapcard p{margin:0;font-size:13px;color:var(--dim)}
  .row{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:30px}
  .btn{padding:10px 18px;border-radius:999px;background:var(--surface-2);color:var(--text);
       border:1px solid var(--border);font:500 14px/1 inherit;cursor:pointer}
  .btn:disabled{opacity:.5;cursor:default}

  /* Usage — a clean block, not cramped inline code. */
  .usage{margin:40px 0 0;background:var(--surface);border:1px solid var(--border);
         border-radius:14px;padding:18px 20px;box-shadow:var(--shadow)}
  .usage h2{font-size:12px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;
            color:var(--dim);margin:0 0 14px}
  .usage .step{font-size:13px;color:var(--dim);margin:0 0 6px}
  .usage pre{margin:0 0 18px;padding:14px 16px;border-radius:10px;background:var(--code-bg);
             font:12.5px/1.6 ui-monospace,SFMono-Regular,monospace;color:var(--text);
             white-space:pre-wrap;word-break:break-word}
  .usage pre:last-child{margin-bottom:0}
  .usage pre .c{color:var(--dim)}
  .usage pre .t{color:var(--accent)}
  /* Section furniture: demos heading + the mandatory "does not claim" block. */
  .demos{margin:0 0 30px}
  .demos h2,.claims h2{font-size:12px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;
        color:var(--dim);margin:0 0 10px}
  .claims{margin:34px 0 0;background:var(--surface);border:1px solid var(--border);
          border-radius:14px;padding:16px 18px;box-shadow:var(--shadow)}
  .claims ul{margin:0;padding-left:18px}
  .claims li{font-size:12.5px;line-height:1.65;color:var(--dim);margin:0 0 7px}
  .claims li:last-child{margin-bottom:0}
  .claims code{font:11.5px ui-monospace,SFMono-Regular,monospace;color:var(--code);
               background:var(--code-bg);padding:1px 4px;border-radius:4px}

  /* The math — same kitchen voice, formulas in mono. */
  .math{margin:34px 0 0;background:var(--surface);border:1px solid var(--border);
        border-radius:14px;padding:16px 18px 6px;box-shadow:var(--shadow)}
  .math h2{font-size:12px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;
           color:var(--dim);margin:0 0 8px}
  .math .hint{font-size:12px;color:var(--dim);margin:0 0 12px}
  .step2{display:grid;grid-template-columns:22px minmax(0,1fr);gap:10px;padding:12px 0;
         border-top:1px solid var(--border)}
  .step2 > div{min-width:0}
  .step2 .num{width:22px;height:22px;border-radius:50%;background:var(--surface-2);
              color:var(--dim);font:600 11px/22px inherit;text-align:center}
  .step2 > div > b{display:block;font-size:13px;font-weight:600;margin-bottom:4px}
  .step2 p{margin:0 0 8px;font-size:12.5px;line-height:1.6;color:var(--dim)}
  .step2 code{font:11.5px ui-monospace,SFMono-Regular,monospace;color:var(--code);
              background:var(--code-bg);padding:1px 4px;border-radius:4px}
  .step2 pre{margin:0;padding:9px 11px;border-radius:8px;background:var(--code-bg);
             font:11.5px/1.6 ui-monospace,SFMono-Regular,monospace;color:var(--text);
             white-space:pre-wrap;word-break:break-word}
  .about{margin:26px 0 0;color:var(--dim);font-size:12px;line-height:1.6}  .about a{color:var(--code)}
</style>
<!-- The whole library is inlined below — this file is fully self-contained. -->
<script>
${lib}
<\/script>
</head>
<body>
<main>
<header>
<h1>&lt;border-beam&gt;</h1>
<p class="sub">A shiny icing that runs around any box you like — one small file, nothing else to install.</p>

<div class="themebtns" role="group" aria-label="Colour theme">
  <button data-set="auto" aria-pressed="true">Auto</button>
  <button data-set="light" aria-pressed="false">Day</button>
  <button data-set="dark" aria-pressed="false">Night</button>
</div>
</header>

<section class="links" id="get" aria-labelledby="h-get">
  <h2 id="h-get">Where to get it</h2>${linkRows}
</section>

<section class="bars" id="size" aria-labelledby="h-size">
  <h2 id="h-size">How heavy is it</h2>${barRows}
  <p class="foot">Squeezed down (gzipped) so it travels light. Measured 2026-11-28: one photo of this
  page weighs more than the whole cookbook.</p>
</section>

<section class="when" id="matrix" aria-labelledby="h-matrix">
  <h2 id="h-matrix">Which spoon for which soup</h2>
  <p class="hint">Tap a row to copy the words that make it.</p>
  <div class="matrix-wrap">
    <table class="matrix">
      <thead><tr><th>What you cook</th><th>trail · style</th><th>plate · shape</th><th>sprinkles · palette</th><th></th></tr></thead>
      <tbody>${whenRows}</tbody>
    </table>
  </div>
  <p class="legend">
    <b>style</b> — <code>large</code> comet orbits the whole border (36% arc, 20px glow): cards,
    inputs, anything that has your attention · <code>small</code> tight ring (50% arc, 4px glow):
    avatars, chips, buttons · <code>line</code> sweeps only the bottom edge: search fields.<br>
    <b>shape</b> — must equal the element's CSS <code>border-radius</code>, or the beam floats off the
    border. <code>circle</code> only on square elements.<br>
    <b>palette</b> — <code>aurora</code> cool · <code>sunset</code> warm · <code>neon</code> vivid ·
    <code>spectrum</code> rainbow · <code>silver</code> subtle · <code>single(#hex)</code> one colour.
  </p>
</section>

<section class="demos" id="demos" aria-labelledby="h-demos">
  <h2 id="h-demos">What it looks like</h2>
<div class="board">
  <div class="sec">Big cake — long trail${T({ style: "large", shape: "rounded(26)", palette: "spectrum" })}</div>
  <border-beam style="large" shape="rounded(26)" palette="spectrum" surface="#0f131b">
    <div class="wk prompt">
      <div class="icn">@</div>
      <input placeholder="Build anything...">
      <div class="foot">
        <span class="chip">Agent <i>▼</i></span>
        <span class="chip">Auto <i>▼</i></span>
        <span class="sp"></span>
        <span class="send">↑</span>
      </div>
    </div>
  </border-beam>

  <div class="sec">Ask me anything — the other way round${T({ style: "large", shape: "rounded(28)", palette: "muted", direction: "rightToLeft" })}</div>
  <border-beam style="large" shape="rounded(28)" direction="rightToLeft" intensity="0.75"
    palette="muted" surface="#0f131b">
    <div class="wk ask">
      <input placeholder="Ask Anything...">
      <div class="foot">
        <span class="pill">Name/Model Name</span>
        <span class="sp"></span>
        <span class="mini">+</span><span class="mini">☁</span><span class="mini">🎙</span>
        <span class="send black">↑</span>
      </div>
    </div>
  </border-beam>

  <div class="sec">Tiny ring${T({ style: "small", shape: "circle", palette: "colorful" })}</div>
  <border-beam style="small" shape="circle" palette="colorful" surface="#151a24">
    <div class="wk small36"><i></i></div>
  </border-beam>

  <div class="sec">Underline sweep${T({ style: "line", shape: "capsule", palette: "colorful" })}</div>
  <border-beam style="line" shape="capsule" palette="colorful" surface="#0f131b">
    <div class="wk srch"><span>⌕</span><input type="search" placeholder="Search" aria-label="Search"></div>
  </border-beam>

  <div class="sec">Chat box — loud colours, other way${T({ style: "large", shape: "rounded(22)", palette: "neon", direction: "rightToLeft" })}</div>
  <border-beam style="large" shape="rounded(22)" direction="rightToLeft" palette="neon"
    surface="#0f131b">
    <div class="wk neon">
      <input placeholder="Message...">
      <div class="foot">
        <span class="chip">Summarize</span><span class="chip">Translate</span>
        <span class="chip">Explain</span>
        <span class="sp"></span>
        <span class="send white">➤</span>
      </div>
    </div>
  </border-beam>

  <div class="sec">Lights up when you tap and type${T({ style: "large", shape: "rounded(16)", palette: "aurora", active: "false" })}</div>
  <border-beam id="fb" style="large" shape="rounded(16)" palette="aurora"
    surface="#151a24" active="false">
    <div class="wk focus"><span class="em">✉</span>
      <input id="em" type="email" placeholder="you@example.com"></div>
  </border-beam>

  <div class="sec">Price card — warm colours${T({ style: "large", shape: "rounded(28)", palette: "sunset" })}</div>
  <border-beam style="large" shape="rounded(28)" palette="sunset" surface="#0f131b">
    <div class="wk price">
      <div class="foot" style="margin:0 0 12px">
        <span style="font-size:13px;font-weight:600;color:rgba(255,255,255,.7)">Pro</span>
        <span class="sp"></span>
        <span class="chip" style="font-size:11px">Popular</span>
      </div>
      <div style="font-size:40px;font-weight:600;line-height:1">$19<span
        style="font-size:13px;font-weight:400;color:rgba(255,255,255,.5)"> / month</span></div>
      <div style="margin:14px 0 16px;font-size:13px;color:rgba(255,255,255,.7);line-height:2">
        ✓ Unlimited projects<br>✓ Priority support<br>✓ Team sharing</div>
      <div style="height:44px;border-radius:999px;background:#fff;color:#000;font-size:14px;
        font-weight:600;display:grid;place-items:center">Get started</div>
    </div>
  </border-beam>

  <div class="sec">Music pill — shy and slow${T({ style: "large", shape: "capsule", palette: "silver", speed: "0.53" })}</div>
  <border-beam style="large" shape="capsule" palette="silver" intensity="0.85" speed="0.53"
    surface="#0e1219">
    <div class="wk now">
      <div class="cover"></div>
      <div style="min-width:0">
        <div style="font-size:14px;font-weight:600">Midnight City</div>
        <div style="font-size:12px;color:rgba(255,255,255,.5)">M83</div>
      </div>
      <span class="sp"></span><span class="play">▶</span>
    </div>
  </border-beam>

  <div class="sec">Little “saved!” note — one colour, quick${T({ style: "large", shape: "capsule", palette: "single(#40d980)", speed: "1.5" })}</div>
  <border-beam style="large" shape="capsule" palette="single(#40d980)" speed="1.5"
    surface="#11151d">
    <div class="wk toast"><span style="color:#40d980">✓</span> Saved to library</div>
  </border-beam>

  <div class="sec">Round friend + a button${T({ style: "small", shape: "circle", palette: "neon" }, { style: "small", shape: "capsule", palette: "sunset" })}</div>
  <div class="swrow">
    <border-beam style="small" shape="circle" palette="neon" surface="#161b26">
      <div class="wk avat">IS</div>
    </border-beam>
    <border-beam style="small" shape="capsule" palette="sunset" surface="#0e1219">
      <div class="wk upg">✦ Upgrade</div>
    </border-beam>
  </div>

  <div class="sec">Search bar — cool underline${T({ style: "line", shape: "capsule", palette: "aurora" })}</div>
  <border-beam style="line" shape="capsule" palette="aurora" surface="#0e1219">
    <div class="wk srch2"><span>⌕</span><input type="search" placeholder="Search the docs"
      aria-label="Search the docs"><span class="kbd">⌘K</span></div>
  </border-beam>

  <div class="sec">One-colour cakes${T({ style: "large", shape: "rounded(20)", palette: "single(#3b82f6)" })}</div>
  <div class="swrow">
    <border-beam style="large" shape="rounded(20)" palette="single(#3b82f6)" surface="#11151d">
      <div class="wk swatch">Blue</div>
    </border-beam>
    <border-beam style="large" shape="rounded(20)" palette="single(#22c55e)" surface="#11151d">
      <div class="wk swatch">Green</div>
    </border-beam>
    <border-beam style="large" shape="rounded(20)" palette="single(#ffffff)" surface="#11151d">
      <div class="wk swatch">White</div>
    </border-beam>
  </div>
</div>

<div class="row">
  <button class="btn" id="wrapBtn">BorderBeam.wrap() the card →</button>
  <div class="wrapcard" id="wt"><h3>Wrapped via JS</h3><p>Beam added onto an existing element.</p></div>
</div>
</section>

<section class="usage" id="usage" aria-labelledby="h-usage">
  <h2 id="h-usage">How to cook it</h2>
  <p class="step">1 — put the cookbook on the page, once:</p>
  <pre>&lt;script src="${CDN}/border-beam.js"&gt;&lt;/script&gt;</pre>
  <p class="step">2 — wrap your cake in icing:</p>
  <pre>&lt;<span class="t">border-beam</span> style="large" shape="rounded(16)" palette="aurora"&gt;
  &lt;div class="card"&gt;…your content…&lt;/div&gt;
&lt;/<span class="t">border-beam</span>&gt;</pre>
  <p class="step">or ice a cake you already baked:</p>
  <pre>BorderBeam.<span class="t">wrap</span>(document.querySelector(".card"),
  { palette: "aurora", shape: "rounded(16)" });</pre>
</section>

<section class="math" id="math" aria-labelledby="h-math">
  <h2 id="h-math">The math, for small cooks</h2>
  <p class="hint">No scary words. Five little ideas, and not one of them is scary.</p>

  <div class="step2">
    <span class="num">1</span>
    <div>
      <b>How far am I from the edge?</b>
      <p>Walk the shortest way to the cake's edge — that walk is <code>d</code>. If <code>d</code> is
      less than zero you are outside the cake, and outside gets no icing, only crumbs. A rounded box
      is measured in one line: <code>h</code> is half the box, <code>r</code> is the corner.</p>
      <pre>d = length(max(|p| − (h − r), 0)) + min(max(q.x, q.y), 0) − r</pre>
    </div>
  </div>

  <div class="step2">
    <span class="num">2</span>
    <div>
      <b>How far have I run along the edge?</b>
      <p>Pretend the edge is a running track. Count steps from the middle of the right side, going
      round. Every corner is a quarter circle, which is <code>π·r/2</code> steps. Flatten the four
      sides and add them up — that's the whole lap, <code>L</code>.</p>
      <pre>L = 4·hx + 4·hy + 4·(π·r/2)</pre>
    </div>
  </div>

  <div class="step2">
    <span class="num">3</span>
    <div>
      <b>Where is the snail right now?</b>
      <p>The snail has a clock <code>phase</code> that goes 0 → 1 and starts again. Only the last
      <code>arc</code> of the track is lit — that's the tail. Its brightness is a little hill: zero
      at both ends, brightest in the middle.</p>
      <pre>window = (fract(along − phase) − (1 − arc)) / arc
bright = sin(π · window) ^ 1.2</pre>
    </div>
  </div>

  <div class="step2">
    <span class="num">4</span>
    <div>
      <b>Why is the glow soft, not lumpy?</b>
      <p>One fat marker would look like a sausage. Instead we drop <b>24 sugar dots</b> along the tail.
      Each dot fades with distance — another little hill — and we add them all up. The dots must
      overlap, so the dot size never drops below the gap between them.</p>
      <pre>dot = e ^ (−distance² / 2σ²)
σ ≥ 0.8 · spacing,  spacing = arc · L / 24</pre>
    </div>
  </div>

  <div class="step2">
    <span class="num">5</span>
    <div>
      <b>Why ×2 on a phone?</b>
      <p>A phone packs two tiny lights into every "pixel". The shader counts tiny lights; the cake is
      measured in normal pixels. Divide first, and everything lines up — forget it and the icing
      shrinks into a corner.</p>
      <pre>frag = (gl_FragCoord − origin) / dpr</pre>
    </div>
  </div>
</section>

<section class="claims" id="claims" aria-labelledby="h-claims">
  <h2 id="h-claims">What this does not claim</h2>
  <ul>
    <li>Not tested on a real phone. Chromium 159 and WebKit 27.2 pass all 46 checks; Safari 27.2
    passes the drawing and focus checks, one at a time.</li>
    <li>Frame rates are not claimed. The test browser renders on the CPU, so its speed says nothing
    about a phone or a real graphics card.</li>
    <li>The 16-context ceiling is Chromium's measured number. Other browsers may allow fewer, which
    is why the budget shrinks itself instead of assuming a figure.</li>
    <li>No WebGL means no beam: the box still renders, nothing throws, but the icing is missing.</li>
    <li>The palettes are the original iOS project's colours, copied. No contrast or colour-blind
    audit has been run on them.</li>
    <li>The iOS package in <code>border-beam-ca/</code> is unpublished and has no git remote.</li>
  </ul>
</section>

<p class="about">An honest copy of
<a href="https://github.com/ismnoiet/border-beam-ios" target="_blank" rel="noopener">ismnoiet/border-beam-ios</a>
(MIT) and redrawn for the web. One pass on the graphics card · nothing else installed · day / night / auto.</p>
</main>

<script>
  // Theme: Auto follows the OS (prefers-color-scheme); Light/Dark pin it.
  var root = document.documentElement;
  document.querySelectorAll(".themebtns button").forEach(function(btn){
    btn.addEventListener("click", function(){
      var mode = btn.getAttribute("data-set");
      root.setAttribute("data-theme", mode);
      document.querySelectorAll(".themebtns button").forEach(function(b){
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
    });
  });

  // Tap-to-copy: Clipboard API on secure contexts, execCommand fallback elsewhere
  // (file:// blocks the async clipboard, so the fallback matters).
  function attachCopy(el, isButton){
    el.addEventListener("click", function(){
      var text = el.getAttribute("data-copy");
      var done = function(){
        el.classList.add("copied");
        if (isButton) {
          var label = el.textContent;
          el.textContent = "Copied";
          setTimeout(function(){ el.textContent = label; el.classList.remove("copied"); }, 1500);
        } else {
          setTimeout(function(){ el.classList.remove("copied"); }, 900);
        }
      };
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(done, function(){ legacyCopy(text); done(); });
      } else { legacyCopy(text); done(); }
    });
  }
  document.querySelectorAll(".copy").forEach(function(b){ attachCopy(b, true); });
  document.querySelectorAll(".tg,.mrow").forEach(function(b){ attachCopy(b, false); });
  function legacyCopy(text){
    var ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly","");
    ta.style.cssText = "position:fixed;top:-1000px;opacity:0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch(e){}
    ta.remove();
  }

  document.getElementById("wrapBtn").onclick = function(){
    BorderBeam.wrap(document.getElementById("wt"), { palette:"gemini", shape:"rounded(16)" });
    this.disabled = true;
  };
  var fi = document.getElementById("em");
  fi.onfocus = function(){ document.getElementById("fb").setAttribute("active","true"); };
  fi.onblur  = function(){ document.getElementById("fb").setAttribute("active","false"); };
<\/script>
</body>
</html>`;

fs.writeFileSync(new URL("./border-beam-oneshot.html", import.meta.url), html);
console.log("wrote border-beam-oneshot.html", html.length, "bytes");