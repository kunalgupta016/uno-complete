import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CharacterModelId } from '@uno/shared';
import { getOrBuildLoungeRoom, LoungeRoomId } from './loungeEnvironmentBuilder';

export type HumanAnimState =
  | 'idle'
  | 'draw'
  | 'play'
  | 'happy'
  | 'laugh'
  | 'surprised'
  | 'frustrated'
  | 'win';

export interface HumanCharacterInfo {
  id: CharacterModelId;
  name: string;
  gender: 'female' | 'male';
  title: string;
  personality: string;
  url: string;
  accentHex: string;
}

export const HUMAN_CHARACTERS: HumanCharacterInfo[] = [
  {
    id: 'maya',
    name: 'Maya',
    gender: 'female',
    title: 'Creative Strategist',
    personality: 'Warm, sharp & always reads the table',
    url: `${import.meta.env.BASE_URL}models/humans/maya.glb`,
    accentHex: '#ec4899',
  },
  {
    id: 'alex',
    name: 'Alex',
    gender: 'male',
    title: 'Cool Tactician',
    personality: 'Calm, observant & loves Reverse timing',
    url: `${import.meta.env.BASE_URL}models/humans/alex.glb`,
    accentHex: '#2563eb',
  },
  {
    id: 'leo',
    name: 'Leo',
    gender: 'male',
    title: 'Bold Challenger',
    personality: 'Energetic & never backs down from +4',
    url: `${import.meta.env.BASE_URL}models/humans/leo.glb`,
    accentHex: '#16a34a',
  },
  {
    id: 'zoe',
    name: 'Noah',
    gender: 'male',
    title: 'Wildcard Ace',
    personality: 'Expressive, playful & saves Wilds for last',
    url: `${import.meta.env.BASE_URL}models/humans/zoe.glb`,
    accentHex: '#d97706',
  },
];

export function normalizeHumanId(id?: string): CharacterModelId {
  if (id === 'maya' || id === 'alex' || id === 'leo' || id === 'zoe') return id;
  if (id === 'rogue') return 'maya';
  if (id === 'knight') return 'alex';
  if (id === 'barbarian') return 'leo';
  if (id === 'mage') return 'zoe';
  return 'maya';
}

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath(`${import.meta.env.BASE_URL}draco/`);

const loader = new GLTFLoader();
loader.setDRACOLoader(dracoLoader);

const gltfCache = new Map<string, Promise<GLTF>>();

function loadGltfCached(url: string): Promise<GLTF> {
  const existing = gltfCache.get(url);
  if (existing) return existing;
  const p = new Promise<GLTF>((resolve, reject) => {
    loader.load(url, resolve, undefined, reject);
  }).catch((err) => {
    // Evict failed loads so subsequent attempts can retry cleanly
    gltfCache.delete(url);
    throw err;
  });
  gltfCache.set(url, p);
  return p;
}

let sharedClipsPromise: Promise<Map<string, THREE.AnimationClip>> | null = null;

// Bones controlled deterministically when seated so animations never conflict or twist arms/legs
const SEATED_CONTROLLED_BONE_REGEX =
  /^(Left|Right)(UpLeg|Leg|Foot|Shoulder|Arm|ForeArm|Hand)/;

export function loadSharedHumanAnimations(): Promise<Map<string, THREE.AnimationClip>> {
  if (sharedClipsPromise) return sharedClipsPromise;
  sharedClipsPromise = Promise.all([
    loadGltfCached(`${import.meta.env.BASE_URL}models/humans/rpm_animations.glb`),
    loadGltfCached(`${import.meta.env.BASE_URL}models/humans/f_idle.glb`),
    loadGltfCached(`${import.meta.env.BASE_URL}models/humans/m_idle.glb`),
  ]).then(([pack, fIdle, mIdle]) => {
    const map = new Map<string, THREE.AnimationClip>();
    for (const clip of [...pack.animations, ...fIdle.animations, ...mIdle.animations]) {
      // Full standing clip
      const standing = clip.clone();
      standing.tracks = standing.tracks.filter((tr) => !tr.name.endsWith('.position'));
      map.set(standing.name, standing);

      // Seated-safe clip (only animates Spine, Spine1, Spine2, Neck, Head; limbs stay clean!)
      const seated = clip.clone();
      seated.tracks = seated.tracks.filter((tr) => {
        if (tr.name.endsWith('.position')) return false;
        const boneName = tr.name.split('.')[0];
        return !SEATED_CONTROLLED_BONE_REGEX.test(boneName);
      });
      map.set(`seated_${seated.name}`, seated);
    }
    return map;
  }).catch((err) => {
    sharedClipsPromise = null;
    throw err;
  });
  return sharedClipsPromise;
}

