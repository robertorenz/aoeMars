/* Shared helpers: maths, seeded randomness, noise. No DOM, so the simulation also runs in Node. */
(function (M) {
  'use strict';
  M.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  M.lerp = (a, b, t) => a + (b - a) * t;
  M.smooth = (a, b, v) => { const t = M.clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  M.angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

  /** Seeded generator (mulberry32). The same seed always gives the same planet. */
  M.rng = seed => {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  /** 2D gradient noise in roughly -1..1. */
  M.noise2 = seed => {
    const r = M.rng(seed), p = new Uint8Array(512), gx = new Float32Array(256), gz = new Float32Array(256);
    const q = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [q[i], q[j]] = [q[j], q[i]]; }
    for (let i = 0; i < 512; i++) p[i] = q[i & 255];
    for (let i = 0; i < 256; i++) { const a = r() * Math.PI * 2; gx[i] = Math.cos(a); gz[i] = Math.sin(a); }
    const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
    return (x, z) => {
      const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, X = xi & 255, Z = zi & 255;
      const u = fade(xf), v = fade(zf);
      const a = p[p[X] + Z], b = p[p[X + 1] + Z], c = p[p[X] + Z + 1], d = p[p[X + 1] + Z + 1];
      const n00 = gx[a] * xf + gz[a] * zf, n10 = gx[b] * (xf - 1) + gz[b] * zf;
      const n01 = gx[c] * xf + gz[c] * (zf - 1), n11 = gx[d] * (xf - 1) + gz[d] * (zf - 1);
      return (n00 + (n10 - n00) * u + (n01 + (n11 - n01) * u - n00 - (n10 - n00) * u) * v) * 1.5;
    };
  };
  M.fbm = (n, x, z, oct) => {
    let s = 0, a = .5, f = 1, t = 0;
    for (let i = 0; i < oct; i++) { s += a * n(x * f + i * 17.3, z * f - i * 9.1); t += a; a *= .5; f *= 2.03; }
    return s / t;
  };

  /** Tile offsets inside a circle, cached by radius. Used for vision. */
  const disc = {};
  M.disc = r => {
    const k = Math.round(r * 2);
    if (disc[k]) return disc[k];
    const R = k / 2, out = [];
    for (let z = -Math.ceil(R); z <= R; z++) for (let x = -Math.ceil(R); x <= R; x++) if (x * x + z * z <= R * R + .4) out.push(x, z);
    return disc[k] = out;
  };

  M.fmtTime = s => { s = Math.max(0, s | 0); const m = (s / 60) | 0, h = (m / 60) | 0, p = v => String(v).padStart(2, '0'); return h ? `${h}:${p(m % 60)}:${p(s % 60)}` : `${p(m)}:${p(s % 60)}`; };
})(globalThis.MARS = globalThis.MARS || {});
