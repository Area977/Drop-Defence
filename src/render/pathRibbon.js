// Drop Defence v3.0 — Fiber-optic traveling light path ribbon (GLSL ShaderMaterial)
import * as THREE from 'three';

const VERT_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAG_SHADER = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uSpeed;
uniform float uSpacing;
uniform float uPulseLen;
uniform vec3 uBaseColor;
uniform vec3 uPulseColor;
uniform float uOpacity;
varying vec2 vUv;

void main() {
  float across = abs(vUv.y);
  float coreMask = 1.0 - smoothstep(0.0, 0.40, across);
  float glowMask = 1.0 - smoothstep(0.0, 1.0, across);

  // Forward-moving light packet from spawn (vUv.x = 0) toward core (vUv.x = L)
  float leadRamp = 0.28;
  float d = mod(uTime * uSpeed - vUv.x + leadRamp, uSpacing);
  float lead = smoothstep(0.0, leadRamp, d);
  float tail = 1.0 - smoothstep(leadRamp, leadRamp + uPulseLen, d);
  float pulse = lead * tail;

  // Secondary gentle traveling shimmer for fiber-optic depth
  float d2 = mod(uTime * uSpeed * 0.5 - vUv.x, uSpacing);
  float subGlow = (1.0 - smoothstep(0.0, 1.6, d2)) * 0.22;

  vec3 cableCol = uBaseColor * (0.28 * glowMask + 0.42 * coreMask);
  vec3 headTint = mix(uBaseColor, uPulseColor, clamp(pulse * 0.85 + coreMask * 0.45, 0.0, 1.0));
  vec3 pulseCol = headTint * (pulse * (0.75 * glowMask + 1.35 * coreMask) + subGlow * coreMask);

  vec3 col = cableCol + pulseCol;
  float alpha = clamp((0.24 * glowMask + 0.36 * coreMask) + pulse * (0.78 * glowMask + 0.22 * coreMask), 0.0, 1.0) * uOpacity;
  gl_FragColor = vec4(col, alpha);
}
`;

/**
 * Convert grid polyline into rounded world-space points at yHeight using
 * quadratic Bezier corner bevels (r = 0.24 cells) so light ribbons turn smoothly.
 */
export function buildRoundedPath(gridPoints, gridToWorld, yHeight, cornerRadius = 0.24) {
  if (!gridPoints || gridPoints.length < 2) return [];
  const raw = gridPoints.map((p) => gridToWorld(p.col, p.row, yHeight));
  const out = [raw[0].clone()];

  for (let i = 1; i < raw.length - 1; i++) {
    const prev = raw[i - 1];
    const curr = raw[i];
    const next = raw[i + 1];

    const vIn = new THREE.Vector3().subVectors(curr, prev);
    const vOut = new THREE.Vector3().subVectors(next, curr);
    const lenIn = vIn.length();
    const lenOut = vOut.length();
    if (lenIn < 1e-4 || lenOut < 1e-4) continue;

    vIn.divideScalar(lenIn);
    vOut.divideScalar(lenOut);

    // Straight segment -> no bevel needed
    if (vIn.dot(vOut) > 0.999) {
      out.push(curr.clone());
      continue;
    }

    const r = Math.min(cornerRadius, lenIn * 0.45, lenOut * 0.45);
    const pStart = curr.clone().addScaledVector(vIn, -r);
    const pEnd = curr.clone().addScaledVector(vOut, r);

    out.push(pStart);
    const segs = 3;
    for (let s = 1; s < segs; s++) {
      const t = s / segs;
      const omt = 1 - t;
      const px = omt * omt * pStart.x + 2 * omt * t * curr.x + t * t * pEnd.x;
      const pz = omt * omt * pStart.z + 2 * omt * t * curr.z + t * t * pEnd.z;
      out.push(new THREE.Vector3(px, yHeight, pz));
    }
    out.push(pEnd);
  }

  out.push(raw[raw.length - 1].clone());
  return out;
}

/**
 * Build a flat XZ ribbon strip BufferGeometry with exact arc-length UV.x
 * and lateral UV.y in [-1, 1], with clamped miter normals to avoid spikes.
 */
export function buildRibbonGeometry(worldPoints, halfWidth = 0.14) {
  if (!worldPoints || worldPoints.length < 2) return null;

  const n = worldPoints.length;
  const positions = new Float32Array(n * 2 * 3);
  const uvs = new Float32Array(n * 2 * 2);
  const indices = new Uint32Array((n - 1) * 6);

  const dirPrev = new THREE.Vector3();
  const dirNext = new THREE.Vector3();
  const nPrev = new THREE.Vector3();
  const nNext = new THREE.Vector3();
  const miter = new THREE.Vector3();

  let arcLen = 0;

  for (let i = 0; i < n; i++) {
    const p = worldPoints[i];
    if (i > 0) {
      arcLen += p.distanceTo(worldPoints[i - 1]);
    }

    if (i === 0) {
      dirNext.subVectors(worldPoints[1], p).setY(0).normalize();
      miter.set(-dirNext.z, 0, dirNext.x);
    } else if (i === n - 1) {
      dirPrev.subVectors(p, worldPoints[n - 2]).setY(0).normalize();
      miter.set(-dirPrev.z, 0, dirPrev.x);
    } else {
      dirPrev.subVectors(p, worldPoints[i - 1]).setY(0);
      dirNext.subVectors(worldPoints[i + 1], p).setY(0);
      if (dirPrev.lengthSq() > 1e-8) dirPrev.normalize();
      if (dirNext.lengthSq() > 1e-8) dirNext.normalize();
      nPrev.set(-dirPrev.z, 0, dirPrev.x);
      nNext.set(-dirNext.z, 0, dirNext.x);
      miter.addVectors(nPrev, nNext);
      const mLenSq = miter.lengthSq();
      if (mLenSq < 1e-6) {
        miter.copy(nNext);
      } else {
        miter.normalize();
        const denom = Math.max(0.55, miter.dot(nNext));
        const scale = Math.min(1.6, 1 / denom);
        miter.multiplyScalar(scale);
      }
    }

    const baseV = i * 2;
    positions[baseV * 3] = p.x - miter.x * halfWidth;
    positions[baseV * 3 + 1] = p.y;
    positions[baseV * 3 + 2] = p.z - miter.z * halfWidth;

    positions[(baseV + 1) * 3] = p.x + miter.x * halfWidth;
    positions[(baseV + 1) * 3 + 1] = p.y;
    positions[(baseV + 1) * 3 + 2] = p.z + miter.z * halfWidth;

    uvs[baseV * 2] = arcLen;
    uvs[baseV * 2 + 1] = -1.0;

    uvs[(baseV + 1) * 2] = arcLen;
    uvs[(baseV + 1) * 2 + 1] = 1.0;

    if (i < n - 1) {
      const a = baseV;
      const b = baseV + 1;
      const c = baseV + 2;
      const d = baseV + 3;
      const idx = i * 6;
      indices[idx] = a;
      indices[idx + 1] = b;
      indices[idx + 2] = c;
      indices[idx + 3] = b;
      indices[idx + 4] = d;
      indices[idx + 5] = c;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

export class FiberPathLayer {
  constructor({
    yHeight = 0.06,
    halfWidth = 0.145,
    speed = 2.2,
    spacing = 4.8,
    pulseLen = 2.2,
    baseColor = 0xd98a2b,
    pulseColor = 0xfff5cc,
    opacity = 0.95,
  } = {}) {
    this.yHeight = yHeight;
    this.halfWidth = halfWidth;
    this.baseOpacity = opacity;
    this.group = new THREE.Group();

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT_SHADER,
      fragmentShader: FRAG_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uSpeed: { value: speed },
        uSpacing: { value: spacing },
        uPulseLen: { value: pulseLen },
        uBaseColor: { value: new THREE.Color(baseColor) },
        uPulseColor: { value: new THREE.Color(pulseColor) },
        uOpacity: { value: opacity },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
    });
  }

  setPaths(paths, gridToWorld) {
    while (this.group.children.length > 0) {
      const child = this.group.children.pop();
      if (child.geometry) child.geometry.dispose();
    }
    if (!paths || paths.length === 0) return;

    for (const sp of paths) {
      const rounded = buildRoundedPath(sp.points, gridToWorld, this.yHeight, 0.24);
      const geo = buildRibbonGeometry(rounded, this.halfWidth);
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, this.material);
      mesh.renderOrder = this.yHeight > 0.09 ? 3 : 2;
      this.group.add(mesh);
    }
  }

  setOpacity(value) {
    this.material.uniforms.uOpacity.value = value;
  }

  resetOpacity() {
    this.material.uniforms.uOpacity.value = this.baseOpacity;
  }

  update(elapsed) {
    this.material.uniforms.uTime.value = elapsed % 10000.0;
  }

  dispose() {
    while (this.group.children.length > 0) {
      const child = this.group.children.pop();
      if (child.geometry) child.geometry.dispose();
    }
    this.material.dispose();
  }
}
