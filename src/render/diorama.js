// Drop Defence v3.0 — Three.js r187 Outdoor Storybook 2.5D Low-Poly renderer (M2)
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CELL, TETROMINOES, TOWERS } from '../core/constants.js';
import { cellIndex } from '../core/pathfinding.js';
import { computeTowerStats, getShapeWorldCells, getTowerFootprintCells } from '../core/sim.js';
import { buildOutdoorEnvironment } from './environment.js';
import {
  WALL_HEIGHT,
  createCastleCoreMesh,
  createEnemyMesh,
  createImpactRingMesh,
  createSpawnPortalMesh,
  createTowerMesh,
  createWallBlockMesh,
  updateTowerVisuals,
} from './meshes.js';
import { FiberPathLayer } from './pathRibbon.js';

export const ELEV_MIN_DEG = 45;
export const ELEV_MAX_DEG = 55;
export const ELEV_DEFAULT_DEG = 55;

const ELEV_MIN_RAD = THREE.MathUtils.degToRad(ELEV_MIN_DEG);
const ELEV_MAX_RAD = THREE.MathUtils.degToRad(ELEV_MAX_DEG);
const ELEV_DEFAULT_RAD = THREE.MathUtils.degToRad(ELEV_DEFAULT_DEG);
const ELEV_TOPDOWN_RAD = Math.PI / 2 - 0.008;
const CAMERA_DIST = 31;
const INITIAL_YAW = 0;

export class DioramaRenderer {
  constructor(canvas, state, callbacks = {}) {
    this.canvas = canvas;
    this.state = state;
    this.callbacks = callbacks;

    this.originX = (state.cols - 1) / 2;
    this.originZ = (state.rows - 1) / 2;

    // Dual-mode camera: 2.5D free 360° yaw + 45°-55° pitch ⇄ locked North-up Top-Down
    this.cameraMode = '2.5d';
    this.cameraYaw = INITIAL_YAW;
    this.targetYaw = INITIAL_YAW;
    this.saved25dYaw = INITIAL_YAW;
    this.cameraElev = ELEV_DEFAULT_RAD;
    this.targetElev = ELEV_DEFAULT_RAD;
    this.saved25dElev = ELEV_DEFAULT_RAD;
    this.topDownBlend = 0;
    this.mechanicalReset = null;

    // Trauma-based smooth screen shake
    this.trauma = 0;
    this.shakeTime = 0;
    this.gateFlash = 0;

    this.hoveredCell = null;
    this.selectedCell = null;
    this.dragPreview = null; // { kind: 'block' | 'tower', handIndex?, towerType?, cell }
    this.peerGhost = null;
    this.currentPreview = null;
    this.previewTowerInfo = null;
    this.dragState = null;

    this.wallMeshes = new Map();
    this.towerMeshes = new Map();
    this.enemyMeshes = new Map();
    this.projectileMeshes = new Map();
    this.particles = [];
    this.particleMaterials = new Map();
    this.rings = [];
    this.arcs = [];
    this.portalRings = [];

    this.isMobile =
      typeof window !== 'undefined' &&
      (Boolean(window.matchMedia?.('(pointer: coarse)')?.matches) ||
        /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || ''));
    this.isRemoteClient = false;

