import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { LEVELS } from './levels.js';
import * as TX from './textures.js';
import { Sfx } from './audio.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const TICK = 60;                 // echo sample rate
const EYE = 1.65, RADIUS = 0.32;
const WALK = 3.7, RUN = 6.2;
const HALL = { x0: -6, x1: 6, edge: 3.4, h: 3.6 };
const GHOST_COLORS = [0x19d3c5, 0xff4fd8, 0xffb020, 0x9dff4a, 0x8f7bff, 0xff6a5a];
const MAX_ECHOES = 6;

// ───────────────────────────── renderer ─────────────────────────────
const canvas = $('view');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) {
  $('nogl').style.display = 'flex'; throw e;
}
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
let pixelRatio = Math.min(window.devicePixelRatio || 1, params.get('q') === 'low' ? 1 : 1.75);
renderer.setPixelRatio(pixelRatio);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050808);
scene.fog = new THREE.FogExp2(0x0a1514, 0.034);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.16;

const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 90);
camera.rotation.order = 'YXZ';
scene.add(camera);

// post: bloom → grain / vignette / glitch → tone map
const FinalShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, glitch: { value: 0 }, vig: { value: 0.4 }, grain: { value: 0.045 }, aberr: { value: 0.0012 } },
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
      col = mix(col, col * vec3(0.55,1.1,1.25) + 0.04, glitch * 0.75);
      col *= 1.0 - glitch * 0.22 * step(0.5, fract(uv.y * 190.0));
      col *= 1.0 - dot(d,d) * vig * 2.3;
      col += (h(vUv * vec2(1280.,720.)) - 0.5) * grain;
      gl_FragColor = vec4(col, 1.0);
    }`,
};
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.5, 0.65, 0.88);
composer.addPass(bloom);
const finalPass = new ShaderPass(FinalShader);
composer.addPass(finalPass);
composer.addPass(new OutputPass());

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

// ───────────────────────────── materials ─────────────────────────────
const tile = TX.makeTile();
const conc = TX.makeConcrete({ base: 124, seed: 3 });
const concDark = TX.makeConcrete({ base: 92, seed: 9, joints: false });
const tactile = TX.makeTactile();
const steel = TX.makeSteel();
const hazardTex = TX.makeHazard();
const glowTex = TX.makeGlow();

const M = {
  tile: new THREE.MeshStandardMaterial({ map: tile.map, bumpMap: tile.bump, bumpScale: 1.6, roughness: 0.34, envMapIntensity: 1.6 }),
  floor: new THREE.MeshStandardMaterial({ map: conc.map, roughnessMap: conc.rough, bumpMap: conc.bump, bumpScale: 0.6, roughness: 0.82, envMapIntensity: 2.4 }),
  wall: new THREE.MeshStandardMaterial({ map: conc.map, roughnessMap: conc.rough, color: 0x6d7a76, roughness: 0.9 }),
  ceil: new THREE.MeshStandardMaterial({ map: concDark.map, bumpMap: concDark.bump, color: 0x8c9894, roughness: 0.95 }),
  gravel: new THREE.MeshStandardMaterial({ map: concDark.map, bumpMap: concDark.bump, bumpScale: 2, color: 0x3a3c39, roughness: 1 }),
  tactile: new THREE.MeshStandardMaterial({ map: tactile.map, bumpMap: tactile.bump, bumpScale: 3, roughness: 0.55 }),
  steel: new THREE.MeshStandardMaterial({ map: steel.map, bumpMap: steel.bump, bumpScale: 1.2, roughness: 0.42, metalness: 0.85, envMapIntensity: 2 }),
  rail: new THREE.MeshStandardMaterial({ color: 0x77716a, roughness: 0.38, metalness: 0.9, envMapIntensity: 1.5 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.85, metalness: 0.2 }),
  sleeper: new THREE.MeshStandardMaterial({ color: 0x2c2620, roughness: 1 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x5a3b22, roughness: 0.7 }),
  hazard: new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.6 }),
  fixture: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdff5ea, emissiveIntensity: 3.2 }),
  line: new THREE.MeshStandardMaterial({ color: 0xd9d9d0, roughness: 0.5 }),
};
hazardTex.wrapS = hazardTex.wrapT = THREE.RepeatWrapping; hazardTex.repeat.set(24, 1);

// ───────────────────────────── level state ─────────────────────────────
const levelGroup = new THREE.Group(); scene.add(levelGroup);
const ghostGroup = new THREE.Group(); scene.add(ghostGroup);
const colliders = [];            // static AABBs {x0,x1,z0,z1}
let plates = [], gates = [], flicker = [], dust = null, exitZone = null;
let L = LEVELS[0], levelIndex = 0;

const sfx = new Sfx();
const player = { x: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, bob: 0, stepAcc: 0 };
const G = {
  mode: 'menu',                 // menu | play | paused | done
  loop: 1, t: 0, ghosts: [], rec: null, recTick: 0, resetFx: 0, lastSecond: -1, hintT: 0,
  results: [], levelLoops: 0,
};
const keys = Object.create(null);
const ai = { on: false, x: 0, z: 0 };

function clearLevel() {
  for (const g of [levelGroup, ghostGroup]) {
    g.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    g.clear();
  }
  colliders.length = 0; plates = []; gates = []; flicker = []; dust = null; exitZone = null;
}

function add(mesh, x, y, z, parent = levelGroup) { mesh.position.set(x, y, z); parent.add(mesh); return mesh; }
const aabb = (x0, x1, z0, z1) => colliders.push({ x0, x1, z0, z1 });
function plane(w, h, material, x, y, z, ry = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  m.position.set(x, y, z); m.rotation.y = ry; levelGroup.add(m); return m;
}

function buildLevel(idx) {
  clearLevel();
  levelIndex = idx; L = LEVELS[idx];
  const { x0: W0, x1: W1, edge: PX, h: CH } = HALL;
  const len = L.zMax - L.zMin, cz = (L.zMax + L.zMin) / 2;

  // floor slab (platform) + track pit + edge
  add(TX.box(PX - W0, 1.15, len + 2, M.floor), (W0 + PX) / 2, -0.575, cz);
  add(TX.box(W1 - PX, 0.3, len + 2, M.gravel, 1.5), (PX + W1) / 2, -1.35, cz);
  add(TX.box(0.36, 0.03, len, M.tactile, 0.5), PX - 0.2, 0.012, cz);
  add(TX.box(0.1, 0.02, len, M.line, 1), PX - 0.42, 0.011, cz);
  // rails + sleepers
  for (const rx of [PX + 0.85, PX + 2.285]) {
    add(TX.box(0.07, 0.17, len + 2, M.rail, 1), rx, -1.1, cz);
    add(TX.box(0.15, 0.03, len + 2, M.rail, 1), rx, -1.19, cz);
  }
  const nSleep = Math.ceil((len + 2) / 0.72);
  const sl = new THREE.InstancedMesh(new THREE.BoxGeometry(2.3, 0.13, 0.26), M.sleeper, nSleep);
  const mtx = new THREE.Matrix4();
  for (let i = 0; i < nSleep; i++) { mtx.setPosition(PX + 1.57, -1.17, L.zMin - 1 + i * 0.72); sl.setMatrixAt(i, mtx); }
  sl.receiveShadow = true; levelGroup.add(sl);

  // walls: tiled lower, painted band above
  for (const [wx, face] of [[W0 - 0.2, 1], [W1 + 0.2, -1]]) {
    add(TX.box(0.4, 4.1, len + 2, M.tile), wx, 0.55, cz);        // y -1.5..2.6
    add(TX.box(0.4, CH - 2.6, len + 2, M.wall), wx, 2.6 + (CH - 2.6) / 2, cz);
    add(TX.box(0.06, 0.08, len + 2, M.dark), wx + (face > 0 ? 0.2 : -0.2), 2.6, cz);   // trim between tile and paint
  }
  add(TX.box(W1 - W0 + 0.8, 0.6, len + 2, M.ceil), 0, CH + 0.3, cz);       // ceiling slab
  aabb(W0 - 1, W0 + 0.0, L.zMin - 2, L.zMax + 2);                       // left wall
  aabb(PX, PX + 3, L.zMin - 2, L.zMax + 2);                              // track edge
  aabb(W0 - 1, PX + 3, L.zMax, L.zMax + 3);                              // back wall

  // back wall with poster + station sign
  add(TX.box(W1 - W0 + 0.8, 5.2, 0.5, M.tile), 0, 1.1, L.zMax + 0.25);
  add(TX.box(W1 - W0 + 0.8, CH - 2.6, 0.5, M.wall), 0, 2.6 + (CH - 2.6) / 2, L.zMax + 0.25);
  const exitW = 3.6, ex = L.exitX;
  const fz = L.zMin;
  const leftW = (ex - exitW / 2) - (W0 - 0.4), rightW = (W1 + 0.4) - (ex + exitW / 2);
  add(TX.box(leftW, 5.2, 0.5, M.tile), (W0 - 0.4) + leftW / 2, 1.1, fz - 0.25);
  add(TX.box(rightW, 5.2, 0.5, M.tile), (W1 + 0.4) - rightW / 2, 1.1, fz - 0.25);
  add(TX.box(exitW, 1.1, 0.5, M.wall), ex, CH - 0.55, fz - 0.25);
  add(TX.box(0.4, 4.2, 6.5, M.tile), ex - exitW / 2 - 0.2, 1.6, fz - 3.2);
  add(TX.box(0.4, 4.2, 6.5, M.tile), ex + exitW / 2 + 0.2, 1.6, fz - 3.2);
  for (let i = 0; i < 9; i++) add(TX.box(exitW, 0.2 * (i + 1), 0.55, M.floor, 1), ex, 0.1 * (i + 1), fz - 0.6 - i * 0.55);
  add(TX.box(exitW + 0.8, 0.3, 6.5, M.ceil), ex, CH + 0.1, fz - 3.2);
  const sun = plane(exitW + 0.8, 4.4, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.5, 1.25), fog: false }), ex, 2.4, fz - 6.45);
  const sunLight = new THREE.PointLight(0xffe8bd, 90, 18, 1.6); sunLight.position.set(ex, 2.4, fz - 2.5); levelGroup.add(sunLight);
  const sunLight2 = new THREE.PointLight(0xffe8bd, 18, 12, 2); sunLight2.position.set(ex, 1.6, fz + 1.2); levelGroup.add(sunLight2);
  const exitSign = plane(1.8, 0.45, new THREE.MeshBasicMaterial({ map: TX.makeSign('EXIT', { bg: '#07391f', fg: '#7dffb0', w: 512, h: 128 }), fog: false }), ex, CH - 0.55, fz + 0.02);
  exitSign.material.toneMapped = false;
  aabb(ex - exitW / 2, ex + exitW / 2, fz - 1, fz + 0.4);                // keep player short of the stairs
  exitZone = { x0: ex - exitW / 2, x1: ex + exitW / 2, z: fz + 2.4 };
  aabb(W0 - 1, ex - exitW / 2, fz - 3, fz + 0.5);
  aabb(ex + exitW / 2, PX + 3, fz - 3, fz + 0.5);

  // station name signs
  const nameTex = TX.makeSign('ECHO CENTRAL', { sub: '← LINE 7 · TERMINUS →', accent: '#d6a317' });
  for (let z = L.zMax - 5; z > L.zMin + 4; z -= 11) {
    const s = new THREE.MeshStandardMaterial({ map: nameTex, emissive: 0xffffff, emissiveMap: nameTex, emissiveIntensity: 0.55, roughness: 0.4 });
    plane(3.2, 0.8, s, W0 + 0.02, 2.1, z, Math.PI / 2);
    plane(3.2, 0.8, s, W1 - 0.02, 2.1, z + 3, -Math.PI / 2);
  }
  // posters
  let pi = 0;
  for (let z = L.zMax - 9; z > L.zMin + 3; z -= 7) {
    const pm = new THREE.MeshStandardMaterial({ map: TX.makePoster(pi++), roughness: 0.55, emissive: 0xffffff, emissiveIntensity: 0.1 });
    plane(1.15, 1.7, pm, W0 + 0.025, 1.4, z, Math.PI / 2);
    add(TX.box(0.05, 1.8, 1.25, M.dark), W0 + 0.02, 1.4, z).scale.x = 0.5;
  }
  // benches
  for (const bz of [L.zMax - 3.4, (L.zMax + L.zMin) / 2 + 3, L.zMin + 8]) {
    add(TX.box(0.5, 0.06, 2.1, M.wood, 1), W0 + 0.5, 0.46, bz);
    add(TX.box(0.06, 0.5, 2.1, M.wood, 1), W0 + 0.27, 0.78, bz);
    for (const dz of [-0.9, 0.9]) add(TX.box(0.5, 0.45, 0.06, M.steel, 1), W0 + 0.5, 0.22, bz + dz);
    aabb(W0, W0 + 0.8, bz - 1.05, bz + 1.05);
  }
  // ducts and cable trays
  for (const [dx, dy, r] of [[-5.1, 3.15, 0.26], [-4.4, 3.28, 0.14], [2.2, 3.3, 0.18]]) {
    const duct = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len + 1, 14), M.steel);
    duct.rotation.x = Math.PI / 2; duct.castShadow = true; add(duct, dx, dy, cz);
  }
  add(TX.box(0.5, 0.05, len + 1, M.dark, 1), -3.4, 3.5, cz);
  // pillars (solid)
  for (const pz of L.pillars) {
    add(TX.box(0.7, CH, 0.7, M.tile, 1.2), -1.2, CH / 2, pz);
    add(TX.box(0.78, 0.18, 0.78, M.dark, 1), -1.2, 0.09, pz);
    add(TX.box(0.78, 0.4, 0.78, M.wall, 1), -1.2, CH - 0.2, pz);
    aabb(-1.2 - 0.35, -1.2 + 0.35, pz - 0.35, pz + 0.35);
  }

  // lights — fixture rows and real lights
  const spacing = len > 45 ? 7 : 6;
  let n = 0;
  for (let z = L.zMax - 2.5; z > L.zMin + 1.5; z -= spacing, n++) {
    for (const fx of [-1.3, -3.9]) {
      const f = TX.box(2.3, 0.07, 0.22, n === 1 && fx === -1.3 ? M.fixture.clone() : M.fixture, 1);
      f.castShadow = false; add(f, fx, CH - 0.05, z);
      if (n === 1 && fx === -1.3) flicker.push({ mesh: f, light: null });
    }
    let light;
    if (n % 2 === 0) {
      light = new THREE.SpotLight(0xdff2ea, 62, 22, 1.25, 1, 1.6);
      light.position.set(-1.3, CH - 0.2, z); light.target.position.set(-1.3, 0, z - 0.2); levelGroup.add(light.target);
      light.castShadow = n < 8; light.shadow.mapSize.set(1024, 1024); light.shadow.bias = -0.0004; light.shadow.normalBias = 0.03;
    } else {
      light = new THREE.PointLight(0xcfe8dd, 15, 15, 1.7); light.position.set(-1.3, CH - 0.3, z);
    }
    levelGroup.add(light);
    if (flicker.length && !flicker[0].light && n === 1) flicker[0].light = light;
    // pool of light from the platform below the fixture, plus ceiling-mounted speaker/box for detail
    add(TX.box(0.4, 0.3, 0.3, M.dark, 1), -5.2, CH - 0.15, z + 1);
  }
  levelGroup.add(new THREE.HemisphereLight(0x4a6a66, 0x15181a, 0.55));
  const warm = new THREE.PointLight(0xff9a50, 12, 12, 2); warm.position.set(PX + 1.5, 1, cz); levelGroup.add(warm);

  // dust motes in the light
  const N = 420, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { pos[i * 3] = W0 + Math.random() * (PX - W0); pos[i * 3 + 1] = Math.random() * 3.4; pos[i * 3 + 2] = L.zMin + Math.random() * len; }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xcfe6df, size: 0.028, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  levelGroup.add(dust);

  // plates + cables
  for (const p of L.plates) buildPlate(p);
  for (const g of L.gates) buildGate(g);
  for (const g of gates) for (const pid of g.def.needs) {
    const p = plates.find((q) => q.id === pid);
    const zTo = g.def.z + 0.4, zFrom = p.z - 0.55;
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x111, emissive: 0xff7a2a, emissiveIntensity: 1.4, roughness: 0.4 });
    add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.014, zFrom - zTo), cableMat), p.x, 0.008, (zFrom + zTo) / 2);
    p.cables.push(cableMat);
  }
}

function buildPlate(p) {
  const grp = new THREE.Group(); grp.position.set(p.x, 0, p.z); levelGroup.add(grp);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.86, 0.05, 40), M.dark); base.position.y = 0.025; base.receiveShadow = true; grp.add(base);
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.07, 40), M.steel); pad.position.y = 0.075; pad.castShadow = pad.receiveShadow = true; grp.add(pad);
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x111, emissive: 0xff7a2a, emissiveIntensity: 2.4 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.035, 10, 48), ringMat); ring.rotation.x = Math.PI / 2; ring.position.y = 0.055; grp.add(ring);
  const glowMat = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xff7a2a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: true });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), glowMat); glow.rotation.x = -Math.PI / 2; glow.position.y = 0.02; grp.add(glow);
  // plate label
  const lbl = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshBasicMaterial({ map: TX.makeSign(p.id, { bg: 'rgba(0,0,0,0)', fg: '#ffffff', w: 128, h: 128 }), transparent: true, opacity: 0.8 }));
  lbl.rotation.x = -Math.PI / 2; lbl.position.y = 0.112; grp.add(lbl);
  plates.push({ id: p.id, x: p.x, z: p.z, pad, ringMat, glowMat, on: false, amt: 0, cables: [] });
}

function buildGate(def) {
  const { x0: W0, x1: W1, edge: PX } = HALL;
  const grp = new THREE.Group(); grp.position.set(0, 0, def.z); levelGroup.add(grp);
  const panel = TX.box(W1 - W0 + 0.3, 4.6, 0.3, M.steel, 2); panel.position.set(0, 1.1, 0); grp.add(panel);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(W1 - W0 + 0.32, 0.4, 0.34), M.hazard); bar.position.set(0, -1.0, 0); grp.add(bar);
  // fixed header with status display (both sides)
  add(TX.box(W1 - W0 + 0.4, 0.45, 0.62, M.dark, 1), 0, HALL.h - 0.225, def.z);
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96;
  const ctex = new THREE.CanvasTexture(cv); ctex.colorSpace = THREE.SRGBColorSpace;
  const dispMat = new THREE.MeshBasicMaterial({ map: ctex, toneMapped: false });
  for (const s of [1, -1]) {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.36), dispMat);
    d.position.set(-1.2, HALL.h - 0.24, def.z + s * 0.32); if (s < 0) d.rotation.y = Math.PI; levelGroup.add(d);
  }
  const gate = { def, id: def.id, grp, open: 0, target: 0, box: { x0: W0 - 0.5, x1: PX + 0.2, z0: def.z - 0.2, z1: def.z + 0.2 }, cv, ctex, lastKey: '', moveSfx: false };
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

// ───────────────────────────── echoes ─────────────────────────────
function makeGhostMesh(color) {
  const grp = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  mat.color.multiplyScalar(1.6);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.85, 6, 14), mat); body.position.y = 0.85; grp.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 14), mat); head.position.y = 1.52; grp.add(head);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.1), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })); visor.position.set(0, 1.54, -0.14); grp.add(visor);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshBasicMaterial({ map: glowTex, color, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.rotation.x = -Math.PI / 2; halo.position.y = 0.03; grp.add(halo);
  return grp;
}

function addGhost(rec, color) {
  const mesh = makeGhostMesh(color);
  ghostGroup.add(mesh);
  const g = { x: Float32Array.from(rec.x), z: Float32Array.from(rec.z), yaw: Float32Array.from(rec.yaw), mesh, color, pose: { x: 0, z: 0, yaw: 0 } };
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
  for (const g of gates) { g.open = 0; g.target = 0; g.moveSfx = false; }
  for (const p of plates) { p.on = false; p.amt = 0; }
  if (fx) { G.resetFx = 1; sfx.rewind(); }
  updateHud();
}

function commitLoop(reason) {
  if (G.mode !== 'play') return;
  recordTicks();
  if (G.rec.x.length < 2) { resetLoop(false); return; }
  if (G.ghosts.length >= MAX_ECHOES) { const old = G.ghosts.shift(); ghostGroup.remove(old.mesh); }
  const color = GHOST_COLORS[(G.loop - 1) % GHOST_COLORS.length];
  addGhost(G.rec, color);
  G.loop++;
  toast(reason === 'time' ? 'TIME — ECHO SAVED' : 'ECHO SAVED');
  sfx.ghostSpawn();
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

function update(dt) {
  G.t += dt;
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
  if (player.stepAcc > (sprint ? 2.5 : 1.85)) { player.stepAcc = 0; sfx.step(sprint); }

  recordTicks();

  // echoes
  for (const g of G.ghosts) {
    ghostPose(g, T, g.pose);
    g.mesh.position.set(g.pose.x, Math.sin(T * 2.4 + g.color) * 0.025, g.pose.z);
    g.mesh.rotation.y = g.pose.yaw;
  }

  // plates
  const R2 = 0.66 * 0.66;
  for (const p of plates) {
    let on = d2(player.x, player.z, p.x, p.z) < R2;
    if (!on) for (const g of G.ghosts) if (d2(g.pose.x, g.pose.z, p.x, p.z) < R2) { on = true; break; }
    if (on !== p.on) { p.on = on; sfx.plate(on); }
    p.amt += ((on ? 1 : 0) - p.amt) * Math.min(1, dt * 14);
    const c = on ? 0x38ff9c : 0xff7a2a;
    p.ringMat.emissive.setHex(c); p.glowMat.color.setHex(c);
    p.glowMat.opacity = 0.35 + 0.4 * p.amt + (on ? 0 : 0.08 * Math.sin(T * 4));
    p.pad.position.y = 0.075 - 0.035 * p.amt;
    for (const cm of p.cables) cm.emissive.setHex(c);
  }
  // gates
  for (const g of gates) {
    const states = g.def.needs.map((id) => plates.find((p) => p.id === id).on);
    const want = states.every(Boolean) ? 1 : 0;
    if (want !== g.target) { g.target = want; sfx.gate(!!want); }
    g.open += Math.sign(g.target - g.open) * Math.min(Math.abs(g.target - g.open), dt * 1.25);
    g.grp.position.y = g.open * 3.7;
    drawGateDisplay(g, states);
  }

  // exit
  if (exitZone && player.z < exitZone.z && player.x > exitZone.x0 && player.x < exitZone.x1) { completeLevel(); return; }

  // timer
  const left = L.loopTime - T;
  const sec = Math.ceil(left);
  if (sec <= 5 && sec !== G.lastSecond && sec > 0) { sfx.tick(sec <= 3); }
  G.lastSecond = sec;
  if (left <= 0) commitLoop('time');
}
const d2 = (ax, az, bx, bz) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);

// ───────────────────────────── level flow ─────────────────────────────
function startLevel(idx) {
  buildLevel(idx);
  for (const g of G.ghosts) ghostGroup.remove(g.mesh);
  G.ghosts = []; G.loop = 1; G.levelLoops = 0;
  G.mode = 'play';
  resetLoop(false);
  $('hStation').textContent = L.name; $('hTitle').textContent = L.title;
  $('hint').textContent = L.hint; $('hint').style.opacity = 1; G.hintT = 14;
  rebuildPips();
  try { localStorage.setItem('echoloops.level', String(idx)); } catch (e) {}
}

function completeLevel() {
  if (G.mode !== 'play') return;
  G.mode = 'done';
  if (document.pointerLockElement) document.exitPointerLock();
  const loops = G.loop;
  G.results[levelIndex] = loops;
  sfx.win();
  const last = levelIndex >= LEVELS.length - 1;
  $('dTitle').textContent = last ? 'SERVICE RESUMED' : `${L.name} CLEARED`;
  $('dSub').textContent = last ? 'YOU ESCAPED THE LOOP' : L.title.toUpperCase();
  $('dRow').textContent = '👻'.repeat(loops - 1) + '🟩';
  $('dText').textContent = loops === 1 ? 'No echoes needed. Show-off.' : `${loops - 1} echo${loops > 2 ? 'es' : ''} helped you through in ${loops} loops.`;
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
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas || G.mode !== 'play') return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch - e.movementY * 0.0022));
});
function lockPointer() {
  try { const r = canvas.requestPointerLock?.(); if (r && r.catch) r.catch(() => {}); } catch (e) {}
}
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) { $('pauseCard').classList.remove('on'); }
  else if (G.mode === 'play') { G.mode = 'paused'; $('pauseCard').classList.add('on'); }
});
function resume() {
  sfx.init();
  $('pauseCard').classList.remove('on');
  G.mode = 'play'; lockPointer();
}
$('btnResume').onclick = resume;
$('pauseCard').addEventListener('click', (e) => { if (e.target.id === 'pauseCard') resume(); });
$('btnStart').onclick = () => {
  sfx.init();
  $('startCard').classList.remove('on'); $('hud').classList.add('on');
  startLevel(savedLevel());
  lockPointer();
};
$('btnNew').onclick = () => { try { localStorage.setItem('echoloops.level', '0'); } catch (e) {} $('btnStart').click(); };
$('btnNext').onclick = () => {
  $('doneCard').classList.remove('on');
  const next = levelIndex >= LEVELS.length - 1 ? 0 : levelIndex + 1;
  if (next === 0) G.results = [];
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
  if (s > 0) { $('btnStart').textContent = `CONTINUE · PLATFORM ${s + 1}`; $('btnNew').style.display = 'inline-block'; }
} catch (e) {}

// ───────────────────────────── frame loop ─────────────────────────────
let lastNow = performance.now();
let frameAvg = 16, slowFor = 0;
// build a backdrop level so the menu has something behind it
buildLevel(savedLevel());
camera.position.set(0.5, 1.7, L.zMax - 3); camera.rotation.set(0, 0, 0);

function frame() {
  requestAnimationFrame(frame);
  const nowMs = performance.now();
  const dt = Math.min((nowMs - lastNow) / 1000, 0.05); lastNow = nowMs;
  const time = nowMs / 1000;

  if (G.mode === 'play') update(dt);

  // camera
  if (G.mode === 'menu') {
    camera.position.set(0.5 + Math.sin(time * 0.2) * 0.6, 1.7, L.zMax - 3 - ((time * 0.6) % 6));
    camera.rotation.set(0, Math.sin(time * 0.17) * 0.25, 0);
  } else {
    const bobY = Math.sin(player.bob * 2) * 0.03 * Math.min(1, Math.hypot(player.vx, player.vz) / 3);
    camera.position.set(player.x, EYE + bobY, player.z);
    camera.rotation.set(player.pitch, player.yaw, Math.sin(player.bob) * 0.004);
  }

  // ambient animation
  for (const f of flicker) {
    const on = Math.sin(time * 37) * Math.sin(time * 11.3) > -0.55 || Math.sin(time * 0.7) < 0.5;
    const v = on ? 1 : 0.12;
    f.mesh.material.emissiveIntensity = 3.2 * v;
    if (f.light) f.light.intensity = (f.light.isSpotLight ? 62 : 15) * (0.35 + 0.65 * v);
  }
  if (dust) {
    const a = dust.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) {
      a.array[i * 3 + 1] += Math.sin(time * 0.6 + i) * 0.0009; a.array[i * 3] += Math.cos(time * 0.4 + i * 1.7) * 0.0008;
    }
    a.needsUpdate = true;
  }

  G.resetFx = Math.max(0, G.resetFx - dt * 2.4);
  finalPass.uniforms.glitch.value = G.resetFx * G.resetFx;
  finalPass.uniforms.time.value = time % 100;
  if (G.mode === 'play') {
    updateHud();
    if (G.hintT > 0) { G.hintT -= dt; if (G.hintT <= 0) $('hint').style.opacity = 0; }
  }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0; }

  composer.render();

  // adaptive resolution: back off if the GPU can't keep up
  frameAvg += (dt * 1000 - frameAvg) * 0.05;
  if (frameAvg > 30 && pixelRatio > 0.75) { slowFor += dt; if (slowFor > 2) { pixelRatio = Math.max(0.75, pixelRatio - 0.25); resize(); slowFor = 0; frameAvg = 16; } } else slowFor = 0;
}
frame();

// test / debug hook
window.__echo = {
  G, player, plates: () => plates, gates: () => gates, update, commitLoop, restartLevel, startLevel,
  walkTo(x, z) { ai.on = true; ai.x = x; ai.z = z; }, stopWalk() { ai.on = false; },
  keys, LEVELS, setMode: (m) => { G.mode = m; },
};
