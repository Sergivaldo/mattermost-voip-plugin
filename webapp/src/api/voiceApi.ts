import {Client4} from 'mattermost-redux/client';
import {PLUGIN_ID} from '../manifest';
import {toQuoteProps, VoiceQuote} from '../quote/VoiceQuote';
import {readAudioMetadata} from '../utils/AudioMetadata';

interface UploadResponse {
  file_infos?: Array<{id: string}>;
}

let sitePath = '';

export function configureSiteURL(siteURL?: string): void {
  if (!siteURL) {
    sitePath = '';
    return;
  }
  try {
    sitePath = new URL(siteURL).pathname.replace(/\/$/, '');
  } catch {
    sitePath = '';
  }
}

export function path(urlPath: string): string {
  return `${sitePath}${urlPath}`;
}

function extensionForMimeType(mimeType: string): string {
  const value = mimeType.toLowerCase();
  if (value.includes('ogg')) return 'ogg';
  if (value.includes('mp4')) return 'm4a';
  return 'webm';
}

export async function responseError(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  try {
    const body = JSON.parse(text) as {message?: string; error?: string};
    return body.message || body.error || text || `Request failed (${response.status})`;
  } catch {
    return text.trim() || `Request failed (${response.status})`;
  }
}

export interface SendVoiceMessageOptions {
  rootId?: string;
  quote?: VoiceQuote;
  signal?: AbortSignal;
  uploadedFileId?: string;
  onUploaded?: (fileId: string) => void;
}

function isAbortError(cause: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  return typeof cause === 'object' && cause !== null && 'name' in cause && (cause as {name?: unknown}).name === 'AbortError';
}

async function uploadVoiceFile(channelId: string, audio: Blob, signal?: AbortSignal): Promise<string> {
  const form = new FormData();
  form.append('channel_id', channelId);
  form.append('files', audio, `voice-message-${Date.now()}.${extensionForMimeType(audio.type)}`);

  let upload: Response;
  try {
    upload = await fetch(path('/api/v4/files'), Client4.getOptions({method: 'post', body: form, signal}));
  } catch (cause) {
    if (isAbortError(cause, signal)) throw cause;
    throw new Error('O envio foi interrompido. Verifique sua conexão e tente enviar novamente.');
  }
  if (!upload.ok) throw new Error(await responseError(upload));

  const body = await upload.json() as UploadResponse;
  const fileId = body.file_infos?.[0]?.id;
  if (!fileId) throw new Error('Mattermost did not return an uploaded file ID.');
  return fileId;
}

// Mattermost leaves the channel unread for the author of a post created by a plugin.
function markChannelViewed(channelId: string): void {
  const options = Client4.getOptions({
    method: 'post', body: JSON.stringify({channel_id: channelId, collapsed_threads_supported: true}),
  });
  void fetch(path('/api/v4/channels/members/me/view'), {...options, keepalive: true}).catch(() => undefined);
}

export async function sendVoiceMessage(channelId: string, audio: Blob, options?: SendVoiceMessageOptions): Promise<void> {
  let metadata: {duration: number; waveform: number[]} | undefined;
  try {
    metadata = await readAudioMetadata(audio);
  } catch {
    // Preserve sending on browsers that cannot decode the recorded container.
  }
  if (options?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  let fileId = options?.uploadedFileId;
  if (!fileId) {
    fileId = await uploadVoiceFile(channelId, audio, options?.signal);
    options?.onUploaded?.(fileId);
  }

  let createPost: Response;
  try {
    createPost = await fetch(path(`/plugins/${PLUGIN_ID}/voice-posts`), Client4.getOptions({
      method: 'post', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        channel_id: channelId, root_id: options?.rootId || undefined, file_ids: [fileId], ...metadata,
        quote: options?.quote && toQuoteProps(options.quote),
      }),
      signal: options?.signal,
    }));
  } catch (cause) {
    if (isAbortError(cause, options?.signal)) throw cause;
    throw new Error('O áudio foi enviado, mas a mensagem não foi criada. Verifique sua conexão e tente enviar novamente.');
  }
  if (!createPost.ok) throw new Error(await responseError(createPost));
  if (!options?.rootId) markChannelViewed(channelId);
}

export function getVoiceFileURL(fileId: string): string {
  return path(`/api/v4/files/${encodeURIComponent(fileId)}`);
}
