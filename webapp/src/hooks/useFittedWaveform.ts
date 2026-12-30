import {RefObject, useEffect, useState} from 'react';

function stretchHeights(heights: number[], count: number): number[] {
  return Array.from({length: count}, (_, index) => {
    const position = index * (heights.length - 1) / (count - 1);
    const start = Math.floor(position);
    const end = Math.min(start + 1, heights.length - 1);
    return Math.round(heights[start] + (heights[end] - heights[start]) * (position - start));
  });
}

/** Adds or removes bars so that they fill the container. The pitch is the width of a bar plus its gap. */
export function useFittedWaveform(container: RefObject<HTMLElement>, heights: number[], barPitchPx: number): number[] {
  const [barCount, setBarCount] = useState(0);

  useEffect(() => {
    const element = container.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setBarCount(Math.floor(element.clientWidth / barPitchPx)));
    observer.observe(element);
    return () => observer.disconnect();
  }, [barPitchPx]);

  return barCount > 1 && heights.length > 1 ? stretchHeights(heights, barCount) : heights;
}
