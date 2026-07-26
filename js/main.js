/* phongink — main */
const PALETTES = [
  { core:0xff4d6a, mid:0xff6b81, outer:0xff8fa3, ring:0xffb3c1, accent:0xffd0d9, css:'#ff4d6a' },
  { core:0xff8c42, mid:0xffa05c, outer:0xffb87a, ring:0xffd0a0, accent:0xffe4c4, css:'#ff8c42' },
  { core:0xff6bcb, mid:0xff85d5, outer:0xffa3e0, ring:0xffc2eb, accent:0xffdcf3, css:'#ff6bcb' },
  { core:0xc084fc, mid:0xd0a3fd, outer:0xe0c2fe, ring:0xedd5ff, accent:0xf5e8ff, css:'#c084fc' },
  { core:0x5eead4, mid:0x7ef0de, outer:0x99f6e4, ring:0xb8faf0, accent:0xd5fcf6, css:'#5eead4' }
];

const ambientEl = document.getElementById('ambient-audio');
ambientEl.volume = 0;

async function startAmbient(){
  try {
    ambientEl.currentTime = 0;
    await ambientEl.play();
    const start = performance.now();
    const dur = 2800;
    function fade(now){
      const t = Math.min(1, (now - start) / dur);
      ambientEl.volume = t * 0.55;
      if (t < 1) requestAnimationFrame(fade);
    }
    requestAnimationFrame(fade);
  } catch(e) {
    console.warn('Audio play failed', e);
  }
}

const cursor = document.getElementById('cursor');
const ring = document.getElementById('cursor-ring');
let mx = 0, my = 0, cx = 0, cy = 0, rx = 0, ry = 0;
document.addEventListener('mousemove', e => { mx = e.clientX; my = e.clientY; });
(function loop(){
  cx += (mx - cx) * 0.2; cy += (my - cy) * 0.2;
  rx += (mx - rx) * 0.08; ry += (my - ry) * 0.08;
  cursor.style.left = cx + 'px'; cursor.style.top = cy + 'px';
  ring.style.left = rx + 'px'; ring.style.top = ry + 'px';
  requestAnimationFrame(loop);
})();
function bindHover(){
  document.querySelectorAll('.hover-target, a, button').forEach(el => {
    el.addEventListener('mouseenter', () => { cursor.classList.add('hover'); ring.classList.add('hover'); });
    el.addEventListener('mouseleave', () => { cursor.classList.remove('hover'); ring.classList.remove('hover'); });
  });
  document.querySelectorAll('.magnetic').forEach(el => {
    el.addEventListener('mousemove', e => {
      const r = el.getBoundingClientRect();
      gsap.to(el, { x: (e.clientX - r.left - r.width / 2) * 0.25, y: (e.clientY - r.top - r.height / 2) * 0.25, duration: 0.4, ease: 'power3.out' });
    });
    el.addEventListener('mouseleave', () => gsap.to(el, { x: 0, y: 0, duration: 0.7, ease: 'elastic.out(1, 0.4)' }));
  });
}
bindHover();

let scene, camera, renderer, mouse3D = { x: 0, y: 0 };
let scrollProgress = 0;
let entered = false;
let asteroids = [];
let starField;
let heroGroup;

const ASTEROID_COUNT = 5;
const ASTEROID_SPACING = 52;
const CAMERA_START_Z = 36;
const CAMERA_END_Z = -(ASTEROID_COUNT - 1) * ASTEROID_SPACING + 6;

