import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { initAudio, setMusic, ding, chime, tap, audioState } from './audio.js';

// ---------- basics ----------
const T0 = performance.now();
const nowSec = () => (performance.now() - T0) / 1000;
const PR = Math.min(window.devicePixelRatio || 1, 2);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(PR);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.98;
document.getElementById('stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x03050b);
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 500);
const TARGET = new THREE.Vector3(0, 5.1, 0);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.enablePan = false;
controls.minDistance = 9;
controls.maxDistance = 60;
controls.minPolarAngle = Math.PI * 0.18;
controls.maxPolarAngle = Math.PI * 0.52;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.9;
controls.rotateSpeed = 0.7;

function fitDistance() {
  const a = innerWidth / innerHeight;
  const t = Math.tan(THREE.MathUtils.degToRad(22.5));
  const dv = 8.7 / t;
  const dh = 5.6 / (t * a);
  return Math.max(dv, dh) * 1.05;
}
function placeCamera(first) {
  const d = fitDistance();
  if (first) {
    const pol = THREE.MathUtils.degToRad(80);
    camera.position.set(0, TARGET.y + d * Math.cos(pol), d * Math.sin(pol));
  } else {
    const dir = camera.position.clone().sub(controls.target).normalize();
    camera.position.copy(controls.target).addScaledVector(dir, d);
  }
  controls.maxDistance = Math.max(60, d * 1.6);
}
placeCamera(true);

scene.add(new THREE.AmbientLight(0xffffff, 0.9));
const dl = new THREE.DirectionalLight(0xfff2dd, 1.6);
dl.position.set(5, 12, 8);
scene.add(dl);
const starLight = new THREE.PointLight(0xffd890, 30, 20, 1.6);
starLight.position.set(0, 11, 0);
scene.add(starLight);

// ---------- theme ----------
const THEMES = {
  gold: new THREE.Color(0xffc861),
  green: new THREE.Color(0x48ffa6),
  red: new THREE.Color(0xff4d5e),
  pink: new THREE.Color(0xff86cf),
};
const themeColor = THEMES.gold.clone();
const themeTarget = THEMES.gold.clone();
const uTheme = { value: themeColor };
const uTime = { value: 0 };

// ---------- helpers ----------
function rand(a, b) { return a + Math.random() * (b - a); }
function glowTexture(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([o, col]) => gr.addColorStop(o, col));
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------- sky (gradient + aurora) ----------
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(220, 48, 24),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uTime },
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: `varying vec3 vP; uniform float uTime;
      void main(){ vec3 d = normalize(vP); float e = d.y; float az = atan(d.z,d.x);
        vec3 col = mix(vec3(0.010,0.014,0.028), vec3(0.020,0.030,0.055), smoothstep(-0.1,0.25,e));
        col = mix(col, vec3(0.008,0.010,0.024), smoothstep(0.3,0.9,e));
        float n = 0.55+0.25*sin(az*2.0+uTime*0.05)+0.2*sin(az*5.0-uTime*0.08)+0.12*sin(az*11.0+uTime*0.13);
        float band = exp(-pow((e-0.34)/0.2,2.0)) * n;
        float streak = 0.75+0.25*sin(az*40.0+sin(az*7.0+uTime*0.2)*2.0);
        col += vec3(0.05,0.55,0.28) * band * streak * 0.42;
        col += vec3(0.10,0.25,0.35) * exp(-pow((e-0.55)/0.25,2.0)) * 0.06;
        gl_FragColor = vec4(col,1.0); }`,
  })
);
scene.add(sky);

