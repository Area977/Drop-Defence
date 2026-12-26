// Drop Defence v3.0 — Three.js r187 2.5D Low-Poly diorama renderer (M1.2 Refinement)
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BONUS, CELL, TOWERS } from '../core/constants.js';
import { cellIndex } from '../core/pathfinding.js';
import { buildIslandEnvironment } from './environment.js';
import {
  WALL_HEIGHT,
  createArrowTowerMesh,
  createEmberCoreMesh,
  createEnemyMesh,
  createSpawnPortalMesh,
  createWallBlockMesh,
} from './meshes.js';
import { FiberPathLayer } from './pathRibbon.js';

const ELEV_25D_RAD = THREE.MathUtils.degToRad(40);
const ELEV_TOPDOWN_RAD = Math.PI / 2 - 0.008; // avoid gimbal flip while staying strictly North-up
const CAMERA_DIST = 30;
const INITIAL_YAW = 0.24;

export class DioramaRenderer {
  constructor(canvas, state, callbacks = {}) {
    this.canvas = canvas;
    this.state = state;
    this.callbacks = callbacks;

    this.originX = (state.cols - 1) / 2;
    this.originZ = (state.rows - 1) / 2;

    // Dual-mode camera: 2.5D free 360° horizontal orbit (locked pitch) ⇄ fixed North-up Top-Down
    this.cameraMode = '2.5d';
    this.cameraYaw = INITIAL_YAW;
    this.targetYaw = INITIAL_YAW;
    this.saved25dYaw = INITIAL_YAW;
    this.cameraElev = ELEV_25D_RAD;
    this.targetElev = ELEV_25D_RAD;
    this.topDownBlend = 0;

    // Trauma-based smooth screen shake (game-feel)
    this.trauma = 0;
    this.shakeTime = 0;

    this.hoveredCell = null;
    this.selectedCell = null;
    this.currentPreview = null;
    this.previewTowerInfo = null;
    this.dragState = null;

    this.wallMeshes = new Map();
    this.towerMeshes = new Map();
    this.enemyMeshes = new Map();
    this.projectileMeshes = new Map();
    this.particles = [];
    this.portalRings = [];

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

  initEnvironmentIBL() {
    if (this.envTex) {
      this.envTex.dispose();
      this.envTex = null;
    }
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envTex = pmrem.fromScene(room, 0.04).texture;
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.3;
    room.dispose();
    pmrem.dispose();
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
    this.renderer.toneMappingExposure = 1.06;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1b293d);
    this.scene.fog = new THREE.FogExp2(0x1b293d, 0.0085);

    this.initEnvironmentIBL();

    // Orthographic camera keeps true 2.5D tabletop proportions
    this.frustumHalf = this.computeFrustumHalf(this.topDownBlend);
    this.targetFrustumHalf = this.frustumHalf;
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    this.camera = new THREE.OrthographicCamera(
      -this.frustumHalf * aspect,
      this.frustumHalf * aspect,
      this.frustumHalf,
      -this.frustumHalf,
      0.5,
      110
    );
    this.updateCameraTransform(0.016, true);

    // Golden-dusk Thronefall-inspired lighting rig (r155+ physical units)
    const hemi = new THREE.HemisphereLight(0x9bcaff, 0x5c4636, 1.25);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffe4b8, 2.85);
    key.position.set(12, 20, 11);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.035;
    const sc = key.shadow.camera;
    sc.near = 2;
    sc.far = 56;
    const span = Math.max(this.state.cols, this.state.rows) * 0.92;
    sc.left = -span;
    sc.right = span;
    sc.top = span;
    sc.bottom = -span;
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x63a6eb, 0.75);
    rim.position.set(-14, 10, -12);
    this.scene.add(rim);

    const coreCenter = this.getCoreWorldCenter();
    this.coreLight = new THREE.PointLight(0xff8c38, 6.5, 10.5, 1.7);
    this.coreLight.position.set(coreCenter.x, 1.9, coreCenter.z);
    this.scene.add(this.coreLight);

    // Layer groups
    this.wallGroup = new THREE.Group();
    this.towerGroup = new THREE.Group();
    this.enemyGroup = new THREE.Group();
    this.projGroup = new THREE.Group();
    this.fxGroup = new THREE.Group();
    this.previewGroup = new THREE.Group();

    // Dual Fiber-Optic traveling light path ribbons (calm readable pulse)
    this.activePathLayer = new FiberPathLayer({
      yHeight: 0.06,
      halfWidth: 0.165,
      speed: 2.2,
      spacing: 4.8,
      pulseLen: 2.3,
      baseColor: 0xe39430,
      pulseColor: 0xfff8d6,
      opacity: 0.96,
    });
    this.previewPathLayer = new FiberPathLayer({
      yHeight: 0.115,
      halfWidth: 0.185,
      speed: 2.7,
      spacing: 4.6,
      pulseLen: 2.4,
      baseColor: 0x28e69a,
      pulseColor: 0xd8fff2,
      opacity: 0.98,
    });

    this.scene.add(
      this.activePathLayer.group,
      this.previewPathLayer.group,
      this.wallGroup,
      this.towerGroup,
      this.enemyGroup,
      this.projGroup,
      this.previewGroup,
      this.fxGroup
    );

    // Reusable geometries for preview/particles/projectiles
    this.previewBoxGeo = new THREE.BoxGeometry(0.92, WALL_HEIGHT, 0.92);
    this.projGeo = new THREE.SphereGeometry(0.11, 8, 6);
    this.particleGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);

    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.tmpVec = new THREE.Vector3();

    this.buildAmbientEmbers();

    // Range indicator ring for tower placement
    const ringGeo = new THREE.RingGeometry(0.95, 1.0, 48);
    ringGeo.rotateX(-Math.PI / 2);
    this.rangeRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0x4be8ff,
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.rangeRing.visible = false;
    this.rangeRing.position.y = 0.08;
    this.previewGroup.add(this.rangeRing);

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

  computeFrustumHalf(blend = 0) {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const padFactor25d = aspect < 0.85 ? 1.02 : 0.82;
    const padFactorTop = aspect < 0.85 ? 0.72 : 0.66;
    const neededW = this.state.cols * THREE.MathUtils.lerp(padFactor25d, padFactorTop, blend) + 3.0;
    const neededH = this.state.rows * THREE.MathUtils.lerp(0.76, 0.76, blend) + THREE.MathUtils.lerp(2.8, 3.8, blend);
    return Math.max(neededH, neededW / Math.max(0.42, aspect));
  }

  getCameraState() {
    return {
      mode: this.cameraMode,
      yaw: this.cameraYaw,
      elev: this.cameraElev,
      lockedNorth: this.cameraMode === 'topdown',
    };
  }

  setCameraMode(mode) {
    const next = mode === 'topdown' ? 'topdown' : '2.5d';
    if (next === this.cameraMode) return;
    this.cameraMode = next;
    if (next === 'topdown') {
      this.saved25dYaw = this.targetYaw;
      this.targetYaw = Math.round(this.cameraYaw / (Math.PI * 2)) * Math.PI * 2;
      this.targetElev = ELEV_TOPDOWN_RAD;
    } else {
      const k = Math.round((this.cameraYaw - this.saved25dYaw) / (Math.PI * 2));
      this.targetYaw = this.saved25dYaw + k * Math.PI * 2;
      this.targetElev = ELEV_25D_RAD;
    }
    this.targetFrustumHalf = this.computeFrustumHalf(next === 'topdown' ? 1 : 0);
    this.callbacks.onCameraChange?.(this.getCameraState());
  }

  toggleCameraMode() {
    this.setCameraMode(this.cameraMode === '2.5d' ? 'topdown' : '2.5d');
  }

  rotateYaw(deltaRad) {
    if (this.cameraMode === 'topdown') return;
    this.targetYaw += deltaRad;
  }

  resetNorth() {
    if (this.cameraMode === 'topdown') return;
    this.targetYaw = Math.round(this.cameraYaw / (Math.PI * 2)) * Math.PI * 2;
  }

  updateCameraTransform(dt, instant = false) {
    const desiredBlend = this.cameraMode === 'topdown' ? 1 : 0;
    if (instant) {
      this.cameraYaw = this.targetYaw;
      this.cameraElev = this.targetElev;
      this.topDownBlend = desiredBlend;
      this.frustumHalf = this.targetFrustumHalf;
    } else {
      // Frame-rate-independent exponential smoothing (camera-systems)
      const k = 1 - Math.exp(-11 * dt);
      this.cameraYaw += (this.targetYaw - this.cameraYaw) * k;
      this.cameraElev += (this.targetElev - this.cameraElev) * k;
      this.topDownBlend += (desiredBlend - this.topDownBlend) * k;

      const prevF = this.frustumHalf;
      this.frustumHalf += (this.targetFrustumHalf - this.frustumHalf) * k;
      if (Math.abs(this.frustumHalf - prevF) > 0.002) {
        this.applyFrustum();
      }
    }

    const horiz = Math.cos(this.cameraElev) * CAMERA_DIST;
    const y = Math.sin(this.cameraElev) * CAMERA_DIST;

    // Smooth trauma² summed-sine camera shake (game-feel)
    let shakeX = 0;
    let shakeY = 0;
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - dt * 1.4);
      this.shakeTime += dt * 32;
      const amp = this.trauma * this.trauma * 0.42;
      shakeX = Math.sin(this.shakeTime * 1.7) * amp;
      shakeY = Math.sin(this.shakeTime * 2.3) * amp * 0.7;
    }

    this.camera.position.set(
      Math.sin(this.cameraYaw) * horiz + shakeX,
      y + shakeY,
      Math.cos(this.cameraYaw) * horiz
    );
    this.camera.lookAt(shakeX * 0.25, 0.2, 0);
  }

  applyFrustum() {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    this.camera.left = -this.frustumHalf * aspect;
    this.camera.right = this.frustumHalf * aspect;
    this.camera.top = this.frustumHalf;
    this.camera.bottom = -this.frustumHalf;
    this.camera.updateProjectionMatrix();
  }

  buildAmbientEmbers() {
    const count = 48;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * (this.state.cols + 8);
      positions[i * 3 + 1] = 0.5 + Math.random() * 5.2;
      positions[i * 3 + 2] = (Math.random() - 0.5) * (this.state.rows + 8);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffc66e,
      size: 0.16,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this.embers = new THREE.Points(geo, mat);
    this.scene.add(this.embers);
  }

  buildBoard() {
    // 1. Sculpted floating highland island courtyard & scenery
    this.env = buildIslandEnvironment(this.state, (c, r, y = 0) => this.gridToWorld(c, r, y));
    this.scene.add(this.env.group);

    // 2. South 2x2 Ember Core Citadel
    const coreCenter = this.getCoreWorldCenter();
    this.coreRig = createEmberCoreMesh();
    this.coreRig.group.position.copy(coreCenter);
    this.scene.add(this.coreRig.group);

    // 3. North Spawn Portals facing South (+Z)
    for (const s of this.state.spawns) {
      const portal = createSpawnPortalMesh();
      portal.group.position.copy(this.gridToWorld(s.col, s.row, 0));
      this.scene.add(portal.group);
      this.portalRings.push(portal.ring);
    }

    this.rebuildActivePaths();
  }

  rebuildActivePaths() {
    this.activePathLayer.setPaths(this.state.spawnPaths, (c, r, y) => this.gridToWorld(c, r, y));
  }

  addWallMesh(col, row, colorHex = '#8590a8') {
    const idx = cellIndex(col, row, this.state.cols);
    if (this.wallMeshes.has(idx)) return;
    const g = createWallBlockMesh(colorHex);
    g.position.copy(this.gridToWorld(col, row, 0));
    this.wallMeshes.set(idx, g);
    this.wallGroup.add(g);
  }

  syncPreview() {
    for (let i = this.previewGroup.children.length - 1; i >= 0; i--) {
      const child = this.previewGroup.children[i];
      if (child === this.rangeRing) continue;
      this.previewGroup.remove(child);
      if (child.geometry && child.geometry !== this.previewBoxGeo) child.geometry.dispose();
      if (child.material) child.material.dispose();
    }
    this.previewPathLayer.setPaths(null, (c, r, y) => this.gridToWorld(c, r, y));
    this.activePathLayer.resetOpacity();
    this.rangeRing.visible = false;

    const anchor = this.selectedCell || this.hoveredCell;
    if (!anchor) {
      this.currentPreview = null;
      this.previewTowerInfo = null;
      this.callbacks.onPreviewChange?.(null);
      return;
    }

    if (this.state.tool === 'block') {
      if (this.state.phase !== 'prep' || this.state.hand.length === 0) {
        this.currentPreview = null;
        this.callbacks.onPreviewChange?.(null);
        return;
      }
      const preview = this.callbacks.getBlockPreview?.(anchor.col, anchor.row);
      this.currentPreview = preview;
      if (!preview || !preview.cells || preview.cells.length === 0) {
        this.callbacks.onPreviewChange?.(preview || null);
        return;
      }

      const mat = new THREE.MeshStandardMaterial({
        color: preview.ok ? 0x3ef0a0 : 0xff4659,
        emissive: preview.ok ? 0x168052 : 0x80121f,
        emissiveIntensity: 0.72,
        transparent: true,
        opacity: 0.54,
        depthWrite: false,
      });

      for (const c of preview.cells) {
        if (c.col < 0 || c.col >= this.state.cols || c.row < 0 || c.row >= this.state.rows) continue;
        const m = new THREE.Mesh(this.previewBoxGeo, mat);
        m.position.copy(this.gridToWorld(c.col, c.row, WALL_HEIGHT / 2 + 0.05));
        this.previewGroup.add(m);
      }

      if (preview.ok && preview.paths) {
        this.activePathLayer.setOpacity(0.26);
        this.previewPathLayer.setPaths(preview.paths, (c, r, y) => this.gridToWorld(c, r, y));
      }
      this.callbacks.onPreviewChange?.(preview);
    } else {
      const check = this.callbacks.getTowerPreview?.(anchor.col, anchor.row);
      this.previewTowerInfo = check;
      const idx = cellIndex(anchor.col, anchor.row, this.state.cols);
      const isWall = this.state.grid[idx] === CELL.WALL;
      const y = isWall ? WALL_HEIGHT + 0.06 : 0.16;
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

      this.rangeRing.position.copy(this.gridToWorld(anchor.col, anchor.row, isWall ? WALL_HEIGHT + 0.09 : 0.18));
      this.rangeRing.scale.set(range, range, 1);
      this.rangeRing.material.color.setHex(check?.ok ? 0x4be8ff : 0xff4659);
      this.rangeRing.visible = true;
      this.callbacks.onPreviewChange?.(null);
    }
  }

  ensureTowerMesh(tower) {
    if (this.towerMeshes.has(tower.id)) return this.towerMeshes.get(tower.id);
    const entry = createArrowTowerMesh();
    entry.group.position.copy(this.gridToWorld(tower.col, tower.row, tower.elevation));
    this.towerGroup.add(entry.group);
    this.towerMeshes.set(tower.id, entry);
    return entry;
  }

  ensureEnemyMesh(enemy) {
    if (this.enemyMeshes.has(enemy.id)) return this.enemyMeshes.get(enemy.id);
    const entry = createEnemyMesh(enemy);
    this.enemyGroup.add(entry.group);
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
        life: 0.36 + Math.random() * 0.24,
        maxLife: 0.6,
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
        this.trauma = Math.min(1, this.trauma + 0.14);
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
        this.trauma = Math.min(1, this.trauma + 0.58);
        const c = this.getCoreWorldCenter();
        this.spawnBurst(c.x, 1.4, c.z, 0xff5a1f, 16);
      }
    }
  }

  update(dt, elapsed) {
    this.updateCameraTransform(dt, false);
    this.callbacks.onCameraTick?.(this.getCameraState());

    // Update sculpted environment animations (crystals, braziers, banners, clouds)
    this.env.update(dt, elapsed);

    // Update fiber-optic traveling pulses
    this.activePathLayer.update(elapsed);
    this.previewPathLayer.update(elapsed);

    // Core crystal hover & halo spin
    if (this.coreRig) {
      this.coreRig.crystal.rotation.y = elapsed * 0.85;
      this.coreRig.crystal.position.y = 1.62 + Math.sin(elapsed * 2.2) * 0.13;
      this.coreRig.halo.rotation.z = elapsed * 0.65;
      this.coreRig.flame.scale.set(1, 0.9 + Math.sin(elapsed * 8.5) * 0.16, 1);
      this.coreLight.intensity = 5.8 + Math.sin(elapsed * 3.4) * 1.1;
    }

    // Spawn portal rings spin
    for (let i = 0; i < this.portalRings.length; i++) {
      this.portalRings[i].rotation.z = elapsed * (i % 2 === 0 ? 1.85 : -1.85);
    }

    // Ambient embers float gently upward
    if (this.embers) {
      const pos = this.embers.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) + dt * 0.36;
        if (y > 6.0) y = 0.5;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
    }

    // Wall drop-in pop animation
    for (const g of this.wallMeshes.values()) {
      if (g.userData.dropAnim > 0) {
        g.userData.dropAnim = Math.max(0, g.userData.dropAnim - dt * 5.2);
        const t = g.userData.dropAnim;
        g.position.y = t * t * 1.6;
      } else {
        g.position.y = 0;
      }
    }

    // Sync towers + banner flutter
    for (let i = 0; i < this.state.towers.length; i++) {
      const t = this.state.towers[i];
      const entry = this.ensureTowerMesh(t);
      entry.turret.rotation.y = t.angle;
      entry.bow.position.z = -t.recoil * 0.12;
      if (entry.flag) {
        entry.flag.rotation.y = Math.sin(elapsed * 3.6 + t.id) * 0.18;
      }
    }

    // Sync enemies + facing heading
    const liveEnemyIds = new Set();
    for (const e of this.state.enemies) {
      liveEnemyIds.add(e.id);
      const entry = this.ensureEnemyMesh(e);
      const bounce = Math.abs(Math.sin(e.travelled * 4.6)) * 0.075;
      entry.group.position.copy(this.gridToWorld(e.x, e.z, bounce));
      entry.bodyGroup.rotation.y = e.heading ?? 0;
      entry.hpBarGroup.quaternion.copy(this.camera.quaternion);
      const ratio = Math.max(0.02, e.hp / Math.max(1, e.maxHp));
      entry.hpFill.scale.x = ratio;
      entry.hpFill.position.x = -(1 - ratio) * 0.3;
      entry.hpFill.material.color.setHex(ratio > 0.5 ? 0x56f08c : ratio > 0.25 ? 0xf5c842 : 0xff4c5e);

      for (let mIdx = 0; mIdx < entry.tintMaterials.length; mIdx++) {
        if (e.hitFlash > 0) {
          entry.tintMaterials[mIdx].color.setHex(0xffffff);
        } else {
          entry.tintMaterials[mIdx].color.copy(entry.baseColors[mIdx]);
        }
      }
    }
    for (const [id, entry] of this.enemyMeshes.entries()) {
      if (!liveEnemyIds.has(id)) {
        this.enemyGroup.remove(entry.group);
        for (const mat of entry.tintMaterials) mat.dispose();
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

  projectWorldToScreen(vec3) {
    const v = vec3.clone().project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * window.innerWidth,
      y: (-v.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  clearSelection() {
    this.selectedCell = null;
    this.syncPreview();
  }

  bindEvents() {
    this.onContextMenu = (e) => e.preventDefault();

    this.onResize = () => {
      this.targetFrustumHalf = this.computeFrustumHalf(this.cameraMode === 'topdown' ? 1 : 0);
      this.frustumHalf = this.targetFrustumHalf;
      this.applyFrustum();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    };

    this.onContextRestored = () => {
      this.initEnvironmentIBL();
    };

    this.onPointerDown = (e) => {
      this.dragState = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        button: e.button,
        pointerType: e.pointerType,
        dragged: false,
      };
      this.canvas.setPointerCapture?.(e.pointerId);
    };

    this.onPointerMove = (e) => {
      if (this.dragState && this.dragState.id === e.pointerId) {
        const dxTotal = e.clientX - this.dragState.startX;
        const dyTotal = e.clientY - this.dragState.startY;
        const threshold = e.pointerType === 'touch' ? 10 : 8;
        if (!this.dragState.dragged && Math.hypot(dxTotal, dyTotal) > threshold) {
          if (this.cameraMode === '2.5d') {
            this.dragState.dragged = true;
            this.hoveredCell = null;
            this.syncPreview();
          }
        }
        if (this.dragState.dragged && this.cameraMode === '2.5d') {
          const stepDx = e.clientX - this.dragState.lastX;
          this.dragState.lastX = e.clientX;
          const sens = e.pointerType === 'touch' ? 0.009 : 0.0075;
          this.rotateYaw(-stepDx * sens);
          return;
        }
        this.dragState.lastX = e.clientX;
      }

      if (e.pointerType === 'touch') return;
      const cell = this.pickCell(e.clientX, e.clientY);
      const changed =
        cell?.col !== this.hoveredCell?.col || cell?.row !== this.hoveredCell?.row;
      if (changed) {
        this.hoveredCell = cell;
        this.syncPreview();
      }
    };

    this.onPointerUp = (e) => {
      if (!this.dragState || this.dragState.id !== e.pointerId) return;
      const { dragged, button, pointerType } = this.dragState;
      this.dragState = null;
      this.canvas.releasePointerCapture?.(e.pointerId);

      if (!dragged && (button === 0 || pointerType === 'touch')) {
        const cell = this.pickCell(e.clientX, e.clientY);
        if (!cell) return;
        if (pointerType === 'touch') {
          this.selectedCell = cell;
          this.syncPreview();
          this.callbacks.onTouchSelect?.(cell);
        } else {
          this.hoveredCell = cell;
          this.callbacks.onCellClick?.(cell.col, cell.row);
        }
      }
    };

    this.onPointerLeave = () => {
      if (!this.dragState) {
        this.hoveredCell = null;
        this.syncPreview();
      }
    };

    window.addEventListener('resize', this.onResize);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('pointerleave', this.onPointerLeave);
  }

  dispose() {
    window.removeEventListener('resize', this.onResize);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.activePathLayer.dispose();
    this.previewPathLayer.dispose();
    if (this.envTex) this.envTex.dispose();
    this.renderer.dispose();
  }
}
