// Drop Defence v3.0 — Three.js r187 2.5D tabletop voxel diorama renderer
import * as THREE from 'three';
import { BONUS, CELL, TOWERS } from '../core/constants.js';
import { cellIndex } from '../core/pathfinding.js';

const CAMERA_ELEV_DEG = 39;
const CAMERA_DIST = 28;
const WALL_HEIGHT = 0.88;

export class DioramaRenderer {
  constructor(canvas, state, callbacks = {}) {
    this.canvas = canvas;
    this.state = state;
    this.callbacks = callbacks;

    this.originX = (state.cols - 1) / 2;
    this.originZ = (state.rows - 1) / 2;

    this.cameraStep = 0; // 0..3 -> 90deg snaps
    this.cameraYaw = Math.PI * 0.18; // pleasing angled tabletop perspective
    this.targetYaw = this.cameraYaw;
    this.shake = 0;

    this.hoveredCell = null; // { col, row }
    this.selectedCell = null; // mobile tap preview anchor
    this.currentPreview = null; // preview result object
    this.previewTowerInfo = null;

    this.wallMeshes = new Map(); // cellIdx -> THREE.Group
    this.towerMeshes = new Map(); // tower.id -> { group, turret, bow }
    this.enemyMeshes = new Map(); // enemy.id -> { group, body, hpFill, hpBarGroup }
    this.projectileMeshes = new Map(); // proj.id -> THREE.Mesh
    this.particles = []; // { mesh, vx, vy, vz, life, maxLife }

    this.initScene();
    this.buildBoard();
    this.bindEvents();
  }

  gridToWorld(col, row, y = 0) {
    return new THREE.Vector3(col - this.originX, y, row - this.originZ);
  }

  worldToGrid(wx, wz) {
    const col = Math.round(wx + this.originX);
    const row = Math.round(wz + this.originZ);
    if (col < 0 || col >= this.state.cols || row < 0 || row >= this.state.rows) return null;
    return { col, row };
  }

