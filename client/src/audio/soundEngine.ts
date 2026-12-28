// Luxury Casino Soundtrack & Tactile Foley SFX Engine
// Plays real CC-BY 4.0 orchestral/noir casino MP3 tracks with smooth crossfading,
// lazy-loading, gameplay ducking, and de-duplicated Web Audio Foley SFX.

export type MusicScene = 'lobby' | 'gameplay' | 'final_round' | 'victory' | 'defeat';
export type AudioMode = 'cozy' | 'competitive' | 'silent';

interface TrackConfig {
  url: string;
  loop: boolean;
  duckInGameplay: boolean;
  baseScale: number;
}

const TRACK_CONFIGS: Partial<Record<MusicScene, TrackConfig>> = {
  // 1. Main Lobby: Smooth noir piano & upright bass lounge (Night on the Docks - Piano)
  lobby: {
    url: `${import.meta.env.BASE_URL}audio/lobby.mp3`,
    loop: true,
    duckInGameplay: false,
    baseScale: 0.42,
  },
  // 2. Gameplay: Monte Carlo / Bond-style double bass, muted trumpet & strings (Covert Affair)
  gameplay: {
    url: `${import.meta.env.BASE_URL}audio/gameplay.mp3`,
    loop: true,
    duckInGameplay: true,
    baseScale: 0.38,
  },
  // 3. Final Round: Cinematic suspenseful strings & noir tension (Dances and Dames)
  final_round: {
    url: `${import.meta.env.BASE_URL}audio/final_round.mp3`,
    loop: true,
    duckInGameplay: true,
    baseScale: 0.44,
  },
  // 4. Victory: Triumphant orchestral brass & strings celebration (Fanfare for Space)
  victory: {
    url: `${import.meta.env.BASE_URL}audio/victory.mp3`,
    loop: false,
    duckInGameplay: false,
    baseScale: 0.45,
  },
};

class SoundEngine {
  private ctx: AudioContext | null = null;
  private sfxMaster: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private audioElements = new Map<MusicScene, HTMLAudioElement>();
  private activeScene: MusicScene | null = null;
  private fadeRafId: number | null = null;
  private sceneVolumes = new Map<MusicScene, number>();
  private unlocked = false;
  private hidden = false;
  private lastSfxTimes = new Map<string, number>();

  public enabled = true;
  public musicEnabled = true;
  public voiceEnabled = true;
  public hapticsEnabled = true;
  public sfxVolume = 0.8;
  public musicVolume = 0.55;
  public audioMode: AudioMode = 'cozy';

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.sfxMaster = this.ctx.createGain();
      this.sfxMaster.gain.setValueAtTime(this.enabled ? this.sfxVolume : 0, this.ctx.currentTime);
      this.sfxMaster.connect(this.ctx.destination);

      const sampleRate = this.ctx.sampleRate;
      const len = Math.floor(sampleRate * 0.5);
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getOrCreateTrack(scene: MusicScene): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    const cfg = TRACK_CONFIGS[scene];
    if (!cfg) return null;

