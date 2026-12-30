import {afterEach, describe, expect, it, vi} from 'vitest';
import {sendVoiceMessage} from '../../src/api/voiceApi';

describe('voiceApi', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('forwards the abort signal to fetch and propagates AbortError when canceled', async () => {
    const controller = new AbortController();
    let capturedSignal: AbortSignal | undefined;
    vi.stubGlobal('fetch', vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      capturedSignal = init?.signal as AbortSignal | undefined;
      return Promise.reject(new DOMException('Aborted', 'AbortError'));
    }));

    controller.abort();
    await expect(sendVoiceMessage('channel-1', new Blob(['audio']), {signal: controller.signal})).rejects.toMatchObject({
      name: 'AbortError',
    });

    controller.abort();
    const freshController = new AbortController();
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      capturedSignal = init?.signal as AbortSignal | undefined;
      freshController.abort();
      return Promise.reject(new DOMException('Aborted', 'AbortError'));
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(sendVoiceMessage('channel-1', new Blob(['audio']), {signal: freshController.signal})).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(capturedSignal).toBe(freshController.signal);
  });

  it('notifies the uploaded file ID and skips re-uploading when retrying with uploadedFileId', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({file_infos: [{id: 'uploaded-file-1'}]}),
      } as unknown as Response)
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: async () => 'post error',
      } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({id: 'post-1'}),
      } as unknown as Response)
      .mockResolvedValue({ok: true} as Response);
    vi.stubGlobal('fetch', fetchMock);

    let rememberedFileId: string | undefined;
    await expect(sendVoiceMessage('channel-1', new Blob(['audio']), {
      onUploaded: (fileId) => { rememberedFileId = fileId; },
    })).rejects.toThrow('post error');

    expect(rememberedFileId).toBe('uploaded-file-1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v4/files');
    expect(fetchMock.mock.calls[1][0]).toBe('/plugins/junior.sergivaldo.mattermost-voice-messages/voice-posts');

    await sendVoiceMessage('channel-1', new Blob(['audio']), {uploadedFileId: rememberedFileId});
    expect(fetchMock.mock.calls[2][0]).toBe('/plugins/junior.sergivaldo.mattermost-voice-messages/voice-posts');
    expect(JSON.parse(fetchMock.mock.calls[2][1].body as string).file_ids).toEqual(['uploaded-file-1']);
  });

  it('sends root_id only for thread replies', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ok: true} as Response);
    vi.stubGlobal('fetch', fetchMock);

    await sendVoiceMessage('channel-1', new Blob(['audio']), {uploadedFileId: 'file-1', rootId: 'root-1'});
    await sendVoiceMessage('channel-1', new Blob(['audio']), {uploadedFileId: 'file-1', rootId: ''});

    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string).root_id).toBe('root-1');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body as string)).not.toHaveProperty('root_id');
  });

  it('sends the quoted moment only when there is one', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ok: true} as Response);
    vi.stubGlobal('fetch', fetchMock);

    await sendVoiceMessage('channel-1', new Blob(['audio']), {uploadedFileId: 'file-1', rootId: 'root-1', quote: {postId: 'post-1', seconds: 12.5}});
    await sendVoiceMessage('channel-1', new Blob(['audio']), {uploadedFileId: 'file-1', rootId: 'root-1'});

    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string).quote).toEqual({voice_quote_post_id: 'post-1', voice_quote_seconds: 12.5});
    expect(JSON.parse(fetchMock.mock.calls[1][1].body as string)).not.toHaveProperty('quote');
  });

  it('marks the channel as viewed after a channel message but not after a thread reply', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ok: true} as Response);
    vi.stubGlobal('fetch', fetchMock);
    const viewCalls = (): unknown[] => fetchMock.mock.calls.filter(([url]) => url === '/api/v4/channels/members/me/view');

    await sendVoiceMessage('channel-1', new Blob(['audio']), {uploadedFileId: 'file-1', rootId: 'root-1'});
    expect(viewCalls()).toHaveLength(0);
    await sendVoiceMessage('channel-1', new Blob(['audio']), {uploadedFileId: 'file-1'});
    expect(viewCalls()).toHaveLength(1);
  });
});
