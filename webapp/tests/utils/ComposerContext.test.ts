import {afterEach, describe, expect, it} from 'vitest';
import {findComposer, getComposerRootId} from '../../src/utils/ComposerContext';

const threadId = 'abcdefghijklmnopqrstuvwxy1';

function composerIn(html: string): Element {
  document.body.innerHTML = html;
  return findComposer(document.querySelector('i')) as Element;
}

const composer = '<div class="post-create__container"><i></i></div>';

describe('ComposerContext', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    window.history.pushState({}, '', '/');
  });

  it('finds no composer outside of one', () => {
    document.body.innerHTML = '<i></i>';
    expect(findComposer(document.querySelector('i'))).toBeNull();
    expect(findComposer(null)).toBeNull();
  });

  it('returns an empty root for the channel composer even with a thread open', () => {
    const element = composerIn('<div id="post-create" class="post-create__container"><i></i></div>');
    expect(getComposerRootId(element, {views: {rhs: {selectedPostId: threadId}}})).toBe('');
  });

  it('returns the selected thread for the right-hand sidebar', () => {
    const element = composerIn(`<div id="rhsContainer">${composer}</div>`);
    expect(getComposerRootId(element, {views: {rhs: {selectedPostId: threadId}}})).toBe(threadId);
    expect(getComposerRootId(element, {views: {rhs: {selectedPostId: ''}}})).toBeNull();
  });

  it.each([
    ['Threads view', `/team/threads/${threadId}`],
    ['thread popout', `/_popout/thread/team/${threadId}`],
    ['site under a subpath', `/chat/team/threads/${threadId}`],
  ])('returns the thread from the URL: %s', (_name, path) => {
    window.history.pushState({}, '', path);
    expect(getComposerRootId(composerIn(`<div class="ThreadPane">${composer}</div>`), {})).toBe(threadId);
  });

  it('returns null when the thread cannot be identified', () => {
    expect(getComposerRootId(composerIn(composer), {})).toBeNull();
    window.history.pushState({}, '', '/team/threads');
    expect(getComposerRootId(composerIn(`<div class="ThreadPane">${composer}</div>`), {})).toBeNull();
  });
});
