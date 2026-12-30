import {useSyncExternalStore} from 'react';
import type {MattermostState, MattermostStore} from '../types/mattermost-webapp';

let store: MattermostStore | null = null;

export function configureMattermostStore(mattermostStore: MattermostStore): void {
  store = mattermostStore;
}

export function getMattermostState(): MattermostState {
  return store?.getState() ?? {};
}

export function dispatchToMattermost(action: unknown): void {
  store?.dispatch(action);
}

function subscribe(listener: () => void): () => void {
  return store?.subscribe(listener) ?? (() => undefined);
}

/** The selector must return the same value while the state it reads does not change. */
export function useMattermostState<T>(selector: (state: MattermostState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(getMattermostState()));
}