    let el = this.audioElements.get(scene);
    if (!el) {
      el = new Audio(cfg.url);
      el.loop = cfg.loop;
      el.preload = scene === 'lobby' ? 'auto' : 'none';
      el.volume = 0;
      el.crossOrigin = 'anonymous';
      this.audioElements.set(scene, el);
      this.sceneVolumes.set(scene, 0);
    }
    return el;
  }

  private getTargetTrackVolume(scene: MusicScene): number {
    if (!this.musicEnabled || this.hidden || this.activeScene !== scene) return 0;
    const cfg = TRACK_CONFIGS[scene];
    if (!cfg) return 0;
    const duck = cfg.duckInGameplay ? 0.68 : 1.0;
    return Math.max(0, Math.min(1, this.musicVolume * cfg.baseScale * duck));
  }

  private runCrossfadeLoop() {
    if (this.fadeRafId !== null) return;
    let last = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.08, (now - last) / 1000);
      last = now;
      let anyChanging = false;

      for (const [scene, el] of this.audioElements.entries()) {
        const target = this.getTargetTrackVolume(scene);
        const current = this.sceneVolumes.get(scene) ?? el.volume;
        const speed = target > current ? 0.85 : 1.15; // ~1s smooth crossfade
        const diff = target - current;

        if (Math.abs(diff) <= 0.004) {
          this.sceneVolumes.set(scene, target);
          el.volume = target;
          if (target === 0 && !el.paused) {
            el.pause();
          }
        } else {
          anyChanging = true;
          const next = Math.max(0, Math.min(1, current + Math.sign(diff) * Math.min(Math.abs(diff), dt * speed)));
          this.sceneVolumes.set(scene, next);
          el.volume = next;
          if (next > 0 && el.paused && this.unlocked && this.musicEnabled && !this.hidden) {
            el.play().catch(() => {});
          }
        }
      }

      if (anyChanging) {
        this.fadeRafId = requestAnimationFrame(step);
      } else {
        this.fadeRafId = null;
      }
    };

    this.fadeRafId = requestAnimationFrame(step);
  }

  unlockFromGesture() {
    this.unlocked = true;
    this.ensureContext();
    if (this.musicEnabled && this.activeScene) {
      const el = this.getOrCreateTrack(this.activeScene);
      if (el && el.paused && !this.hidden) {
        el.play().catch(() => {});
      }
      this.runCrossfadeLoop();
    }
  }

  setSfxEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (this.ctx && this.sfxMaster) {
      this.sfxMaster.gain.setTargetAtTime(enabled ? this.sfxVolume : 0, this.ctx.currentTime, 0.05);
    }
  }

  setMusicEnabled(enabled: boolean) {
    this.musicEnabled = enabled;
    if (enabled && this.activeScene && this.unlocked && !this.hidden) {
      const el = this.getOrCreateTrack(this.activeScene);
      if (el && el.paused) {
        el.play().catch(() => {});
      }
    }
    this.runCrossfadeLoop();
  }

  setSfxVolume(v: number) {
    this.sfxVolume = Math.max(0, Math.min(1, v));
    if (this.ctx && this.sfxMaster) {
      this.sfxMaster.gain.setTargetAtTime(
        this.enabled ? this.sfxVolume : 0,
        this.ctx.currentTime,
        0.06
      );
    }
  }

  setMusicVolume(v: number) {
    this.musicVolume = Math.max(0, Math.min(1, v));
    this.runCrossfadeLoop();
  }

  setVolume(v: number) {
    this.setSfxVolume(v);
    this.setMusicVolume(v * 0.7);
  }

  setPausedForVisibility(hidden: boolean) {
    this.hidden = hidden;
    if (!hidden && this.musicEnabled && this.unlocked && this.activeScene) {
      const el = this.getOrCreateTrack(this.activeScene);
      if (el && el.paused) el.play().catch(() => {});
    }
    this.runCrossfadeLoop();
  }

  setMusicScene(scene: MusicScene) {
    if (this.activeScene === scene) return;
    this.activeScene = scene;

    // Defeat uses a soft, warm piano cue rather than a heavy loop
    if (scene === 'defeat') {
      this.runCrossfadeLoop();
      this.playDefeat();
      return;
    }

    const el = this.getOrCreateTrack(scene);
    if (el && this.musicEnabled && this.unlocked && !this.hidden) {
      if (scene === 'victory') {
        el.currentTime = 0;
      }
      if (el.paused) {
        el.play().catch(() => {});
      }
    }
    this.runCrossfadeLoop();
  }

  startMusic() {
    this.setMusicEnabled(true);
  }

  stopMusic() {
    this.setMusicEnabled(false);
  }

  // ============================================================================
  // Sound Effects (De-duplicated per category to prevent overlap on rapid updates)
  // ============================================================================
  private canPlaySfx(key: string, cooldownMs = 75): boolean {
    if (!this.enabled) return false;
    const now = performance.now();
    const last = this.lastSfxTimes.get(key) ?? 0;
    if (now - last < cooldownMs) return false;
    this.lastSfxTimes.set(key, now);
    return true;
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainLevel = 0.14,
    delay = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxMaster || !this.enabled) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, start);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), start + duration);
    }
    gain.gain.setValueAtTime(gainLevel, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain);
    gain.connect(this.sfxMaster);
    osc.start(start);
    osc.stop(start + duration + 0.015);
  }

  private noiseSlide(duration: number, freq: number, level: number, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxMaster || !this.noiseBuffer || !this.enabled) return;
    const start = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, start);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxMaster);
    src.start(start);
    src.stop(start + duration + 0.01);
  }

  speak(text: string) {
    if (!this.enabled || !this.voiceEnabled) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.volume = Math.min(1, this.sfxVolume);
      utter.rate = 1.12;
      utter.pitch = 1.05;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore if speech synthesis is blocked
    }
  }

  vibrate(pattern: number | number[]) {
    if (this.hapticsEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore
      }
    }
  }

  playCardSnap() {
    if (!this.canPlaySfx('snap', 70)) return;
    this.vibrate(14);
    this.noiseSlide(0.05, 1800, 0.14);
    this.tone(290, 105, 0.07, 'triangle', 0.18);
  }

  playCardDraw() {
    if (!this.canPlaySfx('draw', 70)) return;
    this.vibrate(8);
    this.noiseSlide(0.08, 2600, 0.12);
    this.tone(360, 560, 0.08, 'sine', 0.09);
  }

  playShuffle() {
    if (!this.canPlaySfx('shuffle', 250)) return;
    for (let i = 0; i < 5; i++) {
      this.noiseSlide(0.04, 2100 + i * 220, 0.1, i * 0.045);
      this.tone(220 + i * 32, 160, 0.045, 'triangle', 0.06, i * 0.045);
    }
  }

  playSkip() {
    if (!this.canPlaySfx('skip', 120)) return;
    this.vibrate([15, 20, 15]);
    this.tone(520, 240, 0.14, 'triangle', 0.12);
  }

  playReverse() {
    if (!this.canPlaySfx('reverse', 120)) return;
    this.vibrate(18);
    this.tone(330, 580, 0.1, 'sine', 0.12, 0);
    this.tone(580, 330, 0.1, 'sine', 0.12, 0.09);
  }

  playDrawTwo() {
    if (!this.canPlaySfx('draw2', 120)) return;
    this.vibrate([20, 25, 20]);
    this.tone(280, 190, 0.1, 'triangle', 0.13, 0);
    this.tone(240, 150, 0.12, 'triangle', 0.13, 0.1);
  }

  playWild() {
    if (!this.canPlaySfx('wild', 150)) return;
    this.vibrate([15, 25, 15]);
    [392, 493.88, 587.33, 783.99].forEach((f, i) => {
      this.tone(f, f, 0.14, 'sine', 0.11, i * 0.045);
    });
  }

  playColorSelect(color: string) {
    if (!this.canPlaySfx('color', 140)) return;
    this.tone(523.25, 659.25, 0.12, 'triangle', 0.12);
    this.speak(color.toUpperCase());
  }

  playAction() {
    if (!this.canPlaySfx('action', 70)) return;
    this.vibrate([12, 20]);
    this.tone(440, 520, 0.09, 'sine', 0.09);
  }

  playTurnChime() {
    if (!this.canPlaySfx('turn', 200)) return;
    this.tone(659.25, 880, 0.12, 'sine', 0.09);
  }

  playUnoShout() {
    if (!this.canPlaySfx('uno', 300)) return;
    this.vibrate([30, 40, 40]);
    [523.25, 659.25, 783.99].forEach((f, i) => {
      this.tone(f, f, 0.22, 'triangle', 0.16, i * 0.055);
    });
    this.speak('Last Card!');
  }

  playPenalty() {
    if (!this.canPlaySfx('penalty', 200)) return;
    this.vibrate([45, 35, 45]);
    this.tone(210, 125, 0.22, 'triangle', 0.14);
  }

  playReaction(emote?: string) {
    if (!this.canPlaySfx('reaction', 150)) return;
    if (emote === '😂' || emote === '🎉') {
      this.tone(587.33, 783.99, 0.1, 'sine', 0.09);
    } else if (emote === '😭' || emote === '😡') {
      this.tone(329.63, 246.94, 0.12, 'sine', 0.08);
    } else {
      this.tone(493.88, 659.25, 0.09, 'sine', 0.08);
    }
  }

  playNotification() {
    if (!this.canPlaySfx('notify', 250)) return;
    this.tone(783.99, 987.77, 0.08, 'sine', 0.07);
  }

  playVictory() {
    if (!this.canPlaySfx('victory', 800)) return;
    this.vibrate([40, 40, 40, 40, 80]);
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f, f, 0.35, 'triangle', 0.15, i * 0.09);
    });
  }

  playDefeat() {
    if (!this.canPlaySfx('defeat', 800)) return;
    this.vibrate([60, 40, 60]);
    [349.23, 311.13, 261.63].forEach((f, i) => {
      this.tone(f, f, 0.32, 'sine', 0.12, i * 0.16);
    });
  }
}

export const soundEngine = new SoundEngine();
