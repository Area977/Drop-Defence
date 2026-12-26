// Drop Defence v3.0 — Procedural flat-shaded Low-Poly gameplay meshes (Emberward × Thronefall)
import * as THREE from 'three';
import { BONUS } from '../core/constants.js';

export const WALL_HEIGHT = 0.88;

function stdMat(color, roughness = 0.82, metalness = 0.0, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
    ...extra,
  });
}

// Shared reusable geometries to reduce GPU memory and draw-state churn
let sharedGeos = null;
function getSharedGeos() {
  if (sharedGeos) return sharedGeos;
  sharedGeos = {
    wallBase: new THREE.BoxGeometry(0.96, 0.2, 0.96),
    wallBody: new THREE.BoxGeometry(0.9, 0.62, 0.9),
    wallCap: new THREE.BoxGeometry(0.96, 0.14, 0.96),
    wallMerlon: new THREE.BoxGeometry(0.18, 0.12, 0.18),
    wallInlay: new THREE.BoxGeometry(0.56, 0.04, 0.56),
    bonusCrystal: new THREE.OctahedronGeometry(0.19, 0),
    hpBg: new THREE.PlaneGeometry(0.66, 0.11),
    hpFill: new THREE.PlaneGeometry(0.6, 0.068),
  };
  return sharedGeos;
}

/**
 * South 2x2 Ember Core Citadel (altar, brass pillars, glowing crystal, energy ring, flame)
 */
export function createEmberCoreMesh() {
  const group = new THREE.Group();

  const stoneBase = new THREE.Mesh(
    new THREE.CylinderGeometry(1.18, 1.32, 0.26, 8),
    stdMat(0x525a6e, 0.84, 0.0)
  );
  stoneBase.position.y = 0.13;
  stoneBase.rotation.y = Math.PI / 8;
  stoneBase.castShadow = true;
  stoneBase.receiveShadow = true;
  group.add(stoneBase);

  const altar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.88, 1.04, 0.34, 8),
    stdMat(0x6b6770, 0.78, 0.0)
  );
  altar.position.y = 0.43;
  altar.rotation.y = Math.PI / 8;
  altar.castShadow = true;
  altar.receiveShadow = true;
  group.add(altar);

  const brassRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.76, 0.8, 0.1, 8),
    stdMat(0xc99c4a, 0.36, 0.72)
  );
  brassRing.position.y = 0.65;
  brassRing.rotation.y = Math.PI / 8;
  brassRing.castShadow = true;
  group.add(brassRing);

  // 4 brass corner brazier pillars framing the Ember Crystal
  const pillarMat = stdMat(0x5d575e, 0.8, 0.0);
  const capMat = stdMat(0xd4a44e, 0.35, 0.72);
  const orbMat = stdMat(0xff9c3b, 0.25, 0.0, { emissive: 0xff621a, emissiveIntensity: 1.4 });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const px = Math.cos(a) * 0.92;
    const pz = Math.sin(a) * 0.92;
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.82, 0.22), pillarMat);
    p.position.set(px, 0.41, pz);
    p.castShadow = true;
    p.receiveShadow = true;
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.28), capMat);
    c.position.set(px, 0.86, pz);
    c.castShadow = true;
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), orbMat);
    orb.position.set(px, 1.02, pz);
    group.add(p, c, orb);
  }

  // Central glowing Ember Core crystal
  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.56, 0),
    stdMat(0xffb44c, 0.18, 0.0, { emissive: 0xff5a18, emissiveIntensity: 1.55 })
  );
  crystal.scale.set(0.86, 1.48, 0.86);
  crystal.position.y = 1.62;
  crystal.castShadow = true;
  group.add(crystal);

  // Inner ember flame cone underneath the crystal
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.32, 0.56, 6),
    stdMat(0xffe07d, 0.25, 0.0, { emissive: 0xff8c24, emissiveIntensity: 1.3 })
  );
  flame.position.y = 0.96;
  group.add(flame);

  // Tilted orbiting halo
  const haloGeo = new THREE.TorusGeometry(0.86, 0.045, 6, 24);
  const halo = new THREE.Mesh(
    haloGeo,
    new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.88 })
  );
  halo.position.y = 1.5;
  halo.rotation.x = Math.PI * 0.42;
  group.add(halo);

  return { group, crystal, halo, flame };
}

