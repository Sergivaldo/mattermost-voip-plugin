import React, {useEffect, useRef, useState} from 'react';
import {Client4} from 'mattermost-redux/client';
import {PlayAudioButton} from './IconButtons';
import {DownloadIcon} from './icons';
import {formatTime} from '../utils/DateTimeUtils';
import {readAudioMetadata} from '../utils/AudioMetadata';

const barCount = 48;

export default function VoiceAudioPlayer({src, ariaLabel, audioBlob, storedDuration, storedWaveform}: {src: string; ariaLabel: string; audioBlob?: Blob; storedDuration?: number; storedWaveform?: number[]}): JSX.Element {
  const audio = useRef<HTMLAudioElement>(null);
  const waveform = useRef<HTMLDivElement>(null);
  const timeLabel = useRef<HTMLTimeElement>(null);
  const currentTime = useRef(0);
  const waveformRequested = useRef(false);
  const sourceGeneration = useRef(0);
  const objectURL = useRef<string | null>(null);
  const [waveformHeights, setWaveformHeights] = useState<number[]>(storedWaveform?.length === barCount ? storedWaveform : []);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [duration, setDuration] = useState(storedDuration || 0);
  const [speedIndex, setSpeedIndex] = useState(0);
  const progress = duration ? currentTime.current / duration : 0;
  const speed = [1, 1.5, 2][speedIndex];

  useEffect(() => {
    sourceGeneration.current += 1;
    waveformRequested.current = false;
    currentTime.current = 0;
    setDuration(storedDuration && storedDuration > 0 ? storedDuration : 0);
    setPlaying(false);
    setLoading(false);
    setError(false);
    setWaveformHeights(storedWaveform?.length === barCount ? storedWaveform.map((value) => Math.max(4, Math.round(value / 255 * 28))) : []);
    if (objectURL.current) URL.revokeObjectURL(objectURL.current);
    objectURL.current = null;
    return () => {
      if (objectURL.current) URL.revokeObjectURL(objectURL.current);
      objectURL.current = null;
    };
  }, [src, audioBlob, storedDuration, storedWaveform]);

  useEffect(() => {
    if (!audioBlob || storedWaveform?.length === barCount) return;
    let cancelled = false;
    void readAudioMetadata(audioBlob).then((metadata) => {
      if (cancelled) return;
      if (!storedDuration && Number.isFinite(metadata.duration) && metadata.duration > 0) setDuration(metadata.duration);
      setWaveformHeights(metadata.waveform.map((value) => Math.max(4, Math.round(value / 255 * 28))));
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [audioBlob, storedDuration, storedWaveform]);

  async function loadAndPlay(): Promise<void> {
    if (!audio.current || waveformRequested.current) return;
    waveformRequested.current = true;
    setLoading(true);
    setError(false);
    const generation = sourceGeneration.current;
    try {
      let blob = audioBlob;
      if (!blob) {
        const response = await fetch(src, Client4.getOptions({method: 'get'}));
        if (!response.ok) throw new Error('Não foi possível carregar o áudio.');
        blob = await response.blob();
      }
      if (generation !== sourceGeneration.current || !audio.current) return;
      const waveform = waveformHeights.length ? Promise.resolve(waveformHeights) : readAudioMetadata(blob).then((metadata) => metadata.waveform.map((value) => Math.max(4, Math.round(value / 255 * 28)))).catch(() => [] as number[]);
      if (!audioBlob) {
        objectURL.current = URL.createObjectURL(blob);
        audio.current.src = objectURL.current;
        audio.current.load();
      }
      await audio.current.play();
      if (generation === sourceGeneration.current) setLoading(false);
      const heights = await waveform;
      if (generation === sourceGeneration.current) setWaveformHeights(heights);
    } catch {
      if (generation === sourceGeneration.current) {
        waveformRequested.current = false;
        setLoading(false);
        setError(true);
        setWaveformHeights([]);
      }
    }
  }

  function togglePlayback(): void {
    if (!audio.current) return;
    if (audio.current.paused) {
      if (!waveformRequested.current) void loadAndPlay();
      else if (audio.current.src) {
        setError(false);
        setLoading(true);
        void audio.current.play().then(() => setLoading(false)).catch(() => { setLoading(false); setError(true); });
      }
    } else {
      audio.current.pause();
    }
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

  function updateCurrentTime(value: number): void {
    currentTime.current = value;
    if (timeLabel.current) timeLabel.current.textContent = formatTime(value);
    const slider = waveform.current;
    if (!slider) return;
    slider.setAttribute('aria-valuenow', String(Math.floor(value)));
    if (!duration) return;
    const bars = slider.querySelectorAll('i');
    if (!waveformHeights.length) {
      (bars[0] as HTMLElement | undefined)?.style.setProperty('--bar-progress', `${Math.max(0, Math.min(1, value / duration)) * 100}%`);
      return;
    }
    bars.forEach((bar, index) => {
      const barProgress = Math.max(0, Math.min(1, (value / duration) * bars.length - index));
      (bar as HTMLElement).style.setProperty('--bar-progress', `${barProgress * 100}%`);
    });
  }

  return (
    <div className="MattermostVoiceMessages-messagePlayer">
      <audio ref={audio} src={src} preload="none" aria-label={ariaLabel}
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
        onDurationChange={(event) => setDuration(event.currentTarget.duration)}
        onTimeUpdate={(event) => updateCurrentTime(event.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
      <PlayAudioButton playing={playing} onClick={togglePlayback} />
      {loading && <span className="MattermostVoiceMessages-playerLoading" role="status">Carregando áudio…</span>}
      {error && <span className="MattermostVoiceMessages-playerError" role="alert">Não foi possível reproduzir o áudio. Tente novamente.</span>}
      <div ref={waveform} className="MattermostVoiceMessages-waveform MattermostVoiceMessages-messageWaveform"
        role="slider" tabIndex={0} aria-label="Progresso do áudio" aria-valuemin={0} aria-valuemax={Math.floor(duration)} aria-valuenow={Math.floor(currentTime.current)}
        onClick={seek} onKeyDown={(event) => {
          if (!audio.current || !duration) return;
          if (event.key === 'ArrowRight') audio.current.currentTime = Math.min(duration, currentTime.current + 5);
          if (event.key === 'ArrowLeft') audio.current.currentTime = Math.max(0, currentTime.current - 5);
        }}>
        {waveformHeights.length ? waveformHeights.map((height, index) => {
          const barProgress = Math.max(0, Math.min(1, progress * waveformHeights.length - index));
          return <i key={index} style={{'--bar-height': `${height}px`, '--bar-progress': `${barProgress * 100}%`} as React.CSSProperties} />;
        }) : <i className="MattermostVoiceMessages-staticProgress" style={{'--bar-progress': `${progress * 100}%`} as React.CSSProperties} />}
      </div>
      <time ref={timeLabel} className="MattermostVoiceMessages-audioTime">{formatTime(currentTime.current || duration)}</time>
      <button className="MattermostVoiceMessages-speedButton" type="button" onClick={changeSpeed} aria-label={`Velocidade ${speed}x`}>{speed}x</button>
      <a className="MattermostVoiceMessages-downloadButton" href={src} download aria-label="Baixar áudio" title="Baixar áudio">
        <DownloadIcon />
      </a>
    </div>
  );
}
