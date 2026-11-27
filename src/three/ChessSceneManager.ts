import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Chess, Move, Square } from 'chess.js';
import type { CameraPreset, PieceColor, PieceType } from '../types/chess';
import {
  createCoordinateLabelTexture,
  createProceduralTextureSet,
  type ProceduralTextureSet,
} from './textures';
import { createStauntonLibrary, type StauntonAssetLibrary } from './stauntonPieces';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const SQUARE_SIZE = 1.0;

// Module-level reusable math helpers (zero GC inside render loop)
const _vec2 = new THREE.Vector2();
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();

export function squareToWorld(square: Square, out = new THREE.Vector3()): THREE.Vector3 {
  const fileIdx = FILES.indexOf(square[0] as (typeof FILES)[number]);
  const rankNum = parseInt(square[1], 10); // 1..8
  const x = (fileIdx - 3.5) * SQUARE_SIZE;
  const z = (4.5 - rankNum) * SQUARE_SIZE; // rank 1 -> +3.5, rank 8 -> -3.5
  return out.set(x, 0, z);
}

interface ActivePiece {
  type: PieceType;
  color: PieceColor;
  group: THREE.Group;
  square: Square;
  animFrom?: THREE.Vector3;
  animTo?: THREE.Vector3;
  animProgress?: number;
  animDuration?: number;
  isKnightJump?: boolean;
  isCaptureSlide?: boolean;
}

interface FadingCapture {
  group: THREE.Group;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  elapsed: number;
  delay: number;
  duration: number;
}

export interface SceneVisualState {
  selectedSquare: Square | null;
  legalTargets: { to: Square; isCapture: boolean }[];
  lastMove: { from: Square; to: Square } | null;
  checkSquare: Square | null;
  reducedMotion: boolean;
}

export interface ChessSceneCallbacks {
  onSquareTap: (square: Square) => void;
  onContextLost: (lost: boolean) => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class ChessSceneManager {
  private container: HTMLElement;
  private callbacks: ChessSceneCallbacks;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private envRT: THREE.WebGLRenderTarget;

  private textures: ProceduralTextureSet;
  private stauntonLib: StauntonAssetLibrary;
  private disposableGeos: THREE.BufferGeometry[] = [];
  private disposableMats: THREE.Material[] = [];
  private disposableTexs: THREE.Texture[] = [];

  private hitPlanes: THREE.Mesh[] = [];
  private raycaster = new THREE.Raycaster();

  private piecesBySquare = new Map<Square, ActivePiece>();
  private fadingCaptures: FadingCapture[] = [];

  // Board indicators
  private selectedRingMesh: THREE.Mesh;
  private checkRingMesh: THREE.Mesh;
  private lastFromHighlight: THREE.Mesh;
  private lastToHighlight: THREE.Mesh;
  private legalDotsInstanced: THREE.InstancedMesh;
  private legalRingsInstanced: THREE.InstancedMesh;

  private visualState: SceneVisualState = {
    selectedSquare: null,
    legalTargets: [],
    lastMove: null,
    checkSquare: null,
    reducedMotion: false,
  };

  // Camera preset damping
  private cameraGoal: THREE.Vector3 | null = null;

  // Render pacing
  private clock = new THREE.Clock();
  private frameId = 0;
  private renderBusy = false;
  private renderDirty = false;
  private isDisposed = false;
  private controlsMoving = false;

  // Pointer tap vs orbit tracking
  private activePointers = new Set<number>();
  private maxPointerCount = 0;
  private pointerDownPos = { x: 0, y: 0 };
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: ChessSceneCallbacks, initialPreset: CameraPreset = 'white') {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x121110);
    this.scene.fog = new THREE.FogExp2(0x121110, 0.024);

