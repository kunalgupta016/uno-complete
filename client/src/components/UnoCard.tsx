import React from 'react';
import { motion } from 'framer-motion';
import { Card } from '@uno/shared';
import { CARD_BACKS, CardBackId, CardStyleId, UNO_THEMES, ThemeId } from '../themes/themes';
import { useGameStore } from '../store/useGameStore';

interface UnoCardProps {
  card?: Card;
  faceDown?: boolean;
  themeId: ThemeId;
  cardBackId?: CardBackId;
  cardStyleId?: CardStyleId;
  playable?: boolean;
  disabled?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  rotation?: number;
  onClick?: () => void;
  className?: string;
}

const SIZE_MAP = {
  xs: { w: 40, h: 58, text: 'text-xs', center: 'text-lg', radius: 'rounded-lg' },
  sm: { w: 58, h: 84, text: 'text-xs', center: 'text-2xl', radius: 'rounded-xl' },
  md: { w: 78, h: 114, text: 'text-sm', center: 'text-3xl', radius: 'rounded-xl' },
  lg: { w: 94, h: 138, text: 'text-base', center: 'text-4xl', radius: 'rounded-2xl' },
};

function getCornerLabel(card: Card): string {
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

function CenterSymbol({ card, textColor }: { card: Card; textColor: string }) {
  if (card.value === 'skip') {
    return (
      <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-sm">
        <circle cx="32" cy="32" r="21" fill="none" stroke={textColor} strokeWidth="6.5" />
        <line x1="17" y1="47" x2="47" y2="17" stroke={textColor} strokeWidth="6.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (card.value === 'reverse') {
    return (
      <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-sm">
        <path
          d="M16 26 L42 26 L35 19 M48 38 L22 38 L29 45"
          fill="none"
          stroke={textColor}
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (card.value === 'draw2') {
    return (
      <div className="relative flex items-center justify-center w-10 h-10">
        <div
          className="absolute w-5 h-7 rounded border-2 shadow-sm -translate-x-1.5 -translate-y-1 rotate-[-8deg]"
          style={{ borderColor: textColor, backgroundColor: 'rgba(255,255,255,0.22)' }}
        />
        <div
          className="absolute w-5 h-7 rounded border-2 shadow-sm translate-x-1.5 translate-y-1 rotate-[6deg]"
          style={{ borderColor: textColor, backgroundColor: 'rgba(255,255,255,0.32)' }}
        />
      </div>
    );
  }
  if (card.value === 'wild') {
    return (
      <svg viewBox="0 0 64 64" className="w-11 h-11 drop-shadow">
        <path d="M32 8 A24 24 0 0 1 56 32 L32 32 Z" fill="#ef4444" />
        <path d="M56 32 A24 24 0 0 1 32 56 L32 32 Z" fill="#3b82f6" />
        <path d="M32 56 A24 24 0 0 1 8 32 L32 32 Z" fill="#22c55e" />
        <path d="M8 32 A24 24 0 0 1 32 8 L32 32 Z" fill="#eab308" />
        <circle cx="32" cy="32" r="24" fill="none" stroke="#ffffff" strokeWidth="2.5" />
      </svg>
    );
  }
  if (card.value === 'wild4') {
    return (
      <div className="relative w-11 h-11 flex items-center justify-center">
        <div className="absolute w-4 h-6 rounded-sm bg-red-500 border border-white/80 -translate-x-3 -translate-y-1.5 -rotate-12 shadow" />
        <div className="absolute w-4 h-6 rounded-sm bg-blue-500 border border-white/80 -translate-x-1 -translate-y-2.5 -rotate-3 shadow" />
        <div className="absolute w-4 h-6 rounded-sm bg-yellow-400 border border-white/80 translate-x-1.5 translate-y-1 rotate-6 shadow" />
        <div className="absolute w-4 h-6 rounded-sm bg-green-500 border border-white/80 translate-x-3.5 translate-y-2 rotate-12 shadow" />
      </div>
    );
  }

  return (
    <span
      className="font-display font-extrabold tracking-tight drop-shadow-sm leading-none"
      style={{
        color: textColor,
        textDecoration: card.value === '6' || card.value === '9' ? 'underline' : 'none',
      }}
    >
      {card.value}
    </span>
  );
}

export const UnoCard: React.FC<UnoCardProps> = ({
  card,
  faceDown = false,
  themeId,
  cardBackId = 'classic-oval',
  cardStyleId,
  playable = false,
  disabled = false,
  size = 'md',
  rotation = 0,
  onClick,
  className = '',
}) => {
  const storeCardStyle = useGameStore((s) => s.cardStyleId);
  const activeStyle: CardStyleId = cardStyleId ?? storeCardStyle;
  const theme = UNO_THEMES[themeId];
  const dims = SIZE_MAP[size];
  const backStyle = CARD_BACKS.find((b) => b.id === cardBackId) ?? CARD_BACKS[0];

  if (faceDown || !card) {
    return (
      <motion.div
        whileHover={onClick ? { y: -4, scale: 1.03 } : undefined}
        whileTap={onClick ? { scale: 0.96 } : undefined}
        onClick={onClick}
        style={{
          width: dims.w,
          height: dims.h,
          rotate: rotation,
          backgroundColor: theme.cardFrame,
        }}
        className={`relative ${dims.radius} p-1 shadow-[0_6px_16px_rgba(0,0,0,0.38)] border border-black/15 select-none ${
          onClick ? 'cursor-pointer' : ''
        } ${className}`}
      >
        <div
          className="w-full h-full rounded-[inherit] flex items-center justify-center overflow-hidden relative"
          style={{ backgroundColor: backStyle.primary }}
        >
          {cardBackId === 'tokyo-grid' && (
            <div
              className="absolute inset-0 opacity-25"
              style={{
                backgroundImage: `linear-gradient(${backStyle.secondary} 1px, transparent 1px), linear-gradient(90deg, ${backStyle.secondary} 1px, transparent 1px)`,
                backgroundSize: '10px 10px',
              }}
            />
          )}
          <div
            className="w-[76%] h-[56%] rounded-full flex items-center justify-center -rotate-18 border-2 shadow-inner"
            style={{
              backgroundColor: backStyle.secondary,
              borderColor: 'rgba(255,255,255,0.65)',
            }}
          >
            <span className="font-display font-black tracking-tighter text-white text-[11px] sm:text-xs drop-shadow">
              UNO
            </span>
          </div>
        </div>
      </motion.div>
    );
  }

  const palette =
    card.color === 'wild'
      ? { bg: theme.wildBg, accent: '#3f3f46', text: '#ffffff' }
      : theme.cardColors[card.color];

  const corner = getCornerLabel(card);
  const isDarkNeon = activeStyle === 'dark-neon';
  const isRoyalFoil = activeStyle === 'royal-foil';
  const isSwiss = activeStyle === 'swiss-minimal';
  const isArcade = activeStyle === 'arcade-geo';

  const outerFrameColor = isDarkNeon
    ? '#0b0e14'
    : isRoyalFoil
    ? '#d4af37'
    : isSwiss
    ? palette.bg
    : theme.cardFrame;

  const innerBackground = isDarkNeon
    ? `radial-gradient(circle at 50% 45%, #161b26 0%, #090b10 100%)`
    : `linear-gradient(155deg, ${palette.bg} 0%, ${palette.accent} 100%)`;

  const symbolColor = isDarkNeon
    ? card.color === 'wild'
      ? '#f8fafc'
      : palette.bg
    : palette.text;

  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={playable ? { y: -14, scale: 1.06 } : undefined}
      whileTap={playable ? { scale: 0.96 } : { x: [-4, 4, -3, 3, 0], transition: { duration: 0.25 } }}
      style={{
        width: dims.w,
        height: dims.h,
        rotate: rotation,
        backgroundColor: outerFrameColor,
        boxShadow: isDarkNeon
          ? `0 8px 22px rgba(0,0,0,0.6), inset 0 0 0 2px ${card.color === 'wild' ? '#e2e8f0' : palette.bg}`
          : undefined,
      }}
      className={`relative ${dims.radius} ${isSwiss ? 'p-0.5' : 'p-1'} shadow-[0_8px_20px_rgba(0,0,0,0.42)] border transition-all duration-150 select-none text-left ${
        playable
          ? 'border-white ring-2 ring-white/85 cursor-pointer z-10'
          : disabled
          ? 'border-black/25 opacity-70 saturate-75 cursor-pointer'
          : 'border-black/20 cursor-default'
      } ${className}`}
    >
      <div
        className="w-full h-full rounded-[inherit] relative overflow-hidden flex items-center justify-center"
        style={{
          background: innerBackground,
        }}
      >
        {/* Subtle physical card gloss sheen */}
        <div
          className="absolute inset-0 pointer-events-none opacity-20"
          style={{
            background: 'linear-gradient(125deg, rgba(255,255,255,0.45) 0%, transparent 42%, rgba(0,0,0,0.18) 100%)',
          }}
        />

        {/* Style-specific center & frame accents */}
        {activeStyle === 'classic-oval' && (
          <div
            className="absolute w-[84%] h-[68%] rounded-full border-2 -rotate-18 pointer-events-none"
            style={{
              borderColor: 'rgba(255,255,255,0.28)',
              backgroundColor: 'rgba(255,255,255,0.08)',
            }}
          />
        )}

        {isRoyalFoil && (
          <>
            <div className="absolute inset-1 rounded-[inherit] border border-[#facc15]/55 pointer-events-none" />
            <div className="absolute w-11 h-11 rotate-45 border-2 border-[#facc15]/60 bg-black/15 pointer-events-none" />
          </>
        )}

        {isArcade && (
          <div
            className="absolute inset-1.5 border-2 border-dashed pointer-events-none opacity-40"
            style={{ borderColor: palette.text }}
          />
        )}

        {isDarkNeon && (
          <div
            className="absolute w-[74%] h-[58%] rounded-2xl border-2 pointer-events-none opacity-75"
            style={{
              borderColor: card.color === 'wild' ? '#94a3b8' : palette.bg,
              boxShadow: `0 0 14px ${card.color === 'wild' ? 'rgba(255,255,255,0.25)' : palette.bg}`,
            }}
          />
        )}

        {/* Top-left corner */}
        <span
          className={`absolute top-1 left-1.5 font-display font-extrabold leading-none ${dims.text}`}
          style={{ color: symbolColor }}
        >
          {corner}
        </span>

        {/* Center emblem */}
        <div className={`relative z-10 flex items-center justify-center ${dims.center}`}>
          <CenterSymbol card={card} textColor={symbolColor} />
        </div>

        {/* Bottom-right corner (hidden on Swiss Minimal for clean architectural look) */}
        {!isSwiss && (
          <span
            className={`absolute bottom-1 right-1.5 font-display font-extrabold leading-none rotate-180 ${dims.text}`}
            style={{ color: symbolColor }}
          >
            {corner}
          </span>
        )}
      </div>
    </motion.button>
  );
};
