import {RefObject, useEffect, useRef} from 'react';

interface AudioGainGraph {
  context: AudioContext;
  gain: GainNode;
}

// Browsers limit how many contexts a page can have, so all players share one while any of them needs it.
let sharedContext: AudioContext | null = null;
let graphCount = 0;

function closeUnusedContext(): void {
  if (graphCount > 0) return;
  void sharedContext?.close?.().catch(() => undefined);
  sharedContext = null;
}

function createGainGraph(element: HTMLAudioElement): AudioGainGraph | null {
  if (typeof AudioContext === 'undefined') return null;
  try {
    sharedContext ??= new AudioContext();
    const context = sharedContext;
    if (typeof context.createMediaElementSource === 'function' && typeof context.createGain === 'function') {
      const source = context.createMediaElementSource(element);
      const gain = context.createGain();
      source.connect(gain);
      gain.connect(context.destination);
      void context.resume?.().catch(() => undefined);
      graphCount += 1;
      return {context, gain};
    }
  } catch {
    // Fall back to native element volume if Web Audio cannot wrap the media element.
  }
  closeUnusedContext();
  return null;
}

function releaseGainGraph(graph: AudioGainGraph): void {
  graph.gain.disconnect?.();
  graphCount -= 1;
  closeUnusedContext();
}

/**
 * Applies the volume to the audio element, going through Web Audio above 100%.
 * The returned function must be called when the element is about to play.
 */
export function useVolumeGain(audio: RefObject<HTMLAudioElement>, volumePercent: number): () => void {
  const graph = useRef<AudioGainGraph | null>(null);

  function applyVolume(aboutToPlay: boolean): void {
    const element = audio.current;
    if (!element) return;

    const gainFactor = volumePercent / 100;
    // An idle player gets no AudioContext: a saved boost would otherwise create one per message on screen.
    if (!graph.current && gainFactor > 1 && aboutToPlay) graph.current = createGainGraph(element);
    if (graph.current) {
      element.volume = 1;
      graph.current.gain.gain.value = gainFactor;
      return;
    }
    element.volume = Math.max(0, Math.min(1, gainFactor));
  }

  useEffect(() => {
    applyVolume(audio.current?.paused === false);
  }, [volumePercent]);

  useEffect(() => () => {
    if (graph.current) releaseGainGraph(graph.current);
    graph.current = null;
  }, []);

  return () => {
    applyVolume(true);
    if (graph.current?.context.state === 'suspended') {
      void graph.current.context.resume?.().catch(() => undefined);
    }
  };
}
