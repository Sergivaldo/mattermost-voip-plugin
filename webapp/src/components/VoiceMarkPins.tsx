import React from 'react';
import {useVoiceMarks} from '../marks/marksStore';
import {formatTime} from '../utils/DateTimeUtils';

interface Props {
  postId?: string;
  duration: number;
  onPlayFrom: (seconds: number) => void;
}

/** The marks over the waveform. The same marks can be reached with the keyboard in the panel. */
export default function VoiceMarkPins({postId, duration, onPlayFrom}: Props): JSX.Element | null {
  const marks = useVoiceMarks(postId);
  if (!duration || !marks.length) return null;
  return <div className="MattermostVoiceMessages-pins">
    {marks.map(({seconds, name}) => <button key={seconds} type="button" tabIndex={-1} aria-label={`${formatTime(seconds)} ${name}`}
      data-tooltip={`${formatTime(seconds)} · ${name}`} style={{left: `${Math.min(100, seconds / duration * 100)}%`}} onClick={() => onPlayFrom(seconds)} />)}
  </div>;
}
