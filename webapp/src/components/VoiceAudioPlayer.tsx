import React, {useEffect, useRef, useState} from 'react';
import {DownloadIcon, PlayAudioButton} from './IconButtons';
import {formatTime} from '../utils/DateTimeUtils';
import VoiceAudioPlayerController from './VoiceAudioPlayerController';
import VoicePlayerProgressBar, {updateProgressBars} from './VoicePlayerProgressBar';
import VoicePlayerVolumeControl from './VoicePlayerVolumeControl';
import ProgressIndicator from './ProgressIndicator';
import {useFittedWaveform} from '../hooks/useFittedWaveform';
import {useVolumeGain} from '../hooks/useVolumeGain';
import {useWaveform} from '../hooks/useWaveform';
import {defaultVolumePercent, maxVolumePercent, playbackSpeeds, setPlaybackSpeed, setPlaybackVolume, usePlaybackPreferences} from '../utils/PlaybackPreferences';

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
  /** Shows only play, progress and speed, with the waveform filling the available width. */
  compact?: boolean;
  played?: boolean;
  onPlayed?: () => void;
}

export default function VoiceAudioPlayer({src, ariaLabel, audioBlob, storedDuration, storedWaveform, compact, played, onPlayed}: Props): JSX.Element {
  const audio = useRef<HTMLAudioElement>(null);
  const progressBar = useRef<HTMLDivElement>(null);
  const pendingSeek = useRef<number | null>(null);
  const [timeLabel, setTimeLabel] = useState<number | null>(null);
  const controller = useRef<VoiceAudioPlayerController | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [duration, setDuration] = useState(storedDuration && Number.isFinite(storedDuration) && storedDuration > 0 ? storedDuration : 0);
  const [muted, setMuted] = useState(false);
  const {speed, volume} = usePlaybackPreferences();
  // The preview before sending has no volume control, so it ignores the saved volume.
  const volumePercent = compact ? defaultVolumePercent : muted ? 0 : volume;
  const prepareVolume = useVolumeGain(audio, volumePercent);
  const heights = useWaveform({src, audioBlob, storedDuration, storedWaveform, onDurationRead: setDuration});
  const waveformHeights = useFittedWaveform(progressBar, heights, compact);

  useEffect(() => {
    pendingSeek.current = null;
    setTimeLabel(null);
    setDuration(storedDuration && Number.isFinite(storedDuration) && storedDuration > 0 ? storedDuration : 0);
    setPlaying(false);
    setLoading(false);
    setError(false);
    updateProgressBars(progressBar.current, 0, storedDuration || 0);
  }, [src, audioBlob]);

  useEffect(() => {
    if (storedDuration && Number.isFinite(storedDuration) && storedDuration > 0) {
      setDuration(storedDuration);
    }
  }, [storedDuration]);

  useEffect(() => {
    const instance = new VoiceAudioPlayerController(() => audio.current, (status) => {
      setLoading(status.loading);
      setError(status.error);
    });
    controller.current = instance;
    return () => {
      instance.dispose();
      controller.current = null;
    };
  }, [src, audioBlob]);

  useEffect(() => {
    updateProgressBars(progressBar.current, pendingSeek.current ?? audio.current?.currentTime ?? 0, duration);
  }, [waveformHeights, duration]);

  function applySpeed(): void {
    if (audio.current) audio.current.playbackRate = speed;
  }

  useEffect(applySpeed, [speed]);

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
      prepareVolume();
      void controller.current?.play();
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
    setPlaybackSpeed(playbackSpeeds[(playbackSpeeds.indexOf(speed) + 1) % playbackSpeeds.length]);
  }

  // Muting is local to this player and never saved.
  function changeVolume(next: number): void {
    setMuted(false);
    setPlaybackVolume(clampVolumePercent(next));
  }

  function updateDuration(value: number): void {
    if (Number.isFinite(value) && value > 0) setDuration(value);
  }

  return (
    <div
      className={`MattermostVoiceMessages-messagePlayer${played === false ? ' is-unplayed' : ''}`}
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <audio ref={audio} src={src} preload="none" aria-label={ariaLabel}
        onLoadedMetadata={(event) => {
          updateDuration(event.currentTarget.duration);
          // Some browsers reset the rate while loading.
          applySpeed();
          applyPendingSeek(event.currentTarget);
        }}
        onDurationChange={(event) => updateDuration(event.currentTarget.duration)}
        onTimeUpdate={(event) => syncProgress(event.currentTarget.currentTime)}
        onPlay={(event) => {
          controller.current?.onPlay(event.currentTarget);
          applySpeed();
          prepareVolume();
          setPlaying(true);
        }}
        onPlaying={onPlayed}
        onPause={(event) => { controller.current?.onPause(event.currentTarget); setPlaying(false); }}
        onEnded={(event) => { controller.current?.onPause(event.currentTarget); setPlaying(false); seek(0); }} />
      <PlayAudioButton playing={playing} played={played} onClick={togglePlayback} />
      {loading && <ProgressIndicator label="Carregando áudio" />}
      {error && <span className="MattermostVoiceMessages-playerError" role="alert">Não foi possível reproduzir o áudio. Tente novamente.</span>}
      <VoicePlayerProgressBar ref={progressBar} duration={duration} ariaValueNow={timeLabel ?? 0} waveformHeights={waveformHeights} onSeek={seek} onSeekBy={seekBy} />
      <time className="MattermostVoiceMessages-audioTime">{formatTime(timeLabel ?? duration)}</time>
      {!compact && <VoicePlayerVolumeControl volumePercent={volumePercent} onChange={changeVolume} onMutedChange={setMuted} />}
      <button className="MattermostVoiceMessages-speedButton" type="button" onClick={changeSpeed} aria-label={`Velocidade ${speed}x`}>{speed}x</button>
      {!compact && <a className="MattermostVoiceMessages-downloadButton" href={src} download aria-label="Baixar áudio" title="Baixar áudio">
        <DownloadIcon />
      </a>}
    </div>
  );
}
