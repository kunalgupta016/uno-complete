class SoundEngine {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private musicOscs: OscillatorNode[] = [];
  public enabled = true;
  public musicEnabled = false;
  public voiceEnabled = true;
  public hapticsEnabled = true;
  public volume = 0.8;

  private getCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getSfxCtx(): AudioContext | null {
    if (!this.enabled) return null;
    return this.getCtx();
  }

  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(0.025 * this.volume, this.ctx.currentTime, 0.1);
    }
  }

  speak(text: string) {
    if (!this.enabled || !this.voiceEnabled) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.volume = Math.min(1, this.volume);
      utter.rate = 1.12;
      utter.pitch = 1.05;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore if speech synthesis is blocked
    }
  }

  startMusic() {
    this.musicEnabled = true;
    const ctx = this.getCtx();
    if (!ctx || this.musicOscs.length > 0) return;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.025 * this.volume, ctx.currentTime);
    gain.connect(ctx.destination);
    this.musicGain = gain;

    const freqs = [130.81, 196.0, 246.94, 293.66];
    this.musicOscs = freqs.map((f) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, ctx.currentTime);
      osc.connect(gain);
      osc.start();
      return osc;
    });
  }

  stopMusic() {
    this.musicEnabled = false;
    this.musicOscs.forEach((o) => {
      try {
        o.stop();
        o.disconnect();
      } catch {
        // ignore
      }
    });
    this.musicOscs = [];
    this.musicGain = null;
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

  private tone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainLevel = 0.14,
    delay = 0
  ) {
    const ctx = this.getSfxCtx();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, start);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), start + duration);
    }
    gain.gain.setValueAtTime(gainLevel * this.volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.01);
  }

  playCardSnap() {
    this.vibrate(14);
    this.tone(260, 95, 0.07, 'triangle', 0.18);
  }

  playCardDraw() {
    this.vibrate(8);
    this.tone(320, 540, 0.08, 'sine', 0.1);
  }

  playShuffle() {
    for (let i = 0; i < 4; i++) {
      this.tone(220 + i * 35, 160, 0.045, 'triangle', 0.08, i * 0.05);
    }
  }

  playSkip() {
    this.vibrate([15, 20, 15]);
    this.tone(520, 220, 0.14, 'square', 0.08);
  }

  playReverse() {
    this.vibrate(18);
    this.tone(330, 580, 0.1, 'sine', 0.12, 0);
    this.tone(580, 330, 0.1, 'sine', 0.12, 0.09);
  }

  playDrawTwo() {
    this.vibrate([20, 25, 20]);
    this.tone(280, 190, 0.1, 'sawtooth', 0.09, 0);
    this.tone(240, 150, 0.12, 'sawtooth', 0.09, 0.11);
  }

  playWild() {
    this.vibrate([15, 25, 15]);
    [392, 493.88, 587.33, 783.99].forEach((f, i) => {
      this.tone(f, f, 0.12, 'sine', 0.1, i * 0.045);
    });
  }

  playColorSelect(color: string) {
    this.tone(523.25, 659.25, 0.12, 'triangle', 0.12);
    this.speak(color.toUpperCase());
  }

  playAction() {
    this.vibrate([15, 25, 15]);
    this.tone(440, 440, 0.12, 'sine', 0.11, 0);
    this.tone(587.33, 587.33, 0.14, 'sine', 0.11, 0.06);
  }

  playTurnChime() {
    this.tone(660, 880, 0.1, 'sine', 0.08);
  }

  playUnoShout() {
    this.vibrate([30, 40, 40]);
    [523.25, 659.25, 783.99].forEach((f, i) => {
      this.tone(f, f, 0.2, 'triangle', 0.16, i * 0.055);
    });
    this.speak('UNO!');
  }

  playPenalty() {
    this.vibrate([45, 35, 45]);
    this.tone(180, 110, 0.24, 'sawtooth', 0.11);
  }

  playVictory() {
    this.vibrate([40, 40, 40, 40, 80]);
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f, f, 0.35, 'triangle', 0.15, i * 0.09);
    });
  }

  playDefeat() {
    this.vibrate([60, 40, 60]);
    [349.23, 311.13, 261.63].forEach((f, i) => {
      this.tone(f, f, 0.28, 'sine', 0.12, i * 0.14);
    });
  }
}

export const soundEngine = new SoundEngine();
