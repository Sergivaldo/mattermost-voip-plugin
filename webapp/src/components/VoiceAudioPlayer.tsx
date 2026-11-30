import React, {useEffect, useRef, useState} from 'react';
import {Client4} from 'mattermost-redux/client';

const barCount = 48;

async function createWaveform(src: string, audioBlob?: Blob): Promise<number[]> {
  let data: ArrayBuffer;
  if (audioBlob) {
    data = await audioBlob.arrayBuffer();
  } else {
    const response = await fetch(src, Client4.getOptions({method: 'get'}));
    if (!response.ok) throw new Error('Não foi possível carregar os dados do áudio.');
    data = await response.arrayBuffer();
  }
  const context = new AudioContext();
  try {
    const decoded = await context.decodeAudioData(data);
    const peaks = Array.from({length: barCount}, (_, barIndex) => {
      const start = Math.floor(barIndex * decoded.length / barCount);
      const end = Math.max(start + 1, Math.floor((barIndex + 1) * decoded.length / barCount));
      let peak = 0;
      for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
        const samples = decoded.getChannelData(channel);
        for (let sampleIndex = start; sampleIndex < Math.min(end, samples.length); sampleIndex++) {
          peak = Math.max(peak, Math.abs(samples[sampleIndex]));
        }
      }
      return peak;
    });
    const maximum = Math.max(...peaks, 0.001);
    return peaks.map((peak) => Math.max(4, Math.round(Math.sqrt(peak / maximum) * 28)));
  } finally {
    await context.close();
  }
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds)) return '00:00';
  const value = Math.floor(seconds);
  return `${Math.floor(value / 60).toString().padStart(2, '0')}:${(value % 60).toString().padStart(2, '0')}`;
}

export default function VoiceAudioPlayer({src, ariaLabel, audioBlob}: {src: string; ariaLabel: string; audioBlob?: Blob}): JSX.Element {
  const audio = useRef<HTMLAudioElement>(null);
  const [waveformHeights, setWaveformHeights] = useState<number[]>([]);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [speedIndex, setSpeedIndex] = useState(0);
  const progress = duration ? currentTime / duration : 0;
  const speed = [1, 1.5, 2][speedIndex];

  useEffect(() => {
    let cancelled = false;
    setWaveformHeights([]);
    void createWaveform(src, audioBlob).then((heights) => {
      if (!cancelled) setWaveformHeights(heights);
    }).catch(() => {
      if (!cancelled) setWaveformHeights([]);
    });
    return () => { cancelled = true; };
  }, [src, audioBlob]);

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
        <i className={`icon ${playing ? 'icon-pause' : 'icon-play'}`} aria-hidden="true" />
      </button>
      <div className="MattermostVoiceMessages-waveform MattermostVoiceMessages-messageWaveform"
        role="slider" tabIndex={0} aria-label="Progresso do áudio" aria-valuemin={0} aria-valuemax={Math.floor(duration)} aria-valuenow={Math.floor(currentTime)}
        onClick={seek} onKeyDown={(event) => {
          if (!audio.current || !duration) return;
          if (event.key === 'ArrowRight') audio.current.currentTime = Math.min(duration, currentTime + 5);
          if (event.key === 'ArrowLeft') audio.current.currentTime = Math.max(0, currentTime - 5);
        }}>
        {waveformHeights.length ? waveformHeights.map((height, index) => {
          const barProgress = Math.max(0, Math.min(1, progress * waveformHeights.length - index));
          return <i key={index} style={{'--bar-height': `${height}px`, '--bar-progress': `${barProgress * 100}%`} as React.CSSProperties} />;
        }) : <i className="MattermostVoiceMessages-staticProgress" style={{'--bar-progress': `${progress * 100}%`} as React.CSSProperties} />}
      </div>
      <time className="MattermostVoiceMessages-audioTime">{formatTime(currentTime)}</time>
      <button className="MattermostVoiceMessages-speedButton" type="button" onClick={changeSpeed} aria-label={`Velocidade ${speed}x`}>{speed}x</button>
      <a className="MattermostVoiceMessages-downloadButton" href={src} download aria-label="Baixar áudio" title="Baixar áudio">
        <i className="icon icon-download-outline" aria-hidden="true" />
      </a>
    </div>
  );
}
