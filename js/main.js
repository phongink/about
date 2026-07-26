/* ═══════════════════════════════════════════════════════════
   phongink — personal space
   Single master rAF drives the cursor + scene; GSAP's ticker
   drives Lenis. Everything pauses when the tab is hidden.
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
    ? { stars:1100, heroPoints:180, localPoints:80, shards:8, dpr:1.5, segs:48 }
    : { stars:2800, heroPoints:400, localPoints:190, shards:12, dpr:2,  segs:80 };

  const ASTEROID_COUNT   = 5;
  const ASTEROID_SPACING = 52;
  const CAMERA_START_Z   = 36;
  const CAMERA_END_Z     = -(ASTEROID_COUNT - 1) * ASTEROID_SPACING + 6;

  /* ── Shared state ─────────────────────────────────────── */
  let entered = false;
  let scrollProgress = 0;
  let activeChapter = 0;
  let lenis = null;
  let parts = [];

  const pointer = { x:0, y:0, nx:0, ny:0 };   /* px + normalised */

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
      if (REDUCED || COARSE || typeof gsap === 'undefined') return;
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
      camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.1, 400);
      camera.position.set(0, 0, 42);

      renderer.setSize(innerWidth, innerHeight);
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.dpr));
      renderer.setClearColor(0x050507, 1);

      heroGroup = createHero();
      for (let i = 0; i < ASTEROID_COUNT; i++) asteroids.push(createAsteroid(i));
      starField = createStars();

      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); ok = false; }, false);
      canvas.addEventListener('webglcontextrestored', () => { ok = true; }, false);

      ok = true;
      return true;
    }

    function fail() {
      document.body.classList.add('no-webgl');
      return false;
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

    function createStars() {
      const n = Q.stars;
      const pos = new Float32Array(n * 3);
      const col = new Float32Array(n * 3);
      const sc  = [[1,.3,.42],[1,.55,.26],[1,.42,.8],[.75,.52,.99],[.37,.92,.83]];
      for (let i = 0; i < n; i++) {
        pos[i*3]     = (Math.random() - 0.5) * 200;
        pos[i*3 + 1] = (Math.random() - 0.5) * 140;
        pos[i*3 + 2] = 60 - Math.random() * 320;
        const c = sc[i % 5];
        col[i*3] = c[0]; col[i*3+1] = c[1]; col[i*3+2] = c[2];
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color',    new THREE.BufferAttribute(col, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({
        size:0.14, transparent:true, opacity:0.65, sizeAttenuation:true,
        depthWrite:false, blending:THREE.AdditiveBlending, vertexColors:true }));
      scene.add(pts);
      return pts;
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
        asteroids.forEach(a => { if (a.group.userData.outer) a.group.userData.outer.visible = false; });
        if (starField) starField.material.opacity = 0.4;
      }
    }

    function orbit(child, speed) {
      child.userData.angle += child.userData.speed * speed;
      child.position.x = Math.cos(child.userData.angle) * child.userData.radius;
      child.position.z = Math.sin(child.userData.angle) * child.userData.radius;
      child.position.y = child.userData.y + Math.sin(child.userData.angle * 1.25) * 1.45;
      child.rotation.x += 0.013; child.rotation.y += 0.010;
    }

    function update(t, dt) {
      if (!ok) return;
      measure(dt);
      const calm = REDUCED ? 0.25 : 1;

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
      } else {
        heroGroup.visible = false;
        const targetZ = CAMERA_START_Z + (CAMERA_END_Z - CAMERA_START_Z) * scrollProgress;
        camera.position.z += (targetZ - camera.position.z) * 0.07;
        camera.position.x += (pointer.nx * 2.0 - camera.position.x) * 0.035;
        camera.position.y += (pointer.ny * 1.3 - camera.position.y) * 0.035;
        camera.lookAt(pointer.nx * 1.2, pointer.ny * 0.7, camera.position.z - 18);

        asteroids.forEach((a, idx) => {
          const ud = a.group.userData;
          const proximity = Math.max(0, 1 - Math.abs(camera.position.z - a.baseZ) / 42);
          /* Skip inner detail work for objects that are far off-screen. */
          const near = proximity > 0.01;
          if (near) {
            ud.core.rotation.y = t * (0.14 + idx * 0.03);
            ud.core.rotation.x = t * 0.07;
            ud.core.scale.setScalar(1 + proximity * 0.12 + Math.sin(t * 1.4 + idx) * 0.02);
            ud.core.material.opacity = 0.2 + proximity * 0.42;
            ud.mid.rotation.y = -t * (0.09 + idx * 0.02);
            ud.mid.material.opacity = 0.06 + proximity * 0.14;
            if (ud.outer.visible) ud.outer.rotation.y = t * 0.035;
            ud.ring.rotation.z = t * (0.18 + idx * 0.04);
            a.group.children.forEach(child => {
              if (child.userData && child.userData.angle !== undefined) orbit(child, 0.011);
            });
          }
        });
      }
      if (starField) starField.rotation.z = t * 0.005;
      renderer.render(scene, camera);
    }

    function onEnter() {
      asteroids.forEach(a => { a.group.position.z = a.baseZ; });
      if (camera) camera.position.set(0, 0, CAMERA_START_Z);
    }

    function resize() {
      if (!ok) return;
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(innerWidth, innerHeight);
      renderer.setPixelRatio(lowPower ? 1 : Math.min(devicePixelRatio || 1, Q.dpr));
    }

    return { build, update, resize, onEnter, get ok() { return ok; } };
  })();

  /* ═══════════════════════════════════════════════════════
     Audio — never fetched until the visitor opts in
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

    async function play() {
      try { el.preload = 'auto'; await el.play(); fade(TARGET, 2600); return true; }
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
    function resume()  { if (el.dataset.wasPlaying === '1' && wanted) { el.dataset.wasPlaying = ''; play(); } }

    return { start, suspend, resume };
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
        chars.forEach(ch => { ch.style.opacity = 1; ch.style.transform = 'none'; });
      } else {
        const start = 0.08, range = 0.30;
        chars.forEach((ch, i) => {
          const threshold = start + ((i + 0.5) / Math.max(chars.length, 1)) * range;
          const a = clamp((p - threshold) / 0.035, 0, 1);
          ch.style.opacity = a;
          ch.style.transform = 'translateY(' + ((1 - a) * 14) + 'px)';
        });
      }

      const dp = clamp((p - 0.32) / 0.14, 0, 1);
      if (desc) { desc.style.opacity = dp; desc.style.transform = 'translateY(' + ((1 - dp) * 10) + 'px)'; }

      const ep = clamp((p - 0.42) / 0.12, 0, 1);
      extras.forEach(el => { el.style.opacity = ep; el.style.transform = 'translateY(' + ((1 - ep) * 8) + 'px)'; });
    }

    function reset() {
      blocks.forEach(b => {
        b.style.opacity = 0;
        b.classList.remove('is-active');
        $$('.char', b).forEach(c => { c.style.opacity = 0; c.style.transform = 'translateY(14px)'; });
        ['.label', '.desc', '.actions', '.btn-mark', '.socials', '.mail'].forEach(sel => {
          const el = $(sel, b);
          if (el) { el.style.opacity = 0; el.style.transform = 'translateY(10px)'; }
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
      const max = document.documentElement.scrollHeight - innerHeight;
      const y   = (part.start + (part.end - part.start) * 0.55) * max;
      if (lenis) lenis.scrollTo(y, { duration:1.5, easing:t => 1 - Math.pow(1 - t, 3) });
      else window.scrollTo({ top:y, behavior:REDUCED ? 'auto' : 'smooth' });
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

    return { init, scrollTo };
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
     Master loop
     ═══════════════════════════════════════════════════════ */
  let rafId = null, last = 0, clock = 0;

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    clock += dt;
    Cursor.update();
    Scene.update(clock, dt);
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

  Scene.build();
  Cursor.bind();
  startLoop();
  Loader.start();
})();
