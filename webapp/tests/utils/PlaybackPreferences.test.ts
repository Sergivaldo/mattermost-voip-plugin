import {act, cleanup, renderHook} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {setPlaybackSpeed, setPlaybackVolume, usePlaybackPreferences} from '../../src/utils/PlaybackPreferences';

const key = 'junior.sergivaldo.mattermost-voice-messages:playback';

function read() {
  return renderHook(() => usePlaybackPreferences()).result.current;
}

describe('PlaybackPreferences', () => {
  beforeEach(() => {
    setPlaybackSpeed(1);
    setPlaybackVolume(100);
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('uses 1x and 100% when nothing is stored', () => {
    expect(read()).toEqual({speed: 1, volume: 100});
  });

  it.each([
    ['not json', 1, 100],
    ['null', 1, 100],
    ['{"speed":3,"volume":50}', 1, 50],
    ['{"speed":"2","volume":0}', 1, 100],
    ['{"speed":1.5,"volume":201}', 1.5, 100],
    ['{"speed":2,"volume":50.5}', 2, 100],
    ['{"volume":200}', 1, 200],
  ])('replaces only the invalid values of %s', (value, speed, volume) => {
    localStorage.setItem(key, value);
    expect(read()).toEqual({speed, volume});
  });

  it('does not save invalid values', () => {
    setPlaybackSpeed(3);
    setPlaybackVolume(0);
    setPlaybackVolume(250);

    expect(localStorage.getItem(key)).toBeNull();
  });

  it('remembers preferences in memory when storage is blocked', () => {
    const blocked = (): never => { throw new DOMException('Blocked', 'SecurityError'); };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    const {result} = renderHook(() => usePlaybackPreferences());

    act(() => {
      setPlaybackSpeed(2);
      setPlaybackVolume(40);
    });

    expect(result.current).toEqual({speed: 2, volume: 40});
  });

  it('keeps the change in memory when only writing fails', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError'); });

    setPlaybackVolume(40);

    expect(read()).toEqual({speed: 1, volume: 40});
  });
});
