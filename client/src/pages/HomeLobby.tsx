import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BookOpen,
  Bot,
  Download,
  Globe,
  GraduationCap,
  Palette,
  Play,
  Plus,
  Smartphone,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { AIDifficulty, DEFAULT_OFFICIAL_RULES, RulesConfig } from '@uno/shared';
import { useGameStore } from '../store/useGameStore';
import { AVATARS, getAvatarEmoji, UNO_THEMES } from '../themes/themes';
import { UnoCard } from '../components/UnoCard';
import { HUMAN_CHARACTERS, preloadHumanCharacter } from '../three/rpmCharacterLoader';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface HomeLobbyProps {
  onOpenCustomize: () => void;
  onOpenRules: () => void;
  onOpenTutorial: () => void;
  onOpenCharacterStudio: () => void;
  onOpenShowcase: () => void;
  onOpenLoungePreview: () => void;
}

export const HomeLobby: React.FC<HomeLobbyProps> = ({
  onOpenCustomize,
  onOpenRules,
  onOpenTutorial,
  onOpenCharacterStudio,
  onOpenShowcase,
  onOpenLoungePreview,
}) => {
  const {
    playerName,
    playerAvatar,
    stats,
    coins,
    themeId,
    cardBackId,
    startSoloGame,
    startPassAndPlay,
    createOnlineRoom,
    findPublicMatch,
    joinOnlineRoom,
    onlineError,
  } = useGameStore();

  const theme = UNO_THEMES[themeId];

  const [activeTab, setActiveTab] = useState<'solo' | 'pass' | 'online'>('solo');
  const [botCount, setBotCount] = useState(3);
  const [difficulty, setDifficulty] = useState<AIDifficulty>('smart');
  const [rules, setRules] = useState<RulesConfig>({ ...DEFAULT_OFFICIAL_RULES });

  const [localPlayers, setLocalPlayers] = useState<{ name: string; avatar: string }[]>([
    { name: playerName || 'Player 1', avatar: playerAvatar || 'fox' },
    { name: 'Player 2', avatar: 'owl' },
  ]);

  const [joinCode, setJoinCode] = useState('');
  const [isJoining, setIsJoining] = useState(false);

  // PWA Install Prompt
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    // Preload all 4 human 3D character GLBs & animations in background for instant match start
    HUMAN_CHARACTERS.forEach((c) => preloadHumanCharacter(c.id).catch(() => {}));

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);

    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallClick = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      await installPrompt.userChoice;
      setInstallPrompt(null);
    } else {
      setShowIosGuide((v) => !v);
    }
  };

  const handleAddLocalPlayer = () => {
    if (localPlayers.length >= 6) return;
    const nextIdx = localPlayers.length + 1;
    setLocalPlayers([
      ...localPlayers,
      {
        name: `Player ${nextIdx}`,
        avatar: AVATARS[nextIdx % AVATARS.length].id,
      },
    ]);
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setIsJoining(true);
    await joinOnlineRoom(joinCode.trim().toUpperCase());
    setIsJoining(false);
  };

  return (
    <div
      className="min-h-dvh flex flex-col justify-between p-4 sm:p-6 table-grain"
      style={{ background: theme.tableBg, color: theme.textPrimary }}
    >
      {/* Top Bar */}
      <header className="max-w-5xl w-full mx-auto flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            onClick={onOpenCustomize}
            className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-full border backdrop-blur-md hover:scale-[1.02] transition cursor-pointer"
            style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
          >
            <span className="text-lg sm:text-xl leading-none">{getAvatarEmoji(playerAvatar)}</span>
            <div className="text-left">
              <div className="text-[11px] sm:text-xs font-bold leading-tight whitespace-nowrap">{playerName}</div>
              <div className="text-[9px] sm:text-[10px] opacity-70 whitespace-nowrap">{stats.wins}W • {stats.gamesPlayed}G</div>
            </div>
            <Palette className="w-3.5 h-3.5 ml-0.5 opacity-75" />
          </button>

          <button
            onClick={onOpenCharacterStudio}
            className="flex items-center gap-1 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-full border text-[11px] sm:text-xs font-bold backdrop-blur-md hover:scale-[1.02] transition cursor-pointer whitespace-nowrap"
            style={{ background: theme.surfacePanel, borderColor: theme.tableAccent }}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>3D Avatar</span>
          </button>

          <button
            onClick={onOpenShowcase}
            className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-full border text-[11px] sm:text-xs font-bold hover:scale-[1.02] transition cursor-pointer"
            style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
          >
            <Users className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Showcase</span>
          </button>

          <button
            onClick={onOpenLoungePreview}
            className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-full border text-[11px] sm:text-xs font-bold hover:scale-[1.02] transition cursor-pointer"
            style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden sm:inline">Lounge</span>
          </button>

          <button
            onClick={onOpenCustomize}
            className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-full border text-[11px] sm:text-xs font-extrabold hover:scale-[1.02] transition cursor-pointer whitespace-nowrap"
            style={{ background: theme.surfacePanel, borderColor: 'rgba(251,191,36,0.45)' }}
            title="Your Coins — Unlock 3D Rooms & Card Styles"
          >
            <span>🪙</span>
            <span className="text-amber-300">{coins}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {!isStandalone && (
            <button
              onClick={handleInstallClick}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-extrabold shadow-lg hover:scale-[1.03] transition cursor-pointer text-stone-950"
              style={{ backgroundColor: theme.tableAccent }}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Install App</span>
            </button>
          )}
          <button
            onClick={onOpenTutorial}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs font-bold cursor-pointer"
            style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
          >
            <GraduationCap className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">Tutorial</span>
          </button>
          <button
            onClick={onOpenRules}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs font-bold cursor-pointer"
            style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Rules</span>
          </button>
        </div>
      </header>

      {/* iOS / Manual Install Guide Banner */}
      {showIosGuide && !isStandalone && (
        <div
          className="max-w-xl w-full mx-auto mt-3 p-3.5 rounded-2xl border text-xs flex items-center justify-between gap-3"
          style={{ background: theme.surfacePanel, borderColor: theme.tableAccent }}
        >
          <span>
            <strong>Install on Mobile:</strong> On iPhone/Safari tap <strong>Share → Add to Home Screen</strong>. On Android/Chrome tap <strong>Menu (⋮) → Install App</strong>. Works offline!
          </span>
          <button onClick={() => setShowIosGuide(false)} className="underline shrink-0 cursor-pointer">
            Got it
          </button>
        </div>
      )}

      {/* Main Content */}
      <main className="max-w-5xl w-full mx-auto my-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Left Hero & Tactile Card Showcase */}
        <div className="lg:col-span-5 flex flex-col items-center lg:items-start text-center lg:text-left">
          <div className="flex items-center -space-x-5 mb-5 pt-2">
            <motion.div initial={{ rotate: -14, y: 8 }} animate={{ rotate: -12, y: 0 }}>
              <UnoCard
                card={{ id: 'demo1', color: 'red', value: '7' }}
                size="md"
                themeId={themeId}
                cardBackId={cardBackId}
              />
            </motion.div>
            <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1.05 }} className="z-10">
              <UnoCard
                card={{ id: 'demo2', color: 'wild', value: 'wild4' }}
                size="md"
                themeId={themeId}
                cardBackId={cardBackId}
              />
            </motion.div>
            <motion.div initial={{ rotate: 14, y: 8 }} animate={{ rotate: 12, y: 0 }}>
              <UnoCard
                card={{ id: 'demo3', color: 'blue', value: 'reverse' }}
                size="md"
                themeId={themeId}
                cardBackId={cardBackId}
              />
            </motion.div>
          </div>

          <h1 className="font-display font-black text-4xl sm:text-5xl tracking-tight mb-2">
            Kunal<span style={{ color: theme.tableAccent }}>Cards</span>
          </h1>
          <p className="text-sm sm:text-base max-w-md mb-4" style={{ color: theme.textMuted }}>
            108-card classic color-matching tabletop game with +4 challenges, smart AI, single-phone
            Pass &amp; Play, and cross-mobile Online rooms.
          </p>

          <div className="flex flex-wrap justify-center lg:justify-start gap-2 text-[11px] font-semibold opacity-80">
            <span className="px-2.5 py-1 rounded-full bg-white/10">108-Card Official Deck</span>
            <span className="px-2.5 py-1 rounded-full bg-white/10">5 Curated Themes</span>
            <span className="px-2.5 py-1 rounded-full bg-white/10">Offline PWA Ready</span>
          </div>
        </div>

        {/* Right Mode Configurator Card */}
        <div
          className="lg:col-span-7 rounded-3xl p-5 sm:p-7 border shadow-2xl backdrop-blur-md"
          style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder }}
        >
          {/* Mode Tabs */}
          <div className="grid grid-cols-3 gap-2 p-1.5 rounded-2xl bg-black/25 mb-5">
            <button
              onClick={() => setActiveTab('solo')}
              className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                activeTab === 'solo' ? 'bg-white text-stone-950 shadow' : 'opacity-75 hover:opacity-100'
              }`}
            >
              <Bot className="w-4 h-4" />
              <span>vs Computer</span>
            </button>
            <button
              onClick={() => setActiveTab('pass')}
              className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                activeTab === 'pass' ? 'bg-white text-stone-950 shadow' : 'opacity-75 hover:opacity-100'
              }`}
            >
              <Smartphone className="w-4 h-4" />
              <span>One Mobile</span>
            </button>
            <button
              onClick={() => setActiveTab('online')}
              className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                activeTab === 'online' ? 'bg-white text-stone-950 shadow' : 'opacity-75 hover:opacity-100'
              }`}
            >
              <Globe className="w-4 h-4" />
              <span>Multiplayer</span>
            </button>
          </div>

          {/* TAB 1: SOLO VS AI */}
          {activeTab === 'solo' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider opacity-70 mb-2">
                    AI Opponents ({botCount})
                  </label>
                  <div className="flex gap-2">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        onClick={() => setBotCount(n)}
                        className={`flex-1 py-2 rounded-xl text-xs font-extrabold border cursor-pointer ${
                          botCount === n ? 'bg-white text-stone-950' : 'bg-white/10 border-transparent'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider opacity-70 mb-2">
                    AI Difficulty
                  </label>
                  <div className="flex gap-1.5">
                    {(['casual', 'smart', 'ruthless'] as AIDifficulty[]).map((d) => (
                      <button
                        key={d}
                        onClick={() => setDifficulty(d)}
                        className={`flex-1 py-2 rounded-xl text-xs font-bold capitalize border cursor-pointer ${
                          difficulty === d ? 'bg-white text-stone-950' : 'bg-white/10 border-transparent'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <RulesToggles rules={rules} setRules={setRules} borderColor={theme.surfaceBorder} />

              <button
                onClick={() => startSoloGame(botCount, difficulty, rules)}
                className="w-full py-3.5 rounded-2xl font-display font-extrabold text-base text-stone-950 flex items-center justify-center gap-2 shadow-lg hover:scale-[1.01] transition cursor-pointer"
                style={{ backgroundColor: theme.tableAccent }}
              >
                <Play className="w-5 h-5" />
                Deal Cards ({botCount + 1} Players)
              </button>
            </div>
          )}

          {/* TAB 2: PASS & PLAY (ONE MOBILE) */}
          {activeTab === 'pass' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider opacity-70 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  Players on This Device ({localPlayers.length}/6)
                </span>
                {localPlayers.length < 6 && (
                  <button
                    onClick={handleAddLocalPlayer}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Player
                  </button>
                )}
              </div>

              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {localPlayers.map((lp, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const nextAv =
                          AVATARS[(AVATARS.findIndex((a) => a.id === lp.avatar) + 1) % AVATARS.length].id;
                        setLocalPlayers(
                          localPlayers.map((p, i) => (i === idx ? { ...p, avatar: nextAv } : p))
                        );
                      }}
                      className="w-10 h-10 rounded-xl bg-white/10 text-xl flex items-center justify-center shrink-0 cursor-pointer"
                      title="Tap to change avatar"
                    >
                      {getAvatarEmoji(lp.avatar)}
                    </button>
                    <input
                      type="text"
                      maxLength={16}
                      value={lp.name}
                      onChange={(e) =>
                        setLocalPlayers(
                          localPlayers.map((p, i) => (i === idx ? { ...p, name: e.target.value } : p))
                        )
                      }
                      className="flex-1 px-3 py-2 rounded-xl bg-black/20 border text-sm font-semibold outline-none"
                      style={{ borderColor: theme.surfaceBorder }}
                    />
                    {localPlayers.length > 2 && (
                      <button
                        onClick={() => setLocalPlayers(localPlayers.filter((_, i) => i !== idx))}
                        className="p-2 rounded-xl hover:bg-red-500/25 text-red-300 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <RulesToggles rules={rules} setRules={setRules} borderColor={theme.surfaceBorder} />

              <button
                onClick={() => startPassAndPlay(localPlayers, rules)}
                className="w-full py-3.5 rounded-2xl font-display font-extrabold text-base text-stone-950 flex items-center justify-center gap-2 shadow-lg hover:scale-[1.01] transition cursor-pointer"
                style={{ backgroundColor: theme.tableAccent }}
              >
                <Smartphone className="w-5 h-5" />
                Start Pass & Play
              </button>
            </div>
          )}

          {/* TAB 3: ONLINE MULTIPLAYER */}
          {activeTab === 'online' && (
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-4 rounded-2xl bg-black/20 border flex flex-col justify-between" style={{ borderColor: theme.surfaceBorder }}>
                  <div>
                    <h3 className="font-display font-bold text-sm mb-1">Public Matchmaking</h3>
                    <p className="text-[11px] mb-3" style={{ color: theme.textMuted }}>
                      Jump into an open 3D table with other players.
                    </p>
                  </div>
                  <button
                    onClick={findPublicMatch}
                    className="w-full py-2.5 rounded-xl bg-white text-stone-950 font-display font-extrabold text-xs flex items-center justify-center gap-1.5 shadow cursor-pointer"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    Find Public Match
                  </button>
                </div>

                <div className="p-4 rounded-2xl bg-black/20 border flex flex-col justify-between" style={{ borderColor: theme.surfaceBorder }}>
                  <div>
                    <h3 className="font-display font-bold text-sm mb-1">Private Room</h3>
                    <p className="text-[11px] mb-3" style={{ color: theme.textMuted }}>
                      Get a 6-char code & QR code for friends.
                    </p>
                  </div>
                  <button
                    onClick={() => createOnlineRoom(false)}
                    className="w-full py-2.5 rounded-xl font-display font-extrabold text-xs text-stone-950 flex items-center justify-center gap-1.5 shadow cursor-pointer"
                    style={{ backgroundColor: theme.tableAccent }}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Host Private Room
                  </button>
                </div>
              </div>

              <form
                onSubmit={handleJoinRoom}
                className="p-4 rounded-2xl bg-black/20 border"
                style={{ borderColor: theme.surfaceBorder }}
              >
                <h3 className="font-display font-bold text-base mb-1">Join a Friend’s Room</h3>
                <p className="text-xs mb-3" style={{ color: theme.textMuted }}>
                  Enter the 6-character room code shared by the host.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={8}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="e.g. K7P9M2"
                    className="flex-1 px-4 py-2.5 rounded-xl bg-black/30 border font-mono font-bold tracking-widest uppercase text-sm outline-none"
                    style={{ borderColor: theme.surfaceBorder }}
                  />
                  <button
                    type="submit"
                    disabled={isJoining || !joinCode.trim()}
                    className="px-5 py-2.5 rounded-xl bg-white text-stone-950 font-display font-extrabold text-sm disabled:opacity-45 cursor-pointer"
                  >
                    {isJoining ? 'Joining…' : 'Join'}
                  </button>
                </div>
                {onlineError && (
                  <p className="mt-2 text-xs text-red-300 font-semibold">{onlineError}</p>
                )}
              </form>
            </div>
          )}
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-[11px] opacity-60">
        KunalUNO • Official Mattel Rules • Play Offline or Online
      </footer>
    </div>
  );
};

const RulesToggles: React.FC<{
  rules: RulesConfig;
  setRules: React.Dispatch<React.SetStateAction<RulesConfig>>;
  borderColor: string;
}> = ({ rules, setRules, borderColor }) => (
  <div className="p-3.5 rounded-2xl bg-black/20 border" style={{ borderColor }}>
    <div className="text-[11px] font-bold uppercase tracking-wider opacity-70 mb-2">
      Ruleset (Official Default)
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
      <label className="flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={rules.allowWild4Challenge}
          onChange={(e) => setRules({ ...rules, allowWild4Challenge: e.target.checked })}
        />
        <span>Official +4 Challenge</span>
      </label>
      <label className="flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={rules.targetScore === 500}
          onChange={(e) => setRules({ ...rules, targetScore: e.target.checked ? 500 : 0 })}
        />
        <span>500-Point Match</span>
      </label>
      <label className="flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={rules.allowStacking}
          onChange={(e) => setRules({ ...rules, allowStacking: e.target.checked })}
        />
        <span>House: Stack +2 Cards</span>
      </label>
      <label className="flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={rules.sevenZeroRule}
          onChange={(e) => setRules({ ...rules, sevenZeroRule: e.target.checked })}
        />
        <span>House: 7-0 Hand Swap</span>
      </label>
    </div>
  </div>
);
