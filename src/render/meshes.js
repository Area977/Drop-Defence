// Drop Defence v3.0 — Outdoor Storybook Low-Poly meshes (Fat Princess Adventures style)
import * as THREE from 'three';

export const WALL_HEIGHT = 0.88;

function stdMat(color, roughness = 0.8, metalness = 0.0, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
    ...extra,
  });
}

let sharedGeos = null;
function getSharedGeos() {
  if (sharedGeos) return sharedGeos;
  sharedGeos = {
    wallBase: new THREE.BoxGeometry(0.96, 0.2, 0.96),
    wallBody: new THREE.BoxGeometry(0.9, 0.62, 0.9),
    wallCap: new THREE.BoxGeometry(0.96, 0.14, 0.96),
    wallMerlon: new THREE.BoxGeometry(0.19, 0.14, 0.19),
    wallPad: new THREE.BoxGeometry(0.54, 0.04, 0.54),
    hpBg: new THREE.PlaneGeometry(0.68, 0.12),
    hpFill: new THREE.PlaneGeometry(0.62, 0.072),
  };
  return sharedGeos;
}

/**
 * South 2x2 Medieval Storybook Castle Keep (replaces the old energy core!).
 * Monsters clearly march toward the North-facing arched castle gatehouse.
 */
export function createCastleCoreMesh() {
  const group = new THREE.Group();
  const flags = [];

  const stoneLight = stdMat(0xebe0cb, 0.8, 0.0);
  const stoneMid = stdMat(0xd5c6ab, 0.84, 0.0);
  const roofBlue = stdMat(0x2e70db, 0.58, 0.08);
  const goldMat = stdMat(0xf5c542, 0.34, 0.65);
  const oakMat = stdMat(0x6b4528, 0.86, 0.0);
  const ironMat = stdMat(0x3a404d, 0.42, 0.65);
  const winMat = stdMat(0xffe173, 0.3, 0.0, { emissive: 0xd99418, emissiveIntensity: 0.45 });
  const gateFlashMat = stdMat(0x52321b, 0.85, 0.0, { emissive: 0x000000, emissiveIntensity: 0.0 });

  // Stepped stone foundation apron
  const apron = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.2, 2.02), stoneMid);
  apron.position.y = 0.1;
  apron.castShadow = true;
  apron.receiveShadow = true;
  group.add(apron);

  // Main chunky curtain wall body
  const curtain = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.92, 1.76), stoneLight);
  curtain.position.y = 0.62;
  curtain.castShadow = true;
  curtain.receiveShadow = true;
  group.add(curtain);

  // Battlement merlons along the 4 edges of the curtain wall
  for (const offset of [-0.55, 0, 0.55]) {
    for (const [mx, mz] of [
      [offset, -0.8],
      [offset, 0.8],
      [-0.8, offset],
      [0.8, offset],
    ]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.24), stoneLight);
      m.position.set(mx, 1.15, mz);
      m.castShadow = true;
      group.add(m);
    }
  }

  // 4 round corner turrets with royal-blue pointed conical roofs
  for (const [tx, tz] of [[-0.82, -0.82], [0.82, -0.82], [-0.82, 0.82], [0.82, 0.82]]) {
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 1.38, 8), stoneLight);
    turret.position.set(tx, 0.72, tz);
    turret.castShadow = true;
    turret.receiveShadow = true;

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.35, 0.14, 8), stoneMid);
    collar.position.set(tx, 1.42, tz);
    collar.castShadow = true;

    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.74, 8), roofBlue);
    roof.position.set(tx, 1.84, tz);
    roof.castShadow = true;

    const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), goldMat);
    finial.position.set(tx, 2.24, tz);
    group.add(turret, collar, roof, finial);
  }

  // Tall central storybook Keep tower rising above the courtyard
  const keep = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.18, 0.96), stoneLight);
  keep.position.y = 1.56;
  keep.castShadow = true;
  keep.receiveShadow = true;
  group.add(keep);

  const keepTrim = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 1.1), stoneMid);
  keepTrim.position.y = 2.16;
  keepTrim.castShadow = true;
  group.add(keepTrim);

  const keepRoof = new THREE.Mesh(new THREE.ConeGeometry(0.84, 1.05, 4), roofBlue);
  keepRoof.position.y = 2.74;
  keepRoof.rotation.y = Math.PI / 4;
  keepRoof.castShadow = true;
  group.add(keepRoof);

  // Main golden flagpole & fluttering royal banner atop the keep
  const mainPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.72, 6), goldMat);
  mainPole.position.y = 3.55;
  group.add(mainPole);

  const mainFlag = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.28, 0.04), roofBlue);
  mainFlag.position.set(0.28, 3.72, 0);
  mainFlag.castShadow = true;
  const flagStripe = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.055), goldMat);
  flagStripe.position.set(0.0, 0.0, 0);
  mainFlag.add(flagStripe);
  group.add(mainFlag);
  flags.push(mainFlag);

  // Warm recessed sunlit windows on Keep sides
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.06), winMat);
    win.position.set(Math.sin(angle) * 0.48, 1.65, Math.cos(angle) * 0.48);
    win.rotation.y = angle;
    group.add(win);
  }

  // North-facing (-Z) Arched Gatehouse with wooden door & portcullis bars
  const gateFrame = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.86, 0.24), stoneMid);
  gateFrame.position.set(0, 0.56, -0.84);
  gateFrame.castShadow = true;
  group.add(gateFrame);

  const gateDoor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.62, 0.14), gateFlashMat);
  gateDoor.position.set(0, 0.44, -0.92);
  group.add(gateDoor);

  for (const bx of [-0.18, 0, 0.18]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.58, 0.06), ironMat);
    bar.position.set(bx, 0.46, -0.99);
    group.add(bar);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.1, 0.22), oakMat);
  beam.position.set(0, 0.88, -0.92);
  group.add(beam);

  return { group, flags, gateFlashMat };
}

