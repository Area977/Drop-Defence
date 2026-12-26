// Drop Defence v3.0 — Sunny Outdoor Storybook Meadow Environment (Fat Princess Adventures style)
import * as THREE from 'three';
import { createRng } from '../core/sim.js';
import { createStorybookRock, createStorybookTree } from './meshes.js';

function stdMat(color, roughness = 0.86, metalness = 0.0, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
    ...extra,
  });
}

function createLowPolyCloud(rng) {
  const g = new THREE.Group();
  const mat = stdMat(0xffffff, 0.92, 0.0);
  const puffs = 3 + Math.floor(rng() * 3);
  for (let i = 0; i < puffs; i++) {
    const r = 1.15 + rng() * 0.75;
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), mat);
    m.scale.set(1.3, 0.45, 0.95);
    m.position.set((i - puffs / 2) * 1.45, (rng() - 0.5) * 0.22, (rng() - 0.5) * 0.7);
    g.add(m);
  }
  return g;
}

function createFlowerTuft(rng) {
  const colors = [0xff8fab, 0xffe066, 0xffffff, 0xffad66];
  const g = new THREE.Group();
  const col = colors[Math.floor(rng() * colors.length)];
  const mat = stdMat(col, 0.7, 0.0);
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), mat);
    b.position.set((rng() - 0.5) * 0.34, 0.09, (rng() - 0.5) * 0.34);
    g.add(b);
  }
  return g;
}

/**
 * Build a bright, sunlit outdoor meadow valley with rolling hills, winding brook,
 * wooden fence accents, and real obstacle trees & rocks inside the playable grid.
 */
