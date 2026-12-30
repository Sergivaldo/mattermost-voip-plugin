import {useSyncExternalStore} from 'react';
import {PLUGIN_ID} from '../manifest';

export const playbackSpeeds: readonly number[] = [1, 1.5, 2];
export const defaultVolumePercent = 100;
export const maxVolumePercent = 200;

export interface PlaybackPreferences {
  speed: number;
  volume: number;
}

const storageKey = `${PLUGIN_ID}:playback`;
const listeners = new Set<() => void>();
let storedValue: string | null = null;
let preferences: PlaybackPreferences = {speed: playbackSpeeds[0], volume: defaultVolumePercent};

function isSpeed(value: unknown): value is number {
  return playbackSpeeds.includes(value as number);
}

/** Muting is not a preference, so zero is not accepted. */
function isVolume(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= maxVolumePercent;
}

function parsePreferences(value: string | null): PlaybackPreferences {
  let stored: {speed?: unknown; volume?: unknown} | null = null;
  try {
    stored = JSON.parse(value ?? 'null');
  } catch {
    // An unreadable value counts as no value.
  }
  const speed = stored?.speed;
  const volume = stored?.volume;
  return {
    speed: isSpeed(speed) ? speed : playbackSpeeds[0],
    volume: isVolume(volume) ? volume : defaultVolumePercent,
  };
}

// useSyncExternalStore needs the same object while nothing changes.
function readPreferences(): PlaybackPreferences {
  try {
    const value = localStorage.getItem(storageKey);
    if (value !== storedValue) {
      storedValue = value;
      preferences = parsePreferences(value);
    }
  } catch {
    // Without storage, preferences are remembered only until the page is reloaded.
  }
  return preferences;
}

function savePreferences(changes: Partial<PlaybackPreferences>): void {
  preferences = {...readPreferences(), ...changes};
  const value = JSON.stringify(preferences);
  try {
    localStorage.setItem(storageKey, value);
    storedValue = value;
  } catch {
    // Keeping the old storedValue stops the next read from undoing the change in memory.
  }
  listeners.forEach((listener) => listener());
}

export function setPlaybackSpeed(speed: number): void {
  if (isSpeed(speed)) savePreferences({speed});
}

export function setPlaybackVolume(volume: number): void {
  if (isVolume(volume)) savePreferences({volume});
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

export function usePlaybackPreferences(): PlaybackPreferences {
  return useSyncExternalStore(subscribe, readPreferences);
}
