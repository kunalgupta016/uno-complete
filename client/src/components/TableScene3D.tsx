import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { Card, CharacterModelId, SanitizedGameState, SanitizedPlayer } from '@uno/shared';
import { CardBackId, CardStyleId, ThemeId, UNO_THEMES } from '../themes/themes';
import {
  attachCardToHumanHand,
  getOrCreateSeatedHuman,
  HumanCharacterInstance,
  normalizeHumanId,
  playHumanAnim,
  preloadHumanCharacter,
  releaseSeatedHuman,
  updateHumanCharacter,
} from '../three/rpmCharacterLoader';
import {
  disposeCardTextures,
  getCardBackTexture,
  getCardFaceTexture,
} from '../three/cardTextures';
import {
  getOrBuildLoungeRoom,
  LOUNGE_ROOMS,
  LoungeRoomId,
} from '../three/loungeEnvironmentBuilder';

export type CameraPreset = 'table' | 'seat' | 'top';

export interface SeatScreenAnchor {
  playerId: string;
  x: number;
  y: number;
  visible: boolean;
}

interface FlyingCardAnim {
  mesh: THREE.Mesh;
  start: THREE.Vector3;
  end: THREE.Vector3;
  startRot: THREE.Euler;
  endRot: THREE.Euler;
  elapsed: number;
  duration: number;
  arcHeight: number;
  onComplete?: () => void;
}

interface ShockwaveAnim {
  mesh: THREE.Mesh;
  elapsed: number;
  duration: number;
}

interface TableScene3DProps {
  state: SanitizedGameState;
  themeId: ThemeId;
  loungeId: LoungeRoomId;
  cardBackId: CardBackId;
  cardStyleId: CardStyleId;
  cameraPreset: CameraPreset;
  onDrawPileClick: () => void;
  onSeatPositions?: (anchors: SeatScreenAnchor[]) => void;
  onReady?: () => void;
}

const FELT_COLORS: Record<
  ThemeId,
  { felt: string; rim: string; skyTop: string; skyHorizon: string; floor: string; rug: string }
> = {
  'classic-velvet': {
    felt: '#115e46',
    rim: '#6b3e26',
    skyTop: '#16384d',
    skyHorizon: '#2b5876',
    floor: '#5c3c24',
    rug: '#7c2d12',
  },
  'midnight-espresso': {
    felt: '#2d221c',
    rim: '#543822',
    skyTop: '#2a1b2e',
    skyHorizon: '#59333b',
    floor: '#4a3020',
    rug: '#78350f',
  },
  'sunlit-riviera': {
    felt: '#2f855a',
    rim: '#8c5338',
    skyTop: '#2b6cb0',
    skyHorizon: '#90cdf4',
    floor: '#a8845c',
    rug: '#c05621',
  },
  'tokyo-arcade': {
    felt: '#172033',
    rim: '#2d3748',
    skyTop: '#1e1b4b',
    skyHorizon: '#581c87',
    floor: '#262b40',
    rug: '#0e7490',
  },
  'nordic-paper': {
    felt: '#2b6cb0',
    rim: '#8c6239',
    skyTop: '#64748b',
    skyHorizon: '#cbd5e1',
    floor: '#a47e58',
    rug: '#334155',
  },
};

const CAM_POS_TABLE = new THREE.Vector3(0, 4.95, 5.5);
const CAM_POS_TABLE_PORTRAIT = new THREE.Vector3(0, 6.25, 7.35);
const CAM_POS_SEAT = new THREE.Vector3(0.85, 3.05, 5.1);
const CAM_POS_TOP = new THREE.Vector3(0, 6.9, 3.0);
const CAM_LOOK_AT = new THREE.Vector3(0, 0.85, -0.25);

function disposeMeshResources(mesh: THREE.Mesh) {
  mesh.geometry?.dispose();
  if (Array.isArray(mesh.material)) {
    mesh.material.forEach((m) => m.dispose());
  } else {
    mesh.material?.dispose();
  }
}

