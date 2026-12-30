import React from 'react';
import {readFileSync} from 'node:fs';
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {Post} from '@mattermost/types/posts';
import VoiceMessagePost from '../../src/components/VoiceMessagePost';
import {configurePlayedMessages} from '../../src/utils/PlayedMessages';

vi.mock('../../src/api/voiceApi', () => ({
  getVoiceFileURL: (fileId: string) => `/api/v4/files/${fileId}`,
}));

beforeEach(() => {
  localStorage.clear();
  configurePlayedMessages(() => 'me');
});

afterEach(cleanup);

describe('VoiceMessagePost', () => {
  it('renders the custom audio player when the file ID is stored in post props', () => {
    const post = {
      user_id: 'me',
      props: {voice_file_id: 'voice-file-1'},
      file_ids: [],
      message: '',
    } as unknown as Post;
    const {container} = render(<VoiceMessagePost post={post} />);

    expect(screen.getByLabelText('Mensagem de voz').getAttribute('src')).toBe('/api/v4/files/voice-file-1');
    expect(container.querySelectorAll('audio')).toHaveLength(1);
    expect(screen.getByRole('button', {name: 'Reproduzir áudio'})).toBeTruthy();
    expect(screen.getByRole('button', {name: 'Velocidade 1x'})).toBeTruthy();
    fireEvent.click(screen.getByRole('button', {name: 'Mais opções do áudio'}));
    expect(screen.getByRole('menuitem', {name: 'Baixar áudio'}).getAttribute('href')).toBe('/api/v4/files/voice-file-1');
    expect(container.querySelector('.MattermostVoiceMessages-staticProgress')).toBeTruthy();
  });

  it('continues playing messages created with file_ids', () => {
    const post = {props: {}, file_ids: ['legacy-file-id'], message: ''} as unknown as Post;
    render(<VoiceMessagePost post={post} />);

    expect(screen.getByLabelText('Mensagem de voz').getAttribute('src')).toBe('/api/v4/files/legacy-file-id');
  });

  it('shows the unavailable state if the post has no audio file ID', () => {
    const post = {props: {}, file_ids: [], message: ''} as unknown as Post;
    render(<VoiceMessagePost post={post} />);

    expect(screen.getByText('Áudio indisponível.')).toBeTruthy();
    expect(screen.queryByLabelText('Mensagem de voz')).toBeNull();
  });

  it('hides Mattermost native attachment list when custom voice post is rendered', () => {
    const post = {
      props: {voice_file_id: 'voice-file-1'},
      file_ids: ['voice-file-1'],
      message: '',
    } as unknown as Post;
    render(<VoiceMessagePost post={post} />);

    expect(screen.getByLabelText('Mensagem de voz').getAttribute('src')).toBe('/api/v4/files/voice-file-1');
    const styles = readFileSync('src/styles/voice-message.css', 'utf8');
    expect(styles).toMatch(/\.post__body:has\(\.MattermostVoiceMessages-post\)\s+\[data-testid='fileAttachmentList'\]/);
    expect(styles).toMatch(/\.post__body:has\(\.MattermostVoiceMessages-post\)\s+\.post-image__columns/);
    expect(styles).toMatch(/\.post__body:has\(\.MattermostVoiceMessages-post\)\s+\.file-view--single/);
  });

  it('marks a message as played in every place it is shown once playback starts', () => {
    const post = {id: 'post-1', user_id: 'other', props: {}, file_ids: ['file-1'], message: ''} as unknown as Post;
    render(<><VoiceMessagePost post={post} /><VoiceMessagePost post={post} /></>);
    const unplayed = screen.getAllByRole('button', {name: 'Reproduzir áudio não ouvido'});
    expect(unplayed).toHaveLength(2);
    expect(unplayed[0].classList.contains('is-unplayed')).toBe(true);
    expect(document.querySelectorAll('.MattermostVoiceMessages-messagePlayer.is-unplayed')).toHaveLength(2);

    fireEvent.playing(screen.getAllByLabelText('Mensagem de voz')[0]);

    const played = screen.getAllByRole('button', {name: 'Reproduzir áudio'});
    expect(played).toHaveLength(2);
    expect(played.every((button) => button.classList.contains('is-played'))).toBe(true);
    expect(document.querySelector('.MattermostVoiceMessages-messagePlayer.is-unplayed')).toBeNull();
  });

  it('keeps a message unplayed when playback was requested but did not start', () => {
    const post = {id: 'post-1', user_id: 'other', props: {}, file_ids: ['file-1'], message: ''} as unknown as Post;
    render(<VoiceMessagePost post={post} />);
    fireEvent.play(screen.getByLabelText('Mensagem de voz'));
    fireEvent.pause(screen.getByLabelText('Mensagem de voz'));

    expect(screen.getByRole('button', {name: 'Reproduzir áudio não ouvido'})).toBeTruthy();
  });

  it('shows own messages as played', () => {
    const post = {id: 'post-1', user_id: 'me', props: {}, file_ids: ['file-1'], message: ''} as unknown as Post;
    render(<VoiceMessagePost post={post} />);

    expect(screen.getByRole('button', {name: 'Reproduzir áudio'}).classList.contains('is-played')).toBe(true);
  });

  it('updates when the message is played in another tab', () => {
    const post = {id: 'post-1', user_id: 'other', props: {}, file_ids: ['file-1'], message: ''} as unknown as Post;
    render(<VoiceMessagePost post={post} />);
    localStorage.setItem('junior.sergivaldo.mattermost-voice-messages:played:me', '["post-1"]');
    act(() => { window.dispatchEvent(new StorageEvent('storage')); });

    expect(screen.getByRole('button', {name: 'Reproduzir áudio'})).toBeTruthy();
  });

  it('plays the attached file even if the props point to another one', () => {
    const post = {props: {voice_file_id: 'other-file'}, file_ids: ['file-1'], message: ''} as unknown as Post;
    render(<VoiceMessagePost post={post} />);

    expect(screen.getByLabelText('Mensagem de voz').getAttribute('src')).toBe('/api/v4/files/file-1');
  });

  it('returns to the start when playback ends', () => {
    const post = {id: 'post-1', user_id: 'other', props: {voice_duration: 10}, file_ids: ['file-1'], message: ''} as unknown as Post;
    render(<VoiceMessagePost post={post} />);
    const audio = screen.getByLabelText('Mensagem de voz') as HTMLAudioElement;
    audio.currentTime = 10;
    fireEvent.timeUpdate(audio);
    expect(screen.getByRole('slider').getAttribute('aria-valuenow')).toBe('10');

    fireEvent.ended(audio);
    expect(audio.currentTime).toBe(0);
    expect(screen.getByRole('slider').getAttribute('aria-valuenow')).toBe('0');
  });
});
