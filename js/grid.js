/* The Lifeline: power and air. Buildings that touch each other, or a tube, form one network.
   Each network shares its power. Powered habitats, labs and relays keep the ground around them breathable. */
(function (M) {
  'use strict';
  /* make power/s | need | tier: 0 life support, 1 defence, 2 production, 3 research (low tiers are fed first)
     air: radius kept breathable | store, rate: battery size and flow */
  M.POWER = {
    hq: { make: 12, tier: 0, air: 14 }, solar: { make: 10, sun: true }, reactor: { make: 30 }, cell: { store: 600, rate: 15 }, tube: {}, relay: { need: 2, tier: 0, air: 10 },
    house: { need: 1, tier: 0, air: 7 }, bio: { need: 3, tier: 0, air: 8 }, tower: { need: 3, tier: 1 }, depot: { need: 1, tier: 2 },
    barracks: { need: 4, tier: 2, air: 6 }, factory: { need: 6, tier: 2 }, lab: { need: 5, tier: 3 }, wonder: { need: 40, tier: 3 }
  };
  M.EFF_MIN = .35;      // work rate with no power at all: nothing ever stops completely
  M.AIR = { tank: 120, refill: 12, slow: .75, rof: 1.35 }; // seconds of air, and what running out does
  const P = M.POWER;

  M.Grid = class {
    constructor(G) { this.G = G; this.at = new Int32Array(G.N * G.N); this.nets = []; this.src = G.teams.map(() => []); this.low = G.teams.map(() => false); this.dirty = true; }

    edge(b) { const N = this.G.N, out = []; for (let i = 0; i < b.size; i++) out.push((b.tz - 1) * N + b.tx + i, (b.tz + b.size) * N + b.tx + i, (b.tz + i) * N + b.tx - 1, (b.tz + i) * N + b.tx + b.size); return out; }
    rebuild() {
      const G = this.G, N = G.N, at = this.at; at.fill(0); this.nets = []; this.dirty = false;
      const on = G.blds.filter(b => b.done && b.hp > 0 && P[b.type]);
      for (const b of on) { b.net = -1; for (let z = 0; z < b.size; z++) for (let x = 0; x < b.size; x++) at[(b.tz + z) * N + b.tx + x] = b.id; }
      for (const b0 of on) {
        if (b0.net >= 0) continue; const id = this.nets.length, net = { id, team: b0.team, blds: [], supply: 0, demand: 0, stored: 0, cap: 0, hq: false }, todo = [b0]; b0.net = id; this.nets.push(net);
        while (todo.length) {
          const b = todo.pop(); net.blds.push(b); if (b.type === 'hq') net.hq = true;
          for (const k of this.edge(b)) { const c = at[k] && G.ent(at[k]); if (c && c.net < 0 && c.team === b.team) { c.net = id; todo.push(c); } }
        }
      }
    }

    /** Once a second. Sets b.fed (share of its need met) and b.eff (work rate). */
    step(dt) {
      const G = this.G; if (this.dirty) this.rebuild();
      const low = G.teams.map(() => false); for (const s of this.src) s.length = 0;
      for (const n of this.nets) {
        const t = G.teams[n.team], cut = G.overdrawn(t) ? .75 : 1, need = [0, 0, 0, 0]; let make = 0, store = 0, cap = 0, rate = 0;
        for (const b of n.blds) { const p = P[b.type]; if (p.make) make += p.make * (p.sun ? G.atmos.solar(b.x, b.z, n.team) : 1) * cut; if (p.need) need[p.tier] += p.need; if (p.store) { store += b.store || 0; cap += p.store; rate += p.rate; } }
        const want = need[0] + need[1] + need[2] + need[3], draw = Math.max(-Math.min(rate, (cap - store) / dt), Math.min(want - make, rate, store / dt)); // above 0 drains, below 0 charges
        let left = make + Math.max(0, draw); const fed = need.map(d => { const g = Math.min(d, left); left -= g; return d ? g / d : 1; }), full = cap ? M.clamp((store - draw * dt) / cap, 0, 1) : 0;
        n.supply = make; n.demand = want; n.stored = full * cap; n.cap = cap; n.flow = -draw; n.spare = Math.max(0, make - want + Math.min(0, draw));
        for (const b of n.blds) { const p = P[b.type]; if (p.store) b.store = full * p.store; b.fed = p.need ? fed[p.tier] : 1; b.eff = M.EFF_MIN + (1 - M.EFF_MIN) * b.fed; if (p.air && b.fed >= .5) this.src[n.team].push(b.x, b.z, p.air * p.air); }
        if (n.hq && fed.some(f => f < .98)) low[n.team] = true;
        if (t.faction === 'quorum' && dt > .01) { const c = (n.spare * M.ECON.compute + (n.hq ? M.ECON.node : 0)) * dt; t.res.food += c; t.stats.got.food += c; t.compute = (t.compute || 0) * .9 + c / dt * .1; }
      }
      low.forEach((v, i) => { if (v !== this.low[i]) { this.low[i] = v; G.say('power', 0, 0, { team: i, low: v }); } });
    }
    /** The network a team's headquarters is on, or its biggest. */
    main(team) { let best = null; for (const n of this.nets) if (n.team === team && (!best || (n.hq && !best.hq) || (n.hq === best.hq && n.blds.length > best.blds.length))) best = n; return best; }
    air(team, x, z) { const s = this.src[team]; for (let i = 0; i < s.length; i += 3) { const dx = s[i] - x, dz = s[i + 1] - z; if (dx * dx + dz * dz < s[i + 2]) return true; } return false; }

    /** Shortest line of tubes that joins a building to its main network. Returns tiles, [] if joined already, null if out of reach. */
    route(b, reach = 26) {
      const G = this.G, N = G.N; if (this.dirty) this.rebuild(); const main = this.main(b.team); if (!main) return null; if (b.done && b.net === main.id) return [];
      const goal = new Set(); for (const c of main.blds) if (c !== b) for (const k of this.edge(c)) goal.add(k);
      const from = new Map(), q = [], own = b.done && this.nets[b.net] ? this.nets[b.net].blds : [b]; // start anywhere on its own severed network
      for (const o of own) for (const k of this.edge(o)) { const c = this.at[k] && G.ent(this.at[k]); if (c && c.team === b.team && c.net === main.id) return []; if (!from.has(k) && G.canPlace(b.team, 'tube', k % N, (k / N) | 0)) { from.set(k, -1); q.push([k, 1]); } }
      for (let i = 0; i < q.length; i++) {
        const [k, d] = q[i];
        if (goal.has(k)) { const out = []; for (let c = k; c !== -1; c = from.get(c)) out.push([c % N, (c / N) | 0]); return out; }
        if (d < reach) for (const c of [k + 1, k - 1, k + N, k - N]) if (!from.has(c) && G.canPlace(b.team, 'tube', c % N, (c / N) | 0)) { from.set(c, k); q.push([c, d + 1]); }
      }
      return null;
    }
    /** Lay that route. Returns how many tubes were ordered. */
    connect(b, builders) { const r = this.route(b); if (!r || !r.length || !builders.length) return 0; let n = 0; for (const [x, z] of r) { if (!this.G.place(b.team, 'tube', x, z, builders, n > 0)) break; n++; } return n; }
  };
})(globalThis.MARS = globalThis.MARS || {});
