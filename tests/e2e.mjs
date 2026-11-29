#!/usr/bin/env node
/**
 * End-to-end checks for border-beam.
 *
 * Every bug this file covers was a real one:
 *   - the beam drawn at quarter size on Retina (gl_FragCoord vs CSS px)
 *   - the beam tracing the host box instead of the card
 *   - 17+ WebGL contexts silently killing the oldest
 *   - a lazy context never re-granted on focus
 *   - a first frame with dt=0 releasing the beam instantly
 *   - a "search box" that was a div you could not type in
 *
 * Run:  node tests/e2e.mjs
 * Needs Playwright. Point PLAYWRIGHT_PATH at a package dir if it is not in the
 * default location below.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_PW = path.join(HERE, '..', 'node_modules/playwright');
const PW = process.env.PLAYWRIGHT_PATH
  || (fs.existsSync(LOCAL_PW) ? LOCAL_PW
    : '/Users/thiensubs/Documents/KIMI_NIM/aicook_engine/node_modules/playwright');
const { chromium, webkit } = require(PW);
const ENGINE = process.env.ENGINE || 'chromium';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ONLY = process.argv[2] || null;

const results = [];
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/* Poll instead of sleeping: a CI runner is slower than a laptop, and a fixed
 * wait turns a correct page into a flaky failure. */
async function waitFor(fn, ms = 4000, step = 100) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await fn()) return true;
    await new Promise((r) => setTimeout(r, step));
  }
  return false;
}

/* ------------------------------------------------------------------ *
 * A tiny server: static files from the repo + generated pages, so the
 * page is a real origin (file:// blocks the clipboard and some APIs).
 * ------------------------------------------------------------------ */
const virtual = new Map();
const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css' };

function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = req.url.split('?')[0];
      if (virtual.has(url)) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(virtual.get(url));
        return;
      }
      const file = path.join(ROOT, decodeURIComponent(url));
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404); res.end('nope'); return;
      }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

/* ------------------------------------------------------------------ *
 * In-page sampling. Renders synchronously, then readPixels — the only way
 * to see the WebGL buffer (it is cleared after compositing).
 * Returns lit-pixel count, bounding box in CSS px, and how many lit pixels
 * sit in the middle 40% of the box (a beam must hug the edge, not the middle).
 * ------------------------------------------------------------------ */
const SAMPLE = (arg) => {
  const sel = typeof arg === 'object' && arg !== null ? arg.sel : arg;
  const freeze = typeof arg === 'object' && arg !== null && arg.freeze;
  const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
  if (!el) return { error: 'no element' };
  const c = el.__bbctrl;
  if (!c) return { error: 'no controller' };
  if (!c._glc) return { lit: 0, alpha: +c._alpha.toFixed(2), glc: false };
  if (freeze) { c._phase = 0.25; c._alpha = 1; }  // same instant at every dpr
  c._render();
  const glc = c._glc, gl = glc.gl, w = glc.canvas.width, h = glc.canvas.height;
  const px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const box = { w: el.clientWidth, h: el.clientHeight };
  const dpr = box.w ? w / box.w : 1;
  const cx0 = w * 0.3, cx1 = w * 0.7, cy0 = h * 0.3, cy1 = h * 0.7;
  let lit = 0, mid = 0, minX = 1e9, maxX = -1, minY = 1e9, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = px[(y * w + x) * 4 + 3];
      if (a <= 12) continue;
      lit++;
      if (x >= cx0 && x <= cx1 && y >= cy0 && y <= cy1) mid++;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  // gl y grows upwards; convert the bbox to top-down CSS px
  return {
    lit, mid, glc: true, alpha: +c._alpha.toFixed(2), dpr: +dpr.toFixed(2),
    w, h, box,
    bbox: lit ? {
      x0: minX / dpr, x1: maxX / dpr,
      y0: (h - 1 - maxY) / dpr, y1: (h - 1 - minY) / dpr,
    } : null,
  };
};

