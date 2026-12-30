import {seedAudioMetadata} from '../utils/AudioMetadata';

export interface VoiceRecorderWriterCallbacks {
  onRecording: () => void;
  onComplete: (blob: Blob | null, error?: string) => void;
  onLevel?: (peak: number) => void;
}

const mimeTypes = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];
const opusAudioBitrate = 24_000;
const mp4AudioBitrate = 64_000;
const mp4InputGain = 1.6;
const recordingChunkIntervalMs = 1_000;
const peakSampleIntervalMs = 100;
export const maxRecordingSeconds = 5 * 60;
const voiceAudioConstraints: MediaTrackConstraints = {
  autoGainControl: true,
  echoCancellation: true,
  noiseSuppression: true,
};

function bitrateForMimeType(mimeType?: string): number {
  return mimeType?.toLowerCase().includes('mp4') ? mp4AudioBitrate : opusAudioBitrate;
}

async function openMicrophoneStream(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({audio: voiceAudioConstraints});
  } catch (cause) {
    const name = cause instanceof DOMException ? cause.name : '';
    if (name === 'OverconstrainedError' || name === 'TypeError') {
      return navigator.mediaDevices.getUserMedia({audio: true});
    }
    throw cause;
  }
}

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
  private static active: VoiceRecorderWriter | null = null;

  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private processedStream: MediaStream | null = null;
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

    VoiceRecorderWriter.active?.stop();
    VoiceRecorderWriter.active = this;
    this.createMeterContext();
    try {
      const stream = await openMicrophoneStream();
      if (this.disposed || VoiceRecorderWriter.active !== this) {
        stream.getTracks().forEach((track) => track.stop());
        this.stopStream();
        this.complete(null, 'A gravação foi cancelada porque outra foi iniciada.');
        return;
      }
      this.stream = stream;
      this.chunks = [];
      this.recordedPeaks = [];
      const mimeType = mimeTypes.find((type) => MediaRecorder.isTypeSupported(type));
      const recordingStream = this.setupAudioPipeline(stream, Boolean(mimeType?.toLowerCase().includes('mp4')));
      const options: MediaRecorderOptions = {audioBitsPerSecond: bitrateForMimeType(mimeType)};
      if (mimeType) options.mimeType = mimeType;

      const recorder = new MediaRecorder(recordingStream, options);
      this.recorder = recorder;
      recorder.ondataavailable = (event) => { if (event.data.size) this.chunks.push(event.data); };
      recorder.onerror = () => this.complete(null, 'A gravação foi interrompida por um erro. Verifique o microfone e tente gravar novamente.');
      recorder.onstop = () => {
        const blob = new Blob(this.chunks, {type: recorder.mimeType || mimeType || 'audio/webm'});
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

  private createMeterContext(): AudioContext | null {
    if (typeof AudioContext === 'undefined') return null;
    try {
      const context = new AudioContext();
      void context.resume?.().catch(() => undefined);
      this.meterContext = context;
      return context;
    } catch {
      return null;
    }
  }

  private setupAudioPipeline(stream: MediaStream, boostLevel: boolean): MediaStream {
    const context = this.meterContext;
    if (!context) return stream;
    try {
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      let recordedStream = stream;
      let meterInput: AudioNode = source;

      if (boostLevel && context.state === 'running'
        && typeof context.createMediaStreamDestination === 'function'
        && typeof context.createGain === 'function') {
        const gainNode = context.createGain();
        gainNode.gain.value = mp4InputGain;
        source.connect(gainNode);
        let destinationInput: AudioNode = gainNode;

        if (typeof context.createDynamicsCompressor === 'function') {
          const compressor = context.createDynamicsCompressor();
          compressor.threshold.value = -6;
          compressor.knee.value = 12;
          compressor.ratio.value = 12;
          compressor.attack.value = 0.003;
          compressor.release.value = 0.1;
          gainNode.connect(compressor);
          destinationInput = compressor;
        }

        const destination = context.createMediaStreamDestination();
        destinationInput.connect(destination);
        if (destination.stream.getAudioTracks().length > 0) {
          recordedStream = destination.stream;
          this.processedStream = destination.stream;
          meterInput = destinationInput;
        }
      }

      meterInput.connect(analyser);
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
      this.meterTimer = window.setInterval(sample, peakSampleIntervalMs);
      return recordedStream;
    } catch {
      this.stopPeakSampler();
      return stream;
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
    this.processedStream?.getTracks().forEach((track) => track.stop());
    this.processedStream = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }

  dispose(): void {
    this.disposed = true;
    if (VoiceRecorderWriter.active === this) VoiceRecorderWriter.active = null;
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    if (this.recorder && this.recorder.state !== 'inactive') {
      this.recorder.onstop = null;
      this.recorder.stop();
    }
    this.stopStream();
  }
}
