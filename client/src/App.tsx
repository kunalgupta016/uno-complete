import React, { Suspense, useEffect, useState } from 'react';
import { useGameStore } from './store/useGameStore';
import { HomeLobby } from './pages/HomeLobby';
import { OnlineLobby } from './components/OnlineLobby';
import { GameTable } from './components/GameTable';
import { CustomizeModal } from './components/CustomizeModal';
import { RulesModal } from './components/RulesModal';
import { TutorialModal } from './components/TutorialModal';
import { preloadAllGameAssets } from './three/rpmCharacterLoader';
import { MusicScene, soundEngine } from './audio/soundEngine';

const CharacterStudio3D = React.lazy(() =>
  import('./components/CharacterStudio3D').then((m) => ({ default: m.CharacterStudio3D }))
);
const CharacterShowcasePreview = React.lazy(() =>
  import('./components/CharacterShowcasePreview').then((m) => ({ default: m.CharacterShowcasePreview }))
);
const LoungePreviewModal = React.lazy(() =>
  import('./components/LoungePreviewModal').then((m) => ({ default: m.LoungePreviewModal }))
);

export function App() {
  const { screen, joinOnlineRoom, localGame, onlineState, playerId } = useGameStore();
  const [showCustomize, setShowCustomize] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [showCharacterStudio, setShowCharacterStudio] = useState(false);
  const [showShowcase, setShowShowcase] = useState(false);
  const [showLoungePreview, setShowLoungePreview] = useState(false);
  const [assetsReady, setAssetsReady] = useState(false);
  const [loadProgress, setLoadProgress] = useState({ loaded: 0, total: 3 });

  // Preload all 3D character GLBs, animations & lounge background upfront on site load
  useEffect(() => {
    let done = false;
    const fallback = setTimeout(() => {
      if (!done) setAssetsReady(true);
    }, 10000);

    preloadAllGameAssets((loaded, total) => {
      setLoadProgress({ loaded, total });
    }).then(() => {
      done = true;
      clearTimeout(fallback);
      setAssetsReady(true);
    });

    return () => clearTimeout(fallback);
  }, []);

  // Unlock Web Audio cleanly on first user gesture & respect tab visibility
  useEffect(() => {
    const unlock = () => {
      soundEngine.unlockFromGesture();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });

    const onVisibility = () => {
      soundEngine.setPausedForVisibility(document.hidden);
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Adaptive music state machine (Lobby -> Gameplay -> Final Round -> Victory/Defeat)
  useEffect(() => {
    let target: MusicScene = 'lobby';
    if (screen === 'game') {
      const activeGame = onlineState ?? localGame;
      if (activeGame) {
        if (activeGame.phase === 'round_over' || activeGame.phase === 'match_over') {
          const viewerId = onlineState ? playerId : activeGame.players[0]?.id;
          target = activeGame.roundWinnerId === viewerId ? 'victory' : 'defeat';
        } else {
          const hasLowCards = activeGame.players.some((p) => {
            const count = 'cardCount' in p ? p.cardCount : p.hand.length;
            return count <= 2;
          });
          target =
            hasLowCards || activeGame.phase === 'wild4_challenge'
              ? 'final_round'
              : 'gameplay';
        }
      } else {
        target = 'gameplay';
      }
    }
    soundEngine.setMusicScene(target);
  }, [screen, localGame, onlineState, playerId]);

  // Support joining directly via ?room=XXXXXX invite link / QR scan
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomCode = params.get('room');
    if (roomCode) {
      joinOnlineRoom(roomCode);
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [joinOnlineRoom]);

  const pct = Math.round((loadProgress.loaded / Math.max(1, loadProgress.total)) * 100);

  if (!assetsReady) {
    return (
      <div className="min-h-dvh w-full bg-[#092e22] text-white flex flex-col items-center justify-center p-6 text-center">
        <div className="w-16 h-16 rounded-2xl bg-red-600 border-4 border-white flex items-center justify-center font-display font-black text-2xl shadow-2xl mb-5 -rotate-6">
          KC
        </div>
        <h1 className="font-display font-bold text-xl mb-1">Loading KunalCards Lounge &amp; Characters…</h1>
        <p className="text-xs text-emerald-200/80 mb-5">
          Downloading 3D avatars & animations once so gameplay runs lag-free ({loadProgress.loaded}/{loadProgress.total})
        </p>
        <div className="w-64 h-2.5 rounded-full bg-black/40 overflow-hidden border border-white/15 mb-4">
          <div
            className="h-full bg-amber-400 transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
        <button
          onClick={() => setAssetsReady(true)}
          className="text-xs underline opacity-65 hover:opacity-100 cursor-pointer"
        >
          Skip & Enter Lobby
        </button>
      </div>
    );
  }

  return (
    <>
      {screen === 'home' && (
        <HomeLobby
          onOpenCustomize={() => setShowCustomize(true)}
          onOpenRules={() => setShowRules(true)}
          onOpenTutorial={() => setShowTutorial(true)}
          onOpenCharacterStudio={() => setShowCharacterStudio(true)}
          onOpenShowcase={() => setShowShowcase(true)}
          onOpenLoungePreview={() => setShowLoungePreview(true)}
        />
      )}
      {screen === 'online-lobby' && <OnlineLobby />}
      {screen === 'game' && (
        <GameTable
          onOpenCustomize={() => setShowCustomize(true)}
          onOpenRules={() => setShowRules(true)}
          onOpenTutorial={() => setShowTutorial(true)}
        />
      )}

      {showCustomize && <CustomizeModal onClose={() => setShowCustomize(false)} />}
      {showRules && <RulesModal onClose={() => setShowRules(false)} />}
      {showTutorial && <TutorialModal onClose={() => setShowTutorial(false)} />}
      {showCharacterStudio && (
        <Suspense fallback={null}>
          <CharacterStudio3D onClose={() => setShowCharacterStudio(false)} />
        </Suspense>
      )}
      {showShowcase && (
        <Suspense fallback={null}>
          <CharacterShowcasePreview onClose={() => setShowShowcase(false)} />
        </Suspense>
      )}
      {showLoungePreview && (
        <Suspense fallback={null}>
          <LoungePreviewModal onClose={() => setShowLoungePreview(false)} />
        </Suspense>
      )}
    </>
  );
}

export default App;
