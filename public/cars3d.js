/* 3D cars. Convention for every car (procedural or GLB): faces +X, up is +Y, ~1 unit long, wheels touch y = 0.
   buildCar(id)     -> stylised stand-in built from geometry (works with no assets)
   loadModel(...)   -> real .glb model, auto scaled / centred / tinted (drop files in public/models/) */
import * as THREE from 'three';

// side profile of the upper body (rear -> front, x in [-.5,.5]) and the glass cabin; W = body width, r = wheel radius
export const SPECS = {
  terzo:    { W: .46, r: .105, color: '#2b2d33', rim: '#f08a2d', wb: [.31, -.31],
              body: [[-.5, .10], [-.47, .17], [-.38, .20], [-.2, .215], [0, .22], [.2, .20], [.36, .15], [.5, .11]],
              cabin: [[-.28, .21], [-.12, .285], [.05, .30], [.18, .21]], fin: true },
  sf90:     { W: .44, r: .10, color: '#b3121b', rim: '#cfd3dc', wb: [.31, -.30],
              body: [[-.5, .09], [-.49, .17], [-.40, .215], [-.25, .235], [-.05, .245], [.12, .225], [.3, .17], [.46, .125], [.5, .09]],
              cabin: [[-.30, .23], [-.2, .295], [-.02, .325], [.12, .30], [.22, .23]] },
  m3:       { W: .42, r: .10, color: '#8c9099', rim: '#15171c', wb: [.30, -.30],
              body: [[-.5, .09], [-.5, .20], [-.42, .235], [-.1, .245], [.15, .24], [.36, .20], [.5, .15], [.5, .09]],
              cabin: [[-.36, .235], [-.27, .33], [-.1, .35], [.1, .34], [.2, .24]] },
  phantom:  { W: .46, r: .105, color: '#272f58', rim: '#cfd3dc', wb: [.31, -.31], chrome: true,
              body: [[-.5, .10], [-.5, .26], [-.4, .30], [0, .315], [.3, .31], [.44, .27], [.5, .22], [.5, .10]],
              cabin: [[-.38, .30], [-.32, .385], [0, .40], [.2, .385], [.3, .305]] },
  gt3:      { W: .43, r: .10, color: '#4e5d3c', rim: '#15171c', wb: [.30, -.29], wing: 'duck',
              body: [[-.5, .09], [-.5, .20], [-.42, .24], [-.2, .26], [.05, .255], [.28, .20], [.5, .13], [.5, .09]],
              cabin: [[-.38, .25], [-.25, .335], [-.05, .345], [.12, .31], [.22, .235]] },
  agera:    { W: .45, r: .10, color: '#e8ebef', rim: '#15171c', wb: [.31, -.30], wing: 'big', stripe: '#f08a2d',
              body: [[-.5, .09], [-.5, .17], [-.4, .20], [-.2, .225], [.1, .215], [.3, .16], [.5, .11]],
              cabin: [[-.25, .22], [-.1, .30], [.05, .31], [.2, .215]] },
  veyron:   { W: .50, r: .105, color: '#111216', rim: '#f08a2d', wb: [.31, -.31], stripe: '#f08a2d',
              body: [[-.5, .10], [-.5, .20], [-.4, .245], [-.15, .26], [.1, .255], [.3, .20], [.5, .14], [.5, .10]],
              cabin: [[-.32, .25], [-.2, .325], [0, .34], [.14, .30], [.24, .245]] },
  gt500:    { W: .45, r: .105, color: '#1f4ba5', rim: '#15171c', wb: [.31, -.30], wing: 'low', stripe: '#f4f4f4',
              body: [[-.5, .10], [-.5, .22], [-.4, .255], [-.05, .265], [.2, .25], [.38, .215], [.5, .16], [.5, .10]],
              cabin: [[-.3, .255], [-.2, .335], [-.02, .345], [.1, .30], [.18, .255]] },
  defender: { W: .47, r: .125, color: '#d6d9de', rim: '#2a2d33', wb: [.30, -.30],
              body: [[-.5, .15], [-.5, .31], [-.44, .345], [.1, .35], [.4, .31], [.5, .27], [.5, .15]],
              cabin: [[-.42, .345], [-.4, .46], [.1, .47], [.27, .35]] },
  police:   { W: .44, r: .10, color: '#eef0f3', rim: '#cfd3dc', wb: [.30, -.30], police: true,
              body: [[-.5, .09], [-.5, .20], [-.42, .235], [-.1, .245], [.15, .24], [.36, .20], [.5, .15], [.5, .09]],
              cabin: [[-.36, .235], [-.27, .33], [-.1, .35], [.1, .34], [.2, .24]] },
};

