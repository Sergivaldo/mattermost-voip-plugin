let activeAudio: HTMLAudioElement | null = null;

export interface PlayerStatus {
  loading: boolean;
  error: boolean;
}

function isAbortError(cause: unknown): boolean {
  return typeof cause === 'object' && cause !== null && 'name' in cause && (cause as {name?: unknown}).name === 'AbortError';
}

export default class VoiceAudioPlayerController {
  private waveformRequested = false;
  private pendingPlay = false;
  private disposed = false;

  constructor(
    private readonly audioBlob: Blob | undefined,
    private readonly audio: () => HTMLAudioElement | null,
    private readonly onStatus: (status: PlayerStatus) => void,
    private readonly onWaveform: (heights: number[]) => void,
  ) {}

  private status(status: PlayerStatus): void {
    if (!this.disposed) this.onStatus(status);
  }

  async play(waveformHeights: number[], readWaveform: (blob: Blob) => Promise<number[]>): Promise<void> {
    const audio = this.audio();
    if (!audio || this.pendingPlay) return;

    this.pendingPlay = true;
    const shouldReadWaveform = Boolean(this.audioBlob && !this.waveformRequested && !waveformHeights.length);
    if (shouldReadWaveform) this.waveformRequested = true;
    this.status({loading: true, error: false});

    try {
      const waveform = shouldReadWaveform && this.audioBlob
        ? readWaveform(this.audioBlob).catch(() => [])
        : null;
      await audio.play();
      this.status({loading: false, error: false});
      if (waveform) {
        const heights = await waveform;
        if (!this.disposed) this.onWaveform(heights);
      }
    } catch (cause) {
      if (shouldReadWaveform) this.waveformRequested = false;
      if (!this.disposed) {
        this.status({loading: false, error: !isAbortError(cause)});
      }
    } finally {
      this.pendingPlay = false;
    }
  }

  pause(): void {
    this.audio()?.pause();
  }

  onPlay(audio: HTMLAudioElement): void {
    if (activeAudio && activeAudio !== audio) activeAudio.pause();
    activeAudio = audio;
  }

  onPause(audio: HTMLAudioElement): void {
    if (activeAudio === audio) activeAudio = null;
  }

  changeSpeed(audio: HTMLAudioElement | null, speedIndex: number): number {
    const nextIndex = (speedIndex + 1) % 3;
    if (audio) audio.playbackRate = [1, 1.5, 2][nextIndex];
    return nextIndex;
  }

  dispose(): void {
    this.disposed = true;
    if (activeAudio === this.audio()) activeAudio = null;
  }
}