export function preloadHumanCharacter(id: CharacterModelId): Promise<GLTF> {
  const norm = normalizeHumanId(id);
  const info = HUMAN_CHARACTERS.find((c) => c.id === norm) ?? HUMAN_CHARACTERS[0];
  loadSharedHumanAnimations().catch(() => {});
  return loadGltfCached(info.url);
}

const prebuiltSeatedPool = new Map<CharacterModelId, HumanCharacterInstance>();

export async function getOrCreateSeatedHuman(
  modelId: CharacterModelId,
  seed = 0
): Promise<HumanCharacterInstance> {
  const norm = normalizeHumanId(modelId);
  const pooled = prebuiltSeatedPool.get(norm);
  if (pooled && !pooled.root.parent) {
    // Claim synchronously before any await so two players with the same modelId never share one instance
    prebuiltSeatedPool.delete(norm);
    attachCardToHumanHand(pooled, null);
    pooled.cardFanGroup.clear();
    pooled.phaseOffset = seed * 1.25;
    playHumanAnim(pooled, 'idle', 0);
    return pooled;
  }
  return createHumanCharacterInstance(norm, { seated: true, seed });
}

export function releaseSeatedHuman(inst: HumanCharacterInstance) {
  attachCardToHumanHand(inst, null);
  inst.cardFanGroup.clear();
  if (inst.root.parent) inst.root.parent.remove(inst.root);
  if (!prebuiltSeatedPool.has(inst.id)) {
    prebuiltSeatedPool.set(inst.id, inst);
  }
}

export async function preloadAllGameAssets(
  onProgress?: (loaded: number, total: number) => void
): Promise<void> {
  // Preload only essential startup assets: TableScene3D chunk, shared animations, and the user's selected character.
  // Other characters load on demand when entering a match or previewing in Character Studio.
  const total = 3;
  let done = 0;
  const tick = () => {
    done += 1;
    onProgress?.(Math.min(done, total), total);
  };

  const savedLounge = (localStorage.getItem('uno_lounge_id') as LoungeRoomId) || 'cozy-lounge';
  getOrBuildLoungeRoom(savedLounge);

  let selectedChar: CharacterModelId = 'maya';
  try {
    const rawChar = localStorage.getItem('uno_character');
    if (rawChar) {
      selectedChar = normalizeHumanId(JSON.parse(rawChar)?.modelId);
    }
  } catch {
    selectedChar = 'maya';
  }

  const tasks: Promise<unknown>[] = [
    import('../components/TableScene3D').finally(tick),
    loadSharedHumanAnimations().catch(() => null).finally(tick),
    createHumanCharacterInstance(selectedChar, { seated: true, seed: 0 })
      .then((inst) => {
        prebuiltSeatedPool.set(selectedChar, inst);
      })
      .catch(() => null)
      .finally(tick),
  ];

  await Promise.all(tasks);
}

export interface HumanCharacterInstance {
  id: CharacterModelId;
  info: HumanCharacterInfo;
  root: THREE.Group;
  model: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  currentAction: THREE.AnimationAction | null;
  animState: HumanAnimState;
  stateTimer: number;
  seated: boolean;
  bones: {
    head?: THREE.Object3D;
    rightHand?: THREE.Object3D;
    leftHand?: THREE.Object3D;
    leftUpLeg?: THREE.Object3D;
    rightUpLeg?: THREE.Object3D;
    leftLeg?: THREE.Object3D;
    rightLeg?: THREE.Object3D;
    leftArm?: THREE.Object3D;
    rightArm?: THREE.Object3D;
    leftForeArm?: THREE.Object3D;
    rightForeArm?: THREE.Object3D;
  };
  restQuats: Map<string, THREE.Quaternion>;
  morphMeshes: THREE.Mesh[];
  cardFanGroup: THREE.Group;
  heldCardMesh: THREE.Mesh | null;
  blinkTimer: number;
  phaseOffset: number;
  actionTimeoutId: number | null;
}

const ANIM_CLIP_MAP: Record<HumanAnimState, string[]> = {
  idle: ['Idle', 'F_Standing_Idle_001', 'M_Standing_Idle_001'],
  draw: ['Talking_0', 'Idle'],
  play: ['Talking_1', 'Idle'],
  happy: ['Laughing', 'Talking_2'],
  laugh: ['Laughing', 'Rumba'],
  surprised: ['Terrified', 'Talking_0'],
  frustrated: ['Angry', 'Crying'],
  win: ['Rumba', 'Laughing'],
};