// distant ground
const farGround = new THREE.Mesh(
  new THREE.CircleGeometry(140, 64),
  new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `varying vec2 vU; void main(){ vU = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: `varying vec2 vU; void main(){ float r = length(vU); float a = 1.0 - smoothstep(60.0,140.0,r);
      vec3 c = mix(vec3(0.035,0.045,0.06), vec3(0.012,0.016,0.026), smoothstep(5.0,40.0,r)); gl_FragColor = vec4(c, a);} `,
  })
);
farGround.rotation.x = -Math.PI / 2;
farGround.position.y = -0.02;
scene.add(farGround);

// stars
{
  const N = 1600, pos = new Float32Array(N * 3), seed = new Float32Array(N), size = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2;
    const y = Math.abs(u) * 0.95 + 0.03, r = Math.sqrt(1 - y * y);
    pos.set([Math.cos(th) * r * 180, y * 180, Math.sin(th) * r * 180], i * 3);
    seed[i] = Math.random() * 100; size[i] = Math.random() < 0.08 ? rand(2.2, 3.2) : rand(0.8, 1.8);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  scene.add(new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime, uPR: { value: PR } },
    vertexShader: `attribute float aSeed; attribute float aSize; uniform float uTime; uniform float uPR; varying float vA;
      void main(){ vA = max(0.0, 0.45+0.55*sin(uTime*(1.0+fract(aSeed)*2.5)+aSeed)); gl_PointSize = aSize*uPR*(0.7+0.5*vA);
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.0,d);
      gl_FragColor = vec4(vec3(0.85,0.9,1.0)*a*vA*0.9, 1.0);} `,
  })));
}

// ---------- ground platform + rings ----------
const disk = new THREE.Mesh(
  new THREE.CylinderGeometry(3.1, 3.3, 0.22, 72),
  new THREE.MeshStandardMaterial({ color: 0x0c1430, metalness: 0.5, roughness: 0.35, emissive: 0x060a1c })
);
disk.position.y = 0.11;
scene.add(disk);

const uRingOn = { value: 0 }, uWave = { value: 1 };
const ringMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime, uColor: uTheme, uRingOn, uWave },
  vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
  fragmentShader: `varying vec2 vP; uniform float uTime; uniform vec3 uColor; uniform float uRingOn; uniform float uWave;
    float g(float r, float c, float w){ return exp(-pow((r-c)/w,2.0)); }
    void main(){ float r = length(vP); float a = atan(vP.y, vP.x); float t = uTime;
      float br = 0.78+0.22*sin(t*1.3);
      float f = 0.0;
      f += g(r,3.35,0.05)*1.2;
      f += g(r,4.1,0.045)*(0.35+0.65*smoothstep(-0.2,0.6,sin(a*3.0+t*0.5)));
      f += g(r,5.0,0.5)*0.42;
      f += g(r,5.0,0.07)*0.9;
      f += g(r,6.2,0.04)*(0.25+0.75*smoothstep(0.0,1.0,sin(a-t*0.35)));
      f += g(r,7.3,0.9)*0.16;
      f += g(r,7.6,0.05)*(0.3+0.5*smoothstep(-0.3,0.9,sin(a*2.0+t*0.25)));
      vec3 col = uColor*f*br*1.5;
      float inner = g(r,1.1,0.025)*0.6 + g(r,1.9,0.03)*0.7 + g(r,2.7,0.03)*(0.5+0.5*sin(a*6.0-t*0.8));
      col += mix(vec3(0.75,0.82,1.0), uColor, 0.35)*inner*(r<3.2?1.0:0.0)*1.2;
      col *= 0.04+0.96*uRingOn;
      col += mix(vec3(1.0,0.9,0.6),uColor,0.5)*g(r,uWave*9.0,0.35+uWave*0.5)*(1.0-uWave)*step(uWave,0.999)*1.6;
      col *= 1.0-smoothstep(8.6,9.8,r);
      gl_FragColor = vec4(col,1.0);} `,
});
const rings = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), ringMat);
rings.rotation.x = -Math.PI / 2;
rings.position.y = 0.235;
scene.add(rings);

// ---------- trunk ----------
const trunk = new THREE.Mesh(
  new THREE.CylinderGeometry(0.1, 0.26, 10.6, 20),
  new THREE.MeshStandardMaterial({ color: 0xd9a777, roughness: 0.75, emissive: 0x3a2412 })
);
trunk.position.y = 5.5;
scene.add(trunk);

const world = new THREE.Group();
scene.add(world);
// ---------- layouts ----------
const TREE_TOP = 10.5, TREE_BASE = 1.0, R_BASE = 4.3;
const coneR = (d) => 0.3 + d * R_BASE; // d: 0 apex .. 1 base
const coneY = (d) => TREE_TOP - d * (TREE_TOP - TREE_BASE);

// heart outline (arc-length resampled)
const HS = 0.285, HY = 6.95;
const heartPoly = (() => {
  const pts = [], M = 2000;
  for (let i = 0; i <= M; i++) {
    const t = (i / M) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    pts.push([x * HS, y * HS]);
  }
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, cum, L: cum[cum.length - 1] };
})();
function heartAt(s) { // s in [0,1)
  const { pts, cum, L } = heartPoly; const target = (s % 1) * L;
  let lo = 0, hi = cum.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < target) lo = m + 1; else hi = m; }
  return pts[lo];
}
function heartInside() {
  const p = heartAt(Math.random()); const k = Math.sqrt(Math.random()) * 0.92;
  return [p[0] * k, p[1] * k + HY, rand(-0.7, 0.7) * (1 - k * 0.6)];
}
function explodePos() {
  const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, r = Math.cbrt(Math.random()) * 6.5 + 1.5;
  const s = Math.sqrt(1 - u * u);
  return [Math.cos(th) * s * r, Math.max(0.6, 6 + u * r * 0.75), Math.sin(th) * s * r];
}

// generic morph item: { tree:[x,y,z], heart:[], explode:[], sTree, sHeart, sExp, delay, phase }
const MODES = ['tree', 'heart', 'explode'];
let modeFrom = 'tree', modeTo = 'tree', morphStart = -10;
const MORPH_DUR = 1.7;
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function itemPos(it, now, out) {
  const t = Math.min(1, Math.max(0, (now - morphStart - it.delay) / MORPH_DUR));
  const e = easeIO(t);
  const a = it[modeFrom], b = it[modeTo];
  let x = a[0] + (b[0] - a[0]) * e, y = a[1] + (b[1] - a[1]) * e, z = a[2] + (b[2] - a[2]) * e;
  if (t > 0 && t < 1 && modeFrom !== modeTo) { // swirl bump mid-flight
    const k = Math.sin(Math.PI * t) * 1.6, rr = Math.hypot(x, z) + 0.001;
    x += (x / rr) * k; z += (z / rr) * k; y += Math.sin(Math.PI * t) * 0.6;
  }
  const sa = it['s_' + modeFrom], sb = it['s_' + modeTo];
  out.set(x, y + Math.sin(now * 1.4 + it.phase) * 0.05, z);
  return sa + (sb - sa) * e;
}

// ---------- frogs ----------
const frogGroup = new THREE.Group();
world.add(frogGroup);
const frogs = [];
const FROG_N = 148;
// small gold hanging loop above each naiwa (like an ornament hook)
const hookGroup = new THREE.Group(); world.add(hookGroup);
const hooks = [];
const hookMat = (() => {
  const c = document.createElement('canvas'); c.width = 64; c.height = 96; const x = c.getContext('2d');
  x.strokeStyle = '#f6d27a'; x.lineWidth = 6; x.shadowColor = '#ffe2a0'; x.shadowBlur = 6;
  x.beginPath(); x.arc(32, 30, 20, 0, Math.PI * 2); x.stroke();
  x.lineWidth = 5; x.beginPath(); x.moveTo(32, 50); x.lineTo(32, 92); x.stroke();
  x.fillStyle = '#e8b85a'; x.fillRect(24, 84, 16, 12);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, color: new THREE.Color(1.3, 1.15, 0.85) });
})();
const frogTextures = (window.FROGS || []).map((src) => {
  const img = new Image(); const tex = new THREE.Texture(img);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  img.onload = () => { tex.needsUpdate = true; }; img.src = src;
  tex.userData.aspect = 0.75; img.addEventListener('load', () => { tex.userData.aspect = img.width / img.height; frogs.forEach((f) => f.userData.tex === tex && (f.userData.aspect = tex.userData.aspect)); });
  return tex;
});
{
  // heart rows
  const rows = [{ k: 1.0, z: 0.0, n: 58 }, { k: 0.9, z: 0.55, n: 50 }, { k: 0.9, z: -0.55, n: 50 }];
  const heartSlots = [];
  rows.forEach((r) => { for (let i = 0; i < r.n; i++) heartSlots.push({ s: (i + Math.random() * 0.3) / r.n, k: r.k, z: r.z }); });
  while (heartSlots.length < FROG_N) heartSlots.push({ s: Math.random(), k: 0.8, z: rand(-0.4, 0.4) });
  for (let i = 0; i < FROG_N; i++) {
    const r = Math.random();
    const ti = frogTextures.length ? (r < 0.4 ? 0 : r < 0.78 ? Math.min(1, frogTextures.length - 1) : frogTextures.length - 1) : 0;
    const tex = frogTextures[ti];
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, alphaTest: 0.25, rotation: rand(-0.06, 0.06), color: new THREE.Color(1.0, 0.93, 0.85) });
    const sp = new THREE.Sprite(mat);
    const v = (i + 0.5) / FROG_N, d = Math.sqrt(v);
    const ang = i * 2.39996 + rand(-0.25, 0.25);
    const R = coneR(d) * rand(0.9, 1.06);
    const tree = [Math.cos(ang) * R, coneY(d) + rand(-0.15, 0.15), Math.sin(ang) * R];
    const hs = heartSlots[i]; const hp = heartAt(hs.s);
    const heart = [hp[0] * hs.k, hp[1] * hs.k + HY + (1 - hs.k) * 0.6, hs.z + rand(-0.15, 0.15)];
    sp.userData = {
      tex, aspect: 0.75, tree, heart, explode: explodePos(),
      s_tree: 0.8 + d * 0.62 + rand(-0.06, 0.1), s_heart: rand(0.88, 1.02), s_explode: rand(0.8, 1.25),
      delay: Math.random() * 0.5, phase: Math.random() * 6.28,
    };
    const hook = new THREE.Sprite(hookMat); hook.userData.ref = sp; hookGroup.add(hook); hooks.push(hook);
    frogGroup.add(sp); frogs.push(sp);
  }
}

// ---------- ornaments (instanced) ----------
const dummy = new THREE.Object3D();
function makeInstanced(geo, mat, n, colors, scaleRange, placeTree) {
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const items = [];
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    c.set(colors[i % colors.length]); mesh.setColorAt(i, c);
    const s = rand(scaleRange[0], scaleRange[1]);
    const hin = Math.random() < 0.55;
    let heart;
    if (hin) heart = heartInside(); else { const p = heartAt(Math.random()); heart = [p[0] * 1.03, p[1] * 1.03 + HY, rand(-0.9, 0.9)]; }
    items.push({ tree: placeTree(i), heart, explode: explodePos(), s_tree: s, s_heart: s * 0.9, s_explode: s, delay: Math.random() * 0.55, phase: Math.random() * 6.28, spin: rand(-1, 1) });
  }
  mesh.instanceColor.needsUpdate = true;
  world.add(mesh);
  return { mesh, items };
}
function onCone(out = 1.0) {
  const d = Math.sqrt(rand(0.02, 1)); const ang = Math.random() * Math.PI * 2; const R = coneR(d) * rand(0.75, 1.08) * out;
  return [Math.cos(ang) * R, coneY(d) + rand(-0.2, 0.2), Math.sin(ang) * R];
}
const balls = makeInstanced(
  new THREE.SphereGeometry(1, 20, 14),
  new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.15, emissive: 0x222222 }),
  130, [0xffffff, 0xf7c9d8, 0xb9f2dc, 0xfff1cf, 0xffd6e6, 0xd5fff0], [0.13, 0.24], () => onCone(1.02)
);
const crystals = makeInstanced(
  new THREE.OctahedronGeometry(1, 0).scale(0.62, 1.15, 0.62),
  new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15, metalness: 0.3, emissive: 0x0f6b5c, flatShading: true }),
  46, [0x3fe0c5, 0x6ff2d8, 0x2fc4b8], [0.16, 0.26], () => onCone(1.04)
);
const gifts = makeInstanced(
  new THREE.BoxGeometry(1, 1, 1),
  new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.25, emissive: 0x1a0606 }),
  26, [0xb3263a, 0x1f8a5a, 0xc9952e, 0x8a1d2c], [0.24, 0.34], () => onCone(1.03)
);
const instGroups = [balls, crystals, gifts];

// ---------- spiral ribbon (lines) ----------
const TURNS = 6.5;
function helixPoint(u, strand, out) {
  const d = 1 - u; const y = coneY(d); const R = coneR(d) + 0.45;
  const a = u * TURNS * Math.PI * 2 + strand * Math.PI;
  out.set(Math.cos(a) * R, y, Math.sin(a) * R); return out;
}
const ribbonMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
class HelixCurve extends THREE.Curve { constructor(s) { super(); this.s = s; } getPoint(u, out = new THREE.Vector3()) { return helixPoint(u, this.s, out); } }
const ribbons = [];
for (let s = 0; s < 2; s++) {
  const line = new THREE.Mesh(new THREE.TubeGeometry(new HelixCurve(s), 700, 0.022, 5, false), ribbonMat);
  world.add(line); ribbons.push(line);
}

// ---------- particle flow (GPU morph) ----------
const uMorph = { value: 0 }, uW0 = { value: new THREE.Vector3(1, 0, 0) }, uW1 = { value: new THREE.Vector3(1, 0, 0) };
const uX0 = { value: new THREE.Vector2(0, 0) }, uX1 = { value: new THREE.Vector2(0, 0) };
const PN = 1800; let pGeo = null;
{
  const N = PN;
  const aU = new Float32Array(N), aStrand = new Float32Array(N), aOff = new Float32Array(N * 3), aHeart = new Float32Array(N * 3), aExp = new Float32Array(N * 3), aSize = new Float32Array(N), aSeed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    aU[i] = Math.random(); aStrand[i] = i % 2;
    aOff.set([rand(-1, 1), rand(-1, 1), rand(-1, 1)], i * 3);
    const h = Math.random() < 0.72 ? heartInside() : (() => { const p = heartAt(Math.random()); return [p[0] * rand(0.97, 1.06), p[1] * rand(0.97, 1.04) + HY, rand(-0.8, 0.8)]; })();
    aHeart.set(h, i * 3);
    aExp.set(explodePos().map((x, k) => x * (k === 1 ? 1 : 1.25)), i * 3);
    aSize[i] = Math.random() < 0.1 ? rand(5, 8) : rand(1.6, 3.6);
    aSeed[i] = Math.random() * 100;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  g.setAttribute('aU', new THREE.BufferAttribute(aU, 1));
  g.setAttribute('aStrand', new THREE.BufferAttribute(aStrand, 1));
  g.setAttribute('aOff', new THREE.BufferAttribute(aOff, 3));
  g.setAttribute('aHeart', new THREE.BufferAttribute(aHeart, 3));
  g.setAttribute('aExp', new THREE.BufferAttribute(aExp, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
  g.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
  g.setAttribute('aCA', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  g.setAttribute('aCB', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  pGeo = g;
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime, uPR: { value: PR }, uMorph, uW0, uW1, uX0, uX1, uColor: uTheme },
    vertexShader: `attribute float aU; attribute float aStrand; attribute vec3 aOff; attribute vec3 aHeart; attribute vec3 aExp; attribute float aSize; attribute float aSeed; attribute vec3 aCA; attribute vec3 aCB;
      uniform float uTime; uniform float uPR; uniform float uMorph; uniform vec3 uW0; uniform vec3 uW1; uniform vec2 uX0; uniform vec2 uX1; varying float vA; varying float vW;
      const float TOP = ${TREE_TOP.toFixed(2)}; const float BASE = ${TREE_BASE.toFixed(2)}; const float RB = ${R_BASE.toFixed(2)};
      void main(){
        float u = fract(aU + uTime*0.018);
        float d = 1.0-u; float y = TOP - d*(TOP-BASE); float R = 0.3 + d*RB + 0.45;
        float a = u*${TURNS.toFixed(2)}*6.28318 + aStrand*3.14159;
        vec3 tree = vec3(cos(a)*R, y, sin(a)*R) + aOff*0.16;
        vec3 heart = aHeart + aOff*0.05*sin(uTime+aSeed);
        vec3 ex = aExp + aOff*0.3*sin(uTime*0.5+aSeed);
        vec3 cw = aOff*0.04*sin(uTime*1.3+aSeed);
        vec3 ca = aCA + cw; vec3 cb = aCB + cw;
        vec3 p0 = tree*uW0.x + heart*uW0.y + ex*uW0.z + ca*uX0.x + cb*uX0.y;
        vec3 p1 = tree*uW1.x + heart*uW1.y + ex*uW1.z + ca*uX1.x + cb*uX1.y;
        float m = clamp(uMorph*1.25 - fract(aSeed)*0.25, 0.0, 1.0); m = m*m*(3.0-2.0*m);
        vec3 p = mix(p0, p1, m);
        vec4 mv = modelViewMatrix*vec4(p,1.0);
        vA = 0.55+0.45*sin(uTime*3.0+aSeed*7.0); vW = fract(aSeed*3.7);
        gl_PointSize = aSize*uPR*(0.75+0.35*vA)*(26.0/-mv.z);
        gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; varying float vA; varying float vW; void main(){ float d = length(gl_PointCoord-0.5);
      float a = smoothstep(0.5,0.0,d); a *= a; vec3 c = mix(vec3(1.0), uColor, vW*0.6);
      gl_FragColor = vec4(c*a*vA*1.6, 1.0);} `,
  }));
  pts.frustumCulled = false;
  world.add(pts);
}

// floating dust
{
  const N = 380, pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) { pos.set([rand(-13, 13), rand(0, 15), rand(-13, 13)], i * 3); seed[i] = Math.random() * 100; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const p = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime, uPR: { value: PR } },
    vertexShader: `attribute float aSeed; uniform float uTime; uniform float uPR; varying float vA;
      void main(){ vec3 p = position; p.y = mod(p.y - uTime*(0.15+fract(aSeed)*0.25), 15.0); p.x += sin(uTime*0.3+aSeed)*0.4;
        vec4 mv = modelViewMatrix*vec4(p,1.0); vA = max(0.0, 0.4+0.6*sin(uTime*2.0+aSeed)); gl_PointSize = uPR*(1.5+fract(aSeed*5.0)*2.0)*(24.0/-mv.z)*1.3; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.1,d); gl_FragColor = vec4(vec3(0.9,0.95,1.0)*a*vA*0.8,1.0);} `,
  }));
  p.frustumCulled = false;
  scene.add(p);
}

// ---------- star topper ----------
const STAR_Y = 11.35;
const starRoot = new THREE.Group();
starRoot.position.set(0, STAR_Y, 0);
scene.add(starRoot);
const starBill = new THREE.Group();
starRoot.add(starBill);
const starShape = new THREE.Shape();
for (let i = 0; i < 8; i++) {
  const a = (i / 8) * Math.PI * 2 + Math.PI / 2; const r = i % 2 === 0 ? 0.95 : 0.2;
  const x = Math.cos(a) * r, y = Math.sin(a) * r * (i % 4 === 0 ? 1.12 : 1);
  i === 0 ? starShape.moveTo(x, y) : starShape.lineTo(x, y);
}
const starMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.92, 0.7).multiplyScalar(3.2), side: THREE.DoubleSide });
const starMesh = new THREE.Mesh(new THREE.ShapeGeometry(starShape), starMat);
starBill.add(starMesh);
const haloTex = glowTexture([[0, 'rgba(255,255,255,1)'], [0.18, 'rgba(255,240,200,0.75)'], [0.45, 'rgba(255,214,140,0.22)'], [1, 'rgba(255,200,120,0)']]);
const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: new THREE.Color(1, 0.9, 0.7), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.85 }));
halo.scale.set(4.2, 4.2, 1);
starRoot.add(halo);
const ringLineMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
const ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.016, 8, 96), ringLineMat);
starBill.add(ring1);
const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.014, 8, 96), ringLineMat);
ring2.scale.set(1, 0.42, 1);
starBill.add(ring2);
const starHit = new THREE.Mesh(new THREE.SphereGeometry(1.8, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
starRoot.add(starHit);

// glitter around star
{
  const N = 160, pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) { const r = Math.pow(Math.random(), 1.5) * 2.4; const th = Math.random() * 6.283, ph = Math.acos(rand(-1, 1)); pos.set([Math.sin(ph) * Math.cos(th) * r, Math.cos(ph) * r * 0.9 - 0.4, Math.sin(ph) * Math.sin(th) * r], i * 3); seed[i] = Math.random() * 100; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const p = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime, uPR: { value: PR }, uColor: uTheme },
    vertexShader: `attribute float aSeed; uniform float uTime; uniform float uPR; varying float vA;
      void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vA = pow(0.5+0.5*sin(uTime*4.0+aSeed*9.0), 3.0); gl_PointSize = uPR*(2.0+4.0*vA)*(24.0/-mv.z); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; varying float vA; void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.0,d); gl_FragColor = vec4(mix(vec3(1.0),uColor,0.5)*a*vA*2.0,1.0);} `,
  }));
  p.frustumCulled = false;
  starRoot.add(p);
}

// ---------- fireworks ----------
const uBurst = { value: 99 };
{
  const N = 700, vel = new Float32Array(N * 3), life = new Float32Array(N), seed = new Float32Array(N), col = new Float32Array(N * 3);
  const palette = [[1, 0.72, 0.22], [1, 0.85, 0.45], [1, 0.6, 0.15], [1, 0.92, 0.7]];
  for (let i = 0; i < N; i++) {
    const u = rand(-1, 1), th = Math.random() * 6.283, s = Math.sqrt(1 - u * u), sp = rand(3.5, 11) * (Math.random() < 0.3 ? 0.55 : 1);
    vel.set([Math.cos(th) * s * sp, u * sp + 1.5, Math.sin(th) * s * sp], i * 3);
    life[i] = rand(1.3, 2.6); seed[i] = Math.random() * 100; col.set(palette[i % 4], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  g.setAttribute('aVel', new THREE.BufferAttribute(vel, 3));
  g.setAttribute('aLife', new THREE.BufferAttribute(life, 1));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  const p = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uBurst, uPR: { value: PR }, uTime },
    vertexShader: `attribute vec3 aVel; attribute float aLife; attribute float aSeed; attribute vec3 aCol; uniform float uBurst; uniform float uPR; uniform float uTime; varying float vA; varying vec3 vC;
      void main(){ float t = uBurst; float k = 1.0 - exp(-t*1.8); vec3 p = aVel*k/1.8 + vec3(0.0,-2.2*t*t,0.0);
        float lf = clamp(t/aLife,0.0,1.0); vA = (1.0-lf)*(1.0-lf) * (0.6+0.4*sin(uTime*25.0+aSeed*10.0)); vC = aCol;
        vec4 mv = modelViewMatrix*vec4(p,1.0); gl_PointSize = uPR*(4.0+4.0*(1.0-lf))*(26.0/-mv.z)*(t<aLife?1.0:0.0); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying float vA; varying vec3 vC; void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.0,d); gl_FragColor = vec4(vC*a*vA*3.0,1.0);} `,
  }));
  p.frustumCulled = false;
  starRoot.add(p);
}
function fireworks() { uBurst.value = 0; }

// ---------- opening show + meteors ----------
// timeline (s from first frame): meteor 0.15→1.15 flies lower-left → star; 1.15 star lights; 1.35 fireworks; 1.6 ground rings on
const SHOW = { t0: -1, fired: 0, ringT: -1, nextMeteor: 0, nextFire: 0, meteors: [], nextShape: 0, shapeIdx: 0 };
// auto shape cycle after the intro: tree -> burst -> heart -> tree ...; a manual pick pauses it for a while
const CYCLE = [['explode', 2.5], ['heart', 3.5], ['text:复合吗', 5], ['tree', 4.5]];
const CYCLE_START = 3.2, MANUAL_PAUSE = 12, USER_HOLD = 30;
const M_ARRIVE = 1.15, M_START = 0.15, INTRO_FIRE = [0.15, 0.8, 1.5];
window.__nowShow = () => (SHOW.t0 < 0 ? -1 : nowSec() - SHOW.t0);
const introLit = (now) => SHOW.t0 < 0 ? 0 : Math.min(1, Math.max(0, (now - SHOW.t0 - M_ARRIVE) / 0.35));
const litFlash = (now) => { const t = now - SHOW.t0 - M_ARRIVE; return SHOW.t0 < 0 || t < 0 ? 0 : Math.exp(-t * 2.2) * Math.min(1, t * 12); };
const TRAIL = 46;
const meteorMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uPR: { value: PR } },
  vertexShader: `attribute float aK; attribute float aA; uniform float uPR; varying float vA; varying float vK;
    void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vA = aA; vK = aK; gl_PointSize = uPR*(1.5+9.0*pow(1.0-aK,2.0))*(30.0/-mv.z); gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `varying float vA; varying float vK; void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.0,d);
    vec3 c = mix(vec3(1.0,0.97,0.88), vec3(1.0,0.72,0.3), vK); gl_FragColor = vec4(c*a*vA*pow(1.0-vK,1.6)*2.4,1.0);} `,
});
function makeMeteor(start, end, dur, isIntro) {
  const g = new THREE.BufferGeometry();
  const k = new Float32Array(TRAIL); for (let i = 0; i < TRAIL; i++) k[i] = i / (TRAIL - 1);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 3), 3));
  g.setAttribute('aK', new THREE.BufferAttribute(k, 1));
  g.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(TRAIL), 1));
  const pts = new THREE.Points(g, meteorMat); pts.frustumCulled = false; scene.add(pts);
  const ctrl = start.clone().lerp(end, 0.5).add(new THREE.Vector3(0, -0.12, 0).multiplyScalar(start.distanceTo(end)));
  return { pts, start, end, ctrl, dur, born: -1, isIntro };
}
const _a = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3();
function camBasis() { camera.updateMatrixWorld(); _r.setFromMatrixColumn(camera.matrixWorld, 0); _u.setFromMatrixColumn(camera.matrixWorld, 1); _f.setFromMatrixColumn(camera.matrixWorld, 2).negate(); }
function bez(m, t, out) { const it = 1 - t; return out.copy(m.start).multiplyScalar(it * it).addScaledVector(m.ctrl, 2 * it * t).addScaledVector(m.end, t * t); }
function spawnIntroMeteor() {
  camBasis(); const star = starRoot.getWorldPosition(new THREE.Vector3());
  const dist = camera.position.distanceTo(star);
  const start = star.clone().addScaledVector(_r, -dist * 0.42).addScaledVector(_u, -dist * 0.36).addScaledVector(_f, -dist * 0.15);
  SHOW.meteors.push(makeMeteor(start, star, M_ARRIVE - M_START, true));
}
function spawnSkyMeteor() {
  camBasis(); const dist = camera.position.distanceTo(controls.target);
  const c = controls.target.clone().addScaledVector(_f, dist * 0.35);
  const side = Math.random() < 0.6 ? -1 : 1, h = rand(0.25, 0.5) * dist;
  const start = c.clone().addScaledVector(_r, side * dist * rand(0.55, 0.75)).addScaledVector(_u, h * 0.55);
  const end = c.clone().addScaledVector(_r, -side * dist * rand(-0.05, 0.25)).addScaledVector(_u, h * 1.25);
  if (Math.random() < 0.5) { start.addScaledVector(_u, -h * 0.9); }
  SHOW.meteors.push(makeMeteor(start, end, rand(1.0, 1.5), false));
}
function updateShow(now, dt) {
  if (SHOW.t0 < 0) { SHOW.t0 = now; SHOW.nextMeteor = now + M_START; SHOW.nextFire = now + 14; SHOW.nextShape = now + CYCLE_START; uRingOn.value = 0; }
  if (now >= SHOW.nextShape) {
    const [m, hold] = CYCLE[SHOW.shapeIdx % CYCLE.length]; SHOW.shapeIdx++;
    if (m.startsWith('text:')) spellText(m.slice(5), false); else setMode(m);
    SHOW.nextShape = now + MORPH_DUR + hold;
  }
  const t = now - SHOW.t0;
  if (SHOW.nextMeteor > 0 && now >= SHOW.nextMeteor) {
    if (t < 1) spawnIntroMeteor(); else spawnSkyMeteor();
    SHOW.nextMeteor = now + rand(4.5, 7.5);
  }
  if (SHOW.fired < INTRO_FIRE.length && t >= M_ARRIVE + INTRO_FIRE[SHOW.fired]) { SHOW.fired++; fireworks(); }
  if (SHOW.ringT < 0 && t >= M_ARRIVE + 0.45) SHOW.ringT = now;
  if (SHOW.ringT > 0) { const rt = now - SHOW.ringT; uRingOn.value = Math.min(1, rt / 1.2); uWave.value = Math.min(1, rt / 1.6); }
  if (now >= SHOW.nextFire) { if (modeTo === 'tree') fireworks(); SHOW.nextFire = now + rand(12, 20); }
  for (let i = SHOW.meteors.length - 1; i >= 0; i--) {
    const m = SHOW.meteors[i];
    if (m.born < 0) m.born = now;
    const age = now - m.born, pos = m.pts.geometry.attributes.position, al = m.pts.geometry.attributes.aA;
    const fade = m.isIntro ? 1 : Math.min(1, age / 0.15) * Math.max(0, 1 - (age - m.dur) / 0.4);
    for (let j = 0; j < TRAIL; j++) {
      const tj = Math.min(1, Math.max(0, (age - j * 0.011) / m.dur));
      const ease = m.isIntro ? 1 - Math.pow(1 - tj, 1.6) : tj;
      bez(m, ease, _a); pos.setXYZ(j, _a.x, _a.y, _a.z);
      al.setX(j, (age - j * 0.011) < 0 ? 0 : (m.isIntro && age > m.dur ? Math.max(0, 1 - (age - m.dur) / 0.25) : fade));
    }
    pos.needsUpdate = true; al.needsUpdate = true;
    if (age > m.dur + 0.6) { scene.remove(m.pts); m.pts.geometry.dispose(); SHOW.meteors.splice(i, 1); }
  }
}

