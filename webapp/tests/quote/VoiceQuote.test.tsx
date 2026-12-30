import React from 'react';
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {Post} from '@mattermost/types/posts';
import VoiceMessagePost from '../../src/components/VoiceMessagePost';
import VoiceQuoteBanner from '../../src/components/VoiceQuoteBanner';
import {VoiceQuoteAttachment} from '../../src/components/VoiceQuoteLink';
import {getPendingQuote, setPendingQuote} from '../../src/quote/PendingQuote';
import {addQuoteToReply} from '../../src/quote/quoteActions';
import {readVoiceQuote} from '../../src/quote/VoiceQuote';
import {configureMattermostStore} from '../../src/utils/MattermostStore';
import type {MattermostState} from '../../src/types/mattermost-webapp';

const audioPost = {id: 'audio-1', root_id: '', channel_id: 'channel-1', user_id: 'other', type: 'custom_voice_message', message: '', file_ids: ['file-1'], props: {voice_duration: 60}} as unknown as Post;
const reply = {id: 'reply-1', root_id: 'audio-1', channel_id: 'channel-1', type: '', message: 'ok', props: {voice_quote_post_id: 'audio-1', voice_quote_seconds: 42}} as unknown as Post;

let posts: Record<string, Post>;
const dispatch = vi.fn();
const play = vi.fn(async () => undefined);

function listenUntil(seconds: number): HTMLAudioElement {
  const audio = screen.getByLabelText('Mensagem de voz') as HTMLAudioElement;
  audio.currentTime = seconds;
  fireEvent.timeUpdate(audio);
  return audio;
}

function openMenu(): void {
  fireEvent.click(screen.getByRole('button', {name: 'Mais opções do áudio'}));
}

function replyFromMenu(): void {
  openMenu();
  fireEvent.click(screen.getByRole('menuitem', {name: /Responder trecho do áudio/}));
}

describe('quoting a moment of an audio', () => {
  beforeEach(() => {
    posts = {'audio-1': audioPost, 'reply-1': reply};
    const state = (): MattermostState => ({entities: {posts: {posts}}, views: {rhs: {selectedPostId: 'audio-1'}}});
    configureMattermostStore({getState: state, dispatch, subscribe: () => () => undefined});
    window.ProductApi = {selectRhsPost: (postId) => ({open: postId})};
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
  });

  afterEach(() => {
    act(() => { setPendingQuote(null); });
    cleanup();
    window.history.pushState({}, '', '/');
  });

  it('offers the reply only after the audio has started', () => {
    render(<VoiceMessagePost post={audioPost} />);
    openMenu();
    expect((screen.getByRole('menuitem', {name: /Responder trecho do áudio/}) as HTMLButtonElement).disabled).toBe(true);
    listenUntil(5);
    expect((screen.getByRole('menuitem', {name: /Responder trecho do áudio/}) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole('menuitem', {name: /Responder trecho do áudio/}).textContent).toContain('00:05');
  });

  it('opens the thread, shows the moment above its reply box and adds it to the reply', () => {
    render(<>
      <VoiceMessagePost post={audioPost} />
      <div id="post-create" className="post-create__container" data-testid="channel"><VoiceQuoteBanner /></div>
      <div id="rhsContainer"><div className="post-create__container" data-testid="thread"><VoiceQuoteBanner /></div></div>
    </>);
    listenUntil(42.37);
    replyFromMenu();

    expect(dispatch).toHaveBeenCalledWith({open: 'audio-1'});
    expect(screen.getByTestId('thread').textContent).toContain('Respondendo ao trecho 00:42');
    expect(screen.getByTestId('channel').textContent).toBe('');

    let sent: Post | undefined;
    act(() => { sent = addQuoteToReply({root_id: 'audio-1', message: 'ok', props: {other: 1}} as unknown as Post).post; });
    expect(sent?.props).toEqual({other: 1, voice_quote_post_id: 'audio-1', voice_quote_seconds: 42.3});
    expect(screen.getByTestId('thread').textContent).toBe('');
  });

  it('does not open the sidebar when the thread is already open in the Threads view', () => {
    const rootId = 'abcdefghijklmnopqrstuvwxy1';
    posts['audio-1'] = {...audioPost, root_id: rootId};
    window.history.pushState({}, '', `/team/threads/${rootId}`);
    render(<VoiceMessagePost post={posts['audio-1']} />);
    listenUntil(3);
    replyFromMenu();

    expect(dispatch).not.toHaveBeenCalled();
    expect(getPendingQuote(rootId)?.seconds).toBe(3);
  });

  it('leaves replies in other threads unchanged and can be canceled', () => {
    render(<div id="rhsContainer"><div className="post-create__container"><VoiceQuoteBanner /></div></div>);
    act(() => { setPendingQuote({postId: 'audio-1', rootId: 'audio-1', seconds: 1}); });
    const other = {root_id: 'other', props: {}} as unknown as Post;
    expect(addQuoteToReply(other).post).toBe(other);

    fireEvent.click(screen.getByRole('button', {name: 'Não citar o trecho'}));
    expect(getPendingQuote('audio-1')).toBeNull();
  });

  it('plays the original audio from the quoted moment', () => {
    render(<><VoiceMessagePost post={audioPost} /><VoiceQuoteAttachment postId="reply-1" /></>);
    fireEvent.click(screen.getByRole('button', {name: 'Trecho 00:42'}));

    expect((screen.getByLabelText('Mensagem de voz') as HTMLAudioElement).currentTime).toBe(42);
    expect(play).toHaveBeenCalledOnce();
    expect(screen.queryByLabelText('Áudio citado')).toBeNull();
  });

  it('plays the moment in the reply when the original is not on screen', () => {
    render(<VoiceQuoteAttachment postId="reply-1" />);
    fireEvent.click(screen.getByRole('button', {name: 'Trecho 00:42'}));

    expect((screen.getByLabelText('Áudio citado') as HTMLAudioElement).currentTime).toBe(42);
    expect(play).toHaveBeenCalledOnce();
  });

  it('shows only the time when the original audio was deleted', () => {
    posts['audio-1'] = {...audioPost, state: 'DELETED'} as Post;
    render(<VoiceQuoteAttachment postId="reply-1" />);
    expect(screen.getByText('Trecho 00:42')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the quote in a voice reply and ignores invalid ones', () => {
    render(<VoiceMessagePost post={{...audioPost, id: 'audio-2', props: reply.props} as Post} />);
    expect(screen.getByRole('button', {name: 'Trecho 00:42'})).toBeTruthy();

    for (const props of [{}, {voice_quote_post_id: 'x'}, {voice_quote_post_id: 'x', voice_quote_seconds: '1'}, {voice_quote_post_id: 1, voice_quote_seconds: 1}, {voice_quote_post_id: 'x', voice_quote_seconds: -1}]) {
      expect(readVoiceQuote({props} as unknown as Post)).toBeNull();
    }
  });
});
