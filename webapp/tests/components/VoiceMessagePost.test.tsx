import React from 'react';
import {readFileSync} from 'node:fs';
import {cleanup, render, screen} from '@testing-library/react';
import {afterEach, describe, expect, it, vi} from 'vitest';
import type {Post} from '@mattermost/types/posts';
import VoiceMessagePost from '../../src/components/VoiceMessagePost';

vi.mock('../../src/api/voiceApi', () => ({
  getVoiceFileURL: (fileId: string) => `/api/v4/files/${fileId}`,
}));

afterEach(cleanup);

describe('VoiceMessagePost', () => {
  it('renders the custom audio player when the file ID is stored in post props', () => {
    const post = {
      props: {voice_file_id: 'voice-file-1'},
      file_ids: [],
      message: '',
    } as unknown as Post;
    const {container} = render(<VoiceMessagePost post={post} />);

    expect(screen.getByLabelText('Mensagem de voz').getAttribute('src')).toBe('/api/v4/files/voice-file-1');
    expect(container.querySelectorAll('audio')).toHaveLength(1);
    expect(screen.getByRole('button', {name: 'Reproduzir áudio'})).toBeTruthy();
    expect(screen.getByRole('button', {name: 'Velocidade 1x'})).toBeTruthy();
    expect(screen.getByRole('link', {name: 'Baixar áudio'}).getAttribute('href')).toBe('/api/v4/files/voice-file-1');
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
});
