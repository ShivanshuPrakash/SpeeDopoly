// A permissive stand-in for THREE: every class/method exists and returns another stand-in, so we can run
// our own view code in Node and catch typos / wrong control flow (it cannot check real THREE API usage).
const handler = {
  get(t, p) { if (p === 'then') return undefined; if (p === Symbol.toPrimitive) return () => 0; if (!(p in t)) t[p] = any(); return t[p]; },
  set(t, p, v) { t[p] = v; return true; },
  apply() { return any(); }, construct() { return any(); },
};
function any() { return new Proxy(function () {}, handler); }
export const frames = { fn: null };
const names = ['Scene','Color','Fog','PMREMGenerator','PerspectiveCamera','HemisphereLight','DirectionalLight','PointLight','CanvasTexture','Mesh','CircleGeometry','MeshStandardMaterial','MeshPhysicalMaterial','MeshBasicMaterial','BoxGeometry','PlaneGeometry','CylinderGeometry','ExtrudeGeometry','Quaternion','Vector3','Vector2','Group','Raycaster','Shape','SplineCurve','Box3'];
const ex = {};
for (const n of names) ex[n] = function () { return any(); };
export const { Scene, Color, Fog, PMREMGenerator, PerspectiveCamera, HemisphereLight, DirectionalLight, PointLight, CanvasTexture, Mesh, CircleGeometry, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, BoxGeometry, PlaneGeometry, CylinderGeometry, ExtrudeGeometry, Quaternion, Vector3, Vector2, Group, Raycaster, Shape, SplineCurve, Box3 } = ex;
export class Clock { getDelta() { return 0.016; } }
export class WebGLRenderer {
  constructor() { this.domElement = any(); this.capabilities = { getMaxAnisotropy: () => 4 }; this.shadowMap = {}; }
  setPixelRatio() {} setSize() {} dispose() {} render() {}
  setAnimationLoop(fn) { frames.fn = fn; }
}
export const SRGBColorSpace = 'srgb', PCFSoftShadowMap = 1, ACESFilmicToneMapping = 4, AdditiveBlending = 2;
