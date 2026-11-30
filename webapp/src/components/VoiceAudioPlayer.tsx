import React, {useRef, useState} from 'react';

const waveformHeights = [
  10, 17, 24, 12, 8, 20, 27, 15, 11, 23, 18, 9,
  14, 28, 21, 12, 25, 16, 8, 19, 29, 13, 22, 10,
  18, 26, 14, 9, 23, 17, 28, 12, 20, 8, 15, 25,
  11, 21, 29, 16, 10, 24, 13, 19, 27, 9, 17, 22,
];

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds)) return '00:00';
  const value = Math.floor(seconds);
  return `${Math.floor(value / 60).toString().padStart(2, '0')}:${(value % 60).toString().padStart(2, '0')}`;
}

export default function VoiceAudioPlayer({src, ariaLabel}: {src: string; ariaLabel: string}): JSX.Element {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [speedIndex, setSpeedIndex] = useState(0);
  const progress = duration ? currentTime / duration : 0;
  const speed = [1, 1.5, 2][speedIndex];

  function togglePlayback(): void {
    if (!audio.current) return;
    if (audio.current.paused) void audio.current.play();
    else audio.current.pause();
  }
  function seek(event: React.MouseEvent<HTMLDivElement>): void {
    if (!audio.current || !duration) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    audio.current.currentTime = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)) * duration;
  }
  function changeSpeed(): void {
    const nextIndex = (speedIndex + 1) % 3;
    setSpeedIndex(nextIndex);
    if (audio.current) audio.current.playbackRate = [1, 1.5, 2][nextIndex];
  }

  return (
    <div className="MattermostVoiceMessages-messagePlayer">
      <audio ref={audio} src={src} preload="metadata" aria-label={ariaLabel}
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
        onDurationChange={(event) => setDuration(event.currentTarget.duration)}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
      <button className="MattermostVoiceMessages-playButton" type="button" aria-label={playing ? 'Pausar áudio' : 'Reproduzir áudio'} onClick={togglePlayback}>
        {playing ? '❚❚' : '▶'}
      </button>
      <div className={`MattermostVoiceMessages-waveform MattermostVoiceMessages-messageWaveform${playing ? ' is-playing' : ''}`}
        role="slider" tabIndex={0} aria-label="Progresso do áudio" aria-valuemin={0} aria-valuemax={Math.floor(duration)} aria-valuenow={Math.floor(currentTime)}
        onClick={seek} onKeyDown={(event) => {
          if (!audio.current || !duration) return;
          if (event.key === 'ArrowRight') audio.current.currentTime = Math.min(duration, currentTime + 5);
          if (event.key === 'ArrowLeft') audio.current.currentTime = Math.max(0, currentTime - 5);
        }}>
        {playing ? waveformHeights.map((height, index) => {
          const barProgress = Math.max(0, Math.min(1, progress * waveformHeights.length - index));
          return <i key={index} style={{'--bar-height': `${height}px`, '--bar-progress': `${barProgress * 100}%`} as React.CSSProperties} />;
        }) : <i className="MattermostVoiceMessages-staticProgress" style={{'--bar-progress': `${progress * 100}%`} as React.CSSProperties} />}
      </div>
      <time className="MattermostVoiceMessages-audioTime">{formatTime(currentTime)}</time>
      <button className="MattermostVoiceMessages-speedButton" type="button" onClick={changeSpeed} aria-label={`Velocidade ${speed}x`}>{speed}x</button>
      <a className="MattermostVoiceMessages-downloadButton" href={src} download aria-label="Baixar áudio" title="Baixar áudio">↓</a>
    </div>
  );
}
