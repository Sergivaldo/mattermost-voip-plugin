import React, {useCallback, useEffect, useRef, useState} from 'react';
import VoiceAudioPlayer from './VoiceAudioPlayer';
import ProgressIndicator from './ProgressIndicator';
import VoiceRecorderController, {RecorderState} from './VoiceRecorderController';
import {maxRecordingSeconds} from '../recording/MicrophoneRecorder';
import {
  DeleteRecordingButton, CancelRecordingButton, CancelSendingButton, PauseRecordingButton,
  StopRecordingButton, SendAudioButton,
} from './IconButtons';
import {formatTime} from '../utils/DateTimeUtils';

interface Props {
  channelId: string;
  rootId: string;
  onCancel: () => void;
  onSent: () => void;
}

const recordingBars = 240;
const nearLimitSeconds = 30;
// Shorter than a second so the display does not lag after resuming in the middle of one.
const timerRefreshMs = 200;

function applyLiveLevels(container: HTMLElement | null, levels: number[]): void {
  if (!container) return;
  container.classList.add('has-live-levels');
  const bars = container.children;
  for (let index = 0; index < Math.min(bars.length, levels.length); index++) {
    (bars[index] as HTMLElement).style.setProperty('--bar-height', `${levels[index]}px`);
  }
}

const RecordingWaveform = React.memo(React.forwardRef<HTMLDivElement>((_, ref): JSX.Element => (
  <div ref={ref} className="MattermostVoiceMessages-waveform" aria-hidden="true">
    {Array.from({length: recordingBars}, (_, index) =>
      <i key={index} style={{'--bar-height': `${8 + ((index * 17 + 11) % 19)}px`} as React.CSSProperties} />
    )}
  </div>
)));

const RecordingTimer = React.memo(({readElapsedSeconds}: {readElapsedSeconds: () => number}): JSX.Element => {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setElapsed(Math.floor(readElapsedSeconds())), timerRefreshMs);
    return () => window.clearInterval(timer);
  }, [readElapsedSeconds]);
  const remaining = Math.max(0, maxRecordingSeconds - elapsed);
  return <span className="MattermostVoiceMessages-timerGroup">
    <time className="MattermostVoiceMessages-timer">{formatTime(elapsed)}</time>
    {remaining <= nearLimitSeconds && <span className="MattermostVoiceMessages-timerLimit">/ {formatTime(maxRecordingSeconds)}</span>}
  </span>;
});

export default function VoiceRecorder({channelId, rootId, onCancel, onSent}: Props): JSX.Element {
  const [state, setState] = useState<RecorderState>({status: 'starting', blob: null, error: null});
  const controller = useRef<VoiceRecorderController | null>(null);
  const waveformRef = useRef<HTMLDivElement>(null);
  const liveLevelsRef = useRef<number[]>(Array(recordingBars).fill(4));
  const hasLiveLevelsRef = useRef(false);
  const onSentRef = useRef(onSent);
  const [previewURL, setPreviewURL] = useState<string | null>(null);
  onSentRef.current = onSent;
  const readElapsedSeconds = useCallback(() => controller.current?.elapsedSeconds ?? 0, []);

  useEffect(() => {
    hasLiveLevelsRef.current = false;
    liveLevelsRef.current = Array(recordingBars).fill(4);
    const instance = new VoiceRecorderController(
      channelId,
      rootId,
      setState,
      () => onSentRef.current(),
      (peak) => {
        const height = Math.max(4, Math.min(28, Math.round(4 + Math.sqrt(Math.min(1, peak)) * 24)));
        liveLevelsRef.current.shift();
        liveLevelsRef.current.push(height);
        hasLiveLevelsRef.current = true;
        applyLiveLevels(waveformRef.current, liveLevelsRef.current);
      },
    );
    controller.current = instance;
    void instance.start();
    return () => {
      instance.dispose();
      controller.current = null;
    };
  }, [channelId, rootId]);

  useEffect(() => {
    if (state.status === 'recording' && hasLiveLevelsRef.current) {
      applyLiveLevels(waveformRef.current, liveLevelsRef.current);
    }
  }, [state.status]);

  useEffect(() => {
    if (!state.blob) { setPreviewURL(null); return; }
    const url = URL.createObjectURL(state.blob);
    setPreviewURL(url);
    return () => URL.revokeObjectURL(url);
  }, [state.blob]);

  const {status, blob, error} = state;

  function onRecording(): JSX.Element {
    return <div className="MattermostVoiceMessages-recorderControls">
      <DeleteRecordingButton onClick={onCancel} />
      <span className="MattermostVoiceMessages-recordingDot" aria-hidden="true" />
      <RecordingTimer readElapsedSeconds={readElapsedSeconds} />
      <RecordingWaveform ref={waveformRef} />
      {controller.current?.supportsPause && <PauseRecordingButton paused={status === 'paused'}
        onClick={() => status === 'paused' ? controller.current?.resume() : controller.current?.pause()} />}
      <StopRecordingButton onClick={() => controller.current?.stop()} />
    </div>;
  }

  function onStarting(): JSX.Element {
    return <div className="MattermostVoiceMessages-recorderControls">
      <CancelRecordingButton onClick={onCancel} />
      <ProgressIndicator label="Aguardando o microfone" />
    </div>;
  }

  function onPreview(): JSX.Element | null {
    if (error && !blob) return null;
    return <div className="MattermostVoiceMessages-recorderControls">
      {!error && <DeleteRecordingButton onClick={onCancel} />}
      {previewURL && blob && <VoiceAudioPlayer src={previewURL} audioBlob={blob} ariaLabel="Prévia da mensagem de voz" compact={true} />}
      {!error && <SendAudioButton onClick={() => void controller.current?.send()} disabled={!blob} />}
    </div>;
  }

  function onSending(): JSX.Element {
    return <div className="MattermostVoiceMessages-recorderControls">
      <CancelSendingButton onClick={onCancel} />
      <ProgressIndicator label="Enviando áudio" />
    </div>;
  }

  const statusView: Record<RecorderState['status'], () => JSX.Element | null> = {
    starting: onStarting,
    recording: onRecording,
    paused: onRecording,
    preview: onPreview,
    sending: onSending,
  };

  return (
    <div className={`MattermostVoiceMessages-recorder is-${status}`} aria-live="polite">
      {statusView[status]()}
      {error && <div className="MattermostVoiceMessages-error" role="alert">
        <span>{error}</span>
        <button className="MattermostVoiceMessages-retryButton" type="button" onClick={() => blob ? void controller.current?.send() : void controller.current?.start()}>
          {blob ? 'Tentar enviar novamente' : 'Tentar novamente'}
        </button>
        <button className="MattermostVoiceMessages-cancelButton" type="button" onClick={onCancel}>Cancelar</button>
      </div>}
    </div>
  );
}
