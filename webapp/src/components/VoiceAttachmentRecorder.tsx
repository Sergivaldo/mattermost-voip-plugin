import React, {useEffect, useRef, useState} from 'react';
import type {Channel} from '@mattermost/types/channels';
import VoiceRecorder from './VoiceRecorder';
import {MicrophoneIcon as BaseMicrophoneIcon} from './IconButtons';
import {findComposer, getComposerRootId} from '../utils/ComposerContext';
import type {MattermostState} from '../types/mattermost-webapp';

const OPEN_RECORDER_EVENT = 'mattermost-voice-messages:open-recorder';

interface RecorderTarget {
  channelId: string;
  rootId: string;
}

// The icon is mounted only while an upload menu is open, so it tells which composer was clicked.
let menuIcon: Element | null = null;

export function openVoiceRecorder(state: MattermostState): void {
  const composer = findComposer(menuIcon);
  const rootId = composer && getComposerRootId(composer, state);
  if (!composer || rootId === null) {
    console.warn('Voice Messages: could not identify the composer to record in.');
    return;
  }
  composer.dispatchEvent(new CustomEvent<string>(OPEN_RECORDER_EVENT, {detail: rootId}));
}

export function MicrophoneIcon(): JSX.Element {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const icon = ref.current;
    menuIcon = icon;
    return () => {
      // A closing menu unmounts after its exit animation, when another one may already be open.
      if (menuIcon === icon) menuIcon = null;
    };
  }, []);

  return <span ref={ref}><BaseMicrophoneIcon className="MattermostVoiceMessages-uploadMethodIcon" /></span>;
}

export default function VoiceAttachmentRecorder({channel}: {channel: Channel}): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState<RecorderTarget | null>(null);

  useEffect(() => {
    const composer = findComposer(ref.current);
    const handleOpen = (event: Event): void => {
      const rootId = (event as CustomEvent<string>).detail;
      setTarget((current) => current ?? {channelId: channel.id, rootId});
    };
    composer?.addEventListener(OPEN_RECORDER_EVENT, handleOpen);
    return () => {
      composer?.removeEventListener(OPEN_RECORDER_EVENT, handleOpen);
      setTarget(null);
    };
  }, [channel.id]);

  const close = (): void => setTarget(null);
  return <div ref={ref} hidden={!target} className={target ? 'MattermostVoiceMessages-composerBanner is-recorder-open' : undefined}>
    {target && <VoiceRecorder channelId={target.channelId} rootId={target.rootId} onCancel={close} onSent={close} />}
  </div>;
}
