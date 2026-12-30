import React from 'react';

interface IconProps {
  name: string;
  className?: string;
}

function Icon({name, className = ''}: IconProps): JSX.Element {
  return <i className={`icon icon-${name}${className ? ` ${className}` : ''}`} aria-hidden="true" />;
}

export const MicrophoneIcon = (props: {className?: string}): JSX.Element => <Icon name="microphone" {...props} />;
export const ReplyIcon = (props: {className?: string}): JSX.Element => <Icon name="reply-outline" {...props} />;
export const BookmarkIcon = (): JSX.Element => <Icon name="bookmark-outline" />;
export const EditIcon = (): JSX.Element => <Icon name="pencil-outline" />;
export const DeleteIcon = (): JSX.Element => <Icon name="trash-can-outline" />;
export const PlusIcon = (): JSX.Element => <Icon name="plus" />;
export const MoreIcon = (props: {className?: string}): JSX.Element => <Icon name="dots-vertical" {...props} />;
export const DownloadIcon = (props: {className?: string}): JSX.Element => <Icon name="download-outline" {...props} />;

export function VolumeIcon({level}: {level: number}): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
      <path d="M3 9v6h4l5 5V4L7 9H3z" />
      {level === 0 ? (
        <path d="M16.5 9.4 15.1 8l-2.6 2.6L9.9 8 8.5 9.4l2.6 2.6-2.6 2.6L9.9 16l2.6-2.6 2.6 2.6 1.4-1.4-2.6-2.6 2.6-2.6z" transform="translate(4 0)" />
      ) : (
        <>
          <path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02z" />
          {level > 100 && <path d="M14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z" />}
        </>
      )}
    </svg>
  );
}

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

// A single button for both actions, so it keeps the keyboard focus when toggled.
export const PauseRecordingButton = ({paused, ...props}: ButtonProps & {paused: boolean}): JSX.Element => <IconButton
  iconName={paused ? 'microphone' : 'pause'} className="MattermostVoiceMessages-pauseButton"
  aria-label={paused ? 'Retomar gravação' : 'Pausar gravação'} {...props} />;

export const StopRecordingButton = (props: ButtonProps): JSX.Element => <IconButton
  iconName="square" className="MattermostVoiceMessages-stopButton" aria-label="Parar gravação" {...props} />;

export const SendAudioButton = (props: ButtonProps): JSX.Element => <IconButton
  iconName="send" className="MattermostVoiceMessages-sendButton" aria-label="Enviar áudio" {...props} />;

// `played` is left out where it does not apply, such as the preview before sending.
export function PlayAudioButton({playing, played, ...props}: ButtonProps & {playing: boolean; played?: boolean}): JSX.Element {
  const playedClass = played === undefined ? '' : played ? ' is-played' : ' is-unplayed';
  const playLabel = played === false ? 'Reproduzir áudio não ouvido' : 'Reproduzir áudio';
  return <IconButton iconName={playing ? 'pause' : 'play'} className={`MattermostVoiceMessages-playButton${playedClass}`}
    aria-label={playing ? 'Pausar áudio' : playLabel} {...props} />;
}
