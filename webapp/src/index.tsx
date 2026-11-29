import './styles/voice-message.css';
import Plugin from './plugin';
import {PLUGIN_ID} from './manifest';

declare global {
  interface Window {
    registerPlugin(pluginId: string, plugin: Plugin): void;
  }
}

window.registerPlugin(PLUGIN_ID, new Plugin());
