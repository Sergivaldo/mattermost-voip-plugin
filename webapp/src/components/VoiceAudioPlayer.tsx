import React, {useEffect, useRef, useState} from 'react';
import {PlayAudioButton} from './IconButtons';
import {DownloadIcon} from './icons';
import {formatTime} from '../utils/DateTimeUtils';
import {readAudioMetadata, waveformToHeights} from '../utils/AudioMetadata';
import VoiceAudioPlayerController from './VoiceAudioPlayerController';
import VoicePlayerProgressBar from './VoicePlayerProgressBar';
import ProgressIndicator from './ProgressIndicator';

const barCount = 48;

export default function VoiceAudioPlayer({src, ariaLabel, audioBlob, storedDuration, storedWaveform}: {src: string; ariaLabel: string; audioBlob?: Blob; storedDuration?: number; storedWaveform?: number[]}): JSX.Element {
  const audio = useRef<HTMLAudioElement>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const controller = useRef<VoiceAudioPlayerController | null>(null);
  const [waveformHeights, setWaveformHeights] = useState<number[]>(storedWaveform?.length === barCount ? waveformToHeights(storedWaveform) : []);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [duration, setDuration] = useState(storedDuration && Number.isFinite(storedDuration) && storedDuration > 0 ? storedDuration : 0);
  const [speedIndex, setSpeedIndex] = useState(0);
  const speed = [1, 1.5, 2][speedIndex];

  useEffect(() => {
    setCurrentTime(0);
    setDuration(storedDuration && Number.isFinite(storedDuration) && storedDuration > 0 ? storedDuration : 0);
    setPlaying(false);
    setLoading(false);
    setError(false);
    setWaveformHeights(storedWaveform?.length === barCount ? waveformToHeights(storedWaveform) : []);
  }, [src, audioBlob, storedDuration, storedWaveform]);

  useEffect(() => {
    const instance = new VoiceAudioPlayerController(audioBlob, () => audio.current, (status) => {
      setLoading(status.loading);
      setError(status.error);
    }, setWaveformHeights);
    controller.current = instance;
    return () => {
      instance.dispose();
      controller.current = null;
    };
  }, [src, audioBlob]);

  useEffect(() => {
    if (!audioBlob || storedWaveform?.length === barCount) return;
    let cancelled = false;
    void readAudioMetadata(audioBlob).then((metadata) => {
      if (cancelled) return;
      if (!storedDuration && Number.isFinite(metadata.duration) && metadata.duration > 0) setDuration(metadata.duration);
      setWaveformHeights(waveformToHeights(metadata.waveform));
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [audioBlob, storedDuration, storedWaveform]);

  function togglePlayback(): void {
    if (!audio.current) return;
    if (audio.current.paused) void controller.current?.play(waveformHeights, async (blob) => {
      const metadata = await readAudioMetadata(blob);
      return waveformToHeights(metadata.waveform);
    }).catch(() => undefined);
    else controller.current?.pause();
  }
  function seek(seconds: number): void {
    if (audio.current) audio.current.currentTime = seconds;
  }
  function changeSpeed(): void {
    setSpeedIndex(controller.current?.changeSpeed(audio.current, speedIndex) ?? speedIndex);
  }

  function updateDuration(value: number): void {
    if (Number.isFinite(value) && value > 0) setDuration(value);
  }

  function updateCurrentTime(value: number): void {
    setCurrentTime(value);
  }

  return (
    <div className="MattermostVoiceMessages-messagePlayer">
      <audio ref={audio} src={src} preload="none" aria-label={ariaLabel}
        onLoadedMetadata={(event) => updateDuration(event.currentTarget.duration)}
        onDurationChange={(event) => updateDuration(event.currentTarget.duration)}
        onTimeUpdate={(event) => updateCurrentTime(event.currentTarget.currentTime)}
        onPlay={(event) => { controller.current?.onPlay(event.currentTarget); setPlaying(true); }}
        onPause={(event) => { controller.current?.onPause(event.currentTarget); setPlaying(false); }}
        onEnded={(event) => { controller.current?.onPause(event.currentTarget); setPlaying(false); }} />
      <PlayAudioButton playing={playing} onClick={togglePlayback} />
      {loading && <ProgressIndicator label="Carregando áudio" />}
      {error && <span className="MattermostVoiceMessages-playerError" role="alert">Não foi possível reproduzir o áudio. Tente novamente.</span>}
      <VoicePlayerProgressBar duration={duration} currentTime={currentTime} waveformHeights={waveformHeights} onSeek={seek} />
      <time className="MattermostVoiceMessages-audioTime">{formatTime(currentTime || duration)}</time>
      <button className="MattermostVoiceMessages-speedButton" type="button" onClick={changeSpeed} aria-label={`Velocidade ${speed}x`}>{speed}x</button>
      <a className="MattermostVoiceMessages-downloadButton" href={src} download aria-label="Baixar áudio" title="Baixar áudio">
        <DownloadIcon />
      </a>
    </div>
  );
}
