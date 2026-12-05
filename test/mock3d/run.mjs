import { createRequire } from 'module';
import path from 'path'; import fs from 'fs'; import { fileURLToPath, pathToFileURL } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
const pub = path.resolve(here, '../../public');
// run a copy of the view code with bare imports mapped to the mock
const work = path.join(here, '.work'); fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(work, { recursive: true });
for (const f of ['view3d.js', 'cars3d.js']) {
  let s = fs.readFileSync(path.join(pub, f), 'utf8');
  s = s.replace("from 'three/addons/environments/RoomEnvironment.js'", "from './roomenv.mjs'").replace("import('three/addons/loaders/GLTFLoader.js')", "import('./gltf.mjs')").replace("from 'three'", "from './three-mock.mjs'");
  fs.writeFileSync(path.join(work, f.replace('.js', '.mjs')), s.replace("'./cars3d.js'", "'./cars3d.mjs'"));
}
for (const f of ['three-mock.mjs', 'roomenv.mjs', 'gltf.mjs']) fs.copyFileSync(path.join(here, f), path.join(work, f));

const require = createRequire(import.meta.url);
globalThis.window = globalThis;
globalThis.Shared = require(path.join(pub, 'shared.js')); globalThis.Lane = require(path.join(pub, 'lane.js'));
const stubEl = () => new Proxy(function () {}, { get: (t, p) => p === 'getContext' ? () => new Proxy(function () {}, { get: (t2, q) => q === 'measureText' ? () => ({ width: 40 }) : () => new Proxy(function () {}, { get: () => () => 0, apply: () => 0 }), set: () => true }) : p === 'then' ? undefined : (t[p] ??= () => stubEl()), set: (t, p, v) => { t[p] = v; return true; }, apply: () => stubEl() });
globalThis.document = { createElement: () => stubEl(), fonts: { load: async () => [] } };
globalThis.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), 4);
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
globalThis.fetch = async () => ({ ok: false });
const host = { clientWidth: 900, clientHeight: 600, appendChild() {} };

const { createView3D } = await import(pathToFileURL(path.join(work, 'view3d.mjs')).href);
const { frames } = await import(pathToFileURL(path.join(work, 'three-mock.mjs')).href);
const view = await createView3D(host, { onTileClick() {} });
const mkP = (id, car, pos) => ({ id, name: id, car, color: '#c9a24a', mods: { paint: 'none', neon: 'none' }, cash: 1500, pos, jailed: false, jailCards: 0, bankrupt: false, connected: true });
const st = { players: [mkP('p1', 'sf90', 0), mkP('p2', 'defender', 0)], props: { 1: { owner: 'p1', houses: 3, mortgaged: false }, 3: { owner: 'p2', houses: 5, mortgaged: true } }, turn: { pid: 'p1' }, phase: 'playing' };
view.setState(st);
const steps = []; view.onStep = (pid, idx) => steps.push(idx);
const pump = async n => { for (let i = 0; i < n; i++) { frames.fn(); await new Promise(r => setTimeout(r, 1)); } };
let done = false; view.drive('p1', [1, 2, 3, 4, 5]).then(() => { done = true; });
await pump(400);
if (!done) throw new Error('drive never finished');
if (steps.join() !== '1,2,3,4,5') throw new Error('onStep order ' + steps.join());
if (view.where('p1').idx !== 5) throw new Error('car not at tile 5');
let back = false; view.drive('p1', [4, 3], true).then(() => { back = true; }); await pump(200);
if (!back || view.where('p1').idx !== 3) throw new Error('reverse drive failed');
let jailed = false; view.jail('p2').then(() => { jailed = true; }); await pump(900);
for (let i = 0; i < 700 && !jailed; i++) await new Promise(r => setTimeout(r, 10));
if (!jailed || !view.where('p2').jailed) throw new Error('jail sequence failed');
st.players[1].jailed = true; st.players[0].pos = 3; view.setState(st); view.sync(); await pump(5);
view.setCamera('overview'); view.zoom(1); view.flashTile(5); view.setFocus('p2'); await pump(5);
view.dispose();
console.log('ok - view3d ran against the mock: build, drive, onStep order, reverse, jail, camera modes');
process.exit(0);
