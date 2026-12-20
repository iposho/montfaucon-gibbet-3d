/**
 * 100% procedural Web Audio API soundscape for the Butte de Montfaucon:
 * - Filtered pink/brown noise hilltop wind gusts modulated by wind strength
 * - Subtle distant metallic chain creaks
 * - Occasional realistic synthesized raven caws
 */
export class MontfauconAmbientAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private enabled = false;
  private birdsEnabled = true;
  private windStrength = 0.55;
  private cawTimer: number | null = null;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setBirdsEnabled(visible: boolean): void {
    this.birdsEnabled = visible;
  }

  public setWindStrength(value: number): void {
    this.windStrength = value;
    if (!this.ctx || !this.windFilter || !this.windGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    this.windFilter.frequency.setTargetAtTime(240 + value * 460, now, 0.25);
    this.windGain.gain.setTargetAtTime(0.1 + value * 0.16, now, 0.25);
  }

  public toggle(): boolean {
    if (this.enabled) {
      this.stop();
      return false;
    }
    this.start();
    return true;
  }

  private start(): void {
    if (this.enabled) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.0001;
      this.masterGain.connect(this.ctx.destination);

      // Generate 4 seconds of soft pink-ish wind noise
      const sampleRate = this.ctx.sampleRate;
      const len = sampleRate * 4;
      const noiseBuf = this.ctx.createBuffer(1, len, sampleRate);
      const data = noiseBuf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.08;
      }

      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;

      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 280 + this.windStrength * 420;
      this.windFilter.Q.value = 1.4;

      // Slow LFO modulating wind gust pitch
      const lfo = this.ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.14;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 140;
      lfo.connect(lfoGain);
      lfoGain.connect(this.windFilter.frequency);
      lfo.start();

      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.12 + this.windStrength * 0.14;

      windSrc.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.masterGain);
      windSrc.start();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    this.enabled = true;
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(0.65, this.ctx.currentTime, 0.4);
    }
    this.scheduleNextCue();
  }

  private scheduleNextCue(): void {
    if (!this.enabled) return;
    const delayMs = 3800 + Math.random() * 6800;
    this.cawTimer = window.setTimeout(() => {
      if (!this.enabled) return;
      if (this.birdsEnabled && Math.random() > 0.35) {
        this.playDistantRavenCaw();
      } else {
        this.playChainClink();
      }
      this.scheduleNextCue();
    }, delayMs);
  }

  private playDistantRavenCaw(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const calls = Math.random() > 0.45 ? 2 : 1;

    for (let c = 0; c < calls; c++) {
      const start = now + c * 0.34;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      const baseFreq = 390 + Math.random() * 90;
      osc.frequency.setValueAtTime(baseFreq, start);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.72, start + 0.24);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 980;
      filter.Q.value = 3.2;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.045, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.25);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      osc.start(start);
      osc.stop(start + 0.27);
    }
  }

  private playChainClink(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1480 + Math.random() * 520, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.14);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.022 * (0.4 + this.windStrength), now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public stop(): void {
    this.enabled = false;
    if (this.cawTimer !== null) {
      window.clearTimeout(this.cawTimer);
      this.cawTimer = null;
    }
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.2);
    }
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
