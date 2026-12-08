import {afterEach, describe, expect, it, vi} from 'vitest';
import {readAudioMetadata, seedAudioMetadata, waveformToHeights} from '../../src/utils/AudioMetadata';

describe('waveformToHeights', () => {
  it('scales waveform intensities to visible bar heights', () => {
    expect(waveformToHeights([0, 128, 255])).toEqual([4, 14, 28]);
  });
});

describe('readAudioMetadata', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('decodes the same blob only once while metadata is cached', async () => {
    const decodeAudioData = vi.fn(async () => ({
      duration: 1,
      length: 2,
      numberOfChannels: 1,
      getChannelData: () => new Float32Array([0.25, 0.5]),
    }));
    let requestedOptions: AudioContextOptions | undefined;
    let contextCount = 0;
    class MockAudioContext {
      constructor(options?: AudioContextOptions) { requestedOptions = options; contextCount += 1; }
      decodeAudioData = decodeAudioData;
      close = vi.fn(async () => undefined);
    }
    vi.stubGlobal('AudioContext', MockAudioContext);
    const blob = new Blob(['audio']);

    const first = await readAudioMetadata(blob);
    const second = await readAudioMetadata(blob);
    await readAudioMetadata(new Blob(['another audio']));

    expect(second).toBe(first);
    expect(decodeAudioData).toHaveBeenCalledTimes(2);
    expect(contextCount).toBe(1);
    expect(requestedOptions?.sampleRate).toBe(4_000);
  });

  it('uses seeded live recording metadata without calling decodeAudioData', async () => {
    const decodeAudioData = vi.fn();
    vi.stubGlobal('AudioContext', class {
      decodeAudioData = decodeAudioData;
      close = vi.fn(async () => undefined);
    });
    const blob = new Blob(['live-recorded']);
    seedAudioMetadata(blob, 4.2, [0.1, 0.5, 1.0]);

    const metadata = await readAudioMetadata(blob);

    expect(decodeAudioData).not.toHaveBeenCalled();
    expect(metadata.duration).toBe(4.2);
    expect(metadata.waveform).toHaveLength(48);
    expect(metadata.waveform[47]).toBe(255);
  });
});
