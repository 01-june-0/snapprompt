import { defineManifest } from '@crxjs/vite-plugin';
import pkg from './package.json';

export default defineManifest({
  manifest_version: 3,
  name: '__MSG_appName__',
  version: pkg.version,
  description: '__MSG_appDescription__',
  default_locale: 'en',
  icons: {
    16: 'src/assets/icons/icon-16.png',
    32: 'src/assets/icons/icon-32.png',
    48: 'src/assets/icons/icon-48.png',
    128: 'src/assets/icons/icon-128.png',
  },
  action: {
    default_popup: 'src/popup/index.html',
    default_title: '__MSG_appName__',
    default_icon: {
      16: 'src/assets/icons/icon-16.png',
      32: 'src/assets/icons/icon-32.png',
    },
  },
  options_page: 'src/options/index.html',
  side_panel: {
    default_path: 'src/popup/index.html?mode=panel',
  },
  background: {
    service_worker: 'src/background/index.ts',
    type: 'module',
  },
  // Inject the standalone bundle statically on these LLM sites and on demand
  // elsewhere via activeTab + scripting. Keep the matches in sync with
  // DEFAULT_ALLOWED_HOSTS in src/shared/types.ts.
  content_scripts: [
    {
      matches: [
        'https://chatgpt.com/*',
        'https://chat.openai.com/*',
        'https://claude.ai/*',
        'https://gemini.google.com/*',
        'https://aistudio.google.com/*',
        'https://perplexity.ai/*',
        'https://www.perplexity.ai/*',
        'https://copilot.microsoft.com/*',
        'https://chat.deepseek.com/*',
        'https://grok.com/*',
        'https://poe.com/*',
        'https://chat.mistral.ai/*',
      ],
      js: ['src/content/index.ts'],
      run_at: 'document_idle',
      all_frames: false,
    },
  ],
  permissions: [
    'storage',
    'contextMenus',
    'activeTab',
    'scripting',
    'sidePanel',
  ],
  commands: {
    'open-picker': {
      description: '__MSG_cmdOpenPicker__',
      suggested_key: { default: 'Ctrl+Shift+L', mac: 'Command+Shift+L' },
    },
    'save-selection': {
      description: '__MSG_cmdSaveSelection__',
      suggested_key: { default: 'Alt+Shift+S', mac: 'Alt+Shift+S' },
    },
  },
});
