import * as THREE from 'three';

export type LoungeRoomId =
  | 'cozy-lounge'
  | 'rooftop-terrace'
  | 'tropical-patio'
  | 'neon-arcade';

export interface LoungeRoomInfo {
  id: LoungeRoomId;
  name: string;
  tagline: string;
  bgHex: string;
  previewGrad: string;
}

export const LOUNGE_ROOMS: LoungeRoomInfo[] = [
  {
    id: 'cozy-lounge',
    name: 'Cozy Emerald Lounge',
    tagline: 'Bookshelves, wood floor & warm lamps',
    bgHex: '#2a2018',
    previewGrad: 'linear-gradient(135deg, #1b4d3e 0%, #6f4728 100%)',
  },
  {
    id: 'rooftop-terrace',
    name: 'Rooftop Night Terrace',
    tagline: 'City skyline, string lights & plants',
    bgHex: '#0f172a',
    previewGrad: 'linear-gradient(135deg, #0f172a 0%, #b45309 100%)',
  },
  {
    id: 'tropical-patio',
    name: 'Sunlit Garden Patio',
    tagline: 'Warm arches, stone & lush palms',
    bgHex: '#87ceeb',
    previewGrad: 'linear-gradient(135deg, #38bdf8 0%, #2d6a4f 100%)',
  },
  {
    id: 'neon-arcade',
    name: 'Midnight Arcade',
    tagline: 'Cyber neon trims & dark slate floor',
    bgHex: '#0b0f19',
    previewGrad: 'linear-gradient(135deg, #1e1b4b 0%, #06b6d4 100%)',
  },
];

let cachedWoodTex: THREE.CanvasTexture | null = null;
function createHerringboneWoodTexture(): THREE.CanvasTexture {
  if (cachedWoodTex) return cachedWoodTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#6f4728';
  ctx.fillRect(0, 0, 256, 256);

  const plankColors = ['#7a4f2d', '#684123', '#855834', '#5e391e'];
  const pw = 32;
  const ph = 16;
  for (let y = 0; y < 256; y += ph) {
    const row = y / ph;
    const offset = row % 2 === 0 ? 0 : pw / 2;
    for (let x = -pw; x < 256 + pw; x += pw) {
      const col = Math.abs(Math.floor(x / pw) + row) % plankColors.length;
      ctx.fillStyle = plankColors[col];
      ctx.fillRect(x + offset + 1, y + 1, pw - 2, ph - 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedWoodTex = tex;
  return tex;
}

let cachedRugTex: THREE.CanvasTexture | null = null;
function createPatternedRugTexture(): THREE.CanvasTexture {
  if (cachedRugTex) return cachedRugTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#144536';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 8;
  ctx.strokeRect(12, 12, 232, 232);
  ctx.strokeStyle = '#e7dcc8';
  ctx.lineWidth = 3;
  ctx.strokeRect(22, 22, 212, 212);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedRugTex = tex;
  return tex;
}

function buildBookshelf(width: number, height: number): THREE.Group {
  const shelfGroup = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: '#4a2c18', roughness: 0.65 });
  const backMat = new THREE.MeshStandardMaterial({ color: '#382011', roughness: 0.8 });

  const back = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.05), backMat);
  back.position.set(0, height / 2, -0.2);
  shelfGroup.add(back);

  const sideGeo = new THREE.BoxGeometry(0.08, height, 0.42);
  const leftSide = new THREE.Mesh(sideGeo, woodMat);
  leftSide.position.set(-width / 2 + 0.04, height / 2, 0);
  const rightSide = new THREE.Mesh(sideGeo, woodMat);
  rightSide.position.set(width / 2 - 0.04, height / 2, 0);
  shelfGroup.add(leftSide, rightSide);

  const itemColors = ['#dc2626', '#2563eb', '#d97706', '#16a34a', '#e7dcc8', '#7c3aed'];
  const mats = itemColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 }));

  const shelfGeo = new THREE.BoxGeometry(width, 0.06, 0.42);
  for (let i = 0; i < 5; i++) {
    const sy = (i / 4) * (height - 0.1) + 0.05;
    const plank = new THREE.Mesh(shelfGeo, woodMat);
    plank.position.set(0, sy, 0);
    shelfGroup.add(plank);

    if (i < 4) {
      let cursorX = -width / 2 + 0.18;
      while (cursorX < width / 2 - 0.25) {
        const isBox = i === 0 || ((i + Math.floor(cursorX * 10)) % 3) === 0;
        const bw = isBox ? (i === 0 ? 0.42 : 0.26) : 0.09;
        const bh = isBox ? 0.35 : 0.28;
        const item = new THREE.Mesh(
          new THREE.BoxGeometry(bw, bh, 0.25),
          mats[Math.abs(Math.floor(cursorX * 13 + i * 7)) % mats.length]
        );
        item.position.set(cursorX + bw / 2, sy + 0.03 + bh / 2, 0.02);
        shelfGroup.add(item);
        cursorX += bw + 0.05;
      }
    }
  }

  const lightStrip = new THREE.Mesh(
    new THREE.BoxGeometry(width - 0.18, 0.025, 0.04),
    new THREE.MeshBasicMaterial({ color: '#fde68a' })
  );
  lightStrip.position.set(0, height - 0.09, 0.14);
  shelfGroup.add(lightStrip);

  return shelfGroup;
}

