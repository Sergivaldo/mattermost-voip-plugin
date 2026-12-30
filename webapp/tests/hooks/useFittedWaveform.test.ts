import {act, renderHook} from '@testing-library/react';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {useFittedWaveform} from '../../src/hooks/useFittedWaveform';

function setup(width: number, heights: number[], enabled: boolean): number[] {
  let notify: (() => void) | undefined;
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { notify = callback; }
    observe = vi.fn();
    disconnect = vi.fn();
  });
  const container = {current: {clientWidth: width} as HTMLElement};
  const {result} = renderHook(() => useFittedWaveform(container, heights, enabled));
  act(() => { notify?.(); });
  return result.current;
}

describe('useFittedWaveform', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('fills the container keeping the shape of the waveform', () => {
    expect(setup(25, [4, 28, 4], true)).toEqual([4, 16, 28, 16, 4]);
  });

  it('removes bars when the container is narrow', () => {
    expect(setup(15, [4, 10, 28, 10, 4], true)).toEqual([4, 28, 4]);
  });

  it('keeps the heights when disabled or without a waveform', () => {
    expect(setup(500, [4, 28, 4], false)).toEqual([4, 28, 4]);
    expect(setup(500, [], true)).toEqual([]);
  });
});
