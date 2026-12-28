import { create } from 'zustand';
import { createRealtimeClient, RealtimeClient } from '../net/realtimeClient';
import {
  AIDifficulty,
  callUno,
  CardColor,
  catchUno,
  CharacterConfig,
  CharacterModelId,
  chooseStartingColor,
  chooseSwapTarget,
  createGameState,
  DEFAULT_CHARACTER,
  DEFAULT_OFFICIAL_RULES,
  drawTurnCard,
  GameState,
  passDrawnTurn,
  performAITurn,
  playCard,
  PlayerSetup,
  respondWild4Challenge,
  RulesConfig,
  SanitizedGameState,
  sanitizeGameState,
  startNewRound,
} from '@uno/shared';
import { CardBackId, CardStyleId, ThemeId } from '../themes/themes';
import { LoungeRoomId } from '../three/loungeEnvironmentBuilder';
import { AudioMode, soundEngine } from '../audio/soundEngine';
import { signalGameplayStart, signalGameplayStop, signalHappyTime } from '../ads/adManager';
import { PRESET_BOT_CHARACTERS } from '../three/characterBuilder';

export interface LobbySeat {
  id: string;
  name: string;
  avatar: string;
  character?: CharacterConfig;
  isAI: boolean;
  aiDifficulty?: AIDifficulty;
  connected: boolean;
  ready?: boolean;
}

export interface OnlineLobby {
  code: string;
  hostId: string;
  isPublic?: boolean;
  rules: RulesConfig;
  started: boolean;
  seats: LobbySeat[];
}

export interface EmoteBubble {
  id: number;
  playerId: string;
  emote: string;
}

export interface ChatMessage {
  id: string;
  playerId: string;
  playerName: string;
  text: string;
  isQuick: boolean;
  timestamp: number;
}

export interface PlayerStats {
  wins: number;
  losses: number;
  gamesPlayed: number;
  unosCalled: number;
}

