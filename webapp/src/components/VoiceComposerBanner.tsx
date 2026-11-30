import React, {useState} from 'react';
import type {Channel} from '@mattermost/types/channels';
import VoiceRecorder from './VoiceRecorder';
import {MicrophoneButton} from './IconButtons';

// Kept as a small host for the recorder flow tests; plugin entry now lives in the attachment menu.
export default function VoiceComposerBanner({channel}: {channel: Channel}): JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <div className={`MattermostVoiceMessages-composerBanner${open ? ' is-recorder-open' : ''}`}>
      {open ? <VoiceRecorder channelId={channel.id} onCancel={() => setOpen(false)} onSent={() => setOpen(false)} /> :
        <MicrophoneButton onClick={() => setOpen(true)}>
        </MicrophoneButton>}
    </div>
  );
}