function createAsteroid(index, zPos){
  const g = new THREE.Group();
  g.position.z = zPos;
  const p = PALETTES[index % PALETTES.length];
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(3.4 + index * 0.25, 1),
    new THREE.MeshBasicMaterial({ color: p.core, wireframe: true, transparent: true, opacity: 0.42 })
  );
  g.add(core);
  const mid = new THREE.Mesh(
    new THREE.IcosahedronGeometry(5.6 + index * 0.35, 1),
    new THREE.MeshBasicMaterial({ color: p.mid, wireframe: true, transparent: true, opacity: 0.14 })
  );
  g.add(mid);
  const outer = new THREE.Mesh(
    new THREE.IcosahedronGeometry(8.6 + index * 0.4, 0),
    new THREE.MeshBasicMaterial({ color: p.outer, wireframe: true, transparent: true, opacity: 0.055 })
  );
  g.add(outer);
  const ringMesh = new THREE.Mesh(
    new THREE.TorusGeometry(7.1 + index * 0.35, 0.08, 6, 80),
    new THREE.MeshBasicMaterial({ color: p.ring, transparent: true, opacity: 0.32 })
  );
  ringMesh.rotation.x = Math.PI * (0.35 + index * 0.08);
  ringMesh.rotation.y = Math.PI * 0.12 * index;
  g.add(ringMesh);
  if (index % 2 === 0) {
    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(9.3 + index * 0.25, 0.05, 6, 90),
      new THREE.MeshBasicMaterial({ color: p.accent, transparent: true, opacity: 0.14 })
    );
    ring2.rotation.x = Math.PI * 0.58;
    ring2.rotation.z = Math.PI * 0.18;
    g.add(ring2);
  }
  const shardCount = 5 + (index % 3);
  for (let i = 0; i < shardCount; i++) {
    const sz = 0.35 + Math.random() * 0.5;
    const shard = new THREE.Mesh(
      new THREE.TetrahedronGeometry(sz, 0),
      new THREE.MeshBasicMaterial({ color: p.accent, wireframe: true, transparent: true, opacity: 0.45 })
    );
    const ang = (i / shardCount) * Math.PI * 2;
    const rad = 11 + Math.random() * 3.5;
    shard.userData = { angle: ang, radius: rad, speed: 0.18 + Math.random() * 0.25, y: (Math.random() - 0.5) * 5 };
    g.add(shard);
  }
  const localCount = 190;
  const pos = new Float32Array(localCount * 3);
  for (let i = 0; i < localCount; i++) {
    const r = 4 + Math.random() * 13;
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    pos[i * 3 + 1] = r * Math.sin(ph) * Math.sin(th);
    pos[i * 3 + 2] = r * Math.cos(ph);
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.add(new THREE.Points(pGeo, new THREE.PointsMaterial({
    color: p.core, size: 0.24, transparent: true, opacity: 0.55,
    sizeAttenuation: true, depthWrite: false, blending: THREE.AdditiveBlending
  })));
  g.userData = { core, mid, outer, ring: ringMesh, index };
  scene.add(g);
  return { group: g, z: zPos };
}

function createHeroObject(){
  const g = new THREE.Group();
  g.position.z = 0;
  const shells = [
    { r: 2.8, color: 0xff4d6a, op: 0.5, detail: 1 },
    { r: 4.6, color: 0xff8c42, op: 0.22, detail: 1 },
    { r: 6.8, color: 0xff6bcb, op: 0.12, detail: 1 },
    { r: 9.2, color: 0xc084fc, op: 0.07, detail: 0 },
    { r: 12.0, color: 0x5eead4, op: 0.04, detail: 0 }
  ];
  shells.forEach((s, i) => {
    const m = new THREE.Mesh(
      new THREE.IcosahedronGeometry(s.r, s.detail),
      new THREE.MeshBasicMaterial({ color: s.color, wireframe: true, transparent: true, opacity: s.op })
    );
    m.userData = { spin: 0.08 + i * 0.03, dir: i % 2 === 0 ? 1 : -1 };
    g.add(m);
  });
  const rings = [
    { r: 7.5, color: 0xff6bcb, op: 0.3, rx: 0.4 },
    { r: 10, color: 0x5eead4, op: 0.2, rx: 0.65 },
    { r: 12.5, color: 0xc084fc, op: 0.12, rx: 0.25 }
  ];
  rings.forEach((r, i) => {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(r.r, 0.06, 6, 100),
      new THREE.MeshBasicMaterial({ color: r.color, transparent: true, opacity: r.op })
    );
    mesh.rotation.x = Math.PI * r.rx;
    mesh.userData = { spin: 0.15 + i * 0.05 };
    g.add(mesh);
  });
  const cols = [0xff4d6a, 0xff8c42, 0xff6bcb, 0xc084fc, 0x5eead4];
  for (let i = 0; i < 12; i++) {
    const shard = new THREE.Mesh(
      new THREE.TetrahedronGeometry(0.4 + Math.random() * 0.5, 0),
      new THREE.MeshBasicMaterial({ color: cols[i % 5], wireframe: true, transparent: true, opacity: 0.55 })
    );
    shard.userData = { angle: (i / 12) * Math.PI * 2, radius: 14 + Math.random() * 4, speed: 0.15 + Math.random() * 0.2, y: (Math.random() - 0.5) * 6 };
    g.add(shard);
  }
  const cnt = 400;
  const pos = new Float32Array(cnt * 3);
  const col = new Float32Array(cnt * 3);
  const sc = [[1, 0.3, 0.42], [1, 0.55, 0.26], [1, 0.42, 0.8], [0.75, 0.52, 0.99], [0.37, 0.92, 0.83]];
  for (let i = 0; i < cnt; i++) {
    const r = 3 + Math.random() * 16;
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    pos[i * 3 + 1] = r * Math.sin(ph) * Math.sin(th);
    pos[i * 3 + 2] = r * Math.cos(ph);
    const c = sc[i % 5];
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.add(new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.2, transparent: true, opacity: 0.7, sizeAttenuation: true,
    depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true
  })));
  scene.add(g);
  return g;
}

