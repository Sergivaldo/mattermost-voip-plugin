import React, {useState} from 'react';
import type {Post} from '@mattermost/types/posts';
import {playPostFrom} from '../quote/VoicePlayers';
import {readVoiceQuote} from '../quote/VoiceQuote';
import {formatTime} from '../utils/DateTimeUtils';
import {useMattermostState} from '../utils/MattermostStore';
import {readVoiceAudio} from '../utils/VoiceAudio';
import VoiceAudioPlayer from './VoiceAudioPlayer';

/** The quoted moment in a reply. Clicking it plays the original audio from there. */
export function VoiceQuoteLink({post}: {post?: Post}): JSX.Element | null {
  const quote = readVoiceQuote(post);
  const quoted = useMattermostState((state) => quote ? state.entities?.posts?.posts?.[quote.postId] : undefined);
  const [playHere, setPlayHere] = useState(false);
  if (!quote) return null;

  const time = formatTime(quote.seconds);
  const audio = quoted && quoted.state !== 'DELETED' ? readVoiceAudio(quoted) : null;
  if (!audio) return <span className="MattermostVoiceMessages-quoteLink" title="O áudio citado não está disponível">Trecho {time}</span>;

  function play(): void {
    // The original may be out of the screen, so the moment plays right here instead.
    if (!playPostFrom(quote!.postId, quote!.seconds)) setPlayHere(true);
  }

  return <div>
    <button type="button" className="MattermostVoiceMessages-quoteLink" title={`Ouvir a partir de ${time}`} onClick={(event) => { event.stopPropagation(); play(); }}>
      <i className="icon icon-play" aria-hidden="true" />Trecho {time}
    </button>
    {playHere && <VoiceAudioPlayer src={audio.url} ariaLabel="Áudio citado" storedDuration={audio.duration} storedWaveform={audio.waveform} playFrom={quote.seconds} />}
  </div>;
}

/** Attachment that Mattermost renders below the text of every post. */
export function VoiceQuoteAttachment({postId}: {postId: string}): JSX.Element | null {
  return <VoiceQuoteLink post={useMattermostState((state) => state.entities?.posts?.posts?.[postId])} />;
}
