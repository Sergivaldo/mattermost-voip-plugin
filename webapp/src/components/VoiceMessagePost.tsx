import React from 'react';
import type {Post} from '@mattermost/types/posts';
import VoiceAudioPlayer from './VoiceAudioPlayer';
import {VoiceQuoteLink} from './VoiceQuoteLink';
import {replyToMoment} from '../quote/quoteActions';
import {markPlayed, usePlayed} from '../utils/PlayedMessages';
import {readVoiceAudio} from '../utils/VoiceAudio';

export default function VoiceMessagePost({post}: {post: Post}): JSX.Element {
  const played = usePlayed(post);
  const audio = readVoiceAudio(post);
  if (!audio) return <div className="MattermostVoiceMessages-post">Áudio indisponível.</div>;
  return (
    <div className="MattermostVoiceMessages-post">
      <VoiceQuoteLink post={post} />
      {post.message && <p>{post.message}</p>}
      <VoiceAudioPlayer src={audio.url} ariaLabel="Mensagem de voz" storedDuration={audio.duration} storedWaveform={audio.waveform}
        postId={post.id} played={played} onPlayed={() => markPlayed(post.id)}
        onReply={(seconds) => replyToMoment({postId: post.id, seconds})} />
    </div>
  );
}