// ---------- post ----------
const composer = new EffectComposer(renderer);
composer.setPixelRatio(PR);
composer.setSize(innerWidth, innerHeight);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.42, 0.9);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------- interaction ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let downX = 0, downY = 0, downT = 0;
renderer.domElement.addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY; downT = performance.now(); });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (Math.hypot(e.clientX - downX, e.clientY - downY) > 8 || performance.now() - downT > 500) return;
  const hit = pickAt(e.clientX, e.clientY);
  if (hit && hit.star) { fireworks(); chime(); } else if (hit) { hop(hit.frog); ding(); }
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  const pk = pickAt(e.clientX, e.clientY); PTR.hover = pk && pk.frog != null ? pk.frog : -1;
  renderer.domElement.style.cursor = pk ? 'pointer' : 'grab';
});

const W = { tree: [1, 0, 0], heart: [0, 1, 0], explode: [0, 0, 1], custA: [0, 0, 0], custB: [0, 0, 0] };
const X = { tree: [0, 0], heart: [0, 0], explode: [0, 0], custA: [1, 0], custB: [0, 1] };
const LABELS = { tree: '圣诞树 · Tree', heart: '爆炸心形 · Heart', explode: '星河散开 · Burst' };
const labelEl = document.getElementById('modeLabel');
let labelTimer = 0;
function setMode(m, label) {
  if (m === modeTo) return;
  const now = nowSec();
  modeFrom = modeTo; modeTo = m; morphStart = now;
  uW0.value.fromArray(W[modeFrom]); uW1.value.fromArray(W[modeTo]); uX0.value.fromArray(X[modeFrom]); uX1.value.fromArray(X[modeTo]); uMorph.value = 0;
  document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  labelEl.textContent = label || LABELS[m]; labelEl.classList.add('show');
  clearTimeout(labelTimer); labelTimer = setTimeout(() => labelEl.classList.remove('show'), 2200);
}
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
  setMode(b.dataset.mode);
  // resume the auto cycle later, continuing from the shape after the one picked
  SHOW.shapeIdx = CYCLE.findIndex(([m]) => m === b.dataset.mode) + 1;
  SHOW.nextShape = nowSec() + MANUAL_PAUSE;
}));
document.querySelectorAll('[data-theme]').forEach((b) => b.addEventListener('click', () => {
  themeTarget.copy(THEMES[b.dataset.theme]);
  document.querySelectorAll('[data-theme]').forEach((x) => x.classList.toggle('on', x === b));
}));
const rotBtn = document.getElementById('rotBtn');
rotBtn.addEventListener('click', () => { controls.autoRotate = !controls.autoRotate; rotBtn.classList.toggle('on', controls.autoRotate); });
// sound: song starts on the first tap; music button toggles it
const musicBtn = document.getElementById('musicBtn');
initAudio('#musicBtn');
musicBtn.addEventListener('click', () => { const on = !audioState().playing; setMusic(on); musicBtn.classList.toggle('on', on); });
document.addEventListener('click', (e) => { const btn = e.target.closest && e.target.closest('button'); if (btn && btn !== musicBtn) tap(); });
// ---------- interactive: custom shapes (text / drawing), push, hop ----------
const allItems = () => { const a = frogs.map((f) => f.userData); instGroups.forEach((g) => a.push(...g.items)); return a; };
allItems().forEach((it) => { it.custA = it.tree.slice(); it.custB = it.tree.slice(); it.s_custA = it.s_tree; it.s_custB = it.s_tree; it.dim_custA = 0; it.dim_custB = 0; });
frogs.forEach((f) => { Object.assign(f.userData, { ox: 0, oy: 0, oz: 0, vx: 0, vy: 0, vz: 0, hopT: -1, bright: 1 }); });
const CUSTOM_LABEL_STEP = CYCLE.findIndex(([m]) => m.startsWith('text:'));
const _plane = new THREE.Plane(), _n = new THREE.Vector3(), _hit = new THREE.Vector3(), _w = new THREE.Vector3();
function camFrame() {
  const tx = controls.target.x, tz = controls.target.z;
  const yaw = Math.atan2(camera.position.x - tx, camera.position.z - tz);
  const d = camera.position.distanceTo(controls.target);
  const halfH = d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), halfW = halfH * camera.aspect;
  return { yaw, d, halfH, halfW, upp: (2 * halfH) / innerHeight };
}
// screen px -> local coords of `world` once it faces the camera (yaw), on the vertical plane through the target
function screenToLocal(x, y, fr, out) {
  ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  _n.set(Math.sin(fr.yaw), 0, Math.cos(fr.yaw));
  _plane.setFromNormalAndCoplanarPoint(_n, controls.target);
  if (!ray.ray.intersectPlane(_plane, _hit)) _hit.copy(controls.target);
  const c = Math.cos(-fr.yaw), s = Math.sin(-fr.yaw);
  out[0] = _hit.x * c + _hit.z * s; out[1] = _hit.y; out[2] = -_hit.x * s + _hit.z * c;
  return out;
}
// frogs' current position in the camera-facing frame (x along camera right, y up)
function frogScreenFrame(fr) {
  const rx = Math.cos(fr.yaw), rz = -Math.sin(fr.yaw);
  world.updateMatrixWorld();
  return frogs.map((f) => { _w.copy(f.position).applyMatrix4(world.matrixWorld); return [(_w.x - controls.target.x) * rx + (_w.z - controls.target.z) * rz, _w.y]; });
}
// greedy nearest assignment: targets [[x,y,z]...] (<= frogs) -> frog index list
function assignFrogs(targets, fr) {
  const cur = frogScreenFrame(fr), used = new Uint8Array(frogs.length), res = [];
  const order = targets.map((_, i) => i).sort((a, b) => targets[a][0] - targets[b][0]);
  for (const ti of order) {
    const t = targets[ti]; let best = -1, bd = 1e9;
    for (let i = 0; i < frogs.length; i++) { if (used[i]) continue; const dx = cur[i][0] - t[0], dy = cur[i][1] - t[1], dd = dx * dx + dy * dy; if (dd < bd) { bd = dd; best = i; } }
    used[best] = 1; res[ti] = best;
  }
  const rest = []; for (let i = 0; i < frogs.length; i++) if (!used[i]) rest.push(i);
  return { res, rest };
}
const nextSlot = () => (modeTo === 'custA' ? 'custB' : 'custA');
function writeParticles(slot, fn) {
  const a = pGeo.attributes[slot === 'custA' ? 'aCA' : 'aCB'], o = [0, 0, 0];
  for (let i = 0; i < PN; i++) { fn(i, o); a.setXYZ(i, o[0], o[1], o[2]); }
  a.needsUpdate = true;
}
function finishCustom(slot, label, manual) {
  setMode(slot, label);
  if (manual) { SHOW.shapeIdx = CUSTOM_LABEL_STEP + 1; SHOW.nextShape = nowSec() + USER_HOLD; }
}
function ringAround(cx, cy, rx, ry, slot, out) { const a = Math.random() * 6.283, k = rand(1.0, 1.35); out[0] = cx + Math.cos(a) * rx * k; out[1] = cy + Math.sin(a) * ry * k; out[2] = rand(-1.6, 0.2); return out; }

