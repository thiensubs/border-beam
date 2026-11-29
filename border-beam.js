/*!
 * <border-beam> — an animated glowing border for the web.
 *
 * A faithful port of ismnoiet/border-beam-ios (MIT). The original draws the
 * whole beam in one Metal `colorEffect` pass; this port runs the same math in a
 * WebGL fragment shader, so it is also a single GPU pass — no blur layers, no
 * per-frame gradient rebuilds. The SDF rounded-box, the perimeter parameter
 * (distance ALONG the edge, so beam ends stay perpendicular to the border and
 * the glow never fans inward), and the chain-of-Gaussian-blobs glow are all
 * ported line-for-line from BorderBeam.metal.
 *
 * Mounts via Shadow DOM: the beam is a decorative overlay that wraps EXISTING
 * content, which an iframe cannot do (a frame is a separate document). Shadow
 * DOM keeps the beam's CSS/keyframes encapsulated so it never leaks into or
 * collides with the host page, while still sitting in the page origin so it can
 * position around any element. It is trusted, decorative code with no
 * LLM-generated JS and no data, so there is nothing to sandbox.
 *
 * Usage — wrap anything:
 *   <border-beam shape="rounded(16)" palette="aurora">
 *     <input placeholder="you@example.com">
 *   </border-beam>
 * Or wrap an existing element from JS:
 *   BorderBeam.wrap(document.querySelector('.my-card'), { palette: 'sunset' });
 *
 * Attributes: style=large|small|line, shape=rounded(r)|capsule|circle,
 * palette=<name>|#hex,..., direction=leftToRight|rightToLeft, intensity=0..1,
 * speed=0..n, arc=0..1, glow=px, active=true|false, surface=#hex (fill), no-border
 */