export function buildOutdoorEnvironment(state, gridToWorld) {
  const { cols, rows, obstacles, spawns } = state;
  const rng = createRng((state.seed ^ 0x9b4f1) >>> 0);
  const group = new THREE.Group();
  const clouds = [];

  const halfW = cols * 0.5;
  const halfD = rows * 0.5;

  // 1. Expansive sunlit outdoor meadow floor stretching toward the horizon
  const meadowFloor = new THREE.Mesh(
    new THREE.CircleGeometry(95, 36),
    stdMat(0x5fa649, 0.95, 0.0)
  );
  meadowFloor.rotation.x = -Math.PI / 2;
  meadowFloor.position.y = -0.18;
  meadowFloor.receiveShadow = true;
  group.add(meadowFloor);

  // Subtle recessed earth bed under battlefield checkerboard (top at -0.085 -> zero z-fighting with tiles at y = 0.0)
  const earthBed = new THREE.Mesh(
    new THREE.BoxGeometry(cols + 0.5, 0.19, rows + 0.5),
    stdMat(0x9c7b52, 0.9, 0.0)
  );
  earthBed.position.set(0, -0.18, 0); // top at -0.085
  earthBed.receiveShadow = true;
  group.add(earthBed);

  // 2. Winding turquoise storybook brook curving outside West/South-West countryside
  const brookMat = stdMat(0x4cbde8, 0.25, 0.08);
  const brookPts = [
    [-halfW - 5.2, -halfD - 7.5],
    [-halfW - 4.2, -halfD - 1.5],
    [-halfW - 5.8, 0.5],
    [-halfW - 4.5, halfD + 4.2],
    [-halfW - 1.5, halfD + 7.5],
  ];
  for (let i = 0; i < brookPts.length - 1; i++) {
    const [x1, z1] = brookPts[i];
    const [x2, z2] = brookPts[i + 1];
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const seg = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, len), brookMat);
    seg.position.set((x1 + x2) / 2, -0.16, (z1 + z2) / 2);
    seg.rotation.y = Math.atan2(dx, dz);
    group.add(seg);
  }
  // Smooth round bend caps at every brook waypoint so segments connect seamlessly
  const jointGeo = new THREE.CylinderGeometry(1.1, 1.1, 0.08, 12);
  for (const [bx, bz] of brookPts) {
    const joint = new THREE.Mesh(jointGeo, brookMat);
    joint.position.set(bx, -0.16, bz);
    group.add(joint);
  }
  const isNearBrook = (x, z, pad = 2.0) => {
    for (let i = 0; i < brookPts.length - 1; i++) {
      const [x1, z1] = brookPts[i];
      const [x2, z2] = brookPts[i + 1];
      const vx = x2 - x1;
      const vz = z2 - z1;
      const lenSq = vx * vx + vz * vz || 1;
      const t = Math.max(0, Math.min(1, ((x - x1) * vx + (z - z1) * vz) / lenSq));
      const px = x1 + t * vx;
      const pz = z1 + t * vz;
      if (Math.hypot(x - px, z - pz) < pad) return true;
    }
    return false;
  };

  // 3. Playable checkerboard sunlit grass tiles (top cleanly at y = 0.0, NO bonus pedestals)
  const tileGeo = new THREE.BoxGeometry(0.96, 0.16, 0.96);
  const grassA = stdMat(0x73b853, 0.88, 0.0);
  const grassB = stdMat(0x65a846, 0.88, 0.0);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tile = new THREE.Mesh(tileGeo, (r + c) % 2 === 0 ? grassA : grassB);
      tile.position.copy(gridToWorld(c, r, -0.08)); // top = 0.0
      tile.receiveShadow = true;
      group.add(tile);
    }
  }

  // 4. Real Gameplay Obstacles (trees & rocks inside the playable grid!)
  for (const o of obstacles) {
    const p = gridToWorld(o.col, o.row, 0);
    if (o.kind === 'tree') {
      const tree = createStorybookTree(rng, 0.92, rng() < 0.55 ? 'oak' : 'pine');
      tree.position.set(p.x, 0, p.z);
      group.add(tree);
    } else {
      const rock = createStorybookRock(rng, 0.98);
      rock.position.set(p.x, 0, p.z);
      group.add(rock);
    }
  }

  // 5. Storybook low sandstone border curbs & timber corner fence posts
  const curbMat = stdMat(0xd4c2a3, 0.84, 0.0);
  const fenceWood = stdMat(0x8a5d36, 0.86, 0.0);

  const westCurb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, rows + 0.5), curbMat);
  westCurb.position.set(-halfW - 0.16, -0.02, 0);
  westCurb.castShadow = true;
  westCurb.receiveShadow = true;
  const eastCurb = westCurb.clone();
  eastCurb.position.x = halfW + 0.16;
  const southCurb = new THREE.Mesh(new THREE.BoxGeometry(cols + 0.64, 0.2, 0.28), curbMat);
  southCurb.position.set(0, -0.05, halfD + 0.16); // kept low on South edge
  southCurb.receiveShadow = true;
  group.add(westCurb, eastCurb, southCurb);

  for (const [px, pz] of [
    [-halfW - 0.2, -halfD - 0.2],
    [halfW + 0.2, -halfD - 0.2],
    [-halfW - 0.2, halfD + 0.2],
    [halfW + 0.2, halfD + 0.2],
  ]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.58, 0.46), fenceWood);
    post.position.set(px, 0.16, pz);
    post.castShadow = true;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.24, 4), stdMat(0x2e70db, 0.6, 0.05));
    cap.position.set(px, 0.56, pz);
    cap.rotation.y = Math.PI / 4;
    group.add(post, cap);
  }

  // 6. Warm dirt siege roads leading South from North enemy war-gates
  const roadMat = stdMat(0xc9a977, 0.92, 0.0);
  for (const s of spawns) {
    const p = gridToWorld(s.col, s.row, 0);
    const road = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 9.5), roadMat);
    road.position.set(p.x, -0.15, p.z - 5.2);
    road.receiveShadow = true;
    group.add(road);
  }

  // 7. Distant rolling green Low-Poly hills framing the outdoor valley
  const hillColors = [0x4c913d, 0x5ba346, 0x6ab350, 0x468539];
  const hillRing = [
    [-22, -22, 10, 4.8], [-8, -26, 12, 5.6], [9, -25, 11, 5.2], [23, -20, 10, 4.4],
    [-26, -4, 9, 3.8], [26, -2, 10, 4.2], [-25, 12, 8.5, 3.2], [25, 14, 9, 3.0],
    [-12, -32, 14, 6.8], [14, -33, 13, 6.2],
  ];
  for (const [hx, hz, r, h] of hillRing) {
    const hill = new THREE.Mesh(
      new THREE.DodecahedronGeometry(r, 0),
      stdMat(hillColors[Math.floor(rng() * hillColors.length)], 0.94, 0.0)
    );
    hill.position.set(hx, -0.8, hz);
    hill.scale.set(1.2, h / r, 1.0);
    hill.rotation.y = rng() * Math.PI;
    hill.receiveShadow = true;
    group.add(hill);
  }

  // 8. Surrounding storybook oak & pine clusters + wildflowers + boulders (avoid brook & keep South sightline clear!)
  const sceneryTrees = [];
  for (let x = -halfW - 4.5; x <= halfW + 4.5; x += 2.2) {
    if (Math.abs(x - gridToWorld(spawns[0].col, 0).x) < 1.6) continue;
    if (spawns[1] && Math.abs(x - gridToWorld(spawns[1].col, 0).x) < 1.6) continue;
    sceneryTrees.push([x + (rng() - 0.5) * 0.7, -halfD - 2.3 - rng() * 3.8, 0.95 + rng() * 0.5]);
  }
  for (let z = -halfD - 1.0; z <= halfD + 1.5; z += 2.5) {
    sceneryTrees.push([-halfW - 2.0 - rng() * 1.4, z + (rng() - 0.5) * 0.7, 0.85 + rng() * 0.45]);
    sceneryTrees.push([halfW + 2.0 + rng() * 2.8, z + (rng() - 0.5) * 0.7, 0.88 + rng() * 0.5]);
  }
  sceneryTrees.push([-halfW - 3.2, halfD + 2.8, 0.78]);
  sceneryTrees.push([halfW + 3.2, halfD + 2.8, 0.78]);

  for (const [tx, tz, ts] of sceneryTrees) {
    if (isNearBrook(tx, tz, 2.2)) continue;
    const t = createStorybookTree(rng, ts, 'auto');
    t.position.set(tx, -0.18, tz);
    group.add(t);
  }

  for (let i = 0; i < 24; i++) {
    const angle = rng() * Math.PI * 2;
    const rad = Math.max(halfW, halfD) + 1.2 + rng() * 3.8;
    const fx = Math.cos(angle) * rad;
    const fz = Math.sin(angle) * rad;
    if (isNearBrook(fx, fz, 1.8)) continue;
    const tuft = createFlowerTuft(rng);
    tuft.position.set(fx, -0.18, fz);
    group.add(tuft);
  }
  for (let i = 0; i < 10; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const bx = side * (halfW + 1.8 + rng() * 3.2);
    const bz = (rng() - 0.5) * (rows + 4);
    if (isNearBrook(bx, bz, 2.1)) continue;
    const b = createStorybookRock(rng, 0.65 + rng() * 0.55);
    b.position.set(bx, -0.18, bz);
    group.add(b);
  }

  // 9. Fluffy white outdoor clouds drifting peacefully along the outer sky rim
  for (let i = 0; i < 6; i++) {
    const cloud = createLowPolyCloud(rng);
    const a = (i / 6) * Math.PI * 2;
    const dist = 25 + rng() * 6;
    cloud.position.set(Math.cos(a) * dist, 5.4 + rng() * 2.0, Math.sin(a) * dist - 10);
    group.add(cloud);
    clouds.push({
      mesh: cloud,
      speed: 0.42 + rng() * 0.3,
    });
  }

  return {
    group,
    update(dt) {
      for (const c of clouds) {
        c.mesh.position.x += c.speed * dt;
        if (c.mesh.position.x > 34) c.mesh.position.x = -34;
      }
    },
  };
}
