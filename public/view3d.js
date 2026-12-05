/* The 3D board: tiles, lane, cars that drive along it, and a camera that follows the active car.
   Created by main.js through createView3D(); if anything here fails, main.js falls back to the flat board. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildCar, loadModel } from './cars3d.js';

const Shared = window.Shared, Lane = window.Lane;
const { BOARD, GROUPS } = Shared;
const GOLD = '#c9a24a', TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const angDiff = (a, b) => ((b - a + Math.PI * 3) % TAU) - Math.PI;
const ease = t => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t, 0, 1));
const sleep = ms => new Promise(r => setTimeout(r, ms));
function tween(ms, fn) {
  return new Promise(res => {
    const t0 = performance.now();
    const step = now => { const t = clamp((now - t0) / ms, 0, 1); fn(t); t < 1 ? requestAnimationFrame(step) : res(); };
    requestAnimationFrame(step);
  });
}

export async function createView3D(host, opts = {}) {
  try { await Promise.all([document.fonts.load('600 24px Inter'), document.fonts.load('700 24px Inter'), document.fonts.load('500 24px Inter')]); } catch { /* fonts are optional */ }
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.domElement.className = 'gl';
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0c0f);
  scene.fog = new THREE.Fog(0x0b0c0f, 16, 44);
  try {
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
  } catch (e) { console.warn('environment map unavailable', e); }

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
  camera.position.set(0, 14, 10);
  scene.add(new THREE.HemisphereLight(0xb8c2ff, 0x14161b, 0.45));
  const sun = new THREE.DirectionalLight(0xfff0dc, 2.4);
  sun.position.set(6, 13, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 34 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  scene.add(sun);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
    return t;
  }

  /* ---------- tile artwork ---------- */
  const FONT = '"Inter", "Segoe UI", system-ui, sans-serif';
  function wrap(g, text, maxW) {
    const lines = []; let cur = '';
    for (const w of text.split(' ')) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
    lines.push(cur); return lines;
  }
  function icon(g, type, cx, cy, r) {
    g.save(); g.strokeStyle = GOLD; g.fillStyle = GOLD; g.lineWidth = r * 0.12; g.lineJoin = 'round'; g.lineCap = 'round';
    const ring = () => { g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.stroke(); };
    const glyph = ch => { g.font = `600 ${r * 1.25}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, cx, cy + r * 0.06); };
    if (type === 'chance') { ring(); glyph('?'); }
    else if (type === 'tax') { ring(); glyph('$'); }
    else if (type === 'parking') { ring(); glyph('P'); }
    else if (type === 'pit') { ring(); g.beginPath(); g.arc(cx, cy, r * 0.42, 0, TAU); g.stroke(); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.4; g.beginPath(); g.moveTo(cx + Math.cos(a) * r * 0.42, cy + Math.sin(a) * r * 0.42); g.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92); g.stroke(); } }
    else if (type === 'garage') { g.beginPath(); g.moveTo(cx - r, cy + r * 0.8); g.lineTo(cx - r, cy - r * 0.2); g.lineTo(cx, cy - r); g.lineTo(cx + r, cy - r * 0.2); g.lineTo(cx + r, cy + r * 0.8); g.closePath(); g.stroke(); g.strokeRect(cx - r * 0.5, cy + r * 0.05, r, r * 0.75); g.beginPath(); g.moveTo(cx - r * 0.5, cy + r * 0.4); g.lineTo(cx + r * 0.5, cy + r * 0.4); g.stroke(); }
    else if (type === 'util') { g.beginPath(); g.moveTo(cx + r * 0.25, cy - r); g.lineTo(cx - r * 0.55, cy + r * 0.15); g.lineTo(cx - r * 0.02, cy + r * 0.15); g.lineTo(cx - r * 0.3, cy + r); g.lineTo(cx + r * 0.6, cy - r * 0.2); g.lineTo(cx + r * 0.05, cy - r * 0.2); g.closePath(); g.stroke(); }
    else if (type === 'go') { const n = 4, s = r * 2 / n; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if ((x + y) % 2 === 0) g.fillRect(cx - r + x * s, cy - r + y * s, s, s); } g.strokeRect(cx - r, cy - r, r * 2, r * 2); }
    else if (type === 'jail') { g.strokeRect(cx - r, cy - r, r * 2, r * 2); for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(cx + k * r * 0.38, cy - r); g.lineTo(cx + k * r * 0.38, cy + r); g.stroke(); } }
    else if (type === 'gotojail') { g.beginPath(); g.moveTo(cx, cy - r); g.lineTo(cx + r, cy + r * 0.8); g.lineTo(cx - r, cy + r * 0.8); g.closePath(); g.stroke(); glyph('!'); }
    g.restore();
  }
  function drawTile(g, w, h, t) {
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#1b1e25'); grd.addColorStop(1, '#13151a');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (t.corner) {
      const type = BOARD[t.i].type;
      g.fillStyle = 'rgba(201,162,74,.07)'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(201,162,74,.5)'; g.lineWidth = 4; g.strokeRect(10, 10, w - 20, h - 20);
      const cx = type === 'jail' ? w * 0.68 : w / 2, cy = type === 'jail' ? h * 0.3 : h * 0.4, r = type === 'jail' ? w * 0.1 : w * 0.17;
      icon(g, type, cx, cy, r);
      g.fillStyle = '#eceae4'; g.font = `700 ${w * 0.085}px ${FONT}`;
      g.fillText(BOARD[t.i].name.toUpperCase(), cx, cy + r * 1.9);
      g.fillStyle = 'rgba(236,234,228,.55)'; g.font = `500 ${w * 0.05}px ${FONT}`;
      g.fillText(type === 'go' ? 'Collect $200' : type === 'jail' ? 'Just visiting' : type === 'parking' ? 'Free space' : 'Straight to jail', cx, cy + r * 1.9 + w * 0.085);
      return;
    }
    const tile = BOARD[t.i], lane = h * 0.32, band = h * 0.12;
    g.fillStyle = '#0d0f13'; g.fillRect(0, 0, w, lane);              // lane
    g.strokeStyle = 'rgba(201,162,74,.55)'; g.lineWidth = 3; g.setLineDash([18, 15]);
    g.beginPath(); g.moveTo(0, lane / 2); g.lineTo(w, lane / 2); g.stroke(); g.setLineDash([]);
    g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(0, 0, w, 3); g.fillRect(0, lane - 3, w, 3);
    g.fillStyle = tile.group ? GROUPS[tile.group].color : 'rgba(255,255,255,.14)'; g.fillRect(0, h - band, w, band);   // colour band (outer edge)
    const top = lane + 8, bottom = h - band - 6, mid = (top + bottom) / 2;
    g.fillStyle = '#eceae4'; g.font = `600 ${w * 0.118}px ${FONT}`;
    const lines = wrap(g, tile.name, w * 0.88), lh = w * 0.135;
    const hasIcon = tile.type !== 'prop', price = tile.price ? '$' + tile.price : tile.amount ? '$' + tile.amount : '';
    const blockH = lines.length * lh + (price ? w * 0.14 : 0) + (hasIcon ? w * 0.3 : 0);
    let y = mid - blockH / 2;
    if (hasIcon) { icon(g, tile.type, w / 2, y + w * 0.12, w * 0.09); y += w * 0.3; }
    g.fillStyle = '#eceae4'; g.font = `600 ${w * 0.118}px ${FONT}`;
    for (const ln of lines) { g.fillText(ln, w / 2, y + lh / 2); y += lh; }
    if (price) { g.fillStyle = GOLD; g.font = `600 ${w * 0.115}px ${FONT}`; g.fillText(price, w / 2, y + w * 0.09); }
  }

  /* ---------- board ---------- */
  const T = Lane.T, HALF = Lane.HALF;
  const ground = new THREE.Mesh(new THREE.CircleGeometry(70, 64), new THREE.MeshStandardMaterial({
    map: canvasTex(512, 512, (g, w, h) => { const r = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2); r.addColorStop(0, '#1c1f27'); r.addColorStop(0.35, '#101217'); r.addColorStop(1, '#08090c'); g.fillStyle = r; g.fillRect(0, 0, w, h); }),
    roughness: 0.9, metalness: 0 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.41; ground.receiveShadow = true; scene.add(ground);

  const slab = new THREE.Mesh(new THREE.BoxGeometry(T + 0.7, 0.4, T + 0.7), new THREE.MeshStandardMaterial({ color: 0x101217, metalness: 0.4, roughness: 0.45 }));
  slab.position.y = -0.2; slab.receiveShadow = true; slab.castShadow = true; scene.add(slab);
  const goldMat = new THREE.MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: 0.28 });
  for (const s of [-1, 1]) {
    const a = new THREE.Mesh(new THREE.BoxGeometry(T + 0.76, 0.07, 0.07), goldMat); a.position.set(0, 0.0, s * (HALF + 0.34)); scene.add(a);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, T + 0.76), goldMat); b.position.set(s * (HALF + 0.34), 0.0, 0); scene.add(b);
  }

  const qX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  const qY = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  const tiles = [], pickables = [];
  for (let i = 0; i < 40; i++) {
    const r = Lane.tileRect(i), def = BOARD[i];
    const box = new THREE.Mesh(new THREE.BoxGeometry(r.w - 0.03, 0.12, r.d - 0.03), new THREE.MeshStandardMaterial({ color: 0x1c1f26, metalness: 0.25, roughness: 0.5, emissive: new THREE.Color(GOLD), emissiveIntensity: 0 }));
    box.position.set(r.cx, 0.06, r.cz); box.castShadow = true; box.receiveShadow = true; box.userData.idx = i;
    scene.add(box); pickables.push(box);
    const cw = Math.round(r.along * 256), ch = Math.round(r.depth * 256);
    const labelMat = new THREE.MeshStandardMaterial({ map: canvasTex(cw, ch, (g, w, h) => drawTile(g, w, h, r)), roughness: 0.6, metalness: 0.1 });
    const label = new THREE.Mesh(new THREE.PlaneGeometry(r.along - 0.05, r.depth - 0.05), labelMat);
    qY.setFromAxisAngle(UP, r.yaw);
    label.quaternion.copy(qY).multiply(qX);
    label.position.set(r.cx, 0.1215, r.cz); label.receiveShadow = true; label.userData.idx = i;
    scene.add(label); pickables.push(label);
    const t = { i, r, box, labelMat, def, strip: null, houses: new THREE.Group(), key: '', flash: 0, hover: 0 };
    if (def.price) {   // owner strip on the lane edge + house group on the outer band
      const inw = r.inward, edge = r.d / 2;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(r.side === 'l' || r.side === 'r' ? 0.05 : r.along - 0.12, 0.03, r.side === 'l' || r.side === 'r' ? r.along - 0.12 : 0.05), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      const off = (r.depth / 2) - r.depth * 0.32;
      strip.position.set(r.cx + inw[0] * off, 0.135, r.cz + inw[1] * off); strip.visible = false; scene.add(strip); t.strip = strip;
      const offH = (r.depth / 2) - r.depth * 0.06;
      t.houses.position.set(r.cx - inw[0] * offH, 0.12, r.cz - inw[1] * offH); scene.add(t.houses);
      t.alongAxis = r.side === 'l' || r.side === 'r' ? [0, 1] : [1, 0];
      void edge;
    }
    tiles.push(t);
  }

  // centre infield with the wordmark
  const infield = new THREE.Mesh(new THREE.PlaneGeometry(8.96, 8.96), new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.15, map: canvasTex(1024, 1024, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, w * 0.7); r.addColorStop(0, '#1b1e26'); r.addColorStop(1, '#0d0f13'); g.fillStyle = r; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(201,162,74,.16)'; g.lineWidth = 3;
    for (const rad of [180, 260, 340, 420, 500]) { g.beginPath(); g.arc(w / 2, h / 2, rad, 0, TAU); g.stroke(); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const word = 'SPEEDOPOLY'; g.font = `600 118px ${FONT}`;
    const sp = 22, widths = [...word].map(ch => g.measureText(ch).width); let x = w / 2 - (widths.reduce((a, b) => a + b, 0) + sp * (word.length - 1)) / 2;
    const gr = g.createLinearGradient(0, h / 2 - 60, 0, h / 2 + 60); gr.addColorStop(0, '#f0d58f'); gr.addColorStop(1, '#b8913a'); g.fillStyle = gr;
    [...word].forEach((ch, k) => { g.textAlign = 'left'; g.fillText(ch, x, h / 2); x += widths[k] + sp; });
    g.textAlign = 'center'; g.fillStyle = 'rgba(236,234,228,.45)'; g.font = `500 34px ${FONT}`; g.fillText('R A C E   T H E   B O A R D', w / 2, h / 2 + 92);
  }) }));
  infield.rotation.x = -Math.PI / 2; infield.position.y = 0.012; infield.receiveShadow = true; scene.add(infield);

  // jail cage (bottom-left corner)
  const cage = new THREE.Group(), barMat = new THREE.MeshStandardMaterial({ color: 0xcfd3dc, metalness: 1, roughness: 0.25 });
  for (let k = 0; k <= 6; k++) for (const [ax, az] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const o = -0.4 + k * (0.8 / 6), bar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.55, 8), barMat);
    bar.position.set(ax ? ax * 0.4 : o, 0.4, az ? az * 0.4 : o); bar.castShadow = true; cage.add(bar);
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.03, 0.84), barMat); roof.position.y = 0.68; cage.add(roof);
  cage.position.set(Lane.JAIL.x, 0.12, Lane.JAIL.z); scene.add(cage);

  /* ---------- cars ---------- */
  let models = {};
  try { const r = await fetch('models/manifest.json'); if (r.ok) models = await r.json(); } catch { /* no real models installed */ }
  const cars = new Map();
  const houseMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.5 }), hotelMat = new THREE.MeshStandardMaterial({ color: GOLD, metalness: 0.9, roughness: 0.3 });
  const worldPos = new THREE.Vector3();

  function ensureCar(p) {
    let c = cars.get(p.id);
    if (c && c.carId === p.car) return c;
    if (c) scene.remove(c.root);
    const built = buildCar(p.car);
    const root = new THREE.Group(); root.add(built.group); scene.add(root);
    c = c ? Object.assign(c, { root, car: built, carId: p.car }) : { pid: p.id, root, car: built, carId: p.car, disp: { idx: p.pos, jailed: p.jailed }, anim: null, yaw: 0, roll: 0, pitch: 0, v: 0, init: false, steer: 0 };
    cars.set(p.id, c);
    c.paintKey = ''; applyLook(c, p);
    const meta = models[p.car];
    if (meta) loadModel('models/' + (meta.file || p.car + '.glb'), meta).then(m => {
      if (cars.get(p.id) !== c || c.carId !== p.car) return;
      c.root.remove(c.car.group); c.car = m; c.root.add(m.group); c.paintKey = ''; applyLook(c, S.players.get(p.id) || p);
    }).catch(e => console.warn('model failed, using stand-in', p.car, e));
    return c;
  }
  function applyLook(c, p) {
    const key = (p.mods.paint || 'none') + '|' + (p.mods.neon || 'none');
    if (key === c.paintKey) return;
    c.paintKey = key;
    c.car.setPaint(p.mods.paint && p.mods.paint !== 'none' ? p.mods.paint : null);
    c.car.setNeon(p.mods.neon && p.mods.neon !== 'none' ? p.mods.neon : null);
  }

  const S = { st: null, players: new Map(), focus: null, mode: 'follow', zoom: 1, busy: 0, shake: 0, hoverIdx: -1 };
  const key = d => d.idx + (d.jailed ? 'j' : '');
  function slotFor(c) {   // idle position of a car on its tile, shared sensibly with the other cars there
    const group = [...cars.values()].filter(o => key(o.disp) === key(c.disp)).map(o => o.pid).sort();
    const k = group.indexOf(c.pid);
    if (c.disp.jailed) { const jx = [[0, 0], [0.22, 0.2], [-0.2, -0.18], [0.2, -0.2], [-0.2, 0.2]][k % 5]; return { x: Lane.JAIL.x + jx[0], z: Lane.JAIL.z + jx[1], yaw: Math.PI * 0.75, jailed: true }; }
    const [ds, lat] = Lane.SLOTS[k % Lane.SLOTS.length], s = Lane.tileS(c.disp.idx) + ds, pt = Lane.lanePoint(s);
    return { x: pt.x - pt.dz * lat, z: pt.z + pt.dx * lat, yaw: Lane.yawOf(pt.dx, pt.dz), jailed: false };
  }

  function setState(st) {
    S.st = st;
    S.players = new Map(st.players.map(p => [p.id, p]));
    for (const p of st.players) { const c = ensureCar(p); applyLook(c, p); c.bankrupt = p.bankrupt; c.root.visible = !p.bankrupt; if (!S.focus) S.focus = p.id; }
    for (const t of tiles) {
      if (!t.strip) continue;
      const s = st.props[t.i], o = s && S.players.get(s.owner), k = s ? `${s.owner}|${s.houses}|${s.mortgaged}|${o ? o.color : ''}` : '';
      if (k === t.key) continue;
      t.key = k;
      t.strip.visible = !!o; if (o) t.strip.material.color.set(o.color);
      t.labelMat.color.setScalar(s && s.mortgaged ? 0.4 : 1);
      t.houses.clear();
      if (s && s.houses) {
        const [ax, az] = t.alongAxis;
        if (s.houses === 5) { const h = new THREE.Mesh(new THREE.BoxGeometry(ax ? 0.34 : 0.14, 0.1, az ? 0.34 : 0.14), hotelMat); h.position.y = 0.05; h.castShadow = true; t.houses.add(h); }
        else for (let n = 0; n < s.houses; n++) { const h = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.1, 0.15), houseMat); const o2 = (n - (s.houses - 1) / 2) * 0.21; h.position.set(ax * o2, 0.05, az * o2); h.castShadow = true; t.houses.add(h); }
      }
    }
    if (!S.busy) sync();
  }
  function sync() {
    if (!S.st) return;
    for (const p of S.st.players) { const c = cars.get(p.id); if (c) { c.disp.idx = p.pos; c.disp.jailed = p.jailed; } }
  }

  /* ---------- driving ---------- */
  function drive(pid, path, reverse = false) {
    const c = cars.get(pid); if (!c) return Promise.resolve();
    S.busy++; c.disp.jailed = false;
    const speed = (Shared.CARS.find(x => x.id === c.carId) || { speed: 0.25 }).speed;
    let s = Lane.tileS(c.disp.idx), s0 = s; const marks = [];
    for (const idx of path) {
      let t = Lane.tileS(idx);
      if (reverse) { while (t >= s - 1e-6) t -= Lane.P; } else { while (t <= s + 1e-6) t += Lane.P; }
      marks.push({ idx, s: t }); s = t;
    }
    const dur = Math.max(0.45, path.length * speed * 1.05 + 0.25);
    return new Promise(res => {
      c.anim = { s0, s1: s, t: 0, dur, marks, next: 0, reverse, done: () => { c.disp.idx = path[path.length - 1]; c.anim = null; S.busy--; res(); } };
    });
  }

  /* ---------- jail takedown ---------- */
  let police = null;
  function ensurePolice() {
    if (police) return police;
    const car = buildCar('police'), root = new THREE.Group(); root.add(car.group); root.visible = false; scene.add(root);
    const red = new THREE.PointLight(0xff2030, 0, 7), blue = new THREE.PointLight(0x2d6bff, 0, 7);
    red.position.set(0, 0.7, -0.2); blue.position.set(0, 0.7, 0.2); root.add(red, blue);
    police = { car, root, red, blue, on: false };
    return police;
  }
  function placeOnLane(root, s, lat = 0) {
    const pt = Lane.lanePoint(s);
    root.position.set(pt.x - pt.dz * lat, 0, pt.z + pt.dx * lat); root.rotation.y = Lane.yawOf(pt.dx, pt.dz);
  }
  async function jail(pid) {
    const c = cars.get(pid); if (!c) return;
    S.busy++;
    const pol = ensurePolice(), sc = Lane.tileS(c.disp.idx) + (Lane.SLOTS[0][0]);
    pol.root.visible = true; pol.on = true;
    placeOnLane(pol.root, sc - 3.8, -0.2);
    await tween(900, t => placeOnLane(pol.root, sc - 3.8 + (2.7) * (1 - Math.pow(1 - t, 3)), -0.2));
    await sleep(250);
    S.shake = 1;                                   // the bust
    await sleep(900);
    const from = c.root.position.clone(), to = new THREE.Vector3(Lane.JAIL.x, 0, Lane.JAIL.z), y0 = c.yaw, y1 = Math.PI * 0.75;
    c.anim = { hold: true };
    await tween(750, t => { const e = ease(t); c.root.position.set(from.x + (to.x - from.x) * e, 1.0 * Math.sin(Math.PI * e), from.z + (to.z - from.z) * e); c.yaw = y0 + angDiff(y0, y1) * e; c.root.rotation.y = c.yaw; });
    c.root.position.y = 0; c.disp.jailed = true; c.anim = null;
    await tween(900, t => placeOnLane(pol.root, sc - 1.1 + 6 * Math.pow(t, 2), -0.2));
    pol.root.visible = false; pol.on = false; pol.red.intensity = pol.blue.intensity = 0;
    S.busy--;
  }

  /* ---------- camera ---------- */
  const camPos = new THREE.Vector3(0, 14, 10), camLook = new THREE.Vector3(), desired = new THREE.Vector3(), look = new THREE.Vector3();
  function updateCamera(dt) {
    if (S.mode === 'overview') { desired.set(0, 15.5, 10.5); look.set(0, 0, 0.6); }
    else {
      const c = cars.get(S.focus);
      if (c) {
        const p = c.root.position, o = Lane.outward(p.x, p.z), dist = 3.7 * S.zoom, h = 2.9 * S.zoom;
        desired.set(p.x + o.x * dist, h, p.z + o.z * dist);
        look.set(p.x - o.x * 0.6, 0.1, p.z - o.z * 0.6);
      }
    }
    const k = S.mode === 'overview' ? 2.4 : 3.2;
    camPos.set(damp(camPos.x, desired.x, k, dt), damp(camPos.y, desired.y, k, dt), damp(camPos.z, desired.z, k, dt));
    camLook.set(damp(camLook.x, look.x, k + 0.6, dt), damp(camLook.y, look.y, k + 0.6, dt), damp(camLook.z, look.z, k + 0.6, dt));
    camera.position.copy(camPos);
    if (S.shake > 0.001) { camera.position.x += (Math.random() - 0.5) * 0.22 * S.shake; camera.position.y += (Math.random() - 0.5) * 0.16 * S.shake; S.shake *= Math.pow(0.002, dt); }
    camera.lookAt(camLook);
  }

  /* ---------- per-frame ---------- */
  const clock = new THREE.Clock();
  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05), now = performance.now() / 1000;
    for (const c of cars.values()) {
      let x, z, yaw, speed = 0;
      if (c.anim && c.anim.s0 !== undefined) {
        const a = c.anim; a.t += dt;
        const e = ease(a.t / a.dur), s = a.s0 + (a.s1 - a.s0) * e, pt = Lane.lanePoint(s);
        while (a.next < a.marks.length && (a.reverse ? s <= a.marks[a.next].s : s >= a.marks[a.next].s)) { if (api.onStep) api.onStep(c.pid, a.marks[a.next].idx); a.next++; }
        x = pt.x; z = pt.z; yaw = Lane.yawOf(pt.dx, pt.dz);
        speed = ((a.s1 - a.s0) * (Math.PI / 2) * Math.sin(Math.PI * clamp(a.t / a.dur, 0, 1)) / a.dur);
        if (a.t >= a.dur) a.done();
      } else if (c.anim && c.anim.hold) { continue; }
      else {
        const t = slotFor(c);
        if (!c.init) { c.root.position.set(t.x, 0, t.z); c.yaw = t.yaw; c.init = true; }
        x = damp(c.root.position.x, t.x, 6, dt); z = damp(c.root.position.z, t.z, 6, dt);
        yaw = c.yaw + angDiff(c.yaw, t.yaw) * (1 - Math.exp(-7 * dt));
        speed = Math.hypot(x - c.root.position.x, z - c.root.position.z) / Math.max(dt, 1e-3);
      }
      const dyaw = angDiff(c.yaw, yaw) / Math.max(dt, 1e-3);
      c.root.position.set(x, c.root.position.y > 0.001 ? c.root.position.y * 0.8 : 0, z);
      c.yaw = yaw; c.root.rotation.y = yaw;
      const sp = Math.abs(speed), acc = (sp - c.v) / Math.max(dt, 1e-3);
      c.v = damp(c.v, sp, 8, dt);
      c.roll = damp(c.roll, clamp(dyaw * sp * 0.012, -0.09, 0.09), 8, dt);
      c.pitch = damp(c.pitch, clamp(acc * 0.0035, -0.05, 0.05), 6, dt);
      c.steer = damp(c.steer, clamp(dyaw * 0.22, -0.5, 0.5), 10, dt);
      c.car.group.rotation.x = c.roll; c.car.group.rotation.z = c.pitch;
      for (const w of c.car.wheels) { w.spin.rotation.z -= (sp * dt) / w.r; if (w.front) w.pivot.rotation.y = c.steer; }
    }
    if (police && police.on) {
      const ph = Math.floor(now * 7) % 2;
      police.red.intensity = ph ? 38 : 2; police.blue.intensity = ph ? 2 : 38;
      if (police.car.bar) { police.car.bar.red.emissiveIntensity = ph ? 3 : 0.2; police.car.bar.blue.emissiveIntensity = ph ? 0.2 : 3; }
    }
    // tile glow: hover, the focused car's tile, and flashes
    const fc = cars.get(S.focus), hereIdx = fc && !fc.disp.jailed ? fc.disp.idx : fc ? 10 : -1;
    for (const t of tiles) {
      t.flash = Math.max(0, t.flash - dt * 1.4);
      const target = (t.i === S.hoverIdx ? 0.22 : 0) + (t.i === hereIdx ? 0.12 + 0.07 * Math.sin(now * 3) : 0) + t.flash * 0.7;
      t.box.material.emissiveIntensity = damp(t.box.material.emissiveIntensity, target, 12, dt);
    }
    updateCamera(dt);
    renderer.render(scene, camera);
  }
  renderer.setAnimationLoop(frame);

  /* ---------- interaction, sizing ---------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let down = null;
  function pick(e) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(pickables, false)[0];
    return hit ? hit.object.userData.idx : -1;
  }
  const el = renderer.domElement;
  el.addEventListener('pointermove', e => { S.hoverIdx = pick(e); el.style.cursor = S.hoverIdx >= 0 ? 'pointer' : ''; });
  el.addEventListener('pointerleave', () => { S.hoverIdx = -1; });
  el.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  el.addEventListener('pointerup', e => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) { const i = pick(e); if (i >= 0 && opts.onTileClick) opts.onTileClick(i); } down = null; });
  el.addEventListener('wheel', e => { e.preventDefault(); S.zoom = clamp(S.zoom * (1 + e.deltaY * 0.0012), 0.55, 1.9); }, { passive: false });

  function resize() {
    const w = host.clientWidth || 1, h = host.clientHeight || 1;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 0.8 ? 58 : 42; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(host); resize();

  const api = {
    kind: '3d', onStep: null,
    setState, sync, drive, jail,
    where: pid => { const c = cars.get(pid); return c ? { idx: c.disp.idx, jailed: c.disp.jailed } : null; },
    setFocus: pid => { S.focus = pid; },
    setCamera: m => { S.mode = m; }, getCamera: () => S.mode,
    zoom: d => { S.zoom = clamp(S.zoom * (d > 0 ? 0.88 : 1.14), 0.55, 1.9); },
    flashTile: i => { if (tiles[i]) tiles[i].flash = 1; },
    floatCash: (pid, amt) => {
      const c = cars.get(pid); if (!c || !amt) return;
      worldPos.copy(c.root.position); worldPos.y += 0.5; worldPos.project(camera);
      const f = document.createElement('div');
      f.className = 'fx3d ' + (amt > 0 ? 'up' : 'down');
      f.textContent = (amt > 0 ? '+' : '−') + '$' + Math.abs(Math.round(amt)).toLocaleString('en-US');
      f.style.left = ((worldPos.x * 0.5 + 0.5) * host.clientWidth) + 'px'; f.style.top = ((-worldPos.y * 0.5 + 0.5) * host.clientHeight) + 'px';
      host.appendChild(f); setTimeout(() => f.remove(), 1700);
    },
    dispose: () => { renderer.setAnimationLoop(null); ro.disconnect(); renderer.dispose(); el.remove(); },
  };
  return api;
}
