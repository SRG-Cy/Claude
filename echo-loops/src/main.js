import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { LEVELS } from './levels.js';
import { INTRO, STORY, ENDING } from './story.js';
import * as TX from './textures.js';
import { Sfx } from './audio.js';
import { EXPOSURE, ExposureShader, MotionBlurPass, Particles, applySSS, lumensToCandela, nits, rectNits, spotCandela } from './fx.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const QUALITY = params.get('q') || 'auto';      // low | auto | high
const LOW = QUALITY === 'low', HIGH = QUALITY === 'high';
const T0 = performance.now();
const mark = (label) => { if (params.has('perf')) console.log('[perf]', label, Math.round(performance.now() - T0), 'ms'); };
const paint = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));   // let the browser draw between heavy steps
const setLoad = (t) => { $('btnStart').textContent = t; };
let startLabel = 'ENTER STATION';
const TICK = 60;                 // echo sample rate
const EYE = 1.65, RADIUS = 0.32;
const WALK = 3.7, RUN = 6.2;
const HALL = { x0: -6, x1: 6, edge: 3.4, h: 3.6 };
const GHOST_COLORS = [0x19d3c5, 0xff4fd8, 0xffb020, 0x9dff4a, 0x8f7bff, 0xff6a5a];
const MAX_ECHOES = 6;

/** a colour whose on-screen brightness (after camera exposure) is `display` */
const hdr = (hex, display) => new THREE.Color(hex).multiplyScalar(nits(display));

// ───────────────────────────── renderer ─────────────────────────────
const canvas = $('view');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) {
  $('nogl').style.display = 'flex'; throw e;
}
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;                 // exposure is applied by our own pass (EV100), before bloom
let pixelRatio = Math.min(window.devicePixelRatio || 1, LOW ? 1 : HIGH ? 1.75 : 1.25);
renderer.setPixelRatio(pixelRatio);
RectAreaLightUniformsLib.init();

const scene = new THREE.Scene();
scene.background = hdr(0x0a1110, 0.012);
scene.fog = new THREE.FogExp2(hdr(0x1a2e2a, 0.03), 0.034);
const pmrem = new THREE.PMREMGenerator(renderer);
const probeRT = new THREE.WebGLCubeRenderTarget(LOW ? 64 : 256, { type: THREE.HalfFloatType });
const probeCam = new THREE.CubeCamera(0.1, 80, probeRT);
let envTarget = null;

const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 90);
camera.rotation.order = 'YXZ';
scene.add(camera);

