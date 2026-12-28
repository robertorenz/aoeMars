/* Planet generation: mountains, passes, craters, forests, ore, wildlife.
   Every start is guaranteed the same resources and a walkable route to every other start. */
(function (M) {
  'use strict';
  const F = 2; // height samples per tile

  M.genMap = function (o) {
    for (let k = 0; k < 40; k++) {
      const m = build(o.size, (o.seed + k * 7919) >>> 0, o.teams);
      if (m) return m;
    }
    throw new Error('No playable planet for seed ' + o.seed);
  };

  function build(N, seed, T) {
    const R = M.rng(seed), n1 = M.noise2(seed + 1), n2 = M.noise2(seed + 2), n3 = M.noise2(seed + 3), n4 = M.noise2(seed + 4), n5 = M.noise2(seed + 5);
    const W = N * F + 1, mask = new Float32Array(W * W), H = new Float32Array(W * W);

    // --- start positions, spread around a circle
    const base = T === 2 ? Math.PI / 4 + ((R() * 4) | 0) * Math.PI / 2 + (R() - .5) * .3 : R() * Math.PI * 2;
    const starts = [];
    for (let i = 0; i < T; i++) {
      const a = base + i * Math.PI * 2 / T, r = N * .335;
      starts.push({ x: Math.round(N / 2 + Math.cos(a) * r), z: Math.round(N / 2 + Math.sin(a) * r) });
    }

    // --- mountain mask 0..1
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const x = i / F, z = j / F;
      const ridge = 1 - Math.abs(M.fbm(n1, x * .042, z * .042, 4)) * 2.6;
      const big = M.fbm(n2, x * .03, z * .03, 3);
      let m = M.smooth(.62, 1.02, ridge + big * .75);
      for (const s of starts) m *= M.smooth(12.5, 18, Math.hypot(x - s.x, z - s.z) + n4(x * .2, z * .2) * 2);
      const edge = Math.min(x, z, N - x, N - z) + n4(x * .13, z * .13) * 1.6;
      mask[j * W + i] = Math.max(m, M.smooth(4.2, 1, edge));
    }

    // --- craters flatten whatever they hit
    const craters = [], want = Math.round(N * N / 1900);
    for (let t = 0; t < 200 && craters.length < want; t++) {
      const r = 3.2 + R() * 3.4, x = 10 + R() * (N - 20), z = 10 + R() * (N - 20);
      if (starts.some(s => Math.hypot(s.x - x, s.z - z) < 15 + r) || craters.some(c => Math.hypot(c.x - x, c.z - z) < c.r + r + 5)) continue;
      craters.push({ x, z, r });
    }
    for (const c of craters) stamp(c.x, c.z, c.r + 4, (d, k) => { mask[k] *= M.smooth(c.r + .8, c.r + 3.6, d); });

    function stamp(cx, cz, r, fn) {
      const i0 = Math.max(0, Math.floor((cx - r) * F)), i1 = Math.min(W - 1, Math.ceil((cx + r) * F));
      const j0 = Math.max(0, Math.floor((cz - r) * F)), j1 = Math.min(W - 1, Math.ceil((cz + r) * F));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(i / F - cx, j / F - cz); if (d <= r) fn(d, j * W + i); }
    }
    const tileMask = (x, z) => { const i = x * F, j = z * F; return (mask[j * W + i] + mask[j * W + i + F] + mask[(j + F) * W + i] + mask[(j + F) * W + i + F] + mask[(j + 1) * W + i + 1]) / 5; };

    // --- carve mountain passes between neighbours (two routes when there are only two players)
    const road = new Uint8Array(N * N), used = new Float32Array(N * N);
    const pairs = [];
    for (let i = 0; i < T; i++) if (T > 2 || i === 0) pairs.push([starts[i], starts[(i + 1) % T]]);
    if (T === 2) pairs.push([starts[0], starts[1]]);
    if (T > 2) pairs.push([starts[0], { x: N >> 1, z: N >> 1 }]);
    for (const [a, b] of pairs) {
      const path = route(N, a, b, (x, z) => 1 + 14 * tileMask(x, z) + used[z * N + x] + (Math.min(x, z, N - 1 - x, N - 1 - z) < 6 ? 60 : 0) + (n5(x * .11, z * .11) + 1) * 1.2);
      if (!path) return null;
      for (const p of path) {
        const w = 2.1 + n4(p.x * .3, p.z * .3) * .5;
        stamp(p.x + .5, p.z + .5, w + 2.4, (d, k) => { mask[k] *= M.smooth(w, w + 2.4, d); });
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) road[(p.z + dz) * N + p.x + dx] = 1;
        const nearStart = Math.min(Math.hypot(p.x - a.x, p.z - a.z), Math.hypot(p.x - b.x, p.z - b.z));
        if (nearStart > 12) for (let dz = -9; dz <= 9; dz++) for (let dx = -9; dx <= 9; dx++) {
          const x = p.x + dx, z = p.z + dz;
          if (x > 0 && z > 0 && x < N && z < N) used[z * N + x] = Math.max(used[z * N + x], 7);
        }
      }
    }

    // --- heights
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const x = i / F, z = j / F, k = j * W + i, m = mask[k];
      let h = M.fbm(n3, x * .045, z * .045, 3) * 1.7 + M.fbm(n4, x * .16, z * .16, 2) * .22;
      if (m > 0) {
        const crag = 1 - Math.abs(n5(x * .22, z * .22)) * 1.7;
        h += Math.pow(m, 1.15) * (3.6 + 2.6 * (M.fbm(n2, x * .08, z * .08, 2) + .5)) + m * crag * 1.5 + m * n4(x * .6, z * .6) * .45;
      }
      H[k] = h;
    }
    for (const c of craters) stamp(c.x, c.z, c.r * 1.7, (d, k) => {
      const q = d / c.r; H[k] += Math.exp(-Math.pow((q - 1) / .2, 2)) * .62 - (q < 1 ? (1 - q * q) * .95 : 0);
    });
    for (const s of starts) {
      const h0 = H[Math.round(s.z * F) * W + Math.round(s.x * F)];
      stamp(s.x, s.z, 12, (d, k) => { H[k] = M.lerp(h0, H[k], M.smooth(6, 12, d)); });
    }

    // --- what is walkable
    const block = new Uint8Array(N * N);
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      let lo = 1e9, hi = -1e9;
      for (let b = 0; b <= F; b++) for (let a = 0; a <= F; a++) { const v = H[(z * F + b) * W + x * F + a]; lo = Math.min(lo, v); hi = Math.max(hi, v); }
      if (tileMask(x, z) > .2 || hi - lo > 1.15 || x < 2 || z < 2 || x > N - 3 || z > N - 3) block[z * N + x] = 1;
    }
    const reach = flood(N, starts[0], i => !block[i]);
    if (starts.some(s => !reach[s.z * N + s.x])) return null;
    for (let i = 0; i < N * N; i++) if (!reach[i]) block[i] = 1;

    // --- resources
    const occ = new Uint8Array(N * N), nodes = [], wild = [], ok = (x, z) => x > 1 && z > 1 && x < N - 2 && z < N - 2 && !block[z * N + x] && !occ[z * N + x];
    const nearStart = (x, z) => Math.min(...starts.map(s => Math.hypot(s.x - x, s.z - z)));
    const put = (kind, x, z, sp) => { occ[z * N + x] = 1; nodes.push({ kind, x, z, sp: sp | 0, rot: R() * 6.28, sc: .85 + R() * .35 }); };
    function clump(kind, cx, cz, count, sp, guardR) {
      const open = [[cx | 0, cz | 0]], seen = new Set(), got = [];
      while (open.length && got.length < count) {
        const [x, z] = open.splice((R() * Math.min(open.length, 4)) | 0, 1)[0], k = z * N + x;
        if (seen.has(k)) continue; seen.add(k);
        if (!ok(x, z) || (guardR && nearStart(x, z) < guardR)) continue;
        got.push([x, z]);
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) open.push([x + a, z + b]);
      }
      if (got.length < count * .6) return false;
      for (const [x, z] of got) put(kind, x, z, kind === 'tree' ? (R() < .8 ? sp : (R() * M.TREES.length) | 0) : (R() * 3) | 0);
      return true;
    }
    // identical shopping list around every start
    const plan = [['fruit', 7, 6], ['metal', 9.5, 4], ['rock', 10.5, 4], ['tree', 11, 22], ['tree', 12.5, 22], ['tree', 13.5, 20], ['metal', 17, 4], ['rock', 18, 3], ['fruit', 17, 6]];
    for (const s of starts) {
      const taken = []; let a = R() * 6.28;
      for (const [kind, dist, n] of plan) {
        let done = false;
        for (let t = 0; t < 90 && !done; t++) {
          a += 1.1 + R() * 1.3;
          const d = dist + t * .06, x = Math.round(s.x + Math.cos(a) * d), z = Math.round(s.z + Math.sin(a) * d);
          if (taken.some(q => Math.hypot(q.x - x, q.z - z) < (t < 45 ? 6 : 4))) continue;
          if (!ok(x, z) || !clump(kind, x, z, n, (R() * M.TREES.length) | 0, 5.4)) continue;
          taken.push({ x, z }); done = true;
        }
        if (!done && dist < 15) return null;
      }
      for (const [d, n] of [[8.5, 3], [15, 3]]) for (let t = 0, g = 0; t < 80 && g < n; t++) {
        const b = R() * 6.28, x = Math.round(s.x + Math.cos(b) * d), z = Math.round(s.z + Math.sin(b) * d);
        if (ok(x, z)) { wild.push({ type: 'duneback', x: x + .5, z: z + .5 }); g++; }
      }
    }
    // forests across the planet, kept off the passes
    for (let z = 3; z < N - 3; z++) for (let x = 3; x < N - 3; x++) {
      const v = M.fbm(n5, x * .075 + 40, z * .075 + 40, 3);
      if (v > .2 && R() < .84 && ok(x, z) && !road[z * N + x] && nearStart(x, z) > 15.5) {
        const sp = Math.floor((n2(x * .03 + 9, z * .03 + 9) * .5 + .5) * M.TREES.length * .999);
        put('tree', x, z, R() < .82 ? M.clamp(sp, 0, 4) : (R() * 5) | 0);
      }
    }
    // contested ground: ore in craters, guarded by feral twinmaws
    const guards = (x, z, n) => { for (let t = 0, g = 0; t < 60 && g < n; t++) { const a = R() * 6.28, d = 2 + R() * 1.6, X = Math.floor(x + Math.cos(a) * d), Z = Math.floor(z + Math.sin(a) * d); if (ok(X, Z)) { wild.push({ type: 'feral', x: X + .5, z: Z + .5 }); g++; } } };
    for (const c of craters) if (nearStart(c.x, c.z) > 17 && clump('metal', c.x, c.z, 4 + ((R() * 3) | 0), 0, 16)) guards(c.x, c.z, 2 + (c.r > 5 ? 1 : 0));
    const scatter = (kind, per, n, min, after) => {
      let k = Math.round(N * N / per);
      for (let t = 0; t < 400 && k > 0; t++) {
        const x = 5 + ((R() * (N - 10)) | 0), z = 5 + ((R() * (N - 10)) | 0);
        if (!ok(x, z) || road[z * N + x] || nearStart(x, z) < min) continue;
        if (nodes.some(q => q.kind !== 'tree' && Math.hypot(q.x - x, q.z - z) < 8)) continue;
        if (clump(kind, x, z, n, (R() * 5) | 0, min - 2)) { k--; if (after) after(x, z); }
      }
    };
    scatter('metal', 3400, 4, 20, (x, z) => R() < .6 && guards(x, z, 2));
    scatter('rock', 2300, 4, 18);
    scatter('fruit', 2600, 6, 18);
    for (let k = Math.round(N * N / 2600), t = 0; t < 300 && k > 0; t++) {
      const x = 6 + ((R() * (N - 12)) | 0), z = 6 + ((R() * (N - 12)) | 0);
      if (!ok(x, z) || nearStart(x, z) < 19) continue;
      k--; for (let i = 0; i < 4; i++) { const X = x + ((R() * 5) | 0) - 2, Z = z + ((R() * 5) | 0) - 2; if (ok(X, Z)) wild.push({ type: 'duneback', x: X + .5, z: Z + .5 }); }
    }
    // trees must never seal a base in
    const open = flood(N, starts[0], i => !block[i] && !occ[i]);
    if (starts.some(s => !open[s.z * N + s.x])) return null;

    // --- decoration that never blocks anything
    const decor = [];
    for (let z = 2; z < N - 2; z++) for (let x = 2; x < N - 2; x++) {
      const k = z * N + x; if (occ[k]) continue;
      const lush = M.fbm(n5, x * .075 + 40, z * .075 + 40, 3), r = R();
      if (!block[k] && r < .05 + M.clamp(lush, 0, .5) * .75) decor.push({ sp: (R() * 5) | 0, x: x + R(), z: z + R(), rot: R() * 6.28, sc: .6 + R() * .7 });
      else if (r > .965) decor.push({ sp: 5 + ((R() * 2) | 0), x: x + R(), z: z + R(), rot: R() * 6.28, sc: .5 + R() * 1.0 });
    }
    // how lush each tile is, for ground colour
    const lush = new Float32Array(N * N);
    for (const n of nodes) if (n.kind === 'tree' || n.kind === 'fruit') for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const x = n.x + dx, z = n.z + dz; if (x >= 0 && z >= 0 && x < N && z < N) lush[z * N + x] += .16 / (1 + Math.hypot(dx, dz));
    }
    return { N, F, W, H, mask, block, nodes, wild, starts, craters, decor, lush, seed };
  }

  /* Dijkstra with a custom cost, used only while carving passes. */
  function route(N, a, b, cost) {
    const D = new Float32Array(N * N).fill(1e9), P = new Int32Array(N * N).fill(-1), h = new M.Heap(N * N);
    const s = a.z * N + a.x, e = b.z * N + b.x; D[s] = 0; h.push(s, 0);
    while (h.n) {
      const c = h.pop(); if (c === e) break;
      const x = c % N, z = (c / N) | 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const X = x + dx, Z = z + dz; if (X < 3 || Z < 3 || X >= N - 3 || Z >= N - 3) continue;
        const k = Z * N + X, d = D[c] + cost(X, Z) * (dx && dz ? 1.414 : 1);
        if (d < D[k]) { D[k] = d; P[k] = c; h.push(k, d); }
      }
    }
    if (P[e] < 0) return null;
    const out = []; for (let c = e; c !== -1; c = P[c]) out.push({ x: c % N, z: (c / N) | 0 });
    return out;
  }

  function flood(N, s, pass) {
    const seen = new Uint8Array(N * N), q = [s.z * N + s.x]; seen[q[0]] = 1;
    while (q.length) {
      const c = q.pop(), x = c % N;
      for (const k of [c - N, c + N, x > 0 ? c - 1 : -1, x < N - 1 ? c + 1 : -1]) if (k >= 0 && k < N * N && !seen[k] && pass(k)) { seen[k] = 1; q.push(k); }
    }
    return seen;
  }

  /** Bilinear ground height at a world position. */
  M.heightAt = function (m, x, z) {
    const W = m.W, fx = M.clamp(x * F, 0, W - 1.001), fz = M.clamp(z * F, 0, W - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * W + i, H = m.H;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + W] * (1 - u) + H[k + W + 1] * u) * v;
  };
})(globalThis.MARS = globalThis.MARS || {});