// --- glyph layer: dense glowing particles that carry text / drawn lines (only visible in custom modes) ---
const GN = 6000, uGlyph = { value: 0 }, uGlyphA = { value: 0 };
const glyphGeo = new THREE.BufferGeometry();
{
  const off = new Float32Array(GN * 3), seed = new Float32Array(GN);
  for (let i = 0; i < GN; i++) { const u = rand(-1, 1), th = Math.random() * 6.283, s = Math.sqrt(1 - u * u), r = rand(2, 7); off.set([Math.cos(th) * s * r, u * r, Math.sin(th) * s * r], i * 3); seed[i] = Math.random() * 100; }
  glyphGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GN * 3), 3));
  glyphGeo.setAttribute('aOff', new THREE.BufferAttribute(off, 3));
  glyphGeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  glyphGeo.setDrawRange(0, 0);
  const gp = new THREE.Points(glyphGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime, uPR: { value: PR }, uGlyph, uGlyphA, uColor: uTheme, uSize: { value: 1 } },
    vertexShader: `attribute vec3 aOff; attribute float aSeed; uniform float uTime; uniform float uPR; uniform float uGlyph; uniform float uGlyphA; uniform float uSize; varying float vA; varying float vW;
      void main(){ float m = clamp(uGlyph*1.6 - fract(aSeed)*0.6, 0.0, 1.0); m = m*m*(3.0-2.0*m);
        vec3 p = position + aOff*(1.0-m) + vec3(0.0, 0.0, 0.03*sin(uTime*2.0+aSeed));
        vec4 mv = modelViewMatrix*vec4(p,1.0);
        vA = uGlyphA * (0.35 + 0.65*m) * (0.8 + 0.2*sin(uTime*4.0+aSeed*7.0)); vW = fract(aSeed*3.7);
        gl_PointSize = uSize*uPR*(2.2 + 1.2*fract(aSeed*5.3))*(26.0/-mv.z);
        gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; varying float vA; varying float vW; void main(){ float d = length(gl_PointCoord-0.5);
      float a = smoothstep(0.5,0.05,d); vec3 c = mix(vec3(1.0,0.97,0.9), uColor, 0.35+vW*0.35); gl_FragColor = vec4(c*a*vA*1.15, 1.0);} `,
  }));
  gp.frustumCulled = false; world.add(gp);
  glyphGeo.userData.mat = gp.material;
}
function writeGlyph(fn, sizeK) {
  const a = glyphGeo.attributes.position, o = [0, 0, 0];
  for (let i = 0; i < GN; i++) { fn(i, o); a.setXYZ(i, o[0], o[1], o[2]); }
  a.needsUpdate = true; glyphGeo.setDrawRange(0, GN); uGlyph.value = 0; glyphGeo.userData.mat.uniforms.uSize.value = sizeK;
}
function updateGlyph(now, dt) {
  const on = modeTo === 'custA' || modeTo === 'custB';
  if (on) { uGlyph.value = Math.min(1, Math.max(0, (now - morphStart - 0.35) / 1.5)); uGlyphA.value = Math.min(1, uGlyphA.value + dt * 2); }
  else { uGlyphA.value = Math.max(0, uGlyphA.value - dt * 2.5); if (uGlyphA.value <= 0) glyphGeo.setDrawRange(0, 0); }
}

