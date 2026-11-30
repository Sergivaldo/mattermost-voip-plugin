import React, {useEffect, useRef, useState} from 'react';
import {sendVoiceMessage} from '../api/voiceApi';
import VoiceAudioPlayer from './VoiceAudioPlayer';

type Status = 'starting' | 'recording' | 'preview' | 'sending';
const mimeTypes = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];
const audioBitrate = 24_000;

interface Props {
  channelId: string;
  onCancel: () => void;
  onSent: () => void;
}

function formatTime(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
  const seconds = (totalSeconds % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
}

function ProgressIndicator({label}: {label: string}): JSX.Element {
  return <span className="MattermostVoiceMessages-sending" role="status" aria-label={label}>
    <span className="MattermostVoiceMessages-progressIndicator" aria-hidden="true" />
  </span>;
}

export default function VoiceRecorder({channelId, onCancel, onSent}: Props): JSX.Element {
  const [status, setStatus] = useState<Status>('starting');
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewURL, setPreviewURL] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<BlobPart[]>([]);
  const startedAt = useRef(Date.now());
  const disposed = useRef(false);

  useEffect(() => {
    if (!blob) { setPreviewURL(null); return; }
    const url = URL.createObjectURL(blob);
    setPreviewURL(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  useEffect(() => {
    disposed.current = false;
    return () => {
      disposed.current = true;
      if (recorder.current && recorder.current.state !== 'inactive') {
        recorder.current.onstop = null;
        recorder.current.stop();
      }
      stream.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    if (status !== 'recording') return;
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - startedAt.current) / 1000)), 250);
    return () => window.clearInterval(timer);
  }, [status]);

  function stopStream(): void {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  }

  async function start(): Promise<void> {
    setError(null);
    setStatus('starting');
    if (!window.isSecureContext) { setError('A gravação exige HTTPS ou localhost.'); setStatus('preview'); return; }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Este ambiente não oferece suporte à gravação de áudio.'); setStatus('preview');
      return;
    }
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({audio: true});
      if (disposed.current) {
        mediaStream.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = mediaStream;
      chunks.current = [];
      const mimeType = mimeTypes.find((type) => MediaRecorder.isTypeSupported(type));
      const options: MediaRecorderOptions = {audioBitsPerSecond: audioBitrate};
      if (mimeType) options.mimeType = mimeType;
      const mediaRecorder = new MediaRecorder(mediaStream, options);
      recorder.current = mediaRecorder;
      mediaRecorder.ondataavailable = (event) => { if (event.data.size) chunks.current.push(event.data); };
      mediaRecorder.onerror = () => { setError('Erro durante a gravação.'); setStatus('preview'); stopStream(); };
      mediaRecorder.onstop = () => {
        const result = new Blob(chunks.current, {type: mediaRecorder.mimeType || 'audio/webm'});
        chunks.current = [];
        recorder.current = null;
        stopStream();
        if (!result.size) { setError('Nenhum áudio foi capturado.'); setStatus('preview'); return; }
        setBlob(result);
        setStatus('preview');
      };
      startedAt.current = Date.now();
      setElapsed(0);
      mediaRecorder.start();
      setStatus('recording');
    } catch (cause) {
      stopStream();
      if (disposed.current) return;
      setStatus('preview');
      setError(cause instanceof Error ? cause.message : 'Não foi possível acessar o microfone.');
    }
  }

  useEffect(() => { void start(); }, []);

  function stop(): void {
    if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop();
  }

  async function send(): Promise<void> {
    if (!blob) return;
    setStatus('sending');
    setError(null);
    try {
      await sendVoiceMessage(channelId, blob);
      setBlob(null);
      onSent();
    } catch (cause) {
      setStatus('preview');
      setError(cause instanceof Error ? cause.message : 'Não foi possível enviar o áudio.');
    }
  }

  return (
    <div className={`MattermostVoiceMessages-recorder is-${status}`} aria-live="polite">
      {status === 'recording' && <>
        <div className="MattermostVoiceMessages-recorderControls">
          <button type="button" className="MattermostVoiceMessages-deleteButton" aria-label="Apagar gravação" onClick={onCancel}>
            <i className="icon icon-trash-can-outline" aria-hidden="true" />
          </button>
          <span className="MattermostVoiceMessages-recordingDot" aria-hidden="true" />
          <time className="MattermostVoiceMessages-timer">{formatTime(elapsed)}</time>
          <div className="MattermostVoiceMessages-waveform" aria-hidden="true">{Array.from({length: 36}, (_, index) =>
            <i key={index} style={{'--bar-height': `${8 + ((index * 17 + 11) % 19)}px`} as React.CSSProperties} />
          )}</div>
          <button type="button" className="MattermostVoiceMessages-stopButton" aria-label="Parar gravação" onClick={stop}>
            <i className="icon icon-square" aria-hidden="true" />
          </button>
        </div>
      </>}
      {status === 'starting' && <div className="MattermostVoiceMessages-recorderControls">
        <button type="button" className="MattermostVoiceMessages-deleteButton" aria-label="Cancelar gravação" onClick={onCancel}><i className="icon icon-trash-can-outline" aria-hidden="true" /></button>
        <ProgressIndicator label="Aguardando o microfone" />
      </div>}
      {status === 'preview' && <>
        <div className="MattermostVoiceMessages-recorderControls">
          <button type="button" className="MattermostVoiceMessages-deleteButton" aria-label="Apagar gravação" onClick={onCancel}><i className="icon icon-trash-can-outline" aria-hidden="true" /></button>
          {previewURL && blob && <VoiceAudioPlayer src={previewURL} audioBlob={blob} ariaLabel="Prévia da mensagem de voz" />}
          <button type="button" className="MattermostVoiceMessages-sendButton" onClick={() => void send()} disabled={!blob} aria-label="Enviar áudio">
            <i className="icon icon-send" aria-hidden="true" />
          </button>
        </div>
      </>}
      {status === 'sending' && <div className="MattermostVoiceMessages-recorderControls">
        <button type="button" className="MattermostVoiceMessages-deleteButton" aria-label="Cancelar envio" onClick={onCancel}><i className="icon icon-trash-can-outline" aria-hidden="true" /></button>
        <ProgressIndicator label="Enviando áudio" />
      </div>}
      {error && <p className="MattermostVoiceMessages-error" role="alert">{error}<button type="button" onClick={() => void start()}>Tentar novamente</button></p>}
    </div>
  );
}
