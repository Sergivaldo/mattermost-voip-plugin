import React, {useEffect, useState} from 'react';
import type {Channel} from '@mattermost/types/channels';
import VoiceRecorder from './VoiceRecorder';
import {MicrophoneIcon as BaseMicrophoneIcon} from './IconButtons';

const OPEN_RECORDER_EVENT = 'mattermost-voice-messages:open-recorder';

export function openVoiceRecorder(channelId: string): void {
  window.dispatchEvent(new CustomEvent(OPEN_RECORDER_EVENT, {detail: {channelId}}));
}

export function MicrophoneIcon(): JSX.Element {
  return <BaseMicrophoneIcon className="MattermostVoiceMessages-uploadMethodIcon" />;
}

export default function VoiceAttachmentRecorder({channel}: {channel: Channel}): JSX.Element | null {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const handleOpen = (event: Event): void => {
      const id = (event as CustomEvent<{channelId?: string}>).detail?.channelId;
      if (id === channel.id) setIsOpen(true);
    };
    window.addEventListener(OPEN_RECORDER_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_RECORDER_EVENT, handleOpen);
  }, [channel.id]);

  if (!isOpen) return null;

  const close = (): void => setIsOpen(false);
  return <div className="MattermostVoiceMessages-composerBanner is-recorder-open">
    <VoiceRecorder channelId={channel.id} onCancel={close} onSent={close} />
  </div>;
}