/**
 * North Spawn Portal facing South (+Z) toward the courtyard
 */
export function createSpawnPortalMesh() {
  const group = new THREE.Group();

  const pad = new THREE.Mesh(
    new THREE.CylinderGeometry(0.52, 0.58, 0.14, 8),
    stdMat(0x3a244f, 0.65, 0.0, { emissive: 0x5c1a85, emissiveIntensity: 0.65 })
  );
  pad.position.y = 0.07;
  pad.receiveShadow = true;
  group.add(pad);

  const obsMat = stdMat(0x2d283d, 0.8, 0.0);
  const runeMat = stdMat(0x8e3bd1, 0.35, 0.0, { emissive: 0x7b24c2, emissiveIntensity: 0.9 });

  const archL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.18, 0.26), obsMat);
  archL.position.set(-0.38, 0.59, -0.3);
  archL.castShadow = true;
  archL.receiveShadow = true;

  const archR = archL.clone();
  archR.position.set(0.38, 0.59, -0.3);

  const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.22, 0.32), obsMat);
  lintel.position.set(0, 1.24, -0.3);
  lintel.castShadow = true;

  const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), runeMat);
  crest.scale.set(1.1, 1.35, 0.7);
  crest.position.set(0, 1.5, -0.3);
  group.add(archL, archR, lintel, crest);

  // Subtle jagged basalt shards behind the gate (on -Z side)
  const shardMat = stdMat(0x262333, 0.9, 0.0);
  for (const [sx, sh, sr] of [[-0.55, 0.65, 0.22], [0.56, 0.72, -0.2]]) {
    const shard = new THREE.Mesh(new THREE.ConeGeometry(0.2, sh, 5), shardMat);
    shard.position.set(sx, sh * 0.45, -0.45);
    shard.rotation.z = sr;
    shard.castShadow = true;
    group.add(shard);
  }

  // Spinning violet-magenta portal ring facing +Z (South!)
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.34, 0.048, 6, 20),
    new THREE.MeshBasicMaterial({ color: 0xd478ff, transparent: true, opacity: 0.92 })
  );
  ring.rotation.y = 0;
  ring.position.set(0, 0.68, -0.24);
  group.add(ring);

  const vortex = new THREE.Mesh(
    new THREE.CircleGeometry(0.3, 12),
    new THREE.MeshBasicMaterial({
      color: 0x6f1fa8,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  vortex.position.set(0, 0.68, -0.25);
  group.add(vortex);

  return { group, ring };
}

/**
 * Emberward-style masonry wall block with corner merlons and color-coded top inlay.
 */
export function createWallBlockMesh(colorHex = '#8590a8') {
  const geos = getSharedGeos();
  const group = new THREE.Group();

  const plinth = new THREE.Mesh(geos.wallBase, stdMat(0x4b4e5c, 0.88, 0.0));
  plinth.position.y = 0.1;
  plinth.castShadow = true;
  plinth.receiveShadow = true;

  const body = new THREE.Mesh(geos.wallBody, stdMat(0x7c7469, 0.84, 0.0));
  body.position.y = 0.48;
  body.castShadow = true;
  body.receiveShadow = true;

  const cap = new THREE.Mesh(geos.wallCap, stdMat(0x9a9182, 0.78, 0.0));
  cap.position.y = WALL_HEIGHT - 0.06;
  cap.castShadow = true;
  cap.receiveShadow = true;

  const inlay = new THREE.Mesh(
    geos.wallInlay,
    stdMat(colorHex, 0.52, 0.0, { emissive: colorHex, emissiveIntensity: 0.14 })
  );
  inlay.position.y = WALL_HEIGHT + 0.02;
  inlay.receiveShadow = true;

  group.add(plinth, body, cap, inlay);

  // 4 tiny corner merlons (keeps center clear for tower mounting)
  const merlonMat = stdMat(0xb2a898, 0.8, 0.0);
  const offset = 0.37;
  for (const [mx, mz] of [[-offset, -offset], [offset, -offset], [-offset, offset], [offset, offset]]) {
    const m = new THREE.Mesh(geos.wallMerlon, merlonMat);
    m.position.set(mx, WALL_HEIGHT + 0.06, mz);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }

  group.userData.dropAnim = 1.0;
  return group;
}

/**
 * Thronefall-style miniature watchtower with ballista turret and fluttering banner.
 */
export function createArrowTowerMesh() {
  const group = new THREE.Group();

  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.4, 0.36, 8),
    stdMat(0x888175, 0.82, 0.0)
  );
  plinth.position.y = 0.18;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  const woodDeck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.34, 0.12, 8),
    stdMat(0x6e4f34, 0.85, 0.0)
  );
  woodDeck.position.y = 0.4;
  woodDeck.castShadow = true;
  woodDeck.receiveShadow = true;
  group.add(woodDeck);

  const turret = new THREE.Group();
  turret.position.y = 0.56;

  const housing = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.22, 0.34),
    stdMat(0xc99a44, 0.36, 0.72)
  );
  housing.castShadow = true;
  turret.add(housing);

  const bow = new THREE.Group();
  const stock = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.08, 0.48),
    stdMat(0x5e4128, 0.8, 0.0)
  );
  stock.position.set(0, 0.05, 0.2);
  stock.castShadow = true;

  const arms = new THREE.Mesh(
    new THREE.BoxGeometry(0.58, 0.07, 0.08),
    stdMat(0x855c34, 0.72, 0.0)
  );
  arms.position.set(0, 0.05, 0.36);
  arms.castShadow = true;

  const bolt = new THREE.Mesh(
    new THREE.ConeGeometry(0.055, 0.26, 4),
    stdMat(0x5ce9ff, 0.25, 0.0, { emissive: 0x20a4cc, emissiveIntensity: 0.7 })
  );
  bolt.rotation.x = Math.PI / 2;
  bolt.position.set(0, 0.11, 0.38);
  bow.add(stock, arms, bolt);
  turret.add(bow);
  group.add(turret);

  // Small royal-blue fluttering pennant pole at back corner
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, 0.62, 5),
    stdMat(0x47382b, 0.85, 0.0)
  );
  pole.position.set(-0.28, 0.72, -0.24);
  group.add(pole);

  const flag = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.13, 0.025),
    stdMat(0x3a7fe8, 0.68, 0.0)
  );
  flag.position.set(-0.16, 0.94, -0.24);
  flag.castShadow = true;
  group.add(flag);

  return { group, turret, bow, flag };
}

