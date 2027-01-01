/* Computer opponent. Thinks once a second and gives the same orders a player can.
   It follows a build order, balances its economy, defends, and attacks in growing waves. */
(function (M) {
  'use strict';
  const U = M.UNITS, B = M.BUILDINGS;

  M.AI = class {
    constructor(G, team, level, saved) {
      this.G = G; this.t = team; this.L = M.LEVELS[level];
      this.s = saved || { wave: this.L.wave, nextWave: this.L.first, squad: [], start: 0, target: null, n: 0, lastBuild: -99 };
    }
    save() { return this.s; }

    think() {
      const G = this.G, t = this.t, s = this.s, L = this.L; s.n++;
      const mine = G.blds.filter(b => b.team === t.id), us = G.units.filter(u => u.team === t.id);
      this.mine = mine; this.workers = us.filter(u => U[u.type].role === 'worker'); this.army = us.filter(u => !['worker'].includes(U[u.type].role));
      this.count = {}; for (const b of mine) this.count[b.type] = (this.count[b.type] || 0) + 1;
      this.hq = mine.find(b => b.type === 'hq' && b.done) || mine.find(b => b.type === 'hq') || mine[0];
      if (!this.hq && !this.workers.length) return;
      this.home = this.hq || this.workers[0];
      this.machine = t.faction === 'quorum'; // no food to gather, lives on spare power
      this.hold = {}; // resources being saved for something important

      this.advance();
      this.trainWorkers();
      if (s.n % 2 === 0) this.construct();
      this.assign();
      if (s.n % Math.max(1, Math.round(2 * L.tempo)) === 0) { this.trainArmy(); this.studies(); }
      if (s.n % 5 === 0) this.barter();
      this.fight(); this.heroes();
    }

    /** Swap a surplus for whatever has run out. */
    barter() {
      const T = this.t, G0 = this.G; if (!this.hq || this.hq.type !== 'hq') return;
      if (T.faction === 'terra') { // live on credit: borrow as soon as the last loan is nearly repaid
        if (T.debt < 60 && G0.time > 40) G0.borrow(T);
        if (T.age < 1 && T.res.metal >= 170 && T.res.food < (this.hold.food || 120)) G0.trade(T, 'mf');
      }
      const r = this.t.res, G = this.G, spare = 260 + (this.hold.metal || 0); if (this.t.age < 1 || !this.hq || this.hq.type !== 'hq') return;
      if (r.metal > spare && r.food < 90) G.trade(this.t, 'mf'); else if (r.metal > spare && r.wood < 90) G.trade(this.t, 'mw');
      else if (r.metal < 90 && r.rock > 420) G.trade(this.t, 'rm'); else if (r.metal < 90 && r.wood > 700) G.trade(this.t, 'wm');
    }

    ok(c) { return M.RES.every(r => !c[r] || this.t.res[r] - (this.hold[r] || 0) >= c[r]); }

    // ---- ages
    advance() {
      const t = this.t, next = M.AGES[t.age + 1], hq = this.hq; if (!next || t.aging || !hq || hq.type !== 'hq' || !hq.done) return;
      const w = this.workers.length, L = this.L, need = [0, Math.min(13, L.workers * .5), Math.min(24, L.workers * .75), Math.min(32, L.workers * .85)][t.age + 1];
      if (w < need || (t.age === 0 && !this.count.barracks) || (t.age >= 1 && this.army.length < 4)) return;
      if (G_can(this.G, t, next.cost)) this.G.ageUp(hq); else this.hold = { ...next.cost };
    }

    trainWorkers() {
      const t = this.t, L = this.L, F = M.FACTIONS[t.faction]; let n = this.workers.length;
      const hqs = this.mine.filter(b => b.type === 'hq' && b.done); for (const b of hqs) n += b.queue.filter(q => q.k === 'unit').length;
      for (const b of hqs) if (n < L.workers && b.queue.length < L.queue && t.res.food >= 50 && t.pop < t.cap) { if (this.hold.food && n > 14 && this.s.n % 3) continue; if (this.G.train(b, F.worker)) n++; }
    }

    // ---- construction
    construct() {
      const G = this.G, t = this.t, s = this.s, c = this.count, w = this.workers.length, unfinished = this.mine.filter(b => !b.done && b.type !== 'tube');
      // abandoned foundations first
      for (const b of unfinished) if (!this.workers.some(u => u.order.t === 'build' && u.order.id === b.id)) { const u = this.pick(b.x, b.z); if (u) G.give(u, { t: 'build', id: b.id }); return; }
      if (this.wire()) return;
      if (unfinished.length >= (w > 20 ? 3 : 2)) return;
      const has = (k, n) => (c[k] || 0) >= n, makers = (c.barracks || 0) + (c.factory || 0);
      // damaged buildings
      if (s.n % 10 === 0) { const b = this.mine.find(b => b.done && b.type !== 'farm' && b.type !== 'wall' && b.type !== 'tube' && b.hp < b.max * .6 && G.time - (b.hurt || -99) > 8); if (b && t.res.wood > 60) { const u = this.pick(b.x, b.z); if (u) { G.give(u, { t: 'build', id: b.id }); return; } } }
      if (t.cap < M.POP_MAX && t.cap - t.pop < 4 + makers * 2 && !unfinished.some(b => b.type === 'house')) { if (this.put('house', this.home, 6, 1)) return; if (t.cap - t.pop < 2) this.hold.wood = Math.max(this.hold.wood || 0, 40); }
      if (!this.machine && !has('bio', 1) && w >= 6) { const n = this.nearNode('fruit', 22); if (this.put('bio', n || this.home, 1)) return; }
      if (w >= 7 && this.dropCheck('wood')) return;
      if (!has('barracks', 1) && w >= 10) { if (this.put('barracks', this.front(8), 1)) return; if (w >= 12) this.hold.wood = Math.max(this.hold.wood || 0, 150); }
      if (this.power(w, unfinished)) return;
      if (w >= 12 && this.dropCheck('metal')) return;
      if (w >= 17 && t.age > 0 && this.dropCheck('rock')) return;
      if (t.age >= 1) {
        if (!has('factory', 1)) { if (this.put('factory', this.front(9), 1)) return; }
        if (!has('lab', 1) && w >= 18) { if (this.put('lab', this.home, 7, 1)) return; }
        if (!has('tower', t.age) && G.time > 380) { if (this.put('tower', this.front(10), 1)) return; }
        if (!has('relay', 1) && this.army.length > 6 && t.res.rock > 90) { if (this.put('relay', this.front(15), 1)) return; }
        if (!has('barracks', 2) && w >= 24 && t.res.wood > 260) { if (this.put('barracks', this.front(9), 1)) return; }
      }
      if (t.age >= 2) {
        if (!has('factory', 2) && t.res.wood > 300) { if (this.put('factory', this.front(9), 1)) return; }
        if (!has('tower', 4) && t.res.rock > 250) { if (this.put('tower', this.front(11), 1)) return; }
        if (!this.mine.some(b => b.type === 'hq')) { if (this.put('hq', this.home, 2)) return; }
      }
      if (t.age >= 3 && !has('wonder', 1) && this.L !== M.LEVELS.easy && this.army.length > 14 && G.can(t, B.wonder.cost)) this.put('wonder', this.home, 8, 3);
    }

    /** Lay tubes to whatever is off the grid, producers first. */
    wire() {
      const G = this.G, g = G.grid, t = this.t, loose = this.mine.filter(b => b.type === 'tube' && !b.done);
      if (loose.length) { if (!this.workers.some(u => u.order.t === 'build' && G.ent(u.order.id) && G.ent(u.order.id).type === 'tube')) { const u = this.pick(loose[0].x, loose[0].z); if (u) loose.forEach((b, i) => G.give(u, { t: 'build', id: b.id }, i > 0)); } return false; }
      const main = g.main(t.id); if (!main || g.dirty) return false;
      const rank = { solar: 0, reactor: 0, cell: 1, factory: 2, barracks: 2, tower: 3, lab: 4, relay: 4, bio: 5, depot: 6, house: 7, wonder: 1 };
      const off = this.mine.filter(b => b.done && rank[b.type] !== undefined && b.net !== main.id && !(b._dry > G.time)).sort((a, b) => rank[a.type] - rank[b.type]);
      for (const b of off.slice(0, 3)) { const r = g.route(b, rank[b.type] > 4 ? 12 : 26); if (!r || r.length * 2 > t.res.rock) { b._dry = G.time + 15; continue; } const u = this.pick(b.x, b.z); if (u) { g.connect(b, [u]); return true; } }
      return false;
    }
    /** Enough sun for the average day, cells for the night, reactors later. */
    power(w, unfinished) {
      const G = this.G, t = this.t, c = this.count, n = k => c[k] || 0; if (unfinished.some(b => b.type === 'solar' || b.type === 'reactor' || b.type === 'cell') && !(this.machine && unfinished.length < 2)) return false;
      let need = 0; for (const b of this.mine) need += M.POWER[b.type] ? M.POWER[b.type].need || 0 : 0;
      if (t.age >= 3 && G.can(t, B.wonder.cost)) need += 40;
      const gap = need - 12 * n('hq') - 30 * n('reactor'), yieldd = 10 * .515 * M.CLIMATE[t.faction].solar, extra = this.machine ? Math.min(30, 3 + w * .55 + t.age * 3) : 0, suns = Math.ceil(Math.max(0, gap) * 1.15 / yieldd + extra);
      if (t.age >= 2 && gap > 18 && n('reactor') < 2 + (t.age > 2 ? 1 : 0) && this.put('reactor', this.home, 8, 2)) return true;
      if (n('solar') < suns && w >= (this.machine ? 5 : 9)) { if (this.put('solar', this.home, 4)) return true; if (this.machine && t.age < 2) { this.hold.wood = Math.max(this.hold.wood || 0, 60); this.hold.metal = Math.max(this.hold.metal || 0, 20); } }
      if (this.L !== M.LEVELS.easy && n('solar') && n('cell') < Math.min(4, Math.ceil(Math.max(0, gap) * 95 / 600)) && t.age > 0 && this.put('cell', this.home, 5)) return true;
      return false;
    }

    /** A point between home and the nearest rival, where military buildings belong. */
    front(d) {
      const e = this.rival(), h = this.home; if (!e) return h; const l = Math.hypot(e.x - h.x, e.z - h.z) || 1;
      return { x: h.x + (e.x - h.x) / l * d + (this.G.rnd() - .5) * 8, z: h.z + (e.z - h.z) / l * d + (this.G.rnd() - .5) * 8 };
    }
    rival() {
      let best = null, bd = 1e9; for (const b of this.G.blds) if (b.team !== this.t.id && !this.G.teams[b.team].out && (b.type === 'hq' || !best)) { const d = Math.hypot(b.x - this.home.x, b.z - this.home.z) * (b.type === 'wonder' ? .1 : 1); if (d < bd) { bd = d; best = b; } }
      return best;
    }
    pick(x, z) {
      let best = null, bd = 1e9; for (const u of this.workers) { if (u.order.t === 'build') continue; const d = Math.hypot(u.x - x, u.z - z) + (u.carry.n > 6 ? 3 : 0) + (u.order.t === 'idle' ? -8 : 0); if (d < bd) { bd = d; best = u; } }
      return best;
    }
    /** Find room near a point and start building. */
    put(type, at, r0, helpers) {
      const G = this.G, d = B[type], s = d.size, N = G.N; if (this.t.age < d.age || !this.ok(d.cost)) return false;
      let best = null, bs = 1e9; const cx = at.x, cz = at.z, base = r0 + s / 2;
      for (let r = 0; r <= 13 && !best; r += 1) for (let i = 0, n = r ? 10 + r * 2 : 1; i < n; i++) {
        const a = i / n * 6.283 + G.rnd() * .4, R = r + (r0 > 1 ? base : 0), tx = Math.round(cx + Math.cos(a) * R - s / 2), tz = Math.round(cz + Math.sin(a) * R - s / 2);
        if (!G.canPlace(this.t.id, type, tx, tz)) continue;
        // keep a lane open around every building
        let tight = 0; for (let q = -1; q <= s; q++) for (let p = -1; p <= s; p++) { const X = tx + p, Z = tz + q; if (X < 1 || Z < 1 || X >= N - 1 || Z >= N - 1) { tight += 9; continue; } const k = G.occ[Z * N + X]; if (k) { const e = G.ent(k); tight += e && e.kind === 'b' ? 5 : (r0 <= 1 && d.drop ? .1 : .6); } }
        if (tight >= 5) continue;
        if (type !== 'farm' && G.blds.some(b => b.type === 'farm' && b.team === this.t.id && Math.abs(b.x - tx - s / 2) < (s + 2) / 2 + .6 && Math.abs(b.z - tz - s / 2) < (s + 2) / 2 + .6)) continue;
        const v = Math.hypot(tx + s / 2 - cx, tz + s / 2 - cz) + tight; if (v < bs) { bs = v; best = [tx, tz]; }
      }
      if (!best) return false;
      const crew = []; for (let i = 0; i <= (helpers || 0) + (s >= 3 ? 1 : 0); i++) { const u = this.pick(best[0], best[1]); if (u) { crew.push(u); this.workers = this.workers.filter(v => v !== u); } }
      this.workers.push(...crew);
      if (!crew.length) return false;
      return !!G.place(this.t.id, type, best[0], best[1], crew);
    }
    nearNode(kind, r) { let best = null, bd = r; for (const n of this.G.nodes) if (n.node === kind) { const d = Math.hypot(n.x - this.home.x, n.z - this.home.z); if (d < bd) { bd = d; best = n; } } return best; }
    dropDist(x, z, res) { let bd = 99; for (const b of this.mine) if (B[b.type].drop && B[b.type].drop.includes(res)) bd = Math.min(bd, this.G.rdist(x, z, b)); return bd; }
    /** Build a drop-off when gatherers of this resource walk too far. */
    dropCheck(res) {
      const gs = this.workers.filter(u => u.order.t === 'gather' && u.order.res === res), kind = { wood: 'tree', metal: 'metal', rock: 'rock' }[res]; let spot = null;
      if (this.mine.some(b => b.type === 'depot' && !b.done)) return false;
      if (gs.length >= 2) { let far = 0; for (const u of gs) { const d = this.dropDist(u.order.x, u.order.z, res); far += d; if (d > 5.5) spot = u.order; } if (far / gs.length < 4.5) return false; }
      else { const n = this.nearNode(kind, 26); if (!n || this.dropDist(n.x, n.z, res) < 5) return false; spot = n; }
      if (!spot) return false;
      if (this.put('depot', spot, 0)) return true;
      this.hold.wood = Math.max(this.hold.wood || 0, 80); return false;
    }

    // ---- economy
    want() {
      const a = this.t.age, r = this.t.res, w = [{ food: .56, wood: .38, metal: .06, rock: 0 }, { food: .42, wood: .29, metal: .22, rock: .07 }, { food: .37, wood: .27, metal: .29, rock: .07 }, { food: .37, wood: .26, metal: .32, rock: .05 }][a];
      if (this.machine) { w.metal += w.food * .35; w.wood += w.food * .5; w.food = 0; if (this.workers.length < 8 && a === 0) return { food: 0, wood: .85, metal: .15, rock: 0 }; }
      else if (this.workers.length < 8 && a === 0) return { food: .7, wood: .3, metal: 0, rock: 0 };
      const o = { ...w }; if (r.rock < 40 && this.workers.length > 9) o.rock += .06; for (const k of M.RES) { if (r[k] > 900) o[k] *= .35; else if (r[k] > 500) o[k] *= .7; if (this.hold[k] && r[k] < this.hold[k]) o[k] *= 1.35; if (r[k] < 60 && o[k]) o[k] *= 1.2; }
      const sum = M.RES.reduce((s, k) => s + o[k], 0); for (const k of M.RES) o[k] /= sum; return o;
    }
    assign() {
      const G = this.G, s = this.s, now = { food: 0, wood: 0, rock: 0, metal: 0 }, idle = []; let n = 0;
      for (const u of this.workers) { if (u.order.t === 'gather') { now[u.order.res]++; n++; } else if (u.order.t === 'hunt') { now.food++; n++; } else if (u.order.t === 'idle') idle.push(u); }
      const want = this.want(), tot = n + idle.length || 1, lack = () => M.RES.slice().sort((a, b) => (want[b] - now[b] / tot) - (want[a] - now[a] / tot));
      for (const u of idle) for (const r of lack()) if (want[r] > 0 && this.send(u, r)) { now[r]++; break; }
      if (s.n % 12 === 0 && tot > 9) { // move someone from the fullest job to the emptiest
        const o = lack(), a = o[0], b = o[3]; if (want[a] - now[a] / tot > .08) { const u = this.workers.find(u => u.order.t === 'gather' && u.order.res === b && u.carry.n < 3); if (u) this.send(u, a); }
      }
    }
    send(u, res) {
      if (res === 'food' && this.machine) return false;
      const G = this.G, h = this.home; let best = null, bs = 1e9;
      for (const n of G.nodes) {
        if (n.res !== res || n.id === u.bad) continue; const dh = Math.hypot(n.x - h.x, n.z - h.z); if (dh > (res === 'food' ? 24 : 42)) continue;
        if (res === 'food' && this.dropDist(n.x, n.z, 'food') > 9) continue;
        if (n.node === 'tree' && !G.edge(n)) continue;
        const v = Math.hypot(n.x - u.x, n.z - u.z) * .5 + this.dropDist(n.x, n.z, res) * 1.3 + dh * .3 + (n.g || 0) * 2.2; if (v < bs) { bs = v; best = n; }
      }
      if (best && !(res === 'food' && (best.g || 0) > 2)) { best.g = (best.g || 0) + 1; G.give(u, { t: 'gather', id: best.id, res, x: best.x, z: best.z }); return true; }
      if (res !== 'food') return false;
      let prey = null, pd = 15; for (const p of G.units) if (p.type === 'duneback') { const d = Math.hypot(p.x - h.x, p.z - h.z); if (d < pd) { pd = d; prey = p; } }
      if (prey) { G.give(u, { t: 'hunt', id: prey.id }); return true; }
      const f = G.freeFarm(u); if (f) { G.give(u, { t: 'gather', id: f.id, res: 'food', x: f.x, z: f.z }); return true; }
      if (this.mine.some(b => b.type === 'farm' && !b.done)) return false;
      const at = this.mine.find(b => b.type === 'bio' && b.done && this.mine.filter(q => q.type === 'farm' && Math.hypot(q.x - b.x, q.z - b.z) < 6).length < 7) || this.hq || h;
      this.workers = this.workers.filter(v => v !== u); this.workers.unshift(u);
      return this.put('farm', at, 1.6);
    }

    studies() {
      const t = this.t, w = this.workers.length; if (w < 12 || Object.values(t.tech).includes(.5) && this.L !== M.LEVELS.hard) return;
      for (const b of this.mine) if (b.done && b.queue.length === 0 && b.type !== 'hq') for (const id of this.G.techsAt(b)) { const d = M.TECHS[id]; if (t.age < d.age || (b.type === 'lab' && this.army.length < 5)) continue; const pad = {}; for (const r in d.cost) pad[r] = d.cost[r] + 60; if (this.ok(pad)) { this.G.research(b, id); return; } }
    }

    // ---- military
    trainArmy() {
      const G = this.G, t = this.t; if (this.workers.length < Math.min(10, this.L.workers * .4)) return;
      const foe = { heavy: 0, ranged: 0, infantry: 0 }; for (const u of G.units) if (u.team !== t.id && u.team >= 0) for (const c of U[u.type].cls) if (foe[c] !== undefined && U[u.type].role !== 'worker') foe[c]++;
      const siege = this.army.filter(u => U[u.type].role === 'siege').length, scouts = this.army.filter(u => U[u.type].role === 'scout').length;
      for (const b of this.mine) {
        if (!b.done || b.queue.length >= this.L.queue || (b.type !== 'barracks' && b.type !== 'factory')) continue;
        const opts = G.trainable(b).filter(k => U[k].age <= t.age && this.ok(U[k].cost)).map(k => {
          const r = U[k].role; let v = .5 + G.rnd(); if (U[k].unique) return [t.cap - t.pop >= U[k].pop && !G.hasUnique(t.id, k) ? v + 3 : -9, k];
          if (r === 'melee') v += foe.heavy * .12 + (t.age === 0 ? .5 : 0); if (r === 'ranged') v += foe.infantry * .06 + .3; if (r === 'scout') v += foe.ranged * .07 - scouts * .22; if (r === 'heavy') v += .9; if (r === 'titan') v += 1.8; if (r === 'siege') v += siege < 1 + this.army.length / 9 ? 1.1 : -2;
          return [v, k];
        }).sort((a, b) => b[0] - a[0]);
        if (opts.length && opts[0][0] > 0) G.train(b, opts[0][1]);
      }
    }
    /** Super-units use their ability when enough enemies are close. */
    heroes() {
      const G = this.G; for (const u of this.army) {
        const id = U[u.type].ability; if (!id || id === 'merge' || G.time < u.ready || u.hp <= 0) continue; let n = 0, far = null, fd = 0; G.near(u.x, u.z, 10, (e, d) => { if (e.team >= 0 && e.team !== u.team) { n++; if (d > fd) { fd = d; far = e; } } });
        if (id === 'driver') { const b = G.blds.find(b => b.team !== u.team && b.type !== 'tube' && b.type !== 'wall' && G.rdist(u.x, u.z, b) < 9); if (b) G.cast(u, b.x, b.z); else if (n > 4) G.cast(u, far.x, far.z); }
        else if (n > (id === 'fork' ? 6 : 4)) G.cast(u);
      }
    }
    fight() {
      const G = this.G, t = this.t, s = this.s, L = this.L, now = G.time, al = t.alert;
      s.squad = s.squad.filter(id => G.ent(id)); const inSquad = new Set(s.squad), home = this.army.filter(u => !inSquad.has(u.id));
      // defend
      if (al && now - al.t < 5 && Math.hypot(al.x - this.home.x, al.z - this.home.z) < 32) {
        const free = home.filter(u => u.order.t === 'idle' || u.order.t === 'move'); if (free.length) G.move(free, al.x, al.z, { t: 'amove' });
        if (s.squad.length && home.length < 4 && s.n % 4 === 0) { const sq = s.squad.map(id => G.ent(id)); if (Math.hypot(sq[0].x - this.home.x, sq[0].z - this.home.z) < 45) G.move(sq, al.x, al.z, { t: 'amove' }); }
      } else if (s.n % 9 === 0) { const p = this.front(8); const stray = home.filter(u => u.order.t === 'idle' && Math.hypot(u.x - p.x, u.z - p.z) > 9); if (stray.length) G.move(stray, p.x, p.z, { t: 'amove' }); }
      // launch a wave
      if (!s.squad.length && now > s.nextWave && (home.length >= s.wave || (home.length > 7 && now > s.nextWave + L.gap * 1.5))) {
        s.squad = home.map(u => u.id); s.start = s.squad.length; s.wave = Math.min(L.cap, Math.round(s.wave * L.grow + 1)); this.push();
      } else if (s.squad.length) {
        if (s.squad.length < s.start * .25) { const sq = s.squad.map(id => G.ent(id)); G.move(sq, this.home.x, this.home.z, { t: 'move' }); s.squad = []; s.nextWave = now + L.gap; }
        else if (s.n % 4 === 0) this.push(true);
      }
    }
    /** Send the attack group at the closest enemy building. */
    push(idleOnly) {
      const G = this.G, sq = this.s.squad.map(id => G.ent(id)); let cx = 0, cz = 0; for (const u of sq) { cx += u.x; cz += u.z; } cx /= sq.length; cz /= sq.length;
      const go = idleOnly ? sq.filter(u => u.order.t === 'idle') : sq; if (!go.length || (idleOnly && go.length < sq.length * .34)) return;
      let best = null, bd = 1e9; const r = this.rival(); if (!r) return;
      for (const b of G.blds) if (b.team === r.team) { const d = Math.hypot(b.x - cx, b.z - cz) + (b.type === 'wall' || b.type === 'tube' ? 30 : b.type === 'farm' ? 15 : 0); if (d < bd) { bd = d; best = b; } }
      if (best) { const p = G.freeNear(best.x, best.z + best.size / 2 + 1); G.move(go, p.x, p.z, { t: 'amove' }); }
    }
  };
  const G_can = (G, t, c) => G.can(t, c);
})(globalThis.MARS = globalThis.MARS || {});
