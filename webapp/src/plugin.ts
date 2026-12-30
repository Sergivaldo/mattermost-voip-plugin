import React from 'react';
import VoiceAttachmentRecorder, {MicrophoneIcon, openVoiceRecorder} from './components/VoiceAttachmentRecorder';
import VoiceMessagePost from './components/VoiceMessagePost';
import VoiceQuoteBanner from './components/VoiceQuoteBanner';
import {VoiceQuoteAttachment} from './components/VoiceQuoteLink';
import {configureSiteURL} from './api/voiceApi';
import {addQuoteToReply} from './quote/quoteActions';
import {configureMattermostStore} from './utils/MattermostStore';
import {configurePlayedMessages} from './utils/PlayedMessages';
import {VOICE_POST_TYPE} from './manifest';
import type {MattermostStore, PluginRegistry} from './types/mattermost-webapp';

export default class Plugin {
  private registrationIds: string[] = [];
  private postTypeRegistrationId?: string;

  public initialize(registry: PluginRegistry, store: MattermostStore): void {
    configureSiteURL(store.getState().entities?.general?.config?.SiteURL);
    configureMattermostStore(store);
    configurePlayedMessages(() => store.getState().entities?.users?.currentUserId);
    this.registrationIds = [
      registry.registerChannelComposerBannerComponent(VoiceQuoteBanner),
      registry.registerChannelComposerBannerComponent(VoiceAttachmentRecorder),
      registry.registerFileUploadMethod(
        React.createElement(MicrophoneIcon),
        () => openVoiceRecorder(store.getState()),
        'Mensagem de voz',
      ),
      registry.registerMessageWillBePostedHook(addQuoteToReply),
      registry.registerPostMessageAttachmentComponent(VoiceQuoteAttachment),
    ];
    this.postTypeRegistrationId = registry.registerPostTypeComponent(VOICE_POST_TYPE, VoiceMessagePost);
  }

  public uninitialize(registry?: PluginRegistry): void {
    if (!registry) return;
    this.registrationIds.forEach((id) => registry.unregisterComponent(id));
    if (this.postTypeRegistrationId) registry.unregisterPostTypeComponent(this.postTypeRegistrationId);
  }
}
