import {useEffect, useState} from 'react';
import {readAudioMetadata, waveformToHeights} from '../utils/AudioMetadata';

const barCount = 48;

interface Source {
  src: string;
  audioBlob?: Blob;
  storedDuration?: number;
  storedWaveform?: number[];
  /** Called with the duration read from the blob, when there is no stored one. */
  onDurationRead: (duration: number) => void;
}

function storedHeights(storedWaveform?: number[]): number[] | null {
  return storedWaveform?.length === barCount ? waveformToHeights(storedWaveform) : null;
}

/** Bar heights from the stored waveform or, without a valid one, from the audio blob. */
export function useWaveform({src, audioBlob, storedDuration, storedWaveform, onDurationRead}: Source): number[] {
  const [heights, setHeights] = useState<number[]>(() => storedHeights(storedWaveform) ?? []);

  useEffect(() => {
    setHeights(storedHeights(storedWaveform) ?? []);
  }, [src, audioBlob]);

  useEffect(() => {
    const next = storedHeights(storedWaveform);
    if (next) setHeights(next);
  }, [storedWaveform]);

  useEffect(() => {
    if (!audioBlob || storedWaveform?.length === barCount) return;
    let cancelled = false;
    void readAudioMetadata(audioBlob).then((metadata) => {
      if (cancelled) return;
      if (!storedDuration && Number.isFinite(metadata.duration) && metadata.duration > 0) onDurationRead(metadata.duration);
      setHeights(waveformToHeights(metadata.waveform));
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [audioBlob, storedDuration, storedWaveform]);

  return heights;
}
