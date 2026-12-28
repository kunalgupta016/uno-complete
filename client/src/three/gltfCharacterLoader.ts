import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CharacterModelId } from '@uno/shared';

export type CharacterAnimState =
  | 'sit_idle'
  | 'idle'
  | 'draw'
  | 'play'
  | 'happy'
  | 'frustrated'
  | 'surprised'
  | 'win';

export interface CharacterModelInfo {
  id: CharacterModelId;
  name: string;
  title: string;
  personality: string;
  url: string;
  accentHex: string;
}

export const CHARACTER_MODELS: CharacterModelInfo[] = [
  {
    id: 'rogue',
    name: 'Lyra (Rogue)',
    title: 'Quick-Witted Strategist',
    personality: 'Sharp, agile & always ready with a Reverse',
    url: `${import.meta.env.BASE_URL}models/Rogue.glb`,
    accentHex: '#16a34a',
  },
  {
    id: 'knight',
    name: 'Sir Gareth (Knight)',
    title: 'Armored Champion',
    personality: 'Stoic, fearless & loves challenging +4 bluffs',
    url: `${import.meta.env.BASE_URL}models/Knight.glb`,
    accentHex: '#2563eb',
  },
  {
    id: 'mage',
    name: 'Alden (Mage)',
    title: 'Arcane Tactician',
    personality: 'Calculating & saves Wild cards for the finale',
    url: `${import.meta.env.BASE_URL}models/Mage.glb`,
    accentHex: '#7c3aed',
  },
  {
    id: 'barbarian',
    name: 'Bram (Barbarian)',
    title: 'Bold Challenger',
    personality: 'Loud, expressive & slams Draw Twos',
    url: `${import.meta.env.BASE_URL}models/Barbarian.glb`,
    accentHex: '#dc2626',
  },
];

const WEAPON_PROP_REGEX =
  /sword|shield|axe|wand|staff|crossbow|knife|throwable|spellbook|mug|quiver/i;

const gltfCache = new Map<CharacterModelId, Promise<GLTF>>();
const loader = new GLTFLoader();

export function preloadCharacterModel(id: CharacterModelId): Promise<GLTF> {
  const existing = gltfCache.get(id);
  if (existing) return existing;

  const info = CHARACTER_MODELS.find((m) => m.id === id) ?? CHARACTER_MODELS[0];
  const promise = new Promise<GLTF>((resolve, reject) => {
    loader.load(info.url, resolve, undefined, reject);
  });
  gltfCache.set(id, promise);
  return promise;
}

export interface GltfCharacterInstance {
  modelId: CharacterModelId;
  root: THREE.Group;
  model: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  currentAction: THREE.AnimationAction | null;
  currentState: CharacterAnimState;
  stateTimer: number;
  handSlotRight: THREE.Object3D | null;
  headBone: THREE.Object3D | null;
  upperArmL: THREE.Object3D | null;
  upperArmR: THREE.Object3D | null;
  lowerArmL: THREE.Object3D | null;
  lowerArmR: THREE.Object3D | null;
  cardFanGroup: THREE.Group;
  heldCardMesh: THREE.Mesh | null;
  standingMode: boolean;
  phaseOffset: number;
}

const CLIP_CANDIDATES: Record<CharacterAnimState, string[]> = {
  sit_idle: ['Sit_Chair_Idle', 'Sit_Chair_Pose', 'Idle'],
  idle: ['Idle', 'Unarmed_Idle'],
  draw: ['PickUp', 'Interact', 'Use_Item'],
  play: ['Throw', 'Interact', 'Use_Item'],
  happy: ['Cheer', 'Jump_Full_Short'],
  win: ['Cheer', 'Jump_Full_Short', 'Spellcast_Raise'],
  frustrated: ['Hit_A', 'Hit_B'],
  surprised: ['Dodge_Backward', 'Hit_B'],
};

