import {useSyncExternalStore} from 'react';
import type {VoiceQuote} from './VoiceQuote';

/** The quote chosen in the menu, waiting for the reply to be sent in its thread. */
export interface PendingQuote extends VoiceQuote {
  rootId: string;
}

const listeners = new Set<() => void>();
let pendingQuote: PendingQuote | null = null;

export function setPendingQuote(quote: PendingQuote | null): void {
  pendingQuote = quote;
  listeners.forEach((listener) => listener());
}

export function getPendingQuote(rootId?: string): VoiceQuote | null {
  return pendingQuote && pendingQuote.rootId === rootId ? pendingQuote : null;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function usePendingQuote(): PendingQuote | null {
  return useSyncExternalStore(subscribe, () => pendingQuote);
}
