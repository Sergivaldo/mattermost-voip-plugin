import React from 'react';
import {act, cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {afterEach, describe, expect, it, vi} from 'vitest';
import VoiceAudioPlayer from '../../src/components/VoiceAudioPlayer';

const OriginalAudioContext = globalThis.AudioContext;
const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

class MockAudioContext {
  async decodeAudioData(): Promise<AudioBuffer> {
    const samples = new Float32Array(96);
    samples.fill(0.1, 0, 48);
    samples.fill(1, 48);
    return {
      length: samples.length,
      numberOfChannels: 1,
      getChannelData: () => samples,
    } as unknown as AudioBuffer;
  }

  close = vi.fn(async () => undefined);
}

function useMockAudioContext(): void {
  Object.defineProperty(globalThis, 'AudioContext', {configurable: true, value: MockAudioContext});
}

afterEach(() => {
  cleanup();
  Object.defineProperty(globalThis, 'AudioContext', {configurable: true, value: OriginalAudioContext});
  Object.defineProperty(URL, 'createObjectURL', {configurable: true, value: originalCreateObjectURL});
  Object.defineProperty(URL, 'revokeObjectURL', {configurable: true, value: originalRevokeObjectURL});
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('VoiceAudioPlayer', () => {
  it('shows a preview waveform before playback starts', async () => {
    useMockAudioContext();
    const decode = vi.spyOn(MockAudioContext.prototype, 'decodeAudioData');
    const {container} = render(<VoiceAudioPlayer src="blob:voice-preview" audioBlob={new Blob(['sample'])} ariaLabel="Prévia" />);
    const audio = screen.getByLabelText('Prévia') as HTMLAudioElement;
    Object.defineProperty(audio, 'play', {configurable: true, value: vi.fn(async () => undefined)});

    const waveform = container.querySelector('.MattermostVoiceMessages-messageWaveform') as HTMLElement;
    expect(audio.preload).toBe('none');
    await waitFor(() => expect(waveform.querySelectorAll('i')).toHaveLength(48));
    expect(decode).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', {name: 'Reproduzir áudio'}));

    const bars = waveform.querySelectorAll('i');
    expect(bars[0].style.getPropertyValue('--bar-height')).not.toBe(bars[47].style.getPropertyValue('--bar-height'));
    expect(waveform.classList.contains('is-playing')).toBe(false);
  });

  it('downloads a received audio once on play and reuses the local object URL', async () => {
    useMockAudioContext();
    const fetchMock = vi.fn(async () => ({ok: true, blob: async () => new Blob(['received audio'])} as Response));
    vi.stubGlobal('fetch', fetchMock);
    const createObjectURL = vi.fn(() => 'blob:cached-audio');
    Object.defineProperty(URL, 'createObjectURL', {configurable: true, value: createObjectURL});
    Object.defineProperty(URL, 'revokeObjectURL', {configurable: true, value: vi.fn()});
    const {container} = render(<VoiceAudioPlayer src="/api/v4/files/file-1" ariaLabel="Mensagem recebida" />);
    const audio = screen.getByLabelText('Mensagem recebida') as HTMLAudioElement;
    const play = vi.fn(async () => undefined);
    Object.defineProperty(audio, 'play', {configurable: true, value: play});
    Object.defineProperty(audio, 'load', {configurable: true, value: vi.fn()});

    expect(audio.getAttribute('src')).toBe('/api/v4/files/file-1');
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', {name: 'Reproduzir áudio'}));
    await waitFor(() => expect(play).toHaveBeenCalledOnce());
    await waitFor(() => expect(container.querySelectorAll('.MattermostVoiceMessages-messageWaveform i')).toHaveLength(48));
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(createObjectURL).toHaveBeenCalledOnce();

    fireEvent.pause(audio);
    fireEvent.click(screen.getByRole('button', {name: 'Reproduzir áudio'}));
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('cancels an in-flight audio download when the player is removed', () => {
    let requestSignal: AbortSignal | undefined;
    vi.stubGlobal('fetch', vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      requestSignal = init?.signal as AbortSignal;
      return new Promise<Response>(() => undefined);
    }));
    const {unmount} = render(<VoiceAudioPlayer src="/api/v4/files/file-2" ariaLabel="Mensagem recebida" />);
    fireEvent.click(screen.getByRole('button', {name: 'Reproduzir áudio'}));

    unmount();

    expect(requestSignal?.aborted).toBe(true);
  });

  it('shows loading while audio is fetched and clears it when playback begins', async () => {
    let resolveFetch!: (response: Response) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => { resolveFetch = resolve; })));
    const {container} = render(<VoiceAudioPlayer src="/api/v4/files/file-loading" ariaLabel="Áudio carregando" />);
    const audio = screen.getByLabelText('Áudio carregando') as HTMLAudioElement;
    Object.defineProperty(URL, 'createObjectURL', {configurable: true, value: vi.fn(() => 'blob:loaded')});
    Object.defineProperty(audio, 'load', {configurable: true, value: vi.fn()});
    Object.defineProperty(audio, 'play', {configurable: true, value: vi.fn(async () => undefined)});

    fireEvent.click(screen.getByRole('button', {name: 'Reproduzir áudio'}));
    expect(screen.getByRole('status').getAttribute('aria-label')).toBe('Carregando áudio');
    expect(container.querySelector('.MattermostVoiceMessages-progressIndicator')).toBeTruthy();

    await act(async () => {
      resolveFetch({ok: true, blob: async () => new Blob(['audio'])} as Response);
    });
    await waitFor(() => expect(container.querySelector('[role="status"]')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows a playback error when audio cannot be fetched', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ok: false, blob: async () => new Blob()} as Response)));
    render(<VoiceAudioPlayer src="/api/v4/files/file-error" ariaLabel="Áudio indisponível" />);

    fireEvent.click(screen.getByRole('button', {name: 'Reproduzir áudio'}));

    expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível reproduzir o áudio');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('advances the listened progress and changes playback speed', async () => {
    useMockAudioContext();
    const {container} = render(<VoiceAudioPlayer src="blob:voice-preview" audioBlob={new Blob(['sample'])} ariaLabel="Prévia" />);
    const audio = screen.getByLabelText('Prévia') as HTMLAudioElement;
    Object.defineProperty(audio, 'play', {configurable: true, value: vi.fn(async () => undefined)});
    Object.defineProperty(audio, 'duration', {configurable: true, value: 10});
    Object.defineProperty(audio, 'currentTime', {configurable: true, writable: true, value: 5});

    fireEvent.loadedMetadata(audio);
    fireEvent.timeUpdate(audio);
    fireEvent.click(screen.getByRole('button', {name: 'Reproduzir áudio'}));
    await waitFor(() => expect(container.querySelectorAll('.MattermostVoiceMessages-messageWaveform i')).toHaveLength(48));
    expect(screen.getByRole('slider', {name: 'Progresso do áudio'}).getAttribute('aria-valuenow')).toBe('5');
    expect(screen.getByText('00:05')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', {name: 'Velocidade 1x'}));
    expect(audio.playbackRate).toBe(1.5);
    expect(screen.getByRole('button', {name: 'Velocidade 1.5x'})).toBeTruthy();
  });

  it('seeks by clicking the waveform and using the arrow keys', async () => {
    useMockAudioContext();
    const {container} = render(<VoiceAudioPlayer src="blob:voice-preview" audioBlob={new Blob(['sample'])} ariaLabel="Prévia" />);
    const audio = screen.getByLabelText('Prévia') as HTMLAudioElement;
    Object.defineProperty(audio, 'duration', {configurable: true, value: 10});
    Object.defineProperty(audio, 'currentTime', {configurable: true, writable: true, value: 0});
    fireEvent.loadedMetadata(audio);
    await waitFor(() => expect(screen.getByRole('slider', {name: 'Progresso do áudio'}).getAttribute('aria-valuemax')).toBe('10'));

    const waveform = container.querySelector('.MattermostVoiceMessages-messageWaveform') as HTMLElement;
    waveform.getBoundingClientRect = () => ({left: 100, right: 300, top: 0, bottom: 32, width: 200, height: 32, x: 100, y: 0, toJSON: () => ({})});
    fireEvent.click(waveform, {clientX: 150});
    expect(audio.currentTime).toBe(2.5);
    fireEvent.timeUpdate(audio);

    fireEvent.keyDown(waveform, {key: 'ArrowRight'});
    expect(audio.currentTime).toBe(7.5);
    fireEvent.timeUpdate(audio);
    fireEvent.keyDown(waveform, {key: 'ArrowLeft'});
    expect(audio.currentTime).toBe(2.5);
  });

  it('uses Mattermost play and pause icons without animating the waveform', async () => {
    useMockAudioContext();
    const {container} = render(<VoiceAudioPlayer src="blob:voice-preview" audioBlob={new Blob(['sample'])} ariaLabel="Prévia" />);
    const audio = screen.getByLabelText('Prévia') as HTMLAudioElement;
    const play = vi.fn(async () => undefined);
    Object.defineProperty(audio, 'play', {configurable: true, value: play});

    expect(container.querySelectorAll('.MattermostVoiceMessages-messageWaveform i')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', {name: 'Reproduzir áudio'}));
    await waitFor(() => expect(play).toHaveBeenCalledOnce());
    await waitFor(() => expect(container.querySelectorAll('.MattermostVoiceMessages-messageWaveform i')).toHaveLength(48));
    act(() => { fireEvent.play(audio); });

    expect(screen.getByRole('button', {name: 'Pausar áudio'})).toBeTruthy();
    expect(container.querySelector('.MattermostVoiceMessages-playButton .icon-pause')).toBeTruthy();
    expect(container.querySelector('.MattermostVoiceMessages-messageWaveform')?.classList.contains('is-playing')).toBe(false);
  });

  it('pauses another voice message when playback starts', () => {
    const {unmount} = render(<>
      <VoiceAudioPlayer src="blob:first" audioBlob={new Blob(['first'])} ariaLabel="Primeira" />
      <VoiceAudioPlayer src="blob:second" audioBlob={new Blob(['second'])} ariaLabel="Segunda" />
    </>);
    const first = screen.getByLabelText('Primeira') as HTMLAudioElement;
    const second = screen.getByLabelText('Segunda') as HTMLAudioElement;
    const pause = vi.fn();
    Object.defineProperty(first, 'pause', {configurable: true, value: pause});

    fireEvent.play(first);
    fireEvent.play(second);

    expect(pause).toHaveBeenCalledOnce();
    unmount();
  });

  it('falls back to a progress bar if the audio cannot be decoded', async () => {
    const decodeAudioData = vi.fn(async (): Promise<AudioBuffer> => {
      throw new Error('Unsupported audio');
    });
    class BrokenAudioContext extends MockAudioContext {
      decodeAudioData = decodeAudioData;
    }
    Object.defineProperty(globalThis, 'AudioContext', {configurable: true, value: BrokenAudioContext});
    const {container} = render(<VoiceAudioPlayer src="blob:unknown" audioBlob={new Blob(['sample'])} ariaLabel="Prévia" />);
    const audio = screen.getByLabelText('Prévia') as HTMLAudioElement;
    Object.defineProperty(audio, 'play', {configurable: true, value: vi.fn(async () => undefined)});

    await waitFor(() => expect(decodeAudioData).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole('button', {name: 'Reproduzir áudio'}));
    await waitFor(() => expect(decodeAudioData).toHaveBeenCalledOnce());
    await waitFor(() => expect(container.querySelector('.MattermostVoiceMessages-staticProgress')).toBeTruthy());
  });
});
