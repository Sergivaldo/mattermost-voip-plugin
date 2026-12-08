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
});