(function (global) {
  'use strict';

  /* ------------------------------------------------------------------ *
   * Palettes — ported verbatim from BeamConfiguration.swift.
   * ------------------------------------------------------------------ */
  var PALETTES = {
    colorful: [[0.25, 0.85, 0.45], [0.20, 0.60, 0.95], [0.70, 0.35, 0.95], [1.00, 0.35, 0.65], [1.00, 0.65, 0.25]],
    gemini:   [[0.26, 0.52, 0.96], [0.61, 0.45, 0.80], [0.92, 0.26, 0.21], [0.98, 0.55, 0.20], [0.98, 0.74, 0.02], [0.20, 0.66, 0.33]],
    spectrum: [[0.26, 0.50, 0.96], [0.25, 0.70, 0.90], [0.25, 0.82, 0.85], [0.25, 0.78, 0.40], [0.98, 0.74, 0.20], [0.98, 0.52, 0.22], [0.92, 0.28, 0.25]],
    neon:     [[0.00, 0.90, 1.00], [0.30, 0.40, 1.00], [0.85, 0.20, 1.00], [1.00, 0.20, 0.60]],
    sunset:   [[1.00, 0.78, 0.30], [1.00, 0.50, 0.30], [1.00, 0.30, 0.45], [0.70, 0.30, 0.90]],
    aurora:   [[0.30, 1.00, 0.70], [0.20, 0.80, 1.00], [0.50, 0.40, 1.00], [0.90, 0.50, 1.00]],
    silver:   [[0.75, 0.80, 1.00, 0.2], [0.90, 0.93, 1.00], [0.75, 0.80, 1.00, 0.2]],
    // Muted tones of the original's "Ask Anything" card: orange -> red -> mauve ->
    // lavender -> blue -> cyan-blue -> teal along the border. Dim and soft on purpose.
    muted:    [[0.80, 0.52, 0.30], [0.82, 0.30, 0.30], [0.78, 0.42, 0.55], [0.58, 0.52, 0.78],
               [0.26, 0.46, 0.76], [0.22, 0.58, 0.72], [0.22, 0.66, 0.60]],
    mono:     [[1, 1, 1, 0.25], [1, 1, 1, 0.9], [1, 1, 1, 0.25]]
  };

  /* Style presets, matched to BorderBeamModifier.swift: arc (comet length as a
   * fraction of the lap) is 0.36 for large/line and 0.5 for small; glow reach
   * is 20 / 4 / 10 px respectively. `.line` sweeps the bottom edge. */
  var STYLES = {
    large: { arc: 0.36, glow: 20, line: false },
    small: { arc: 0.50, glow: 4, line: false },
    line:  { arc: 0.36, glow: 10, line: true }
  };

  var TIMING = { rotateDuration: 2.4, lineDuration: 2.0, fade: 0.6 };

  var MAX_COLORS = 8;

  /* ------------------------------------------------------------------ *
   * Fragment shader — a line-for-line port of BorderBeam.metal's
   * `borderBeam` stitchable + its helpers.
   * ------------------------------------------------------------------ */
  var VERT = [
    'attribute vec2 aPos;',
    'void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }'
  ].join('\n');

  var FRAG = [
    'precision highp float;',
    '#define PI 3.141592653589793',
    '#define K 24',
    'uniform vec2  uSize;',        // view size in CSS px
    'uniform float uRadius;',      // corner radius, clamped to half shortest side
    'uniform float uPhase;',       // 0..1, loops
    'uniform float uDirection;',   // +1 clockwise, -1 counter-clockwise
    'uniform float uMode;',        // 0 = orbit, 1 = sweep one edge
    'uniform float uSide;',        // mode 1: 1 top, 2 bottom, 3 left, 4 right
    'uniform float uArc;',         // comet length as a fraction of the lap
    'uniform float uGlow;',        // soft glow reach in px
    'uniform float uIntensity;',   // overall brightness 0..1
    'uniform float uDpr;',         // device pixel ratio: gl_FragCoord is backing px
    'uniform vec2  uOrigin;',      // viewport origin in backing px (shared pool); 0,0 otherwise
    // Palette is a 1×N texture, not a uniform array: WebGL1 (GLSL ES 1.00)
    // forbids indexing a uniform array with a runtime-derived index ("Index
    // expression can only contain const or loop symbols"), and the beam's
    // palette lookup is inherently dynamic. A texture unit has no such limit,
    // and LINEAR filtering reproduces the original's mix(c[i], c[i+1], f)
    // exactly. uPalN is the colour count.
    'uniform sampler2D uPalette;',
    'uniform float uPalN;',

    // Signed distance to a rounded box centred at the origin (negative inside).
    'float sdRoundedBox(vec2 p, vec2 hs, float r){',
    '  vec2 q = abs(p) - (hs - r);',
    '  return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - r;',
    '}',

    // Position along the border, clockwise from the right-edge midpoint, 0..1.
    // Distance ALONG the edge (not the angle) keeps beam ends perpendicular.
    'float perimeterParam(vec2 p, vec2 hs, float r){',
    '  vec2 ih = max(hs - r, vec2(0.0));',
    '  float q = PI * r * 0.5;',
    '  float L = 4.0*ih.x + 4.0*ih.y + 4.0*q;',
    '  float baseBL = ih.y + q + 2.0*ih.x;',
    '  float baseL  = baseBL + q;',
    '  float baseTL = baseL + 2.0*ih.y;',
    '  float baseTR = baseTL + q + 2.0*ih.x;',
    '  vec2 ap = abs(p);',
    '  float s;',
    '  if (ap.x > ih.x && ap.y > ih.y) {',
    '    vec2 v = ap - ih;',
    '    float ang = atan(v.y, v.x);',
    '    if (p.x >= 0.0 && p.y >= 0.0)      { s = ih.y + r*ang; }',
    '    else if (p.x < 0.0 && p.y >= 0.0)  { s = baseBL + r*(PI*0.5 - ang); }',
    '    else if (p.x < 0.0)                { s = baseTL + r*ang; }',
    '    else                               { s = baseTR + r*(PI*0.5 - ang); }',
    '  } else if ((hs.x - ap.x) < (hs.y - ap.y)) {',
    '    if (p.x >= 0.0) { s = p.y >= 0.0 ? p.y : L + p.y; }',
    '    else            { s = baseL + (ih.y - p.y); }',
    '  } else {',
    '    if (p.y >= 0.0) { s = ih.y + q + (ih.x - p.x); }',
    '    else            { s = baseTL + q + (p.x + ih.x); }',
    '  }',
    '  return fract(s / max(L, 0.001));',
    '}',

    // Linear blend across the palette texture (1×N RGBA, LINEAR filtering).
    // Sampling at (x + 0.5)/N — where x = t·(N−1) — lands between texel i and
    // i+1 centres, so the GPU interpolates exactly the original's
    // mix(c[i], c[i+1], frac(x)). t in 0..1.
    'vec4 samplePalette(float t){',
    '  if (uPalN < 0.5) { return vec4(1.0); }',
    '  if (uPalN < 1.5) { return texture2D(uPalette, vec2(0.5, 0.5)); }',
    '  float x = clamp(t, 0.0, 1.0) * (uPalN - 1.0);',
    '  float u = (x + 0.5) / uPalN;',
    '  return texture2D(uPalette, vec2(u, 0.5));',
    '}',

    // Inverse of perimeterParam: the border point at arc-length s (px).
    'vec2 boundaryPoint(float s, vec2 hs, float r){',
    '  vec2 ih = max(hs - r, vec2(0.0));',
    '  float q = PI * r * 0.5;',
    '  float L = 4.0*ih.x + 4.0*ih.y + 4.0*q;',
    '  s = s - L * floor(s / max(L, 0.001));',
    '  float l;',
    '  l = ih.y;       if (s < l) { return vec2(hs.x, s); }                                        s -= l;',
    '  l = q;          if (s < l) { float a = s/r;             return vec2( ih.x,  ih.y) + r*vec2(cos(a), sin(a)); } s -= l;',
    '  l = 2.0*ih.x;   if (s < l) { return vec2(ih.x - s, hs.y); }                              s -= l;',
    '  l = q;          if (s < l) { float a = PI*0.5 + s/r;     return vec2(-ih.x,  ih.y) + r*vec2(cos(a), sin(a)); } s -= l;',
    '  l = 2.0*ih.y;   if (s < l) { return vec2(-hs.x, ih.y - s); }                             s -= l;',
    '  l = q;          if (s < l) { float a = PI + s/r;          return vec2(-ih.x, -ih.y) + r*vec2(cos(a), sin(a)); } s -= l;',
    '  l = 2.0*ih.x;   if (s < l) { return vec2(-ih.x + s, -hs.y); }                            s -= l;',
    '  l = q;          if (s < l) { float a = PI*1.5 + s/r;      return vec2( ih.x, -ih.y) + r*vec2(cos(a), sin(a)); } s -= l;',
    '  return vec2(hs.x, -ih.y + s);',
    '}',

    // Soft glow of the orbiting beam = a chain of round Gaussian blobs laid
    // along the beam's path on the border. Never asks "which edge is nearest",
    // so it cannot make seams; corners come out round on any shape.
    'vec4 orbitGlowBlobs(vec2 p, float dist, vec2 hs, float r, float phase, float direction,',
    '                    float arc, float sigmaBase){',
    '  vec2 ih = max(hs - r, vec2(0.0));',
    '  float q = PI * r * 0.5;',
    '  float L = 4.0*ih.x + 4.0*ih.y + 4.0*q;',
    '  float delta = arc * L / float(K);',
    '  float sigma = max(sigmaBase, 0.8 * delta);',
    '  if (dist > 3.0 * sigma) { return vec4(0.0); }',
    '  float inv2s2 = 0.5 / (sigma * sigma);',
    '  float norm = delta / (sigma * 2.50663);',
    '  float start = 1.0 - arc;',
    '  vec4 acc = vec4(0.0);',
    '  for (int k = 0; k < K; k++) {',
    '    float t = (float(k) + 0.5) / float(K);',
    '    float sp = fract(start + t * arc + direction * phase);',
    '    vec2 pt = boundaryPoint(sp * L, hs, r);',
    '    vec2 dv = p - pt;',
    '    float g = exp(-dot(dv, dv) * inv2s2);',
    '    if (g < 0.003) { continue; }',
    '    float bell = pow(sin(PI * t), 1.6);',
    '    vec4 c4 = samplePalette(t);',
    '    float v = g * norm * bell * clamp(c4.a, 0.0, 1.0);',
    '    acc += vec4(c4.rgb * v, v);',
    '  }',
    '  return acc;',
    '}',

    'void main(){',
    '  vec2 frag = (gl_FragCoord.xy - uOrigin) / uDpr;', // viewport-relative CSS px
    '  vec2 position = vec2(frag.x, uSize.y - frag.y);', // origin top-left
    '  vec2 hs = uSize * 0.5;',
    '  float r = min(uRadius, min(hs.x, hs.y));',
    '  vec2 p = position - hs;',
    '  float dist = -sdRoundedBox(p, hs, r);',
    '  if (dist < 0.0) { gl_FragColor = vec4(0.0); return; }',
    '  vec4 acc = vec4(0.0);',

    '  if (uMode < 0.5) {',
    // crisp line + tight halo hugging the edge
    '    float a = perimeterParam(p, hs, r);',
    '    float tt = (fract(a - uDirection * uPhase) - (1.0 - uArc)) / uArc;',
    '    if (tt >= 0.0) {',
    '      float profile = pow(sin(PI * clamp(tt, 0.0, 1.0)), 1.2);',
    '      float crisp = 1.0 - smoothstep(0.5, 2.25, dist);',
    '      float halo = 0.6 * exp(-dist / max(uGlow * 0.1, 0.6));',
    '      vec4 c4 = samplePalette(tt);',
    '      float w = (crisp + halo) * profile * clamp(c4.a, 0.0, 1.0);',
    '      acc += vec4(c4.rgb * w, w);',
    '    }',
    // wide soft glow: chain of blobs along the beam
    '    acc += 0.55 * orbitGlowBlobs(p, dist, hs, r, uPhase, uDirection, uArc, max(uGlow, 0.001) * 0.7);',
    '  } else {',
    // edge sweep: ping-pong along one side with ease in/out
    '    float u; float edgeDist;',
    '    int s = int(uSide + 0.5);',
    '    if (s == 1)      { u = position.x / uSize.x; edgeDist = position.y; }',
    '    else if (s == 2) { u = position.x / uSize.x; edgeDist = uSize.y - position.y; }',
    '    else if (s == 3) { u = position.y / uSize.y; edgeDist = position.x; }',
    '    else             { u = position.y / uSize.y; edgeDist = uSize.x - position.x; }',
    '    float len = 0.28;',
    '    float tri = uPhase < 0.5 ? uPhase * 2.0 : (1.0 - uPhase) * 2.0;',
    '    float eased = tri * tri * (3.0 - 2.0 * tri);',
    '    float c = len * 0.5 + (1.0 - len) * eased;',
    '    float k = (u - (c - len * 0.5)) / len;',
    '    if (k < 0.0 || k > 1.0) { gl_FragColor = vec4(0.0); return; }',
    '    float tp = 1.0 - abs(2.0 * k - 1.0);',
    '    float profile = tp * tp * (3.0 - 2.0 * tp);',
    '    vec4 c4 = samplePalette(k);',
    '    float crisp = 1.0 - smoothstep(0.5, 2.25, edgeDist);',
    '    float halo = 0.8 * exp(-edgeDist / max(uGlow * 0.2, 0.5));',
    '    float wide = 0.6 * exp(-pow(edgeDist / max(uGlow, 0.001), 1.4));',
    '    float w = ((crisp + halo) * profile + wide * profile) * clamp(c4.a, 0.0, 1.0);',
    '    acc += vec4(c4.rgb * w, w);',
    '  }',

    '  float total = acc.a;',
    '  if (total <= 0.0001) { gl_FragColor = vec4(0.0); return; }',
    '  vec3 rgb = acc.rgb / total;',
    '  float a = clamp(total * uIntensity, 0.0, 1.0);',
    '  gl_FragColor = vec4(rgb * a, a);', // premultiplied
    '}'
  ].join('\n');

  /* ------------------------------------------------------------------ *
   * Helpers
   * ------------------------------------------------------------------ */
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  function parseColor(c) {
    if (Array.isArray(c)) return c.length === 3 ? c.concat([1]) : c;
    if (typeof c !== 'string') return [1, 1, 1, 1];
    c = c.trim();
    var m;
    if (c.charAt(0) === '#') {
      var h = c.slice(1);
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      if (h.length === 8) {
        return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255,
                parseInt(h.slice(4, 6), 16) / 255, parseInt(h.slice(6, 8), 16) / 255];
      }
      return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255,
              parseInt(h.slice(4, 6), 16) / 255, 1];
    }
    m = /^rgba?\(([^)]+)\)$/i.exec(c);
    if (m) {
      var parts = m[1].split(/[,\s\/]+/).filter(Boolean).map(Number);
      if (parts.length >= 3) return [parts[0] / 255, parts[1] / 255, parts[2] / 255, parts.length > 3 ? parts[3] : 1];
    }
    return [1, 1, 1, 1];
  }

  /* Resolve a palette spec: a named palette, "#hex,#hex,...", or an array. */
  function resolveColors(spec) {
    if (Array.isArray(spec)) return spec.map(parseColor);
    if (typeof spec !== 'string') return PALETTES.colorful.map(parseColor);
    var s = spec.trim();
    // single(<color>) — one colour fading in/out along its length, as in
    // BeamPalette.single(_:): [color.opacity(.3), color, color.opacity(.3)].
    var single = /^single\((.+)\)$/i.exec(s);
    if (single) {
      var c = parseColor(single[1]);
      var dim = [c[0], c[1], c[2], (c[3] == null ? 1 : c[3]) * 0.3];
      return [dim, [c[0], c[1], c[2], c[3] == null ? 1 : c[3]], dim];
    }
    if (PALETTES[s]) return PALETTES[s].map(parseColor);
    if (s.charAt(0) === '#' || /^rgba?\(/i.test(s)) {
      return s.split(/[,\s]+/).filter(Boolean).map(parseColor);
    }
    return PALETTES.colorful.map(parseColor);
  }

  function shapeRadius(shape) {
    if (typeof shape === 'number') return shape;
    shape = String(shape || '').trim();
    var m = /^rounded\(([\d.]+)\)$/i.exec(shape);
    if (m) return parseFloat(m[1]);
    if (/^capsule$/i.test(shape) || /^circle$/i.test(shape)) return 10000; // clamped in shader
    return 26;
  }

  function reduceMotion() {
    try { return global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches; }
    catch (e) { return false; }
  }

  /* Build (or return) a shared WebGL program. Each element gets its own
   * canvas + context, but the shader source is identical. */
  function makeGL(canvas) {
    var gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false })
          || canvas.getContext('experimental-webgl', { premultipliedAlpha: true, alpha: true });
    if (!gl) return null;
    function sh(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { gl.deleteShader(s); return null; }
      return s;
    }
    var vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return null;
    var prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    var U = {};
    ['uSize', 'uRadius', 'uPhase', 'uDirection', 'uMode', 'uSide', 'uArc', 'uGlow',
     'uIntensity', 'uPalette', 'uPalN', 'uDpr', 'uOrigin'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
    return { gl: gl, prog: prog, U: U, aPos: aPos, buf: buf, tex: null, texN: 0 };
  }

  /* Upload the palette as a 1×N RGBA texture (LINEAR, CLAMP_TO_EDGE). Created
   * once per colour-count and refreshed only when the colours change. */
  function uploadPalette(glc, colors) {
    var gl = glc.gl;
    var n = Math.max(1, Math.min(colors.length, MAX_COLORS));
    if (!glc.tex) {
      glc.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, glc.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    if (glc.texN !== n || glc.texDirty) {
      var px = new Uint8Array(n * 4);
      for (var i = 0; i < n; i++) {
        var c = colors[i] || [0, 0, 0, 0];
        px[i * 4]     = Math.round(clamp(c[0], 0, 1) * 255);
        px[i * 4 + 1] = Math.round(clamp(c[1], 0, 1) * 255);
        px[i * 4 + 2] = Math.round(clamp(c[2], 0, 1) * 255);
        px[i * 4 + 3] = Math.round(clamp(c[3] == null ? 1 : c[3], 0, 1) * 255);
      }
      gl.bindTexture(gl.TEXTURE_2D, glc.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
      glc.texN = n;
      glc.texDirty = false;
    }
  }

  /* ------------------------------------------------------------------ *
   * Controller — drives one beam. Reused by the element and by wrap().
   * ------------------------------------------------------------------ */
  function BeamController(host, opts) {
    opts = opts || {};
    this.host = host;
    this.styleName = opts.style || 'large';
    this.shape = opts.shape != null ? opts.shape : 'rounded(26)';
    this.direction = (opts.direction === 'rightToLeft') ? -1 : 1;
    this.intensity = opts.intensity != null ? clamp(+opts.intensity, 0, 1) : 1;
    this.speed = opts.speed != null ? +opts.speed : 1;
    this.colors = resolveColors(opts.colors || opts.palette || 'colorful');
    this.timing = Object.assign({}, TIMING, opts.timing || {});
    this.active = opts.active !== false;
    this.surface = opts.surface || null;
    this.showBorder = opts.border !== false;
    this._reduce = reduceMotion();
    this._phase = 0;
    this._alpha = this.active ? 1 : 0;   // smoothed active fade
    this._last = 0;
    this._raf = 0;
    this._running = false;
  }

  /* Resolve the effective preset values for the current style. */
  BeamController.prototype._preset = function () {
    var st = STYLES[this.styleName] || STYLES.large;
    return { mode: st.line ? 1 : 0, arc: st.arc, glow: st.glow, side: 2 /* bottom */ };
  };

  /* Advance this beam's clock by one frame. True while it still needs frames. */
  BeamController.prototype._advance = function (now) {
    // First frame has no previous timestamp: step one frame, not zero, or the
    // fade never starts and an idle check would immediately release the beam.
    var dt = this._last ? Math.min((now - this._last) / 1000, 0.1) : 1 / 60;
    this._last = now;

    // Smooth the active fade, then pause the timeline when idle (costs nothing).
    var target = (this.active || this._reduce) ? 1 : 0;
    var fade = this.timing.fade || 0.6;
    this._alpha += (target - this._alpha) * clamp(dt / Math.max(fade, 0.001), 0, 1);
    if (Math.abs(target - this._alpha) < 0.002) this._alpha = target;

    var animating = this._alpha > 0.002;
    if (animating && !this._reduce) {
      var dur = this._preset().mode ? this.timing.lineDuration : this.timing.rotateDuration;
      this._phase = (this._phase + dt * this.speed / Math.max(dur, 0.001)) % 1;
    }
    // Keep frames while anything is visible, or while the beam is waiting to
    // fade in — only a fully faded-out inactive beam may stop.
    return animating || this.active;
  };

  BeamController.prototype._draw = function (now) {
    if (!this._running || this.pool) return;
    if (!this._glc) { this._running = false; return; }
    var animating = this._advance(now);
    this._render();
    if (animating) {
      this._raf = global.requestAnimationFrame(this._draw.bind(this));
    } else {
      this._running = false; // idle: no rAF and no context held
      Scheduler.hand(this);
    }
  };

  /* Draw one beam. No argument: render into this element's own canvas.
   * With `box` {w,h,ox,oy,dpr}: render into a region of a shared canvas, in which
   * case the caller owns clearing and the viewport origin is passed to the shader. */
  BeamController.prototype._render = function (box) {
    var glc = this._glc, host = this.host;
    var w = box ? box.w : host.clientWidth, h = box ? box.h : host.clientHeight;
    if (!w || !h || !glc) return;
    var gl = glc.gl, U = glc.U;
    var dpr = box ? box.dpr : clamp(global.devicePixelRatio || 1, 1, 3);

    if (box) {
      gl.viewport(box.ox, box.oy, Math.round(w * dpr), Math.round(h * dpr));
    } else {
      // Size the canvas backing store to the host box * DPR for crispness.
      var bw = Math.round(w * dpr), bh = Math.round(h * dpr);
      if (glc.canvas.width !== bw || glc.canvas.height !== bh) {
        glc.canvas.width = bw; glc.canvas.height = bh;
      }
      gl.viewport(0, 0, bw, bh);
    }
    gl.useProgram(glc.prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, glc.buf);
    gl.enableVertexAttribArray(glc.aPos);
    gl.vertexAttribPointer(glc.aPos, 2, gl.FLOAT, false, 0, 0);

    var pr = this._preset();
    gl.uniform2f(U.uSize, w, h);
    gl.uniform1f(U.uRadius, shapeRadius(this.shape));
    gl.uniform1f(U.uPhase, this._phase);
    gl.uniform1f(U.uDirection, this.direction);
    gl.uniform1f(U.uMode, pr.mode);
    gl.uniform1f(U.uSide, pr.side);
    gl.uniform1f(U.uArc, pr.arc);
    gl.uniform1f(U.uGlow, pr.glow);
    gl.uniform1f(U.uIntensity, this.intensity * this._alpha);
    gl.uniform1f(U.uDpr, dpr);
    gl.uniform2f(U.uOrigin, box ? box.ox : 0, box ? box.oy : 0);

    var cols = this.colors.slice(0, MAX_COLORS);
    // The palette texture belongs to the controller, not the context: a shared
    // pool context serves many beams, each with its own colours.
    var tex = this._tex;
    if (!tex || tex.gl !== gl) {
      tex = this._tex = { gl: gl, tex: null, texN: 0, texDirty: true };
    }
    uploadPalette(tex, cols);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex.tex);
    gl.uniform1i(U.uPalette, 0);
    gl.uniform1f(U.uPalN, Math.max(1, Math.min(cols.length, MAX_COLORS)));

    if (!box) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // premultiplied source-over
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  BeamController.prototype._ensureCanvas = function () {
    if (this._glc) return this._glc;
    var self = this;
    var canvas = document.createElement('canvas');
    canvas.className = 'bb-canvas';
    canvas.addEventListener('webglcontextlost', function (ev) {
      ev.preventDefault();          // allow the context to be re-created later
      if (canvas.__bbReleased) return;   // we dropped it on purpose; not an eviction
      self._glc = null;
      Scheduler.evicted(self);      // learn the real limit, shrink, keep going
    }, false);
    var glc = makeGL(canvas);
    if (!glc) return null;
    glc.canvas = canvas;
    this._glc = glc;
    return glc;
  };

  /* ------------------------------------------------------------------ *
   * Context scheduler.
   *
   * Browsers cap live WebGL contexts — measured 16 in Chromium, and the
   * 17th creation silently kills the oldest, which would blank an unrelated
   * beam. So the library never lets the count reach the cap:
   *
   *   - only elements currently near the viewport hold a context
   *   - at most `cap` of them do, least-recently-used recycled first
   *   - a beam that goes idle hands its context back
   *   - if the browser still evicts one (a tighter browser), the cap heals
   *     downwards and the surplus is released
   *
   * 1000 <border-beam> elements therefore cost 14 contexts, never 1000.
   * ------------------------------------------------------------------ */
  var Scheduler = {
    cap: 14,          // measured 16 on Chromium; keep headroom for page WebGL
    live: [],         // controllers holding a context, least recent first
    io: null,

    observe: function (ctrl) {
      if (!global.IntersectionObserver) { ctrl._visible = true; ctrl._run(); return; }
      if (!this.io) {
        this.io = new global.IntersectionObserver(function (entries) {
          for (var i = 0; i < entries.length; i++) {
            var e = entries[i], c = e.target.__bbctrl;
            if (!c) continue;
            c._visible = e.isIntersecting;
            if (e.isIntersecting) { if (c._wanted) c._run(); }
            else { c._sleep(); }
          }
        }, { rootMargin: '160px' });
      }
      if (!ctrl.host.__bbctrl) {
        ctrl.host.__bbctrl = ctrl;
        this.io.observe(ctrl.host);
      }
    },

    acquire: function (ctrl) {
      if (ctrl._glc) { this.touch(ctrl); return true; }
      if (this.live.length >= this.cap) {
        var victim = null;
        for (var i = 0; i < this.live.length; i++) {
          if (this.live[i] !== ctrl) { victim = this.live[i]; break; }
        }
        if (victim) victim._release();
      }
      if (!ctrl._ensureCanvas()) return false;
      this.live.push(ctrl);
      return true;
    },

    touch: function (ctrl) {
      var i = this.live.indexOf(ctrl);
      if (i >= 0) { this.live.splice(i, 1); this.live.push(ctrl); }
    },

    release: function (ctrl) {
      var i = this.live.indexOf(ctrl);
      if (i >= 0) this.live.splice(i, 1);
    },

    /* Idle: give the context back without forgetting where the beam is. */
    hand: function (ctrl) {
      if (ctrl.pool) return;
      ctrl._release();
    },

    /* The browser killed one of ours: the real limit is at most what we had. */
    evicted: function (ctrl) {
      var i = this.live.indexOf(ctrl);
      if (i >= 0) this.live.splice(i, 1);
      this.cap = Math.max(1, Math.min(this.cap, this.live.length - 1 > 0 ? this.live.length - 1 : 1));
      while (this.live.length > this.cap) this.live[0]._release();
    }
  };

  /* ------------------------------------------------------------------ *
   * Shared pool — many small beams, ONE context.
   *
   * A page full of tag pills would need a context each; instead a pooled
   * element draws into one viewport-fixed canvas, at its own screen rect,
   * with the shader told the viewport origin. 36 tags or 1000 tags cost 1.
   * ------------------------------------------------------------------ */
  function BeamPool() {
    this.items = [];
    this.canvas = null;
    this.glc = null;
    this._raf = 0;
    this._onScroll = null;
  }

  BeamPool.prototype.add = function (ctrl) {
    if (this.items.indexOf(ctrl) < 0) this.items.push(ctrl);
    this._ensure();
    this._kick();
  };

  BeamPool.prototype.remove = function (ctrl) {
    var i = this.items.indexOf(ctrl);
    if (i >= 0) this.items.splice(i, 1);
    if (!this.items.length) this._stop();
  };

  BeamPool.prototype._ensure = function () {
    if (this.glc) return this.glc;
    if (!global.document || !document.body) return null;
    var canvas = document.createElement('canvas');
    canvas.className = 'bb-pool';
    // Fixed to the viewport so element rects are client rects; transparent
    // everywhere except where a pooled beam draws.
    canvas.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;' +
      'pointer-events:none;z-index:2147483000;display:block';
    document.body.appendChild(canvas);
    var glc = makeGL(canvas);
    if (!glc) { canvas.remove(); return null; }
    glc.canvas = canvas;
    this.canvas = canvas;
    this.glc = glc;
    return glc;
  };

  BeamPool.prototype._stop = function () {
    if (this._raf) { global.cancelAnimationFrame(this._raf); this._raf = 0; }
  };

  BeamPool.prototype._kick = function () {
    if (this._raf) return;
    var self = this;
    var step = function (now) {
      self._raf = 0;
      if (!self.items.length) return;
      self._frame(now);
      for (var i = 0; i < self.items.length; i++) {
        if (self.items[i]._wanted) { self._raf = global.requestAnimationFrame(step); return; }
      }
    };
    this._raf = global.requestAnimationFrame(step);
  };

  BeamPool.prototype._frame = function (now) {
    var glc = this.glc;
    if (!glc) return;
    var gl = glc.gl;
    var dpr = clamp(global.devicePixelRatio || 1, 1, 3);
    var vw = global.innerWidth || 1, vh = global.innerHeight || 1;
    var bw = Math.round(vw * dpr), bh = Math.round(vh * dpr);
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw; this.canvas.height = bh;
    }
    gl.viewport(0, 0, bw, bh);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    for (var i = 0; i < this.items.length; i++) {
      var ctrl = this.items[i];
      if (ctrl._visible === false) continue;   // no layout read for offscreen pills
      if (!ctrl._advance(now)) continue;
      var r = ctrl.host.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (r.bottom < -96 || r.top > vh + 96 || r.right < -96 || r.left > vw + 96) continue;
      ctrl._glc = this.glc;                    // draw through the shared context
      ctrl._render({
        w: r.width, h: r.height,
        ox: Math.round(r.left * dpr),
        oy: Math.round((vh - r.bottom) * dpr),
        dpr: dpr
      });
      ctrl._glc = null;
    }
  };

  var Pool = new BeamPool();

  BeamController.prototype.start = function () {
    this._wanted = true;
    if (this.pool) { this.pool.add(this); this._running = true; return; }
    if (this._running) return;
    // Contexts are granted by the scheduler once the element is near the
    // viewport, so 1000 connected elements do not stampede the GPU.
    Scheduler.observe(this);
    // Already on screen (e.g. setActive(true) on focus): do not wait for an
    // intersection change that will never come.
    if (this._visible) this._run();
  };

  /* Run now — the scheduler has decided this element may hold a context. */
  BeamController.prototype._run = function () {
    if (this._running || this.pool) return;
    if (!Scheduler.acquire(this)) return;
    if (this._mount && this._glc) this._mount(this._glc.canvas);  // attach lazily-created canvas
    this._running = true;
    this._last = 0;
    this._raf = global.requestAnimationFrame(this._draw.bind(this));
  };

  /* Out of view: stop animating and return the context. */
  BeamController.prototype._sleep = function () {
    this.stop();
    this._release();
  };

  /* Drop the context but keep every bit of state, so it can come back. */
  BeamController.prototype._release = function () {
    if (!this._glc) return;
    this.stop();
    var canvas = this._glc.canvas;
    if (canvas) canvas.__bbReleased = true;
    try { this._glc.gl.getExtension('WEBGL_lose_context').loseContext(); } catch (e) {}
    if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
    this._glc = null;
    Scheduler.release(this);
  };

  BeamController.prototype.stop = function () {
    this._running = false;
    if (this._raf) { global.cancelAnimationFrame(this._raf); this._raf = 0; }
  };

  BeamController.prototype.setActive = function (v) {
    this.active = !!v;
    if (this.active) this.start();
  };

  /* Force the palette texture to re-upload on the next render (colours changed). */
  BeamController.prototype._markColorsDirty = function () {
    if (this._tex) this._tex.texDirty = true;
  };

  BeamController.prototype.destroy = function () {
    this._wanted = false;
    this.stop();
    if (this.pool) { this.pool.remove(this); this.pool = null; }
    this._release();
  };

  /* ------------------------------------------------------------------ *
   * <border-beam> custom element (Shadow DOM)
   * ------------------------------------------------------------------ */
  var STYLE_SHEET = [
    ':host{all:initial;display:block;position:relative;isolation:isolate;',
    '  border-radius:var(--bb-radius,26px);box-sizing:border-box;',
    '  background:var(--bb-surface,transparent);',
    '  border:var(--bb-border,1px solid rgba(255,255,255,.08));}',
    ':host([no-border]){--bb-border:none;border:none;}',
    ':host([hidden]){display:none;}',
    '.bb-content{position:relative;z-index:1;border-radius:inherit;}',
    '.bb-canvas{position:absolute;inset:0;width:100%;height:100%;',
    '  z-index:2;pointer-events:none;border-radius:inherit;display:block;}',
    '::slotted(*){border-radius:inherit;}'
  ].join('');

  var ObservedAttrs = ['style', 'shape', 'palette', 'colors', 'direction', 'intensity',
    'speed', 'arc', 'glow', 'active', 'surface', 'radius'];

  var BeamElement;
  if (global.customElements && !global.customElements.get('border-beam')) {
    BeamElement = function () {
      var el = Reflect.construct(HTMLElement, [], BeamElement);
      return el;
    };
    BeamElement.prototype = Object.create(HTMLElement.prototype);
    BeamElement.prototype.constructor = BeamElement;

    BeamElement.prototype.connectedCallback = function () {
      if (!this.shadowRoot) {
        var sh = this.attachShadow({ mode: 'open' });
        var st = document.createElement('style');
        st.textContent = STYLE_SHEET;
        var content = document.createElement('div');
        content.className = 'bb-content';
        var slot = document.createElement('slot');
        content.appendChild(slot);
        sh.append(st, content);
      }
      // Capture the preset BEFORE _applySurface() rewrites the style attribute.
      var preset = this._presetName();
      this._applySurface();
      this._ctrl = new BeamController(this, this._optsFromAttrs());
      if (preset) this._ctrl.styleName = preset;
      // pool: draw into one shared context instead of owning one (tags, chips).
      if (this.hasAttribute('pool')) {
        this._ctrl.pool = Pool;
        Scheduler.observe(this._ctrl);   // visibility only; the pool draws it
      }
      var el = this;
      this._ctrl._mount = function (canvas) {
        if (canvas.parentNode !== el.shadowRoot) el.shadowRoot.appendChild(canvas);
      };
      // No canvas here: the scheduler grants one when the element nears the
      // viewport, so 1000 connected elements do not all allocate at once.
      this._ctrl.start();
    };

    /* The `style` attribute does double duty: `style="large"` selects a preset,
     * while `shape`/`surface` write CSS custom properties through the same
     * attribute. Once CSS owns it the value is `--bb-radius: 16px;`, so only a
     * value that IS a preset name counts. */
    BeamElement.prototype._presetName = function () {
      var a = (this.getAttribute('style') || '').trim();
      return Object.prototype.hasOwnProperty.call(STYLES, a) ? a : null;
    };

    BeamElement.prototype._optsFromAttrs = function () {
      var o = {};
      var a = this._presetName(); if (a) o.style = a;
      var s = this.getAttribute('shape'); if (s) o.shape = s;
      var p = this.getAttribute('palette') || this.getAttribute('colors'); if (p) o.palette = p;
      var d = this.getAttribute('direction'); if (d) o.direction = d;
      var it = this.getAttribute('intensity'); if (it != null) o.intensity = +it;
      var sp = this.getAttribute('speed'); if (sp != null) o.speed = +sp;
      var ac = this.getAttribute('active'); if (ac != null) o.active = ac !== 'false';
      var su = this.getAttribute('surface'); if (su) o.surface = su;
      var bd = this.hasAttribute('no-border') ? false : undefined; if (bd === false) o.border = false;
      return o;
    };

    BeamElement.prototype._applySurface = function () {
      var su = this.getAttribute('surface');
      var shape = this.getAttribute('shape');
      var radius = this.getAttribute('radius') || (shape ? shapeRadius(shape) + 'px' : null);
      if (su) this.style.setProperty('--bb-surface', su);
      if (radius) this.style.setProperty('--bb-radius', radius);
    };

    BeamElement.prototype.attributeChangedCallback = function (name) {
      if (!this._ctrl) return;
      if (ObservedAttrs.indexOf(name) < 0) return;
      // Re-read attributes into the live controller.
      var o = this._optsFromAttrs();
      if (o.palette || o.colors) { this._ctrl.colors = resolveColors(o.palette || o.colors); this._ctrl._markColorsDirty(); }
      if (o.style) this._ctrl.styleName = o.style;
      if (o.shape) this._ctrl.shape = o.shape;
      if (o.direction) this._ctrl.direction = o.direction === 'rightToLeft' ? -1 : 1;
      if (o.intensity != null) this._ctrl.intensity = clamp(+o.intensity, 0, 1);
      if (o.speed != null) this._ctrl.speed = +o.speed;
      if (o.active != null) this._ctrl.setActive(o.active);
      if (name === 'surface' || name === 'shape' || name === 'radius') this._applySurface();
      if (!this._ctrl._running) this._ctrl.start();
    };

    BeamElement.prototype.disconnectedCallback = function () {
      if (this._ctrl) this._ctrl.destroy();
    };

    BeamElement.observedAttributes = ObservedAttrs;
    global.customElements.define('border-beam', BeamElement);
  }

  /* ------------------------------------------------------------------ *
   * BorderBeam.wrap(el, opts) — plugin the beam onto ANY existing element,
   * without changing its markup. The element becomes position:relative and a
   * canvas overlay is appended inside it (or into a wrapper it creates).
   * Returns the controller: .setActive(), .destroy().
   * ------------------------------------------------------------------ */
  function wrap(el, opts) {
    if (!el || !el.nodeType) throw new Error('border-beam: wrap() needs an element');
    opts = opts || {};
    var needsWrap = getComputedStyle(el).position === 'static';
    var host = el;
    if (needsWrap) {
      // Wrap in a positioned container so the absolute overlay tracks it.
      var outer = document.createElement('div');
      outer.style.cssText = 'position:relative;display:inline-block;border-radius:inherit;';
      if (el.parentNode) el.parentNode.insertBefore(outer, el);
      outer.appendChild(el);
      host = outer;
    } else if (getComputedStyle(el).position === 'static') {
      el.style.position = 'relative';
    }
    host.style.borderRadius = host.style.borderRadius || 'inherit';
    var ctrl = new BeamController(host, opts);
    // The canvas must live in the light DOM to overlay a plain element.
    var canvas = document.createElement('canvas');
    canvas.className = 'border-beam-canvas';
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;' +
      'pointer-events:none;z-index:2;border-radius:inherit;display:block;';
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    host.appendChild(canvas);
    // Re-point the controller's GL at this light-DOM canvas, and count it.
    ctrl._glc = makeGL(canvas);
    if (ctrl._glc) { ctrl._glc.canvas = canvas; Scheduler.live.push(ctrl); }
    ctrl.start();
    return ctrl;
  }

  global.BorderBeam = {
    wrap: wrap,
    palettes: PALETTES,
    styles: STYLES,
    // Browsers cap live WebGL contexts; inspect or lower the budget at runtime.
    get contextCap() { return Scheduler.cap; },
    set contextCap(n) { Scheduler.cap = Math.max(1, n | 0); },
    get liveContexts() { return Scheduler.live.length; },
    pool: Pool,
    version: '1.2.0'
  };

})(typeof window !== 'undefined' ? window : this);