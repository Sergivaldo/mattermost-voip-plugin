import {describe, expect, it, vi} from 'vitest';
import Plugin from '../src/plugin';
import type {MattermostStore, PluginRegistry} from '../src/types/mattermost-webapp';

describe('Plugin', () => {
  it('registers the recorder, the menu option and the voice post, and removes them', () => {
    const registry = {
      registerChannelComposerBannerComponent: vi.fn(() => 'recorder'),
      registerFileUploadMethod: vi.fn(() => 'menu'),
      registerMessageWillBePostedHook: vi.fn(() => 'hook'),
      registerPostMessageAttachmentComponent: vi.fn(() => 'attachment'),
      registerWebSocketEventHandler: vi.fn(),
      unregisterWebSocketEventHandler: vi.fn(),
      registerPostTypeComponent: vi.fn(() => 'post'),
      unregisterComponent: vi.fn(),
      unregisterPostTypeComponent: vi.fn(),
    } satisfies PluginRegistry;
    const store: MattermostStore = {getState: () => ({entities: {users: {currentUserId: 'me'}}}), dispatch: vi.fn(), subscribe: () => () => undefined};
    const plugin = new Plugin();

    plugin.initialize(registry, store);
    expect(registry.registerPostTypeComponent).toHaveBeenCalledWith('custom_voice_message', expect.any(Function));

    plugin.uninitialize(registry);
    expect(registry.unregisterComponent.mock.calls).toEqual([['recorder'], ['recorder'], ['menu'], ['hook'], ['attachment']]);
    expect(registry.unregisterPostTypeComponent).toHaveBeenCalledWith('post');
    expect(registry.unregisterWebSocketEventHandler).toHaveBeenCalledWith('custom_junior.sergivaldo.mattermost-voice-messages_marks_updated');
  });
});