/**
 * North Enemy War-Gate facing South (+Z) — clearly dark/crimson invasion origin
 */
export function createSpawnPortalMesh() {
  const group = new THREE.Group();

  const pad = new THREE.Mesh(
    new THREE.CylinderGeometry(0.56, 0.64, 0.12, 8),
    stdMat(0x523438, 0.85, 0.0)
  );
  pad.position.y = 0.06;
  pad.receiveShadow = true;
  group.add(pad);

  const timberMat = stdMat(0x4a3126, 0.88, 0.0);
  const darkStone = stdMat(0x3b3545, 0.86, 0.0);
  const crimsonMat = stdMat(0xe02847, 0.35, 0.0, { emissive: 0xb81430, emissiveIntensity: 0.72 });

  const archL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.24, 0.28), darkStone);
  archL.position.set(-0.4, 0.62, -0.28);
  archL.castShadow = true;
  const archR = archL.clone();
  archR.position.x = 0.4;

  const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.26, 0.34), timberMat);
  lintel.position.set(0, 1.26, -0.28);
  lintel.castShadow = true;

  const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.44, 5), stdMat(0xd9ccb2, 0.75, 0.0));
  hornL.position.set(-0.46, 1.54, -0.28);
  hornL.rotation.z = 0.42;
  const hornR = hornL.clone();
  hornR.position.x = 0.46;
  hornR.rotation.z = -0.42;

  const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), crimsonMat);
  crest.scale.set(1.1, 1.25, 0.65);
  crest.position.set(0, 1.54, -0.22);

  group.add(archL, archR, lintel, hornL, hornR, crest);

  // Spinning crimson-violet warning portal ring facing +Z (South)
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.36, 0.052, 6, 20),
    new THREE.MeshBasicMaterial({ color: 0xff4564, transparent: true, opacity: 0.94 })
  );
  ring.position.set(0, 0.66, -0.2);
  group.add(ring);

  const vortex = new THREE.Mesh(
    new THREE.CircleGeometry(0.32, 12),
    new THREE.MeshBasicMaterial({
      color: 0x6e1030,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  vortex.position.set(0, 0.66, -0.22);
  group.add(vortex);

  return { group, ring };
}

/**
 * Distinctly colored storybook wall block for each tetromino shape.
 */
export function createWallBlockMesh(shapeDefOrColor) {
  const geos = getSharedGeos();
  const isObj = shapeDefOrColor && typeof shapeDefOrColor === 'object';
  const mainColor = isObj ? shapeDefOrColor.color : (shapeDefOrColor || '#8590a8');
  const capColor = isObj ? (shapeDefOrColor.capColor || mainColor) : mainColor;
  const baseColor = isObj ? (shapeDefOrColor.baseColor || mainColor) : '#4b4e5c';

  const group = new THREE.Group();

  const plinth = new THREE.Mesh(geos.wallBase, stdMat(baseColor, 0.8, 0.0));
  plinth.position.y = 0.1;
  plinth.castShadow = true;
  plinth.receiveShadow = true;

  const body = new THREE.Mesh(geos.wallBody, stdMat(mainColor, 0.66, 0.04));
  body.position.y = 0.48;
  body.castShadow = true;
  body.receiveShadow = true;

  const cap = new THREE.Mesh(geos.wallCap, stdMat(capColor, 0.56, 0.04));
  cap.position.y = WALL_HEIGHT - 0.06;
  cap.castShadow = true;
  cap.receiveShadow = true;

  // Clean cream-stone center mount pad so placed towers stand out cleanly
  const pad = new THREE.Mesh(geos.wallPad, stdMat(0xeae0cc, 0.78, 0.0));
  pad.position.y = WALL_HEIGHT + 0.02;
  pad.receiveShadow = true;

  group.add(plinth, body, cap, pad);

  // 4 chunky corner merlons tinted with the piece's cap color
  const merlonMat = stdMat(capColor, 0.52, 0.04);
  const offset = 0.37;
  for (const [mx, mz] of [[-offset, -offset], [offset, -offset], [-offset, offset], [offset, offset]]) {
    const m = new THREE.Mesh(geos.wallMerlon, merlonMat);
    m.position.set(mx, WALL_HEIGHT + 0.065, mz);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }

  group.userData.dropAnim = 1.0;
  return group;
}

/**
 * Chunky Fat Princess Adventures-style ballista watchtower.
 */
export function createArrowTowerMesh() {
  const group = new THREE.Group();

  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.4, 0.38, 8),
    stdMat(0xe6dcc8, 0.8, 0.0)
  );
  plinth.position.y = 0.19;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  const trim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.36, 0.11, 8),
    stdMat(0x2e70db, 0.55, 0.08)
  );
  trim.position.y = 0.42;
  trim.castShadow = true;
  group.add(trim);

  const woodDeck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.32, 0.08, 8),
    stdMat(0x875c36, 0.82, 0.0)
  );
  woodDeck.position.y = 0.48;
  woodDeck.receiveShadow = true;
  group.add(woodDeck);

  const turret = new THREE.Group();
  turret.position.y = 0.62;

  const housing = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.22, 0.34),
    stdMat(0xf0b932, 0.34, 0.68)
  );
  housing.castShadow = true;
  turret.add(housing);

  const bow = new THREE.Group();
  const stock = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.09, 0.5),
    stdMat(0x6e4728, 0.8, 0.0)
  );
  stock.position.set(0, 0.05, 0.2);
  stock.castShadow = true;

  const arms = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.075, 0.09),
    stdMat(0x9c6838, 0.72, 0.0)
  );
  arms.position.set(0, 0.05, 0.37);
  arms.castShadow = true;

  const bolt = new THREE.Mesh(
    new THREE.ConeGeometry(0.06, 0.28, 4),
    stdMat(0x45e2ff, 0.22, 0.0, { emissive: 0x1898c9, emissiveIntensity: 0.75 })
  );
  bolt.rotation.x = Math.PI / 2;
  bolt.position.set(0, 0.12, 0.4);
  bow.add(stock, arms, bolt);
  turret.add(bow);
  group.add(turret);

  // Royal-blue fluttering pennant pole
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 0.64, 5),
    stdMat(0x5a4028, 0.85, 0.0)
  );
  pole.position.set(-0.28, 0.76, -0.24);
  group.add(pole);

  const flag = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.14, 0.025),
    stdMat(0x2e70db, 0.6, 0.0)
  );
  flag.position.set(-0.15, 0.99, -0.24);
  flag.castShadow = true;
  group.add(flag);

  return { group, turret, bow, flag };
}

