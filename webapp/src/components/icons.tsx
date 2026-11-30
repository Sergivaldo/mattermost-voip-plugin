import React from 'react';
import Icon, {IconProps} from './Icon';

const makeIcon = (name: string) => function NamedIcon(props: IconProps = {}): JSX.Element {
  return <Icon name={name} {...props} />;
};

export const MicrophoneIcon = makeIcon('microphone');
export const TrashIcon = makeIcon('trash-can-outline');
export const StopIcon = makeIcon('square');
export const SendIcon = makeIcon('send');
export const PlayIcon = makeIcon('play');
export const PauseIcon = makeIcon('pause');
export const DownloadIcon = makeIcon('download-outline');
