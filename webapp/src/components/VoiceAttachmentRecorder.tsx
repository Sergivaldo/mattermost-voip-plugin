import React, {useEffect, useState} from 'react';
import type {Channel} from '@mattermost/types/channels';
import VoiceRecorder from './VoiceRecorder';

const OPEN_RECORDER_EVENT = 'mattermost-voice-messages:open-recorder';

export function openVoiceRecorder(channelId: string): void {
  window.dispatchEvent(new CustomEvent(OPEN_RECORDER_EVENT, {detail: {channelId}}));
}

export function MicrophoneIcon(): JSX.Element {
  return <svg className="MattermostVoiceMessages-uploadMethodIcon" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
    <line x1="12" x2="12" y1="19" y2="22" />
    <line x1="8" x2="16" y1="22" y2="22" />
  </svg>;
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