/**
 * Cute-chibi stylized Low-Poly enemies with strong silhouette contrast on sunny grass.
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
    const mainMat = registerMat(stdMat(enemy.color, 0.62, 0.0));
    const darkMat = registerMat(stdMat(0x5c2e10, 0.8, 0.0));

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.56), mainMat);
    torso.position.y = 0.24;
    torso.castShadow = true;
    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), mainMat);
    head.position.set(0, 0.38, 0.24);
    head.castShadow = true;
    const earL = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 4), darkMat);
    earL.position.set(-0.13, 0.56, 0.2);
    const earR = earL.clone();
    earR.position.x = 0.13;
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.26, 4), darkMat);
    tail.rotation.x = -Math.PI * 0.65;
    tail.position.set(0, 0.28, -0.34);
    bodyGroup.add(torso, head, earL, earR, tail);
  } else if (enemy.type === 'armored') {
    const armorMat = registerMat(stdMat(enemy.color, 0.38, 0.68));
    const trimMat = registerMat(stdMat(0x3a4252, 0.48, 0.62));
    const visorMat = stdMat(0xff4238, 0.25, 0.0, { emissive: 0xc91e14, emissiveIntensity: 0.8 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.48, 0.4), armorMat);
    torso.position.y = 0.32;
    torso.castShadow = true;
    const helm = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.36, 0.38), armorMat);
    helm.position.y = 0.72;
    helm.castShadow = true;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.06), visorMat);
    visor.position.set(0, 0.73, 0.2);
    const pauldronL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.3), trimMat);
    pauldronL.position.set(-0.34, 0.5, 0);
    pauldronL.castShadow = true;
    const pauldronR = pauldronL.clone();
    pauldronR.position.x = 0.34;
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.5, 0.1), trimMat);
    shield.position.set(0.18, 0.35, 0.26);
    shield.castShadow = true;
    const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.22, 4), stdMat(0xeee2c8, 0.7, 0.0));
    hornL.position.set(-0.22, 0.94, 0);
    hornL.rotation.z = 0.45;
    const hornR = hornL.clone();
    hornR.position.x = 0.22;
    hornR.rotation.z = -0.45;
    bodyGroup.add(torso, helm, visor, pauldronL, pauldronR, shield, hornL, hornR);
  } else {
    // Chunky chibi crimson goblin grunt
    const skinMat = registerMat(stdMat(enemy.color, 0.65, 0.0));
    const clothMat = registerMat(stdMat(0x631e2c, 0.85, 0.0));
    const woodMat = stdMat(0x78502e, 0.84, 0.0);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfff080 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.3, 0.34), clothMat);
    body.position.y = 0.19;
    body.castShadow = true;
    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 0), skinMat);
    head.position.y = 0.5;
    head.castShadow = true;
    const earL = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 4), skinMat);
    earL.position.set(-0.27, 0.54, 0);
    earL.rotation.z = 0.95;
    const earR = earL.clone();
    earR.position.x = 0.27;
    earR.rotation.z = -0.95;
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.05), eyeMat);
    eyeL.position.set(-0.08, 0.52, 0.22);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.08;
    const club = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.035, 0.42, 5), woodMat);
    club.position.set(0.28, 0.34, 0.14);
    club.rotation.x = 0.55;
    club.castShadow = true;
    bodyGroup.add(body, head, earL, earR, eyeL, eyeR, club);
  }

  // Billboarded micro HP bar
  const hpBarGroup = new THREE.Group();
  hpBarGroup.position.y = (enemy.type === 'armored' ? 1.2 : 0.98) * enemy.scale;
  const bg = new THREE.Mesh(
    geos.hpBg,
    new THREE.MeshBasicMaterial({ color: 0x1a1e2e, side: THREE.DoubleSide })
  );
  const hpFill = new THREE.Mesh(
    geos.hpFill,
    new THREE.MeshBasicMaterial({ color: 0x45f086, side: THREE.DoubleSide })
  );
  hpFill.position.z = 0.01;
  hpBarGroup.add(bg, hpFill);
  group.add(hpBarGroup);

  return { group, bodyGroup, tintMaterials, baseColors, hpFill, hpBarGroup };
}

/**
 * Reusable storybook tree (both rounded oak puffs and conical pines).
 * Used for real obstacle cells inside the arena AND surrounding countryside.
 */