// --- text ---
const MASK = document.createElement('canvas'); const mctx = MASK.getContext('2d', { willReadFrequently: true });
const TEXT_MAX = 8;
function clampText(str) { return Array.from(String(str).replace(/\s+/g, ' ').trim()).slice(0, TEXT_MAX).join(''); }
function rasterText(str) {
  const fs = 160, font = `900 ${fs}px "PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC","Helvetica Neue",Arial,sans-serif`;
  mctx.font = font;
  const ch = Array.from(str), lines = innerWidth < innerHeight && ch.length > 5 ? [ch.slice(0, Math.ceil(ch.length / 2)).join(''), ch.slice(Math.ceil(ch.length / 2)).join('')] : [str];
  const w = Math.ceil(Math.max(...lines.map((l) => mctx.measureText(l).width))) + 24, lh = fs * 1.15, h = Math.ceil(lh * lines.length + fs * 0.15);
  MASK.width = w; MASK.height = h;
  mctx.font = font; mctx.fillStyle = '#fff'; mctx.textBaseline = 'middle'; mctx.textAlign = 'center';
  lines.forEach((l, i) => mctx.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * lh));
  const data = mctx.getImageData(0, 0, w, h).data;
  const sample = (step) => { const out = []; for (let y = step / 2; y < h; y += step) for (let x = step / 2; x < w; x += step) if (data[((y | 0) * w + (x | 0)) * 4 + 3] > 128) out.push([x, y]); return out; };
  const K = FROG_N - 14;
  let lo = 2, hi = 90;
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (sample(mid).length > K) lo = mid; else hi = mid; }
  const dense = sample(2.5);
  let fine = sample(1.4); for (let i = fine.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; const t = fine[i]; fine[i] = fine[j]; fine[j] = t; }
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  dense.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
  return { pts: sample(hi), dense, fine, step: hi, x0, x1, y0, y1 };
}
function spellText(str, manual = true) {
  str = clampText(str); if (!str) return false;
  const R = rasterText(str); if (!R.dense.length) return false;
  const fr = camFrame(), slot = nextSlot();
  const bw = Math.max(1, R.x1 - R.x0), bh = Math.max(1, R.y1 - R.y0);
  const maxW = 2 * fr.halfW * 0.8, maxH = 2 * fr.halfH * (innerWidth > innerHeight ? 0.34 : 0.42);
  const k = Math.min(maxW / bw, maxH / bh);
  const cxp = (R.x0 + R.x1) / 2, cyp = (R.y0 + R.y1) / 2, cy = controls.target.y + fr.halfH * (innerWidth > innerHeight ? 0.2 : 0.1);
  const toL = (x, y) => [(x - cxp) * k, cy - (y - cyp) * k, 0];
  const targets = R.pts.map(([x, y]) => toL(x, y));
  const spacing = R.step * k, fs = Math.min(0.7, Math.max(0.18, spacing * 0.72));
  const rx = (bw * k) / 2 * 1.25 + 1.5, ry = (bh * k) / 2 * 1.5 + 1.5, o = [0, 0, 0];
  const { res, rest } = assignFrogs(targets, fr);
  res.forEach((fi, ti) => { const u = frogs[fi].userData; const t = targets[ti]; u[slot] = [t[0] + rand(-0.04, 0.04), t[1] + rand(-0.04, 0.04), rand(-0.05, 0.05)]; u['s_' + slot] = fs * rand(0.95, 1.08); u['dim_' + slot] = 0; });
  rest.forEach((fi) => { const u = frogs[fi].userData; u[slot] = ringAround(0, cy, rx, ry, slot, [0, 0, 0]); u[slot][2] = rand(-5, -3); u['s_' + slot] = fs * rand(0.6, 0.75); u['dim_' + slot] = 1; });
  instGroups.forEach((g) => g.items.forEach((it) => { it[slot] = ringAround(0, cy, rx * 1.1, ry * 1.1, slot, [0, 0, 0]); it[slot][2] -= 2.5; it['s_' + slot] = it.s_tree * 0.55; }));
  const D = R.dense;
  writeParticles(slot, (i, out) => {
    if (i % 12 !== 0) { const p = D[(Math.random() * D.length) | 0]; const l = toL(p[0] + rand(-1, 1), p[1] + rand(-1, 1)); out[0] = l[0]; out[1] = l[1]; out[2] = rand(0.3, 0.6); }
    else { ringAround(0, cy, rx, ry, slot, out); out[2] -= 2.5; }
  });
  const DF = R.fine;
  writeGlyph((i, out) => { const p = DF[i % DF.length]; const l = toL(p[0] + rand(-0.7, 0.7), p[1] + rand(-0.7, 0.7)); out[0] = l[0]; out[1] = l[1]; out[2] = 0.6 + rand(-0.06, 0.06); }, Math.min(1.5, Math.max(0.8, k * 7)));
  finishCustom(slot, '拼字 · ' + str, manual);
  return true;
}

