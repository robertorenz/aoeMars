/* All sound is synthesised, so there are no audio files. */
(function (M) {
  'use strict';
  let ac = null, out = null, noiseBuf = null, last = {}, vol = .6;
  const A = M.Audio = {
    start() {
      if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => { }); return; }
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      try { ac = new C(); } catch (e) { return; }
      const comp = ac.createDynamicsCompressor(); out = ac.createGain(); out.gain.value = vol; out.connect(comp); comp.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // thin Martian wind
      const n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = A.wind = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(); n.buffer = noiseBuf; n.loop = true; f.type = 'bandpass'; f.frequency.value = 330; f.Q.value = .8; l.frequency.value = .07; lg.gain.value = 150; l.connect(lg); lg.connect(f.frequency); g.gain.value = .05; n.connect(f); f.connect(g); g.connect(out); n.start(); l.start();
      A.pad();
    },
    volume(v) { vol = v; if (out) out.gain.value = v; },
    storm(on) { if (A.wind) A.wind.gain.linearRampToValueAtTime(on ? .22 : .05, ac.currentTime + 3); },
    /** Slow open chords, far apart. */
    pad() { if (ac && ac.state === 'running' && vol > 0) { const r = [110, 98, 130.8, 87.3][(Math.random() * 4) | 0]; [1, 1.5, 2, 3].forEach((k, i) => tone('sine', r * k, r * k * 1.002, 7, .018 / (i + 1), { a: 2.5, dly: i * .6 })); } setTimeout(A.pad, 11000 + Math.random() * 9000); },
    play(name, v = 1, pan = 0) {
      if (!ac || vol <= 0 || v < .04) return; const t = ac.currentTime, gap = GAP[name] || .05; if (t - (last[name] || 0) < gap) return; last[name] = t; const o = { v, pan }; if (S[name]) S[name](v, o);
    }
  };
  const GAP = { laser: .06, chop: .09, melee: .07, boom: .09, dig: .1, alarm: 4, build: .12 };
  const S = {
    laser: (v, o) => tone('sawtooth', 1500 + Math.random() * 300, 300, .13, .055 * v, o), acid: (v, o) => { tone('sine', 420, 140, .2, .08 * v, o); noise(1800, 500, .16, .04 * v, o); },
    shell: (v, o) => { noise(700, 120, .25, .2 * v, o); tone('square', 130, 45, .16, .08 * v, o); }, bomb: (v, o) => { noise(420, 90, .4, .26 * v, o); tone('sine', 110, 38, .3, .2 * v, o); },
    boom: (v, o) => { noise(900, 60, .75, .34 * v, o); tone('sine', 95, 28, .6, .3 * v, o); }, melee: (v, o) => { noise(2400, 700, .08, .09 * v, o); tone('triangle', 210, 90, .1, .07 * v, o); },
    roar: (v, o) => { tone('sawtooth', 105, 52, .5, .09 * v, { ...o, f: 520 }); tone('sawtooth', 141, 66, .55, .07 * v, { ...o, f: 620, dly: .05 }); }, die: (v, o) => tone('triangle', 330, 80, .35, .08 * v, o),
    chop: (v, o) => { noise(1300, 500, .06, .07 * v, o); tone('triangle', 240, 150, .06, .05 * v, o); }, dig: (v, o) => { noise(3200, 1500, .05, .045 * v, o); tone('triangle', 900 + Math.random() * 200, 620, .07, .035 * v, o); }, build: (v, o) => tone('square', 520, 480, .04, .025 * v, o),
    click: () => tone('triangle', 720, 560, .05, .06), select: () => { tone('triangle', 520, 640, .07, .06); }, order: () => { tone('triangle', 420, 420, .05, .06); tone('triangle', 630, 630, .07, .05, { dly: .06 }); }, no: () => { tone('square', 170, 140, .13, .05); }, place: () => { noise(500, 160, .16, .16); tone('sine', 140, 70, .16, .12); },
    done: () => [523, 784].forEach((f, i) => tone('triangle', f, f, .22, .07, { dly: i * .09 })), ready: () => tone('triangle', 660, 880, .12, .05), age: () => [262, 330, 392, 523, 659].forEach((f, i) => { tone('triangle', f, f, .9, .08, { dly: i * .13 }); tone('sine', f / 2, f / 2, 1.1, .06, { dly: i * .13 }); }),
    alarm: () => [0, .22, .44].forEach(d => tone('square', 740, 560, .16, .05, { dly: d })), win: () => [392, 523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 1.2, .1, { dly: i * .17 })), lose: () => [392, 330, 262, 196].forEach((f, i) => tone('triangle', f, f * .98, 1.3, .1, { dly: i * .28 }))
  };
  function route(g, o) { if (o && o.pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = M.clamp(o.pan, -.8, .8); g.connect(p); p.connect(out); } else g.connect(out); }
  function tone(type, f0, f1, d, v, o = {}) { if (!ac) return; const t = ac.currentTime + (o.dly || 0), s = ac.createOscillator(), g = ac.createGain(); s.type = type; s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + (o.a || .006)); g.gain.exponentialRampToValueAtTime(.0001, t + d); if (o.f) { const q = ac.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = o.f; s.connect(q); q.connect(g); } else s.connect(g); route(g, o); s.start(t); s.stop(t + d + .05); }
  function noise(f0, f1, d, v, o) { const t = ac.currentTime, s = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; q.type = 'lowpass'; q.frequency.setValueAtTime(f0, t); q.frequency.exponentialRampToValueAtTime(f1, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(q); q.connect(g); route(g, o); s.start(t, Math.random()); s.stop(t + d + .05); }
})(globalThis.MARS = globalThis.MARS || {});