function applyFingerCurl(bone: THREE.Object3D, prefix: 'LeftHand' | 'RightHand', curlRad: number) {
  bone.traverse((child) => {
    if (
      child.name.startsWith(prefix) &&
      /Index|Middle|Ring|Pinky/.test(child.name) &&
      /[123]$/.test(child.name)
    ) {
      child.rotateZ(prefix === 'LeftHand' ? -curlRad : curlRad);
    }
  });
}

export async function createHumanCharacterInstance(
  modelId: CharacterModelId,
  options: { seated?: boolean; seed?: number } = {}
): Promise<HumanCharacterInstance> {
  const norm = normalizeHumanId(modelId);
  const info = HUMAN_CHARACTERS.find((c) => c.id === norm) ?? HUMAN_CHARACTERS[0];
  const [gltf, clipMap] = await Promise.all([
    loadGltfCached(info.url),
    loadSharedHumanAnimations(),
  ]);

  const cloned = cloneSkinned(gltf.scene);

  const box = new THREE.Box3().setFromObject(cloned);
  const size = new THREE.Vector3();
  box.getSize(size);
  const targetHeight = 1.68;
  const scaleFactor = size.y > 0.1 ? targetHeight / size.y : 1;
  cloned.scale.setScalar(scaleFactor);

  const scaledBox = new THREE.Box3().setFromObject(cloned);
  cloned.position.y -= scaledBox.min.y;
  if (options.seated) {
    cloned.position.y -= 0.46;
  }

  const bones: HumanCharacterInstance['bones'] = {};
  const restQuats = new Map<string, THREE.Quaternion>();
  const morphMeshes: THREE.Mesh[] = [];

  cloned.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
        morphMeshes.push(mesh);
      }
    }
    const n = obj.name;
    if (
      n === 'Head' ||
      n === 'RightHand' ||
      n === 'LeftHand' ||
      n === 'LeftUpLeg' ||
      n === 'RightUpLeg' ||
      n === 'LeftLeg' ||
      n === 'RightLeg' ||
      n === 'LeftArm' ||
      n === 'RightArm' ||
      n === 'LeftForeArm' ||
      n === 'RightForeArm'
    ) {
      restQuats.set(n, obj.quaternion.clone());
    }
    if (n === 'Head') bones.head = obj;
    else if (n === 'RightHand') bones.rightHand = obj;
    else if (n === 'LeftHand') bones.leftHand = obj;
    else if (n === 'LeftUpLeg') bones.leftUpLeg = obj;
    else if (n === 'RightUpLeg') bones.rightUpLeg = obj;
    else if (n === 'LeftLeg') bones.leftLeg = obj;
    else if (n === 'RightLeg') bones.rightLeg = obj;
    else if (n === 'LeftArm') bones.leftArm = obj;
    else if (n === 'RightArm') bones.rightArm = obj;
    else if (n === 'LeftForeArm') bones.leftForeArm = obj;
    else if (n === 'RightForeArm') bones.rightForeArm = obj;
  });

  // Gently curl fingers in seated mode so hands look relaxed & grip cards naturally
  if (options.seated) {
    if (bones.leftHand) applyFingerCurl(bones.leftHand, 'LeftHand', 0.35);
    if (bones.rightHand) applyFingerCurl(bones.rightHand, 'RightHand', 0.28);
  }

  const root = new THREE.Group();
  root.add(cloned);

  // Attach cardFanGroup directly to LeftHand bone so the character physically holds their cards!
  const cardFanGroup = new THREE.Group();
  if (options.seated && bones.leftHand) {
    // Position in LeftHand's local space so cards sit cleanly in the palm, facing the character
    cardFanGroup.position.set(0.02, 0.08, 0.04);
    cardFanGroup.rotation.set(Math.PI * 0.45, Math.PI * 0.15, -Math.PI * 0.45);
    bones.leftHand.add(cardFanGroup);
  } else {
    cardFanGroup.position.set(0, 0.9, 0.42);
    root.add(cardFanGroup);
  }

  const mixer = new THREE.AnimationMixer(cloned);
  const actions = new Map<string, THREE.AnimationAction>();
  for (const [name, clip] of clipMap.entries()) {
    actions.set(name, mixer.clipAction(clip));
  }

  const inst: HumanCharacterInstance = {
    id: norm,
    info,
    root,
    model: cloned,
    mixer,
    actions,
    currentAction: null,
    animState: 'idle',
    stateTimer: 0,
    seated: Boolean(options.seated),
    bones,
    restQuats,
    morphMeshes,
    cardFanGroup,
    heldCardMesh: null,
    blinkTimer: 1.8 + ((options.seed ?? 0) % 3),
    phaseOffset: (options.seed ?? 0) * 1.25,
    actionTimeoutId: null,
  };

  const prefix = options.seated ? 'seated_' : '';
  const startClip = `${prefix}${info.gender === 'female' ? 'F_Standing_Idle_001' : 'M_Standing_Idle_001'}`;
  const idleAction = actions.get(startClip) ?? actions.get(`${prefix}Idle`);
  if (idleAction) {
    idleAction.play();
    inst.currentAction = idleAction;
  }

  return inst;
}

