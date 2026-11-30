import {Client4} from 'mattermost-redux/client';

let activeAudio: HTMLAudioElement | null = null;

export interface PlayerStatus {
  loading: boolean;
  error: boolean;
}

export default class VoiceAudioPlayerController {
  private waveformRequested = false;
  private generation = 0;
  private objectURL: string | null = null;
  private requestController: AbortController | null = null;
  private disposed = false;

  constructor(
    private readonly src: string,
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
    const generation = this.generation;
    this.status({loading: true, error: false});
    try {
      let blob = this.audioBlob;
      if (!blob) {
        this.requestController = new AbortController();
        const response = await fetch(this.src, Client4.getOptions({method: 'get', signal: this.requestController.signal}));
        if (!response.ok) throw new Error('Audio request failed');
        blob = await response.blob();
      }
      if (this.disposed || generation !== this.generation || !this.audio()) return;
      if (!this.audioBlob) {
        this.objectURL = URL.createObjectURL(blob);
        audio.src = this.objectURL;
        audio.load();
      }
      const waveform = waveformHeights.length ? Promise.resolve(waveformHeights) : readWaveform(blob).catch(() => []);
      await audio.play();
      this.status({loading: false, error: false});
      this.onWaveform(await waveform);
    } catch {
      if (!this.disposed && generation === this.generation) {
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
    this.generation += 1;
    this.requestController?.abort();
    this.requestController = null;
    if (activeAudio === this.audio()) activeAudio = null;
    if (this.objectURL) URL.revokeObjectURL(this.objectURL);
    this.objectURL = null;
  }
}
