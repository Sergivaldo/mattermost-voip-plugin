import {sendVoiceMessage} from '../api/voiceApi';

export default class VoiceRecorderSender {
  constructor(private readonly channelId: string) {}

  send(blob: Blob): Promise<void> {
    return sendVoiceMessage(this.channelId, blob);
  }
}