const page = (n, inner, extra = '') => `<!doctype html><html><head><meta charset="utf-8">
<style>
 body{margin:0;padding:24px;background:#0b0e14;color:#fff;font:14px -apple-system,sans-serif}
 .card{padding:18px;width:300px;min-height:200px;border-radius:16px;background:#12161f}
 .pill{padding:8px 16px;border-radius:999px;background:#12161f;display:inline-block}
</style></head><body>${inner}
<script src="/border-beam.js"${extra}></script><script>
 window.__ready = true;
</script></body></html>`;


/* ------------------------------------------------------------------ *
 * Real Safari. Playwright cannot attach to Safari.app, so this speaks
 * WebDriver to `safaridriver` (needs Develop > Allow Remote Automation,
 * or `sudo safaridriver --enable` once).
 * ------------------------------------------------------------------ */
async function safariPage(endpoint) {
  const base = endpoint;
  const call = async (method, path, body) => {
    let res;
    try {
      res = await fetch(base + path, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(45000),
      });
    } catch (e) {
      throw new Error(`WebDriver ${method} ${path} failed: ${e.message}`);
    }
    const text = await res.text();
    const json = text ? JSON.parse(text) : {};
    if (!res.ok || (json.value && json.value.error)) {
      throw new Error((json.value && json.value.message) || `HTTP ${res.status}`);
    }
    return json.value;
  };
  const session = await call('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'safari' } } });
  const id = session.sessionId;
  const el = async (sel) => {
    const found = await call('POST', `/session/${id}/element`, { using: 'css selector', value: sel });
    return found[Object.keys(found)[0]];
  };
  const api = {
    engine: 'safari',
    async goto(url) { await call('POST', `/session/${id}/url`, { url }); },
    async evaluate(fn, arg) {
      const script = `return (${fn.toString()})(arguments[0]);`;
      return call('POST', `/session/${id}/execute/sync`, { script, args: arg === undefined ? [] : [arg] });
    },
    async waitForTimeout(ms) { await new Promise((r) => setTimeout(r, ms)); },
    async setWindow(w, h) { await call('POST', `/session/${id}/window/rect`, { x: 0, y: 0, width: w, height: h }); },
    async type(sel, text) { await call('POST', `/session/${id}/element/${await el(sel)}/value`, { text }); },
    async value(sel) { return call('GET', `/session/${id}/element/${await el(sel)}/property/value`); },
    async close() { await call('DELETE', `/session/${id}`); },
    __errors: [],
  };
  api.__ctx = { close: () => api.close() };   // same shape as a Playwright context
  return api;
}

async function shot(browser, url, opts = {}) {
  if (ENGINE === 'safari') {
    const p = await safariPage(process.env.SAFARI_URL || 'http://127.0.0.1:4444');
    await p.setWindow(opts.viewport ? opts.viewport.width : 700, opts.viewport ? opts.viewport.height : 900);
    await p.goto(url);
    await p.waitForTimeout(opts.wait == null ? 1200 : opts.wait);
    return p;
  }
  const ctx = await browser.newContext({
    deviceScaleFactor: opts.dpr || 1,
    viewport: opts.viewport || { width: 700, height: 900 },
    reducedMotion: opts.reducedMotion || 'no-preference',
  });
  if (opts.clipboard) {
    await ctx.addInitScript(() => {
      window.__clip = '';
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: (t) => { window.__clip = String(t); return Promise.resolve(); } },
        configurable: true,
      });
    });
  }
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(url);
  await p.waitForTimeout(opts.wait == null ? 1200 : opts.wait);
  p.__errors = errors;
  p.__ctx = ctx;
  return p;
}

/* ------------------------------------------------------------------ */
const SAFARI_SKIP = new Set(['retina dpr 1 vs 2', 'reduce motion', 'demo page furniture',
  'demo fields accept typing']);

