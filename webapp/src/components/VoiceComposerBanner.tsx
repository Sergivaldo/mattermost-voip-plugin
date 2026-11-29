import React, {useState} from 'react';
import type {Channel} from '@mattermost/types/channels';
import VoiceRecorder from './VoiceRecorder';

export default function VoiceComposerBanner({channel}: {channel: Channel}): JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <div className="MattermostVoiceMessages-composerBanner">
      {open ? (
        <VoiceRecorder channelId={channel.id} onCancel={() => setOpen(false)} onSent={() => setOpen(false)} />
      ) : (
        <button type="button" className="MattermostVoiceMessages-microphoneButton"
          aria-label="Gravar mensagem de voz" onClick={() => setOpen(true)}>
          <span aria-hidden="true">🎙</span> Gravar áudio
        </button>
      )}
    </div>
  );
}
