import type {MattermostState} from '../types/mattermost-webapp';

// Mattermost gives plugins only {channel} in the composer slot and nothing about the clicked composer
// in the upload menu action, so this file reads the composer and its thread from the page.
const threadPath = /\/(?:threads|_popout\/thread\/[^/]+)\/([a-z0-9]{26})(?:\/|$)/;

export function findComposer(element: Element | null): Element | null {
  return element?.closest('.post-create__container') ?? null;
}

/** The thread open in the Threads view or in its own window. */
export function getOpenThreadId(): string | null {
  return window.location.pathname.match(threadPath)?.[1] ?? null;
}

/** Returns the thread root of a composer, '' for the channel composer, or null when it is unknown. */
export function getComposerRootId(composer: Element, state: MattermostState): string | null {
  if (composer.id === 'post-create') return '';
  if (composer.closest('#rhsContainer')) return state.views?.rhs?.selectedPostId || null;
  if (composer.closest('.ThreadPane')) return getOpenThreadId();
  return null;
}
