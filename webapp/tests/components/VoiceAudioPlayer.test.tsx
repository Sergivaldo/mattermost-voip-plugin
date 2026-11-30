import React from 'react';
import {act, cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {afterEach, describe, expect, it, vi} from 'vitest';
import VoiceAudioPlayer from '../../src/components/VoiceAudioPlayer';

const OriginalAudioContext = globalThis.AudioContext;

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
  vi.restoreAllMocks();
});

describe('VoiceAudioPlayer', () => {
  it('draws a static waveform from the real audio samples', async () => {
    useMockAudioContext();
    const {container} = render(<VoiceAudioPlayer src="blob:voice-preview" audioBlob={new Blob(['sample'])} ariaLabel="Prévia" />);

    const waveform = container.querySelector('.MattermostVoiceMessages-messageWaveform') as HTMLElement;
    await waitFor(() => expect(waveform.querySelectorAll('i')).toHaveLength(48));

    const bars = waveform.querySelectorAll('i');
    expect(bars[0].style.getPropertyValue('--bar-height')).not.toBe(bars[47].style.getPropertyValue('--bar-height'));
    expect(waveform.classList.contains('is-playing')).toBe(false);
  });

  it('advances the listened progress and changes playback speed', async () => {
    useMockAudioContext();
    const {container} = render(<VoiceAudioPlayer src="blob:voice-preview" audioBlob={new Blob(['sample'])} ariaLabel="Prévia" />);
    const audio = screen.getByLabelText('Prévia') as HTMLAudioElement;
    Object.defineProperty(audio, 'duration', {configurable: true, value: 10});
    Object.defineProperty(audio, 'currentTime', {configurable: true, writable: true, value: 5});

    fireEvent.loadedMetadata(audio);
    fireEvent.timeUpdate(audio);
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

    await waitFor(() => expect(container.querySelectorAll('.MattermostVoiceMessages-messageWaveform i')).toHaveLength(48));
    fireEvent.click(screen.getByRole('button', {name: 'Reproduzir áudio'}));
    expect(play).toHaveBeenCalledOnce();
    act(() => { fireEvent.play(audio); });

    expect(screen.getByRole('button', {name: 'Pausar áudio'})).toBeTruthy();
    expect(container.querySelector('.MattermostVoiceMessages-playButton .icon-pause')).toBeTruthy();
    expect(container.querySelector('.MattermostVoiceMessages-messageWaveform')?.classList.contains('is-playing')).toBe(false);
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

    await waitFor(() => expect(decodeAudioData).toHaveBeenCalledOnce());
    await waitFor(() => expect(container.querySelector('.MattermostVoiceMessages-staticProgress')).toBeTruthy());
  });
});
