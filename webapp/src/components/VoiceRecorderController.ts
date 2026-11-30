import VoiceRecorderSender from './VoiceRecorderSender';
import VoiceRecorderWriter from './VoiceRecorderWriter';

export type RecorderStatus = 'starting' | 'recording' | 'preview' | 'sending';
export interface RecorderState {
  status: RecorderStatus;
  blob: Blob | null;
  error: string | null;
  elapsed: number;
}

export default class VoiceRecorderController {
  private state: RecorderState = {status: 'starting', blob: null, error: null, elapsed: 0};
  private readonly writer: VoiceRecorderWriter;
  private readonly sender: VoiceRecorderSender;
  private disposed = false;

  constructor(
    channelId: string,
    private readonly onChange: (state: RecorderState) => void,
    private readonly onSent: () => void,
  ) {
    this.sender = new VoiceRecorderSender(channelId);
    this.writer = new VoiceRecorderWriter({
      onRecording: () => this.update({status: 'recording'}),
      onElapsed: (elapsed) => this.update({elapsed}),
      onComplete: (blob, error) => this.update({status: 'preview', blob, error: error || null}),
    });
  }

  private update(changes: Partial<RecorderState>): void {
    if (this.disposed) return;
    this.state = {...this.state, ...changes};
    this.onChange(this.state);
  }

  async start(): Promise<void> {
    this.update({status: 'starting', error: null});
    await this.writer.start();
  }

  stop(): void {
    this.writer.stop();
  }

  async send(): Promise<void> {
    const {blob} = this.state;
    if (!blob) return;
    this.update({status: 'sending', error: null});
    try {
      await this.sender.send(blob);
      if (this.disposed) return;
      this.update({blob: null});
      this.onSent();
    } catch (cause) {
      if (this.disposed) return;
      this.update({status: 'preview', error: cause instanceof Error ? cause.message : 'Não foi possível enviar o áudio.'});
    }
  }

  dispose(): void {
    this.disposed = true;
    this.writer.dispose();
  }
}
