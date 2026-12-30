import {seedAudioMetadata} from '../utils/AudioMetadata';
import AudioLevelMeter from './AudioLevelMeter';
import {microphoneError, openMicrophoneStream} from './microphoneStream';

export interface MicrophoneRecorderCallbacks {
  onRecording: () => void;
  onPause: () => void;
  onComplete: (blob: Blob | null, error?: string) => void;
  onLevel?: (peak: number) => void;
}

const mimeTypes = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];
const opusAudioBitrate = 24_000;
const mp4AudioBitrate = 64_000;
const recordingChunkIntervalMs = 1_000;
export const maxRecordingSeconds = 5 * 60;

function bitrateForMimeType(mimeType?: string): number {
  return mimeType?.toLowerCase().includes('mp4') ? mp4AudioBitrate : opusAudioBitrate;
}

export default class MicrophoneRecorder {
  private static active: MicrophoneRecorder | null = null;

  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private meter: AudioLevelMeter | null = null;
  private chunks: BlobPart[] = [];
  private recordedMs = 0;
  private runningSince: number | null = null;
  private timer: number | null = null;
  private disposed = false;

  constructor(private readonly callbacks: MicrophoneRecorderCallbacks) {}

  // Recorded time only: pauses are left out.
  get elapsedSeconds(): number {
    const runningMs = this.runningSince === null ? 0 : Date.now() - this.runningSince;
    return (this.recordedMs + runningMs) / 1000;
  }

  get supportsPause(): boolean {
    return typeof this.recorder?.pause === 'function' && typeof this.recorder.resume === 'function';
  }

  async start(): Promise<void> {
    if (!window.isSecureContext) {
      this.callbacks.onComplete(null, 'A gravação exige HTTPS ou localhost.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      this.callbacks.onComplete(null, 'Este ambiente não oferece suporte à gravação de áudio.');
      return;
    }

    MicrophoneRecorder.active?.stop();
    MicrophoneRecorder.active = this;
    const meter = new AudioLevelMeter(this.callbacks.onLevel);
    this.meter = meter;
    try {
      const stream = await openMicrophoneStream();
      if (this.disposed || MicrophoneRecorder.active !== this) {
        stream.getTracks().forEach((track) => track.stop());
        this.releaseAudio();
        this.complete(null, 'A gravação foi cancelada porque outra foi iniciada.');
        return;
      }
      this.stream = stream;
      this.chunks = [];
      const mimeType = mimeTypes.find((type) => MediaRecorder.isTypeSupported(type));
      const recordingStream = meter.connect(stream, Boolean(mimeType?.toLowerCase().includes('mp4')));
      const options: MediaRecorderOptions = {audioBitsPerSecond: bitrateForMimeType(mimeType)};
      if (mimeType) options.mimeType = mimeType;

      const recorder = new MediaRecorder(recordingStream, options);
      this.recorder = recorder;
      recorder.ondataavailable = (event) => { if (event.data.size) this.chunks.push(event.data); };
      recorder.onerror = () => this.complete(null, 'A gravação foi interrompida por um erro. Verifique o microfone e tente gravar novamente.');
      recorder.onstop = () => {
        this.stopClock();
        const blob = new Blob(this.chunks, {type: recorder.mimeType || mimeType || 'audio/webm'});
        this.chunks = [];
        this.recorder = null;
        this.releaseAudio();
        if (blob.size && meter.peaks.length) {
          seedAudioMetadata(blob, Math.max(0.1, this.elapsedSeconds), meter.peaks);
        }
        this.complete(blob.size ? blob : null, blob.size ? undefined : 'Nenhum áudio foi capturado.');
      };

      this.recordedMs = 0;
      this.runningSince = Date.now();
      recorder.start(recordingChunkIntervalMs);
      this.callbacks.onRecording();
      this.timer = window.setInterval(() => {
        if (this.elapsedSeconds >= maxRecordingSeconds) this.stop();
      }, 1000);
    } catch (cause) {
      this.releaseAudio();
      if (!this.disposed) {
        this.complete(null, microphoneError(cause));
      }
    }
  }

  pause(): void {
    if (this.recorder?.state !== 'recording' || !this.supportsPause) return;
    this.recorder.pause();
    this.stopClock();
    this.setMicrophoneEnabled(false);
    this.meter?.pause();
    this.callbacks.onPause();
  }

  resume(): void {
    if (this.recorder?.state !== 'paused') return;
    this.setMicrophoneEnabled(true);
    this.recorder.resume();
    this.runningSince = Date.now();
    this.meter?.resume();
    this.callbacks.onRecording();
  }

  stop(): void {
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
  }

  dispose(): void {
    this.disposed = true;
    if (MicrophoneRecorder.active === this) MicrophoneRecorder.active = null;
    this.stopClock();
    this.clearLimitTimer();
    if (this.recorder && this.recorder.state !== 'inactive') {
      this.recorder.onstop = null;
      this.recorder.stop();
    }
    this.releaseAudio();
  }

  private setMicrophoneEnabled(enabled: boolean): void {
    this.stream?.getTracks().forEach((track) => { track.enabled = enabled; });
  }

  private stopClock(): void {
    this.recordedMs = this.elapsedSeconds * 1000;
    this.runningSince = null;
  }

  private clearLimitTimer(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  private complete(blob: Blob | null, error?: string): void {
    this.stopClock();
    this.clearLimitTimer();
    if (!this.disposed) this.callbacks.onComplete(blob, error);
  }

  private releaseAudio(): void {
    this.meter?.close();
    this.meter = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }
}
