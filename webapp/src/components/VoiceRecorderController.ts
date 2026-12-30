import {sendVoiceMessage} from '../api/voiceApi';
import {getPendingQuote, setPendingQuote} from '../quote/PendingQuote';
import MicrophoneRecorder from '../recording/MicrophoneRecorder';

export type RecorderStatus = 'starting' | 'recording' | 'paused' | 'preview' | 'sending';
export interface RecorderState {
  status: RecorderStatus;
  blob: Blob | null;
  error: string | null;
}

export default class VoiceRecorderController {
  private state: RecorderState = {status: 'starting', blob: null, error: null};
  private readonly recorder: MicrophoneRecorder;
  private sendController: AbortController | null = null;
  private uploadedFileId: string | null = null;
  private disposed = false;

  constructor(
    private readonly channelId: string,
    private readonly rootId: string,
    private readonly onChange: (state: RecorderState) => void,
    private readonly onSent: () => void,
    private readonly onLevel?: (peak: number) => void,
  ) {
    this.recorder = new MicrophoneRecorder({
      onRecording: () => this.update({status: 'recording'}),
      onPause: () => this.update({status: 'paused'}),
      onComplete: (blob, error) => this.update({status: 'preview', blob, error: error || null}),
      onLevel: (peak) => { if (!this.disposed) this.onLevel?.(peak); },
    });
  }

  private update(changes: Partial<RecorderState>): void {
    if (this.disposed) return;
    this.state = {...this.state, ...changes};
    this.onChange(this.state);
  }

  async start(): Promise<void> {
    this.uploadedFileId = null;
    this.update({status: 'starting', error: null});
    await this.recorder.start();
  }

  get elapsedSeconds(): number {
    return this.recorder.elapsedSeconds;
  }

  get supportsPause(): boolean {
    return this.recorder.supportsPause;
  }

  pause(): void {
    this.recorder.pause();
  }

  resume(): void {
    this.recorder.resume();
  }

  stop(): void {
    this.recorder.stop();
  }

  async send(): Promise<void> {
    const {blob} = this.state;
    if (!blob) return;
    this.sendController?.abort();
    const controller = new AbortController();
    this.sendController = controller;
    this.update({status: 'sending', error: null});
    const quote = getPendingQuote(this.rootId);
    try {
      await sendVoiceMessage(this.channelId, blob, {
        rootId: this.rootId,
        quote: quote ?? undefined,
        signal: controller.signal,
        uploadedFileId: this.uploadedFileId ?? undefined,
        onUploaded: (fileId) => { this.uploadedFileId = fileId; },
      });
      if (this.disposed) return;
      this.uploadedFileId = null;
      if (quote && getPendingQuote(this.rootId) === quote) setPendingQuote(null);
      this.update({blob: null});
      this.onSent();
    } catch (cause) {
      if (this.disposed) return;
      this.update({status: 'preview', error: cause instanceof Error ? cause.message : 'Não foi possível enviar o áudio.'});
    } finally {
      if (this.sendController === controller) this.sendController = null;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.sendController?.abort();
    this.sendController = null;
    this.recorder.dispose();
  }
}
