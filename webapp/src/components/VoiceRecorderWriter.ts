export interface VoiceRecorderWriterCallbacks {
  onRecording: () => void;
  onElapsed: (seconds: number) => void;
  onComplete: (blob: Blob | null, error?: string) => void;
}

const mimeTypes = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];
const audioBitrate = 24_000;

export default class VoiceRecorderWriter {
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private chunks: BlobPart[] = [];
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
      const mimeType = mimeTypes.find((type) => MediaRecorder.isTypeSupported(type));
      const options: MediaRecorderOptions = {audioBitsPerSecond: audioBitrate};
      if (mimeType) options.mimeType = mimeType;

      const recorder = new MediaRecorder(stream, options);
      this.recorder = recorder;
      recorder.ondataavailable = (event) => { if (event.data.size) this.chunks.push(event.data); };
      recorder.onerror = () => this.complete(null, 'Erro durante a gravação.');
      recorder.onstop = () => {
        const blob = new Blob(this.chunks, {type: recorder.mimeType || 'audio/webm'});
        this.chunks = [];
        this.recorder = null;
        this.stopStream();
        this.complete(blob.size ? blob : null, blob.size ? undefined : 'Nenhum áudio foi capturado.');
      };

      this.startedAt = Date.now();
      this.callbacks.onElapsed(0);
      recorder.start();
      this.callbacks.onRecording();
      this.timer = window.setInterval(() => {
        this.callbacks.onElapsed(Math.floor((Date.now() - this.startedAt) / 1000));
      }, 1000);
    } catch (cause) {
      this.stopStream();
      if (!this.disposed) {
        this.complete(null, cause instanceof Error ? cause.message : 'Não foi possível acessar o microfone.');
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

  private stopStream(): void {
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
