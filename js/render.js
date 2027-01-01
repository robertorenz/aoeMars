/* Draws the game with Three.js. Reads the simulation, never changes it.
   Everything is instanced: one draw call per kind of part, however many units exist. */
(function (M) {
  'use strict';
  const T = THREE, U = M.UNITS, B = M.BUILDINGS, PI = Math.PI;
  const DARK = 0x140b09, YAW = PI / 4, GRAV = 2.25; // Mars gravity, 3.71 m/s², at this model scale
  const ICE = [.62, .91, 1], SCAR = 8; // scorch map texels per tile

  /* ---------- instancing ---------- */
  class Batch {
    constructor(scene, mat, shadow) { this.scene = scene; this.mat = mat; this.shadow = shadow; this.map = new Map(); }
    begin() { for (const b of this.map.values()) b.n = 0; }
    make(geo, cap, old) {
      const im = new T.InstancedMesh(geo, this.mat, cap); im.instanceColor = new T.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      im.frustumCulled = false; im.castShadow = !!this.shadow; im.receiveShadow = !!this.shadow; im.instanceMatrix.setUsage(T.DynamicDrawUsage); im.instanceColor.setUsage(T.DynamicDrawUsage);
      const b = { im, cap, n: 0, m: im.instanceMatrix.array, c: im.instanceColor.array };
      if (old) { b.m.set(old.m); b.c.set(old.c); b.n = old.n; this.scene.remove(old.im); old.im.dispose(); }
      this.scene.add(im); this.map.set(geo, b); return b;
    }
    push(geo, e, r, g, bl) {
      let b = this.map.get(geo) || this.make(geo, 16); if (b.n >= b.cap) b = this.make(geo, b.cap * 2, b);
      b.m.set(e, b.n * 16); const k = b.n * 3; b.c[k] = r; b.c[k + 1] = g; b.c[k + 2] = bl; b.n++;
    }
    end() { for (const b of this.map.values()) { b.im.count = b.n; b.im.visible = b.n > 0; if (b.n) { b.im.instanceMatrix.needsUpdate = true; b.im.instanceColor.needsUpdate = true; } } }
    clear() { for (const b of this.map.values()) { this.scene.remove(b.im); b.im.dispose(); } this.map.clear(); }
  }

  const NOISE = `
    float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
    float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
`;
  /* Dust in the air at a point: the storm front plus up to three local storms. Mirrors M.Atmos.dust. */
  const AIR = `
    uniform vec4 uFront, uCell[3]; uniform float uPeak, uNight; uniform vec3 uDust;
    float dustAt(vec2 p){ float d=uFront.z-dot(p,uFront.xy), v=uPeak*smoothstep(0.,8.,d)*(1.-smoothstep(uFront.w-14.,uFront.w,d));
      for(int i=0;i<3;i++) v=max(v,uCell[i].w*(1.-smoothstep(uCell[i].z*.7,uCell[i].z+.01,distance(p,uCell[i].xy)))); return v; }
`;
  const FOW = `
    { float ds=dustAt(vW.xz); gl_FragColor.rgb=mix(gl_FragColor.rgb,uDust,ds*.44); }
    { float fw=texture2D(uFog,vW.xz/uN).r, ex=smoothstep(.03,.4,fw), vi=smoothstep(.52,.95,fw);
      vec3 c=gl_FragColor.rgb; float l=dot(c,vec3(.3,.59,.11));
      c=mix(vec3(l)*vec3(.95,.72,.66),c,.4+.6*vi)*mix(.34,1.,vi); gl_FragColor.rgb=mix(uDark,c,ex); }`;

  M.Renderer = class {
    constructor(canvas, overlay) {
      this.canvas = canvas; this.ov = overlay; this.g2 = overlay.getContext('2d');
      const r = this.r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
      r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.16;
      this.white = new T.DataTexture(new Uint8Array([255]), 1, 1, T.RedFormat); this.white.needsUpdate = true;
      this.U = { uFog: { value: this.white }, uN: { value: 1 }, uTime: { value: 0 }, uDark: { value: new T.Color(DARK) }, uScar: { value: this.white }, uBloom: { value: this.white }, uFront: { value: new T.Vector4(1, 0, -99, 50) }, uCell: { value: [0, 1, 2].map(() => new T.Vector4(0, 0, 0, 0)) }, uPeak: { value: 0 }, uNight: { value: 0 }, uDust: { value: new T.Color(0xc0693a) } };
      this.scene = new T.Scene(); this.scene.background = new T.Color(DARK);
      this.cam = new T.PerspectiveCamera(30, 1, 1, 260); this.view = { x: 40, z: 40, d: 30, pitch: .92, yaw: YAW, y: 0 }; this.shake = 0;
      this.hemi = new T.HemisphereLight(0xffe6d2, 0x6b4033, 1.3); this.sun = new T.DirectionalLight(0xffecd6, 3.1); this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -.0006; this.sun.shadow.normalBias = .035; this.scene.add(this.hemi, this.sun, this.sun.target);
      this.mat = this.patch(new T.MeshStandardMaterial({ vertexColors: true, roughness: .74, metalness: .1 }));
      this.ghostOk = this.patch(new T.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: .62, emissive: 0x0c6b5e, depthWrite: false })); this.ghostBad = this.patch(new T.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: .55, emissive: 0xb01208, depthWrite: false }));
      this.flat = new T.MeshBasicMaterial({ transparent: true, opacity: .95, depthWrite: false, toneMapped: false }); this.tint = new T.MeshBasicMaterial({ transparent: true, opacity: .34, depthWrite: false, toneMapped: false }); this.glow = new T.MeshBasicMaterial({ toneMapped: false });
      this.solid = new Batch(this.scene, this.mat, true); this.marks = new Batch(this.scene, this.flat); this.tiles = new Batch(this.scene, this.tint); this.beams = new Batch(this.scene, this.glow); this.gOk = new Batch(this.scene, this.ghostOk); this.gBad = new Batch(this.scene, this.ghostBad); this.soft = new Batch(this.scene, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, blending: T.AdditiveBlending })); this.halo = new Batch(this.scene, new T.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: T.AdditiveBlending, side: T.DoubleSide }));
      this.shapes(); this.particles(); this.curtain(); this.trauma = 0; this.freeze = 0; this.chunks = []; this.waits = []; this.corpses = []; this.rubble = []; this.pings = []; this.floats = []; this.teamRGB = M.COLORS.map(c => { const k = new T.Color(c.hex); return [k.r, k.g, k.b]; });
      this.m = new T.Matrix4(); this.m2 = new T.Matrix4(); this.m3 = new T.Matrix4(); this.e = new T.Euler(); this.q = new T.Quaternion(); this.v = new T.Vector3(); this.v2 = new T.Vector3(); this.one = new T.Vector3(1, 1, 1); this.pose = {};
      this.resize();
    }

    /** Teach a standard material about team colour, glow, plant sway and fog of war. */
    patch(mat) {
      mat.onBeforeCompile = s => {
        Object.assign(s.uniforms, this.U);
        s.vertexShader = 'attribute vec3 aux; varying vec3 vW; varying float vGlow; varying float vHit; uniform float uTime;\n' + s.vertexShader
          .replace('#include <color_vertex>', 'vColor = color; vGlow = aux.y; vHit = 0.;\n#ifdef USE_INSTANCING_COLOR\n { float fq = floor(instanceColor.r*.1+.001); vColor = mix(color, instanceColor-vec3(fq*10.,0.,0.), aux.x); vHit = mod(fq,2.); if(fq>1.5) vGlow *= .04; }\n#endif')
          .replace('#include <begin_vertex>', 'vec3 transformed = position;\n#ifdef USE_INSTANCING\n { vec3 ip = instanceMatrix[3].xyz; float w = uTime*1.6 + ip.x*.5 + ip.z*.35; transformed.x += (sin(w)+.4*sin(w*2.7))*aux.z; transformed.z += cos(w*.8)*aux.z*.7; }\n#endif')
          .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n { vec4 wq = vec4(transformed,1.);\n#ifdef USE_INSTANCING\n wq = instanceMatrix*wq;\n#endif\n vW = (modelMatrix*wq).xyz; }');
        s.fragmentShader = 'varying vec3 vW; varying float vGlow; varying float vHit; uniform sampler2D uFog; uniform float uN; uniform vec3 uDark;\n' + AIR + s.fragmentShader
          .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vGlow * (1.35+uNight*.9) + vec3(1.,.96,.9)*vHit*.42;')
          .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n' + FOW);
      };
      return mat;
    }

    /* ---------- helper shapes: rings, footprints, loads ---------- */
    shapes() {
      const ring = new T.RingGeometry(.86, 1, 28); ring.rotateX(-PI / 2); this.ring = ring; this.disc = new T.CircleGeometry(1, 20).rotateX(-PI / 2); this.quad = new T.PlaneGeometry(.94, .94).rotateX(-PI / 2); this.beam = new T.BoxGeometry(1, 1, 1); this.orb = new T.IcosahedronGeometry(1, 1); this.hoop = new T.RingGeometry(.9, 1, 32); this.pool = new T.RingGeometry(.001, 1, 24, 5).rotateX(-PI / 2); { const p = this.pool.attributes.position, a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) a[i * 3] = a[i * 3 + 1] = a[i * 3 + 2] = Math.pow(Math.max(0, 1 - Math.hypot(p.getX(i), p.getZ(i))), 2); this.pool.setAttribute('color', new T.BufferAttribute(a, 3)); } // light that fades to nothing at the rim this.plate = M.MODELS.kit(q => q.rb(.3, .07, .22, 0xffffff, { b: .02, team: 1 }));
      this.frames = [1, 2, 3, 4, 5].map(s => { const k = new M.MODELS.Kit(), L = .32 + s * .06, h = s / 2 + .08; for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(L, .03, .07, 0xffffff, { x: x * (h - L / 2), z: z * h }).box(.07, .03, L, 0xffffff, { x: x * h, z: z * (h - L / 2) }); return k.done(); });
      const k = M.MODELS.kit; this.load = { compute: k(q => q.box(.2, .2, .2, 0x2b4a55).box(.215, .05, .215, 0x9fe8ff, { glow: .8 }).box(.05, .215, .215, 0x9fe8ff, { glow: .8 })), wood: k(q => q.cyl(.05, .05, .36, 6, 0xd9542a, { rz: PI / 2 }).cyl(.05, .05, .36, 6, 0xf09a3a, { rz: PI / 2, y: .08, z: .03 })), rock: k(q => q.ico(.12, 0, 0x9aa8b1)), metal: k(q => q.oct(.12, 0xffd34a, { glow: .5 }).oct(.08, 0xf1f6f7, { x: .1, glow: .4 })), food: k(q => q.sph(.1, 0xffc928, { glow: .3, w: 7, h: 5 }).sph(.08, 0xff8f1f, { x: .11, glow: .3, w: 7, h: 5 })) };
      this.scaffold = [1, 2, 3, 4, 5].map(s => k(q => { const h = s / 2 - .1; for (const x of [-1, 1]) for (const z of [-1, 1]) q.box(.05, 1, .05, 0xf2b705, { x: x * h, y: .5, z: z * h }); for (const y of [.5, .98]) for (const z of [-1, 1]) q.box(h * 2, .03, .03, 0xf2b705, { y, z: z * h }).box(.03, .03, h * 2, 0xf2b705, { x: z * h, y }); }));
    }

    /* ---------- a new planet ---------- */
    setGame(G) {
      this.G = G; const m = G.map, N = m.N, W = m.W, F = m.F;
      if (this.ground) { this.scene.remove(this.ground); this.ground.geometry.dispose(); this.ground.material.dispose(); this.fogTex.dispose(); this.scarTex.dispose(); this.bloomTex.dispose(); }
      this.solid.clear(); this.halo.clear(); this.soft.clear(); this.chunks = []; this.waits = []; this.trauma = 0; this.netRef = null; this.corpses = []; this.rubble = []; this.pings = []; this.floats = []; this.flashes = []; this.pn = 0;
      const g = new T.BufferGeometry(), P = new Float32Array(W * W * 3), C = new Float32Array(W * W * 3), K = new Float32Array(W * W), I = new Uint32Array((W - 1) * (W - 1) * 6);
      const c = h => new T.Color(h), low = c(0x6b3a2c), sand = c(0x9c5b41), pale = c(0xc08a68), r0 = c(0x4a302c), r1 = c(0x7d483a), r2 = c(0xb98468), ice = c(0xf4e9e2), moss = c(0x9a7a34), out = new T.Color(), tmp = new T.Color(), n = M.noise2(m.seed + 77);
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
        const k = j * W + i, x = i / F, z = j / F, h = m.H[k], a = m.mask[k]; P[k * 3] = x; P[k * 3 + 1] = h; P[k * 3 + 2] = z;
        const v = n(x * .09, z * .09) * .5 + n(x * .4, z * .4) * .14; out.copy(low).lerp(sand, M.smooth(-1.3, .1, h + v)).lerp(pale, M.smooth(.1, 1.3, h + v * 1.4) * .75);
        const lu = m.lush[Math.min(N - 1, z | 0) * N + Math.min(N - 1, x | 0)]; out.lerp(moss, Math.min(.62, lu * .55) * (.75 + n(x * .8, z * .8) * .5));
        const rk = M.smooth(.1, .3, a); if (rk) { tmp.copy(r0).lerp(r1, M.smooth(.5, 3.2, h + v)).lerp(r2, M.smooth(3, 6.2, h + v)).lerp(ice, M.smooth(6.0, 7.2, h + v * 1.6)); out.lerp(tmp, rk); }
        C[k * 3] = out.r; C[k * 3 + 1] = out.g; C[k * 3 + 2] = out.b; K[k] = rk;
      }
      let q = 0; for (let j = 0; j < W - 1; j++) for (let i = 0; i < W - 1; i++) { const k = j * W + i; if ((i + j) & 1) { I[q++] = k; I[q++] = k + W; I[q++] = k + 1; I[q++] = k + 1; I[q++] = k + W; I[q++] = k + W + 1; } else { I[q++] = k; I[q++] = k + W; I[q++] = k + W + 1; I[q++] = k; I[q++] = k + W + 1; I[q++] = k + 1; } }
      g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('color', new T.BufferAttribute(C, 3)); g.setAttribute('rock', new T.BufferAttribute(K, 1)); g.setIndex(new T.BufferAttribute(I, 1)); g.computeVertexNormals();
      const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .95, metalness: 0 });
      mat.onBeforeCompile = s => {
        Object.assign(s.uniforms, this.U);
        s.vertexShader = 'attribute float rock; varying vec3 vW; varying float vR;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vW = position; vR = rock;');
        s.fragmentShader = 'varying vec3 vW; varying float vR; uniform sampler2D uFog, uScar, uBloom; uniform float uN; uniform vec3 uDark;\n' + NOISE + AIR + s.fragmentShader
          .replace('#include <color_fragment>', `#include <color_fragment>
            float n1=vn(vW.xz*.5), n2=vn(vW.xz*2.1+7.), n3=vn(vW.xz*8.), n4=vn(vW.xz*21.);
            diffuseColor.rgb *= .74+.24*n1+.2*n2+.12*n3+.1*n4;
            float rp=sin((vW.x*.7+vW.z*1.25)*5.2+n1*8.+n2*1.5)*.5+.5; diffuseColor.rgb *= mix(1.,.86+.24*rp,(1.-vR)*smoothstep(.4,.75,n1));
            float st=vn(vec2(vW.y*3.4+n1*1.3,(vW.x+vW.z)*.07)); diffuseColor.rgb *= mix(1.,.68+.62*st,vR);
            float peb=smoothstep(.83,.9,vn(vW.xz*5.3+3.)); diffuseColor.rgb *= 1.-.2*peb*(1.-vR);
            float bl=smoothstep(.2,.75,texture2D(uBloom,vW.xz/uN).r+n2*.3-.15)*(1.-vR); vec3 gr=mix(vec3(.07,.12,.035),vec3(.19,.25,.07),n3*.7+n1*.4); gr=mix(gr,vec3(.85,.34,.06),smoothstep(.87,.93,vn(vW.xz*6.7+11.))); diffuseColor.rgb=mix(diffuseColor.rgb,gr,bl*.74);
            diffuseColor.rgb *= 1.-.78*texture2D(uScar,vW.xz/uN).r;`)
          .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n { vec3 fn=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))); normal=normalize(mix(normal,fn,vR*.9)); }')
          .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n' + FOW);
      };
      this.ground = new T.Mesh(g, mat); this.ground.receiveShadow = true; this.ground.castShadow = true; this.scene.add(this.ground);
      this.fogCur = new Float32Array(N * N); this.fogArr = new Uint8Array(N * N); this.fogTex = new T.DataTexture(this.fogArr, N, N, T.RedFormat); this.fogTex.minFilter = this.fogTex.magFilter = T.LinearFilter; this.fogTex.unpackAlignment = 1;
      const tex = (a, w) => { const t = new T.DataTexture(a, w, w, T.RedFormat); t.minFilter = t.magFilter = T.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
      this.scar = new Uint8Array(N * N * SCAR * SCAR); this.scarTex = tex(this.scar, N * SCAR); this.bloomArr = new Uint8Array(N * N); this.bloomTex = tex(this.bloomArr, N); this.U.uScar.value = this.scarTex; this.U.uBloom.value = this.bloomTex;
      this.U.uFog.value = this.fogTex; this.U.uN.value = N; this.fog(true); this.buckets(); this.wallKey = '';
      this.decorB = this.grid(m.decor);
    }
    grid(list) { const w = Math.ceil(this.G.N / 8), b = Array.from({ length: w * w }, () => []); for (const n of list) b[(n.z >> 3) * w + (n.x >> 3)].push(n); return b; }
    buckets() { this.nodeB = this.grid(this.G.nodes); this.G.nodesDirty = false; }

    fog(now) {
      const G = this.G, N = G.N, v = G.vis, c = this.fogCur, a = this.fogArr, k = now ? 1 : .16; let ch = now;
      for (let i = 0; i < c.length; i++) { const t = v[i] === 2 ? 255 : v[i] ? 126 : 0, d = t - c[i]; if (d) { ch = true; c[i] = Math.abs(d) < 2 ? t : c[i] + d * k; a[i] = c[i]; } }
      if (ch) this.fogTex.needsUpdate = true;
    }

    /* ---------- camera ---------- */
    resize() {
      const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight, d = Math.min(devicePixelRatio || 1, 1.75);
      this.w = w; this.h = h; this.r.setPixelRatio(d); this.r.setSize(w, h, false); this.ov.width = w * d; this.ov.height = h * d; this.g2.setTransform(d, 0, 0, d, 0, 0); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    }
    aim() {
      const v = this.view, c = this.cam, y = M.heightAt(this.G.map, v.x, v.z); v.y += (y * .6 - v.y) * .08; const p = v.pitch, k = Math.cos(p) * v.d, s = this.shake;
      c.position.set(v.x + Math.sin(v.yaw) * k + (Math.random() - .5) * s * 1.6, v.y + Math.sin(p) * v.d + (Math.random() - .5) * s, v.z + Math.cos(v.yaw) * k); c.lookAt(v.x, v.y, v.z); c.updateMatrixWorld();
      const span = v.d * .62 + 6, q = span / 1024, L = this.sun, sx = Math.round(v.x / q) * q, sz = Math.round(v.z / q) * q; L.target.position.set(sx, 0, sz); this.sunAt(); L.position.set(sx + this.sx, this.sy, sz + 21); L.target.updateMatrixWorld();
      const S = L.shadow.camera; if (S.right !== span) { S.left = -span; S.right = span; S.top = span; S.bottom = -span; S.near = 1; S.far = 110; S.updateProjectionMatrix(); }
      // ground rectangle in view
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; this.corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const r = this.v.set(a, b, .5).unproject(c).sub(c.position).normalize(), t = r.y < -.02 ? Math.min(140, -c.position.y / r.y) : 140; const x = c.position.x + r.x * t, z = c.position.z + r.z * t; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); return [x, z]; });
      this.box = [x0 - 3, z0 - 3, x1 + 4, z1 + 4];
    }
    /** Where the light comes from: the sun crosses by day, a fixed moon takes over at night. */
    sunAt() { const A = this.G.atmos, d = A.still ? .7 : M.clamp(((A.phase + .083) % 1) / .667, 0, 1), k = A.sun; this.sx = M.lerp(-14, M.lerp(26, -26, d), k); this.sy = M.lerp(40, 20 + 22 * Math.sin(d * PI), k); }
    /** Shake the camera: amount 0..1, weaker with distance from what you are looking at. */
    jolt(x, z, amount) { const v = this.view, k = Math.max(0, 1 - Math.hypot(x - v.x, z - v.z) / (v.d * 1.2)); this.trauma = Math.min(1, this.trauma + amount * k * k); }
    later(t, fn) { this.waits.push({ t, fn }); }
    project(x, y, z) { const v = this.v2.set(x, y, z).project(this.cam); return [(v.x + 1) / 2 * this.w, (1 - v.y) / 2 * this.h, v.z]; }
    ray(px, py) { const c = this.cam, d = new T.Vector3(px / this.w * 2 - 1, 1 - py / this.h * 2, .5).unproject(c).sub(c.position).normalize(); return { o: c.position, d }; }
    /** Ground point under the pointer. */
    groundAt(px, py) {
      const { o, d } = this.ray(px, py), m = this.G.map; let t = Math.max(0, (o.y - 11) / -d.y), last = t;
      for (let i = 0; i < 400; i++) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (y <= M.heightAt(m, x, z)) { for (let a = last, b = t, k = 0; k < 12; k++) { const h = (a + b) / 2; if (o.y + d.y * h <= M.heightAt(m, o.x + d.x * h, o.z + d.z * h)) b = h; else a = h; t = b; } break; } last = t; t += .3; if (t > 260) break; }
      return { x: M.clamp(o.x + d.x * t, .5, this.G.N - .5), z: M.clamp(o.z + d.z * t, .5, this.G.N - .5) };
    }
    /** The unit, building or resource under the pointer. */
    pick(px, py) {
      const G = this.G; let best = null, bs = 1e9;
      for (const u of G.units) { if (!G.seen(u)) continue; const h = U[u.type].h, y = G.y(u.x, u.z), a = this.project(u.x, y + h * .5, u.z), b = this.project(u.x, y + h, u.z), r = Math.max(13, Math.abs(a[1] - b[1]) * 1.25, 380 * U[u.type].r / this.view.d * (this.h / 700)), d = Math.hypot(a[0] - px, a[1] - py); if (d < r && d / r < bs) { bs = d / r; best = u; } }
      if (best) return best;
      const { o, d } = this.ray(px, py), hit = (x0, y0, z0, x1, y1, z1) => { let a = 0, b = 1e9; for (const [p, v, l, h] of [[o.x, d.x, x0, x1], [o.y, d.y, y0, y1], [o.z, d.z, z0, z1]]) { const q = (l - p) / v, w = (h - p) / v; a = Math.max(a, Math.min(q, w)); b = Math.min(b, Math.max(q, w)); } return a <= b ? a : 1e9; };
      let bt = 1e9; for (const b of G.blds) if (b.seen) { const i = B[b.type].flat ? 0 : .12, t = hit(b.tx + i, b.y - .3, b.tz + i, b.tx + b.size - i, b.y + B[b.type].h * .85, b.tz + b.size - i) + (B[b.type].flat ? .5 : 0); if (t < bt) { bt = t; best = b; } }
      const g = this.groundAt(px, py), fx = g.x, fz = g.z; for (const n of G.nodes) if (Math.abs(n.x - fx) < 3.4 && Math.abs(n.z - fz) < 3.4 && (!G.fogOn || G.vis[n.tz * G.N + n.tx])) { const y = G.y(n.x, n.z), w = n.node === 'tree' ? .34 : .46, t = hit(n.x - w, y - .2, n.z - w, n.x + w, y + (n.node === 'tree' ? 1.7 : .8), n.z + w); if (t < bt) { bt = t; best = n; } }
      return best;
    }
    unitsIn(x0, y0, x1, y1) { const G = this.G; return G.units.filter(u => { if (!G.seen(u)) return false; const p = this.project(u.x, G.y(u.x, u.z) + U[u.type].h * .4, u.z); return p[2] < 1 && p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1; }); }

    /* ---------- drawing models ---------- */
    drawParts(bt, parts, base, P, c) {
      for (const p of parts) {
        const a = P && P[p.n]; let e;
        if (!a && !p.p[0] && !p.p[1] && !p.p[2]) e = base.elements;
        else { this.m2.identity(); if (a && (a.rx || a.ry || a.rz)) this.m2.makeRotationFromEuler(this.e.set(a.rx, a.ry, a.rz)); if (a && a.s) this.m2.scale(this.v.set(a.s, a.s, a.s)); const t = this.m2.elements; t[12] = p.p[0] + (a ? a.x : 0); t[13] = p.p[1] + (a ? a.y : 0); t[14] = p.p[2] + (a ? a.z : 0); e = this.m3.multiplyMatrices(base, this.m2).elements; }
        bt.push(p.g, e, c[0], c[1], c[2]);
      }
    }
    getPose(parts) { const P = this.pose; for (const p of parts) { const a = P[p.n] || (P[p.n] = {}); a.rx = a.ry = a.rz = a.x = a.y = a.z = a.s = 0; } return P; }
    setBase(x, y, z, dir, s = 1, tx = 0, tz = 0) { this.e.set(tx, dir, tz, 'YXZ'); this.q.setFromEuler(this.e); this.e.order = 'XYZ'; return this.m.compose(this.v.set(x, y, z), this.q, this.v2.set(s, s, s)); }

    drawUnit(u, al, dt) {
      const G = this.G, d = U[u.type], x = M.lerp(u.px, u.x, al), z = M.lerp(u.pz, u.z, al), bx = this.box; if (x < bx[0] || z < bx[1] || x > bx[2] || z > bx[3]) return;
      if (!G.seen(u)) return; const md = M.MODELS.units[u.type === 'feral' ? 'feral' : u.type], R = u._r || (u._r = { ph: Math.random() * 6, x, z, at: u.at, n: 0, puff: 0 });
      const mv = Math.hypot(x - R.x, z - R.z); R.ph += Math.min(mv, .5); R.x = x; R.z = z; if (u.at !== R.at) { R.at = u.at; R.n++; }
      const y = G.y(x, z), dir = u.pd + M.angDiff(u.pd, u.dir) * al; let tx = 0, tz = 0;
      if (d.r > .38) { const s = Math.sin(dir), c = Math.cos(dir), k = d.r; tx = -Math.atan2(G.y(x + s * k, z + c * k) - G.y(x - s * k, z - c * k), 2 * k) * .8; tz = Math.atan2(G.y(x + c * k, z - s * k) - G.y(x - c * k, z + s * k), 2 * k) * .8; }
      const P = this.getPose(md.parts); M.ANIM[md.k](P, { t: this.time, ph: R.ph, an: u.an, hit: G.time - u.at + al * M.DT, rof: d.rof, id: u.id, n: R.n, big: md.big });
      const since = G.time - u.at + al * M.DT, kick = (d.proj === 'shell' || d.proj === 'bomb' || d.proj === 'orb' || d.proj === 'rail') && since < .15 ? .12 * (1 - since / .15) * (1 + d.r) : 0, hop = u.fly > 0 ? Math.sin((1 - u.fly / .9) * PI) * 1.5 : 0;
      const base = this.setBase(x - Math.sin(dir) * kick, y + hop, z - Math.cos(dir) * kick, dir, 1.12, tx + (hop ? u.fly * 5 : 0), tz), tc = u.team < 0 ? [.4, .25, .15] : this.teamRGB[u.team], ago = G.time - (u.hurt === undefined ? -99 : u.hurt) + al * M.DT, fl = u.hurt !== undefined && u.hurt !== R.hurt && this.time - (R.fl || -9) > .45 ? (R.fl = this.time) : R.fl, c = fl !== undefined && this.time - fl < .07 ? [tc[0] + 10, tc[1], tc[2]] : tc; R.hurt = u.hurt;
      if (d.f === 'quorum' && ago < .4) this.shield(u, d, x, y, z, ago); if (this.night > .25 && d.cls.includes('machine') && d.r > .38) { const q = this.night * .3; this.soft.push(this.pool, this.setBase(x + Math.sin(dir) * (d.r + 1.1), G.y(x + Math.sin(dir) * (d.r + 1.1), z + Math.cos(dir) * (d.r + 1.1)) + .09, z + Math.cos(dir) * (d.r + 1.1), 0, 1.5).elements, q, q * .8, q * .5); } this.drawParts(this.solid, md.parts, base, P, c);
      if (u.carry.n > 1.5 && this.load[u.carry.res]) { this.m2.makeTranslation(0, d.f === 'terra' ? .6 : .58, d.f === 'terra' ? -.36 : -.24); this.solid.push(this.load[u.carry.res], this.m3.multiplyMatrices(base, this.m2).elements, 1, 1, 1); }
      if (u.an === 1 && d.r > .38 && (R.puff += dt * d.spd) > .55) { R.puff = 0; this.puff(x - Math.sin(dir) * d.r, y + .08, z - Math.cos(dir) * d.r, 1, { c: [.72, .42, .27], s: .16 + d.r * .3, g: .5 + d.r * .5, life: .9, a: .34, v: .25, up: .25 }); }
      if (u.hp < G.stat(u).hp * .4 && d.cls.includes('machine') && Math.random() < dt * 7) this.puff(x, y + d.h * .6, z, 1, { c: [.13, .11, .11], s: .14, g: .5, life: 1.1, a: .5, v: .1, up: .9 });
    }

    /** Hard-light shield: a ring runs over the sphere from the point of impact. It shatters at 70% health. */
    shield(u, d, x, y, z, ago) {
      const f = u.hp / this.G.stat(u).hp, was = u._sh; u._sh = f; if (f < .7) { if (was >= .7) { this.puff(x, y + d.h * .5, z, 14, { c: ICE, s: .11, life: .6, a: 1, v: 2.4, up: 1.6, gr: 1, glow: 1 }); this.puff(x, y + d.h * .5, z, 1, { c: [1, 1, 1], s: d.r * 5, g: 2, life: .12, a: .9, glow: 1 }); } return; }
      const R = Math.max(d.r * 1.5, d.h * .62), cy = y + d.h * .5, k = Math.min(1, ago / .35), fade = (1 - k) * (1 - k), th = k * 2.5, l = Math.hypot(u.hdx || 0, u.hdz || 0) || 1, nx = -(u.hdx || 0) / l, nz = u.hdx || u.hdz ? -(u.hdz || 0) / l : -1, r = R * Math.sin(th);
      this.q.setFromUnitVectors(this.v.set(0, 0, 1), this.v2.set(nx, 0, nz)); this.halo.push(this.hoop, this.m.compose(this.v.set(x + nx * R * Math.cos(th), cy, z + nz * R * Math.cos(th)), this.q, this.v2.set(r, r, r)).elements, ICE[0] * fade, ICE[1] * fade, ICE[2] * fade);
      const g = fade * .16; this.halo.push(this.orb, this.setBase(x, cy, z, 0, R).elements, ICE[0] * g, ICE[1] * g, ICE[2] * g);
    }

    drawBuilding(b, dt) {
      const G = this.G, bx = this.box, h = B[b.type].h; if (!b.seen || b.x < bx[0] - 2 || b.z < bx[1] - 2 || b.x > bx[2] + 2 || b.z > bx[3] + 2) return;
      const f = G.teams[b.team].faction, parts = M.MODELS[f][b.type], dim = b.done && M.POWER[b.type] && M.POWER[b.type].need && b.fed < .98 && (b.fed < .05 || Math.sin(this.time * 31 + b.id) + Math.sin(this.time * 13.7 + b.id * 2) > b.fed * 4 - 2), tc = this.teamRGB[b.team], c = dim ? [tc[0] + 20, tc[1], tc[2]] : tc, y = b.y - (1 - b.prog) * (h + .15), live = !G.fogOn || G.near4(b);
      if (b.type === 'wall' || b.type === 'tube') { this.drawWall(b, parts, y, c); return; }
      const P = this.getPose(parts), t = this.time; if (P.spin) { P.spin.ry = t * .7 + b.id; } if (P.spin2) P.spin2.ry = -t * 1.1; if (P.bob) { P.bob.y = Math.sin(t * 1.6 + b.id) * .1; P.bob.ry = t * .8; } if (P.pulse) P.pulse.s = 1 + Math.pow(Math.max(0, Math.sin(t * 2.6 + b.id)), 6) * .12;
      if (P.aim) { const w = b.tgt ? b.aim : b.id + Math.sin(t * .4 + b.id) * 1.2; b._a = (b._a || 0) + M.angDiff(b._a || 0, w) * .15; P.aim.ry = b._a; P.aim.z = 0; }
      if (b.type === 'solar' && b.done && G.atmos.sun > .2 && f !== 'vorr' && Math.random() < dt * .25) this.puff(b.x + Math.random() - .5, b.y + .75, b.z + Math.random() - .5, 1, { c: [1, .97, .85], s: .2, g: .5, life: .25, a: .9, glow: 1 });
      if (b.type === 'reactor' && b.done && live && Math.random() < dt * 7) this.puff(b.x + (f === 'terra' ? -.35 : 0), b.y + 1.9, b.z + (f === 'terra' ? -.3 : 0), 1, f === 'terra' ? { c: [.86, .84, .8], s: .5, g: .7, life: 2.4, a: .22, v: .15, up: .9 } : { c: f === 'vorr' ? [1, .5, .15] : ICE, s: .1, life: 1.2, a: .9, v: .5, up: 1, glow: 1 });
      let rot = 0, ps = parts; if (b.type === 'gate') { rot = b._rot || 0; if (b._open) ps = parts.slice(0, 1); }
      this.drawParts(this.solid, ps, this.setBase(b.x, y, b.z, rot), P, c);
      if (!b.done) { this.solid.push(this.scaffold[b.size - 1], this.m.compose(this.v.set(b.x, b.y, b.z), this.q.identity(), this.v2.set(1, Math.max(.5, h * .8), 1)).elements, 1, 1, 1); if (b.nb && Math.random() < dt * 14) { const s = b.size / 2; this.puff(b.x + (Math.random() - .5) * b.size, b.y + Math.random() * .8, b.z + (Math.random() - .5) * b.size, 1, { c: [1, .75, .3], s: .05, g: -.03, life: .5, a: 1, v: 1.2, up: 1.4, glow: 1, gr: 4 }); this.puff(b.x + (Math.random() - .5) * b.size, b.y, b.z + s, 1, { c: [.7, .42, .28], s: .3, g: .6, life: 1, a: .3, v: .3, up: .3 }); } }
      else if (live && b.hp < b.max * .6) { const hurt = 1 - b.hp / b.max; if (Math.random() < dt * 9 * hurt) this.puff(b.x + (Math.random() - .5) * b.size * .7, b.y + h * .6, b.z + (Math.random() - .5) * b.size * .7, 1, { c: [.12, .1, .1], s: .3, g: .8, life: 1.8, a: .5, v: .15, up: 1.1 }); if (hurt > .6 && Math.random() < dt * 14) this.puff(b.x + (Math.random() - .5) * b.size * .7, b.y + h * .35, b.z + (Math.random() - .5) * b.size * .7, 1, { c: [1, .45, .1], s: .26, g: -.18, life: .6, a: .9, v: .2, up: 1.3, glow: 1 }); }
      else if (live && b.type === 'factory' && b.queue.length && Math.random() < dt * 5) this.puff(b.x - 1.12, b.y + 2, b.z - (Math.random() < .5 ? .8 : .3), 1, { c: [.75, .7, .66], s: .16, g: .5, life: 1.5, a: .3, v: .1, up: .9 });
    }
    drawWall(b, parts, y, c) {
      this.drawParts(this.solid, parts.slice(0, 1), this.setBase(b.x, y, b.z, 0), null, c);
      for (let i = 0; i < 4; i++) if (b._w & (1 << i)) this.drawParts(this.solid, parts.slice(1), this.setBase(b.x, y, b.z, i * PI / 2), null, c);
    }
    walls() {
      const G = this.G; let key = 0; for (const b of G.blds) if (b.size === 1) key = (key * 31 + b.id) | 0;
      if (key !== this.wallKey) { this.wallKey = key; const w = (x, z) => { const e = G.ent(G.occ[z * G.N + x]); return e && e.kind === 'b' && (e.type === 'wall' || e.type === 'gate' || e.type === 'tower'); }; for (const b of G.blds) if (b.type === 'wall' || b.type === 'gate') { b._w = (w(b.tx, b.tz + 1) ? 1 : 0) | (w(b.tx + 1, b.tz) ? 2 : 0) | (w(b.tx, b.tz - 1) ? 4 : 0) | (w(b.tx - 1, b.tz) ? 8 : 0); b._rot = (b._w & 5) && !(b._w & 10) ? PI / 2 : 0; } }
      if (G.grid.nets !== this.netRef) { // tubes join whatever they touch
        this.netRef = G.grid.nets; const g = G.grid, own = (k, t) => { const e = g.at[k] && G.ent(g.at[k]); return e && e.team === t; };
        for (const b of G.blds) if (b.type === 'tube') { const k = b.tz * G.N + b.tx; b._w = (own(k + G.N, b.team) ? 1 : 0) | (own(k + 1, b.team) ? 2 : 0) | (own(k - G.N, b.team) ? 4 : 0) | (own(k - 1, b.team) ? 8 : 0); }
      }
      if (G.tick % 6 === 0) for (const b of G.blds) if (b.type === 'gate') { b._open = false; G.near(b.x, b.z, 1.5, u => { if (u.team === b.team) b._open = true; }); }
    }

    drawNature() {
      const G = this.G, w = Math.ceil(G.N / 8), b = this.box, X0 = Math.max(0, b[0] >> 3), X1 = Math.min(w - 1, b[2] >> 3), Z0 = Math.max(0, b[1] >> 3), Z1 = Math.min(w - 1, b[3] >> 3), e = this.m.elements, D = M.MODELS.nature, N = G.N, F = this.fogCur, far = this.view.d > 40;
      const put = (g, x, y, z, r, s, sy) => { const c = Math.cos(r) * s, q = Math.sin(r) * s; e[0] = c; e[1] = 0; e[2] = -q; e[3] = 0; e[4] = 0; e[5] = sy; e[6] = 0; e[7] = 0; e[8] = q; e[9] = 0; e[10] = c; e[11] = 0; e[12] = x; e[13] = y; e[14] = z; e[15] = 1; this.solid.push(g, e, 1, 1, 1); };
      for (let a = Z0; a <= Z1; a++) for (let c = X0; c <= X1; c++) {
        for (const n of this.nodeB[a * w + c]) {
          if (n.amt <= 0 || !F[n.tz * N + n.tx] || n.x < b[0] || n.x > b[2] || n.z < b[1] || n.z > b[3]) continue; const y = n._y === undefined ? n._y = G.y(n.x, n.z) : n._y, k = n.node === 'tree' ? 1 : n.node === 'carcass' ? 1.1 : .62 + .48 * n.amt / n.max;
          const set = D[n.node], g = n.node === 'tree' ? set[n.sp % 5][n.id % 2] : set[(n.sp + n.id) % set.length]; put(g, n.x, y, n.z, n.rot, n.sc * k, n.sc * k);
        }
        if (!far) for (const n of this.decorB[a * w + c]) { const t = (n.z | 0) * N + (n.x | 0); if (!F[t] || G.occ[t] || n.x < b[0] || n.x > b[2] || n.z < b[1] || n.z > b[3]) continue; put(D.decor[n.sp], n.x, n._y === undefined ? n._y = G.y(n.x, n.z) : n._y, n.z, n.rot, n.sc, n.sc); }
      }
    }

    /* ---------- particles: one draw call ---------- */
    particles() {
      const n = this.pmax = 6000, g = this.pg = new T.BufferGeometry(); this.pp = new Float32Array(n * 3); this.pc = new Float32Array(n * 4); this.ps = new Float32Array(n * 2); this.pd = Array.from({ length: n }, () => ({})); this.pn = 0;
      g.setAttribute('position', new T.BufferAttribute(this.pp, 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('col', new T.BufferAttribute(this.pc, 4).setUsage(T.DynamicDrawUsage)); g.setAttribute('sz', new T.BufferAttribute(this.ps, 2).setUsage(T.DynamicDrawUsage));
      const m = this.pm = new T.ShaderMaterial({ uniforms: { uH: { value: 800 } }, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
        vertexShader: 'attribute vec4 col; attribute vec2 sz; varying vec4 vC; varying float vG; uniform float uH; void main(){ vC=col; vG=sz.y; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=sz.x*uH/-p.z; }',
        fragmentShader: 'varying vec4 vC; varying float vG; void main(){ vec2 q=gl_PointCoord-.5; float d=length(q)*2., a=smoothstep(1.,.15,d)*vC.a; if(a<.01) discard; gl_FragColor=vec4(vC.rgb*a*(1.+vG*.8), a*(1.-vG*.85)); }' });
      this.points = new T.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = 5; this.scene.add(this.points);
    }
    /** c colour, s size, g growth/s, life, a alpha, v spread speed, up, gr gravity, glow, wx/wz wind */
    puff(x, y, z, n, o) {
      for (let i = 0; i < n; i++) { if (this.pn >= this.pmax) return; const p = this.pd[this.pn++], a = Math.random() * 6.283, v = (o.v || 0) * (.4 + Math.random() * .8); p.x = x; p.y = y; p.z = z; p.vx = Math.cos(a) * v + (o.wx || 0); p.vz = Math.sin(a) * v + (o.wz || 0); p.vy = (o.up || 0) * (.6 + Math.random() * .8); p.gr = o.gr ? GRAV : 0; p.l = p.L = o.life * (.7 + Math.random() * .6); if (p.gr) { p.vx *= .5; p.vz *= .5; p.l = p.L = Math.max(p.l, Math.min(3, 1.9 * p.vy / GRAV)); } p.s = o.s * (.7 + Math.random() * .6); p.g = o.g || 0; p.c = o.c; p.a = o.a; p.w = o.glow || 0; }
    }
    tickParticles(dt) {
      let i = 0; while (i < this.pn) {
        const p = this.pd[i]; p.l -= dt; if (p.l <= 0) { this.pn--; this.pd[i] = this.pd[this.pn]; this.pd[this.pn] = p; continue; }
        p.vy -= p.gr * dt; const k = Math.exp(-dt * 1.4); if (!p.gr) { p.vx *= k; p.vy *= k; p.vz *= k; } p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.gr && p.vy < 0) { const gy = this.G.y(p.x, p.z) + .04; if (p.y < gy) { p.y = gy; p.vy *= -.35; p.vx *= .5; p.vz *= .5; } } p.s = Math.max(.01, p.s + p.g * dt);
        const j = i * 3, q = i * 4, f = p.l / p.L; this.pp[j] = p.x; this.pp[j + 1] = p.y; this.pp[j + 2] = p.z; this.pc[q] = p.c[0]; this.pc[q + 1] = p.c[1]; this.pc[q + 2] = p.c[2]; this.pc[q + 3] = p.a * Math.min(1, f * 1.6) * Math.min(1, (1 - f) * 8 + .25); this.ps[i * 2] = p.s; this.ps[i * 2 + 1] = p.w; i++;
      }
      this.pg.setDrawRange(0, this.pn); for (const k of ['position', 'col', 'sz']) this.pg.attributes[k].needsUpdate = true; this.pm.uniforms.uH.value = this.h * this.r.getPixelRatio() / (2 * Math.tan(this.cam.fov * PI / 360));
    }
    boom(x, y, z, k) {
      this.puff(x, y, z, Math.round(8 * k), { c: [1, .55, .15], s: .4 * k, g: .5, life: .4, a: 1, v: 2 * k, up: 1.6, glow: 1 }); this.puff(x, y, z, 2, { c: [1, .9, .6], s: 1.1 * k, g: 1, life: .16, a: 1, glow: 1 });
      this.puff(x, y, z, Math.round(7 * k), { c: [.2, .15, .14], s: .4 * k, g: .9, life: 1.5, a: .55, v: 1.1 * k, up: 1.2 }); this.puff(x, y, z, Math.round(9 * k), { c: [1, .7, .25], s: .07, g: -.02, life: .8, a: 1, v: 3.4 * k, up: 3.6, gr: 8, glow: 1 }); this.puff(x, y, z, Math.round(6 * k), { c: [.68, .38, .24], s: .5 * k, g: 1.1, life: 1.2, a: .4, v: 2 * k, up: .4 });
    }

    /* ---------- debris that tumbles in low gravity ---------- */
    shards(x, y, z, n, o) { for (let i = 0; i < n && this.chunks.length < 260; i++) { const a = Math.random() * 6.283, v = o.v * (.3 + Math.random()); this.chunks.push({ x, y, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: o.up * (.5 + Math.random() * .8), rx: Math.random() * 6, ry: Math.random() * 6, wx: (Math.random() - .5) * 9, wy: (Math.random() - .5) * 9, s: o.s * (.5 + Math.random()), c: o.c[(Math.random() * o.c.length) | 0], t: 0, hot: o.hot && Math.random() < .5 }); } }
    drawChunks(dt) {
      this.chunks = this.chunks.filter(c => (c.t += dt) < 8);
      for (const c of this.chunks) {
        c.vy -= GRAV * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.rx += c.wx * dt; c.ry += c.wy * dt; const g = this.G.y(c.x, c.z) + .05;
        if (c.y < g && c.t < 6.5) { c.y = g; if (c.vy < -.5) this.puff(c.x, g, c.z, 1, { c: [.72, .42, .27], s: .16, g: .5, life: .7, a: .35, v: .3, up: .2 }); c.vy = Math.abs(c.vy) > .3 ? -c.vy * .4 : 0; c.vx *= .55; c.vz *= .55; c.wx *= .4; c.wy *= .4; }
        if (c.hot && c.t < 2.2 && Math.random() < dt * 14) this.puff(c.x, c.y, c.z, 1, { c: [.2, .16, .14], s: .1, g: .35, life: .9, a: .4, up: .3 });
        this.e.set(c.rx, c.ry, 0); this.q.setFromEuler(this.e); this.solid.push(this.plate, this.m.compose(this.v.set(c.x, c.y - Math.max(0, c.t - 6.5) * .2, c.z), this.q, this.v2.set(c.s, c.s, c.s)).elements, ...c.c);
      }
    }
    /** Burn a permanent mark into the sand. r in tiles, k strength 0..1. */
    scorch(x, z, r, k) {
      const W = this.G.N * SCAR, a = this.scar, R = r * SCAR, cx = x * SCAR, cz = z * SCAR;
      for (let j = Math.max(0, (cz - R) | 0); j <= Math.min(W - 1, cz + R); j++) for (let i = Math.max(0, (cx - R) | 0); i <= Math.min(W - 1, cx + R); i++) { const d = Math.hypot(i - cx, j - cz) / R, n = .75 + .25 * Math.sin(Math.atan2(j - cz, i - cx) * 7 + x * 3); if (d < n) { const q = j * W + i; a[q] = Math.min(235, a[q] + k * 255 * Math.pow(1 - d / n, .6)); } }
      this.scarred = true;
    }
    /** A short burn along the way a beam was travelling. */
    streak(x, z, dx, dz) { const l = Math.hypot(dx, dz) || 1; for (let i = -2; i <= 2; i++) this.scorch(x + dx / l * i * .13, z + dz / l * i * .13, .13, .3); }

    /* ---------- weather and daylight ---------- */
    /** The storm front: three sheets of blowing dust, twelve units high. */
    curtain() {
      const mat = new T.ShaderMaterial({ uniforms: { uTime: this.U.uTime, uN: this.U.uN, uDust: this.U.uDust, uA: { value: 0 } }, transparent: true, depthWrite: false, side: T.DoubleSide,
        vertexShader: 'varying vec2 vU; varying vec3 vP; void main(){ vU=uv; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
        fragmentShader: 'varying vec2 vU; varying vec3 vP; uniform float uTime,uN,uA; uniform vec3 uDust;\n' + NOISE + 'void main(){ if(vP.x<0.||vP.z<0.||vP.x>uN||vP.z>uN) discard; vec2 p=vec2(vU.x*64.,vP.y*.34); float n=vn(p+vec2(uTime*.5,-uTime*.9))*.6+vn(p*2.7+vec2(-uTime*1.1,uTime*.5))*.4; float top=1.-smoothstep(.35,1.,vU.y+(.5-n)*.55); float a=uA*top*smoothstep(.15,.75,n+.25*(1.-vU.y)); a*=smoothstep(0.,.16,vU.y+(n-.5)*.16); gl_FragColor=vec4(uDust*(.8+.7*n),a);\n#include <colorspace_fragment>\n}' });
      this.sheets = [0, 1, 2].map(() => { const m = new T.Mesh(new T.PlaneGeometry(1, 1), mat); m.visible = false; m.frustumCulled = false; m.renderOrder = 4; this.scene.add(m); return m; }); this.sheetMat = mat;
    }
    weather(dt) {
      const G = this.G, A = G.atmos, f = A.s.front, v = this.view, N = G.N, b = this.box, here = A.dust(v.x, v.z); this.here = M.lerp(this.here || 0, here, Math.min(1, dt * 2)); const sun = A.sun, k = this.here, low = 1 - Math.abs(sun * 2 - 1); this.night = 1 - sun;
      this.sun.intensity = M.lerp(.95, 3.1, sun) * (1 - k * .5); this.hemi.intensity = M.lerp(.8, 1.25, sun) + k * .25; const C = this.tmpC || (this.tmpC = [0xa9cbd8, 0xffecd6, 0xff8a45, 0x7f9fae, 0xffe6d2, 0xc0693a].map(h => new T.Color(h)));
      this.sun.color.copy(C[0]).lerp(C[1], sun).lerp(C[2], low * .6); this.hemi.color.copy(C[3]).lerp(C[4], sun); this.U.uNight.value = this.night; this.U.uDust.value.copy(C[5]).multiplyScalar(.32 + .68 * sun);
      if (f) this.U.uFront.value.set(f.cx, f.cz, f.head, f.w); this.U.uPeak.value = f ? f.peak : 0;
      for (let i = 0; i < 3; i++) { const c = A.s.cells[i]; if (c) this.U.uCell.value[i].set(c.x, c.z, c.r, c.D * Math.min(1, c.t, (c.max - c.t) * 1.5 + .1)); else this.U.uCell.value[i].set(0, 0, 0, 0); }
      const on = f && f.head > f.end - N * (Math.abs(f.cx) + Math.abs(f.cz)) - 6 && f.head < f.end + 8; this.sheetMat.uniforms.uA.value = f ? .45 + .5 * f.peak : 0;
      this.sheets.forEach((m, i) => { m.visible = !!on; if (!on) return; const h = f.head - .5 - i * 2.6, mid = N / 2 * (f.cx + f.cz), H = 12 + i * 2; m.scale.set(N * 1.6, H, 1); m.position.set(N / 2 + f.cx * (h - mid), H / 2 - 1.5, N / 2 + f.cz * (h - mid)); m.rotation.y = Math.atan2(f.cx, f.cz); });
      if (f || A.s.cells.length) for (let i = 0; i < 14; i++) { const x = b[0] + Math.random() * (b[2] - b[0]), z = b[1] + Math.random() * (b[3] - b[1]), d = A.dust(x, z); if (d > .05 && Math.random() < d * dt * 60) this.puff(x, 1 + Math.random() * 4, z, 1, { c: [.86 * (.3 + .7 * sun), .5 * (.3 + .7 * sun), .3 * (.35 + .65 * sun)], s: .8 + Math.random(), g: 1.5, life: 1.5, a: .14 * d, wx: f ? f.cx * 9 : 5, wz: f ? f.cz * 9 : -4 }); }
      // living ground
      if ((this.bf = (this.bf | 0) + 1) % 5 === 0 && G.living) { const a = this.bloomArr, m = G.bloom, me = G.o.human + 1, F = G.fogOn; let ch = false; for (let i = 0; i < a.length; i++) { if (F && m[i] !== me && G.vis[i] !== 2) continue; const t = m[i] ? 255 : 0, d = t - a[i]; if (d) { a[i] += Math.abs(d) < 9 ? d : d * .1; ch = true; } } if (ch) this.bloomTex.needsUpdate = true; }
      if (this.scarred && this.bf % 3 === 0) { this.scarTex.needsUpdate = true; this.scarred = false; }
    }

    /** Turn simulation events into visible effects. */
    effect(e) {
      const G = this.G; if (e.type === 'ping') { this.pings.push({ x: e.x, z: e.z, t: 0, c: e.c }); return; }
      if (e.type === 'drop' && e.team === G.o.human) { this.floats.push({ x: e.x, z: e.z, y: G.y(e.x, e.z) + 1.2, t: 0, res: e.res, n: e.n }); return; }
      if (e.type === 'redwind') this.jolt(e.x, e.z, .5);
      if (!e.x) return; const vis = !G.fogOn || G.vis[(e.z | 0) * G.N + (e.x | 0)] === 2; if (!vis && e.type !== 'raze') return; const y = G.y(e.x, e.z);
      if (e.type === 'shot') { const q = 1 + this.night * .6, c = e.proj === 'acid' ? [.75, .95, .2] : e.proj === 'arc' || e.proj === 'rail' || e.proj === 'orb' ? ICE : [1, .8, .4]; this.puff(e.x, e.y, e.z, e.proj === 'shell' || e.proj === 'bomb' ? 4 : 1, { c, s: .28 * q, g: -.4, life: .14, a: 1, v: .5, glow: 1 }); if (this.night > .3 && e.proj !== 'acid') { const l = this.night * .35; this.flashes.push({ x: e.x, y: y + .1, z: e.z, c: [c[0] * l, c[1] * l, c[2] * l], r: 1.3, t: 0 }); } if (e.proj === 'bomb') this.puff(e.x, e.y, e.z, 6, { c: [.75, .7, .66], s: .3, g: .9, life: .9, a: .4, v: .8, up: .8 }); }
      else if (e.type === 'impact') {
        if (e.proj === 'bomb' || e.proj === 'boulder' || e.proj === 'orb') { this.boom(e.x, y + .2, e.z, 1.15); this.jolt(e.x, e.z, .3); this.scorch(e.x, e.z, 1.3, .55); this.shards(e.x, y + .2, e.z, 4, { v: 1.3, up: 2.6, s: .45, c: [[.42, .22, .15], [.55, .32, .2]] }); }
        else if (e.proj === 'shell') { this.boom(e.x, y + .4, e.z, .42); this.jolt(e.x, e.z, .08); this.scorch(e.x, e.z, .5, .35); }
        else if (e.proj === 'acid') { this.puff(e.x, y + .5, e.z, 6, { c: [.72, .9, .15], s: .14, g: .1, life: .45, a: .85, v: 1, up: 1, gr: 5, glow: .5 }); if (Math.random() < .5) this.scorch(e.x, e.z, .28, .16); }
        else { this.puff(e.x, y + .5, e.z, e.proj === 'rail' ? 8 : 5, { c: e.proj === 'laser' ? [.5, 1, .92] : ICE, s: .08, life: .25, a: 1, v: 1.6, up: .8, gr: 4, glow: 1 }); if (Math.random() < .6) this.streak(e.x, e.z, e.dx, e.dz); }
      }
      else if (e.type === 'melee') { this.puff(e.x, y + .55, e.z, e.big ? 7 : 4, { c: [1, .72, .36], s: e.big ? .12 : .08, life: .28, a: 1, v: 1.7, up: 1, gr: 5, glow: .8 }); if (e.big) this.puff(e.x, y + .1, e.z, 4, { c: [.7, .42, .28], s: .35, g: .9, life: .8, a: .4, v: 1, up: .3 }); }
      else if (e.type === 'work') { const c = { wood: [1, .55, .2], rock: [.72, .8, .86], metal: [1, .85, .35], food: [1, .75, .2], build: [1, .8, .35] }[e.res] || [1, .7, .3]; this.puff(e.x, y + .5, e.z, 3, { c, s: .075, life: .5, a: 1, v: .9, up: 1.5, gr: 6, glow: e.res === 'metal' || e.res === 'build' ? 1 : 0 }); }
      else if (e.type === 'die') { const d = U[e.unit]; if (d.role === 'titan') this.fall(e, y, d); if (d.cls.includes('machine')) { this.boom(e.x, y + .4, e.z, .5 + d.r); this.scorch(e.x, e.z, .5 + d.r, .5); this.shards(e.x, y + .4, e.z, d.r > .38 ? 6 : 2, { v: 1.3, up: 2.4, s: .6 + d.r * .5, hot: true, c: [[.3, .31, .32], [.62, .62, .6], this.teamRGB[Math.max(0, e.team)]] }); if (d.r > .38 && d.role !== 'titan') this.jolt(e.x, e.z, .25); } else this.puff(e.x, y + .3, e.z, 5, { c: e.team >= 0 && d.f === 'terra' ? [.85, .85, .82] : [.65, .75, .2], s: .2, g: .4, life: .6, a: .6, v: .7, up: .6 }); this.corpses.push({ u: e.unit, team: e.team, x: e.x, z: e.z, dir: e.dir, t: 0, side: Math.random() < .5 ? -1 : 1 }); }
      else if (e.type === 'felled') this.corpses.push({ tree: 1, sp: e.sp, id: e.id, sc: e.sc, x: e.x, z: e.z, dir: e.rot, t: 0, side: 1 });
      else if (e.type === 'raze' && e.b === 'tube') { if (vis) this.vent(e.x, y, e.z); }
      else if (e.type === 'driver') {
        const n = e.len; this.jolt(e.x, e.z, 1); this.freeze = Math.max(this.freeze, .05); this.flashes.push({ x: e.x + e.dx * n / 2, y: y + 1.4, z: e.z + e.dz * n / 2, beam: [Math.atan2(e.dx, e.dz), n], c: [1.6, 1, .45], r: .2, t: 0 });
        for (let i = 1; i < n; i += .5) { const x = e.x + e.dx * i, z = e.z + e.dz * i, gy = G.y(x, z); this.scorch(x, z, .8, .5); this.puff(x, gy + .2, z, 3, { c: [.75, .45, .28], s: .5, g: 1.3, life: 1.3, a: .45, v: 1.2, up: .9 }); this.puff(x, gy + .6, z, 2, { c: [1, .75, .3], s: .1, life: .6, a: 1, v: 2, up: 2.4, gr: 1, glow: 1 }); if (i % 2 < .5) this.shards(x, gy + .2, z, 2, { v: 1.4, up: 2.8, s: .5, c: [[.42, .22, .15], [.55, .32, .2]] }); }
      }
      else if (e.type === 'charge') for (let i = 0; i < 24; i++) this.later(i * .1, () => { const u = G.ent(e.id); if (u) this.puff(u.x + Math.sin(u.dir) * 1.9, G.y(u.x, u.z) + 2.1, u.z + Math.cos(u.dir) * 1.9, 2, { c: [1, .75, .3], s: .12 + i * .012, g: -.1, life: .3, a: 1, v: .5, glow: 1 }); });
      else if (e.type === 'fork' || e.type === 'merge') { this.puff(e.x, y + 1.6, e.z, 40, { c: ICE, s: .12, life: .9, a: 1, v: e.type === 'fork' ? 5 : 2.5, up: 1.4, glow: 1 }); this.puff(e.x, y + 1.6, e.z, 1, { c: [1, 1, 1], s: 4, g: 2, life: .2, a: .8, glow: 1 }); this.jolt(e.x, e.z, .4); }
      else if (e.type === 'raze' && (vis || e.vis)) { this.scorch(e.x, e.z, e.size * .62, .6); this.shards(e.x, y + .5, e.z, e.size * 4, { v: 1.5, up: 2.6, s: .9, hot: true, c: [[.35, .33, .32], [.7, .68, .64], this.teamRGB[e.team]] }); if (e.b === 'reactor') { this.freeze = .08; for (let i = 0; i < 7; i++) this.later(i * .07, () => this.boom(e.x + (Math.random() - .5) * 5, y + Math.random() * 2, e.z + (Math.random() - .5) * 5, 2)); this.scorch(e.x, e.z, 4.5, .7); this.jolt(e.x, e.z, 1); } for (let i = 0; i < e.size * 2; i++) this.boom(e.x + (Math.random() - .5) * e.size, y + Math.random() * 1.2, e.z + (Math.random() - .5) * e.size, .7 + e.size * .12); this.jolt(e.x, e.z, .25 + .1 * e.size); for (let i = 0; i < e.size * 4; i++) this.rubble.push({ x: e.x + (Math.random() - .5) * e.size * .9, z: e.z + (Math.random() - .5) * e.size * .9, r: Math.random() * 6, s: .6 + Math.random() * .9, t: 0, k: i % 2 }); }
      else if (e.type === 'built' || e.type === 'age' || e.type === 'tech') { const c = e.type === 'built' ? [.5, .95, .85] : [1, .8, .35]; for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283, r = e.type === 'built' ? 1.4 : 2.4; this.puff(e.x + Math.cos(a) * r, y + .3, e.z + Math.sin(a) * r, 1, { c, s: .13, life: 1, a: 1, up: 2.4, glow: 1 }); } }
      else if (e.type === 'trained') this.puff(e.x, y + .3, e.z, 4, { c: [.7, .45, .3], s: .3, g: .6, life: .6, a: .3, v: 1, up: .3 });
    }

    /** A titan goes down: hit-stop, twelve armour plates, and a second blast. */
    fall(e, y, d) {
      this.freeze = .08; this.jolt(e.x, e.z, .8); this.scorch(e.x, e.z, 2.2, .6); const flesh = d.cls.includes('beast'); this.shards(e.x, y + 1.4, e.z, 12, { v: 1.8, up: 3.4, s: 1.5, hot: !flesh, c: flesh ? [[.3, .32, .34], [.8, .72, .55]] : [[.3, .31, .32], [.75, .75, .72], this.teamRGB[Math.max(0, e.team)]] });
      this.boom(e.x, y + 1.2, e.z, 1.6); this.later(.45, () => { this.boom(e.x, y + .5, e.z, 2.2); this.jolt(e.x, e.z, .6); });
    }
    /** A cut tube blows air for four seconds. */
    vent(x, y, z) { const a = Math.random() * 6.283; for (let i = 0; i < 80; i++) this.later(i * .05, () => this.puff(x, y + .15, z, 1, { c: [.93, .96, .97], s: .12, g: 1.1, life: .8, a: .5 * (1 - i / 90), v: .3, up: 2.2, wx: Math.cos(a) * 2, wz: Math.sin(a) * 2 })); }
    drawFlashes(dt) {
      this.flashes = this.flashes.filter(f => (f.t += dt) < (f.beam ? .35 : .09));
      for (const f of this.flashes) { const k = f.beam ? 1 - f.t / .35 : 1, c = f.c; if (f.beam) { this.e.set(0, f.beam[0], 0); this.q.setFromEuler(this.e); this.halo.push(this.beam, this.m.compose(this.v.set(f.x, f.y, f.z), this.q, this.v2.set(f.r * k * 1.5, f.r * k * 1.5, f.beam[1])).elements, c[0] * k, c[1] * k, c[2] * k); } else this.soft.push(this.pool, this.setBase(f.x, f.y, f.z, 0, f.r * 1.5).elements, ...c); }
    }

    drawShots(al) {
      const G = this.G; for (const p of G.shots) {
        const k = Math.min(1, (p.t + al * M.DT) / p.dur), arc = p.proj === 'bomb' || p.proj === 'boulder' || p.proj === 'orb' ? .42 : p.proj === 'acid' ? .16 : p.proj === 'shell' ? .03 : 0, L = Math.hypot(p.tx - p.sx, p.tz - p.sz), at = q => [M.lerp(p.sx, p.tx, q), M.lerp(p.sy, p.ty, q) + Math.sin(q * PI) * L * arc, M.lerp(p.sz, p.tz, q)], a = at(k), b = at(Math.min(1, k + .02));
        if (G.fogOn && G.vis[(a[2] | 0) * G.N + (a[0] | 0)] !== 2) continue; const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; this.e.set(-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0, 'YXZ'); this.q.setFromEuler(this.e); this.e.order = 'XYZ'; const f = p.team >= 0 && G.teams[p.team].faction === 'vorr';
        const S = (x, y, z) => this.m.compose(this.v.set(a[0], a[1], a[2]), this.q, this.v2.set(x, y, z)).elements;
        if (p.proj === 'laser') this.beams.push(this.beam, S(.045 + .025 * this.night, .045 + .025 * this.night, .75), ...(p.team === 1 ? [1, .35, .2] : [.3, 1, .9])); else if (p.proj === 'rail') this.beams.push(this.beam, S(.03, .03, 1.7), .85, .97, 1); else if (p.proj === 'arc') this.beams.push(this.orb, S(.08, .08, .3), ...ICE);
        else if (p.proj === 'orb') { this.beams.push(this.orb, S(.2, .2, .2), ...ICE); this.puff(a[0], a[1], a[2], 1, { c: ICE, s: .24, g: -.2, life: .35, a: .6, glow: 1 }); } else if (p.proj === 'shell') this.beams.push(this.beam, S(.07, .07, .34), 1, .72, .25);
        else if (p.proj === 'acid') { this.beams.push(this.orb, S(.1, .1, .14), .72, .95, .12); if (Math.random() < .5) this.puff(a[0], a[1], a[2], 1, { c: [.7, .9, .15], s: .1, g: -.1, life: .35, a: .7, glow: .4 }); }
        else { this.solid.push(p.proj === 'bomb' ? M.MODELS.bomb : M.MODELS.boulder, S(1.25, 1.25, 1.25), 1, 1, 1); this.puff(a[0], a[1], a[2], 1, f ? { c: [1, .45, .12], s: .2, g: -.2, life: .4, a: .8, glow: 1 } : { c: [.7, .66, .62], s: .13, g: .3, life: .6, a: .4 }); }
      }
    }
    drawDead(dt) {
      const G = this.G; this.corpses = this.corpses.filter(c => (c.t += dt) < (c.tree ? 2.2 : 4)); this.rubble = this.rubble.filter(c => (c.t += dt) < 26);
      for (const c of this.corpses) { const y = G.y(c.x, c.z), f = M.smooth(0, c.tree ? .9 : .5, c.t), sink = Math.max(0, c.t - (c.tree ? 1.3 : 2.2)) * .5; if (c.tree) { this.solid.push(M.MODELS.nature.tree[c.sp % 5][c.id % 2], this.setBase(c.x, y - sink, c.z, c.dir, c.sc, 0, f * 1.45).elements, 1, 1, 1); continue; } const md = M.MODELS.units[c.u], mc = U[c.u].cls.includes('machine'), P = this.getPose(md.parts); M.ANIM[md.k](P, { t: 0, ph: 0, an: 0, hit: 9, id: 0, n: 0, big: md.big }); this.drawParts(this.solid, md.parts, this.setBase(c.x, y - sink - (mc ? .1 : 0), c.z, c.dir, 1.12, mc ? .12 : 0, (mc ? .25 : 1.45) * f * c.side), P, c.team < 0 ? [.4, .25, .15] : mc ? [.08, .07, .07] : this.teamRGB[c.team]); if (mc && c.t < 2.4 && Math.random() < dt * 12) this.puff(c.x, y + .4, c.z, 1, { c: [.12, .1, .1], s: .25, g: .7, life: 1.2, a: .5, up: 1.1 }); }
      for (const r of this.rubble) this.solid.push(M.MODELS.nature.decor[5 + r.k], this.setBase(r.x, G.y(r.x, r.z) - Math.max(0, r.t - 22) * .12, r.z, r.r, r.s).elements, 1, 1, 1);
    }

    /* ---------- selection, orders, ghosts ---------- */
    drawMarks(ui, dt) {
      const G = this.G, me = G.o.human, flatM = (x, y, z, sx, r = 0, lift = .07) => { const d = .3, nx = -(G.y(x + d, z) - G.y(x - d, z)) / (2 * d), nz = -(G.y(x, z + d) - G.y(x, z - d)) / (2 * d); this.q.setFromUnitVectors(this.v.set(0, 1, 0), this.v2.set(nx, 1, nz).normalize()); return this.m.compose(this.v.set(x, y + lift, z), this.q, this.v2.set(sx, 1, sx)).elements; };
      const col = e => e.kind === 'r' ? [1, .85, .4] : e.team === me ? [.2, 1, .85] : e.team < 0 ? [1, .8, .3] : [1, .2, .12];
      const mark = (e, k) => { const c = col(e); if (e.kind === 'u') this.marks.push(this.ring, flatM(M.lerp(e.px, e.x, this.al), G.y(e.x, e.z), M.lerp(e.pz, e.z, this.al), (U[e.type].r + .14) * k), ...c); else if (e.kind === 'b') this.marks.push(this.frames[e.size - 1], this.m.compose(this.v.set(e.x, e.y + .14, e.z), this.q.identity(), this.v2.set(k, 1, k)).elements, ...c); else this.marks.push(this.ring, flatM(e.x, G.y(e.x, e.z), e.z, .62 * k), ...c); };
      for (const e of ui.sel) mark(e, 1); if (ui.hover && !ui.sel.includes(ui.hover) && G.ent(ui.hover.id)) mark(ui.hover, 1.06);
      this.pings = this.pings.filter(p => (p.t += dt) < .7); for (const p of this.pings) { const k = 1 - p.t / .7; this.marks.push(this.ring, flatM(p.x, G.y(p.x, p.z), p.z, .15 + k * .6), ...p.c); this.marks.push(this.disc, flatM(p.x, G.y(p.x, p.z), p.z, .12 * k), ...p.c); }
      for (const e of ui.sel) if (e.kind === 'b' && e.team === me && e.rally) { const r = e.rally; this.solid.push(M.MODELS.flag, this.setBase(r.x, G.y(r.x, r.z), r.z, .4).elements, ...this.teamRGB[me]); }
      const g = ui.ghost; if (g) for (const p of g.list) { const s = B[g.type].size, bt = p.ok ? this.gOk : this.gBad, x = p.tx + s / 2, z = p.tz + s / 2; let y = -9; for (let a = 0; a <= s; a++) for (let c = 0; c <= s; c++) y = Math.max(y, G.y(p.tx + a, p.tz + c)); this.drawParts(bt, M.MODELS[G.teams[me].faction][g.type], this.setBase(x, y, z, 0), null, this.teamRGB[me]); for (let a = 0; a < s; a++) for (let c = 0; c < s; c++) { const X = p.tx + a + .5, Z = p.tz + c + .5, ok = G.canPlace(me, 'wall', p.tx + a, p.tz + c); this.tiles.push(this.quad, flatM(X, G.y(X, Z), Z, 1, 0, .06), ...(ok && p.ok ? [.1, .75, .62] : ok ? [.8, .5, .1] : [.9, .1, .05])); } }
      const ab = ui.mode === 'cast' && ui.aimUnit && ui.aimUnit(); if (ab) { const p = this.groundAt(ui.mouse.x, ui.mouse.y), a = Math.atan2(p.x - ab.x, p.z - ab.z), L = M.ABILITIES.driver.len; for (let q = 1.2; q <= L; q += .5) { const X = ab.x + Math.sin(a) * q, Z = ab.z + Math.cos(a) * q; if (X > 0 && Z > 0 && X < G.N && Z < G.N) for (const o of [-.6, 0, .6]) this.marks.push(this.disc, flatM(X + Math.cos(a) * o, G.y(X + Math.cos(a) * o, Z - Math.sin(a) * o), Z - Math.sin(a) * o, .2, 0, .12), 1, o ? .5 : .75, .15); } }
      const big = (x, z, r, c) => { for (let i = 0; i < 64; i++) { const a = i / 64 * 6.283, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (X > 0 && Z > 0 && X < G.N && Z < G.N) this.marks.push(this.disc, this.setBase(X, G.y(X, Z) + .1, Z, 0, .09).elements, ...c); } };
      if (g && M.POWER[g.type] && M.POWER[g.type].air && g.list[0]) big(g.list[0].tx + B[g.type].size / 2, g.list[0].tz + B[g.type].size / 2, M.POWER[g.type].air, [.5, .95, 1]);
      for (const e of ui.sel) if (e.kind === 'b' && e.team === me && e.done && M.POWER[e.type] && M.POWER[e.type].air) big(e.x, e.z, M.POWER[e.type].air, e.fed >= .5 ? [.5, .95, 1] : [1, .4, .2]);
      if (g && B[g.type].rng) { const p = g.list[0]; this.marks.push(this.ring, this.m.compose(this.v.set(p.tx + .5, G.y(p.tx, p.tz) + .3, p.tz + .5), this.q.identity(), this.v2.set(B[g.type].rng + .5, 1, B[g.type].rng + .5)).elements, .4, .9, .8); }
      this.flat.opacity = .8;
    }

    /** Health bars, floating numbers and the selection box. */
    overlay(ui, dt) {
      const c = this.g2, G = this.G, me = G.o.human; c.clearRect(0, 0, this.w, this.h); const sel = new Set(ui.sel), bar = (px, py, w, f, own) => { c.fillStyle = 'rgba(18,14,12,.82)'; c.fillRect(px - w / 2 - 1, py - 1, w + 2, 6); c.fillStyle = f > .6 ? (own ? '#2fd3b8' : '#f0573a') : f > .3 ? '#f7b52c' : '#e8361f'; c.fillRect(px - w / 2, py, Math.max(1, w * f), 4); };
      for (const u of G.units) { const m = G.stat(u).hp, on = sel.has(u) || ui.hover === u; if (!on && (u.hp >= m || G.time - (u.hurt || -99) > 6) && !(u.team === me && u.air < 30)) continue; if (!G.seen(u)) continue; const x = M.lerp(u.px, u.x, this.al), z = M.lerp(u.pz, u.z, this.al), p = this.project(x, G.y(x, z) + U[u.type].h * 1.14 + .18, z); if (p[2] < 1) { const w = 20 + U[u.type].r * 30, f = u.hp / m; bar(p[0], p[1], w, f, u.team === me); if (U[u.type].f === 'quorum' && f > .7) { c.fillStyle = '#bfeeff'; c.fillRect(p[0] - w / 2 + w * .7, p[1], w * (f - .7), 4); } if (u.team === me && u.air < 30) { c.fillStyle = 'rgba(18,14,12,.82)'; c.fillRect(p[0] - w / 2 - 1, p[1] + 6, w + 2, 4); c.fillStyle = u.air > 0 ? '#8fdcf5' : '#e8361f'; c.fillRect(p[0] - w / 2, p[1] + 7, u.air > 0 ? w * u.air / 30 : w, 2); } } }
      for (const b of G.blds) { const on = sel.has(b) || ui.hover === b; if (!b.seen || (!on && b.done && (b.hp >= b.max || G.time - (b.hurt || -99) > 8))) continue; if (!on && b.type === 'wall') continue; const p = this.project(b.x, b.y + B[b.type].h * (b.done ? 1 : .8) + .3, b.z); if (p[2] < 1) { bar(p[0], p[1], 24 + b.size * 16, b.hp / b.max, b.team === me); if (!b.done) { const w = 24 + b.size * 16; c.fillStyle = 'rgba(18,14,12,.82)'; c.fillRect(p[0] - w / 2 - 1, p[1] + 6, w + 2, 5); c.fillStyle = '#f7b52c'; c.fillRect(p[0] - w / 2, p[1] + 7, w * b.prog, 3); } } }
      // a bolt over every building of yours that is short of power
      for (const b of G.blds) if (b.team === me && b.done && M.POWER[b.type] && M.POWER[b.type].need && b.fed < .98 && (b.fed > .05 || (this.time * 1.6) % 1 < .7)) { const p = this.project(b.x, b.y + B[b.type].h + .75, b.z); if (p[2] >= 1) continue; const x = p[0], y = p[1]; c.beginPath(); c.arc(x, y, 9, 0, 7); c.fillStyle = b.fed > .05 ? '#b86a08' : '#b02a1a'; c.fill(); c.beginPath(); c.moveTo(x + 1.5, y - 6); c.lineTo(x - 4, y + 1); c.lineTo(x - .5, y + 1); c.lineTo(x - 1.5, y + 6); c.lineTo(x + 4, y - 1); c.lineTo(x + .5, y - 1); c.closePath(); c.fillStyle = '#fff'; c.fill(); }
      this.floats = this.floats.filter(f => (f.t += dt) < 1.1); c.font = '700 14px "Barlow Semi Condensed", sans-serif'; c.textAlign = 'center'; for (const f of this.floats) { const p = this.project(f.x, f.y + f.t * .9, f.z); c.globalAlpha = Math.min(1, (1.1 - f.t) * 2.5); c.lineWidth = 3; c.strokeStyle = 'rgba(20,12,9,.85)'; c.fillStyle = { food: '#ffc83d', wood: '#ff9a4a', rock: '#c5d2d9', metal: '#ffe28a' }[f.res]; const s = '+' + f.n; c.strokeText(s, p[0], p[1]); c.fillText(s, p[0], p[1]); } c.globalAlpha = 1;
      const d = ui.drag; if (d) { c.strokeStyle = '#eafff9'; c.lineWidth = 1.5; c.fillStyle = 'rgba(47,211,184,.14)'; const x = Math.min(d.x0, d.x1), y = Math.min(d.y0, d.y1), w = Math.abs(d.x1 - d.x0), h = Math.abs(d.y1 - d.y0); c.fillRect(x, y, w, h); c.strokeRect(x + .5, y + .5, w, h); }
    }

    /* ---------- one frame ---------- */
    draw(al, dt, ui) {
      const G = this.G; this.al = al; this.time = (this.time || 0) + dt; this.U.uTime.value = this.time; if (G.nodesDirty) this.buckets(); this.fog(); this.aim(); this.walls();
      this.trauma = Math.max(0, this.trauma - 1.5 * dt); this.shake = .5 * this.trauma * this.trauma; this.weather(dt); for (const w of this.waits) w.t -= dt; const due = this.waits.filter(w => w.t <= 0); if (due.length) { this.waits = this.waits.filter(w => w.t > 0); due.forEach(w => w.fn()); }

      this.solid.begin(); this.marks.begin(); this.tiles.begin(); this.beams.begin(); this.halo.begin(); this.soft.begin(); this.gOk.begin(); this.gBad.begin();
      this.drawNature(); for (const b of G.blds) this.drawBuilding(b, dt); for (const u of G.units) this.drawUnit(u, al, dt); this.drawShots(al); this.drawDead(dt); this.drawChunks(dt); this.drawFlashes(dt); this.drawMarks(ui, dt); this.tickParticles(dt);
      this.solid.end(); this.marks.end(); this.tiles.end(); this.beams.end(); this.halo.end(); this.soft.end(); this.gOk.end(); this.gBad.end(); this.r.render(this.scene, this.cam); this.overlay(ui, dt);
    }

    /* ---------- portraits for the buttons, rendered from the real models ---------- */
    thumbs(faction) {
      const sc = new T.Scene(), cam = new T.PerspectiveCamera(26, 1, .1, 60), S = 128, out = {}, bt = new Batch(sc, this.mat), cv = document.createElement('canvas'), x = cv.getContext('2d'); cv.width = cv.height = S; sc.add(new T.HemisphereLight(0xffffff, 0x8a6a5a, 1.7)); const L = new T.DirectionalLight(0xffffff, 3.2); L.position.set(-3, 6, 5); sc.add(L);
      this.U.uFog.value = this.white; this.r.setPixelRatio(1); this.r.setSize(S, S, false); this.r.setClearColor(0, 0); const box = new T.Box3(), b2 = new T.Box3(), mid = new T.Vector3(), dim = new T.Vector3();
      const shot = (key, parts, kind, dir, c, low) => { bt.begin(); box.makeEmpty(); const P = this.getPose(parts); this.time = 1; if (kind) M.ANIM[kind](P, { t: 1.1, ph: 0, an: 0, hit: 9, id: 1, n: 0, rof: 1 }); const m = this.setBase(0, 0, 0, dir); this.drawParts(bt, parts, m, P, c); for (const p of parts) { b2.copy(p.g.boundingBox); if (low !== undefined) b2.min.y = Math.max(low, b2.min.y); b2.translate(this.v.set(...p.p)); b2.applyMatrix4(m); box.union(b2); } bt.end(); box.getCenter(mid); box.getSize(dim); const r = Math.max(dim.y, Math.hypot(dim.x, dim.z) * .8) * .58, d = r / Math.tan(13 * PI / 180); cam.position.set(mid.x + d * .52, mid.y + d * .42, mid.z + d * .74); cam.lookAt(mid); this.r.render(sc, cam); x.clearRect(0, 0, S, S); x.drawImage(this.r.domElement, 0, 0, S, S); out[key] = cv.toDataURL(); };
      const c = this.teamRGB[0], wild = [.4, .25, .15]; for (const k in U) if (U[k].f === faction || U[k].f === 'wild' || faction === 'all') shot(k, M.MODELS.units[k].parts, M.MODELS.units[k].k, .25, U[k].f === 'wild' ? wild : c);
      for (const k in B) for (const f in M.FACTIONS) { let ps = M.MODELS[f][k]; if (k === 'tube') ps = [ps[0], ps[1], { ...ps[1], n: 'far' }]; if (k === 'wall') ps = [ps[0], { ...ps[1], p: [0, 0, 0] }]; shot(f + ':' + k, ps, null, k === 'wall' || k === 'tube' ? PI / 2 : 0, c, k === 'tube' ? undefined : 0); }
      const D = M.MODELS.nature; D.tree.forEach((t, i) => shot('tree' + i, [{ n: 'a', g: t[0], p: [0, 0, 0] }], null, 0, c, 0)); for (const k of ['fruit', 'rock', 'metal', 'carcass']) shot(k, [{ n: 'a', g: D[k][0], p: [0, 0, 0] }], null, .5, c, 0); for (const k in this.load) shot('load:' + k, [{ n: 'a', g: this.load[k], p: [0, 0, 0] }], null, .4, c);
      bt.clear(); if (this.fogTex) this.U.uFog.value = this.fogTex; this.r.setClearColor(0, 1); this.time = 0; this.resize(); return out;
    }
  };
})(globalThis.MARS = globalThis.MARS || {});
