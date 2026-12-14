import type { PetSpecies, PetZone } from './types';

/**
 * Gentle procedural Web Audio synthesizer for pet petting feedback.
 * Lazy-initializes on user interaction and degrades silently if AudioContext is unavailable.
 */
class PetSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private purrOsc: OscillatorNode | null = null;
  private purrLfo: OscillatorNode | null = null;
  private purrGain: GainNode | null = null;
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
    if (!ctx || this.purrOsc) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const master = ctx.createGain();

    osc.type = species === 'cat' ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(species === 'cat' ? 42 : species === 'dog' ? 68 : 110, now);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(species === 'cat' ? 24 : 8, now);
    lfoGain.gain.setValueAtTime(species === 'cat' ? 0.032 : 0.015, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(species === 'cat' ? 165 : 220, now);

    master.gain.setValueAtTime(0.001, now);
    master.gain.exponentialRampToValueAtTime(species === 'cat' ? 0.055 : 0.025, now + 0.18);

    lfo.connect(lfoGain);
    lfoGain.connect(master.gain);
    osc.connect(filter);
    filter.connect(master);
    master.connect(ctx.destination);

    osc.start(now);
    lfo.start(now);

    this.purrOsc = osc;
    this.purrLfo = lfo;
    this.purrGain = master;
  }

  stopPurr() {
    if (!this.ctx || !this.purrGain) return;
    const now = this.ctx.currentTime;
    try {
      this.purrGain.gain.cancelScheduledValues(now);
      this.purrGain.gain.setTargetAtTime(0.0001, now, 0.08);
      const osc = this.purrOsc;
      const lfo = this.purrLfo;
      setTimeout(() => {
        try {
          osc?.stop();
          lfo?.stop();
        } catch {
          // ignore already stopped
        }
      }, 250);
    } catch {
      // ignore audio teardown error
    }
    this.purrOsc = null;
    this.purrLfo = null;
    this.purrGain = null;
  }

  playZoneChime(zone: PetZone, species: PetSpecies) {
    const nowMs = Date.now();
    if (nowMs - this.lastChimeAt < 480) return;
    this.lastChimeAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const notes: Record<PetZone, number> = {
      head: 523.25, // C5
      chin: 587.33, // D5
      back: 659.25, // E5
      belly: 783.99, // G5
    };
    const freq = notes[zone] * (species === 'dog' ? 0.88 : 1);
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.04, now + 0.14);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  playTreatSound(species: PetSpecies) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const seq =
      species === 'cat'
        ? [540, 740, 620]
        : species === 'dog'
          ? [320, 440, 380]
          : [680, 880, 960];

    seq.forEach((f, idx) => {
      const t = now + idx * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = species === 'dog' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * (idx === 1 ? 1.15 : 0.92), t + 0.11);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.06, t + 0.02);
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
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.15);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.28);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.06, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.32);
  }
}

export const petSound = new PetSoundEngine();