function buildIndoorPlant(scale = 1): THREE.Group {
  const plant = new THREE.Group();
  const potMat = new THREE.MeshStandardMaterial({ color: '#c27d56', roughness: 0.72 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#2d6a4f', roughness: 0.55 });

  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.45, 14), potMat);
  pot.position.y = 0.225;
  plant.add(pot);

  const leafGeo = new THREE.SphereGeometry(0.18, 8, 6);
  leafGeo.scale(0.65, 1.5, 0.22);
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const tier = i % 2;
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.position.set(
      Math.cos(angle) * (0.14 + tier * 0.1),
      0.62 + tier * 0.16,
      Math.sin(angle) * (0.14 + tier * 0.1)
    );
    leaf.rotation.y = -angle + Math.PI / 2;
    leaf.rotation.x = 0.45 + tier * 0.2;
    plant.add(leaf);
  }
  plant.scale.setScalar(scale);
  return plant;
}

function buildCozyLounge(): THREE.Group {
  const lounge = new THREE.Group();
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 14),
    new THREE.MeshStandardMaterial({ map: createHerringboneWoodTexture(), roughness: 0.75 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  lounge.add(floor);

  const rug = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 0.015, 6.2),
    new THREE.MeshStandardMaterial({ map: createPatternedRugTexture(), roughness: 0.92 })
  );
  rug.position.y = 0.008;
  rug.receiveShadow = true;
  lounge.add(rug);

  const beigeWallMat = new THREE.MeshStandardMaterial({ color: '#e6dcc8', roughness: 0.88 });
  const emeraldWallMat = new THREE.MeshStandardMaterial({ color: '#1b4d3e', roughness: 0.85 });
  const trimWoodMat = new THREE.MeshStandardMaterial({ color: '#4a2c18', roughness: 0.6 });

  const backUpper = new THREE.Mesh(new THREE.BoxGeometry(16, 3.6, 0.2), beigeWallMat);
  backUpper.position.set(0, 3.2, -5.6);
  const backLower = new THREE.Mesh(new THREE.BoxGeometry(16, 1.4, 0.24), emeraldWallMat);
  backLower.position.set(0, 0.7, -5.58);
  const backRail = new THREE.Mesh(new THREE.BoxGeometry(16, 0.1, 0.28), trimWoodMat);
  backRail.position.set(0, 1.42, -5.56);
  lounge.add(backUpper, backLower, backRail);

  [-6.8, 6.8].forEach((wx) => {
    const sideUpper = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.6, 14), beigeWallMat);
    sideUpper.position.set(wx, 3.2, 0);
    const sideLower = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.4, 14), emeraldWallMat);
    sideLower.position.set(wx > 0 ? wx - 0.02 : wx + 0.02, 0.7, 0);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 14), trimWoodMat);
    rail.position.set(wx, 1.42, 0);
    lounge.add(sideUpper, sideLower, rail);
  });

  const leftShelf = buildBookshelf(2.5, 3.3);
  leftShelf.position.set(-3.4, 0, -5.25);
  const rightShelf = buildBookshelf(2.5, 3.3);
  rightShelf.position.set(3.4, 0, -5.25);
  lounge.add(leftShelf, rightShelf);

  const plantL = buildIndoorPlant(1.3);
  plantL.position.set(-5.6, 0, -4.6);
  const plantR = buildIndoorPlant(1.3);
  plantR.position.set(5.6, 0, -4.6);
  lounge.add(plantL, plantR);

  const wallLight = new THREE.PointLight('#fdba74', 4.5, 14);
  wallLight.position.set(0, 3.2, -3.8);
  lounge.add(wallLight);

  return lounge;
}

