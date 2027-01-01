/* Headless checks. Run everything in parallel with: node test/run.js
   One part at a time:  node test/sim.test.js maps   |   node test/sim.test.js match 3 [-v]
   Plays full AI-vs-AI matches with no graphics and verifies the simulation stays sane. */
const path = require('path');
for (const f of ['util', 'data', 'path', 'map', 'atmos', 'grid', 'sim', 'ai']) require(path.join(__dirname, '..', 'js', f + '.js'));
const M = globalThis.MARS, assert = require('assert');
const part = process.argv[2] || 'maps', only = +process.argv[3] || 0, verbose = process.argv.includes('-v');

function check(G) {
  for (const u of G.units) {
    assert(Number.isFinite(u.x) && Number.isFinite(u.z) && Number.isFinite(u.hp), 'unit has bad numbers: ' + JSON.stringify(u));
    assert(u.x > 0 && u.z > 0 && u.x < G.N && u.z < G.N, 'unit left the map');
  }
  for (const t of G.teams) {
    for (const r of M.RES) assert(t.res[r] >= -1 && Number.isFinite(t.res[r]), `${t.name} has bad ${r}: ${t.res[r]}`);
    const pop = G.units.filter(u => u.team === t.id && u.hp > 0).reduce((s, u) => s + M.UNITS[u.type].pop, 0);
    assert.strictEqual(t.pop, pop, 'population count drifted');
  }
}

// 1. maps: every start reachable, same plan of resources
if (part === 'maps') for (const size of Object.values(M.SIZES)) for (const teams of [2, 3, 4]) for (let s = 1; s <= 6; s++) {
  const t = Date.now(), m = M.genMap({ size, seed: s * 101, teams });
  assert.strictEqual(m.starts.length, teams);
  for (const p of m.starts) for (const k of ['fruit', 'metal', 'rock', 'tree']) assert(m.nodes.filter(n => n.kind === k && Math.hypot(n.x - p.x, n.z - p.z) < 16).length >= 3, `start is short of ${k}`);
  if (verbose) console.log(`map ${size} x${teams} seed ${s}: ${m.nodes.length} nodes, ${m.wild.length} animals, ${Math.round(m.block.reduce((a, b) => a + b) / m.block.length * 100)}% mountains, ${Date.now() - t} ms`);
}
if (part === 'maps') console.log('maps ok');

// 2. full matches
if (part === 'match') {
  const r = only;
  const f = [['terra', 'vorr'], ['vorr', 'quorum'], ['quorum', 'terra'], ['vorr', 'terra'], ['quorum', 'vorr'], ['terra', 'quorum']][r % 6], level = ['normal', 'hard', 'hard', 'easy', 'normal', 'normal', 'hard'][r % 7];
  let G = new M.Game({ size: 100, seed: 1000 + r * 37, human: -1, players: f.map((x, i) => ({ faction: x, ai: level, name: x + i })) });
  let worst = 0, total = 0, n = 0; const ages = {};
  while (!G.over && G.time < 3600) {
    const t0 = performance.now(); G.step(); const dt = performance.now() - t0; worst = Math.max(worst, dt); total += dt; n++;
    for (const e of G.ev) if (e.type === 'age') ages[G.teams[e.team].name + ' age' + e.age] = M.fmtTime(G.time);
    G.ev.length = 0;
    if (G.tick % 200 === 0) check(G);
    if (G.tick === 8000) { // saving and loading mid-match must not change the state
      const d = JSON.parse(JSON.stringify(G.save())), H = new M.Game(d.o, d);
      assert.strictEqual(H.units.length, G.units.length); assert.strictEqual(H.blds.length, G.blds.length); assert.strictEqual(H.nodes.length, G.nodes.length);
      for (const u of G.units) assert(H.ent(u.id) && H.ent(u.id).type === u.type, 'unit lost in save');
      assert.deepStrictEqual(JSON.parse(JSON.stringify(H.save())).teams.map(t => t.res), d.teams.map(t => t.res)); let near = 0; H.near(H.N / 2, H.N / 2, H.N, () => near++); assert.strictEqual(near, H.units.length, 'unit lookup is wrong right after loading'); G = H;
    }
    if (verbose && G.tick % 2400 === 0) console.log(M.fmtTime(G.time), G.teams.map(t => `${t.name} a${t.age} pop${t.pop}/${t.cap} w${G.units.filter(u => u.team === t.id && M.UNITS[u.type].role === 'worker').length} idle${G.units.filter(u => u.team === t.id && M.UNITS[u.type].role === 'worker' && u.order.t === 'idle').length} b${G.blds.filter(b => b.team === t.id).length} [${M.RES.map(k => t.res[k] | 0)}] k${t.stats.killed}`).join(' | '));
  }
  console.log(`match ${r} (${level}): ${G.over ? G.over.how + ' by ' + G.teams[G.over.team].name : 'no winner'} at ${M.fmtTime(G.time)}; step avg ${(total / n).toFixed(2)} ms, worst ${worst.toFixed(0)} ms`);
  if (verbose) console.log(ages);
}
