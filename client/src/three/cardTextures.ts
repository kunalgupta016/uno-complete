import * as THREE from 'three';
import { Card } from '@uno/shared';
import { CARD_BACKS, CardBackId, CardStyleId, ThemeId, UNO_THEMES } from '../themes/themes';

const textureCache = new Map<string, THREE.CanvasTexture>();

function getCardSymbolText(card: Card): string {
  switch (card.value) {
    case 'skip':
      return '⊘';
    case 'reverse':
      return '⇄';
    case 'draw2':
      return '+2';
    case 'wild':
      return 'W';
    case 'wild4':
      return '+4';
    default:
      return card.value;
  }
}

export function getCardFaceTexture(
  card: Card,
  themeId: ThemeId,
  cardStyleId: CardStyleId
): THREE.CanvasTexture {
  const key = `face_${card.color}_${card.value}_${themeId}_${cardStyleId}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 736;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(2, 2);
  const theme = UNO_THEMES[themeId];
  const palette =
    card.color === 'wild'
      ? { bg: theme.wildBg, accent: '#3f3f46', text: '#ffffff' }
      : theme.cardColors[card.color];

  const isDarkNeon = cardStyleId === 'dark-neon';
  const isRoyalFoil = cardStyleId === 'royal-foil';
  const isSwiss = cardStyleId === 'swiss-minimal';

  // Outer card frame
  ctx.fillStyle = isDarkNeon
    ? '#0b0e14'
    : isRoyalFoil
    ? '#d4af37'
    : isSwiss
    ? palette.bg
    : theme.cardFrame;
  ctx.fillRect(0, 0, 256, 368);

  // Inner card face
  const pad = isSwiss ? 6 : 12;
  if (isDarkNeon) {
    ctx.fillStyle = '#111622';
  } else {
    const grad = ctx.createLinearGradient(0, 0, 256, 368);
    grad.addColorStop(0, palette.bg);
    grad.addColorStop(1, palette.accent);
    ctx.fillStyle = grad;
  }
  ctx.beginPath();
  ctx.roundRect(pad, pad, 256 - pad * 2, 368 - pad * 2, 18);
  ctx.fill();

  if (isDarkNeon) {
    ctx.strokeStyle = card.color === 'wild' ? '#e2e8f0' : palette.bg;
    ctx.lineWidth = 6;
    ctx.stroke();
  }

  // Center oval or emblem
  if (cardStyleId === 'classic-oval') {
    ctx.save();
    ctx.translate(128, 184);
    ctx.rotate(-0.3);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.strokeStyle = 'rgba(255,255,255,0.68)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(0, 0, 84, 120, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else if (isRoyalFoil) {
    ctx.save();
    ctx.translate(128, 184);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.lineWidth = 6;
    ctx.strokeRect(-58, -58, 116, 116);
    ctx.restore();
  }

  const textColor = isDarkNeon
    ? card.color === 'wild'
      ? '#f8fafc'
      : palette.bg
    : palette.text;

  // Wild 4-color wheel
  if (card.value === 'wild' || card.value === 'wild4') {
    const slices = ['#ef4444', '#3b82f6', '#22c55e', '#eab308'];
    slices.forEach((col, i) => {
      ctx.beginPath();
      ctx.moveTo(128, 184);
      ctx.arc(128, 184, 58, (i * Math.PI) / 2, ((i + 1) * Math.PI) / 2);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
    });
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(128, 184, 58, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Center text with crisp outline & drop shadow for unmistakable 3D readability
  const label = getCardSymbolText(card);
  ctx.save();
  ctx.font = '900 96px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 9;
  ctx.strokeStyle = isDarkNeon ? 'rgba(0,0,0,0.85)' : 'rgba(15,23,42,0.52)';
  ctx.strokeText(label, 128, 186);
  ctx.fillStyle = card.value === 'wild' || card.value === 'wild4' ? '#ffffff' : textColor;
  ctx.fillText(label, 128, 186);

  // Classic UNO underline for 6 and 9
  if (card.value === '6' || card.value === '9') {
    ctx.fillStyle = textColor;
    ctx.fillRect(104, 240, 48, 7);
  }
  ctx.restore();

  // Corner indices with crisp outline
  ctx.save();
  ctx.font = '900 38px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 5;
  ctx.strokeStyle = isDarkNeon ? 'rgba(0,0,0,0.85)' : 'rgba(15,23,42,0.45)';
  ctx.strokeText(label, 20, 20);
  ctx.fillStyle = textColor;
  ctx.fillText(label, 20, 20);

  if (!isSwiss) {
    ctx.save();
    ctx.translate(236, 348);
    ctx.rotate(Math.PI);
    ctx.strokeText(label, 0, 0);
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  textureCache.set(key, tex);
  return tex;
}

export function getCardBackTexture(
  cardBackId: CardBackId,
  themeId: ThemeId
): THREE.CanvasTexture {
  const key = `back_${cardBackId}_${themeId}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 736;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(2, 2);
  const theme = UNO_THEMES[themeId];
  const back = CARD_BACKS.find((b) => b.id === cardBackId) ?? CARD_BACKS[0];

  ctx.fillStyle = theme.cardFrame;
  ctx.fillRect(0, 0, 256, 368);

  ctx.fillStyle = back.primary;
  ctx.beginPath();
  ctx.roundRect(14, 14, 228, 340, 18);
  ctx.fill();

  ctx.save();
  ctx.translate(128, 184);
  ctx.rotate(-0.32);
  ctx.fillStyle = back.secondary;
  ctx.strokeStyle = 'rgba(255,255,255,0.78)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(0, 0, 82, 54, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 44px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('UNO', 0, 2);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  textureCache.set(key, tex);
  return tex;
}

export function disposeCardTextures() {
  for (const tex of textureCache.values()) {
    tex.dispose();
  }
  textureCache.clear();
}
