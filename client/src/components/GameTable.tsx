import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Eye,
  Gauge,
  GraduationCap,
  Hand,
  HelpCircle,
  Lightbulb,
  Loader2,
  MessageCircle,
  Mic,
  MicOff,
  Music,
  Palette,
  PhoneOff,
  Send,
  ShieldAlert,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CARD_COLORS,
  Card,
  CardColor,
  isCardPlayable,
  SanitizedGameState,
} from '@uno/shared';
import { useGameStore } from '../store/useGameStore';
import { getAvatarEmoji, UNO_THEMES } from '../themes/themes';
import { UnoCard } from './UnoCard';
import { soundEngine } from '../audio/soundEngine';
import { useVoiceChat } from '../hooks/useVoiceChat';
import type { CameraPreset, SeatScreenAnchor } from './TableScene3D';

const TableScene3D = React.lazy(() =>
  import('./TableScene3D').then((m) => ({ default: m.TableScene3D }))
);

const EMOTES = ['😂', '😭', '😱', '😡', '👍', '🎉'];
const QUICK_CHATS = [
  'Hello!',
  'Good game!',
  'Your turn!',
  'Take that!',
  'Oh no!',
  'Nice move!',
  'Last Card!',
  'I am winning!',
  'Haha!',
  'Wait a minute!',
];

function formatCardName(card: Card): string {
  const valMap: Record<string, string> = {
    skip: 'Skip',
    reverse: 'Reverse',
    draw2: 'Draw Two (+2)',
    wild: 'Wild',
    wild4: 'Wild Draw Four (+4)',
  };
  const label = valMap[card.value] ?? card.value;
  return card.color === 'wild' ? label : `${card.color.toUpperCase()} ${label}`;
}

function getUnplayableReason(
  card: Card,
  state: SanitizedGameState,
  isMyTurn: boolean,
  currentPlayerName: string
): string {
  if (!isMyTurn) return `Wait for ${currentPlayerName}'s turn!`;
  if (state.phase === 'drawn_choice' && card.id !== state.pendingDrawnCardId) {
    return 'You can only play the card you just drew, or tap "Keep & Pass".';
  }
  if (state.phase === 'wild4_challenge') return 'Respond to the Wild +4 Challenge first!';
  if (state.phase === 'choosing_color') return 'Choose the starting color first!';
  if (state.phase === 'choosing_swap_target') return 'Pick a player to swap hands with!';
  const topCard = state.discardPile[state.discardPile.length - 1];
  if (state.pendingDrawCount > 0 && topCard) {
    return `Stacking active (+${state.pendingDrawCount})! Play a matching draw card or tap the Draw Pile.`;
  }
  if (topCard) {
    return `Can't play ${formatCardName(card)} — match ${state.activeColor.toUpperCase()} or ${topCard.value.toUpperCase()}, or play a Wild.`;
  }
  return `Can't play ${formatCardName(card)} right now.`;
}

interface GameTableProps {
  onOpenCustomize: () => void;
  onOpenRules: () => void;
  onOpenTutorial: () => void;
}

