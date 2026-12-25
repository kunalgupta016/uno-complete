import { CardColor } from '@uno/shared';

export type ThemeId =
  | 'classic-velvet'
  | 'midnight-espresso'
  | 'sunlit-riviera'
  | 'tokyo-arcade'
  | 'nordic-paper';

export type CardBackId =
  | 'classic-oval'
  | 'royal-geo'
  | 'tokyo-grid'
  | 'minimal-crest';

export type CardStyleId =
  | 'classic-oval'
  | 'swiss-minimal'
  | 'royal-foil'
  | 'arcade-geo'
  | 'dark-neon';

export const CARD_STYLES: { id: CardStyleId; name: string; desc: string }[] = [
  { id: 'classic-oval', name: 'Classic Oval', desc: 'Timeless tilted oval & white border' },
  { id: 'swiss-minimal', name: 'Swiss Minimal', desc: 'Clean matte face & bold type' },
  { id: 'royal-foil', name: 'Royal Gold', desc: 'Gold trim & diamond crest' },
  { id: 'arcade-geo', name: 'Arcade Frame', desc: 'Sharp geometric corner brackets' },
  { id: 'dark-neon', name: 'Dark Neon', desc: 'Obsidian face with glowing suit' },
];

export interface UnoTheme {
  id: ThemeId;
  name: string;
  tagline: string;
  isLight: boolean;
  tableBg: string;
  tableAccent: string;
  surfacePanel: string;
  surfaceBorder: string;
  textPrimary: string;
  textMuted: string;
  cardFrame: string;
  cardColors: Record<CardColor, { bg: string; accent: string; text: string }>;
  wildBg: string;
  ringGlow: string;
}

