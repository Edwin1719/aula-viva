export function computeRms(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    sum += s * s;
  }
  const rms = Math.sqrt(sum / Math.max(1, samples.length));
  return Math.min(1, rms * 4.2);
}

export function float32ToBase64Pcm16(samples: Float32Array): string {
  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToInt16Array(base64: string): Int16Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
}

export interface OutputAudioMetrics {
  level: number;
  bars: number[];
  isPlaying: boolean;
}

// Shared silent frame: a stable reference lets React skip no-op updates.
export const SILENT_BARS: number[] = new Array(16).fill(0);

export class LiveAudioPlayer {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private gainNode: GainNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private streamDestination: MediaStreamAudioDestinationNode | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private paused = false;
  private levelSmooth = 0;

  public async ensureContext(): Promise<AudioContext> {
    if (!this.ctx || this.ctx.state === "closed") {
      this.ctx = new AudioContext({ sampleRate: 24000 });
      this.gainNode = this.ctx.createGain();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.72;
      this.freqData = new Uint8Array(
        new ArrayBuffer(this.analyser.frequencyBinCount)
      );
      this.streamDestination = this.ctx.createMediaStreamDestination();

      this.gainNode.connect(this.analyser);
      this.gainNode.connect(this.streamDestination);
      this.analyser.connect(this.ctx.destination);
      this.nextStartTime = this.ctx.currentTime;
    }

    if (this.ctx.state === "suspended" && !this.paused) {
      await this.ctx.resume();
    }

    return this.ctx;
  }

  public async enqueuePcm24k(base64Data: string): Promise<void> {
    const ctx = await this.ensureContext();
    if (!this.gainNode) return;

    const pcm16 = base64ToInt16Array(base64Data);
    if (pcm16.length === 0) return;

    const float32 = new Float32Array(pcm16.length);
    for (let i = 0; i < pcm16.length; i++) {
      float32[i] = pcm16[i] / 32768;
    }

    const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
    audioBuffer.copyToChannel(float32, 0);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.gainNode);

    const now = ctx.currentTime;
    if (this.nextStartTime < now) {
      this.nextStartTime = now + 0.015;
    }

    const startAt = this.nextStartTime;
    this.nextStartTime += audioBuffer.duration;

    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
    };

    source.start(startAt);
  }

  public interrupt(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped sources
      }
      src.disconnect();
    }
    this.activeSources.clear();
    this.levelSmooth = 0;
    if (this.ctx) {
      this.nextStartTime = this.ctx.currentTime;
    }
  }

  public async setPaused(shouldPause: boolean): Promise<void> {
    this.paused = shouldPause;
    if (!this.ctx || this.ctx.state === "closed") return;
    if (shouldPause) {
      if (this.ctx.state === "running") {
        await this.ctx.suspend();
      }
    } else if (this.ctx.state === "suspended") {
      await this.ctx.resume();
    }
  }

  public getOutputMetrics(): OutputAudioMetrics {
    if (
      !this.analyser ||
      !this.freqData ||
      this.activeSources.size === 0 ||
      this.paused
    ) {
      this.levelSmooth *= 0.82;
      return {
        level: this.levelSmooth < 0.01 ? 0 : this.levelSmooth,
        bars: SILENT_BARS,
        isPlaying: false,
      };
    }

    this.analyser.getByteFrequencyData(this.freqData);

    const bars: number[] = [];
    let barSum = 0;
    for (let i = 0; i < 16; i++) {
      const idx = 1 + i * 2;
      const val = (this.freqData[idx] + this.freqData[idx + 1]) / (2 * 255);
      bars.push(val);
      barSum += val;
    }

    const rawLevel = Math.min(1, (barSum / 16) * 1.5);
    this.levelSmooth += (rawLevel - this.levelSmooth) * 0.3;

    return {
      level: this.levelSmooth,
      bars,
      isPlaying: true,
    };
  }

  /**
   * Live copy of the tutor's audible output, for audio-driven lip-sync.
   * The destination is silent unless consumed; it does not add latency.
   */
  public getMediaStream(): MediaStream | null {
    return this.streamDestination?.stream ?? null;
  }

  public getAudioContext(): AudioContext | null {
    return this.ctx && this.ctx.state !== "closed" ? this.ctx : null;
  }

  public async dispose(): Promise<void> {
    this.interrupt();
    this.paused = false;
    if (this.streamDestination) {
      for (const track of this.streamDestination.stream.getTracks()) {
        track.stop();
      }
      this.streamDestination = null;
    }
    if (this.ctx && this.ctx.state !== "closed") {
      await this.ctx.close();
    }
    this.ctx = null;
    this.analyser = null;
    this.gainNode = null;
    this.freqData = null;
  }
}
