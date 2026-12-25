import * as THREE from 'three';
import { CharacterConfig, DEFAULT_CHARACTER } from '@uno/shared';

export type CharacterReaction =
  | 'idle'
  | 'draw'
  | 'play'
  | 'happy'
  | 'surprised'
  | 'frustrated'
  | 'win';

export interface CharacterRig {
  root: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftEye: THREE.Mesh;
  rightEye: THREE.Mesh;
  mouth: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  rightHand: THREE.Group;
  cardFanGroup: THREE.Group;
  config: CharacterConfig;
  reaction: CharacterReaction;
  reactionTimer: number;
  blinkTimer: number;
  phaseOffset: number;
}

export const PRESET_BOT_CHARACTERS: CharacterConfig[] = [
  {
    skinTone: '#e0ac69',
    hairStyle: 'bob',
    hairColor: '#3b2417',
    outfitStyle: 'jacket',
    outfitColor: '#2563eb',
    accessory: 'glasses',
    idleStyle: 'relaxed',
  },
  {
    skinTone: '#8d5524',
    hairStyle: 'spiky',
    hairColor: '#111827',
    outfitStyle: 'jersey',
    outfitColor: '#16a34a',
    accessory: 'headphones',
    idleStyle: 'energetic',
  },
  {
    skinTone: '#ffdbac',
    hairStyle: 'bun',
    hairColor: '#991b1b',
    outfitStyle: 'suit',
    outfitColor: '#7c3aed',
    accessory: 'none',
    idleStyle: 'cool',
  },
  {
    skinTone: '#c68642',
    hairStyle: 'cap',
    hairColor: '#1f2937',
    outfitStyle: 'hoodie',
    outfitColor: '#d97706',
    accessory: 'sunglasses',
    idleStyle: 'cool',
  },
  {
    skinTone: '#f1c27d',
    hairStyle: 'curly',
    hairColor: '#451a03',
    outfitStyle: 'tee',
    outfitColor: '#0891b2',
    accessory: 'crown',
    idleStyle: 'energetic',
  },
];

