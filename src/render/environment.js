// Drop Defence v3.0 — Refined 2.5D Low-Poly Floating Highland Island (Emberward × Thronefall)
import * as THREE from 'three';
import { BONUS, CELL } from '../core/constants.js';
import { cellIndex } from '../core/pathfinding.js';
import { createRng } from '../core/sim.js';
import { createBonusCrystalMesh } from './meshes.js';

function stdMat(color, roughness = 0.85, metalness = 0.0, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
    ...extra,
  });
}

function createPineTree(rng, scale = 1) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.14, 0.5, 5),
    stdMat(0x5c4028, 0.9, 0.0)
  );
  trunk.position.y = 0.25;
  trunk.castShadow = true;
  g.add(trunk);

  const greens = [0x2d5e42, 0x37704e, 0x428258];
  const mat = stdMat(greens[Math.floor(rng() * greens.length)], 0.88, 0.0);
  const tiers = [
    [0.54, 0.85, 0.72],
    [0.42, 0.72, 1.18],
    [0.28, 0.58, 1.56],
  ];
  for (const [r, h, y] of tiers) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), mat);
    cone.position.y = y;
    cone.rotation.y = rng() * Math.PI;
    cone.castShadow = true;
    cone.receiveShadow = true;
    g.add(cone);
  }
  g.scale.setScalar(scale);
  return g;
}

function createBrazier() {
  const g = new THREE.Group();
  const stand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.24, 0.48, 6),
    stdMat(0x3a3d47, 0.45, 0.65)
  );
  stand.position.y = 0.24;
  stand.castShadow = true;
  const bowl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.16, 0.16, 6),
    stdMat(0x474a54, 0.4, 0.7)
  );
  bowl.position.y = 0.52;
  bowl.castShadow = true;
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.2, 0.46, 5),
    stdMat(0xffd06a, 0.2, 0.0, { emissive: 0xff6a1a, emissiveIntensity: 1.9 })
  );
  flame.position.y = 0.74;
  g.add(stand, bowl, flame);
  return { group: g, flame };
}

function createBanner() {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.05, 1.65, 5),
    stdMat(0x5a422b, 0.85, 0.0)
  );
  pole.position.y = 0.825;
  pole.castShadow = true;
  const finial = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.09, 0),
    stdMat(0xd4a64a, 0.35, 0.72)
  );
  finial.position.y = 1.68;
  const cloth = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.68, 0.04),
    stdMat(0x3a7de0, 0.72, 0.0)
  );
  cloth.position.set(0.25, 1.24, 0);
  cloth.castShadow = true;
  g.add(pole, finial, cloth);
  return { group: g, cloth };
}

function createLowPolyCloud(rng) {
  const g = new THREE.Group();
  const mat = stdMat(0x889ab0, 0.94, 0.0);
  const puffs = 3 + Math.floor(rng() * 3);
  for (let i = 0; i < puffs; i++) {
    const r = 0.78 + rng() * 0.58;
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), mat);
    m.scale.set(1.22, 0.48, 0.95);
    m.position.set((i - puffs / 2) * 1.08, (rng() - 0.5) * 0.22, (rng() - 0.5) * 0.62);
    g.add(m);
  }
  return g;
}

/**
 * Build the playable stone courtyard + surrounding sculpted Thronefall-style floating island.
 */
