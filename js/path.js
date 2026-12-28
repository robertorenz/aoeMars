/* Grid pathfinding: A* with a binary heap, then line-of-sight smoothing. */
(function (M) {
  'use strict';

  /** Min-heap of integer keys. Entries may repeat; callers skip stale ones. */
  M.Heap = class {
    constructor(cap) { this.k = new Int32Array(cap * 2 + 64); this.p = new Float32Array(cap * 2 + 64); this.n = 0; }
    push(key, pr) {
      if (this.n >= this.k.length - 1) { const k = new Int32Array(this.k.length * 2), p = new Float32Array(this.k.length * 2); k.set(this.k); p.set(this.p); this.k = k; this.p = p; }
      const K = this.k, P = this.p; let i = this.n++;
      while (i > 0) { const q = (i - 1) >> 1; if (P[q] <= pr) break; K[i] = K[q]; P[i] = P[q]; i = q; }
      K[i] = key; P[i] = pr;
    }
    pop() {
      const K = this.k, P = this.p, top = K[0], n = --this.n;
      if (n > 0) {
        const key = K[n], pr = P[n]; let i = 0;
        for (; ;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && P[c + 1] < P[c]) c++; if (P[c] >= pr) break; K[i] = K[c]; P[i] = P[c]; i = c; }
        K[i] = key; P[i] = pr;
      }
      return top;
    }
  };

  let size = 0, g, par, mark, shut, heap, stamp = 0;
  const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];

  /**
   * Find a route for one unit.
   * goal: {x0,z0,x1,z1,R} means "get a tile centre within R of this rectangle";
   *       pt:true also walks to the exact point (x0,z0) at the end.
   * Returns {pts, ok, cost}. When the goal cannot be reached, pts leads to the closest tile and ok is false.
   */
  M.findPath = function (G, sx, sz, goal, team) {
    const N = G.N, total = N * N;
    if (size !== total) { size = total; g = new Float32Array(total); par = new Int32Array(total); mark = new Int32Array(total); shut = new Int32Array(total); heap = new M.Heap(total); stamp = 0; }
    stamp++; heap.n = 0;
    const { x0, z0, x1, z1, R } = goal;
    const dist = (x, z) => { const a = x + .5, b = z + .5, dx = a < x0 ? x0 - a : a > x1 ? a - x1 : 0, dz = b < z0 ? z0 - b : b > z1 ? b - z1 : 0; return Math.sqrt(dx * dx + dz * dz); };
    const s = (sz | 0) * N + (sx | 0);
    g[s] = 0; par[s] = -1; mark[s] = stamp; heap.push(s, 0);
    let best = s, bestD = dist(sx | 0, sz | 0), found = -1, n = 0;
    while (heap.n && n < 9000) {
      const c = heap.pop(); if (shut[c] === stamp) continue; shut[c] = stamp; n++;
      const x = c % N, z = (c / N) | 0, d = dist(x, z);
      if (d <= R) { found = c; break; }
      if (d < bestD) { bestD = d; best = c; }
      for (let i = 0; i < 8; i++) {
        const X = x + DX[i], Z = z + DZ[i]; if (X < 0 || Z < 0 || X >= N || Z >= N) continue;
        const k = Z * N + X; if (shut[k] === stamp || !G.pass(k, team)) continue;
        if (i > 3 && (!G.pass(z * N + X, team) || !G.pass(Z * N + x, team))) continue;
        const v = g[c] + (i > 3 ? 1.4142 : 1);
        if (mark[k] !== stamp || v < g[k]) { mark[k] = stamp; g[k] = v; par[k] = c; heap.push(k, v + Math.max(0, dist(X, Z) - R) * 1.12); }
      }
    }
    const ok = found >= 0, cells = [];
    for (let c = ok ? found : best; c !== -1 && c !== s; c = par[c]) cells.push(c);
    cells.reverse();
    const raw = cells.map(c => [c % N + .5, ((c / N) | 0) + .5]);
    if (ok && goal.pt && G.pass((z0 | 0) * N + (x0 | 0), team)) { if (raw.length && Math.abs(raw[raw.length - 1][0] - x0) < 1 && Math.abs(raw[raw.length - 1][1] - z0) < 1) raw.pop(); raw.push([x0, z0]); }
    // string pulling
    const pts = []; let cx = sx, cz = sz, i = 0;
    while (i < raw.length) {
      let j = Math.min(raw.length - 1, i + 14);
      while (j > i && !clear(G, cx, cz, raw[j][0], raw[j][1], team)) j--;
      pts.push(raw[j]); cx = raw[j][0]; cz = raw[j][1]; i = j + 1;
    }
    return { pts, ok, cost: n };
  };

  /* Can a unit of radius ~.3 walk straight from a to b? */
  function clear(G, ax, az, bx, bz, team) {
    const N = G.N, d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d * 4) || 1, ux = (bx - ax) / (d || 1) * .3, uz = (bz - az) / (d || 1) * .3;
    for (let i = 0; i <= n; i++) {
      const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n;
      if (!G.pass(((z + ux) | 0) * N + ((x - uz) | 0), team) || !G.pass(((z - ux) | 0) * N + ((x + uz) | 0), team)) return false;
    }
    return true;
  }
  M.clearLine = clear;
})(globalThis.MARS = globalThis.MARS || {});