export function buildCharacterRig(
  partialConfig?: CharacterConfig,
  seed = 0
): CharacterRig {
  const config: CharacterConfig = { ...DEFAULT_CHARACTER, ...partialConfig };
  const root = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({
    color: config.skinTone,
    roughness: 0.65,
    metalness: 0.05,
  });
  const outfitMat = new THREE.MeshStandardMaterial({
    color: config.outfitColor,
    roughness: 0.72,
    metalness: 0.08,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: config.hairColor,
    roughness: 0.8,
    metalness: 0.05,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: '#18181b',
    roughness: 0.5,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.6,
  });

  // Torso group (pivots at hips)
  const torso = new THREE.Group();
  torso.position.y = 0.42;
  root.add(torso);

  // Chest / Outfit body
  const bodyGeo = new THREE.CylinderGeometry(0.24, 0.29, 0.58, 18);
  const bodyMesh = new THREE.Mesh(bodyGeo, outfitMat);
  bodyMesh.position.y = 0.28;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  torso.add(bodyMesh);

  // Outfit details
  if (config.outfitStyle === 'hoodie') {
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.045, 10, 20), outfitMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.55;
    torso.add(collar);
  } else if (config.outfitStyle === 'suit') {
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.03), new THREE.MeshStandardMaterial({ color: '#dc2626' }));
    tie.position.set(0, 0.34, 0.24);
    torso.add(tie);
  } else if (config.outfitStyle === 'jacket') {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.52, 0.04), accentMat);
    stripe.position.set(0, 0.28, 0.23);
    torso.add(stripe);
  } else if (config.outfitStyle === 'jersey') {
    const trim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.03, 8, 18), accentMat);
    trim.rotation.x = Math.PI / 2;
    trim.position.y = 0.55;
    torso.add(trim);
  }

  // Neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.12, 12), skinMat);
  neck.position.y = 0.6;
  torso.add(neck);

  // Head group
  const head = new THREE.Group();
  head.position.y = 0.84;
  torso.add(head);

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 24, 20), skinMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  head.add(headMesh);

  // Ears
  const earGeo = new THREE.SphereGeometry(0.055, 10, 10);
  const leftEar = new THREE.Mesh(earGeo, skinMat);
  leftEar.position.set(-0.23, 0, 0);
  const rightEar = new THREE.Mesh(earGeo, skinMat);
  rightEar.position.set(0.23, 0, 0);
  head.add(leftEar, rightEar);

  // Eyes
  const eyeGeo = new THREE.SphereGeometry(0.032, 10, 10);
  const leftEye = new THREE.Mesh(eyeGeo, darkMat);
  leftEye.position.set(-0.085, 0.03, 0.21);
  const rightEye = new THREE.Mesh(eyeGeo, darkMat);
  rightEye.position.set(0.085, 0.03, 0.21);
  head.add(leftEye, rightEye);

  // Mouth
  const mouthGeo = new THREE.BoxGeometry(0.09, 0.022, 0.02);
  const mouth = new THREE.Mesh(mouthGeo, darkMat);
  mouth.position.set(0, -0.075, 0.215);
  head.add(mouth);

  // Hair styles
  if (config.hairStyle === 'short') {
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.252, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.58),
      hairMat
    );
    hairCap.rotation.x = -0.18;
    hairCap.position.y = 0.02;
    head.add(hairCap);
  } else if (config.hairStyle === 'spiky') {
    const baseHair = new THREE.Mesh(
      new THREE.SphereGeometry(0.248, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
      hairMat
    );
    head.add(baseHair);
    for (let i = 0; i < 6; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 8), hairMat);
      const angle = (i / 6) * Math.PI * 2;
      spike.position.set(Math.cos(angle) * 0.1, 0.24, Math.sin(angle) * 0.1);
      spike.rotation.z = -Math.cos(angle) * 0.45;
      spike.rotation.x = Math.sin(angle) * 0.45;
      head.add(spike);
    }
  } else if (config.hairStyle === 'bob') {
    const topHair = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.65),
      hairMat
    );
    topHair.rotation.x = -0.15;
    head.add(topHair);
    const backHair = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.24, 16, 1, false, Math.PI * 0.6, Math.PI * 0.8), hairMat);
    backHair.position.set(0, -0.08, -0.03);
    head.add(backHair);
  } else if (config.hairStyle === 'bun') {
    const base = new THREE.Mesh(
      new THREE.SphereGeometry(0.25, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
      hairMat
    );
    head.add(base);
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 12), hairMat);
    bun.position.set(0, 0.26, -0.08);
    head.add(bun);
  } else if (config.hairStyle === 'curly') {
    for (let i = 0; i < 12; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 10), hairMat);
      const phi = Math.acos(1 - (i + 0.5) / 14);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      puff.position.set(
        Math.sin(phi) * Math.cos(theta) * 0.22,
        Math.cos(phi) * 0.22 + 0.05,
        Math.sin(phi) * Math.sin(theta) * 0.22 - 0.02
      );
      if (puff.position.y > -0.05 || puff.position.z < 0.05) {
        head.add(puff);
      }
    }
  } else if (config.hairStyle === 'cap') {
    const capDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.255, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
      outfitMat
    );
    capDome.position.y = 0.02;
    head.add(capDome);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.03, 16, 1, false, -0.7, 1.4), outfitMat);
    visor.position.set(0, 0.06, 0.14);
    visor.rotation.x = 0.12;
    head.add(visor);
  }

  // Accessories
  if (config.accessory === 'glasses' || config.accessory === 'sunglasses') {
    const frameMat = new THREE.MeshStandardMaterial({
      color: config.accessory === 'sunglasses' ? '#111827' : '#d4af37',
      metalness: 0.6,
      roughness: 0.3,
    });
    const lensMat = new THREE.MeshStandardMaterial({
      color: config.accessory === 'sunglasses' ? '#09090b' : '#bae6fd',
      transparent: true,
      opacity: config.accessory === 'sunglasses' ? 0.92 : 0.35,
      roughness: 0.1,
    });
    const rimL = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.01, 8, 16), frameMat);
    rimL.position.set(-0.085, 0.03, 0.235);
    const rimR = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.01, 8, 16), frameMat);
    rimR.position.set(0.085, 0.03, 0.235);
    const lensL = new THREE.Mesh(new THREE.CircleGeometry(0.05, 14), lensMat);
    lensL.position.set(-0.085, 0.03, 0.234);
    const lensR = new THREE.Mesh(new THREE.CircleGeometry(0.05, 14), lensMat);
    lensR.position.set(0.085, 0.03, 0.234);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.012, 0.012), frameMat);
    bridge.position.set(0, 0.035, 0.238);
    head.add(rimL, rimR, lensL, lensR, bridge);
  } else if (config.accessory === 'headphones') {
    const hpMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.4 });
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.024, 10, 24, Math.PI), hpMat);
    band.position.y = 0.03;
    const cupL = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 14), hpMat);
    cupL.rotation.z = Math.PI / 2;
    cupL.position.set(-0.26, 0.0, 0);
    const cupR = cupL.clone();
    cupR.position.set(0.26, 0.0, 0);
    head.add(band, cupL, cupR);
  } else if (config.accessory === 'crown') {
    const goldMat = new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.8, roughness: 0.2 });
    const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.09, 14), goldMat);
    baseRing.position.set(0, 0.26, 0);
    head.add(baseRing);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 6), goldMat);
      tip.position.set(Math.cos(a) * 0.11, 0.33, Math.sin(a) * 0.11);
      head.add(tip);
    }
  }

  // Left Arm (resting / holding fan)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.31, 0.48, 0.04);
  torso.add(leftArm);
  const armGeo = new THREE.CylinderGeometry(0.055, 0.05, 0.36, 10);
  const leftSleeve = new THREE.Mesh(armGeo, outfitMat);
  leftSleeve.position.y = -0.16;
  leftSleeve.castShadow = true;
  leftArm.add(leftSleeve);
  const leftHandMesh = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), skinMat);
  leftHandMesh.position.y = -0.36;
  leftArm.add(leftHandMesh);
  leftArm.rotation.x = -0.65;
  leftArm.rotation.z = -0.2;

  // Right Arm (animated for picking up & throwing cards!)
  const rightArm = new THREE.Group();
  rightArm.position.set(0.31, 0.48, 0.04);
  torso.add(rightArm);
  const rightSleeve = new THREE.Mesh(armGeo, outfitMat);
  rightSleeve.position.y = -0.16;
  rightSleeve.castShadow = true;
  rightArm.add(rightSleeve);

  const rightHand = new THREE.Group();
  rightHand.position.y = -0.36;
  rightArm.add(rightHand);
  const rightHandMesh = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), skinMat);
  rightHandMesh.castShadow = true;
  rightHand.add(rightHandMesh);
  rightArm.rotation.x = -0.55;
  rightArm.rotation.z = 0.2;

  // Face-down card fan held in front of character
  const cardFanGroup = new THREE.Group();
  cardFanGroup.position.set(0, 0.56, 0.58);
  root.add(cardFanGroup);

  return {
    root,
    torso,
    head,
    leftEye,
    rightEye,
    mouth,
    leftArm,
    rightArm,
    rightHand,
    cardFanGroup,
    config,
    reaction: 'idle',
    reactionTimer: 0,
    blinkTimer: 1.5 + (seed % 3),
    phaseOffset: seed * 1.37,
  };
}

