import type {ComponentType} from 'react';
import type {Channel} from '@mattermost/types/channels';
import type {Post} from '@mattermost/types/posts';

export interface PluginRegistry {
  registerChannelComposerBannerComponent(component: ComponentType<{channel: Channel}>): string;
  registerPostTypeComponent(type: string, component: ComponentType<{post: Post}>): string;
  unregisterComponent(id: string): void;
  unregisterPostTypeComponent(id: string): void;
}

export interface MattermostStore {
  getState(): {
    entities?: {general?: {config?: {SiteURL?: string}}};
  };
}