function initThree(){
  const canvas = document.getElementById('webgl');
  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0a0608, 0.007);
  camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 400);
  camera.position.set(0, 0, 42);
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x0a0608, 1);

  heroGroup = createHeroObject();

  for (let i = 0; i < ASTEROID_COUNT; i++) {
    const a = createAsteroid(i, -i * ASTEROID_SPACING);
    a.group.position.z = -i * ASTEROID_SPACING - 80;
    a.baseZ = -i * ASTEROID_SPACING;
    asteroids.push(a);
  }

  const starCount = 2800;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  const sc = [[1, 0.3, 0.42], [1, 0.55, 0.26], [1, 0.42, 0.8], [0.75, 0.52, 0.99], [0.37, 0.92, 0.83]];
  for (let i = 0; i < starCount; i++) {
    starPos[i * 3] = (Math.random() - 0.5) * 200;
    starPos[i * 3 + 1] = (Math.random() - 0.5) * 140;
    starPos[i * 3 + 2] = 60 - Math.random() * 320;
    const c = sc[i % 5];
    starCol[i * 3] = c[0]; starCol[i * 3 + 1] = c[1]; starCol[i * 3 + 2] = c[2];
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  starField = new THREE.Points(starGeo, new THREE.PointsMaterial({
    size: 0.14, transparent: true, opacity: 0.65, sizeAttenuation: true,
    depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true
  }));
  scene.add(starField);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
  document.addEventListener('mousemove', e => {
    mouse3D.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse3D.y = -(e.clientY / window.innerHeight) * 2 + 1;
  });

  (function animate(){
    requestAnimationFrame(animate);
    const t = performance.now() * 0.001;

    if (!entered) {
      camera.position.x = Math.sin(t * 0.15) * 4 + mouse3D.x * 2;
      camera.position.y = Math.cos(t * 0.12) * 2 + mouse3D.y * 1.5;
      camera.position.z = 42 + Math.sin(t * 0.1) * 3;
      camera.lookAt(0, 0, 0);
      if (heroGroup) {
        heroGroup.children.forEach(ch => {
          if (ch.userData.spin) {
            ch.rotation.y += ch.userData.spin * 0.012 * (ch.userData.dir || 1);
            ch.rotation.x += ch.userData.spin * 0.004;
          }
          if (ch.userData.angle !== undefined) {
            ch.userData.angle += ch.userData.speed * 0.012;
            ch.position.x = Math.cos(ch.userData.angle) * ch.userData.radius;
            ch.position.z = Math.sin(ch.userData.angle) * ch.userData.radius;
            ch.position.y = ch.userData.y + Math.sin(ch.userData.angle * 1.2) * 1.5;
            ch.rotation.x += 0.015; ch.rotation.y += 0.01;
          }
        });
        heroGroup.rotation.y = t * 0.05;
      }
    } else {
      if (heroGroup) heroGroup.visible = false;
      asteroids.forEach(a => { if (a.group.position.z !== a.baseZ) a.group.position.z = a.baseZ; });
      const targetZ = CAMERA_START_Z + (CAMERA_END_Z - CAMERA_START_Z) * scrollProgress;
      camera.position.z += (targetZ - camera.position.z) * 0.07;
      camera.position.x += (mouse3D.x * 2.0 - camera.position.x) * 0.035;
      camera.position.y += (mouse3D.y * 1.3 - camera.position.y) * 0.035;
      camera.lookAt(mouse3D.x * 1.2, mouse3D.y * 0.7, camera.position.z - 18);
      asteroids.forEach((a, idx) => {
        const g = a.group; const ud = g.userData;
        const dist = Math.abs(camera.position.z - a.z);
        const proximity = Math.max(0, 1 - dist / 42);
        if (ud.core) {
          ud.core.rotation.y = t * (0.14 + idx * 0.03);
          ud.core.rotation.x = t * 0.07;
          ud.core.scale.setScalar(1 + proximity * 0.12 + Math.sin(t * 1.4 + idx) * 0.02);
          ud.core.material.opacity = 0.2 + proximity * 0.42;
        }
        if (ud.mid) {
          ud.mid.rotation.y = -t * (0.09 + idx * 0.02);
          ud.mid.material.opacity = 0.06 + proximity * 0.14;
        }
        if (ud.outer) ud.outer.rotation.y = t * 0.035;
        if (ud.ring) ud.ring.rotation.z = t * (0.18 + idx * 0.04);
        g.children.forEach(child => {
          if (child.userData && child.userData.angle !== undefined) {
            child.userData.angle += child.userData.speed * 0.011;
            child.position.x = Math.cos(child.userData.angle) * child.userData.radius;
            child.position.z = Math.sin(child.userData.angle) * child.userData.radius;
            child.position.y = child.userData.y + Math.sin(child.userData.angle * 1.3) * 1.4;
            child.rotation.x += 0.012; child.rotation.y += 0.009;
          }
        });
      });
    }
    if (starField) starField.rotation.z = t * 0.005;
    renderer.render(scene, camera);
  })();
}