export function updateCharacterAnimation(
  rig: CharacterRig,
  dt: number,
  elapsed: number,
  isTurn: boolean
) {
  const t = elapsed + rig.phaseOffset;

  // Blinking
  rig.blinkTimer -= dt;
  if (rig.blinkTimer <= 0) {
    rig.leftEye.scale.y = 0.12;
    rig.rightEye.scale.y = 0.12;
    if (rig.blinkTimer <= -0.12) {
      rig.leftEye.scale.y = 1;
      rig.rightEye.scale.y = 1;
      rig.blinkTimer = 2.4 + Math.random() * 2.5;
    }
  }

  // Reaction timer decay
  if (rig.reaction !== 'idle') {
    rig.reactionTimer -= dt;
    if (rig.reactionTimer <= 0) {
      rig.reaction = 'idle';
      rig.mouth.scale.set(1, 1, 1);
      rig.leftEye.scale.x = 1;
      rig.rightEye.scale.x = 1;
    }
  }

  // Idle breathing & head sway
  const speed = rig.config.idleStyle === 'energetic' ? 2.6 : rig.config.idleStyle === 'cool' ? 1.3 : 1.9;
  rig.torso.position.y = 0.42 + Math.sin(t * speed) * 0.018;
  rig.head.rotation.y = Math.sin(t * 0.9) * 0.12;
  rig.head.rotation.z = Math.cos(t * 0.7) * 0.04;

  // Default arm pose
  let targetRightArmX = isTurn ? -0.85 + Math.sin(t * 4) * 0.08 : -0.55;
  let targetRightArmZ = 0.2;
  let targetTorsoX = isTurn ? 0.08 : 0;

  if (rig.reaction === 'draw') {
    targetRightArmX = -1.45;
    targetRightArmZ = -0.15;
    targetTorsoX = 0.24;
  } else if (rig.reaction === 'play') {
    targetRightArmX = -1.25;
    targetRightArmZ = -0.25;
    targetTorsoX = 0.2;
  } else if (rig.reaction === 'happy' || rig.reaction === 'win') {
    rig.torso.position.y = 0.44 + Math.abs(Math.sin(t * 6)) * 0.09;
    targetRightArmX = -2.4 + Math.sin(t * 8) * 0.35;
    rig.leftArm.rotation.x = -2.4 + Math.cos(t * 8) * 0.35;
    rig.mouth.scale.set(1.35, 1.5, 1);
  } else if (rig.reaction === 'surprised') {
    rig.head.rotation.x = -0.18;
    rig.mouth.scale.set(0.7, 2.6, 1);
    rig.leftEye.scale.set(1.3, 1.3, 1);
    rig.rightEye.scale.set(1.3, 1.3, 1);
  } else if (rig.reaction === 'frustrated') {
    rig.head.rotation.y = Math.sin(t * 14) * 0.28;
    rig.mouth.scale.set(1.1, 0.6, 1);
  } else {
    rig.leftArm.rotation.x += (-0.65 - rig.leftArm.rotation.x) * Math.min(1, dt * 8);
  }

  rig.rightArm.rotation.x += (targetRightArmX - rig.rightArm.rotation.x) * Math.min(1, dt * 10);
  rig.rightArm.rotation.z += (targetRightArmZ - rig.rightArm.rotation.z) * Math.min(1, dt * 10);
  rig.torso.rotation.x += (targetTorsoX - rig.torso.rotation.x) * Math.min(1, dt * 8);
}
