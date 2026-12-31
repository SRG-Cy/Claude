// Effects toolbox: physical light units, subsurface scattering, GPU particles, motion blur.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// ───────────────────────────── 5. physical light units ─────────────────────────────
// Everything in the scene is authored in real photometric units (candela, nits, lux) and a
// camera-style exposure (EV100) maps it to the display, exactly like a real camera would.
export const EV100 = 4.8;
export const EXPOSURE = 1 / (1.2 * Math.pow(2, EV100));          // saturation-based exposure
export const nits = (displayValue) => displayValue / EXPOSURE;   // "this bright on screen" → luminance
export const lumensToCandela = (lm) => lm / (4 * Math.PI);        // isotropic point source
export const spotCandela = (lm, angle) => lm / (2 * Math.PI * (1 - Math.cos(angle / 2)));
export const rectNits = (lm, w, h) => lm / (Math.PI * w * h);     // Lambertian panel luminance

// ───────────────────────────── 4. subsurface scattering ─────────────────────────────
/**
 * Adds a thickness-based translucency term to a MeshStandard/PhysicalMaterial.
 *  - back-lit translucency (light bleeding through thin parts, "Frostbite" style)
 *  - rim/thin-edge glow, standing in for light scattered under the surface
 */
export function applySSS(material, { color = 0x66ffee, power = 3, distortion = 0.4, scale = 2.5, glow = 0.15, rim = 1.0, glowColor = null } = {}) {
  const u = {
    sssColor: { value: new THREE.Color(color) },
    sssGlow: { value: new THREE.Color(glowColor ?? color).multiplyScalar(glow) },
    sssPower: { value: power }, sssDistortion: { value: distortion }, sssScale: { value: scale }, sssRim: { value: rim },
  };
  material.userData.sss = u;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    const anchor = 'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );';
    const chunk = THREE.ShaderChunk.lights_physical_pars_fragment;
    if (!chunk.includes(anchor)) console.warn('SSS anchor not found; subsurface term disabled');
    const patched = chunk.replace(anchor, anchor + `
      {
        vec3 sssH = normalize( directLight.direction + geometryNormal * sssDistortion );
        float sssBack = pow( saturate( dot( geometryViewDir, - sssH ) ), sssPower ) * sssScale;
        float sssThin = 0.25 + ( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ) );
        reflectedLight.directDiffuse += directLight.color * sssBack * sssThin * sssColor;
      }`);
    shader.fragmentShader = 'uniform vec3 sssColor, sssGlow; uniform float sssPower, sssDistortion, sssScale, sssRim;\n' + shader.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', patched)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          float sssNV = saturate( dot( normalize( normal ), normalize( vViewPosition ) ) );
          totalEmissiveRadiance += sssGlow * ( 0.35 + sssRim * pow( 1.0 - sssNV, 2.0 ) * 2.2 );
        }`);
  };
  material.customProgramCacheKey = () => 'sss';
  return material;
}

// ───────────────────────────── 6. particles ─────────────────────────────
const PARTICLE_VS = /* glsl */`
  attribute float aSize; attribute vec4 aColor; varying vec4 vColor; uniform float uScale;
  void main(){
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * uScale / max(0.1, -mv.z), 0.0, 256.0);
  }`;
const PARTICLE_FS = /* glsl */`
  varying vec4 vColor;
  void main(){
    vec2 p = gl_PointCoord - 0.5; float d = dot(p, p) * 4.0;
    float a = smoothstep(1.0, 0.0, d); a *= a;
    gl_FragColor = vec4(vColor.rgb, vColor.a * a);
    if (gl_FragColor.a < 0.004) discard;
  }`;

/** Pooled CPU-simulated, GPU-drawn soft particles. */
export class Particles {
  constructor(max, { additive = true, gravity = 0, drag = 0 } = {}) {
    this.max = max; this.gravity = gravity; this.drag = drag; this.next = 0;
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.size = new Float32Array(max);
    this.vel = new Float32Array(max * 3); this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.base = new Float32Array(max * 4); this.size0 = new Float32Array(max); this.grow = new Float32Array(max);
    for (let i = 0; i < max; i++) this.pos[i * 3 + 1] = -999;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.uniforms = { uScale: { value: 600 } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: PARTICLE_VS, fragmentShader: PARTICLE_FS,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    }));
    this.points.frustumCulled = false;
  }

  emit({ x, y, z, vx = 0, vy = 0, vz = 0, life = 1, size = 0.1, grow = 0, r = 1, g = 1, b = 1, a = 1 }) {
    const i = this.next; this.next = (this.next + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = this.maxLife[i] = life; this.size0[i] = size; this.grow[i] = grow;
    this.base[i * 4] = r; this.base[i * 4 + 1] = g; this.base[i * 4 + 2] = b; this.base[i * 4 + 3] = a;
  }

  update(dt, fovScale) {
    this.uniforms.uScale.value = fovScale;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.col[i * 4 + 3] = 0; continue; }
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.col[i * 4 + 3] = 0; this.size[i] = 0; continue; }
      const k = 1 - this.life[i] / this.maxLife[i];
      const dr = Math.exp(-this.drag * dt);
      this.vel[i * 3] *= dr; this.vel[i * 3 + 2] *= dr; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * dr - this.gravity * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const fade = Math.min(1, k * 8) * (1 - k) * (1 - k);                       // quick in, slow out
      this.col[i * 4] = this.base[i * 4]; this.col[i * 4 + 1] = this.base[i * 4 + 1]; this.col[i * 4 + 2] = this.base[i * 4 + 2];
      this.col[i * 4 + 3] = this.base[i * 4 + 3] * fade;
      this.size[i] = this.size0[i] + this.grow[i] * k;
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.aColor.needsUpdate = a.aSize.needsUpdate = true;
  }

  clear() { this.life.fill(0); }
}

// ───────────────────────────── 7. motion blur ─────────────────────────────
/**
 * Camera motion blur using the depth buffer: every pixel is reprojected with last frame's
 * view-projection matrix, so near geometry smears more than far geometry (real parallax).
 * `rewind` adds a radial + rotational smear for the time-rewind effect.
 */
export class MotionBlurPass extends Pass {
  constructor(camera) {
    super();
    this.camera = camera; this.strength = 1; this.rewind = 0;
    this.vp = new THREE.Matrix4(); this.prevVp = new THREE.Matrix4(); this.last = new THREE.Matrix4(); this.inv = new THREE.Matrix4();
    this.hasPrev = false; this.teleported = true;
    this.material = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, invVP: { value: this.inv }, prevVP: { value: this.prevVp }, strength: { value: 1 }, rewind: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform sampler2D tDiffuse, tDepth; uniform mat4 invVP, prevVP; uniform float strength, rewind; varying vec2 vUv;
        void main(){
          float depth = texture2D(tDepth, vUv).x;
          vec4 ndc = vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
          vec4 w = invVP * ndc; w /= w.w;
          vec4 pc = prevVP * w; pc /= pc.w;
          vec2 vel = (vUv - (pc.xy * 0.5 + 0.5)) * strength;
          vec2 c = vUv - 0.5;
          vel += rewind * (c * 0.45 + vec2(-c.y, c.x) * 0.22);                // zoom + twist on rewind
          float l = length(vel); float maxL = 0.06 + rewind * 0.18;
          if (l > maxL) vel *= maxL / l;
          vec3 acc = vec3(0.0); const int N = 10;
          for (int i = 0; i < N; i++) {
            float t = float(i) / float(N - 1) - 0.5;
            acc += texture2D(tDiffuse, clamp(vUv + vel * t, 0.001, 0.999)).rgb;
          }
          gl_FragColor = vec4(acc / float(N), 1.0);
        }`,
    });
    this.fsQuad = new FullScreenQuad(this.material);
  }

  /** call once per frame after the camera pose is final, before composer.render() (even when the pass is skipped) */
  updateMatrices() {
    this.camera.updateMatrixWorld();
    this.vp.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    if (!this.hasPrev || this.teleported) this.prevVp.copy(this.vp); // no streak across a teleport
    else this.prevVp.copy(this.last);
    this.last.copy(this.vp);
    this.inv.copy(this.vp).invert();
    this.material.uniforms.prevVP.value = this.prevVp;
    this.hasPrev = true; this.teleported = false;
  }

  render(renderer, writeBuffer, readBuffer) {
    const u = this.material.uniforms;
    u.tDiffuse.value = readBuffer.texture; u.tDepth.value = readBuffer.depthTexture;
    u.strength.value = this.strength; u.rewind.value = this.rewind;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.fsQuad.render(renderer);
  }

  dispose() { this.material.dispose(); this.fsQuad.dispose(); }
}

/** Camera exposure as a pass, so bloom sees post-exposure values. */
export const ExposureShader = {
  uniforms: { tDiffuse: { value: null }, exposure: { value: EXPOSURE } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; uniform float exposure; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb * exposure, 1.0); }',
};
