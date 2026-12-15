import type { PetSpecies, PetZone } from './types';

/**
 * Realistic multi-harmonic Web Audio purring & tactile petting synthesizer.
 * Models a cat's dual-phase inhale/exhale breathing envelope (~0.45 Hz)
 * modulating warm 26Hz/52Hz/78Hz chest resonances plus filtered breath texture.
 */
class PetSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private purrNodes: AudioNode[] = [];
  private purrOscs: (OscillatorNode | AudioBufferSourceNode)[] = [];
  private purrMaster: GainNode | null = null;
  private lastChimeAt = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) this.stopPurr();
  }

  startPurr(species: PetSpecies) {
    const ctx = this.ensureContext();
    if (!ctx || this.purrMaster) return;

    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(species === 'cat' ? 0.11 : 0.045, now + 0.25);
    master.connect(ctx.destination);

    // Breathing envelope (~0.45 Hz inhale/exhale swell)
    const breathLfo = ctx.createOscillator();
    const breathDepth = ctx.createGain();
    breathLfo.type = 'sine';
    breathLfo.frequency.setValueAtTime(species === 'cat' ? 0.45 : 0.8, now);
    breathDepth.gain.setValueAtTime(species === 'cat' ? 0.032 : 0.014, now);
    breathLfo.connect(breathDepth);
    breathDepth.connect(master.gain);

    // Warm chest resonance filter
    const chestFilter = ctx.createBiquadFilter();
    chestFilter.type = 'lowpass';
    chestFilter.frequency.setValueAtTime(species === 'cat' ? 145 : 210, now);
    chestFilter.Q.setValueAtTime(1.4, now);
    chestFilter.connect(master);

    // Fundamental + 2 harmonics for organic purr rumble
    const baseFreq = species === 'cat' ? 26.5 : species === 'dog' ? 44 : 78;
    const freqs = [baseFreq, baseFreq * 2, baseFreq * 3];
    const gains = [0.65, 0.26, 0.1];
    const oscs: (OscillatorNode | AudioBufferSourceNode)[] = [breathLfo];
    const nodes: AudioNode[] = [master, breathDepth, chestFilter];

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f, now);
      g.gain.setValueAtTime(gains[idx], now);
      osc.connect(g);
      g.connect(chestFilter);
      osc.start(now);
      oscs.push(osc);
      nodes.push(g);
    });

    // Soft filtered air/fur-rub noise
    const bufLen = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      ch[i] = (Math.random() * 2 - 1) * 0.25;
    }
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;

    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.setValueAtTime(species === 'cat' ? 260 : 380, now);
    noiseFilter.Q.setValueAtTime(1.2, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.08, now);

    noiseSrc.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(master);
    noiseSrc.start(now);

    breathLfo.start(now);
    oscs.push(noiseSrc);
    nodes.push(noiseFilter, noiseGain);

    this.purrMaster = master;
    this.purrOscs = oscs;
    this.purrNodes = nodes;
  }

  updatePurrIntensity(intensity: number) {
    if (!this.ctx || !this.purrMaster) return;
    const clamped = Math.max(0.25, Math.min(1.4, intensity));
    this.purrMaster.gain.setTargetAtTime(0.085 * clamped, this.ctx.currentTime, 0.12);
  }

  stopPurr() {
    if (!this.ctx || !this.purrMaster) return;
    const now = this.ctx.currentTime;
    const master = this.purrMaster;
    const oscs = this.purrOscs;
    const nodes = this.purrNodes;
    this.purrMaster = null;
    this.purrOscs = [];
    this.purrNodes = [];

    try {
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0.0001, now, 0.14);
      setTimeout(() => {
        oscs.forEach((o) => {
          try {
            o.stop();
          } catch {
            // ignore
          }
        });
        nodes.forEach((n) => {
          try {
            n.disconnect();
          } catch {
            // ignore
          }
        });
      }, 420);
    } catch {
      // ignore teardown errors
    }
  }

  playZoneChime(zone: PetZone, species: PetSpecies) {
    const nowMs = Date.now();
    if (nowMs - this.lastChimeAt < 850) return;
    this.lastChimeAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const notes: Record<PetZone, number> = {
      head: 440,
      chin: 493.88,
      back: 523.25,
      belly: 587.33,
    };
    const freq = notes[zone] * (species === 'dog' ? 0.85 : 1);
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.02, now + 0.16);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.022, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  playTreatSound(species: PetSpecies) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const seq =
      species === 'cat'
        ? [520, 690, 590]
        : species === 'dog'
          ? [310, 420, 360]
          : [640, 820, 910];

    seq.forEach((f, idx) => {
      const t = now + idx * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = species === 'dog' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * (idx === 1 ? 1.12 : 0.94), t + 0.11);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.045, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  playPlayBounce() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.28);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.32);
  }
}

export const petSound = new PetSoundEngine();
