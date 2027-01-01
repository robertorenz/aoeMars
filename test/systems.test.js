/* Checks for weather, the power grid, faction economies, abilities and the counter triangle.
   node test/systems.test.js rules   |   node test/systems.test.js counters 1000 */
const path = require('path'), assert = require('assert');
for (const f of ['util', 'data', 'path', 'map', 'atmos', 'grid', 'sim', 'ai']) require(path.join(__dirname, '..', 'js', f + '.js'));
const M = globalThis.MARS, U = M.UNITS, part = process.argv[2] || 'rules';

/** A flat, empty arena with two sides and no weather. */
function arena(a, b, seed = 0) {
  const G = new M.Game({ size: 76, seed: 11 + seed, human: -1, wild: false, players: [{ faction: a, name: 'a' }, { faction: b, name: 'b' }] });
  G.units = []; G.nodes = []; G.blds = []; G.ents.clear(); G.map.block.fill(0); G.map.H.fill(0); G.occ.fill(0); G.pipe.fill(0); G.grid.dirty = true; G.referee = () => { };
  G.atmos.still = true; G.atmos.light(); G.teams.forEach(t => { t.pop = 0; t.cap = 999; }); return G;
}
const run = (G, s) => { for (let i = 0; i < s * 20; i++) { G.step(); G.ev.length = 0; } };

if (part === 'rules') {
  // --- weather
  let G = arena('terra', 'vorr'); const A = G.atmos; A.still = false; A.s.front = { id: 'global', peak: 1, w: 60, v: 2.4, cx: 1, cz: 0, head: 40, end: 76 };
  assert(A.dust(20, 30) > .95 && A.dust(60, 30) === 0, 'a storm is a wall, not a switch');
  assert(A.speed(20, 30, 'melee', 0) < A.speed(20, 30, 'melee', 1), 'the Covenant shrugs off dust');
  G.time = M.SOL * .67; A.light(); assert(A.sun === 0 && A.solar(60, 30, 0) === 0, 'night is dark'); assert(A.sight(60, 30, 0) === 1 && A.sight(60, 30, 1) < .8, 'Helion sees at night');

  // --- grid
  G = arena('terra', 'vorr'); const add = (t, x, z, team = 0) => G.addBuilding(team, t, x, z, true), tubes = []; add('hq', 20, 36); for (let i = 0; i < 20; i++) tubes.push(add('tube', 24 + i, 37));
  const bar = add('barracks', 26, 38), lab = add('lab', 31, 38), tow = add('tower', 42, 38), fac = add('factory', 36, 38); G.grid.step(1); assert.strictEqual(G.grid.nets.length, 1);
  assert(tow.fed === 1 && bar.fed < 1 && lab.fed === 0, 'defence is fed before production, production before research'); assert(Math.abs(lab.eff - M.EFF_MIN) < 1e-9);
  const sun = add('solar', 34, 35); G.grid.step(1); assert(lab.fed === 1, 'a solar array fixes the shortage');
  tubes[5].hp = 0; G.sweep(); G.grid.step(1); assert.strictEqual(G.grid.nets.length, 2, 'cutting a tube splits the base'); assert(sun.net !== bar.net);
  const way = G.grid.route(fac); assert(way && way.length === 1, 'the gap is one tube wide'); assert(!G.canPlace(0, 'house', 25, 36), 'nothing is built on top of a tube');
  const u = G.addUnit(0, 'marine', 60, 60); u.air = 2; run(G, 4); assert.strictEqual(u.air, 0); u.x = 22; u.z = 42; run(G, 2); assert(u.air > 10, 'air refills inside a powered base');
  const r = add('reactor', 50, 20), v = G.addUnit(0, 'marine', 54, 22); r.hp = 0; run(G, .2); assert(v.hp < 42, 'reactors explode');

  // --- economies
  G = arena('terra', 'vorr'); const t = G.teams[0]; assert(G.borrow(t) && t.debt === 230); G.borrow(t); assert(!G.borrow(t), 'credit runs out'); assert(G.overdrawn(t));
  const w = G.addUnit(0, 'colonist', 30, 30); w.carry = { res: 'metal', n: 10 }; const m0 = t.res.metal, d0 = t.debt; G.deposit(w); assert(Math.abs(t.res.metal - m0 - 7) < 1e-9 && Math.abs(d0 - t.debt - 3) < 1e-9, '30% of metal repays the loan');
  const owed = t.debt; let dawns = 0; G.time = M.SOL * .92 - .5; for (let i = 0; i < 20; i++) { G.step(); dawns += G.ev.filter(e => e.type === 'dawn').length; G.ev.length = 0; } assert(dawns === 1 && Math.abs(t.debt - owed * 1.1) < 1e-6, 'interest lands once, at dawn'); w.hp = 0;
  G.addBuilding(1, 'hq', 40, 40, true); const f0 = G.teams[1].res.food; run(G, 90); assert(G.teams[1].bloom > 120 && G.teams[1].res.food > f0, 'bloom spreads and pays'); const b0 = G.teams[1].bloom; G.scorch(42, 42, 4); G.grow(2); assert(G.teams[1].bloom < b0 - 30, 'fire kills bloom');
  G = arena('quorum', 'vorr'); G.addBuilding(0, 'hq', 30, 30, true); const c0 = G.teams[0].res.food; run(G, 10); const idle = G.teams[0].res.food - c0; for (let i = 0; i < 6; i++) G.addBuilding(0, 'solar', 34, 24 + i * 2, true); run(G, 1); const c1 = G.teams[0].res.food; run(G, 10); assert(G.teams[0].res.food - c1 > idle * 1.5, 'spare power becomes compute');
  assert(!G.place(0, 'farm', 10, 10, []), 'the Quorum does not farm');

  // --- abilities
  G = arena('quorum', 'terra'); const n = G.addUnit(0, 'ninth', 30, 30); n.hp = 800; assert(G.cast(n)); G.sweep(); let sh = G.units.filter(u => u.type === 'shard'); assert(sh.length === 5 && !G.ent(n.id)); assert(G.hasUnique(0, 'ninth'));
  sh[0].hp = 0; run(G, .1); sh = G.units.filter(u => u.type === 'shard'); const saved = JSON.parse(JSON.stringify(G.save())); assert(saved.units.every(u => u.type !== 'shard' || u.vote)); run(G, 12.5); const back = G.units.find(u => u.type === 'ninth'); assert(back && Math.abs(back.hp - 640) < 1 && G.units.length === 1, 'the Ninth re-forms with what survived'); assert.strictEqual(G.teams[0].pop, 8); assert(!G.cast(back), 'cooldown survives the fork');
  G = arena('terra', 'quorum'); const ml = G.addUnit(0, 'motherlode', 30, 30), foe = [3, 6, 12].map(d => G.addUnit(1, 'bulwark', 30 + d, 30)), off = G.addUnit(1, 'bulwark', 36, 34), wall = G.addBuilding(1, 'wall', 38, 30, true); for (const e of [...foe, off]) e.order = { t: 'hold' }; G.acquire = () => null; G.teams[0].res.metal = 200; const h0 = foe.map(e => e.hp); assert(G.cast(ml, 40, 30)); assert.strictEqual(G.teams[0].res.metal, 80); run(G, 3); foe.forEach((e, i) => assert(h0[i] - e.hp >= 160, 'the line hits everything on it')); assert(off.hp === 185, 'and nothing beside it'); assert(wall.hp < 800);
  G = arena('vorr', 'terra'); const mc = G.addUnit(0, 'canopy', 30, 30), hurt = G.addUnit(0, 'twinmaw', 32, 30); hurt.hp = 20; G.cast(mc); run(G, 6); assert(hurt.hp > 35 && G.atmos.dust(30, 30) > .8, 'Red Wind heals and blinds');
  console.log('rules ok');
}

