import {act, renderHook} from '@testing-library/react';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {useFittedWaveform} from '../../src/hooks/useFittedWaveform';

function setup(width: number, heights: number[]): number[] {
  let notify: (() => void) | undefined;
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { notify = callback; }
    observe = vi.fn();
    disconnect = vi.fn();
  });
  const container = {current: {clientWidth: width} as HTMLElement};
  const {result} = renderHook(() => useFittedWaveform(container, heights, 5));
  act(() => { notify?.(); });
  return result.current;
}

describe('useFittedWaveform', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('fills the container keeping the shape of the waveform', () => {
    expect(setup(25, [4, 28, 4])).toEqual([4, 16, 28, 16, 4]);
  });

  it('removes bars when the container is narrow', () => {
    expect(setup(15, [4, 10, 28, 10, 4])).toEqual([4, 28, 4]);
  });

  it('keeps the heights without a measured width or a waveform', () => {
    expect(setup(0, [4, 28, 4])).toEqual([4, 28, 4]);
    expect(setup(500, [])).toEqual([]);
  });
});
