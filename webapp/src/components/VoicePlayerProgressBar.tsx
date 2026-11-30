import React from 'react';

interface Props {
  duration: number;
  currentTime: number;
  waveformHeights: number[];
  onSeek: (seconds: number) => void;
}

export default function VoicePlayerProgressBar({duration, currentTime, waveformHeights, onSeek}: Props): JSX.Element {
  const progress = duration ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
  const seekTo = (event: React.MouseEvent<HTMLDivElement>): void => {
    if (!duration) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)) * duration);
  };
  return <div className="MattermostVoiceMessages-waveform MattermostVoiceMessages-messageWaveform" role="slider" tabIndex={0}
    aria-label="Progresso do áudio" aria-valuemin={0} aria-valuemax={Math.floor(duration)} aria-valuenow={Math.floor(currentTime)} onClick={seekTo}
    onKeyDown={(event) => {
      if (!duration) return;
      if (event.key === 'ArrowRight') onSeek(Math.min(duration, currentTime + 5));
      if (event.key === 'ArrowLeft') onSeek(Math.max(0, currentTime - 5));
    }}>
    {waveformHeights.length ? waveformHeights.map((height, index) => {
      const barProgress = Math.max(0, Math.min(1, progress * waveformHeights.length - index));
      return <i key={index} style={{'--bar-height': `${height}px`, '--bar-progress': `${barProgress * 100}%`} as React.CSSProperties} />;
    }) : <i className="MattermostVoiceMessages-staticProgress" style={{'--bar-progress': `${progress * 100}%`} as React.CSSProperties} />}
  </div>;
}
