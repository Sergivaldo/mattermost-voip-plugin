import React, {useEffect, useRef, useState} from 'react';
import VoiceAudioPlayer from './VoiceAudioPlayer';
import ProgressIndicator from './ProgressIndicator';
import VoiceRecorderController, {RecorderState} from './VoiceRecorderController';
import {DeleteRecordingButton, CancelRecordingButton, CancelSendingButton, StopRecordingButton, SendAudioButton} from './IconButtons';
import {formatTime} from '../utils/DateTimeUtils';

interface Props {
  channelId: string;
  onCancel: () => void;
  onSent: () => void;
}

const RecordingWaveform = React.memo((): JSX.Element => <div className="MattermostVoiceMessages-waveform" aria-hidden="true">
  {Array.from({length: 36}, (_, index) =>
    <i key={index} style={{'--bar-height': `${8 + ((index * 17 + 11) % 19)}px`} as React.CSSProperties} />
  )}
</div>);

const RecordingTimer = React.memo((): JSX.Element => {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const startedAt = Date.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return <time className="MattermostVoiceMessages-timer">{formatTime(elapsed)}</time>;
});

export default function VoiceRecorder({channelId, onCancel, onSent}: Props): JSX.Element {
  const [state, setState] = useState<RecorderState>({status: 'starting', blob: null, error: null});
  const controller = useRef<VoiceRecorderController | null>(null);
  const onSentRef = useRef(onSent);
  const [previewURL, setPreviewURL] = useState<string | null>(null);
  onSentRef.current = onSent;

  useEffect(() => {
    const instance = new VoiceRecorderController(channelId, setState, () => onSentRef.current());
    controller.current = instance;
    void instance.start();
    return () => {
      instance.dispose();
      controller.current = null;
    };
  }, [channelId]);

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
      <RecordingTimer />
      <RecordingWaveform />
      <StopRecordingButton onClick={() => controller.current?.stop()} />
    </div>;
  }

  function onStarting(): JSX.Element {
    return <div className="MattermostVoiceMessages-recorderControls">
      <CancelRecordingButton onClick={onCancel} />
      <ProgressIndicator label="Aguardando o microfone" />
    </div>;
  }

  function onPreview(): JSX.Element {
    if (error) {
      return <div className="MattermostVoiceMessages-recorderControls">
        {previewURL && blob && <VoiceAudioPlayer src={previewURL} audioBlob={blob} ariaLabel="Prévia da mensagem de voz" />}
      </div>;
    }
    return <div className="MattermostVoiceMessages-recorderControls">
      <DeleteRecordingButton onClick={onCancel} />
      {previewURL && blob && <VoiceAudioPlayer src={previewURL} audioBlob={blob} ariaLabel="Prévia da mensagem de voz" />}
      <SendAudioButton onClick={() => void controller.current?.send()} disabled={!blob} />
    </div>;
  }

  function onSending(): JSX.Element {
    return <div className="MattermostVoiceMessages-recorderControls">
      <CancelSendingButton onClick={onCancel} />
      <ProgressIndicator label="Enviando áudio" />
    </div>;
  }

  const statusView: Record<RecorderState['status'], () => JSX.Element> = {
    starting: onStarting,
    recording: onRecording,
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