export const UNO_THEMES: Record<ThemeId, UnoTheme> = {
  'classic-velvet': {
    id: 'classic-velvet',
    name: 'Classic Velvet',
    tagline: 'Emerald casino felt & warm brass',
    isLight: false,
    tableBg: 'radial-gradient(ellipse at 50% 35%, #145a44 0%, #093527 55%, #041c14 100%)',
    tableAccent: '#d4af37',
    surfacePanel: 'rgba(6, 30, 22, 0.82)',
    surfaceBorder: 'rgba(212, 175, 55, 0.28)',
    textPrimary: '#f8fafc',
    textMuted: '#a7c4b8',
    cardFrame: '#fcfbf7',
    cardColors: {
      red: { bg: '#dc2626', accent: '#991b1b', text: '#ffffff' },
      yellow: { bg: '#eab308', accent: '#a16207', text: '#1c1917' },
      green: { bg: '#16a34a', accent: '#166534', text: '#ffffff' },
      blue: { bg: '#2563eb', accent: '#1e40af', text: '#ffffff' },
    },
    wildBg: '#18181b',
    ringGlow: 'rgba(212, 175, 55, 0.45)',
  },
  'midnight-espresso': {
    id: 'midnight-espresso',
    name: 'Midnight Espresso',
    tagline: 'Dark walnut & champagne gold',
    isLight: false,
    tableBg: 'radial-gradient(ellipse at 50% 35%, #2b211b 0%, #191310 60%, #0d0907 100%)',
    tableAccent: '#e6c27a',
    surfacePanel: 'rgba(22, 16, 13, 0.86)',
    surfaceBorder: 'rgba(230, 194, 122, 0.28)',
    textPrimary: '#faf5ef',
    textMuted: '#b8a99a',
    cardFrame: '#f5efe6',
    cardColors: {
      red: { bg: '#b93829', accent: '#7f2218', text: '#faf5ef' },
      yellow: { bg: '#d49b35', accent: '#96681a', text: '#18120e' },
      green: { bg: '#2e6f56', accent: '#1b4736', text: '#faf5ef' },
      blue: { bg: '#2b547e', accent: '#1a3654', text: '#faf5ef' },
    },
    wildBg: '#1c1715',
    ringGlow: 'rgba(230, 194, 122, 0.45)',
  },
  'sunlit-riviera': {
    id: 'sunlit-riviera',
    name: 'Sunlit Riviera',
    tagline: 'Warm linen & Mediterranean terracotta',
    isLight: true,
    tableBg: 'radial-gradient(ellipse at 50% 35%, #efe6d5 0%, #dfd1ba 65%, #cbb89d 100%)',
    tableAccent: '#b85d43',
    surfacePanel: 'rgba(252, 248, 240, 0.88)',
    surfaceBorder: 'rgba(184, 93, 67, 0.28)',
    textPrimary: '#1e293b',
    textMuted: '#645c52',
    cardFrame: '#fffdf9',
    cardColors: {
      red: { bg: '#d9534f', accent: '#a83632', text: '#ffffff' },
      yellow: { bg: '#e6a832', accent: '#b07b16', text: '#1e293b' },
      green: { bg: '#3c8d6e', accent: '#27614b', text: '#ffffff' },
      blue: { bg: '#32689a', accent: '#1f476c', text: '#ffffff' },
    },
    wildBg: '#262930',
    ringGlow: 'rgba(184, 93, 67, 0.35)',
  },
  'tokyo-arcade': {
    id: 'tokyo-arcade',
    name: 'Tokyo Arcade',
    tagline: 'Ink-black & electric vermilion',
    isLight: false,
    tableBg: 'radial-gradient(ellipse at 50% 35%, #161b26 0%, #0d1017 60%, #07090d 100%)',
    tableAccent: '#00e5ff',
    surfacePanel: 'rgba(13, 16, 23, 0.88)',
    surfaceBorder: 'rgba(0, 229, 255, 0.3)',
    textPrimary: '#f1f5f9',
    textMuted: '#94a3b8',
    cardFrame: '#f8fafc',
    cardColors: {
      red: { bg: '#ff3b30', accent: '#b91c1c', text: '#ffffff' },
      yellow: { bg: '#ffcc00', accent: '#b45309', text: '#0f172a' },
      green: { bg: '#00c853', accent: '#047857', text: '#052e16' },
      blue: { bg: '#0091ea', accent: '#0369a1', text: '#ffffff' },
    },
    wildBg: '#0f172a',
    ringGlow: 'rgba(0, 229, 255, 0.45)',
  },
  'nordic-paper': {
    id: 'nordic-paper',
    name: 'Nordic Paper',
    tagline: 'Warm stone & Swiss minimalism',
    isLight: true,
    tableBg: 'radial-gradient(ellipse at 50% 35%, #f7f5f0 0%, #eae6dc 65%, #dcd6c8 100%)',
    tableAccent: '#1c1d21',
    surfacePanel: 'rgba(255, 255, 255, 0.86)',
    surfaceBorder: 'rgba(28, 29, 33, 0.14)',
    textPrimary: '#18181b',
    textMuted: '#52525b',
    cardFrame: '#ffffff',
    cardColors: {
      red: { bg: '#c94038', accent: '#962822', text: '#ffffff' },
      yellow: { bg: '#e3b23c', accent: '#ad8118', text: '#18181b' },
      green: { bg: '#387d5a', accent: '#23543b', text: '#ffffff' },
      blue: { bg: '#2f5d8c', accent: '#1d3e61', text: '#ffffff' },
    },
    wildBg: '#1c1d21',
    ringGlow: 'rgba(28, 29, 33, 0.25)',
  },
};

export const CARD_BACKS: { id: CardBackId; name: string; primary: string; secondary: string }[] = [
  { id: 'classic-oval', name: 'Classic Oval', primary: '#111827', secondary: '#dc2626' },
  { id: 'royal-geo', name: 'Royal Gold', primary: '#16110e', secondary: '#d4af37' },
  { id: 'tokyo-grid', name: 'Arcade Grid', primary: '#090d16', secondary: '#00e5ff' },
  { id: 'minimal-crest', name: 'Nordic Crest', primary: '#1e293b', secondary: '#cbd5e1' },
];

export const AVATARS: { id: string; label: string; emoji: string }[] = [
  { id: 'fox', label: 'Fox', emoji: '🦊' },
  { id: 'owl', label: 'Owl', emoji: '🦉' },
  { id: 'cat', label: 'Cat', emoji: '🐱' },
  { id: 'dragon', label: 'Dragon', emoji: '🐉' },
  { id: 'panda', label: 'Panda', emoji: '🐼' },
  { id: 'lion', label: 'Lion', emoji: '🦁' },
  { id: 'wolf', label: 'Wolf', emoji: '🐺' },
  { id: 'robot', label: 'Bot', emoji: '🤖' },
];

export function getAvatarEmoji(id: string): string {
  return AVATARS.find((a) => a.id === id)?.emoji ?? '🦊';
}
