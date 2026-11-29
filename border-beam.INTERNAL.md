# border-beam — number trace

Every number on the one-shot page, and the command that produced it. If a figure is not written
down here, it does not go on the page. Machine: this Mac, 2026-11-29. Safari 27.2, Chromium
159.0.8154.6 (Playwright), Playwright WebKit 27.2.

## Size of the library

```bash
cd ~/Documents/KIMI_NIM/border-beam
wc -c < border-beam.js                 # 40652  → "40 KB raw"
gzip -9 -c border-beam.js | wc -c       # 12811  → "13 KB gzipped"
```

The page does not hardcode these: `build-oneshot.mjs` measures the file with `fs.statSync` and
`zlib.gzipSync(level 9)` at build time, so the badge cannot go stale.

## Comparison bars (all gzipped, same scale)

```bash
curl -sL https://code.jquery.com/jquery-3.7.1.min.js | gzip -9 | wc -c        # 29545 → 29 KB
curl -sL https://unpkg.com/react@18/umd/react.production.min.js | gzip -9 | wc -c      #  4 KB
curl -sL https://unpkg.com/react-dom@18/umd/react-dom.production.min.js | gzip -9 | wc -c  # 41 KB
```

React + ReactDOM = 45 KB. "One screenshot of this page" = 167 KB: a 430×2000 viewport at
`deviceScaleFactor: 2` of the live one-shot (`live-mobile-top.png`, 171,035 bytes).

## The 16-context ceiling

```bash
cd ~/Documents/KIMI_NIM/aicook_engine
node ctx-limit.mjs      # 14 beams → 14 live; 20 → 16 live / 4 lost; 40 → 16 live / 24 lost
```

## 1000 beams, 13 contexts

```bash
cd ~/Documents/KIMI_NIM/aicook_engine
node stress.mjs 1000    # top/middle/bottom: 12–14 canvases, 0 lost, cap 14
```

The page itself only states the rule ("at most limit − 1, recycled, visible-only"); the stress
number is quoted in the README, not on the page.

## Rendering constants

- arc `0.36` (large/line), `0.5` (small); glow `20 / 4 / 10` px — `border-beam.js` `STYLES`, matched
  line for line against `Sources/BorderBeam/Shaders/BorderBeam.metal` in `ismnoiet/border-beam-ios`.
- 24 sugar dots — `#define K 24` in the fragment shader (`orbitGlowBlobs`).
- "36 % of the lap" = the `arc` value; "half a lap" = 0.5.

## Test results quoted on the page and in the README

```bash
cd ~/Documents/KIMI_NIM/border-beam
node tests/e2e.mjs                      # Chromium 159  → 46/46
ENGINE=webkit node tests/e2e.mjs        # WebKit 27.2   → 46/46
safaridriver -p 4444 &
ENGINE=safari node tests/e2e.mjs "beam draws"    # Safari 27.2 → 2/2
ENGINE=safari node tests/e2e.mjs "focus field"   # Safari 27.2 → 3/3
```

## Rendering check before publishing

```bash
qlmanage -t -s 1400 -o /tmp/bb border-beam-oneshot.html
# plus Playwright screenshots at 390 / 430 / 1100 px wide, light and dark
```

Tag balance is asserted by the suite (`html tag balance`), because a missing `</div>` is invisible in
the source and obvious in a render.

## What is not measured

- Frame rate. The test browser renders on the CPU; its speed says nothing about a phone.
- Anything on a real phone. No device pass has been run.
- Contrast or colour-blind behaviour of the palettes; they are the original project's colours.
