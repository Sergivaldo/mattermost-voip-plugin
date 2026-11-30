import {describe, expect, it} from 'vitest';
import {waveformToHeights} from '../../src/utils/AudioMetadata';

describe('waveformToHeights', () => {
  it('scales waveform intensities to visible bar heights', () => {
    expect(waveformToHeights([0, 128, 255])).toEqual([4, 14, 28]);
  });
});
