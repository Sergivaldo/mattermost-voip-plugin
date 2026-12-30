import {describe, expect, it, vi} from 'vitest';
import Plugin from '../src/plugin';
import type {MattermostStore, PluginRegistry} from '../src/types/mattermost-webapp';

describe('Plugin', () => {
  it('registers the recorder, the menu option and the voice post, and removes them', () => {
    const registry = {
      registerChannelComposerBannerComponent: vi.fn(() => 'recorder'),
      registerFileUploadMethod: vi.fn(() => 'menu'),
      registerPostTypeComponent: vi.fn(() => 'post'),
      unregisterComponent: vi.fn(),
      unregisterPostTypeComponent: vi.fn(),
    } satisfies PluginRegistry;
    const store: MattermostStore = {getState: () => ({entities: {users: {currentUserId: 'me'}}})};
    const plugin = new Plugin();

    plugin.initialize(registry, store);
    expect(registry.registerPostTypeComponent).toHaveBeenCalledWith('custom_voice_message', expect.any(Function));

    plugin.uninitialize(registry);
    expect(registry.unregisterComponent.mock.calls).toEqual([['recorder'], ['menu']]);
    expect(registry.unregisterPostTypeComponent).toHaveBeenCalledWith('post');
  });
});
