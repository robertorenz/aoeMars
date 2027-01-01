/* Weather and daylight. A Martian day (sol) lasts four minutes. Dust storms are walls that
   cross the map, so every effect depends on where you stand. Pure logic, saved with the game. */
(function (M) {
  'use strict';
  M.SOL = 240;
  const DAWN = .08; // where in the sol a match starts

  /* v tiles/s, w tiles deep, sol = earliest day it can appear, odds = relative chance */
  M.FRONTS = [
    { id: 'squall', name: 'Squall', peak: .45, w: 36, v: 2.4, sol: 0, odds: 5 },
    { id: 'regional', name: 'Dust storm', peak: .75, w: 60, v: 2.4, sol: 1, odds: 4 },
    { id: 'global', name: 'Global dust storm', peak: 1, w: 110, v: 2.4, sol: 4, odds: 2 }
  ];
  M.STORM_WARNING = 20; // seconds between the announcement and the wall reaching the map
  /* Share of speed lost in the thickest dust, by role. */
  M.DRAG = { worker: .22, melee: .22, ranged: .22, siege: .15, scout: .12, heavy: .08, titan: .04, prey: 0, guard: 0 };
  /* What each side is good at: Helion by night, the Covenant in dust, the Quorum in clear daylight. */
  M.CLIMATE = { terra: { night: 0, dust: 1, solar: 1 }, vorr: { night: 1, dust: .5, solar: 1 }, quorum: { night: 1, dust: 1, solar: 1.25 } };
  const PLAIN = { night: 1, dust: 1, solar: 1 };

  M.Atmos = class {
    /** s: {front, next, cells}. cells are the small storms a Mother Canopy calls down. */
    constructor(G, saved) { this.G = G; this.still = false; this.s = saved || { front: null, next: 150 + G.rnd() * 60, cells: [] }; this.light(); }
    get phase() { return (this.G.time / M.SOL + DAWN) % 1; }
    get sol() { return Math.floor(this.G.time / M.SOL + DAWN); }
    light() { this.sun = this.still ? 1 : M.smooth(-.5, .25, Math.sin(this.phase * Math.PI * 2)); }

    step(dt) {
      const s = this.s, f = s.front; this.light();
      if (s.cells.length) { for (const c of s.cells) c.t -= dt; s.cells = s.cells.filter(c => c.t > 0); }
      if (this.still) return;
      if (!f) { if ((s.next -= dt) <= 0) this.spawn(); return; }
      f.head += f.v * dt;
      if (f.head - f.w > f.end) { s.front = null; s.next = 80 + this.G.rnd() * 80; this.G.say('storm', 0, 0, { on: false }); }
    }
    spawn() {
      const G = this.G, N = G.N, sol = G.time / M.SOL, pool = M.FRONTS.filter(f => sol >= f.sol);
      let r = G.rnd() * pool.reduce((n, f) => n + f.odds, 0); const f = pool.find(f => (r -= f.odds) < 0) || pool[0];
      const a = G.rnd() * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a), lo = Math.min(0, cx * N) + Math.min(0, cz * N);
      this.s.front = { id: f.id, peak: f.peak, w: f.w, v: f.v, cx, cz, head: lo - f.v * M.STORM_WARNING, end: lo + N * (Math.abs(cx) + Math.abs(cz)) };
      G.say('storm', 0, 0, { on: true, id: f.id, cx, cz });
    }
    call(x, z, r, D, t, team) { this.s.cells.push({ x, z, r, D, t, max: t, team }); }

    /** Dust density 0..1 at a point. */
    dust(x, z) {
      const f = this.s.front; let v = 0;
      if (f) { const d = f.head - (x * f.cx + z * f.cz); if (d > 0 && d < f.w) v = f.peak * M.smooth(0, 8, d) * (1 - M.smooth(f.w - 14, f.w, d)); }
      for (const c of this.s.cells) { const d = Math.hypot(x - c.x, z - c.z); if (d < c.r) v = Math.max(v, c.D * (1 - M.smooth(c.r * .7, c.r, d)) * Math.min(1, c.t, (c.max - c.t) * 1.5 + .1)); }
      return v;
    }
    climate(team) { return team >= 0 ? M.CLIMATE[this.G.teams[team].faction] : PLAIN; }
    /** Multiplier on how far something of this team sees and aims. */
    sight(x, z, team) { const c = this.climate(team); return (1 - .45 * c.dust * this.dust(x, z)) * (1 - .3 * c.night * (1 - this.sun)); }
    speed(x, z, role, team) { return team < 0 ? 1 : 1 - M.DRAG[role] * this.climate(team).dust * this.dust(x, z); }
    solar(x, z, team) { return this.sun * Math.exp(-1.8 * this.dust(x, z)) * this.climate(team).solar; }
  };
})(globalThis.MARS = globalThis.MARS || {});
