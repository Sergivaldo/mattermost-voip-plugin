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
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
            <line x1="12" x2="12" y1="19" y2="22" />
            <line x1="8" x2="16" y1="22" y2="22" />
          </svg>
        </button>}
    </div>
  );
}