export function buildIslandEnvironment(state, gridToWorld) {
  const { cols, rows, grid, bonusGrid, spawns } = state;
  const rng = createRng((state.seed ^ 0x5a17d) >>> 0);
  const group = new THREE.Group();

  const pedestalCrystals = new Map(); // cellIdx -> Mesh
  const flames = [];
  const banners = [];
  const clouds = [];

  // 1. Recessed mortar bed beneath floor tiles (top strictly at y = -0.09 -> zero z-fighting with tile tops at y = 0.0)
  const mortarBed = new THREE.Mesh(
    new THREE.BoxGeometry(cols + 0.36, 0.24, rows + 0.36),
    stdMat(0x232b3b, 0.92, 0.0)
  );
  mortarBed.position.set(0, -0.21, 0); // top at -0.09
  mortarBed.receiveShadow = true;
  group.add(mortarBed);

  // Subtle brass cornered courtyard border curbing (top at y = -0.04)
  const borderMat = stdMat(0x948063, 0.76, 0.0);
  const borderFrame = new THREE.Mesh(new THREE.BoxGeometry(cols + 0.78, 0.24, rows + 0.78), borderMat);
  borderFrame.position.set(0, -0.24, 0); // top at -0.12 (cleanly under tiles!)
  borderFrame.receiveShadow = true;
  group.add(borderFrame);

  // 2. Sculpted floating meadow shelf surrounding the courtyard
  const shelfW = cols + 5.8;
  const shelfD = rows + 5.8;
  const meadowMain = new THREE.Mesh(
    new THREE.BoxGeometry(shelfW, 0.65, shelfD),
    stdMat(0x4b7454, 0.92, 0.0)
  );
  meadowMain.position.set(0, -0.5, 0); // top at -0.175
  meadowMain.receiveShadow = true;
  group.add(meadowMain);

  // Stepped low grass trim patches along edges for visual richness
  const meadowPatchMat = stdMat(0x3f6548, 0.92, 0.0);
  const patchPositions = [
    [-cols * 0.5 - 1.5, -0.14, -rows * 0.2, 1.8, 3.6],
    [cols * 0.5 + 1.5, -0.14, rows * 0.15, 1.8, 4.0],
    [0, -0.14, -rows * 0.5 - 1.5, 4.8, 1.6],
  ];
  for (const [px, py, pz, pw, pd] of patchPositions) {
    const patch = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.08, pd), meadowPatchMat);
    patch.position.set(px, py, pz);
    patch.receiveShadow = true;
    group.add(patch);
  }

  // 3. Layered tapered rocky cliff underside (floating island silhouette)
  const cliffUpper = new THREE.Mesh(
    new THREE.BoxGeometry(shelfW - 0.8, 1.25, shelfD - 0.8),
    stdMat(0x6c6157, 0.92, 0.0)
  );
  cliffUpper.position.set(0, -1.42, 0);
  cliffUpper.receiveShadow = true;
  group.add(cliffUpper);

  const cliffMid = new THREE.Mesh(
    new THREE.BoxGeometry(shelfW - 3.0, 1.5, shelfD - 3.0),
    stdMat(0x524c50, 0.94, 0.0)
  );
  cliffMid.position.set(0, -2.75, 0);
  group.add(cliffMid);

  const cliffCore = new THREE.Mesh(
    new THREE.CylinderGeometry(Math.min(cols, rows) * 0.42, 1.8, 1.8, 7),
    stdMat(0x3c3a42, 0.95, 0.0)
  );
  cliffCore.position.set(0, -4.15, 0);
  group.add(cliffCore);

  // Subtle side cliff outcrops
  const outcropMat = stdMat(0x615750, 0.92, 0.0);
  for (let i = 0; i < 14; i++) {
    const side = i % 4;
    const ox =
      side === 0
        ? -(shelfW * 0.5 - 0.2)
        : side === 1
          ? shelfW * 0.5 - 0.2
          : (rng() - 0.5) * (shelfW - 2.2);
    const oz =
      side === 2
        ? -(shelfD * 0.5 - 0.2)
        : side === 3
          ? shelfD * 0.5 - 0.2
          : (rng() - 0.5) * (shelfD - 2.2);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95 + rng() * 0.85, 0), outcropMat);
    rock.position.set(ox, -0.95 - rng() * 0.95, oz);
    rock.scale.set(1.15, 1.25 + rng() * 0.4, 1.0);
    rock.rotation.set(rng(), rng(), rng());
    group.add(rock);
  }

  // 4. Playable courtyard tiles (top cleanly at y = 0.0)
  const tileGeo = new THREE.BoxGeometry(0.94, 0.16, 0.94);
  const tileSlateA = stdMat(0x3e4859, 0.88, 0.0);
  const tileSlateB = stdMat(0x495569, 0.86, 0.0);
  const bonusRangeMat = stdMat(0x2d687d, 0.52, 0.15, { emissive: 0x165f7a, emissiveIntensity: 0.48 });
  const bonusHasteMat = stdMat(0x826029, 0.52, 0.15, { emissive: 0x855010, emissiveIntensity: 0.48 });
  const obsMat = stdMat(0x52525c, 0.92, 0.0);
  const mossMat = stdMat(0x4c7c52, 0.9, 0.0);
  const pedGeo = new THREE.CylinderGeometry(0.45, 0.5, 0.24, 8);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = cellIndex(c, r, cols);
      const val = grid[idx];
      const bonus = bonusGrid[idx];

      const tile = new THREE.Mesh(tileGeo, (r + c) % 2 === 0 ? tileSlateA : tileSlateB);
      tile.position.copy(gridToWorld(c, r, -0.08)); // top = 0.0
      tile.receiveShadow = true;
      group.add(tile);

      if (bonus !== BONUS.NONE) {
        const ped = new THREE.Mesh(pedGeo, bonus === BONUS.RANGE ? bonusRangeMat : bonusHasteMat);
        ped.position.copy(gridToWorld(c, r, 0.04)); // top = 0.16
        ped.rotation.y = Math.PI / 8;
        ped.castShadow = true;
        ped.receiveShadow = true;
        group.add(ped);

        const crystal = createBonusCrystalMesh(bonus);
        crystal.position.copy(gridToWorld(c, r, 0.44));
        group.add(crystal);
        pedestalCrystals.set(idx, crystal);
      }

      if (val === CELL.OBSTACLE) {
        const rg = new THREE.Group();
        rg.position.copy(gridToWorld(c, r, 0));
        const r1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), obsMat);
        r1.position.set(0, 0.34, 0);
        r1.scale.set(1.02, 1.18, 0.96);
        r1.rotation.set(0.35 * c, 0.8 * r, 0.2);
        r1.castShadow = true;
        r1.receiveShadow = true;
        const r2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), obsMat);
        r2.position.set(0.24, 0.2, 0.18);
        r2.castShadow = true;
        const moss = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.28), mossMat);
        moss.position.set(-0.1, 0.62, 0.05);
        moss.rotation.y = 0.4;
        rg.add(r1, r2, moss);
        group.add(rg);
      }
    }
  }

  // 5. Low retaining walls along East / West / North / South rim
  const curbMat = stdMat(0x7c7366, 0.84, 0.0);
  const halfW = cols * 0.5;
  const halfD = rows * 0.5;
  const westCurb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, rows + 0.4), curbMat);
  westCurb.position.set(-halfW - 0.18, 0.02, 0);
  westCurb.castShadow = true;
  westCurb.receiveShadow = true;
  const eastCurb = westCurb.clone();
  eastCurb.position.x = halfW + 0.18;
  group.add(westCurb, eastCurb);

  // Corner watch pillars
  const postMat = stdMat(0x918677, 0.8, 0.0);
  const capBrass = stdMat(0xc99c4a, 0.38, 0.72);
  for (const [cx, cz] of [
    [-halfW - 0.22, -halfD - 0.22],
    [halfW + 0.22, -halfD - 0.22],
    [-halfW - 0.22, halfD + 0.22],
    [halfW + 0.22, halfD + 0.22],
  ]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.62, 0.54), postMat);
    post.position.set(cx, 0.2, cz);
    post.castShadow = true;
    post.receiveShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.62), capBrass);
    cap.position.set(cx, 0.54, cz);
    cap.castShadow = true;
    group.add(post, cap);
  }

  // 6. Northern stone approach causeways leading into the twin spawn portals (-Z)
  const bridgeMat = stdMat(0x635d59, 0.86, 0.0);
  for (const s of spawns) {
    const p = gridToWorld(s.col, s.row, 0);
    const causeway = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.24, 2.5), bridgeMat);
    causeway.position.set(p.x, -0.18, p.z - 1.6);
    causeway.receiveShadow = true;
    group.add(causeway);
  }

  // 7. Southern Ember Citadel terrace (banners + braziers behind South core, kept low for clear sightlines)
  for (const bx of [-2.4, 2.4]) {
    const br = createBrazier();
    br.group.position.set(bx, -0.18, halfD + 1.15);
    group.add(br.group);
    flames.push(br.flame);
  }
  for (const fx of [-3.9, 3.9]) {
    const bn = createBanner();
    bn.group.position.set(fx, -0.18, halfD + 1.25);
    bn.group.rotation.y = fx < 0 ? 0.3 : -0.3;
    group.add(bn.group);
    banners.push(bn.cloth);
  }

  // 8. Low-Poly pine trees & boulders around meadow (dense North/West/East, sparse low South rim)
  const treeSpots = [];
  // North ridge (behind spawns)
  for (let i = -cols * 0.5 - 1.6; i <= cols * 0.5 + 1.6; i += 1.65) {
    if (Math.abs(i - gridToWorld(spawns[0].col, 0).x) < 1.3) continue;
    if (spawns[1] && Math.abs(i - gridToWorld(spawns[1].col, 0).x) < 1.3) continue;
    treeSpots.push([i + (rng() - 0.5) * 0.4, -halfD - 1.65 - rng() * 0.75, 0.85 + rng() * 0.45]);
  }
  // West & East flanks
  for (let z = -halfD - 0.5; z <= halfD + 0.5; z += 2.2) {
    treeSpots.push([-halfW - 1.65 - rng() * 0.65, z + (rng() - 0.5) * 0.4, 0.78 + rng() * 0.42]);
    treeSpots.push([halfW + 1.65 + rng() * 0.65, z + (rng() - 0.5) * 0.4, 0.78 + rng() * 0.42]);
  }
  // Sparse short pines on South far corners so camera sightline stays wide open
  treeSpots.push([-halfW - 1.5, halfD + 1.5, 0.68]);
  treeSpots.push([halfW + 1.5, halfD + 1.5, 0.68]);

  for (const [tx, tz, ts] of treeSpots) {
    const tree = createPineTree(rng, ts);
    tree.position.set(tx, -0.18, tz);
    group.add(tree);
  }

  // Scattered meadow boulders
  const boulderMat = stdMat(0x6e6a66, 0.9, 0.0);
  for (let i = 0; i < 12; i++) {
    const side = i % 3;
    const bx =
      side === 0
        ? -halfW - 1.2 - rng() * 1.1
        : side === 1
          ? halfW + 1.2 + rng() * 1.1
          : (rng() - 0.5) * cols;
    const bz = side === 2 ? -halfD - 1.1 - rng() * 1.1 : (rng() - 0.5) * rows;
    const b = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28 + rng() * 0.25, 0), boulderMat);
    b.position.set(bx, -0.1, bz);
    b.scale.set(1.2, 0.75, 1.0);
    b.rotation.set(rng(), rng(), rng());
    b.castShadow = true;
    b.receiveShadow = true;
    group.add(b);
  }

  // 9. Atmospheric twilight moat plane far below + gently drifting Low-Poly clouds
  const moat = new THREE.Mesh(
    new THREE.CircleGeometry(65, 28),
    new THREE.MeshBasicMaterial({ color: 0x162436 })
  );
  moat.rotation.x = -Math.PI / 2;
  moat.position.y = -4.6;
  group.add(moat);

  for (let i = 0; i < 8; i++) {
    const cloud = createLowPolyCloud(rng);
    const angle = (i / 8) * Math.PI * 2;
    const radius = Math.max(cols, rows) * 0.78 + rng() * 4.5;
    cloud.position.set(Math.cos(angle) * radius, -2.1 - rng() * 1.6, Math.sin(angle) * radius);
    group.add(cloud);
    clouds.push({
      mesh: cloud,
      speed: 0.28 + rng() * 0.24,
      baseX: cloud.position.x,
      driftRange: cols + 18,
    });
  }

  return {
    group,
    pedestalCrystals,
    update(dt, elapsed) {
      for (const [idx, crystal] of pedestalCrystals.entries()) {
        if (state.towerGrid[idx] !== -1) {
          crystal.visible = false;
        } else {
          crystal.visible = true;
          crystal.rotation.y = elapsed * 1.4;
          crystal.position.y = 0.46 + Math.sin(elapsed * 2.5 + idx) * 0.08;
        }
      }
      for (let i = 0; i < flames.length; i++) {
        const s = 0.88 + Math.sin(elapsed * 9.5 + i * 2.1) * 0.14;
        flames[i].scale.set(1, s, 1);
      }
      for (let i = 0; i < banners.length; i++) {
        banners[i].rotation.y = Math.sin(elapsed * 2.4 + i) * 0.14;
      }
      for (const c of clouds) {
        c.mesh.position.x += c.speed * dt;
        if (c.mesh.position.x > c.driftRange * 0.7) {
          c.mesh.position.x = -c.driftRange * 0.7;
        }
      }
    },
  };
}
