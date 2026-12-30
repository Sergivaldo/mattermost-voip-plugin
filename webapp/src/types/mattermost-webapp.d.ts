import type {ComponentType, ReactNode} from 'react';
import type {Channel} from '@mattermost/types/channels';
import type {Post} from '@mattermost/types/posts';

export interface PluginRegistry {
  registerChannelComposerBannerComponent(component: ComponentType<{channel: Channel}>): string;
  registerFileUploadMethod(icon: JSX.Element, action: () => void, text: ReactNode): string;
  registerMessageWillBePostedHook(hook: (post: Post) => {post: Post}): string;
  registerPostMessageAttachmentComponent(component: ComponentType<{postId: string}>): string;
  registerWebSocketEventHandler(event: string, handler: (message: {data?: {post_id?: string}}) => void): void;
  unregisterWebSocketEventHandler(event: string): void;
  registerPostTypeComponent(type: string, component: ComponentType<{post: Post}>): string;
  unregisterComponent(id: string): void;
  unregisterPostTypeComponent(id: string): void;
}

export interface MattermostState {
  entities?: {
    general?: {config?: {SiteURL?: string}};
    users?: {currentUserId?: string};
    posts?: {posts?: Record<string, Post>};
  };
  views?: {rhs?: {selectedPostId?: string}};
}

export interface MattermostStore {
  getState(): MattermostState;
  dispatch(action: unknown): unknown;
  subscribe(listener: () => void): () => void;
}

declare global {
  interface Window {
    /** Mattermost calls it a prototype, so it may be missing. */
    ProductApi?: {selectRhsPost(postId: string): unknown};
  }
}