let lenis;
function initLenis(){
  lenis = new Lenis({
    duration: 1.55,
    easing: t => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: true
  });
  function raf(t) { lenis.raf(t); requestAnimationFrame(raf); }
  requestAnimationFrame(raf);
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(t => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
  lenis.on('scroll', ({ progress }) => {
    document.getElementById('progress').style.width = (progress * 100) + '%';
  });
}

function prepareTitles(){
  document.querySelectorAll('.title[data-text]').forEach(el => {
    const text = el.getAttribute('data-text');
    el.innerHTML = '';
    [...text].forEach(ch => {
      const span = document.createElement('span');
      span.className = 'char';
      span.textContent = ch === ' ' ? '\u00A0' : ch;
      el.appendChild(span);
    });
  });
}

function initChapters(){
  gsap.registerPlugin(ScrollTrigger);
  prepareTitles();
  const blocks = [...document.querySelectorAll('.text-block')];
  const n = blocks.length;
  const space = document.getElementById('scroll-space');
  const textStage = document.getElementById('text-stage');

  const chapterW = 1.4, gapW = 0.45;
  const parts = [];
  let c = 0;
  parts.push({ type: 'gap', start: c, end: c + 0.08 }); c += 0.08;
  for (let i = 0; i < n; i++) {
    // last chapter (Contact) is longer and has NO gap after it
    const w = (i === n - 1) ? 2.4 : chapterW;
    parts.push({ type: 'chapter', index: i, start: c, end: c + w });
    c += w;
    if (i < n - 1) { parts.push({ type: 'gap', start: c, end: c + gapW }); c += gapW; }
  }
  // no trailing gap — Contact holds until scroll ends
  const totalW = c;
  parts.forEach(p => { p.start /= totalW; p.end /= totalW; });

  function applyTextProgress(block, p, idx) {
    const label = block.querySelector('.label');
    const chars = block.querySelectorAll('.char');
    const desc = block.querySelector('.desc');
    const cta = block.querySelector('.cta');
    const links = block.querySelector('.links');
    const isLast = idx === n - 1;
    // last chapter (Contact): never force-hide at end
    if (p <= 0.015) { block.style.opacity = 0; block.classList.remove('active'); return; }
    if (!isLast && p >= 0.99) { block.style.opacity = 0; block.classList.remove('active'); return; }
    block.classList.add('active');
    let containerOpacity = 1;
    if (p < 0.10) containerOpacity = p / 0.10;
    else if (!isLast && p > 0.82) containerOpacity = (1 - p) / 0.18;
    // Contact stays fully visible after intro fade-in
    block.style.opacity = containerOpacity;
    if (label) {
      label.style.color = PALETTES[idx % PALETTES.length].css;
      const labelP = Math.max(0, Math.min(1, (p - 0.03) / 0.10));
      label.style.opacity = labelP;
      label.style.transform = 'translateY(' + ((1 - labelP) * 8) + 'px)';
    }
    const charStart = 0.08, charEnd = 0.38, charRange = charEnd - charStart;
    chars.forEach((ch, i) => {
      const charLocal = (i + 0.5) / Math.max(chars.length, 1);
      const threshold = charStart + charLocal * charRange;
      const appear = Math.max(0, Math.min(1, (p - threshold) / 0.035));
      ch.style.opacity = appear;
      ch.style.transform = 'translateY(' + ((1 - appear) * 12) + 'px)';
    });
    const descP = Math.max(0, Math.min(1, (p - 0.32) / 0.14));
    if (desc) { desc.style.opacity = descP; desc.style.transform = 'translateY(' + ((1 - descP) * 10) + 'px)'; }
    const extraP = Math.max(0, Math.min(1, (p - 0.42) / 0.12));
    if (cta) { cta.style.opacity = extraP; cta.style.transform = 'translateY(' + ((1 - extraP) * 8) + 'px)'; }
    if (links) links.style.opacity = extraP;
  }

  function resetAll() {
    blocks.forEach(b => {
      b.style.opacity = 0; b.classList.remove('active');
      b.querySelectorAll('.char').forEach(c => { c.style.opacity = 0; c.style.transform = 'translateY(12px)'; });
      const label = b.querySelector('.label');
      if (label) { label.style.opacity = 0; label.style.transform = 'translateY(8px)'; }
      const desc = b.querySelector('.desc');
      if (desc) { desc.style.opacity = 0; desc.style.transform = 'translateY(10px)'; }
      const cta = b.querySelector('.cta'); if (cta) cta.style.opacity = 0;
      const links = b.querySelector('.links'); if (links) links.style.opacity = 0;
    });
  }
  resetAll();

  ScrollTrigger.create({
    trigger: space,
    start: 'top top',
    end: 'bottom bottom',
    scrub: true,
    onUpdate: (self) => {
      const p = self.progress;
      scrollProgress = p;
      let activeChapter = -1, localP = 0;
      for (const part of parts) {
        if (p >= part.start && p < part.end) {
          if (part.type === 'chapter') { activeChapter = part.index; localP = (p - part.start) / (part.end - part.start); }
          break;
        }
      }
      // stick on Contact through the very end — no silent tail
      if (p >= 0.92) { activeChapter = n - 1; localP = Math.min(1, Math.max(localP, 0.5 + (p - 0.92) / 0.08)); }
      if (activeChapter === n - 1) textStage.classList.add('contact-mode');
      else textStage.classList.remove('contact-mode');
      blocks.forEach((block, i) => {
        if (i === activeChapter) applyTextProgress(block, localP, i);
        else { block.style.opacity = 0; block.classList.remove('active'); }
      });
    }
  });
}

const gate = document.getElementById('enter-gate');
gate.addEventListener('click', async () => {
  await startAmbient();
  entered = true;
  asteroids.forEach(a => { a.group.position.z = a.baseZ; });
  camera.position.set(0, 0, CAMERA_START_Z);
  gate.classList.add('gone');
  document.body.classList.remove('locked');
  document.body.classList.add('ready');
  document.getElementById('site-header').classList.add('show');
  document.getElementById('progress').classList.add('show');
  initLenis();
  initChapters();
}, { once: true });

initThree();
      
