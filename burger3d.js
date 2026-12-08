// Chico Grill V2: the Big Jojo in 3D (Three.js, one WebGL context).
// The section is two screens tall and its stage stays pinned for one screen of scroll: the first part of that
// scroll opens the burger, the rest walks through its eight layers. Drag turns it; a click on a layer, or on
// its row in the list, picks it. Without WebGL the Big Jojo photograph stays in place.
import * as THREE from './vendor/three.module.min.js';

const section = document.querySelector('[data-anat]');
const stage = section?.querySelector('[data-anat-stage]');
const canvas = stage?.querySelector('canvas');
const buttons = [...(section?.querySelectorAll('[data-anat-list] button') || [])];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

if (section && stage && canvas) {
  try { boot(); } catch (err) { console.warn('anatomia: WebGL off, the photograph stays', err); }
}

function boot() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);

  // light: warm key, the grill's orange from behind, a low fill
  scene.add(new THREE.HemisphereLight(0xffe9cf, 0x1d120b, 0.85));
  const key = new THREE.DirectionalLight(0xfff0dc, 2.4); key.position.set(3.5, 6, 5); scene.add(key);
  const rim = new THREE.DirectionalLight(0xf97316, 2.2); rim.position.set(-5, 2.5, -4); scene.add(rim);
  const fill = new THREE.PointLight(0xffb070, 6, 20, 2); fill.position.set(-3, -1.5, 4); scene.add(fill);

  const rand = mulberry32(2000);
  const burger = new THREE.Group();
  burger.rotation.x = 0.2;
  scene.add(burger);

  // ---------- the parts, top to bottom; layer = the row of the list it belongs to ----------
  const R = 1.0;
  const parts = [
    { layer: 0, h: 0.78, make: bunTop },
    { layer: 1, h: 0.04, make: () => sauce(1.04, 0.04, 0xeed4a2, 0.45, 5, 0.05, 5) },
    { layer: 2, h: 0.1, make: vinagrete },
    { layer: 3, h: 0.06, make: () => cheese(1.17, 7) },
    { layer: 4, h: 0.34, make: patty },
    { layer: 5, h: 0.06, make: () => cheese(1.15, 9) },
    { layer: 6, h: 0.34, make: patty },
    { layer: 7, h: 0.04, make: () => sauce(1.02, 0.04, 0x47160a, 0.18, 6, 0.06, 4) },
    { layer: 0, h: 0.44, make: bunBottom },
  ];
  const meshes = [];
  let stackH = 0;
  for (let i = parts.length - 1; i >= 0; i--) { parts[i].base = stackH; stackH += parts[i].h; }
  parts.forEach((p, i) => {
    const g = p.make();
    g.userData.layer = p.layer;
    g.userData.index = i;
    burger.add(g);
    p.group = g;
    g.traverse((o) => { if (o.isMesh) { o.userData.layer = p.layer; meshes.push(o); } });
  });

  // a soft shadow under the bun
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.9, 48), new THREE.MeshBasicMaterial({ map: radialTexture(), transparent: true, depthWrite: false, opacity: 0.85 }));
  shadow.rotation.x = -Math.PI / 2;
  burger.add(shadow);

  // ---------- state ----------
  const GAP = 0.36;
  let explode = reduced ? 1 : 0, explodeTarget = explode;
  let active = -1, manual = null;
  let rotY = -0.5, rotTarget = -0.5, dragging = false, lastX = 0, moved = 0;
  let visible = false, raf = 0, checked = false, failed = false;

  // ---------- sizing ----------
  const resize = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    frame();
  };
  new ResizeObserver(resize).observe(stage);

  // ---------- scroll: open, then walk the layers ----------
  const OPEN = 0.16;
  const onScroll = () => {
    const r = section.getBoundingClientRect();
    const travel = Math.max(1, r.height - window.innerHeight);
    const p = clamp(-r.top / travel, 0, 1);
    explodeTarget = reduced ? 1 : smooth(clamp(p / OPEN, 0, 1));
    if (manual === null) setActive(p < OPEN ? -1 : Math.min(7, Math.floor(((p - OPEN) / (1 - OPEN)) * 8)), false);
    kick();
  };
  addEventListener('scroll', onScroll, { passive: true });

  // ---------- the list ----------
  buttons.forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.dataset.layer);
    manual = i;
    setActive(i, true);
    explodeTarget = 1;
    kick();
  }));
  // a scroll by the reader hands the walk back to the scroll position
  addEventListener('wheel', () => { manual = null; }, { passive: true });
  addEventListener('touchmove', () => { if (!dragging) manual = null; }, { passive: true });

  function setActive(i, fromClick) {
    if (i === active && !fromClick) return;
    active = i;
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.layer) === i)));
  }

  // ---------- drag to turn, click to pick ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  canvas.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; moved = 0; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (dragging) {
      const dx = e.clientX - lastX; lastX = e.clientX; moved += Math.abs(dx);
      rotTarget += dx * 0.012; kick();
    } else {
      canvas.style.cursor = pick(e) === null ? 'grab' : 'pointer';
    }
  });
  const end = (e) => {
    if (!dragging) return;
    dragging = false;
    if (moved < 6) { const l = pick(e); if (l !== null) { manual = l; setActive(l, true); explodeTarget = 1; kick(); } }
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', () => { dragging = false; });

  function pick(e) {
    const rc = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(meshes, false)[0];
    return hit ? hit.object.userData.layer : null;
  }

  // ---------- run only while the section is on screen ----------
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) { onScroll(); kick(); } }, { rootMargin: '100px' }).observe(section);

  function kick() { if (!raf && visible) raf = requestAnimationFrame(tick); }
  function tick(t) {
    raf = 0;
    const still = frame(t);
    if (!still || (!reduced && visible)) raf = requestAnimationFrame(tick);
  }

  // one frame; returns true when nothing is moving
  function frame(t = performance.now()) {
    if (!reduced && !dragging) rotTarget += 0.0022;
    rotY += (rotTarget - rotY) * 0.12;
    explode += (explodeTarget - explode) * 0.1;

    const total = stackH + GAP * (parts.length - 1) * explode;
    parts.forEach((p, i) => {
      const fromBottom = parts.length - 1 - i;
      const y = p.base + GAP * fromBottom * explode - total / 2;
      const on = active === -1 || p.layer === active;
      const g = p.group;
      const lift = on && active !== -1 ? Math.sin(t / 420) * 0.025 : 0;
      g.position.y += (y + lift - g.position.y) * 0.18;
      const s = on && active !== -1 ? 1.06 : 1;
      g.scale.x += (s - g.scale.x) * 0.15; g.scale.z = g.scale.x;
      // the layers not picked stay solid but sink into the dark; the picked one keeps its colour and a warm glow
      const f = on ? 1 : 0.22;
      g.traverse((m) => {
        if (!m.isMesh) return;
        const mt = m.material;
        if (!mt.userData.base) { mt.userData.base = mt.color.clone(); mt.userData.f = 1; mt.userData.e = mt.emissiveIntensity; }
        mt.userData.f += (f - mt.userData.f) * 0.15;
        mt.color.copy(mt.userData.base).multiplyScalar(mt.userData.f);
        mt.emissiveIntensity = mt.userData.e * mt.userData.f;
      });
    });
    shadow.position.y = parts[parts.length - 1].group.position.y - 0.01;
    burger.rotation.y = rotY;

    // frame the stack: farther away as it opens, a little closer on a wide stage
    const fitH = total * 1.25 + 0.9;
    const dist = (fitH / 2) / Math.tan((camera.fov * Math.PI) / 360) / Math.min(1, camera.aspect * 1.25);
    camera.position.set(0, dist * 0.2, dist);
    camera.lookAt(0, 0, 0);
    if (failed) return true;
    renderer.render(scene, camera);
    if (!checked) {
      // a GPU that rejects a shader leaves an empty canvas: then the photograph stays
      checked = true;
      const gl = renderer.getContext();
      const bad = gl.isContextLost() || (renderer.info.programs || []).some((pr) => pr.diagnostics && !pr.diagnostics.runnable);
      if (bad) { failed = true; stage.classList.remove('is-gl'); canvas.setAttribute('aria-hidden', 'true'); return true; }
    }
    if (!stage.classList.contains('is-gl')) stage.classList.add('is-gl');
    return Math.abs(explodeTarget - explode) < 0.001 && Math.abs(rotTarget - rotY) < 0.001;
  }

  resize();
  onScroll();

  // ================= the parts =================
  function mat(color, rough, extra = {}) {
    return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra });
  }
  function lathe(points, segs = 72) {
    return new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(Math.max(0.0001, x), y)), segs);
  }
  function tint(geo, fn) {
    const pos = geo.attributes.position, c = new Float32Array(pos.count * 3), col = new THREE.Color();
    for (let i = 0; i < pos.count; i++) { fn(col, pos.getX(i), pos.getY(i), pos.getZ(i)); c.set([col.r, col.g, col.b], i * 3); }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return geo;
  }

  function bunTop() {
    const H = 0.78, pts = [[0, 0], [R * 0.95, 0], [R * 1.01, 0.05]];
    for (let k = 1; k <= 24; k++) { const a = (k / 24) * Math.PI / 2; pts.push([R * 1.01 * Math.cos(a), 0.05 + (H - 0.05) * Math.pow(Math.sin(a), 0.8)]); }
    const geo = lathe(pts);
    const light = new THREE.Color(0xf1cf96), dark = new THREE.Color(0xb8692c);
    tint(geo, (c, x, y) => { const k = clamp(y / H, 0, 1); c.copy(light).lerp(dark, Math.pow(k, 0.6)); if (y < 0.005) c.set(0xf3dcb0); });
    // the plain, soft bun of the photographs: a gentle unevenness, no seeds
    const pos = geo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (v.y > 0.06) { const a = Math.atan2(v.z, v.x), k = 1 + 0.012 * Math.sin(a * 5 + v.y * 6) + 0.008 * Math.sin(a * 11); v.x *= k; v.z *= k; v.y *= 1 + 0.015 * Math.sin(a * 3); }
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    return new THREE.Group().add(new THREE.Mesh(geo, mat(0xffffff, 0.42, { vertexColors: true })));
  }

  function bunBottom() {
    const H = 0.44, geo = lathe([[0, 0], [R * 0.9, 0], [R * 0.98, 0.04], [R * 1.0, H * 0.7], [R * 0.98, H - 0.02], [R * 0.93, H], [0, H]]);
    const side = new THREE.Color(0xc98a4a), cut = new THREE.Color(0xf4ddb3);
    tint(geo, (c, x, y, z) => { const r = Math.hypot(x, z); c.copy(y > H - 0.015 && r < R * 0.95 ? cut : side); });
    return new THREE.Group().add(new THREE.Mesh(geo, mat(0xffffff, 0.6, { vertexColors: true })));
  }

  function patty() {
    const H = 0.34, Rp = 1.1;
    const geo = lathe([[0, 0], [Rp * 0.9, 0], [Rp * 0.99, 0.05], [Rp, H * 0.5], [Rp * 0.99, H - 0.05], [Rp * 0.9, H], [0, H]], 96);
    const pos = geo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const r = Math.hypot(v.x, v.z), a = Math.atan2(v.z, v.x);
      if (r > 0.25) {
        const d = 0.03 * Math.sin(a * 13 + v.y * 18) + 0.018 * Math.sin(a * 31 + 1.7) + (rand() - 0.5) * 0.03;
        const k = (r + d) / r; v.x *= k; v.z *= k;
      }
      if (v.y > H - 0.01 || v.y < 0.01) v.y += (rand() - 0.5) * 0.025;
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const a = new THREE.Color(0x3d2214), b = new THREE.Color(0x6b3a1f), crust = new THREE.Color(0x24130b);
    tint(geo, (c, x, y, z) => { const r = Math.hypot(x, z); c.copy(a).lerp(b, rand() * 0.7); if (r > Rp * 0.96 && rand() > 0.6) c.copy(crust); });
    return new THREE.Group().add(new THREE.Mesh(geo, mat(0xffffff, 0.82, { vertexColors: true })));
  }

  function cheese(Rc, waves) {
    // creamy cheddar: a soft-edged sheet whose rim sags over the meat, with a few rounded drips
    const H = 0.05, pts = [[0, H]];
    for (let k = 0; k <= 10; k++) { const a = (k / 10) * Math.PI; pts.push([Rc - 0.03 + Math.sin(a) * 0.03, H / 2 + Math.cos(a) * (H / 2)]); }
    pts.push([0, 0]);
    const geo = lathe(pts.reverse(), 140);
    const pos = geo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const r = Math.hypot(v.x, v.z), a = Math.atan2(v.z, v.x);
      const wave = Math.sin(a * waves + 0.6) * 0.5 + Math.sin(a * waves * 2.3 + 1.1) * 0.25;
      if (r > 0.3) { const k = 1 + 0.045 * wave; v.x *= k; v.z *= k; }
      if (r > 0.85) v.y -= (r - 0.85) * (0.35 + 0.25 * wave);   // the rim sags
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const g = new THREE.Group();
    const m = mat(0xf4a51f, 0.3, { emissive: 0x6a3000, emissiveIntensity: 0.22 });
    g.add(new THREE.Mesh(geo, m));
    const drip = new THREE.SphereGeometry(1, 16, 12);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rand() * 0.6, len = 0.06 + rand() * 0.08, w = 0.075 + rand() * 0.03;
      const wave = Math.sin(a * waves + 0.6) * 0.5;
      const r = Rc * (1 + 0.045 * wave) - 0.02;
      const d = new THREE.Mesh(drip, m);
      d.scale.set(w, len, w * 0.8);
      d.position.set(Math.cos(a) * r, -0.1 - len * 0.3, Math.sin(a) * r);
      d.rotation.y = -a;
      g.add(d);
    }
    return g;
  }

  function sauce(Rs, H, color, rough, waves, amp, drips) {
    const geo = lathe([[0, 0], [Rs, 0], [Rs, H], [0, H]], 96);
    wobble(geo, waves, amp);
    const g = new THREE.Group(), m = mat(color, rough);
    g.add(new THREE.Mesh(geo, m));
    const drip = new THREE.SphereGeometry(1, 12, 10);
    for (let i = 0; i < drips; i++) {
      const a = rand() * Math.PI * 2, len = 0.05 + rand() * 0.09, w = 0.045 + rand() * 0.02;
      const d = new THREE.Mesh(drip, m); d.scale.set(w, len, w * 0.8);
      d.position.set(Math.cos(a) * (Rs - 0.01), H * 0.5 - len * 0.5, Math.sin(a) * (Rs - 0.01)); g.add(d);
    }
    return g;
  }

  function vinagrete() {
    const g = new THREE.Group();
    const base = lathe([[0, 0], [0.98, 0], [0.98, 0.02], [0, 0.02]], 64);
    wobble(base, 6, 0.05);
    g.add(new THREE.Mesh(base, mat(0xc9b48a, 0.5)));
    const n = 220, cubes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.085, 0.06, 0.085), mat(0xffffff, 0.4), n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
    const palette = [[0xd2342a, 0.5], [0xf1e8d6, 0.3], [0x3e8b39, 0.2]];
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 1.0;
      p.set(Math.cos(a) * r, 0.03 + rand() * 0.05, Math.sin(a) * r);
      q.setFromEuler(e.set(rand() * 3, rand() * 3, rand() * 3));
      const k = 0.7 + rand() * 0.6; s.set(k, k, k);
      cubes.setMatrixAt(i, m.compose(p, q, s));
      let x = rand(), hex = palette[0][0];
      for (const [h, w] of palette) { if (x < w) { hex = h; break; } x -= w; }
      cubes.setColorAt(i, c.set(hex));
    }
    g.add(cubes);
    return g;
  }

  function wobble(geo, waves, amp) {
    const pos = geo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const r = Math.hypot(v.x, v.z);
      if (r > 0.3) { const a = Math.atan2(v.z, v.x), k = 1 + amp * Math.sin(a * waves + 0.6) + amp * 0.4 * Math.sin(a * waves * 2.3); v.x *= k; v.z *= k; }
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
  }

  function radialTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(0.55, 'rgba(0,0,0,.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
}

function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
function smooth(x) { return x * x * (3 - 2 * x); }
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
