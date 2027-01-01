/* Unit voices: spoken by the browser's own speech engine, with subtitles. No audio files and nothing sent anywhere:
   only voices installed on this computer are used. */
(function (M) {
  'use strict';
  /* pitch and rate shape the same voice into different characters. An array inside a line is a conversation:
     each part is spoken in turn, and two-headed units swap between two pitches. */
  const L = {
    colonist: { pitch: 1.1, rate: 1.1, select: ['Still breathing. Still billing.'], move: ["Walking. It's deductible."], attack: ["I'm not paid for this!"], annoyed: ['Every click is a billable hour.'] },
    trooper: { pitch: .75, rate: 1.05, select: ['Lance is hot.'], move: ['Boots on red.'], attack: ['Crack it open!'], annoyed: ['Poke me again and I poke back.'] },
    marine: { pitch: .9, rate: 1.1, select: ['Visor down. Talk to me.'], move: ['Moving, low and slow.'], attack: ['Burn them down!'], annoyed: ['You are fogging up my visor.'] },
    tank: { pitch: .5, rate: .95, select: ['Forty tons of bad news.'], move: ['Mars moves for us.'], attack: ['Knock, knock.'], annoyed: ['The paint is still wet. Hands off.'] },
    motherlode: { pitch: .35, rate: .85, select: ['All assets are expendable.'], move: ['Relocating headquarters.'], attack: ['Foreclosing.'], annoyed: ['Your account has been flagged.'] },
    twinmaw: { pitch: .3, pitch2: .7, rate: 1, select: [['We hunger.', 'We both hunger.']], move: [['He leads.', 'I lead.']], attack: [['Mine!', 'Ours!']], annoyed: [['Stop poking him.', 'It was poking you.']] },
    spitter: { pitch: .6, rate: .8, select: ['It drips. It waits.'], move: ['Through the soft sand…'], attack: ['Dissolve. Become soil.'], annoyed: ['Touch again. Lose the finger.'] },
    canopy: { pitch: .45, rate: .75, select: ['I remember the oceans.'], move: ['Roots, walk with me.'], attack: ['Bloom over their bones.'], annoyed: ['I have waited out ages. I can wait out you.'] },
    needler: { pitch: 1.4, rate: 1.15, select: ['One round. One correction.'], move: ['Recalculating you.'], attack: ['Error found. Removing.'], annoyed: ['Input rejected. Input rejected.'] },
    ninth: { pitch: .8, rate: .85, select: ['Eight agree. I decide.'], move: ['Motion carried.'], attack: ['The vote was unanimous.'], annoyed: ['Repeated petitions are noted, and denied.'] }
  };
  const GAP = 2.5, last = {}; let voice, clicks = { n: 0, t: 0, type: '' }, busy = 0, hide = 0;
  const synth = () => window.speechSynthesis, now = () => performance.now() / 1000;
  const pickVoice = () => { const s = synth(); if (!s) return null; const v = s.getVoices().filter(v => v.localService && /^en/i.test(v.lang)); return v.find(v => /david|mark|daniel|george/i.test(v.name)) || v[0] || null; };

  M.Voice = {
    lines: L, spoken: true, subtitles: true, vol: .6,
    /** kind: select | move | attack. Keeps quiet when someone is talking or the unit just spoke. */
    say(type, kind) {
      const d = L[type], t = now(); if (!d) return false;
      if (kind === 'select') { clicks = clicks.type === type && t - clicks.t < 1 ? { n: clicks.n + 1, t, type } : { n: 1, t, type }; if (clicks.n >= 5) { kind = 'annoyed'; clicks.n = 0; last[type] = -99; busy = 0; if (synth()) synth().cancel(); } }
      if (kind === 'attack' && Math.random() > 1 / 3) return false;
      if (t < busy || t - (last[type] === undefined ? -99 : last[type]) < GAP) return false; last[type] = t;
      const set = d[kind], line = set[(Math.random() * set.length) | 0], parts = [].concat(line), len = parts.join(' ').length; busy = t + .5 + len * .055 / d.rate; this.show(M.UNITS[type].name, parts.join(' '), 1.4 + len * .06);
      if (this.spoken && this.vol > 0 && synth()) { voice = voice || pickVoice(); if (voice) parts.forEach((p, i) => { const u = new SpeechSynthesisUtterance(p); u.voice = voice; u.lang = voice.lang; u.pitch = i && d.pitch2 ? d.pitch2 : d.pitch; u.rate = d.rate; u.volume = Math.min(1, this.vol * 1.2); synth().speak(u); }); }
      return true;
    },
    show(who, text, secs) {
      const e = document.getElementById('say'); if (!e || !this.subtitles) return; e.innerHTML = '<b></b><span></span>'; e.firstChild.textContent = who; e.lastChild.textContent = text; e.hidden = false; clearTimeout(hide); hide = setTimeout(() => { e.hidden = true; }, secs * 1000);
    },
    quiet() { const s = synth(); if (s) s.cancel(); const e = document.getElementById('say'); if (e) e.hidden = true; busy = 0; }
  };
})(globalThis.MARS = globalThis.MARS || {});
