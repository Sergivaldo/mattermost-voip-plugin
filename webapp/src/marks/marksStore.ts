import {useEffect, useSyncExternalStore} from 'react';
import {fetchMarks, saveMarks} from '../api/marksApi';
import type {VoiceMark} from './VoiceMark';

const maxPostsPerRequest = 100;
const noMarks: VoiceMark[] = [];
const listeners = new Set<() => void>();
const marksByPost = new Map<string, VoiceMark[]>();
let postsToLoad = new Set<string>();

function setMarks(postId: string, marks: VoiceMark[]): void {
  marksByPost.set(postId, marks);
  listeners.forEach((listener) => listener());
}

async function loadPending(): Promise<void> {
  const postIds = Array.from(postsToLoad);
  postsToLoad = new Set();
  for (let start = 0; start < postIds.length; start += maxPostsPerRequest) {
    const page = postIds.slice(start, start + maxPostsPerRequest);
    try {
      const loaded = await fetchMarks(page);
      page.forEach((postId) => setMarks(postId, loaded[postId] ?? noMarks));
    } catch {
      // The audio works without its marks. They are requested again when it is shown next.
    }
  }
}

// The audios of a channel appear together, so their marks are requested together.
function requestMarks(postId: string): void {
  if (!postsToLoad.size) window.setTimeout(() => void loadPending());
  postsToLoad.add(postId);
}

/** Loads the marks again when they change in another tab or device. */
export function refreshMarks(postId: string): void {
  if (marksByPost.has(postId)) requestMarks(postId);
}

/** Replaces the marks of an audio, showing them only after they are saved. */
export async function updateMarks(postId: string, marks: VoiceMark[]): Promise<void> {
  const sorted = [...marks].sort((a, b) => a.seconds - b.seconds);
  await saveMarks(postId, sorted);
  setMarks(postId, sorted);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useVoiceMarks(postId?: string): VoiceMark[] {
  useEffect(() => {
    if (postId && !marksByPost.has(postId)) requestMarks(postId);
  }, [postId]);
  return useSyncExternalStore(subscribe, () => (postId && marksByPost.get(postId)) || noMarks);
}