export function createStorybookTree(rng, scale = 1, variant = 'auto') {
  const g = new THREE.Group();
  const pick = variant === 'auto' ? (rng() < 0.5 ? 'oak' : 'pine') : variant;
  const greens = [0x3d8c3a, 0x4ca345, 0x5cb34d, 0x357d36];
  const leafColor = greens[Math.floor(rng() * greens.length)];
  const leafMat = stdMat(leafColor, 0.82, 0.0);
  const trunkMat = stdMat(0x70492b, 0.88, 0.0);

  if (pick === 'oak') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.58, 6), trunkMat);
    trunk.position.y = 0.29;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    g.add(trunk);

    const crownMain = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), leafMat);
    crownMain.position.set(0, 0.84, 0);
    crownMain.scale.set(1.06, 0.92, 1.02);
    crownMain.rotation.set(rng() * 0.6, rng() * 3, rng() * 0.4);
    crownMain.castShadow = true;
    crownMain.receiveShadow = true;

    const puffA = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.28, 0),
      stdMat(0x63ba52, 0.8, 0.0)
    );
    puffA.position.set(0.22, 0.96, 0.16);
    puffA.castShadow = true;

    const puffB = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.24, 0),
      stdMat(0x3b8a39, 0.84, 0.0)
    );
    puffB.position.set(-0.22, 0.72, -0.14);
    puffB.castShadow = true;

    g.add(crownMain, puffA, puffB);
  } else {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 0.48, 5), trunkMat);
    trunk.position.y = 0.24;
    trunk.castShadow = true;
    g.add(trunk);

    const tiers = [
      [0.48, 0.72, 0.64],
      [0.37, 0.62, 1.05],
      [0.24, 0.48, 1.4],
    ];
    for (const [r, h, y] of tiers) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), leafMat);
      cone.position.y = y;
      cone.rotation.y = rng() * Math.PI;
      cone.castShadow = true;
      cone.receiveShadow = true;
      g.add(cone);
    }
  }

  g.scale.setScalar(scale);
  return g;
}

/**
 * Reusable storybook Low-Poly mossy boulder.
 * Used for real obstacle cells inside the arena AND surrounding meadow.
 */
export function createStorybookRock(rng, scale = 1) {
  const g = new THREE.Group();
  const rockMat = stdMat(0x9a9992, 0.86, 0.0);
  const darkRock = stdMat(0x7d7d76, 0.9, 0.0);
  const mossMat = stdMat(0x52a142, 0.86, 0.0);

  const main = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4, 0), rockMat);
  main.position.set(0, 0.3, 0);
  main.scale.set(1.08, 0.92, 1.0);
  main.rotation.set(rng() * 1.2, rng() * 2.5, rng() * 0.5);
  main.castShadow = true;
  main.receiveShadow = true;

  const side = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), darkRock);
  side.position.set(0.24, 0.18, 0.2);
  side.castShadow = true;
  side.receiveShadow = true;

  const moss = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.26), mossMat);
  moss.position.set(-0.08, 0.56, 0.02);
  moss.rotation.y = rng() * 1.2;

  g.add(main, side, moss);
  g.scale.setScalar(scale);
  return g;
}
