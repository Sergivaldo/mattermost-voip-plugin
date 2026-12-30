import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import MicrophoneRecorder from '../../src/recording/MicrophoneRecorder';
import {seedAudioMetadata} from '../../src/utils/AudioMetadata';

vi.mock('../../src/utils/AudioMetadata', () => ({seedAudioMetadata: vi.fn()}));

class MockMediaRecorder {
  static isTypeSupported = (): boolean => true;
  static instance: MockMediaRecorder;
  state: RecordingState = 'inactive';
  ondataavailable: ((event: BlobEvent) => void) | null = null;
  onstop: (() => void) | null = null;
  pause = vi.fn(() => { this.state = 'paused'; });
  resume = vi.fn(() => { this.state = 'recording'; });

  constructor() { MockMediaRecorder.instance = this; }

  start(): void { this.state = 'recording'; }

  stop(): void {
    this.state = 'inactive';
    this.ondataavailable?.({data: new Blob(['voice sample'])} as BlobEvent);
    this.onstop?.();
  }
}

describe('MicrophoneRecorder', () => {
  const getFloatTimeDomainData = vi.fn();
  const close = vi.fn(async () => undefined);
  const stopTrack = vi.fn();
  const callbacks = {onRecording: vi.fn(), onPause: vi.fn(), onComplete: vi.fn()};

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('AudioContext', class {
      createMediaStreamSource = (): {connect: () => void} => ({connect: vi.fn()});
      createAnalyser = (): object => ({fftSize: 256, getFloatTimeDomainData});
      close = close;
    });
    vi.stubGlobal('MediaRecorder', MockMediaRecorder);
    const stream = {getTracks: () => [{stop: stopTrack}]};
    Object.defineProperty(navigator, 'mediaDevices', {configurable: true, value: {getUserMedia: vi.fn(async () => stream)}});
    Object.defineProperty(window, 'isSecureContext', {configurable: true, value: true});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('leaves the pauses out of the elapsed time, the peak sampling and the seeded duration', async () => {
    const recorder = new MicrophoneRecorder(callbacks);
    await recorder.start();
    vi.advanceTimersByTime(1500);
    recorder.pause();
    const samples = getFloatTimeDomainData.mock.calls.length;
    vi.advanceTimersByTime(60_000);
    expect(recorder.elapsedSeconds).toBe(1.5);
    expect(getFloatTimeDomainData).toHaveBeenCalledTimes(samples);

    recorder.resume();
    vi.advanceTimersByTime(500);
    expect(getFloatTimeDomainData.mock.calls.length).toBe(samples + 5);
    recorder.stop();

    expect(seedAudioMetadata).toHaveBeenCalledWith(expect.any(Blob), 2, expect.any(Array));
  });

  it('ignores repeated or out of place pause and resume', async () => {
    const recorder = new MicrophoneRecorder(callbacks);
    recorder.pause();
    recorder.resume();
    await recorder.start();
    recorder.resume();
    recorder.pause();
    recorder.pause();
    recorder.resume();
    recorder.resume();
    recorder.stop();
    recorder.pause();
    recorder.resume();

    expect(callbacks.onPause).toHaveBeenCalledOnce();
    expect(callbacks.onRecording).toHaveBeenCalledTimes(2);
    expect(callbacks.onComplete).toHaveBeenCalledOnce();
  });

  it('releases a paused recording on dispose without calling back', async () => {
    const recorder = new MicrophoneRecorder(callbacks);
    await recorder.start();
    recorder.pause();
    recorder.dispose();

    expect(MockMediaRecorder.instance.state).toBe('inactive');
    expect(stopTrack).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
    expect(callbacks.onComplete).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