export function playHumanAnim(
  inst: HumanCharacterInstance,
  state: HumanAnimState,
  duration = 0
) {
  const prefix = inst.seated ? 'seated_' : '';
  const candidates = ANIM_CLIP_MAP[state] ?? ['Idle'];
  let nextAction: THREE.AnimationAction | undefined;
  for (const name of candidates) {
    const found = inst.actions.get(`${prefix}${name}`) ?? inst.actions.get(name);
    if (found) {
      nextAction = found;
      break;
    }
  }
  if (!nextAction) return;

  const isLoop = state === 'idle' || state === 'win';
  nextAction.reset();
  nextAction.setLoop(isLoop ? THREE.LoopRepeat : THREE.LoopOnce, isLoop ? Infinity : 1);
  nextAction.clampWhenFinished = !isLoop;

  if (inst.currentAction && inst.currentAction !== nextAction) {
    nextAction.play();
    inst.currentAction.crossFadeTo(nextAction, 0.2, true);
  } else {
    nextAction.play();
  }

  inst.currentAction = nextAction;
  inst.animState = state;
  inst.stateTimer = duration;
}

export function attachCardToHumanHand(
  inst: HumanCharacterInstance,
  cardMesh: THREE.Mesh | null
) {
  if (inst.heldCardMesh && inst.heldCardMesh.parent) {
    inst.heldCardMesh.parent.remove(inst.heldCardMesh);
  }
  inst.heldCardMesh = cardMesh;
  if (cardMesh && inst.bones.rightHand) {
    cardMesh.position.set(0.02, 0.08, 0.03);
    cardMesh.rotation.set(Math.PI * 0.45, 0, 0);
    inst.bones.rightHand.add(cardMesh);
  }
}

function setMorph(meshes: THREE.Mesh[], name: string, value: number) {
  for (const mesh of meshes) {
    const idx = mesh.morphTargetDictionary?.[name];
    if (idx !== undefined && mesh.morphTargetInfluences) {
      mesh.morphTargetInfluences[idx] = THREE.MathUtils.lerp(
        mesh.morphTargetInfluences[idx],
        value,
        0.25
      );
    }
  }
}

const _euler = new THREE.Euler();
const _offsetQuat = new THREE.Quaternion();
const _targetQuat = new THREE.Quaternion();

function slerpBoneFromRest(
  bone: THREE.Object3D | undefined,
  rest: THREE.Quaternion | undefined,
  rx: number,
  ry: number,
  rz: number,
  alpha: number
) {
  if (!bone || !rest) return;
  _euler.set(rx, ry, rz, 'XYZ');
  _offsetQuat.setFromEuler(_euler);
  _targetQuat.copy(rest).multiply(_offsetQuat);
  bone.quaternion.slerp(_targetQuat, alpha);
}