async function run() {
  const { server, port } = await serve();
  const base = `http://127.0.0.1:${port}`;
  // Linux CI has no GPU: SwiftShader keeps WebGL working, and recent Chrome
  // needs the explicit "unsafe" opt-in for it.
  const CHROME_ARGS = process.platform === 'linux'
    ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl',
       '--ignore-gpu-blocklist']
    : ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'];
  const browser = ENGINE === 'safari' ? null : ENGINE === 'webkit'
    ? await webkit.launch()
    : await chromium.launch({ args: CHROME_ARGS });
  console.log(browser ? `engine: ${ENGINE} ${browser.version()}` : 'engine: safari (WebDriver)');

  const tests = {
    /* The shader links and draws something at all. */
    async 'beam draws'() {
      virtual.set('/__t/a', page('a', '<border-beam style="large" shape="rounded(16)" palette="spectrum"><div class="card">hi</div></border-beam>'));
      const p = await shot(browser, base + '/__t/a', { wait: 2200 });
      const s = await p.evaluate(SAMPLE, 'border-beam');
      check('beam draws', s.lit > 200, `lit=${s.lit} alpha=${s.alpha}`);
      check('no page errors', p.__errors.length === 0, p.__errors[0] || '');
      await p.__ctx.close();
    },

    /* The Retina bug: same coverage in CSS px at dpr 1 and dpr 2. */
    async 'retina dpr 1 vs 2'() {
      virtual.set('/__t/b', page('b', '<border-beam style="large" shape="rounded(16)" palette="spectrum"><div class="card">hi</div></border-beam>'));
      const out = {};
      for (const dpr of [1, 2]) {
        const p = await shot(browser, base + '/__t/b', { dpr });
        out[dpr] = await p.evaluate(SAMPLE, { sel: 'border-beam', freeze: true });
        await p.__ctx.close();
      }
      const a = out[1], b = out[2];
      check('retina: dpr2 samples at 2x', near(b.dpr, 2, 0.05), `dpr=${b.dpr}`);
      const spanA = a.bbox ? (a.bbox.x1 - a.bbox.x0) : 0;
      const spanB = b.bbox ? (b.bbox.x1 - b.bbox.x0) : 0;
      check('retina: same width coverage', near(spanA, spanB, 40), `dpr1=${spanA.toFixed(0)}px dpr2=${spanB.toFixed(0)}px`);
      check('retina: beam not squashed to a corner', spanB > b.box.w * 0.35, `${spanB.toFixed(0)} of ${b.box.w}px`);
    },

    /* The beam hugs the border; the middle stays empty. */
    async 'beam hugs border'() {
      virtual.set('/__t/c', page('c', '<border-beam style="large" shape="rounded(16)" palette="aurora"><div class="card">hi</div></border-beam>'));
      const p = await shot(browser, base + '/__t/c', { dpr: 2 });
      const s = await p.evaluate(SAMPLE, 'border-beam');
      check('hugs: middle is clear', s.mid === 0, `middle lit=${s.mid} of ${s.lit}`);
      check('hugs: edge is lit', s.lit > 200, `lit=${s.lit}`);
      await p.__ctx.close();
    },

    /* line style sweeps the bottom edge only. */
    async 'line style bottom edge'() {
      virtual.set('/__t/d', page('d', '<border-beam style="line" shape="capsule" palette="aurora"><div class="pill">search</div></border-beam>'));
      const p = await shot(browser, base + '/__t/d', { dpr: 2 });
      const s = await p.evaluate(SAMPLE, 'border-beam');
      const topHalf = s.bbox ? s.bbox.y0 : 0;
      check('line: only the lower half lights up', topHalf > s.box.h * 0.4, `first lit row=${topHalf.toFixed(0)} of ${s.box.h}px`);
      await p.__ctx.close();
    },

    /* active="false" draws nothing; setting it true draws. */
    async 'active toggles the beam'() {
      virtual.set('/__t/e', page('e', '<border-beam id="b" style="large" shape="rounded(16)" palette="neon" active="false"><div class="card">hi</div></border-beam>'));
      const p = await shot(browser, base + '/__t/e');
      const before = await p.evaluate(SAMPLE, '#b');
      await p.evaluate(() => document.getElementById('b').setAttribute('active', 'true'));
      await waitFor(async () => (await p.evaluate(SAMPLE, '#b')).alpha > 0.4);
      const after = await p.evaluate(SAMPLE, '#b');
      check('active=false holds no context', before.glc === false, JSON.stringify(before.glc));
      check('active=true lights up', after.lit > 200 && after.alpha > 0.4, `lit=${after.lit} alpha=${after.alpha}`);
      await p.__ctx.close();
    },

    /* Focus field: off, on, then fade out. */
    async 'focus field lights on focus'() {
      const p = await shot(browser, base + '/border-beam-oneshot.html', { wait: 900 });
      await p.evaluate(() => document.getElementById('fb').scrollIntoView({ block: 'center' }));
      // Wait until the scheduler has SEEN the element: until then setActive() has
      // nothing to resume, and a slow runner would measure an empty canvas.
      await waitFor(() => p.evaluate(() => {
        const c = document.getElementById('fb').__bbctrl;
        return !!(c && c._visible);
      }));
      const off = await p.evaluate(SAMPLE, '#fb');
      // WebDriver has no focus(); typing into the field focuses it as a user would,
      // which also proves the field takes text.
      if (p.type) await p.type('#em', 'a'); else await p.focus('#em');
      await waitFor(async () => (await p.evaluate(SAMPLE, '#fb')).alpha > 0.5);
      const on = await p.evaluate(SAMPLE, '#fb');
      await p.evaluate(() => document.getElementById('em').blur());
      await p.waitForTimeout(400);
      const off2 = await p.evaluate(SAMPLE, '#fb');
      check('focus: dark before focus', off.lit === 0, `lit=${off.lit}`);
      check('focus: lights on focus', on.lit > 200, `lit=${on.lit} alpha=${on.alpha}`);
      check('focus: fades after blur', off2.alpha < on.alpha, `${off2.alpha} < ${on.alpha}`);
      await p.__ctx.close();
    },

    /* The bug the user found: a "search box" you cannot type in. */
    async 'demo fields accept typing'() {
      const p = await shot(browser, base + '/border-beam-oneshot.html', { wait: 900 });
      const inputs = await p.$$('input');
      check('demo: every look-alike field is an input', inputs.length >= 4, `${inputs.length} inputs`);
      const results2 = [];
      for (const sel of ['.srch input', '.srch2 input', '.prompt input', '.neon input']) {
        const el = await p.$(sel);
        if (!el) { results2.push(`${sel}: MISSING`); continue; }
        await el.fill('typing works');
        const v = await el.inputValue();
        results2.push(`${sel}=${v === 'typing works' ? 'ok' : 'DEAD'}`);
      }
      check('demo: fields accept typing', results2.every((r) => r.endsWith('ok')), results2.join(' '));
      await p.__ctx.close();
    },

    /* Context budget at 40 and 300 beams. */
    async 'context budget holds'() {
      for (const [n, pooled] of [[40, false], [300, false], [300, true]]) {
        const tag = pooled ? 'pool style="small" shape="capsule" palette="aurora"' : 'style="large" shape="rounded(16)" palette="spectrum"';
        const rows = Array.from({ length: n }, (_, i) =>
          `<border-beam ${tag}><div class="pill">b${i}</div></border-beam>`).join('');
        virtual.set('/__t/f', page('f', rows));
        const p = await shot(browser, base + '/__t/f', { wait: 1200 });
        const info = await p.evaluate(() => {
          const canvases = [];
          document.querySelectorAll('canvas').forEach((c) => canvases.push(c));
          document.querySelectorAll('border-beam').forEach((el) => {
            const c = el.shadowRoot && el.shadowRoot.querySelector('canvas');
            if (c) canvases.push(c);
          });
          let lost = 0;
          canvases.forEach((c) => { const gl = c.getContext('webgl'); if (gl && gl.isContextLost()) lost++; });
          const pool = window.BorderBeam.pool;
          const pooledDrawing = pool ? pool.items.filter((i) => i._alpha > 0.5).length : 0;
          return { canvases: canvases.length, lost, live: BorderBeam.liveContexts,
                   cap: BorderBeam.contextCap, pooledDrawing };
        });
        const label = `${n} ${pooled ? 'pooled' : 'plain'} beams`;
        check(`${label}: nothing evicted`, info.lost === 0, `lost=${info.lost}`);
        check(`${label}: at most cap contexts`, info.canvases <= info.cap, `${info.canvases} of cap ${info.cap}`);
        check(`${label}: keeps drawing`, pooled ? info.pooledDrawing > 0 : info.live > 0,
          pooled ? `drawing=${info.pooledDrawing}` : `live=${info.live}`);
        if (pooled) check(`${label}: pooled uses 1 canvas`, info.canvases === 1, `${info.canvases}`);
        await p.__ctx.close();
      }
    },

    /* Reduce Motion: visible but still. */
    async 'reduce motion'() {
      virtual.set('/__t/g', page('g', '<border-beam style="large" shape="rounded(16)" palette="aurora"><div class="card">hi</div></border-beam>'));
      const p = await shot(browser, base + '/__t/g', { reducedMotion: 'reduce' });
      const a = await p.evaluate(SAMPLE, 'border-beam');
      const ph1 = await p.evaluate(() => document.querySelector('border-beam').__bbctrl._phase);
      await p.waitForTimeout(400);
      const ph2 = await p.evaluate(() => document.querySelector('border-beam').__bbctrl._phase);
      check('reduce motion: beam still visible', a.lit > 200, `lit=${a.lit}`);
      check('reduce motion: the clock is stopped', ph1 === ph2, `${ph1} -> ${ph2}`);
      await p.__ctx.close();
    },

    /* Page furniture: no sideways scroll on a phone, copy writes the URL. */
    async 'demo page furniture'() {
      const p = await shot(browser, base + '/border-beam-oneshot.html', {
        viewport: { width: 390, height: 844 }, wait: 900, clipboard: true,
      });
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check('demo: no sideways scroll at 390px', overflow <= 1, `overflow=${overflow}px`);
      await p.click('.copy');
      await p.waitForTimeout(150);
      const clip = await p.evaluate(() => window.__clip || '');
      check('demo: copy writes the link', /https?:\/\/.+border-beam/.test(clip), clip.slice(0, 60));
      await p.__ctx.close();
    },

    /* The published-page standard: metadata, one section per claim, a
     * "what this does not claim" block, and balanced tags. */
    async 'page follows the chapter standard'() {
      const p = await shot(browser, base + '/border-beam-oneshot.html', { wait: 900 });
      const m = await p.evaluate(() => {
        const content = (sel) => { const el = document.querySelector(sel); return el ? el.content : ''; };
        const sections = [...document.querySelectorAll('main > section')].map((sec) => ({
          id: sec.id,
          labelled: sec.getAttribute('aria-labelledby'),
          heading: sec.querySelector('h2') ? sec.querySelector('h2').id : '',
        }));
        return {
          desc: content('meta[name="description"]'),
          ogTitle: content('meta[property="og:title"]'),
          ogDesc: content('meta[property="og:description"]'),
          ogImage: content('meta[property="og:image"]'),
          sections,
          claims: document.querySelectorAll('#claims li').length,
          title: document.title,
        };
      });
      check('standard: meta description', m.desc.length > 40, `${m.desc.length} chars`);
      check('standard: og:title + og:description', m.ogTitle.length > 0 && m.ogDesc.length > 0, '');
      check('standard: og:image absolute', /^https:\/\//.test(m.ogImage), m.ogImage);
      check('standard: one section per claim', m.sections.length >= 7, `${m.sections.length} sections`);
      check('standard: sections are labelled',
        m.sections.every((s) => s.id && s.labelled === `h-${s.id}` && s.heading === `h-${s.id}`),
        m.sections.map((s) => `${s.id}:${s.heading || 'NO-H2'}`).join(' '));
      check('standard: does-not-claim block', m.claims >= 4, `${m.claims} items`);
      await p.__ctx.close();
    },

    /* Transparency: the source page must show the hash of the file it links to,
     * and the listing must be the whole file. */
    async 'source page matches the served file'() {
      const p = await shot(browser, base + '/border-beam-source.html', { wait: 700 });
      const out = await p.evaluate(async () => {
        const shown = (document.querySelector('.hash') || {}).textContent || '';
        const res = await fetch('/border-beam.js');
        const buf = await res.arrayBuffer();
        const dig = await crypto.subtle.digest('SHA-256', buf);
        const hex = [...new Uint8Array(dig)].map((b) => b.toString(16).padStart(2, '0')).join('');
        return {
          shown: shown.trim(),
          hex,
          lines: document.querySelectorAll('pre.code .l').length,
          text: document.body.innerText,
        };
      });
      const fileLines = fs.readFileSync(path.join(ROOT, 'border-beam.js'), 'utf8').split('\n').length;
      check('source: page hash equals the served file', out.shown === out.hex,
        `${out.shown.slice(0, 12)}… vs ${out.hex.slice(0, 12)}…`);
      check('source: listing is the whole file', out.lines === fileLines, `${out.lines} of ${fileLines} lines`);
      check('source: version and licence shown', /1\.2\.0/.test(out.text) && /MIT/.test(out.text), '');
      check('source: says it is not an audit', /not a security audit/i.test(out.text), '');
      await p.__ctx.close();
    },

    /* Every row of the matrix shows the thing it describes. */
    async 'matrix previews load'() {
      const p = await shot(browser, base + '/border-beam-oneshot.html', { wait: 800 });
      await p.evaluate(() => document.querySelector('#matrix').scrollIntoView());
      const rows = await p.evaluate(async () => {
        const imgs = [...document.querySelectorAll('.matrix .pv')];
        await Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => {
          i.addEventListener('load', r, { once: true });
          i.addEventListener('error', r, { once: true });
        }))));
        return imgs.map((i) => ({
          src: i.getAttribute('src'), w: i.naturalWidth, h: i.naturalHeight,
        }));
      });
      const broken = rows.filter((r) => !r.w);
      check('previews: one per matrix row', rows.length === 8, `${rows.length} previews`);
      check('previews: every gif decodes', broken.length === 0,
        broken.map((b) => b.src).join(' ') || rows.map((r) => `${r.w}x${r.h}`).join(' '));
      await p.__ctx.close();
    },

    async 'html tag balance'() {
      const html = fs.readFileSync(path.join(ROOT, 'border-beam-oneshot.html'), 'utf8');
      for (const tag of ['div', 'section', 'main', 'header', 'pre', 'table', 'ul']) {
        const open = (html.match(new RegExp(`<${tag}[ >]`, 'g')) || []).length;
        const close = (html.match(new RegExp(`</${tag}>`, 'g')) || []).length;
        check(`html: <${tag}> balanced`, open === close, `${open} open / ${close} close`);
      }
    },

    /* The MATH section and kitchen copy are on the page. */
    async 'math and wording present'() {
      const p = await shot(browser, base + '/border-beam-oneshot.html', { wait: 600 });
      const txt = await p.evaluate(() => document.body.innerText);
      check('page: math section present', /math, for small cooks/i.test(txt), '');
      check('page: formula shown', /fract\(along/.test(txt) && /σ/.test(txt), '');
      check('page: kitchen wording', /Which spoon for which soup/i.test(txt) && /wrap your cake in icing/i.test(txt), '');
      const order = await p.evaluate(() => {
        const t = document.body.innerText.toLowerCase();
        return { usage: t.indexOf('how to cook it'), math: t.indexOf('math, for small cooks') };
      });
      check('page: usage sits above the math', order.usage > -1 && order.math > -1 && order.usage < order.math,
        `usage@${order.usage} math@${order.math}`);
      await p.__ctx.close();
    },
  };

  for (const [name, fn] of Object.entries(tests)) {
    if (ONLY && !name.includes(ONLY)) continue;
    if (ENGINE === 'safari' && SAFARI_SKIP.has(name)) continue;
    if (process.env.VERBOSE) console.log(`> ${name}`);
    try { await fn(); } catch (e) { check(name, false, String(e).split('\n')[0]); }
  }

  if (browser) await browser.close();
  server.close();

  const bad = results.filter((r) => !r.ok);
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  — ' + r.detail : ''}`);
  console.log(`\n${results.length - bad.length}/${results.length} checks passed`);
  process.exit(bad.length ? 1 : 0);
}

run().catch((e) => {
  const msg = String(e && e.message ? e.message : e);
  if (ENGINE === 'safari' && /session|connect|launch/i.test(msg)) {
    console.error('Safari is not accepting automation yet:\n  ' + msg.split('\n')[0]);
    console.error('Enable it once: sudo safaridriver --enable (admin password),');
    console.error('or Safari > Settings > Advanced > Show features for web developers,');
    console.error('then Develop > Allow Remote Automation. Start the driver with: safaridriver -p 4444');
  } else {
    console.error(e);
  }
  process.exit(1);
});
