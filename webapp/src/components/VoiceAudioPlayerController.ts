let activeAudio: HTMLAudioElement | null = null;

export interface PlayerStatus {
  loading: boolean;
  error: boolean;
}

function isAbortError(cause: unknown): boolean {
  return typeof cause === 'object' && cause !== null && 'name' in cause && (cause as {name?: unknown}).name === 'AbortError';
}

export default class VoiceAudioPlayerController {
  private pendingPlay = false;
  private disposed = false;

  constructor(
    private readonly audio: () => HTMLAudioElement | null,
    private readonly onStatus: (status: PlayerStatus) => void,
  ) {}

  private status(status: PlayerStatus): void {
    if (!this.disposed) this.onStatus(status);
  }

  async play(): Promise<void> {
    const audio = this.audio();
    if (!audio || this.pendingPlay) return;

    this.pendingPlay = true;
    this.status({loading: true, error: false});

    try {
      await audio.play();
      this.status({loading: false, error: false});
    } catch (cause) {
      this.status({loading: false, error: !isAbortError(cause)});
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

  dispose(): void {
    this.disposed = true;
    if (activeAudio === this.audio()) activeAudio = null;
  }
}
