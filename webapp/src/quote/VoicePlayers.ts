type PlayFrom = (seconds: number) => void;

// The same post may be on screen more than once, such as in the channel and in the thread.
const playersByPost = new Map<string, PlayFrom[]>();

export function registerVoicePlayer(postId: string, playFrom: PlayFrom): () => void {
  playersByPost.set(postId, [...(playersByPost.get(postId) ?? []), playFrom]);
  return () => {
    const remaining = (playersByPost.get(postId) ?? []).filter((other) => other !== playFrom);
    if (remaining.length) playersByPost.set(postId, remaining);
    else playersByPost.delete(postId);
  };
}

/** Uses the player opened last, which is the one in the thread when the post is also in the channel. */
export function playPostFrom(postId: string, seconds: number): boolean {
  const playFrom = playersByPost.get(postId)?.slice(-1)[0];
  playFrom?.(seconds);
  return Boolean(playFrom);
}