    // Mandatory studio environment reflection map on every device
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    // Camera setup (responsive FOV for portrait mobile vs widescreen desktop)
    const aspect = width / height;
    const fov = aspect < 0.8 ? 48 : 38;
    this.camera = new THREE.PerspectiveCamera(fov, aspect, 0.2, 80);
    const startPos = this.getPresetVector(initialPreset, aspect);
    this.camera.position.copy(startPos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0.2, 0);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.075;
    this.controls.enablePan = false;
    this.controls.minDistance = 6.5;
    this.controls.maxDistance = 19.5;
    this.controls.minPolarAngle = 0.14;
    this.controls.maxPolarAngle = Math.PI * 0.43;
    this.controls.rotateSpeed = 0.85;
    this.controls.zoomSpeed = 0.9;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_ROTATE,
    };

    this.controls.addEventListener('start', () => {
      // Cancel any scripted camera transition immediately when user interacts
      this.cameraGoal = null;
      this.controlsMoving = true;
      this.requestRender();
    });
    this.controls.addEventListener('change', () => {
      this.requestRender();
    });
    this.controls.addEventListener('end', () => {
      this.controlsMoving = false;
      this.requestRender();
    });

    // Textures & Staunton Piece Library
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextureSet(maxAniso);
    this.stauntonLib = createStauntonLibrary(this.textures);

    this.setupLighting();
    this.buildBoardAndTable();

    // Board visual overlay markers
    const {
      selectedRing,
      checkRing,
      lastFrom,
      lastTo,
      legalDots,
      legalRings,
    } = this.buildBoardIndicators();
    this.selectedRingMesh = selectedRing;
    this.checkRingMesh = checkRing;
    this.lastFromHighlight = lastFrom;
    this.lastToHighlight = lastTo;
    this.legalDotsInstanced = legalDots;
    this.legalRingsInstanced = legalRings;

    // Layer 1 for raycasting square hit planes only
    this.raycaster.layers.set(1);

    this.bindEvents();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.controls.update();
    this.requestRender();
  }

  private getPresetVector(preset: CameraPreset, aspect: number): THREE.Vector3 {
    const mobileScale = aspect < 0.85 ? 1.24 : 1.0;
    switch (preset) {
      case 'white':
        return new THREE.Vector3(0, 7.6 * mobileScale, 9.2 * mobileScale);
      case 'black':
        return new THREE.Vector3(0, 7.6 * mobileScale, -9.2 * mobileScale);
      case 'top':
        return new THREE.Vector3(0, 11.8 * mobileScale, 0.08);
      case 'angle':
        return new THREE.Vector3(6.6 * mobileScale, 7.2 * mobileScale, 6.6 * mobileScale);
    }
  }

  public setCameraPreset(preset: CameraPreset) {
    const aspect = this.camera.aspect || 1;
    const target = this.getPresetVector(preset, aspect);
    if (this.visualState.reducedMotion || this.isSoftwareGl) {
      this.camera.position.copy(target);
      this.cameraGoal = null;
      this.controls.update();
      this.requestRender();
    } else {
      this.cameraGoal = target;
      this.requestRender();
    }
  }

  private setupLighting() {
    // Cool sky / warm walnut ground hemisphere fill
    const hemi = new THREE.HemisphereLight(0xdce6f5, 0x3b281c, 0.78);
    this.scene.add(hemi);

    // Warm key directional light casting soft shadows
    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.9);
    keyLight.position.set(7, 12, 8);
    keyLight.castShadow = !this.isSoftwareGl;
    const shadowSize = this.isSoftwareGl ? 512 : 2048;
    keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 32;
    keyLight.shadow.camera.left = -6.8;
    keyLight.shadow.camera.right = 6.8;
    keyLight.shadow.camera.top = 6.8;
    keyLight.shadow.camera.bottom = -6.8;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    // Cool rim light from behind to sculpt walnut & ivory silhouettes
    const rimLight = new THREE.DirectionalLight(0xc9d9ff, 0.78);
    rimLight.position.set(-8, 6, -9);
    this.scene.add(rimLight);
  }

  private buildBoardAndTable() {
    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.disposableGeos.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.disposableMats.push(m);
      return m;
    };

    // Studio tabletop plinth
    const tableGeo = trackGeo(new THREE.CylinderGeometry(13, 13.4, 0.6, 48));
    const tableMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1a1715,
        roughness: 0.78,
        metalness: 0.08,
      })
    );
    const tableMesh = new THREE.Mesh(tableGeo, tableMat);
    tableMesh.position.y = -0.7;
    tableMesh.receiveShadow = true;
    this.scene.add(tableMesh);

    // Soft radial contact shadow beneath the chessboard cabinet (prevents floating)
    const shadowGeo = trackGeo(new THREE.PlaneGeometry(11.6, 11.6));
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: this.textures.contactShadow,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      })
    );
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.position.y = -0.388;
    this.scene.add(shadowPlane);

    // Outer walnut cabinet frame (top at y = -0.045)
    const cabinetGeo = trackGeo(new THREE.BoxGeometry(9.2, 0.34, 9.2));
    const cabinetMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x452a19,
        map: this.textures.boardFrame,
        roughness: 0.32,
        metalness: 0.04,
        clearcoat: 0.45,
        clearcoatRoughness: 0.25,
      })
    );
    const cabinetMesh = new THREE.Mesh(cabinetGeo, cabinetMat);
    cabinetMesh.position.y = -0.215;
    cabinetMesh.castShadow = true;
    cabinetMesh.receiveShadow = true;
    this.scene.add(cabinetMesh);

    // Brushed antique brass inlay border surrounding the 8x8 grid (top at y = -0.015)
    const brassTrimGeo = trackGeo(new THREE.BoxGeometry(8.2, 0.06, 8.2));
    const brassTrimMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd4a853,
        roughness: 0.3,
        metalness: 0.85,
      })
    );
    const brassTrimMesh = new THREE.Mesh(brassTrimGeo, brassTrimMat);
    brassTrimMesh.position.y = -0.045;
    brassTrimMesh.receiveShadow = true;
    this.scene.add(brassTrimMesh);

    // 64 inlaid walnut & maple tiles (top flush at y = 0.0)
    const tileGeo = trackGeo(new THREE.BoxGeometry(0.994, 0.1, 0.994));
    const hitGeo = trackGeo(new THREE.PlaneGeometry(SQUARE_SIZE, SQUARE_SIZE));
    hitGeo.rotateX(-Math.PI / 2);

    const lightSquareMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xe6cfa8,
        map: this.textures.mapleLight,
        roughness: 0.32,
        metalness: 0.02,
        clearcoat: 0.35,
        clearcoatRoughness: 0.24,
      })
    );

    const darkSquareMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x5c3923,
        map: this.textures.walnutDark,
        roughness: 0.34,
        metalness: 0.02,
        clearcoat: 0.35,
        clearcoatRoughness: 0.24,
      })
    );

    const hitMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));

    for (let fileIdx = 0; fileIdx < 8; fileIdx++) {
      for (let rankNum = 1; rankNum <= 8; rankNum++) {
        const square = `${FILES[fileIdx]}${rankNum}` as Square;
        const pos = squareToWorld(square, _vec3A);
        const isLight = (fileIdx + rankNum) % 2 === 0;

        const tile = new THREE.Mesh(tileGeo, isLight ? lightSquareMat : darkSquareMat);
        tile.position.set(pos.x, -0.05, pos.z);
        tile.receiveShadow = true;
        this.scene.add(tile);

        // Layer 1 hit plane at y = 0.01 for effortless square picking
        const hitPlane = new THREE.Mesh(hitGeo, hitMat);
        hitPlane.position.set(pos.x, 0.01, pos.z);
        hitPlane.layers.set(1);
        hitPlane.userData.square = square;
        this.scene.add(hitPlane);
        this.hitPlanes.push(hitPlane);
      }
    }

    // Coordinate markings along walnut frame border
    const coordGeo = trackGeo(new THREE.PlaneGeometry(0.32, 0.32));
    coordGeo.rotateX(-Math.PI / 2);

    for (let i = 0; i < 8; i++) {
      const fileLabel = FILES[i].toUpperCase();
      const fileTex = createCoordinateLabelTexture(fileLabel);
      this.disposableTexs.push(fileTex);
      const fileMat = trackMat(
        new THREE.MeshBasicMaterial({
          map: fileTex,
          transparent: true,
          opacity: 0.78,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      const x = (i - 3.5) * SQUARE_SIZE;

      const frontFile = new THREE.Mesh(coordGeo, fileMat);
      frontFile.position.set(x, -0.042, 4.34);
      this.scene.add(frontFile);

      const backFile = new THREE.Mesh(coordGeo, fileMat);
      backFile.position.set(x, -0.042, -4.34);
      backFile.rotation.y = Math.PI;
      this.scene.add(backFile);

      const rankLabel = String(i + 1);
      const rankTex = createCoordinateLabelTexture(rankLabel);
      this.disposableTexs.push(rankTex);
      const rankMat = trackMat(
        new THREE.MeshBasicMaterial({
          map: rankTex,
          transparent: true,
          opacity: 0.78,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      const z = (4.5 - (i + 1)) * SQUARE_SIZE;

      const leftRank = new THREE.Mesh(coordGeo, rankMat);
      leftRank.position.set(-4.34, -0.042, z);
      this.scene.add(leftRank);

      const rightRank = new THREE.Mesh(coordGeo, rankMat);
      rightRank.position.set(4.34, -0.042, z);
      rightRank.rotation.y = Math.PI;
      this.scene.add(rightRank);
    }
  }

  private buildBoardIndicators() {
    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.disposableGeos.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.disposableMats.push(m);
      return m;
    };

    const overlayPlaneGeo = trackGeo(new THREE.PlaneGeometry(0.96, 0.96));
    overlayPlaneGeo.rotateX(-Math.PI / 2);

    const lastMoveMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xd4a853,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );

    const lastFrom = new THREE.Mesh(overlayPlaneGeo, lastMoveMat);
    lastFrom.visible = false;
    this.scene.add(lastFrom);

    const lastTo = new THREE.Mesh(overlayPlaneGeo, lastMoveMat);
    lastTo.visible = false;
    this.scene.add(lastTo);

    // Selected square crisp brass ring
    const selectedGeo = trackGeo(new THREE.RingGeometry(0.37, 0.46, 36));
    selectedGeo.rotateX(-Math.PI / 2);
    const selectedMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf0c56e,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    const selectedRing = new THREE.Mesh(selectedGeo, selectedMat);
    selectedRing.visible = false;
    this.scene.add(selectedRing);

    // Check warning vermilion ring
    const checkGeo = trackGeo(new THREE.RingGeometry(0.36, 0.47, 36));
    checkGeo.rotateX(-Math.PI / 2);
    const checkMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xdc4c3e,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    const checkRing = new THREE.Mesh(checkGeo, checkMat);
    checkRing.visible = false;
    this.scene.add(checkRing);

    // Legal quiet move dots (InstancedMesh up to 32)
    const dotGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.02, 24));
    const dotMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd4a853,
        roughness: 0.35,
        metalness: 0.6,
        transparent: true,
        opacity: 0.85,
      })
    );
    const legalDots = new THREE.InstancedMesh(dotGeo, dotMat, 32);
    legalDots.count = 0;
    legalDots.frustumCulled = false;
    this.scene.add(legalDots);

    // Legal capture target rings (InstancedMesh up to 16)
    const ringGeo = trackGeo(new THREE.RingGeometry(0.35, 0.44, 32));
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xe69f3e,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    const legalRings = new THREE.InstancedMesh(ringGeo, ringMat, 16);
    legalRings.count = 0;
    legalRings.frustumCulled = false;
    this.scene.add(legalRings);

    return { selectedRing, checkRing, lastFrom, lastTo, legalDots, legalRings };
  }

  public syncBoard(chess: Chess, lastMoveDetail?: Move | null) {
    // If we have an explicit single move just executed, animate it smoothly
    if (lastMoveDetail) {
      const fromSq = lastMoveDetail.from;
      const toSq = lastMoveDetail.to;
      const movingPiece = this.piecesBySquare.get(fromSq);

      if (movingPiece) {
        // Handle captured piece (standard or en passant)
        let captureSquare: Square | null = null;
        if (lastMoveDetail.captured) {
          if (lastMoveDetail.flags.includes('e')) {
            // En passant captured pawn sits on toSq[0] + fromSq[1]
            captureSquare = `${toSq[0]}${fromSq[1]}` as Square;
          } else {
            captureSquare = toSq;
          }
        }

        if (captureSquare) {
          const victim = this.piecesBySquare.get(captureSquare);
          if (victim) {
            this.piecesBySquare.delete(captureSquare);
            this.queueCaptureSlide(victim.group, movingPiece.group.position, victim.group.position);
          }
        }

        // Move piece in map
        this.piecesBySquare.delete(fromSq);

        // Handle promotion: swap mesh if piece type changed
        if (lastMoveDetail.promotion) {
          this.scene.remove(movingPiece.group);
          const promoMesh = this.stauntonLib.createPieceMesh(
            lastMoveDetail.promotion,
            movingPiece.color
          );
          promoMesh.position.copy(movingPiece.group.position);
          this.scene.add(promoMesh);
          movingPiece.group = promoMesh;
          movingPiece.type = lastMoveDetail.promotion;
        }

        movingPiece.square = toSq;
        movingPiece.animFrom = movingPiece.group.position.clone();
        movingPiece.animTo = squareToWorld(toSq, new THREE.Vector3());
        movingPiece.animProgress = 0;
        movingPiece.animDuration = this.visualState.reducedMotion
          ? 0.12
          : lastMoveDetail.captured
          ? 0.34
          : 0.3;
        movingPiece.isKnightJump = movingPiece.type === 'n';
        movingPiece.isCaptureSlide = Boolean(lastMoveDetail.captured) && movingPiece.type !== 'n';
        this.piecesBySquare.set(toSq, movingPiece);

        // Handle castling rook companion glide
        if (lastMoveDetail.flags.includes('k') || lastMoveDetail.flags.includes('q')) {
          const rank = fromSq[1];
          const rookFrom = (lastMoveDetail.flags.includes('k') ? `h${rank}` : `a${rank}`) as Square;
          const rookTo = (lastMoveDetail.flags.includes('k') ? `f${rank}` : `d${rank}`) as Square;
          const rookPiece = this.piecesBySquare.get(rookFrom);
          if (rookPiece) {
            this.piecesBySquare.delete(rookFrom);
            rookPiece.square = rookTo;
            rookPiece.animFrom = rookPiece.group.position.clone();
            rookPiece.animTo = squareToWorld(rookTo, new THREE.Vector3());
            rookPiece.animProgress = 0;
            rookPiece.animDuration = this.visualState.reducedMotion ? 0.12 : 0.34;
            rookPiece.isKnightJump = false;
            rookPiece.isCaptureSlide = false;
            this.piecesBySquare.set(rookTo, rookPiece);
          }
        }

        this.requestRender();
        return;
      }
    }

    // Full board reconciliation (initial load, undo, review, new game)
    this.clearFadingCaptures();
    this.piecesBySquare.forEach((p) => this.scene.remove(p.group));
    this.piecesBySquare.clear();

    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = board[r][c];
        if (!cell) continue;
        const square = `${FILES[c]}${8 - r}` as Square;
        const group = this.stauntonLib.createPieceMesh(cell.type, cell.color);
        squareToWorld(square, group.position);
        this.scene.add(group);
        this.piecesBySquare.set(square, {
          type: cell.type,
          color: cell.color,
          group,
          square,
        });
      }
    }

    this.requestRender();
  }

  private clearFadingCaptures() {
    for (const cap of this.fadingCaptures) {
      this.scene.remove(cap.group);
    }
    this.fadingCaptures.length = 0;
  }

  private queueCaptureSlide(
    group: THREE.Group,
    attackerFrom: THREE.Vector3,
    victimPos: THREE.Vector3
  ) {
    if (this.visualState.reducedMotion) {
      this.scene.remove(group);
      return;
    }

    const startPos = victimPos.clone();
    // Slide gracefully outward along the strike vector toward the nearest board edge
    const dir = new THREE.Vector3().subVectors(victimPos, attackerFrom);
    dir.y = 0;
    if (dir.lengthSq() < 0.001) {
      dir.set(victimPos.x >= 0 ? 1 : -1, 0, 0);
    } else {
      dir.normalize();
    }

    // Add subtle lateral bias toward the closest side edge so pieces clear the board naturally
    const sideBias = victimPos.x >= 0 ? 0.65 : -0.65;
    const endPos = new THREE.Vector3(
      startPos.x + dir.x * 1.45 + sideBias,
      0.03,
      startPos.z + dir.z * 1.15
    );

    this.fadingCaptures.push({
      group,
      startPos,
      endPos,
      elapsed: 0,
      delay: 0.14,
      duration: 0.42,
    });
  }

  public updateVisualState(next: SceneVisualState) {
    this.visualState = next;

    // Selected ring
    if (next.selectedSquare) {
      squareToWorld(next.selectedSquare, _vec3A);
      this.selectedRingMesh.position.set(_vec3A.x, 0.008, _vec3A.z);
      this.selectedRingMesh.visible = true;
    } else {
      this.selectedRingMesh.visible = false;
    }

    // Check ring
    if (next.checkSquare) {
      squareToWorld(next.checkSquare, _vec3A);
      this.checkRingMesh.position.set(_vec3A.x, 0.009, _vec3A.z);
      this.checkRingMesh.visible = true;
    } else {
      this.checkRingMesh.visible = false;
    }

    // Last move highlights
    if (next.lastMove) {
      squareToWorld(next.lastMove.from, _vec3A);
      this.lastFromHighlight.position.set(_vec3A.x, 0.004, _vec3A.z);
      this.lastFromHighlight.visible = true;

      squareToWorld(next.lastMove.to, _vec3B);
      this.lastToHighlight.position.set(_vec3B.x, 0.004, _vec3B.z);
      this.lastToHighlight.visible = true;
    } else {
      this.lastFromHighlight.visible = false;
      this.lastToHighlight.visible = false;
    }

    // Legal move indicators
    let dotCount = 0;
    let ringCount = 0;
    const dummy = new THREE.Object3D();

    for (const target of next.legalTargets) {
      squareToWorld(target.to, _vec3A);
      if (target.isCapture) {
        if (ringCount < 16) {
          dummy.position.set(_vec3A.x, 0.012, _vec3A.z);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          this.legalRingsInstanced.setMatrixAt(ringCount++, dummy.matrix);
        }
      } else {
        if (dotCount < 32) {
          dummy.position.set(_vec3A.x, 0.014, _vec3A.z);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          this.legalDotsInstanced.setMatrixAt(dotCount++, dummy.matrix);
        }
      }
    }

    this.legalDotsInstanced.count = dotCount;
    this.legalDotsInstanced.instanceMatrix.needsUpdate = true;
    this.legalDotsInstanced.computeBoundingSphere();

    this.legalRingsInstanced.count = ringCount;
    this.legalRingsInstanced.instanceMatrix.needsUpdate = true;
    this.legalRingsInstanced.computeBoundingSphere();

    this.requestRender();
  }

  private bindEvents() {
    const dom = this.renderer.domElement;

    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointercancel', this.onPointerCancel);
    dom.addEventListener('webglcontextlost', this.onContextLost);
    dom.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  private onPointerDown = (e: PointerEvent) => {
    this.activePointers.add(e.pointerId);
    this.maxPointerCount = Math.max(this.maxPointerCount, this.activePointers.size);
    if (this.activePointers.size === 1) {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    const wasSinglePointerGesture = this.maxPointerCount === 1;
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size === 0) {
      this.maxPointerCount = 0;
    }

    if (!wasSinglePointerGesture) return;

    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    const distSq = dx * dx + dy * dy;

    // Under 9px movement => intentional tap/click rather than orbit drag
    if (distSq <= 81) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      _vec2.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _vec2.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(_vec2, this.camera);
      const hits = this.raycaster.intersectObjects(this.hitPlanes, false);
      if (hits.length > 0) {
        const sq = hits[0].object.userData.square as Square | undefined;
        if (sq) {
          this.callbacks.onSquareTap(sq);
        }
      }
    }
  };

  private onPointerCancel = (e: PointerEvent) => {
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size === 0) {
      this.maxPointerCount = 0;
    }
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.callbacks.onContextLost(true);
  };

  private onContextRestored = () => {
    this.callbacks.onContextLost(false);
    this.requestRender();
  };

  private handleResize() {
    if (this.isDisposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const aspect = width / height;

    this.camera.fov = aspect < 0.8 ? 48 : 38;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.requestRender();
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.isDisposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private requestRender = () => {
    if (this.isDisposed) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;

    this.frameId = requestAnimationFrame(() => {
      if (this.isDisposed) return;
      this.renderDirty = false;
      const delta = Math.min(this.clock.getDelta(), 0.05);
      let needsAnotherFrame = false;

      // 1. Camera preset damping
      if (this.cameraGoal) {
        this.camera.position.x = THREE.MathUtils.damp(
          this.camera.position.x,
          this.cameraGoal.x,
          7.5,
          delta
        );
        this.camera.position.y = THREE.MathUtils.damp(
          this.camera.position.y,
          this.cameraGoal.y,
          7.5,
          delta
        );
        this.camera.position.z = THREE.MathUtils.damp(
          this.camera.position.z,
          this.cameraGoal.z,
          7.5,
          delta
        );
        if (this.camera.position.distanceTo(this.cameraGoal) < 0.03) {
          this.camera.position.copy(this.cameraGoal);
          this.cameraGoal = null;
        } else {
          needsAnotherFrame = true;
        }
      }

      // OrbitControls damping check
      const controlsMoved = this.controls.update();
      if (controlsMoved || this.controlsMoving) {
        needsAnotherFrame = true;
      }

      // 2. Piece glide & selection lift animations
      this.piecesBySquare.forEach((piece) => {
        if (piece.animFrom && piece.animTo && piece.animProgress !== undefined && piece.animDuration) {
          piece.animProgress += delta / piece.animDuration;
          if (piece.animProgress >= 1) {
            piece.group.position.copy(piece.animTo);
            piece.animFrom = undefined;
            piece.animTo = undefined;
            piece.animProgress = undefined;
            piece.isCaptureSlide = false;
          } else {
            const t = piece.animProgress;
            const eased = 1 - Math.pow(1 - t, 3);
            piece.group.position.lerpVectors(piece.animFrom, piece.animTo, eased);
            const arcHeight = piece.isKnightJump
              ? 0.65
              : piece.isCaptureSlide
              ? 0.05
              : 0.22;
            piece.group.position.y += Math.sin(t * Math.PI) * arcHeight;
            needsAnotherFrame = true;
          }
        } else {
          const isSelected = this.visualState.selectedSquare === piece.square;
          const targetLift = isSelected && !this.visualState.reducedMotion ? 0.18 : 0;
          if (Math.abs(piece.group.position.y - targetLift) > 0.003) {
            piece.group.position.y = THREE.MathUtils.damp(
              piece.group.position.y,
              targetLift,
              15,
              delta
            );
            needsAnotherFrame = true;
          } else {
            piece.group.position.y = targetLift;
          }
        }
      });

      // 3. Smooth sliding captures
      for (let i = this.fadingCaptures.length - 1; i >= 0; i--) {
        const cap = this.fadingCaptures[i];
        cap.elapsed += delta;
        if (cap.elapsed < cap.delay) {
          needsAnotherFrame = true;
          continue;
        }
        const activeTime = cap.elapsed - cap.delay;
        const progress = Math.min(activeTime / cap.duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);

        cap.group.position.lerpVectors(cap.startPos, cap.endPos, eased);
        // Subtle low-profile hover while sliding out, then settle & scale away cleanly
        cap.group.position.y += Math.sin(progress * Math.PI) * 0.08;
        const shrinkPhase = progress > 0.65 ? (progress - 0.65) / 0.35 : 0;
        const scale = 1 - shrinkPhase * shrinkPhase;
        cap.group.scale.setScalar(Math.max(scale, 0.01));

        if (progress >= 1) {
          this.scene.remove(cap.group);
          this.fadingCaptures.splice(i, 1);
        } else {
          needsAnotherFrame = true;
        }
      }

      this.renderer.render(this.scene, this.camera);

      const done = () => {
        this.renderBusy = false;
        if (this.renderDirty || needsAnotherFrame) {
          this.requestRender();
        }
      };

      if (this.isSoftwareGl) {
        this.afterDraw(done);
      } else {
        done();
      }
    });
  };

  public dispose() {
    this.isDisposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('pointercancel', this.onPointerCancel);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.controls.dispose();
    this.stauntonLib.dispose();
    this.textures.dispose();
    this.envRT.dispose();
    this.disposableGeos.forEach((g) => g.dispose());
    this.disposableMats.forEach((m) => m.dispose());
    this.disposableTexs.forEach((t) => t.dispose());

    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