const HUMAN_MODELS: CharacterModelId[] = ['maya', 'alex', 'leo', 'zoe'];

function getSeatTransforms(count: number): { pos: THREE.Vector3; rotY: number }[] {
  if (count === 2) {
    return [
      { pos: new THREE.Vector3(0, 0.02, 2.85), rotY: Math.PI },
      { pos: new THREE.Vector3(0, 0.02, -2.55), rotY: 0 },
    ];
  }
  if (count === 3) {
    return [
      { pos: new THREE.Vector3(0, 0.02, 2.85), rotY: Math.PI },
      { pos: new THREE.Vector3(-2.45, 0.02, -0.75), rotY: Math.PI * 0.35 },
      { pos: new THREE.Vector3(2.45, 0.02, -0.75), rotY: -Math.PI * 0.35 },
    ];
  }
  if (count === 4) {
    return [
      { pos: new THREE.Vector3(0, 0.02, 2.9), rotY: Math.PI },
      { pos: new THREE.Vector3(-2.6, 0.02, 0), rotY: Math.PI / 2 },
      { pos: new THREE.Vector3(0, 0.02, -2.55), rotY: 0 },
      { pos: new THREE.Vector3(2.6, 0.02, 0), rotY: -Math.PI / 2 },
    ];
  }
  const res: { pos: THREE.Vector3; rotY: number }[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const r = i === 0 ? 2.9 : 2.65;
    const x = -Math.sin(angle) * r;
    const z = Math.cos(angle) * r;
    res.push({ pos: new THREE.Vector3(x, 0.02, z), rotY: Math.atan2(-x, -z) });
  }
  return res;
}

function buildChairMesh(rimColor: string): THREE.Group {
  const chair = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: rimColor, roughness: 0.55 });
  const cushionMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85 });

  const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.1, 24), cushionMat);
  cushion.position.y = 0.44;
  cushion.castShadow = true;
  cushion.receiveShadow = true;
  chair.add(cushion);

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 0.4, 16), woodMat);
  base.position.y = 0.2;
  base.castShadow = true;
  chair.add(base);

  return chair;
}

