export type AmbientChannelId = 'rain' | 'fire' | 'cafe' | 'waves' | 'wind';

export type RoomSeatId =
  | 'window-1'
  | 'window-2'
  | 'fireplace-1'
  | 'fireplace-2'
  | 'cafe-1'
  | 'cafe-2'
  | 'center-1'
  | 'center-2';

interface ChannelNodes {
  userGain: GainNode;
  spatialGain: GainNode;
  panner: StereoPannerNode | null;
  sources: AudioScheduledSourceNode[];
}

export interface ChannelSpatialProfile {
  pan: number; // -1.0 (left) to +1.0 (right)
  gain: number; // spatial distance multiplier
}

const NEUTRAL_SPATIAL_MAP: Record<AmbientChannelId, ChannelSpatialProfile> = {
  rain: { pan: 0, gain: 1.0 },
  fire: { pan: 0, gain: 1.0 },
  cafe: { pan: 0, gain: 1.0 },
  waves: { pan: 0, gain: 1.0 },
  wind: { pan: 0, gain: 1.0 },
};

const WINDOW_SPATIAL_MAP: Record<AmbientChannelId, ChannelSpatialProfile> = {
  rain: { pan: -0.55, gain: 1.25 },
  wind: { pan: -0.45, gain: 1.15 },
  waves: { pan: -0.35, gain: 1.05 },
  fire: { pan: 0.45, gain: 0.65 },
  cafe: { pan: 0.15, gain: 0.8 },
};

const FIREPLACE_SPATIAL_MAP: Record<AmbientChannelId, ChannelSpatialProfile> = {
  fire: { pan: 0.55, gain: 1.25 },
  rain: { pan: -0.45, gain: 0.65 },
  wind: { pan: -0.35, gain: 0.7 },
  cafe: { pan: -0.15, gain: 0.85 },
  waves: { pan: -0.25, gain: 0.75 },
};

const CAFE_SPATIAL_MAP: Record<AmbientChannelId, ChannelSpatialProfile> = {
  cafe: { pan: 0, gain: 1.25 },
  rain: { pan: -0.3, gain: 0.75 },
  fire: { pan: 0.3, gain: 0.8 },
  wind: { pan: -0.2, gain: 0.75 },
  waves: { pan: -0.2, gain: 0.8 },
};

export function getSpatialProfileForSeat(
  seatId: RoomSeatId | null,
): Record<AmbientChannelId, ChannelSpatialProfile> {
  if (!seatId) return NEUTRAL_SPATIAL_MAP;
  if (seatId.startsWith('window-')) return WINDOW_SPATIAL_MAP;
  if (seatId.startsWith('fireplace-')) return FIREPLACE_SPATIAL_MAP;
  if (seatId.startsWith('cafe-')) return CAFE_SPATIAL_MAP;
  return NEUTRAL_SPATIAL_MAP;
}

/**
 * Normalizes a noise buffer to a safe peak amplitude and applies a short
 * linear crossfade across the loop boundary so seamless looping has zero clicks.
 */
function finalizeSeamlessBuffer(data: Float32Array, targetPeak: number, fadeSamples: number): void {
  let maxAbs = 0;
  for (let i = 0; i < data.length; i++) {
    const abs = Math.abs(data[i]);
    if (abs > maxAbs) maxAbs = abs;
  }

  const scale = maxAbs > 0 ? targetPeak / maxAbs : 1;
  for (let i = 0; i < data.length; i++) {
    data[i] *= scale;
  }

  const len = data.length;
  const fade = Math.min(fadeSamples, Math.floor(len / 8));
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    const headVal = data[i];
    const tailVal = data[len - fade + i];
    data[i] = tailVal * (1 - t) + headVal * t;
    data[len - fade + i] = tailVal * (1 - t) + headVal * t;
  }
}

function createNoiseBuffer(ctx: AudioContext, type: 'pink' | 'brown'): AudioBuffer {
  const durationSec = 6;
  const sampleRate = ctx.sampleRate;
  const length = sampleRate * durationSec;
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const output = buffer.getChannelData(0);

  if (type === 'brown') {
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      output[i] = lastOut;
    }
    finalizeSeamlessBuffer(output, 0.28, Math.floor(sampleRate * 0.15));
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
    output[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    b6 = white * 0.115926;
  }
  finalizeSeamlessBuffer(output, 0.3, Math.floor(sampleRate * 0.15));
  return buffer;
}