function buildRooftopTerrace(): THREE.Group {
  const group = new THREE.Group();
  const stoneFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 14),
    new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85 })
  );
  stoneFloor.rotation.x = -Math.PI / 2;
  stoneFloor.receiveShadow = true;
  group.add(stoneFloor);

  const rug = new THREE.Mesh(
    new THREE.BoxGeometry(6.4, 0.015, 6.0),
    new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.92 })
  );
  rug.position.y = 0.008;
  rug.receiveShadow = true;
  group.add(rug);

  // Glass terrace railing
  const railMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.5, roughness: 0.4 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#93c5fd',
    transparent: true,
    opacity: 0.22,
    roughness: 0.1,
  });
  const backRail = new THREE.Mesh(new THREE.BoxGeometry(14, 0.08, 0.08), railMat);
  backRail.position.set(0, 1.15, -5.2);
  const backGlass = new THREE.Mesh(new THREE.BoxGeometry(14, 1.1, 0.03), glassMat);
  backGlass.position.set(0, 0.55, -5.2);
  group.add(backRail, backGlass);

  // City skyline silhouettes & warm glowing windows
  const bldgMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.9 });
  const winMat = new THREE.MeshBasicMaterial({ color: '#fde047' });
  for (let i = -5; i <= 5; i++) {
    const h = 3.2 + ((Math.abs(i * 7) % 4) * 1.1);
    const bldg = new THREE.Mesh(new THREE.BoxGeometry(1.1, h, 0.8), bldgMat);
    bldg.position.set(i * 1.35, h / 2 - 0.5, -7.8 - (Math.abs(i) % 2) * 1.2);
    group.add(bldg);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, h * 0.6, 0.05), winMat);
    strip.position.set(i * 1.35, h * 0.45, bldg.position.z + 0.41);
    group.add(strip);
  }

  // Warm string canopy lights
  const bulbGeo = new THREE.SphereGeometry(0.05, 8, 8);
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#fde68a' });
  for (let i = -8; i <= 8; i++) {
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(i * 0.65, 3.85 - Math.cos((i / 8) * 1.2) * 0.25, -4.8);
    group.add(bulb);
  }

  const pL = buildIndoorPlant(1.3);
  pL.position.set(-5.0, 0, -4.2);
  const pR = buildIndoorPlant(1.3);
  pR.position.set(5.0, 0, -4.2);
  group.add(pL, pR);

  return group;
}

function buildTropicalPatio(): THREE.Group {
  const group = new THREE.Group();
  const patioFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 14),
    new THREE.MeshStandardMaterial({ color: '#d6c3a5', roughness: 0.88 })
  );
  patioFloor.rotation.x = -Math.PI / 2;
  patioFloor.receiveShadow = true;
  group.add(patioFloor);

  const rug = new THREE.Mesh(
    new THREE.CylinderGeometry(3.5, 3.5, 0.015, 48),
    new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.92 })
  );
  rug.position.y = 0.008;
  rug.receiveShadow = true;
  group.add(rug);

  // Mediterranean sunlit colonnade pillars & back hedge
  const plasterMat = new THREE.MeshStandardMaterial({ color: '#f5efe6', roughness: 0.8 });
  [-4.2, 0, 4.2].forEach((px) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, 4.2, 0.55), plasterMat);
    col.position.set(px, 2.1, -5.2);
    group.add(col);
  });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.45, 0.65), new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.7 }));
  beam.position.set(0, 4.1, -5.2);
  group.add(beam);

  const hedge = new THREE.Mesh(
    new THREE.BoxGeometry(14, 1.3, 0.8),
    new THREE.MeshStandardMaterial({ color: '#166534', roughness: 0.9 })
  );
  hedge.position.set(0, 0.65, -5.7);
  group.add(hedge);

  [-5.2, -2.1, 2.1, 5.2].forEach((x, idx) => {
    const palm = buildIndoorPlant(idx % 2 === 0 ? 1.5 : 1.2);
    palm.position.set(x, 0, -4.4);
    group.add(palm);
  });

  return group;
}

function buildNeonArcade(): THREE.Group {
  const group = new THREE.Group();
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 14),
    new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.5, metalness: 0.2 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  const wallMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.8 });
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(16, 5, 0.2), wallMat);
  backWall.position.set(0, 2.5, -5.6);
  group.add(backWall);

  // Glowing neon accent bars
  const cyanMat = new THREE.MeshBasicMaterial({ color: '#06b6d4' });
  const pinkMat = new THREE.MeshBasicMaterial({ color: '#ec4899' });
  const bar1 = new THREE.Mesh(new THREE.BoxGeometry(12, 0.06, 0.06), cyanMat);
  bar1.position.set(0, 3.2, -5.45);
  const bar2 = new THREE.Mesh(new THREE.BoxGeometry(12, 0.06, 0.06), pinkMat);
  bar2.position.set(0, 1.4, -5.45);
  group.add(bar1, bar2);

  const neonFloorRing = new THREE.Mesh(
    new THREE.RingGeometry(3.4, 3.5, 64),
    new THREE.MeshBasicMaterial({ color: '#06b6d4', side: THREE.DoubleSide })
  );
  neonFloorRing.rotation.x = -Math.PI / 2;
  neonFloorRing.position.y = 0.01;
  group.add(neonFloorRing);

  return group;
}

const roomCache = new Map<LoungeRoomId, THREE.Group>();

export function getOrBuildLoungeRoom(id: LoungeRoomId): THREE.Group {
  const existing = roomCache.get(id);
  if (existing) return existing;

  let room: THREE.Group;
  switch (id) {
    case 'rooftop-terrace':
      room = buildRooftopTerrace();
      break;
    case 'tropical-patio':
      room = buildTropicalPatio();
      break;
    case 'neon-arcade':
      room = buildNeonArcade();
      break;
    case 'cozy-lounge':
    default:
      room = buildCozyLounge();
      break;
  }
  roomCache.set(id, room);
  return room;
}

export function buildCozyLoungeRoom(): THREE.Group {
  return buildCozyLounge();
}
