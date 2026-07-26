/* ═══════════════════════════════════════════════════════════
   phongink — personal space
   Single master rAF drives cursor + scene + FX; GSAP's ticker
   drives Lenis. Everything pauses when the tab is hidden.

   FX stack: GPU nebula (fbm shader), twinkling star shader,
   warp streaks + FOV kick on chapter jumps, audio-reactive
   pulse from the ambient track, chromatic/glitch type reveals,
   pointer comet trail, click shockwaves, velocity camera roll.
   ═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ── Environment ──────────────────────────────────────── */
  const REDUCED   = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const COARSE    = matchMedia('(pointer: coarse)').matches;
  const IS_MOBILE = COARSE || innerWidth < 768;

  /* Third-party libs come from CDNs — assume none of them arrived. */
  const HAS_GSAP = typeof gsap !== 'undefined' && typeof ScrollTrigger !== 'undefined';
  if (HAS_GSAP) gsap.registerPlugin(ScrollTrigger);

  const $  = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.prototype.slice.call(r.querySelectorAll(s));
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp  = (a, b, t) => a + (b - a) * t;
  const pad2  = n => String(n).padStart(2, '0');

  const PALETTES = [
    { core:0xff4d6a, mid:0xff6b81, outer:0xff8fa3, ring:0xffb3c1, accent:0xffd0d9, css:'#ff4d6a', ink:'#180207' },
    { core:0xff8c42, mid:0xffa05c, outer:0xffb87a, ring:0xffd0a0, accent:0xffe4c4, css:'#ff8c42', ink:'#160a01' },
    { core:0xff6bcb, mid:0xff85d5, outer:0xffa3e0, ring:0xffc2eb, accent:0xffdcf3, css:'#ff6bcb', ink:'#180418' },
    { core:0xc084fc, mid:0xd0a3fd, outer:0xe0c2fe, ring:0xedd5ff, accent:0xf5e8ff, css:'#c084fc', ink:'#0f0518' },
    { core:0x5eead4, mid:0x7ef0de, outer:0x99f6e4, ring:0xb8faf0, accent:0xd5fcf6, css:'#5eead4', ink:'#042f2e' }
  ];

  /* Scene weight scales with the device — mobile GPUs get roughly half. */
  const Q = IS_MOBILE
    ? { stars:1100, heroPoints:180, localPoints:80, shards:8,  dpr:1.5, segs:48, streaks:90,  trail:0,  nebOct:3 }
    : { stars:2800, heroPoints:400, localPoints:190, shards:12, dpr:2,   segs:80, streaks:220, trail:64, nebOct:5 };

  const ASTEROID_COUNT   = 5;
  const ASTEROID_SPACING = 52;
  const CAMERA_START_Z   = 36;
  const CAMERA_END_Z     = -(ASTEROID_COUNT - 1) * ASTEROID_SPACING + 6;
  const BASE_FOV         = 48;

  /* ── Shared state ─────────────────────────────────────── */
  let entered = false;
  let scrollProgress = 0;
  let activeChapter = 0;
  let lenis = null;
  let parts = [];

  const pointer = { x:0, y:0, nx:0, ny:0 };   /* px + normalised */

  /* Frame-level effect signals, computed once per frame in the
     master loop and consumed by the scene + type layers. */
  const fx = {
    vel:0,      /* smoothed |scroll velocity| 0..1 */
    dir:1,      /* scroll direction */
    warp:0,     /* jump boost, decays exponentially */
    audio:0     /* smoothed low-band level 0..1 */
  };

  const flashEl = $('#flash');
  function warpFlash() {
    if (REDUCED || !flashEl) return;
    flashEl.classList.remove('go');
    void flashEl.offsetWidth;
    flashEl.classList.add('go');
  }

  /* ═══════════════════════════════════════════════════════
     Cursor
     ═══════════════════════════════════════════════════════ */
  const Cursor = (function () {
    const dot  = $('#cursor');
    const ring = $('#cursor-ring');
    let dx = 0, dy = 0, rx = 0, ry = 0;
    const live = !COARSE;

    function bind() {
      $$('.hover-target, a, button').forEach(el => {
        if (el.dataset.hoverBound) return;
        el.dataset.hoverBound = '1';
        el.addEventListener('pointerenter', on);
        el.addEventListener('pointerleave', off);
        el.addEventListener('blur', off);
      });
      if (REDUCED || COARSE || !HAS_GSAP) return;
      $$('.magnetic').forEach(el => {
        if (el.dataset.magBound) return;
        el.dataset.magBound = '1';
        el.addEventListener('pointermove', e => {
          const r = el.getBoundingClientRect();
          gsap.to(el, {
            x:(e.clientX - r.left - r.width  / 2) * 0.24,
            y:(e.clientY - r.top  - r.height / 2) * 0.24,
            duration:0.4, ease:'power3.out'
          });
        });
        el.addEventListener('pointerleave', () =>
          gsap.to(el, { x:0, y:0, duration:0.7, ease:'elastic.out(1, 0.4)' }));
      });
    }
    function on()  { dot.classList.add('is-hover');    ring.classList.add('is-hover'); }
    function off() { dot.classList.remove('is-hover'); ring.classList.remove('is-hover'); }

    function update() {
      if (!live) return;
      dx = lerp(dx, pointer.x, 0.2);  dy = lerp(dy, pointer.y, 0.2);
      rx = lerp(rx, pointer.x, 0.09); ry = lerp(ry, pointer.y, 0.09);
      dot.style.transform  = 'translate3d(' + dx + 'px,' + dy + 'px,0) translate(-50%,-50%)';
      ring.style.transform = 'translate3d(' + rx + 'px,' + ry + 'px,0) translate(-50%,-50%)';
    }
    return { bind, update, live };
  })();

  document.addEventListener('pointermove', e => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.nx =  (e.clientX / innerWidth)  * 2 - 1;
    pointer.ny = -(e.clientY / innerHeight) * 2 + 1;
  }, { passive:true });

  /* ═══════════════════════════════════════════════════════
     Scene
     ═══════════════════════════════════════════════════════ */
  const Scene = (function () {
    let scene, camera, renderer, heroGroup, starField, ok = false;
    const asteroids = [];
    let lowPower = false, frames = 0, sampled = 0, measured = false;

    let nebMat = null, starMat = null, streakLine = null, streakMat = null;
    let trail = null;          /* {points, pos, vel, life, seed, head, geo} */
    const waves = [];          /* shockwave ring pool */

    /* Per-chapter atmosphere targets, lerped toward every frame. */
    const atmo = {
      fog:  null, nebA: null, nebB: null, trailC: null
    };

    const _v3 = { a:null, b:null };   /* scratch vectors, allocated post-build */

    /* ── Shaders ───────────────────────────────────────── */
    /* Fullscreen background quad — ignores the camera entirely,
       drawn first with depth disabled so the scene sits on top. */
    const NEB_VERT = [
      'varying vec2 vUv;',
      'void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }'
    ].join('\n');

    const NEB_FRAG = [
      '#ifdef GL_FRAGMENT_PRECISION_HIGH',
      'precision highp float;',
      '#else',
      'precision mediump float;',
      '#endif',
      'varying vec2 vUv;',
      'uniform float uTime, uAudio, uWarp, uScroll, uOct;',
      'uniform vec2 uRes, uPointer;',
      'uniform vec3 uColA, uColB;',
      'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453123); }',
      'float noise(vec2 p){',
      '  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);',
      '  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x), mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x), f.y);',
      '}',
      'float fbm(vec2 p){',
      '  float v=0., a=.5;',
      '  for(int i=0;i<5;i++){ if(float(i)>=uOct) break; v+=a*noise(p); p=p*2.03+vec2(11.7); a*=.5; }',
      '  return v;',
      '}',
      'void main(){',
      '  vec2 uv = vUv; uv.x *= uRes.x/max(uRes.y,1.);',
      '  vec2 drift = vec2(uTime*.016, -uTime*.011) + uPointer*.06;',
      '  float n1 = fbm(uv*2.4 + drift + vec2(0., uScroll*3.2));',
      '  float n2 = fbm(uv*4.8 - drift*1.6 + n1*1.35 + vec2(uScroll*4.5, 0.));',
      '  float neb = smoothstep(.32,.95, n1*.62 + n2*.55);',
      '  vec3 col = mix(uColA, uColB, clamp(n2*1.4-.2, 0., 1.));',
      '  float glow = (.05 + .34*neb) * (.72 + .55*uAudio + 1.1*uWarp);',
      '  float r = distance(vUv, vec2(.5,.46));',
      '  glow *= 1.0 - smoothstep(.22,.9,r);',
      '  gl_FragColor = vec4(col*glow, 1.0);',
      '}'
    ].join('\n');

    /* Twinkle phase is computed in the VERTEX stage (always highp) —
       fragment mediump is fp16 on most mobile GPUs and an unbounded
       uTime*31 sine argument quantizes there within minutes. */
    const STAR_VERT = [
      'attribute float aSeed;',
      'attribute vec3 aColor;',
      'varying vec3 vColor; varying float vTw;',
      'uniform float uPR, uSize, uTime;',
      'void main(){',
      '  vColor = aColor;',
      '  vTw = .55 + .45*sin(uTime*(1.2 + aSeed*3.0) + aSeed*43.0);',
      '  vec4 mv = modelViewMatrix * vec4(position, 1.);',
      '  gl_PointSize = uSize * uPR * (130.0 / max(1.0, -mv.z)) * (0.6 + 0.9*fract(aSeed*7.31));',
      '  gl_Position = projectionMatrix * mv;',
      '}'
    ].join('\n');

    const STAR_FRAG = [
      'precision mediump float;',
      'varying vec3 vColor; varying float vTw;',
      'void main(){',
      '  vec2 c = gl_PointCoord - .5; float d = length(c);',
      '  float a = (1.0 - smoothstep(.08,.5,d)) * vTw * .9;',
      '  gl_FragColor = vec4(vColor, a);',
      '}'
    ].join('\n');

    const TRAIL_VERT = [
      'attribute float aLife; attribute float aSeed;',
      'varying float vLife;',
      'uniform float uPR;',
      'void main(){',
      '  vLife = aLife;',
      '  vec4 mv = modelViewMatrix * vec4(position, 1.);',
      '  gl_PointSize = (2.0 + 3.0*fract(aSeed*3.7)) * uPR * (60.0 / max(1.0, -mv.z)) * (0.35 + 0.65*aLife);',
      '  gl_Position = projectionMatrix * mv;',
      '}'
    ].join('\n');

    const TRAIL_FRAG = [
      'precision mediump float;',
      'uniform vec3 uColor;',
      'varying float vLife;',
      'void main(){',
      '  float d = length(gl_PointCoord - .5);',
      '  float a = (1.0 - smoothstep(.05,.5,d)) * vLife * .85;',
      '  gl_FragColor = vec4(uColor, a);',
      '}'
    ].join('\n');

    function build() {
      const canvas = $('#webgl');
      if (typeof THREE === 'undefined') return fail();

      try {
        renderer = new THREE.WebGLRenderer({
          canvas, antialias:!IS_MOBILE, alpha:false, powerPreference:'high-performance'
        });
      } catch (e) { return fail(); }

      scene  = new THREE.Scene();
      scene.fog = new THREE.FogExp2(0x050507, 0.007);
      camera = new THREE.PerspectiveCamera(BASE_FOV, innerWidth / innerHeight, 0.1, 400);
      camera.position.set(0, 0, 42);

      renderer.setSize(innerWidth, innerHeight);
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.dpr));
      renderer.setClearColor(0x050507, 1);

      atmo.fog    = new THREE.Color(0x050507);
      atmo.nebA   = new THREE.Color(PALETTES[0].core);
      atmo.nebB   = new THREE.Color(PALETTES[0].ring);
      atmo.trailC = new THREE.Color(PALETTES[0].accent);
      _v3.a = new THREE.Vector3();
      _v3.b = new THREE.Vector3();

      createNebula();
      heroGroup = createHero();
      for (let i = 0; i < ASTEROID_COUNT; i++) asteroids.push(createAsteroid(i));
      starField = createStars();
      createStreaks();
      if (Q.trail > 0 && Cursor.live && !REDUCED) createTrail();
      createWaves();

      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); ok = false; }, false);
      canvas.addEventListener('webglcontextrestored', () => { ok = true; }, false);

      ok = true;
      return true;
    }

    function fail() {
      document.body.classList.add('no-webgl');
      return false;
    }

    function createNebula() {
      nebMat = new THREE.ShaderMaterial({
        vertexShader: NEB_VERT,
        fragmentShader: NEB_FRAG,
        depthTest:false, depthWrite:false,
        uniforms: {
          uTime:    { value:0 },
          uAudio:   { value:0 },
          uWarp:    { value:0 },
          uScroll:  { value:0 },
          uOct:     { value:Q.nebOct },
          uRes:     { value:new THREE.Vector2(innerWidth, innerHeight) },
          uPointer: { value:new THREE.Vector2(0, 0) },
          uColA:    { value:new THREE.Color(PALETTES[0].core) },
          uColB:    { value:new THREE.Color(PALETTES[0].ring) }
        }
      });
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), nebMat);
      quad.frustumCulled = false;
      quad.renderOrder = -10;
      scene.add(quad);
    }

    function points(count, radiusMin, radiusMax, colored) {
      const pos = new Float32Array(count * 3);
      const col = colored ? new Float32Array(count * 3) : null;
      const sc  = [[1,.3,.42],[1,.55,.26],[1,.42,.8],[.75,.52,.99],[.37,.92,.83]];
      for (let i = 0; i < count; i++) {
        const r  = radiusMin + Math.random() * (radiusMax - radiusMin);
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        pos[i*3]     = r * Math.sin(ph) * Math.cos(th);
        pos[i*3 + 1] = r * Math.sin(ph) * Math.sin(th);
        pos[i*3 + 2] = r * Math.cos(ph);
        if (col) { const c = sc[i % 5]; col[i*3] = c[0]; col[i*3+1] = c[1]; col[i*3+2] = c[2]; }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      if (col) geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return geo;
    }

    function createAsteroid(index) {
      const g = new THREE.Group();
      const p = PALETTES[index % PALETTES.length];
      const baseZ = -index * ASTEROID_SPACING;
      g.position.z = baseZ - 80;   /* parked behind the camera until entry */

      const core = new THREE.Mesh(
        new THREE.IcosahedronGeometry(3.4 + index * 0.25, 1),
        new THREE.MeshBasicMaterial({ color:p.core, wireframe:true, transparent:true, opacity:0.42 }));
      const mid = new THREE.Mesh(
        new THREE.IcosahedronGeometry(5.6 + index * 0.35, 1),
        new THREE.MeshBasicMaterial({ color:p.mid, wireframe:true, transparent:true, opacity:0.14 }));
      const outer = new THREE.Mesh(
        new THREE.IcosahedronGeometry(8.6 + index * 0.4, 0),
        new THREE.MeshBasicMaterial({ color:p.outer, wireframe:true, transparent:true, opacity:0.055 }));
      const ringMesh = new THREE.Mesh(
        new THREE.TorusGeometry(7.1 + index * 0.35, 0.08, 6, Q.segs),
        new THREE.MeshBasicMaterial({ color:p.ring, transparent:true, opacity:0.32 }));
      ringMesh.rotation.x = Math.PI * (0.35 + index * 0.08);
      ringMesh.rotation.y = Math.PI * 0.12 * index;
      g.add(core, mid, outer, ringMesh);

      if (index % 2 === 0 && !IS_MOBILE) {
        const ring2 = new THREE.Mesh(
          new THREE.TorusGeometry(9.3 + index * 0.25, 0.05, 6, Q.segs),
          new THREE.MeshBasicMaterial({ color:p.accent, transparent:true, opacity:0.14 }));
        ring2.rotation.x = Math.PI * 0.58;
        ring2.rotation.z = Math.PI * 0.18;
        g.add(ring2);
      }

      const shardCount = 5 + (index % 3);
      for (let i = 0; i < shardCount; i++) {
        const shard = new THREE.Mesh(
          new THREE.TetrahedronGeometry(0.35 + Math.random() * 0.5, 0),
          new THREE.MeshBasicMaterial({ color:p.accent, wireframe:true, transparent:true, opacity:0.45 }));
        shard.userData = {
          angle:(i / shardCount) * Math.PI * 2, radius:11 + Math.random() * 3.5,
          speed:0.18 + Math.random() * 0.25, y:(Math.random() - 0.5) * 5
        };
        g.add(shard);
      }

      g.add(new THREE.Points(points(Q.localPoints, 4, 17, false), new THREE.PointsMaterial({
        color:p.core, size:0.24, transparent:true, opacity:0.55,
        sizeAttenuation:true, depthWrite:false, blending:THREE.AdditiveBlending })));

      g.userData = { core, mid, outer, ring:ringMesh, index };
      scene.add(g);
      return { group:g, baseZ:baseZ };
    }

    function createHero() {
      const g = new THREE.Group();
      const shells = [
        { r:2.8,  color:0xff4d6a, op:0.50, detail:1 },
        { r:4.6,  color:0xff8c42, op:0.22, detail:1 },
        { r:6.8,  color:0xff6bcb, op:0.12, detail:1 },
        { r:9.2,  color:0xc084fc, op:0.07, detail:0 },
        { r:12.0, color:0x5eead4, op:0.04, detail:0 }
      ];
      shells.forEach((s, i) => {
        const m = new THREE.Mesh(
          new THREE.IcosahedronGeometry(s.r, s.detail),
          new THREE.MeshBasicMaterial({ color:s.color, wireframe:true, transparent:true, opacity:s.op }));
        m.userData = { spin:0.08 + i * 0.03, dir:i % 2 === 0 ? 1 : -1 };
        g.add(m);
      });
      [{ r:7.5, color:0xff6bcb, op:0.30, rx:0.40 },
       { r:10,  color:0x5eead4, op:0.20, rx:0.65 },
       { r:12.5,color:0xc084fc, op:0.12, rx:0.25 }].forEach((r, i) => {
        const mesh = new THREE.Mesh(
          new THREE.TorusGeometry(r.r, 0.06, 6, Q.segs + 20),
          new THREE.MeshBasicMaterial({ color:r.color, transparent:true, opacity:r.op }));
        mesh.rotation.x = Math.PI * r.rx;
        mesh.userData = { spin:0.15 + i * 0.05 };
        g.add(mesh);
      });
      const cols = [0xff4d6a, 0xff8c42, 0xff6bcb, 0xc084fc, 0x5eead4];
      for (let i = 0; i < Q.shards; i++) {
        const shard = new THREE.Mesh(
          new THREE.TetrahedronGeometry(0.4 + Math.random() * 0.5, 0),
          new THREE.MeshBasicMaterial({ color:cols[i % 5], wireframe:true, transparent:true, opacity:0.55 }));
        shard.userData = {
          angle:(i / Q.shards) * Math.PI * 2, radius:14 + Math.random() * 4,
          speed:0.15 + Math.random() * 0.2, y:(Math.random() - 0.5) * 6
        };
        g.add(shard);
      }
      g.add(new THREE.Points(points(Q.heroPoints, 3, 19, true), new THREE.PointsMaterial({
        size:0.2, transparent:true, opacity:0.7, sizeAttenuation:true,
        depthWrite:false, blending:THREE.AdditiveBlending, vertexColors:true })));
      scene.add(g);
      return g;
    }

    /* Twinkling stars — same layout as before, but each point carries
       a seed the shader uses for phase-shifted brightness. */
    function createStars() {
      const n = Q.stars;
      const pos  = new Float32Array(n * 3);
      const col  = new Float32Array(n * 3);
      const seed = new Float32Array(n);
      const sc = [[1,.3,.42],[1,.55,.26],[1,.42,.8],[.75,.52,.99],[.37,.92,.83]];
      for (let i = 0; i < n; i++) {
        pos[i*3]     = (Math.random() - 0.5) * 200;
        pos[i*3 + 1] = (Math.random() - 0.5) * 140;
        pos[i*3 + 2] = 60 - Math.random() * 320;
        const c = sc[i % 5];
        col[i*3] = c[0]; col[i*3+1] = c[1]; col[i*3+2] = c[2];
        seed[i] = Math.random() * 10;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aColor',   new THREE.BufferAttribute(col, 3));
      geo.setAttribute('aSeed',    new THREE.BufferAttribute(seed, 1));
      starMat = new THREE.ShaderMaterial({
        vertexShader: STAR_VERT, fragmentShader: STAR_FRAG,
        transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
        uniforms: {
          uTime: { value:0 },
          uSize: { value:0.9 },
          uPR:   { value:Math.min(devicePixelRatio || 1, Q.dpr) }
        }
      });
      const pts = new THREE.Points(geo, starMat);
      scene.add(pts);
      return pts;
    }

    /* Hyperspace streaks — static lines along z; the camera flying
       past them at speed is what creates the motion. Invisible until
       warp/velocity brings them up. */
    function createStreaks() {
      const n = Q.streaks;
      const pos = new Float32Array(n * 2 * 3);
      const col = new Float32Array(n * 2 * 3);
      const c = new THREE.Color();
      for (let i = 0; i < n; i++) {
        const ang = Math.random() * Math.PI * 2;
        const rad = 4 + Math.random() * 26;
        const x = Math.cos(ang) * rad, y = Math.sin(ang) * rad * 0.7;
        const z = 55 - Math.random() * 330;
        const len = 5 + Math.random() * 10;
        pos[i*6]   = x; pos[i*6+1] = y; pos[i*6+2] = z;
        pos[i*6+3] = x; pos[i*6+4] = y; pos[i*6+5] = z - len;
        c.set(PALETTES[i % 5].core);
        col[i*6]   = c.r; col[i*6+1] = c.g; col[i*6+2] = c.b;       /* head bright */
        col[i*6+3] = c.r*.08; col[i*6+4] = c.g*.08; col[i*6+5] = c.b*.08; /* tail dark */
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color',    new THREE.BufferAttribute(col, 3));
      streakMat = new THREE.LineBasicMaterial({
        vertexColors:true, transparent:true, opacity:0,
        blending:THREE.AdditiveBlending, depthWrite:false
      });
      streakLine = new THREE.LineSegments(geo, streakMat);
      streakLine.frustumCulled = false;
      streakLine.visible = false;
      scene.add(streakLine);
    }

    /* Comet trail — a small CPU-simulated particle pool that spawns
       where the pointer ray intersects a plane in front of the camera. */
    function createTrail() {
      const n = Q.trail;
      const geo = new THREE.BufferGeometry();
      const posAttr  = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
      const lifeAttr = new THREE.BufferAttribute(new Float32Array(n), 1);
      const seedAttr = new THREE.BufferAttribute(new Float32Array(n), 1);
      for (let i = 0; i < n; i++) seedAttr.array[i] = Math.random() * 10;
      posAttr.setUsage(THREE.DynamicDrawUsage);
      lifeAttr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', posAttr);
      geo.setAttribute('aLife', lifeAttr);
      geo.setAttribute('aSeed', seedAttr);
      const mat = new THREE.ShaderMaterial({
        vertexShader: TRAIL_VERT, fragmentShader: TRAIL_FRAG,
        transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
        uniforms: {
          uPR:    { value:Math.min(devicePixelRatio || 1, Q.dpr) },
          uColor: { value:new THREE.Color(PALETTES[0].accent) }
        }
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      scene.add(pts);
      trail = {
        points:pts, mat, geo,
        pos:posAttr.array, life:lifeAttr.array,
        vel:new Float32Array(n * 3),
        head:0, n,
        lastX:0, lastY:0
      };
    }

    /* Shockwave rings — a tiny pool of expanding toruses spawned at
       the click/tap point. */
    function createWaves() {
      for (let i = 0; i < 4; i++) {
        const mesh = new THREE.Mesh(
          new THREE.RingGeometry(0.965, 1, 64),
          new THREE.MeshBasicMaterial({
            color:0xffffff, transparent:true, opacity:0,
            side:THREE.DoubleSide, blending:THREE.AdditiveBlending, depthWrite:false
          }));
        mesh.visible = false;
        mesh.frustumCulled = false;
        scene.add(mesh);
        waves.push({ mesh, t0:0, active:false });
      }
    }

    function spawnWave(nx, ny) {
      if (!ok || REDUCED) return;
      const w = waves.find(w => !w.active) || waves[0];
      _v3.a.set(nx, ny, 0.5).unproject(camera).sub(camera.position).normalize();
      w.mesh.position.copy(camera.position).addScaledVector(_v3.a, 30);
      w.mesh.lookAt(camera.position);
      w.mesh.material.color.set(PALETTES[activeChapter % PALETTES.length].core);
      w.t0 = perfClock;
      w.active = true;
      w.mesh.visible = true;
    }

    /* Chapter atmosphere — fog tint, nebula colours, trail colour.
       Guarded on built-ness, not `ok` — these are CPU-side targets and
       must keep tracking chapters even through a lost GL context. */
    function setPalette(idx) {
      if (!atmo.fog) return;
      const p = PALETTES[idx % PALETTES.length];
      atmo.fog.set(0x050507).lerp(new THREE.Color(p.core), 0.10);
      atmo.nebA.set(p.core);
      atmo.nebB.set(p.ring);
      atmo.trailC.set(p.accent);
    }

    /* Drop resolution once if the device can't hold a smooth frame rate. */
    function measure(dt) {
      if (measured || !entered) return;
      frames++; sampled += dt;
      if (sampled < 2.5) return;
      measured = true;
      if (frames / sampled < 45) {
        lowPower = true;
        renderer.setPixelRatio(1);
        if (starMat) starMat.uniforms.uPR.value = 1;
        if (nebMat) nebMat.uniforms.uOct.value = 2;
        /* updateTrail stops running — hide the pool or its last-uploaded
           particles would hang frozen mid-air for the rest of the session */
        if (trail) trail.points.visible = false;
        asteroids.forEach(a => { if (a.group.userData.outer) a.group.userData.outer.visible = false; });
      }
    }

    function orbit(child, speed) {
      child.userData.angle += child.userData.speed * speed;
      child.position.x = Math.cos(child.userData.angle) * child.userData.radius;
      child.position.z = Math.sin(child.userData.angle) * child.userData.radius;
      child.position.y = child.userData.y + Math.sin(child.userData.angle * 1.25) * 1.45;
      child.rotation.x += 0.013; child.rotation.y += 0.010;
    }

    function updateTrail(dt) {
      if (!trail || lowPower) return;
      const tr = trail;
      let active = false;
      /* spawn when the pointer has moved */
      const moved = Math.abs(pointer.x - tr.lastX) + Math.abs(pointer.y - tr.lastY);
      if (moved > 5) {
        tr.lastX = pointer.x; tr.lastY = pointer.y;
        active = true;
        for (let s = 0; s < 2; s++) {
          const i = tr.head; tr.head = (tr.head + 1) % tr.n;
          _v3.a.set(pointer.nx, pointer.ny, 0.5).unproject(camera).sub(camera.position).normalize();
          _v3.b.copy(camera.position).addScaledVector(_v3.a, 26);
          tr.pos[i*3]   = _v3.b.x + (Math.random() - .5) * .6;
          tr.pos[i*3+1] = _v3.b.y + (Math.random() - .5) * .6;
          tr.pos[i*3+2] = _v3.b.z + (Math.random() - .5) * .6;
          tr.vel[i*3]   = (Math.random() - .5) * 2.2;
          tr.vel[i*3+1] = (Math.random() - .3) * 2.2;
          tr.vel[i*3+2] = (Math.random() - .5) * 1.4;
          tr.life[i] = 1;
        }
      }
      for (let i = 0; i < tr.n; i++) {
        if (tr.life[i] <= 0) continue;
        active = true;               /* includes the frame a particle hits 0, so it uploads once more */
        tr.life[i] = Math.max(0, tr.life[i] - dt * 1.15);
        tr.pos[i*3]   += tr.vel[i*3]   * dt;
        tr.pos[i*3+1] += tr.vel[i*3+1] * dt;
        tr.pos[i*3+2] += tr.vel[i*3+2] * dt;
      }
      /* idle pool = no buffer uploads at all */
      if (!active) return;
      tr.geo.attributes.position.needsUpdate = true;
      tr.geo.attributes.aLife.needsUpdate = true;
      tr.mat.uniforms.uColor.value.lerp(atmo.trailC, Math.min(1, dt * 2));
    }

    function updateWaves(t) {
      for (const w of waves) {
        if (!w.active) continue;
        const k = (t - w.t0) / 0.9;
        if (k >= 1) { w.active = false; w.mesh.visible = false; w.mesh.material.opacity = 0; continue; }
        const e = 1 - Math.pow(1 - k, 3);
        w.mesh.scale.setScalar(0.6 + e * 7.5);
        w.mesh.material.opacity = (1 - k) * 0.32;
      }
    }

    let perfClock = 0;
    let covered = true, warmed = false;

    function update(t, dt, f) {
      if (!ok) return;
      /* The opaque preloader hides everything until Enter — burning a
         fullscreen 5-octave fbm pass into an invisible canvas just heats
         the device. One warm-up render compiles the shaders, then idle. */
      if (covered) {
        if (!warmed) { renderer.render(scene, camera); warmed = true; }
        return;
      }
      perfClock = t;
      measure(dt);
      const calm = REDUCED ? 0.25 : 1;
      const eff  = REDUCED ? 0 : clamp(Math.max(f.warp, f.vel * 0.8), 0, 1);

      /* nebula breathes with audio + warp, drifts with scroll + pointer */
      if (nebMat) {
        const u = nebMat.uniforms;
        u.uTime.value = t * calm;
        u.uAudio.value = f.audio;
        u.uWarp.value = eff;
        u.uScroll.value = scrollProgress;
        u.uPointer.value.x = lerp(u.uPointer.value.x, pointer.nx, 0.04);
        u.uPointer.value.y = lerp(u.uPointer.value.y, pointer.ny, 0.04);
        const k = Math.min(1, dt * 1.6);
        u.uColA.value.lerp(atmo.nebA, k);
        u.uColB.value.lerp(atmo.nebB, k);
        scene.fog.color.lerp(atmo.fog, k);
      }
      if (starMat) starMat.uniforms.uTime.value = t * calm;

      /* hyperspace streaks fade with warp/velocity */
      if (streakLine) {
        const so = eff * 0.8;
        streakMat.opacity = so;
        streakLine.visible = so > 0.02;
      }

      if (!entered) {
        camera.position.x = Math.sin(t * 0.15) * 4 * calm + pointer.nx * 2;
        camera.position.y = Math.cos(t * 0.12) * 2 * calm + pointer.ny * 1.5;
        camera.position.z = 42 + Math.sin(t * 0.1) * 3 * calm;
        camera.lookAt(0, 0, 0);
        heroGroup.children.forEach(ch => {
          if (ch.userData.spin) {
            ch.rotation.y += ch.userData.spin * 0.012 * (ch.userData.dir || 1) * calm;
            ch.rotation.x += ch.userData.spin * 0.004 * calm;
          }
          if (ch.userData.angle !== undefined) orbit(ch, 0.012 * calm);
        });
        heroGroup.rotation.y = t * 0.05 * calm;
        heroGroup.scale.setScalar(1 + f.audio * 0.05 * calm);
      } else {
        heroGroup.visible = false;
        const targetZ = CAMERA_START_Z + (CAMERA_END_Z - CAMERA_START_Z) * scrollProgress;
        /* warp tightens the camera's follow so jumps feel like jumps */
        camera.position.z += (targetZ - camera.position.z) * (0.07 + eff * 0.05);
        camera.position.x += (pointer.nx * 2.0 - camera.position.x) * 0.035;
        camera.position.y += (pointer.ny * 1.3 - camera.position.y) * 0.035;
        camera.lookAt(pointer.nx * 1.2, pointer.ny * 0.7, camera.position.z - 18);

        if (!REDUCED) {
          /* velocity rolls the horizon; warp adds a faint tremor */
          camera.rotation.z += -f.dir * f.vel * 0.05 + Math.sin(t * 9) * f.warp * 0.012;
          const fovT = BASE_FOV + eff * 14;
          if (Math.abs(camera.fov - fovT) > 0.02) {
            camera.fov += (fovT - camera.fov) * 0.12;
            camera.updateProjectionMatrix();
          }
        }

        asteroids.forEach((a, idx) => {
          const ud = a.group.userData;
          const proximity = Math.max(0, 1 - Math.abs(camera.position.z - a.baseZ) / 42);
          /* Skip inner detail work for objects that are far off-screen. */
          const near = proximity > 0.01;
          if (near) {
            ud.core.rotation.y = t * (0.14 + idx * 0.03);
            ud.core.rotation.x = t * 0.07;
            ud.core.scale.setScalar(1 + proximity * (0.12 + f.audio * 0.14) + Math.sin(t * 1.4 + idx) * 0.02);
            ud.core.material.opacity = 0.2 + proximity * (0.42 + f.audio * 0.18);
            ud.mid.rotation.y = -t * (0.09 + idx * 0.02);
            ud.mid.material.opacity = 0.06 + proximity * 0.14;
            if (ud.outer.visible) ud.outer.rotation.y = t * 0.035;
            ud.ring.rotation.z = t * (0.18 + idx * 0.04);
            ud.ring.material.opacity = 0.22 + proximity * (0.14 + f.audio * 0.22);
            a.group.children.forEach(child => {
              if (child.userData && child.userData.angle !== undefined) orbit(child, 0.011);
            });
          }
        });
      }

      updateTrail(dt);
      updateWaves(t);
      renderer.render(scene, camera);
    }

    function onEnter() {
      covered = false;
      asteroids.forEach(a => { a.group.position.z = a.baseZ; });
      if (camera) camera.position.set(0, 0, CAMERA_START_Z);
    }

    function resize() {
      if (!ok) return;
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(innerWidth, innerHeight);
      const pr = lowPower ? 1 : Math.min(devicePixelRatio || 1, Q.dpr);
      renderer.setPixelRatio(pr);
      /* gl_PointSize is in drawing-buffer pixels — keep the shader
         multipliers in lockstep with the renderer's ratio (zoom changes,
         window dragged between monitors of different density) */
      if (starMat) starMat.uniforms.uPR.value = pr;
      if (trail)   trail.mat.uniforms.uPR.value = pr;
      if (nebMat)  nebMat.uniforms.uRes.value.set(innerWidth, innerHeight);
    }

    return { build, update, resize, onEnter, setPalette, spawnWave, get ok() { return ok; } };
  })();

  /* ═══════════════════════════════════════════════════════
     Audio — never fetched until the visitor opts in.
     An analyser taps the ambient track so the scene can pulse
     with the low band.
     ═══════════════════════════════════════════════════════ */
  const Sound = (function () {
    const el  = $('#ambient-audio');
    const btn = $('#sound-toggle');
    const KEY = 'phongink:sound';
    const TARGET = 0.55;
    /* localStorage throws outright in some privacy modes. */
    const store = {
      get() { try { return localStorage.getItem(KEY); } catch (e) { return null; } },
      set(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }
    };
    let wanted = store.get() !== 'off';
    let raf = null;
    let actx = null, analyser = null, freqData = null;

    el.volume = 0;

    function fade(to, ms) {
      cancelAnimationFrame(raf);
      const from = el.volume, t0 = performance.now();
      (function step(now) {
        const k = clamp((now - t0) / ms, 0, 1);
        el.volume = from + (to - from) * k;
        if (k < 1) raf = requestAnimationFrame(step);
        else if (to === 0) el.pause();
      })(t0);
    }

    /* Route the element through an analyser. Must happen after a user
       gesture; guarded because createMediaElementSource is one-shot and
       some browsers throw in odd states. */
    function initAnalyser() {
      if (analyser !== null || actx !== null) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        actx = new AC();
        const src = actx.createMediaElementSource(el);
        analyser = actx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.82;
        src.connect(analyser);
        analyser.connect(actx.destination);
        freqData = new Uint8Array(analyser.frequencyBinCount);
      } catch (e) { analyser = null; }
      if (actx && actx.state === 'suspended') actx.resume().catch(() => {});
    }

    /* Smoothed low-band level, 0..1 — consumed every frame by the scene. */
    function level() {
      if (!analyser || el.paused) return 0;
      analyser.getByteFrequencyData(freqData);
      let s = 0;
      for (let i = 1; i < 9; i++) s += freqData[i];
      return s / (8 * 255);
    }

    async function play() {
      try {
        el.preload = 'auto';
        /* Create the AudioContext synchronously inside the user gesture —
           on WebKit the await below can outlive the activation window
           (first play triggers the network fetch), and a context created
           after that starts suspended and silences the routed element. */
        initAnalyser();
        const p = el.play();
        if (actx && actx.state === 'suspended') actx.resume().catch(() => {});
        await p;
        fade(TARGET, 2600);
        return true;
      }
      catch (e) { return false; }
    }

    function reflect() { btn.setAttribute('aria-pressed', String(wanted && !el.paused)); }

    async function start() {
      if (REDUCED) wanted = false;      /* motion-sensitive visitors get silence by default */
      if (wanted) await play();
      reflect();
    }

    btn.addEventListener('click', async () => {
      wanted = !wanted;
      store.set(wanted ? 'on' : 'off');
      if (wanted) await play(); else fade(0, 500);
      reflect();
    });

    /* Don't keep playing into a backgrounded tab. */
    function suspend() { if (!el.paused) { el.dataset.wasPlaying = '1'; el.pause(); } }
    function resume()  {
      if (actx && actx.state === 'suspended') actx.resume().catch(() => {});
      if (el.dataset.wasPlaying === '1' && wanted) { el.dataset.wasPlaying = ''; play(); }
    }

    return { start, suspend, resume, level };
  })();

  /* ═══════════════════════════════════════════════════════
     Menu
     ═══════════════════════════════════════════════════════ */
  const Menu = (function () {
    const nav = $('#menu');
    const btn = $('#menu-toggle');
    let open = false;

    function set(next) {
      open = next;
      nav.classList.toggle('is-open', open);
      nav.inert = !open;
      btn.setAttribute('aria-expanded', String(open));
      btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      if (lenis) open ? lenis.stop() : lenis.start();
      if (open) $('.menu-list button', nav).focus({ preventScroll:true });
    }

    btn.addEventListener('click', () => set(!open));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && open) { set(false); btn.focus(); } });

    function mark(i) {
      $$('.menu-list button', nav).forEach((b, k) => b.classList.toggle('is-current', k === i));
    }
    return { close:() => open && set(false), mark };
  })();

  /* ═══════════════════════════════════════════════════════
     Chapters
     ═══════════════════════════════════════════════════════ */
  const Chapters = (function () {
    const stage  = $('#text-stage');
    const bar    = $('#progress');
    const hud    = $('#hud-index');
    const hint   = $('#scroll-hint');
    const blocks = $$('.chapter');
    const n      = blocks.length;
    let lastChapter = -1;
    let introLevel = 0;
    let nextGlitch = 3;

    const CHROMA  = !REDUCED;                     /* chromatic split on char reveal */
    const DESC_FX = !REDUCED && !IS_MOBILE;       /* blur-in on paragraphs */

    /* Split each title into words → chars so letters can cascade
       without ever breaking mid-word at a line wrap. */
    function splitTitles() {
      $$('.title').forEach(el => {
        const text = el.textContent.trim();
        el.textContent = '';
        text.split(/(\s+)/).forEach(piece => {
          if (!piece.trim()) { el.appendChild(document.createTextNode(' ')); return; }
          const word = document.createElement('span');
          word.className = 'word';
          Array.prototype.forEach.call(piece, ch => {
            const s = document.createElement('span');
            s.className = 'char';
            s.textContent = ch;
            word.appendChild(s);
          });
          el.appendChild(word);
        });
      });
    }

    /* The hero starts at scroll 0 — no dead lead-in — and contact runs
       long so the journey never trails off into an empty scene. */
    function layout() {
      const gapW = 0.36;   /* travel between objects — long enough to breathe, short enough not to feel empty */
      parts = [];
      let c = 0;
      for (let i = 0; i < n; i++) {
        const w = i === 0 ? 1.7 : (i === n - 1 ? 2.4 : 1.4);
        parts.push({ type:'chapter', index:i, start:c, end:c + w });
        c += w;
        if (i < n - 1) { parts.push({ type:'gap', start:c, end:c + gapW }); c += gapW; }
      }
      parts.forEach(p => { p.start /= c; p.end /= c; });
    }

    function applyChapter(block, p, idx) {
      const isLast = idx === n - 1;
      const label  = $('.label', block);
      const chars  = $$('.char', block);
      const desc   = $('.desc', block);
      const extras = [$('.actions', block), $('.btn-mark', block), $('.socials', block), $('.mail', block)]
                       .filter(Boolean);

      if (p <= 0.015 || (!isLast && p >= 0.99)) {
        block.style.opacity = 0;
        block.classList.remove('is-active');
        return;
      }
      block.classList.add('is-active');

      let o = 1;
      if (p < 0.10) o = p / 0.10;
      else if (!isLast && p > 0.82) o = (1 - p) / 0.18;
      block.style.opacity = o;

      if (label) {
        const lp = clamp((p - 0.03) / 0.10, 0, 1);
        label.style.opacity = lp;
        label.style.transform = 'translateY(' + ((1 - lp) * 8) + 'px)';
      }

      if (REDUCED) {
        chars.forEach(ch => { ch.style.opacity = 1; ch.style.transform = 'none'; ch.style.textShadow = 'none'; });
      } else {
        const start = 0.08, range = 0.30;
        chars.forEach((ch, i) => {
          const threshold = start + ((i + 0.5) / Math.max(chars.length, 1)) * range;
          const a = clamp((p - threshold) / 0.035, 0, 1);
          ch.style.opacity = a;
          ch.style.transform = 'translateY(' + ((1 - a) * 14) + 'px)';
          /* chromatic split that collapses as the letter lands;
             dedup the write — settled chars would otherwise get a
             redundant style set on every scroll tick */
          if (CHROMA) {
            let s = 'none';
            if (a > 0.01 && a < 0.99) {
              const g = 1 - a;
              s = (5 * g).toFixed(2) + 'px 0 rgba(255,60,90,' + (0.85 * g).toFixed(2) + '), ' +
                  (-5 * g).toFixed(2) + 'px 0 rgba(90,200,255,' + (0.85 * g).toFixed(2) + ')';
            }
            if (ch.__ts !== s) { ch.__ts = s; ch.style.textShadow = s; }
          }
        });
      }

      const dp = clamp((p - 0.32) / 0.14, 0, 1);
      if (desc) {
        desc.style.opacity = dp;
        desc.style.transform = 'translateY(' + ((1 - dp) * 10) + 'px)';
        if (DESC_FX) desc.style.filter = dp < 1 ? 'blur(' + ((1 - dp) * 5).toFixed(1) + 'px)' : '';
      }

      const ep = clamp((p - 0.42) / 0.12, 0, 1);
      extras.forEach(el => { el.style.opacity = ep; el.style.transform = 'translateY(' + ((1 - ep) * 8) + 'px)'; });
    }

    function reset() {
      blocks.forEach(b => {
        b.style.opacity = 0;
        b.classList.remove('is-active');
        $$('.char', b).forEach(c => { c.style.opacity = 0; c.style.transform = 'translateY(14px)'; c.style.textShadow = 'none'; });
        ['.label', '.desc', '.actions', '.btn-mark', '.socials', '.mail'].forEach(sel => {
          const el = $(sel, b);
          if (el) { el.style.opacity = 0; el.style.transform = 'translateY(10px)'; if (el.style.filter) el.style.filter = ''; }
        });
      });
    }

    function setChapter(i) {
      if (i === lastChapter || i < 0) return;
      lastChapter = i;
      activeChapter = i;
      const p = PALETTES[i % PALETTES.length];
      document.documentElement.style.setProperty('--chapter', p.css);
      document.documentElement.style.setProperty('--chapter-ink', p.ink);
      hud.textContent = pad2(i + 1);
      Menu.mark(i);
      Scene.setPalette(i);
    }

    function onScroll(p) {
      scrollProgress = p;
      bar.style.transform = 'scaleX(' + p + ')';
      hint.classList.toggle('is-hidden', p > 0.015);

      let chapter = -1, localP = 0;
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (p >= part.start && p < part.end) {
          if (part.type === 'chapter') { chapter = part.index; localP = (p - part.start) / (part.end - part.start); }
          break;
        }
      }
      /* Hold on contact through the tail so the journey never ends on silence. */
      if (p >= 0.92) { chapter = n - 1; localP = Math.min(1, Math.max(localP, 0.5 + (p - 0.92) / 0.08)); }
      /* The hero animates itself in on entry and stays revealed at the top,
         so landing in the space never shows an empty frame. */
      if (chapter === 0) localP = Math.max(localP, introLevel);

      if (chapter >= 0) setChapter(chapter);
      blocks.forEach((block, i) => {
        if (i === chapter) applyChapter(block, localP, i);
        else if (block.style.opacity !== '0') { block.style.opacity = 0; block.classList.remove('is-active'); }
      });
    }

    function scrollTo(i) {
      const part = parts.find(p => p.type === 'chapter' && p.index === i);
      if (!part) return;
      /* hyperspace jump: FOV kick + streaks + flash, scaled by distance */
      if (!REDUCED && Scene.ok && i !== activeChapter) {
        fx.warp = clamp(0.45 + Math.abs(i - activeChapter) * 0.18, 0, 1);
        warpFlash();
      }
      const max = document.documentElement.scrollHeight - innerHeight;
      const y   = (part.start + (part.end - part.start) * 0.55) * max;
      if (lenis) lenis.scrollTo(y, { duration:1.5, easing:t => 1 - Math.pow(1 - t, 3) });
      else window.scrollTo({ top:y, behavior:REDUCED ? 'auto' : 'smooth' });
    }

    /* Occasional glitch burst on the settled title of the active chapter —
       transform + chromatic shadow only, so layout never jiggles. */
    function glitchTick(t) {
      if (REDUCED || t < nextGlitch) return;
      nextGlitch = t + 1.6 + Math.random() * 2.6;
      const block = blocks[activeChapter];
      if (!block || !block.classList.contains('is-active')) return;
      const chars = $$('.char', block).filter(c => parseFloat(c.style.opacity) >= 0.99);
      if (!chars.length) return;
      const count = 1 + (Math.random() * 3 | 0);
      for (let k = 0; k < count; k++) {
        const ch = chars[(Math.random() * chars.length) | 0];
        ch.style.transform =
          'translate(' + (Math.random() * 8 - 4).toFixed(1) + 'px,' + (Math.random() * 4 - 2).toFixed(1) + 'px)' +
          ' skewX(' + (Math.random() * 36 - 18).toFixed(1) + 'deg)';
        ch.style.textShadow = '3px 0 rgba(255,60,90,.9), -3px 0 rgba(90,200,255,.9)';
        ch.__ts = 'burst';   /* keep the chroma dedup cache honest */
        setTimeout(() => {
          /* if the chapter scrolled mid-burst, applyChapter already owns
             this char's state — don't clobber it with settled values */
          if (parseFloat(ch.style.opacity) >= 0.99) {
            ch.style.transform = 'translateY(0)';
            ch.style.textShadow = 'none';
            ch.__ts = 'none';
          }
        }, 60 + Math.random() * 90);
      }
    }

    /* Prefer ScrollTrigger, but keep working if a CDN is blocked. */
    function bindScroll() {
      if (HAS_GSAP) {
        ScrollTrigger.create({
          trigger:$('#scroll-space'), start:'top top', end:'bottom bottom', scrub:true,
          onUpdate:self => onScroll(self.progress)
        });
        return;
      }
      const native = () => {
        const max = document.documentElement.scrollHeight - innerHeight;
        onScroll(max > 0 ? clamp(scrollY / max, 0, 1) : 0);
      };
      addEventListener('scroll', native, { passive:true });
      native();
    }

    /* Hero reveal on entry, then scroll takes over from wherever it left off. */
    function playIntro() {
      const dur = REDUCED ? 1 : 1700, t0 = performance.now();
      (function step(now) {
        const k = clamp((now - t0) / dur, 0, 1);
        introLevel = (1 - Math.pow(1 - k, 3)) * 0.62;
        onScroll(scrollProgress);
        if (k < 1) requestAnimationFrame(step);
      })(t0);
    }

    function init() {
      splitTitles();
      layout();
      reset();
      setChapter(0);
      bindScroll();
      playIntro();
    }

    return { init, scrollTo, glitchTick };
  })();

  /* ═══════════════════════════════════════════════════════
     Smooth scroll
     ═══════════════════════════════════════════════════════ */
  function initLenis() {
    if (REDUCED || !HAS_GSAP || typeof Lenis === 'undefined') return;
    lenis = new Lenis({
      duration:1.5,
      easing:t => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel:true,
      syncTouch:false      /* native inertia on touch beats a JS re-implementation */
    });
    lenis.on('scroll', ScrollTrigger.update);
    /* One driver only — the old build ran both a bare rAF loop and the
       GSAP ticker, stepping Lenis twice per frame. */
    gsap.ticker.add(t => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }

  /* ═══════════════════════════════════════════════════════
     Master loop — one place computes the per-frame FX signals
     ═══════════════════════════════════════════════════════ */
  let rafId = null, last = 0, clock = 0, lastProg = 0;

  const stageEl = $('#text-stage');
  const STAGE_PARALLAX = !COARSE && !REDUCED;
  let spx = 0, spy = 0;

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    clock += dt;

    /* scroll velocity, warp decay, audio level */
    const rawV = (scrollProgress - lastProg) / Math.max(dt, 1e-4);
    lastProg = scrollProgress;
    if (rawV !== 0) fx.dir = rawV > 0 ? 1 : -1;
    fx.vel  = lerp(fx.vel, clamp(Math.abs(rawV) * 5, 0, 1), 0.09);
    fx.warp *= Math.exp(-dt * 1.8);
    /* motion-sensitive visitors get a still scene, not a synthetic pulse */
    const lv = REDUCED ? 0 : Sound.level();
    const targetA = REDUCED ? 0 : (lv > 0.01 ? lv : 0.16 + 0.1 * Math.sin(clock * 0.85));
    fx.audio = lerp(fx.audio, targetA, 0.09);

    Cursor.update();
    if (entered) Chapters.glitchTick(clock);

    /* the text stage floats gently against the camera for depth */
    if (STAGE_PARALLAX && entered) {
      spx = lerp(spx, pointer.nx * -9, 0.05);
      spy = lerp(spy, pointer.ny * 7, 0.05);
      stageEl.style.transform = 'translate3d(' + spx.toFixed(2) + 'px,' + spy.toFixed(2) + 'px,0)';
    }

    Scene.update(clock, dt, fx);
  }
  function startLoop() { if (rafId === null) { last = performance.now(); rafId = requestAnimationFrame(frame); } }
  function stopLoop()  { if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; } }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stopLoop(); Sound.suspend(); }
    else { startLoop(); Sound.resume(); }
  });

  /* ═══════════════════════════════════════════════════════
     Resize — coalesced, and deaf to mobile URL-bar jitter
     ═══════════════════════════════════════════════════════ */
  let resizeRaf = null, lastW = innerWidth, lastH = innerHeight;
  addEventListener('resize', () => {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = null;
      const w = innerWidth, h = innerHeight;
      if (COARSE && w === lastW && Math.abs(h - lastH) < 120) return;
      lastW = w; lastH = h;
      Scene.resize();
      if (entered && HAS_GSAP) ScrollTrigger.refresh();
    });
  }, { passive:true });

  /* ═══════════════════════════════════════════════════════
     Preloader
     ═══════════════════════════════════════════════════════ */
  const Loader = (function () {
    const el     = $('#preloader');
    const num    = $('#pre-num');
    const fill   = $('#pre-fill');
    const status = $('#pre-status');
    const btn    = $('#enter-btn');
    let target = 0, shown = 0, ready = false, raf = null;
    const t0 = performance.now();

    const PHRASES = ['Calibrating scene', 'Compiling shaders', 'Warming particles', 'Tuning frequencies'];
    let phraseI = 0;
    const cycle = setInterval(() => {
      if (ready) { clearInterval(cycle); return; }
      status.textContent = PHRASES[phraseI++ % PHRASES.length];
    }, 640);

    function to(v) { target = Math.max(target, clamp(v, 0, 100)); }

    function tick() {
      shown = lerp(shown, target, 0.12);
      if (target - shown < 0.4) shown = target;
      num.textContent = pad2(Math.round(shown));
      fill.style.transform = 'scaleX(' + (shown / 100) + ')';
      if (shown >= 100 && !ready) { ready = true; onReady(); }
      if (!ready) raf = requestAnimationFrame(tick);
    }

    function onReady() {
      clearInterval(cycle);
      status.textContent = 'Ready';
      status.classList.add('is-ready');
      btn.disabled = false;
      btn.classList.add('is-ready');
      btn.focus({ preventScroll:true });
    }

    function onReadyMilestones() {
      /* Real signals, not a fake timer: scene built → fonts → full load. */
      to(Scene.ok || document.body.classList.contains('no-webgl') ? 45 : 20);
      (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => to(72));
      if (document.readyState === 'complete') to(94);
      else addEventListener('load', () => to(94), { once:true });
      /* A preloader that blinks past is worse than no preloader. */
      const floor = () => {
        const elapsed = performance.now() - t0;
        to(Math.min(94, (elapsed / 1400) * 94));
        if (target < 94) requestAnimationFrame(floor);
        else setTimeout(() => to(100), 260);
      };
      floor();
    }

    function enter() {
      if (!ready) return;
      entered = true;
      Scene.onEnter();
      Sound.start();

      el.classList.add('is-gone');
      setTimeout(() => { el.hidden = true; }, 1100);

      document.body.classList.remove('is-loading');
      document.body.classList.add('is-ready');
      $('#site-header').classList.add('is-shown');
      $('#progress').classList.add('is-shown');

      initLenis();
      Chapters.init();
      Cursor.bind();

      /* arrive with a jump, not a fade */
      if (!REDUCED && Scene.ok) { fx.warp = 0.9; warpFlash(); }
    }

    btn.addEventListener('click', enter);

    function start() { onReadyMilestones(); tick(); }
    return { start };
  })();

  /* ═══════════════════════════════════════════════════════
     Boot
     ═══════════════════════════════════════════════════════ */
  document.addEventListener('click', e => {
    const trigger = e.target.closest('[data-goto]');
    if (!trigger) return;
    e.preventDefault();
    Menu.close();
    if (entered) Chapters.scrollTo(Number(trigger.dataset.goto));
  });

  /* shockwave on click/tap into the scene (not on UI) */
  document.addEventListener('pointerdown', e => {
    if (REDUCED || !Scene.ok || !entered) return;
    if (e.target.closest('a, button, #site-header, #menu, #preloader')) return;
    Scene.spawnWave(
      (e.clientX / innerWidth) * 2 - 1,
      -(e.clientY / innerHeight) * 2 + 1
    );
  }, { passive:true });

  Scene.build();
  Cursor.bind();
  startLoop();
  Loader.start();
})();
