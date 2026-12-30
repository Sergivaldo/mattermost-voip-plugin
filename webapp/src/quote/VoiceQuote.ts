import type {Post} from '@mattermost/types/posts';

/** A moment of a voice post that a reply refers to. */
export interface VoiceQuote {
  postId: string;
  seconds: number;
}

export interface VoiceQuoteProps {
  voice_quote_post_id: string;
  voice_quote_seconds: number;
}

export function toQuoteProps({postId, seconds}: VoiceQuote): VoiceQuoteProps {
  return {voice_quote_post_id: postId, voice_quote_seconds: seconds};
}

export function readVoiceQuote(post?: Pick<Post, 'props'>): VoiceQuote | null {
  const postId = post?.props?.voice_quote_post_id;
  const seconds = post?.props?.voice_quote_seconds;
  if (typeof postId !== 'string' || !postId || typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return null;
  return {postId, seconds};
}
