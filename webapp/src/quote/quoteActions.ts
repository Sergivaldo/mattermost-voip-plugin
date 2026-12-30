import type {Post} from '@mattermost/types/posts';
import {getOpenThreadId} from '../utils/ComposerContext';
import {dispatchToMattermost, getMattermostState} from '../utils/MattermostStore';
import {getPendingQuote, setPendingQuote} from './PendingQuote';
import {toQuoteProps, VoiceQuote} from './VoiceQuote';

/** Opens the thread of the audio with the moment ready to be replied to. */
export function replyToMoment({postId, seconds}: VoiceQuote): void {
  const post = getMattermostState().entities?.posts?.posts?.[postId];
  if (!post) return;

  const rootId = post.root_id || post.id;
  // Rounded down so that it never goes past the end of the audio.
  setPendingQuote({postId, rootId, seconds: Math.floor(seconds * 10) / 10});
  // The Threads view and the thread window already show the thread.
  if (getOpenThreadId() !== rootId && window.ProductApi) dispatchToMattermost(window.ProductApi.selectRhsPost(postId));
}

export function addQuoteToReply(post: Post): {post: Post} {
  const quote = getPendingQuote(post.root_id);
  if (!quote) return {post};
  setPendingQuote(null);
  return {post: {...post, props: {...post.props, ...toQuoteProps(quote)}}};
}
