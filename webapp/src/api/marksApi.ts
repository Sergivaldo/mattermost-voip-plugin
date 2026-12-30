import {Client4} from 'mattermost-redux/client';
import {PLUGIN_ID} from '../manifest';
import type {VoiceMark} from '../marks/VoiceMark';
import {path, responseError} from './voiceApi';

const marksPath = `/plugins/${PLUGIN_ID}/voice-marks`;

export async function fetchMarks(postIds: string[]): Promise<Record<string, VoiceMark[]>> {
  const response = await fetch(path(`${marksPath}?post_ids=${postIds.join(',')}`), Client4.getOptions({method: 'get'}));
  if (!response.ok) throw new Error(await responseError(response));
  return await response.json() as Record<string, VoiceMark[]>;
}

export async function saveMarks(postId: string, marks: VoiceMark[]): Promise<void> {
  const response = await fetch(path(marksPath), Client4.getOptions({
    method: 'put', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({post_id: postId, marks}),
  }));
  if (!response.ok) throw new Error(await responseError(response));
}
