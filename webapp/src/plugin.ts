import React from 'react';
import VoiceAttachmentRecorder, {MicrophoneIcon, openVoiceRecorder} from './components/VoiceAttachmentRecorder';
import VoiceMessagePost from './components/VoiceMessagePost';
import {configureSiteURL} from './api/voiceApi';
import {configurePlayedMessages} from './utils/PlayedMessages';
import {VOICE_POST_TYPE} from './manifest';
import type {MattermostStore, PluginRegistry} from './types/mattermost-webapp';

export default class Plugin {
  private composerRegistrationId?: string;
  private uploadMethodRegistrationId?: string;
  private postTypeRegistrationId?: string;

  public initialize(registry: PluginRegistry, store: MattermostStore): void {
    const siteURL = store.getState().entities?.general?.config?.SiteURL;
    configureSiteURL(siteURL);
    configurePlayedMessages(() => store.getState().entities?.users?.currentUserId);
    this.composerRegistrationId = registry.registerChannelComposerBannerComponent(VoiceAttachmentRecorder);
    this.uploadMethodRegistrationId = registry.registerFileUploadMethod(
      React.createElement(MicrophoneIcon),
      () => openVoiceRecorder(store.getState()),
      'Mensagem de voz',
    );
    this.postTypeRegistrationId = registry.registerPostTypeComponent(VOICE_POST_TYPE, VoiceMessagePost);
  }

  public uninitialize(registry?: PluginRegistry): void {
    if (this.composerRegistrationId && registry) registry.unregisterComponent(this.composerRegistrationId);
    if (this.uploadMethodRegistrationId && registry) registry.unregisterComponent(this.uploadMethodRegistrationId);
    if (this.postTypeRegistrationId && registry) registry.unregisterPostTypeComponent(this.postTypeRegistrationId);
  }
}