// --- drawing ---
function drawPath(arr, manual = true) {
  const P = (arr || []).map((p) => (Array.isArray(p) ? p : [p.x, p.y]));
  if (P.length < 2) return false;
  const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const Lpx = cum[cum.length - 1]; if (Lpx < 20) return false;
  const fr = camFrame(), slot = nextSlot(), M = 240, L = [];
  for (let j = 0, i = 0; j < M; j++) { const t = (j / (M - 1)) * Lpx; while (i < P.length - 2 && cum[i + 1] < t) i++; const seg = cum[i + 1] - cum[i] || 1, a = (t - cum[i]) / seg; L.push(screenToLocal(P[i][0] + (P[i + 1][0] - P[i][0]) * a, P[i][1] + (P[i + 1][1] - P[i][1]) * a, fr, [0, 0, 0])); }
  const at = (u) => { const f = Math.min(M - 1.001, Math.max(0, u * (M - 1))), i = f | 0, a = f - i; return [L[i][0] + (L[i + 1][0] - L[i][0]) * a, L[i][1] + (L[i + 1][1] - L[i][1]) * a, L[i][2] + (L[i + 1][2] - L[i][2]) * a, L[i + 1][0] - L[i][0], L[i + 1][1] - L[i][1]]; };
  let Lw = 0; for (let i = 1; i < M; i++) Lw += Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]);
  const fpx = Math.min(34, Math.max(20, Math.min(innerWidth, innerHeight) * 0.042)), fs = (fpx * fr.upp) / 1.25;
  const nCenter = Math.max(2, Math.min(FROG_N, Math.floor(Lw / (fs * 0.8))));
  const targets = [];
  for (let i = 0; i < FROG_N; i++) {
    if (i < nCenter) { const p = at((i + 0.5) / nCenter); targets.push([p[0], p[1], p[2]]); continue; }
    const p = at(Math.random()), len = Math.hypot(p[3], p[4]) || 1, side = Math.random() < 0.5 ? -1 : 1, off = side * fs * rand(0.55, 1.05);
    targets.push([p[0] - (p[4] / len) * off, p[1] + (p[3] / len) * off, p[2] + rand(-0.5, -0.15)]);
  }
  const { res } = assignFrogs(targets, fr);
  res.forEach((fi, ti) => { const u = frogs[fi].userData; u[slot] = targets[ti]; u['s_' + slot] = fs * (ti < nCenter ? rand(0.95, 1.08) : rand(0.75, 0.9)); u['dim_' + slot] = ti < nCenter ? 0 : 0.5; });
  instGroups.forEach((g) => g.items.forEach((it) => { const p = at(Math.random()), a = Math.random() * 6.283, r = fs * rand(2.2, 4); it[slot] = [p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r, p[2] + rand(-3, -1.5)]; it['s_' + slot] = it.s_tree * 0.55; }));
  writeGlyph((i, out) => { const p = at((i + Math.random()) / GN), j = fs * 0.12; out[0] = p[0] + rand(-j, j); out[1] = p[1] + rand(-j, j); out[2] = p[2] + 0.6; }, 1.2);
  writeParticles(slot, (i, out) => { const p = at(Math.random()), j = i % 6 === 0 ? fs * 2.2 : fs * 0.45; out[0] = p[0] + rand(-j, j); out[1] = p[1] + rand(-j, j); out[2] = p[2] + rand(-0.2, 0.2); });
  finishCustom(slot, '画画 · 一笔成形', manual);
  return true;
}

