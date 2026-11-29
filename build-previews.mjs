// Builds previews/*.gif: one short loop per row of the "which spoon" table, so
// each row shows the beam it describes. Frames are rendered with the real
// library (phase frozen per frame), then encoded by ffmpeg.
//
// Run: node build-previews.mjs      (needs ffmpeg on PATH)
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_PW = path.join(HERE, 'node_modules/playwright');
const PW = process.env.PLAYWRIGHT_PATH
  || (fs.existsSync(LOCAL_PW) ? LOCAL_PW
    : '/Users/thiensubs/Documents/KIMI_NIM/aicook_engine/node_modules/playwright');
const { chromium } = createRequire(import.meta.url)(PW);

const FRAMES = 14;
const FPS = 10;

// slug, attributes, box, inner markup, text style
const SPECS = [
  { slug: 'input', attrs: 'style="large" shape="rounded(16)" palette="aurora"',
    w: 200, h: 52, html: 'you@example.com', font: 13, align: 'flex-start' },
  { slug: 'card', attrs: 'style="large" shape="rounded(28)" palette="sunset"',
    w: 200, h: 104, html: '<span class="ln"><b style="font-size:20px">$19</b><span style="opacity:.55"> / month</span></span><span class="ln" style="margin-top:5px;font-size:11px;opacity:.6">Priority support</span>', font: 12 },
  { slug: 'composer', attrs: 'style="large" shape="rounded(26)" palette="spectrum" direction="rightToLeft"',
    w: 224, h: 88, html: '<span class="ln" style="opacity:.55">Message…</span><span class="ln"><span class="chip">Summarize</span><span class="chip">Translate</span></span>', font: 12 },
  { slug: 'avatar', attrs: 'style="small" shape="circle" palette="neon"',
    w: 64, h: 64, html: 'IS', font: 17, center: true, radius: '50%' },
  { slug: 'button', attrs: 'style="small" shape="capsule" palette="sunset"',
    w: 150, h: 44, html: '✦ Upgrade', font: 13, center: true },
  { slug: 'search', attrs: 'style="line" shape="capsule" palette="aurora"',
    w: 190, h: 40, html: '<span style="opacity:.5">⌕</span> Search the docs', font: 12 },
  { slug: 'toast', attrs: 'style="large" shape="capsule" palette="single(#40d980)"',
    w: 168, h: 44, html: '<span style="color:#40d980">✓</span> Saved to library', font: 12, center: true },
  { slug: 'ring', attrs: 'style="large" shape="rounded(24)" palette="silver" intensity="0.9"',
    w: 190, h: 96, html: '<span style="font-size:12px;opacity:.6">still working…</span>', font: 12, center: true },
];

const page = (spec) => `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;background:#0b0e14}
  .stage{width:232px;height:96px;display:grid;place-items:center;overflow:hidden}
  .wk{color:#fff;font:${spec.font}px/1.35 -apple-system,system-ui,sans-serif;
      width:${spec.w}px;height:${spec.h}px;box-sizing:border-box;padding:0 14px;
      display:flex;flex-direction:column;justify-content:center;
      align-items:${spec.center ? 'center' : 'flex-start'};text-align:${spec.center ? 'center' : 'left'}}
  .ln{display:block}
  .chip{display:inline-block;margin-top:5px;margin-right:5px;padding:3px 8px;border-radius:999px;
        background:rgba(255,255,255,.08);font-size:10px;opacity:.85}
</style></head><body>
<div class="stage"><border-beam id="p" ${spec.attrs} surface="#10141c"><div class="wk">${spec.html}</div></border-beam></div>
<script src="/border-beam.js"></script>
</body></html>`;

const outDir = path.join(HERE, 'previews');
fs.mkdirSync(outDir, { recursive: true });

const server = await startServer();
const browser = await chromium.launch({
  args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'],
});

for (const spec of SPECS) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `bb-${spec.slug}-`));
  const ctx = await browser.newContext({ deviceScaleFactor: 2, viewport: { width: 232, height: 96 } });
  const p = await ctx.newPage();
  const res = await p.goto(`${server.base}/__preview/${spec.slug}`);
  if (!res || !res.ok()) throw new Error(`${spec.slug}: page ${res && res.status()}`);
  await p.waitForTimeout(700);

  for (let i = 0; i < FRAMES; i++) {
    await p.evaluate(([ph]) => {
      const el = document.getElementById('p');
      const c = el.__bbctrl;
      c.stop();               // freeze the clock so the frame is what we ask for
      c._alpha = 1;
      c._phase = ph;
      c._render();
    }, [i / FRAMES]);
    await p.locator('.stage').screenshot({ path: path.join(tmp, `${String(i).padStart(3, '0')}.png`) });
  }

  const out = path.join(outDir, `${spec.slug}.gif`);
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-framerate', String(FPS), '-i', path.join(tmp, '%03d.png'),
    '-vf', `scale=180:76:flags=lanczos:force_original_aspect_ratio=decrease,pad=180:76:(ow-iw)/2:(oh-ih)/2:color=#0b0e14,split[a][b];[a]palettegen=max_colors=24:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`,
    '-loop', '0', out,
  ]);
  fs.rmSync(tmp, { recursive: true, force: true });
  const kb = (fs.statSync(out).size / 1024).toFixed(1);
  console.log(`${spec.slug.padEnd(9)} ${kb} KB`);
  await ctx.close();
}

await browser.close();
server.close();

function startServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const url = req.url.split('?')[0];
      if (url.startsWith('/__preview/')) {
        const slug = url.slice('/__preview/'.length);
        const spec = SPECS.find((s) => s.slug === slug);
        if (!spec) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(page(spec));
        return;
      }
      const file = path.join(HERE, url);
      if (!file.startsWith(HERE) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'content-type': file.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve({ base: `http://127.0.0.1:${srv.address().port}`, close: () => srv.close() }));
  });
}