export const TableScene3D: React.FC<TableScene3DProps> = ({
  state,
  themeId,
  loungeId,
  cardBackId,
  cardStyleId,
  cameraPreset,
  onDrawPileClick,
  onSeatPositions,
  onReady,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef(state);
  const themeRef = useRef(themeId);
  const loungeRef = useRef(loungeId);
  const backRef = useRef(cardBackId);
  const styleRef = useRef(cardStyleId);
  const camPresetRef = useRef(cameraPreset);
  const onDrawClickRef = useRef(onDrawPileClick);
  const onSeatsRef = useRef(onSeatPositions);
  const onReadyRef = useRef(onReady);
  const readyFiredRef = useRef(false);

  stateRef.current = state;
  themeRef.current = themeId;
  loungeRef.current = loungeId;
  backRef.current = cardBackId;
  styleRef.current = cardStyleId;
  camPresetRef.current = cameraPreset;
  onDrawClickRef.current = onDrawPileClick;
  onSeatsRef.current = onSeatPositions;
  onReadyRef.current = onReady;

  const prevStateRef = useRef<SanitizedGameState | null>(null);
  const inFlightDiscardIdRef = useRef<string | null>(null);
  const sceneObjectsRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    feltMat: THREE.MeshStandardMaterial;
    rimMat: THREE.MeshStandardMaterial;
    activeRingMat: THREE.MeshBasicMaterial;
    activeLoungeGroup: THREE.Group | null;
    directionRing: THREE.Mesh;
    drawPileGroup: THREE.Group;
    drawPileHitbox: THREE.Mesh;
    discardTopMesh: THREE.Mesh;
    characters: Map<string, HumanCharacterInstance>;
    loadingIds: Set<string>;
    chairs: Map<string, THREE.Group>;
    flyingCards: FlyingCardAnim[];
    shockwaves: ShockwaveAnim[];
    cardGeo: THREE.BoxGeometry;
  } | null>(null);

  useEffect(() => {
    HUMAN_MODELS.forEach((m) => preloadHumanCharacter(m).catch(() => {}));

    const container = containerRef.current;
    if (!container) return;

    const isMobileOrLowPower =
      window.innerWidth < 768 || (navigator.hardwareConcurrency ?? 4) <= 2;

    const roomInfo = LOUNGE_ROOMS.find((r) => r.id === loungeRef.current) ?? LOUNGE_ROOMS[0];
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(roomInfo.bgHex);
    scene.fog = new THREE.FogExp2(roomInfo.bgHex, 0.018);

    const initAspect = container.clientWidth / Math.max(1, container.clientHeight);
    const getResponsiveFov = (asp: number) => (asp < 0.6 ? 64 : asp < 0.85 ? 55 : 44);
    const camera = new THREE.PerspectiveCamera(
      getResponsiveFov(initAspect),
      initAspect,
      0.1,
      50
    );
    if (initAspect < 0.85) {
      camera.position.copy(CAM_POS_TABLE_PORTRAIT);
    } else {
      camera.position.set(0, 4.85, 5.35);
    }
    camera.lookAt(CAM_LOOK_AT);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isMobileOrLowPower,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobileOrLowPower ? 1.0 : 1.5));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = !isMobileOrLowPower;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    // Soft studio 3-point lighting for natural human skin & fabric response
    const ambient = new THREE.AmbientLight('#ffffff', 0.9);
    scene.add(ambient);

    const hemi = new THREE.HemisphereLight('#fff7ed', '#1e293b', 0.7);
    scene.add(hemi);

    const spot = new THREE.SpotLight('#fffbeb', 48, 22, Math.PI / 3.5, 0.55, 1.3);
    spot.position.set(0, 8.2, 0.2);
    spot.castShadow = true;
    spot.shadow.mapSize.set(512, 512);
    spot.shadow.bias = -0.0005;
    scene.add(spot);

    const rimLight = new THREE.DirectionalLight('#bae6fd', 0.5);
    rimLight.position.set(-4, 3, -4);
    scene.add(rimLight);

    // Subtle warm under-table fill so seated legs & stools remain softly lit
    const underFill = new THREE.PointLight('#fde68a', 0.9, 7);
    underFill.position.set(0, 0.45, 0);
    scene.add(underFill);

    // Table rim & felt
    const palette = FELT_COLORS[themeRef.current];
    const rimMat = new THREE.MeshStandardMaterial({
      color: palette.rim,
      roughness: 0.4,
      metalness: 0.15,
    });
    const tableRim = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.35, 0.2, 48), rimMat);
    tableRim.position.y = 0.65;
    tableRim.receiveShadow = true;
    tableRim.castShadow = true;
    scene.add(tableRim);

    const feltMat = new THREE.MeshStandardMaterial({
      color: palette.felt,
      roughness: 0.9,
      metalness: 0.02,
    });
    const tableFelt = new THREE.Mesh(new THREE.CylinderGeometry(2.08, 2.08, 0.21, 48), feltMat);
    tableFelt.position.y = 0.655;
    tableFelt.receiveShadow = true;
    scene.add(tableFelt);

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.72, 0.65, 20),
      new THREE.MeshStandardMaterial({ color: '#1a1412', roughness: 0.6 })
    );
    pedestal.position.y = 0.28;
    scene.add(pedestal);

    // Pre-built 3D Room Environment (cached & lag-free!)
    const activeLoungeGroup = getOrBuildLoungeRoom(loungeRef.current);
    scene.add(activeLoungeGroup);

    const activeRingMat = new THREE.MeshBasicMaterial({
      color: '#dc2626',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    const directionRing = new THREE.Mesh(new THREE.RingGeometry(0.96, 1.06, 48), activeRingMat);
    directionRing.rotation.x = -Math.PI / 2;
    directionRing.position.y = 0.77;
    scene.add(directionRing);

    const cardGeo = new THREE.BoxGeometry(0.38, 0.008, 0.55);

    const drawPileGroup = new THREE.Group();
    drawPileGroup.position.set(-0.44, 0.775, 0);
    drawPileGroup.scale.set(1.42, 1.0, 1.42);
    scene.add(drawPileGroup);

    const sideMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.6 });
    const backTex = getCardBackTexture(backRef.current, themeRef.current);
    const backMat = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.75 });

    for (let i = 0; i < 6; i++) {
      const layer = new THREE.Mesh(cardGeo, [sideMat, sideMat, backMat, sideMat, sideMat, sideMat]);
      layer.position.y = i * 0.012;
      layer.castShadow = true;
      layer.receiveShadow = true;
      drawPileGroup.add(layer);
    }

    const drawPileHitbox = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.24, 0.96),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    drawPileHitbox.position.set(-0.44, 0.83, 0);
    scene.add(drawPileHitbox);

    const discardBase = new THREE.Mesh(
      cardGeo,
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.7 })
    );
    discardBase.position.set(0.44, 0.775, 0);
    discardBase.scale.set(1.42, 1.0, 1.42);
    discardBase.rotation.y = 0.12;
    discardBase.receiveShadow = true;
    scene.add(discardBase);

    const topDiscard = stateRef.current.discardPile[stateRef.current.discardPile.length - 1];
    const topFaceTex = topDiscard
      ? getCardFaceTexture(topDiscard, themeRef.current, styleRef.current)
      : backTex;
    const discardTopMesh = new THREE.Mesh(cardGeo, [
      sideMat,
      sideMat,
      new THREE.MeshStandardMaterial({
        map: topFaceTex,
        roughness: 0.88,
        metalness: 0.0,
        emissive: new THREE.Color('#ffffff'),
        emissiveMap: topFaceTex,
        emissiveIntensity: 0.24,
      }),
      sideMat,
      sideMat,
      sideMat,
    ]);
    discardTopMesh.position.set(0.44, 0.794, 0);
    discardTopMesh.scale.set(1.42, 1.0, 1.42);
    discardTopMesh.castShadow = true;
    discardTopMesh.receiveShadow = true;
    scene.add(discardTopMesh);

    sceneObjectsRef.current = {
      scene,
      camera,
      feltMat,
      rimMat,
      activeRingMat,
      activeLoungeGroup,
      directionRing,
      drawPileGroup,
      drawPileHitbox,
      discardTopMesh,
      characters: new Map(),
      loadingIds: new Set(),
      chairs: new Map(),
      flyingCards: [],
      shockwaves: [],
      cardGeo,
    };

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const handlePointerDown = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObject(drawPileHitbox, false);
      if (hits.length > 0) {
        onDrawClickRef.current();
      }
    };
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);

    const handleResize = () => {
      if (!container) return;
      const asp = container.clientWidth / Math.max(1, container.clientHeight);
      camera.aspect = asp;
      camera.fov = getResponsiveFov(asp);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', handleResize);

    let rafId = 0;
    let isPaused = document.hidden;
    let lastTime = performance.now();
    const startTime = lastTime;
    const tempVec = new THREE.Vector3();
    let lastAnchors: SeatScreenAnchor[] = [];
    let anchorCheckAccum = 0.2;

    const animate = (now: number) => {
      if (isPaused) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const elapsed = (now - startTime) / 1000;

      const objs = sceneObjectsRef.current;
      if (!objs) return;

      const preset = camPresetRef.current;
      const targetCamPos =
        preset === 'top'
          ? CAM_POS_TOP
          : preset === 'seat'
          ? CAM_POS_SEAT
          : camera.aspect < 0.85
          ? CAM_POS_TABLE_PORTRAIT
          : CAM_POS_TABLE;
      camera.position.lerp(targetCamPos, Math.min(1, dt * 4.5));
      camera.lookAt(CAM_LOOK_AT);

      const dir = stateRef.current.direction;
      objs.directionRing.rotation.z += dt * 0.65 * dir;

      const curState = stateRef.current;
      const curPlayerId = curState.players[curState.currentPlayerIndex]?.id;
      anchorCheckAccum += dt;
      const shouldCheckAnchors = onSeatsRef.current && anchorCheckAccum >= 0.12;
      const anchors: SeatScreenAnchor[] = [];
      const w = container.clientWidth;
      const h = container.clientHeight;

      for (const [pid, inst] of objs.characters.entries()) {
        updateHumanCharacter(inst, dt, elapsed, pid === curPlayerId);

        if (shouldCheckAnchors) {
          if (inst.bones.head) {
            inst.bones.head.getWorldPosition(tempVec);
            tempVec.y += 0.36;
          } else {
            tempVec.copy(inst.root.position);
            tempVec.y += 1.85;
          }
          tempVec.project(camera);
          anchors.push({
            playerId: pid,
            x: Math.round((tempVec.x * 0.5 + 0.5) * w),
            y: Math.round((-tempVec.y * 0.5 + 0.5) * h),
            visible: tempVec.z < 1,
          });
        }
      }
      if (shouldCheckAnchors && onSeatsRef.current) {
        anchorCheckAccum = 0;
        const changed =
          anchors.length !== lastAnchors.length ||
          anchors.some((a, i) => {
            const prevA = lastAnchors[i];
            return (
              !prevA ||
              prevA.playerId !== a.playerId ||
              prevA.visible !== a.visible ||
              Math.abs(prevA.x - a.x) > 3 ||
              Math.abs(prevA.y - a.y) > 3
            );
          });
        if (changed) {
          lastAnchors = anchors;
          onSeatsRef.current(anchors);
        }
      }

      for (let i = objs.flyingCards.length - 1; i >= 0; i--) {
        const anim = objs.flyingCards[i];
        anim.elapsed += dt;
        const p = Math.min(1, anim.elapsed / anim.duration);
        const ease = 1 - Math.pow(1 - p, 3);

        anim.mesh.position.lerpVectors(anim.start, anim.end, ease);
        anim.mesh.position.y += Math.sin(p * Math.PI) * anim.arcHeight;
        anim.mesh.rotation.x = THREE.MathUtils.lerp(anim.startRot.x, anim.endRot.x, ease);
        anim.mesh.rotation.y =
          THREE.MathUtils.lerp(anim.startRot.y, anim.endRot.y, ease) + p * Math.PI * 0.35;
        anim.mesh.rotation.z = THREE.MathUtils.lerp(anim.startRot.z, anim.endRot.z, ease);

        if (p >= 1) {
          objs.scene.remove(anim.mesh);
          if (Array.isArray(anim.mesh.material)) {
            anim.mesh.material.forEach((m) => m.dispose());
          } else {
            anim.mesh.material.dispose();
          }
          anim.onComplete?.();
          objs.flyingCards.splice(i, 1);
        }
      }

      for (let i = objs.shockwaves.length - 1; i >= 0; i--) {
        const sw = objs.shockwaves[i];
        sw.elapsed += dt;
        const p = Math.min(1, sw.elapsed / sw.duration);
        const s = 1 + p * 2.6;
        sw.mesh.scale.set(s, s, 1);
        (sw.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.8;
        if (p >= 1) {
          objs.scene.remove(sw.mesh);
          sw.mesh.geometry.dispose();
          (sw.mesh.material as THREE.Material).dispose();
          objs.shockwaves.splice(i, 1);
        }
      }

      renderer.render(scene, camera);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        isPaused = true;
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        isPaused = false;
        lastTime = performance.now();
        if (!rafId) {
          rafId = requestAnimationFrame(animate);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    if (!isPaused) {
      rafId = requestAnimationFrame(animate);
    }

    const objsRef = sceneObjectsRef.current!;
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);

      // Clear pending character action timers & release pooled characters/cached room cleanly
      for (const inst of objsRef.characters.values()) {
        if (inst.actionTimeoutId !== null) {
          window.clearTimeout(inst.actionTimeoutId);
          inst.actionTimeoutId = null;
        }
        releaseSeatedHuman(inst);
      }
      if (objsRef.activeLoungeGroup && objsRef.activeLoungeGroup.parent) {
        objsRef.activeLoungeGroup.parent.remove(objsRef.activeLoungeGroup);
      }

      for (const anim of objsRef.flyingCards) {
        objsRef.scene.remove(anim.mesh);
        if (Array.isArray(anim.mesh.material)) {
          anim.mesh.material.forEach((m) => m.dispose());
        } else {
          anim.mesh.material.dispose();
        }
      }
      objsRef.flyingCards.length = 0;

      for (const sw of objsRef.shockwaves) {
        objsRef.scene.remove(sw.mesh);
        disposeMeshResources(sw.mesh);
      }
      objsRef.shockwaves.length = 0;

      disposeMeshResources(tableRim);
      disposeMeshResources(tableFelt);
      disposeMeshResources(pedestal);
      disposeMeshResources(directionRing);
      disposeMeshResources(drawPileHitbox);
      disposeMeshResources(discardBase);
      disposeMeshResources(discardTopMesh);
      sideMat.dispose();
      backMat.dispose();
      cardGeo.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      disposeCardTextures();
      renderer.dispose();
      sceneObjectsRef.current = null;
    };
  }, []);

  // Live-switch 3D Room Background when user picks another room in CustomizeModal
  useEffect(() => {
    const objs = sceneObjectsRef.current;
    if (!objs) return;
    if (objs.activeLoungeGroup && objs.activeLoungeGroup.parent) {
      objs.activeLoungeGroup.parent.remove(objs.activeLoungeGroup);
    }
    const nextRoom = getOrBuildLoungeRoom(loungeId);
    objs.scene.add(nextRoom);
    objs.activeLoungeGroup = nextRoom;
    const roomInfo = LOUNGE_ROOMS.find((r) => r.id === loungeId) ?? LOUNGE_ROOMS[0];
    objs.scene.background = new THREE.Color(roomInfo.bgHex);
    if (objs.scene.fog instanceof THREE.FogExp2) {
      objs.scene.fog.color.set(roomInfo.bgHex);
    }
  }, [loungeId]);

  useEffect(() => {
    const objs = sceneObjectsRef.current;
    if (!objs) return;

    const theme = UNO_THEMES[themeId];
    const feltPalette = FELT_COLORS[themeId];
    objs.feltMat.color.set(feltPalette.felt);
    objs.rimMat.color.set(feltPalette.rim);
    objs.activeRingMat.color.set(theme.cardColors[state.activeColor].bg);

    const backTex = getCardBackTexture(cardBackId, themeId);
    objs.drawPileGroup.children.forEach((child) => {
      const mesh = child as THREE.Mesh;
      const mats = mesh.material as THREE.MeshStandardMaterial[];
      if (mats[2]) {
        mats[2].map = backTex;
        mats[2].needsUpdate = true;
      }
    });

    const viewerIdx = Math.max(
      0,
      state.players.findIndex((p) => p.id === state.viewerId)
    );
    const orderedPlayers: SanitizedPlayer[] = [];
    for (let i = 0; i < state.players.length; i++) {
      orderedPlayers.push(state.players[(viewerIdx + i) % state.players.length]);
    }
    const transforms = getSeatTransforms(orderedPlayers.length);

    const syncFans = (inst: HumanCharacterInstance, p: SanitizedPlayer, isViewer: boolean) => {
      if (isViewer || p.cardCount === 0) {
        inst.cardFanGroup.clear();
        return;
      }
      if (inst.cardFanGroup.children.length === 1) {
        return; // Already holding 1 card back; reuse existing mesh & material!
      }
      inst.cardFanGroup.clear();
      const sideMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.6 });
      const faceBackMat = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.5 });
      const cardMesh = new THREE.Mesh(objs.cardGeo, [
        sideMat,
        sideMat,
        faceBackMat,
        sideMat,
        sideMat,
        sideMat,
      ]);
      cardMesh.scale.setScalar(0.58);
      cardMesh.castShadow = true;
      inst.cardFanGroup.add(cardMesh);
    };

    orderedPlayers.forEach((p, idx) => {
      let chair = objs.chairs.get(p.id);
      if (!chair) {
        chair = buildChairMesh(feltPalette.rim);
        objs.scene.add(chair);
        objs.chairs.set(p.id, chair);
      }
      chair.position.set(transforms[idx].pos.x, 0, transforms[idx].pos.z);
      chair.rotation.y = transforms[idx].rotY;

      const existing = objs.characters.get(p.id);
      if (existing) {
        existing.root.position.copy(transforms[idx].pos);
        existing.root.rotation.y = transforms[idx].rotY;
        syncFans(existing, p, idx === 0);
      } else if (!objs.loadingIds.has(p.id)) {
        objs.loadingIds.add(p.id);
        const modelId = normalizeHumanId(
          p.character?.modelId ?? HUMAN_MODELS[idx % HUMAN_MODELS.length]
        );
        getOrCreateSeatedHuman(modelId, idx)
          .then((inst) => {
            if (sceneObjectsRef.current !== objs || objs.characters.has(p.id)) {
              return;
            }
            inst.root.position.copy(transforms[idx].pos);
            inst.root.rotation.y = transforms[idx].rotY;
            objs.scene.add(inst.root);
            objs.characters.set(p.id, inst);
            objs.loadingIds.delete(p.id);
            syncFans(inst, p, idx === 0);
            if (
              !readyFiredRef.current &&
              objs.characters.size >= orderedPlayers.length
            ) {
              readyFiredRef.current = true;
              onReadyRef.current?.();
            }
          })
          .catch(() => {
            objs.loadingIds.delete(p.id);
          });
      }
    });

    if (
      !readyFiredRef.current &&
      objs.characters.size >= orderedPlayers.length
    ) {
      readyFiredRef.current = true;
      onReadyRef.current?.();
    }

    const prev = prevStateRef.current;
    const topCard = state.discardPile[state.discardPile.length - 1];

    const spawnFlyingCard = (
      from: THREE.Vector3,
      to: THREE.Vector3,
      card: Card | null,
      duration = 0.44,
      onComplete?: () => void
    ) => {
      const sideMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.5 });
      const topTex = card ? getCardFaceTexture(card, themeId, cardStyleId) : backTex;
      const topMat = new THREE.MeshStandardMaterial({
        map: topTex,
        roughness: 0.88,
        metalness: 0.0,
        emissive: new THREE.Color('#ffffff'),
        emissiveMap: topTex,
        emissiveIntensity: 0.24,
      });
      const mesh = new THREE.Mesh(objs.cardGeo, [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]);
      mesh.position.copy(from);
      mesh.scale.set(1.35, 1.0, 1.35);
      mesh.castShadow = true;
      objs.scene.add(mesh);

      objs.flyingCards.push({
        mesh,
        start: from.clone(),
        end: to.clone(),
        startRot: new THREE.Euler(0.35, Math.random() * 0.4, 0),
        endRot: new THREE.Euler(0, (Math.random() - 0.5) * 0.25, 0),
        elapsed: 0,
        duration,
        arcHeight: 0.55,
        onComplete,
      });
    };

    const spawnShockwave = (colorHex: string) => {
      const swGeo = new THREE.RingGeometry(0.36, 0.46, 36);
      const swMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      });
      const swMesh = new THREE.Mesh(swGeo, swMat);
      swMesh.rotation.x = -Math.PI / 2;
      swMesh.position.set(0.44, 0.8, 0);
      objs.scene.add(swMesh);
      objs.shockwaves.push({ mesh: swMesh, elapsed: 0, duration: 0.55 });
    };

    const updateTopDiscardMesh = (card: Card) => {
      const mats = objs.discardTopMesh.material as THREE.MeshStandardMaterial[];
      if (mats[2]) {
        const tex = getCardFaceTexture(card, themeId, cardStyleId);
        mats[2].map = tex;
        mats[2].emissiveMap = tex;
        mats[2].needsUpdate = true;
      }
    };

    if (!prev) {
      if (topCard) updateTopDiscardMesh(topCard);
    } else {
      const discardGrew = state.discardPile.length > prev.discardPile.length;

      if (discardGrew && topCard) {
        const actor = state.players.find((p, i) => {
          const prevP = prev.players[i];
          return prevP && p.cardCount < prevP.cardCount;
        });
        const actorInst = actor ? objs.characters.get(actor.id) : undefined;
        if (actorInst) {
          if (actorInst.actionTimeoutId !== null) {
            window.clearTimeout(actorInst.actionTimeoutId);
            actorInst.actionTimeoutId = null;
          }
          playHumanAnim(actorInst, 'play', 0.85);
          const handCard = new THREE.Mesh(objs.cardGeo, [
            new THREE.MeshStandardMaterial({ color: '#f8fafc' }),
            new THREE.MeshStandardMaterial({ color: '#f8fafc' }),
            new THREE.MeshStandardMaterial({ map: getCardFaceTexture(topCard, themeId, cardStyleId) }),
            new THREE.MeshStandardMaterial({ color: '#f8fafc' }),
            new THREE.MeshStandardMaterial({ color: '#f8fafc' }),
            new THREE.MeshStandardMaterial({ color: '#f8fafc' }),
          ]);
          handCard.scale.setScalar(0.8);
          attachCardToHumanHand(actorInst, handCard);

          inFlightDiscardIdRef.current = topCard.id;
          const handOrigin = new THREE.Vector3();
          if (actorInst.bones.rightHand) {
            actorInst.bones.rightHand.getWorldPosition(handOrigin);
          } else {
            handOrigin.copy(actorInst.root.position).add(new THREE.Vector3(0, 0.95, 0));
          }
          actorInst.actionTimeoutId = window.setTimeout(() => {
            actorInst.actionTimeoutId = null;
            attachCardToHumanHand(actorInst, null);
            spawnFlyingCard(handOrigin, new THREE.Vector3(0.44, 0.8, 0), topCard, 0.42, () => {
              inFlightDiscardIdRef.current = null;
              updateTopDiscardMesh(topCard);
              if (['skip', 'reverse', 'draw2', 'wild', 'wild4'].includes(topCard.value)) {
                spawnShockwave(theme.cardColors[state.activeColor].bg);
              }
            });
          }, 160);
        } else {
          updateTopDiscardMesh(topCard);
        }
      } else if (topCard && topCard.id !== inFlightDiscardIdRef.current) {
        updateTopDiscardMesh(topCard);
      }

      state.players.forEach((p, i) => {
        const prevP = prev.players[i];
        if (prevP && p.cardCount > prevP.cardCount) {
          const diff = p.cardCount - prevP.cardCount;
          const inst = objs.characters.get(p.id);
          if (inst) {
            playHumanAnim(inst, diff >= 2 ? 'frustrated' : 'draw', diff >= 2 ? 1.4 : 0.85);
            const dest = inst.root.position.clone().add(new THREE.Vector3(0, 0.95, 0));
            const burst = Math.min(4, diff);
            for (let b = 0; b < burst; b++) {
              setTimeout(() => {
                spawnFlyingCard(new THREE.Vector3(-0.44, 0.83, 0), dest, null, 0.38);
              }, b * 95);
            }
          }
        }
      });

      if (state.phase === 'wild4_challenge' && prev.phase !== 'wild4_challenge') {
        const targetId = state.wild4Challenge?.targetId;
        const tInst = targetId ? objs.characters.get(targetId) : undefined;
        if (tInst) {
          playHumanAnim(tInst, 'surprised', 1.5);
        }
      }

      if (
        (state.phase === 'round_over' || state.phase === 'match_over') &&
        state.roundWinnerId
      ) {
        const winInst = objs.characters.get(state.roundWinnerId);
        if (winInst) {
          playHumanAnim(winInst, 'win', 4.5);
        }
      }
    }

    prevStateRef.current = state;
  }, [state, themeId, cardBackId, cardStyleId]);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 w-full h-full z-0 pointer-events-auto"
    />
  );
};
