# Changelog

## 1.2.0 — 2026-11-29

- Fix: the `style` preset was silently lost. `shape`/`surface` write `--bb-radius` through the
  element's CSS `style` attribute, which is the same attribute the library read as the preset name,
  so every beam fell back to `large`. A preset is now accepted only when the value is a real preset
  name, and it is captured before the CSS write.
- Fix: an inactive beam released its context on the first frame (`dt = 0` never started the fade).
- Fix: `setActive(true)` on an on-screen element never re-acquired a context; it no longer waits for
  an intersection change that will not come.
- Fix: the demo's two "Search" pills were plain text; they are real `<input type="search">` now.
- Docs: kitchen-voice copy, a five-step "math for small cooks" section, README with the same math,
  `border-beam.INTERNAL.md` tracing every number.
- Tests: `tests/e2e.mjs`, 33 checks over real pixels; `ENGINE=webkit` and `ENGINE=safari` legs.
- Page: section semantics (`<header>` + one `<section>` per claim), `description` and `og:` tags,
  a mandatory "what this does not claim" block, and a 1200×630 cover image.

## 1.1.0 — 2026-11-28

- Context budget: at most `limit − 1` live WebGL contexts, granted only near the viewport, LRU
  recycled, self-healing when a browser evicts one.
- Shared pool (`pool` attribute): many small beams draw into one viewport-fixed canvas, via a new
  `uOrigin` uniform.
- Fix: `gl_FragCoord` is in backing pixels, `uSize` in CSS pixels; the shader now divides by `uDpr`.
- Fix: palette texture moved from the GL context to the controller (one context, many palettes).

## 1.0.0 — 2026-11-28

- First web port of `ismnoiet/border-beam-ios`: WebGL fragment shader, Shadow DOM element,
  `BorderBeam.wrap()`, palettes `colorful gemini spectrum neon sunset aurora silver mono single()`.
