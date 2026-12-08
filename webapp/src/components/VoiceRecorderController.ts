import {sendVoiceMessage} from '../api/voiceApi';
import VoiceRecorderWriter from './VoiceRecorderWriter';

export type RecorderStatus = 'starting' | 'recording' | 'preview' | 'sending';
export interface RecorderState {
  status: RecorderStatus;
  blob: Blob | null;
  error: string | null;
}

export default class VoiceRecorderController {
  private state: RecorderState = {status: 'starting', blob: null, error: null};
  private readonly writer: VoiceRecorderWriter;
  private disposed = false;

  constructor(
    private readonly channelId: string,
    private readonly onChange: (state: RecorderState) => void,
    private readonly onSent: () => void,
  ) {
    this.writer = new VoiceRecorderWriter({
      onRecording: () => this.update({status: 'recording'}),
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
      await sendVoiceMessage(this.channelId, blob);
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