// post chain: render(+depth) → motion blur → camera exposure → bloom → grain/vignette/glitch → tone map
const FinalShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, glitch: { value: 0 }, vig: { value: 0.4 }, grain: { value: 0.04 }, aberr: { value: 0.0012 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time, glitch, vig, grain, aberr; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + time) * 43758.5453); }
    void main(){
      vec2 uv = vUv, d = uv - 0.5;
      float band = floor(uv.y * 26.0 + time * 40.0);
      uv.x += (h(vec2(band, 1.0)) - 0.5) * 0.14 * glitch * step(0.55, h(vec2(band, 7.0)));
      float ab = aberr * (1.0 + dot(d,d) * 4.0) + glitch * 0.013;
      vec3 col = vec3(texture2D(tDiffuse, uv + vec2(ab,0.)).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - vec2(ab,0.)).b);
      col = mix(col, col * vec3(0.55,1.1,1.25) + 0.02, glitch * 0.75);
      col *= 1.0 - glitch * 0.22 * step(0.5, fract(uv.y * 190.0));
      col *= 1.0 - dot(d,d) * vig * 2.3;
      col += (h(vUv * vec2(1280.,720.)) - 0.5) * grain;
      gl_FragColor = vec4(col, 1.0);
    }`,
};
const composerRT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, samples: HIGH ? 4 : 0, depthTexture: new THREE.DepthTexture(512, 512) });
const composer = new EffectComposer(renderer, composerRT);
composer.addPass(new RenderPass(scene, camera));
const motionBlur = new MotionBlurPass(camera);
composer.addPass(motionBlur);
const exposurePass = new ShaderPass(ExposureShader);
composer.addPass(exposurePass);
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.3, 0.6, 1.0);
composer.addPass(bloom);
const finalPass = new ShaderPass(FinalShader);
composer.addPass(finalPass);
composer.addPass(new OutputPass());
let mbUser = !(LOW || params.get('blur') === '0');       // the player's motion-blur switch (key B)
renderer.shadowMap.autoUpdate = false;                    // the station is static: shadow maps are rendered once per level

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(w, h);
  bloom.resolution.set(w * pixelRatio * 0.5, h * pixelRatio * 0.5);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();
setLoad('GENERATING TEXTURES…'); await paint(); mark('renderer ready');

// ───────────────────────────── 3. PBR materials ─────────────────────────────
const tile = TX.makeTile();
const conc = TX.makeConcrete({ base: 124, seed: 3 });
const gravelTex = TX.makeGravel();
const mound = TX.makeMound();
const puddleAlpha = TX.makePuddleAlpha();
const tactile = TX.makeTactile();
const steel = TX.makeSteel();
const hazardTex = TX.makeHazard();
const glowTex = TX.makeGlow();
hazardTex.wrapS = hazardTex.wrapT = THREE.RepeatWrapping; hazardTex.repeat.set(24, 1);

const M = {
  // glazed ceramic: clearcoat over a rough grout network
  tile: new THREE.MeshPhysicalMaterial({ map: tile.map, normalMap: tile.normal, normalScale: new THREE.Vector2(1, 1), roughnessMap: tile.rough, roughness: 1, clearcoat: 0.55, clearcoatRoughness: 0.12 }),
  floor: new THREE.MeshStandardMaterial({ map: conc.map, normalMap: conc.normal, roughnessMap: conc.rough, roughness: 0.95 }),
  floorDisp: new THREE.MeshStandardMaterial({ map: conc.map, normalMap: conc.normal, roughnessMap: conc.rough, roughness: 0.95,
    displacementMap: conc.height, displacementScale: 0.035, displacementBias: -0.035 }),
  wall: new THREE.MeshStandardMaterial({ map: conc.map, normalMap: conc.normal, roughnessMap: conc.rough, color: 0x7b8884, roughness: 0.95 }),
  plaster: new THREE.MeshStandardMaterial({ map: conc.map, normalMap: conc.normal, color: 0xffffff, roughness: 0.92, alphaMap: puddleAlpha, alphaTest: 0.5,
    displacementMap: conc.height, displacementScale: 0.1, displacementBias: -0.015, side: THREE.DoubleSide }),
  ceil: new THREE.MeshStandardMaterial({ map: conc.map, normalMap: conc.normal, color: 0x6e7a77, roughness: 0.95 }),
  gravel: new THREE.MeshStandardMaterial({ map: gravelTex.map, normalMap: gravelTex.normal, roughness: 0.95, color: 0xffffff,
    displacementMap: gravelTex.height, displacementScale: 0.2, displacementBias: -0.1 }),
  gravelBase: new THREE.MeshStandardMaterial({ color: 0x1a1a18, roughness: 1 }),
  rubble: new THREE.MeshStandardMaterial({ map: conc.map, normalMap: mound.normal, color: 0xe6e4dc, roughness: 1,
    displacementMap: mound.height, displacementScale: 0.78, displacementBias: 0 }),
  stone: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }),
  tactile: new THREE.MeshStandardMaterial({ map: tactile.map, bumpMap: tactile.bump, bumpScale: 3, roughness: 0.55 }),
  // steel: ORM map, G = roughness, B = metalness; rust patches are rough and non-metallic
  steel: new THREE.MeshStandardMaterial({ map: steel.map, normalMap: steel.normal, roughnessMap: steel.orm, metalnessMap: steel.orm, roughness: 1, metalness: 1 }),
  rail: new THREE.MeshStandardMaterial({ color: 0x8a8378, roughness: 0.34, metalness: 1 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.85, metalness: 0.2 }),
  sleeper: new THREE.MeshStandardMaterial({ color: 0x2c2620, roughness: 1 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x8a5d38, roughness: 0.7 }),
  hazard: new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.6 }),
  line: new THREE.MeshStandardMaterial({ color: 0xd9d9d0, roughness: 0.5 }),
  chip: new THREE.MeshStandardMaterial({ color: 0xd4dbd7, roughness: 0.3 }),
  paper: new THREE.MeshStandardMaterial({ color: 0xd8d2c0, roughness: 0.9, side: THREE.DoubleSide }),
  cup: new THREE.MeshStandardMaterial({ color: 0xc8b9a0, roughness: 0.7 }),
  puddle: new THREE.MeshPhysicalMaterial({ color: 0x06090b, roughness: 0.02, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02,
    alphaMap: puddleAlpha, transparent: true, opacity: 0.94, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  // 4. subsurface: bioluminescent moss
  moss: applySSS(new THREE.MeshPhysicalMaterial({ color: 0x2f6a38, roughness: 0.8, sheen: 0.6, sheenColor: new THREE.Color(0x9dff9a) }),
    { color: 0x7dff8a, power: 2.2, distortion: 0.5, scale: 5, glow: nits(0.1), rim: 1.4 }),
};

mark('textures + materials'); setLoad('BUILDING STATION…'); await paint();

// ───────────────────────────── level state ─────────────────────────────
const levelGroup = new THREE.Group(); scene.add(levelGroup);
const ghostGroup = new THREE.Group(); scene.add(ghostGroup);
const colliders = [];            // static AABBs {x0,x1,z0,z1}
let plates = [], gates = [], flicker = [], dust = null, exitZone = null, vents = [], leaks = [], logs = [], ripples = [];
let L = LEVELS[0], levelIndex = 0;
let probeTick = 0;

const sfx = new Sfx();
const player = { x: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, bob: 0, stepAcc: 0 };
const G = {
  mode: 'menu',                 // menu | play | paused | done
  loop: 1, t: 0, ghosts: [], rec: null, recTick: 0, resetFx: 0, lastSecond: -1, hintT: 0,
  results: [], levelClock: 0, paIdx: 0, firstEchoShown: false, logsRead: new Set(), totalLoops: 0, voice: false,
};
const keys = Object.create(null);
const ai = { on: false, x: 0, z: 0 };

// ───────────────────────────── 6. particles ─────────────────────────────
const sparks = new Particles(450, { additive: true, gravity: 7, drag: 0.5 });
const trails = new Particles(800, { additive: true, gravity: -0.1, drag: 2.2 });
const steam = new Particles(320, { additive: false, gravity: -0.12, drag: 0.7 });
const drops = new Particles(48, { additive: false, gravity: 9.8, drag: 0 });
for (const ps of [sparks, trails, steam, drops]) scene.add(ps.points);
steam.points.renderOrder = 2;

function clearLevel() {
  for (const g of [levelGroup, ghostGroup]) {
    g.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    g.clear();
  }
  for (const ps of [sparks, trails, steam, drops]) ps.clear();
  colliders.length = 0; plates = []; gates = []; flicker = []; dust = null; exitZone = null; vents = []; leaks = []; logs = []; ripples = [];
}

function add(mesh, x, y, z, parent = levelGroup) { mesh.position.set(x, y, z); parent.add(mesh); return mesh; }
const aabb = (x0, x1, z0, z1) => colliders.push({ x0, x1, z0, z1 });
function plane(w, h, material, x, y, z, ry = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  m.position.set(x, y, z); m.rotation.y = ry; levelGroup.add(m); return m;
}

/** 1. displacement: a densely tessellated plane whose vertices are pushed by the material's height map */
function displacedPlane(w, d, cell, material, { tile = 2, facing = 'up', tiled = true } = {}) {
  const sx = Math.max(8, Math.round(w / cell)), sz = Math.max(8, Math.round(d / cell));
  const g = new THREE.PlaneGeometry(w, d, sx, sz);
  if (tiled) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tile, uv.getY(i) * d / tile); }
  if (facing === 'up') g.rotateX(-Math.PI / 2);
  else if (facing === 'east') g.rotateY(Math.PI / 2);
  else if (facing === 'west') g.rotateY(-Math.PI / 2);
  const m = new THREE.Mesh(g, material);
  m.receiveShadow = true;
  return m;
}

/** 2. instancing: one draw call for hundreds of objects, each placed/coloured by `fn` */
function instanced(geometry, material, count, fn, { shadows = false } = {}) {
  const im = new THREE.InstancedMesh(geometry, material, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    c.set(0xffffff);
    fn(i, p, e, s, c);
    q.setFromEuler(e); m.compose(p, q, s); im.setMatrixAt(i, m); im.setColorAt(i, c);
  }
  im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.castShadow = shadows; im.receiveShadow = true;
  levelGroup.add(im);
  return im;
}
const rand = (a, b) => a + Math.random() * (b - a);

function buildLevel(idx) {
  clearLevel();
  levelIndex = idx; L = LEVELS[idx];
  const { x0: W0, x1: W1, edge: PX, h: CH } = HALL;
  const len = L.zMax - L.zMin, cz = (L.zMax + L.zMin) / 2;
  const cell = LOW ? 0.14 : 0.08;
  const keepClear = (x, z, pad = 1.1) => !L.plates.some((p) => Math.hypot(p.x - x, p.z - z) < pad) && !L.gates.some((g) => Math.abs(g.z - z) < 0.9);

  // floor: solid slab, topped by a displaced concrete skin (cracks and slab joints are real geometry)
  add(TX.box(PX - W0, 1.15, len + 2, M.floor), (W0 + PX) / 2, -0.575 - 0.05, cz);
  const floorSkin = add(displacedPlane(PX - W0, len + 2, cell, M.floorDisp, { tile: 2 }), (W0 + PX) / 2, 0, cz); floorSkin.castShadow = false;
  // track bed: displaced gravel + instanced ballast stones
  add(TX.box(W1 - PX, 0.3, len + 2, M.gravelBase, 1.5), (PX + W1) / 2, -1.5, cz);
  add(displacedPlane(W1 - PX, len + 2, LOW ? 0.12 : 0.05, M.gravel, { tile: 1.5 }), (PX + W1) / 2, -1.27, cz);
  const nStones = Math.min(LOW ? 600 : 2600, Math.floor((W1 - PX) * len * 22));
  const stoneGeo = new THREE.IcosahedronGeometry(0.06, 0);
  instanced(stoneGeo, M.stone, nStones, (i, p, e, s, c) => {
    p.set(rand(PX + 0.05, W1 - 0.05), -1.19 + Math.random() * 0.04, rand(L.zMin - 1, L.zMax + 1));
    e.set(rand(0, 3), rand(0, 3), rand(0, 3)); s.set(rand(0.6, 1.5), rand(0.4, 0.9), rand(0.6, 1.4));
    const v = rand(0.45, 0.95); c.setRGB(v, v * 0.97, v * 0.9);
  });
  add(TX.box(0.36, 0.03, len, M.tactile, 0.5), PX - 0.2, 0.012, cz);
  add(TX.box(0.1, 0.02, len, M.line, 1), PX - 0.42, 0.011, cz);
  // rails + instanced sleepers
  for (const rx of [PX + 0.85, PX + 2.285]) {
    add(TX.box(0.07, 0.17, len + 2, M.rail, 1), rx, -1.1, cz);
    add(TX.box(0.15, 0.03, len + 2, M.rail, 1), rx, -1.19, cz);
  }
  const nSleep = Math.ceil((len + 2) / 0.72);
  instanced(new THREE.BoxGeometry(2.3, 0.13, 0.26), M.sleeper, nSleep, (i, p, e, s) => { p.set(PX + 1.57, -1.15, L.zMin - 1 + i * 0.72); e.set(0, 0, 0); s.set(1, 1, 1); });

  // walls: tiled lower, painted band above
  for (const [wx, face] of [[W0 - 0.2, 1], [W1 + 0.2, -1]]) {
    add(TX.box(0.4, 4.1, len + 2, M.tile), wx, 0.55, cz);        // y -1.5..2.6
    add(TX.box(0.4, CH - 2.6, len + 2, M.wall), wx, 2.6 + (CH - 2.6) / 2, cz);
    add(TX.box(0.06, 0.08, len + 2, M.dark), wx + (face > 0 ? 0.2 : -0.2), 2.6, cz);   // trim between tile and paint
  }
  // damaged plaster where tile has fallen away (displacement) — avoids poster slots
  for (let z = L.zMax - 12.5; z > L.zMin + 3; z -= 14) {
    const p = add(displacedPlane(2.3, 1.7, LOW ? 0.1 : 0.04, M.plaster, { tiled: false, facing: 'east' }), W0 + 0.012, 1.2, z); p.castShadow = false;
  }
  for (let z = L.zMax - 5; z > L.zMin + 6; z -= 16) {
    const p = add(displacedPlane(2.3, 1.7, LOW ? 0.1 : 0.04, M.plaster, { tiled: false, facing: 'west' }), W1 - 0.012, 1.2, z); p.castShadow = false;
  }
  add(TX.box(W1 - W0 + 0.8, 0.6, len + 2, M.ceil), 0, CH + 0.3, cz);       // ceiling slab
  aabb(W0 - 1, W0 + 0.0, L.zMin - 2, L.zMax + 2);                       // left wall
  aabb(PX, PX + 3, L.zMin - 2, L.zMax + 2);                              // track edge
  aabb(W0 - 1, PX + 3, L.zMax, L.zMax + 3);                              // back wall

  // back wall + exit stairwell
  add(TX.box(W1 - W0 + 0.8, 5.2, 0.5, M.tile), 0, 1.1, L.zMax + 0.25);
  add(TX.box(W1 - W0 + 0.8, CH - 2.6, 0.5, M.wall), 0, 2.6 + (CH - 2.6) / 2, L.zMax + 0.25);
  const exitW = 3.6, ex = L.exitX, fz = L.zMin;
  const leftW = (ex - exitW / 2) - (W0 - 0.4), rightW = (W1 + 0.4) - (ex + exitW / 2);
  add(TX.box(leftW, 5.2, 0.5, M.tile), (W0 - 0.4) + leftW / 2, 1.1, fz - 0.25);
  add(TX.box(rightW, 5.2, 0.5, M.tile), (W1 + 0.4) - rightW / 2, 1.1, fz - 0.25);
  add(TX.box(exitW, 1.1, 0.5, M.wall), ex, CH - 0.55, fz - 0.25);
  add(TX.box(0.4, 4.2, 6.5, M.tile), ex - exitW / 2 - 0.2, 1.6, fz - 3.2);
  add(TX.box(0.4, 4.2, 6.5, M.tile), ex + exitW / 2 + 0.2, 1.6, fz - 3.2);
  for (let i = 0; i < 9; i++) add(TX.box(exitW, 0.2 * (i + 1), 0.55, M.floor, 1), ex, 0.1 * (i + 1), fz - 0.6 - i * 0.55);
  add(TX.box(exitW + 0.8, 0.3, 6.5, M.ceil), ex, CH + 0.1, fz - 3.2);
  // daylight: a very bright (nits) emitter + physical-unit lights spilling down the stairs
  plane(exitW + 0.8, 4.4, new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.96, 0.84).multiplyScalar(nits(9)), fog: false }), ex, 2.4, fz - 6.45);
  const sunLight = new THREE.PointLight(0xffe8bd, 2600, 18, 2); sunLight.position.set(ex, 2.4, fz - 2.5); levelGroup.add(sunLight);
  const sunLight2 = new THREE.PointLight(0xffe8bd, 320, 12, 2); sunLight2.position.set(ex, 1.6, fz + 1.2); levelGroup.add(sunLight2);
  plane(1.8, 0.45, new THREE.MeshBasicMaterial({ map: TX.makeSign('EXIT', { bg: '#07391f', fg: '#7dffb0', w: 512, h: 128 }), color: hdr(0xffffff, 1.1), fog: false }), ex, CH - 0.55, fz + 0.02);
  aabb(ex - exitW / 2, ex + exitW / 2, fz - 1, fz + 0.4);
  exitZone = { x0: ex - exitW / 2, x1: ex + exitW / 2, z: fz + 2.4 };
  aabb(W0 - 1, ex - exitW / 2, fz - 3, fz + 0.5);
  aabb(ex + exitW / 2, PX + 3, fz - 3, fz + 0.5);

  // station name signs + posters
  const nameTex = TX.makeSign('ECHO CENTRAL', { sub: '← LINE 7 · TERMINUS →', accent: '#d6a317' });
  for (let z = L.zMax - 5; z > L.zMin + 4; z -= 11) {
    const s = new THREE.MeshStandardMaterial({ map: nameTex, emissive: 0xffffff, emissiveMap: nameTex, emissiveIntensity: nits(0.5), roughness: 0.4 });
    plane(3.2, 0.8, s, W0 + 0.02, 2.1, z, Math.PI / 2);
    plane(3.2, 0.8, s, W1 - 0.02, 2.1, z + 3, -Math.PI / 2);
  }
  let pi = 0;
  for (let z = L.zMax - 9; z > L.zMin + 3; z -= 7) {
    const pm = new THREE.MeshStandardMaterial({ map: TX.makePoster(pi++), roughness: 0.55, emissive: 0xffffff, emissiveIntensity: nits(0.03) });
    pm.emissiveMap = pm.map;
    plane(1.15, 1.7, pm, W0 + 0.032, 1.4, z, Math.PI / 2);
    add(TX.box(0.02, 1.8, 1.25, M.dark), W0 + 0.011, 1.4, z);
  }
  // benches (the maintenance tablets rest on these)
  const benchZ = [L.zMax - 4.6, cz + 3, L.zMin + 8];
  for (const bz of benchZ) {
    add(TX.box(0.5, 0.06, 2.1, M.wood, 1), W0 + 0.5, 0.46, bz);
    add(TX.box(0.06, 0.5, 2.1, M.wood, 1), W0 + 0.27, 0.78, bz);
    for (const dz of [-0.9, 0.9]) add(TX.box(0.5, 0.45, 0.06, M.steel, 1), W0 + 0.5, 0.22, bz + dz);
    aabb(W0, W0 + 0.8, bz - 1.05, bz + 1.05);
  }
  buildLogs(benchZ);

  // ducts, cable trays, instanced pipe brackets
  for (const [dx, dy, r] of [[-5.1, 3.15, 0.26], [-4.4, 3.28, 0.14], [2.2, 3.3, 0.18]]) {
    const duct = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len + 1, 14), M.steel);
    duct.rotation.x = Math.PI / 2; duct.castShadow = true; add(duct, dx, dy, cz);
  }
  add(TX.box(0.5, 0.05, len + 1, M.dark, 1), -3.4, 3.5, cz);
  const nBr = Math.floor(len / 1.6);
  instanced(new THREE.BoxGeometry(0.06, 0.5, 0.14), M.dark, nBr * 3, (i, p, e, s) => {
    const row = i % 3, k = Math.floor(i / 3), dx = [-5.1, -4.4, 2.2][row], dy = [3.4, 3.46, 3.46][row];
    p.set(dx, dy, L.zMax - 0.6 - k * 1.6); e.set(0, 0, 0); s.set(1, 1, 1);
  });
  // pillars (solid)
  for (const pz of L.pillars) {
    add(TX.box(0.7, CH, 0.7, M.tile, 1.2), -1.2, CH / 2, pz);
    add(TX.box(0.78, 0.18, 0.78, M.dark, 1), -1.2, 0.09, pz);
    add(TX.box(0.78, 0.4, 0.78, M.wall, 1), -1.2, CH - 0.2, pz);
    aabb(-1.2 - 0.35, -1.2 + 0.35, pz - 0.35, pz + 0.35);
  }

  // rubble mounds in the corners: displaced mound + instanced loose stones seated on the displaced surface
  for (const [mx, mzc] of [[-4.6, L.zMax - 1.5], [-4.6, L.zMin + 2.9]]) {
    const MW = 2.8;
    add(displacedPlane(MW, MW, LOW ? 0.07 : 0.035, M.rubble, { tiled: false }), mx, 0, mzc).castShadow = true;
    const nR = LOW ? 40 : 160;
    instanced(new THREE.DodecahedronGeometry(0.1, 0), M.stone, nR, (i, p, e, s, c) => {
      let lx, lz, h = 0;
      for (let tries = 0; tries < 8; tries++) {
        lx = rand(-1.05, 1.05); lz = rand(-1.05, 1.05);
        h = mound.sample(lx / MW + 0.5, 0.5 + lz / MW) * 0.78;
        if (h > 0.05) break;
      }
      p.set(mx + lx, h + 0.04, mzc + lz); e.set(rand(0, 3), rand(0, 3), rand(0, 3));
      const k = rand(0.4, 1.3); s.set(k, k * rand(0.5, 0.9), k * rand(0.7, 1.2));
      const v = rand(0.5, 1.0); c.setRGB(v, v * 0.98, v * 0.93);
    }, { shadows: true });
    aabb(mx - 1.0, mx + 1.0, mzc - 1.0, mzc + 1.0);
  }

  // floor litter: tile chips, paper, cups (instanced)
  const floorX = () => rand(W0 + 0.5, PX - 0.6);
  instanced(new THREE.BoxGeometry(0.11, 0.012, 0.075), M.chip, LOW ? 40 : 170, (i, p, e, s, c) => {
    let x, z; do { x = floorX(); z = rand(L.zMin + 1, L.zMax - 1); } while (!keepClear(x, z));
    p.set(x, 0.008, z); e.set(0, rand(0, 6), 0); const k = rand(0.6, 1.5); s.set(k, 1, k * rand(0.7, 1.2));
    const v = rand(0.75, 1); c.setRGB(v, v, v);
  });
  instanced(new THREE.PlaneGeometry(0.2, 0.14), M.paper, LOW ? 12 : 48, (i, p, e, s, c) => {
    let x, z; do { x = floorX(); z = rand(L.zMin + 1, L.zMax - 1); } while (!keepClear(x, z));
    p.set(x, 0.006, z); e.set(-Math.PI / 2 + rand(-0.06, 0.06), 0, rand(0, 6)); s.setScalar(rand(0.7, 1.4));
    const v = rand(0.6, 1); c.setRGB(v, v * 0.97, v * 0.9);
  });
  instanced(new THREE.CylinderGeometry(0.035, 0.028, 0.09, 10), M.cup, LOW ? 6 : 22, (i, p, e, s) => {
    let x, z; do { x = floorX(); z = rand(L.zMin + 1, L.zMax - 1); } while (!keepClear(x, z));
    p.set(x, 0.035, z); e.set(0, rand(0, 6), Math.PI / 2 + rand(-0.2, 0.2)); s.setScalar(rand(0.8, 1.3));
  }, { shadows: true });

  // bioluminescent moss clumps (SSS material) along the base of the left wall and by the leaks
  const centers = Array.from({ length: 9 }, () => ({ z: rand(L.zMin + 3, L.zMax - 3), y: rand(0.05, 0.9) }));
  instanced(new THREE.SphereGeometry(0.06, 9, 7), M.moss, LOW ? 40 : 150, (i, p, e, s, c) => {
    const cc = centers[i % centers.length];
    p.set(W0 + 0.03, Math.max(0.03, cc.y + rand(-0.25, 0.25)), cc.z + rand(-0.4, 0.4)); e.set(rand(0, 3), rand(0, 3), 0);
    const k = rand(0.6, 1.8); s.set(k * 0.7, k * 0.9, k * 0.6);
    c.setRGB(rand(0.6, 1), rand(0.8, 1.2), rand(0.6, 1));
  });

  // 5. physical lighting: every fixture is a real photometric source. A few are RectAreaLights (nits),
  // a few cast static shadows, the rest are spot lights in candela. Luminous intensity along the axis of a
  // Lambertian panel is L * A, so a spot with that candela is the cheap equivalent of the area light.
  const spacing = len > 45 ? 8 : 7;
  let n = 0, rects = 0, shadowSpots = 0;
  const tubeLm = 3600, tubeW = 2.3, tubeH = 0.22, tubeNits = rectNits(tubeLm, tubeW, tubeH), tubeCd = tubeNits * tubeW * tubeH;
  for (let z = L.zMax - 2.5; z > L.zMin + 1.5; z -= spacing, n++) {
    for (const fx of [-1.3, -3.9]) {
      const fixture = new THREE.Mesh(new THREE.BoxGeometry(tubeW, 0.07, tubeH), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xeefff6, emissiveIntensity: nits(4) }));
      add(fixture, fx, CH - 0.05, z);
      if (n === 1 && fx === -1.3) flicker.push({ mesh: fixture, light: null, base: nits(4), lightBase: tubeNits });
    }
    const casts = n % 3 === 0 && shadowSpots < (LOW ? 1 : 2);
    const asRect = !casts && (HIGH || (n % 3 === 1 && rects < 2));
    let light;
    if (asRect) {
      light = new THREE.RectAreaLight(0xeaffee, tubeNits, tubeW, tubeH);
      light.position.set(-1.3, CH - 0.1, z); light.rotation.x = -Math.PI / 2; rects++;
    } else {
      light = new THREE.SpotLight(0xeaffee, tubeCd, 26, casts ? 1.15 : 1.45, 1, 2);
      light.position.set(-1.3, CH - 0.12, z); light.target.position.set(-1.3, 0, z - 0.01); levelGroup.add(light.target);
      if (casts) {
        shadowSpots++; light.castShadow = true; light.shadow.mapSize.set(LOW ? 512 : 1024, LOW ? 512 : 1024);
        light.shadow.bias = -0.0004; light.shadow.normalBias = 0.03;
      }
    }
    levelGroup.add(light);
    if (n === 1) { flicker[0].light = light; flicker[0].lightBase = asRect ? tubeNits : tubeCd; }
    add(TX.box(0.4, 0.3, 0.3, M.dark, 1), -5.2, CH - 0.15, z + 1);
  }
  levelGroup.add(new THREE.HemisphereLight(0x4a6a66, 0x15181a, 5));          // lux of bounce light
  const warm = new THREE.PointLight(0xff9a50, lumensToCandela(900), 12, 2); warm.position.set(PX + 1.5, 1, cz); levelGroup.add(warm);

  // dust motes in the light
  const N = LOW ? 150 : 420, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { pos[i * 3] = W0 + Math.random() * (PX - W0); pos[i * 3 + 1] = Math.random() * 3.4; pos[i * 3 + 2] = L.zMin + Math.random() * len; }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: hdr(0xcfe6df, 0.5), size: 0.03, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
  levelGroup.add(dust);

  // plates, gates, cables
  for (const p of L.plates) buildPlate(p);
  for (const g of L.gates) buildGate(g);
  for (const g of gates) for (const pid of g.def.needs) {
    const p = plates.find((q) => q.id === pid);
    const zTo = g.def.z + 0.4, zFrom = p.z - 0.55;
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xff7a2a, emissiveIntensity: nits(0.8), roughness: 0.4 });
    add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.014, zFrom - zTo), cableMat), p.x, 0.012, (zFrom + zTo) / 2);
    p.cables.push(cableMat);
  }
  buildVentsAndLeaks();
  captureProbe();
}

/** bake a reflection probe of the station: PBR surfaces then reflect the real room, not a generic studio */
function captureProbe() {
  const { edge: PX } = HALL;
  const cz = (L.zMax + L.zMin) / 2;
  scene.environment = null;
  renderer.shadowMap.needsUpdate = true;                 // shadows are static: render them once per level
  ghostGroup.visible = false;
  probeCam.position.set(-1.3, 1.6, cz + 4);
  probeCam.update(renderer, scene);
  ghostGroup.visible = true;
  const prev = envTarget;
  envTarget = pmrem.fromCubemap(probeRT.texture);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 1;
  prev?.dispose();
}

function buildLogs(benchZ) {
  const { x0: W0 } = HALL;
  const defs = STORY[levelIndex]?.logs ?? [];
  defs.forEach((d, i) => {
    const grp = new THREE.Group(); grp.position.set(W0 + 0.52, 0.5, benchZ[d.bench]); levelGroup.add(grp);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.025, 0.4), M.dark); body.rotation.x = 0.05; grp.add(body);
    const mat = new THREE.MeshBasicMaterial({ map: TX.makeSign(`LOG 0${levelIndex + 1}`, { bg: '#031a1d', fg: '#66e6ff', w: 256, h: 192, sub: 'T. OKORO' }), color: hdr(0xffffff, 0.8) });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.37), mat); scr.rotation.set(-Math.PI / 2, 0, Math.PI / 2); scr.position.y = 0.015; scr.scale.setScalar(1.4); grp.add(scr);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: glowTex, color: hdr(0x66e6ff, 0.1), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.rotation.x = -Math.PI / 2; halo.position.y = 0.03; grp.add(halo);
    logs.push({ ...d, x: W0 + 0.52, z: benchZ[d.bench], id: `${levelIndex}-${i}`, mat, halo });
  });
}

function buildVentsAndLeaks() {
  for (const v of L.vents ?? []) {
    const grate = TX.box(0.9, 0.04, 0.9, M.dark, 1); add(grate, v.x, 0.02, v.z);
    const slit = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), new THREE.MeshBasicMaterial({ map: glowTex, color: hdr(0xff9a50, 0.25), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    slit.rotation.x = -Math.PI / 2; add(slit, v.x, 0.045, v.z);
    vents.push({ x: v.x, z: v.z, acc: 0 });
  }
  for (const l of L.leaks ?? []) {
    const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.4, 8), M.steel); add(stub, l.x, 3.4, l.z);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), M.puddle); p.rotation.x = -Math.PI / 2; p.rotation.z = Math.random() * 6; add(p, l.x, 0.012, l.z);
    leaks.push({ x: l.x, z: l.z, next: rand(0.2, 1.5) });
  }
  for (let i = 0; i < 3; i++) {                                                // extra standing water
    let x, z; do { x = rand(HALL.x0 + 1, HALL.edge - 1); z = rand(L.zMin + 2, L.zMax - 2); } while (L.plates.some((p) => Math.hypot(p.x - x, p.z - z) < 1.6) || L.gates.some((g) => Math.abs(g.z - z) < 1.5));
    const p = new THREE.Mesh(new THREE.PlaneGeometry(rand(1.2, 2.2), rand(1.2, 2.2)), M.puddle); p.rotation.x = -Math.PI / 2; p.rotation.z = Math.random() * 6; add(p, x, 0.012, z);
  }
  const ringGeo = new THREE.RingGeometry(0.92, 1, 32);
  for (let i = 0; i < 10; i++) {
    const r = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: hdr(0xbfe8ff, 0.18), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    r.rotation.x = -Math.PI / 2; r.visible = false; levelGroup.add(r); ripples.push({ mesh: r, t: 1, active: false });
  }
}

function buildPlate(p) {
  const grp = new THREE.Group(); grp.position.set(p.x, 0, p.z); levelGroup.add(grp);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.86, 0.05, 40), M.dark); base.position.y = 0.025; base.receiveShadow = true; grp.add(base);
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.07, 40), M.steel); pad.position.y = 0.075; pad.castShadow = pad.receiveShadow = true; grp.add(pad);
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xff7a2a, emissiveIntensity: nits(1.1) });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.035, 10, 48), ringMat); ring.rotation.x = Math.PI / 2; ring.position.y = 0.055; grp.add(ring);
  const glowMat = new THREE.MeshBasicMaterial({ map: glowTex, color: hdr(0xff7a2a, 0.3), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), glowMat); glow.rotation.x = -Math.PI / 2; glow.position.y = 0.03; grp.add(glow);
  const lbl = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshBasicMaterial({ map: TX.makeSign(p.id, { bg: 'rgba(0,0,0,0)', fg: '#ffffff', w: 128, h: 128 }), color: hdr(0xffffff, 0.6), transparent: true }));
  lbl.rotation.x = -Math.PI / 2; lbl.position.y = 0.112; grp.add(lbl);
  plates.push({ id: p.id, x: p.x, z: p.z, pad, ringMat, glowMat, on: false, amt: 0, cables: [] });
}

function buildGate(def) {
  const { x0: W0, x1: W1, edge: PX } = HALL;
  const grp = new THREE.Group(); grp.position.set(0, 0, def.z); levelGroup.add(grp);
  const panel = TX.box(W1 - W0 + 0.3, 4.6, 0.3, M.steel, 2); panel.position.set(0, 1.1, 0); grp.add(panel);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(W1 - W0 + 0.32, 0.4, 0.34), M.hazard); bar.position.set(0, -1.0, 0); grp.add(bar);
  add(TX.box(W1 - W0 + 0.4, 0.45, 0.62, M.dark, 1), 0, HALL.h - 0.225, def.z);
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96;
  const ctex = new THREE.CanvasTexture(cv); ctex.colorSpace = THREE.SRGBColorSpace;
  const dispMat = new THREE.MeshBasicMaterial({ map: ctex, color: hdr(0xffffff, 0.9) });
  for (const s of [1, -1]) {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.36), dispMat);
    d.position.set(-1.2, HALL.h - 0.24, def.z + s * 0.32); if (s < 0) d.rotation.y = Math.PI; levelGroup.add(d);
  }
  // emergency strobe (physical point light, candela) that pulses while the shutter moves
  const strobe = new THREE.PointLight(0xff3020, 0, 14, 2); strobe.position.set(-1.2, HALL.h - 0.6, def.z + 0.9); levelGroup.add(strobe);
  const gate = { def, id: def.id, grp, open: 0, target: 0, strobe, box: { x0: W0 - 0.5, x1: PX + 0.2, z0: def.z - 0.2, z1: def.z + 0.2 }, cv, ctex, lastKey: '' };
  gates.push(gate);
  drawGateDisplay(gate, []);
}

function drawGateDisplay(g, states) {
  const key = states.join('') + (g.open > 0.5 ? 'o' : 'c');
  if (key === g.lastKey) return; g.lastKey = key;
  const c = g.cv.getContext('2d'); c.clearRect(0, 0, 512, 96);
  c.fillStyle = '#050707'; c.fillRect(0, 0, 512, 96);
  const open = g.open > 0.5;
  c.fillStyle = open ? '#38ff9c' : '#ff5a4a'; c.font = '700 54px "SF Mono", Menlo, Consolas, monospace'; c.textBaseline = 'middle';
  c.fillText(open ? 'OPEN' : 'LOCKED', 18, 50);
  g.def.needs.forEach((id, i) => {
    const on = states[i];
    c.fillStyle = on ? '#38ff9c' : '#ff7a2a';
    c.fillRect(330 + i * 64, 22, 52, 52);
    c.fillStyle = '#021'; c.font = '700 34px Arial'; c.textAlign = 'center'; c.fillText(id, 356 + i * 64, 50); c.textAlign = 'left';
  });
  g.ctex.needsUpdate = true;
}

// ───────────────────────────── echoes (SSS "memory flesh") ─────────────────────────────
function makeGhostMesh(color) {
  const grp = new THREE.Group();
  const tint = new THREE.Color(color);
  // 4. translucent body: thin parts (limbs, rim) glow, back-lit by the station lights
  const mat = applySSS(new THREE.MeshPhysicalMaterial({
    color: tint.clone().multiplyScalar(0.18), roughness: 0.28, transparent: true, opacity: 0.62, depthWrite: false,
    clearcoat: 0.6, clearcoatRoughness: 0.15, emissive: tint.clone().multiplyScalar(0.0), side: THREE.FrontSide,
  }), { color: tint, glowColor: tint, power: 2.6, distortion: 0.55, scale: 7, glow: nits(0.55), rim: 1.8 });
  const part = (geo, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };
  const torso = part(new THREE.CapsuleGeometry(0.2, 0.5, 6, 14), 0, 1.08, 0); grp.add(torso);
  const head = part(new THREE.SphereGeometry(0.16, 20, 16), 0, 1.58, 0); grp.add(head);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.1), new THREE.MeshBasicMaterial({ color: hdr(0xffffff, 1.5) })); visor.position.set(0, 1.6, -0.12); grp.add(visor);
  const legs = [-1, 1].map((s) => { const pivot = new THREE.Group(); pivot.position.set(s * 0.11, 0.78, 0); pivot.add(part(new THREE.CapsuleGeometry(0.075, 0.55, 5, 10), 0, -0.34, 0)); grp.add(pivot); return pivot; });
  const arms = [-1, 1].map((s) => { const pivot = new THREE.Group(); pivot.position.set(s * 0.29, 1.32, 0); pivot.add(part(new THREE.CapsuleGeometry(0.055, 0.45, 5, 10), 0, -0.27, 0)); grp.add(pivot); return pivot; });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), new THREE.MeshBasicMaterial({ map: glowTex, color: hdr(color, 0.28), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.rotation.x = -Math.PI / 2; halo.position.y = 0.035; grp.add(halo);
  grp.userData = { legs, arms, phase: Math.random() * 6 };
  return grp;
}

function addGhost(rec, color) {
  const mesh = makeGhostMesh(color);
  ghostGroup.add(mesh);
  const g = { x: Float32Array.from(rec.x), z: Float32Array.from(rec.z), yaw: Float32Array.from(rec.yaw), mesh, color, pose: { x: 0, z: 0, yaw: 0 }, lastX: 0, lastZ: 0, speed: 0 };
  G.ghosts.push(g);
  return g;
}

function ghostPose(g, t, out) {
  const f = t * TICK, n = g.x.length;
  if (f >= n - 1) { out.x = g.x[n - 1]; out.z = g.z[n - 1]; out.yaw = g.yaw[n - 1]; return out; }
  const i = Math.floor(f), a = f - i;
  out.x = g.x[i] + (g.x[i + 1] - g.x[i]) * a;
  out.z = g.z[i] + (g.z[i + 1] - g.z[i]) * a;
  let dy = g.yaw[i + 1] - g.yaw[i]; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  out.yaw = g.yaw[i] + dy * a;
  return out;
}

// ───────────────────────────── loop control ─────────────────────────────
function resetLoop(fx = true) {
  G.t = 0; G.recTick = 0; G.lastSecond = -1;
  G.rec = { x: [], z: [], yaw: [] };
  player.x = L.spawn.x; player.z = L.spawn.z; player.yaw = 0; player.pitch = 0; player.vx = player.vz = 0;
  for (const g of gates) { g.open = 0; g.target = 0; }
  for (const p of plates) { p.on = false; p.amt = 0; }
  for (const g of G.ghosts) { g.lastX = L.spawn.x; g.lastZ = L.spawn.z; }
  motionBlur.teleported = true;
  if (fx) {
    G.resetFx = 1; sfx.rewind();
    const c = glowRGB(0x19d3c5, 0.9);
    for (let i = 0; i < 160; i++) {                                              // rewind burst at the start point
      const a = Math.random() * 6.283, sp = rand(1, 4.5);
      sparks.emit({ x: L.spawn.x, y: rand(0.2, 1.8), z: L.spawn.z, vx: Math.cos(a) * sp, vy: rand(-0.5, 2), vz: Math.sin(a) * sp, life: rand(0.5, 1.1), size: rand(0.05, 0.12), r: c[0], g: c[1], b: c[2], a: 1 });
    }
  }
  updateHud();
}

function glowRGB(hex, display) { const c = hdr(hex, display); return [c.r, c.g, c.b]; }

function commitLoop(reason) {
  if (G.mode !== 'play') return;
  recordTicks();
  if (G.rec.x.length < 2) { resetLoop(false); return; }
  if (G.ghosts.length >= MAX_ECHOES) { const old = G.ghosts.shift(); ghostGroup.remove(old.mesh); }
  const color = GHOST_COLORS[(G.loop - 1) % GHOST_COLORS.length];
  addGhost(G.rec, color);
  G.loop++; G.totalLoops++;
  toast(reason === 'time' ? 'TIME — ECHO SAVED' : 'ECHO SAVED');
  sfx.ghostSpawn();
  if (!G.firstEchoShown && STORY[levelIndex]?.firstEcho) { G.firstEchoShown = true; caption(STORY[levelIndex].firstEcho, 'LOOP PROTECTION', 5); }
  resetLoop(true);
  rebuildPips();
}

function restartLevel() {
  for (const g of G.ghosts) ghostGroup.remove(g.mesh);
  G.ghosts = []; G.loop = 1;
  resetLoop(true); rebuildPips(); toast('LEVEL RESTARTED');
}

function recordTicks() {
  const target = Math.floor(G.t * TICK);
  while (G.recTick <= target) { G.rec.x.push(player.x); G.rec.z.push(player.z); G.rec.yaw.push(player.yaw); G.recTick++; }
}

// ───────────────────────────── simulation ─────────────────────────────
function blocked(x, z) {
  for (const b of colliders) if (hit(x, z, b)) return true;
  for (const g of gates) if (g.open < 0.9 && hit(x, z, g.box)) return true;
  return false;
}
function hit(x, z, b) {
  const cx = Math.max(b.x0, Math.min(x, b.x1)), cz = Math.max(b.z0, Math.min(z, b.z1));
  const dx = x - cx, dz = z - cz;
  return dx * dx + dz * dz < RADIUS * RADIUS;
}
const d2 = (ax, az, bx, bz) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);

function update(dt) {
  G.t += dt; G.levelClock += dt;
  const T = G.t;

  // input
  let fwd = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  let str = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  let sprint = keys.ShiftLeft || keys.ShiftRight;
  if (keys.ArrowLeft) player.yaw += 1.9 * dt;
  if (keys.ArrowRight) player.yaw -= 1.9 * dt;
  if (ai.on) {
    const dx = ai.x - player.x, dz = ai.z - player.z, d = Math.hypot(dx, dz);
    if (d > 0.12) { player.yaw = Math.atan2(-dx, -dz); fwd = 1; str = 0; sprint = true; } else { fwd = 0; str = 0; }
  }
  const sx = -Math.sin(player.yaw), sz = -Math.cos(player.yaw);       // forward
  const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);        // right
  let mx = sx * fwd + rx * str, mz = sz * fwd + rz * str;
  const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
  const speed = sprint ? RUN : WALK;
  const k = 1 - Math.exp(-14 * dt);
  player.vx += (mx * speed - player.vx) * k; player.vz += (mz * speed - player.vz) * k;
  const nx = player.x + player.vx * dt, nz = player.z + player.vz * dt;
  if (!blocked(nx, player.z)) player.x = nx; else player.vx = 0;
  if (!blocked(player.x, nz)) player.z = nz; else player.vz = 0;
  const sp = Math.hypot(player.vx, player.vz);
  player.bob += sp * dt * 1.9;
  player.stepAcc += sp * dt;
  if (player.stepAcc > (sprint ? 2.5 : 1.85)) {
    player.stepAcc = 0; sfx.step(sprint);
    if (sprint) steam.emit({ x: player.x, y: 0.05, z: player.z, vx: rand(-0.2, 0.2), vy: 0.25, vz: rand(-0.2, 0.2), life: 1.2, size: 0.18, grow: 0.5, r: nits(0.18), g: nits(0.19), b: nits(0.19), a: 0.12 });
  }

  recordTicks();

  // echoes
  for (const g of G.ghosts) {
    ghostPose(g, T, g.pose);
    g.mesh.position.set(g.pose.x, Math.sin(T * 2.4 + g.color) * 0.02, g.pose.z);
    g.mesh.rotation.y = g.pose.yaw;
    const mv = Math.hypot(g.pose.x - g.lastX, g.pose.z - g.lastZ) / Math.max(dt, 1e-4);
    g.speed += (Math.min(mv, 7) - g.speed) * Math.min(1, dt * 10);
    g.lastX = g.pose.x; g.lastZ = g.pose.z;
    const ud = g.mesh.userData, amp = Math.min(1, g.speed / 3.5);
    ud.phase += g.speed * dt * 2.1;
    ud.legs[0].rotation.x = Math.sin(ud.phase) * 0.7 * amp; ud.legs[1].rotation.x = -Math.sin(ud.phase) * 0.7 * amp;
    ud.arms[0].rotation.x = -Math.sin(ud.phase) * 0.55 * amp; ud.arms[1].rotation.x = Math.sin(ud.phase) * 0.55 * amp;
    if (g.speed > 0.4 && Math.random() < 0.9) {                                     // glowing wake
      const c = glowRGB(g.color, 0.5);
      trails.emit({ x: g.pose.x + rand(-0.12, 0.12), y: rand(0.15, 1.5), z: g.pose.z + rand(-0.12, 0.12), vx: rand(-0.1, 0.1), vy: rand(0.05, 0.4), vz: rand(-0.1, 0.1), life: 1.1, size: 0.11, grow: 0.1, r: c[0], g: c[1], b: c[2], a: 0.7 });
    }
  }

  // plates
  const R2 = 0.66 * 0.66;
  for (const p of plates) {
    let on = d2(player.x, player.z, p.x, p.z) < R2;
    if (!on) for (const g of G.ghosts) if (d2(g.pose.x, g.pose.z, p.x, p.z) < R2) { on = true; break; }
    if (on !== p.on) {
      p.on = on; sfx.plate(on);
      if (on) for (let i = 0; i < 40; i++) {                                       // ring of sparks
        const a = (i / 40) * 6.283, c = glowRGB(0x38ff9c, 0.8);
        sparks.emit({ x: p.x + Math.cos(a) * 0.7, y: 0.08, z: p.z + Math.sin(a) * 0.7, vx: Math.cos(a) * 0.7, vy: rand(1.2, 2.6), vz: Math.sin(a) * 0.7, life: rand(0.5, 0.9), size: 0.05, r: c[0], g: c[1], b: c[2], a: 1 });
      }
    }
    p.amt += ((on ? 1 : 0) - p.amt) * Math.min(1, dt * 14);
    const c = on ? 0x38ff9c : 0xff7a2a;
    p.ringMat.emissive.setHex(c); p.glowMat.color.copy(hdr(c, 0.22 + 0.2 * p.amt + (on ? 0 : 0.03 * Math.sin(T * 4))));
    p.pad.position.y = 0.075 - 0.035 * p.amt;
    for (const cm of p.cables) cm.emissive.setHex(c);
  }
  // gates
  for (const g of gates) {
    const states = g.def.needs.map((id) => plates.find((p) => p.id === id).on);
    const want = states.every(Boolean) ? 1 : 0;
    if (want !== g.target) {
      g.target = want; sfx.gate(!!want);
      for (let i = 0; i < 90; i++) {                                              // welding sparks from the housing
        const c = glowRGB(0xffb060, 1.0);
        sparks.emit({ x: rand(-5.5, 3.3), y: 3.15, z: g.def.z + rand(-0.4, 0.4), vx: rand(-1.5, 1.5), vy: rand(-0.5, 1.5), vz: rand(-2.2, 2.2), life: rand(0.5, 1.2), size: rand(0.03, 0.07), r: c[0], g: c[1], b: c[2], a: 1 });
      }
    }
    g.open += Math.sign(g.target - g.open) * Math.min(Math.abs(g.target - g.open), dt * 1.25);
    g.grp.position.y = g.open * 3.7;
    const moving = g.open > 0.02 && g.open < 0.98;
    if (moving) renderer.shadowMap.needsUpdate = true;     // the shutter itself casts a shadow
    g.strobe.intensity = moving ? lumensToCandela(1500) * (0.5 + 0.5 * Math.sin(T * 26)) : 0;
    drawGateDisplay(g, states);
  }

  // exit
  if (exitZone && player.z < exitZone.z && player.x > exitZone.x0 && player.x < exitZone.x1) { completeLevel(); return; }

  // story: announcer + logs
  const pa = STORY[levelIndex]?.pa ?? [];
  while (G.paIdx < pa.length && G.levelClock >= pa[G.paIdx][0]) { announce(pa[G.paIdx][1]); G.paIdx++; }
  updateLogs();

  // timer
  const left = L.loopTime - T;
  const sec = Math.ceil(left);
  if (sec <= 5 && sec !== G.lastSecond && sec > 0) sfx.tick(sec <= 3);
  G.lastSecond = sec;
  if (left <= 0) commitLoop('time');
}

/** ambient animation that runs in every mode (menu too) */
function ambient(dt, time) {
  for (const f of flicker) {
    const on = Math.sin(time * 37) * Math.sin(time * 11.3) > -0.55 || Math.sin(time * 0.7) < 0.5;
    const v = on ? 1 : 0.1;
    f.mesh.material.emissiveIntensity = f.base * v;
    if (f.light) f.light.intensity = f.lightBase * (0.2 + 0.8 * v);
  }
  if (dust) {
    const a = dust.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) { a.array[i * 3 + 1] += Math.sin(time * 0.6 + i) * 0.0009; a.array[i * 3] += Math.cos(time * 0.4 + i * 1.7) * 0.0008; }
    a.needsUpdate = true;
  }
  for (const v of vents) {                                                          // steam vents
    v.acc += dt * 16;
    while (v.acc >= 1) {
      v.acc -= 1;
      steam.emit({ x: v.x + rand(-0.25, 0.25), y: 0.08, z: v.z + rand(-0.25, 0.25), vx: rand(-0.18, 0.18), vy: rand(0.7, 1.3), vz: rand(-0.18, 0.18), life: rand(2.4, 3.6), size: 0.3, grow: 1.5, r: nits(0.3), g: nits(0.31), b: nits(0.31), a: 0.11 });
    }
  }
  for (const l of leaks) {                                                          // dripping pipes + ripples
    l.next -= dt;
    if (l.next <= 0) {
      l.next = rand(0.7, 1.9);
      drops.emit({ x: l.x, y: 3.2, z: l.z, vy: 0, life: 0.86, size: 0.04, r: nits(0.7), g: nits(0.8), b: nits(0.9), a: 0.9 });
      pendingRipples.push({ t: 0.8, x: l.x, z: l.z });
    }
  }
  for (let i = pendingRipples.length - 1; i >= 0; i--) {
    const r = pendingRipples[i]; r.t -= dt;
    if (r.t <= 0) {
      pendingRipples.splice(i, 1);
      const slot = ripples.find((q) => !q.active);
      if (slot) { slot.active = true; slot.t = 0; slot.mesh.position.set(r.x, 0.02, r.z); slot.mesh.visible = true; }
      for (let k = 0; k < 7; k++) sparks.emit({ x: r.x, y: 0.03, z: r.z, vx: rand(-0.5, 0.5), vy: rand(0.8, 1.6), vz: rand(-0.5, 0.5), life: 0.45, size: 0.025, r: nits(0.7), g: nits(0.8), b: nits(0.95), a: 0.8 });
      sfx.drip();
    }
  }
  for (const r of ripples) if (r.active) {
    r.t += dt * 1.3;
    r.mesh.scale.setScalar(0.05 + r.t * 0.7); r.mesh.material.opacity = Math.max(0, 1 - r.t) * 0.7;
    if (r.t >= 1) { r.active = false; r.mesh.visible = false; }
  }
  for (const lg of logs) {
    const pulse = 0.75 + 0.25 * Math.sin(time * 3 + lg.x);
    lg.mat.color.copy(hdr(0xffffff, 0.8 * pulse)); lg.halo.material.color.copy(hdr(0x66e6ff, 0.1 * pulse));
  }
  const vh = window.innerHeight * pixelRatio, scale = vh / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  for (const ps of [sparks, trails, steam, drops]) ps.update(dt, scale);
}
const pendingRipples = [];

// ───────────────────────────── story ─────────────────────────────
let captionT = 0, panelT = 0;
function caption(text, who = 'ANNOUNCER', dur = 7) {
  $('caption').innerHTML = `<b>${who}</b>${text}`; $('caption').style.opacity = 1; captionT = dur;
}
function announce(text) {
  sfx.chime(); caption(text, 'ANNOUNCER', 7 + text.length / 28);
  if (G.voice && 'speechSynthesis' in window) {
    try { const u = new SpeechSynthesisUtterance(text); u.rate = 0.88; u.pitch = 0.7; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) {}
  }
}
let nearLog = null;
function updateLogs() {
  nearLog = null;
  for (const lg of logs) if (Math.hypot(player.x - lg.x, player.z - lg.z) < 2.1) nearLog = lg;
  const prompt = $('prompt');
  if (nearLog && panelT <= 0) { prompt.textContent = `E — READ ${nearLog.title.split(' — ')[0]}${G.logsRead.has(nearLog.id) ? '' : ' (new)'}`; prompt.style.opacity = 1; }
  else prompt.style.opacity = 0;
  if (panelT > 0 && (!nearLog)) closeLog();
}
function openLog(lg) {
  G.logsRead.add(lg.id); sfx.read();
  $('logTitle').textContent = lg.title; $('logText').textContent = lg.text;
  $('logPanel').classList.add('on'); panelT = 20;
}
function closeLog() { $('logPanel').classList.remove('on'); panelT = 0; }

// ───────────────────────────── level flow ─────────────────────────────
function startLevel(idx, reuse = false) {
  if (!(reuse && idx === levelIndex)) buildLevel(idx);
  for (const g of G.ghosts) ghostGroup.remove(g.mesh);
  G.ghosts = []; G.loop = 1; G.levelClock = 0; G.paIdx = 0; G.firstEchoShown = false;
  G.mode = 'play';
  closeLog();
  resetLoop(false);
  $('hStation').textContent = L.name; $('hTitle').textContent = L.title;
  $('hint').textContent = L.hint; $('hint').style.opacity = 1; G.hintT = 14;
  $('caption').style.opacity = 0;
  rebuildPips();
  try { localStorage.setItem('echoloops.level', String(idx)); } catch (e) {}
}

function completeLevel() {
  if (G.mode !== 'play') return;
  G.mode = 'done';
  if (document.pointerLockElement) document.exitPointerLock();
  closeLog();
  const loops = G.loop;
  G.results[levelIndex] = loops;
  sfx.win();
  const last = levelIndex >= LEVELS.length - 1;
  const logCount = G.logsRead.size;
  if (last) {
    $('dTitle').textContent = ENDING.title; $('dSub').textContent = ENDING.sub;
    $('dText').innerHTML = ENDING.text.map((t) => `<span style="display:block;margin:10px 0">${t}</span>`).join('') +
      `<span style="display:block;margin-top:16px;color:var(--ghost);letter-spacing:.14em;font-size:13px">${G.totalLoops + 1} LOOPS LIVED · ${logCount} OF ${LEVELS.length} LOGS FOUND</span>`;
  } else {
    $('dTitle').textContent = `${L.name} CLEARED`; $('dSub').textContent = L.title.toUpperCase();
    $('dText').textContent = (STORY[levelIndex].done || '') + (loops === 1 ? ' No echoes needed. Show-off.' : '');
  }
  $('dRow').textContent = '👻'.repeat(loops - 1) + '🟩';
  $('btnNext').textContent = last ? 'PLAY AGAIN' : 'NEXT PLATFORM';
  $('dShare').textContent = '';
  $('doneCard').classList.add('on');
  try { localStorage.setItem('echoloops.level', String(last ? 0 : levelIndex + 1)); } catch (e) {}
}

function shareText() {
  const rows = G.results.map((n, i) => n ? `P${i + 1} ${'👻'.repeat(n - 1)}🟩` : '').filter(Boolean);
  return `ECHO LOOPS 🚇\n${rows.join('\n')}\n${location.origin}${location.pathname}`;
}

// ───────────────────────────── HUD ─────────────────────────────
let toastT = 0;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.style.opacity = 1; toastT = 1.4; }
function rebuildPips() {
  $('hPips').innerHTML = G.ghosts.map((g) => `<i style="color:#${g.color.toString(16).padStart(6, '0')}"></i>`).join('');
  $('hLoop').textContent = G.loop;
}
function updateHud() {
  const left = Math.max(0, L.loopTime - G.t);
  $('hTimer').textContent = left.toFixed(1).padStart(4, '0');
  $('hBar').style.transform = `scaleX(${left / L.loopTime})`;
  $('hTimerBox').classList.toggle('low', left < 8);
}

// ───────────────────────────── input ─────────────────────────────
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (G.mode === 'done' && (e.code === 'Enter')) $('btnNext').click();
  if (G.mode !== 'play') return;
  if (e.code === 'KeyR' && !e.repeat) commitLoop('manual');
  if (e.code === 'KeyQ' && !e.repeat) restartLevel();
  if (e.code === 'KeyM' && !e.repeat) { sfx.muted = !sfx.muted; toast(sfx.muted ? 'MUTED' : 'SOUND ON'); }
  if (e.code === 'KeyV' && !e.repeat) { G.voice = !G.voice; if (!G.voice && 'speechSynthesis' in window) speechSynthesis.cancel(); toast(G.voice ? 'ANNOUNCER VOICE ON' : 'ANNOUNCER VOICE OFF'); }
  if (e.code === 'KeyB' && !e.repeat) { mbUser = !mbUser; toast(mbUser ? 'MOTION BLUR ON' : 'MOTION BLUR OFF'); }
  if (e.code === 'KeyE' && !e.repeat) { if (panelT > 0) closeLog(); else if (nearLog) openLog(nearLog); }
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
document.addEventListener('mousemove', (e) => {
  // pointer lock when the browser grants it; otherwise hold the left button and drag to look
  if (G.mode !== 'play' || (document.pointerLockElement !== canvas && !(e.buttons & 1))) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch - e.movementY * 0.0022));
});
function lockPointer() {
  try { const r = canvas.requestPointerLock?.(); if (r && r.catch) r.catch(() => {}); } catch (e) {}
}
document.addEventListener('pointerlockerror', () => { if (G.mode === 'play') toast('MOUSE NOT CAPTURED — HOLD LEFT BUTTON AND DRAG TO LOOK'); });
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) { $('pauseCard').classList.remove('on'); }
  else if (G.mode === 'play') { G.mode = 'paused'; $('pauseCard').classList.add('on'); }
});
function resume() { sfx.init(); $('pauseCard').classList.remove('on'); G.mode = 'play'; lockPointer(); }
$('btnResume').onclick = resume;
$('pauseCard').addEventListener('click', (e) => { if (e.target.id === 'pauseCard') resume(); });
$('btnStart').onclick = () => {
  sfx.init();
  $('startCard').classList.remove('on'); $('hud').classList.add('on');
  const idx = savedLevel();
  if (idx === 0) { G.results = []; G.totalLoops = 0; G.logsRead.clear(); }
  startLevel(idx, true);
  if (idx === 0) caption(INTRO.text, INTRO.title, 9);
  lockPointer();
};
$('btnNew').onclick = () => { try { localStorage.setItem('echoloops.level', '0'); } catch (e) {} $('btnStart').click(); };
$('btnNext').onclick = () => {
  $('doneCard').classList.remove('on');
  const next = levelIndex >= LEVELS.length - 1 ? 0 : levelIndex + 1;
  if (next === 0) { G.results = []; G.totalLoops = 0; G.logsRead.clear(); }
  fadeTo(() => { startLevel(next); lockPointer(); });
};
$('btnShare').onclick = async () => {
  const txt = shareText();
  try { await navigator.clipboard.writeText(txt); $('dShare').textContent = 'Copied to clipboard — paste it anywhere.'; }
  catch (e) { $('dShare').textContent = txt.replace(/\n/g, ' · '); }
};
function fadeTo(fn) {
  const f = $('fade'); f.style.opacity = 1;
  setTimeout(() => { fn(); f.style.opacity = 0; }, 520);
}
function savedLevel() {
  const q = parseInt(params.get('level'), 10);
  if (q >= 1 && q <= LEVELS.length) return q - 1;
  try { const s = parseInt(localStorage.getItem('echoloops.level'), 10); if (s >= 0 && s < LEVELS.length) return s; } catch (e) {}
  return 0;
}
try {
  const s = parseInt(localStorage.getItem('echoloops.level'), 10);
  if (s > 0) { startLabel = `CONTINUE · PLATFORM ${s + 1}`; $('btnNew').style.display = 'inline-block'; }
} catch (e) {}

// ───────────────────────────── frame loop ─────────────────────────────
let lastNow = performance.now();
let frameAvg = 16, slowFor = 0, prevYaw = 0, prevPitch = 0;
buildLevel(savedLevel());                                   // backdrop for the menu
mark('level built');
setLoad('COMPILING SHADERS…'); await paint();
const warmGhost = makeGhostMesh(0x19d3c5); ghostGroup.add(warmGhost);   // so the translucent echo material is compiled up front too
try { await renderer.compileAsync(scene, camera); } catch (e) {}
ghostGroup.remove(warmGhost);   // compile in parallel instead of stalling the first frames
mark('shaders compiled');

/** step quality down when the GPU can't keep up: resolution first, then blur, then bloom */
function degrade() {
  slowFor = 0; frameAvg = 16;
  if (pixelRatio > 0.75) { pixelRatio = Math.max(0.75, pixelRatio - 0.25); resize(); }
  else if (mbUser) { mbUser = false; toast('MOTION BLUR OFF (PERFORMANCE)'); }
  else if (bloom.enabled) bloom.enabled = false;
  mark('degrade → pr ' + pixelRatio + ' blur ' + mbUser + ' bloom ' + bloom.enabled);
}

function frame() {
  requestAnimationFrame(frame);
  const nowMs = performance.now();
  const dt = Math.min((nowMs - lastNow) / 1000, 0.05); lastNow = nowMs;
  const time = nowMs / 1000;

  if (G.mode === 'play') update(dt);
  if (G.mode !== 'paused') ambient(dt, time);

  if (G.mode === 'menu') {
    camera.position.set(0.5 + Math.sin(time * 0.2) * 0.6, 1.7, L.zMax - 3 - ((time * 0.6) % 6));
    camera.rotation.set(0, Math.sin(time * 0.17) * 0.25, 0);
  } else {
    const bobY = Math.sin(player.bob * 2) * 0.03 * Math.min(1, Math.hypot(player.vx, player.vz) / 3);
    camera.position.set(player.x, EYE + bobY, player.z);
    camera.rotation.set(player.pitch, player.yaw, Math.sin(player.bob) * 0.004);
  }

  G.resetFx = Math.max(0, G.resetFx - dt * 1.8);
  finalPass.uniforms.glitch.value = G.resetFx * G.resetFx;
  finalPass.uniforms.time.value = time % 100;
  // 7. motion blur: constant 1/60s shutter whatever the frame rate; rewind adds a zoom/twist smear
  motionBlur.strength = Math.min(2.2, (1 / 60) / Math.max(dt, 0.004)) * 0.8;
  motionBlur.rewind = G.resetFx * G.resetFx * 0.55;
  const camMoved = Math.abs(player.yaw - prevYaw) + Math.abs(player.pitch - prevPitch) > 0.0006 || Math.hypot(player.vx, player.vz) > 0.3 || G.resetFx > 0.01;
  prevYaw = player.yaw; prevPitch = player.pitch;
  motionBlur.enabled = mbUser && camMoved && G.mode !== 'menu';     // skip the full-screen pass when nothing is moving
  motionBlur.updateMatrices();

  if (G.mode === 'play') {
    updateHud();
    if (G.hintT > 0) { G.hintT -= dt; if (G.hintT <= 0) $('hint').style.opacity = 0; }
    if (panelT > 0) { panelT -= dt; if (panelT <= 0) closeLog(); }
  }
  if (captionT > 0) { captionT -= dt; if (captionT <= 0) $('caption').style.opacity = 0; }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0; }

  composer.render();

  // adaptive resolution: back off if the GPU can't keep up
  frameAvg += (dt * 1000 - frameAvg) * 0.05;
  if (nowMs - T0 > 5000 && frameAvg > 26) { slowFor += dt; if (slowFor > 1.2) degrade(); } else slowFor = 0;
}
frame();
$('btnStart').textContent = startLabel; $('btnStart').disabled = false;
mark('ready');

// test / debug hook
window.__echo = {
  G, player, plates: () => plates, gates: () => gates, update, ambient, commitLoop, restartLevel, startLevel, logs: () => logs, openLog,
  walkTo(x, z) { ai.on = true; ai.x = x; ai.z = z; }, stopWalk() { ai.on = false; },
  keys, LEVELS, setMode: (m) => { G.mode = m; }, renderer, scene, motionBlur,
};
