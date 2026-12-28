import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Coins, Lock, MessageSquare, Music, PlayCircle, Volume2, Vibrate, X } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { showRewardedAd } from '../ads/adManager';
import { AVATARS, CARD_BACKS, CARD_STYLES, ThemeId, UNO_THEMES } from '../themes/themes';
import { LOUNGE_ROOMS } from '../three/loungeEnvironmentBuilder';
import { UnoCard } from './UnoCard';

interface CustomizeModalProps {
  onClose: () => void;
}

export const CustomizeModal: React.FC<CustomizeModalProps> = ({ onClose }) => {
  const {
    playerName,
    playerAvatar,
    coins,
    unlockedItems,
    themeId,
    loungeId,
    cardBackId,
    cardStyleId,
    soundEnabled,
    musicEnabled,
    voiceEnabled,
    sfxVolume,
    musicVolume,
    audioMode,
    hapticsEnabled,
    setProfile,
    addCoins,
    unlockItem,
    setTheme,
    setLounge,
    setCardBack,
    setCardStyle,
    toggleSound,
    toggleMusic,
    toggleVoice,
    setSfxVolume,
    setMusicVolume,
    setAudioMode,
    toggleHaptics,
  } = useGameStore();

  const [nameInput, setNameInput] = useState(playerName);
  const [adBusy, setAdBusy] = useState(false);
  const [shopNotice, setShopNotice] = useState<string | null>(null);
  const theme = UNO_THEMES[themeId];

  const handleWatchAd = async () => {
    if (adBusy) return;
    setAdBusy(true);
    setShopNotice(null);
    const res = await showRewardedAd();
    setAdBusy(false);
    if (res.rewarded) {
      addCoins(100);
      setShopNotice('+100 Coins added!');
    } else {
      setShopNotice('Ad skipped — no coins awarded.');
    }
  };

  const handleSelectOrUnlock = (
    key: string,
    cost: number,
    onSelect: () => void
  ) => {
    if (unlockedItems.includes(key) || cost === 0) {
      onSelect();
      setShopNotice(null);
      return;
    }
    if (unlockItem(key, cost)) {
      onSelect();
      setShopNotice(`Unlocked for ${cost} coins!`);
    } else {
      setShopNotice(`Need ${cost} coins (watch an ad for +100!).`);
    }
  };

  const handleSaveName = () => {
    setProfile(nameInput.trim() || 'Player 1', playerAvatar);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <motion.div
        initial={{ scale: 0.94, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="w-full max-w-lg max-h-[88dvh] overflow-y-auto rounded-3xl p-6 border shadow-2xl"
        style={{
          background: theme.surfacePanel,
          borderColor: theme.surfaceBorder,
          color: theme.textPrimary,
        }}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display font-bold text-xl">Tabletop, Shop &amp; Profile</h2>
          <button
            onClick={() => {
              handleSaveName();
              onClose();
            }}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Coins & Rewarded Ad Bar */}
        <div
          className="mb-5 p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'rgba(251,191,36,0.4)', backgroundColor: 'rgba(251,191,36,0.08)' }}
        >
          <div className="flex items-center gap-2">
            <Coins className="w-4 h-4 text-amber-300" />
            <div>
              <div className="text-xs font-extrabold text-amber-200">{coins} Coins</div>
              <div className="text-[10px] opacity-75">Win matches (+50) or watch an ad (+100)</div>
            </div>
          </div>
          <button
            onClick={handleWatchAd}
            disabled={adBusy}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-400 text-stone-950 font-extrabold text-xs shadow hover:scale-[1.03] transition cursor-pointer disabled:opacity-60"
          >
            <PlayCircle className="w-3.5 h-3.5" />
            <span>{adBusy ? 'Loading Ad…' : '+100 Coins'}</span>
          </button>
        </div>
        {shopNotice && (
          <div className="mb-4 px-3 py-2 rounded-xl bg-white/10 text-xs font-semibold text-amber-200 text-center">
            {shopNotice}
          </div>
        )}

        {/* Player Profile */}
        <div className="mb-6">
          <label className="block text-xs uppercase tracking-wider font-bold opacity-70 mb-2">
            Your Name & Avatar
          </label>
          <input
            type="text"
            maxLength={18}
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            onBlur={handleSaveName}
            className="w-full px-4 py-2.5 rounded-xl bg-black/20 border text-sm font-semibold mb-3 outline-none"
            style={{ borderColor: theme.surfaceBorder }}
            placeholder="Enter your name"
          />
          <div className="flex flex-wrap gap-2">
            {AVATARS.map((av) => (
              <button
                key={av.id}
                onClick={() => setProfile(nameInput.trim() || 'Player 1', av.id)}
                className={`w-10 h-10 rounded-xl text-xl flex items-center justify-center border transition cursor-pointer ${
                  playerAvatar === av.id ? 'scale-110 ring-2 ring-amber-400' : 'opacity-75 hover:opacity-100'
                }`}
                style={{
                  backgroundColor: 'rgba(255,255,255,0.08)',
                  borderColor: theme.surfaceBorder,
                }}
              >
                {av.emoji}
              </button>
            ))}
          </div>
        </div>

        {/* 5 Curated Themes */}
        <div className="mb-6">
          <label className="block text-xs uppercase tracking-wider font-bold opacity-70 mb-2">
            Curated Tabletop Themes
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(Object.keys(UNO_THEMES) as ThemeId[]).map((id) => {
              const t = UNO_THEMES[id];
              const selected = themeId === id;
              const unlocked = id === 'classic-velvet' || unlockedItems.includes(`theme:${id}`);
              const cost = 350;
              return (
                <button
                  key={id}
                  onClick={() => handleSelectOrUnlock(`theme:${id}`, cost, () => setTheme(id))}
                  className={`flex items-center justify-between p-3 rounded-2xl border text-left transition cursor-pointer ${
                    selected ? 'ring-2 ring-amber-400' : 'opacity-85 hover:opacity-100'
                  }`}
                  style={{ background: t.tableBg, borderColor: t.surfaceBorder, color: t.textPrimary }}
                >
                  <div>
                    <div className="font-display font-bold text-sm">{t.name}</div>
                    <div className="text-[11px] opacity-75">{t.tagline}</div>
                  </div>
                  {selected ? (
                    <Check className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : !unlocked ? (
                    <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/45 text-[10px] font-bold text-amber-300 shrink-0">
                      <Lock className="w-3 h-3" /> {cost}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3D Room Backgrounds */}
        <div className="mb-6">
          <label className="block text-xs uppercase tracking-wider font-bold opacity-70 mb-2">
            3D Room Background
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {LOUNGE_ROOMS.map((room) => {
              const selected = loungeId === room.id;
              const unlocked = room.id === 'cozy-lounge' || unlockedItems.includes(`lounge:${room.id}`);
              const cost = 500;
              return (
                <button
                  key={room.id}
                  onClick={() =>
                    handleSelectOrUnlock(`lounge:${room.id}`, cost, () => setLounge(room.id))
                  }
                  className={`flex items-center justify-between p-3 rounded-2xl border text-left transition cursor-pointer ${
                    selected ? 'ring-2 ring-amber-400' : 'opacity-85 hover:opacity-100'
                  }`}
                  style={{
                    background: room.previewGrad,
                    borderColor: theme.surfaceBorder,
                    color: '#ffffff',
                  }}
                >
                  <div>
                    <div className="font-display font-bold text-sm">{room.name}</div>
                    <div className="text-[11px] opacity-80">{room.tagline}</div>
                  </div>
                  {selected ? (
                    <Check className="w-4 h-4 text-amber-300 shrink-0" />
                  ) : !unlocked ? (
                    <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/50 text-[10px] font-bold text-amber-300 shrink-0">
                      <Lock className="w-3 h-3" /> {cost}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Card Front UI Styles */}
        <div className="mb-6">
          <label className="block text-xs uppercase tracking-wider font-bold opacity-70 mb-2">
            Card Front UI Style
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {CARD_STYLES.map((st) => {
              const selected = cardStyleId === st.id;
              const unlocked = st.id === 'classic-oval' || unlockedItems.includes(`style:${st.id}`);
              const cost = 400;
              return (
                <div
                  key={st.id}
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    handleSelectOrUnlock(`style:${st.id}`, cost, () => setCardStyle(st.id))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectOrUnlock(`style:${st.id}`, cost, () => setCardStyle(st.id));
                    }
                  }}
                  className={`p-2 rounded-2xl border flex flex-col items-center gap-1.5 cursor-pointer transition relative ${
                    selected ? 'ring-2 ring-amber-400 scale-[1.03]' : 'opacity-80 hover:opacity-100'
                  }`}
                  style={{ borderColor: theme.surfaceBorder, backgroundColor: 'rgba(255,255,255,0.06)' }}
                >
                  <div className="pointer-events-none">
                    <UnoCard
                      card={{ id: `preview_${st.id}`, color: 'red', value: '7' }}
                      size="xs"
                      themeId={themeId}
                      cardStyleId={st.id}
                    />
                  </div>
                  <span className="text-[11px] font-bold text-center leading-tight">{st.name}</span>
                  {!unlocked && (
                    <span className="px-2 py-0.5 rounded-full bg-black/55 border border-amber-400/30 text-[10px] font-bold text-amber-300 flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" /> {cost}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Card Backs */}
        <div className="mb-6">
          <label className="block text-xs uppercase tracking-wider font-bold opacity-70 mb-2">
            Card Back Design
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {CARD_BACKS.map((b) => {
              const selected = cardBackId === b.id;
              const unlocked = b.id === 'classic-oval' || unlockedItems.includes(`back:${b.id}`);
              const cost = 300;
              return (
                <button
                  key={b.id}
                  onClick={() => handleSelectOrUnlock(`back:${b.id}`, cost, () => setCardBack(b.id))}
                  className={`p-2.5 rounded-2xl border flex flex-col items-center gap-1.5 cursor-pointer relative ${
                    selected ? 'ring-2 ring-amber-400' : 'opacity-80 hover:opacity-100'
                  }`}
                  style={{ borderColor: theme.surfaceBorder, backgroundColor: 'rgba(255,255,255,0.06)' }}
                >
                  <div
                    className="w-10 h-14 rounded-lg border-2 border-white flex items-center justify-center shadow"
                    style={{ backgroundColor: b.primary }}
                  >
                    <div
                      className="w-7 h-4 rounded-full -rotate-12"
                      style={{ backgroundColor: b.secondary }}
                    />
                  </div>
                  <span className="text-[11px] font-semibold">{b.name}</span>
                  {!unlocked && (
                    <span className="px-2 py-0.5 rounded-full bg-black/55 border border-amber-400/30 text-[10px] font-bold text-amber-300 flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" /> {cost}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Audio Settings Panel */}
        <div className="space-y-3 pt-2 border-t border-white/10">
          <label className="block text-xs uppercase tracking-wider font-bold opacity-70">
            Audio Lounge Settings
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'cozy', label: 'Cozy', desc: 'Warm Jazz + SFX' },
                { id: 'competitive', label: 'Competitive', desc: 'Low Music + Crisp SFX' },
                { id: 'silent', label: 'Silent', desc: 'All Muted' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                onClick={() => setAudioMode(m.id)}
                className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                  audioMode === m.id ? 'ring-2 ring-amber-400 bg-white/10' : 'opacity-75 hover:opacity-100'
                }`}
                style={{ borderColor: theme.surfaceBorder }}
              >
                <div className="text-xs font-extrabold">{m.label}</div>
                <div className="text-[10px] opacity-70 leading-tight">{m.desc}</div>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={toggleSound}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border text-xs font-bold cursor-pointer"
              style={{ borderColor: theme.surfaceBorder, backgroundColor: 'rgba(255,255,255,0.08)' }}
            >
              <Volume2 className="w-4 h-4" />
              SFX: {soundEnabled ? 'ON' : 'OFF'}
            </button>
            <button
              onClick={toggleMusic}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border text-xs font-bold cursor-pointer"
              style={{ borderColor: theme.surfaceBorder, backgroundColor: 'rgba(255,255,255,0.08)' }}
            >
              <Music className="w-4 h-4" />
              Music: {musicEnabled ? 'ON' : 'OFF'}
            </button>
            <button
              onClick={toggleVoice}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border text-xs font-bold cursor-pointer"
              style={{ borderColor: theme.surfaceBorder, backgroundColor: 'rgba(255,255,255,0.08)' }}
            >
              <MessageSquare className="w-4 h-4" />
              Voice: {voiceEnabled ? 'ON' : 'OFF'}
            </button>
            <button
              onClick={toggleHaptics}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border text-xs font-bold cursor-pointer"
              style={{ borderColor: theme.surfaceBorder, backgroundColor: 'rgba(255,255,255,0.08)' }}
            >
              <Vibrate className="w-4 h-4" />
              Haptics: {hapticsEnabled ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="space-y-2 px-1">
            <div className="flex items-center gap-3">
              <span className="text-[11px] font-bold opacity-75 w-20">Music Vol</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={musicVolume}
                onChange={(e) => setMusicVolume(Number(e.target.value))}
                className="flex-1 accent-amber-400 cursor-pointer"
              />
              <span className="text-[11px] font-mono w-9 text-right">
                {Math.round(musicVolume * 100)}%
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[11px] font-bold opacity-75 w-20">SFX Vol</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={sfxVolume}
                onChange={(e) => setSfxVolume(Number(e.target.value))}
                className="flex-1 accent-amber-400 cursor-pointer"
              />
              <span className="text-[11px] font-mono w-9 text-right">
                {Math.round(sfxVolume * 100)}%
              </span>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
