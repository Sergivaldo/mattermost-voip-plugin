import React from 'react';

interface Props {
  duration: number;
  ariaValueNow: number;
  waveformHeights: number[];
  onSeek: (seconds: number) => void;
  onSeekBy: (deltaSeconds: number) => void;
}

export function updateProgressBars(container: HTMLElement | null, currentTime: number, duration: number): void {
  if (!container) return;
  const progress = duration > 0 && Number.isFinite(currentTime) ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
  const bars = container.children;
  if (bars.length === 1 && (bars[0] as HTMLElement).classList.contains('MattermostVoiceMessages-staticProgress')) {
    (bars[0] as HTMLElement).style.setProperty('--bar-progress', `${progress * 100}%`);
    return;
  }
  for (let index = 0; index < bars.length; index++) {
    const barProgress = Math.max(0, Math.min(1, progress * bars.length - index));
    (bars[index] as HTMLElement).style.setProperty('--bar-progress', `${barProgress * 100}%`);
  }
}

const WaveformBars = React.memo(({waveformHeights}: {waveformHeights: number[]}): JSX.Element => {
  if (!waveformHeights.length) {
    return <i className="MattermostVoiceMessages-staticProgress" style={{'--bar-progress': '0%'} as React.CSSProperties} />;
  }
  return <>
    {waveformHeights.map((height, index) => (
      <i key={index} style={{'--bar-height': `${height}px`, '--bar-progress': '0%'} as React.CSSProperties} />
    ))}
  </>;
});

const VoicePlayerProgressBar = React.forwardRef<HTMLDivElement, Props>(function VoicePlayerProgressBar(
  {duration, ariaValueNow, waveformHeights, onSeek, onSeekBy},
  ref,
): JSX.Element {
  const dragging = React.useRef(false);
  const seekAt = (element: HTMLDivElement, clientX: number): void => {
    if (!duration) return;
    const bounds = element.getBoundingClientRect();
    if (!bounds.width) return;
    onSeek(Math.max(0, Math.min(1, (clientX - bounds.left) / bounds.width)) * duration);
  };
  return <div ref={ref} className="MattermostVoiceMessages-waveform MattermostVoiceMessages-messageWaveform" role="slider" tabIndex={0}
    aria-label="Progresso do áudio" aria-valuemin={0} aria-valuemax={Math.floor(duration)} aria-valuenow={ariaValueNow}
    onClick={(event) => {
      event.stopPropagation();
      seekAt(event.currentTarget, event.clientX);
    }}
    onMouseDown={(event) => event.stopPropagation()}
    onPointerDown={(event) => {
      event.stopPropagation();
      if (!duration || event.button > 0) return;
      dragging.current = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      seekAt(event.currentTarget, event.clientX);
    }}
    onPointerMove={(event) => {
      if (!dragging.current) return;
      event.stopPropagation();
      seekAt(event.currentTarget, event.clientX);
    }}
    onPointerUp={(event) => {
      event.stopPropagation();
      dragging.current = false;
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    }}
    onPointerCancel={() => { dragging.current = false; }}
    onKeyDown={(event) => {
      if (!duration) return;
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        event.stopPropagation();
        onSeekBy(5);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        event.stopPropagation();
        onSeekBy(-5);
      }
    }}>
    <WaveformBars waveformHeights={waveformHeights} />
  </div>;
});

export default React.memo(VoicePlayerProgressBar);