let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(.5, 'rgba(255,255,255,.45)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

function profileShape(pts, baseY) {
  const curve = new THREE.SplineCurve(pts.map(p => new THREE.Vector2(p[0], p[1])));
  const line = curve.getPoints(48);
  const sh = new THREE.Shape();
  sh.moveTo(line[0].x, baseY);
  for (const p of line) sh.lineTo(p.x, p.y);
  sh.lineTo(line[line.length - 1].x, baseY);
  sh.closePath();
  return sh;
}
function extrude(shape, width, bevel) {
  const geo = new THREE.ExtrudeGeometry(shape, { depth: Math.max(.02, width - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 1, steps: 1 });
  geo.translate(0, 0, -(width - bevel * 2) / 2);
  return geo;
}
const mesh = (geo, mat, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = false; return m; };

function attachGlow(car, len = 1.15, wid = .8) {
  const mat = new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(len, wid), mat);
  glow.rotation.x = -Math.PI / 2; glow.position.y = .012; glow.renderOrder = 2;
  car.group.add(glow);
  car.setNeon = hex => { mat.opacity = hex ? .95 : 0; if (hex) mat.color.set(hex); };
}

export function buildCar(id) {
  const spec = SPECS[id] || SPECS.sf90, W = spec.W;
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({ color: spec.color, metalness: .55, roughness: .3, clearcoat: 1, clearcoatRoughness: .06, envMapIntensity: 1.2 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0a0c11, metalness: .2, roughness: .05, clearcoat: 1, envMapIntensity: 1.6 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x0c0d10, metalness: .3, roughness: .6 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x101114, roughness: .85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: spec.rim, metalness: .9, roughness: .25 });

  const body = mesh(extrude(profileShape(spec.body, .075), W, .035), bodyMat);
  group.add(body);
  const cabin = mesh(extrude(profileShape(spec.cabin, spec.cabin[0][1] - .02), W * .76, .022), glass);
  group.add(cabin);

  // wheels: pivot (steering) > spin (rolling)
  const wheels = [];
  for (const fx of [0, 1]) for (const side of [-1, 1]) {
    const pivot = new THREE.Group(), spin = new THREE.Group();
    pivot.position.set(spec.wb[fx], spec.r, side * (W / 2 - .005));
    const tire = mesh(new THREE.CylinderGeometry(spec.r, spec.r, .095, 26).rotateX(Math.PI / 2), tireMat);
    const rim = mesh(new THREE.CylinderGeometry(spec.r * .66, spec.r * .66, .1, 18).rotateX(Math.PI / 2), rimMat, false);
    const hub = mesh(new THREE.CylinderGeometry(spec.r * .2, spec.r * .2, .105, 10).rotateX(Math.PI / 2), trim, false);
    spin.add(tire, rim, hub); pivot.add(spin); group.add(pivot);
    wheels.push({ pivot, spin, front: fx === 0, r: spec.r });
  }

  // lights
  const head = new THREE.MeshStandardMaterial({ color: 0xfff6d6, emissive: 0xfff2c4, emissiveIntensity: 1.6 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x5a0a10, emissive: 0xff1f2e, emissiveIntensity: 1.4 });
  const topF = spec.body[spec.body.length - 2][1];
  for (const s of [-1, 1]) {
    const h = mesh(new THREE.BoxGeometry(.03, .028, .095), head, false); h.position.set(.5, Math.max(.1, topF - .035), s * W * .3); group.add(h);
    const t = mesh(new THREE.BoxGeometry(.03, .026, .1), tail, false); t.position.set(-.5, spec.body[1][1] - .02, s * W * .3); group.add(t);
  }
  if (spec.chrome) { const g = mesh(new THREE.BoxGeometry(.03, .13, .2), rimMat, false); g.position.set(.51, .19, 0); group.add(g); }
  if (spec.stripe) {   // accent line along the sides and a bonnet stripe
    const m = new THREE.MeshStandardMaterial({ color: spec.stripe, metalness: .4, roughness: .35 });
    for (const s of [-1, 1]) { const a = mesh(new THREE.BoxGeometry(.62, .018, .012), m, false); a.position.set(-.02, .125, s * (W / 2 + .036)); group.add(a); }
    if (id === 'gt500') for (const s of [-1, 1]) { const a = mesh(new THREE.BoxGeometry(.36, .008, .045), m, false); a.position.set(.2, .262, s * .05); a.rotation.z = -.14; group.add(a); }
  }
  if (spec.wing) {
    const big = spec.wing === 'big', y = big ? .33 : spec.wing === 'low' ? .29 : .27;
    const wing = mesh(new THREE.BoxGeometry(big ? .2 : .14, .014, W * .96), trim); wing.position.set(-.45, y, 0); group.add(wing);
    for (const s of [-1, 1]) { const p = mesh(new THREE.BoxGeometry(.02, y - .2, .014), trim, false); p.position.set(-.45, (y + .2) / 2, s * W * .3); group.add(p); }
  }
  if (spec.fin) { const f = mesh(new THREE.BoxGeometry(.24, .1, .015), bodyMat); f.position.set(-.34, .28, 0); group.add(f); }

  const car = { group, spec, wheels, bodyMat, bar: null };
  if (spec.police) {   // black doors and a roof light bar
    const door = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: .5 });
    for (const s of [-1, 1]) { const d = mesh(new THREE.BoxGeometry(.4, .075, .01), door, false); d.position.set(-.02, .15, s * (W / 2 + .037)); group.add(d); }
    const red = new THREE.MeshStandardMaterial({ color: 0x300408, emissive: 0xff1f2e, emissiveIntensity: 2 });
    const blue = new THREE.MeshStandardMaterial({ color: 0x050a30, emissive: 0x2d6bff, emissiveIntensity: 2 });
    const a = mesh(new THREE.BoxGeometry(.07, .03, W * .36), red, false), b = mesh(new THREE.BoxGeometry(.07, .03, W * .36), blue, false);
    const top = spec.cabin[2][1] + .03;
    a.position.set(-.02, top, -W * .19); b.position.set(-.02, top, W * .19); group.add(a, b);
    car.bar = { red, blue };
  }
  car.setPaint = hex => bodyMat.color.set(hex || spec.color);
  attachGlow(car);
  return car;
}

