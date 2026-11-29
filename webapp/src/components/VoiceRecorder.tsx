import React, {useEffect, useRef, useState} from 'react';
import {sendVoiceMessage} from '../api/voiceApi';

type Status = 'idle' | 'recording' | 'preview' | 'sending';
const mimeTypes = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];

interface Props {
  channelId: string;
  onCancel: () => void;
  onSent: () => void;
}

export default function VoiceRecorder({channelId, onCancel, onSent}: Props): JSX.Element {
  const [status, setStatus] = useState<Status>('idle');
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewURL, setPreviewURL] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<BlobPart[]>([]);

  useEffect(() => {
    if (!blob) { setPreviewURL(null); return; }
    const url = URL.createObjectURL(blob);
    setPreviewURL(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  useEffect(() => () => {
    if (recorder.current && recorder.current.state !== 'inactive') {
      recorder.current.onstop = null;
      recorder.current.stop();
    }
    stream.current?.getTracks().forEach((track) => track.stop());
  }, []);

  function stopStream(): void {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  }

  async function start(): Promise<void> {
    setError(null);
    if (!window.isSecureContext) { setError('A gravação exige HTTPS ou localhost.'); return; }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Este ambiente não oferece suporte à gravação de áudio.');
      return;
    }
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({audio: true});
      stream.current = mediaStream;
      chunks.current = [];
      const mimeType = mimeTypes.find((type) => MediaRecorder.isTypeSupported(type));
      const mediaRecorder = mimeType ? new MediaRecorder(mediaStream, {mimeType}) : new MediaRecorder(mediaStream);
      recorder.current = mediaRecorder;
      mediaRecorder.ondataavailable = (event) => { if (event.data.size) chunks.current.push(event.data); };
      mediaRecorder.onerror = () => { setError('Erro durante a gravação.'); setStatus('idle'); stopStream(); };
      mediaRecorder.onstop = () => {
        const result = new Blob(chunks.current, {type: mediaRecorder.mimeType || 'audio/webm'});
        chunks.current = [];
        recorder.current = null;
        stopStream();
        if (!result.size) { setError('Nenhum áudio foi capturado.'); setStatus('idle'); return; }
        setBlob(result);
        setStatus('preview');
      };
      mediaRecorder.start();
      setStatus('recording');
    } catch (cause) {
      stopStream();
      setStatus('idle');
      setError(cause instanceof Error ? cause.message : 'Não foi possível acessar o microfone.');
    }
  }

  function stop(): void {
    if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop();
  }

  function discard(): void {
    setBlob(null);
    setError(null);
    setStatus('idle');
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
    <div className="MattermostVoiceMessages-recorder" aria-live="polite">
      {status === 'idle' && <><span>Pronto para gravar</span><button type="button" onClick={start}>Iniciar gravação</button><button type="button" onClick={onCancel}>Cancelar</button></>}
      {status === 'recording' && <><strong>Gravando…</strong><button type="button" onClick={stop}>Parar</button><button type="button" onClick={onCancel}>Cancelar</button></>}
      {status === 'preview' && <>{previewURL && <audio controls preload="metadata" src={previewURL} />}<button type="button" onClick={discard}>Descartar</button><button type="button" onClick={send}>Enviar áudio</button></>}
      {status === 'sending' && <span>Enviando áudio…</span>}
      {error && <p className="MattermostVoiceMessages-error" role="alert">{error}</p>}
    </div>
  );
}
