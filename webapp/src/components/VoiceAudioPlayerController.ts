let activeAudio: HTMLAudioElement | null = null;

export interface PlayerStatus {
  loading: boolean;
  error: boolean;
}

export default class VoiceAudioPlayerController {
  private waveformRequested = false;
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
    if (!audio) return;
    if (this.waveformRequested) {
      this.status({loading: true, error: false});
      try {
        await audio.play();
        this.status({loading: false, error: false});
      } catch {
        this.status({loading: false, error: true});
      }
      return;
    }

    this.waveformRequested = true;
    this.status({loading: true, error: false});
    try {
      if (!this.audioBlob) {
        // Let the browser stream received audio directly from its authenticated URL.
        await audio.play();
        this.status({loading: false, error: false});
        return;
      }
      const waveform = waveformHeights.length ? Promise.resolve(waveformHeights) : readWaveform(this.audioBlob).catch(() => []);
      await audio.play();
      this.status({loading: false, error: false});
      this.onWaveform(await waveform);
    } catch {
      if (!this.disposed) {
        this.waveformRequested = false;
        this.status({loading: false, error: true});
        this.onWaveform([]);
      }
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