// ---- real models -------------------------------------------------------------------------------------------------
// meta (all optional): { rotY, flip, bodyMaterials: ['Body', ...] }
export async function loadModel(url, meta = {}) {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const gltf = await new GLTFLoader().loadAsync(url);
  const root = gltf.scene, group = new THREE.Group();
  group.add(root);

  let box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3());
  root.rotation.y = (meta.rotY != null ? meta.rotY : size.z > size.x * 1.15 ? Math.PI / 2 : 0) + (meta.flip ? Math.PI : 0);
  root.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(root); size = box.getSize(new THREE.Vector3());
  root.scale.multiplyScalar(1 / Math.max(size.x, .001));
  root.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(root);
  const c = box.getCenter(new THREE.Vector3());
  root.position.set(root.position.x - c.x, root.position.y - box.min.y, root.position.z - c.z);

  const names = (meta.bodyMaterials || []).map(n => n.toLowerCase());
  const isBody = n => (n = (n || '').toLowerCase(), names.length ? names.includes(n) : /body|paint|carpaint|exterior|shell|lak/.test(n));
  const painted = [];
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = false;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    const clones = list.map(m => { if (!isBody(m.name)) return m; const k = m.clone(); painted.push({ m: k, base: k.color.clone() }); return k; });
    o.material = Array.isArray(o.material) ? clones : clones[0];
  });
  const car = { group, spec: { W: .45 }, wheels: [], bodyMat: null, bar: null, isModel: true };
  car.setPaint = hex => { for (const p of painted) { if (hex) p.m.color.set(hex); else p.m.color.copy(p.base); } };
  attachGlow(car);
  return car;
}
