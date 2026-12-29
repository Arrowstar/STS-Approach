/**
 * Procedural Web Audio synthesizer for authentic Space Shuttle cockpit audio.
 * Zero external files — generates filtered wind airflow, gear hydraulics, chute pop,
 * tire chirp, rollout rumble, and subtle altitude/callout tones.
 */
export class ShuttleAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseGain: GainNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private rumbleGain: GainNode | null = null;
  private rumbleFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private initialized = false;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.45;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Looping white noise buffer for wind / airflow / buffet
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }

      const windSource = ctx.createBufferSource();
      windSource.buffer = noiseBuffer;
      windSource.loop = true;

      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 500;
      windFilter.Q.value = 0.7;

      const windGain = ctx.createGain();
      windGain.gain.value = 0;

      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      windSource.start();

      this.noiseFilter = windFilter;
      this.noiseGain = windGain;

      // Low-frequency rumble for speedbrake buffet & rollout runway noise
      const rumbleSource = ctx.createBufferSource();
      rumbleSource.buffer = noiseBuffer;
      rumbleSource.loop = true;

      const rumbleFilter = ctx.createBiquadFilter();
      rumbleFilter.type = 'lowpass';
      rumbleFilter.frequency.value = 130;

      const rumbleGain = ctx.createGain();
      rumbleGain.gain.value = 0;

      rumbleSource.connect(rumbleFilter);
      rumbleFilter.connect(rumbleGain);
      rumbleGain.connect(master);
      rumbleSource.start();

      this.rumbleFilter = rumbleFilter;
      this.rumbleGain = rumbleGain;

      // High-mid filtered noise for windscreen rain patter & storm hiss
      const rainSource = ctx.createBufferSource();
      rainSource.buffer = noiseBuffer;
      rainSource.loop = true;

      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1850;
      rainFilter.Q.value = 0.55;

      const rainGain = ctx.createGain();
      rainGain.gain.value = 0;

      rainSource.connect(rainFilter);
      rainFilter.connect(rainGain);
      rainGain.connect(master);
      rainSource.start();

      this.rainFilter = rainFilter;
      this.rainGain = rainGain;

      this.initialized = true;
    } catch {
      // Ignore if browser blocks audio
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.45, this.ctx.currentTime, 0.05);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateFlightAudio(
    active: boolean,
    keas: number,
    speedbrake: number,
    onGround: boolean,
    braking: number,
    rainIntensity = 0
  ): void {
    if (!this.initialized || !this.ctx || !this.noiseGain || !this.noiseFilter || !this.rumbleGain || !this.rumbleFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!active || this.muted) {
      this.noiseGain.gain.setTargetAtTime(0, now, 0.12);
      this.rumbleGain.gain.setTargetAtTime(0, now, 0.12);
      this.rainGain?.gain.setTargetAtTime(0, now, 0.12);
      return;
    }

    const spdNorm = Math.max(0, Math.min(1, keas / 320));
    const windLevel = Math.min(0.24, 0.025 + spdNorm * spdNorm * 0.18 + speedbrake * spdNorm * 0.06);
    const windFreq = 260 + spdNorm * 950 + speedbrake * 280;

    this.noiseGain.gain.setTargetAtTime(windLevel, now, 0.08);
    this.noiseFilter.frequency.setTargetAtTime(windFreq, now, 0.08);

    const rumbleLevel = onGround
      ? Math.min(0.32, spdNorm * 0.24 + braking * spdNorm * 0.14)
      : Math.min(0.16, speedbrake * spdNorm * 0.15);
    const rumbleFreq = onGround ? 120 + spdNorm * 140 : 90 + speedbrake * 75;

    this.rumbleGain.gain.setTargetAtTime(rumbleLevel, now, 0.08);
    this.rumbleFilter.frequency.setTargetAtTime(rumbleFreq, now, 0.08);

    if (this.rainGain && this.rainFilter) {
      const rNorm = Math.max(0, Math.min(1, rainIntensity));
      const rainLevel = rNorm < 0.01 ? 0 : Math.min(0.22, Math.pow(rNorm, 0.9) * 0.16 + (onGround ? rNorm * spdNorm * 0.06 : 0));
      const rainFreq = 1350 + rNorm * 950 + spdNorm * 450;
      this.rainGain.gain.setTargetAtTime(rainLevel, now, 0.1);
      this.rainFilter.frequency.setTargetAtTime(rainFreq, now, 0.1);
    }
  }

  public playGearDeploy(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.35);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.45);
  }

  public playChuteDeploy(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.28);
    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  public playTouchdown(sinkRateFps: number, crashed: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const weight = Math.min(1, Math.max(0.25, sinkRateFps / 10));

    // Heavy tire thump
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(crashed ? 120 : 88, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + (crashed ? 0.5 : 0.22));
    gain.gain.setValueAtTime(crashed ? 0.6 : 0.32 * weight, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (crashed ? 0.55 : 0.26));
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (crashed ? 0.58 : 0.28));

    // Tire chirp
    if (!crashed) {
      const chirp = this.ctx.createOscillator();
      const cGain = this.ctx.createGain();
      chirp.type = 'sine';
      chirp.frequency.setValueAtTime(2150, now);
      chirp.frequency.exponentialRampToValueAtTime(1450, now + 0.14);
      cGain.gain.setValueAtTime(0.11 * weight, now);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      chirp.connect(cGain);
      cGain.connect(this.masterGain);
      chirp.start(now);
      chirp.stop(now + 0.2);
    }
  }

  public playCueTone(freq = 880, duration = 0.08): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
