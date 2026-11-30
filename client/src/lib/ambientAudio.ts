export type AmbientChannelId = 'rain' | 'fire' | 'cafe' | 'waves' | 'wind';

interface ChannelNodes {
  gain: GainNode;
  sources: AudioScheduledSourceNode[];
}

function createNoiseBuffer(ctx: AudioContext, type: 'pink' | 'brown' | 'white'): AudioBuffer {
  const durationSec = 4;
  const sampleRate = ctx.sampleRate;
  const length = sampleRate * durationSec;
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const output = buffer.getChannelData(0);

  if (type === 'white') {
    for (let i = 0; i < length; i++) {
      output[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  if (type === 'brown') {
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      output[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = output[i];
      output[i] *= 3.2;
    }
    return buffer;
  }

  // Pink noise (Paul Kellet approximation)
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
    b6 = white * 0.115926;
  }
  return buffer;
}

export class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private channels = new Map<AmbientChannelId, ChannelNodes>();
  private fireCrackleTimer: ReturnType<typeof setInterval> | null = null;
  private fireVolume = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.8;
      this.masterGain.connect(this.ctx.destination);
      this.initAllChannels(this.ctx, this.masterGain);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    return this.ctx;
  }

  private initAllChannels(ctx: AudioContext, destination: GainNode): void {
    const pinkBuffer = createNoiseBuffer(ctx, 'pink');
    const brownBuffer = createNoiseBuffer(ctx, 'brown');

    // 1. Rain: smooth pink noise through gentle bandpass
    this.buildChannel('rain', ctx, destination, () => {
      const src = ctx.createBufferSource();
      src.buffer = pinkBuffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1100;
      filter.Q.value = 0.6;

      src.connect(filter);
      src.start();
      return { output: filter, sources: [src] };
    });

    // 2. Campfire: warm brown noise rumble + periodic subtle crackles
    this.buildChannel('fire', ctx, destination, (channelGain) => {
      const src = ctx.createBufferSource();
      src.buffer = brownBuffer;
      src.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 320;

      src.connect(lp);
      src.start();

      // Subtle random crackle pops when fire volume > 0
      this.fireCrackleTimer = setInterval(() => {
        if (!this.ctx || this.ctx.state !== 'running' || this.fireVolume <= 0.01) return;
        if (Math.random() > 0.45) return;

        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const popGain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(600 + Math.random() * 1400, now);
        popGain.gain.setValueAtTime(0.0001, now);
        popGain.gain.exponentialRampToValueAtTime(0.06 * this.fireVolume, now + 0.005);
        popGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);

        osc.connect(popGain);
        popGain.connect(channelGain);
        osc.start(now);
        osc.stop(now + 0.045);
      }, 280);

      return { output: lp, sources: [src] };
    });

    // 3. Cafe: warm mid-band ambient murmur
    this.buildChannel('cafe', ctx, destination, () => {
      const src = ctx.createBufferSource();
      src.buffer = pinkBuffer;
      src.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 520;
      bp.Q.value = 1.1;

      src.connect(bp);
      src.start();
      return { output: bp, sources: [src] };
    });

    // 4. Ocean Waves: brown noise modulated by slow 0.12 Hz LFO
    this.buildChannel('waves', ctx, destination, () => {
      const src = ctx.createBufferSource();
      src.buffer = brownBuffer;
      src.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 600;

      const waveGain = ctx.createGain();
      waveGain.gain.value = 0.55;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.12;

      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 0.4;

      lfo.connect(lfoDepth);
      lfoDepth.connect(waveGain.gain);

      src.connect(lp);
      lp.connect(waveGain);
      src.start();
      lfo.start();
      return { output: waveGain, sources: [src, lfo] };
    });

    // 5. Night Wind: bandpass noise with slow frequency sweep LFO
    this.buildChannel('wind', ctx, destination, () => {
      const src = ctx.createBufferSource();
      src.buffer = pinkBuffer;
      src.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 420;
      bp.Q.value = 2.4;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.08;

      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 180;

      lfo.connect(lfoDepth);
      lfoDepth.connect(bp.frequency);

      src.connect(bp);
      src.start();
      lfo.start();
      return { output: bp, sources: [src, lfo] };
    });
  }

  private buildChannel(
    id: AmbientChannelId,
    ctx: AudioContext,
    destination: GainNode,
    builder: (channelGain: GainNode) => { output: AudioNode; sources: AudioScheduledSourceNode[] },
  ): void {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(destination);

    const { output, sources } = builder(gain);
    output.connect(gain);
    this.channels.set(id, { gain, sources });
  }

  setChannelVolume(id: AmbientChannelId, percent: number): void {
    const normalized = Math.min(1, Math.max(0, percent / 100));
    if (id === 'fire') {
      this.fireVolume = normalized;
    }

    if (normalized === 0 && !this.ctx) return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const channel = this.channels.get(id);
    if (!channel) return;

    // Gentle logarithmic scaling for pleasant ambient loudness
    const targetGain = normalized * 0.45;
    channel.gain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.08);
  }

  muteAll(): void {
    this.fireVolume = 0;
    if (!this.ctx) return;
    for (const channel of this.channels.values()) {
      channel.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
  }

  dispose(): void {
    if (this.fireCrackleTimer) {
      clearInterval(this.fireCrackleTimer);
      this.fireCrackleTimer = null;
    }
    this.fireVolume = 0;
    for (const channel of this.channels.values()) {
      for (const src of channel.sources) {
        try {
          src.stop();
        } catch {
          // Ignore already stopped nodes
        }
      }
    }
    this.channels.clear();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