export class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private channels = new Map<AmbientChannelId, ChannelNodes>();
  private channelVolumes = new Map<AmbientChannelId, number>([
    ['rain', 0],
    ['fire', 0],
    ['cafe', 0],
    ['waves', 0],
    ['wind', 0],
  ]);
  private currentSeatId: RoomSeatId | null = null;
  private fireCrackleTimer: ReturnType<typeof setInterval> | null = null;
  private suspendTimer: ReturnType<typeof setTimeout> | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();

      // Master Soft Limiter (prevents clipping when multiple ambient layers + spatial boost sum)
      this.limiter = this.ctx.createDynamicsCompressor();
      this.limiter.threshold.setValueAtTime(-12, this.ctx.currentTime);
      this.limiter.knee.setValueAtTime(12, this.ctx.currentTime);
      this.limiter.ratio.setValueAtTime(12, this.ctx.currentTime);
      this.limiter.attack.setValueAtTime(0.003, this.ctx.currentTime);
      this.limiter.release.setValueAtTime(0.25, this.ctx.currentTime);

      // Safe master ceiling (<= 0.65)
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.6, this.ctx.currentTime);

      this.masterGain.connect(this.limiter);
      this.limiter.connect(this.ctx.destination);

      this.initAllChannels(this.ctx, this.masterGain);
    }

    if (this.suspendTimer) {
      clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    return this.ctx;
  }

  private scheduleSuspendIfSilent(): void {
    const anyActive = Array.from(this.channelVolumes.values()).some((v) => v > 0);
    if (anyActive || !this.ctx) return;

    if (this.suspendTimer) clearTimeout(this.suspendTimer);
    this.suspendTimer = setTimeout(() => {
      const stillSilent = Array.from(this.channelVolumes.values()).every((v) => v === 0);
      if (stillSilent && this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend();
      }
      this.suspendTimer = null;
    }, 250);
  }

  private initAllChannels(ctx: AudioContext, destination: GainNode): void {
    const pinkBuffer = createNoiseBuffer(ctx, 'pink');
    const brownBuffer = createNoiseBuffer(ctx, 'brown');

    // 1. Rain: warm pink noise through soft bandpass + lowpass (< 2.8 kHz)
    this.buildChannel('rain', ctx, destination, () => {
      const src = ctx.createBufferSource();
      src.buffer = pinkBuffer;
      src.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(780, ctx.currentTime);
      bp.Q.setValueAtTime(0.55, ctx.currentTime);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2400, ctx.currentTime);

      src.connect(bp);
      bp.connect(lp);
      src.start();
      return { output: lp, sources: [src] };
    });

    // 2. Campfire: warm deep brown rumble + soft bandpass-filtered subtle crackles
    this.buildChannel('fire', ctx, destination, (userGain) => {
      const src = ctx.createBufferSource();
      src.buffer = brownBuffer;
      src.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(240, ctx.currentTime);

      const crackleFilter = ctx.createBiquadFilter();
      crackleFilter.type = 'bandpass';
      crackleFilter.frequency.setValueAtTime(950, ctx.currentTime);
      crackleFilter.Q.setValueAtTime(1.8, ctx.currentTime);
      crackleFilter.connect(userGain);

      src.connect(lp);
      src.start();

      this.fireCrackleTimer = setInterval(() => {
        const firePct = this.channelVolumes.get('fire') ?? 0;
        if (!this.ctx || this.ctx.state !== 'running' || firePct <= 0) return;
        if (Math.random() > 0.3) return;

        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const popGain = this.ctx.createGain();
        const level = Math.pow(firePct / 100, 2) * 0.035;

        osc.type = 'sine';
        osc.frequency.setValueAtTime(450 + Math.random() * 650, now);
        popGain.gain.setValueAtTime(0.0001, now);
        popGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), now + 0.008);
        popGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

        osc.connect(popGain);
        popGain.connect(crackleFilter);
        osc.start(now);
        osc.stop(now + 0.05);
      }, 420);

      return { output: lp, sources: [src] };
    });

    // 3. Cafe: warm low-mid ambient murmur (< 1.6 kHz)
    this.buildChannel('cafe', ctx, destination, () => {
      const src = ctx.createBufferSource();
      src.buffer = pinkBuffer;
      src.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420, ctx.currentTime);
      bp.Q.setValueAtTime(1.2, ctx.currentTime);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1500, ctx.currentTime);

      src.connect(bp);
      bp.connect(lp);
      src.start();
      return { output: lp, sources: [src] };
    });

    // 4. Ocean Waves: warm brown noise modulated by slow 0.12 Hz LFO
    this.buildChannel('waves', ctx, destination, () => {
      const src = ctx.createBufferSource();
      src.buffer = brownBuffer;
      src.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(460, ctx.currentTime);

      const waveGain = ctx.createGain();
      waveGain.gain.setValueAtTime(0.55, ctx.currentTime);

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.12, ctx.currentTime);

      const lfoDepth = ctx.createGain();
      lfoDepth.gain.setValueAtTime(0.32, ctx.currentTime);

      lfo.connect(lfoDepth);
      lfoDepth.connect(waveGain.gain);

      src.connect(lp);
      lp.connect(waveGain);
      src.start();
      lfo.start();
      return { output: waveGain, sources: [src, lfo] };
    });

    // 5. Night Wind: soft bandpass sweep with lowpass cap
    this.buildChannel('wind', ctx, destination, () => {
      const src = ctx.createBufferSource();
      src.buffer = pinkBuffer;
      src.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(340, ctx.currentTime);
      bp.Q.setValueAtTime(2.0, ctx.currentTime);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1200, ctx.currentTime);

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.08, ctx.currentTime);

      const lfoDepth = ctx.createGain();
      lfoDepth.gain.setValueAtTime(120, ctx.currentTime);

      lfo.connect(lfoDepth);
      lfoDepth.connect(bp.frequency);

      src.connect(bp);
      bp.connect(lp);
      src.start();
      lfo.start();
      return { output: lp, sources: [src, lfo] };
    });
  }

  private buildChannel(
    id: AmbientChannelId,
    ctx: AudioContext,
    destination: GainNode,
    builder: (userGain: GainNode) => { output: AudioNode; sources: AudioScheduledSourceNode[] },
  ): void {
    const initialSpatial = getSpatialProfileForSeat(this.currentSeatId)[id];

    // User slider GainNode (never overwritten by spatial seat switching)
    const userGain = ctx.createGain();
    userGain.gain.setValueAtTime(0, ctx.currentTime);

    // Spatial distance GainNode
    const spatialGain = ctx.createGain();
    spatialGain.gain.setValueAtTime(initialSpatial.gain, ctx.currentTime);

    // StereoPannerNode (safe feature check for older WebKit builds)
    const panner =
      typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.setValueAtTime(initialSpatial.pan, ctx.currentTime);
      userGain.connect(spatialGain);
      spatialGain.connect(panner);
      panner.connect(destination);
    } else {
      userGain.connect(spatialGain);
      spatialGain.connect(destination);
    }

    const { output, sources } = builder(userGain);
    output.connect(userGain);
    this.channels.set(id, { userGain, spatialGain, panner, sources });
  }

  setChannelVolume(id: AmbientChannelId, percent: number): void {
    const clamped = Math.min(100, Math.max(0, percent));
    this.channelVolumes.set(id, clamped);

    if (clamped === 0 && !this.ctx) return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const channel = this.channels.get(id);
    if (!channel) return;

    const targetGain = Math.pow(clamped / 100, 2) * 0.4;
    channel.userGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.03);

    if (clamped === 0) {
      this.scheduleSuspendIfSilent();
    }
  }

  /**
   * Smoothly pans and adjusts distance gain across all ambient channels (~0.6s)
   * based on the user's selected seat in the room without touching user volume sliders.
   */
  setSpatialSeat(seatId: RoomSeatId | null): void {
    this.currentSeatId = seatId;
    if (!this.ctx) return;

    const profileMap = getSpatialProfileForSeat(seatId);
    const now = this.ctx.currentTime;

    for (const [channelId, nodes] of this.channels.entries()) {
      const target = profileMap[channelId];
      nodes.spatialGain.gain.setTargetAtTime(target.gain, now, 0.25);
      if (nodes.panner) {
        nodes.panner.pan.setTargetAtTime(target.pan, now, 0.25);
      }
    }
  }

  getCurrentSeat(): RoomSeatId | null {
    return this.currentSeatId;
  }

  hasActiveChannels(): boolean {
    return Array.from(this.channelVolumes.values()).some((v) => v > 0);
  }

  muteAll(): void {
    for (const key of this.channelVolumes.keys()) {
      this.channelVolumes.set(key, 0);
    }
    if (!this.ctx) return;
    for (const channel of this.channels.values()) {
      channel.userGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    }
    this.scheduleSuspendIfSilent();
  }

  dispose(): void {
    if (this.fireCrackleTimer) {
      clearInterval(this.fireCrackleTimer);
      this.fireCrackleTimer = null;
    }
    if (this.suspendTimer) {
      clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }
    for (const key of this.channelVolumes.keys()) {
      this.channelVolumes.set(key, 0);
    }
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
    this.currentSeatId = null;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.limiter = null;
    }
  }
}

export const ambientAudio = new AmbientAudioEngine();
