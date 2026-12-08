import {seedAudioMetadata} from '../utils/AudioMetadata';

export interface VoiceRecorderWriterCallbacks {
  onRecording: () => void;
  onComplete: (blob: Blob | null, error?: string) => void;
  onLevel?: (peak: number) => void;
}

const mimeTypes = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];
const audioBitrate = 24_000;
const recordingChunkIntervalMs = 1_000;
const peakSampleIntervalMs = 100;
export const maxRecordingSeconds = 5 * 60;

function microphoneError(cause: unknown): string {
  const name = cause instanceof DOMException ? cause.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'O acesso ao microfone foi bloqueado. Permita o uso do microfone nas configurações do navegador e tente novamente.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Nenhum microfone foi encontrado. Conecte ou habilite um microfone e tente novamente.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'O microfone está indisponível ou sendo usado por outro aplicativo. Libere-o e tente novamente.';
  }
  return 'Não foi possível acessar o microfone. Verifique as permissões e a conexão do dispositivo e tente novamente.';
}

export default class VoiceRecorderWriter {
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private chunks: BlobPart[] = [];
  private recordedPeaks: number[] = [];
  private meterContext: AudioContext | null = null;
  private meterTimer: number | null = null;
  private startedAt = 0;
  private timer: number | null = null;
  private disposed = false;

  constructor(private readonly callbacks: VoiceRecorderWriterCallbacks) {}

  async start(): Promise<void> {
    if (!window.isSecureContext) {
      this.callbacks.onComplete(null, 'A gravação exige HTTPS ou localhost.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      this.callbacks.onComplete(null, 'Este ambiente não oferece suporte à gravação de áudio.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      if (this.disposed) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.stream = stream;
      this.chunks = [];
      this.recordedPeaks = [];
      const mimeType = mimeTypes.find((type) => MediaRecorder.isTypeSupported(type));
      const options: MediaRecorderOptions = {audioBitsPerSecond: audioBitrate};
      if (mimeType) options.mimeType = mimeType;

      const recorder = new MediaRecorder(stream, options);
      this.recorder = recorder;
      recorder.ondataavailable = (event) => { if (event.data.size) this.chunks.push(event.data); };
      recorder.onerror = () => this.complete(null, 'A gravação foi interrompida por um erro. Verifique o microfone e tente gravar novamente.');
      recorder.onstop = () => {
        const blob = new Blob(this.chunks, {type: recorder.mimeType || 'audio/webm'});
        const peaks = this.recordedPeaks;
        const duration = (Date.now() - this.startedAt) / 1000;
        this.chunks = [];
        this.recordedPeaks = [];
        this.recorder = null;
        this.stopStream();
        if (blob.size && peaks.length) {
          seedAudioMetadata(blob, Math.max(0.1, duration), peaks);
        }
        this.complete(blob.size ? blob : null, blob.size ? undefined : 'Nenhum áudio foi capturado.');
      };

      this.startedAt = Date.now();
      this.startPeakSampler(stream);
      recorder.start(recordingChunkIntervalMs);
      this.callbacks.onRecording();
      this.timer = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - this.startedAt) / 1000);
        if (elapsed >= maxRecordingSeconds) {
          this.stop();
        }
      }, 1000);
    } catch (cause) {
      this.stopStream();
      if (!this.disposed) {
        this.complete(null, microphoneError(cause));
      }
    }
  }

  stop(): void {
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
  }

  private complete(blob: Blob | null, error?: string): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    if (!this.disposed) this.callbacks.onComplete(blob, error);
  }

  private startPeakSampler(stream: MediaStream): void {
    if (typeof AudioContext === 'undefined') return;
    try {
      const context = new AudioContext();
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const buffer = new Float32Array(analyser.fftSize);
      const sample = (): void => {
        analyser.getFloatTimeDomainData(buffer);
        let peak = 0;
        for (let i = 0; i < buffer.length; i++) {
          peak = Math.max(peak, Math.abs(buffer[i]));
        }
        this.recordedPeaks.push(peak);
        this.callbacks.onLevel?.(peak);
      };
      sample();
      this.meterContext = context;
      this.meterTimer = window.setInterval(sample, peakSampleIntervalMs);
    } catch {
      this.stopPeakSampler();
    }
  }

  private stopPeakSampler(): void {
    if (this.meterTimer !== null) window.clearInterval(this.meterTimer);
    this.meterTimer = null;
    if (this.meterContext) {
      void this.meterContext.close().catch(() => undefined);
      this.meterContext = null;
    }
  }

  private stopStream(): void {
    this.stopPeakSampler();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    if (this.recorder && this.recorder.state !== 'inactive') {
      this.recorder.onstop = null;
      this.recorder.stop();
    }
    this.stopStream();
  }
}
