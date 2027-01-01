/* Heads-up display and player input: selection, orders, building placement, minimap, dialogs. */
(function (M) {
  'use strict';
  const U = M.UNITS, B = M.BUILDINGS, $ = id => document.getElementById(id), KEYS = 'QWERTASDFGZXCVB';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const I = {
    loan: 'M4 7h16v10H4zM12 9.500v5M10 11h3a1 1 0 0 1 0 2h-2M7 4h10M7 20h10', power: 'M13 2 5 13h6l-1 9 8-11h-6z', link: 'M3 12h6M15 12h6M9 8v8M15 8v8M9 10h2M9 14h2M13 12h2', page: 'M5 4h6v6H5zM13 4h6v6h-6zM5 12h6v6H5zM14 15h5M17 12.500l2.500 2.500-2.500 2.500', back: 'M10 6 4 12l6 6M4 12h16',
    sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2', moon: 'M20 14.500A8.500 8.500 0 1 1 9.500 4 7 7 0 0 0 20 14.500Z', driver: 'M2 12h14M12 7l5 5-5 5M20 5v14M5 8v8', wind: 'M3 9h11a3 3 0 1 0-3-3M3 13h15a3 3 0 1 1-3 3M3 17h7', fork: 'M12 21v-7M12 14 5 7M12 14l7-7M12 14V4M5 11V7h4M15 7h4v4', merge: 'M12 4v8M5 4l7 8M19 4l-7 8M12 12v8M8.500 16.500 12 20l3.500-3.500',
    pop: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.3c2.200.8 3.500 2.700 3.500 5.700', attack: 'M4 20 15 9M4 15l5 5M14 4h6v6L9.500 20.500', stop: 'M6 6h12v12H6z', hold: 'M12 3 4.500 6v5.500C4.500 16 8 19.500 12 21c4-1.500 7.500-5 7.500-9.500V6zM12 8v7', patrol: 'M4 9h13l-4-4M20 15H7l4 4', rally: 'M6 21V4M6 5h12l-3 4 3 4H6', del: 'M5 7h14M10 4h4M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5',
    age: 'M12 3v18M5 10l7-7 7 7M7 21h10', trade: 'M4 8h14l-4-4M20 16H6l4 4', boot: 'M7 3v11l-2 3v3h14v-3l-6-3V3zM7 8h3', saw: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2M12 10.500v3', drill: 'M8 3h8v5l-2 2v4l-2 7-2-7v-4L8 8zM8 6h8', leaf: 'M5 19C5 9 11 4 20 4c0 9-5 15-15 15ZM5 19l8-8', blade: 'M20 4 9 15M20 4v4L11 17M20 4h-4L7 13M5 12l7 7M4 20l4-4', shield: 'M12 3 4.500 6v5.500C4.500 16 8 19.500 12 21c4-1.500 7.500-5 7.500-9.500V6zM8.500 12l2.500 2.500 4.500-5', target: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 1v6M12 17v6M1 12h6M17 12h6', range: 'M3 12h18M16 7l5 5-5 5M3 8v8M8 10v4', gauge: 'M4 18a9 9 0 1 1 16 0M12 14l4-6M12 14h.01',
    idle: 'M12 7a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6 21v-6c0-3 2.500-5 6-5s6 2 6 5v6M9 15v6M15 15v6', army: 'M12 3l2.600 5.600 6 .7-4.500 4.100 1.200 6L12 16.400 6.700 19.400l1.200-6L3.400 9.300l6-.7z', menu: 'M4 7h16M4 12h16M4 17h16', pause: 'M8 5v14M16 5v14', play: 'M8 5l11 7-11 7z', help: 'M9 9a3 3 0 1 1 4.500 2.600c-1 .6-1.500 1.200-1.500 2.400M12 18h.01', sound: 'M4 9v6h4l5 4V5L8 9zM17 9c1.300 1.600 1.300 4.400 0 6'
  };
  const LINE = { wall: 1, tube: 1 }; // drawn by dragging
  const an = s => (/^[aeiou]/i.test(s) ? 'an ' : 'a ') + s, sec = t => M.fmtTime(Math.max(0, Math.ceil(t)));
  const WAY = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${I[n]}"/></svg>`;

  M.UI = class {
    constructor(app) {
      this.app = app; this.sel = []; this.hover = null; this.ghost = null; this.drag = null; this.mode = null; this.groups = {}; this.keys = {}; this.mouse = { x: -1, y: -1, in: false }; this.sig = ''; this.t = 0; this.lastEvent = null; this.touch = new Map(); this.mm = { bg: null };
      this.set = { vol: .6, edge: true, brief: true, voices: true, subs: true, ...load('ares-settings') }; this.page = 0; this.fresh = []; this.sound();
      this.bind();
    }
    get G() { return this.app.G; }
    get me() { return this.G.human; }
    thumb(k) { return this.app.thumbs[k] || ''; }
    utype(k) { return this.thumb(k); }
    btype(k, f) { return this.thumb((f || this.me.faction) + ':' + k); }
    keep() { save('ares-settings', this.set); this.sound(); }
    sound() { const s = this.set, V = M.Voice; M.Audio.volume(s.vol); V.vol = s.vol; V.spoken = s.voices; V.subtitles = s.subs; }
    resName(r) { return M.resName(r, this.me.faction); }
    resImg(r) { return this.thumb('load:' + (r === 'food' && this.me.faction === 'quorum' ? 'compute' : r)); }

    /* ---------- dialogs (used instead of browser alerts everywhere) ---------- */
    modal(title, body, acts, w) {
      this.closeTip(); $('m-title').textContent = title; $('m-body').innerHTML = body; const a = $('m-acts'); a.innerHTML = '';
      for (const x of acts || [{ t: 'Close' }]) { const b = document.createElement('button'); b.className = x.main ? 'primary' : 'plain'; b.textContent = x.t; b.onclick = () => { M.Audio.play('click'); if (x.keep !== true) this.close(); if (x.fn) x.fn(); }; a.append(b); }
      document.querySelector('.sheet').style.setProperty('--w', (w || 520) + 'px'); this.back = document.activeElement; $('modal').hidden = false; this.app.hold = true; (a.querySelector('.primary') || a.firstChild).focus(); document.querySelector('.sheet').scrollTop = 0;
    }
    close() { $('modal').hidden = true; this.app.hold = false; this.keys = {}; if (this.back && this.back.focus && this.back.id !== 'world') this.back.blur(); }
    get open() { return !$('modal').hidden; }

    help() {
      const f = this.app.playing ? this.me.faction : (document.querySelector('[name=faction]:checked') || {}).value || 'terra', F = M.FACTIONS[f], n = k => B[k].name[f], k = a => a.map(([x, y]) => `<div><kbd>${x}</kbd><span>${y}</span></div>`).join('');
      const ROLE = { melee: 'Beats heavy units and titans.', ranged: 'Beats melee infantry.', heavy: 'Beats ranged infantry.', scout: 'Hunts ranged units and siege. Cuts tubes.', siege: 'Beats buildings.' };
      const foes = Object.keys(ROLE).map(q => { const t = Object.keys(U).find(t => U[t].f === f && U[t].role === q && U[t].at); return `<div><img src="${this.thumb(t)}" alt=""><b>${U[t].name}</b>${ROLE[q]}</div>`; }).join('');
      const sup = Object.keys(U).find(t => U[t].f === f && U[t].unique), ab = M.ABILITIES[U[sup].ability];
      const own = { terra: '<b>Credit.</b> Borrow 200 metals at any Command Lander. You owe 230, and 30% of the metals you deliver goes to repaying it. Whatever is left grows by 10% every dawn. Go over your limit and the bank cuts your power by a quarter. Your company store trades resources from the first minute.', vorr: '<b>Living ground.</b> Your buildings slowly turn the sand around them green, and that ground feeds you without any workers. Explosions burn it away for a minute, so keep siege off it. Your units barely notice dust storms.', quorum: '<b>Compute.</b> You need no food and have no farmers. Every Prime Node makes a little compute, and every unit of spare power makes more. Build Light Harvesters early, and expect lean nights.' }[f];
      this.modal('How to play', `<p>Your workers gather <b>${f === 'quorum' ? 'wood, rock and precious metals' : 'food, wood, rock and precious metals'}</b>. Spend them on buildings and an army, advance through four ages, then destroy every rival base. You can also win by building the ${n('wonder')} and holding it for five minutes at full power.</p>
        <h3>The first five minutes</h3><ul><li>Keep training workers from your headquarters. Never let it sit idle.</li>${f === 'quorum' ? '<li>Send workers to wood first, then build a Light Harvester and join it to your base.</li>' : '<li>Start on sunfruit bushes, then hunt dunebacks, then plant fields.</li>'}<li>Build a drop-off next to trees and ore, so workers walk less.</li><li>Raise the population limit before you reach it.</li><li>Metal veins in craters are guarded by feral two-headed beasts. Bring soldiers.</li></ul>
        <h3>${F.name}</h3><p>${own}</p><p><b>${U[sup].name}</b> is your super-unit, one at a time, from the last age. ${ab.name}: ${ab.desc}</p>
        <h3>Power and ${F.air.toLowerCase()}</h3><ul><li>Buildings that touch share power. Join the rest with ${n('tube')}s: drag to draw a line, or select a building and press <b>Connect to the grid</b>.</li><li>A building short of power shows a bolt and slows down, to about a third of its normal speed at worst. Life support is fed first, then defences, then production, then research.</li><li>A ${n('solar')} makes nothing at night. Store power in a ${n('cell')}, or build a ${n('reactor')} and keep it away from everything else.</li><li>Infantry and workers carry two minutes of ${F.air.toLowerCase()}. It refills near powered habitats. Without it they move and shoot more slowly. A powered ${n('relay')} lets them fight far from home.</li><li>Tubes are fragile. Cut a rival's, and half the base goes dark.</li></ul>
        <h3>Storms and nights</h3><p>A day lasts four minutes. Nights shorten sight for everyone except Helion. Dust storms are walls that cross the map: inside one, units see less, infantry slows down and solar power fades. The minimap shows where the storm is.</p>
        <h3>What beats what</h3><div class="foes">${foes}</div><p style="margin-top:8px">High ground gives 25% more damage. Every side has its own version of each.</p>
        <h3>Controls</h3><div class="keys">${k([['Left click, drag', 'Select one or many'], ['Double-click', 'Select all of that type'], ['Right click', 'Move, gather, attack, build, repair'], ['Shift + order', 'Queue orders in sequence'], ['Arrow keys, edges', 'Scroll the map'], ['Wheel', 'Zoom'], ['Q W E R T …', 'Buttons in the command panel'], ['V', 'Second page of buildings'], ['A then click', 'Attack anything on the way'], ['E', 'Super-unit ability'], ['.', 'Next idle worker'], [',', 'Select the whole army'], ['H', 'Go to headquarters'], ['Shift + 1–9', 'Save a group; 1–9 recalls it'], ['Space', 'Jump to the last event'], ['P', 'Pause'], ['M', 'Sound on or off'], ['Delete', 'Demolish the selection'], ['Esc', 'Cancel, or open the menu']])}</div><p style="margin-top:8px">On a touch screen: tap to select, tap a target to give the order, drag to scroll, pinch to zoom.</p>`, [{ t: 'Got it', main: true }], 800);
    }
    menu() {
      const s = this.set;
      this.modal('Paused', `<div class="row"><label for="s-vol">Sound volume</label><input type="range" id="s-vol" min="0" max="1" step=".05" value="${s.vol}"></div><div class="row"><label for="s-edge">Scroll when the pointer touches the screen edge</label><input type="checkbox" id="s-edge" ${s.edge ? 'checked' : ''}></div><div class="row"><label for="s-brief">Show the field briefing</label><input type="checkbox" id="s-brief" ${s.brief ? 'checked' : ''}></div><div class="row"><label for="s-voices">Unit voices</label><input type="checkbox" id="s-voices" ${s.voices ? 'checked' : ''}></div><div class="row"><label for="s-subs">Unit subtitles</label><input type="checkbox" id="s-subs" ${s.subs ? 'checked' : ''}></div><div class="row"><span>Planet number</span><b>${esc(this.G.o.seed)}</b></div>`,
        [{ t: 'Back to the game', main: true }, { t: 'Save game', fn: () => { const ok = this.app.save(); this.note(ok ? 'Game saved. Continue it from the start screen.' : 'This browser is blocking saved games.', ok ? 'good' : 'bad'); } }, { t: 'How to play', keep: true, fn: () => this.help() }, { t: 'Leave game', keep: true, fn: () => this.modal('Leave this game?', '<p>Your progress is saved first, so you can continue from the start screen.</p>', [{ t: 'Save and leave', main: true, fn: () => { this.app.save(); this.app.title(); } }, { t: 'Stay' }]) }]);
      $('s-vol').oninput = e => { s.vol = +e.target.value; this.keep(); }; for (const k of ['voices', 'subs']) $('s-' + k).onchange = e => { s[k] = e.target.checked; this.keep(); if (!s[k]) M.Voice.quiet(); }; $('s-edge').onchange = e => { s.edge = e.target.checked; this.keep(); }; $('s-brief').onchange = e => { s.brief = e.target.checked; this.keep(); this.briefing(true); };
    }
    ending(o) {
      const G = this.G, w = G.teams[o.team], rows = G.teams.slice().sort((a, b) => G.score(b) - G.score(a)).map(t => { const g = t.stats.got; return `<tr><td><i style="--c:${t.color.css}"></i>${esc(t.name)}</td><td>${G.score(t)}</td><td>${t.stats.killed}</td><td>${t.stats.lost}</td><td>${t.stats.razed}</td><td>${Math.round(g.food + g.wood + g.rock + g.metal).toLocaleString()}</td></tr>`; }).join('');
      const how = o.won ? (o.how === 'wonder' ? `The ${B.wonder.name[this.me.faction]} ran for five minutes at full power. The planet is yours.` : 'Every rival base has fallen. The planet is yours.') : o.how === 'wonder' && w ? `${esc(w.name)} completed the ${B.wonder.name[w.faction]} and held it.` : 'Your last base has fallen.';
      this.modal(o.won ? 'Mars is yours' : 'Expedition lost', `<p>${how} Time: ${M.fmtTime(G.time)}.</p><table><tr><th>Side</th><th>Score</th><th>Kills</th><th>Losses</th><th>Razed</th><th>Gathered</th></tr>${rows}</table>`, [{ t: 'New game', main: true, fn: () => this.app.title() }, { t: 'Look around' }], 640); M.Audio.play(o.won ? 'win' : 'lose');
    }

    /* ---------- starting a match ---------- */
    begin() {
      this.sel = []; this.hover = this.ghost = this.drag = this.mode = null; this.groups = {}; this.sig = ''; this.page = 0; this.fresh = []; this.nights = 0; this.wasNight = this.G.atmos.sun < .3; this.mm.bg = null; M.Voice.quiet(); $('news').innerHTML = ''; $('hud').hidden = false; const G = this.G, c = $('res');
      c.innerHTML = M.RES.map(r => `<div data-r="${r}" title="${this.resName(r)}"><img src="${this.resImg(r)}" alt="${this.resName(r)}"><span><b>0</b><small></small></span></div>`).join('') + `<div data-r="power" title="Power made and power needed by your main network">${ic('power')}<span><b>0/0</b><small>power</small></span></div>` + `<div data-r="pop" title="Population">${ic('pop')}<span><b>0</b><small>population</small></span></div>`;
      $('tools').innerHTML = `<button id="t-idle" title="Idle workers (.)">${ic('idle')}<span>0</span></button><button id="t-army" title="Select the army (,)">${ic('army')}</button><span id="sky" title="Day or night">${ic('sun')}<b>Sol 1</b></span><span id="clock">00:00</span><button id="t-speed" title="Game speed">1×</button><button id="t-pause" title="Pause (P)" aria-label="Pause">${ic('pause')}</button><button id="t-help" title="How to play (F1)" aria-label="How to play">${ic('help')}</button><button id="t-menu" title="Menu (Esc)" aria-label="Menu">${ic('menu')}</button>`;
      $('t-idle').onclick = () => this.idle(); $('t-army').onclick = () => this.army(); $('t-speed').onclick = () => this.speed(); $('t-pause').onclick = () => this.pause(); $('t-help').onclick = () => this.help(); $('t-menu').onclick = () => this.menu();
      const f = this.me.faction, N = k => B[k].name[f], ages = M.FACTIONS[f].ages, heavy = Object.keys(U).find(k => U[k].f === f && U[k].role === 'heavy'), live = k => { const n = G.grid.main(this.me.id); return !!n && n.blds.some(b => b.type === k); };
      this.steps = [['Train workers until you have 8', () => this.count('worker') >= 8], [`Build ${an(N('house'))} for more population`, () => this.has('house')], [`Build ${an(N('depot'))} beside the trees`, () => this.has('depot')], [`Build ${an(N('barracks'))} for soldiers`, () => this.has('barracks')], [`Join the ${N('barracks')} to your base with ${N('tube')}s`, () => live('barracks')], [`Build ${an(N('solar'))} on the same network`, () => live('solar')], [`Advance to the ${ages[1]} (400 ${this.resName('food').toLowerCase()})`, () => this.me.age >= 1], [`Build ${an(N('factory'))}`, () => this.has('factory')], [`Reach the ${ages[2]} and field ${an(U[heavy].name)}`, () => this.count('heavy') > 0], ['Destroy every rival base', () => G.over && G.over.won]].map(s => ({ t: s[0], f: s[1], ok: false }));
      this.briefing(true); this.refresh(true);
    }
    count(role) { let n = 0; for (const u of this.G.units) if (u.team === this.me.id && U[u.type].role === role) n++; return n; }
    has(type) { return this.G.blds.some(b => b.team === this.me.id && b.type === type && b.done); }
    briefing(force) {
      let ch = force; for (const s of this.steps || []) if (!s.ok && s.f()) { s.ok = true; ch = true; } if (!ch) return; const e = $('brief'), i = this.steps.findIndex(s => !s.ok); e.hidden = !this.set.brief || i < 0; if (e.hidden) return;
      e.innerHTML = `<h3>Field briefing</h3><button class="x" aria-label="Hide briefing">×</button><ul>${this.steps.slice(Math.max(0, i - 1), i + 3).map(s => `<li class="${s.ok ? 'ok' : ''}">${s.t}</li>`).join('')}</ul>`; e.querySelector('.x').onclick = () => { this.set.brief = false; this.keep(); e.hidden = true; };
    }

    note(text, kind, x, z) {
      const n = $('news'), b = document.createElement('button'); if ([...n.children].some(c => c.textContent === text && !c.classList.contains('out'))) return; b.textContent = text; b.className = kind || ''; b.onclick = () => { if (x) this.app.look(x, z); }; n.append(b); while (n.children.length > 4) n.firstChild.remove(); setTimeout(() => b.classList.add('out'), 5200); setTimeout(() => b.remove(), 5800); if (x) this.lastEvent = { x, z };
    }
    /** React to what the simulation reports. */
    event(e) {
      const G = this.G, me = this.me, mine = e.team === me.id, T = G.teams[e.team], A = M.Audio, v = this.app.R.view, d = e.x ? Math.hypot(e.x - v.x, e.z - v.z) : 0, near = M.clamp(1.25 - d / (v.d * .8), 0, 1), hear = near && (!G.fogOn || G.vis[(e.z | 0) * G.N + (e.x | 0)] === 2) ? near : 0, pan = ((e.x - v.x) - (e.z - v.z)) / v.d;
      switch (e.type) {
        case 'shot': A.play({ laser: 'laser', acid: 'acid', shell: 'shell', bomb: 'bomb', boulder: 'bomb', rail: 'rail', arc: 'arc', orb: 'orb' }[e.proj], hear, pan, d); break;
        case 'impact': if (e.proj === 'bomb' || e.proj === 'boulder' || e.proj === 'orb') A.play('boom', hear, pan, d); break;
        case 'melee': A.play('melee', hear, pan, d); if (e.big && Math.random() < .25) A.play('roar', hear * .8, pan, d); break;
        case 'work': A.play(e.res === 'wood' ? 'chop' : e.res === 'build' ? 'build' : e.farm ? '' : 'dig', hear * .7, pan, d); break;
        case 'die': { const q = U[e.unit]; if (hear) A.play(q.cls.includes('machine') ? (q.r > .38 ? 'boom' : 'crack') : q.f === 'terra' ? 'die' : 'roar', hear * .7, pan, d); if (mine && q.unique) this.note(`${q.name} has been destroyed`, 'bad', e.x, e.z); break; }
        case 'raze': if (e.b === 'tube') { A.play('hiss', Math.max(hear, mine ? .4 : 0), pan, d); if (mine) this.note(`${B.tube.name[me.faction]} cut`, 'bad', e.x, e.z); break; } A.play(e.b === 'reactor' ? 'reactor' : 'boom', Math.max(hear, mine ? .5 : 0), pan, d); if (mine) this.note(`${B[e.b].name[me.faction]} destroyed`, 'bad', e.x, e.z); break;
        case 'power': if (!mine) break; if (e.low) { this.note(`Brownout: your base needs more power. ${G.atmos.sun < .3 ? `Store more by day in ${an(B.cell.name[me.faction])}` : `Build ${an(B.solar.name[me.faction])}`}.`, 'bad'); A.play('hum'); } else { this.note('Power restored', 'good'); A.play('power'); } break;
        case 'dawn': this.note(`Sol ${e.sol + 1} begins`); break;
        case 'interest': this.note(`Interest charged. You now owe ${e.debt} metals.`, 'bad'); break;
        case 'paid': this.note('Your loan is paid off', 'good'); A.play('done'); break;
        case 'charge': A.play('charge', hear, pan, d); break;
        case 'driver': A.play('driver', Math.max(hear, .3), pan, d); break;
        case 'redwind': A.play('redwind', Math.max(hear, .3), pan, d); if (!mine) this.note(`${T.name} called down a Red Wind`, 'bad', e.x, e.z); break;
        case 'fork': case 'merge': {
          A.play(e.type, hear, pan, d); if (!mine) break; const shards = G.units.filter(u => u.type === 'shard' && u.hp > 0 && u.vote && u.vote.id === e.vote), now = e.type === 'fork' ? shards : [G.ent(e.id)].filter(Boolean), was = x => e.type === 'fork' ? x && x.id === e.vote : x && x.type === 'shard' && x.hp <= 0;
          if (this.sel.some(was)) { this.sel = this.sel.filter(x => !was(x)).concat(now); this.sig = ''; }
          for (const g in this.groups) { const l = this.groups[g], has = e.type === 'fork' ? l.includes(e.vote) : (this.shards || []).some(i => l.includes(i)); if (has) this.groups[g] = l.concat(now.map(u => u.id)); } if (e.type === 'fork') this.shards = now.map(u => u.id); break;
        }
        case 'attacked': this.note(e.wild ? `Feral beasts are attacking: ${e.what}` : `Under attack: ${e.what}`, 'bad', e.x, e.z); A.play('alarm'); this.mmPing = { x: e.x, z: e.z, t: 0 }; break;
        case 'built': if (mine) { const b = G.ent(e.b), q = b && b.type; if (!LINE[q]) { this.note(`${e.what} complete`, '', e.x, e.z); A.play('done'); } else A.play('build'); if (b && M.POWER[q] && q !== 'tube' && q !== 'depot') this.fresh.push({ id: e.b, t: G.time + 1.6 }); } break;
        case 'trained': if (mine) A.play('ready'); break;
        case 'tech': if (mine) { this.note(`Research complete: ${M.TECHS[e.id].name[me.faction]}`, 'good', e.x, e.z); A.play('done'); } break;
        case 'age': { const n = M.FACTIONS[T.faction].ages[e.age]; if (mine) { this.note(`You have entered the ${n}`, 'good', e.x, e.z); A.play('age'); } else this.note(`${T.name} entered the ${n}`); break; }
        case 'need': this.note('Not enough ' + e.res.map(r => this.resName(r).toLowerCase()).join(' and '), 'bad'); A.play('no'); for (const r of e.res) { const c = document.querySelector(`#res [data-r=${r}]`); c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); } break;
        case 'cap': this.note(`Population limit reached. Build a ${B.house.name[me.faction]}.`, 'bad'); A.play('no'); break;
        case 'storm': { if (!e.on) { this.note('The dust storm has passed'); break; } const k = Math.atan2(-(e.cx + e.cz), -(e.cx - e.cz)); this.note(`${M.FRONTS.find(f => f.id === e.id).name} coming from the ${WAY[(Math.round(k / (Math.PI / 4)) + 8) % 8]}`, 'bad'); A.play('redwind', .35); break; }
        case 'wonder': this.note(mine ? `The ${B.wonder.name[T.faction]} is running. Hold it for five minutes and keep it at full power.` : `${T.name} completed the ${B.wonder.name[T.faction]}. Destroy it or cut its power within five minutes.`, mine ? 'good' : 'bad', e.x, e.z); A.play(mine ? 'age' : 'alarm'); for (const b of G.blds) if (b.type === 'wonder') b.seen = true; break;
        case 'wonderlost': this.note(mine ? 'Your wonder has fallen' : `${T.name}'s wonder has fallen`, mine ? 'bad' : 'good'); break;
        case 'fallen': if (!mine) this.note(`${T.name} has been wiped out`, 'good'); break;
        case 'over': setTimeout(() => this.ending(e), 1600); break;
      }
    }

    /* ---------- selection ---------- */
    own(e) { return e && e.team === this.me.id; }
    pickSel(list, add) { if (add) { for (const e of list) { const i = this.sel.indexOf(e); if (i < 0) this.sel.push(e); else if (list.length === 1) this.sel.splice(i, 1); } const us = this.sel.filter(e => e.kind === 'u' && this.own(e)); if (us.length) this.sel = us; } else this.sel = list; this.sel = this.sel.slice(0, 60); this.cancel(); this.page = 0; this.sig = ''; if (list.length) { M.Audio.play('select'); this.speak('select', list); } }
    /** Let the most important unit in a group answer. */
    speak(kind, list = this.units()) { const pop = u => U[u.type].pop || 0, l = list.filter(e => e.kind === 'u' && this.own(e) && M.Voice.lines[e.type]); if (l.length) M.Voice.say(l.reduce((a, b) => pop(b) > pop(a) ? b : a).type, kind); }
    units() { return this.sel.filter(e => e.kind === 'u' && this.own(e)); }
    workers() { return this.units().filter(u => U[u.type].role === 'worker'); }
    idle() { const l = this.G.units.filter(u => this.own(u) && U[u.type].role === 'worker' && u.order.t === 'idle'); if (!l.length) return; this.idleI = ((this.idleI || 0) + 1) % l.length; const u = l[this.idleI]; this.pickSel([u]); this.app.look(u.x, u.z); }
    army() { const l = this.G.units.filter(u => this.own(u) && U[u.type].role !== 'worker'); if (l.length) this.pickSel(l); }
    speed(v) { const s = [1, 1.5, 2, 3]; this.app.speed = v || s[(s.indexOf(this.app.speed) + 1) % 4]; $('t-speed').textContent = this.app.speed + '×'; }
    pause() { this.app.paused = !this.app.paused; const b = $('t-pause'); b.innerHTML = ic(this.app.paused ? 'play' : 'pause'); b.classList.toggle('hot', this.app.paused); if (this.app.paused) this.note('Paused. You can still give orders.'); }
    cancel() { this.mode = null; this.ghost = null; this.wall0 = null; document.body.classList.remove('aim', 'place'); }
    arm(mode) { this.cancel(); this.mode = mode; document.body.classList.add('aim'); this.sig = ''; }
    startPlace(type) { this.cancel(); this.mode = 'place'; this.ghost = { type, list: [] }; document.body.classList.add('place'); this.ghostAt(); this.sig = ''; }

    ghostAt() {
      const g = this.ghost; if (!g) return; const p = this.app.R.groundAt(this.mouse.x, this.mouse.y), s = B[g.type].size, tx = Math.round(p.x - s / 2), tz = Math.round(p.z - s / 2), G = this.G, me = this.me.id; g.list = [];
      if (LINE[g.type] && this.wall0) { let [x, z] = this.wall0; const dx = Math.sign(tx - x), dz = Math.sign(tz - z), nx = Math.abs(tx - x), nz = Math.abs(tz - z); let a = 0, b = 0; g.list.push({ tx: x, tz: z }); while ((a < nx || b < nz) && g.list.length < 60) { if ((a + .5) * nz < (b + .5) * nx ? a < nx : b >= nz) { a++; x += dx; } else { b++; z += dz; } g.list.push({ tx: x, tz: z }); } } else g.list.push({ tx, tz });
      for (const q of g.list) q.ok = G.canPlace(me, g.type, q.tx, q.tz);
    }
    doPlace(shift) {
      const g = this.ghost, G = this.G, me = this.me, w = this.workers(), ok = g.list.filter(q => q.ok); if (!ok.length) { this.note('You cannot build there', 'bad'); M.Audio.play('no'); return; }
      let n = 0; for (const q of ok) { const b = G.place(me.id, g.type, q.tx, q.tz, w, shift || n > 0); if (!b) break; n++; } if (n) M.Audio.play('place'); if (!shift || !n) this.cancel(); else { this.wall0 = null; } this.sig = '';
    }

    /* ---------- orders ---------- */
    order(px, py, shift, at) {
      const us = this.units(), R = this.app.R, G = this.G, e = at ? null : R.pick(px, py), p = at || R.groundAt(px, py), col = e && e.kind !== 'r' && !this.own(e) ? [1, .25, .12] : e ? [1, .8, .3] : [.25, 1, .85];
      if (us.length) { G.command(us, e, p.x, p.z, shift); R.effect({ type: 'ping', x: e ? e.x : p.x, z: e ? e.z : p.z, c: col }); M.Audio.play('order'); this.speak(e && e.kind !== 'r' && !this.own(e) ? 'attack' : 'move', us); return true; }
      const bs = this.sel.filter(b => b.kind === 'b' && this.own(b) && b.done && ['hq', 'barracks', 'factory'].includes(b.type)); if (bs.length) { for (const b of bs) b.rally = { x: p.x, z: p.z, id: e && (e.kind === 'r' || e.kind === 'b') && e !== b ? e.id : 0 }; R.effect({ type: 'ping', x: p.x, z: p.z, c: [1, .8, .3] }); M.Audio.play('order'); return true; }
      return false;
    }
    act(px, py, shift, at) {
      const us = this.units(), p = at || this.app.R.groundAt(px, py), G = this.G, m = this.mode;
      if (m === 'amove') { const e = at ? null : this.app.R.pick(px, py); if (e && e.kind !== 'r' && !this.own(e)) G.command(us, e, p.x, p.z, shift); else G.move(us, p.x, p.z, { t: 'amove', queue: shift }); this.app.R.effect({ type: 'ping', x: p.x, z: p.z, c: [1, .25, .12] }); this.speak('attack', us); }
      else if (m === 'cast') { const c = this.aimUnit(); if (c && !G.cast(c, p.x, p.z)) M.Audio.play('no'); this.cancel(); this.sig = ''; return; }
      else if (m === 'patrol') for (const u of us) G.give(u, { t: 'patrol', x: p.x, z: p.z, bx: u.x, bz: u.z }, shift); else if (m === 'rally') this.order(px, py, false, at);
      M.Audio.play('order'); if (!shift) this.cancel(); this.sig = '';
    }

    /* ---------- super-units and the grid ---------- */
    casters() { return this.units().filter(u => U[u.type].ability); }
    aimUnit() { return this.casters().find(u => this.G.ability(u).aim); }
    castNow(u) { const G = this.G, a = G.ability(u), w = u.ready - G.time; if (w > 0) { this.note(`${a.name} is ready in ${Math.ceil(w)} seconds`, 'bad'); M.Audio.play('no'); return; } if (a.aim) { if (G.can(this.me, a.cost || {})) this.arm('cast'); else G.pay(this.me, a.cost); } else G.cast(u); }
    offGrid(b) { const n = b.done && M.POWER[b.type] && this.G.grid.main(this.me.id); return !!n && b.net >= 0 && b.net !== n.id; }
    connect(b) {
      const G = this.G, r = G.grid.route(b), me = this.me; if (!r) { this.note('No clear path to your main network within reach', 'bad', b.x, b.z); M.Audio.play('no'); return; } if (!r.length) return;
      if (G.blds.some(x => x.team === me.id && x.type === 'tube' && !x.done && Math.hypot(x.x - b.x, x.z - b.z) < 30)) { this.note('Tubes are already being laid'); return; }
      const ws = G.units.filter(u => this.own(u) && U[u.type].role === 'worker').sort((p, q) => (p.order.t === 'idle' ? 0 : 20) + Math.hypot(p.x - b.x, p.z - b.z) - (q.order.t === 'idle' ? 0 : 20) - Math.hypot(q.x - b.x, q.z - b.z)).slice(0, 2); if (!ws.length) { this.note('You have no workers', 'bad'); return; }
      const n = G.grid.connect(b, ws); if (n) { this.note(n < r.length ? `Laying ${n} of ${r.length} tubes: not enough rock for the rest` : `Laying ${n} ${n > 1 ? 'tubes' : 'tube'}`, n < r.length ? 'bad' : 'good'); M.Audio.play('place'); }
    }

    /* ---------- the command panel ---------- */
    commands() {
      const G = this.G, me = this.me, f = me.faction, out = [], us = this.units(), b = this.sel.length && this.sel[0].kind === 'b' && this.own(this.sel[0]) ? this.sel[0] : null, ages = M.FACTIONS[f].ages;
      if (us.length) {
        const ws = this.workers(), stop = { key: ws.length === us.length ? '' : 'S', icon: 'stop', t: 'Stop', d: 'Drop everything and wait.', fn: () => us.forEach(u => G.give(u, { t: 'idle' })) };
        if (ws.length === us.length) {
          for (const k of (this.page ? M.BUILD_ORDER2 : M.BUILD_ORDER).filter(k => M.canBuild(f, k))) { const d = B[k]; out.push({ bld: k, img: this.btype(k), t: d.name[f], cost: d.cost, d: d.desc, lock: me.age < d.age && `Requires the ${ages[d.age]}`, on: this.ghost && this.ghost.type === k, fn: () => this.startPlace(k) }); }
          out.push({ key: 'V', icon: this.page ? 'back' : 'page', t: this.page ? 'Base buildings' : 'Power and defence', d: this.page ? 'Housing, drop-offs, production and research.' : 'Tubes, solar power, batteries, reactors, towers and walls.', fn: () => { this.cancel(); this.page = this.page ? 0 : 1; } }, stop);
        } else out.push({ key: 'A', icon: 'attack', t: 'Attack-move', d: 'Advance and fight everything on the way.', on: this.mode === 'amove', fn: () => this.arm('amove') }, stop, { key: 'D', icon: 'hold', t: 'Hold position', d: 'Fight only what comes within reach.', on: us.every(u => u.order.t === 'hold'), fn: () => us.forEach(u => G.give(u, { t: 'hold' })) }, { key: 'F', icon: 'patrol', t: 'Patrol', d: 'Walk back and forth, attacking intruders.', on: this.mode === 'patrol', fn: () => this.arm('patrol') });
        const cs = this.casters(), cu = cs.slice().sort((p, q) => p.ready - q.ready)[0]; if (cu) { const a = G.ability(cu); out.push({ key: 'E', icon: U[cu.type].ability, t: a.name, cost: a.cost, d: a.desc + (a.cd ? ` Ready again after ${a.cd} seconds.` : ''), on: this.mode === 'cast', fn: () => this.castNow(cu), live: b => { const w = Math.ceil(cu.ready - G.time); b.classList.toggle('wait', w > 0); b.dataset.w = w > 0 ? w : ''; } }); }
        out.push({ key: 'Delete', icon: 'del', t: 'Dismiss', d: 'Remove the selected units.', fn: () => this.demolish() });
      } else if (b) {
        if (!b.done) out.push({ key: 'Delete', icon: 'del', t: 'Cancel construction', d: 'Returns what has not been used yet.', fn: () => this.demolish() });
        else {
          const same = this.sel.filter(x => x.kind === 'b' && x.type === b.type && x.done && this.own(x)), least = () => same.slice().sort((x, y) => x.queue.length - y.queue.length)[0];
          for (const k of G.trainable(b)) { const d = U[k], n = same.reduce((s, x) => s + x.queue.filter(q => q.id === k).length, 0); out.push({ img: this.utype(k), t: d.name, cost: d.cost, pop: d.pop, d: d.desc, unit: k, n, lock: me.age < d.age ? `Requires the ${ages[d.age]}` : d.unique && G.hasUnique(me.id, k) && 'You can only have one at a time', fn: ev => { for (let i = 0; i < (ev && ev.shiftKey ? 5 : 1); i++) if (!G.train(least(), k)) break; } }); }
          if (b.type === 'hq' && M.AGES[me.age + 1]) { const a = M.AGES[me.age + 1]; out.push({ icon: 'age', t: `Advance to the ${ages[me.age + 1]}`, cost: a.cost, d: 'Unlocks new buildings, units and research.', lock: me.aging && 'Already advancing', fn: () => G.ageUp(b) }); }
          for (const k of G.techsAt(b)) { const d = M.TECHS[k]; out.push({ icon: d.icon, t: d.name[f], cost: d.cost, d: d.desc, lock: me.age < d.age && `Requires the ${ages[d.age]}`, fn: () => G.research(b, k) }); }
          if (b.type === 'hq') for (const t of M.TRADES) out.push({ img: this.resImg(t.get), t: `Trade for ${this.resName(t.get).toLowerCase()}`, cost: { [t.give]: t.n }, d: `Gives ${t.m} ${this.resName(t.get).toLowerCase()} for ${t.n} ${this.resName(t.give).toLowerCase()}.`, lock: !G.canTrade(me) && `Requires the ${ages[1]}`, n: '+' + t.m, fn: () => { if (G.trade(me, t.id)) M.Audio.play('done'); } });
          if (b.type === 'hq' && f === 'terra') { const l = M.ECON.loan; out.push({ icon: 'loan', t: 'Borrow metals', n: '+' + l.get, d: `Take ${l.get} metals now and owe ${l.owe}. ${l.garnish * 100}% of the metals you deliver repays it. Unpaid debt grows ${Math.round(l.interest * 100 - 100)}% every dawn, and owing more than ${G.debtLimit(me)} cuts your power by a quarter.`, lock: me.debt >= G.debtLimit(me) && 'You have reached your credit limit', fn: () => { if (G.borrow(me)) { M.Audio.play('done'); this.note(`Borrowed ${l.get} metals. You owe ${Math.round(me.debt)}.`); } } }); }
          if (this.offGrid(b)) out.push({ icon: 'link', t: 'Connect to the grid', d: `Sends two workers to lay ${B.tube.name[f]}s from here to your main network, 2 rock each.`, fn: () => this.connect(b) });
          if (['hq', 'barracks', 'factory'].includes(b.type)) out.push({ icon: 'rally', t: 'Set gathering point', d: 'New units go there. Workers start on a resource if you pick one.', on: this.mode === 'rally', fn: () => this.arm('rally') });
          out.push({ key: 'Delete', icon: 'del', t: 'Demolish', d: 'Tear this building down.', fn: () => this.demolish() });
        }
      }
      out.splice(15); out.forEach((c, i) => { if (!c.key) c.key = KEYS[i]; }); return out;
    }
    demolish() {
      const l = this.sel.filter(e => e.kind !== 'r' && this.own(e)); if (!l.length) return; const b = l.filter(e => e.kind === 'b' && e.done), go = () => { l.forEach(e => this.G.demolish(e)); this.sel = []; this.sig = ''; };
      if (b.length || l.length > 3) this.modal(b.length ? `Demolish ${b.length > 1 ? b.length + ' buildings' : 'the ' + this.G.bname(b[0])}?` : `Dismiss ${l.length} units?`, '<p>This cannot be undone and returns no resources.</p>', [{ t: b.length ? 'Demolish' : 'Dismiss', main: true, fn: go }, { t: 'Keep' }]); else go();
    }
    drawCommands() {
      const c = this.cmds = this.commands(), e = $('cmd'); e.innerHTML = ''; c.forEach(x => { const b = document.createElement('button'); b.dataset.k = x.key === 'Delete' ? 'Del' : x.key; b.className = (x.lock ? 'lock ' : x.cost && !this.G.can(this.me, x.cost) ? 'poor ' : '') + (x.on ? 'on' : ''); b.setAttribute('aria-label', x.t); b.innerHTML = (x.img ? `<img src="${x.img}" alt="">` : ic(x.icon)) + (x.n ? `<em>${x.n}</em>` : ''); b.onclick = ev => { b.blur(); this.fire(x, ev); }; b.onmouseenter = () => this.tip(x); b.onmouseleave = () => this.closeTip(); e.append(b); });
      if (this.tipOn) { const x = c.find(q => q.t === this.tipOn); if (x) this.tip(x); else this.closeTip(); }
    }
    fire(x, ev) { if (x.lock) { this.note(x.lock, 'bad'); M.Audio.play('no'); return; } M.Audio.play('click'); x.fn(ev); this.sig = ''; }
    tip(x) {
      this.tipOn = x.t; const e = $('tip'), r = this.me.res, d = x.unit && this.me.st[x.unit]; e.innerHTML = `<h3>${x.t}</h3>` + (x.cost ? `<div class="cost">${M.RES.filter(k => x.cost[k]).map(k => `<span class="${r[k] < x.cost[k] ? 'no' : ''}"><img src="${this.resImg(k)}" alt="${this.resName(k)}">${x.cost[k]}</span>`).join('')}${x.pop ? `<span>${x.pop} population</span>` : ''}</div>` : '') + `<p>${x.d}</p>` + (d ? `<p>Health ${d.hp} · Damage ${d.atk} · ${d.rng ? 'Range ' + d.rng : 'Melee'} · Speed ${d.spd.toFixed(1)}</p>` : '') + (x.bld && M.POWER[x.bld] && (M.POWER[x.bld].need || M.POWER[x.bld].make) ? `<p class="pw">${ic('power')}${M.POWER[x.bld].need ? `Needs ${M.POWER[x.bld].need} power` : `Makes ${M.POWER[x.bld].make} power${M.POWER[x.bld].sun ? ' in full sun' : ''}`}</p>` : '') + (x.lock ? `<p class="why">${x.lock}</p>` : ''); e.hidden = false; e.style.bottom = ($('cmd').offsetHeight + 18) + 'px';
    }
    closeTip() { this.tipOn = null; $('tip').hidden = true; }

    /* ---------- the selection panel ---------- */
    drawInfo() {
      const e = $('info'), G = this.G, s = this.sel; e.hidden = !s.length; if (!s.length) return;
      if (s.length > 1) { e.innerHTML = '<div class="many">' + s.map(u => `<button data-id="${u.id}" aria-label="${u.kind === 'u' ? U[u.type].name : G.bname(u)}"><img src="${u.kind === 'u' ? this.utype(u.type) : this.btype(u.type, G.teams[u.team].faction)}" alt=""><i></i></button>`).join('') + '</div>'; e.querySelectorAll('button').forEach(b => b.onclick = ev => { const u = G.ent(+b.dataset.id); if (!u) return; if (ev.shiftKey) { this.sel = this.sel.filter(x => x !== u); this.sig = ''; } else this.pickSel([u]); }); this.liveInfo(); return; }
      const u = s[0], T = u.team >= 0 ? G.teams[u.team] : null; let pic, name, who, c, desc = '';
      if (u.kind === 'u') { pic = this.utype(u.type); name = U[u.type].name; desc = U[u.type].desc; } else if (u.kind === 'b') { pic = this.btype(u.type, T.faction); name = G.bname(u); desc = B[u.type].desc; } else { pic = u.node === 'tree' ? this.thumb('tree' + u.sp % 5) : this.thumb(u.node); name = u.node === 'tree' ? M.TREES[u.sp % 5].name : M.NODES[u.node].name; desc = { tree: 'Native timber. Send workers to harvest it.', fruit: 'Sweet, glowing fruit. The fastest early food.', rock: 'Solid stone for walls, towers and headquarters.', metal: 'Gold, platinum and iridium. Pays for advanced units.', carcass: 'Fresh meat. Gathered faster than fruit.' }[u.node]; }
      who = T ? (T.human ? 'Yours' : T.name) : u.kind === 'r' ? 'Natural resource' : 'Wildlife'; c = T ? T.color.css : u.kind === 'r' ? '#d9822b' : '#8a5a34';
      e.innerHTML = `<div><div class="pic"><img src="${pic}" alt=""></div><div class="hp"><i></i></div><div class="hpt"></div></div><div class="body"><h2>${esc(name)}</h2><div class="who" style="--c:${c}">${esc(who)}</div><dl></dl><div class="queue" hidden></div><p>${desc}</p></div>`; this.qsig = ''; this.liveInfo();
    }
    /** Numbers that change every moment, without rebuilding the panel. */
    liveInfo() {
      const e = $('info'), G = this.G, s = this.sel; if (!s.length) return; if (s.length > 1) { e.querySelectorAll('.many button').forEach(b => { const u = G.ent(+b.dataset.id); if (u) b.lastChild.style.width = 36 * u.hp / (u.kind === 'b' ? u.max : G.stat(u).hp) + 'px'; }); return; }
      const u = s[0], hp = u.kind === 'r' ? u.amt : u.hp, mx = u.kind === 'r' ? u.max : u.kind === 'b' ? u.max : G.stat(u).hp, h = e.querySelector('.hp i'); if (!h) return; h.style.width = M.clamp(hp / mx, 0, 1) * 100 + '%'; h.style.background = u.kind === 'r' ? '#d9822b' : hp / mx > .5 ? '' : hp / mx > .25 ? '#e39a12' : '#c4281b'; e.querySelector('.hpt').textContent = `${Math.ceil(hp)} / ${mx}`;
      const d = []; if (u.kind === 'u') { const t = G.stat(u); if (t.atk) d.push(['Damage', t.atk]); if (t.rng) d.push(['Range', t.rng]); d.push(['Armour', `${t.arm} melee, ${t.prc} ranged`]); if (u.carry.n > .5) d.push(['Carrying', `${Math.floor(u.carry.n)} ${this.resName(u.carry.res).toLowerCase()}`]); if (this.own(u) && u.air < M.AIR.tank - 1) d.push([M.FACTIONS[this.me.faction].air, u.air > 0 ? sec(u.air) : 'None left: slowed']); if (u.type === 'shard' && u.vote) d.push(['Re-forms in', sec(u.vote.until - G.time)]); if (this.own(u)) d.push(['Doing', { cast: 'Charging', idle: 'Waiting', move: 'Moving', amove: 'Attack-moving', attack: 'Attacking', hunt: 'Hunting', gather: 'Gathering', build: 'Building', hold: 'Holding', patrol: 'Patrolling', drop: 'Returning' }[u.order.t] || 'Moving']); }
      else if (u.kind === 'b') { const t = B[u.type]; if (!u.done) d.push(['Building', Math.floor(u.prog * 100) + '%']); if (t.atk) d.push(['Damage', t.atk + G.teams[u.team].mod.towerAtk], ['Range', t.rng + G.teams[u.team].mod.towerRng]); if (t.pop) d.push(['Population', '+' + t.pop]); const pw = u.done && this.own(u) && M.POWER[u.type], nw = pw && G.grid.nets[u.net]; if (pw) { if (pw.need) d.push(['Power', `${Math.round(u.fed * 100)}% of ${pw.need}`]); if (pw.need && u.fed < .98 && u.type !== 'tower' && !(pw.air && u.type !== 'barracks')) d.push(['Work rate', Math.round(u.eff * 100) + '%']); if (pw.make) d.push(['Making', (pw.make * (pw.sun ? G.atmos.solar(u.x, u.z, u.team) : 1) * (G.overdrawn(this.me) ? .75 : 1)).toFixed(1) + ' power']); if (pw.store) d.push(['Stored', `${Math.round(u.store)} of ${pw.store}`]); if (nw && (u.type === 'hq' || !pw.need)) d.push(['Network', `makes ${nw.supply.toFixed(0)}, needs ${nw.demand}`]); } if (u.type === 'hq' && this.own(u)) { const me = this.me; if (me.debt > 0) d.push(['Debt', `${Math.round(me.debt)} of ${G.debtLimit(me)}`]); if (me.faction === 'vorr') d.push(['Living ground', `+${(M.ECON.bloom * Math.sqrt(me.bloom || 0)).toFixed(2)} food/s`]); } if (u.type === 'farm' && u.done) d.push(['Food left', Math.ceil(u.food)]); if (u.type === 'wonder' && u.done) d.push(['Victory in', M.fmtTime(G.teams[u.team].wonderT)]); }
      else d.push(['Left', Math.ceil(u.amt)]); const html = d.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join(''), dl = e.querySelector('dl'); if (dl._h !== html) { dl.innerHTML = html; dl._h = html; }
      if (u.kind === 'b' && this.own(u)) { const q = e.querySelector('.queue'), sg = u.queue.map(x => x.id).join(); if (sg !== this.qsig) { this.qsig = sg; q.hidden = !u.queue.length; e.querySelector('p').hidden = !!u.queue.length; q.innerHTML = u.queue.map((x, i) => `<button data-i="${i}" title="Click to cancel" aria-label="Cancel">${x.k === 'unit' ? `<img src="${this.utype(x.id)}" alt="">` : ic(x.k === 'tech' ? M.TECHS[x.id].icon : 'age')}${i ? '' : '<i></i>'}</button>`).join(''); q.querySelectorAll('button').forEach(b => b.onclick = () => { G.cancel(u, +b.dataset.i); M.Audio.play('click'); this.sig = ''; }); } if (u.queue.length) q.querySelector('i').style.width = u.queue[0].t / u.queue[0].total * 100 + '%'; }
    }

    /** Power, time of day, the storm, and buildings that were never plugged in. */
    status() {
      const G = this.G, me = this.me, A = G.atmos, n = G.grid.main(me.id), c = document.querySelector('#res [data-r=power]'), night = A.sun < .3; txt(c.querySelector('b'), n ? `${Math.round(n.supply)}/${n.demand}` : '0/0'); txt(c.querySelector('small'), n && n.cap ? `${Math.round(n.stored)} stored` : 'power'); c.classList.toggle('low', G.grid.low[me.id]);
      const s = $('sky'), k = night ? 'moon' : 'sun'; if (s.dataset.k !== k) { s.dataset.k = k; s.querySelector('svg').outerHTML = ic(k); } txt(s.querySelector('b'), 'Sol ' + (A.sol + 1)); if (night && !this.wasNight && this.nights++ < 1) this.note(`Night is falling. ${B.solar.name[me.faction]}s stop until dawn.`, 'bad'); this.wasNight = night;
      for (const f of this.fresh) if (G.time >= f.t) { f.t = 1e9; const b = G.ent(f.id); if (b && b.done && this.offGrid(b)) this.note(`${G.bname(b)} is not on your grid. Select it and press Connect.`, 'bad', b.x, b.z); } this.fresh = this.fresh.filter(f => f.t < 1e9);
    }
    /** Countdown to the storm reaching the nearest headquarters. */
    stormChip() { const f = this.G.atmos.s.front, hq = f && this.G.blds.find(b => this.own(b) && b.type === 'hq'); if (!hq) return ''; const d = hq.x * f.cx + hq.z * f.cz - f.head, name = M.FRONTS.find(q => q.id === f.id).name; return d > 0 ? `<div style="--c:#d9822b">${name} reaches your base in ${sec(d / f.v)}</div>` : -d < f.w ? `<div style="--c:#d9822b">${name} over your base for ${sec((f.w + d) / f.v)}</div>` : ''; }

    /* ---------- regular refresh ---------- */
    refresh(force) {
      const G = this.G, me = this.me, now = performance.now(); this.sel = this.sel.filter(e => G.ent(e.id) && e.hp !== 0 && (e.kind !== 'u' || G.seen(e)) && !(e.kind === 'r' && e.amt <= 0)); if (this.hover && !G.ent(this.hover.id)) this.hover = null;
      if (!force && now - this.t < 110) return; this.t = now; const n = { food: 0, wood: 0, rock: 0, metal: 0 }; let idle = 0; for (const u of G.units) if (u.team === me.id && U[u.type].role === 'worker') { if (u.order.t === 'gather') n[u.order.res]++; else if (u.order.t === 'hunt') n.food++; else if (u.order.t === 'idle') idle++; }
      for (const r of M.RES) { const c = document.querySelector(`#res [data-r=${r}]`); txt(c.querySelector('b'), Math.floor(me.res[r])); txt(c.querySelector('small'), r === 'food' && me.faction === 'quorum' ? `+${(me.compute || 0).toFixed(1)}/s` : r === 'metal' && me.debt > 0 ? `owes ${Math.round(me.debt)}` : n[r] + ' working'); c.classList.toggle('debt', r === 'metal' && G.overdrawn(me)); } this.status(); const p = document.querySelector('#res [data-r=pop]'); txt(p.querySelector('b'), `${me.pop}/${me.cap}`); p.classList.toggle('low', me.pop >= me.cap && me.cap < M.POP_MAX);
      txt($('clock'), M.fmtTime(G.time)); const ti = $('t-idle'); txt(ti.querySelector('span'), idle); ti.classList.toggle('hot', idle > 0); const a = $('age'), hq = me.aging && G.blds.find(b => b.team === me.id && b.queue.some(q => q.k === 'age')), q = hq && hq.queue.find(q => q.k === 'age'); txt(a.querySelector('b'), M.FACTIONS[me.faction].ages[me.age]); a.classList.toggle('up', !!q); if (q) a.querySelector('i').style.width = q.t / q.total * 100 + '%';
      const w = G.teams.filter(t => t.wonderT !== null && !t.out).map(t => `<div style="--c:${t.color.css}">${esc(t.human ? 'Your wonder' : t.name + "'s wonder")}: ${M.fmtTime(t.wonderT)}</div>`).join('') + this.stormChip(); if (this.wh !== w) { $('wonders').innerHTML = w; this.wh = w; }
      const sg = this.sel.map(e => e.id + (e.done === false ? 'x' : '')).join() + '|' + me.age + '|' + JSON.stringify(me.tech) + me.aging + this.mode + (this.ghost ? this.ghost.type : '') + '|' + this.sel.filter(e => e.kind === 'b').map(b => b.queue.length).join() + '|' + (this.units().length ? this.units()[0].order.t === 'hold' : '') + '|' + this.page + (me.debt >= G.debtLimit(me)) + G.units.some(u => u.team === me.id && U[u.type].unique) + this.sel.some(b => b.kind === 'b' && this.own(b) && this.offGrid(b));
      if (sg !== this.sig) { const only = this.sig.split('|')[0] === sg.split('|')[0]; this.sig = sg; this.drawCommands(); if (!only || !$('info').firstChild || !this.sel.length) this.drawInfo(); }
      else if (this.cmds) { const bs = $('cmd').children; this.cmds.forEach((x, i) => { if (x.cost && !x.lock && bs[i]) bs[i].classList.toggle('poor', !G.can(me, x.cost)); }); }
      if (this.cmds) this.cmds.forEach((x, i) => { const b = $('cmd').children[i]; if (x.live && b) x.live(b); });
      this.liveInfo(); this.briefing(); this.minimap();
    }

    /* ---------- minimap: turned 45 degrees to match the camera ---------- */
    minimap() {
      const G = this.G, N = G.N, c = $('map'), g = c.getContext('2d'), S = c.width, m = this.mm;
      if (!m.bg) { m.bg = document.createElement('canvas'); m.fg = document.createElement('canvas'); m.bg.width = m.bg.height = m.fg.width = m.fg.height = N; const x = m.bg.getContext('2d'), d = x.createImageData(N, N); for (let i = 0; i < N * N; i++) { const px = i % N, pz = (i / N) | 0, h = M.heightAt(G.map, px + .5, pz + .5), k = M.clamp(.5 + h * .16, .3, 1.15), b = G.map.block[i], l = G.map.lush[i], r = b ? [112, 72, 58] : l > .25 ? [232, 160, 46] : [214, 122, 78]; for (let q = 0; q < 3; q++) d.data[i * 4 + q] = r[q] * k; d.data[i * 4 + 3] = 255; } x.putImageData(d, 0, 0); m.im = m.fg.getContext('2d').createImageData(N, N); }
      const f = m.im.data, v = G.vis; for (let i = 0; i < v.length; i++) { f[i * 4] = 20; f[i * 4 + 1] = 11; f[i * 4 + 2] = 9; f[i * 4 + 3] = v[i] === 2 ? 0 : v[i] ? 90 : 255; } m.fg.getContext('2d').putImageData(m.im, 0, 0);
      const k = S / N * Math.SQRT1_2, R = Math.SQRT1_2; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#2a3337'; g.fillRect(0, 0, S, S); g.imageSmoothingEnabled = true; g.setTransform(k * R, k * R, -k * R, k * R, S / 2, S / 2); g.translate(-N / 2, -N / 2); g.drawImage(m.bg, 0, 0); g.fillStyle = '#ffd34a'; for (const n of G.nodes) if (n.node === 'metal') g.fillRect(n.tx, n.tz, 1.2, 1.2); g.fillStyle = '#b8c6cf'; for (const n of G.nodes) if (n.node === 'rock') g.fillRect(n.tx, n.tz, 1, 1); g.drawImage(m.fg, 0, 0);
      for (const b of G.blds) if (b.seen) { g.fillStyle = G.teams[b.team].color.css; const s = b.type === 'tube' ? 1 : Math.max(1.6, b.size); g.fillRect(b.x - s / 2, b.z - s / 2, s, s); } for (const u of G.units) if (G.seen(u)) { g.fillStyle = u.team < 0 ? (u.type === 'feral' ? '#ff9a4a' : '#e9dcbc') : G.teams[u.team].color.css; g.fillRect(u.x - .9, u.z - .9, 1.8, 1.8); }
      const A = G.atmos.s, F = A.front; if (F || A.cells.length) { g.save(); g.beginPath(); g.rect(0, 0, N, N); g.clip(); for (const c of A.cells) { g.fillStyle = 'rgba(206,110,58,.6)'; g.beginPath(); g.arc(c.x, c.z, c.r, 0, 7); g.fill(); } if (F) { g.rotate(Math.atan2(F.cz, F.cx)); const l = g.createLinearGradient(F.head - F.w, 0, F.head, 0), a = .3 + .4 * F.peak; l.addColorStop(0, 'rgba(214,120,62,0)'); l.addColorStop(.3, `rgba(214,120,62,${a * .8})`); l.addColorStop(1, `rgba(238,160,96,${a})`); g.fillStyle = l; g.fillRect(F.head - F.w, -N * 2, F.w, N * 4); g.fillStyle = '#ffd9b0'; g.fillRect(F.head - .7, -N * 2, .7, N * 4); } g.restore(); }
      const q = this.app.R.corners; if (q) { g.strokeStyle = '#fff'; g.lineWidth = .8; g.beginPath(); q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.stroke(); }
      const p = this.mmPing; if (p) { p.t += .1; if (p.t > 4) this.mmPing = null; g.strokeStyle = '#ff3b1f'; g.lineWidth = 1.4; g.beginPath(); g.arc(p.x, p.z, 3 + (p.t * 8) % 8, 0, 7); g.stroke(); }
    }
    mapPos(e) { const r = $('map').getBoundingClientRect(), N = this.G.N, x = ((e.clientX - r.left) / r.width - .5) * N * Math.SQRT2, y = ((e.clientY - r.top) / r.height - .5) * N * Math.SQRT2; return { x: M.clamp((x + y) * Math.SQRT1_2 + N / 2, 1, N - 1), z: M.clamp((y - x) * Math.SQRT1_2 + N / 2, 1, N - 1) }; }

    /* ---------- mouse, touch and keyboard ---------- */
    bind() {
      const w = $('world'), A = this.app, on = (t, f) => w.addEventListener(t, f), play = () => A.playing && !this.open;
      addEventListener('contextmenu', e => { if (!e.target.closest('.sheet,input')) e.preventDefault(); }); addEventListener('pointerdown', () => M.Audio.start(), true);
      on('pointerdown', e => {
        if (!play()) return; if (document.activeElement) document.activeElement.blur(); this.mouse = { x: e.clientX, y: e.clientY, in: true }; try { w.setPointerCapture(e.pointerId); } catch (x) { }
        if (e.pointerType === 'touch') { this.touch.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, far: false }); if (this.ghost) this.ghostAt(); return; }
        if (e.button === 1) { this.pan = { x: e.clientX, y: e.clientY }; e.preventDefault(); return; }
        if (e.button === 2) { if (this.mode) { this.cancel(); this.sig = ''; } else this.order(e.clientX, e.clientY, e.shiftKey); return; }
        if (this.mode === 'place') { this.ghostAt(); if (LINE[this.ghost.type]) { const q = this.ghost.list[0]; this.wall0 = [q.tx, q.tz]; } else this.doPlace(e.shiftKey); return; }
        if (this.mode) { this.act(e.clientX, e.clientY, e.shiftKey); return; } this.drag0 = { x: e.clientX, y: e.clientY };
      });
      on('pointermove', e => {
        const px = this.mouse.x, py = this.mouse.y; this.mouse = { x: e.clientX, y: e.clientY, in: true, touch: e.pointerType === 'touch' }; if (!play()) return;
        if (e.pointerType === 'touch') { const t = this.touch.get(e.pointerId); if (!t) return; if (this.touch.size === 2) { const o = [...this.touch.entries()].find(([k]) => k !== e.pointerId)[1], a = Math.hypot(t.x - o.x, t.y - o.y), b = Math.hypot(e.clientX - o.x, e.clientY - o.y); if (a > 10) A.zoom(a / b); t.far = o.far = true; } else if (this.ghost) this.ghostAt(); else { if (Math.hypot(e.clientX - t.x0, e.clientY - t.y0) > 9) t.far = true; if (t.far) A.pan(t.x - e.clientX, t.y - e.clientY); } t.x = e.clientX; t.y = e.clientY; return; }
        if (this.pan) { A.pan(px - e.clientX, py - e.clientY); return; } if (this.drag0 && (this.drag || Math.hypot(e.clientX - this.drag0.x, e.clientY - this.drag0.y) > 6)) this.drag = { x0: this.drag0.x, y0: this.drag0.y, x1: e.clientX, y1: e.clientY };
      });
      const up = e => {
        if (e.pointerType === 'touch') { const t = this.touch.get(e.pointerId); this.touch.delete(e.pointerId); if (!t || !play()) return; if (this.ghost) { this.ghostAt(); this.doPlace(false); return; } if (t.far) return; if (this.mode) { this.act(e.clientX, e.clientY); return; } const h = A.R.pick(e.clientX, e.clientY); if (this.units().length && !(h && h.kind === 'u' && this.own(h)) && !(h && h.kind === 'b' && this.own(h) && h.done && h.hp >= h.max && !B[h.type].flat)) this.order(e.clientX, e.clientY); else this.click(e, h); return; }
        if (e.button === 1) { this.pan = null; return; } if (e.button !== 0) return; if (this.wall0 && this.ghost) { this.ghostAt(); this.doPlace(e.shiftKey); return; } if (!this.drag0) return; const d = this.drag; this.drag = this.drag0 = null; if (!play()) return;
        if (d) { const l = A.R.unitsIn(Math.min(d.x0, d.x1), Math.min(d.y0, d.y1), Math.max(d.x0, d.x1), Math.max(d.y0, d.y1)).filter(u => this.own(u)), mil = l.filter(u => U[u.type].role !== 'worker'), wk = l.filter(u => U[u.type].role === 'worker'); this.pickSel(wk.length > mil.length ? wk : mil, e.shiftKey); } else this.click(e, A.R.pick(e.clientX, e.clientY));
      };
      on('pointerup', up); on('pointercancel', e => { this.touch.delete(e.pointerId); this.drag = this.drag0 = this.pan = null; }); w.addEventListener('wheel', e => { e.preventDefault(); if (A.playing) A.zoom(Math.exp(e.deltaY * .0011)); }, { passive: false });
      document.addEventListener('mouseleave', () => { this.mouse.in = false; }); document.addEventListener('mousemove', e => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.in = true; this.mouse.over = e.target === w; });
      const mp = $('map'); let md = false; mp.addEventListener('pointerdown', e => { if (!A.playing) return; const p = this.mapPos(e); if (e.button === 2) { if (this.units().length) this.order(0, 0, e.shiftKey, p); return; } if (this.mode && this.mode !== 'place') { this.act(0, 0, e.shiftKey, p); return; } md = true; mp.setPointerCapture(e.pointerId); A.look(p.x, p.z, true); }); mp.addEventListener('pointermove', e => { if (md) { const p = this.mapPos(e); A.look(p.x, p.z, true); } }); mp.addEventListener('pointerup', () => { md = false; });
      addEventListener('blur', () => { this.keys = {}; this.mouse.in = false; }); addEventListener('keyup', e => { this.keys[e.key] = false; });
      addEventListener('keydown', e => {
        if (this.open) { if (e.key === 'Escape') { if (A.playing || $('m-acts').children.length === 1) this.close(); } else if (e.key === 'Tab') { const f = [...document.querySelectorAll('.sheet button,.sheet input')], i = f.indexOf(document.activeElement); e.preventDefault(); f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus(); } return; }
        if (!A.playing || e.target.matches('input,select')) return; const k = e.key; if (k.startsWith('Arrow')) { this.keys[k] = true; e.preventDefault(); return; }
        if (k === 'F1') { e.preventDefault(); this.help(); return; } if (k === 'Escape') { if (this.mode) { this.cancel(); this.sig = ''; } else if (this.sel.length) this.pickSel([]); else this.menu(); return; }
        const dg = /^Digit([1-9])$/.exec(e.code); if (dg) { const n = dg[1]; if (e.shiftKey || e.ctrlKey) { e.preventDefault(); this.groups[n] = this.sel.filter(x => this.own(x)).map(x => x.id); this.note(`Group ${n} saved`); } else { const l = (this.groups[n] || []).map(i => this.G.ent(i)).filter(Boolean); if (l.length) { const again = this.lastG === n && performance.now() - this.lastGt < 400; this.pickSel(l); if (again) A.look(l[0].x, l[0].z); this.lastG = n; this.lastGt = performance.now(); } } return; }
        if (e.ctrlKey || e.metaKey || e.altKey) return; const K = k.length === 1 ? k.toUpperCase() : k;
        const c = (this.cmds || []).find(c => c.key === K); if (c) { e.preventDefault(); if (!e.repeat) this.fire(c, e); return; }
        if (k === '.') this.idle(); else if (k === ',') this.army(); else if (K === 'H') { const b = this.G.blds.find(b => this.own(b) && b.type === 'hq'); if (b) { this.pickSel([b]); A.look(b.x, b.z); } } else if (k === ' ') { e.preventDefault(); if (this.lastEvent) A.look(this.lastEvent.x, this.lastEvent.z); } else if (K === 'P') this.pause(); else if (k === '+' || k === '=') this.speed(); else if (K === 'M') { this.set.vol = this.set.vol ? 0 : .6; M.Audio.volume(this.set.vol); this.keep(); this.note(this.set.vol ? 'Sound on' : 'Sound off'); }
      });
    }
    click(e, h) {
      const now = performance.now(), dbl = h && this.lc && this.lc.id === h.id && now - this.lct < 380; this.lc = h; this.lct = now;
      if (dbl && this.own(h)) { const R = this.app.R, l = h.kind === 'u' ? R.unitsIn(0, 0, R.w, R.h).filter(u => this.own(u) && u.type === h.type) : this.G.blds.filter(b => this.own(b) && b.type === h.type && b.done); this.pickSel(l); return; } this.pickSel(h ? [h] : [], e.shiftKey && h && this.own(h));
    }
    /** Per-frame input that depends on held keys and pointer position. */
    held(dt) {
      const A = this.app, v = A.R.view, s = v.d * .95 * dt, m = this.mouse, k = this.keys; let x = (k.ArrowRight ? 1 : 0) - (k.ArrowLeft ? 1 : 0), y = (k.ArrowDown ? 1 : 0) - (k.ArrowUp ? 1 : 0);
      if (this.set.edge && m.in && !m.touch && !this.pan && !this.open && document.hasFocus()) { const e = 5; if (m.x <= e) x -= 1; if (m.x >= innerWidth - e) x += 1; if (m.y <= e) y -= 1; if (m.y >= innerHeight - e) y += 1; } if (x || y) A.move(x * s, y * s);
      if (this.ghost) this.ghostAt(); if ((this.hf = (this.hf | 0) + 1) % 4 === 0) this.hover = !this.mode && !this.drag && m.in && m.over && !m.touch ? A.R.pick(m.x, m.y) : null;
    }
  };
  const txt = (e, v) => { v = String(v); if (e.textContent !== v) e.textContent = v; };
  const load = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } }, save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  M.store = { load, save };
})(globalThis.MARS = globalThis.MARS || {});