if (part === 'counters') {
  const budget = +process.argv[3] || 1000, val = k => { const c = U[k].cost; return (c.food || 0) + (c.wood || 0) + (c.metal || 0) * 1.3 + (c.rock || 0) * 1.2; };
  const fight = (a, b, seed) => {
    const G = arena(U[a].f, U[b].f, seed), n = [a, b].map(k => Math.max(1, Math.round(budget / val(k))));
    [[0, a, 32, -1, 44], [1, b, 44, 1, 32]].forEach(([t, k, x, d, to], q) => { for (let i = 0; i < n[q]; i++) { const u = G.addUnit(t, k, x + d * ((i / 8) | 0) * 1.2, 30 + (i % 8) * 1.5 + seed * .2); G.give(u, { t: 'amove', x: to, z: u.z }); } });
    const left = t => G.units.filter(u => u.team === t).reduce((s, u) => s + u.hp / U[u.type].hp, 0) / n[t]; for (let i = 0; i < 2400 && left(0) && left(1); i++) { G.step(); G.ev.length = 0; for (const u of G.units) u.air = 120; } return left(0) - left(1);
  };
  const duel = (a, b) => { let s = 0; for (let k = 0; k < 3; k++) s += (fight(a, b, k) - fight(b, a, k)) / 2; return s / 3; };
  const T = { breaker: ['trooper', 'twinmaw', 'splicer'], armour: ['tank', 'ravager', 'bulwark'], shooter: ['marine', 'spitter', 'needler'] }, bad = [];
  for (const [x, y] of [['breaker', 'armour'], ['armour', 'shooter'], ['shooter', 'breaker']]) { const r = []; for (const a of T[x]) for (const b of T[y]) { const v = duel(a, b); r.push(v); if (v < .05) bad.push(`${a} vs ${b} ${(v * 100).toFixed(0)}%`); } console.log(`counters ${budget}: ${x} beats ${y}, ${(Math.min(...r) * 100).toFixed(0)} to ${(Math.max(...r) * 100).toFixed(0)}% of the army left`); }
  for (const s of ['motherlode', 'canopy', 'ninth']) console.log(`  ${s}: ` + ['trooper', 'twinmaw', 'splicer', 'marine', 'tank', 'ravager'].map(k => `${k} ${(duel(s, k) * 100).toFixed(0)}`).join(', '));
  assert(!bad.length, 'the triangle is broken: ' + bad.join('; '));
}
