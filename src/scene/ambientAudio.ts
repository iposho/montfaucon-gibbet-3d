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
  private gustTimer: number | null = null;
  private emitters: { x: number; y: number; z: number }[] = [];
  /** When the scene reports caws from actual perched ravens, the random distant caws stop. */
  private sceneDrivenCaws = false;

  public setSceneDrivenCaws(on: boolean): void {
    this.sceneDrivenCaws = on;
  }

  /** A raven in the scene calls: play the caw spatialised at the bird. */
  public playRavenCawAt(x: number, y: number, z: number): void {
    if (!this.birdsEnabled) return;
    this.playDistantRavenCaw({ x, y, z });
  }

  /** Chain / rope positions (world space) used as spatial sources for creaks and clinks. */
  public setEmitters(points: { x: number; y: number; z: number }[]): void {
    this.emitters = points;
  }

  /** Keeps the Web Audio listener glued to the camera so sources are heard from where they are. */
  public setListener(
    px: number, py: number, pz: number,
    fx: number, fy: number, fz: number,
  ): void {
    if (!this.ctx || !this.enabled) return;
    const l = this.ctx.listener;
    if (l.positionX) {
      const t = this.ctx.currentTime;
      l.positionX.setValueAtTime(px, t);
      l.positionY.setValueAtTime(py, t);
      l.positionZ.setValueAtTime(pz, t);
      l.forwardX.setValueAtTime(fx, t);
      l.forwardY.setValueAtTime(fy, t);
      l.forwardZ.setValueAtTime(fz, t);
      l.upX.setValueAtTime(0, t);
      l.upY.setValueAtTime(1, t);
      l.upZ.setValueAtTime(0, t);
    } else {
      (l as unknown as { setPosition: (x: number, y: number, z: number) => void }).setPosition(px, py, pz);
      (l as unknown as { setOrientation: (...a: number[]) => void }).setOrientation(fx, fy, fz, 0, 1, 0);
    }
  }

  private makePanner(x: number, y: number, z: number): PannerNode | null {
    if (!this.ctx || !this.masterGain) return null;
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 7;
    p.rolloffFactor = 1.15;
    p.maxDistance = 160;
    if (p.positionX) {
      p.positionX.value = x;
      p.positionY.value = y;
      p.positionZ.value = z;
    } else {
      (p as unknown as { setPosition: (x: number, y: number, z: number) => void }).setPosition(x, y, z);
    }
    p.connect(this.masterGain);
    return p;
  }

  /** Distant thunder: a delayed low rumble with a few rolling swells (and a crack when near). */
  public playThunder(delaySec: number, loudness: number): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + Math.max(0, delaySec);
    const dur = 3.6 + Math.random() * 2.2;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < len; i++) {
      brown = (brown + (Math.random() * 2 - 1) * 0.04) / 1.02; // brown noise
      data[i] = brown * 6;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.setValueAtTime(260, start);
    low.frequency.exponentialRampToValueAtTime(70, start + dur);
    const gain = ctx.createGain();
    const peak = 0.55 * loudness;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.18);
    // Rolling swells as the sound bounces between cloud layers and the hills
    gain.gain.linearRampToValueAtTime(peak * 0.4, start + dur * 0.3);
    gain.gain.linearRampToValueAtTime(peak * 0.75, start + dur * 0.45);
    gain.gain.linearRampToValueAtTime(peak * 0.25, start + dur * 0.7);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(low);
    low.connect(gain);
    gain.connect(this.masterGain);
    src.start(start);
    src.stop(start + dur);
  }

  /** Slow wind gusts: the roar swells and the filter opens for a few seconds, then relaxes. */
  private scheduleGust(): void {
    if (!this.enabled) return;
    const wait = (4500 + Math.random() * 7500) / (0.6 + this.windStrength);
    this.gustTimer = window.setTimeout(() => {
      if (!this.enabled || !this.ctx || !this.windGain || !this.windFilter) return;
      const now = this.ctx.currentTime;
      const base = 0.1 + this.windStrength * 0.16;
      const peak = base * (1.7 + Math.random() * 0.9);
      const baseF = 240 + this.windStrength * 460;
      this.windGain.gain.cancelScheduledValues(now);
      this.windGain.gain.setTargetAtTime(peak, now, 0.7);
      this.windGain.gain.setTargetAtTime(base, now + 1.8, 1.3);
      this.windFilter.frequency.cancelScheduledValues(now);
      this.windFilter.frequency.setTargetAtTime(baseF * 1.9, now, 0.7);
      this.windFilter.frequency.setTargetAtTime(baseF, now + 1.8, 1.3);
      this.scheduleGust();
    }, wait);
  }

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
    this.scheduleGust();
  }

  private scheduleNextCue(): void {
    if (!this.enabled) return;
    const delayMs = (3800 + Math.random() * 6800) / (0.7 + this.windStrength * 0.6);
    this.cawTimer = window.setTimeout(() => {
      if (!this.enabled) return;
      if (this.birdsEnabled && !this.sceneDrivenCaws && Math.random() > 0.35) {
        this.playDistantRavenCaw();
      } else {
        this.playChainCreak();
      }
      this.scheduleNextCue();
    }, delayMs);
  }

  private playDistantRavenCaw(at?: { x: number; y: number; z: number }): void {
    if (!this.ctx || !this.masterGain) return;
    // The calling bird, or a raven somewhere around the tower, perched or soaring 7–20 m up
    const ang = Math.random() * Math.PI * 2;
    const rad = 8 + Math.random() * 30;
    const out = at
      ? this.makePanner(at.x, at.y, at.z)
      : this.makePanner(Math.cos(ang) * rad, 7 + Math.random() * 13, Math.sin(ang) * rad);
    if (!out) return;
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
      gain.gain.linearRampToValueAtTime(0.11, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.25);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);

      osc.start(start);
      osc.stop(start + 0.27);
    }
  }

  /**
   * A short run of footsteps (the camera "walks" to the entrance or along the road). Gravel crunch on the road,
   * dull stone knocks near the stair. Plays only when the sound is on; steps are a touch irregular and fade out.
   */
  public playFootsteps(surface: 'gravel' | 'stone', steps = 6, interval = 0.52): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + 0.12;
    for (let i = 0; i < steps; i++) {
      const at = t0 + i * interval * (0.94 + Math.random() * 0.12);
      const fade = 1 - (i / steps) * 0.55;
      const dur = surface === 'gravel' ? 0.16 : 0.09;
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let k = 0; k < len; k++) {
        const env = Math.pow(1 - k / len, surface === 'gravel' ? 1.6 : 3.2);
        // Gravel: crackly noise with random grains; stone: a soft, filtered knock
        const grain = surface === 'gravel' ? (Math.random() < 0.18 ? 1 : 0.35) : 1;
        data[k] = (Math.random() * 2 - 1) * env * grain;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = surface === 'gravel' ? 'bandpass' : 'lowpass';
      filter.frequency.value = surface === 'gravel' ? 1800 + Math.random() * 1400 : 380 + Math.random() * 120;
      filter.Q.value = surface === 'gravel' ? 0.8 : 0.7;
      const gain = ctx.createGain();
      gain.gain.value = (surface === 'gravel' ? 0.2 : 0.38) * fade * (0.85 + Math.random() * 0.3);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(at);
      if (surface === 'stone') {
        // Heel thump under the knock
        const thump = ctx.createOscillator();
        thump.type = 'sine';
        thump.frequency.setValueAtTime(95, at);
        thump.frequency.exponentialRampToValueAtTime(48, at + 0.1);
        const tg = ctx.createGain();
        tg.gain.setValueAtTime(0.0001, at);
        tg.gain.exponentialRampToValueAtTime(0.22 * fade, at + 0.01);
        tg.gain.exponentialRampToValueAtTime(0.0001, at + 0.12);
        thump.connect(tg);
        tg.connect(this.masterGain);
        thump.start(at);
        thump.stop(at + 0.14);
      }
    }
  }

  /** Rusty chain creak + clink positioned at one of the hanging chains / ropes. */
  private playChainCreak(): void {
    if (!this.ctx || !this.masterGain) return;
    const e = this.emitters.length
      ? this.emitters[Math.floor(Math.random() * this.emitters.length)]
      : { x: (Math.random() - 0.5) * 10, y: 6, z: (Math.random() - 0.5) * 10 };
    const out = this.makePanner(e.x, e.y, e.z);
    if (!out) return;
    const now = this.ctx.currentTime;
    const strength = 0.4 + this.windStrength;

    // Creak: saw glide through a wobbling resonant band (metal on metal)
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    const f0 = 210 + Math.random() * 160;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.linearRampToValueAtTime(f0 * (0.7 + Math.random() * 0.8), now + 0.5);
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(900, now);
    band.frequency.linearRampToValueAtTime(1500 + Math.random() * 500, now + 0.5);
    band.Q.value = 7;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.05 * strength, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    osc.connect(band);
    band.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.6);

    // Metallic clink as the links settle
    const clink = this.ctx.createOscillator();
    clink.type = 'triangle';
    const t = now + 0.18 + Math.random() * 0.2;
    clink.frequency.setValueAtTime(1480 + Math.random() * 520, t);
    clink.frequency.exponentialRampToValueAtTime(920, t + 0.14);
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.0001, t);
    cg.gain.linearRampToValueAtTime(0.05 * strength, t + 0.01);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    clink.connect(cg);
    cg.connect(out);
    clink.start(t);
    clink.stop(t + 0.18);
  }

  public stop(): void {
    this.enabled = false;
    if (this.cawTimer !== null) {
      window.clearTimeout(this.cawTimer);
      this.cawTimer = null;
    }
    if (this.gustTimer !== null) {
      window.clearTimeout(this.gustTimer);
      this.gustTimer = null;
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
