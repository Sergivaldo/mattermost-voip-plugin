import React, {useState} from 'react';
import type {Channel} from '@mattermost/types/channels';
import VoiceRecorder from './VoiceRecorder';

// Kept as a small host for the recorder flow tests; plugin entry now lives in the attachment menu.
export default function VoiceComposerBanner({channel}: {channel: Channel}): JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <div className={`MattermostVoiceMessages-composerBanner${open ? ' is-recorder-open' : ''}`}>
      {open ? <VoiceRecorder channelId={channel.id} onCancel={() => setOpen(false)} onSent={() => setOpen(false)} /> :
        <button type="button" className="MattermostVoiceMessages-microphoneButton"
          aria-label="Gravar mensagem de voz" onClick={() => setOpen(true)}>
          <i className="icon icon-microphone" aria-hidden="true" />
        </button>}
    </div>
  );
}