/**
 * Distinct low-poly enemies with facing orientation along +Z local forward.
 */
export function createEnemyMesh(enemy) {
  const geos = getSharedGeos();
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  bodyGroup.scale.setScalar(enemy.scale);
  group.add(bodyGroup);

  const tintMaterials = [];
  const baseColors = [];

  const registerMat = (mat) => {
    tintMaterials.push(mat);
    baseColors.push(mat.color.clone());
    return mat;
  };

  if (enemy.type === 'runner') {
    // Sleek amber raider / hound
    const mainMat = registerMat(stdMat(enemy.color, 0.68, 0.0));
    const darkMat = registerMat(stdMat(0x613816, 0.8, 0.0));

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.56), mainMat);
    torso.position.y = 0.24;
    torso.castShadow = true;
    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.26, 4), mainMat);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, 0.28, 0.36);
    snout.castShadow = true;
    const earL = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 4), darkMat);
    earL.position.set(-0.11, 0.42, 0.16);
    const earR = earL.clone();
    earR.position.x = 0.11;
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 4), darkMat);
    tail.rotation.x = -Math.PI * 0.65;
    tail.position.set(0, 0.28, -0.34);
    bodyGroup.add(torso, snout, earL, earR, tail);
  } else if (enemy.type === 'armored') {
    // Heavy steel vanguard with horned helm & tower shield
    const armorMat = registerMat(stdMat(enemy.color, 0.36, 0.72));
    const trimMat = registerMat(stdMat(0x4a5261, 0.45, 0.65));
    const visorMat = stdMat(0xff5245, 0.3, 0.0, { emissive: 0xcc2218, emissiveIntensity: 0.9 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.48, 0.38), armorMat);
    torso.position.y = 0.32;
    torso.castShadow = true;
    const helm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.32), armorMat);
    helm.position.y = 0.68;
    helm.castShadow = true;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.05), visorMat);
    visor.position.set(0, 0.69, 0.17);
    const pauldronL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.28), trimMat);
    pauldronL.position.set(-0.31, 0.48, 0);
    pauldronL.castShadow = true;
    const pauldronR = pauldronL.clone();
    pauldronR.position.x = 0.31;
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.46, 0.09), trimMat);
    shield.position.set(0.16, 0.34, 0.24);
    shield.castShadow = true;
    const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.18, 4), trimMat);
    hornL.position.set(-0.18, 0.88, 0);
    hornL.rotation.z = 0.45;
    const hornR = hornL.clone();
    hornR.position.x = 0.18;
    hornR.rotation.z = -0.45;
    bodyGroup.add(torso, helm, visor, pauldronL, pauldronR, shield, hornL, hornR);
  } else {
    // Chunky crimson goblin grunt with club & bright eyes
    const skinMat = registerMat(stdMat(enemy.color, 0.72, 0.0));
    const clothMat = registerMat(stdMat(0x5c2329, 0.88, 0.0));
    const woodMat = stdMat(0x704e32, 0.85, 0.0);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffe46b });

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.32, 0.32), clothMat);
    body.position.y = 0.2;
    body.castShadow = true;
    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.21, 0), skinMat);
    head.position.y = 0.48;
    head.castShadow = true;
    const earL = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 4), skinMat);
    earL.position.set(-0.22, 0.52, 0);
    earL.rotation.z = 0.9;
    const earR = earL.clone();
    earR.position.x = 0.22;
    earR.rotation.z = -0.9;
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.04), eyeMat);
    eyeL.position.set(-0.07, 0.5, 0.18);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.07;
    const club = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, 0.38, 5), woodMat);
    club.position.set(0.25, 0.34, 0.14);
    club.rotation.x = 0.55;
    club.castShadow = true;
    bodyGroup.add(body, head, earL, earR, eyeL, eyeR, club);
  }

  // Billboarded micro HP bar
  const hpBarGroup = new THREE.Group();
  hpBarGroup.position.y = (enemy.type === 'armored' ? 1.12 : 0.9) * enemy.scale;
  const bg = new THREE.Mesh(
    geos.hpBg,
    new THREE.MeshBasicMaterial({ color: 0x101320, side: THREE.DoubleSide })
  );
  const hpFill = new THREE.Mesh(
    geos.hpFill,
    new THREE.MeshBasicMaterial({ color: 0x56f08c, side: THREE.DoubleSide })
  );
  hpFill.position.z = 0.01;
  hpBarGroup.add(bg, hpFill);
  group.add(hpBarGroup);

  return { group, bodyGroup, tintMaterials, baseColors, hpFill, hpBarGroup };
}

/**
 * Small floating faceted octahedron hovering above unoccupied bonus pedestals.
 */
export function createBonusCrystalMesh(bonusType) {
  const geos = getSharedGeos();
  const isRange = bonusType === BONUS.RANGE;
  const color = isRange ? 0x45e8ff : 0xffcc4d;
  const emissive = isRange ? 0x1185a8 : 0xa8640d;
  const mat = stdMat(color, 0.2, 0.0, { emissive, emissiveIntensity: 1.1 });
  const mesh = new THREE.Mesh(geos.bonusCrystal, mat);
  mesh.scale.set(0.85, 1.35, 0.85);
  mesh.position.y = 0.44;
  return mesh;
}