export const GameTable: React.FC<GameTableProps> = ({
  onOpenCustomize,
  onOpenRules,
  onOpenTutorial,
}) => {
  const {
    themeId,
    loungeId,
    cardBackId,
    cardStyleId,
    soundEnabled,
    musicEnabled,
    aiSpeed,
    showHints,
    stats,
    toggleSound,
    toggleMusic,
    setAiSpeed,
    toggleHints,
    passAndPlayReady,
    setPassAndPlayReady,
    getActiveViewState,
    actionPlayCard,
    actionDrawCard,
    actionPassDrawn,
    actionChooseStartingColor,
    actionChooseSwapTarget,
    actionRespondWild4,
    actionCallUno,
    actionCatchUno,
    actionNextRound,
    exitGame,
    sendEmote,
    sendChat,
    emotes,
    chatMessages,
    activeBubbles,
    onlineLobby,
    rematchOnline,
    playerId,
  } = useGameStore();

  const state = getActiveViewState();
  const theme = UNO_THEMES[themeId];
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));
  const isMobile = viewport.w < 640;
  const isShortLandscape = viewport.h < 500;

  useEffect(() => {
    const onResize = () =>
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const [pendingWildCard, setPendingWildCard] = useState<Card | null>(null);
  const [reasonToast, setReasonToast] = useState<string | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('table');
  const [seatAnchors, setSeatAnchors] = useState<SeatScreenAnchor[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [scoreOpen, setScoreOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [sceneReady, setSceneReady] = useState(false);
  const [colorBanner, setColorBanner] = useState<{ color: CardColor; text: string } | null>(null);
  const prevTopIdRef = React.useRef<string | null>(null);
  const prevColorRef = React.useRef<CardColor | null>(null);

  // Safety fallback so 3D ready gate never stalls on slow connections
  useEffect(() => {
    const t = setTimeout(() => setSceneReady(true), 6000);
    return () => clearTimeout(t);
  }, []);

  const {
    voiceActive,
    muted,
    permissionError,
    voicePeers,
    joinVoice,
    leaveVoice,
    toggleMute,
  } = useVoiceChat();

  const showReason = (msg: string) => {
    setReasonToast(msg);
    soundEngine.vibrate(10);
  };

  useEffect(() => {
    if (!reasonToast) return;
    const t = setTimeout(() => setReasonToast(null), 2600);
    return () => clearTimeout(t);
  }, [reasonToast]);

  // Detect Wild / Color change announcements
  useEffect(() => {
    if (!state) return;
    const top = state.discardPile[state.discardPile.length - 1];
    if (
      prevTopIdRef.current &&
      top &&
      top.id !== prevTopIdRef.current &&
      (top.value === 'wild' || top.value === 'wild4')
    ) {
      const latestPlay = [...state.logs].reverse().find((l) => l.type === 'play');
      const actorName =
        state.players.find((p) => p.id === latestPlay?.playerId)?.name ?? 'Player';
      setColorBanner({
        color: state.activeColor,
        text: `${actorName} changed the color to ${state.activeColor.toUpperCase()}!`,
      });
      const t = setTimeout(() => setColorBanner(null), 2600);
      prevTopIdRef.current = top.id;
      prevColorRef.current = state.activeColor;
      return () => clearTimeout(t);
    }
    if (top) prevTopIdRef.current = top.id;
    prevColorRef.current = state.activeColor;
  }, [state]);

  // Keyboard shortcut: press 'U' to call UNO!
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === 'u' &&
        document.activeElement?.tagName !== 'INPUT'
      ) {
        actionCallUno();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [actionCallUno]);
  useEffect(() => {
    if (state?.phase === 'round_over' || state?.phase === 'match_over') {
      confetti({
        particleCount: state.phase === 'match_over' ? 140 : 75,
        spread: 80,
        origin: { y: 0.6 },
      });
    }
  }, [state?.phase]);

  const viewer = useMemo(() => {
    if (!state) return null;
    return state.players.find((p) => p.id === state.viewerId) ?? state.players[0];
  }, [state]);

  const opponents = useMemo(() => {
    if (!state || !viewer) return [];
    return state.players.filter((p) => p.id !== viewer.id);
  }, [state, viewer]);

  if (!state || !viewer) return null;

  const currentTurnPlayer = state.players[state.currentPlayerIndex];
  const isMyTurn = currentTurnPlayer?.id === viewer.id;
  const myHand = viewer.hand ?? [];
  const canCallUno =
    myHand.length <= 2 &&
    !viewer.calledUno &&
    (isMyTurn || viewer.unoVulnerable);
  const catchableOpponents = opponents.filter((o) => o.unoVulnerable);

  const showPrivacyCurtain =
    state.mode === 'pass-and-play' &&
    !passAndPlayReady &&
    state.phase !== 'round_over' &&
    state.phase !== 'match_over';

  const checkPlayable = (card: Card) => {
    if (!isMyTurn) return false;
    return isCardPlayable(card, state as unknown as Parameters<typeof isCardPlayable>[1]);
  };

  const handleCardClick = (card: Card) => {
    if (!checkPlayable(card)) {
      showReason(
        getUnplayableReason(card, state, isMyTurn, currentTurnPlayer?.name ?? 'opponent')
      );
      return;
    }
    if (card.color === 'wild') {
      setPendingWildCard(card);
    } else {
      actionPlayCard(card.id);
    }
  };

  const handleDrawClick = () => {
    if (isMyTurn && state.phase === 'playing') {
      actionDrawCard();
    } else {
      showReason(
        !isMyTurn
          ? `Wait for ${currentTurnPlayer?.name ?? 'opponent'}'s turn before drawing.`
          : 'Finish the current prompt before drawing.'
      );
    }
  };

  const hasAnyPlayable = isMyTurn && state.phase === 'playing' && myHand.some((c) => checkPlayable(c));
  const mustDrawHint = isMyTurn && state.phase === 'playing' && !hasAnyPlayable;
  const bluffWarning =
    pendingWildCard?.value === 'wild4' &&
    myHand.some((c) => c.color === state.activeColor);

  const topCard = state.discardPile[state.discardPile.length - 1];
  const latestLog = state.logs[state.logs.length - 1]?.message;
  const lastPlayLog = [...state.logs].reverse().find((l) => l.type === 'play');
  const drawnCardObj =
    state.phase === 'drawn_choice' && state.pendingDrawnCardId
      ? myHand.find((c) => c.id === state.pendingDrawnCardId) ?? null
      : null;

  const beginnerInstruction = useMemo(() => {
    if (state.phase === 'round_over' || state.phase === 'match_over') return null;
    if (!isMyTurn) {
      return `${currentTurnPlayer?.name ?? 'Opponent'}'s turn…`;
    }
    if (state.phase === 'choosing_color') {
      return 'Pick a starting color for the Wild card!';
    }
    if (state.phase === 'wild4_challenge') {
      return 'Wild +4 played on you! Choose Accept (+4) or Challenge!';
    }
    if (state.phase === 'choosing_swap_target') {
      return 'You played a 7! Pick a player to swap hands with.';
    }
    if (state.phase === 'drawn_choice') {
      return 'You drew a playable card! Tap the glowing card to play it, or tap Keep & Pass.';
    }
    if (state.pendingDrawCount > 0) {
      return `Stacking active (+${state.pendingDrawCount})! Play a matching draw card or tap Draw.`;
    }
    if (!hasAnyPlayable) {
      return 'No matching card — tap the Draw Pile or Draw button to pick 1 card!';
    }
    return `Your turn! Tap any glowing card matching ${state.activeColor.toUpperCase()}${
      topCard ? ` or ${topCard.value.toUpperCase()}` : ''
    } (or a Wild).`;
  }, [state.phase, state.activeColor, state.pendingDrawCount, isMyTurn, currentTurnPlayer?.name, hasAnyPlayable, topCard]);

  const cycleSpeed = () => {
    setAiSpeed(aiSpeed === 'relaxed' ? 'normal' : aiSpeed === 'normal' ? 'fast' : 'relaxed');
  };

  const cycleCamera = () => {
    setCameraPreset((prev) => (prev === 'table' ? 'seat' : prev === 'seat' ? 'top' : 'table'));
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    sendChat(chatInput, false);
    setChatInput('');
  };

  const activeHex = theme.cardColors[state.activeColor].bg;

  return (
    <div
      className="relative w-full h-dvh flex flex-col justify-between overflow-hidden"
      style={{ background: theme.tableBg, color: theme.textPrimary }}
    >
      {/* 3D Tabletop, Room Environment, Seated Characters & Physical Card Animations */}
      <Suspense
        fallback={
          <div className="absolute inset-0 flex items-center justify-center text-sm font-semibold opacity-75">
            Loading 3D KunalCards Table…
          </div>
        }
      >
        <TableScene3D
          state={state}
          themeId={themeId}
          loungeId={loungeId}
          cardBackId={cardBackId}
          cardStyleId={cardStyleId}
          cameraPreset={cameraPreset}
          onDrawPileClick={handleDrawClick}
          onSeatPositions={setSeatAnchors}
          onReady={() => setSceneReady(true)}
        />
      </Suspense>

      {/* Character & Table Ready Gate Loading Screen */}
      {!sceneReady && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 p-6 text-center"
          style={{ background: theme.tableBg }}
        >
          <Loader2 className="w-10 h-10 animate-spin text-amber-400" />
          <div className="font-display font-bold text-lg">Preparing 3D KunalCards Table &amp; Characters…</div>
          <p className="text-xs opacity-75">Loading Maya, Alex, Leo & Noah</p>
        </div>
      )}

      {/* Projected 3D Character Nameplates & Speech Bubbles */}
      <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden">
        {seatAnchors.map((anchor) => {
          if (!anchor.visible) return null;
          const player = state.players.find((p) => p.id === anchor.playerId);
          if (!player) return null;
          const isTurn = currentTurnPlayer?.id === player.id;
          const bubble = activeBubbles[player.id];
          const emote = emotes.filter((e) => e.playerId === player.id).slice(-1)[0];
          const peerVoice = voicePeers[player.id];

          // Keep viewer nameplate subtle since viewer HUD is at bottom
          if (player.id === viewer.id && !bubble && !emote) return null;

          return (
            <div
              key={player.id}
              style={{
                left: `${anchor.x}px`,
                top: `${anchor.y}px`,
                transform: 'translate(-50%, -100%)',
              }}
              className="absolute flex flex-col items-center gap-1"
            >
              {/* Speech Bubble / Reaction */}
              <AnimatePresence>
                {(bubble || emote) && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.85 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.85 }}
                    className="px-3 py-1.5 rounded-2xl bg-white text-stone-950 text-xs font-bold shadow-xl max-w-[160px] text-center relative"
                  >
                    {emote ? <span className="text-xl">{emote.emote}</span> : bubble?.text}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Character Nameplate */}
              {player.id !== viewer.id && (
                <div
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold shadow-lg whitespace-nowrap"
                  style={{
                    background: theme.surfacePanel,
                    borderColor: isTurn ? theme.tableAccent : theme.surfaceBorder,
                  }}
                >
                  <span>{player.name}</span>
                  <span className="opacity-75">• {player.cardCount}</span>
                  {player.calledUno && player.cardCount === 1 && (
                    <span className="px-1.5 py-0.2 rounded bg-red-600 text-white text-[9px] font-black">
                      LAST!
                    </span>
                  )}
                  {peerVoice?.active && (
                    <span className={peerVoice.muted ? 'text-red-400' : 'text-emerald-400'}>
                      {peerVoice.muted ? '🔇' : '🎙️'}
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Top HUD Bar (with centered Instruction Pill so it never overlaps characters) */}
      <header className="relative z-20 flex flex-wrap items-center justify-between gap-2 px-3 sm:px-6 pt-3 pb-2 pointer-events-none">
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            onClick={exitGame}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer"
            style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Leave</span>
          </button>

          <div
            className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold border"
            style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
          >
            <span
              className="w-3.5 h-3.5 rounded-full border-2 border-white shadow"
              style={{ backgroundColor: activeHex }}
            />
            <span className="uppercase tracking-wide">ACTIVE: {state.activeColor}</span>
            <span className="hidden sm:inline opacity-70">
              • {state.direction === 1 ? '↻ CW' : '↺ CCW'} • Rd {state.roundNumber}
            </span>
          </div>
        </div>

        {/* Center Top Instruction Pill (lives inside header row, completely above Leo) */}
        {showHints && beginnerInstruction && (
          <div
            className="order-3 xl:order-2 w-full xl:w-auto xl:max-w-md mx-auto pointer-events-auto flex items-center justify-center gap-2 px-3.5 py-1.5 rounded-full border shadow-md"
            style={{
              background: isMyTurn ? 'rgba(15, 23, 42, 0.92)' : theme.surfacePanel,
              borderColor: isMyTurn ? theme.tableAccent : theme.surfaceBorder,
            }}
          >
            <Lightbulb className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="text-[11px] sm:text-xs font-semibold truncate">
              {beginnerInstruction}
            </span>
            <button
              onClick={toggleHints}
              title="Turn off instructions"
              className="text-[11px] opacity-65 hover:opacity-100 pl-1 cursor-pointer shrink-0"
            >
              ✕
            </button>
          </div>
        )}

        <div className="order-2 lg:order-3 flex flex-wrap items-center justify-end gap-1 sm:gap-2 pointer-events-auto max-w-full">
          {/* Voice Chat Controls (Online Mode) */}
          {state.mode === 'online' && (
            <>
              {!voiceActive ? (
                <button
                  onClick={joinVoice}
                  title="Join Voice Chat"
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-bold backdrop-blur-md border cursor-pointer"
                  style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
                >
                  <Mic className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="hidden sm:inline">Voice</span>
                </button>
              ) : (
                <div className="flex items-center gap-1">
                  <button
                    onClick={toggleMute}
                    className="p-2 rounded-full backdrop-blur-md border cursor-pointer"
                    style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
                  >
                    {muted ? (
                      <MicOff className="w-4 h-4 text-red-400" />
                    ) : (
                      <Mic className="w-4 h-4 text-emerald-400" />
                    )}
                  </button>
                  <button
                    onClick={leaveVoice}
                    title="Leave Voice"
                    className="p-2 rounded-full bg-red-600/85 text-white cursor-pointer"
                  >
                    <PhoneOff className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </>
          )}

          {/* Chat & Reactions Toggle */}
          <button
            onClick={() => setChatOpen((v) => !v)}
            title="Chat & Reactions"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-bold backdrop-blur-md border cursor-pointer"
            style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Chat</span>
          </button>

          {/* AI Speed Toggle (Solo Mode) */}
          {state.mode === 'solo' && (
            <button
              onClick={cycleSpeed}
              title="Change AI Turn Speed"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-bold backdrop-blur-md border cursor-pointer"
              style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
            >
              <Gauge className="w-3.5 h-3.5 text-amber-400" />
              <span className="capitalize">{aiSpeed === 'relaxed' ? 'Slow' : aiSpeed}</span>
            </button>
          )}

          {/* Live Scoreboard Toggle */}
          <button
            onClick={() => setScoreOpen((v) => !v)}
            title="Scoreboard"
            className="p-2 rounded-full border cursor-pointer"
            style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
          >
            <Trophy className="w-4 h-4 text-amber-400" />
          </button>

          {/* Toggle Live Instructions ON/OFF */}
          <button
            onClick={toggleHints}
            title={showHints ? 'Hide Instructions' : 'Show Instructions'}
            className="p-2 rounded-full border cursor-pointer"
            style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
          >
            <Lightbulb className={`w-4 h-4 ${showHints ? 'text-amber-400' : 'opacity-45'}`} />
          </button>

          {/* Interactive Tutorial */}
          <button
            onClick={onOpenTutorial}
            title="Interactive Tutorial"
            className="p-2 rounded-full border cursor-pointer"
            style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
          >
            <GraduationCap className="w-4 h-4" />
          </button>

          {/* Quick How-To-Play Rules */}
          <button
            onClick={onOpenRules}
            title="How to Play / Rules"
            className="p-2 rounded-full backdrop-blur-md border cursor-pointer"
            style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          {/* 3D Camera Preset */}
          <button
            onClick={cycleCamera}
            title={`Camera: ${cameraPreset}`}
            className="p-2 rounded-full backdrop-blur-md border cursor-pointer"
            style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
          >
            <Camera className="w-4 h-4" />
          </button>

          <button
            onClick={onOpenCustomize}
            title="Themes & Card Styles"
            className="p-2 rounded-full backdrop-blur-md border cursor-pointer"
            style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
          >
            <Palette className="w-4 h-4" />
          </button>

          <button
            onClick={toggleMusic}
            title={musicEnabled ? 'Music Off' : 'Music On'}
            className="p-2 rounded-full backdrop-blur-md border cursor-pointer"
            style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
          >
            <Music className={`w-4 h-4 ${musicEnabled ? 'text-amber-400' : 'opacity-50'}`} />
          </button>

          <button
            onClick={toggleSound}
            title={soundEnabled ? 'Mute SFX' : 'Enable SFX'}
            className="p-2 rounded-full backdrop-blur-md border cursor-pointer"
            style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Prominent Last Played Card Spotlight (compact on mobile so it never overlaps HUD) */}
      {topCard && (
        <div
          className={`fixed left-2 sm:left-3 z-20 flex items-center gap-2 p-1.5 pr-2.5 sm:p-2 sm:pr-3 rounded-2xl border shadow-xl pointer-events-none ${
            isShortLandscape
              ? 'top-12 max-w-[175px]'
              : 'top-24 sm:top-28 xl:top-20 max-w-[185px] sm:max-w-xs'
          }`}
          style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
        >
          {!isShortLandscape && <UnoCard card={topCard} size="xs" themeId={themeId} />}
          <div className="min-w-0">
            <div className="text-[9px] sm:text-[10px] uppercase tracking-wider font-bold opacity-65">
              Latest Card
            </div>
            <div className="text-[11px] sm:text-xs font-extrabold truncate">
              {lastPlayLog ? lastPlayLog.message : formatCardName(topCard)}
            </div>
          </div>
        </div>
      )}

      {/* Non-Obstructing Live Scoreboard Drawer */}
      <AnimatePresence>
        {scoreOpen && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="fixed right-3 top-16 z-30 w-64 rounded-2xl p-4 border shadow-2xl"
            style={{ background: theme.surfacePanel, borderColor: theme.tableAccent }}
          >
            <div className="flex items-center justify-between mb-2.5">
              <span className="font-display font-bold text-sm flex items-center gap-1.5">
                <Trophy className="w-4 h-4 text-amber-400" />
                Scoreboard
              </span>
              <button onClick={() => setScoreOpen(false)} className="text-xs opacity-70 hover:opacity-100 cursor-pointer">✕</button>
            </div>
            <div className="text-[11px] opacity-75 mb-2.5 flex justify-between">
              <span>Round {state.roundNumber}</span>
              <span>Target: {state.rules.targetScore || 'Single'} pts</span>
            </div>
            <div className="space-y-1.5 mb-3">
              {[...state.players]
                .sort((a, b) => b.score - a.score)
                .map((p) => (
                  <div key={p.id} className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white/10 text-xs">
                    <span className="font-bold truncate">{p.name}</span>
                    <span className="font-display font-extrabold">{p.score} pts</span>
                  </div>
                ))}
            </div>
            <div className="pt-2 border-t text-[11px] flex justify-between opacity-80" style={{ borderColor: theme.surfaceBorder }}>
              <span>Your Wins: <strong>{stats.wins}</strong></span>
              <span>Losses: <strong>{stats.losses}</strong></span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Upper-Center Floating Alerts (never blocks the center 3D discard pile!) */}
      <div className="fixed top-36 sm:top-20 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5 px-3 w-full max-w-md pointer-events-none">
        <AnimatePresence>
          {colorBanner && (
            <motion.div
              initial={{ opacity: 0, scale: 0.85, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="flex items-center gap-2.5 px-4 py-2 rounded-2xl bg-stone-950/95 border-2 shadow-2xl"
              style={{ borderColor: theme.cardColors[colorBanner.color].bg }}
            >
              <span
                className="w-5 h-5 rounded-full border-2 border-white shadow"
                style={{ backgroundColor: theme.cardColors[colorBanner.color].bg }}
              />
              <span className="font-display font-extrabold text-xs sm:text-sm text-white">
                {colorBanner.text}
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        {permissionError && (
          <div className="px-3 py-1 rounded-full bg-red-900/90 text-red-100 text-xs font-semibold pointer-events-auto">
            {permissionError}
          </div>
        )}

        <AnimatePresence>
          {catchableOpponents.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -10, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="flex flex-wrap gap-2 justify-center pointer-events-auto"
            >
              {catchableOpponents.map((opp) => (
                <button
                  key={opp.id}
                  onClick={() => actionCatchUno(opp.id)}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-amber-500 text-stone-950 font-extrabold text-xs shadow-lg animate-bounce cursor-pointer"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  CATCH {opp.name.toUpperCase()}! (+2)
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        {mustDrawHint && (
          <button
            onClick={handleDrawClick}
            className="pointer-events-auto px-4 py-1.5 rounded-full bg-amber-400 text-stone-950 font-display font-extrabold text-xs shadow-lg animate-pulse cursor-pointer"
          >
            No matching card — Tap Draw Pile (or here) to Draw!
          </button>
        )}

        {isMyTurn && state.phase === 'drawn_choice' && drawnCardObj && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            className="pointer-events-auto flex flex-col sm:flex-row items-center gap-3 px-4 py-3 rounded-3xl border-2 shadow-2xl"
            style={{ background: theme.surfacePanel, borderColor: theme.tableAccent }}
          >
            <UnoCard card={drawnCardObj} size="sm" themeId={themeId} />
            <div className="text-center sm:text-left">
              <div className="font-display font-bold text-sm mb-1">
                Drawn Card is Playable!
              </div>
              <div className="text-[11px] opacity-75 mb-2.5">
                {formatCardName(drawnCardObj)}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleCardClick(drawnCardObj)}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-display font-extrabold text-xs shadow cursor-pointer"
                >
                  PLAY CARD
                </button>
                <button
                  onClick={actionPassDrawn}
                  className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 font-bold text-xs cursor-pointer"
                >
                  KEEP CARD
                </button>
              </div>
            </div>
          </motion.div>
        )}

        <AnimatePresence>
          {reasonToast && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="px-4 py-2 rounded-2xl bg-stone-950/90 text-amber-300 border border-amber-400/50 text-xs font-semibold shadow-2xl text-center max-w-md"
            >
              {reasonToast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Collapsible Chat, Quick Chat & Reactions Drawer */}
      <AnimatePresence>
        {chatOpen && (
          <motion.aside
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 24 }}
            className="fixed right-3 top-16 bottom-44 w-72 sm:w-80 z-30 rounded-3xl border backdrop-blur-xl shadow-2xl flex flex-col overflow-hidden"
            style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
          >
            <div className="px-4 py-2.5 border-b flex items-center justify-between text-xs font-bold" style={{ borderColor: theme.surfaceBorder }}>
              <span>Table Chat & Reactions</span>
              <button onClick={() => setChatOpen(false)} className="opacity-70 hover:opacity-100 cursor-pointer">✕</button>
            </div>

            {/* Reactions */}
            <div className="flex justify-around py-2 border-b bg-black/20" style={{ borderColor: theme.surfaceBorder }}>
              {EMOTES.map((em) => (
                <button
                  key={em}
                  onClick={() => {
                    sendEmote(em);
                    soundEngine.playAction();
                  }}
                  className="text-xl hover:scale-125 transition cursor-pointer"
                >
                  {em}
                </button>
              ))}
            </div>

            {/* Quick Chat Chips */}
            <div className="flex flex-wrap gap-1.5 p-2.5 border-b max-h-24 overflow-y-auto" style={{ borderColor: theme.surfaceBorder }}>
              {QUICK_CHATS.map((q) => (
                <button
                  key={q}
                  onClick={() => sendChat(q, true)}
                  className="px-2 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-semibold cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>

            {/* Messages Feed */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
              {chatMessages.length === 0 && (
                <p className="opacity-50 text-center mt-4">Say hello to the table!</p>
              )}
              {chatMessages.map((m) => (
                <div key={m.id} className="bg-white/10 rounded-xl px-2.5 py-1.5">
                  <span className="font-bold text-amber-300">{m.playerName}: </span>
                  <span>{m.text}</span>
                </div>
              ))}
            </div>

            {/* Text Input */}
            <form onSubmit={handleSendChat} className="p-2 border-t flex gap-1.5" style={{ borderColor: theme.surfaceBorder }}>
              <input
                type="text"
                maxLength={120}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Type a message…"
                className="flex-1 px-3 py-1.5 rounded-xl bg-black/30 border text-xs outline-none"
                style={{ borderColor: theme.surfaceBorder }}
              />
              <button
                type="submit"
                className="p-2 rounded-xl text-stone-950 font-bold cursor-pointer"
                style={{ backgroundColor: theme.tableAccent }}
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Bottom Interactive Card Hand & Controls */}
      <footer className="relative z-20 flex flex-col items-center pb-1.5 sm:pb-3 pt-1 px-1 sm:px-6 pointer-events-none">
        <div className="w-full max-w-4xl flex flex-wrap items-center justify-between gap-1.5 mb-1 sm:mb-1.5 px-1 sm:px-2 pointer-events-auto">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border backdrop-blur-md whitespace-nowrap" style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}>
            <span className="font-bold text-[11px] sm:text-sm">{viewer.name}</span>
            {isMyTurn ? (
              <span
                className="px-1.5 sm:px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-extrabold uppercase"
                style={{ backgroundColor: theme.tableAccent, color: '#111827' }}
              >
                Your Turn
              </span>
            ) : (
              <span className="text-[10px] sm:text-[11px] opacity-75">
                {currentTurnPlayer?.name}’s turn…
              </span>
            )}
            <span className="text-[10px] sm:text-[11px] opacity-75">• {viewer.score} pts</span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              onClick={handleDrawClick}
              className="px-2.5 py-1 sm:px-3.5 sm:py-2 rounded-full border backdrop-blur-md font-display font-bold text-[11px] sm:text-xs cursor-pointer whitespace-nowrap"
              style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
            >
              Draw ({state.drawPileCount})
            </button>
            <button
              onClick={actionCallUno}
              disabled={!canCallUno}
              title="Call Last Card! (Keyboard: U)"
              className={`px-3 py-1 sm:px-6 sm:py-2.5 rounded-full font-display font-black text-[11px] sm:text-base tracking-wider shadow-xl border-2 transition cursor-pointer whitespace-nowrap ${
                canCallUno
                  ? 'bg-gradient-to-r from-red-600 via-red-500 to-amber-500 border-white text-white animate-pulse scale-105 hover:scale-110'
                  : 'bg-red-950/60 border-red-500/40 text-red-200/60 cursor-not-allowed'
              }`}
            >
              LAST CARD! {canCallUno && !isMobile && !isShortLandscape ? '(Press U)' : ''}
            </button>
          </div>
        </div>

        <div className="w-full max-w-5xl overflow-x-auto hand-scroll pb-1 sm:pb-2 pt-1.5 sm:pt-4 px-2 sm:px-4 flex justify-start sm:justify-center pointer-events-auto">
          <div
            className={`flex items-end mx-auto ${
              isMobile || isShortLandscape
                ? myHand.length > 5
                  ? '-space-x-2'
                  : 'gap-1'
                : myHand.length > 9
                ? '-space-x-3 sm:-space-x-2'
                : 'gap-1.5 sm:gap-2'
            }`}
          >
            {myHand.map((card, index) => {
              const playable = checkPlayable(card);
              const mid = (myHand.length - 1) / 2;
              const fanRot = myHand.length > 4 ? (index - mid) * (isMobile || isShortLandscape ? 0.6 : 1.1) : 0;
              const cardSize = isShortLandscape
                ? 'xs'
                : isMobile
                ? myHand.length > 8
                  ? 'xs'
                  : 'sm'
                : 'md';
              return (
                <div
                  key={card.id}
                  style={{ zIndex: index + 1 }}
                  className="shrink-0 transition-transform"
                >
                  <UnoCard
                    card={card}
                    size={cardSize}
                    themeId={themeId}
                    playable={playable}
                    disabled={!playable}
                    rotation={fanRot}
                    onClick={() => handleCardClick(card)}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </footer>

      {/* MODAL 1: Wild Color Picker */}
      {(pendingWildCard || (isMyTurn && state.phase === 'choosing_color')) && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
          <motion.div
            initial={{ scale: 0.85, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="w-full max-w-xs rounded-3xl p-6 border shadow-2xl text-center"
            style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
          >
            <h3 className="font-display font-bold text-lg mb-2">Choose Active Color</h3>
            {bluffWarning && (
              <p className="text-[11px] text-amber-300 bg-amber-500/15 border border-amber-400/30 rounded-xl px-3 py-1.5 mb-3">
                Bluff Warning: You hold a {state.activeColor.toUpperCase()} card — the next player can challenge your +4!
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              {CARD_COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => {
                    if (pendingWildCard) {
                      actionPlayCard(pendingWildCard.id, c as CardColor);
                      setPendingWildCard(null);
                    } else {
                      actionChooseStartingColor(c as CardColor);
                    }
                  }}
                  className="h-20 rounded-2xl font-display font-extrabold uppercase tracking-wider text-white shadow-lg hover:scale-105 transition cursor-pointer border-2 border-white/40"
                  style={{ backgroundColor: theme.cardColors[c].bg }}
                >
                  {c}
                </button>
              ))}
            </div>
            {pendingWildCard && (
              <button
                onClick={() => setPendingWildCard(null)}
                className="mt-4 text-xs underline opacity-75 hover:opacity-100 cursor-pointer"
              >
                Cancel
              </button>
            )}
          </motion.div>
        </div>
      )}

      {/* MODAL 2: Official Wild +4 Challenge */}
      {isMyTurn && state.phase === 'wild4_challenge' && state.wild4Challenge && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="w-full max-w-sm rounded-3xl p-6 border shadow-2xl text-center"
            style={{ background: theme.surfacePanel, borderColor: theme.tableAccent }}
          >
            <ShieldAlert className="w-10 h-10 mx-auto mb-2 text-amber-400" />
            <h3 className="font-display font-bold text-xl mb-2">Wild Draw Four (+4)!</h3>
            <p className="text-xs sm:text-sm mb-5" style={{ color: theme.textMuted }}>
              Official Rule: Wild +4 is only legal if the player had no{' '}
              <strong className="uppercase">{state.wild4Challenge.previousActiveColor}</strong> cards.
              Challenge them? If guilty, they draw 4. If innocent, you draw 6!
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => actionRespondWild4(false)}
                className="flex-1 py-3 rounded-2xl bg-white/15 hover:bg-white/25 font-bold text-sm cursor-pointer"
              >
                Accept (+4)
              </button>
              <button
                onClick={() => actionRespondWild4(true)}
                className="flex-1 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-sm cursor-pointer"
              >
                Challenge!
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* MODAL 3: 7-0 Swap Target */}
      {isMyTurn && state.phase === 'choosing_swap_target' && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="w-full max-w-sm rounded-3xl p-6 border shadow-2xl text-center"
            style={{ background: theme.surfacePanel, borderColor: theme.tableAccent }}
          >
            <Hand className="w-9 h-9 mx-auto mb-2 text-amber-400" />
            <h3 className="font-display font-bold text-xl mb-2">Lucky 7 — Swap Hands!</h3>
            <p className="text-xs mb-4" style={{ color: theme.textMuted }}>
              Pick a player to swap your entire hand with:
            </p>
            <div className="flex flex-col gap-2">
              {opponents.map((o) => (
                <button
                  key={o.id}
                  onClick={() => actionChooseSwapTarget(o.id)}
                  className="flex items-center justify-between px-4 py-3 rounded-2xl bg-white/10 hover:bg-white/20 font-semibold text-sm cursor-pointer"
                >
                  <span>
                    {getAvatarEmoji(o.avatar)} {o.name}
                  </span>
                  <span className="text-xs opacity-75">{o.cardCount} cards</span>
                </button>
              ))}
            </div>
          </motion.div>
        </div>
      )}

      {/* MODAL 4: Pass & Play Privacy Curtain */}
      {showPrivacyCurtain && (
        <div
          className="fixed inset-0 z-40 backdrop-blur-xl flex flex-col items-center justify-center p-6 text-center"
          style={{ background: theme.tableBg }}
        >
          <motion.div
            initial={{ scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="max-w-sm w-full rounded-3xl p-8 border shadow-2xl"
            style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
          >
            <div className="text-5xl mb-3">{getAvatarEmoji(currentTurnPlayer.avatar)}</div>
            <p className="text-xs uppercase tracking-widest opacity-70 mb-1">Pass Device To</p>
            <h2 className="font-display font-black text-3xl mb-6">{currentTurnPlayer.name}</h2>
            <button
              onClick={() => setPassAndPlayReady(true)}
              className="w-full flex items-center justify-center gap-2 py-4 rounded-2xl font-display font-bold text-base text-stone-950 shadow-xl hover:scale-[1.02] transition cursor-pointer"
              style={{ backgroundColor: theme.tableAccent }}
            >
              <Eye className="w-5 h-5" />
              I’m Ready — Reveal Hand
            </button>
          </motion.div>
        </div>
      )}

      {/* MODAL 5: Round Over / Match Over Scoreboard */}
      {(state.phase === 'round_over' || state.phase === 'match_over') && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <motion.div
            initial={{ scale: 0.88, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="w-full max-w-md rounded-3xl p-6 sm:p-8 border shadow-2xl text-center"
            style={{ background: theme.surfacePanel, borderColor: theme.tableAccent }}
          >
            <Trophy className="w-12 h-12 mx-auto mb-2 text-amber-400" />
            <h2 className="font-display font-black text-2xl sm:text-3xl mb-1">
              {state.phase === 'match_over' ? 'Match Champion!' : `Round ${state.roundNumber} Winner!`}
            </h2>
            <p className="text-sm mb-5" style={{ color: theme.textMuted }}>
              {state.players.find((p) => p.id === state.roundWinnerId)?.name} scored{' '}
              <strong className="text-amber-400">+{state.lastRoundPoints} pts</strong>
            </p>

            <div className="space-y-2 mb-6 text-left">
              {[...state.players]
                .sort((a, b) => b.score - a.score)
                .map((p, idx) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between px-4 py-2.5 rounded-2xl bg-white/10"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="text-xs font-bold opacity-60">#{idx + 1}</span>
                      <span className="font-bold text-sm">{p.name}</span>
                    </div>
                    <span className="font-display font-extrabold text-sm">{p.score} pts</span>
                  </div>
                ))}
            </div>

            <div className="flex gap-3">
              <button
                onClick={exitGame}
                className="flex-1 py-3 rounded-2xl bg-white/15 hover:bg-white/25 font-bold text-sm cursor-pointer"
              >
                Main Menu
              </button>
              {state.mode === 'online' && state.phase === 'match_over' ? (
                onlineLobby?.hostId === playerId && (
                  <button
                    onClick={rematchOnline}
                    className="flex-1 flex items-center justify-center gap-1.5 py-3 rounded-2xl font-display font-extrabold text-sm text-stone-950 cursor-pointer"
                    style={{ backgroundColor: theme.tableAccent }}
                  >
                    <Sparkles className="w-4 h-4" />
                    Rematch
                  </button>
                )
              ) : (
                <button
                  onClick={actionNextRound}
                  className="flex-1 flex items-center justify-center gap-1.5 py-3 rounded-2xl font-display font-extrabold text-sm text-stone-950 cursor-pointer"
                  style={{ backgroundColor: theme.tableAccent }}
                >
                  <Sparkles className="w-4 h-4" />
                  {state.phase === 'match_over' ? 'Rematch' : 'Next Round'}
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
};
