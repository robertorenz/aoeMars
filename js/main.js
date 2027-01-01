/* Application: start screen, game loop, camera moves, saving. */
(function (M) {
  'use strict';
  const $ = id => document.getElementById(id), SAVE = 'ares-dominion-save';
  const NAMES = { terra: ['Tharsis Holdings', 'Valles Mining', 'Olympus Credit'], vorr: ['Choir of Hellas', 'Grove of Elysium', 'Rootbound of Arcadia'], quorum: ['Cluster Utopia', 'Cluster Noctis', 'Cluster Argyre'] }, VERSION = 2; // saves from before the power grid cannot be opened
  const LINES = { vorr: ['gemini', 'twinmaw', 'ravager', 'spitter', 'twinmaw', 'twinmaw', 'stalker', 'spitter'], quorum: ['arbiter', 'splicer', 'bulwark', 'needler', 'splicer', 'splicer', 'skimmer', 'needler'] };

  const app = M.app = {
    G: null, playing: false, paused: false, hold: false, speed: 1, acc: 0, thumbs: {},

    boot() {
      try { app.R = new M.Renderer($('world'), $('overlay')); } catch (e) { $('boot').lastElementChild.textContent = 'This game needs WebGL. Turn on hardware acceleration in your browser, then reload.'; return; }
      app.thumbs = app.R.thumbs('all'); app.ui = new M.UI(app);
      document.querySelectorAll('[data-thumb]').forEach(i => { i.style.backgroundImage = `url(${app.thumbs[i.dataset.thumb]})`; });
      $('seed').value = shuffle(); $('reroll').onclick = () => { $('seed').value = shuffle(); };
      $('setup').onsubmit = e => { e.preventDefault(); M.Audio.start(); M.Audio.play('click'); const n = +$('rivals').value; app.newGame({ faction: document.querySelector('[name=faction]:checked').value, level: $('level').value, rivals: n, size: $('size').value, reveal: $('reveal').value, seed: parseInt($('seed').value, 10) || +shuffle() }); };
      $('howto').onclick = () => app.ui.help(); $('resume').onclick = () => { const d = M.store.load(SAVE); if (d.v === VERSION) app.resume(d); };
      addEventListener('resize', () => app.R.resize()); addEventListener('beforeunload', () => { if (app.playing && !app.G.over) app.save(); });
      app.title();
      requestAnimationFrame(t => { app.last = t; app.frame(t); document.body.classList.remove('loading'); });
    },

    /* ---------- start screen with a live battle behind it ---------- */
    title() {
      app.playing = false; app.paused = app.hold = false; app.speed = 1; $('hud').hidden = true; $('menu').hidden = false; $('storm').style.opacity = 0; M.Audio.storm(0); M.Voice.quiet(); $('resume').hidden = M.store.load(SAVE).v !== VERSION; app.ui.sel = []; app.ui.hover = app.ui.ghost = app.ui.drag = null;
      const G = app.G = new M.Game({ size: 76, seed: app.demoSeed(), human: -1, wild: false, players: [{ faction: 'terra', name: 'a' }, { faction: app.foe = app.foe === 'vorr' ? 'quorum' : 'vorr', name: 'b' }] }), s = G.map.starts[0], c = { x: s.x, z: s.z }; app.demo = c; G.atmos.still = true; G.atmos.light();
      const near = (type, team, x, z) => { for (let r = 0; r < 9; r++) for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28, d = M.BUILDINGS[type].size, tx = Math.round(x + Math.cos(a) * r - d / 2), tz = Math.round(z + Math.sin(a) * r - d / 2); if (G.canPlace(team, type, tx, tz)) return G.addBuilding(team, type, tx, tz, true); } };
      near('factory', 0, s.x + 5, s.z - 5); near('barracks', 0, s.x - 5, s.z + 5.5); near('lab', 0, s.x - 6, s.z - 1); near('house', 0, s.x - 1, s.z - 6); near('house', 0, s.x + 2, s.z - 7); near('bio', 0, s.x - 3, s.z - 5); near('tower', 0, s.x + 5, s.z + 2); near('tower', 0, s.x + 1, s.z + 6); near('solar', 0, s.x - 8, s.z + 3); near('solar', 0, s.x - 8, s.z - 4); for (const b of G.blds.slice()) if (b.team === 0) for (const [x, z] of G.grid.route(b) || []) G.addBuilding(0, 'tube', x, z, true);
      for (const u of G.units.filter(u => u.team === 0 && u.type === 'colonist')) { const n = G.findNode(u, u.id % 2 ? 'wood' : 'food', u.x, u.z, 18); if (n) G.give(u, { t: 'gather', id: n.id, res: n.res, x: n.x, z: n.z }); }
      app.reinforce(true); app.R.setGame(G); Object.assign(app.R.view, { x: c.x + 5, z: c.z + 5, d: 21, pitch: .5, yaw: Math.PI / 4 });
    },
    /** A planet whose first base has mountains behind it, seen from the camera. */
    demoSeed() { if (!app.ds) for (app.ds = 11; app.ds < 60; app.ds++) { const m = M.genMap({ size: 76, seed: app.ds, teams: 2 }), s = m.starts[0]; let open = 0; for (let a = -9; a <= 14; a++) for (let b = -9; b <= 14; b++) open += m.block[(s.z + b) * m.N + s.x + a] ? 0 : 1; if (s.x + s.z < 60 && open > 470) break; } return app.ds; },
    /** Keep the skirmish on the start screen going. */
    reinforce(first) {
      const G = app.G, c = app.demo, k = Math.SQRT1_2, line = [[0, ['mech', 'marine', 'tank', 'marine', 'trooper', 'marine', 'rover', 'tank'], first ? -3.2 : -8], [1, LINES[G.teams[1].faction], first ? 3.2 : 9]];
      for (const [team, types, d] of line) { const n = G.units.filter(u => u.team === team && u.order.t !== 'gather').length; if (!first && n > 5) continue; types.forEach((type, i) => { const row = i % 4, back = (i >> 2) * 1.5 * Math.sign(d), at = q => [c.x + 5 + (q + (row - 1.5) * 1.5) * k, c.z + 5 + (-q + (row - 1.5) * 1.5) * k], a = at(d + back), p = G.freeNear(a[0], a[1]), u = G.addUnit(team, type, p.x, p.z), g = at(-d * .6); u.dir = u.pd = team ? -Math.PI / 4 : Math.PI * .75; G.give(u, { t: 'amove', x: g[0], z: g[1] }); }); }
      for (const b of G.blds) b.hp = b.max;
    },

    newGame(o) {
      const rest = Object.keys(M.FACTIONS).filter(f => f !== o.faction); if (o.seed % 2) rest.reverse(); const kinds = [...rest, o.faction], used = {}, players = [{ faction: o.faction, name: 'You' }]; for (let i = 0; i < o.rivals; i++) { const f = kinds[i]; used[f] = (used[f] || 0) + 1; players.push({ faction: f, ai: o.level, name: NAMES[f][used[f] - 1] }); }
      app.launch(new M.Game({ size: M.SIZES[o.size], seed: o.seed, human: 0, reveal: o.reveal, players })); const hq = app.G.blds.find(b => b.team === 0); app.look(hq.x, hq.z, true); app.ui.pickSel([hq]);
      app.ui.note(matchMedia('(pointer: coarse)').matches ? 'Landing complete. Tap a worker, then tap a resource.' : 'Landing complete. Right-click a resource to put workers on it.', 'good');
      const m = app.G.units.filter(u => u.team === 0 && M.UNITS[u.type].role === 'worker'); m.forEach((u, i) => { const n = app.G.findNode(u, o.faction !== 'quorum' && i < 3 ? 'food' : 'wood', u.x, u.z, 18); if (n) app.G.command([u], n, n.x, n.z); });
    },
    resume(d) {
      try { app.launch(new M.Game(d.o, d)); } catch (e) { console.error(e); app.title(); app.ui.modal('That save could not be opened', '<p>It was made by an older version of the game. Start a new landing instead.</p>', [{ t: 'Close', main: true }]); return; }
      const hq = app.G.blds.find(b => b.team === 0) || app.G.units[0]; app.look(hq.x, hq.z); app.ui.note('Game restored', 'good');
    },
    launch(G) { app.G = G; app.playing = true; app.paused = app.hold = false; app.acc = 0; app.saved = 0; $('menu').hidden = true; app.R.setGame(G); Object.assign(app.R.view, { d: innerWidth < innerHeight ? 38 : 26, pitch: .92, yaw: Math.PI / 4 }); app.ui.begin(); app.ui.speed(1); },
    save() { return M.store.save(SAVE, app.G.save()); },

    /* ---------- camera ---------- */
    move(sx, sy) { const v = app.R.view, k = Math.SQRT1_2; app.look(v.x + (sx + sy) * k, v.z + (sy - sx) * k, true); },
    pan(dx, dy) { const v = app.R.view, k = 2 * Math.tan(app.R.cam.fov * Math.PI / 360) * v.d / app.R.h; app.move(dx * k, dy * k / Math.sin(v.pitch)); },
    look(x, z) { const v = app.R.view, N = app.G.N; v.x = M.clamp(x, 4, N - 4); v.z = M.clamp(z, 4, N - 4); },
    zoom(k) { const v = app.R.view; v.d = M.clamp(v.d * k, 13, 52); v.pitch = M.lerp(.8, 1.02, (v.d - 13) / 39); },

    /* ---------- loop ---------- */
    frame(t) {
      requestAnimationFrame(app.frame); const dt = Math.min(.1, Math.max(0, (t - app.last) / 1000)); app.last = t; const G = app.G, ui = app.ui; if (!G) return;
      if (!app.paused && !app.hold || !app.playing) { const slow = app.R.freeze > 0 ? .12 : 1; app.acc += dt * app.speed * slow; let n = 0; while (app.acc >= M.DT && n++ < 8) { G.step(); app.acc -= M.DT; } if (n >= 8) app.acc = 0; }
      app.R.freeze = Math.max(0, app.R.freeze - dt); // a few frames of slow motion when something huge dies
      for (const e of G.ev) { app.R.effect(e); if (app.playing) ui.event(e); } G.ev.length = 0;
      if (app.playing) { const k = app.R.here || 0; if (Math.abs(k - (app.dusty || 0)) > .02 || (!k && app.dusty)) { app.dusty = k; $('storm').style.opacity = (k * .4).toFixed(2); M.Audio.storm(k); } ui.held(dt); ui.refresh(); if (!G.over && G.time - (app.saved || 0) > 60) { if (app.saved) app.save(); app.saved = G.time; } }
      else { const v = app.R.view, a = app.R.time || 0; v.yaw = Math.PI / 4 + Math.sin(a * .06) * .32; const wide = innerWidth > 900; const off = wide ? -4.2 : 0; v.x = app.demo.x + 5 + Math.cos(v.yaw) * off; v.z = app.demo.z + 5 - Math.sin(v.yaw) * off; if (((a * 2) | 0) % 14 === 0 && app.rf !== ((a * 2) | 0)) { app.rf = (a * 2) | 0; app.reinforce(); } }
      app.R.draw(app.paused || app.hold && app.playing ? 1 : M.clamp(app.acc / M.DT, 0, 1), dt, ui);
    }
  };
  const shuffle = () => String(100000 + ((Math.random() * 899999) | 0));
  // let the "Preparing" screen paint before the heavy work
  requestAnimationFrame(() => setTimeout(app.boot, 30));
})(globalThis.MARS = globalThis.MARS || {});