export function updateHumanCharacter(
  inst: HumanCharacterInstance,
  dt: number,
  elapsed: number,
  isTurn: boolean
) {
  inst.mixer.update(dt);

  if (inst.stateTimer > 0) {
    inst.stateTimer -= dt;
    if (inst.stateTimer <= 0) {
      attachCardToHumanHand(inst, null);
      playHumanAnim(inst, 'idle', 0);
    }
  }

  // Natural blinking & ARKit facial expressions
  inst.blinkTimer -= dt;
  const blinking = inst.blinkTimer <= 0 && inst.blinkTimer > -0.14;
  if (inst.blinkTimer <= -0.14) {
    inst.blinkTimer = 2.5 + Math.random() * 2.5;
  }
  setMorph(inst.morphMeshes, 'eyeBlinkLeft', blinking ? 1 : 0);
  setMorph(inst.morphMeshes, 'eyeBlinkRight', blinking ? 1 : 0);

  const smile =
    inst.animState === 'happy' || inst.animState === 'win' || inst.animState === 'laugh'
      ? 0.85
      : 0.12;
  setMorph(inst.morphMeshes, 'mouthSmile', smile);
  setMorph(inst.morphMeshes, 'mouthSmileLeft', smile);
  setMorph(inst.morphMeshes, 'mouthSmileRight', smile);

  const openMouth =
    inst.animState === 'surprised'
      ? 0.75
      : inst.animState === 'laugh'
      ? 0.35 + Math.abs(Math.sin(elapsed * 10)) * 0.35
      : 0;
  setMorph(inst.morphMeshes, 'mouthOpen', openMouth);
  setMorph(inst.morphMeshes, 'jawOpen', openMouth);

  const browUp = inst.animState === 'surprised' ? 0.9 : 0;
  setMorph(inst.morphMeshes, 'browInnerUp', browUp);
  const browDown = inst.animState === 'frustrated' ? 0.85 : 0;
  setMorph(inst.morphMeshes, 'browDownLeft', browDown);
  setMorph(inst.morphMeshes, 'browDownRight', browDown);

  // Deterministic, smooth skeletal slerp for seated legs, card-holding left arm, and action right arm
  if (inst.seated) {
    const a = Math.min(1, dt * 10);
    const r = inst.restQuats;
    const t = elapsed + inst.phaseOffset;

    // Seated legs (thighs forward, knees bent down)
    slerpBoneFromRest(inst.bones.leftUpLeg, r.get('LeftUpLeg'), 1.35, 0, 0, 1);
    slerpBoneFromRest(inst.bones.rightUpLeg, r.get('RightUpLeg'), 1.35, 0, 0, 1);
    slerpBoneFromRest(inst.bones.leftLeg, r.get('LeftLeg'), -1.42, 0, 0, 1);
    slerpBoneFromRest(inst.bones.rightLeg, r.get('RightLeg'), -1.42, 0, 0, 1);

    // Left Arm: Holds the card fan naturally in front of chest/table
    slerpBoneFromRest(inst.bones.leftArm, r.get('LeftArm'), -0.22, 0.1, 0.25, a);
    slerpBoneFromRest(inst.bones.leftForeArm, r.get('LeftForeArm'), -0.85, 0.2, 0.1, a);
    slerpBoneFromRest(inst.bones.leftHand, r.get('LeftHand'), 0.05, 0.15, 0, a);

    // Right Arm: Reaches toward deck on 'draw', swings forward on 'play', celebrates on 'win', or rests naturally
    if (inst.animState === 'draw') {
      slerpBoneFromRest(inst.bones.rightArm, r.get('RightArm'), -0.85, -0.1, -0.2, a);
      slerpBoneFromRest(inst.bones.rightForeArm, r.get('RightForeArm'), -0.35, 0, -0.1, a);
    } else if (inst.animState === 'play') {
      slerpBoneFromRest(inst.bones.rightArm, r.get('RightArm'), -0.75, -0.15, -0.15, a);
      slerpBoneFromRest(inst.bones.rightForeArm, r.get('RightForeArm'), -0.25, 0, -0.1, a);
    } else if (inst.animState === 'win' || inst.animState === 'happy') {
      const wave = Math.sin(t * 7) * 0.25;
      slerpBoneFromRest(inst.bones.rightArm, r.get('RightArm'), -1.6 + wave, 0, -0.2, a);
      slerpBoneFromRest(inst.bones.rightForeArm, r.get('RightForeArm'), -0.5, 0, -0.15, a);
    } else {
      // Natural resting pose near lap / table edge
      const sway = Math.sin(t * 1.4) * 0.025;
      slerpBoneFromRest(inst.bones.rightArm, r.get('RightArm'), -0.18 + sway, -0.1, -0.25, a);
      slerpBoneFromRest(inst.bones.rightForeArm, r.get('RightForeArm'), -0.68, -0.15, -0.15, a);
    }

    if (inst.bones.head) {
      const lookY = isTurn ? Math.sin(t * 1.8) * 0.08 : Math.sin(t * 0.65) * 0.12;
      inst.bones.head.rotation.y += (lookY - inst.bones.head.rotation.y) * Math.min(1, dt * 4);
    }
  }
}
