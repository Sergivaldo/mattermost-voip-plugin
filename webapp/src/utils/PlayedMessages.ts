import {useSyncExternalStore} from 'react';
import type {Post} from '@mattermost/types/posts';
import {PLUGIN_ID} from '../manifest';

const maxPlayedPosts = 500;
const listeners = new Set<() => void>();
let getCurrentUserId: () => string | undefined = () => undefined;
let cachedValue: string | null = null;
let cachedPostIds: string[] = [];

export function configurePlayedMessages(currentUserId: () => string | undefined): void {
  getCurrentUserId = currentUserId;
}

function storageKey(): string {
  return `${PLUGIN_ID}:played:${getCurrentUserId() ?? ''}`;
}

function parsePostIds(value: string | null): string[] {
  try {
    const postIds: unknown = JSON.parse(value ?? '[]');
    return Array.isArray(postIds) ? postIds.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function readPostIds(): string[] {
  try {
    const value = localStorage.getItem(storageKey());
    if (value !== cachedValue) {
      cachedValue = value;
      cachedPostIds = parsePostIds(value);
    }
  } catch {
    // Without storage, played messages are remembered only until the page is reloaded.
  }
  return cachedPostIds;
}

export function markPlayed(postId: string): void {
  const postIds = readPostIds();
  if (postIds.includes(postId)) return;
  cachedPostIds = [...postIds, postId].slice(-maxPlayedPosts);
  cachedValue = JSON.stringify(cachedPostIds);
  try {
    localStorage.setItem(storageKey(), cachedValue);
  } catch {
    // Same fallback as readPostIds.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/** The user's own messages always count as played. */
export function usePlayed(post: Post): boolean {
  return useSyncExternalStore(subscribe, () => post.user_id === getCurrentUserId() || readPostIds().includes(post.id));
}
