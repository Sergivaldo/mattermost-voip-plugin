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
  const seekTo = (event: React.MouseEvent<HTMLDivElement>): void => {
    if (!duration) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)) * duration);
  };
  return <div ref={ref} className="MattermostVoiceMessages-waveform MattermostVoiceMessages-messageWaveform" role="slider" tabIndex={0}
    aria-label="Progresso do áudio" aria-valuemin={0} aria-valuemax={Math.floor(duration)} aria-valuenow={ariaValueNow} onClick={seekTo}
    onKeyDown={(event) => {
      if (!duration) return;
      if (event.key === 'ArrowRight') onSeekBy(5);
      if (event.key === 'ArrowLeft') onSeekBy(-5);
    }}>
    <WaveformBars waveformHeights={waveformHeights} />
  </div>;
});

export default React.memo(VoicePlayerProgressBar);
