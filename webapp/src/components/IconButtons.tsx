import React from 'react';
import IconButton from './IconButton';
import {MicrophoneIcon, TrashIcon, StopIcon, SendIcon, PlayIcon, PauseIcon} from './icons';

type ButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'className' | 'aria-label'>;

export const MicrophoneButton = (props: ButtonProps): JSX.Element => <IconButton
  Icon={MicrophoneIcon} className="MattermostVoiceMessages-microphoneButton" aria-label="Gravar mensagem de voz" {...props} />;

export const DeleteRecordingButton = (props: ButtonProps): JSX.Element => <IconButton
  Icon={TrashIcon} className="MattermostVoiceMessages-deleteButton" aria-label="Apagar gravação" {...props} />;

export const CancelRecordingButton = (props: ButtonProps): JSX.Element => <IconButton
  Icon={TrashIcon} className="MattermostVoiceMessages-deleteButton" aria-label="Cancelar gravação" {...props} />;

export const CancelSendingButton = (props: ButtonProps): JSX.Element => <IconButton
  Icon={TrashIcon} className="MattermostVoiceMessages-deleteButton" aria-label="Cancelar envio" {...props} />;

export const StopRecordingButton = (props: ButtonProps): JSX.Element => <IconButton
  Icon={StopIcon} className="MattermostVoiceMessages-stopButton" aria-label="Parar gravação" {...props} />;

export const SendAudioButton = (props: ButtonProps): JSX.Element => <IconButton
  Icon={SendIcon} className="MattermostVoiceMessages-sendButton" aria-label="Enviar áudio" {...props} />;

export const PlayAudioButton = ({playing, ...props}: ButtonProps & {playing: boolean}): JSX.Element =>
  <IconButton Icon={playing ? PauseIcon : PlayIcon} className="MattermostVoiceMessages-playButton"
    aria-label={playing ? 'Pausar áudio' : 'Reproduzir áudio'} {...props} />;
