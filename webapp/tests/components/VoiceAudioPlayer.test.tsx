import React from 'react';
import {act, cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import VoiceAudioPlayer from '../../src/components/VoiceAudioPlayer';
import {setPlaybackSpeed, setPlaybackVolume} from '../../src/utils/PlaybackPreferences';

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

const preferencesKey = 'junior.sergivaldo.mattermost-voice-messages:playback';

function storePreferences(value: unknown): void {
  localStorage.setItem(preferencesKey, typeof value === 'string' ? value : JSON.stringify(value));
}

function storedPreferences(): unknown {
  return JSON.parse(localStorage.getItem(preferencesKey) ?? 'null');
}

function renderPlayer(label: string, compact?: boolean): HTMLAudioElement {
  render(<VoiceAudioPlayer src={`/api/v4/files/${label}`} ariaLabel={label} compact={compact} />);
  return screen.getByLabelText(label) as HTMLAudioElement;
}

function useGainAudioContext() {
  const gain = {gain: {value: 1}, connect: vi.fn()};
  const created = vi.fn();
  class CountingAudioContext {
    state = 'running';
    destination = {};
    constructor() { created(); }
    createMediaElementSource = () => ({connect: vi.fn()});
    createGain = () => gain;
    resume = async () => undefined;
    close = async () => undefined;
  }
  Object.defineProperty(globalThis, 'AudioContext', {configurable: true, value: CountingAudioContext});
  return {gain, created};
}

function changeVolume(player: number, value: string): void {
  fireEvent.click(screen.getAllByRole('button', {name: /^Volume \d+%$/})[player]);
  fireEvent.change(screen.getByRole('slider', {name: 'Volume do áudio'}), {target: {value}});
  fireEvent.keyDown(document, {key: 'Escape'});
}

beforeEach(() => {
  // The module keeps the preferences in memory when a write fails, so reset both.
  setPlaybackSpeed(1);
  setPlaybackVolume(100);
  localStorage.clear();
});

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

  it('starts received audio from its URL without waiting for a blob download', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const {container} = render(<VoiceAudioPlayer src="/api/v4/files/file-1" ariaLabel="Mensagem recebida" />);
    const audio = screen.getByLabelText('Mensagem recebida') as HTMLAudioElement;
    const play = vi.fn(async () => undefined);
    Object.defineProperty(audio, 'play', {configurable: true, value: play});
    Object.defineProperty(audio, 'load', {configurable: true, value: vi.fn()});

    expect(audio.getAttribute('src')).toBe('/api/v4/files/file-1');
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', {name: 'Reproduzir áudio'}));
    await waitFor(() => expect(play).toHaveBeenCalledOnce());
    expect(container.querySelector('.MattermostVoiceMessages-staticProgress')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.pause(audio);
    fireEvent.click(screen.getByRole('button', {name: 'Reproduzir áudio'}));
    await waitFor(() => expect(play).toHaveBeenCalledTimes(2));
  });

  it('shows loading while native playback is waiting to start', async () => {
    const {container} = render(<VoiceAudioPlayer src="/api/v4/files/file-loading" ariaLabel="Áudio carregando" />);
    const audio = screen.getByLabelText('Áudio carregando') as HTMLAudioElement;
    let resolvePlay!: () => void;
    Object.defineProperty(audio, 'play', {configurable: true, value: vi.fn(() => new Promise<void>((resolve) => { resolvePlay = resolve; }))});

    fireEvent.click(screen.getByRole('button', {name: 'Reproduzir áudio'}));
    expect(screen.getByRole('status').getAttribute('aria-label')).toBe('Carregando áudio');
    expect(container.querySelector('.MattermostVoiceMessages-progressIndicator')).toBeTruthy();

    await act(async () => { resolvePlay(); });
    await waitFor(() => expect(container.querySelector('[role="status"]')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows a playback error when native playback cannot start', async () => {
    render(<VoiceAudioPlayer src="/api/v4/files/file-error" ariaLabel="Áudio indisponível" />);
    const audio = screen.getByLabelText('Áudio indisponível') as HTMLAudioElement;
    Object.defineProperty(audio, 'play', {configurable: true, value: vi.fn(async () => { throw new Error('Playback failed'); })});

    fireEvent.click(screen.getByRole('button', {name: 'Reproduzir áudio'}));

    expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível reproduzir o áudio');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('preserves stored waveform bars when playback fails', async () => {
    const storedWaveform = Array.from({length: 48}, (_, index) => (index % 2 === 0 ? 64 : 192));
    const {container} = render(
      <VoiceAudioPlayer src="/api/v4/files/file-stored-error" ariaLabel="Áudio com waveform" storedWaveform={storedWaveform} />,
    );
    const audio = screen.getByLabelText('Áudio com waveform') as HTMLAudioElement;
    Object.defineProperty(audio, 'play', {configurable: true, value: vi.fn(async () => { throw new Error('Playback failed'); })});

    fireEvent.click(screen.getByRole('button', {name: 'Reproduzir áudio'}));

    expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível reproduzir o áudio');
    expect(container.querySelectorAll('.MattermostVoiceMessages-messageWaveform i')).toHaveLength(48);
    expect(container.querySelector('.MattermostVoiceMessages-staticProgress')).toBeNull();
  });

  it('does not show an error when playback startup is aborted', async () => {
    render(<VoiceAudioPlayer src="/api/v4/files/file-aborted" ariaLabel="Áudio interrompido" />);
    const audio = screen.getByLabelText('Áudio interrompido') as HTMLAudioElement;
    Object.defineProperty(audio, 'play', {
      configurable: true,
      value: vi.fn(async () => { throw new DOMException('Playback aborted', 'AbortError'); }),
    });

    fireEvent.click(screen.getByRole('button', {name: 'Reproduzir áudio'}));

    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('ignores duplicate play clicks while native playback is still starting', async () => {
    render(<VoiceAudioPlayer src="/api/v4/files/file-pending" ariaLabel="Áudio iniciando" />);
    const audio = screen.getByLabelText('Áudio iniciando') as HTMLAudioElement;
    let resolvePlay!: () => void;
    const play = vi.fn(() => new Promise<void>((resolve) => { resolvePlay = resolve; }));
    Object.defineProperty(audio, 'play', {configurable: true, value: play});

    const playButton = screen.getByRole('button', {name: 'Reproduzir áudio'});
    fireEvent.click(playButton);
    fireEvent.click(playButton);
    expect(play).toHaveBeenCalledOnce();

    await act(async () => { resolvePlay(); });
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
  });

  it('ignores non-finite streaming durations and keeps stored duration', () => {
    render(<VoiceAudioPlayer src="/api/v4/files/file-stream" ariaLabel="Áudio streaming" storedDuration={14} />);
    const audio = screen.getByLabelText('Áudio streaming') as HTMLAudioElement;

    Object.defineProperty(audio, 'duration', {configurable: true, value: Number.POSITIVE_INFINITY});
    fireEvent.loadedMetadata(audio);
    fireEvent.durationChange(audio);

    expect(screen.getByText('00:14')).toBeTruthy();
    expect(screen.getByRole('slider', {name: 'Progresso do áudio'}).getAttribute('aria-valuemax')).toBe('14');

    Object.defineProperty(audio, 'duration', {configurable: true, value: Number.NaN});
    fireEvent.durationChange(audio);

    expect(screen.getByText('00:14')).toBeTruthy();
    expect(screen.getByRole('slider', {name: 'Progresso do áudio'}).getAttribute('aria-valuemax')).toBe('14');
  });

  it('updates progress CSS variables on timeupdate without re-rendering when the second has not changed', () => {
    const storedWaveform = Array.from({length: 48}, () => 128);
    const {container} = render(
      <VoiceAudioPlayer src="/api/v4/files/file-progress" ariaLabel="Áudio progresso" storedDuration={10} storedWaveform={storedWaveform} />,
    );
    const audio = screen.getByLabelText('Áudio progresso') as HTMLAudioElement;
    let currentTime = 1.2;
    Object.defineProperty(audio, 'currentTime', {configurable: true, get: () => currentTime, set: (v: number) => { currentTime = v; }});

    fireEvent.timeUpdate(audio);
    const bars = container.querySelectorAll('.MattermostVoiceMessages-messageWaveform i');
    expect(bars).toHaveLength(48);
    expect((bars[0] as HTMLElement).style.getPropertyValue('--bar-progress')).toBe('100%');
    expect((bars[5] as HTMLElement).style.getPropertyValue('--bar-progress')).not.toBe('100%');
    expect(screen.getByText('00:01')).toBeTruthy();

    const timeNode = screen.getByText('00:01');
    const firstBar = bars[0];
    currentTime = 1.8;
    fireEvent.timeUpdate(audio);

    expect((firstBar as HTMLElement).style.getPropertyValue('--bar-progress')).toBe('100%');
    expect((bars[7] as HTMLElement).style.getPropertyValue('--bar-progress')).toBe('100%');
    expect((bars[8] as HTMLElement).style.getPropertyValue('--bar-progress')).not.toBe('0%');
    expect(container.querySelector('.MattermostVoiceMessages-audioTime')).toBe(timeNode);
    expect(container.querySelectorAll('.MattermostVoiceMessages-messageWaveform i')[0]).toBe(firstBar);
  });

  it('keeps active playback state when stored props receive new references for the same src', () => {
    const firstWaveform = Array.from({length: 48}, () => 128);
    const {rerender} = render(
      <VoiceAudioPlayer src="/api/v4/files/file-rerender" ariaLabel="Áudio ativo" storedDuration={10} storedWaveform={firstWaveform} />,
    );
    const audio = screen.getByLabelText('Áudio ativo') as HTMLAudioElement;
    Object.defineProperty(audio, 'currentTime', {configurable: true, writable: true, value: 3});

    fireEvent.play(audio);
    fireEvent.timeUpdate(audio);
    expect(screen.getByRole('button', {name: 'Pausar áudio'})).toBeTruthy();
    expect(screen.getByText('00:03')).toBeTruthy();

    const updatedWaveform = Array.from({length: 48}, () => 128);
    rerender(
      <VoiceAudioPlayer src="/api/v4/files/file-rerender" ariaLabel="Áudio ativo" storedDuration={10} storedWaveform={updatedWaveform} />,
    );

    expect(screen.getByRole('button', {name: 'Pausar áudio'})).toBeTruthy();
    expect(screen.getByText('00:03')).toBeTruthy();
    expect(screen.getByRole('slider', {name: 'Progresso do áudio'}).getAttribute('aria-valuenow')).toBe('3');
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

  it('supports pointer dragging and prevents page scroll on arrow keys', () => {
    render(<VoiceAudioPlayer src="/api/v4/files/file-drag" ariaLabel="Áudio arrastável" storedDuration={10} />);
    const audio = screen.getByLabelText('Áudio arrastável') as HTMLAudioElement;
    Object.defineProperty(audio, 'currentTime', {configurable: true, writable: true, value: 0});
    const waveform = screen.getByRole('slider', {name: 'Progresso do áudio'});
    waveform.getBoundingClientRect = () => ({left: 0, right: 200, top: 0, bottom: 32, width: 200, height: 32, x: 0, y: 0, toJSON: () => ({})});

    fireEvent.pointerDown(waveform, {button: 0, clientX: 50, pointerId: 1});
    expect(audio.currentTime).toBe(2.5);
    fireEvent.pointerMove(waveform, {clientX: 150, pointerId: 1});
    expect(audio.currentTime).toBe(7.5);
    fireEvent.pointerUp(waveform, {pointerId: 1});

    const arrowEvent = new KeyboardEvent('keydown', {key: 'ArrowLeft', bubbles: true, cancelable: true});
    waveform.dispatchEvent(arrowEvent);
    expect(arrowEvent.defaultPrevented).toBe(true);
    expect(audio.currentTime).toBe(2.5);
  });

  it('applies a seek made before metadata loads once loadedmetadata fires', () => {
    render(<VoiceAudioPlayer src="/api/v4/files/file-pending-seek" ariaLabel="Áudio pré-seek" storedDuration={20} />);
    const audio = screen.getByLabelText('Áudio pré-seek') as HTMLAudioElement;
    let storedTime = 0;
    Object.defineProperty(audio, 'readyState', {configurable: true, value: 0});
    Object.defineProperty(audio, 'currentTime', {
      configurable: true,
      get: () => storedTime,
      set: (value: number) => {
        if (audio.readyState > 0) storedTime = value;
      },
    });

    const waveform = screen.getByRole('slider', {name: 'Progresso do áudio'});
    waveform.getBoundingClientRect = () => ({left: 0, right: 200, top: 0, bottom: 32, width: 200, height: 32, x: 0, y: 0, toJSON: () => ({})});
    fireEvent.click(waveform, {clientX: 100});
    expect(screen.getByText('00:10')).toBeTruthy();
    expect(storedTime).toBe(0);

    Object.defineProperty(audio, 'readyState', {configurable: true, value: 1});
    fireEvent.loadedMetadata(audio);
    expect(storedTime).toBe(10);
  });

  it('stops click and pointer propagation so interacting with the player does not open Mattermost threads', () => {
    const onPostClick = vi.fn();
    const onPostMouseDown = vi.fn();
    const onPostPointerDown = vi.fn();
    render(
      <div onClick={onPostClick} onMouseDown={onPostMouseDown} onPointerDown={onPostPointerDown}>
        <VoiceAudioPlayer src="/api/v4/files/file-thread-guard" ariaLabel="Áudio sem thread" storedDuration={10} />
      </div>,
    );
    const audio = screen.getByLabelText('Áudio sem thread') as HTMLAudioElement;
    Object.defineProperty(audio, 'currentTime', {configurable: true, writable: true, value: 0});
    const waveform = screen.getByRole('slider', {name: 'Progresso do áudio'});
    waveform.getBoundingClientRect = () => ({left: 0, right: 200, top: 0, bottom: 32, width: 200, height: 32, x: 0, y: 0, toJSON: () => ({})});

    fireEvent.mouseDown(waveform);
    fireEvent.pointerDown(waveform, {button: 0, clientX: 100, pointerId: 1});
    fireEvent.click(waveform, {clientX: 100});
    fireEvent.click(screen.getByText('00:05'));

    expect(audio.currentTime).toBe(5);
    expect(onPostClick).not.toHaveBeenCalled();
    expect(onPostMouseDown).not.toHaveBeenCalled();
    expect(onPostPointerDown).not.toHaveBeenCalled();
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

  it('defaults to 100% volume and supports muting, sliding up to 200% gain boost, and resetting', async () => {
    const gainNode = {gain: {value: 1}, connect: vi.fn()};
    const sourceNode = {connect: vi.fn()};
    const resume = vi.fn(async () => undefined);
    const close = vi.fn(async () => undefined);
    const createMediaElementSource = vi.fn(() => sourceNode);
    let contextState: AudioContextState = 'suspended';

    class GainMockAudioContext {
      get state() { return contextState; }
      destination = {} as AudioDestinationNode;
      createMediaElementSource = createMediaElementSource;
      createGain = vi.fn(() => gainNode);
      resume = resume;
      close = close;
    }
    Object.defineProperty(globalThis, 'AudioContext', {configurable: true, value: GainMockAudioContext});

    const {unmount} = render(<VoiceAudioPlayer src="/api/v4/files/file-volume" ariaLabel="Áudio com volume" storedDuration={10} />);
    const audio = screen.getByLabelText('Áudio com volume') as HTMLAudioElement;
    Object.defineProperty(audio, 'play', {configurable: true, value: vi.fn(async () => undefined)});

    expect(audio.volume).toBe(1);
    const trigger = screen.getByRole('button', {name: 'Volume 100%'});
    expect(createMediaElementSource).not.toHaveBeenCalled();

    fireEvent.click(trigger);
    const slider = screen.getByRole('slider', {name: 'Volume do áudio'}) as HTMLInputElement;
    expect(slider.value).toBe('100');
    expect(slider.max).toBe('200');

    fireEvent.change(slider, {target: {value: '50'}});
    expect(audio.volume).toBe(0.5);
    expect(createMediaElementSource).not.toHaveBeenCalled();

    fireEvent.change(slider, {target: {value: '200'}});
    expect(createMediaElementSource).not.toHaveBeenCalled();
    expect(audio.volume).toBe(1);
    expect(screen.getByRole('button', {name: 'Volume 200%'}).classList.contains('is-boosted')).toBe(true);

    fireEvent.click(screen.getByRole('button', {name: 'Reproduzir áudio'}));
    expect(createMediaElementSource).toHaveBeenCalledOnce();
    expect(gainNode.gain.value).toBe(2);
    expect(audio.volume).toBe(1);
    expect(resume).toHaveBeenCalled();

    fireEvent.change(slider, {target: {value: '50'}});
    expect(createMediaElementSource).toHaveBeenCalledOnce();
    expect(gainNode.gain.value).toBe(0.5);

    fireEvent.click(screen.getByRole('button', {name: 'Silenciar áudio'}));
    expect(gainNode.gain.value).toBe(0);
    fireEvent.click(screen.getByRole('button', {name: 'Ativar som'}));
    expect(gainNode.gain.value).toBe(0.5);

    fireEvent.click(screen.getByRole('button', {name: 'Restaurar volume para 100%'}));
    expect(gainNode.gain.value).toBe(1);

    fireEvent.keyDown(document, {key: 'Escape'});
    expect(screen.queryByRole('dialog', {name: 'Controle de volume'})).toBeNull();

    unmount();
    expect(close).toHaveBeenCalledOnce();
  });

  it('starts with the saved speed and volume', () => {
    storePreferences({speed: 1.5, volume: 60});
    const audio = renderPlayer('Salvo');

    expect(screen.getByRole('button', {name: 'Velocidade 1.5x'})).toBeTruthy();
    expect(screen.getByRole('button', {name: 'Volume 60%'})).toBeTruthy();
    expect(audio.playbackRate).toBe(1.5);
    expect(audio.volume).toBe(0.6);
  });

  it('applies a change to the players already on screen and to the next ones', () => {
    const first = renderPlayer('Primeiro');
    const second = renderPlayer('Segundo');

    fireEvent.click(screen.getAllByRole('button', {name: 'Velocidade 1x'})[0]);
    changeVolume(0, '40');

    expect([first.playbackRate, second.playbackRate]).toEqual([1.5, 1.5]);
    expect([first.volume, second.volume]).toEqual([0.4, 0.4]);
    expect(storedPreferences()).toEqual({speed: 1.5, volume: 40});

    const next = renderPlayer('Terceiro');
    expect(next.playbackRate).toBe(1.5);
    expect(next.volume).toBe(0.4);
  });

  it('follows a change made in another tab', () => {
    const audio = renderPlayer('Outra aba');

    storePreferences({speed: 2, volume: 30});
    act(() => { window.dispatchEvent(new StorageEvent('storage')); });

    expect(audio.playbackRate).toBe(2);
    expect(audio.volume).toBe(0.3);
  });

  it('mutes only the player that was muted and does not save it', () => {
    storePreferences({speed: 1, volume: 80});
    const first = renderPlayer('Primeiro');
    const second = renderPlayer('Segundo');

    changeVolume(0, '0');

    expect(first.volume).toBe(0);
    expect(second.volume).toBe(0.8);
    expect(storedPreferences()).toEqual({speed: 1, volume: 80});

    changeVolume(0, '50');
    expect([first.volume, second.volume]).toEqual([0.5, 0.5]);
    expect(storedPreferences()).toEqual({speed: 1, volume: 50});
  });

  it('ignores the saved volume in the compact player, but not the speed', () => {
    storePreferences({speed: 2, volume: 30});
    const audio = renderPlayer('Prévia compacta', true);

    expect(audio.volume).toBe(1);
    expect(audio.playbackRate).toBe(2);
  });

  it('creates the AudioContext for a saved boost only when the player plays', () => {
    const {gain, created} = useGainAudioContext();
    storePreferences({speed: 1, volume: 150});
    const first = renderPlayer('Primeiro');
    renderPlayer('Segundo');

    expect(created).not.toHaveBeenCalled();
    expect(first.volume).toBe(1);

    Object.defineProperty(first, 'play', {configurable: true, value: vi.fn(async () => undefined)});
    fireEvent.click(screen.getAllByRole('button', {name: 'Reproduzir áudio'})[0]);

    expect(created).toHaveBeenCalledOnce();
    expect(gain.gain.value).toBe(1.5);
  });

  it('boosts a player that is already playing when the volume changes', () => {
    const {gain, created} = useGainAudioContext();
    const audio = renderPlayer('Tocando');
    Object.defineProperty(audio, 'paused', {configurable: true, value: false});

    changeVolume(0, '180');

    expect(created).toHaveBeenCalledOnce();
    expect(gain.gain.value).toBe(1.8);
  });

  it('reapplies the speed after the browser resets it while loading or playing', () => {
    storePreferences({speed: 2, volume: 100});
    const audio = renderPlayer('Recarregado');

    audio.playbackRate = 1;
    fireEvent.loadedMetadata(audio);
    expect(audio.playbackRate).toBe(2);

    audio.playbackRate = 1;
    fireEvent.play(audio);
    expect(audio.playbackRate).toBe(2);
  });

  it('restores the volume in use when unmuting, even if it changed in another player', () => {
    storePreferences({speed: 1, volume: 80});
    render(<><VoiceAudioPlayer src="/a" ariaLabel="A" /><VoiceAudioPlayer src="/b" ariaLabel="B" /></>);
    const first = screen.getByLabelText('A') as HTMLAudioElement;
    changeVolume(0, '0');
    fireEvent.pointerDown(document.body);
    changeVolume(1, '50');
    fireEvent.pointerDown(document.body);
    expect(first.volume).toBe(0);

    fireEvent.click(screen.getByRole('button', {name: 'Volume 0%'}));
    fireEvent.click(screen.getByRole('button', {name: 'Ativar som'}));
    expect(first.volume).toBe(0.5);
    expect(storedPreferences()).toEqual({speed: 1, volume: 50});
  });

  it('keeps the previous volume when the slider is dragged down to zero', () => {
    storePreferences({speed: 1, volume: 80});
    render(<VoiceAudioPlayer src="/a" ariaLabel="A" />);
    fireEvent.click(screen.getByRole('button', {name: 'Volume 80%'}));
    const slider = screen.getByRole('slider', {name: 'Volume do áudio'});
    fireEvent.pointerDown(slider);
    for (const value of ['40', '10', '0']) fireEvent.change(slider, {target: {value}});

    expect((screen.getByLabelText('A') as HTMLAudioElement).volume).toBe(0);
    expect(storedPreferences()).toEqual({speed: 1, volume: 80});
  });

  it('shares one AudioContext between boosted players and closes it with the last one', () => {
    const close = vi.fn(async () => undefined);
    const created = vi.fn();
    vi.stubGlobal('AudioContext', class {
      constructor() { created(); }
      destination = {};
      createMediaElementSource = vi.fn(() => ({connect: vi.fn()}));
      createGain = vi.fn(() => ({gain: {value: 1}, connect: vi.fn(), disconnect: vi.fn()}));
      resume = vi.fn(async () => undefined);
      close = close;
    });
    storePreferences({speed: 1, volume: 150});
    const first = render(<VoiceAudioPlayer src="/a" ariaLabel="A" />);
    const second = render(<VoiceAudioPlayer src="/b" ariaLabel="B" />);
    for (const label of ['A', 'B']) fireEvent.play(screen.getByLabelText(label));
    expect(created).toHaveBeenCalledOnce();

    first.unmount();
    expect(close).not.toHaveBeenCalled();
    second.unmount();
    expect(close).toHaveBeenCalledOnce();
  });
});
