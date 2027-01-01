export class AudioEngine {
  private ctx: AudioContext | null = null;
  private sfxEnabled = true;
  private musicEnabled = true;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicBpm = 124;
  private musicRoot = 60;
  private isMusicPlaying = false;

  setSettings(sfx: boolean, music: boolean): void {
    this.sfxEnabled = sfx;
    this.musicEnabled = music;
    if (!music) {
      this.stopMusic();
    } else if (this.isMusicPlaying) {
      this.startLoop();
    }
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend();
    }
    this.stopLoop();
  }

  resumeMusicIfEnabled(): void {
    if (this.musicEnabled && this.isMusicPlaying) {
      this.unlock();
      this.startLoop();
    }
  }

  startMusic(bpm: number, rootMidi: number): void {
    this.musicBpm = bpm;
    this.musicRoot = rootMidi;
    this.isMusicPlaying = true;
    if (this.musicEnabled) {
      this.startLoop();
    }
  }

  stopMusic(): void {
    this.isMusicPlaying = false;
    this.stopLoop();
  }

  private stopLoop(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private startLoop(): void {
    this.stopLoop();
    if (!this.ctx || typeof window === 'undefined') return;
    const stepMs = Math.round((60 / this.musicBpm / 2) * 1000);
    const scale = [0, 3, 5, 7, 10, 12, 10, 7];

    this.musicTimer = window.setInterval(() => {
      if (!this.musicEnabled || !this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const s = this.musicStep % 8;

      // Punchy soft kick on beats 0 and 4
      if (s === 0 || s === 4) {
        this.playKick(now);
      }
      // Crisp hi-hat offbeat
      if (s % 2 === 1) {
        this.playHat(now);
      }
      // Bouncy bass/synth arp
      const note = this.musicRoot + scale[s] - 12;
      const freq = 440 * Math.pow(2, (note - 69) / 12);
      this.tone(freq, 'triangle', 0.08, 0.032, now, freq * 0.99);

      this.musicStep++;
    }, stepMs);
  }

  private playKick(now: number): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
    g.gain.setValueAtTime(0.085, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  private playHat(now: number): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(3400, now);
    g.gain.setValueAtTime(0.008, now);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.035);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  private tone(
    freq: number,
    type: OscillatorType,
    duration: number,
    volume: number,
    startTime?: number,
    endFreq?: number
  ): void {
    if (!this.ctx) return;
    const t = startTime ?? this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration);
    }
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  coin(combo = 0): void {
    if (!this.sfxEnabled || !this.ctx) return;
    const pitch = Math.min(1.65, 1 + combo * 0.035);
    const now = this.ctx.currentTime;
    this.tone(880 * pitch, 'sine', 0.08, 0.09, now, 1280 * pitch);
    this.tone(1320 * pitch, 'triangle', 0.09, 0.05, now + 0.04);
  }

  parcel(): void {
    if (!this.sfxEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.tone(523.25, 'triangle', 0.1, 0.12, now);
    this.tone(659.25, 'triangle', 0.1, 0.12, now + 0.07);
    this.tone(783.99, 'triangle', 0.18, 0.14, now + 0.14);
  }

  swipe(): void {
    if (!this.sfxEnabled || !this.ctx) return;
    this.tone(240, 'sine', 0.07, 0.05, undefined, 420);
  }

  jump(): void {
    if (!this.sfxEnabled || !this.ctx) return;
    this.tone(220, 'triangle', 0.14, 0.08, undefined, 580);
  }

  roll(): void {
    if (!this.sfxEnabled || !this.ctx) return;
    this.tone(360, 'sine', 0.12, 0.07, undefined, 140);
  }

  footstep(side: 'l' | 'r'): void {
    if (!this.sfxEnabled || !this.ctx) return;
    this.tone(side === 'l' ? 115 : 128, 'triangle', 0.045, 0.026, undefined, 52);
  }

  land(impact = 1): void {
    if (!this.sfxEnabled || !this.ctx) return;
    this.tone(155, 'triangle', 0.095, Math.min(0.1, 0.065 * impact), undefined, 46);
  }

  powerup(): void {
    if (!this.sfxEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    [440, 554.37, 659.25, 880].forEach((f, i) => {
      this.tone(f, 'sawtooth', 0.12, 0.06, now + i * 0.055);
    });
  }

  stumble(): void {
    if (!this.sfxEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.tone(150, 'sawtooth', 0.16, 0.12, now, 65);
    // Cute cartoon dog bark
    this.tone(420, 'square', 0.08, 0.045, now + 0.14, 240);
  }

  smash(): void {
    if (!this.sfxEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.tone(190, 'sawtooth', 0.22, 0.14, now, 45);
    this.tone(620, 'triangle', 0.14, 0.08, now, 180);
  }

  crash(): void {
    if (!this.sfxEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.tone(160, 'sawtooth', 0.28, 0.16, now, 38);
    this.tone(110, 'square', 0.34, 0.1, now + 0.05, 32);
  }

  victory(): void {
    if (!this.sfxEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f, 'triangle', 0.24, 0.12, now + i * 0.11);
    });
  }

  click(): void {
    if (!this.sfxEnabled || !this.ctx) return;
    this.tone(640, 'sine', 0.045, 0.05, undefined, 780);
  }

  nearMiss(): void {
    if (!this.sfxEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.tone(587.33, 'sine', 0.08, 0.08, now, 880);
    this.tone(1174.66, 'triangle', 0.11, 0.06, now + 0.045, 1320);
  }

  dispose(): void {
    this.stopMusic();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
