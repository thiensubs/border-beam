# border-beam

[![checks](https://github.com/thiensubs/border-beam/actions/workflows/ci.yml/badge.svg)](https://github.com/thiensubs/border-beam/actions/workflows/ci.yml)

A shiny icing that runs around any box you like. One file, no helpers to install.

It is a faithful web copy of [ismnoiet/border-beam-ios](https://github.com/ismnoiet/border-beam-ios)
(MIT), redrawn for the browser. One pass on the graphics card. No helpers, no fonts, no images.

- **40 KB** raw, **13 KB** gzipped — measured, not estimated.
- Day / night / auto, following the system.
- Handles many beams at once. Browsers only allow ~16 live WebGL contexts, so the library keeps its
  own budget (see *The math*, step 6) and recycles instead of dying.

Source lives here: **github.com/thiensubs/border-beam**.

**Demo — open it on a phone.** The address, in a block you can copy:

```
https://app8601830087.tgcloud.ai/s/border-beam-oneshot
```

## Put it on a page

```html
<script src="https://app8601830087.tgcloud.ai/s/border-beam.js"></script>

<border-beam style="large" shape="rounded(16)" palette="aurora">
  <div class="card">anything you like</div>
</border-beam>
```

Or ice a cake you already baked:

```js
BorderBeam.wrap(document.querySelector(".card"), { palette: "aurora", shape: "rounded(16)" });
```

> There is an unrelated package called `border-beam` on npm. This library is **not** that one and
> is not published to npm: install it with the script tag above, or from the tarball attached to the
> [latest release](https://github.com/thiensubs/border-beam/releases/latest).

Live demo (all the examples, tap-to-copy snippets, and this math with pictures):
<https://app8601830087.tgcloud.ai/s/border-beam-oneshot.html>

## What you can say

| word | means |
|---|---|
| `style` | `large` — a long trail all the way round (36 % of the lap, 20 px glow) · `small` — a tight ring (half a lap, 4 px glow) · `line` — only the bottom edge, like an underline |
| `shape` | `rounded(16)`, `capsule`, `circle`. It must match your box's CSS border-radius, or the icing floats off the edge. `circle` only on a square box. |
| `palette` | `colorful` `gemini` `spectrum` `neon` `sunset` `aurora` `silver` `muted` `mono`, `single(#hex)`, or `#hex,#hex,…` |
| `direction` | `leftToRight` (default) or `rightToLeft` |
| `intensity`, `speed`, `arc`, `glow` | brightness, speed multiplier, trail length, glow reach in px |
| `active` | `false` parks it: no frames, and no graphics context held |
| `pool` | draw into one shared canvas instead of owning a context — for many small beams |
| `surface`, `no-border`, `radius` | background fill, drop the hairline, override the corner |

`BorderBeam.contextCap` / `liveContexts` report the budget; `BorderBeam.pool` is the shared canvas.

## Which spoon for which soup

Each row is that row's beam, recorded from this library:

| what you cook | trail · style | plate · shape | sprinkles · palette |
|---|---|---|---|
| <img src="https://raw.githubusercontent.com/thiensubs/border-beam/main/previews/input.gif" width="180" height="76" alt="the input beam"><br>an input that lights while you type | `large` | `rounded(16)` | `aurora` |
| <img src="https://raw.githubusercontent.com/thiensubs/border-beam/main/previews/card.gif" width="180" height="76" alt="the card beam"><br>a pricing or feature card | `large` | `rounded(28)` | `sunset` |
| <img src="https://raw.githubusercontent.com/thiensubs/border-beam/main/previews/composer.gif" width="180" height="76" alt="the composer beam"><br>a prompt box or chat composer | `large` + `rightToLeft` | `rounded(26)` | `spectrum` |
| <img src="https://raw.githubusercontent.com/thiensubs/border-beam/main/previews/avatar.gif" width="180" height="76" alt="the avatar beam"><br>an avatar or tiny control (square!) | `small` | `circle` | `neon` |
| <img src="https://raw.githubusercontent.com/thiensubs/border-beam/main/previews/button.gif" width="180" height="76" alt="the button beam"><br>a pill button | `small` | `capsule` | `sunset` |
| <img src="https://raw.githubusercontent.com/thiensubs/border-beam/main/previews/search.gif" width="180" height="76" alt="the search beam"><br>a search field underlined | `line` | `capsule` | `aurora` |
| <img src="https://raw.githubusercontent.com/thiensubs/border-beam/main/previews/toast.gif" width="180" height="76" alt="the toast beam"><br>a toast or status chip | `large` | `capsule` | `single(#40d980)` |
| <img src="https://raw.githubusercontent.com/thiensubs/border-beam/main/previews/ring.gif" width="180" height="76" alt="the ring beam"><br>a slow “still working” ring | `large` | `rounded(24)` | `silver` (speed 0.5) |

(Previews are 180×76 GIFs in [`previews/`](previews), about 120 KB for all eight. Regenerate with
`npm run previews` — needs `ffmpeg`.)

## The math, for small cooks

**1. How far am I from the edge?** Walk the shortest way to the edge — that walk is `d`. Less than
zero means you are outside the cake, and outside gets no icing, only crumbs.

```
d = length(max(|p| − (h − r), 0)) + min(max(q.x, q.y), 0) − r
```

**2. How far have I run along the edge?** Treat the edge as a running track. Count steps from the
middle of the right side, going round; each corner is a quarter circle, `π·r/2` steps.

```
L = 4·hx + 4·hy + 4·(π·r/2)
```

**3. Where is the snail right now?** It has a clock `phase` that loops 0 → 1. Only the last `arc` of
the track is lit — the tail. Brightness is a hill: zero at both ends, brightest in the middle.

```
window = (fract(along − phase) − (1 − arc)) / arc
bright = sin(π · window) ^ 1.2
```

**4. Why is the glow soft, not lumpy?** One fat marker would look like a sausage. Drop 24 sugar dots
along the tail instead. Each fades with distance. They overlap, so there are no gaps.

```
dot = e ^ (−distance² / 2σ²)
σ ≥ 0.8 · spacing,   spacing = arc · L / 24
```

**5. Why ×2 on a phone?** A phone packs two tiny lights into every “pixel”. The shader counts tiny
lights; the cake is measured in normal pixels. Divide first, then everything lines up. Forget it and
the icing shrinks into a corner — that was a real bug here.

```
frag = (gl_FragCoord − origin) / dpr
```

**6. Why a budget?** Browsers keep only ~16 graphics contexts alive. The 17th silently kills the
oldest, which would blank someone else's beam. So: at most `limit − 1` contexts, only for elements
near the viewport, oldest recycled first, and an unexpected eviction lowers the cap. Measured: 1000
beams → 13 contexts, none lost.

## In this repo

| file | what it is |
|---|---|
| `border-beam.js` | the whole library — one file, unminified, 911 lines |
| `build-oneshot.mjs` | builds the demo page (`border-beam-oneshot.html`) with the library inlined |
| `build-source.mjs` | builds the source page: line listing + SHA-256 of the served file |
| `tests/e2e.mjs` | 50 end-to-end checks over real pixels; Chromium, WebKit, or Safari |
| `border-beam.INTERNAL.md` | every number on the demo page, and the command that produced it |
| `examples/demo.html` | the smallest possible page that uses the library |
| `previews/*.gif` | eight short loops, one per row of the matrix — rendered from the real library |
| `build-previews.mjs` | regenerates those GIFs (needs `ffmpeg` on PATH) |

```bash
node build-oneshot.mjs     # → border-beam-oneshot.html
node build-source.mjs      # → border-beam-source.html
```

Both outputs are generated and git-ignored; the CDN serves them.

## Checks

```bash
node tests/e2e.mjs                 # all checks, Chromium
ENGINE=webkit node tests/e2e.mjs   # all checks, WebKit (= Safari's engine)
node tests/e2e.mjs retina          # only the ones whose name matches
```

The suite renders and reads real pixels (`readPixels` right after a draw — the WebGL buffer is
cleared after compositing). It needs Playwright; set `PLAYWRIGHT_PATH` to the package directory if
it is not at the default path in `tests/e2e.mjs`. For the WebKit run, install that engine once:

```bash
npx playwright install webkit      # 89 MB, lands in ~/Library/Caches/ms-playwright
```

The real browser is a third leg. It speaks WebDriver to `safaridriver`:

```bash
safaridriver -p 4444 &                 # needs Develop > Allow Remote Automation once
ENGINE=safari node tests/e2e.mjs "focus field"
```

Safari takes 30–60 s to open a session, so run it filtered rather than as the whole suite. Checks
that need a chosen `devicePixelRatio`, Reduce Motion emulation or the clipboard are skipped there.
Verified in Safari 27.2 on this machine: `beam draws` 2/2 and `focus field` 3/3.

Playwright's WebKit is **not** Safari.app. It is the same engine (27.2 here) in its own build, so it
is strong evidence. But it is not the browser on your phone. To drive the real Safari you need
`safaridriver --enable` (admin password), or Safari → Settings → Advanced → *Show features for web
developers*, then Develop → *Allow Remote Automation*. Playwright cannot attach to it.

What it covers, each because it broke once:

- the beam draws at all, and no page errors
- Retina: same coverage at dpr 1 and dpr 2 with the clock frozen
- the beam hugs the edge; the middle of the box stays clear
- `line` lights only the lower half
- `active="false"` holds no context and draws nothing
- the focus field: dark → lit on focus → fades on blur
- the demo's look-alike fields are real inputs that accept typing
- 40 / 300 plain beams and 300 pooled beams: nothing evicted, contexts ≤ cap, still drawing
- `prefers-reduced-motion`: visible but the clock is stopped
- the page does not scroll sideways at 390 px
- the copy button writes the URL
- the MATH section and the kitchen wording are present

## CI

Every push and pull request runs `.github/workflows/ci.yml`:

- **static** — both pages build from source, and `VERSION`, `border-beam.js`, `package.json` and the
  newest `CHANGELOG.md` heading must all carry the same number.
- **e2e (chromium)** and **e2e (webkit)** — the full 50-check suite, with Playwright pinned in
  `package-lock.json`. The runner has no GPU, so Chromium runs on SwiftShader and the suite still
  reads real pixels.

The same commands locally:

```bash
npm ci
npx playwright install chromium      # or webkit
npm test                             # ENGINE=webkit npm test for the other engine
node scripts/check-versions.mjs
```

## Build the files a CDN needs

```bash
npm run build        # node build-oneshot.mjs && node build-source.mjs
```

Four files come out, and nothing else ships:

| file | served as | what it is |
|---|---|---|
| `border-beam.js` | the library | the only file a consumer loads |
| `border-beam-oneshot.html` | the demo | self-contained — the library is inlined |
| `border-beam-source.html` | the source page | the listing and the SHA-256 of `border-beam.js` |
| `border-beam-cover.png` | `og:image` | 1200×630 preview for link cards |

Upload the four side by side: the source page's hash check and the `og:` tags assume they share one
directory. The demo address near the top of this file is one deployment of exactly these files.

## What this does not claim

- Chromium 159 and Playwright WebKit 27.2: 32/32 each. Real Safari 27.2: the core checks
  (drawing, focus) pass, run one at a time. No real phone pass yet.
- Headless Chromium renders on the CPU (SwiftShader): frame rates there are meaningless.
- The context limit (16) is Chromium's measured number. Other browsers may differ, which is why the
  budget heals downwards instead of assuming a number.
