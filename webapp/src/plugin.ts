import VoiceComposerBanner from './components/VoiceComposerBanner';
import VoiceMessagePost from './components/VoiceMessagePost';
import {configureSiteURL} from './api/voiceApi';
import {VOICE_POST_TYPE} from './manifest';
import type {MattermostStore, PluginRegistry} from './types/mattermost-webapp';

export default class Plugin {
  private bannerRegistrationId?: string;
  private postTypeRegistrationId?: string;

  public initialize(registry: PluginRegistry, store: MattermostStore): void {
    const siteURL = store.getState().entities?.general?.config?.SiteURL;
    configureSiteURL(siteURL);
    this.bannerRegistrationId = registry.registerChannelComposerBannerComponent(VoiceComposerBanner);
    this.postTypeRegistrationId = registry.registerPostTypeComponent(VOICE_POST_TYPE, VoiceMessagePost);
  }

  public uninitialize(registry?: PluginRegistry): void {
    if (this.bannerRegistrationId && registry) registry.unregisterComponent(this.bannerRegistrationId);
    if (this.postTypeRegistrationId && registry) registry.unregisterPostTypeComponent(this.postTypeRegistrationId);
  }
}
