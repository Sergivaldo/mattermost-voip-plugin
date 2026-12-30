import React from 'react';
import type {Post} from '@mattermost/types/posts';
import {getVoiceFileURL} from '../api/voiceApi';
import VoiceAudioPlayer from './VoiceAudioPlayer';
import {markPlayed, usePlayed} from '../utils/PlayedMessages';

export default function VoiceMessagePost({post}: {post: Post}): JSX.Element {
  const played = usePlayed(post);
  // Posts from old versions have the file only in the props.
  const propFileId = post.props?.voice_file_id;
  const fileId = post.file_ids?.[0] ?? (typeof propFileId === 'string' ? propFileId : undefined);
  const duration = post.props?.voice_duration;
  const waveform = post.props?.voice_waveform;
  const storedDuration = typeof duration === 'number' && Number.isFinite(duration) ? duration : undefined;
  const storedWaveform = Array.isArray(waveform) && waveform.length === 48 && waveform.every((value) => typeof value === 'number' && value >= 0 && value <= 255) ? waveform as number[] : undefined;
  if (!fileId) return <div className="MattermostVoiceMessages-post">Áudio indisponível.</div>;
  return (
    <div className="MattermostVoiceMessages-post">
      {post.message && <p>{post.message}</p>}
      <VoiceAudioPlayer src={getVoiceFileURL(fileId)} ariaLabel="Mensagem de voz" storedDuration={storedDuration} storedWaveform={storedWaveform}
        played={played} onPlayed={() => markPlayed(post.id)} />
    </div>
  );
}
