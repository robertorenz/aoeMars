/* The game simulation. Pure logic: no drawing, no DOM. Runs at 20 steps a second.
   Everything that happens is reported through G.ev, which the renderer, sound and HUD read. */
(function (M) {
  'use strict';
  const DT = .05, U = M.UNITS, B = M.BUILDINGS;
  M.DT = DT;

  M.Game = class {
    /** o: {size, seed, players:[{faction, ai, name}], human, reveal, wild} ; d: saved data (optional) */
    constructor(o, d) {
      this.o = o;
      this.map = M.genMap({ size: o.size, seed: o.seed, teams: o.players.length });
      const N = this.N = this.map.N;
      this.rnd = M.rng(o.seed ^ 0x5bd1e995);
      this.ents = new Map(); this.units = []; this.blds = []; this.nodes = []; this.shots = []; this.ev = [];
      this.occ = new Int32Array(N * N); this.gate = new Int8Array(N * N); this.pipe = new Int32Array(N * N); // pipe: flat buildings (fields, tubes) by tile
      this.bloom = new Uint8Array(N * N); this.burn = new Map(); this.blasts = [];
      this.vis = new Uint8Array(N * N); this.fogOn = o.human >= 0 && o.reveal !== 'all';
      this.time = 0; this.tick = 0; this.nid = 1; this.over = null; this.budget = 0;
      this.HC = (N >> 1) + 1; this.head = new Int32Array(this.HC * this.HC).fill(-1); this.next = new Int32Array(1024);
      this.teams = o.players.map((p, i) => ({
        id: i, faction: p.faction, name: p.name, color: M.COLORS[i], human: i === o.human, level: p.ai || null,
        res: { ...M.START }, pop: 0, cap: 0, age: 0, tech: {}, out: false, wonderT: null,
        stats: { made: 0, killed: 0, lost: 0, razed: 0, got: { food: 0, wood: 0, rock: 0, metal: 0 } }, warn: -99, alert: null, debt: 0, bloom: 0, compute: 0
      }));
      this.atmos = new M.Atmos(this); this.grid = new M.Grid(this); this.living = this.teams.some(t => t.faction === 'vorr');
      this.teams.forEach(t => this.restat(t));
      for (const n of this.map.nodes) this.addNode(n.kind, n.x, n.z, n);
      if (d) this.restore(d);
      else {
        this.map.starts.forEach((s, i) => {
          const t = this.teams[i], hq = this.addBuilding(i, 'hq', s.x - 2, s.z - 2, true), f = M.FACTIONS[t.faction];
          for (let k = 0; k < 5; k++) { const p = this.freeNear(hq.x + Math.cos(k * 1.2) * 3.2, hq.z + Math.sin(k * 1.2) * 3.2); this.addUnit(i, f.worker, p.x, p.z); }
          const p = this.freeNear(hq.x + 3.5, hq.z - 3.5); this.addUnit(i, f.scout, p.x, p.z);
        });
        for (const w of this.map.wild) if (w.type !== 'feral' || o.wild !== false) this.addUnit(-1, w.type, w.x, w.z);
      }
      if (o.human >= 0 && o.reveal === 'explored') this.vis.fill(1);
      if (!this.fogOn) this.vis.fill(2);
      this.teams.forEach((t, i) => { if (o.players[i].ai) t.ai = new M.AI(this, t, o.players[i].ai, d && d.teams[i].ai); });
      this.grid.step(1e-6); // so power and air are right from the first moment
      this.hash(); // near() must work before the first step, e.g. right after loading
      this.look();
    }

    // ------------------------------------------------------------ lookups
    ent(id) { return this.ents.get(id); }
    get human() { return this.o.human >= 0 ? this.teams[this.o.human] : null; }
    pass(i, team) { return !this.map.block[i] && (this.occ[i] === 0 || (this.gate[i] > 0 && this.gate[i] === team + 1)); }
    passAt(x, z, team) { return x >= 0 && z >= 0 && x < this.N && z < this.N && this.pass((z | 0) * this.N + (x | 0), team); }
    y(x, z) { return M.heightAt(this.map, x, z); }
    stat(u) { return u.team < 0 ? U[u.type] : this.teams[u.team].st[u.type]; }
    hostile(a, b) { return a !== b && !(a < 0 && b < 0); }
    seen(e) { return !this.fogOn || e.team === this.o.human || this.vis[(e.z | 0) * this.N + (e.x | 0)] === 2; }
    say(type, x, z, extra) { this.ev.push({ type, x, z, ...extra }); }
    bname(b) { return B[b.type].name[this.teams[b.team].faction]; }

    /** Distance from a point to a building or resource tile. */
    rdist(x, z, b) {
      const s = b.size || 1, dx = x < b.tx ? b.tx - x : x > b.tx + s ? x - b.tx - s : 0, dz = z < b.tz ? b.tz - z : z > b.tz + s ? z - b.tz - s : 0;
      return Math.hypot(dx, dz);
    }
    gap(u, e) { return e.kind === 'u' ? Math.hypot(u.x - e.x, u.z - e.z) - this.stat(e).r : this.rdist(u.x, u.z, e); }

    /** Recompute a team's unit stats after a technology. */
    restat(t) {
      const m = { atk: 1, arm: 0, rng: 0, carry: 10, workerSpd: 1, bigSpd: 1, farm: 0, towerAtk: 0, towerRng: 0, g: { food: 1, wood: 1, rock: 1, metal: 1 } };
      for (const k in t.tech) if (t.tech[k] === 1) M.TECHS[k].fx(m);
      t.mod = m; t.st = {};
      for (const k in U) {
        const s = { ...U[k] };
        if (s.role === 'worker') s.spd *= m.workerSpd;
        else if (s.f !== 'wild') {
          s.atk = Math.round(s.atk * m.atk * 10) / 10; s.arm += m.arm; s.prc += m.arm;
          if (s.rng) s.rng += m.rng;
          if (s.role === 'scout' || s.role === 'heavy' || s.role === 'siege' || s.role === 'titan') s.spd *= m.bigSpd;
        }
        t.st[k] = s;
      }
    }

    // ------------------------------------------------------------ creating things
    addNode(kind, x, z, o = {}) {
      const d = M.NODES[kind], n = { id: this.nid++, kind: 'r', node: kind, res: d.res, amt: o.amt || d.amt, max: o.amt || d.amt, tx: x | 0, tz: z | 0, x: kind === 'carcass' ? x : (x | 0) + .5, z: kind === 'carcass' ? z : (z | 0) + .5, sp: o.sp | 0, rot: o.rot || 0, sc: o.sc || 1, size: 1, seen: false };
      this.ents.set(n.id, n); this.nodes.push(n);
      if (kind !== 'carcass') this.occ[n.tz * this.N + n.tx] = n.id;
      this.nodesDirty = true;
      return n;
    }
    addUnit(team, type, x, z) {
      const s = team < 0 ? U[type] : this.teams[team].st[type];
      const u = { id: this.nid++, kind: 'u', team, type, x, z, px: x, pz: z, dir: this.rnd() * 6.28, pd: 0, hp: s.hp, cd: 0, order: { t: 'idle' }, q: [], path: null, pi: 0, gk: '', wait: 0, fail: 0, stuck: 0, lx: x, lz: z, an: 0, at: -9, carry: { res: null, n: 0 }, hx: x, hz: z, air: M.AIR.tank, ready: 0 };
      u.pd = u.dir;
      this.ents.set(u.id, u); this.units.push(u);
      if (team >= 0) { this.teams[team].pop += s.pop; this.teams[team].stats.made++; }
      return u;
    }
    addBuilding(team, type, tx, tz, done) {
      const d = B[type], s = d.size, b = { id: this.nid++, kind: 'b', team, type, tx, tz, size: s, x: tx + s / 2, z: tz + s / 2, hp: done ? d.hp : Math.max(20, d.hp * .05), max: d.hp, done: !!done, prog: done ? 1 : 0, nb: 0, queue: [], rally: null, cd: 0, at: -9, aim: 0, food: 0, seen: false, base: 0, fed: type === 'hq' ? 1 : 0, eff: type === 'hq' ? 1 : M.EFF_MIN, store: 0, br: 0, net: -1 };
      let y = -99; for (let a = 0; a <= s; a++) for (let c = 0; c <= s; c++) y = Math.max(y, this.y(tx + a, tz + c));
      b.y = y; this.ents.set(b.id, b); this.blds.push(b);
      if (!d.flat) for (let a = 0; a < s; a++) for (let c = 0; c < s; c++) { const k = (tz + a) * this.N + tx + c; this.occ[k] = b.id; if (type === 'gate') this.gate[k] = team + 1; }
      else for (let a = 0; a < s; a++) for (let c = 0; c < s; c++) this.pipe[(tz + a) * this.N + tx + c] = b.id;
      if (!d.flat) for (const u of this.units) if (u.x > tx - .1 && u.x < tx + s + .1 && u.z > tz - .1 && u.z < tz + s + .1 && !(type === 'gate' && u.team === team)) { const p = this.freeNear(u.x, u.z, u.team); u.x = u.px = p.x; u.z = u.pz = p.z; u.path = null; }
      if (type === 'farm' && done) b.food = d.food + this.teams[team].mod.farm;
      this.recap(this.teams[team]); this.grid.dirty = true;
      return b;
    }
    recap(t) { let c = 0; for (const b of this.blds) if (b.team === t.id && b.done) c += B[b.type].pop || 0; t.cap = Math.min(M.POP_MAX, c); }

    /** Closest walkable spot to a point. */
    freeNear(x, z, team = -2) {
      if (this.passAt(x, z, team)) return { x, z };
      for (let r = 1; r < 14; r++) {
        let best = null, bd = 1e9;
        for (let a = -r; a <= r; a++) for (let c = -r; c <= r; c++) if (Math.max(Math.abs(a), Math.abs(c)) === r) {
          const X = (x | 0) + a + .5, Z = (z | 0) + c + .5, d = Math.hypot(X - x, Z - z);
          if (d < bd && this.passAt(X, Z, team)) { bd = d; best = { x: X, z: Z }; }
        }
        if (best) return best;
      }
      return { x, z };
    }

    // ------------------------------------------------------------ money
    can(t, c) { return M.RES.every(r => t.res[r] >= (c[r] || 0)); }
    pay(t, c) {
      if (!this.can(t, c)) { if (t.human) this.say('need', 0, 0, { res: M.RES.filter(r => t.res[r] < (c[r] || 0)) }); return false; }
      for (const r in c) t.res[r] -= c[r];
      return true;
    }
    refund(t, c, k = 1) { for (const r in c) t.res[r] += Math.floor(c[r] * k); }

    // ------------------------------------------------------------ buildings: placing, training, research
    canPlace(team, type, tx, tz) {
      const d = B[type], s = d.size, N = this.N, vis = this.fogOn && team === this.o.human;
      if (tx < 2 || tz < 2 || tx + s > N - 2 || tz + s > N - 2) return false;
      let lo = 1e9, hi = -1e9;
      for (let a = 0; a < s; a++) for (let c = 0; c < s; c++) {
        const k = (tz + a) * N + tx + c; if (this.map.block[k] || this.occ[k] || this.pipe[k] || (vis && !this.vis[k])) return false;
      }
      for (let a = 0; a <= s; a++) for (let c = 0; c <= s; c++) { const y = this.y(tx + a, tz + c); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      if (hi - lo > 1.3) return false;
      return true;
    }
    /** Pay for a foundation and send builders to it. */
    place(team, type, tx, tz, builders, queue) {
      const t = this.teams[team], d = B[type];
      if (t.age < d.age || !M.canBuild(t.faction, type) || !this.canPlace(team, type, tx, tz) || !this.pay(t, d.cost)) return null;
      const b = this.addBuilding(team, type, tx, tz, false);
      this.say('place', b.x, b.z, { team });
      for (const u of builders) this.give(u, { t: 'build', id: b.id }, queue);
      return b;
    }
    trainable(b) { const t = this.teams[b.team]; return Object.keys(U).filter(k => U[k].at === b.type && U[k].f === t.faction); }
    techsAt(b) { const t = this.teams[b.team]; return Object.keys(M.TECHS).filter(k => { const c = M.TECHS[k]; return c.at === b.type && !t.tech[k] && (!c.req || t.tech[c.req] === 1); }); }
    train(b, type) {
      const t = this.teams[b.team], d = U[type];
      if (!b.done || t.age < d.age || b.queue.length >= 10 || (d.unique && this.hasUnique(b.team, type)) || !this.pay(t, d.cost)) return false;
      b.queue.push({ k: 'unit', id: type, t: 0, total: d.time }); return true;
    }
    /** Super-units are one at a time, counting the one in production and a forked Ninth Vote. */
    hasUnique(team, type) { return this.units.some(u => u.team === team && u.hp > 0 && (u.type === type || (type === 'ninth' && u.type === 'shard'))) || this.blds.some(b => b.team === team && b.queue.some(q => q.id === type)); }

    // ------------------------------------------------------------ credit (Helion)
    debtLimit(t) { return M.ECON.loan.limit(t.age); }
    overdrawn(t) { return t.debt > this.debtLimit(t); }
    borrow(t) {
      if (t.faction !== 'terra' || t.debt >= this.debtLimit(t)) return false;
      t.res.metal += M.ECON.loan.get; t.debt += M.ECON.loan.owe; return true;
    }
    research(b, id) {
      const t = this.teams[b.team], d = M.TECHS[id];
      if (!b.done || t.age < d.age || t.tech[id] || (d.req && t.tech[d.req] !== 1) || b.queue.length >= 10 || !this.pay(t, d.cost)) return false;
      t.tech[id] = .5; b.queue.push({ k: 'tech', id, t: 0, total: d.time }); return true;
    }
    ageUp(b) {
      const t = this.teams[b.team], a = M.AGES[t.age + 1];
      if (!b.done || !a || t.aging || !this.pay(t, a.cost)) return false;
      t.aging = true; b.queue.push({ k: 'age', id: t.age + 1, t: 0, total: a.time }); return true;
    }
    trade(t, id) {
      const d = M.TRADES.find(x => x.id === id); if (!this.canTrade(t) || !this.pay(t, { [d.give]: d.n })) return false;
      t.res[d.get] += d.m; return true;
    }
    /** Headquarters trade from the second age; Helion's company store is open from the start. */
    canTrade(t) { return t.age >= 1 || t.faction === 'terra'; }
    cancel(b, i) {
      const q = b.queue[i]; if (!q) return; const t = this.teams[b.team]; b.queue.splice(i, 1);
      if (q.k === 'unit') this.refund(t, U[q.id].cost);
      if (q.k === 'tech') { delete t.tech[q.id]; this.refund(t, M.TECHS[q.id].cost); }
      if (q.k === 'age') { t.aging = false; this.refund(t, M.AGES[q.id].cost); }
    }
    demolish(e) {
      if (e.kind === 'b' && !e.done) this.refund(this.teams[e.team], B[e.type].cost, 1 - e.prog);
      e.hp = 0; e.self = true;
    }

    // ------------------------------------------------------------ orders
    give(u, o, queue) {
      if (queue && u.order.t !== 'idle') { u.q.push(o); return; }
      u.q.length = 0; u.order = o; u.path = null; u.gk = ''; u.wait = 0; u.fail = 0;
    }
    nextOrder(u) { u.order = u.q.shift() || { t: 'idle' }; u.path = null; u.gk = ''; u.fail = 0; u.hx = u.x; u.hz = u.z; }

    /** Move a group, spreading it into ranks around the target. */
    move(us, x, z, o = {}) {
      if (!us.length) return;
      if (us.length === 1) { const p = this.freeNear(x, z, us[0].team); this.give(us[0], { t: o.t || 'move', x: p.x, z: p.z }, o.queue); return; }
      const big = us.some(u => this.stat(u).r > .45), gap = big ? 1.55 : 1.05, slots = [];
      let cx = 0, cz = 0; for (const u of us) { cx += u.x; cz += u.z; } cx /= us.length; cz /= us.length;
      const a = Math.atan2(z - cz, x - cx), ca = Math.cos(a), sa = Math.sin(a), cols = Math.ceil(Math.sqrt(us.length * 1.7));
      for (let i = 0; slots.length < us.length && i < us.length * 6; i++) {
        const c = i % cols, r = (i / cols) | 0, f = -r * gap, s = (c - (cols - 1) / 2) * gap, X = x + ca * f - sa * s, Z = z + sa * f + ca * s;
        if (this.passAt(X, Z, us[0].team)) slots.push([X, Z]);
      }
      while (slots.length < us.length) { const p = this.freeNear(x + this.rnd() * 3 - 1.5, z + this.rnd() * 3 - 1.5, us[0].team); slots.push([p.x, p.z]); }
      // melee to the front rank, siege to the back
      const rank = { melee: 0, heavy: 0, titan: 1, scout: 1, ranged: 2, worker: 3, siege: 4 };
      const side = u => -(u.x - cx) * sa + (u.z - cz) * ca;
      const line = us.slice().sort((p, q) => (rank[U[p.type].role] || 0) - (rank[U[q.type].role] || 0));
      for (let r = 0; r * cols < line.length; r++) line.slice(r * cols, (r + 1) * cols).sort((p, q) => side(p) - side(q)).forEach((u, i) => { const p = slots[r * cols + i]; this.give(u, { t: o.t || 'move', x: p[0], z: p[1] }, o.queue); });
    }

    /** The "right-click" rule: decide what each unit should do with a target. */
    command(us, e, x, z, queue) {
      const movers = [];
      for (const u of us) {
        const w = U[u.type].role === 'worker';
        if (!e) { movers.push(u); continue; }
        if (e.kind === 'r') { if (w && !(e.res === 'food' && this.teams[u.team].faction === 'quorum')) this.give(u, { t: 'gather', id: e.id, res: e.res, x: e.x, z: e.z }, queue); else movers.push(u); }
        else if (e.team === u.team) {
          if (e.kind === 'b' && w) {
            if (!e.done || (e.hp < e.max && !(e.type === 'farm'))) this.give(u, { t: 'build', id: e.id }, queue);
            else if (e.type === 'farm') this.give(u, { t: 'gather', id: e.id, res: 'food', x: e.x, z: e.z }, queue);
            else if (B[e.type].drop && u.carry.n > 0 && B[e.type].drop.includes(u.carry.res)) this.give(u, { t: 'drop', id: e.id }, queue);
            else movers.push(u);
          } else if (e.kind === 'u' && w && e !== u && e.hp < this.stat(e).hp) this.give(u, { t: 'build', id: e.id }, queue);
          else movers.push(u);
        } else if (U[e.type] && U[e.type].role === 'prey') { if (w && this.teams[u.team].faction !== 'quorum') this.give(u, { t: 'hunt', id: e.id }, queue); else this.give(u, { t: 'attack', id: e.id }, queue); }
        else this.give(u, { t: 'attack', id: e.id }, queue);
      }
      this.move(movers, x, z, { queue });
    }

    // ------------------------------------------------------------ main step
    step() {
      const day = this.atmos.sol; this.tick++; this.time += DT; this.budget = 14000;
      if (this.over) { for (const u of this.units) { u.px = u.x; u.pz = u.z; u.pd = u.dir; u.an = 0; } this.tickShots(); return; }
      this.hash();
      for (const b of this.blds) b.nb = 0;
      for (const u of this.units) { u.px = u.x; u.pz = u.z; u.pd = u.dir; }
      for (const u of this.units) if (u.hp > 0) this.tickUnit(u);
      this.separate();
      for (const b of this.blds) if (b.hp > 0) this.tickBuilding(b);
      this.tickShots(); if (this.blasts.length) this.detonate();
      this.sweep();
      if (this.tick % 5 === 0) this.look();
      for (const t of this.teams) if (t.ai && !t.out && (this.tick + t.id * 7) % 20 === 0) t.ai.think();
      if (this.tick % 20 === 0) this.referee();
      this.atmos.step(DT);
      if (this.tick % 20 === 0) { this.grid.step(1); this.upkeep(); }
      if (this.living && this.tick % 40 === 0) this.grow(2);
      if (this.atmos.sol !== day) { this.say('dawn', 0, 0, { sol: this.atmos.sol }); for (const t of this.teams) if (t.debt > 0) { t.debt *= M.ECON.loan.interest; if (t.human) this.say('interest', 0, 0, { debt: Math.round(t.debt) }); } }
    }

    /** Once a second: suit air, hard-light shields, Red Wind healing, forked minds. */
    upkeep() {
      const G = this, A = M.AIR;
      for (const u of this.units) {
        if (u.team < 0 || u.hp <= 0) continue; const s = this.stat(u);
        if (s.role === 'worker' || s.role === 'melee' || s.role === 'ranged') u.air = this.grid.air(u.team, u.x, u.z) ? Math.min(A.tank, u.air + A.refill) : Math.max(0, u.air - 1);
        if (s.f === 'quorum' && u.type !== 'shard' && u.hp < s.hp && u.hp > s.hp * .7 && this.time - (u.hurt || -99) > 6) u.hp = Math.min(s.hp, u.hp + 3);
      }
      for (const c of this.atmos.s.cells) this.near(c.x, c.z, c.r, u => { if (u.team === c.team) u.hp = Math.min(G.stat(u).hp, u.hp + M.ABILITIES.wind.heal); });
      for (const u of this.units) if (u.type === 'shard' && u.hp > 0 && u.vote && this.time >= u.vote.until) this.merge(u);
    }

    // ------------------------------------------------------------ living ground (Covenant)
    /** Spread bloom around Covenant buildings and pay for it. */
    grow(dt) {
      const N = this.N, m = this.bloom, E = M.ECON; m.fill(0); for (const [k, t] of this.burn) if (t <= this.time) this.burn.delete(k);
      for (const t of this.teams) t.bloom = 0;
      for (const b of this.blds) {
        const t = this.teams[b.team]; if (t.faction !== 'vorr' || !b.done || B[b.type].cls === 'tube' || b.type === 'wall' || b.type === 'gate') continue;
        b.br = Math.min(E.bloomR[b.type] || E.bloomR.default, b.br + dt / E.bloomEvery); const d = M.disc(b.br + b.size / 2), x = b.x | 0, z = b.z | 0;
        for (let i = 0; i < d.length; i += 2) { const X = x + d[i], Z = z + d[i + 1]; if (X < 1 || Z < 1 || X >= N - 1 || Z >= N - 1) continue; const k = Z * N + X; if (!m[k] && !this.map.block[k] && !this.burn.has(k)) { m[k] = b.team + 1; t.bloom++; } }
      }
      for (const t of this.teams) if (t.bloom) { const f = E.bloom * Math.sqrt(t.bloom) * dt; t.res.food += f; t.stats.got.food += f; }
    }
    /** Explosions kill living ground for a while. */
    scorch(x, z, r) { if (!this.living) return; const N = this.N, d = M.disc(r); x |= 0; z |= 0; for (let i = 0; i < d.length; i += 2) { const X = x + d[i], Z = z + d[i + 1]; if (X >= 0 && Z >= 0 && X < N && Z < N) { const k = Z * N + X; this.burn.set(k, this.time + M.ECON.burn); this.bloom[k] = 0; } } }

    // ------------------------------------------------------------ super-unit abilities
    ability(u) { return M.ABILITIES[U[u.type].ability]; }
    /** Use a super-unit's ability. x, z only matter for aimed ones. */
    cast(u, x, z) {
      const a = this.ability(u), id = U[u.type].ability; if (!a || u.hp <= 0 || this.time < u.ready || u.order.t === 'cast' || (a.cost && !this.pay(this.teams[u.team], a.cost))) return false;
      u.ready = this.time + a.cd;
      if (id === 'driver') { this.give(u, { t: 'cast', x, z, w: a.wind }); this.say('charge', u.x, u.z, { team: u.team, id: u.id }); }
      else if (id === 'wind') { this.atmos.call(u.x, u.z, a.r, a.dust, a.time, u.team); this.say('redwind', u.x, u.z, { team: u.team }); }
      else if (id === 'fork') this.fork(u, a); else if (id === 'merge') this.merge(u);
      return true;
    }
    fire(u, o) {
      const a = M.ABILITIES.driver, l = Math.hypot(o.x - u.x, o.z - u.z) || 1, dx = (o.x - u.x) / l, dz = (o.z - u.z) / l, s = { atk: a.dmg, blast: 1, rng: 1 }, hit = new Set();
      this.near(u.x + dx * a.len / 2, u.z + dz * a.len / 2, a.len / 2 + 2, e => {
        if (!this.hostile(u.team, e.team)) return; const px = e.x - u.x, pz = e.z - u.z, f = px * dx + pz * dz, q = pz * dx - px * dz; if (f < 0 || f > a.len || Math.abs(q) > a.half + this.stat(e).r) return;
        this.hit(e, u, s); if (e.hp > 0 && U[e.type].cls.includes('infantry')) { const k = Math.sign(q) || 1; e.fly = .9; e.vx = dx * 1.6 - dz * k * 2; e.vz = dz * 1.6 + dx * k * 2; e.path = null; }
      });
      for (let f = 1; f <= a.len; f += .4) for (const q of [-a.half, 0, a.half]) { const X = (u.x + dx * f - dz * q) | 0, Z = (u.z + dz * f + dx * q) | 0; if (X < 0 || Z < 0 || X >= this.N || Z >= this.N) continue; const k = Z * this.N + X; for (const id of [this.occ[k], this.pipe[k]]) { const e = id && this.ent(id); if (e && e.kind === 'b' && !hit.has(id)) { hit.add(id); this.hit(e, u, { atk: a.bld, blast: 1, rng: 1 }); } } if (!q) this.scorch(X, Z, 1); }
      this.say('driver', u.x, u.z, { team: u.team, dx, dz, len: a.len });
    }
    fork(u, a) {
      const vote = { id: u.id, until: this.time + a.time, ready: u.ready };
      for (let i = 0; i < a.n; i++) { const w = u.dir + i / a.n * 6.283, p = this.freeNear(u.x + Math.cos(w) * 1.3, u.z + Math.sin(w) * 1.3, u.team), c = this.addUnit(u.team, 'shard', p.x, p.z); c.hp = u.hp / a.n; c.vote = vote; c.dir = c.pd = w; this.teams[u.team].stats.made--; }
      u.hp = 0; u.gone = true; this.say('fork', u.x, u.z, { team: u.team, vote: u.id });
    }
    merge(u) {
      const all = this.units.filter(e => e.type === 'shard' && e.hp > 0 && e.vote && e.vote.id === u.vote.id), hp = all.reduce((n, e) => n + e.hp, 0); for (const e of all) { e.hp = 0; e.gone = true; }
      const n = this.addUnit(u.team, 'ninth', u.x, u.z); this.teams[u.team].stats.made--; n.hp = Math.min(this.stat(n).hp, hp); n.ready = u.vote.ready; n.dir = n.pd = u.dir; this.say('merge', u.x, u.z, { team: u.team, id: n.id });
    }
    /** A dying reactor hurts everyone near it. */
    detonate() {
      const R = M.REACTOR_BLAST, l = this.blasts; this.blasts = [];
      for (const b of l) { this.near(b.x, b.z, R.r + 1, (e, d) => { e.hp -= R.dmg * (1 - .6 * Math.min(1, d / (R.r + 1))); e.hurt = this.time; }); for (const c of this.blds) if (c.hp > 0) { const d = this.rdist(b.x, b.z, c); if (d < R.r) { c.hp -= R.dmg * (1 - .6 * d / R.r); c.hurt = this.time; } } this.scorch(b.x, b.z, R.r + 1); }
    }

    hash() {
      const h = this.head, HC = this.HC; h.fill(-1);
      if (this.next.length < this.units.length) this.next = new Int32Array(this.units.length * 2);
      this.units.forEach((u, i) => { const c = (u.z >> 1) * HC + (u.x >> 1); this.next[i] = h[c]; h[c] = i; });
    }
    /** Visit living units near a point. */
    near(x, z, r, fn) {
      const HC = this.HC, x0 = Math.max(0, (x - r) >> 1), x1 = Math.min(HC - 1, (x + r) >> 1), z0 = Math.max(0, (z - r) >> 1), z1 = Math.min(HC - 1, (z + r) >> 1);
      for (let b = z0; b <= z1; b++) for (let a = x0; a <= x1; a++) for (let i = this.head[b * HC + a]; i >= 0; i = this.next[i]) { const u = this.units[i]; if (u && u.hp > 0) { const d = Math.hypot(u.x - x, u.z - z); if (d <= r) fn(u, d); } }
    }

    /** Best enemy within r. Buildings are only considered when asked for. */
    acquire(u, r, withBuildings) {
      let best = null, bs = 1e9; const s = u.kind === 'b' ? B[u.type] : this.stat(u), minR = s.minR || 0;
      r = Math.max(3, r * this.atmos.sight(u.x, u.z, u.team));
      this.near(u.x, u.z, r, (e, d) => {
        if (!this.hostile(u.team, e.team) || d < minR) return;
        const er = U[e.type].role; if (er === 'prey') return;
        if (e.team < 0 && u.team >= 0 && d > 5.5 && e.order.t === 'idle') return;
        if (u.team === this.o.human && !this.seen(e)) return;
        let v = d + (er === 'worker' ? 2.5 : 0); if (s.bonus) for (const c of U[e.type].cls) if (s.bonus[c]) v -= 1.5;
        if (v < bs) { bs = v; best = e; }
      });
      if (withBuildings && (!best || s.role === 'siege')) {
        let bb = null; bs = 1e9;
        for (const b of this.blds) {
          if (b.team === u.team || b.hp <= 0) continue; const d = this.rdist(u.x, u.z, b); if (d > r) continue;
          const v = d + (b.type === 'wall' ? 7 : b.type === 'tube' ? 8 : b.type === 'farm' ? 5 : b.type === 'tower' ? -2 : 0); if (v < bs) { bs = v; bb = b; }
        }
        if (bb) best = bb;
      }
      return best;
    }

    // ------------------------------------------------------------ movement
    /** Walk toward a goal. Returns 1 on arrival, 0 while moving, -1 when it cannot be reached. */
    go(u, goal, key) {
      if (u.gk !== key) { u.gk = key; u.path = null; u.fail = 0; u.stuck = 0; u.wait = 0; }
      if (!u.path) {
        if (u.wait > 0) { u.wait -= DT; return 0; }
        if (this.budget <= 0) return 0;
        const p = M.findPath(this, u.x, u.z, goal, u.team); this.budget -= p.cost + 60;
        if (!p.pts.length) { if (p.ok) return 1; u.fail++; u.wait = .5; return u.fail > 2 ? -1 : 0; }
        u.path = p.pts; u.pi = 0; u.pok = p.ok; u.lx = u.x; u.lz = u.z;
      }
      if (this.follow(u)) { u.path = null; if (u.pok) return 1; u.fail++; u.wait = .6; return u.fail > 1 ? -1 : 0; }
      return 0;
    }
    follow(u) {
      const s = this.stat(u), w = u.path[u.pi], dx = w[0] - u.x, dz = w[1] - u.z, d = Math.hypot(dx, dz), last = u.pi === u.path.length - 1;
      let v = s.spd * DT * this.atmos.speed(u.x, u.z, s.role, u.team) * (u.air > 0 ? 1 : M.AIR.slow);
      u.an = 1;
      if (d <= v || (!last && d < .3)) { if (last) { u.x = w[0]; u.z = w[1]; return true; } u.pi++; return false; }
      const want = Math.atan2(dx, dz), turn = M.angDiff(u.dir, want), rate = s.r > .4 ? .22 : .4;
      u.dir += M.clamp(turn, -rate, rate);
      if (Math.abs(turn) > 1.2 && s.r > .4) v *= .35;
      const nx = u.x + dx / d * v, nz = u.z + dz / d * v;
      if (this.passAt(nx, nz, u.team) || !this.passAt(u.x, u.z, u.team)) { u.x = nx; u.z = nz; }
      else if (this.passAt(nx, u.z, u.team)) u.x = nx; else if (this.passAt(u.x, nz, u.team)) u.z = nz; else { u.path = null; u.wait = .1; return false; }
      if ((this.tick + u.id) % 20 === 0) {
        if (Math.hypot(u.x - u.lx, u.z - u.lz) < s.spd * .3) { u.stuck++; if (last && d < 1.6 && u.stuck > 1) { u.stuck = 0; return true; } if (u.stuck === 2 || u.stuck === 4) u.path = null; if (u.stuck > 6) { u.stuck = 0; return true; } }
        else u.stuck = 0;
        u.lx = u.x; u.lz = u.z;
      }
      return false;
    }
    face(u, x, z) { u.dir += M.clamp(M.angDiff(u.dir, Math.atan2(x - u.x, z - u.z)), -.35, .35); }

    /** Keep units from standing inside each other. */
    separate() {
      const us = this.units, HC = this.HC;
      for (let i = 0; i < us.length; i++) {
        const a = us[i]; if (a.hp <= 0) continue; const ra = this.stat(a).r, cx = a.x >> 1, cz = a.z >> 1;
        for (let q = Math.max(0, cz - 1); q <= Math.min(HC - 1, cz + 1); q++) for (let p = Math.max(0, cx - 1); p <= Math.min(HC - 1, cx + 1); p++) for (let j = this.head[q * HC + p]; j >= 0; j = this.next[j]) {
          if (j <= i) continue; const b = us[j]; if (!b || b.hp <= 0) continue;
          const min = (ra + this.stat(b).r) * .92; let dx = b.x - a.x, dz = b.z - a.z; const d2 = dx * dx + dz * dz; if (d2 >= min * min) continue;
          const wa = a.an >= 3 ? 0 : a.an === 2 ? .15 : a.order.t === 'hold' ? .1 : 1, wb = b.an >= 3 ? 0 : b.an === 2 ? .15 : b.order.t === 'hold' ? .1 : 1; if (wa + wb === 0) continue;
          let d = Math.sqrt(d2); if (d < .01) { dx = Math.cos(a.id); dz = Math.sin(a.id); d = 1; }
          const push = (min - d) * .35 / (wa + wb) / d, m1 = ra * ra, m2 = this.stat(b).r ** 2, k = m2 / (m1 + m2) * 2;
          this.nudge(a, -dx * push * wa * k, -dz * push * wa * k); this.nudge(b, dx * push * wb * (2 - k), dz * push * wb * (2 - k));
        }
      }
    }
    nudge(u, dx, dz) { if (this.passAt(u.x + dx, u.z + dz, u.team)) { u.x += dx; u.z += dz; } }

    // ------------------------------------------------------------ unit behaviour
    tickUnit(u) {
      const s = this.stat(u), o = u.order, slot = (this.tick + u.id) % 8 === 0; u.an = 0; if (u.cd > 0) u.cd -= DT;
      if (u.fly > 0) { u.fly -= DT; this.nudge(u, u.vx * DT, u.vz * DT); return; }
      switch (o.t) {
        case 'idle': {
          if (s.role === 'prey') { if (slot && this.rnd() < .012) { const p = { x: u.hx + this.rnd() * 5 - 2.5, z: u.hz + this.rnd() * 5 - 2.5 }; if (this.passAt(p.x, p.z, -1)) this.give(u, { t: 'graze', x: p.x, z: p.z }); } break; }
          if (s.role === 'worker' || !slot) break;
          const e = this.acquire(u, u.team < 0 ? s.sight : s.sight + .5); if (e) { u.order = { t: 'attack', id: e.id, auto: 1 }; u.gk = ''; u.path = null; }
          else if (u.team < 0 && this.rnd() < .01) { const p = { x: u.hx + this.rnd() * 3 - 1.5, z: u.hz + this.rnd() * 3 - 1.5 }; if (this.passAt(p.x, p.z, -1)) this.give(u, { t: 'graze', x: p.x, z: p.z }); }
          break;
        }
        case 'graze': case 'move': {
          const r = this.go(u, { x0: o.x, z0: o.z, x1: o.x, z1: o.z, R: .72, pt: true }, 'm' + o.x.toFixed(1) + ',' + o.z.toFixed(1));
          if (r) { if (o.t === 'graze') { u.order = { t: 'idle' }; u.path = null; } else this.nextOrder(u); }
          break;
        }
        case 'hold': { if (!o.id || !this.fight(u, s, o.id, true)) { o.id = 0; if (slot) { const e = this.acquire(u, Math.max(1.6, s.rng), true); if (e) o.id = e.id; } } break; }
        case 'amove': case 'patrol': {
          if (o.id && !this.fight(u, s, o.id, false, s.sight + 4)) { o.id = 0; u.gk = ''; }
          if (o.id) break;
          if (slot) { const e = this.acquire(u, s.sight + 1, true); if (e && e.id !== o.skip) { o.id = e.id; break; } }
          const r = this.go(u, { x0: o.x, z0: o.z, x1: o.x, z1: o.z, R: .72, pt: true }, 'm' + o.x.toFixed(1) + ',' + o.z.toFixed(1));
          if (r) { if (o.t === 'patrol') { u.order = { t: 'patrol', x: o.bx, z: o.bz, bx: o.x, bz: o.z }; u.gk = ''; } else this.nextOrder(u); }
          break;
        }
        case 'attack': {
          const leash = u.team < 0 && Math.hypot(u.x - u.hx, u.z - u.hz) > 9;
          if (leash || !this.fight(u, s, o.id, false, o.auto ? s.sight + 4 : 0)) {
            if (o.auto) { const x = u.hx, z = u.hz; if (Math.hypot(u.x - x, u.z - z) > 1.5) { this.give(u, { t: u.team < 0 ? 'graze' : 'move', x, z }); } else u.order = { t: 'idle' }; }
            else this.nextOrder(u);
          }
          break;
        }
        case 'hunt': {
          const e = this.ent(o.id);
          if (!e || e.hp <= 0) { const c = this.nodes.find(n => n.node === 'carcass' && n.from === o.id) || this.findNode(u, 'food', u.x, u.z, 7); if (c) this.give(u, { t: 'gather', id: c.id, res: 'food', x: c.x, z: c.z }); else this.nextOrder(u); break; }
          const d = this.gap(u, e);
          if (d < 3.2) { this.face(u, e.x, e.z); u.path = null; u.an = 2; if (u.cd <= 0) { u.cd = 1.1; u.at = this.time; this.shoot(u, e, { atk: 5, proj: M.SHOT[this.teams[u.team].faction] }); } }
          else if (this.go(u, { x0: e.x, z0: e.z, x1: e.x, z1: e.z, R: 2.6 }, 'h' + (e.x >> 1) + ',' + (e.z >> 1)) < 0) this.nextOrder(u);
          break;
        }
        case 'gather': this.tickGather(u, s, o); break;
        case 'drop': { const b = this.ent(o.id); if (!b || b.hp <= 0) { this.nextOrder(u); break; } if (this.rdist(u.x, u.z, b) < .85) { this.deposit(u); this.nextOrder(u); } else if (this.go(u, this.rect(b, .78), 'd' + b.id) < 0) this.nextOrder(u); break; }
        case 'build': this.tickBuild(u, s, o); break;
        case 'cast': this.face(u, o.x, o.z); u.an = 2; if ((o.w -= DT) <= 0) { this.fire(u, o); u.at = this.time; this.nextOrder(u); } break;
      }
    }
    rect(b, R) { const s = b.size || 1; return { x0: b.tx, z0: b.tz, x1: b.tx + s, z1: b.tz + s, R }; }

    /** Pursue and hit a target. Returns false when the fight is over. */
    fight(u, s, id, still, leash) {
      const e = this.ent(id); if (!e || e.hp <= 0 || !this.hostile(u.team, e.team)) return false;
      if (u.team === this.o.human && e.kind === 'u' && !this.seen(e)) return false;
      const d = this.gap(u, e), reach = s.rng > 0 ? s.rng : s.r + (e.kind === 'b' ? .62 : .32);
      if (leash && d > leash) return false;
      if (s.minR && d < s.minR) return false;
      if (d <= reach) {
        u.path = null; u.gk = ''; this.face(u, e.x, e.z); u.an = 2;
        if (u.cd <= 0) { u.cd = s.rof * (u.air > 0 ? 1 : M.AIR.rof); u.at = this.time; if (s.rng) this.shoot(u, e, s); else { this.say('melee', e.x, e.z, { u: u.id, big: s.role === 'titan' || s.role === 'heavy', team: u.team }); this.hit(e, u, s); if (s.splash) this.splash(e.x, e.z, s.splash, u, s, e.id, .6); } }
        return true;
      }
      if (still) return false;
      const R = Math.max(.75, s.rng - .4), g = e.kind === 'b' ? this.rect(e, s.rng ? R : .78) : { x0: e.x, z0: e.z, x1: e.x, z1: e.z, R: s.rng ? R : .75 };
      const r = this.go(u, g, 'a' + id + (e.kind === 'u' ? ':' + (e.x | 0) + ',' + (e.z | 0) : ''));
      if (r < 0) { if (u.order.t === 'amove') u.order.skip = id; return false; }
      if (r === 1 && e.kind === 'u' && !s.rng) { const dx = e.x - u.x, dz = e.z - u.z, l = Math.hypot(dx, dz) || 1; this.nudge(u, dx / l * s.spd * DT, dz / l * s.spd * DT); u.an = 1; }
      return true;
    }

    shoot(u, e, s) {
      const top = u.kind === 'b' ? u.y + B[u.type].h * .92 : this.y(u.x, u.z) + (U[u.type].h * .62), a = u.kind === 'b' ? 0 : u.dir;
      const proj = u.kind === 'b' ? M.SHOT[this.teams[u.team].faction] : s.proj, blast = !!s.blast;
      const p = { id: this.nid++, proj, x: u.x + Math.sin(a) * .4, z: u.z + Math.cos(a) * .4, y: top, tid: blast ? 0 : e.id, tx: e.x, tz: e.z, ty: this.y(e.x, e.z) + .5, src: u.id, team: u.team, s, st: u.type, sk: u.kind, t: 0 };
      if (blast && e.kind === 'u' && e.path) { p.tx += (this.rnd() - .5) * 1.6; p.tz += (this.rnd() - .5) * 1.6; }
      p.sx = p.x; p.sz = p.z; p.sy = p.y; const v = { laser: 26, shell: 20, acid: 11, bomb: 7.5, boulder: 7, orb: 7.5, rail: 42, arc: 24 }[proj] || 20; p.dur = Math.max(.05, Math.hypot(p.tx - p.x, p.tz - p.z) / v);
      this.shots.push(p); this.say('shot', p.x, p.z, { proj, team: u.team, y: top });
    }
    tickShots() {
      for (const p of this.shots) {
        p.t += DT; const e = p.tid && this.ent(p.tid); if (e) { p.tx = e.x; p.tz = e.z; }
        if (p.t < p.dur) continue;
        p.done = true; this.say('impact', p.tx, p.tz, { proj: p.proj, dx: p.tx - p.sx, dz: p.tz - p.sz }); if (p.s.blast || p.s.splash >= 1) this.scorch(p.tx, p.tz, p.s.splash * .7);
        const u = this.ent(p.src) || { id: 0, team: p.team, type: p.st, kind: p.sk, x: p.sx, z: p.sz };
        if (e && e.hp > 0) this.hit(e, u, p.s);
        if (p.s.splash) this.splash(p.tx, p.tz, p.s.splash, u, p.s, p.tid, p.s.blast ? 1 : .5);
      }
      if (this.shots.some(p => p.done)) this.shots = this.shots.filter(p => !p.done);
    }
    splash(x, z, r, u, s, skip, k) {
      this.near(x, z, r + .5, (e, d) => { if (e.id !== skip && this.hostile(u.team, e.team)) this.hit(e, u, s, k * (d > r * .6 ? .6 : 1)); });
      if (s.blast || s.role === 'titan') for (const b of this.blds) if (b.team !== u.team && b.id !== skip && b.hp > 0 && this.rdist(x, z, b) < r * .5) this.hit(b, u, s, k);
    }
    hit(e, u, s, k = 1) {
      if (e.hp <= 0 || !this.hostile(u.team, e.team)) return;
      const es = e.kind === 'b' ? M.BUILD_ARM : this.stat(e), cls = e.kind === 'b' ? (B[e.type].cls ? ['building', B[e.type].cls] : ['building']) : es.cls; let d = s.atk;
      if (s.bonus) for (const c of cls) d += s.bonus[c] || 0;
      if (!s.blast) d -= s.rng || s.proj ? es.prc : es.arm;
      if (e.kind === 'u' && u.kind) { const dy = this.y(u.x, u.z) - this.y(e.x, e.z); if (dy > .7) d *= 1.25; else if (dy < -.7) d *= .8; }
      e.hp -= Math.max(1, d) * k; e.hurt = this.time; e.hdx = e.x - u.x; e.hdz = e.z - u.z;
      if (e.hp <= 0 && !e.killer) { e.killer = u.team; if (u.team >= 0) this.teams[u.team].stats[e.kind === 'b' ? 'razed' : 'killed'] += 1; }
      // reactions
      if (e.team >= 0) {
        const t = this.teams[e.team]; if (u.team >= 0 || e.kind === 'b') t.alert = { x: e.x, z: e.z, t: this.time };
        if (this.time - t.warn > 9 && t.human) { this.say('attacked', e.x, e.z, { what: e.kind === 'b' ? this.bname(e) : es.name, wild: u.team < 0 }); }
        if (t.human) t.warn = this.time;
      }
      if (e.kind === 'u' && u.id) {
        const er = es.role, idle = e.order.t === 'idle' || e.order.t === 'graze';
        if (er === 'prey') { const a = Math.atan2(e.z - u.z, e.x - u.x) + this.rnd() - .5, p = this.freeNear(e.x + Math.cos(a) * 3.5, e.z + Math.sin(a) * 3.5, -1); this.give(e, { t: 'graze', x: p.x, z: p.z }); }
        else if (idle && er !== 'worker') { this.give(e, { t: 'attack', id: u.id, auto: 1 }); }
        else if (er === 'worker' && u.team < 0 && e.order.t !== 'attack' && e.order.t !== 'move') { const back = e.order; this.give(e, { t: 'attack', id: u.id }); if (back.t !== 'idle') e.q.push(back); }
        if (er !== 'prey') this.near(e.x, e.z, 6, f => { if (f.team === e.team && f.order.t === 'idle' && f !== e && !['worker', 'prey'].includes(U[f.type].role)) this.give(f, { t: 'attack', id: u.id, auto: 1 }); });
      }
    }

    // ------------------------------------------------------------ gathering
    findNode(u, res, x, z, r) {
      let best = null, bs = r || 14;
      for (const n of this.nodes) {
        if (n.res !== res || n.amt <= 0 || n.id === u.bad) continue;
        const d = Math.hypot(n.x - x, n.z - z); if (d > bs) continue;
        if (u.team === this.o.human && this.fogOn && !this.vis[n.tz * this.N + n.tx]) continue;
        const v = d + (n.g || 0) * 1.1 + (n.node === 'tree' && !this.edge(n) ? 6 : 0);
        if (v < bs) { bs = v; best = n; }
      }
      return best;
    }
    edge(n) { const N = this.N, k = n.tz * N + n.tx; return !this.map.block[k - 1] && !this.occ[k - 1] || !this.map.block[k + 1] && !this.occ[k + 1] || !this.map.block[k - N] && !this.occ[k - N] || !this.map.block[k + N] && !this.occ[k + N]; }
    dropFor(u, res) {
      let best = null, bd = 1e9;
      for (const b of this.blds) if (b.team === u.team && b.done && b.hp > 0 && B[b.type].drop && B[b.type].drop.includes(res)) { const d = this.rdist(u.x, u.z, b); if (d < bd) { bd = d; best = b; } }
      return best;
    }
    deposit(u) {
      const c = u.carry, t = this.teams[u.team]; if (c.n <= 0) return;
      if (c.res === 'metal' && t.debt > 0) { const pay = Math.min(t.debt, c.n * M.ECON.loan.garnish); t.debt -= pay; t.res.metal -= pay; if (t.debt < .5) { t.debt = 0; if (t.human) this.say('paid', 0, 0); } }
      t.res[c.res] += c.n; t.stats.got[c.res] += c.n; this.say('drop', u.x, u.z, { team: u.team, res: c.res, n: Math.round(c.n) }); c.n = 0;
    }
    farmer(b, me) { for (const u of this.units) if (u.id !== me && u.team === b.team && u.order.t === 'gather' && u.order.id === b.id && u.hp > 0) return u; return null; }
    tickGather(u, s, o) {
      const t = this.teams[u.team], c = u.carry, max = t.mod.carry;
      if (o.back) {
        const b = this.dropFor(u, c.res); if (!b || c.n <= 0) { o.back = false; if (!b) this.nextOrder(u); return; }
        if (this.rdist(u.x, u.z, b) < .85) { this.deposit(u); o.back = false; u.gk = ''; u.path = null; if (o.end) this.nextOrder(u); return; }
        if (this.go(u, this.rect(b, .78), 'd' + b.id) < 0) this.nextOrder(u);
        return;
      }
      let n = this.ent(o.id);
      const farm = n && n.kind === 'b';
      if (farm && (n.hp <= 0 || !n.done || ((this.tick + u.id) % 40 === 0 && this.farmer(n, u.id)))) n = null;
      if (!n || (!farm && n.amt <= 0)) {
        const f = this.findNode(u, o.res, o.x, o.z) || (o.res === 'food' && this.freeFarm(u));
        if (!f) { if (c.n > 0 && c.res === o.res) { o.back = true; o.end = true; } else this.nextOrder(u); return; }
        o.id = f.id; o.x = f.x; o.z = f.z; u.gk = ''; u.path = null; return;
      }
      const inside = farm ? this.rdist(u.x, u.z, n) < .05 : this.rdist(u.x, u.z, n) < (n.node === 'carcass' ? .7 : .82);
      if (!inside) {
        const goal = farm ? { x0: n.x + ((u.id % 3) - 1) * .5, z0: n.z + ((u.id % 2) - .5) * .7, x1: n.x, z1: n.z, R: .72 } : this.rect(n, .78); if (farm) { goal.x1 = goal.x0; goal.z1 = goal.z0; goal.pt = true; }
        if (this.go(u, goal, 'g' + n.id) < 0) { u.bad = n.id; const f = this.findNode(u, o.res, o.x, o.z); if (f && (o.miss = (o.miss | 0) + 1) < 5) { o.id = f.id; u.gk = ''; } else this.nextOrder(u); }
        return;
      }
      const kind = farm ? 'food' : n.res; if (c.res !== kind) { c.res = kind; c.n = 0; }
      if (farm && n.food <= 0) {
        if (t.res.wood >= B.farm.reseed) { t.res.wood -= B.farm.reseed; n.food = B.farm.food + t.mod.farm; } else { if (c.n > 0) o.back = true; return; }
      }
      u.path = null; u.an = 3; if (!farm) this.face(u, n.x, n.z); else if ((this.tick + u.id) % 90 === 0) u.dir += this.rnd() * 3 - 1.5;
      const rate = (farm ? M.FARM_RATE : M.NODES[n.node].rate) * t.mod.g[c.res] * (t.level ? M.LEVELS[t.level].gather : 1) * DT, got = Math.min(rate, farm ? n.food : n.amt, max - c.n);
      c.n += got; if (farm) n.food -= got; else { n.amt -= got; if (n.amt <= .001) n.amt = 0; }
      if ((this.tick + u.id) % 26 === 0) this.say('work', u.x, u.z, { res: c.res, farm, team: u.team });
      if (c.n >= max - .01) o.back = true;
    }
    freeFarm(u) {
      let best = null, bd = 22; const busy = new Set(); for (const v of this.units) if (v !== u && v.team === u.team && v.order.t === 'gather') busy.add(v.order.id);
      for (const b of this.blds) if (b.team === u.team && b.type === 'farm' && b.done && b.hp > 0 && !busy.has(b.id)) { const d = Math.hypot(b.x - u.x, b.z - u.z); if (d < bd) { bd = d; best = b; } }
      return best;
    }

    // ------------------------------------------------------------ building and repair
    tickBuild(u, s, o) {
      const b = this.ent(o.id), t = this.teams[u.team], full = b && (b.kind === 'b' ? b.max : this.stat(b).hp);
      if (!b || b.hp <= 0 || (b.kind === 'b' && b.done && b.hp >= full) || (b.kind === 'u' && b.hp >= full)) { this.afterBuild(u, b, o); return; }
      const flat = b.kind === 'b' && B[b.type].flat, d = b.kind === 'b' ? this.rdist(u.x, u.z, b) : this.gap(u, b);
      if (d > (b.kind === 'b' ? .85 : .7)) {
        const g = b.kind === 'b' ? this.rect(b, flat ? .3 : .78) : { x0: b.x, z0: b.z, x1: b.x, z1: b.z, R: 1 };
        if (this.go(u, g, 'b' + b.id + (b.kind === 'u' ? ':' + (b.x | 0) + (b.z | 0) : '')) < 0) this.nextOrder(u);
        return;
      }
      u.path = null; this.face(u, b.x, b.z); u.an = 4;
      if ((this.tick + u.id) % 24 === 0) this.say('work', u.x, u.z, { res: 'build', team: u.team });
      if (b.kind === 'b' && !b.done) {
        const dp = DT / B[b.type].time * (b.nb++ ? .55 : 1); b.prog = Math.min(1, b.prog + dp); b.hp = Math.min(b.max, b.hp + dp * b.max * .96);
        if (b.prog >= 1) this.finish(b);
      } else {
        const c = .22 * DT; if (t.res.wood < c) { this.nextOrder(u); return; }
        t.res.wood -= c; b.hp = Math.min(full, b.hp + (b.kind === 'b' ? 14 : 5) * DT);
      }
    }
    finish(b) {
      b.done = true; b.prog = 1; const t = this.teams[b.team]; this.recap(t); this.grid.dirty = true;
      if (b.type === 'farm') b.food = B.farm.food + t.mod.farm;
      if (b.type === 'wonder') { t.wonderT = M.WONDER_TIME; this.say('wonder', b.x, b.z, { team: b.team }); }
      this.say('built', b.x, b.z, { team: b.team, what: this.bname(b), b: b.id });
    }
    /** What a builder does once the job is done. */
    afterBuild(u, b, o) {
      if (u.q.length) { this.nextOrder(u); return; }
      if (b && b.kind === 'b' && b.hp > 0) {
        if (b.type === 'farm' && !this.farmer(b, u.id)) { this.give(u, { t: 'gather', id: b.id, res: 'food', x: b.x, z: b.z }); return; }
        let near = null, nd = 9; for (const c of this.blds) if (c.team === u.team && !c.done && c.hp > 0) { const d = Math.hypot(c.x - u.x, c.z - u.z); if (d < nd) { nd = d; near = c; } }
        if (near) { this.give(u, { t: 'build', id: near.id }); return; }
        const drop = B[b.type].drop;
        if (drop && b.type !== 'hq') { let best = null, bd = 9; for (const r of drop) { const n = this.findNode(u, r, b.x, b.z, 9); if (n) { const d = Math.hypot(n.x - b.x, n.z - b.z); if (d < bd) { bd = d; best = n; } } } if (best) { this.give(u, { t: 'gather', id: best.id, res: best.res, x: best.x, z: best.z }); return; } }
      }
      this.nextOrder(u);
    }
    tickBuilding(b) {
      if (!b.done) return; const d = B[b.type], t = this.teams[b.team], q = b.queue[0];
      if (d.rng) {
        const s = b.sc && b.sm === t.mod ? b.sc : (b.sm = t.mod, b.sc = { atk: d.atk + t.mod.towerAtk, rng: d.rng + t.mod.towerRng, proj: d.proj, bonus: d.bonus, rof: d.rof });
        if (b.cd > 0) b.cd -= DT * b.eff; let e = b.tgt && this.ent(b.tgt);
        if (!e || e.hp <= 0 || this.gap(b, e) > s.rng + b.size / 2 || !this.seenBy(b.team, e)) { b.tgt = 0; e = (this.tick + b.id) % 8 === 0 ? this.acquire(b, s.rng + b.size / 2) : null; if (e) b.tgt = e.id; }
        if (e) { b.aim = Math.atan2(e.x - b.x, e.z - b.z); if (b.cd <= 0) { b.cd = s.rof; b.at = this.time; this.shoot(b, e, s); } }
      }
      if (!q) return;
      if (q.k === 'unit' && q.t === 0 && t.pop + U[q.id].pop > t.cap) { if (t.human && !b.capped) this.say('cap', b.x, b.z); b.capped = true; return; }
      b.capped = false; q.t += DT * b.eff;
      if (q.t < q.total) return;
      if (q.k === 'unit') {
        if (t.pop + U[q.id].pop > t.cap) { q.t = q.total; return; }
        b.queue.shift(); const r = b.rally, a = r ? Math.atan2(r.z - b.z, r.x - b.x) : Math.PI / 4, k = b.size / 2 + .7;
        const p = this.freeNear(b.x + Math.cos(a) * k * 1.2, b.z + Math.sin(a) * k * 1.2, b.team), u = this.addUnit(b.team, q.id, p.x, p.z); u.dir = u.pd = Math.PI / 2 - a;
        if (r) { const e = r.id && this.ent(r.id); if (e && U[q.id].role === 'worker' && (e.kind === 'r' || e.kind === 'b')) this.command([u], e, r.x, r.z); else { const f = this.freeNear(r.x + this.rnd() * 1.6 - .8, r.z + this.rnd() * 1.6 - .8, b.team); this.give(u, { t: 'move', x: f.x, z: f.z }); } }
        this.say('trained', b.x, b.z, { team: b.team, unit: q.id, id: u.id });
      } else if (q.k === 'tech') { b.queue.shift(); t.tech[q.id] = 1; this.restat(t); this.say('tech', b.x, b.z, { team: b.team, id: q.id }); }
      else { b.queue.shift(); t.age = q.id; t.aging = false; this.say('age', b.x, b.z, { team: b.team, age: q.id }); }
    }
    seenBy(team, e) { return team !== this.o.human || this.seen(e); }

    // ------------------------------------------------------------ deaths, vision, victory
    sweep() {
      let dead = false;
      for (const u of this.units) if (u.hp <= 0) {
        dead = true; this.ents.delete(u.id); const s = U[u.type]; if (u.gone) { this.teams[u.team].pop -= s.pop; continue; }
        this.say('die', u.x, u.z, { unit: u.type, team: u.team, dir: u.dir, vis: this.seen(u) });
        if (u.team >= 0) { const t = this.teams[u.team]; t.pop -= s.pop; t.stats.lost++; }
        if (s.food) { const c = this.addNode('carcass', u.x, u.z, { amt: s.food, rot: u.dir }); c.from = u.id; }
        if (s.loot && u.killer >= 0) { this.teams[u.killer].res.metal += s.loot; this.teams[u.killer].stats.got.metal += s.loot; this.say('drop', u.x, u.z, { team: u.killer, res: 'metal', n: s.loot }); }
      }
      if (dead) this.units = this.units.filter(u => u.hp > 0);
      let gone = false;
      for (const b of this.blds) if (b.hp <= 0) {
        gone = true; this.ents.delete(b.id); const t = this.teams[b.team];
        while (b.queue.length) this.cancel(b, 0);
        if (!B[b.type].flat) for (let a = 0; a < b.size; a++) for (let c = 0; c < b.size; c++) { const k = (b.tz + a) * this.N + b.tx + c; this.occ[k] = 0; this.gate[k] = 0; }
        if (b.type === 'wonder' && b.done) { t.wonderT = null; this.say('wonderlost', b.x, b.z, { team: b.team }); }
        if (B[b.type].flat) for (let a = 0; a < b.size; a++) for (let c = 0; c < b.size; c++) this.pipe[(b.tz + a) * this.N + b.tx + c] = 0;
        if (b.type === 'reactor' && b.done && !b.self) this.blasts.push({ x: b.x, z: b.z }); if (b.size > 2) this.scorch(b.x, b.z, b.size * .7);
        this.say('raze', b.x, b.z, { b: b.type, team: b.team, size: b.size, vis: this.seen(b) || b.seen });
      }
      if (gone) { this.grid.dirty = true; this.blds = this.blds.filter(b => b.hp > 0); this.teams.forEach(t => this.recap(t)); }
      if (this.tick % 10 === 0) {
        let spent = false; for (const n of this.nodes) { n.g = 0; if (n.amt <= 0) { spent = true; if (n.node === 'tree') this.say('felled', n.x, n.z, { sp: n.sp, rot: n.rot, sc: n.sc, id: n.id }); this.ents.delete(n.id); if (n.node !== 'carcass') this.occ[n.tz * this.N + n.tx] = 0; } }
        if (spent) { this.nodes = this.nodes.filter(n => n.amt > 0); this.nodesDirty = true; }
        for (const u of this.units) if (u.order.t === 'gather') { const n = this.ent(u.order.id); if (n && n.kind === 'r') n.g = (n.g || 0) + 1; }
      }
    }
    /** Refresh what the human player can see. */
    look() {
      if (!this.fogOn) { for (const b of this.blds) b.seen = true; return; }
      const v = this.vis, N = this.N, me = this.o.human; for (let i = 0; i < v.length; i++) if (v[i] === 2) v[i] = 1;
      const open = (x, z, r) => { const d = M.disc(r); x |= 0; z |= 0; for (let i = 0; i < d.length; i += 2) { const X = x + d[i], Z = z + d[i + 1]; if (X >= 0 && Z >= 0 && X < N && Z < N) v[Z * N + X] = 2; } };
      const k = (e, r) => Math.max(3, r * this.atmos.sight(e.x, e.z, me));
      for (const u of this.units) if (u.team === me) open(u.x, u.z, k(u, this.stat(u).sight));
      for (const b of this.blds) if (b.team === me) open(b.x, b.z, b.done && B[b.type].cls !== 'tube' ? k(b, B[b.type].sight + b.size / 2) : 2);
      for (const b of this.blds) if (!b.seen && (b.team === me || this.near4(b))) b.seen = true;
    }
    near4(b) { const v = this.vis, N = this.N; for (let a = 0; a < b.size; a++) for (let c = 0; c < b.size; c++) if (v[(b.tz + a) * N + b.tx + c] === 2) return true; return false; }
    referee() {
      for (const t of this.teams) if (!t.out) {
        const alive = this.blds.some(b => b.team === t.id && (b.type === 'hq' || b.type === 'barracks' || b.type === 'factory')) || this.units.some(u => u.team === t.id && U[u.type].role === 'worker');
        if (!alive) { t.out = true; this.say('fallen', 0, 0, { team: t.id }); for (const u of this.units) if (u.team === t.id) { u.hp = 0; u.self = true; } for (const b of this.blds) if (b.team === t.id) b.hp = 0; }
        else if (t.wonderT !== null) { const w = this.blds.find(b => b.team === t.id && b.type === 'wonder' && b.done); t.wonderT -= w ? w.eff : 1; if (t.wonderT <= 0) this.end(t.id, 'wonder'); }
      }
      const left = this.teams.filter(t => !t.out);
      if (this.over) return;
      if (this.human && this.human.out) this.end(left.length === 1 ? left[0].id : -1, 'conquest');
      else if (left.length === 1 && this.teams.length > 1) this.end(left[0].id, 'conquest');
    }
    end(team, how) { this.over = { team, how, won: team === this.o.human }; this.say('over', 0, 0, this.over); }
    score(t) { const s = t.stats, g = s.got; return Math.round((g.food + g.wood + g.rock + g.metal * 1.3) / 10 + s.killed * 12 + s.razed * 40 + t.age * 150 + Object.keys(t.tech).length * 25); }

    // ------------------------------------------------------------ saving
    save() {
      const r1 = v => Math.round(v * 100) / 100, first = this.map.nodes.length;
      const rle = []; let c = this.vis[0], n = 0; for (const v of this.vis) { const w = v ? 1 : 0; if (w === (c ? 1 : 0)) n++; else { rle.push(n); n = 1; c = w; } } rle.push(n);
      return {
        v: 2, o: this.o, time: r1(this.time), tick: this.tick, nid: this.nid, storm: this.atmos.s, burn: [...this.burn].map(([k, t]) => [k, r1(t)]), fog: [this.vis[0] ? 1 : 0, rle],
        nodes: this.nodes.filter(x => x.id <= first).map(x => [x.id, r1(x.amt)]), extra: this.nodes.filter(x => x.id > first).map(x => ({ id: x.id, node: x.node, x: r1(x.x), z: r1(x.z), amt: r1(x.amt), max: x.max, rot: r1(x.rot) })),
        units: this.units.map(u => ({ id: u.id, team: u.team, type: u.type, x: r1(u.x), z: r1(u.z), dir: r1(u.dir), hp: r1(u.hp), order: u.order, q: u.q, carry: { res: u.carry.res, n: r1(u.carry.n) }, hx: r1(u.hx), hz: r1(u.hz), air: u.air, ready: r1(u.ready), vote: u.vote })),
        blds: this.blds.map(b => ({ id: b.id, team: b.team, type: b.type, tx: b.tx, tz: b.tz, hp: r1(b.hp), done: b.done, prog: b.prog, queue: b.queue, rally: b.rally, food: r1(b.food), seen: b.seen, store: r1(b.store), br: r1(b.br) })),
        teams: this.teams.map(t => ({ res: t.res, age: t.age, tech: t.tech, aging: t.aging, out: t.out, wonderT: t.wonderT, stats: t.stats, debt: t.debt, ai: t.ai ? t.ai.save() : null }))
      };
    }
    restore(d) {
      this.time = d.time; this.tick = d.tick; this.atmos = new M.Atmos(this, d.storm); this.burn = new Map(d.burn);
      this.nid = d.nid + 100000; // temporary ids must not collide with saved ones
      const keep = new Map(d.nodes);
      for (const n of this.nodes) if (keep.has(n.id)) n.amt = keep.get(n.id); else { this.ents.delete(n.id); this.occ[n.tz * this.N + n.tx] = 0; }
      this.nodes = this.nodes.filter(n => keep.has(n.id));
      d.teams.forEach((s, i) => { const t = this.teams[i]; t.res = s.res; t.age = s.age; t.tech = s.tech; t.aging = s.aging; t.out = s.out; t.wonderT = s.wonderT; t.debt = s.debt; this.restat(t); });
      const as = (e, id) => { this.ents.delete(e.id); e.id = id; this.ents.set(id, e); };
      for (const n of d.extra) { const e = this.addNode(n.node, n.x, n.z, { amt: n.amt, rot: n.rot }); e.max = n.max; as(e, n.id); }
      for (const b of d.blds) { const e = this.addBuilding(b.team, b.type, b.tx, b.tz, b.done); as(e, b.id); Object.assign(e, { hp: b.hp, prog: b.prog, queue: b.queue, rally: b.rally, food: b.food, seen: b.seen, store: b.store, br: b.br }); const own = B[b.type].flat ? this.pipe : this.occ; for (let a = 0; a < e.size; a++) for (let c = 0; c < e.size; c++) own[(e.tz + a) * this.N + e.tx + c] = e.id; }
      for (const u of d.units) { const e = this.addUnit(u.team, u.type, u.x, u.z); as(e, u.id); Object.assign(e, { dir: u.dir, pd: u.dir, hp: u.hp, order: u.order, q: u.q, carry: u.carry, hx: u.hx, hz: u.hz, air: u.air, ready: u.ready, vote: u.vote }); }
      d.teams.forEach((s, i) => { this.teams[i].stats = s.stats; });
      let v = d.fog[0], k = 0; for (const n of d.fog[1]) { for (let i = 0; i < n; i++) this.vis[k++] = v; v = v ? 0 : 1; }
      this.nid = d.nid;
    }
  };
})(globalThis.MARS = globalThis.MARS || {});