    this.initScene();
    this.buildBoard();
    this.bindEvents();
  }

  setRemoteClient(flag) {
    this.isRemoteClient = !!flag;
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
    this.scene.environmentIntensity = 0.24;
    room.dispose();
    pmrem.dispose();
  }

  initScene() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.25 : 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; // soft since r182
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;

    // Bright sunny storybook sky (Fat Princess Adventures)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x7cc4f5);
    this.scene.fog = new THREE.FogExp2(0x9fd3f5, 0.0052);

    this.initEnvironmentIBL();

    this.frustumHalf = this.computeFrustumHalf(this.topDownBlend);
    this.targetFrustumHalf = this.frustumHalf;
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    this.camera = new THREE.OrthographicCamera(
      -this.frustumHalf * aspect,
      this.frustumHalf * aspect,
      this.frustumHalf,
      -this.frustumHalf,
      0.5,
      120
    );
    this.updateCameraTransform(0.016, true);

    // Cheerful daytime outdoor lighting rig
    const hemi = new THREE.HemisphereLight(0xc2e9ff, 0x6f9e4c, 1.35);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff5db, 2.75);
    sun.position.set(14, 26, 13);
    sun.castShadow = true;
    const shadowSize = this.isMobile ? 1024 : 2048;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.035;
    const sc = sun.shadow.camera;
    sc.near = 2;
    sc.far = 68;
    const span = Math.max(this.state.cols, this.state.rows) * 1.05;
    sc.left = -span;
    sc.right = span;
    sc.top = span;
    sc.bottom = -span;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(0x9bd2ff, 0.55);
    fill.position.set(-14, 14, -12);
    this.scene.add(fill);

    // Layer groups
    this.wallGroup = new THREE.Group();
    this.towerGroup = new THREE.Group();
    this.enemyGroup = new THREE.Group();
    this.projGroup = new THREE.Group();
    this.fxGroup = new THREE.Group();
    this.previewGroup = new THREE.Group();
    this.peerPreviewGroup = new THREE.Group();

    // Unmistakable danger-crimson monster fiber-optic routes -> Castle Keep
    this.activePathLayer = new FiberPathLayer({
      yHeight: 0.055,
      halfWidth: 0.175,
      speed: 2.2,
      spacing: 4.8,
      pulseLen: 2.3,
      baseColor: 0xc92238,
      pulseColor: 0xffe4e8,
      opacity: 0.96,
    });
    // Sky-cyan preview route for placing walls on sunlit grass
    this.previewPathLayer = new FiberPathLayer({
      yHeight: 0.11,
      halfWidth: 0.195,
      speed: 2.6,
      spacing: 4.6,
      pulseLen: 2.4,
      baseColor: 0x169be8,
      pulseColor: 0xe8fbff,
      opacity: 0.98,
    });

    // True ground-projected circular tower attack range (exact XZ circle matching sim distance check!)
    this.rangeIndicator = new THREE.Group();
    const fillGeo = new THREE.CircleGeometry(1, 64);
    fillGeo.rotateX(-Math.PI / 2);
    this.rangeFill = new THREE.Mesh(
      fillGeo,
      new THREE.MeshBasicMaterial({
        color: 0x16a8ff,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.rangeFill.renderOrder = 1;

    const rimGeo = new THREE.RingGeometry(0.955, 1.0, 64);
    rimGeo.rotateX(-Math.PI / 2);
    this.rangeRim = new THREE.Mesh(
      rimGeo,
      new THREE.MeshBasicMaterial({
        color: 0x16a8ff,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.rangeRim.renderOrder = 2;
    this.rangeIndicator.add(this.rangeFill, this.rangeRim);
    this.rangeIndicator.visible = false;

    this.scene.add(
      this.activePathLayer.group,
      this.previewPathLayer.group,
      this.rangeIndicator,
      this.wallGroup,
      this.towerGroup,
      this.enemyGroup,
      this.projGroup,
      this.previewGroup,
      this.peerPreviewGroup,
      this.fxGroup
    );

    this.previewBoxGeo = new THREE.BoxGeometry(0.92, WALL_HEIGHT, 0.92);
    this.padGeo = new THREE.BoxGeometry(0.92, 0.08, 0.92);
    this.projGeo = new THREE.SphereGeometry(0.11, 8, 6);
    this.mortarShellGeo = new THREE.SphereGeometry(0.19, 10, 8);
    this.particleGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
    this.projMaterials = {
      arrow: new THREE.MeshBasicMaterial({ color: 0x0ea5e9 }),
      frost: new THREE.MeshBasicMaterial({ color: 0x7be8ff }),
      flame: new THREE.MeshBasicMaterial({ color: 0xff7838 }),
      arcane: new THREE.MeshBasicMaterial({ color: 0xc482ff }),
      mortar: new THREE.MeshBasicMaterial({ color: 0x2e313d }),
    };
    this.tmpColor = new THREE.Color();
    this.tmpTintColor = new THREE.Color();

    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.tmpVec = new THREE.Vector3();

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
    const padFactor25d = aspect < 0.85 ? 0.98 : 0.78;
    const padFactorTop = aspect < 0.85 ? 0.72 : 0.66;
    const neededW = this.state.cols * THREE.MathUtils.lerp(padFactor25d, padFactorTop, blend) + 3.0;
    const neededH = this.state.rows * THREE.MathUtils.lerp(0.76, 0.74, blend) + THREE.MathUtils.lerp(2.8, 3.6, blend);
    return Math.max(neededH, neededW / Math.max(0.42, aspect));
  }

  getCameraState() {
    const shownElev = this.mechanicalReset ? this.cameraElev : this.targetElev;
    return {
      mode: this.cameraMode,
      yaw: this.cameraYaw,
      elev: this.cameraElev,
      elevDeg: Math.round(THREE.MathUtils.radToDeg(shownElev)),
      lockedNorth: this.cameraMode === 'topdown',
      resetting: !!this.mechanicalReset,
    };
  }

  cancelMechanicalReset() {
    if (!this.mechanicalReset) return;
    this.mechanicalReset = null;
    this.targetYaw = this.cameraYaw;
    if (this.cameraMode === '2.5d') {
      this.targetElev = Math.max(ELEV_MIN_RAD, Math.min(ELEV_MAX_RAD, this.cameraElev));
      this.saved25dYaw = this.targetYaw;
      this.saved25dElev = this.targetElev;
    }
  }

  resetToPrepDefault({ mechanical = true } = {}) {
    const endYaw = Math.round(this.cameraYaw / (Math.PI * 2)) * Math.PI * 2;
    const endElev = ELEV_DEFAULT_RAD;
    const endFrustum = this.computeFrustumHalf(0);

    const alreadyDefault =
      this.cameraMode === '2.5d' &&
      Math.abs(this.cameraYaw - endYaw) < 0.008 &&
      Math.abs(this.cameraElev - endElev) < 0.004 &&
      this.topDownBlend < 0.01;

    this.cameraMode = '2.5d';
    this.targetYaw = endYaw;
    this.saved25dYaw = endYaw;
    this.targetElev = endElev;
    this.saved25dElev = endElev;
    this.targetFrustumHalf = endFrustum;

    if (alreadyDefault) {
      this.mechanicalReset = null;
      this.cameraYaw = endYaw;
      this.cameraElev = endElev;
      this.topDownBlend = 0;
      this.frustumHalf = endFrustum;
      this.applyFrustum();
    } else if (mechanical) {
      this.mechanicalReset = {
        elapsed: 0,
        duration: 1.35,
        startYaw: this.cameraYaw,
        endYaw,
        startElev: this.cameraElev,
        endElev,
        startBlend: this.topDownBlend,
        endBlend: 0,
        startFrustum: this.frustumHalf,
        endFrustum,
      };
    } else {
      this.mechanicalReset = null;
      this.cameraYaw = endYaw;
      this.cameraElev = endElev;
      this.topDownBlend = 0;
      this.frustumHalf = endFrustum;
      this.applyFrustum();
    }
    this.callbacks.onCameraChange?.(this.getCameraState());
  }

  setElevationDeg(deg) {
    if (this.cameraMode === 'topdown') return;
    this.cancelMechanicalReset();
    const clampedDeg = Math.max(ELEV_MIN_DEG, Math.min(ELEV_MAX_DEG, Number(deg) || ELEV_DEFAULT_DEG));
    this.targetElev = THREE.MathUtils.degToRad(clampedDeg);
    this.saved25dElev = this.targetElev;
    this.callbacks.onCameraChange?.(this.getCameraState());
  }

  adjustElevation(deltaRad) {
    if (this.cameraMode === 'topdown') return;
    this.cancelMechanicalReset();
    this.targetElev = Math.max(ELEV_MIN_RAD, Math.min(ELEV_MAX_RAD, this.targetElev + deltaRad));
    this.saved25dElev = this.targetElev;
    this.callbacks.onCameraChange?.(this.getCameraState());
  }

  setCameraMode(mode) {
    const next = mode === 'topdown' ? 'topdown' : '2.5d';
    if (next === this.cameraMode) return;
    this.cancelMechanicalReset();
    this.cameraMode = next;
    if (next === 'topdown') {
      this.saved25dYaw = this.targetYaw;
      this.saved25dElev = Math.max(ELEV_MIN_RAD, Math.min(ELEV_MAX_RAD, this.targetElev));
      this.targetYaw = Math.round(this.cameraYaw / (Math.PI * 2)) * Math.PI * 2;
      this.targetElev = ELEV_TOPDOWN_RAD;
    } else {
      const k = Math.round((this.cameraYaw - this.saved25dYaw) / (Math.PI * 2));
      this.targetYaw = this.saved25dYaw + k * Math.PI * 2;
      this.targetElev = Math.max(ELEV_MIN_RAD, Math.min(ELEV_MAX_RAD, this.saved25dElev));
    }
    this.targetFrustumHalf = this.computeFrustumHalf(next === 'topdown' ? 1 : 0);
    this.callbacks.onCameraChange?.(this.getCameraState());
  }

  toggleCameraMode() {
    this.setCameraMode(this.cameraMode === '2.5d' ? 'topdown' : '2.5d');
  }

  rotateYaw(deltaRad) {
    if (this.cameraMode === 'topdown') return;
    this.cancelMechanicalReset();
    this.targetYaw += deltaRad;
  }

  resetNorth() {
    if (this.cameraMode === 'topdown') return;
    this.cancelMechanicalReset();
    this.targetYaw = Math.round(this.cameraYaw / (Math.PI * 2)) * Math.PI * 2;
  }

  updateCameraTransform(dt, instant = false) {
    const desiredBlend = this.cameraMode === 'topdown' ? 1 : 0;
    if (instant) {
      this.mechanicalReset = null;
      this.cameraYaw = this.targetYaw;
      this.cameraElev = this.targetElev;
      this.topDownBlend = desiredBlend;
      this.frustumHalf = this.targetFrustumHalf;
    } else if (this.mechanicalReset) {
      const r = this.mechanicalReset;
      r.elapsed += dt;
      const t = Math.min(1, r.elapsed / r.duration);
      // Cubic ease-in-out for deliberate mechanical return feel
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.cameraYaw = r.startYaw + (r.endYaw - r.startYaw) * ease;
      this.cameraElev = r.startElev + (r.endElev - r.startElev) * ease;
      this.topDownBlend = r.startBlend + (r.endBlend - r.startBlend) * ease;
      const prevF = this.frustumHalf;
      this.frustumHalf = r.startFrustum + (r.endFrustum - r.startFrustum) * ease;
      if (Math.abs(this.frustumHalf - prevF) > 0.002) {
        this.applyFrustum();
      }
      if (t >= 1) {
        this.mechanicalReset = null;
        this.cameraYaw = r.endYaw;
        this.cameraElev = r.endElev;
        this.topDownBlend = r.endBlend;
        this.frustumHalf = r.endFrustum;
        this.applyFrustum();
      }
    } else {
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

  showRangeAt(col, row, radius, valid = true) {
    // Ground-plane circle (y = 0.045) scaled equally in X & Z matches exact sim radius math!
    this.rangeIndicator.position.copy(this.gridToWorld(col, row, 0.045));
    this.rangeIndicator.scale.set(radius, 1, radius);
    const hex = valid ? 0x16a8ff : 0xff3b52;
    this.rangeFill.material.color.setHex(hex);
    this.rangeFill.material.opacity = valid ? 0.18 : 0.2;
    this.rangeRim.material.color.setHex(hex);
    this.rangeIndicator.visible = true;
  }

  hideRange() {
    this.rangeIndicator.visible = false;
  }

  buildBoard() {
    // 1. Bright sunny outdoor meadow valley + real tree/rock obstacle cells
    this.env = buildOutdoorEnvironment(this.state, (c, r, y = 0) => this.gridToWorld(c, r, y));
    this.scene.add(this.env.group);

    // 2. South 2x2 Medieval Storybook Castle Keep
    const coreCenter = this.getCoreWorldCenter();
    this.coreRig = createCastleCoreMesh();
    this.coreRig.group.position.copy(coreCenter);
    this.scene.add(this.coreRig.group);

    // 3. North Enemy War-Gates facing South (+Z)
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

  addWallMesh(col, row, shapeDefOrColor) {
    const idx = cellIndex(col, row, this.state.cols);
    if (this.wallMeshes.has(idx)) return;
    const g = createWallBlockMesh(shapeDefOrColor);
    g.position.copy(this.gridToWorld(col, row, 0));
    this.wallMeshes.set(idx, g);
    this.wallGroup.add(g);
  }

  setDragPreview(dragPreview) {
    this.dragPreview = dragPreview || null;
    this.syncPreview();
  }

  clearDragPreview() {
    if (!this.dragPreview) return;
    this.dragPreview = null;
    this.syncPreview();
  }

  syncPreview() {
    for (let i = this.previewGroup.children.length - 1; i >= 0; i--) {
      const child = this.previewGroup.children[i];
      this.previewGroup.remove(child);
      if (child.geometry && child.geometry !== this.previewBoxGeo && child.geometry !== this.padGeo) {
        child.geometry.dispose();
      }
      if (child.material) child.material.dispose();
    }
    this.previewPathLayer.setPaths(null, (c, r, y) => this.gridToWorld(c, r, y));
    this.activePathLayer.resetOpacity();
    this.hideRange();

    // Active drag-and-drop preview from the bottom tray
    if (this.dragPreview && this.dragPreview.cell) {
      const anchor = this.dragPreview.cell;
      if (this.dragPreview.kind === 'block') {
        const preview = this.callbacks.getBlockPreview?.(anchor.col, anchor.row, this.dragPreview.handIndex);
        this.currentPreview = preview || null;
        if (!preview || !preview.cells || preview.cells.length === 0) {
          this.callbacks.onPreviewChange?.(null);
          return;
        }
        const tint = preview.ok ? new THREE.Color(preview.color) : new THREE.Color(0xff364c);
        const mat = new THREE.MeshStandardMaterial({
          color: tint,
          emissive: tint,
          emissiveIntensity: preview.ok ? 0.35 : 0.6,
          transparent: true,
          opacity: preview.ok ? 0.66 : 0.6,
          depthWrite: false,
        });
        for (const c of preview.cells) {
          if (c.col < 0 || c.col >= this.state.cols || c.row < 0 || c.row >= this.state.rows) continue;
          const m = new THREE.Mesh(this.previewBoxGeo, mat);
          m.position.copy(this.gridToWorld(c.col, c.row, WALL_HEIGHT / 2 + 0.05));
          this.previewGroup.add(m);
        }
        if (preview.ok && preview.paths) {
          this.activePathLayer.setOpacity(0.24);
          this.previewPathLayer.setPaths(preview.paths, (c, r, y) => this.gridToWorld(c, r, y));
        }
        this.callbacks.onPreviewChange?.(preview);
        return;
      }

      if (this.dragPreview.kind === 'tower') {
        const tType = this.dragPreview.towerType || this.state.selectedTowerType;
        const check = this.callbacks.getTowerPreview?.(anchor.col, anchor.row, tType);
        this.previewTowerInfo = check;
        const def = TOWERS[tType] || TOWERS.arrow;
        const footprint = def.footprint || 1;
        const cells = check?.cells || [{ col: anchor.col, row: anchor.row }];
        const cx = check?.centerX ?? anchor.col + (footprint - 1) * 0.5;
        const cz = check?.centerZ ?? anchor.row + (footprint - 1) * 0.5;

        const padMat = new THREE.MeshBasicMaterial({
          color: check?.ok ? 0x16a8ff : 0xff3b52,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
        });
        for (const c of cells) {
          if (c.col < 0 || c.col >= this.state.cols || c.row < 0 || c.row >= this.state.rows) continue;
          const isCellWall = this.state.grid[cellIndex(c.col, c.row, this.state.cols)] === CELL.WALL;
          const pad = new THREE.Mesh(this.padGeo, padMat);
          pad.position.copy(this.gridToWorld(c.col, c.row, isCellWall ? WALL_HEIGHT + 0.06 : 0.06));
          this.previewGroup.add(pad);
        }

        const allWalls = cells.every(
          (c) =>
            c.col >= 0 &&
            c.col < this.state.cols &&
            c.row >= 0 &&
            c.row < this.state.rows &&
            this.state.grid[cellIndex(c.col, c.row, this.state.cols)] === CELL.WALL
        );
        const y = allWalls ? WALL_HEIGHT + 0.08 : 0.06;
        const ghostR = footprint > 1 ? 0.58 : 0.28;
        const ghost = new THREE.Mesh(
          new THREE.CylinderGeometry(ghostR, ghostR * 1.24, footprint > 1 ? 0.85 : 0.65, 10),
          new THREE.MeshBasicMaterial({
            color: check?.ok ? def.color : 0xff3b52,
            transparent: true,
            opacity: 0.72,
            depthWrite: false,
          })
        );
        ghost.position.copy(this.gridToWorld(cx, cz, y + 0.34));
        this.previewGroup.add(ghost);
        const previewRange = def.range + (this.state.modifiers?.rangeBonus || 0);
        this.showRangeAt(cx, cz, previewRange, !!check?.ok);
        this.callbacks.onPreviewChange?.(null);
        return;
      }
    }

    // Idle inspect state: NEVER show a lingering ghost — only show range of hovered/selected built tower
    this.currentPreview = null;
    this.previewTowerInfo = null;
    const selectedTower =
      this.state.selectedTowerId != null
        ? this.state.towers.find((t) => t.id === this.state.selectedTowerId)
        : null;
    const hoverTower = this.hoveredCell
      ? (() => {
          const hIdx = cellIndex(this.hoveredCell.col, this.hoveredCell.row, this.state.cols);
          const tid = this.state.towerGrid[hIdx];
          return tid !== -1 ? this.state.towers.find((t) => t.id === tid) : null;
        })()
      : null;

    const rangeTarget = hoverTower || selectedTower;
    if (rangeTarget) {
      const rStats = computeTowerStats(this.state, rangeTarget);
      this.showRangeAt(
        rangeTarget.centerX ?? rangeTarget.col,
        rangeTarget.centerZ ?? rangeTarget.row,
        rStats.range,
        true
      );
    }
    this.callbacks.onPreviewChange?.(null);
  }

  setPeerGhost(ghost) {
    this.peerGhost = ghost && ghost.active ? ghost : null;
    for (let i = this.peerPreviewGroup.children.length - 1; i >= 0; i--) {
      const child = this.peerPreviewGroup.children[i];
      this.peerPreviewGroup.remove(child);
      if (child.geometry && child.geometry !== this.previewBoxGeo && child.geometry !== this.padGeo) {
        child.geometry.dispose();
      }
      if (child.material) child.material.dispose();
    }
    if (!this.peerGhost || this.peerGhost.col < 0 || this.peerGhost.row < 0) return;

    const tintHex = this.peerGhost.from === 'host' ? 0x38bdf8 : 0xf472b6;
    const mat = new THREE.MeshBasicMaterial({
      color: this.peerGhost.ok ? tintHex : 0xff3b52,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    if (this.peerGhost.kind === 'block' && this.peerGhost.shapeId) {
      const cells = getShapeWorldCells(
        this.peerGhost.shapeId,
        this.peerGhost.rotation || 0,
        this.peerGhost.col,
        this.peerGhost.row
      );
      for (const c of cells) {
        if (c.col < 0 || c.col >= this.state.cols || c.row < 0 || c.row >= this.state.rows) continue;
        const m = new THREE.Mesh(this.previewBoxGeo, mat);
        m.position.copy(this.gridToWorld(c.col, c.row, WALL_HEIGHT / 2 + 0.05));
        this.peerPreviewGroup.add(m);
      }
    } else if (this.peerGhost.kind === 'tower') {
      const def = TOWERS[this.peerGhost.towerType] || TOWERS.arrow;
      const cells = getTowerFootprintCells(this.peerGhost.col, this.peerGhost.row, def.footprint || 1);
      for (const c of cells) {
        if (c.col < 0 || c.col >= this.state.cols || c.row < 0 || c.row >= this.state.rows) continue;
        const m = new THREE.Mesh(this.padGeo, mat);
        m.position.copy(this.gridToWorld(c.col, c.row, WALL_HEIGHT + 0.09));
        this.peerPreviewGroup.add(m);
      }
    }
  }

  syncFromSnapshot({ gridChanged = false, towersChanged = false } = {}) {
    if (gridChanged) {
      const shapeMap = this.state.wallShapeMap || {};
      for (let row = 0; row < this.state.rows; row++) {
        for (let col = 0; col < this.state.cols; col++) {
          const idx = cellIndex(col, row, this.state.cols);
          if (this.state.grid[idx] === CELL.WALL && !this.wallMeshes.has(idx)) {
            const shapeId = shapeMap[idx];
            this.addWallMesh(col, row, TETROMINOES[shapeId] || '#8590a8');
          }
        }
      }
      this.rebuildActivePaths();
    }
    if (towersChanged) {
      const liveIds = new Set(this.state.towers.map((t) => t.id));
      for (const id of [...this.towerMeshes.keys()]) {
        if (!liveIds.has(id)) {
          this.removeTowerMesh(id);
        }
      }
      for (const t of this.state.towers) {
        const entry = this.ensureTowerMesh(t);
        updateTowerVisuals(entry, t);
      }
      this.syncPreview();
    }
  }

  ensureTowerMesh(tower) {
    if (this.towerMeshes.has(tower.id)) return this.towerMeshes.get(tower.id);
    const entry = createTowerMesh(tower, { showOwnerRing: this.state.mode === 'coop' });
    entry.group.position.copy(
      this.gridToWorld(tower.centerX ?? tower.col, tower.centerZ ?? tower.row, tower.elevation)
    );
    this.towerGroup.add(entry.group);
    this.towerMeshes.set(tower.id, entry);
    return entry;
  }

  removeTowerMesh(towerId) {
    const entry = this.towerMeshes.get(towerId);
    if (!entry) return;
    this.towerGroup.remove(entry.group);
    entry.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
    this.towerMeshes.delete(towerId);
  }

  spawnRing(gx, gz, maxRadius, colorHex, duration = 0.36) {
    const mesh = createImpactRingMesh(colorHex);
    mesh.position.copy(this.gridToWorld(gx, gz, 0.08));
    mesh.scale.set(0.2, 1, 0.2);
    this.fxGroup.add(mesh);
    this.rings.push({
      mesh,
      maxRadius: Math.max(0.5, maxRadius),
      life: duration,
      maxLife: duration,
    });
  }

  spawnChainArc(points) {
    if (!points || points.length < 2) return;
    const verts = points.map((pt) => this.gridToWorld(pt.x, pt.z, 0.52));
    const geo = new THREE.BufferGeometry().setFromPoints(verts);
    const mat = new THREE.LineBasicMaterial({ color: 0x45e6ff, transparent: true, opacity: 1 });
    const line = new THREE.Line(geo, mat);
    this.fxGroup.add(line);
    this.arcs.push({ line, life: 0.16, maxLife: 0.16 });
  }

  ensureEnemyMesh(enemy) {
    if (this.enemyMeshes.has(enemy.id)) return this.enemyMeshes.get(enemy.id);
    const entry = createEnemyMesh(enemy);
    this.enemyGroup.add(entry.group);
    this.enemyMeshes.set(enemy.id, entry);
    return entry;
  }

  spawnBurst(wx, wy, wz, colorHex, count = 8) {
    const maxParticles = this.isMobile ? 28 : 80;
    const budget = maxParticles - this.particles.length;
    if (budget <= 0) return;
    const desired = this.isMobile ? Math.max(2, Math.round(count * 0.5)) : count;
    const actualCount = Math.min(desired, budget);

    let mat = this.particleMaterials.get(colorHex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: colorHex });
      this.particleMaterials.set(colorHex, mat);
    }
    for (let i = 0; i < actualCount; i++) {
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
        const shapeDef = TETROMINOES[ev.shapeId] || ev.color;
        for (const c of ev.cells) {
          this.addWallMesh(c.col, c.row, shapeDef);
          const p = this.gridToWorld(c.col, c.row, WALL_HEIGHT * 0.5);
          this.spawnBurst(p.x, p.y, p.z, ev.color || 0xf0e6d2, 5);
        }
        this.trauma = Math.min(1, this.trauma + 0.14);
        this.rebuildActivePaths();
        this.syncPreview();
      } else if (ev.type === 'tower_placed') {
        this.ensureTowerMesh(ev.tower);
        const p = this.gridToWorld(
          ev.tower.centerX ?? ev.tower.col,
          ev.tower.centerZ ?? ev.tower.row,
          ev.tower.elevation + 0.4
        );
        this.spawnBurst(p.x, p.y, p.z, 0x45d8ff, ev.tower.footprint > 1 ? 14 : 8);
        this.syncPreview();
      } else if (ev.type === 'tower_upgraded') {
        const entry = this.ensureTowerMesh(ev.tower);
        updateTowerVisuals(entry, ev.tower);
        const p = this.gridToWorld(
          ev.tower.centerX ?? ev.tower.col,
          ev.tower.centerZ ?? ev.tower.row,
          ev.tower.elevation + 0.6
        );
        this.spawnBurst(p.x, p.y, p.z, 0xffd24a, 12);
        this.syncPreview();
      } else if (ev.type === 'tower_rune_changed') {
        const entry = this.ensureTowerMesh(ev.tower);
        updateTowerVisuals(entry, ev.tower);
        const p = this.gridToWorld(
          ev.tower.centerX ?? ev.tower.col,
          ev.tower.centerZ ?? ev.tower.row,
          ev.tower.elevation + 0.85
        );
        this.spawnBurst(p.x, p.y, p.z, 0x6ef0ff, 10);
        this.syncPreview();
      } else if (ev.type === 'tower_sold') {
        this.removeTowerMesh(ev.towerId);
        const p = this.gridToWorld(ev.centerX, ev.centerZ, WALL_HEIGHT + 0.35);
        this.spawnBurst(p.x, p.y, p.z, 0xffe066, 12);
        this.syncPreview();
      } else if (ev.type === 'splash_hit') {
        const colorHex =
          ev.kind === 'frost' ? 0x6ce5ff : ev.kind === 'flame' ? 0xff7838 : 0xffb84d;
        this.spawnRing(ev.x, ev.z, ev.radius, colorHex, ev.kind === 'mortar' ? 0.44 : 0.3);
        const p = this.gridToWorld(ev.x, ev.z, 0.25);
        this.spawnBurst(p.x, p.y, p.z, colorHex, ev.kind === 'mortar' ? 14 : 6);
        if (ev.kind === 'mortar') {
          this.trauma = Math.min(1, this.trauma + 0.16);
        }
      } else if (ev.type === 'chain_arc') {
        this.spawnChainArc(ev.points);
      } else if (ev.type === 'enemy_heal') {
        this.spawnRing(ev.x, ev.z, ev.radius, 0x2ad69f, 0.48);
      } else if (ev.type === 'enemy_split') {
        const p = this.gridToWorld(ev.x, ev.z, 0.3);
        this.spawnBurst(p.x, p.y, p.z, 0x7df056, 10);
      } else if (ev.type === 'enemy_killed') {
        const p = this.gridToWorld(ev.enemy.x, ev.enemy.z, 0.35);
        this.spawnBurst(p.x, p.y, p.z, ev.enemy.color, ev.enemy.isBoss ? 24 : 10);
      } else if (ev.type === 'core_hit') {
        this.trauma = Math.min(1, this.trauma + 0.55);
        this.gateFlash = 1.0;
        const c = this.getCoreWorldCenter();
        this.spawnBurst(c.x, 1.2, c.z - 0.8, 0xff455a, 16);
      }
    }
  }

  update(dt, elapsed) {
    this.updateCameraTransform(dt, false);
    this.callbacks.onCameraTick?.(this.getCameraState());

    this.env.update(dt, elapsed);

    this.activePathLayer.update(elapsed);
    this.previewPathLayer.update(elapsed);

    // Castle banner flutter + gate hit flash
    if (this.coreRig) {
      for (let i = 0; i < this.coreRig.flags.length; i++) {
        this.coreRig.flags[i].rotation.y = Math.sin(elapsed * 3.0 + i) * 0.16;
      }
      if (this.gateFlash > 0) {
        this.gateFlash = Math.max(0, this.gateFlash - dt * 3.2);
        this.coreRig.gateFlashMat.emissive.setHex(0xff2e3c);
        this.coreRig.gateFlashMat.emissiveIntensity = this.gateFlash * 1.4;
      } else {
        this.coreRig.gateFlashMat.emissiveIntensity = 0;
      }
    }

    for (let i = 0; i < this.portalRings.length; i++) {
      this.portalRings[i].rotation.z = elapsed * (i % 2 === 0 ? 1.85 : -1.85);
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

    // Sync towers + banner flutter + level/rune accents
    for (const t of this.state.towers) {
      const entry = this.ensureTowerMesh(t);
      entry.turret.rotation.y = t.angle;
      entry.bow.position.z = t.type === 'mortar' ? -t.recoil * 0.16 : -t.recoil * 0.12;
      if (entry.flag) {
        entry.flag.rotation.y = Math.sin(elapsed * 3.6 + t.id) * 0.18;
      }
      if (entry.spinner) {
        entry.spinner.rotation.y = elapsed * 2.1 + t.id;
      }
      if (entry.spinnerB) {
        entry.spinnerB.rotation.z = -elapsed * 2.5 + t.id;
      }
      if (entry.flameMesh) {
        const f = 1 + Math.sin(elapsed * 14 + t.id * 2.3) * 0.1;
        entry.flameMesh.scale.set(f, 0.94 + (f - 1) * 1.8, f);
      }
      if (entry.runeOrb && entry.runeOrb.visible) {
        entry.runeOrb.rotation.y = elapsed * 3.0 + t.id;
        entry.runeOrb.position.y = (t.type === 'mortar' ? 1.38 : 1.08) + Math.sin(elapsed * 4.2 + t.id) * 0.08;
      }
    }

    // Sync enemies + facing heading + status tinting
    const liveEnemyIds = new Set();
    for (const e of this.state.enemies) {
      liveEnemyIds.add(e.id);
      const entry = this.ensureEnemyMesh(e);
      const bounce = Math.abs(Math.sin(e.travelled * 4.6)) * (e.isBoss ? 0.05 : 0.075);
      const targetPos = this.gridToWorld(e.x, e.z, bounce);
      const targetHeading = e.heading ?? 0;
      if (!entry.initialized || !this.isRemoteClient || entry.group.position.distanceToSquared(targetPos) > 6.25) {
        entry.group.position.copy(targetPos);
        entry.bodyGroup.rotation.y = targetHeading;
        entry.initialized = true;
      } else {
        const lerpAlpha = Math.min(1, dt * 15);
        entry.group.position.lerp(targetPos, lerpAlpha);
        const diff = Math.atan2(
          Math.sin(targetHeading - entry.bodyGroup.rotation.y),
          Math.cos(targetHeading - entry.bodyGroup.rotation.y)
        );
        entry.bodyGroup.rotation.y += diff * lerpAlpha;
      }
      entry.hpBarGroup.quaternion.copy(this.camera.quaternion);
      const ratio = Math.max(0.02, e.hp / Math.max(1, e.maxHp));
      entry.hpFill.scale.x = ratio;
      entry.hpFill.position.x = -(1 - ratio) * 0.31;
      entry.hpFill.material.color.setHex(ratio > 0.5 ? 0x45f086 : ratio > 0.25 ? 0xf5c842 : 0xff4c5e);

      const isSlowed = e.slowTimer > 0;
      const isBurning = e.burnTimer > 0;
      for (let mIdx = 0; mIdx < entry.tintMaterials.length; mIdx++) {
        if (e.hitFlash > 0) {
          entry.tintMaterials[mIdx].color.setHex(0xffffff);
        } else if (isSlowed && isBurning) {
          this.tmpTintColor.setHex(0xffb36b);
          this.tmpColor.copy(entry.baseColors[mIdx]).lerp(this.tmpTintColor, 0.35);
          entry.tintMaterials[mIdx].color.copy(this.tmpColor);
        } else if (isSlowed) {
          this.tmpTintColor.setHex(0x7be0ff);
          this.tmpColor.copy(entry.baseColors[mIdx]).lerp(this.tmpTintColor, 0.45);
          entry.tintMaterials[mIdx].color.copy(this.tmpColor);
        } else if (isBurning) {
          const pulse = 0.28 + Math.sin(elapsed * 16 + e.id) * 0.14;
          this.tmpTintColor.setHex(0xff7838);
          this.tmpColor.copy(entry.baseColors[mIdx]).lerp(this.tmpTintColor, pulse);
          entry.tintMaterials[mIdx].color.copy(this.tmpColor);
        } else {
          entry.tintMaterials[mIdx].color.copy(entry.baseColors[mIdx]);
        }
      }
    }
    for (const [id, entry] of this.enemyMeshes.entries()) {
      if (!liveEnemyIds.has(id)) {
        this.enemyGroup.remove(entry.group);
        for (const mat of entry.tintMaterials) mat.dispose();
        if (entry.hpFill?.material) entry.hpFill.material.dispose();
        this.enemyMeshes.delete(id);
      }
    }

    // Sync projectiles styled by tower type (reuse shared materials)
    const liveProjIds = new Set();
    for (const p of this.state.projectiles) {
      liveProjIds.add(p.id);
      let m = this.projectileMeshes.get(p.id);
      const targetPos = this.gridToWorld(p.x, p.z, p.y);
      if (!m) {
        const isMortar = p.towerType === 'mortar';
        const sharedMat = this.projMaterials[p.towerType] || this.projMaterials.arrow;
        m = new THREE.Mesh(isMortar ? this.mortarShellGeo : this.projGeo, sharedMat);
        m.position.copy(targetPos);
        this.projectileMeshes.set(p.id, m);
        this.projGroup.add(m);
      } else if (!this.isRemoteClient || m.position.distanceToSquared(targetPos) > 9.0) {
        m.position.copy(targetPos);
      } else {
        m.position.lerp(targetPos, Math.min(1, dt * 20));
      }
    }
    for (const [id, m] of this.projectileMeshes.entries()) {
      if (!liveProjIds.has(id)) {
        this.projGroup.remove(m);
        this.projectileMeshes.delete(id);
      }
    }

    // Animate impact shockwave rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.fxGroup.remove(r.mesh);
        r.mesh.geometry.dispose();
        r.mesh.material.dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const prog = 1 - r.life / r.maxLife;
      const rad = 0.25 + (r.maxRadius - 0.25) * (1 - (1 - prog) * (1 - prog));
      r.mesh.scale.set(rad, 1, rad);
      r.mesh.material.opacity = (1 - prog) * 0.85;
    }

    // Animate chain lightning arcs
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const a = this.arcs[i];
      a.life -= dt;
      if (a.life <= 0) {
        this.fxGroup.remove(a.line);
        a.line.geometry.dispose();
        a.line.material.dispose();
        this.arcs.splice(i, 1);
        continue;
      }
      a.line.material.opacity = a.life / a.maxLife;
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

    this.onWheel = (e) => {
      if (this.cameraMode !== '2.5d') return;
      e.preventDefault();
      this.adjustElevation(Math.sign(e.deltaY) * THREE.MathUtils.degToRad(1.5));
    };

    this.onPointerDown = (e) => {
      this.dragState = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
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
            this.cancelMechanicalReset();
            this.dragState.dragged = true;
            this.hoveredCell = null;
            this.syncPreview();
          }
        }
        if (this.dragState.dragged && this.cameraMode === '2.5d') {
          const stepDx = e.clientX - this.dragState.lastX;
          const stepDy = e.clientY - this.dragState.lastY;
          this.dragState.lastX = e.clientX;
          this.dragState.lastY = e.clientY;
          const sens = e.pointerType === 'touch' ? 0.009 : 0.0075;
          this.rotateYaw(-stepDx * sens);
          // Allow vertical drag to tilt pitch smoothly within 45°-55°
          this.adjustElevation(stepDy * 0.004);
          return;
        }
        this.dragState.lastX = e.clientX;
        this.dragState.lastY = e.clientY;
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

      if (!dragged && button === 2) {
        this.callbacks.onCancelSelection?.();
        return;
      }

      if (!dragged && (button === 0 || pointerType === 'touch')) {
        const cell = this.pickCell(e.clientX, e.clientY);
        if (!cell) {
          this.callbacks.onEmptyClick?.();
          return;
        }
        this.hoveredCell = pointerType === 'touch' ? null : cell;
        this.callbacks.onCellClick?.(cell.col, cell.row);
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
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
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
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    for (const r of this.rings) {
      this.fxGroup.remove(r.mesh);
      r.mesh.geometry.dispose();
      r.mesh.material.dispose();
    }
    this.rings = [];
    for (const a of this.arcs) {
      this.fxGroup.remove(a.line);
      a.line.geometry.dispose();
      a.line.material.dispose();
    }
    this.arcs = [];
    for (let i = this.peerPreviewGroup.children.length - 1; i >= 0; i--) {
      const child = this.peerPreviewGroup.children[i];
      this.peerPreviewGroup.remove(child);
      if (child.geometry && child.geometry !== this.previewBoxGeo && child.geometry !== this.padGeo) {
        child.geometry.dispose();
      }
      if (child.material) child.material.dispose();
    }
    this.activePathLayer.dispose();
    this.previewPathLayer.dispose();
    for (const mat of Object.values(this.projMaterials || {})) mat.dispose();
    for (const mat of this.particleMaterials.values()) mat.dispose();
    this.particleMaterials.clear();
    this.previewBoxGeo?.dispose();
    this.padGeo?.dispose();
    this.projGeo?.dispose();
    this.mortarShellGeo?.dispose();
    this.particleGeo?.dispose();
    if (this.envTex) this.envTex.dispose();
    this.renderer.dispose();
  }
}
