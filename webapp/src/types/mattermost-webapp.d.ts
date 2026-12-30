import type {ComponentType, ReactNode} from 'react';
import type {Channel} from '@mattermost/types/channels';
import type {Post} from '@mattermost/types/posts';

export interface PluginRegistry {
  registerChannelComposerBannerComponent(component: ComponentType<{channel: Channel}>): string;
  registerFileUploadMethod(icon: JSX.Element, action: () => void, text: ReactNode): string;
  registerPostTypeComponent(type: string, component: ComponentType<{post: Post}>): string;
  unregisterComponent(id: string): void;
  unregisterPostTypeComponent(id: string): void;
}

export interface MattermostState {
  entities?: {
    general?: {config?: {SiteURL?: string}};
    users?: {currentUserId?: string};
  };
  views?: {rhs?: {selectedPostId?: string}};
}

export interface MattermostStore {
  getState(): MattermostState;
}
