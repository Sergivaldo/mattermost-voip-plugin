import React, {useEffect, useRef, useState} from 'react';
import {DownloadIcon, PlayAudioButton} from './IconButtons';
import {formatTime} from '../utils/DateTimeUtils';
import {readAudioMetadata, waveformToHeights} from '../utils/AudioMetadata';
import VoiceAudioPlayerController from './VoiceAudioPlayerController';
import VoicePlayerProgressBar, {updateProgressBars} from './VoicePlayerProgressBar';
import VoicePlayerVolumeControl from './VoicePlayerVolumeControl';
import ProgressIndicator from './ProgressIndicator';

const barCount = 48;
const defaultVolumePercent = 100;
const maxVolumePercent = 200;

interface AudioGainGraph {
  context: AudioContext;
  gain: GainNode;
}

function clampVolumePercent(value: number): number {
  if (!Number.isFinite(value)) return defaultVolumePercent;
  return Math.max(0, Math.min(maxVolumePercent, Math.round(value)));
}

interface Props {
  src: string;
  ariaLabel: string;
  audioBlob?: Blob;
  storedDuration?: number;
  storedWaveform?: number[];
  /** Shows only play, progress and speed. */
  compact?: boolean;
  played?: boolean;
  onPlayed?: () => void;
}

export default function VoiceAudioPlayer({src, ariaLabel, audioBlob, storedDuration, storedWaveform, compact, played, onPlayed}: Props): JSX.Element {
  const audio = useRef<HTMLAudioElement>(null);
  const audioGainGraph = useRef<AudioGainGraph | null>(null);
  const progressBar = useRef<HTMLDivElement>(null);
  const pendingSeek = useRef<number | null>(null);
  const [timeLabel, setTimeLabel] = useState<number | null>(null);
  const controller = useRef<VoiceAudioPlayerController | null>(null);
  const [waveformHeights, setWaveformHeights] = useState<number[]>(storedWaveform?.length === barCount ? waveformToHeights(storedWaveform) : []);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [duration, setDuration] = useState(storedDuration && Number.isFinite(storedDuration) && storedDuration > 0 ? storedDuration : 0);
  const [speedIndex, setSpeedIndex] = useState(0);
  const [volumePercent, setVolumePercent] = useState(defaultVolumePercent);
  const speed = [1, 1.5, 2][speedIndex];

  useEffect(() => {
    pendingSeek.current = null;
    setTimeLabel(null);
    setDuration(storedDuration && Number.isFinite(storedDuration) && storedDuration > 0 ? storedDuration : 0);
    setPlaying(false);
    setLoading(false);
    setError(false);
    setWaveformHeights(storedWaveform?.length === barCount ? waveformToHeights(storedWaveform) : []);
    updateProgressBars(progressBar.current, 0, storedDuration || 0);
  }, [src, audioBlob]);

  useEffect(() => {
    if (storedDuration && Number.isFinite(storedDuration) && storedDuration > 0) {
      setDuration(storedDuration);
    }
  }, [storedDuration]);

  useEffect(() => {
    if (storedWaveform?.length === barCount) {
      setWaveformHeights(waveformToHeights(storedWaveform));
    }
  }, [storedWaveform]);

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

  useEffect(() => {
    updateProgressBars(progressBar.current, pendingSeek.current ?? audio.current?.currentTime ?? 0, duration);
  }, [waveformHeights, duration]);

  useEffect(() => {
    const element = audio.current;
    if (!element) return;

    const gainFactor = clampVolumePercent(volumePercent) / 100;
    if (audioGainGraph.current) {
      element.volume = 1;
      audioGainGraph.current.gain.gain.value = gainFactor;
      return;
    }

    if (gainFactor > 1 && typeof AudioContext !== 'undefined') {
      try {
        const context = new AudioContext();
        if (typeof context.createMediaElementSource === 'function' && typeof context.createGain === 'function') {
          const source = context.createMediaElementSource(element);
          const gain = context.createGain();
          gain.gain.value = gainFactor;
          source.connect(gain);
          gain.connect(context.destination);
          audioGainGraph.current = {context, gain};
          element.volume = 1;
          void context.resume?.().catch(() => undefined);
          return;
        }
        void context.close?.().catch(() => undefined);
      } catch {
        // Fall back to native element volume if Web Audio cannot wrap the media element.
      }
    }

    element.volume = Math.max(0, Math.min(1, gainFactor));
  }, [volumePercent]);

  useEffect(() => () => {
    if (audioGainGraph.current) {
      void audioGainGraph.current.context.close?.().catch(() => undefined);
      audioGainGraph.current = null;
    }
  }, []);

  function syncProgress(seconds: number): void {
    updateProgressBars(progressBar.current, seconds, duration);
    if (!Number.isFinite(seconds) || seconds <= 0) {
      setTimeLabel(null);
      return;
    }
    const nextSecond = Math.floor(seconds);
    setTimeLabel((prev) => (prev === nextSecond ? prev : nextSecond));
  }

  function togglePlayback(): void {
    if (!audio.current) return;
    if (audio.current.paused) {
      if (audioGainGraph.current?.context.state === 'suspended') {
        void audioGainGraph.current.context.resume?.().catch(() => undefined);
      }
      void controller.current?.play(waveformHeights, async (blob) => {
        const metadata = await readAudioMetadata(blob);
        return waveformToHeights(metadata.waveform);
      }).catch(() => undefined);
    } else controller.current?.pause();
  }
  function seek(seconds: number): void {
    if (!audio.current) return;
    if (audio.current.readyState === 0) {
      pendingSeek.current = seconds;
    } else {
      pendingSeek.current = null;
    }
    audio.current.currentTime = seconds;
    syncProgress(seconds);
  }
  function seekBy(deltaSeconds: number): void {
    if (!audio.current || !duration) return;
    const current = pendingSeek.current ?? (Number.isFinite(audio.current.currentTime) ? audio.current.currentTime : 0);
    seek(Math.max(0, Math.min(duration, current + deltaSeconds)));
  }
  function applyPendingSeek(element: HTMLAudioElement): void {
    if (pendingSeek.current === null) return;
    const target = pendingSeek.current;
    pendingSeek.current = null;
    element.currentTime = target;
  }
  function changeSpeed(): void {
    setSpeedIndex(controller.current?.changeSpeed(audio.current, speedIndex) ?? speedIndex);
  }

  function updateDuration(value: number): void {
    if (Number.isFinite(value) && value > 0) setDuration(value);
  }

  return (
    <div
      className="MattermostVoiceMessages-messagePlayer"
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <audio ref={audio} src={src} preload="none" aria-label={ariaLabel}
        onLoadedMetadata={(event) => {
          updateDuration(event.currentTarget.duration);
          applyPendingSeek(event.currentTarget);
        }}
        onDurationChange={(event) => updateDuration(event.currentTarget.duration)}
        onTimeUpdate={(event) => syncProgress(event.currentTarget.currentTime)}
        onPlay={(event) => { controller.current?.onPlay(event.currentTarget); setPlaying(true); }}
        onPlaying={onPlayed}
        onPause={(event) => { controller.current?.onPause(event.currentTarget); setPlaying(false); }}
        onEnded={(event) => { controller.current?.onPause(event.currentTarget); setPlaying(false); seek(0); }} />
      <PlayAudioButton playing={playing} played={played} onClick={togglePlayback} />
      {loading && <ProgressIndicator label="Carregando áudio" />}
      {error && <span className="MattermostVoiceMessages-playerError" role="alert">Não foi possível reproduzir o áudio. Tente novamente.</span>}
      <VoicePlayerProgressBar ref={progressBar} duration={duration} ariaValueNow={timeLabel ?? 0} waveformHeights={waveformHeights} onSeek={seek} onSeekBy={seekBy} />
      <time className="MattermostVoiceMessages-audioTime">{formatTime(timeLabel ?? duration)}</time>
      {!compact && <VoicePlayerVolumeControl volumePercent={volumePercent} onChange={(next) => setVolumePercent(clampVolumePercent(next))} />}
      <button className="MattermostVoiceMessages-speedButton" type="button" onClick={changeSpeed} aria-label={`Velocidade ${speed}x`}>{speed}x</button>
      {!compact && <a className="MattermostVoiceMessages-downloadButton" href={src} download aria-label="Baixar áudio" title="Baixar áudio">
        <DownloadIcon />
      </a>}
    </div>
  );
}
