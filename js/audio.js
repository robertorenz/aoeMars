/* All sound is synthesised, so there are no audio files. */
(function (M) {
  'use strict';
  let ac = null, out = null, amb = null, noiseBuf = null, last = {}, vol = .6, wind = .05;
  const A = M.Audio = {
    start() {
      if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => { }); return; }
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      try { ac = new C(); } catch (e) { return; }
      const comp = ac.createDynamicsCompressor(); out = ac.createGain(); out.gain.value = vol; out.connect(comp); comp.connect(ac.destination); amb = ac.createGain(); amb.connect(out); // wind and music, turned down under big explosions
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // thin Martian wind
      const n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = A.wind = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(); n.buffer = noiseBuf; n.loop = true; f.type = 'bandpass'; f.frequency.value = 330; f.Q.value = .8; l.frequency.value = .07; lg.gain.value = 150; l.connect(lg); lg.connect(f.frequency); g.gain.value = wind; n.connect(f); f.connect(g); g.connect(amb); n.start(); l.start();
      A.pad();
    },
    volume(v) { vol = v; if (out) out.gain.value = v; },
    /** Wind level from the dust around the camera, 0..1. */
    storm(k) { wind = .05 + .2 * k; if (A.wind) A.wind.gain.setTargetAtTime(wind, ac.currentTime, .8); },
    /** Drop wind and music by 6 dB for 400 ms. */
    duck() { const g = amb.gain, t = ac.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(.5, t, .015); g.setTargetAtTime(1, t + .4, .15); },
    /** Slow open chords, far apart. */
    pad() { if (ac && ac.state === 'running' && vol > 0) { const r = [110, 98, 130.8, 87.3][(Math.random() * 4) | 0]; [1, 1.5, 2, 3].forEach((k, i) => tone('sine', r * k, r * k * 1.002, 7, .018 / (i + 1), { a: 2.5, dly: i * .6, amb: true })); } setTimeout(A.pad, 11000 + Math.random() * 9000); },
    /** dist: tiles from the camera. Thin air swallows treble, so far sounds are dull. */
    play(name, v = 1, pan = 0, dist = 0) {
      if (!ac || vol <= 0 || v < .04) return; const t = ac.currentTime, gap = GAP[name] || .05; if (t - (last[name] || 0) < gap) return; last[name] = t; const o = { v, pan, lp: dist > 2 ? Math.max(260, 6000 * Math.exp(-dist / 12)) : 0 }; if (v > .45 && DUCK.has(name)) A.duck(); if (S[name]) S[name](v, o);
    }
  };
  const DUCK = new Set(['boom', 'bomb', 'driver', 'reactor']);
  const GAP = { rail: .07, arc: .06, orb: .1, hiss: .3, crack: .08, laser: .06, chop: .09, melee: .07, boom: .09, dig: .1, alarm: 4, build: .12 };
  const S = {
    laser: (v, o) => tone('sawtooth', 1500 + Math.random() * 300, 300, .13, .055 * v, o), acid: (v, o) => { tone('sine', 420, 140, .2, .08 * v, o); noise(1800, 500, .16, .04 * v, o); },
    shell: (v, o) => { noise(700, 120, .25, .2 * v, o); tone('square', 130, 45, .16, .08 * v, o); }, bomb: (v, o) => { noise(420, 90, .4, .26 * v, o); tone('sine', 110, 38, .3, .2 * v, o); },
    boom: (v, o) => { noise(900, 60, .75, .34 * v, o); tone('sine', 95, 28, .6, .3 * v, o); }, melee: (v, o) => { noise(2400, 700, .08, .09 * v, o); tone('triangle', 210, 90, .1, .07 * v, o); },
    rail: (v, o) => { noise(5200, 900, .09, .1 * v, o); tone('square', 2100, 180, .09, .05 * v, o); }, arc: (v, o) => { tone('sawtooth', 240, 190, .12, .05 * v, { ...o, f: 2600 }); tone('square', 1900 + Math.random() * 500, 900, .07, .025 * v, o); },
    orb: (v, o) => { tone('sine', 180, 560, .35, .12 * v, o); tone('sine', 90, 60, .3, .12 * v, o); }, crack: (v, o) => { noise(6500, 1800, .12, .1 * v, o); [1760, 2340, 3100].forEach((f, i) => tone('triangle', f, f * .7, .2, .04 * v, { ...o, dly: i * .025 })); },
    hiss: (v, o) => { noise(7000, 2600, 2.6, .12 * v, o); }, hum: () => { tone('sawtooth', 118, 30, 1.5, .1, { f: 480 }); tone('sine', 236, 60, 1.3, .06); }, power: () => { tone('sawtooth', 40, 118, .8, .07, { f: 480 }); tone('triangle', 660, 880, .2, .05, { dly: .7 }); },
    charge: (v, o) => { tone('sawtooth', 60, 620, 2.5, .09 * v, { ...o, f: 1500, a: 1.8 }); tone('sine', 120, 1240, 2.5, .05 * v, { ...o, a: 2 }); }, driver: (v, o) => { noise(3000, 50, 1.6, .5 * v, o); tone('sine', 120, 22, 1.3, .45 * v, o); tone('square', 320, 40, .35, .14 * v, o); },
    reactor: (v, o) => { noise(1400, 40, 2.2, .5 * v, o); tone('sine', 80, 20, 1.9, .45 * v, o); }, redwind: (v, o) => { noise(900, 300, 3, .25 * v, o); tone('sawtooth', 70, 110, 1.6, .1 * v, { ...o, f: 500, a: .5 }); tone('sawtooth', 93, 140, 1.7, .08 * v, { ...o, f: 560, a: .6 }); },
    fork: (v, o) => [880, 740, 622, 523, 440].forEach((f, i) => tone('triangle', f, f * 1.5, .3, .07 * v, { ...o, dly: i * .06 })), merge: (v, o) => [440, 523, 622, 740, 880].forEach((f, i) => tone('triangle', f, f, .5, .07 * v, { ...o, dly: i * .06 })),
    roar: (v, o) => { tone('sawtooth', 105, 52, .5, .09 * v, { ...o, f: 520 }); tone('sawtooth', 141, 66, .55, .07 * v, { ...o, f: 620, dly: .05 }); }, die: (v, o) => tone('triangle', 330, 80, .35, .08 * v, o),
    chop: (v, o) => { noise(1300, 500, .06, .07 * v, o); tone('triangle', 240, 150, .06, .05 * v, o); }, dig: (v, o) => { noise(3200, 1500, .05, .045 * v, o); tone('triangle', 900 + Math.random() * 200, 620, .07, .035 * v, o); }, build: (v, o) => tone('square', 520, 480, .04, .025 * v, o),
    click: () => tone('triangle', 720, 560, .05, .06), select: () => { tone('triangle', 520, 640, .07, .06); }, order: () => { tone('triangle', 420, 420, .05, .06); tone('triangle', 630, 630, .07, .05, { dly: .06 }); }, no: () => { tone('square', 170, 140, .13, .05); }, place: () => { noise(500, 160, .16, .16); tone('sine', 140, 70, .16, .12); },
    done: () => [523, 784].forEach((f, i) => tone('triangle', f, f, .22, .07, { dly: i * .09 })), ready: () => tone('triangle', 660, 880, .12, .05), age: () => [262, 330, 392, 523, 659].forEach((f, i) => { tone('triangle', f, f, .9, .08, { dly: i * .13 }); tone('sine', f / 2, f / 2, 1.1, .06, { dly: i * .13 }); }),
    alarm: () => [0, .22, .44].forEach(d => tone('square', 740, 560, .16, .05, { dly: d })), win: () => [392, 523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 1.2, .1, { dly: i * .17 })), lose: () => [392, 330, 262, 196].forEach((f, i) => tone('triangle', f, f * .98, 1.3, .1, { dly: i * .28 }))
  };
  function route(g, o) {
    let n = g; if (o && o.lp) { const q = ac.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = o.lp; n.connect(q); n = q; }
    if (o && o.pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = M.clamp(o.pan, -.8, .8); n.connect(p); n = p; } n.connect(o && o.amb ? amb : out);
  }
  function tone(type, f0, f1, d, v, o = {}) { if (!ac) return; const t = ac.currentTime + (o.dly || 0), s = ac.createOscillator(), g = ac.createGain(); s.type = type; s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + (o.a || .006)); g.gain.exponentialRampToValueAtTime(.0001, t + d); if (o.f) { const q = ac.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = o.f; s.connect(q); q.connect(g); } else s.connect(g); route(g, o); s.start(t); s.stop(t + d + .05); }
  function noise(f0, f1, d, v, o) { const t = ac.currentTime, s = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; q.type = 'lowpass'; q.frequency.setValueAtTime(f0, t); q.frequency.exponentialRampToValueAtTime(f1, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(q); q.connect(g); route(g, o); s.start(t, Math.random()); s.stop(t + d + .05); }
})(globalThis.MARS = globalThis.MARS || {});
