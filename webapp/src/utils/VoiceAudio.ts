import type {Post} from '@mattermost/types/posts';
import {getVoiceFileURL} from '../api/voiceApi';

export interface VoiceAudio {
  url: string;
  duration?: number;
  waveform?: number[];
}

function isWaveform(value: unknown): value is number[] {
  return Array.isArray(value) && value.length === 48 && value.every((bar) => typeof bar === 'number' && bar >= 0 && bar <= 255);
}

/** The audio of a voice post, or null when the post has none. */
export function readVoiceAudio(post: Post): VoiceAudio | null {
  const {voice_file_id: propFileId, voice_duration: duration, voice_waveform: waveform} = post.props ?? {};
  // Posts from old versions have the file only in the props.
  const fileId = post.file_ids?.[0] ?? (typeof propFileId === 'string' ? propFileId : undefined);
  if (!fileId) return null;
  return {
    url: getVoiceFileURL(fileId),
    duration: typeof duration === 'number' && Number.isFinite(duration) ? duration : undefined,
    waveform: isWaveform(waveform) ? waveform : undefined,
  };
}