function loadCharacter(): CharacterConfig {
  try {
    const raw = localStorage.getItem('uno_character_v1');
    if (raw) return { ...DEFAULT_CHARACTER, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return DEFAULT_CHARACTER;
}

function loadStats(): PlayerStats {
  try {
    const raw = localStorage.getItem('uno_stats_v1');
    if (raw) return { wins: 0, losses: 0, gamesPlayed: 0, unosCalled: 0, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return { wins: 0, losses: 0, gamesPlayed: 0, unosCalled: 0 };
}

function getOrCreatePlayerId(): string {
  const key = 'uno_player_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = `p_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(key, id);
  }
  return id;
}

interface GameStore {
  // User profile & customization
  playerId: string;
  playerName: string;
  playerAvatar: string;
  character: CharacterConfig;
  stats: PlayerStats;
  coins: number;
  unlockedItems: string[];
  themeId: ThemeId;
  loungeId: LoungeRoomId;
  cardBackId: CardBackId;
  cardStyleId: CardStyleId;
  soundEnabled: boolean;
  musicEnabled: boolean;
  voiceEnabled: boolean;
  volume: number;
  sfxVolume: number;
  musicVolume: number;
  audioMode: AudioMode;
  hapticsEnabled: boolean;
  aiSpeed: 'relaxed' | 'normal' | 'fast';
  showHints: boolean;

  setProfile: (name: string, avatar: string) => void;
  setCharacter: (c: CharacterConfig) => void;
  recordGameResult: (won: boolean) => void;
  addCoins: (amount: number) => void;
  unlockItem: (key: string, cost: number) => boolean;
  setTheme: (id: ThemeId) => void;
  setLounge: (id: LoungeRoomId) => void;
  setCardBack: (id: CardBackId) => void;
  setCardStyle: (id: CardStyleId) => void;
  toggleSound: () => void;
  toggleMusic: () => void;
  toggleVoice: () => void;
  setVolume: (v: number) => void;
  setSfxVolume: (v: number) => void;
  setMusicVolume: (v: number) => void;
  setAudioMode: (mode: AudioMode) => void;
  toggleHaptics: () => void;
  setAiSpeed: (speed: 'relaxed' | 'normal' | 'fast') => void;
  toggleHints: () => void;

  // Screen routing
  screen: 'home' | 'online-lobby' | 'game';
  setScreen: (s: 'home' | 'online-lobby' | 'game') => void;

  // Local Game State (Solo & Pass-and-Play)
  localGame: GameState | null;
  passAndPlayReady: boolean;
  setPassAndPlayReady: (ready: boolean) => void;

  startSoloGame: (
    botCount: number,
    difficulty: AIDifficulty,
    rules: RulesConfig
  ) => void;
  startPassAndPlay: (
    players: { name: string; avatar: string }[],
    rules: RulesConfig
  ) => void;
  exitGame: () => void;

  // Online Multiplayer State
  socket: RealtimeClient | null;
  onlineConnected: boolean;
  onlineLobby: OnlineLobby | null;
  onlineState: SanitizedGameState | null;
  onlineError: string | null;
  emotes: EmoteBubble[];
  chatMessages: ChatMessage[];
  activeBubbles: Record<string, ChatMessage>;

  connectSocket: () => RealtimeClient;
  createOnlineRoom: (isPublic?: boolean) => Promise<string | null>;
  findPublicMatch: () => Promise<string | null>;
  joinOnlineRoom: (code: string) => Promise<string | null>;
  toggleReady: () => void;
  rematchOnline: () => void;
  addOnlineBot: (difficulty: AIDifficulty) => void;
  removeOnlineSeat: (targetId: string) => void;
  updateOnlineRules: (rules: Partial<RulesConfig>) => void;
  startOnlineGame: () => void;
  leaveOnlineRoom: () => void;
  sendEmote: (emote: string) => void;
  sendChat: (text: string, isQuick?: boolean) => void;

  // Unified Game Actions (works for Solo, Pass & Play, and Online)
  getActiveViewState: () => SanitizedGameState | null;
  actionPlayCard: (cardId: string, chosenColor?: CardColor) => void;
  actionDrawCard: () => void;
  actionPassDrawn: () => void;
  actionChooseStartingColor: (color: CardColor) => void;
  actionChooseSwapTarget: (targetId: string) => void;
  actionRespondWild4: (challenge: boolean) => void;
  actionCallUno: () => void;
  actionCatchUno: (targetId: string) => void;
  actionNextRound: () => void;
}

let aiTimeout: ReturnType<typeof setTimeout> | null = null;

function clearLocalAI() {
  if (aiTimeout) {
    clearTimeout(aiTimeout);
    aiTimeout = null;
  }
}

function playCardSfx(prev: GameState | SanitizedGameState, next: GameState | SanitizedGameState, localPlayerId: string) {
  const top = next.discardPile[next.discardPile.length - 1];
  if (next.discardPile.length > prev.discardPile.length && top) {
    if (top.value === 'skip') soundEngine.playSkip();
    else if (top.value === 'reverse') soundEngine.playReverse();
    else if (top.value === 'draw2') soundEngine.playDrawTwo();
    else if (top.value === 'wild' || top.value === 'wild4') {
      soundEngine.playWild();
      soundEngine.playColorSelect(next.activeColor);
    } else {
      soundEngine.playCardSnap();
    }
  } else {
    soundEngine.playCardDraw();
  }

  if (next.phase === 'round_over' || next.phase === 'match_over') {
    if (next.roundWinnerId === localPlayerId) soundEngine.playVictory();
    else soundEngine.playDefeat();
  } else if (
    next.players[next.currentPlayerIndex]?.id === localPlayerId &&
    prev.players[prev.currentPlayerIndex]?.id !== localPlayerId
  ) {
    soundEngine.playTurnChime();
  }
}

export const useGameStore = create<GameStore>((set, get) => {
  const scheduleLocalAI = () => {
    clearLocalAI();
    const game = get().localGame;
    if (!game || game.mode !== 'solo') return;
    if (game.phase === 'round_over' || game.phase === 'match_over') return;
    const cur = game.players[game.currentPlayerIndex];
    if (cur && cur.isAI) {
      const speed = get().aiSpeed;
      const delayMs = speed === 'relaxed' ? 1900 : speed === 'normal' ? 1250 : 700;
      aiTimeout = setTimeout(() => {
        const latest = get().localGame;
        if (!latest) return;
        const next = performAITurn(latest);
        playCardSfx(latest, next, get().playerId);
        if (next.phase === 'match_over' && latest.phase !== 'match_over') {
          get().recordGameResult(next.matchWinnerId === get().playerId);
        }
        set({ localGame: next });
        scheduleLocalAI();
      }, delayMs);
    }
  };

  return {
    playerId: getOrCreatePlayerId(),
    playerName: localStorage.getItem('uno_player_name') || 'Player 1',
    playerAvatar: localStorage.getItem('uno_player_avatar') || 'fox',
    character: loadCharacter(),
    stats: loadStats(),
    coins: (() => {
      const raw = localStorage.getItem('kunalcards_coins_v1');
      const n = raw !== null ? Number(raw) : 250;
      return Number.isFinite(n) && n >= 0 ? n : 250;
    })(),
    unlockedItems: (() => {
      const defaults = [
        'lounge:cozy-lounge',
        'theme:classic-velvet',
        'style:classic-oval',
        'back:classic-oval',
      ];
      try {
        const raw = localStorage.getItem('kunalcards_unlocked_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return Array.from(new Set([...defaults, ...parsed]));
        }
      } catch {
        // Ignore parse error
      }
      return defaults;
    })(),
    themeId: (localStorage.getItem('uno_theme') as ThemeId) || 'classic-velvet',
    loungeId: (localStorage.getItem('uno_lounge_id') as LoungeRoomId) || 'cozy-lounge',
    cardBackId: (localStorage.getItem('uno_card_back') as CardBackId) || 'classic-oval',
    cardStyleId: (localStorage.getItem('uno_card_style') as CardStyleId) || 'classic-oval',
    ...(() => {
      const defaults = {
        audioMode: 'cozy' as AudioMode,
        soundEnabled: localStorage.getItem('uno_sound') !== 'false',
        musicEnabled: true,
        voiceEnabled: localStorage.getItem('uno_voice') !== 'false',
        sfxVolume: Number(localStorage.getItem('uno_volume') ?? 0.8),
        musicVolume: 0.55,
      };
      try {
        const raw = localStorage.getItem('kunalcards_audio_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          Object.assign(defaults, parsed);
        }
      } catch {
        // Ignore parse error
      }
      soundEngine.enabled = defaults.soundEnabled;
      soundEngine.musicEnabled = defaults.musicEnabled;
      soundEngine.voiceEnabled = defaults.voiceEnabled;
      soundEngine.sfxVolume = defaults.sfxVolume;
      soundEngine.musicVolume = defaults.musicVolume;
      soundEngine.audioMode = defaults.audioMode;
      return {
        ...defaults,
        volume: defaults.sfxVolume,
      };
    })(),
    hapticsEnabled: localStorage.getItem('uno_haptics') !== 'false',
    aiSpeed: (localStorage.getItem('uno_ai_speed') as 'relaxed' | 'normal' | 'fast') || 'normal',
    showHints: localStorage.getItem('uno_show_hints') !== 'false',

    setProfile: (name, avatar) => {
      localStorage.setItem('uno_player_name', name);
      localStorage.setItem('uno_player_avatar', avatar);
      set({ playerName: name, playerAvatar: avatar });
    },
    setCharacter: (character) => {
      localStorage.setItem('uno_character_v1', JSON.stringify(character));
      set({ character });
    },
    recordGameResult: (won) => {
      const prev = get().stats;
      const next: PlayerStats = {
        ...prev,
        wins: prev.wins + (won ? 1 : 0),
        losses: prev.losses + (won ? 0 : 1),
        gamesPlayed: prev.gamesPlayed + 1,
      };
      localStorage.setItem('uno_stats_v1', JSON.stringify(next));
      const reward = won ? 50 : 15;
      const nextCoins = get().coins + reward;
      localStorage.setItem('kunalcards_coins_v1', String(nextCoins));
      set({ stats: next, coins: nextCoins });
      signalGameplayStop();
      if (won) signalHappyTime();
    },
    addCoins: (amount) => {
      const nextCoins = Math.max(0, get().coins + amount);
      localStorage.setItem('kunalcards_coins_v1', String(nextCoins));
      set({ coins: nextCoins });
    },
    unlockItem: (key, cost) => {
      const { coins, unlockedItems } = get();
      if (unlockedItems.includes(key)) return true;
      if (coins < cost) return false;
      const nextCoins = coins - cost;
      const nextUnlocked = [...unlockedItems, key];
      localStorage.setItem('kunalcards_coins_v1', String(nextCoins));
      localStorage.setItem('kunalcards_unlocked_v1', JSON.stringify(nextUnlocked));
      set({ coins: nextCoins, unlockedItems: nextUnlocked });
      return true;
    },
    setTheme: (themeId) => {
      localStorage.setItem('uno_theme', themeId);
      set({ themeId });
    },
    setLounge: (loungeId) => {
      localStorage.setItem('uno_lounge_id', loungeId);
      set({ loungeId });
    },
    setCardBack: (cardBackId) => {
      localStorage.setItem('uno_card_back', cardBackId);
      set({ cardBackId });
    },
    setCardStyle: (cardStyleId) => {
      localStorage.setItem('uno_card_style', cardStyleId);
      set({ cardStyleId });
    },
    toggleSound: () => {
      const next = !get().soundEnabled;
      soundEngine.setSfxEnabled(next);
      const st = get();
      localStorage.setItem(
        'kunalcards_audio_v1',
        JSON.stringify({
          audioMode: st.audioMode,
          soundEnabled: next,
          musicEnabled: st.musicEnabled,
          voiceEnabled: st.voiceEnabled,
          sfxVolume: st.sfxVolume,
          musicVolume: st.musicVolume,
        })
      );
      set({ soundEnabled: next });
    },
    toggleMusic: () => {
      const next = !get().musicEnabled;
      soundEngine.setMusicEnabled(next);
      const st = get();
      localStorage.setItem(
        'kunalcards_audio_v1',
        JSON.stringify({
          audioMode: st.audioMode,
          soundEnabled: st.soundEnabled,
          musicEnabled: next,
          voiceEnabled: st.voiceEnabled,
          sfxVolume: st.sfxVolume,
          musicVolume: st.musicVolume,
        })
      );
      set({ musicEnabled: next });
    },
    toggleVoice: () => {
      const next = !get().voiceEnabled;
      soundEngine.voiceEnabled = next;
      const st = get();
      localStorage.setItem(
        'kunalcards_audio_v1',
        JSON.stringify({
          audioMode: st.audioMode,
          soundEnabled: st.soundEnabled,
          musicEnabled: st.musicEnabled,
          voiceEnabled: next,
          sfxVolume: st.sfxVolume,
          musicVolume: st.musicVolume,
        })
      );
      set({ voiceEnabled: next });
    },
    setVolume: (volume) => {
      get().setSfxVolume(volume);
    },
    setSfxVolume: (sfxVolume) => {
      const clamped = Math.max(0, Math.min(1, sfxVolume));
      soundEngine.setSfxVolume(clamped);
      const st = get();
      localStorage.setItem(
        'kunalcards_audio_v1',
        JSON.stringify({
          audioMode: st.audioMode,
          soundEnabled: st.soundEnabled,
          musicEnabled: st.musicEnabled,
          voiceEnabled: st.voiceEnabled,
          sfxVolume: clamped,
          musicVolume: st.musicVolume,
        })
      );
      set({ sfxVolume: clamped, volume: clamped });
    },
    setMusicVolume: (musicVolume) => {
      const clamped = Math.max(0, Math.min(1, musicVolume));
      soundEngine.setMusicVolume(clamped);
      const st = get();
      localStorage.setItem(
        'kunalcards_audio_v1',
        JSON.stringify({
          audioMode: st.audioMode,
          soundEnabled: st.soundEnabled,
          musicEnabled: st.musicEnabled,
          voiceEnabled: st.voiceEnabled,
          sfxVolume: st.sfxVolume,
          musicVolume: clamped,
        })
      );
      set({ musicVolume: clamped });
    },
    setAudioMode: (audioMode) => {
      const presets: Record<
        AudioMode,
        { soundEnabled: boolean; musicEnabled: boolean; voiceEnabled: boolean; sfxVolume: number; musicVolume: number }
      > = {
        cozy: { soundEnabled: true, musicEnabled: true, voiceEnabled: true, sfxVolume: 0.8, musicVolume: 0.55 },
        competitive: { soundEnabled: true, musicEnabled: true, voiceEnabled: true, sfxVolume: 1.0, musicVolume: 0.22 },
        silent: { soundEnabled: false, musicEnabled: false, voiceEnabled: false, sfxVolume: 0, musicVolume: 0 },
      };
      const p = presets[audioMode];
      soundEngine.audioMode = audioMode;
      soundEngine.setSfxEnabled(p.soundEnabled);
      soundEngine.setMusicEnabled(p.musicEnabled);
      soundEngine.voiceEnabled = p.voiceEnabled;
      soundEngine.setSfxVolume(p.sfxVolume);
      soundEngine.setMusicVolume(p.musicVolume);
      localStorage.setItem(
        'kunalcards_audio_v1',
        JSON.stringify({ audioMode, ...p })
      );
      set({ audioMode, ...p, volume: p.sfxVolume });
    },
    toggleHaptics: () => {
      const next = !get().hapticsEnabled;
      soundEngine.hapticsEnabled = next;
      localStorage.setItem('uno_haptics', String(next));
      set({ hapticsEnabled: next });
    },
    setAiSpeed: (aiSpeed) => {
      localStorage.setItem('uno_ai_speed', aiSpeed);
      set({ aiSpeed });
    },
    toggleHints: () => {
      const next = !get().showHints;
      localStorage.setItem('uno_show_hints', String(next));
      set({ showHints: next });
    },

    screen: 'home',
    setScreen: (screen) => set({ screen }),

    localGame: null,
    passAndPlayReady: false,
    setPassAndPlayReady: (passAndPlayReady) => set({ passAndPlayReady }),

    startSoloGame: (botCount, difficulty, rules) => {
      signalGameplayStart();
      soundEngine.playShuffle();
      clearLocalAI();
      const { playerId, playerName, playerAvatar, character } = get();
      const botAvatars = ['owl', 'cat', 'dragon', 'panda', 'robot'];
      const modelNames: Record<string, string> = {
        maya: 'Maya',
        alex: 'Alex',
        leo: 'Leo',
        zoe: 'Noah',
      };
      const allModels: CharacterModelId[] = ['maya', 'alex', 'leo', 'zoe'];
      const myModel = (allModels.includes(character.modelId as CharacterModelId) ? character.modelId : 'maya') as CharacterModelId;
      const opponentModels = allModels.filter((m) => m !== myModel);
      const setups: PlayerSetup[] = [
        { id: playerId, name: playerName, avatar: playerAvatar, character: { ...character, modelId: myModel }, isAI: false },
      ];
      for (let i = 0; i < botCount; i++) {
        const botModel = opponentModels[i % opponentModels.length];
        const baseBotChar = PRESET_BOT_CHARACTERS[i % PRESET_BOT_CHARACTERS.length];
        setups.push({
          id: `ai_${i + 1}`,
          name: i < opponentModels.length ? modelNames[botModel] : `${modelNames[botModel]} ${i}`,
          avatar: botAvatars[i % botAvatars.length],
          character: { ...baseBotChar, modelId: botModel },
          isAI: true,
          aiDifficulty: difficulty,
        });
      }
      const game = createGameState(`solo_${Date.now()}`, 'solo', setups, rules);
      set({
        localGame: game,
        onlineLobby: null,
        onlineState: null,
        chatMessages: [],
        activeBubbles: {},
        screen: 'game',
      });
      soundEngine.playAction();
      scheduleLocalAI();
    },

    startPassAndPlay: (players, rules) => {
      signalGameplayStart();
      soundEngine.playShuffle();
      clearLocalAI();
      const setups: PlayerSetup[] = players.map((p, idx) => ({
        id: `local_p_${idx + 1}`,
        name: p.name.trim() || `Player ${idx + 1}`,
        avatar: p.avatar,
        isAI: false,
      }));
      const game = createGameState(`local_${Date.now()}`, 'pass-and-play', setups, rules);
      set({
        localGame: game,
        onlineLobby: null,
        onlineState: null,
        passAndPlayReady: false,
        screen: 'game',
      });
      soundEngine.playAction();
    },

    exitGame: () => {
      clearLocalAI();
      const s = get().socket;
      if (s && get().onlineLobby) {
        s.disconnect();
      }
      set({
        localGame: null,
        onlineLobby: null,
        onlineState: null,
        socket: null,
        onlineConnected: false,
        screen: 'home',
      });
    },

    socket: null,
    onlineConnected: false,
    onlineLobby: null,
    onlineState: null,
    onlineError: null,
    emotes: [],
    chatMessages: [],
    activeBubbles: {},

    connectSocket: () => {
      const existing = get().socket;
      if (existing && existing.connected) return existing;
      if (existing) existing.disconnect();

      const serverUrl = import.meta.env.VITE_SERVER_URL || window.location.origin;
      const socket = createRealtimeClient(serverUrl);

      socket.on('connect', () => {
        set({ onlineConnected: true, onlineError: null });
        const { onlineLobby, playerId, playerName, playerAvatar, character } = get();
        if (onlineLobby) {
          socket.emit(
            'join_room',
            {
              code: onlineLobby.code,
              playerId,
              name: playerName,
              avatar: playerAvatar,
              character,
            },
            (res: {
              ok?: boolean;
              lobby?: OnlineLobby;
              gameState?: SanitizedGameState;
              error?: string;
            }) => {
              if (res?.ok && res.lobby) {
                set({
                  onlineLobby: res.lobby,
                  onlineState: res.gameState ?? get().onlineState,
                  onlineError: null,
                });
              }
            }
          );
        }
      });

      socket.on('disconnect', () => {
        set({ onlineConnected: false });
      });

      socket.on('lobby_update', (lobby: OnlineLobby) => {
        set({ onlineLobby: lobby });
      });

      socket.on('game_state', (state: SanitizedGameState) => {
        const prev = get().onlineState;
        if (prev) {
          playCardSfx(prev, state, get().playerId);
        }
        if (state.phase === 'match_over' && prev?.phase !== 'match_over') {
          get().recordGameResult(state.matchWinnerId === get().playerId);
        }
        set({ onlineState: state, screen: 'game' });
      });

      socket.on('emote_event', (evt: EmoteBubble) => {
        soundEngine.playReaction(evt.emote);
        set((st) => ({ emotes: [...st.emotes.slice(-6), evt] }));
        setTimeout(() => {
          set((st) => ({ emotes: st.emotes.filter((e) => e.id !== evt.id) }));
        }, 2800);
      });

      socket.on('chat_message', (msg: ChatMessage) => {
        if (msg.playerId !== get().playerId) {
          soundEngine.playNotification();
        }
        set((st) => ({
          chatMessages: [...st.chatMessages.slice(-49), msg],
          activeBubbles: { ...st.activeBubbles, [msg.playerId]: msg },
        }));
        setTimeout(() => {
          set((st) => {
            if (st.activeBubbles[msg.playerId]?.id !== msg.id) return st;
            const copy = { ...st.activeBubbles };
            delete copy[msg.playerId];
            return { activeBubbles: copy };
          });
        }, 3800);
      });

      set({ socket });
      return socket;
    },

    createOnlineRoom: (isPublic = false) =>
      new Promise((resolve) => {
        const socket = get().connectSocket();
        const { playerId, playerName, playerAvatar, character } = get();
        socket.emit(
          'create_room',
          { playerId, name: playerName, avatar: playerAvatar, character, isPublic },
          (res: { ok?: boolean; lobby?: OnlineLobby; error?: string }) => {
            if (res?.error || !res?.lobby) {
              set({ onlineError: res?.error || 'Failed to create room' });
              resolve(null);
              return;
            }
            set({ onlineLobby: res.lobby, screen: 'online-lobby', onlineError: null });
            resolve(res.lobby.code);
          }
        );
      }),

    findPublicMatch: () =>
      new Promise((resolve) => {
        const socket = get().connectSocket();
        const { playerId, playerName, playerAvatar, character } = get();
        socket.emit(
          'find_public_match',
          { playerId, name: playerName, avatar: playerAvatar, character },
          (res: { ok?: boolean; lobby?: OnlineLobby; error?: string }) => {
            if (res?.error || !res?.lobby) {
              set({ onlineError: res?.error || 'Matchmaking failed' });
              resolve(null);
              return;
            }
            set({ onlineLobby: res.lobby, screen: 'online-lobby', onlineError: null });
            resolve(res.lobby.code);
          }
        );
      }),

    joinOnlineRoom: (code) =>
      new Promise((resolve) => {
        const socket = get().connectSocket();
        const { playerId, playerName, playerAvatar, character } = get();
        socket.emit(
          'join_room',
          { code, playerId, name: playerName, avatar: playerAvatar, character },
          (res: {
            ok?: boolean;
            lobby?: OnlineLobby;
            gameState?: SanitizedGameState | null;
            error?: string;
          }) => {
            if (res?.error || !res?.lobby) {
              const msg = res?.error || 'Could not join room';
              set({ onlineError: msg });
              resolve(msg);
              return;
            }
            set({
              onlineLobby: res.lobby,
              onlineState: res.gameState ?? null,
              screen: res.gameState ? 'game' : 'online-lobby',
              onlineError: null,
            });
            resolve(null);
          }
        );
      }),

    toggleReady: () => {
      const { socket, onlineLobby, playerId } = get();
      if (socket && onlineLobby) {
        socket.emit('toggle_ready', { code: onlineLobby.code, playerId });
      }
    },

    rematchOnline: () => {
      const { socket, onlineLobby, playerId } = get();
      if (socket && onlineLobby) {
        socket.emit('rematch', { code: onlineLobby.code, playerId });
      }
    },

    addOnlineBot: (difficulty) => {
      const { socket, onlineLobby, playerId } = get();
      if (socket && onlineLobby) {
        socket.emit('add_bot', { code: onlineLobby.code, playerId, difficulty });
      }
    },

    removeOnlineSeat: (targetId) => {
      const { socket, onlineLobby, playerId } = get();
      if (socket && onlineLobby) {
        socket.emit('remove_seat', { code: onlineLobby.code, playerId, targetId });
      }
    },

    updateOnlineRules: (rules) => {
      const { socket, onlineLobby, playerId } = get();
      if (socket && onlineLobby) {
        socket.emit('update_rules', { code: onlineLobby.code, playerId, rules });
      }
    },

    startOnlineGame: () => {
      const { socket, onlineLobby, playerId } = get();
      if (socket && onlineLobby) {
        socket.emit('start_game', { code: onlineLobby.code, playerId }, (res: { error?: string }) => {
          if (res?.error) set({ onlineError: res.error });
        });
      }
    },

    leaveOnlineRoom: () => {
      const { socket, onlineLobby, playerId } = get();
      if (socket && onlineLobby) {
        socket.emit('leave_room', { code: onlineLobby.code, playerId });
      }
      get().exitGame();
    },

    sendEmote: (emote) => {
      const { socket, onlineLobby, playerId } = get();
      if (socket && onlineLobby) {
        socket.emit('send_emote', { code: onlineLobby.code, playerId, emote });
      }
    },

    sendChat: (text, isQuick = false) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const { socket, onlineLobby, playerId, playerName, localGame } = get();
      if (onlineLobby && socket) {
        socket.emit('send_chat', {
          code: onlineLobby.code,
          playerId,
          playerName,
          text: trimmed,
          isQuick,
        });
      } else if (localGame) {
        const msg: ChatMessage = {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          playerId,
          playerName,
          text: trimmed,
          isQuick,
          timestamp: Date.now(),
        };
        set((st) => ({
          chatMessages: [...st.chatMessages.slice(-49), msg],
          activeBubbles: { ...st.activeBubbles, [playerId]: msg },
        }));
        setTimeout(() => {
          set((st) => {
            if (st.activeBubbles[playerId]?.id !== msg.id) return st;
            const copy = { ...st.activeBubbles };
            delete copy[playerId];
            return { activeBubbles: copy };
          });
        }, 3600);
      }
    },

    getActiveViewState: () => {
      const { localGame, onlineState, playerId } = get();
      if (onlineState) return onlineState;
      if (!localGame) return null;
      if (localGame.mode === 'pass-and-play') {
        const current = localGame.players[localGame.currentPlayerIndex];
        return sanitizeGameState(localGame, current.id);
      }
      return sanitizeGameState(localGame, playerId);
    },

    actionPlayCard: (cardId, chosenColor) => {
      const { localGame, onlineState, socket, onlineLobby, playerId } = get();
      if (onlineState && socket && onlineLobby) {
        socket.emit('game_action', {
          code: onlineLobby.code,
          playerId,
          action: { type: 'play_card', cardId, chosenColor },
        });
        return;
      }
      if (!localGame) return;
      const actorId =
        localGame.mode === 'pass-and-play'
          ? localGame.players[localGame.currentPlayerIndex].id
          : playerId;
      const prevTurnIdx = localGame.currentPlayerIndex;
      const next = playCard(localGame, actorId, cardId, chosenColor);
      if (next !== localGame) {
        playCardSfx(localGame, next, playerId);
        if (next.phase === 'match_over' && localGame.phase !== 'match_over') {
          get().recordGameResult(next.matchWinnerId === playerId);
        }
        const turnChanged = next.currentPlayerIndex !== prevTurnIdx;
        set({
          localGame: next,
          passAndPlayReady:
            localGame.mode === 'pass-and-play' && turnChanged ? false : get().passAndPlayReady,
        });
        scheduleLocalAI();
      }
    },

    actionDrawCard: () => {
      const { localGame, onlineState, socket, onlineLobby, playerId } = get();
      if (onlineState && socket && onlineLobby) {
        socket.emit('game_action', {
          code: onlineLobby.code,
          playerId,
          action: { type: 'draw_card' },
        });
        return;
      }
      if (!localGame) return;
      const actorId =
        localGame.mode === 'pass-and-play'
          ? localGame.players[localGame.currentPlayerIndex].id
          : playerId;
      const prevTurnIdx = localGame.currentPlayerIndex;
      const next = drawTurnCard(localGame, actorId);
      if (next !== localGame) {
        soundEngine.playCardDraw();
        const turnChanged = next.currentPlayerIndex !== prevTurnIdx;
        set({
          localGame: next,
          passAndPlayReady:
            localGame.mode === 'pass-and-play' && turnChanged ? false : get().passAndPlayReady,
        });
        scheduleLocalAI();
      }
    },

    actionPassDrawn: () => {
      const { localGame, onlineState, socket, onlineLobby, playerId } = get();
      if (onlineState && socket && onlineLobby) {
        socket.emit('game_action', {
          code: onlineLobby.code,
          playerId,
          action: { type: 'pass_drawn' },
        });
        return;
      }
      if (!localGame) return;
      const actorId =
        localGame.mode === 'pass-and-play'
          ? localGame.players[localGame.currentPlayerIndex].id
          : playerId;
      const next = passDrawnTurn(localGame, actorId);
      set({
        localGame: next,
        passAndPlayReady: localGame.mode === 'pass-and-play' ? false : get().passAndPlayReady,
      });
      scheduleLocalAI();
    },

    actionChooseStartingColor: (color) => {
      const { localGame, onlineState, socket, onlineLobby, playerId } = get();
      if (onlineState && socket && onlineLobby) {
        socket.emit('game_action', {
          code: onlineLobby.code,
          playerId,
          action: { type: 'choose_starting_color', color },
        });
        return;
      }
      if (!localGame) return;
      const actorId =
        localGame.mode === 'pass-and-play'
          ? localGame.players[localGame.currentPlayerIndex].id
          : playerId;
      const next = chooseStartingColor(localGame, actorId, color);
      soundEngine.playAction();
      set({ localGame: next });
      scheduleLocalAI();
    },

    actionChooseSwapTarget: (targetId) => {
      const { localGame, onlineState, socket, onlineLobby, playerId } = get();
      if (onlineState && socket && onlineLobby) {
        socket.emit('game_action', {
          code: onlineLobby.code,
          playerId,
          action: { type: 'choose_swap_target', targetId },
        });
        return;
      }
      if (!localGame) return;
      const actorId =
        localGame.mode === 'pass-and-play'
          ? localGame.players[localGame.currentPlayerIndex].id
          : playerId;
      const next = chooseSwapTarget(localGame, actorId, targetId);
      soundEngine.playAction();
      set({
        localGame: next,
        passAndPlayReady: localGame.mode === 'pass-and-play' ? false : get().passAndPlayReady,
      });
      scheduleLocalAI();
    },

    actionRespondWild4: (challenge) => {
      const { localGame, onlineState, socket, onlineLobby, playerId } = get();
      if (onlineState && socket && onlineLobby) {
        socket.emit('game_action', {
          code: onlineLobby.code,
          playerId,
          action: { type: 'respond_wild4', challenge },
        });
        return;
      }
      if (!localGame) return;
      const actorId =
        localGame.mode === 'pass-and-play'
          ? localGame.players[localGame.currentPlayerIndex].id
          : playerId;
      const next = respondWild4Challenge(localGame, actorId, challenge);
      if (challenge) soundEngine.playAction();
      else soundEngine.playPenalty();
      set({
        localGame: next,
        passAndPlayReady: localGame.mode === 'pass-and-play' ? false : get().passAndPlayReady,
      });
      scheduleLocalAI();
    },

    actionCallUno: () => {
      const { localGame, onlineState, socket, onlineLobby, playerId } = get();
      soundEngine.playUnoShout();
      if (onlineState && socket && onlineLobby) {
        socket.emit('game_action', {
          code: onlineLobby.code,
          playerId,
          action: { type: 'call_uno' },
        });
        return;
      }
      if (!localGame) return;
      const actorId =
        localGame.mode === 'pass-and-play'
          ? localGame.players[localGame.currentPlayerIndex].id
          : playerId;
      set({ localGame: callUno(localGame, actorId) });
    },

    actionCatchUno: (targetId) => {
      const { localGame, onlineState, socket, onlineLobby, playerId } = get();
      soundEngine.playPenalty();
      if (onlineState && socket && onlineLobby) {
        socket.emit('game_action', {
          code: onlineLobby.code,
          playerId,
          action: { type: 'catch_uno', targetId },
        });
        return;
      }
      if (!localGame) return;
      const actorId =
        localGame.mode === 'pass-and-play'
          ? localGame.players[localGame.currentPlayerIndex].id
          : playerId;
      set({ localGame: catchUno(localGame, actorId, targetId) });
    },

    actionNextRound: () => {
      const { localGame, onlineState, socket, onlineLobby, playerId } = get();
      if (onlineState && socket && onlineLobby) {
        socket.emit('game_action', {
          code: onlineLobby.code,
          playerId,
          action: { type: 'next_round' },
        });
        return;
      }
      if (!localGame) return;
      const next =
        localGame.phase === 'match_over'
          ? createGameState(
              localGame.id,
              localGame.mode,
              localGame.players.map((p) => ({
                id: p.id,
                name: p.name,
                avatar: p.avatar,
                isAI: p.isAI,
                aiDifficulty: p.aiDifficulty,
              })),
              localGame.rules
            )
          : startNewRound(localGame);
      set({ localGame: next, passAndPlayReady: false });
      scheduleLocalAI();
    },
  };
});

export { DEFAULT_OFFICIAL_RULES };
