import React from 'react';
import type {Post} from '@mattermost/types/posts';
import {getVoiceFileURL} from '../api/voiceApi';
import VoiceAudioPlayer from './VoiceAudioPlayer';

export default function VoiceMessagePost({post}: {post: Post}): JSX.Element {
  const propFileId = post.props?.voice_file_id;
  const fileId = typeof propFileId === 'string' ? propFileId : post.file_ids?.[0];
  if (!fileId) return <div className="MattermostVoiceMessages-post">Áudio indisponível.</div>;
  return (
    <div className="MattermostVoiceMessages-post">
      {post.message && <p>{post.message}</p>}
      <VoiceAudioPlayer src={getVoiceFileURL(fileId)} ariaLabel="Mensagem de voz" />
    </div>
  );
}
