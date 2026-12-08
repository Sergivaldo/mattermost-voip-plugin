import React from 'react';

interface IconProps {
  name: string;
  className?: string;
}

function Icon({name, className = ''}: IconProps): JSX.Element {
  return <i className={`icon icon-${name}${className ? ` ${className}` : ''}`} aria-hidden="true" />;
}

export const MicrophoneIcon = (props: {className?: string}): JSX.Element => <Icon name="microphone" {...props} />;
export const DownloadIcon = (props: {className?: string}): JSX.Element => <Icon name="download-outline" {...props} />;

type ButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'className' | 'aria-label'>;

interface IconButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  iconName: string;
}

function IconButton({iconName, children, ...props}: IconButtonProps): JSX.Element {
  return <button {...props} type="button"><Icon name={iconName} />{children}</button>;
}

export const DeleteRecordingButton = (props: ButtonProps): JSX.Element => <IconButton
  iconName="trash-can-outline" className="MattermostVoiceMessages-deleteButton" aria-label="Apagar gravação" {...props} />;

export const CancelRecordingButton = (props: ButtonProps): JSX.Element => <IconButton
  iconName="trash-can-outline" className="MattermostVoiceMessages-deleteButton" aria-label="Cancelar gravação" {...props} />;

export const CancelSendingButton = (props: ButtonProps): JSX.Element => <IconButton
  iconName="trash-can-outline" className="MattermostVoiceMessages-deleteButton" aria-label="Cancelar envio" {...props} />;

export const StopRecordingButton = (props: ButtonProps): JSX.Element => <IconButton
  iconName="square" className="MattermostVoiceMessages-stopButton" aria-label="Parar gravação" {...props} />;

export const SendAudioButton = (props: ButtonProps): JSX.Element => <IconButton
  iconName="send" className="MattermostVoiceMessages-sendButton" aria-label="Enviar áudio" {...props} />;

export const PlayAudioButton = ({playing, ...props}: ButtonProps & {playing: boolean}): JSX.Element =>
  <IconButton iconName={playing ? 'pause' : 'play'} className="MattermostVoiceMessages-playButton"
    aria-label={playing ? 'Pausar áudio' : 'Reproduzir áudio'} {...props} />;