// --- mini sparkle bursts (fireworks style, small) ---
const miniBursts = [];
{
  const N = 90, vel = new Float32Array(N * 3), life = new Float32Array(N), seed = new Float32Array(N), col = new Float32Array(N * 3);
  const palette = [[1, 0.72, 0.22], [1, 0.85, 0.45], [1, 0.6, 0.15], [1, 0.92, 0.7]];
  for (let i = 0; i < N; i++) {
    const u = rand(-1, 1), th = Math.random() * 6.283, s = Math.sqrt(1 - u * u), sp = rand(1.2, 3.4);
    vel.set([Math.cos(th) * s * sp, u * sp + 1.2, Math.sin(th) * s * sp], i * 3);
    life[i] = rand(0.5, 1.0); seed[i] = Math.random() * 100; col.set(palette[i % 4], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  g.setAttribute('aVel', new THREE.BufferAttribute(vel, 3));
  g.setAttribute('aLife', new THREE.BufferAttribute(life, 1));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  for (let b = 0; b < 4; b++) {
    const uB = { value: 99 };
    const p = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uBurst: uB, uPR: { value: PR }, uTime, uColor: uTheme },
      vertexShader: `attribute vec3 aVel; attribute float aLife; attribute float aSeed; attribute vec3 aCol; uniform float uBurst; uniform float uPR; uniform float uTime; uniform vec3 uColor; varying float vA; varying vec3 vC;
        void main(){ float t = uBurst; float k = 1.0 - exp(-t*3.0); vec3 p = aVel*k/3.0 + vec3(0.0,-1.4*t*t,0.0);
          float lf = clamp(t/aLife,0.0,1.0); vA = (1.0-lf)*(1.0-lf) * (0.6+0.4*sin(uTime*25.0+aSeed*10.0)); vC = mix(aCol, uColor, 0.35);
          vec4 mv = modelViewMatrix*vec4(p,1.0); gl_PointSize = uPR*(4.0+4.0*(1.0-lf))*(26.0/-mv.z)*(t<aLife?1.0:0.0); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `varying float vA; varying vec3 vC; void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.0,d); gl_FragColor = vec4(vC*a*vA*3.0,1.0);} `,
    }));
    p.frustumCulled = false; p.visible = false; scene.add(p);
    miniBursts.push({ p, uB });
  }
}
let miniIdx = 0;
function sparkleAt(v) { const b = miniBursts[miniIdx++ % miniBursts.length]; b.p.position.copy(v); b.uB.value = 0; b.p.visible = true; }
const HOP_DUR = 0.72;
function hop(i) {
  const f = frogs[i]; if (!f) return false;
  f.userData.hopT = nowSec();
  world.updateMatrixWorld(); sparkleAt(_w.copy(f.position).applyMatrix4(world.matrixWorld));
  return true;
}

// --- pointer push ---
const PTR = { x: 0, y: 0, on: false, down: false, until: 0, clickT: -1e9, hover: -1 };
function pushAt(x, y, ms = 1500) { if (x == null) { PTR.on = false; return; } PTR.x = x; PTR.y = y; PTR.on = true; PTR.until = performance.now() + ms; }
const cvs = renderer.domElement;
cvs.addEventListener('pointermove', (e) => { PTR.x = e.clientX; PTR.y = e.clientY; PTR.on = true; PTR.until = Infinity; });
cvs.addEventListener('pointerdown', (e) => { PTR.down = true; PTR.x = e.clientX; PTR.y = e.clientY; if (e.pointerType !== 'mouse') { PTR.on = true; PTR.until = Infinity; } });
const ptrUp = (e) => { PTR.down = false; PTR.clickT = performance.now(); if (e.pointerType !== 'mouse') PTR.on = false; };
cvs.addEventListener('pointerup', ptrUp); cvs.addEventListener('pointercancel', ptrUp);
cvs.addEventListener('pointerleave', () => { PTR.hover = -1; PTR.on = false; PTR.down = false; });
const _pv = new THREE.Vector3();
function updateFrogs(now, dt) {
  camBasis(); world.updateMatrixWorld();
  const active = PTR.on && performance.now() < PTR.until;
  const Rpx = 90 * Math.min(1.3, Math.max(0.75, Math.min(innerWidth, innerHeight) / 800));
  const gain = PTR.down || performance.now() - PTR.clickT < 800 ? 0.3 : 1, th = world.rotation.y, cs = Math.cos(-th), sn = Math.sin(-th);
  const upp0 = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / innerHeight;
  const custom = modeTo === 'custA' || modeTo === 'custB', damp = Math.exp(-11 * dt);
  for (let i = 0; i < frogs.length; i++) {
    const f = frogs[i]; const ud = f.userData;
    let s = itemPos(ud, now, f.position);
    let tx = 0, ty = 0, tz = 0;
    if (active && ud.hopT < 0 && i !== PTR.hover) {
      _pv.copy(f.position).applyMatrix4(world.matrixWorld);
      const depth = _pv.distanceTo(camera.position);
      _pv.project(camera);
      const sx = (_pv.x + 1) * 0.5 * innerWidth, sy = (1 - _pv.y) * 0.5 * innerHeight;
      const dx = sx - PTR.x, dy = sy - PTR.y, d = Math.hypot(dx, dy);
      if (d < Rpx && _pv.z < 1) {
        const k = (Rpx - d) * 1.1 * gain * upp0 * depth / (d + 0.001);
        const wx = (_r.x * dx - _u.x * dy) * k, wy = (_r.y * dx - _u.y * dy) * k, wz = (_r.z * dx - _u.z * dy) * k;
        tx = wx * cs + wz * sn; ty = wy; tz = -wx * sn + wz * cs;
      }
    }
    ud.vx = (ud.vx + (tx - ud.ox) * 140 * dt) * damp; ud.vy = (ud.vy + (ty - ud.oy) * 140 * dt) * damp; ud.vz = (ud.vz + (tz - ud.oz) * 140 * dt) * damp;
    ud.ox += ud.vx * dt; ud.oy += ud.vy * dt; ud.oz += ud.vz * dt;
    f.position.x += ud.ox; f.position.y += ud.oy; f.position.z += ud.oz;
    let sx = 1, sy = 1;
    if (ud.hopT >= 0) {
      const a = (now - ud.hopT) / HOP_DUR;
      if (a >= 1) ud.hopT = -1;
      else if (a < 0.16) { const q = Math.sin(Math.PI * a / 0.16); sy = 1 - 0.32 * q; sx = 1 + 0.26 * q; }
      else if (a < 0.84) { const q = (a - 0.16) / 0.68, h = Math.sin(Math.PI * q); f.position.y += h * (0.5 + s * 1.3); sy = 1.24 - 0.24 * h; sx = 0.84 + 0.16 * h; s *= 1 + 0.12 * h; }
      else { const q = Math.sin(Math.PI * (a - 0.84) / 0.16); sy = 1 - 0.22 * q; sx = 1 + 0.18 * q; }
    }
    f.scale.set(s * ud.aspect * 1.25 * sx, s * 1.25 * sy, 1);
    const bt = custom ? 1 - 0.5 * (ud['dim_' + modeTo] || 0) : 1;
    if (Math.abs(ud.bright - bt) > 0.002) { ud.bright += (bt - ud.bright) * Math.min(1, dt * 3); f.material.color.setRGB(ud.bright, 0.93 * ud.bright, 0.85 * ud.bright); }
  }
  updateGlyph(now, dt);
  for (let b = 0; b < miniBursts.length; b++) { const m = miniBursts[b]; if (m.p.visible) { m.uB.value += dt; if (m.uB.value > 1.2) m.p.visible = false; } }
}
// click: star -> fireworks, frog -> hop (nearest wins)
const _sp = new THREE.Vector3();
function pickAt(x, y) {
  ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const fh = ray.intersectObjects(frogs, false);
  const starD = ray.intersectObject(starHit, false).length ? camera.position.distanceTo(starRoot.getWorldPosition(_sp)) : Infinity;
  if (fh.length && fh[0].distance < starD) return { frog: frogs.indexOf(fh[0].object) };
  if (starD < Infinity) return { star: true };
  return null;
}

// --- UI: spell panel + draw mode ---
const $ = (id) => document.getElementById(id);
const spellPanel = $('spellPanel'), spellInput = $('spellInput'), drawCv = $('drawCv'), drawUi = $('drawUi');
function toggleSpell(open) {
  const o = open ?? !spellPanel.classList.contains('show');
  if (o) exitDraw();
  spellPanel.classList.toggle('show', o); $('spellBtn').classList.toggle('on', o);
  if (o) setTimeout(() => spellInput.focus(), 30); else spellInput.blur();
}
function submitSpell() { const v = clampText(spellInput.value); if (!v) { spellInput.focus(); return; } spellInput.value = v; toggleSpell(false); spellText(v, true); }
$('spellBtn').addEventListener('click', () => toggleSpell());
$('spellGo').addEventListener('click', submitSpell);
const spellCount = $('spellCount');
function limitSpell() {
  const chars = Array.from(spellInput.value);
  if (!spellInput.dataset.ime && chars.length > TEXT_MAX) { spellInput.value = chars.slice(0, TEXT_MAX).join(''); }
  const n = Math.min(Array.from(spellInput.value).length, TEXT_MAX);
  spellCount.textContent = n + '/' + TEXT_MAX; spellCount.classList.toggle('full', n >= TEXT_MAX);
}
spellInput.addEventListener('input', limitSpell);
spellInput.addEventListener('compositionstart', () => { spellInput.dataset.ime = '1'; });
spellInput.addEventListener('compositionend', () => { delete spellInput.dataset.ime; limitSpell(); });
limitSpell();
spellInput.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submitSpell(); } else if (e.key === 'Escape') toggleSpell(false); });

const dctx = drawCv.getContext('2d');
let drawing = false, stroke = [], drawOn = false;
function sizeDraw() { drawCv.width = innerWidth * PR; drawCv.height = innerHeight * PR; drawCv.style.width = innerWidth + 'px'; drawCv.style.height = innerHeight + 'px'; }
function enterDraw() {
  toggleSpell(false); drawOn = true; controls.enabled = false; sizeDraw(); dctx.clearRect(0, 0, drawCv.width, drawCv.height);
  drawCv.classList.add('show'); drawCv.classList.remove('fade'); drawUi.classList.add('show'); $('drawBtn').classList.add('on');
}
function exitDraw() {
  if (!drawOn) return; drawOn = false; drawing = false; controls.enabled = true;
  drawUi.classList.remove('show'); $('drawBtn').classList.remove('on'); drawCv.classList.add('fade');
  setTimeout(() => { if (!drawOn) { drawCv.classList.remove('show', 'fade'); dctx.clearRect(0, 0, drawCv.width, drawCv.height); } }, 900);
}
function paintStroke() {
  dctx.setTransform(PR, 0, 0, PR, 0, 0); dctx.clearRect(0, 0, innerWidth, innerHeight);
  if (stroke.length < 2) return;
  dctx.lineCap = 'round'; dctx.lineJoin = 'round';
  const c = '#' + themeColor.getHexString();
  [[14, c, 0.25, 24], [6, c, 0.8, 14], [2.2, '#fff8e8', 1, 0]].forEach(([w, col, a, blur]) => {
    dctx.globalAlpha = a; dctx.strokeStyle = col; dctx.lineWidth = w; dctx.shadowColor = c; dctx.shadowBlur = blur;
    dctx.beginPath(); dctx.moveTo(stroke[0][0], stroke[0][1]); for (let i = 1; i < stroke.length; i++) dctx.lineTo(stroke[i][0], stroke[i][1]); dctx.stroke();
  });
  dctx.globalAlpha = 1; dctx.shadowBlur = 0;
}
$('drawBtn').addEventListener('click', () => (drawOn ? exitDraw() : enterDraw()));
$('drawClose').addEventListener('click', exitDraw);
drawCv.addEventListener('pointerdown', (e) => { if (!drawOn) return; drawing = true; stroke = [[e.clientX, e.clientY]]; drawCv.setPointerCapture?.(e.pointerId); paintStroke(); });
drawCv.addEventListener('pointermove', (e) => {
  if (!drawing) return; const l = stroke[stroke.length - 1];
  if (Math.hypot(e.clientX - l[0], e.clientY - l[1]) > 2) { stroke.push([e.clientX, e.clientY]); paintStroke(); }
});
const endStroke = () => {
  if (!drawing) return; drawing = false;
  if (drawPath(stroke, true)) exitDraw(); else { stroke = []; paintStroke(); }
};
drawCv.addEventListener('pointerup', endStroke); drawCv.addEventListener('pointercancel', endStroke);
addEventListener('keydown', (e) => { if (e.key === 'Escape') { exitDraw(); toggleSpell(false); } });
addEventListener('resize', () => { if (drawOn) { sizeDraw(); paintStroke(); } });

window.__tree = { audio: audioState, setMode, fireworks, controls, camera, starRoot, show: () => SHOW, mode: () => modeTo, spellText, drawPath, hop, pushAt, pickAt, frogs, frogScreen: (i) => { world.updateMatrixWorld(); _w.copy(frogs[i].position).applyMatrix4(world.matrixWorld).project(camera); return [(_w.x + 1) * 0.5 * innerWidth, (1 - _w.y) * 0.5 * innerHeight]; } };

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); bloom.resolution.set(innerWidth, innerHeight);
  placeCamera(false);
});

// ---------- loop ----------
const tmp = new THREE.Vector3();
const starColor = new THREE.Color();
let last = 0;
function frame() {
  const now = nowSec();
  const dt = Math.min(0.05, now - last); last = now;
  uTime.value = now;
  themeColor.lerp(themeTarget, 1 - Math.pow(0.02, dt));
  uMorph.value = Math.min(1, (now - morphStart) / (MORPH_DUR + 0.65));
  if (uMorph.value >= 1) { modeFrom = modeTo; uW0.value.copy(uW1.value); uX0.value.copy(uX1.value); }

  updateFrogs(now, dt);
  for (let i = 0; i < hooks.length; i++) {
    const h = hooks[i], f = h.userData.ref, hh = f.scale.y;
    h.position.copy(f.position); h.position.y += hh * 0.5 + hh * 0.06; h.scale.set(hh * 0.1, hh * 0.15, 1);
  }
  for (const grp of instGroups) {
    const { mesh, items } = grp;
    for (let i = 0; i < items.length; i++) {
      const it = items[i]; const s = itemPos(it, now, tmp);
      dummy.position.copy(tmp); dummy.rotation.set(0.2, now * it.spin + it.phase, 0.1); dummy.scale.setScalar(s);
      dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  const inTree = (modeTo === 'tree' ? 1 : 0);
  ribbonMat.opacity += ((inTree ? 0.6 : 0) - ribbonMat.opacity) * Math.min(1, dt * (inTree ? 1.2 : 5));
  trunk.scale.y += ((inTree ? 1 : 0.001) - trunk.scale.y) * Math.min(1, dt * 4);
  trunk.position.y = 5.5 * trunk.scale.y;
  trunk.visible = trunk.scale.y > 0.01;

  if (modeTo === 'heart' || modeTo === 'custA' || modeTo === 'custB') {
    const yaw = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
    let dy = yaw - world.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    world.rotation.y += dy * Math.min(1, dt * 5);
  }
  starBill.quaternion.copy(camera.quaternion);
  ring1.rotation.z = now * 0.3;
  ring2.rotation.z = -now * 0.5 + 0.6;
  const burstGlow = Math.max(0, 1 - uBurst.value / 0.6);
  starRoot.scale.setScalar(1 + Math.sin(now * 2) * 0.04 + burstGlow * 0.35);
  const lit = introLit(now);
  starColor.setRGB(1, 0.94, 0.78).lerp(themeColor, 0.25).multiplyScalar((2.3 + burstGlow * 3) * (0.18 + 0.82 * lit));
  starMat.color.copy(starColor);
  halo.material.color.setRGB(1, 0.92, 0.75).lerp(themeColor, 0.35);
  halo.material.opacity = (0.5 + Math.sin(now * 1.7) * 0.08 + burstGlow * 0.3) * lit + litFlash(now) * 0.6;
  halo.scale.setScalar(4.2 * (1 + litFlash(now) * 0.8));
  updateShow(now, dt);
  ringLineMat.color.setRGB(1, 1, 1).lerp(themeColor, 0.35).multiplyScalar(1.1 * (0.25 + 0.75 * lit));
  starLight.color.copy(themeColor).lerp(starColor.setRGB(1, 0.9, 0.7), 0.5);
  if (uBurst.value < 50) uBurst.value += dt;

  controls.update(dt);
  composer.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
document.getElementById('loading')?.remove();
