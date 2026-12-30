const voiceAudioConstraints: MediaTrackConstraints = {
  autoGainControl: true,
  echoCancellation: true,
  noiseSuppression: true,
};

export async function openMicrophoneStream(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({audio: voiceAudioConstraints});
  } catch (cause) {
    const name = cause instanceof DOMException ? cause.name : '';
    if (name === 'OverconstrainedError' || name === 'TypeError') {
      return navigator.mediaDevices.getUserMedia({audio: true});
    }
    throw cause;
  }
}

export function microphoneError(cause: unknown): string {
  const name = cause instanceof DOMException ? cause.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'O acesso ao microfone foi bloqueado. Permita o uso do microfone nas configurações do navegador e tente novamente.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Nenhum microfone foi encontrado. Conecte ou habilite um microfone e tente novamente.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'O microfone está indisponível ou sendo usado por outro aplicativo. Libere-o e tente novamente.';
  }
  return 'Não foi possível acessar o microfone. Verifique as permissões e a conexão do dispositivo e tente novamente.';
}
