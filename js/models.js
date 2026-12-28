/* Every model in the game, built from simple shapes at load time.
   A model is a list of parts; each part has geometry, a pivot, and a name the animations use.
   Units face +z. One tile is one world unit.
   Vertex data: position, normal, color, aux = (team colour mask, glow, sway). */
(function (M) {
  'use strict';
  const T = THREE, PI = Math.PI, m4 = new T.Matrix4(), q4 = new T.Quaternion(), eu = new T.Euler(), v1 = new T.Vector3(), v2 = new T.Vector3(), col = new T.Color(), nm = new T.Matrix3();

  /* ---------- kit: collects shapes into one mesh ---------- */
  class Kit {
    constructor() { this.p = []; this.n = []; this.c = []; this.a = []; this.base = null; }
    /** o: x,y,z position | rx,ry,rz turn | sx,sy,sz or s scale | team, glow, sway | smooth keeps soft shading | c2 colour at the top */
    add(g, color, o = {}) {
      if (g.index) g = g.toNonIndexed(); if (!o.smooth) g.computeVertexNormals();
      eu.set(o.rx || 0, o.ry || 0, o.rz || 0); q4.setFromEuler(eu); const s = o.s || 1;
      m4.compose(v1.set(o.x || 0, o.y || 0, o.z || 0), q4, v2.set((o.sx || 1) * s, (o.sy || 1) * s, (o.sz || 1) * s));
      if (this.base) m4.premultiply(this.base);
      nm.getNormalMatrix(m4); const P = g.attributes.position, N = g.attributes.normal; let lo = 1e9, hi = -1e9;
      if (o.c2 !== undefined) for (let i = 0; i < P.count; i++) { const y = P.getY(i); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      const a = new T.Color(color), b = o.c2 !== undefined ? new T.Color(o.c2) : a;
      for (let i = 0; i < P.count; i++) {
        const k = b === a ? 0 : (P.getY(i) - lo) / (hi - lo || 1); col.copy(a).lerp(b, k);
        v1.fromBufferAttribute(P, i).applyMatrix4(m4); v2.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
        this.p.push(v1.x, v1.y, v1.z); this.n.push(v2.x, v2.y, v2.z); this.c.push(col.r, col.g, col.b); this.a.push(o.team ? 1 : 0, o.glow || 0, o.sway || 0);
      }
      return this;
    }
    /** Run fn with everything placed relative to a transform. */
    at(o, fn) { const old = this.base, m = new T.Matrix4().compose(new T.Vector3(o.x || 0, o.y || 0, o.z || 0), new T.Quaternion().setFromEuler(new T.Euler(o.rx || 0, o.ry || 0, o.rz || 0)), new T.Vector3(o.s || 1, o.s || 1, o.s || 1)); this.base = old ? old.clone().multiply(m) : m; fn(this); this.base = old; return this; }
    box(w, h, d, c, o) { return this.add(new T.BoxGeometry(w, h, d), c, o); }
    /** Box with bevelled edges. */
    rb(w, h, d, c, o = {}) {
      const b = Math.min(o.b || .04, w / 2.2, h / 2.2, d / 2.2), s = new T.Shape(), x = w / 2 - b, y = h / 2 - b;
      s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
      const g = new T.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, steps: 1 }); g.translate(0, 0, -(d - 2 * b) / 2); return this.add(g, c, o);
    }
    cyl(r1, r2, h, seg, c, o) { return this.add(new T.CylinderGeometry(r1, r2, h, seg), c, o); }
    cone(r, h, seg, c, o) { return this.add(new T.ConeGeometry(r, h, seg), c, o); }
    sph(r, c, o = {}) { return this.add(new T.SphereGeometry(r, o.w || 12, o.h || 8), c, { smooth: true, ...o }); }
    dome(r, c, o = {}) { return this.add(new T.SphereGeometry(r, o.w || 14, o.h || 6, 0, PI * 2, 0, PI / 2), c, { smooth: true, ...o }); }
    ico(r, d, c, o) { return this.add(new T.IcosahedronGeometry(r, d), c, o); }
    oct(r, c, o) { return this.add(new T.OctahedronGeometry(r, 0), c, o); }
    tor(r, t, c, o = {}) { return this.add(new T.TorusGeometry(r, t, o.w || 6, o.h || 20, o.arc || PI * 2), c, { smooth: true, ...o }); }
    cap(r, l, c, o) { return this.add(new T.CapsuleGeometry(r, l, 3, 8), c, { smooth: true, ...o }); }
    lathe(pts, seg, c, o) { return this.add(new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), seg), c, o); }
    /** Tapered tube through points: tusks, necks, legs, branches. */
    tube(pts, r0, r1, c, o = {}) {
      const cv = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p))), n = o.n || 6, k = o.k || 6, P = [], I = [], up = new T.Vector3(.13, .2, .97).normalize(), a = new T.Vector3(), b = new T.Vector3();
      for (let i = 0; i <= n; i++) { const t = i / n, c0 = cv.getPoint(t), tg = cv.getTangent(t), r = r0 + (r1 - r0) * t; a.crossVectors(tg, up).normalize(); b.crossVectors(a, tg).normalize(); for (let j = 0; j < k; j++) { const w = j / k * PI * 2, x = Math.cos(w) * r, y = Math.sin(w) * r; P.push(c0.x + a.x * x + b.x * y, c0.y + a.y * x + b.y * y, c0.z + a.z * x + b.z * y); } }
      for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const q = i * k + j, w = i * k + (j + 1) % k; I.push(q, q + k, w, w, q + k, w + k); }
      const e0 = P.length / 3; const e1 = cv.getPoint(1); P.push(e1.x, e1.y, e1.z); for (let j = 0; j < k; j++) I.push(n * k + j, e0, n * k + (j + 1) % k);
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return this.add(g, c, { smooth: o.smooth !== false, ...o });
    }
    ring(n, fn) { for (let i = 0; i < n; i++) fn(i / n * PI * 2, i, this); return this; }
    done() { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3)); g.setAttribute('aux', new T.Float32BufferAttribute(this.a, 3)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; }
  }
  const kit = fn => { const k = new Kit(); fn(k); return k.done(); };
  const part = (n, fn, p = [0, 0, 0]) => ({ n, g: typeof fn === 'function' ? kit(fn) : fn, p });

  /* ---------- palette ---------- */
  const C = { suit: 0xece9e1, grey: 0xa7aeb0, steel: 0x7c878b, dark: 0x2c3236, black: 0x171a1c, orange: 0xea5f1c, visor: 0xffb02e, cyan: 0x6ff0e4, glass: 0xa5dcd6, white: 0xf3f1ea, concrete: 0x8c8783, haz: 0xf2b705, bone: 0xe9dcbc, amber: 0xffa51f, lava: 0xff5a12, acid: 0xc9e436, chitin: 0x5a3a2c, chitin2: 0x3a2a26, flesh: 0xc4573a, tusk: 0xf0e3c4, warm: 0xffd27a };

  /* ================================================== TERRAN UNITS */
  function astronaut(o) {
    const S = o.suit, body = part('body', k => {
      k.rb(.34, .32, .24, S, { y: .53 }).box(.35, .06, .25, C.dark, { y: .385 }).rb(.3, .36, .15, o.pack || C.grey, { y: .57, z: -.19 });
      k.cap(.045, .2, C.white, { x: -.09, y: .57, z: -.29 }).cap(.045, .2, C.white, { x: .09, y: .57, z: -.29 });
      k.rb(.42, .1, .26, 0xffffff, { y: .655, team: 1 }).box(.15, .09, .02, C.dark, { y: .54, z: .125 }).box(.04, .025, .02, C.cyan, { x: -.035, y: .555, z: .135, glow: 1 }).box(.04, .025, .02, C.orange, { x: .035, y: .555, z: .135, glow: 1 });
      k.tor(.12, .025, C.grey, { y: .71, rx: PI / 2, w: 5, h: 12 }).sph(.155, S, { y: .84 }).sph(.135, o.visor || C.visor, { y: .845, z: .05, sy: .78, glow: .3 }).box(.03, .16, .03, 0xffffff, { y: .99, z: -.02, team: 1, sy: .4, sz: 5 });
      if (o.heavy) { k.rb(.2, .16, .26, S, { x: -.25, y: .68 }).rb(.2, .16, .26, S, { x: .25, y: .68 }).rb(.36, .2, .08, C.dark, { y: .54, z: .13 }); }
      k.cyl(.008, .008, .28, 4, C.dark, { x: .12, y: .88, z: -.22 });
    });
    const leg = kit(k => { k.cap(.075, .16, S, { y: -.13 }).box(.11, .07, .06, o.pad || C.grey, { y: -.17, z: .06 }).rb(.13, .1, .22, C.dark, { y: -.31, z: .03 }); });
    const arm = (k) => { k.cap(.055, .16, S, { y: -.12 }).sph(.062, C.dark, { y: -.27, w: 8, h: 6 }); };
    return [body, part('legL', leg, [-.09, .36, 0]), part('legR', leg, [.09, .36, 0]), part('armL', arm, [-.23, .66, 0]), part('armR', k => { arm(k); o.tool(k); }, [.23, .66, 0])];
  }
  const units = {};
  units.colonist = { k: 'biped', parts: astronaut({ suit: C.suit, tool: k => { k.cyl(.02, .02, .42, 6, C.dark, { y: -.36 }).rb(.07, .1, .26, C.orange, { y: -.54 }).cone(.035, .14, 6, C.cyan, { y: -.54, z: .19, rx: PI / 2, glow: 1 }); } }) };
  units.marine = { k: 'rifle', parts: astronaut({ suit: 0x5b676d, pack: C.dark, pad: C.dark, visor: C.cyan, tool: k => { k.rb(.07, .42, .1, C.black, { y: -.4 }).cyl(.022, .022, .3, 6, C.steel, { y: -.72 }).box(.03, .2, .04, C.cyan, { y: -.42, z: .06, glow: 1 }).rb(.05, .12, .14, C.dark, { y: -.26, z: -.08 }); } }) };
  units.trooper = { k: 'lance', parts: astronaut({ suit: 0xd9d2c3, pack: C.dark, pad: C.orange, heavy: true, tool: k => { k.cyl(.025, .025, 1.05, 6, C.dark, { y: -.42 }).cone(.06, .34, 6, C.amber, { y: -1.08, rx: PI, glow: 1 }).tor(.06, .018, C.orange, { y: -.9, rx: PI / 2, w: 4, h: 8 }).cone(.035, .12, 6, C.steel, { y: .14 }); } }) };

  const wheel = (r, w) => kit(k => { k.cyl(r, r, w, 12, C.dark, { rz: PI / 2 }).cyl(r * .55, r * .55, w + .02, 8, C.grey, { rz: PI / 2 }).ring(6, a => k.box(w * 1.02, r * .28, r * .22, C.black, { y: Math.cos(a) * r * .96, z: Math.sin(a) * r * .96, rx: a })); });
  units.rover = {
    k: 'wheels', parts: [part('body', k => {
      k.rb(.46, .13, .96, C.white, { y: .34 }).rb(.34, .1, .5, C.steel, { y: .25 }).box(.48, .05, .3, 0xffffff, { y: .36, z: -.28, team: 1 }).rb(.36, .16, .3, C.dark, { y: .46, z: .02 }).sph(.17, C.visor, { y: .5, z: .05, sy: .85, glow: .25 });
      k.box(.62, .02, .34, 0x21405c, { y: .56, z: -.34, rx: -.18 }).box(.64, .015, .02, C.white, { y: .565, z: -.34, rx: -.18 }).box(.02, .015, .35, C.white, { y: .565, z: -.34, rx: -.18 });
      k.cyl(.018, .018, .36, 5, C.grey, { x: .14, y: .6, z: .3 }).rb(.13, .08, .09, C.white, { x: .14, y: .8, z: .3 }).sph(.03, C.cyan, { x: .14, y: .8, z: .35, glow: 1, w: 6, h: 5 });
      k.tube([[-.1, .4, .42], [-.1, .52, .6], [-.1, .38, .78]], .03, .02, C.steel, { n: 4 }).box(.1, .05, .16, C.orange, { x: -.1, y: .36, z: .8 }).box(.36, .04, .03, C.warm, { y: .33, z: .485, glow: 1 });
      for (const x of [-.27, .27]) k.box(.04, .05, .74, C.steel, { x, y: .24 });
    }), ...[-1, 1].flatMap(x => [-.34, 0, .34].map(z => ({ n: 'wheel', g: null, p: [x * .33, .15, z] })))]
  };
  const w1 = wheel(.15, .13); units.rover.parts.forEach(p => { if (!p.g) p.g = w1; });
  units.tank = {
    k: 'tank', parts: [part('body', k => {
      for (const x of [-.36, .36]) { k.rb(.22, .27, 1.3, C.black, { x, y: .17, b: .1 }); for (let i = -2; i <= 2; i++) k.cyl(.09, .09, .24, 8, C.steel, { x, y: .15, z: i * .24, rz: PI / 2 }); k.rb(.27, .06, 1.24, C.white, { x, y: .33 }); k.box(.275, .065, .5, 0xffffff, { x, y: .332, z: -.1, team: 1 }); }
      k.rb(.56, .22, 1.12, 0xc9c6bd, { y: .32, b: .07 }).rb(.5, .1, .4, C.steel, { y: .44, z: -.36 }).box(.42, .035, .03, C.warm, { y: .36, z: .57, glow: 1 }).cyl(.05, .06, .1, 8, C.dark, { x: -.14, y: .5, z: -.42 }).cyl(.05, .06, .1, 8, C.dark, { x: .14, y: .5, z: -.42 });
    }), part('turret', k => {
      k.cyl(.24, .28, .08, 10, C.dark, { y: .02 }).rb(.5, .2, .56, C.white, { y: .15, b: .07 }).box(.36, .015, .3, 0xffffff, { y: .255, z: -.04, team: 1 }).rb(.3, .14, .16, C.steel, { y: .15, z: .32 });
      for (const x of [-.08, .08]) k.cyl(.035, .04, .62, 8, C.dark, { x, y: .15, z: .66, rx: PI / 2 }).cyl(.05, .05, .1, 8, C.steel, { x, y: .15, z: .94, rx: PI / 2 });
      k.box(.1, .06, .03, C.cyan, { x: .16, y: .2, z: .28, glow: 1 }).cyl(.008, .008, .5, 4, C.dark, { x: -.18, y: .48, z: -.2 });
    }, [0, .47, -.02])]
  };
  const w2 = wheel(.19, .16);
  units.mortar = {
    k: 'mortar', parts: [part('body', k => {
      k.rb(.56, .16, 1.3, C.steel, { y: .34 }).rb(.5, .3, .36, C.white, { y: .52, z: .46, b: .07 }).box(.42, .1, .02, C.visor, { y: .58, z: .645, glow: .5 }).box(.51, .06, .37, 0xffffff, { y: .44, z: .46, team: 1 }).rb(.6, .1, .5, C.dark, { y: .46, z: -.3 });
      for (const x of [-.32, .32]) k.rb(.06, .34, .5, 0xffffff, { x, y: .58, z: -.22, team: 1 }).tube([[x, .36, -.5], [x * 1.4, .3, -.75], [x * 1.4, .02, -.82]], .035, .035, C.grey, { n: 4 }).box(.16, .03, .16, C.dark, { x: x * 1.4, y: .03, z: -.82 });
      for (let i = 0; i < 3; i++) k.cyl(.06, .06, .2, 7, C.orange, { x: -.14 + i * .14, y: .57, z: .15, rx: PI / 2 });
    }), part('tube', k => { k.cyl(.15, .17, 1.0, 10, C.dark, { z: .36, rx: PI / 2 }).cyl(.18, .18, .12, 10, C.haz, { z: .8, rx: PI / 2 }).cyl(.12, .12, .02, 10, C.black, { z: .87, rx: PI / 2 }).cyl(.2, .2, .2, 10, C.steel, { z: -.1, rx: PI / 2 }); }, [0, .62, -.22]),
      ...[-1, 1].flatMap(x => [-.45, 0, .45].map(z => ({ n: 'wheel', g: w2, p: [x * .38, .19, z] })))]
  };
  units.mech = {
    k: 'mech', parts: [part('body', k => {
      k.rb(.44, .22, .34, C.dark, { y: -.02 }).rb(.86, .62, .74, C.white, { y: .42, b: .12 }).rb(.5, .28, .2, C.visor, { y: .5, z: .36, b: .06, glow: .35 }).rb(.88, .12, .5, 0xffffff, { y: .3, z: 0, team: 1 }).rb(.6, .3, .26, C.steel, { y: .4, z: -.44 });
      for (const x of [-.32, .32]) { k.rb(.3, .24, .5, C.steel, { x, y: .86, z: -.06 }).box(.31, .06, .3, 0xffffff, { x, y: .96, z: -.06, team: 1 }); for (let i = 0; i < 4; i++) k.cyl(.045, .045, .04, 7, C.orange, { x: x + (i % 2 - .5) * .13, y: .81 + (i >> 1) * .11, z: .2, rx: PI / 2 }); }
      k.cyl(.05, .07, .22, 7, C.dark, { x: -.16, y: .66, z: -.52, rx: -.5 }).cyl(.05, .07, .22, 7, C.dark, { x: .16, y: .66, z: -.52, rx: -.5 }).cyl(.01, .01, .6, 4, C.dark, { x: .36, y: 1.2, z: -.24 });
    }, [0, 1.2, 0]), ...[-1, 1].map(s => part(s < 0 ? 'armL' : 'armR', k => { k.sph(.17, C.dark, {}).rb(.24, .28, .5, C.white, { x: s * .1, y: -.1, z: .12, b: .06 }).cyl(.085, .1, .62, 9, C.dark, { x: s * .1, y: -.12, z: .62, rx: PI / 2 }).cyl(.11, .11, .1, 9, C.haz, { x: s * .1, y: -.12, z: .9, rx: PI / 2 }).box(.03, .05, .3, C.cyan, { x: s * .225, y: -.1, z: .14, glow: 1 }); }, [s * .54, 1.68, 0])),
    ...[-1, 1].map(s => part(s < 0 ? 'legL' : 'legR', k => { k.sph(.15, C.dark, {}).rb(.22, .5, .28, C.white, { y: -.24, z: .06, rx: -.25, b: .06 }).sph(.12, C.orange, { y: -.5, z: .13 }).rb(.2, .56, .24, C.steel, { y: -.76, z: .04, rx: .22, b: .05 }).rb(.36, .13, .56, C.dark, { y: -1.05, z: .06, b: .05 }).box(.23, .1, .29, 0xffffff, { y: -.2, z: .06, rx: -.25, team: 1 }); }, [s * .3, 1.12, 0]))]
  };

  /* ================================================== THE VORR */
  /** One beast head on its neck. The base of the neck is the origin. */
  function head(k, skin, o = {}) {
    const d = o.dark || C.chitin2, len = o.len || 1;
    k.tube([[0, -.06, -.04], [0, .1 * len, .06 * len], [0, .17 * len, .17 * len]], .105, .085, skin, { n: 4, k: 7 });
    k.at({ y: .19 * len, z: .2 * len }, () => {
      k.sph(.125, skin, { sz: 1.12, w: 10, h: 7 }).rb(.15, .085, .2, skin, { y: -.005, z: .15, b: .03 }).rb(.13, .045, .22, d, { y: -.1, z: .12, rx: .34, b: .015 }).box(.1, .02, .16, C.flesh, { y: -.066, z: .14, rx: .2, glow: .15 });
      for (const x of [-.05, 0, .05]) k.cone(.016, .06, 4, C.tusk, { x, y: -.065, z: .235, rx: PI }); for (const x of [-.045, .045]) k.cone(.014, .055, 4, C.tusk, { x, y: -.095, z: .22, rx: .2 });
      for (const x of [-.075, .075]) k.sph(.032, o.eye || C.amber, { x, y: .045, z: .1, glow: 1, w: 6, h: 5 }).tube([[x, .08, -.02], [x * 1.9, .2, -.08], [x * 1.7, .3 * (o.horn || 1), .02]], .035, .006, o.hornC || C.bone, { n: 4, k: 5 });
      if (o.crest) for (let i = 0; i < 3; i++) k.box(.018, .13 - i * .025, .07, 0xffffff, { y: .13 - i * .035, z: -.02 - i * .075, rx: -.5, team: 1 });
    });
  }
  function brute(skin, dark, o = {}) {
    const leg = kit(k => { k.tube([[0, .04, 0], [0, -.16, .07], [0, -.3, -.02]], .1, .055, skin, { n: 4, k: 7 }).rb(.15, .07, .22, dark, { y: -.33, z: .04 }); for (const x of [-.045, 0, .045]) k.cone(.018, .07, 4, C.tusk, { x, y: -.34, z: .17, rx: PI / 2 }); });
    const arm = s => k => { k.sph(.095, skin, { w: 8, h: 6 }).tube([[0, 0, 0], [s * .08, -.18, .02], [s * .03, -.36, .1]], .08, .06, skin, { n: 4, k: 7 }); for (const x of [-.045, 0, .045]) k.tube([[s * .03 + x, -.36, .1], [s * .03 + x, -.44, .15], [s * .03 + x, -.47, .24]], .022, .004, C.tusk, { n: 3, k: 4 }); };
    return [part('body', k => {
      k.sph(.27, skin, { y: .62, sx: 1.05, sy: 1.1, sz: .85 }).sph(.2, o.belly || C.bone, { y: .55, z: .08, sx: .9, sy: 1.1, sz: .8 }).sph(.19, dark, { y: .4, sy: .8 });
      for (let i = 0; i < 4; i++) k.cone(.05 - i * .004, .24 - i * .03, 4, o.wild ? C.bone : 0xffffff, { y: .84 - i * .13, z: -.2 - (i === 1 || i === 2 ? .05 : 0), rx: -1.0 - i * .22, team: o.wild ? 0 : 1 });
      k.rb(.5, .07, .2, o.wild ? dark : 0xffffff, { y: .78, z: -.03, team: o.wild ? 0 : 1, b: .03 }).tube([[0, .42, -.15], [0, .26, -.36], [0, .3, -.56]], .08, .015, skin, { n: 5 });
    }), part('headL', k => head(k, skin, { dark, crest: !o.wild, ...o }), [-.13, .83, .04]), part('headR', k => head(k, skin, { dark, crest: !o.wild, ...o }), [.13, .83, .04]),
    part('armL', arm(-1), [-.3, .74, .02]), part('armR', arm(1), [.3, .74, .02]), part('legL', leg, [-.13, .37, 0]), part('legR', leg, [.13, .37, 0])];
  }
  units.twinmaw = { k: 'brute', parts: brute(0x3f8a78, 0x24504a) };
  units.feral = { k: 'brute', parts: brute(0xcdb07a, 0x7d5a36, { wild: 1, eye: 0xff3a1c, belly: 0xe8d9b4 }) };
  units.skitter = {
    k: 'insect', parts: [part('body', k => {
      k.sph(.2, 0xb59a35, { y: .34, z: -.08, sx: .95, sy: .72, sz: 1.25 }).dome(.2, 0xffffff, { y: .36, z: -.1, sx: .96, sy: .85, sz: 1.2, team: 1 }).sph(.09, C.amber, { y: .5, z: -.22, glow: .8, w: 8, h: 6 }).sph(.07, C.amber, { x: .1, y: .46, z: -.05, glow: .8, w: 8, h: 6 }).sph(.12, 0x8a7428, { y: .33, z: .16 });
      for (const s of [-1, 1]) k.sph(.085, 0xb59a35, { x: s * .085, y: .4, z: .27, w: 8, h: 6 }).sph(.026, C.black, { x: s * .11, y: .43, z: .335, w: 5, h: 4 }).sph(.026, C.lava, { x: s * .06, y: .44, z: .34, glow: 1, w: 5, h: 4 }).tube([[s * .06, .36, .32], [s * .1, .32, .42], [s * .04, .3, .47]], .02, .005, C.tusk, { n: 3, k: 4 }).tube([[s * .1, .46, .28], [s * .17, .6, .34], [s * .2, .62, .46]], .011, .005, C.chitin2, { n: 3, k: 4 });
    }), ...[0, 1].map(q => part(q ? 'legB' : 'legA', k => { for (let i = 0; i < 3; i++) { const s = (i + q) % 2 ? 1 : -1, z = (i - 1) * .16; k.tube([[s * .12, .02, z], [s * .32, .16, z * 1.5], [s * .4, -.28, z * 1.9]], .032, .012, C.chitin, { n: 4, k: 5 }); } }, [0, .3, 0]))]
  };
  units.spitter = {
    k: 'spitter', parts: [part('body', k => {
      k.sph(.22, 0x8c9a2c, { y: .46, sz: 1.1 }).sph(.14, C.acid, { y: .42, z: .13, glow: .55 }); for (let i = 0; i < 4; i++) k.sph(.06 - i * .006, C.acid, { x: (i % 2 - .5) * .16, y: .62 - i * .03, z: -.06 - i * .06, glow: .7, w: 7, h: 5 });
      k.rb(.4, .06, .26, 0xffffff, { y: .6, z: .04, team: 1, b: .02 }).tube([[0, .4, -.18], [0, .22, -.4], [0, .3, -.6]], .09, .015, 0x8c9a2c, { n: 5 }); for (let i = 0; i < 3; i++) k.cone(.035, .16, 4, 0xffffff, { y: .52 - i * .1, z: -.24 - i * .07, rx: -1.1, team: 1 });
    }), part('headL', k => { head(k, 0x9fb033, { dark: 0x55601a, eye: C.lava, horn: .5, len: 1.15 }); k.sph(.08, C.acid, { y: .06, z: .12, glow: .7, w: 8, h: 6 }); }, [-.1, .6, .06]), part('headR', k => { head(k, 0x9fb033, { dark: 0x55601a, eye: C.lava, horn: .5, len: 1.15 }); k.sph(.08, C.acid, { y: .06, z: .12, glow: .7, w: 8, h: 6 }); }, [.1, .6, .06]),
    ...[-1, 1].map(s => part(s < 0 ? 'legL' : 'legR', k => { k.tube([[0, .04, 0], [s * .06, -.12, .12], [s * .04, -.32, -.02]], .09, .04, 0x7a8726, { n: 4 }).rb(.13, .05, .24, 0x55601a, { x: s * .04, y: -.34, z: .05 }); }, [s * .14, .37, 0]))]
  };
  const quad = (c, d, r, len, y, s) => ['A', 'B', 'B', 'A'].map((n, i) => ({ n: 'leg' + n, g: kit(k => { k.tube([[0, .05, 0], [0, -y * .42, i < 2 ? .07 : -.09], [0, -y * .9, 0]], r, r * .55, c, { n: 4, k: 7 }).rb(r * 1.7, .07, r * 2.4, d, { y: -y * .93, z: .03 }); for (const x of [-.4, .4]) k.cone(.022, .08, 4, C.tusk, { x: x * r, y: -y * .95, z: r * 1.35, rx: PI / 2 }); }), p: [(i % 2 ? 1 : -1) * s, y, (i < 2 ? 1 : -1) * len] }));
  units.stalker = {
    k: 'quad', parts: [part('body', k => {
      k.sph(.18, 0x4d7480, { y: .5, z: .2, sx: .9, sz: 1.3 }).sph(.15, 0x4d7480, { y: .49, z: -.2, sx: .85, sz: 1.5 }).sph(.12, 0xb9cdbf, { y: .43, z: .1, sz: 2.3 }); for (let i = 0; i < 6; i++) k.cone(.04, .17 - Math.abs(i - 2) * .02, 4, 0xffffff, { y: .67 - i * .008, z: .3 - i * .14, rx: -.55, team: 1 });
      k.tube([[0, .5, -.42], [0, .56, -.68], [0, .48, -.95]], .07, .01, 0x3b5a64, { n: 5 }).cone(.05, .18, 5, C.amber, { y: .47, z: -.98, rx: -PI / 2, glow: .8 });
    }), part('headL', k => { head(k, 0x4d7480, { dark: 0x2c444c, horn: .8, len: 1.1 }); }, [-.075, .54, .38]), part('headR', k => { head(k, 0x4d7480, { dark: 0x2c444c, horn: .8, len: 1.1 }); }, [.075, .54, .38]), ...quad(0x3f626d, 0x2c444c, .07, .3, .46, .14)]
  };
  units.ravager = {
    k: 'quad', big: 1, parts: [part('body', k => {
      k.sph(.38, 0x484d52, { y: .72, z: .16, sx: 1, sy: .95, sz: 1.1 }).sph(.31, 0x484d52, { y: .66, z: -.36, sx: .95, sz: 1.2 }); for (let i = 0; i < 5; i++) k.sph(.24 - Math.abs(i - 1) * .025, C.bone, { y: .88 - i * .035, z: .4 - i * .22, sy: .62, sz: .7, w: 8, h: 5, smooth: false });
      for (const s of [-1, 1]) { k.rb(.06, .24, .62, 0xffffff, { x: s * .36, y: .74, z: .04, rz: s * .2, team: 1, b: .02 }); for (let i = 0; i < 3; i++) k.tube([[s * .28, .92, .28 - i * .3], [s * .46, 1.08, .24 - i * .3], [s * .5, 1.24, .32 - i * .3]], .055, .008, C.tusk, { n: 4, k: 5 }); k.box(.02, .05, .36, C.lava, { x: s * .385, y: .56, z: .12, glow: 1, rz: s * .2 }); }
      k.tube([[0, .68, -.66], [0, .6, -.95], [0, .74, -1.18]], .12, .03, 0x484d52, { n: 5 }).ico(.11, 0, C.bone, { y: .76, z: -1.22 });
    }), part('headL', k => k.at({ s: 1.45 }, () => head(k, 0x565c61, { dark: 0x2a2e31, eye: C.lava, horn: 1.3 })), [-.19, .8, .46]), part('headR', k => k.at({ s: 1.45 }, () => head(k, 0x565c61, { dark: 0x2a2e31, eye: C.lava, horn: 1.3 })), [.19, .8, .46]), ...quad(0x3e4347, 0x2a2e31, .13, .4, .58, .27)]
  };
  units.quaker = {
    k: 'quaker', parts: [part('body', k => {
      k.sph(.42, 0x8b7d5e, { y: .56, sx: 1, sy: .85, sz: 1.3 }).ring(8, a => k.ico(.15, 0, 0x6e6148, { x: Math.cos(a) * .33, y: .82, z: Math.sin(a) * .44 - .08, ry: a })).cyl(.24, .3, .16, 9, 0x4a4033, { y: .92, z: -.08 }).cyl(.2, .2, .02, 9, C.lava, { y: 1.005, z: -.08, glow: 1 });
      for (const s of [-1, 1]) k.rb(.07, .22, .56, 0xffffff, { x: s * .42, y: .6, z: 0, team: 1, b: .02 });
    }), part('headL', k => k.at({ s: 1.15 }, () => head(k, 0x9a8c6b, { dark: 0x5c5140, horn: .7 })), [-.15, .56, .5]), part('headR', k => k.at({ s: 1.15 }, () => head(k, 0x9a8c6b, { dark: 0x5c5140, horn: .7 })), [.15, .56, .5]),
    part('tail', k => { k.tube([[0, 0, 0], [0, .25, -.28], [0, .62, -.3], [0, .86, -.08]], .13, .09, 0x8b7d5e, { n: 6, k: 7 }).ring(4, a => k.tube([[0, .86, -.06], [Math.cos(a) * .16, .92, -.02 + Math.sin(a) * .16], [Math.cos(a) * .13, 1.08, .02 + Math.sin(a) * .13]], .04, .01, C.tusk, { n: 3, k: 4 })).ico(.15, 1, C.lava, { y: 1.0, glow: .8 }); }, [0, .62, -.48]), ...quad(0x7d7053, 0x5c5140, .15, .36, .42, .32)]
  };
  units.gemini = {
    k: 'brute', big: 1, parts: (() => {
      const S = 0x3a4147, D = 0x23282c, crack = (k, a) => a.forEach(p => k.box(.035, p[3] || .22, .03, C.lava, { x: p[0], y: p[1], z: p[2], rz: p[4] || 0, glow: 1 }));
      const leg = kit(k => { k.tube([[0, .06, 0], [0, -.4, .14], [0, -.82, -.02]], .24, .15, S, { n: 5, k: 8 }).rb(.38, .16, .54, D, { y: -.88, z: .08, b: .05 }); crack(k, [[.05, -.32, .3, .3, .4]]); for (const x of [-.12, 0, .12]) k.cone(.045, .16, 5, C.tusk, { x, y: -.9, z: .38, rx: PI / 2 }); });
      const arm = s => k => { k.sph(.25, S, {}).cone(.12, .36, 5, C.bone, { x: s * .14, y: .22, rz: -s * .5 }).tube([[0, 0, 0], [s * .2, -.46, .06], [s * .1, -.88, .22]], .21, .16, S, { n: 5, k: 8 }).ico(.22, 1, D, { x: s * .1, y: -.98, z: .27 }); crack(k, [[s * .2, -.5, .24, .36, s * .3]]); for (const x of [-.12, 0, .12]) k.tube([[s * .1 + x, -1.06, .36], [s * .1 + x, -1.2, .46], [s * .1 + x, -1.16, .62]], .045, .01, C.tusk, { n: 3, k: 5 }); };
      return [part('body', k => {
        k.sph(.6, S, { y: 1.48, sx: 1.12, sy: 1, sz: .82 }).sph(.42, D, { y: 1.02, sx: 1, sy: .8, sz: .85 }).rb(1.15, .13, .4, 0xffffff, { y: 1.86, z: -.08, team: 1, b: .05 }).rb(.5, .5, .08, 0xffffff, { y: .82, z: .36, team: 1, rx: .1, b: .03 });
        crack(k, [[-.2, 1.5, .48, .42, .5], [.16, 1.42, .49, .4, -.4], [0, 1.24, .46, .3, .1], [.36, 1.6, .38, .26, .3]]); for (let i = 0; i < 5; i++) k.cone(.13 - i * .012, .52 - i * .06, 5, C.bone, { y: 1.95 - i * .24, z: -.46 - (i === 1 || i === 2 ? .08 : 0), rx: -1 - i * .15 });
        k.tube([[0, .95, -.3], [0, .6, -.8], [0, .7, -1.2]], .2, .03, S, { n: 5 });
      }), ...[-1, 1].map(s => part(s < 0 ? 'headL' : 'headR', k => k.at({ s: 2.05 }, () => head(k, 0x474f56, { dark: D, eye: C.lava, horn: 1.5 })), [s * .3, 1.9, .1])), part('armL', arm(-1), [-.72, 1.72, 0]), part('armR', arm(1), [.72, 1.72, 0]), part('legL', leg, [-.3, .95, 0]), part('legR', leg, [.3, .95, 0])];
    })()
  };
  units.duneback = {
    k: 'quad', parts: [part('body', k => {
      k.sph(.34, 0xd79a4e, { y: .46, sx: .95, sy: .72, sz: 1.25 }).dome(.36, 0xa8642c, { y: .47, sx: .98, sy: 1, sz: 1.22 }); for (let i = 0; i < 9; i++) k.cyl(.07, .1, .05, 6, 0xe6bb74, { x: Math.sin(i * 2.4) * .2, y: .8 - (i % 3) * .06, z: Math.cos(i * 2.4) * .26, rx: Math.cos(i * 2.4) * .5, rz: -Math.sin(i * 2.4) * .5 });
      k.tube([[0, .42, -.4], [0, .36, -.56], [0, .42, -.66]], .06, .015, 0xd79a4e, { n: 4 });
    }), part('headL', k => { k.tube([[0, -.04, -.05], [0, .06, .1], [0, .08, .18]], .1, .08, 0xd79a4e, { n: 4 }).sph(.12, 0xe2ab60, { y: .09, z: .25, sz: 1.2 }).sph(.024, C.black, { x: -.09, y: .13, z: .3, w: 5, h: 4 }).sph(.024, C.black, { x: .09, y: .13, z: .3, w: 5, h: 4 }).cone(.03, .12, 5, C.bone, { x: -.07, y: .22, z: .2 }).cone(.03, .12, 5, C.bone, { x: .07, y: .22, z: .2 }); }, [0, .46, .4]), ...quad(0xc48843, 0x8c5826, .1, .28, .34, .23)]
  };

  /* ================================================== TERRAN BUILDINGS */
  const slab = (k, s, c = C.concrete) => k.rb(s - .1, 1.4, s - .1, c, { y: -.62, b: .06 }).rb(s - .5, .06, s - .5, 0xa39d97, { y: .09, b: .02 });
  const hazard = (k, x, y, z, w, n, o = {}) => { for (let i = 0; i < n; i++) k.box(w / n * .98, .07, .03, i % 2 ? C.black : C.haz, { x: x + (i - (n - 1) / 2) * w / n, y, z, ...o }); };
  const windows = (k, n, r, y, c = C.warm, w = .13, h = .1) => k.ring(n, a => k.box(w, h, .05, c, { x: Math.sin(a) * r, y, z: Math.cos(a) * r, ry: a, glow: .9 }));
  const terra = {}, vorr = {};
  terra.hq = [part('body', k => {
    k.cyl(1.95, 2.05, 1.4, 8, C.concrete, { y: -.62, ry: PI / 8 }).cyl(1.8, 1.8, .05, 8, 0xa39d97, { y: .1, ry: PI / 8 }).tor(1.55, .035, C.haz, { y: .13, rx: PI / 2, w: 4, h: 24 });
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.tube([[x * 1.35, .16, z * 1.35], [x * 1.2, .8, z * 1.2], [x * .75, 1.25, z * .75]], .09, .11, C.steel, { n: 4 }).cyl(.24, .28, .1, 8, C.dark, { x: x * 1.35, y: .16, z: z * 1.35 }).tube([[x * 1.25, .5, z * 1.25], [x * .8, .5, z * .8]], .05, .05, C.grey, { n: 2 });
    k.cyl(.95, .7, .4, 12, C.dark, { y: .45 }).cyl(1.12, 1.22, .95, 16, C.white, { y: 1.08 }).cyl(1.235, 1.235, .1, 16, C.steel, { y: .68 }).cyl(1.19, 1.21, .16, 16, 0xffffff, { y: 1.46, team: 1 }).cyl(1.0, 1.13, .3, 16, C.grey, { y: 1.7 }).dome(1.0, C.white, { y: 1.84, sy: .72, w: 18, h: 7 }); windows(k, 12, 1.17, 1.16, C.warm, .2, .16);
    k.ring(8, a => k.box(.05, .5, .06, C.steel, { x: Math.sin(a) * .82, y: 2.16, z: Math.cos(a) * .82, ry: a, rx: -.78 })).cyl(.26, .32, .22, 10, C.steel, { y: 2.6 }).cyl(.27, .27, .06, 10, 0xffffff, { y: 2.66, team: 1 });
    k.rb(.62, .8, .5, C.steel, { y: .56, z: 1.3 }).box(.4, .55, .04, C.dark, { y: .48, z: 1.56 }).box(.34, .06, .05, C.warm, { y: .86, z: 1.57, glow: 1 }).box(.5, .05, .55, C.grey, { y: .14, z: 1.72, rx: .14 }); hazard(k, 0, .22, 1.58, .5, 6);
    for (const s of [-1, 1]) k.cap(.3, .9, C.white, { x: s * 1.5, y: .52, rx: PI / 2 }).tor(.31, .03, 0xffffff, { x: s * 1.5, y: .52, z: .3, team: 1, w: 5, h: 14 }).tor(.31, .03, 0xffffff, { x: s * 1.5, y: .52, z: -.3, team: 1, w: 5, h: 14 }).box(.5, .28, .3, C.steel, { x: s * 1.2, y: .5 }).box(.05, .12, .3, C.warm, { x: s * 1.8, y: .58, glow: .8 });
  }), part('spin', k => { k.cyl(.03, .04, .5, 6, C.dark, { y: .2 }).add(new T.SphereGeometry(.42, 12, 5, 0, PI * 2, 0, .95), C.white, { y: .52, z: -.18, rx: 1.0 }).cyl(.015, .015, .34, 4, C.dark, { y: .56, z: .12, rx: 1.0 }).sph(.045, C.orange, { y: .65, z: .28, glow: 1, w: 6, h: 5 }); }, [0, 2.7, 0])];
  terra.house = [part('body', k => {
    slab(k, 2); k.cyl(.8, .86, .22, 14, C.steel, { y: .2 }).cyl(.82, .82, .08, 14, 0xffffff, { y: .33, team: 1 }).dome(.78, C.white, { y: .35, sy: .9 }); windows(k, 8, .7, .62, C.warm, .17, .13);
    k.ring(4, a => k.tube([[Math.sin(a + .4) * .78, .36, Math.cos(a + .4) * .78], [Math.sin(a + .4) * .56, .84, Math.cos(a + .4) * .56], [0, 1.07, 0]], .022, .022, C.grey, { n: 4, k: 4 })).cyl(.14, .18, .12, 8, C.dark, { y: 1.06 }).sph(.05, C.orange, { y: 1.15, glow: 1, w: 6, h: 5 });
    k.add(new T.CylinderGeometry(.26, .26, .42, 10, 1, false, -PI / 2, PI), C.grey, { y: .16, z: .8, rx: -PI / 2, ry: 0 }).box(.3, .28, .04, C.dark, { y: .26, z: 1.0 }).box(.2, .05, .05, C.cyan, { y: .4, z: 1.01, glow: 1 }).box(.42, .02, .28, 0x21405c, { x: .7, y: .5, z: -.7, rx: -.4 }).cyl(.02, .02, .36, 5, C.dark, { x: .7, y: .3, z: -.7 });
  })];
  terra.depot = [part('body', k => {
    slab(k, 2); k.cyl(.36, .36, .9, 12, C.white, { x: -.45, y: .55, z: -.4 }).dome(.36, 0xffffff, { x: -.45, y: 1.0, z: -.4, sy: .6, team: 1 }).cyl(.28, .28, .66, 12, C.white, { x: .3, y: .43, z: -.5 }).dome(.28, 0xffffff, { x: .3, y: .76, z: -.5, sy: .6, team: 1 }); for (const y of [.3, .7]) k.tor(.365, .025, C.steel, { x: -.45, y, z: -.4, rx: PI / 2, w: 4, h: 14 });
    k.box(.34, .06, 1.1, C.dark, { x: .42, y: .5, z: .34, rx: .52 }).box(.42, .05, 1.1, C.haz, { x: .42, y: .47, z: .34, rx: .52, sx: 1, sy: .6 }).rb(.5, .34, .4, C.steel, { x: .42, y: .28, z: .74 }); for (let i = 0; i < 4; i++) k.ico(.07, 0, [C.orange, 0x9aa7ad, C.haz, 0x9aa7ad][i], { x: .42 + (i % 2 - .5) * .1, y: .38 + i * .15, z: .6 - i * .24 });
    for (const [x, y, z, c] of [[-.6, .24, .45, C.orange], [-.25, .24, .5, C.grey], [-.45, .5, .48, C.haz], [-.62, .24, .8, C.steel]]) k.rb(.3, .26, .28, c, { x, y, z, b: .02 }); k.cyl(.03, .03, 1.5, 5, C.dark, { x: -.05, y: .8, z: -.75 }).box(.06, .06, .9, C.haz, { x: -.05, y: 1.5, z: -.4 }).cyl(.008, .008, .5, 4, C.dark, { x: -.05, y: 1.25, z: 0 });
  })];
  terra.bio = [part('body', k => {
    slab(k, 2); k.add(new T.CylinderGeometry(.62, .62, 1.5, 14, 1, false, -PI / 2, PI), 0x7fd0b8, { x: -.24, y: .12, rx: -PI / 2, glow: .22, smooth: true }).rb(1.32, .16, 1.56, C.steel, { x: -.24, y: .14 }).box(1.34, .06, 1.58, 0xffffff, { x: -.24, y: .24, team: 1 }); for (let i = -2; i <= 2; i++) k.add(new T.TorusGeometry(.63, .028, 4, 12, PI), C.white, { x: -.24, y: .13, z: i * .37 });
    k.box(.04, .04, 1.5, C.white, { x: -.24, y: .76 }).sph(.3, C.white, { x: .68, y: .5, z: -.5 }).tor(.3, .03, 0xffffff, { x: .68, y: .5, z: -.5, rx: PI / 2, team: 1, w: 4, h: 14 }).cyl(.05, .05, .3, 6, C.dark, { x: .68, y: .2, z: -.5 }).tube([[.68, .2, -.2], [.66, .2, .2], [.4, .2, .3]], .04, .04, C.grey, { n: 4 }); for (let i = 0; i < 5; i++) k.cone(.07, .3, 5, [0xffc21a, 0xff7a1a, 0xe8332a][i % 3], { x: .6 + (i % 2) * .16, y: .26, z: .15 + i * .16, sway: .06 });
  })];
  const field = (organic) => [part('body', k => {
    k.rb(1.9, 1.3, 1.9, organic ? 0x4a2f26 : C.concrete, { y: -.58, b: .05 }).box(1.7, .05, 1.7, organic ? 0x33201b : 0x3d2a22, { y: .08 });
    if (!organic) { for (const s of [-1, 1]) k.box(.08, .12, 1.86, C.white, { x: s * .89, y: .1 }).box(1.86, .12, .08, C.white, { z: s * .89, y: .1 }); k.box(.05, .05, 1.7, C.cyan, { y: .16, glow: .6 }).box(1.86, .05, .05, 0xffffff, { z: .93, y: .13, team: 1 }).box(1.86, .05, .05, 0xffffff, { z: -.93, y: .13, team: 1 }); }
    else k.ring(12, a => k.tube([[Math.cos(a) * .92, -.05, Math.sin(a) * .92], [Math.cos(a) * .98, .2, Math.sin(a) * .98], [Math.cos(a) * .84, .34, Math.sin(a) * .84]], .05, .01, C.bone, { n: 3, k: 4 }));
    for (let i = 0; i < 6; i++) for (let j = 0; j < 7; j++) { const x = -.7 + i * .28, z = -.72 + j * .24, c = [0xffcb1f, 0xff8a1c, 0xf04a26][(i + j) % 3], h = .16 + ((i * 7 + j * 3) % 5) * .025; if (organic) k.cyl(.02, .03, h, 5, C.bone, { x, y: .1 + h / 2, z }).dome(.085, c, { x, y: .08 + h, z, sy: .7, w: 7, h: 3, sway: .03 }); else k.cone(.055, h, 5, 0x8db32c, { x, y: .1 + h / 2, z, sway: .05 }).sph(.05, c, { x, y: .12 + h, z, w: 6, h: 4, sway: .05 }); }
  })];
  terra.farm = field(false); vorr.farm = field(true);
  terra.barracks = [part('body', k => {
    slab(k, 3); k.rb(2.5, .85, 1.5, C.white, { y: .52, z: -.35, b: .14 }).rb(1.7, .5, 1.0, C.steel, { y: 1.12, z: -.4, b: .1 }).box(1.74, .12, 1.04, 0xffffff, { y: 1.12, z: -.4, team: 1 }).box(1.4, .13, .04, C.warm, { y: 1.26, z: .1, glow: .8 });
    k.rb(.9, .75, .3, C.grey, { y: .46, z: .42 }).box(.66, .56, .05, C.dark, { y: .38, z: .575 }); hazard(k, 0, .72, .585, .7, 7); for (let i = 0; i < 3; i++) k.box(.66, .02, .06, C.steel, { y: .24 + i * .15, z: .58 });
    for (const s of [-1, 1]) k.box(.4, .13, .05, C.warm, { x: s * .88, y: .62, z: .4, glow: .7 }).rb(.5, .34, .16, C.concrete, { x: s * .95, y: .26, z: 1.05 }).box(.5, .06, .17, C.haz, { x: s * .95, y: .4, z: 1.05 }).cyl(.12, .12, .3, 8, C.dark, { x: s * .5, y: 1.46, z: -.55 }).cyl(.15, .15, .05, 8, C.grey, { x: s * .5, y: 1.62, z: -.55 });
    k.cyl(.025, .025, 1.9, 5, C.dark, { x: 1.18, y: 1.5, z: -.95 }).box(.6, .34, .02, 0xffffff, { x: .87, y: 2.24, z: -.95, team: 1 }).box(.12, .12, .025, C.white, { x: .87, y: 2.24, z: -.95, rz: PI / 4 }).rb(.5, .5, .5, C.dark, { x: -1.0, y: .32, z: .75 }).cap(.08, .4, C.orange, { x: -1.0, y: .66, z: .75, rz: PI / 2 });
  })];
  terra.factory = [part('body', k => {
    slab(k, 3); k.rb(2.4, .5, 2.4, C.steel, { y: .34, b: .06 }).add(new T.CylinderGeometry(1.12, 1.12, 2.2, 16, 1, false, -PI / 2, PI), C.white, { y: .55, z: -.08, rx: -PI / 2, smooth: true, sy: 1 });
    for (let i = -2; i <= 2; i++) k.add(new T.TorusGeometry(1.14, .045, 4, 14, PI), i % 2 ? C.grey : 0xffffff, { y: .55, z: -.08 + i * .5, team: i % 2 ? 0 : 1 });
    k.box(1.5, 1.05, .06, C.dark, { y: .62, z: 1.04 }).box(1.3, .8, .05, 0x43322a, { y: .52, z: 1.07 }).box(1.3, .07, .06, C.warm, { y: .98, z: 1.09, glow: 1 }); for (const s of [-1, 1]) k.box(.1, 1.05, .1, C.haz, { x: s * .76, y: .62, z: 1.08 }).box(.06, .06, .05, C.lava, { x: s * .76, y: 1.2, z: 1.12, glow: 1 }); hazard(k, 0, 1.17, 1.1, 1.4, 12);
    for (const z of [-.8, -.3]) k.cyl(.13, .17, 1.5, 9, C.grey, { x: -1.12, y: 1.15, z }).cyl(.15, .15, .1, 9, C.haz, { x: -1.12, y: 1.72, z }).cyl(.1, .1, .03, 8, C.lava, { x: -1.12, y: 1.91, z, glow: .8 });
    k.rb(.4, .6, .9, C.dark, { x: 1.2, y: .4, z: -.3 }).box(.05, .3, .7, C.cyan, { x: 1.41, y: .46, z: -.3, glow: .5 }).box(.9, .05, 1.0, C.concrete, { y: .11, z: 1.05, sx: 1.4 });
  }), part('spin', k => { k.cyl(.14, .16, .12, 8, C.dark, { y: .05 }).add(new T.SphereGeometry(.24, 10, 4, 0, PI * 2, 0, 1), C.white, { y: .26, rx: 1.1, z: -.1 }); }, [.3, 1.66, -.5])];
  terra.lab = [part('body', k => {
    k.cyl(1.42, 1.5, 1.4, 10, C.concrete, { y: -.62 }).cyl(1.3, 1.3, .05, 10, 0xa39d97, { y: .1 }).cyl(.72, .92, .5, 12, C.white, { y: .36 }).cyl(.8, .84, .1, 12, 0xffffff, { y: .56, team: 1 }).sph(.66, 0x8fe3da, { y: 1.12, glow: .28, w: 16, h: 10 }).tor(.67, .035, C.white, { y: 1.12, rx: PI / 2 }).tor(.67, .03, C.white, { y: 1.12 }).tor(.67, .03, C.white, { y: 1.12, ry: PI / 2 });
    k.ring(3, a => { const x = Math.sin(a) * 1.12, z = Math.cos(a) * 1.12; k.rb(.44, .5, .44, C.white, { x, y: .36, z, ry: a }).box(.3, .1, .46, C.warm, { x, y: .44, z, ry: a, glow: .7 }).tube([[x, .6, z], [x * 1.02, 1.3, z * 1.02], [x * .8, 1.85, z * .8]], .055, .03, C.steel, { n: 5 }).sph(.07, C.cyan, { x: x * .8, y: 1.9, z: z * .8, glow: 1, w: 8, h: 6 }); });
  }), part('spin', k => k.tor(1.0, .04, C.orange, { rx: PI / 2 - .25, w: 5, h: 28 }).sph(.09, C.white, { x: 1.0, w: 8, h: 6 }).sph(.09, C.white, { x: -1.0, w: 8, h: 6 }), [0, 1.12, 0])];
  terra.tower = [part('body', k => {
    k.cyl(.48, .56, 1.5, 8, C.concrete, { y: -.6 }).cyl(.36, .44, .3, 8, C.steel, { y: .28 }).cyl(.17, .27, 1.3, 8, C.white, { y: 1.0 }).cyl(.29, .29, .1, 8, 0xffffff, { y: .62, team: 1 }).cyl(.31, .2, .16, 8, C.dark, { y: 1.66 }); k.ring(4, a => k.tube([[Math.sin(a) * .42, .2, Math.cos(a) * .42], [Math.sin(a) * .26, 1.0, Math.cos(a) * .26], [Math.sin(a) * .28, 1.6, Math.cos(a) * .28]], .035, .03, C.steel, { n: 3, k: 4 }));
  }), part('aim', k => { k.rb(.44, .3, .5, C.white, { y: .16, b: .07 }).box(.46, .07, .3, 0xffffff, { y: .2, team: 1 }).box(.2, .1, .03, C.cyan, { y: .18, z: .26, glow: 1 }); for (const s of [-1, 1]) k.cyl(.035, .045, .5, 7, C.dark, { x: s * .2, y: .13, z: .42, rx: PI / 2 }); k.cyl(.01, .01, .4, 4, C.dark, { x: .14, y: .5, z: -.15 }); }, [0, 1.74, 0])];
  terra.wall = [part('post', k => k.rb(.52, 1.7, .52, C.concrete, { y: -.1, b: .06 }).rb(.56, .1, .56, 0xffffff, { y: .68, team: 1, b: .02 }).box(.3, .08, .3, C.steel, { y: .78 }).box(.1, .06, .1, C.cyan, { y: .84, glow: 1 })), part('arm', k => k.rb(.3, 1.5, .52, C.grey, { y: -.14, z: .26, b: .03 }).box(.32, .07, .52, C.haz, { y: .4, z: .26 }).box(.2, .08, .52, C.steel, { y: .64, z: .26 }))];
  terra.gate = [part('body', k => { for (const s of [-1, 1]) k.rb(.2, 2.2, .44, C.white, { x: s * .4, y: .25, b: .04 }).box(.22, .12, .46, 0xffffff, { x: s * .4, y: 1.1, team: 1 }).box(.03, 1.0, .1, C.cyan, { x: s * .29, y: .6, glow: 1 }); k.rb(1.0, .14, .4, C.dark, { y: 1.36, b: .03 }).box(.6, .05, .42, C.orange, { y: 1.36, glow: .6 }); }), part('field', k => { for (let i = 0; i < 5; i++) k.box(.6, .035, .04, 0xff6a3a, { y: .2 + i * .22, glow: 1 }); })];
  terra.wonder = [part('body', k => {
    k.cyl(2.45, 2.55, 1.4, 8, C.concrete, { y: -.62, ry: PI / 8 }).cyl(2.0, 2.2, .3, 8, C.steel, { y: .22, ry: PI / 8 }).cyl(1.55, 1.8, .3, 8, C.white, { y: .5, ry: PI / 8 }).cyl(1.62, 1.66, .1, 8, 0xffffff, { y: .6, ry: PI / 8, team: 1 }).lathe([[1.2, .6], [.95, 1.2], [.62, 2.2], [.5, 3.4], [.62, 4.2], [.95, 4.7], [.8, 4.8], [.45, 4.75]], 14, C.white, {});
    for (const y of [1.4, 2.2, 3.0]) windows(k, 7, .93 - (y - 1.2) * .22, y, C.cyan, .12, .3); k.cyl(.42, .42, .5, 12, C.cyan, { y: 4.7, glow: 1 }).cone(.3, 1.6, 10, C.cyan, { y: 5.6, glow: .9 });
    k.ring(4, a => { const s = Math.sin(a + PI / 4), c = Math.cos(a + PI / 4); k.tube([[s * 2.1, .1, c * 2.1], [s * 2.0, 1.6, c * 2.0], [s * 1.1, 3.0, c * 1.1], [s * .6, 3.5, c * .6]], .16, .08, C.steel, { n: 8 }).rb(.5, .6, .5, C.white, { x: s * 2.05, y: .4, z: c * 2.05, ry: a + PI / 4 }).box(.52, .1, .52, 0xffffff, { x: s * 2.05, y: .58, z: c * 2.05, ry: a + PI / 4, team: 1 }).sph(.12, C.orange, { x: s * 2.0, y: 1.7, z: c * 2.0, glow: 1 }); });
  }), part('spin', k => k.tor(1.55, .07, C.white, { rx: PI / 2 - .18, h: 32 }).tor(1.55, .03, C.cyan, { rx: PI / 2 - .18, h: 32, y: .06, glow: 1 }), [0, 3.4, 0]), part('spin2', k => k.tor(1.15, .06, C.orange, { rx: PI / 2 + .3, h: 28 }), [0, 4.1, 0])];

  /* ================================================== VORR BUILDINGS */
  const mound = (k, r, h, c, o = {}) => { const g = new T.IcosahedronGeometry(1, 3), P = g.attributes.position, n = M.noise2((o.seed || 1) * 31); for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), w = 1 + n(x * 2.2 + y * 1.3, z * 2.2 - y) * .16; P.setXYZ(i, x * w, Math.max(y, -.5) * w, z * w); } return k.add(g, c, { sx: r, sy: h, sz: r, ...o }); };
  const root = (k, r) => k.cyl(r * .93, r * 1.02, 1.4, 14, 0x4c3229, { y: -.64 }).ring(9, a => k.tube([[Math.cos(a) * r * .7, .16, Math.sin(a) * r * .7], [Math.cos(a + .2) * r * .95, .1, Math.sin(a + .2) * r * .95], [Math.cos(a + .35) * r * 1.08, -.14, Math.sin(a + .35) * r * 1.08]], .09, .02, C.chitin2, { n: 4, k: 5 }));
  const tusk = (k, a, r, h, w, o = {}) => { const c = Math.cos(a), s = Math.sin(a), i = o.lean === undefined ? .45 : o.lean; k.tube([[c * r, -.1, s * r], [c * r * 1.14, h * .5, s * r * 1.14], [c * r * (1 - i), h, s * r * (1 - i)]], w, .015, o.c || C.tusk, { n: 7, k: 6 }); if (o.band) k.tor(w * .98, w * .3, 0xffffff, { x: c * r * 1.1, y: h * .3, z: s * r * 1.1, rx: PI / 2, team: 1, w: 5, h: 10 }); };
  const maw = (k, x, y, z, r, o = {}) => k.sph(r, C.black, { x, y, z, sz: .5, ry: o.ry || 0 }).sph(r * .72, o.c || C.amber, { x: x + Math.sin(o.ry || 0) * r * .28, y, z: z + Math.cos(o.ry || 0) * r * .28, sz: .4, ry: o.ry || 0, glow: 1 });
  vorr.hq = [part('body', k => {
    root(k, 2.0); mound(k, 1.45, 1.25, C.chitin, { y: .5, c2: 0x8c5136 }).at({ x: -.5, y: 1.3, z: -.35 }, () => mound(k, .8, .9, C.chitin, { seed: 2, c2: 0xa8633d })).at({ x: .55, y: 1.15, z: -.2 }, () => mound(k, .7, .8, C.chitin, { seed: 3, c2: 0xa8633d }));
    k.ring(7, (a, i) => tusk(k, a + .23, 1.75, 2.2 + (i % 2) * .5, .15, { band: 1 })); maw(k, 0, .55, 1.32, .42); maw(k, -.62, 1.62, .3, .2); maw(k, .62, 1.42, .4, .18); maw(k, 1.3, .7, .3, .22, { ry: PI / 2 }); maw(k, -1.3, .7, .2, .22, { ry: -PI / 2 });
    k.ring(7, a => k.cone(.34, 1.1, 3, 0xffffff, { x: Math.cos(a + .68) * 1.5, y: .75, z: Math.sin(a + .68) * 1.5, ry: -a, rx: 0, sz: .25, team: 1 })); for (const s of [-1, 1]) k.tube([[s * .2, 1.8, -.3], [s * .75, 2.5, -.4], [s * .5, 3.3, -.1]], .14, .015, C.tusk, { n: 7 });
  }), part('pulse', k => k.ico(.36, 2, C.lava, { glow: .85 }).ring(5, a => k.tube([[Math.cos(a) * .3, -.3, Math.sin(a) * .3], [Math.cos(a) * .44, 0, Math.sin(a) * .44], [Math.cos(a) * .2, .4, Math.sin(a) * .2]], .05, .015, C.chitin2, { n: 4, k: 5 })), [0, 2.5, -.25])];
  vorr.house = [part('body', k => { root(k, 1.0); mound(k, .78, .8, 0x7a4630, { y: .3, c2: 0xc07a48 }); for (let i = 0; i < 4; i++) k.tor(.72 - i * .17, .05, C.bone, { y: .38 + i * .2, rx: PI / 2 - .12, w: 5, h: 16 }); maw(k, 0, .34, .7, .26); k.ring(5, a => k.cone(.09, .5, 4, 0xffffff, { x: Math.cos(a + 1) * .66, y: .82, z: Math.sin(a + 1) * .66, rz: -Math.cos(a + 1) * .6, rx: Math.sin(a + 1) * .6, team: 1 })).cone(.12, .5, 6, C.tusk, { y: 1.2 }); })];
  vorr.depot = [part('body', k => { root(k, 1.0); k.tor(.66, .2, C.chitin, { y: .16, rx: PI / 2, w: 7, h: 16, smooth: false }).cyl(.6, .6, .04, 14, C.lava, { y: .14, glow: .8 }).ring(8, (a, i) => tusk(k, a, .78, .95 + (i % 2) * .3, .085, { lean: .5, band: i % 2 })); for (let i = 0; i < 5; i++) k.ico(.12, 0, [0x9aa7ad, C.haz, 0xc97a3a][i % 3], { x: Math.cos(i * 1.3) * .28, y: .2, z: Math.sin(i * 1.3) * .28 }); })];
  vorr.bio = [part('body', k => { root(k, 1.0); for (const [x, z, h, r, c] of [[0, -.1, .95, .4, 0xff9a24], [-.55, .25, .55, .28, 0xffc63a], [.55, .3, .6, .3, 0xf26a26], [.4, -.6, .5, .25, 0xffc63a], [-.45, -.55, .62, .27, 0xf0502a]]) k.tube([[x * .6, 0, z * .6], [x, h * .5, z], [x, h, z]], .1, .06, C.chitin, { n: 4 }).sph(r, c, { x, y: h + r * .5, z, sy: 1.15, glow: .3 }).tor(r * .7, .035, C.chitin2, { x, y: h + r * .16, z, rx: PI / 2, w: 4, h: 12 }).cone(.05, .2, 5, 0xffffff, { x, y: h + r * 1.7, z, team: 1 }); k.ring(6, a => k.box(.16, .3, .03, 0xffffff, { x: Math.cos(a) * .84, y: .2, z: Math.sin(a) * .84, ry: PI / 2 - a, team: 1 })); })];
  vorr.barracks = [part('body', k => {
    root(k, 1.5); k.tor(1.05, .28, C.chitin, { y: .14, rx: PI / 2, w: 7, h: 20, smooth: false }).cyl(.95, .95, .05, 18, C.acid, { y: .18, glow: .75 }); for (let i = 0; i < 6; i++) k.sph(.09 + (i % 3) * .03, C.acid, { x: Math.cos(i * 2.2) * (.2 + i * .1), y: .2, z: Math.sin(i * 2.2) * (.2 + i * .1), glow: .9, w: 7, h: 5 });
    for (let i = -2; i <= 2; i++) for (const s of [-1, 1]) k.tube([[s * 1.2, 0, i * .5], [s * 1.35, .9, i * .5], [s * .5, 1.55, i * .46], [s * .08, 1.5, i * .44]], .11, .05, C.tusk, { n: 7 }); k.tube([[0, 1.45, -1.25], [0, 1.6, 0], [0, 1.45, 1.25]], .1, .1, C.bone, { n: 6 });
    for (const s of [-1, 1]) k.box(.03, .6, .4, 0xffffff, { x: s * 1.3, y: .85, z: .25, team: 1 }).box(.03, .6, .4, 0xffffff, { x: s * 1.3, y: .85, z: -.75, team: 1 }); k.at({ y: 1.55, z: 1.2, s: 1.5 }, () => head(k, C.bone, { dark: 0xc9b98f, eye: C.acid }));
  })];
  vorr.factory = [part('body', k => {
    root(k, 1.5); mound(k, 1.3, 1.5, C.chitin, { y: .4, z: -.15, seed: 5, c2: 0x96583a }).at({ x: .7, y: .9, z: -.7 }, () => mound(k, .6, 1.1, C.chitin, { seed: 6, c2: 0xb06c42 })); k.sph(.66, C.black, { y: .5, z: .86, sy: 1.05, sz: .6 }).sph(.5, C.lava, { y: .46, z: 1.06, sz: .5, glow: .75 });
    for (const s of [-1, 1]) k.tube([[s * .85, -.1, 1.05], [s * 1.15, 1.0, 1.25], [s * .35, 1.75, 1.2]], .17, .02, C.tusk, { n: 8 }).tor(.17, .05, 0xffffff, { x: s * .98, y: .4, z: 1.13, rx: PI / 2, team: 1, w: 5, h: 10 }).box(.04, .7, .5, 0xffffff, { x: s * 1.24, y: .75, z: .1, rz: -s * .2, team: 1 }); for (let i = 0; i < 6; i++) k.cone(.13, .6, 5, C.bone, { x: Math.sin(i * 1.1 - 2.7) * .75, y: 1.65 + (i % 2) * .15, z: -.3 + Math.cos(i * 1.1 - 2.7) * .6, rx: -.3 }); k.ring(5, a => k.cone(.05, .3, 4, C.tusk, { x: (a - 2.5) * .19, y: 1.02, z: 1.2, rx: PI }));
  })];
  vorr.lab = [part('body', k => {
    root(k, 1.5); k.cyl(.75, 1.05, .4, 9, C.chitin, { y: .25 }).cyl(.6, .6, .04, 9, C.amber, { y: .46, glow: .8 }).ring(4, a => { const c = Math.cos(a + .78), s = Math.sin(a + .78); k.rb(.36, 1.7, .22, 0x6b4a3c, { x: c * 1.05, y: .8, z: s * 1.05, ry: PI / 2 - a - .78, rx: 0, b: .06 }).box(.1, .9, .24, 0xffffff, { x: c * 1.05, y: .85, z: s * 1.05, ry: PI / 2 - a - .78, team: 1 }).cone(.14, .4, 4, C.bone, { x: c * 1.05, y: 1.82, z: s * 1.05, ry: a }).tube([[c * 1.05, 1.5, s * 1.05], [c * .7, 1.75, s * .7], [c * .4, 1.55, s * .4]], .05, .015, C.tusk, { n: 4 }); });
  }), part('bob', k => k.oct(.42, C.amber, { sy: 1.5, glow: .75 }).ring(3, a => k.oct(.1, C.lava, { x: Math.cos(a) * .55, z: Math.sin(a) * .55, sy: 1.6, glow: 1 })), [0, 1.35, 0])];
  vorr.tower = [part('body', k => { k.cyl(.44, .54, 1.4, 9, 0x4c3229, { y: -.6 }); k.tube([[0, 0, 0], [.08, .7, -.06], [-.05, 1.3, .02], [0, 1.75, 0]], .32, .16, C.chitin, { n: 8, k: 8, smooth: false }).tor(.27, .06, 0xffffff, { y: .62, rx: PI / 2, team: 1, w: 5, h: 12 }).ring(5, (a, i) => tusk(k, a, .42, .8 + (i % 2) * .25, .07, { lean: .3 })).ring(4, a => k.tube([[Math.cos(a) * .12, 1.62, Math.sin(a) * .12], [Math.cos(a) * .4, 1.9, Math.sin(a) * .4], [Math.cos(a) * .22, 2.36, Math.sin(a) * .22]], .05, .008, C.tusk, { n: 5, k: 5 })); }), part('aim', k => k.sph(.23, C.bone, {}).sph(.17, C.amber, { z: .09, glow: .9 }).sph(.08, C.black, { z: .21 }), [0, 1.96, 0])];
  vorr.wall = [part('post', k => { k.cyl(.3, .42, 1.3, 7, C.chitin, { y: -.35 }); for (let i = 0; i < 3; i++) { const a = i * 2.1; k.tube([[Math.cos(a) * .14, .1, Math.sin(a) * .14], [Math.cos(a) * .24, .6, Math.sin(a) * .24], [Math.cos(a) * .1, 1.15 - i * .12, Math.sin(a) * .1]], .11, .01, C.tusk, { n: 5, k: 6 }); } k.tor(.27, .05, 0xffffff, { y: .32, rx: PI / 2, team: 1, w: 4, h: 10 }); }), part('arm', k => { k.rb(.34, 1.2, .54, C.chitin, { y: -.24, z: .26, b: .06 }); for (const z of [.16, .38]) k.tube([[0, .2, z], [.1, .5, z], [-.02, .86, z]], .09, .01, C.bone, { n: 4, k: 5 }); })];
  vorr.gate = [part('body', k => { for (const s of [-1, 1]) k.tube([[s * .42, -.6, 0], [s * .5, .6, 0], [s * .16, 1.5, 0]], .15, .03, C.tusk, { n: 7 }).tor(.15, .045, 0xffffff, { x: s * .47, y: .5, rx: PI / 2, team: 1, w: 5, h: 10 }).cyl(.16, .22, .5, 7, C.chitin, { x: s * .42, y: -.1 }); }), part('field', k => k.box(.66, 1.0, .03, 0xffffff, { y: .52, team: 1, glow: .25 }).tube([[-.3, .2, .02], [0, .55, .03], [.3, .3, .02]], .02, .02, C.flesh, { n: 5, k: 4 }).tube([[-.3, .8, .02], [0, .6, .03], [.3, .9, .02]], .02, .02, C.flesh, { n: 5, k: 4 }))];
  vorr.wonder = [part('body', k => {
    root(k, 2.5); mound(k, 1.9, .8, C.chitin, { y: .3, seed: 8, c2: 0x8c5136 }); k.ring(8, (a, i) => { const c = Math.cos(a), s = Math.sin(a); k.tube([[c * 2.1, -.1, s * 2.1], [c * 2.5, 1.8, s * 2.5], [c * 1.9, 3.8, s * 1.9], [c * .5, 5.0 + (i % 2) * .5, s * .5]], .24, .03, C.tusk, { n: 10, k: 7 }).tor(.24, .07, 0xffffff, { x: c * 2.35, y: .9, z: s * 2.35, rx: PI / 2, team: 1, w: 5, h: 12 }).tube([[c * 2.3, 2.6, s * 2.3], [c * 1.7, 2.8, s * 1.7], [c * 1.1, 2.7, s * 1.1]], .08, .05, C.flesh, { n: 4 }); });
  }), part('pulse', k => { const g = new T.IcosahedronGeometry(1.15, 3), P = g.attributes.position, n = M.noise2(77); for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), w = 1 + n(x * 1.6 + y, z * 1.6 - y) * .22; P.setXYZ(i, x * w, y * w * 1.15, z * w); } k.add(g, 0xe03a1c, { glow: .6 }).ring(6, a => k.tube([[Math.cos(a) * .2, -1.3, Math.sin(a) * .2], [Math.cos(a) * 1.22, -.1, Math.sin(a) * 1.22], [Math.cos(a + .5) * .3, 1.3, Math.sin(a + .5) * .3]], .07, .04, C.amber, { n: 8, k: 5, glow: 1 })); }, [0, 2.7, 0]), part('spin', k => k.ring(6, a => k.oct(.16, C.amber, { x: Math.cos(a) * 1.75, z: Math.sin(a) * 1.75, sy: 1.8, glow: 1 })), [0, 4.3, 0])];

  /* ================================================== PLANTS, ROCK, ORE */
  const scatter = (seed) => M.rng(seed);
  const trees = [
    // emberwood: twisted scarlet tiers
    v => kit(k => { const r = scatter(10 + v); k.tube([[0, -.2, 0], [.05, .4, .03], [-.03, .9, 0]], .1, .05, 0xe8d5b5, { n: 4 }); for (let i = 0; i < 4; i++) k.cone(.52 - i * .11, .62, 7, [0xc41e1e, 0xdd2f1c, 0xf04f1a, 0xff7f1f][i], { x: (r() - .5) * .1, y: .62 + i * .34, z: (r() - .5) * .1, ry: i * .7, rx: (r() - .5) * .16, rz: (r() - .5) * .16, sway: .035 + i * .012, c2: [0xe8391c, 0xf4561c, 0xff8522, 0xffc02a][i] }); }),
    // sunspire: yellow bulbs on a dark stem
    v => kit(k => { const r = scatter(20 + v); k.tube([[0, -.2, 0], [.06, .7, .02], [-.02, 1.5, 0]], .09, .04, 0x2e5a55, { n: 5 }); for (let i = 0; i < 9; i++) { const a = i * 2.4, h = .7 + i * .16, d = .3 - i * .022; k.sph(.24 - i * .013, i % 3 ? 0xffc81e : 0xffe04a, { x: Math.cos(a) * d, y: h, z: Math.sin(a) * d, w: 7, h: 5, sway: .05, glow: .1, smooth: false }); } k.cone(.07, .36, 5, 0xff8a1a, { y: 2.2, sway: .06 }); }),
    // coral fan: branching orange
    v => kit(k => { const r = scatter(30 + v), grow = (x, y, z, a, t, l, w, d) => { const X = x + Math.cos(a) * Math.sin(t) * l, Y = y + Math.cos(t) * l, Z = z + Math.sin(a) * Math.sin(t) * l; k.tube([[x, y, z], [(x + X) / 2 + (r() - .5) * .06, (y + Y) / 2, (z + Z) / 2 + (r() - .5) * .06], [X, Y, Z]], w, w * .62, d === 3 ? 0xd84a1a : d === 2 ? 0xf0641c : 0xff8c20, { n: 2, k: 5, sway: .02 * (4 - d) }); if (d <= 1) { k.sph(.085, 0xffd63a, { x: X, y: Y, z: Z, glow: .55, w: 6, h: 4, sway: .06 }); return; } const n = d === 3 ? 4 : 3; for (let i = 0; i < n; i++) grow(X, Y, Z, a + i * 6.28 / n + r(), t * .4 + .5 + r() * .25, l * .74, w * .62, d - 1); }; grow(0, -.15, 0, r() * 6, .05, .75, .12, 3); }),
    // crimson parasol: giant spotted mushroom tree
    v => kit(k => { const r = scatter(40 + v), h = 1.25; k.tube([[0, -.2, 0], [.08, .6, .02], [0, h, 0]], .14, .085, 0xf3e4c8, { n: 5, k: 8 }).lathe([[.1, .06], [.5, -.02], [.68, -.06], [.6, .12], [.34, .32], [.02, .38]], 12, 0xd01f2e, { y: h, sway: .03, c2: 0xee3a2c }).cyl(.5, .1, .1, 12, 0xffb347, { y: h - .02, glow: .3, sway: .03 }); for (let i = 0; i < 8; i++) { const a = i * 2.4, d = .16 + (i % 3) * .15; k.sph(.055 + r() * .03, 0xffd84d, { x: Math.cos(a) * d, y: h + .36 - d * d * .62, z: Math.sin(a) * d, sy: .6, w: 6, h: 4, glow: .25, sway: .03 }); } k.lathe([[.05, .02], [.24, -.02], [.16, .1], [.01, .16]], 9, 0xe8432e, { x: .32, y: .46, z: .12 }).tube([[.06, .1, .02], [.26, .2, .1], [.32, .46, .12]], .05, .035, 0xf3e4c8, { n: 3 }); }),
    // flamefrond: palm with burning leaves
    v => kit(k => { k.tube([[0, -.2, 0], [.14, .6, .05], [.05, 1.35, 0]], .1, .06, 0x6b3d2b, { n: 6 }); for (let i = 0; i < 9; i++) { const a = i * .698 + v, c = Math.cos(a), s = Math.sin(a), q = i % 2 ? .12 : 0; k.tube([[.05, 1.32, 0], [.05 + c * .4, 1.62 + q, s * .4], [.05 + c * .82, 1.34 + q, s * .82], [.05 + c * 1.0, .96 + q, s * 1.0]], .075, .012, i % 2 ? 0xffb81e : 0xff7a18, { n: 6, k: 4, sway: .07, smooth: false }); } for (let i = 0; i < 4; i++) k.sph(.085, 0xe02a22, { x: .05 + Math.cos(i * 1.57) * .13, y: 1.27, z: Math.sin(i * 1.57) * .13, w: 7, h: 5, glow: .15 }); })
  ];
  const nature = {
    tree: trees.map(f => [f(0), f(1)]),
    fruit: [0, 1, 2].map(v => kit(k => { const r = scatter(60 + v); for (let i = 0; i < 9; i++) { const a = i * 2.4, d = .06 + i * .032; k.ico(.17 - i * .006, 0, i % 2 ? 0x9c2a2c : 0xb8402a, { x: Math.cos(a) * d, y: .2 + (i % 3) * .1, z: Math.sin(a) * d, rx: r() * 3, ry: r() * 3, sway: .02 }); } for (let i = 0; i < 9; i++) { const a = i * 2.1 + v, d = .2 + r() * .14; k.sph(.075, i % 3 ? 0xffc928 : 0xff8f1f, { x: Math.cos(a) * d, y: .24 + r() * .3, z: Math.sin(a) * d, w: 7, h: 5, glow: .5, sway: .02 }); } })),
    rock: [0, 1, 2].map(v => kit(k => { const r = scatter(70 + v); for (let i = 0; i < 6; i++) { const s = .4 - i * .045, a = i * 2.2 + v; k.ico(s, 0, [0x8b99a3, 0x74838e, 0xa5b1b8][i % 3], { x: Math.cos(a) * i * .075, y: s * .55, z: Math.sin(a) * i * .075, rx: r() * 3, ry: r() * 3, rz: r() * 3, sy: 1 + r() * .4 }); } })),
    metal: [0, 1, 2].map(v => kit(k => { const r = scatter(80 + v); for (let i = 0; i < 4; i++) k.ico(.32 - i * .04, 0, 0x4b4346, { x: Math.cos(i * 2 + v) * .16, y: .14, z: Math.sin(i * 2 + v) * .16, rx: r() * 3, ry: r() * 3 }); for (let i = 0; i < 8; i++) { const a = i * 2.4 + v, t = .15 + r() * .6, h = .5 + r() * .45, g = i % 3; k.cyl(.0, .085, h * .4, 5, g ? 0xffd34a : 0xf1f6f7, { x: Math.cos(a) * (t * .42 + h * .18), y: .16 + h * .78, z: Math.sin(a) * (t * .42 + h * .18), rx: Math.sin(a) * t, rz: -Math.cos(a) * t, glow: .45 }).cyl(.085, .07, h * .6, 5, g ? 0xf5b01e : 0xcfdcdf, { x: Math.cos(a) * t * .42, y: .16 + h * .3, z: Math.sin(a) * t * .42, rx: Math.sin(a) * t, rz: -Math.cos(a) * t, glow: .35 }); } })),
    carcass: [kit(k => { k.sph(.28, 0xb5442f, { y: .12, sy: .5, sz: 1.3 }).dome(.3, 0xa8642c, { y: .1, x: .1, sz: 1.2, rz: .5 }); for (let i = 0; i < 4; i++) k.tube([[-.05, .16, -.26 + i * .17], [-.28, .36, -.26 + i * .17], [-.36, .1, -.26 + i * .17]], .025, .015, C.bone, { n: 4, k: 4 }); })],
    decor: [
      kit(k => { for (let i = 0; i < 8; i++) k.cone(.03, .32 + (i % 3) * .08, 4, i % 2 ? 0xffc425 : 0xf39a1c, { x: Math.cos(i * 2.4) * .1, y: .14, z: Math.sin(i * 2.4) * .1, rx: Math.sin(i * 2.4) * .4, rz: -Math.cos(i * 2.4) * .4, sway: .08 }); }),
      kit(k => { for (let i = 0; i < 6; i++) { const c = Math.cos(i * 1.05), s = Math.sin(i * 1.05); k.tube([[0, 0, 0], [c * .16, .22, s * .16], [c * .32, .1, s * .32]], .03, .006, i % 2 ? 0xd8262a : 0xee4a22, { n: 4, k: 4, sway: .05 }); } }),
      kit(k => { for (let i = 0; i < 5; i++) { const c = Math.cos(i * 2.4) * .13, s = Math.sin(i * 2.4) * .13, h = .1 + i * .045; k.cyl(.012, .016, h, 4, 0x2e6a60, { x: c, y: h / 2, z: s, sway: .04 }).sph(.055, 0xff8420, { x: c, y: h, z: s, w: 6, h: 5, glow: .4, sway: .05 }); } }),
      kit(k => { k.cyl(.012, .018, .24, 4, 0x3a7a5a, { y: .12, sway: .04 }).sph(.045, 0xe8332a, { y: .26, w: 6, h: 4, sway: .06 }); for (let i = 0; i < 6; i++) k.box(.055, .012, .15, 0xffd93b, { x: Math.sin(i * 1.047) * .1, y: .26, z: Math.cos(i * 1.047) * .1, ry: i * 1.047, rx: -.25, sway: .06 }); }),
      kit(k => { for (let i = 0; i < 4; i++) k.dome(.1 - i * .012, [0xe02c2c, 0xff9a22, 0xffd23a, 0xf0552a][i], { x: Math.cos(i * 1.7) * .13, y: .07 + i * .04, z: Math.sin(i * 1.7) * .13, w: 7, h: 3, sway: .02 }).cyl(.02, .026, .1 + i * .04, 5, 0xf3e4c8, { x: Math.cos(i * 1.7) * .13, y: .04 + i * .02, z: Math.sin(i * 1.7) * .13 }); }),
      kit(k => k.ico(.17, 0, 0x8a4a35, { y: .05, sy: .8 }).ico(.1, 0, 0x9c5a40, { x: .18, y: .03, z: .06 })), kit(k => k.ico(.24, 0, 0x7a4233, { y: .08, sy: .7, ry: 1 }).ico(.12, 0, 0x94533c, { x: -.2, y: .04, z: .12 }))]
  };
  const flag = kit(k => k.cyl(.02, .025, 1.1, 5, C.dark, { y: .55 }).box(.42, .26, .015, 0xffffff, { x: .22, y: .94, team: 1, sway: .05 }).cyl(.12, .14, .04, 8, C.dark, { y: .02 }));
  const boulder = kit(k => k.ico(.2, 1, 0x4a4033, {}).ico(.17, 0, C.lava, { glow: 1, rx: 1, s: 1.12 })), bomb = kit(k => k.cap(.09, .16, C.dark, { rx: PI / 2 }).cone(.06, .1, 6, C.orange, { z: .22, rx: PI / 2, glow: 1 }).tor(.09, .02, C.haz, { w: 4, h: 8 }));

  M.MODELS = { units, terra, vorr, nature, flag, boulder, bomb, Kit, kit };

  /* ================================================== ANIMATION
     P[name] = {rx,ry,rz,x,y,z,s}. s: {t time, ph walk phase, an state, hit seconds since last attack, rof, id} */
  const swing = h => h < .12 ? h / .12 : h < .45 ? 1 - (h - .12) / .33 : 0;
  M.ANIM = {
    biped(P, s) { gait(P, s, .75); if (s.an >= 3) { const w = Math.sin(s.t * 8 + s.id); P.armR.rx = -1.25 + w * .75; P.armL.rx = -.9 + w * .3; P.body.rx = .12 + w * .07; } if (s.an === 2) P.armR.rx = -1.3 - swing(s.hit) * .7; },
    rifle(P, s) { gait(P, s, .7); const k = swing(s.hit); P.armR.rx = (s.an === 2 ? -1.5 : -1.05); P.armR.ry = -.28; P.armR.y = k * .03; P.armL.rx = (s.an === 2 ? -1.45 : -1.15); P.armL.ry = .62; P.armR.z = -k * .09; P.body.rx = -k * .06; },
    lance(P, s) { gait(P, s, .7); const k = swing(s.hit); P.armR.rx = s.an === 2 ? -1.5 : -2.75; P.armR.z = k * .34; P.armL.rx = s.an === 2 ? -1.2 : P.armL.rx; P.body.rx = k * .2; },
    wheels(P, s) { P.wheel.rx = s.ph * 3.6; P.body.y = Math.sin(s.ph * 5) * .012 * (s.an === 1); const k = swing(s.hit); if (s.an === 2) { P.body.z = k * .22; P.body.rx = -k * .1; } },
    tank(P, s) { const k = s.hit < .3 ? 1 - s.hit / .3 : 0; P.turret.z = -k * .09; P.body.rx = -k * .04; P.body.y = Math.sin(s.ph * 6) * .008; P.turret.ry = s.an === 2 ? 0 : Math.sin(s.t * .5 + s.id) * .3; },
    mortar(P, s) { P.wheel.rx = s.ph * 3; const k = s.hit < .5 ? 1 - s.hit / .5 : 0; P.tube.rx = s.an === 2 ? -.95 : -.45; P.tube.y = -k * .12; P.body.y = -k * .03; },
    mech(P, s) { const w = s.an === 1 ? Math.sin(s.ph * 2.2) : 0, k = s.hit < .3 ? 1 - s.hit / .3 : 0; P.legL.rx = w * .42; P.legR.rx = -w * .42; P.body.y = s.an === 1 ? Math.abs(Math.cos(s.ph * 2.2)) * .07 : Math.sin(s.t * 1.5 + s.id) * .012; P.body.rz = w * .035; P.armL.y = P.armR.y = P.body.y; P.armL.z = -k * .16; P.armR.z = -k * .1; P.armL.rx = P.armR.rx = s.an === 2 ? 0 : .22; },
    brute(P, s) {
      gait(P, s, s.big ? .45 : .7, s.big ? 2.2 : 6); const k = swing(s.hit), alt = (s.n | 0) % 2, i = s.t * (s.big ? .9 : 1.5) + s.id * 1.7;
      P.headL.ry = -.3 + Math.sin(i) * .28; P.headR.ry = .3 + Math.sin(i * 1.3 + 2) * .28; P.headL.rx = Math.sin(i * .8) * .12; P.headR.rx = Math.cos(i * .9) * .12;
      if (s.an === 2) { (alt ? P.headL : P.headR).z = k * (s.big ? .4 : .2); (alt ? P.headL : P.headR).rx = k * .5; (alt ? P.armR : P.armL).rx = -2.2 + (1 - k) * 1.3; (alt ? P.armL : P.armR).rx = -.6 - k * .5; P.headL.ry *= .5; P.headR.ry *= .5; } P.body.rx = k * .16;
      const by = P.body.y; P.headL.y = P.headR.y = P.armL.y = P.armR.y = by;
    },
    spitter(P, s) { gait(P, s, .7); const k = swing(s.hit), i = s.t * 1.6 + s.id; P.headL.ry = -.2 + Math.sin(i) * .2; P.headR.ry = .2 + Math.sin(i * 1.2 + 1) * .2; P.headL.rx = -.2 - k * .5; P.headR.rx = -.2 - k * .5; P.headL.z = P.headR.z = k * .1; P.headL.y = P.headR.y = P.body.y; },
    insect(P, s) { const f = s.an === 1 ? s.ph * 9 : 0, w = Math.sin(f); P.legA.ry = w * .32; P.legB.ry = -w * .32; P.legA.y = Math.max(0, Math.cos(f)) * .04; P.legB.y = Math.max(0, -Math.cos(f)) * .04; P.body.y = Math.sin(s.t * 2 + s.id) * .012; if (s.an >= 2) { P.body.z = Math.sin(s.t * 11 + s.id) * .05; P.body.rx = .14 + Math.sin(s.t * 11 + s.id) * .1; } },
    quad(P, s) { const f = s.ph * (s.big ? 3.4 : 5.2), w = s.an === 1 ? Math.sin(f) : 0, k = swing(s.hit), i = s.t * 1.3 + s.id * 2; P.legA.rx = w * .62; P.legB.rx = -w * .62; P.body.y = Math.abs(w) * .04; P.body.z = k * .16; P.headL.ry = (P.headR ? -.22 : 0) + Math.sin(i) * .2; P.headL.z = k * .26; P.headL.rx = Math.sin(i * .7) * .1 + k * .3; P.headL.y = P.body.y; if (P.headR) { P.headR.ry = .22 + Math.sin(i * 1.2 + 1.6) * .2; P.headR.z = k * .26; P.headR.rx = Math.cos(i * .8) * .1 + k * .3; P.headR.y = P.body.y; } },
    quaker(P, s) { M.ANIM.quad(P, { ...s, hit: 9, big: 1 }); const k = s.hit < .5 ? 1 - s.hit / .5 : 0; P.tail.rx = k * 1.5 + Math.sin(s.t + s.id) * .05; P.body.y -= k * .05; }
  };
  function gait(P, s, a, f = 6) { const on = s.an === 1, w = on ? Math.sin(s.ph * f) : 0; P.legL.rx = w * a; P.legR.rx = -w * a; if (P.armL) P.armL.rx = -w * a * .7; if (P.armR) P.armR.rx = w * a * .7; P.body.y = on ? Math.abs(Math.cos(s.ph * f)) * .035 : Math.sin(s.t * 2 + s.id) * .008; }
})(globalThis.MARS = globalThis.MARS || {});