export async function createGltfCharacterInstance(
  modelId: CharacterModelId,
  options: { standing?: boolean; seed?: number } = {}
): Promise<GltfCharacterInstance> {
  const gltf = await preloadCharacterModel(modelId);
  const cloned = cloneSkinned(gltf.scene);

  // Scale KayKit humanoid to fit UNO table cleanly
  cloned.scale.setScalar(0.84);

  let handSlotRight: THREE.Object3D | null = null;
  let headBone: THREE.Object3D | null = null;
  let upperArmL: THREE.Object3D | null = null;
  let upperArmR: THREE.Object3D | null = null;
  let lowerArmL: THREE.Object3D | null = null;
  let lowerArmR: THREE.Object3D | null = null;

  cloned.traverse((obj) => {
    if (obj.name && WEAPON_PROP_REGEX.test(obj.name)) {
      obj.visible = false;
    }
    if (obj.name === 'handslot.r' || obj.name === 'hand.r') {
      if (!handSlotRight || obj.name === 'handslot.r') {
        handSlotRight = obj;
      }
    }
    if (obj.name === 'head') headBone = obj;
    if (obj.name === 'upperarm.l') upperArmL = obj;
    if (obj.name === 'upperarm.r') upperArmR = obj;
    if (obj.name === 'lowerarm.l') lowerArmL = obj;
    if (obj.name === 'lowerarm.r') lowerArmR = obj;
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });

  const root = new THREE.Group();
  root.add(cloned);

  // Card fan group positioned in front of seated character on the table rim
  const cardFanGroup = new THREE.Group();
  cardFanGroup.position.set(0, 0.75, 0.62);
  root.add(cardFanGroup);

  const mixer = new THREE.AnimationMixer(cloned);
  const actions = new Map<string, THREE.AnimationAction>();
  for (const clip of gltf.animations) {
    actions.set(clip.name, mixer.clipAction(clip));
  }

  const initialState: CharacterAnimState = options.standing ? 'idle' : 'sit_idle';
  const inst: GltfCharacterInstance = {
    modelId,
    root,
    model: cloned,
    mixer,
    actions,
    currentAction: null,
    currentState: initialState,
    stateTimer: 0,
    handSlotRight,
    headBone,
    upperArmL,
    upperArmR,
    lowerArmL,
    lowerArmR,
    cardFanGroup,
    heldCardMesh: null,
    standingMode: Boolean(options.standing),
    phaseOffset: (options.seed ?? 0) * 1.15,
  };

  playCharacterAnim(inst, initialState, 0);
  return inst;
}

export function playCharacterAnim(
  inst: GltfCharacterInstance,
  state: CharacterAnimState,
  duration = 0
) {
  const candidates = CLIP_CANDIDATES[state] ?? ['Idle'];
  let nextAction: THREE.AnimationAction | undefined;
  for (const name of candidates) {
    const found = inst.actions.get(name);
    if (found) {
      nextAction = found;
      break;
    }
  }
  if (!nextAction) return;

  const isLoop = state === 'sit_idle' || state === 'idle' || state === 'win';
  nextAction.reset();
  nextAction.setLoop(isLoop ? THREE.LoopRepeat : THREE.LoopOnce, isLoop ? Infinity : 1);
  nextAction.clampWhenFinished = !isLoop;
  nextAction.timeScale = state === 'draw' || state === 'play' ? 1.35 : 1.0;

  if (inst.currentAction && inst.currentAction !== nextAction) {
    nextAction.play();
    inst.currentAction.crossFadeTo(nextAction, 0.18, true);
  } else {
    nextAction.play();
  }

  inst.currentAction = nextAction;
  inst.currentState = state;
  inst.stateTimer = duration;
}

export function attachCardToHand(
  inst: GltfCharacterInstance,
  cardMesh: THREE.Mesh | null
) {
  if (inst.heldCardMesh && inst.heldCardMesh.parent) {
    inst.heldCardMesh.parent.remove(inst.heldCardMesh);
  }
  inst.heldCardMesh = cardMesh;
  if (cardMesh && inst.handSlotRight) {
    cardMesh.position.set(0, 0.05, 0.12);
    cardMesh.rotation.set(Math.PI * 0.4, 0, 0);
    inst.handSlotRight.add(cardMesh);
  }
}

export function updateGltfCharacter(
  inst: GltfCharacterInstance,
  dt: number,
  elapsed: number,
  isTurn: boolean
) {
  inst.mixer.update(dt);

  if (inst.stateTimer > 0) {
    inst.stateTimer -= dt;
    if (inst.stateTimer <= 0) {
      attachCardToHand(inst, null);
      playCharacterAnim(inst, inst.standingMode ? 'idle' : 'sit_idle', 0);
    }
  }

  // Subtle head look-around & natural lowered seated arms (prevents T-pose arms in Sit_Chair_Idle)
  if (inst.currentState === 'sit_idle' || inst.currentState === 'idle') {
    const t = elapsed + inst.phaseOffset;
    if (inst.headBone) {
      const targetHeadY = isTurn ? Math.sin(t * 2.1) * 0.08 : Math.sin(t * 0.7) * 0.14;
      inst.headBone.rotation.y += (targetHeadY - inst.headBone.rotation.y) * Math.min(1, dt * 4);
    }
    if (inst.currentState === 'sit_idle') {
      const breathe = Math.sin(t * 2.0) * 0.03;
      // Fold arms down from KayKit Sit_Chair_Idle T-pose onto the table edge
      if (inst.upperArmL) {
        inst.upperArmL.rotateZ(0.95 + breathe);
        inst.upperArmL.rotateX(0.45);
      }
      if (inst.upperArmR) {
        inst.upperArmR.rotateZ(-0.95 - breathe);
        inst.upperArmR.rotateX(0.45);
      }
      if (inst.lowerArmL) {
        inst.lowerArmL.rotateX(0.75);
      }
      if (inst.lowerArmR) {
        inst.lowerArmR.rotateX(0.75);
      }
    }
  }
}
