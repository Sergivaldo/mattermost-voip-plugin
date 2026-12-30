import React from 'react';
import {act, cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {readFileSync} from 'node:fs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {Channel} from '@mattermost/types/channels';
import VoiceAttachmentRecorder, {MicrophoneIcon, openVoiceRecorder} from '../../src/components/VoiceAttachmentRecorder';
import {sendVoiceMessage} from '../../src/api/voiceApi';
import {maxRecordingSeconds} from '../../src/recording/MicrophoneRecorder';
import {readAudioMetadata} from '../../src/utils/AudioMetadata';

vi.mock('../../src/api/voiceApi', () => ({sendVoiceMessage: vi.fn()}));

class MockMediaRecorder {
  static isTypeSupported = vi.fn(() => true);
  static emitAudio = true;
  static instance: MockMediaRecorder;
  static stream: MediaStream | undefined;
  static options: MediaRecorderOptions | undefined;
  static timeslice: number | undefined;
  readonly mimeType = 'audio/webm;codecs=opus';
  state: RecordingState = 'inactive';
  ondataavailable: ((event: BlobEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onstop: ((event: Event) => void) | null = null;

  constructor(stream?: MediaStream, options?: MediaRecorderOptions) {
    MockMediaRecorder.instance = this;
    MockMediaRecorder.stream = stream;
    MockMediaRecorder.options = options;
  }

  start(timeslice?: number): void {
    this.state = 'recording';
    MockMediaRecorder.timeslice = timeslice;
  }

  pause(): void {
    this.state = 'paused';
  }

  resume(): void {
    this.state = 'recording';
  }

  stop(): void {
    this.state = 'inactive';
    if (MockMediaRecorder.emitAudio) {
      this.ondataavailable?.({data: new Blob(['voice sample'], {type: this.mimeType})} as BlobEvent);
    }
    this.onstop?.(new Event('stop'));
  }
}

const sendVoiceMessageMock = vi.mocked(sendVoiceMessage);

function setupMedia(): {getUserMedia: ReturnType<typeof vi.fn>; stopTrack: ReturnType<typeof vi.fn>} {
  const stopTrack = vi.fn();
  const stream = {getTracks: () => [{stop: stopTrack}]} as unknown as MediaStream;
  const getUserMedia = vi.fn().mockResolvedValue(stream);
  Object.defineProperty(navigator, 'mediaDevices', {configurable: true, value: {getUserMedia}});
  Object.defineProperty(globalThis, 'MediaRecorder', {configurable: true, value: MockMediaRecorder});
  Object.defineProperty(window, 'isSecureContext', {configurable: true, value: true});
  Object.defineProperty(URL, 'createObjectURL', {configurable: true, value: vi.fn(() => 'blob:voice-preview')});
  Object.defineProperty(URL, 'revokeObjectURL', {configurable: true, value: vi.fn()});
  return {getUserMedia, stopTrack};
}

const channel = {id: 'channel-1'} as Channel;

// Same structure as Mattermost: the icon is mounted only while the upload menu of the composer is open.
function ChannelComposer({channelId = 'channel-1', menuOpen = true}: {channelId?: string; menuOpen?: boolean}): JSX.Element {
  return <div id="post-create" className="post-create__container">
    <VoiceAttachmentRecorder channel={{id: channelId} as Channel} />
    {menuOpen && <MicrophoneIcon />}
  </div>;
}

function ThreadComposer({menuOpen = true}: {menuOpen?: boolean}): JSX.Element {
  return <div id="rhsContainer">
    <div className="post-create__container">
      <VoiceAttachmentRecorder channel={channel} />
      {menuOpen && <MicrophoneIcon />}
    </div>
  </div>;
}

async function startFromMicrophone(): Promise<void> {
  act(() => { openVoiceRecorder({}); });
  await screen.findByRole('button', {name: 'Parar gravação'});
}

describe('VoiceAttachmentRecorder flow', () => {
  let getUserMedia: ReturnType<typeof vi.fn>;
  let stopTrack: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    ({getUserMedia, stopTrack} = setupMedia());
    MockMediaRecorder.isTypeSupported = vi.fn(() => true);
    MockMediaRecorder.emitAudio = true;
    sendVoiceMessageMock.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('starts recording immediately after opening the recorder and advances the timer', async () => {
    vi.useFakeTimers();
    render(<ChannelComposer />);
    act(() => { openVoiceRecorder({}); });

    await act(async () => { await Promise.resolve(); });
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: {autoGainControl: true, echoCancellation: true, noiseSuppression: true},
    });
    expect(MockMediaRecorder.options?.audioBitsPerSecond).toBe(24_000);
    expect(MockMediaRecorder.timeslice).toBe(1000);
    expect(screen.getByRole('button', {name: 'Parar gravação'})).toBeTruthy();
    expect(screen.getByText('00:00')).toBeTruthy();

    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
    expect(screen.getByText('00:01')).toBeTruthy();
  });

  it('opens only the recorder of the clicked thread and sends the audio as a reply', async () => {
    const {container} = render(<><ChannelComposer menuOpen={false} /><ThreadComposer /></>);
    act(() => { openVoiceRecorder({views: {rhs: {selectedPostId: 'root-1'}}}); });
    await screen.findByRole('button', {name: 'Parar gravação'});

    expect(getUserMedia).toHaveBeenCalledOnce();
    expect(container.querySelector('#post-create .MattermostVoiceMessages-recorder')).toBeNull();
    expect(container.querySelector('#rhsContainer .MattermostVoiceMessages-recorder')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', {name: 'Parar gravação'}));
    fireEvent.click(await screen.findByRole('button', {name: 'Enviar áudio'}));
    await waitFor(() => expect(sendVoiceMessageMock).toHaveBeenCalledWith(
      'channel-1', expect.any(Blob), expect.objectContaining({rootId: 'root-1'}),
    ));
    await waitFor(() => expect(container.querySelector('.MattermostVoiceMessages-recorder')).toBeNull());
  });

  it('does not record when the composer cannot be identified', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const {container} = render(<div className="post-create__container">
      <MicrophoneIcon />
      <VoiceAttachmentRecorder channel={channel} />
    </div>);
    act(() => { openVoiceRecorder({}); });

    expect(warn).toHaveBeenCalledOnce();
    expect(container.querySelector('.MattermostVoiceMessages-recorder')).toBeNull();
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('keeps the newly opened menu when the previous one unmounts later', async () => {
    const menus = (channelMenu: boolean): JSX.Element => <><ChannelComposer menuOpen={channelMenu} /><ThreadComposer /></>;
    const {container, rerender} = render(menus(true));
    rerender(menus(false));
    act(() => { openVoiceRecorder({views: {rhs: {selectedPostId: 'root-1'}}}); });
    await screen.findByRole('button', {name: 'Parar gravação'});

    expect(container.querySelector('#rhsContainer .MattermostVoiceMessages-recorder')).toBeTruthy();
  });

  it('moves the current recording to the preview when another one starts', async () => {
    const composers = (menu: 'channel' | 'thread'): JSX.Element =>
      <><ChannelComposer menuOpen={menu === 'channel'} /><ThreadComposer menuOpen={menu === 'thread'} /></>;
    const {container, rerender} = render(composers('channel'));
    await startFromMicrophone();
    rerender(composers('thread'));
    act(() => { openVoiceRecorder({views: {rhs: {selectedPostId: 'root-1'}}}); });

    await waitFor(() => expect(container.querySelector('#rhsContainer .is-recording')).toBeTruthy());
    expect(container.querySelector('#post-create .is-preview audio')).toBeTruthy();
    expect(stopTrack).toHaveBeenCalledOnce();
  });

  it('cancels a recording still waiting for the microphone when another one starts', async () => {
    let grantFirst: ((stream: MediaStream) => void) | undefined;
    const stopFirstTrack = vi.fn();
    getUserMedia.mockReturnValueOnce(new Promise<MediaStream>((resolve) => { grantFirst = resolve; }));
    const composers = (menu: 'channel' | 'thread'): JSX.Element =>
      <><ChannelComposer menuOpen={menu === 'channel'} /><ThreadComposer menuOpen={menu === 'thread'} /></>;
    const {container, rerender} = render(composers('channel'));
    act(() => { openVoiceRecorder({}); });
    rerender(composers('thread'));
    act(() => { openVoiceRecorder({views: {rhs: {selectedPostId: 'root-1'}}}); });
    await screen.findByRole('button', {name: 'Parar gravação'});
    await act(async () => { grantFirst?.({getTracks: () => [{stop: stopFirstTrack}]} as unknown as MediaStream); });

    expect(stopFirstTrack).toHaveBeenCalledOnce();
    expect(container.querySelector('#post-create [role="alert"]')?.textContent).toContain('outra foi iniciada');
    expect(container.querySelector('#rhsContainer .is-recording')).toBeTruthy();
  });

  it('does not restart when the recorder is already open', async () => {
    render(<ChannelComposer />);
    await startFromMicrophone();
    await startFromMicrophone();

    expect(getUserMedia).toHaveBeenCalledOnce();
    expect(stopTrack).not.toHaveBeenCalled();
  });

  it('discards the recording without starting another when the channel changes', async () => {
    const {container, rerender} = render(<ChannelComposer />);
    await startFromMicrophone();
    rerender(<ChannelComposer channelId="channel-2" />);

    await waitFor(() => expect(container.querySelector('.MattermostVoiceMessages-recorder')).toBeNull());
    expect(stopTrack).toHaveBeenCalledOnce();
    expect(getUserMedia).toHaveBeenCalledOnce();
  });

  it('stops recording automatically at the maximum duration', async () => {
    vi.useFakeTimers();
    render(<ChannelComposer />);
    act(() => { openVoiceRecorder({}); });
    await act(async () => { await Promise.resolve(); });

    vi.setSystemTime(Date.now() + maxRecordingSeconds * 1000);
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });

    expect(screen.getByLabelText('Prévia da mensagem de voz')).toBeTruthy();
    expect(stopTrack).toHaveBeenCalledOnce();
  });

  it('shows a circular progress indicator while waiting for microphone access', async () => {
    getUserMedia.mockReturnValue(new Promise(() => undefined));
    const {container} = render(<ChannelComposer />);
    act(() => { openVoiceRecorder({}); });

    const status = await screen.findByRole('status', {name: 'Aguardando o microfone'});
    expect(status.querySelector('.MattermostVoiceMessages-progressIndicator')).toBeTruthy();
    expect(status.textContent).toBe('');
    expect(container.querySelector('.MattermostVoiceMessages-recorder.is-starting')).toBeTruthy();
  });

  it('shows an audio preview after stop and sends it when requested', async () => {
    const {container} = render(<ChannelComposer />);
    await startFromMicrophone();
    fireEvent.click(screen.getByRole('button', {name: 'Parar gravação'}));

    const audio = await screen.findByLabelText('Prévia da mensagem de voz') as HTMLAudioElement;
    expect(audio.src).toBe('blob:voice-preview');
    expect(screen.getByRole('button', {name: 'Enviar áudio'})).toBeTruthy();
    expect(container.querySelector('.MattermostVoiceMessages-composerBanner')?.classList.contains('is-recorder-open')).toBe(true);

    fireEvent.click(screen.getByRole('button', {name: 'Enviar áudio'}));
    await waitFor(() => expect(sendVoiceMessageMock).toHaveBeenCalledWith(
      'channel-1',
      expect.any(Blob),
      expect.objectContaining({signal: expect.any(AbortSignal)}),
    ));
    await waitFor(() => expect(container.querySelector('.MattermostVoiceMessages-composerBanner')).toBeNull());
  });

  it('shows a circular progress indicator while the audio is being sent', async () => {
    let finishSend: (() => void) | undefined;
    sendVoiceMessageMock.mockImplementation(() => new Promise<void>((resolve) => { finishSend = resolve; }));
    const {container} = render(<ChannelComposer />);
    await startFromMicrophone();
    fireEvent.click(screen.getByRole('button', {name: 'Parar gravação'}));
    await screen.findByLabelText('Prévia da mensagem de voz');
    fireEvent.click(screen.getByRole('button', {name: 'Enviar áudio'}));

    const status = await screen.findByRole('status', {name: 'Enviando áudio'});
    expect(status.querySelector('.MattermostVoiceMessages-progressIndicator')).toBeTruthy();
    expect(status.textContent).toBe('');

    finishSend?.();
    await waitFor(() => expect(container.querySelector('.MattermostVoiceMessages-composerBanner')).toBeNull());
  });

  it('aborts an in-flight upload when sending is canceled', async () => {
    let capturedSignal: AbortSignal | undefined;
    sendVoiceMessageMock.mockImplementation((_channelId, _blob, options) => {
      capturedSignal = options?.signal;
      return new Promise<void>(() => undefined);
    });
    const {container} = render(<ChannelComposer />);
    await startFromMicrophone();
    fireEvent.click(screen.getByRole('button', {name: 'Parar gravação'}));
    await screen.findByLabelText('Prévia da mensagem de voz');
    fireEvent.click(screen.getByRole('button', {name: 'Enviar áudio'}));

    await screen.findByRole('status', {name: 'Enviando áudio'});
    expect(capturedSignal?.aborted).toBe(false);

    fireEvent.click(screen.getByRole('button', {name: 'Cancelar envio'}));
    await waitFor(() => expect(container.querySelector('.MattermostVoiceMessages-composerBanner')).toBeNull());
    expect(capturedSignal?.aborted).toBe(true);
  });

  it('discards a recording and stops its microphone tracks', async () => {
    const {container} = render(<ChannelComposer />);
    await startFromMicrophone();
    fireEvent.click(screen.getByRole('button', {name: 'Apagar gravação'}));

    await waitFor(() => expect(container.querySelector('.MattermostVoiceMessages-composerBanner')).toBeNull());
    expect(stopTrack).toHaveBeenCalledOnce();
    expect(sendVoiceMessageMock).not.toHaveBeenCalled();
  });

  it('shows an error when stopping yields no audio data', async () => {
    MockMediaRecorder.emitAudio = false;
    render(<ChannelComposer />);
    await startFromMicrophone();
    fireEvent.click(screen.getByRole('button', {name: 'Parar gravação'}));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Nenhum áudio foi capturado');
    expect(sendVoiceMessageMock).not.toHaveBeenCalled();
  });

  it('keeps the preview available and reports a failed upload', async () => {
    sendVoiceMessageMock.mockRejectedValueOnce(new Error('Falha de rede'));
    render(<ChannelComposer />);
    await startFromMicrophone();
    fireEvent.click(screen.getByRole('button', {name: 'Parar gravação'}));
    await screen.findByLabelText('Prévia da mensagem de voz');
    fireEvent.click(screen.getByRole('button', {name: 'Enviar áudio'}));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Falha de rede');
    expect(alert.previousElementSibling?.classList.contains('MattermostVoiceMessages-recorderControls')).toBe(true);
    expect(screen.getByLabelText('Prévia da mensagem de voz')).toBeTruthy();
    expect(screen.getByRole('button', {name: 'Tentar enviar novamente'})).toBeTruthy();
    expect(screen.getByRole('button', {name: 'Tentar enviar novamente'}).className).toContain('retryButton');
    expect(screen.getByRole('button', {name: 'Cancelar'})).toBeTruthy();
    expect(screen.queryByRole('button', {name: 'Apagar gravação'})).toBeNull();
    expect(screen.queryByRole('button', {name: 'Enviar áudio'})).toBeNull();
  });

  it('retries sending the same recording after an interrupted upload without re-uploading an uploaded file', async () => {
    sendVoiceMessageMock.mockImplementationOnce(async (_channelId, _blob, options) => {
      options?.onUploaded?.('uploaded-file-123');
      throw new Error('O áudio foi enviado, mas a mensagem não foi criada.');
    });
    const {container} = render(<ChannelComposer />);
    await startFromMicrophone();
    fireEvent.click(screen.getByRole('button', {name: 'Parar gravação'}));
    await screen.findByLabelText('Prévia da mensagem de voz');
    fireEvent.click(screen.getByRole('button', {name: 'Enviar áudio'}));
    await screen.findByRole('button', {name: 'Tentar enviar novamente'});

    fireEvent.click(screen.getByRole('button', {name: 'Tentar enviar novamente'}));
    await waitFor(() => expect(sendVoiceMessageMock).toHaveBeenCalledTimes(2));
    expect(sendVoiceMessageMock.mock.calls[1][2]?.uploadedFileId).toBe('uploaded-file-123');
    await waitFor(() => expect(container.querySelector('.MattermostVoiceMessages-composerBanner')).toBeNull());
  });

  it('reports a microphone permission error with a retry action', async () => {
    getUserMedia.mockRejectedValueOnce(new DOMException('Permission denied', 'NotAllowedError'));
    render(<ChannelComposer />);
    act(() => { openVoiceRecorder({}); });

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('O acesso ao microfone foi bloqueado');
    expect(alert.textContent).toContain('Permita o uso do microfone');
    expect(screen.getByRole('button', {name: 'Tentar novamente'})).toBeTruthy();
    expect(screen.getByRole('button', {name: 'Cancelar'})).toBeTruthy();
    expect(screen.queryByRole('button', {name: 'Apagar gravação'})).toBeNull();
    expect(screen.queryByRole('button', {name: 'Enviar áudio'})).toBeNull();
  });

  it('keeps the delete button first and the main action last while recording and in the preview', async () => {
    const {container} = render(<ChannelComposer />);
    await startFromMicrophone();
    const controls = container.querySelector('.MattermostVoiceMessages-recorderControls') as HTMLElement;
    expect(controls.querySelector('.MattermostVoiceMessages-deleteButton')).toBeTruthy();
    expect(controls.querySelector('.MattermostVoiceMessages-stopButton')).toBeTruthy();
    expect(controls.firstElementChild?.classList.contains('MattermostVoiceMessages-deleteButton')).toBe(true);
    expect(controls.lastElementChild?.classList.contains('MattermostVoiceMessages-stopButton')).toBe(true);

    fireEvent.click(screen.getByRole('button', {name: 'Parar gravação'}));
    await screen.findByLabelText('Prévia da mensagem de voz');
    const previewControls = container.querySelector('.MattermostVoiceMessages-recorderControls') as HTMLElement;
    expect(previewControls.firstElementChild?.classList.contains('MattermostVoiceMessages-deleteButton')).toBe(true);
    expect(previewControls.lastElementChild?.classList.contains('MattermostVoiceMessages-sendButton')).toBe(true);
    expect(previewControls.querySelector('.MattermostVoiceMessages-volumeControl, .MattermostVoiceMessages-downloadButton')).toBeNull();

    const styles = readFileSync('src/styles/voice-message.css', 'utf8');
    expect(styles).toMatch(/\.MattermostVoiceMessages-recorderControls\s*\{[^}]*height:\s*36px/s);
    expect(styles).toMatch(/\.MattermostVoiceMessages-waveform\s+i\s*\{[^}]*max-width:\s*2px;[^}]*border-radius:\s*0/s);
    expect(styles).not.toContain('!important');
  });

  it('seeds live waveform metadata during recording so decodeAudioData is skipped on preview', async () => {
    const decodeAudioData = vi.fn();
    const close = vi.fn(async () => undefined);
    const getFloatTimeDomainData = vi.fn((target: Float32Array) => {
      target.fill(0.5);
    });
    vi.stubGlobal('AudioContext', class {
      createMediaStreamSource = vi.fn(() => ({connect: vi.fn()}));
      createAnalyser = vi.fn(() => ({fftSize: 256, getFloatTimeDomainData}));
      decodeAudioData = decodeAudioData;
      close = close;
    });

    render(<ChannelComposer />);
    await startFromMicrophone();
    fireEvent.click(screen.getByRole('button', {name: 'Parar gravação'}));
    await screen.findByLabelText('Prévia da mensagem de voz');

    const sentBlob = await new Promise<Blob>((resolve) => {
      sendVoiceMessageMock.mockImplementationOnce(async (_channelId, blob) => {
        resolve(blob);
      });
      fireEvent.click(screen.getByRole('button', {name: 'Enviar áudio'}));
    });
    const metadata = await readAudioMetadata(sentBlob);

    expect(getFloatTimeDomainData).toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
    expect(decodeAudioData).not.toHaveBeenCalled();
    expect(metadata.waveform).toHaveLength(48);
  });

  it('shows the max recording limit only near the end and updates live waveform bars from microphone levels', async () => {
    vi.useFakeTimers();
    let sampleCall = 0;
    vi.stubGlobal('AudioContext', class {
      createMediaStreamSource = vi.fn(() => ({connect: vi.fn()}));
      createAnalyser = vi.fn(() => ({
        fftSize: 256,
        getFloatTimeDomainData: (target: Float32Array) => {
          sampleCall += 1;
          target.fill(sampleCall === 1 ? 0.0 : 1.0);
        },
      }));
      close = vi.fn(async () => undefined);
    });

    const {container} = render(<ChannelComposer />);
    act(() => { openVoiceRecorder({}); });
    await act(async () => { await Promise.resolve(); });

    expect(container.querySelector('.MattermostVoiceMessages-timerLimit')).toBeNull();

    await act(async () => { await vi.advanceTimersByTimeAsync(150); });
    const waveform = container.querySelector('.MattermostVoiceMessages-waveform') as HTMLElement;
    expect(waveform.classList.contains('has-live-levels')).toBe(true);
    const bars = waveform.querySelectorAll('i');
    expect((bars[bars.length - 1] as HTMLElement).style.getPropertyValue('--bar-height')).toBe('28px');

    vi.setSystemTime(Date.now() + (maxRecordingSeconds - 20) * 1000);
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(container.querySelector('.MattermostVoiceMessages-timerLimit')?.textContent).toBe('/ 05:00');
  });

  it('falls back to default audio constraints when voice constraints are rejected', async () => {
    const rawStream = {getTracks: () => [{stop: stopTrack}]} as unknown as MediaStream;
    getUserMedia
      .mockRejectedValueOnce(new DOMException('Unsupported constraint', 'OverconstrainedError'))
      .mockResolvedValueOnce(rawStream);

    render(<ChannelComposer />);
    await startFromMicrophone();

    expect(getUserMedia).toHaveBeenNthCalledWith(1, {
      audio: {autoGainControl: true, echoCancellation: true, noiseSuppression: true},
    });
    expect(getUserMedia).toHaveBeenNthCalledWith(2, {audio: true});
    expect(MockMediaRecorder.stream).toBe(rawStream);
  });

  it('boosts Safari audio/mp4 bitrate and mic gain when AudioContext is running, and falls back when suspended', async () => {
    MockMediaRecorder.isTypeSupported = vi.fn((mimeType: string) => mimeType === 'audio/mp4');
    const stopBoostedTrack = vi.fn();
    const boostedStream = {getTracks: () => [{stop: stopBoostedTrack}], getAudioTracks: () => [{stop: stopBoostedTrack}]} as unknown as MediaStream;
    const gainNode = {gain: {value: 1}, connect: vi.fn()};
    const compressorNode = {
      threshold: {value: 0},
      knee: {value: 0},
      ratio: {value: 0},
      attack: {value: 0},
      release: {value: 0},
      connect: vi.fn(),
    };
    let contextState: AudioContextState = 'running';
    vi.stubGlobal('AudioContext', class {
      get state() { return contextState; }
      resume = vi.fn(async () => undefined);
      createMediaStreamSource = vi.fn(() => ({connect: vi.fn()}));
      createAnalyser = vi.fn(() => ({fftSize: 256, getFloatTimeDomainData: vi.fn()}));
      createGain = vi.fn(() => gainNode);
      createDynamicsCompressor = vi.fn(() => compressorNode);
      createMediaStreamDestination = vi.fn(() => ({stream: boostedStream}));
      close = vi.fn(async () => undefined);
    });

    const {unmount} = render(<ChannelComposer />);
    await startFromMicrophone();

    expect(MockMediaRecorder.options).toEqual({audioBitsPerSecond: 64_000, mimeType: 'audio/mp4'});
    expect(gainNode.gain.value).toBe(1.6);
    expect(MockMediaRecorder.stream).toBe(boostedStream);

    fireEvent.click(screen.getByRole('button', {name: 'Parar gravação'}));
    await screen.findByLabelText('Prévia da mensagem de voz');
    expect(stopBoostedTrack).toHaveBeenCalledOnce();
    unmount();

    contextState = 'suspended';
    const rawStream = {getTracks: () => [{stop: stopTrack}]} as unknown as MediaStream;
    getUserMedia.mockResolvedValueOnce(rawStream);

    render(<ChannelComposer />);
    await startFromMicrophone();
    expect(MockMediaRecorder.options).toEqual({audioBitsPerSecond: 64_000, mimeType: 'audio/mp4'});
    expect(MockMediaRecorder.stream).toBe(rawStream);
  });

  async function startWithFakeTimers(): Promise<void> {
    vi.useFakeTimers();
    act(() => { openVoiceRecorder({}); });
    await act(async () => { await Promise.resolve(); });
  }

  async function advance(milliseconds: number): Promise<void> {
    await act(async () => { await vi.advanceTimersByTimeAsync(milliseconds); });
  }

  const click = (name: string): boolean => fireEvent.click(screen.getByRole('button', {name}));

  it('pauses and resumes, keeping the recorded time, the timer and the waveform', async () => {
    const {container} = render(<ChannelComposer />);
    await startWithFakeTimers();
    await advance(2000);
    const timer = container.querySelector('.MattermostVoiceMessages-timer');
    const waveform = container.querySelector('.MattermostVoiceMessages-waveform');

    click('Pausar gravação');
    expect(MockMediaRecorder.instance.state).toBe('paused');
    expect(container.querySelector('.MattermostVoiceMessages-recorder.is-paused')).toBeTruthy();
    await advance(10_000);
    expect(timer?.textContent).toBe('00:02');

    click('Retomar gravação');
    expect(MockMediaRecorder.instance.state).toBe('recording');
    expect(container.querySelector('.MattermostVoiceMessages-recorder.is-recording')).toBeTruthy();
    await advance(1000);
    expect(timer?.textContent).toBe('00:03');
    expect(container.querySelector('.MattermostVoiceMessages-timer')).toBe(timer);
    expect(container.querySelector('.MattermostVoiceMessages-waveform')).toBe(waveform);
  });

  it('places the pause button between the waveform and the stop button', async () => {
    const {container} = render(<ChannelComposer />);
    await startFromMicrophone();
    const controls = Array.from(container.querySelector('.MattermostVoiceMessages-recorderControls')?.children ?? []);

    expect(controls.map((element) => element.getAttribute('aria-label') ?? element.className)).toEqual([
      'Apagar gravação', 'MattermostVoiceMessages-recordingDot', 'MattermostVoiceMessages-timerGroup',
      'MattermostVoiceMessages-waveform', 'Pausar gravação', 'Parar gravação',
    ]);
  });

  it('does not count the paused time toward the maximum duration', async () => {
    render(<ChannelComposer />);
    await startWithFakeTimers();
    click('Pausar gravação');
    await advance(maxRecordingSeconds * 1000 * 2);
    expect(screen.queryByLabelText('Prévia da mensagem de voz')).toBeNull();

    click('Retomar gravação');
    await advance((maxRecordingSeconds - 2) * 1000);
    expect(screen.queryByLabelText('Prévia da mensagem de voz')).toBeNull();
    await advance(2000);
    expect(screen.getByLabelText('Prévia da mensagem de voz')).toBeTruthy();
  });

  it('moves a paused recording to the preview when stopped', async () => {
    render(<ChannelComposer />);
    await startFromMicrophone();
    click('Pausar gravação');
    click('Parar gravação');

    expect(await screen.findByLabelText('Prévia da mensagem de voz')).toBeTruthy();
    expect(stopTrack).toHaveBeenCalledOnce();
  });

  it('disables the microphone while paused and enables it again on resume', async () => {
    const track = {enabled: true, stop: stopTrack};
    getUserMedia.mockResolvedValueOnce({getTracks: () => [track]} as unknown as MediaStream);
    render(<ChannelComposer />);
    await startFromMicrophone();

    click('Pausar gravação');
    expect(track.enabled).toBe(false);
    click('Retomar gravação');
    expect(track.enabled).toBe(true);
  });

  it('hides the pause button when the browser cannot pause a recording', async () => {
    Object.defineProperty(globalThis, 'MediaRecorder', {
      configurable: true,
      value: class extends MockMediaRecorder {
        override pause = undefined as unknown as () => void;
        override resume = undefined as unknown as () => void;
      },
    });
    render(<ChannelComposer />);
    await startFromMicrophone();

    expect(screen.queryByRole('button', {name: 'Pausar gravação'})).toBeNull();
    expect(screen.queryByRole('button', {name: 'Retomar gravação'})).toBeNull();
  });

  it('discards a paused recording and stops its microphone tracks', async () => {
    const {container} = render(<ChannelComposer />);
    await startFromMicrophone();
    click('Pausar gravação');
    click('Apagar gravação');

    await waitFor(() => expect(container.querySelector('.MattermostVoiceMessages-composerBanner')).toBeNull());
    expect(stopTrack).toHaveBeenCalledOnce();
    expect(sendVoiceMessageMock).not.toHaveBeenCalled();
  });

  it('moves a paused recording to the preview when another one starts', async () => {
    const composers = (menu: 'channel' | 'thread'): JSX.Element =>
      <><ChannelComposer menuOpen={menu === 'channel'} /><ThreadComposer menuOpen={menu === 'thread'} /></>;
    const {container, rerender} = render(composers('channel'));
    await startFromMicrophone();
    click('Pausar gravação');
    rerender(composers('thread'));
    act(() => { openVoiceRecorder({views: {rhs: {selectedPostId: 'root-1'}}}); });

    await waitFor(() => expect(container.querySelector('#rhsContainer .is-recording')).toBeTruthy());
    expect(container.querySelector('#post-create .is-preview audio')).toBeTruthy();
    expect(stopTrack).toHaveBeenCalledOnce();
  });

  it('keeps the keyboard focus on the button when pausing and resuming', async () => {
    render(<ChannelComposer />);
    await startFromMicrophone();
    const button = screen.getByRole('button', {name: 'Pausar gravação'});
    button.focus();
    fireEvent.click(button);
    expect(document.activeElement).toBe(screen.getByRole('button', {name: 'Retomar gravação'}));
  });
});