  initScene() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; // soft since r182
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0f1422);
    this.scene.fog = new THREE.FogExp2(0x0f1422, 0.014);

    // Orthographic 2.5D tabletop camera
    this.frustumHalf = this.computeFrustumHalf();
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    this.camera = new THREE.OrthographicCamera(
      -this.frustumHalf * aspect,
      this.frustumHalf * aspect,
      this.frustumHalf,
      -this.frustumHalf,
      0.5,
      100
    );
    this.updateCameraTransform(true);

    // Lighting rig (r155+ physical units)
    const hemi = new THREE.HemisphereLight(0xaecbff, 0x3b2c20, 1.15);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1dc, 2.75);
    key.position.set(11, 19, 10);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.035;
    const sc = key.shadow.camera;
    sc.near = 2;
    sc.far = 52;
    const span = Math.max(this.state.cols, this.state.rows) * 0.78;
    sc.left = -span;
    sc.right = span;
    sc.top = span;
    sc.bottom = -span;
    this.scene.add(key);

    // Subtle cool rim fill from back-left
    const rim = new THREE.DirectionalLight(0x5fa4e8, 0.75);
    rim.position.set(-14, 9, -10);
    this.scene.add(rim);

    // Warm Ember Core point light (no shadow map for perf)
    const coreCenter = this.getCoreWorldCenter();
    this.coreLight = new THREE.PointLight(0xff8a3d, 6.0, 9.5, 1.8);
    this.coreLight.position.set(coreCenter.x, 1.9, coreCenter.z);
    this.scene.add(this.coreLight);

    // Shared layer groups
    this.boardGroup = new THREE.Group();
    this.wallGroup = new THREE.Group();
    this.towerGroup = new THREE.Group();
    this.enemyGroup = new THREE.Group();
    this.projGroup = new THREE.Group();
    this.fxGroup = new THREE.Group();
    this.pathGroup = new THREE.Group();
    this.previewGroup = new THREE.Group();
    this.previewPathGroup = new THREE.Group();
    this.portalRings = [];

    this.scene.add(
      this.boardGroup,
      this.pathGroup,
      this.previewPathGroup,
      this.wallGroup,
      this.towerGroup,
      this.enemyGroup,
      this.projGroup,
      this.previewGroup,
      this.fxGroup
    );

    // Shared reusable geometries
    this.unitBox = new THREE.BoxGeometry(1, 1, 1);
    this.wallBodyGeo = new THREE.BoxGeometry(0.94, WALL_HEIGHT, 0.94);
    this.wallCapGeo = new THREE.BoxGeometry(0.98, 0.14, 0.98);
    this.wallTrimGeo = new THREE.BoxGeometry(0.82, 0.06, 0.82);
    this.projGeo = new THREE.SphereGeometry(0.11, 8, 6);
    this.particleGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);

    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.tmpVec = new THREE.Vector3();

    // Floating ambient embers around the diorama
    this.buildAmbientEmbers();

    // Range indicator ring for tower placement
    const ringGeo = new THREE.RingGeometry(0.96, 1.0, 48);
    ringGeo.rotateX(-Math.PI / 2);
    this.rangeRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0x4be8ff,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.rangeRing.visible = false;
    this.rangeRing.position.y = 0.08;
    this.previewGroup.add(this.rangeRing);

    // Expose handles for automated smoke check / debugging
    Object.assign(window, { renderer: this.renderer, scene: this.scene });
  }

  getCoreWorldCenter() {
    let sx = 0;
    let sz = 0;
    for (const c of this.state.coreCells) {
      sx += c.col;
      sz += c.row;
    }
    const n = this.state.coreCells.length;
    return this.gridToWorld(sx / n, sz / n, 0);
  }

  computeFrustumHalf() {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const neededW = this.state.cols * (aspect < 0.85 ? 0.94 : 0.68) + 2.2;
    const neededH = this.state.rows * 0.72 + 2.4;
    return Math.max(neededH, neededW / Math.max(0.42, aspect));
  }

  rotateCamera(stepDelta = 1) {
    this.cameraStep = (((this.cameraStep + stepDelta) % 4) + 4) % 4;
    this.targetYaw = Math.PI * 0.18 + this.cameraStep * (Math.PI / 2);
  }

  updateCameraTransform(instant = false) {
    if (instant) {
      this.cameraYaw = this.targetYaw;
    } else {
      let diff = this.targetYaw - this.cameraYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.cameraYaw += diff * 0.16;
    }

    const elev = THREE.MathUtils.degToRad(CAMERA_ELEV_DEG);
    const horiz = Math.cos(elev) * CAMERA_DIST;
    const y = Math.sin(elev) * CAMERA_DIST;

    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake * 0.45 : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * this.shake * 0.35 : 0;

    this.camera.position.set(
      Math.sin(this.cameraYaw) * horiz + shakeX,
      y + shakeY,
      Math.cos(this.cameraYaw) * horiz
    );
    this.camera.lookAt(shakeX * 0.3, 0.25, 0);
  }

  buildAmbientEmbers() {
    const count = 42;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * (this.state.cols + 6);
      positions[i * 3 + 1] = 0.6 + Math.random() * 5.2;
      positions[i * 3 + 2] = (Math.random() - 0.5) * (this.state.rows + 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffb35c,
      size: 0.16,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.embers = new THREE.Points(geo, mat);
    this.scene.add(this.embers);
  }

  buildBoard() {
    const { cols, rows, grid, bonusGrid, coreCells, spawns } = this.state;

    // 1. Thick tabletop obsidian plinth + brass trim frame (top sits strictly below y=0 tiles to prevent z-fighting)
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(cols + 1.1, 1.35, rows + 1.1),
      new THREE.MeshStandardMaterial({ color: 0x161b2e, roughness: 0.85, metalness: 0.15 })
    );
    plinth.position.set(0, -0.84, 0); // top at -0.165
    plinth.receiveShadow = true;
    this.boardGroup.add(plinth);

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(cols + 0.44, 0.16, rows + 0.44),
      new THREE.MeshStandardMaterial({ color: 0x9c7738, roughness: 0.42, metalness: 0.68 })
    );
    frame.position.set(0, -0.15, 0); // top at -0.07 (cleanly beneath tile tops at y=0.0)
    frame.receiveShadow = true;
    this.boardGroup.add(frame);

    // 2. Floor grid tiles (checkerboard slate + bonus pedestals)
    const tileGeo = new THREE.BoxGeometry(0.95, 0.16, 0.95);
    const tileDark = new THREE.MeshStandardMaterial({ color: 0x262d42, roughness: 0.88, metalness: 0.08 });
    const tileLight = new THREE.MeshStandardMaterial({ color: 0x2f3750, roughness: 0.86, metalness: 0.08 });
    const bonusRangeMat = new THREE.MeshStandardMaterial({
      color: 0x2e6478,
      emissive: 0x185c75,
      emissiveIntensity: 0.55,
      roughness: 0.45,
      metalness: 0.25,
    });
    const bonusHasteMat = new THREE.MeshStandardMaterial({
      color: 0x7a5b2b,
      emissive: 0x875412,
      emissiveIntensity: 0.55,
      roughness: 0.45,
      metalness: 0.25,
    });
    const obsMat = new THREE.MeshStandardMaterial({ color: 0x3b3d4a, roughness: 0.92, metalness: 0.05 });

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = cellIndex(c, r, cols);
        const val = grid[idx];
        const bonus = bonusGrid[idx];
        let mat = (r + c) % 2 === 0 ? tileDark : tileLight;
        let hOffset = -0.08;
        if (bonus === BONUS.RANGE) {
          mat = bonusRangeMat;
          hOffset = 0.04;
        } else if (bonus === BONUS.HASTE) {
          mat = bonusHasteMat;
          hOffset = 0.04;
        }
        const tile = new THREE.Mesh(tileGeo, mat);
        tile.position.copy(this.gridToWorld(c, r, hOffset));
        tile.receiveShadow = true;
        if (bonus !== BONUS.NONE) {
          tile.scale.y = 2.0;
          tile.castShadow = true;
        }
        this.boardGroup.add(tile);

        // Basalt rock obstacles
        if (val === CELL.OBSTACLE) {
          const rockGroup = new THREE.Group();
          rockGroup.position.copy(this.gridToWorld(c, r, 0));
          const r1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), obsMat);
          r1.position.set(0, 0.34, 0);
          r1.scale.set(1.05, 1.15, 0.98);
          r1.rotation.set(0.3 * c, 0.7 * r, 0.2);
          r1.castShadow = true;
          r1.receiveShadow = true;
          const r2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), obsMat);
          r2.position.set(0.24, 0.2, 0.2);
          r2.castShadow = true;
          rockGroup.add(r1, r2);
          this.boardGroup.add(rockGroup);
        }
      }
    }

    // 3. 2x2 Ember Core Citadel
    const coreCenter = this.getCoreWorldCenter();
    const coreGroup = new THREE.Group();
    coreGroup.position.copy(coreCenter);

    const altar = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.48, 1.9),
      new THREE.MeshStandardMaterial({ color: 0x3f4358, roughness: 0.65, metalness: 0.25 })
    );
    altar.position.y = 0.24;
    altar.castShadow = true;
    altar.receiveShadow = true;
    coreGroup.add(altar);

    const altarTrim = new THREE.Mesh(
      new THREE.BoxGeometry(1.52, 0.14, 1.52),
      new THREE.MeshStandardMaterial({ color: 0xc99d4e, roughness: 0.35, metalness: 0.75 })
    );
    altarTrim.position.y = 0.54;
    altarTrim.castShadow = true;
    coreGroup.add(altarTrim);

    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0xffa63d,
      emissive: 0xff5a1f,
      emissiveIntensity: 1.5,
      roughness: 0.18,
      metalness: 0.15,
    });
    this.coreCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), crystalMat);
    this.coreCrystal.scale.set(0.85, 1.45, 0.85);
    this.coreCrystal.position.y = 1.55;
    this.coreCrystal.castShadow = true;
    coreGroup.add(this.coreCrystal);

    const coreHaloGeo = new THREE.TorusGeometry(0.86, 0.045, 8, 32);
    coreHaloGeo.rotateX(Math.PI / 2);
    this.coreHalo = new THREE.Mesh(
      coreHaloGeo,
      new THREE.MeshBasicMaterial({ color: 0xffd07a, transparent: true, opacity: 0.85 })
    );
    this.coreHalo.position.y = 1.15;
    coreGroup.add(this.coreHalo);

    this.boardGroup.add(coreGroup);

    // 4. Spawn Portals
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x201d30, roughness: 0.75, metalness: 0.3 });
    for (const s of spawns) {
      const pGroup = new THREE.Group();
      pGroup.position.copy(this.gridToWorld(s.col, s.row, 0));

      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.5, 0.14, 12),
        new THREE.MeshStandardMaterial({ color: 0x3b204d, emissive: 0x5c187a, emissiveIntensity: 0.55 })
      );
      pad.position.y = 0.07;
      pGroup.add(pad);

      const archL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.1, 0.18), pillarMat);
      archL.position.set(-0.22, 0.55, -0.36);
      archL.castShadow = true;
      const archR = archL.clone();
      archR.position.set(-0.22, 0.55, 0.36);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.96), pillarMat);
      lintel.position.set(-0.22, 1.12, 0);
      lintel.castShadow = true;
      pGroup.add(archL, archR, lintel);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.32, 0.045, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0xcf6bff, transparent: true, opacity: 0.9 })
      );
      ring.rotation.y = Math.PI / 2;
      ring.position.set(-0.2, 0.62, 0);
      pGroup.add(ring);
      this.portalRings.push(ring);

      this.boardGroup.add(pGroup);
    }

    this.rebuildActivePaths();
  }

  rebuildPathLines(targetGroup, paths, color, yHeight, opacity) {
    while (targetGroup.children.length > 0) {
      const child = targetGroup.children.pop();
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    }
    if (!paths) return;

    const lineMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
    });

    for (const sp of paths) {
      const pts = sp.points;
      if (!pts || pts.length < 2) continue;
      const vectors = pts.map((p) => this.gridToWorld(p.col, p.row, yHeight));
      const curve = new THREE.CurvePath();
      for (let i = 0; i < vectors.length - 1; i++) {
        curve.add(new THREE.LineCurve3(vectors[i], vectors[i + 1]));
      }
      const tubeGeo = new THREE.TubeGeometry(curve, Math.max(8, pts.length * 3), 0.055, 4, false);
      const mesh = new THREE.Mesh(tubeGeo, lineMat);
      targetGroup.add(mesh);
    }
  }

  rebuildActivePaths() {
    this.rebuildPathLines(this.pathGroup, this.state.spawnPaths, 0xe8a856, 0.06, 0.52);
  }

  addWallMesh(col, row, colorHex = '#8590a8') {
    const idx = cellIndex(col, row, this.state.cols);
    if (this.wallMeshes.has(idx)) return;

    const g = new THREE.Group();
    g.position.copy(this.gridToWorld(col, row, 0));

    const body = new THREE.Mesh(
      this.wallBodyGeo,
      new THREE.MeshStandardMaterial({ color: 0x5c6478, roughness: 0.82, metalness: 0.12 })
    );
    body.position.y = WALL_HEIGHT / 2;
    body.castShadow = true;
    body.receiveShadow = true;

    const cap = new THREE.Mesh(
      this.wallCapGeo,
      new THREE.MeshStandardMaterial({ color: 0x737d94, roughness: 0.72, metalness: 0.18 })
    );
    cap.position.y = WALL_HEIGHT - 0.04;
    cap.castShadow = true;
    cap.receiveShadow = true;

    const trim = new THREE.Mesh(
      this.wallTrimGeo,
      new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.45, metalness: 0.35 })
    );
    trim.position.y = WALL_HEIGHT + 0.035;
    trim.receiveShadow = true;

    g.add(body, cap, trim);
    // Start slightly raised for drop-in pop animation
    g.userData.dropAnim = 1.0;
    this.wallMeshes.set(idx, g);
    this.wallGroup.add(g);
  }

  syncPreview() {
    // Clear old preview block meshes (keep rangeRing at index 0)
    for (let i = this.previewGroup.children.length - 1; i >= 0; i--) {
      const child = this.previewGroup.children[i];
      if (child === this.rangeRing) continue;
      this.previewGroup.remove(child);
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    }
    this.rebuildPathLines(this.previewPathGroup, null, 0x44f0a8, 0.12, 0.9);
    this.rangeRing.visible = false;

    const anchor = this.selectedCell || this.hoveredCell;
    if (!anchor) {
      this.currentPreview = null;
      this.previewTowerInfo = null;
      this.callbacks.onPreviewChange?.(null);
      return;
    }

    if (this.state.tool === 'block') {
      const preview = this.callbacks.getBlockPreview?.(anchor.col, anchor.row);
      this.currentPreview = preview;
      if (!preview || !preview.cells) return;

      const mat = new THREE.MeshStandardMaterial({
        color: preview.ok ? 0x3ef0a0 : 0xff4659,
        emissive: preview.ok ? 0x168052 : 0x80121f,
        emissiveIntensity: 0.75,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      });

      for (const c of preview.cells) {
        if (c.col < 0 || c.col >= this.state.cols || c.row < 0 || c.row >= this.state.rows) continue;
        const m = new THREE.Mesh(this.wallBodyGeo, mat);
        m.position.copy(this.gridToWorld(c.col, c.row, WALL_HEIGHT / 2 + 0.06));
        this.previewGroup.add(m);
      }

      if (preview.ok && preview.paths) {
        this.rebuildPathLines(this.previewPathGroup, preview.paths, 0x44f0a8, 0.13, 0.92);
      }
      this.callbacks.onPreviewChange?.(preview);
    } else {
      const check = this.callbacks.getTowerPreview?.(anchor.col, anchor.row);
      this.previewTowerInfo = check;
      const idx = cellIndex(anchor.col, anchor.row, this.state.cols);
      const isWall = this.state.grid[idx] === CELL.WALL;
      const y = isWall ? WALL_HEIGHT + 0.1 : 0.25;
      const bonus = this.state.bonusGrid[idx];
      const def = TOWERS[this.state.selectedTowerType] || TOWERS.arrow;
      const range = def.range * (bonus === BONUS.RANGE ? 1.2 : 1.0);

      const ghost = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.36, 0.65, 8),
        new THREE.MeshBasicMaterial({
          color: check?.ok ? 0x4be8ff : 0xff4659,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
        })
      );
      ghost.position.copy(this.gridToWorld(anchor.col, anchor.row, y + 0.32));
      this.previewGroup.add(ghost);

      this.rangeRing.position.copy(this.gridToWorld(anchor.col, anchor.row, isWall ? WALL_HEIGHT + 0.09 : 0.14));
      this.rangeRing.scale.set(range, range, 1);
      this.rangeRing.material.color.setHex(check?.ok ? 0x4be8ff : 0xff4659);
      this.rangeRing.visible = true;
      this.callbacks.onPreviewChange?.(null);
    }
  }

  ensureTowerMesh(tower) {
    if (this.towerMeshes.has(tower.id)) return this.towerMeshes.get(tower.id);
    const g = new THREE.Group();
    g.position.copy(this.gridToWorld(tower.col, tower.row, tower.elevation));

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.38, 0.34, 8),
      new THREE.MeshStandardMaterial({ color: 0x3b445c, roughness: 0.65, metalness: 0.35 })
    );
    base.position.y = 0.17;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    const turret = new THREE.Group();
    turret.position.y = 0.44;
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.24, 0.34),
      new THREE.MeshStandardMaterial({ color: 0xc99d4e, roughness: 0.35, metalness: 0.7 })
    );
    head.castShadow = true;
    turret.add(head);

    const bow = new THREE.Group();
    const barrel = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.09, 0.46),
      new THREE.MeshStandardMaterial({ color: 0x4be8ff, emissive: 0x16789c, emissiveIntensity: 0.4, roughness: 0.3 })
    );
    barrel.position.set(0, 0.04, 0.22);
    barrel.castShadow = true;
    const arms = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.07, 0.09),
      new THREE.MeshStandardMaterial({ color: 0x70542c, roughness: 0.55, metalness: 0.3 })
    );
    arms.position.set(0, 0.04, 0.34);
    arms.castShadow = true;
    bow.add(barrel, arms);
    turret.add(bow);

    g.add(turret);
    this.towerGroup.add(g);
    const entry = { group: g, turret, bow };
    this.towerMeshes.set(tower.id, entry);
    return entry;
  }

  ensureEnemyMesh(enemy) {
    if (this.enemyMeshes.has(enemy.id)) return this.enemyMeshes.get(enemy.id);
    const g = new THREE.Group();

    const mat = new THREE.MeshStandardMaterial({
      color: enemy.color,
      roughness: enemy.type === 'armored' ? 0.35 : 0.7,
      metalness: enemy.type === 'armored' ? 0.65 : 0.1,
    });

    let bodyGeo;
    if (enemy.type === 'runner') {
      bodyGeo = new THREE.ConeGeometry(0.28, 0.56, 5);
    } else if (enemy.type === 'armored') {
      bodyGeo = new THREE.BoxGeometry(0.56, 0.66, 0.56);
    } else {
      bodyGeo = new THREE.BoxGeometry(0.44, 0.5, 0.44);
    }

    const body = new THREE.Mesh(bodyGeo, mat);
    body.scale.setScalar(enemy.scale);
    body.position.y = 0.3;
    body.castShadow = true;
    g.add(body);

    // Floating micro HP bar
    const hpBarGroup = new THREE.Group();
    hpBarGroup.position.y = 0.92 * enemy.scale;
    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.1),
      new THREE.MeshBasicMaterial({ color: 0x101320, side: THREE.DoubleSide })
    );
    const hpFill = new THREE.Mesh(
      new THREE.PlaneGeometry(0.56, 0.06),
      new THREE.MeshBasicMaterial({ color: 0x56f08c, side: THREE.DoubleSide })
    );
    hpFill.position.z = 0.01;
    hpBarGroup.add(bg, hpFill);
    g.add(hpBarGroup);

    this.enemyGroup.add(g);
    const entry = { group: g, body, hpFill, hpBarGroup, baseColor: new THREE.Color(enemy.color) };
    this.enemyMeshes.set(enemy.id, entry);
    return entry;
  }

  spawnBurst(wx, wy, wz, colorHex, count = 8) {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.particleGeo, mat);
      m.position.set(wx, wy, wz);
      const angle = Math.random() * Math.PI * 2;
      const spd = 1.4 + Math.random() * 2.8;
      this.fxGroup.add(m);
      this.particles.push({
        mesh: m,
        vx: Math.cos(angle) * spd,
        vy: 2.0 + Math.random() * 2.5,
        vz: Math.sin(angle) * spd,
        life: 0.38 + Math.random() * 0.25,
        maxLife: 0.63,
      });
    }
  }

  consumeEvents(events) {
    for (const ev of events) {
      if (ev.type === 'block_placed') {
        for (const c of ev.cells) {
          this.addWallMesh(c.col, c.row, ev.color);
          const p = this.gridToWorld(c.col, c.row, WALL_HEIGHT * 0.5);
          this.spawnBurst(p.x, p.y, p.z, 0xd8c39a, 5);
        }
        this.rebuildActivePaths();
        this.syncPreview();
      } else if (ev.type === 'tower_placed') {
        this.ensureTowerMesh(ev.tower);
        const p = this.gridToWorld(ev.tower.col, ev.tower.row, ev.tower.elevation + 0.4);
        this.spawnBurst(p.x, p.y, p.z, 0x4be8ff, 8);
        this.syncPreview();
      } else if (ev.type === 'enemy_killed') {
        const p = this.gridToWorld(ev.enemy.x, ev.enemy.z, 0.35);
        this.spawnBurst(p.x, p.y, p.z, ev.enemy.color, 10);
      } else if (ev.type === 'core_hit') {
        this.shake = 1.0;
        const c = this.getCoreWorldCenter();
        this.spawnBurst(c.x, 1.4, c.z, 0xff5a1f, 14);
      }
    }
  }

  update(dt, elapsed) {
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 3.5);
    this.updateCameraTransform(false);

    // Core crystal hover & pulse
    if (this.coreCrystal) {
      this.coreCrystal.rotation.y = elapsed * 0.85;
      this.coreCrystal.position.y = 1.55 + Math.sin(elapsed * 2.2) * 0.14;
      this.coreHalo.rotation.z = elapsed * 0.55;
      this.coreLight.intensity = 5.4 + Math.sin(elapsed * 3.4) * 1.1;
    }

    // Spawn portal rings spin
    for (let i = 0; i < this.portalRings.length; i++) {
      this.portalRings[i].rotation.z = elapsed * (i % 2 === 0 ? 1.8 : -1.8);
    }

    // Ambient embers float gently upward
    if (this.embers) {
      const pos = this.embers.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) + dt * 0.38;
        if (y > 6.0) y = 0.5;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
    }

    // Wall drop-in bounce
    for (const g of this.wallMeshes.values()) {
      if (g.userData.dropAnim > 0) {
        g.userData.dropAnim = Math.max(0, g.userData.dropAnim - dt * 5.2);
        const t = g.userData.dropAnim;
        g.position.y = t * t * 1.6;
      } else {
        g.position.y = 0;
      }
    }

    // Sync towers
    for (const t of this.state.towers) {
      const entry = this.ensureTowerMesh(t);
      entry.turret.rotation.y = t.angle;
      entry.bow.position.z = -t.recoil * 0.12;
    }

    // Sync enemies
    const liveEnemyIds = new Set();
    for (const e of this.state.enemies) {
      liveEnemyIds.add(e.id);
      const entry = this.ensureEnemyMesh(e);
      const bounce = Math.abs(Math.sin(e.travelled * 4.5)) * 0.08;
      entry.group.position.copy(this.gridToWorld(e.x, e.z, bounce));
      entry.hpBarGroup.quaternion.copy(this.camera.quaternion);
      const ratio = Math.max(0.02, e.hp / Math.max(1, e.maxHp));
      entry.hpFill.scale.x = ratio;
      entry.hpFill.position.x = -(1 - ratio) * 0.28;
      entry.hpFill.material.color.setHex(ratio > 0.5 ? 0x56f08c : ratio > 0.25 ? 0xf5c842 : 0xff4c5e);
      if (e.hitFlash > 0) {
        entry.body.material.color.setHex(0xffffff);
      } else {
        entry.body.material.color.copy(entry.baseColor);
      }
    }
    for (const [id, entry] of this.enemyMeshes.entries()) {
      if (!liveEnemyIds.has(id)) {
        this.enemyGroup.remove(entry.group);
        entry.body.geometry.dispose();
        entry.body.material.dispose();
        this.enemyMeshes.delete(id);
      }
    }

    // Sync projectiles
    const liveProjIds = new Set();
    for (const p of this.state.projectiles) {
      liveProjIds.add(p.id);
      let m = this.projectileMeshes.get(p.id);
      if (!m) {
        m = new THREE.Mesh(
          this.projGeo,
          new THREE.MeshBasicMaterial({ color: 0x8ef5ff })
        );
        this.projectileMeshes.set(p.id, m);
        this.projGroup.add(m);
      }
      m.position.copy(this.gridToWorld(p.x, p.z, p.y));
    }
    for (const [id, m] of this.projectileMeshes.entries()) {
      if (!liveProjIds.has(id)) {
        this.projGroup.remove(m);
        this.projectileMeshes.delete(id);
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.fxGroup.remove(pt.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      pt.vy -= 9.8 * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y = Math.max(0.05, pt.mesh.position.y + pt.vy * dt);
      pt.mesh.position.z += pt.vz * dt;
      pt.mesh.scale.setScalar(Math.max(0.05, pt.life / pt.maxLife));
    }

    this.renderer.render(this.scene, this.camera);
  }

  pickCell(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    if (this.raycaster.ray.intersectPlane(this.groundPlane, this.tmpVec)) {
      return this.worldToGrid(this.tmpVec.x, this.tmpVec.z);
    }
    return null;
  }

  clearSelection() {
    this.selectedCell = null;
    this.syncPreview();
  }

  bindEvents() {
    this.onResize = () => {
      const aspect = window.innerWidth / Math.max(1, window.innerHeight);
      this.frustumHalf = this.computeFrustumHalf();
      this.camera.left = -this.frustumHalf * aspect;
      this.camera.right = this.frustumHalf * aspect;
      this.camera.top = this.frustumHalf;
      this.camera.bottom = -this.frustumHalf;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    };

    this.onPointerMove = (e) => {
      if (e.pointerType === 'touch') return;
      const cell = this.pickCell(e.clientX, e.clientY);
      const changed =
        (cell?.col !== this.hoveredCell?.col) || (cell?.row !== this.hoveredCell?.row);
      if (changed) {
        this.hoveredCell = cell;
        this.syncPreview();
      }
    };

    this.onPointerDown = (e) => {
      if (e.button !== 0 && e.pointerType !== 'touch') return;
      const cell = this.pickCell(e.clientX, e.clientY);
      if (!cell) return;
      if (e.pointerType === 'touch') {
        // Mobile tap-to-preview mode to avoid finger occlusion
        this.selectedCell = cell;
        this.syncPreview();
        this.callbacks.onTouchSelect?.(cell);
      } else {
        this.hoveredCell = cell;
        this.callbacks.onCellClick?.(cell.col, cell.row);
      }
    };

    this.onPointerLeave = () => {
      this.hoveredCell = null;
      this.syncPreview();
    };

    window.addEventListener('resize', this.onResize);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointerleave', this.onPointerLeave);
  }

  dispose() {
    window.removeEventListener('resize', this.onResize);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.renderer.dispose();
  }
}
