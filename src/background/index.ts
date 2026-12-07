/**
 * SnapPrompt background service worker (MV3).
 * - context menu for saving selection
 * - keyboard command routing (open-picker, save-selection)
 * - message hub
 * - install → onboarding, schema init
 * - periodic backup alarm (Phase 2 hook) + snapshots
 */
import { ensureSchema, recordUsage, addInsertion, getSettings, setSettings, getPrompts, patchPrompt, updateLibrary } from '@shared/store';
import { variableSource } from '@shared/assemble';
import { uuid } from '@shared/id';
import { onMessage } from '@shared/messaging';
import { setLocale, t } from '@shared/i18n';
import { extractVariables, mergeVariables } from '@shared/variables';
import type { InsertResponse, Message, NewPagePrompt, PagePromptPatch, PopupMode, Prompt, ResponseFor } from '@shared/types';

const CTX_SAVE = 'snapprompt-save-selection';
const CTX_OPEN = 'snapprompt-open-picker';
const POPUP_PATH = 'src/popup/index.html';

/** (Re)build the context menus, localized to the current language setting. */
async function buildMenus() {
  const settings = await getSettings();
  setLocale(settings.language);
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({ id: CTX_SAVE, title: t('ctx.save'), contexts: ['selection'] });
  chrome.contextMenus.create({ id: CTX_OPEN, title: t('ctx.open'), contexts: ['page', 'editable'] });
}

/* ---------- popup open mode (default popup / detached window / side panel) ---------- */

/** Open the prompt UI in a freely-movable detached window. */
async function openDetachedWindow() {
  await chrome.windows.create({
    url: chrome.runtime.getURL(`${POPUP_PATH}?mode=window`),
    type: 'popup',
    width: 480,
    height: 640,
  });
}

/**
 * Reconfigure the toolbar action so a single icon click reopens SnapPrompt in
 * the user's last-used mode:
 *  - default → show the toolbar popup
 *  - window  → no popup; onClicked fires and we open a detached window
 *  - panel   → no popup; the side panel opens directly on click
 * Action/side-panel state is browser-session scoped, so this is re-applied on
 * every service-worker start (module load + onInstalled).
 */
async function applyActionMode(mode: PopupMode) {
  try {
    await chrome.action.setPopup({ popup: mode === 'default' ? POPUP_PATH : '' });
  } catch { /* action may be unavailable briefly during startup */ }
  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: mode === 'panel' });
  } catch { /* sidePanel unsupported → window/default still work */ }
}

async function applyStoredActionMode() {
  try {
    await applyActionMode((await getSettings()).popupMode);
  } catch { /* settings not ready yet */ }
}

// Re-apply on every SW wake so the icon behavior survives browser restarts.
void applyStoredActionMode();

// Fires only in 'window' mode (popup empty + panel-on-click off).
chrome.action.onClicked.addListener(async () => {
  const { popupMode } = await getSettings();
  if (popupMode === 'window') await openDetachedWindow();
});

// Loader path of the content script bundle — used for on-demand injection
// on sites outside the static content_scripts list.
const CS_FILE = chrome.runtime.getManifest().content_scripts?.[0]?.js?.[0];

/* ---------- lifecycle ---------- */

chrome.runtime.onInstalled.addListener(async (details) => {
  try {
    await ensureSchema();
  } catch (error) {
    console.warn('SnapPrompt: schema migration will be retried on the next usage or library update', error);
  }
  await buildMenus();
  await applyStoredActionMode();

  if (details.reason === 'install') {
    // open onboarding (options page) on first install
    chrome.tabs.create({ url: chrome.runtime.getURL('src/options/index.html#onboarding') });
  }
});

// Rebuild menus on SW startup (locale may have changed) so titles stay localized.
chrome.runtime.onStartup.addListener(() => { void buildMenus(); void applyStoredActionMode(); });

/* ---------- context menu ---------- */

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id) return;
  await ensureContentScript(tab.id); // works on any site (activeTab grant from the click)
  if (info.menuItemId === CTX_SAVE) {
    await openSaveModal(tab.id, info.selectionText ?? '', info.pageUrl ?? tab.url ?? '');
  } else if (info.menuItemId === CTX_OPEN) {
    await sendToTab(tab.id, { type: 'OPEN_PICKER' });
  }
});

/* ---------- keyboard commands ---------- */

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (!tab?.id) {
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    tab = active;
  }
  if (!tab?.id) return;

  await ensureContentScript(tab.id); // works on any site (activeTab grant from the command)
  if (command === 'open-picker') {
    await sendToTab(tab.id, { type: 'OPEN_PICKER' });
  } else if (command === 'save-selection') {
    // content script reads the current page selection and opens the save modal
    await sendToTab(tab.id, { type: 'CAPTURE_AND_SAVE' });
  }
});

/* ---------- message hub ---------- */

onMessage((msg: Message, sender) => {
  switch (msg.type) {
    case 'INSERT_INTO_TAB':
      return insertIntoTab(msg.promptId, msg.windowId);
    case 'PATCH_PROMPT':
      if (!isNonEmptyString(msg.promptId) || !isPagePromptPatch(msg.patch)) {
        return { ok: false as const, error: 'common.invalidRequest' };
      }
      return patchPagePrompt(msg.promptId, msg.patch).then((found) =>
        found ? { ok: true as const } : { ok: false as const, error: 'common.promptDeleted' });
    case 'SAVE_PROMPT':
      if (!isNewPagePrompt(msg.prompt)) {
        return { ok: false as const, error: 'common.invalidRequest' };
      }
      return savePagePrompt(msg.prompt).then(() => ({ ok: true as const }));
    case 'PROMPT_USED': {
      const { promptId, text, values, host } = msg;
      if (!isNonEmptyString(promptId) || (text !== undefined && typeof text !== 'string')
        || (values !== undefined && (!isRecord(values) || Object.values(values).some((value) => typeof value !== 'string')))
        || (host !== undefined && typeof host !== 'string')) {
        return { ok: false as const, error: 'common.invalidRequest' };
      }
      const work = recordUsage(promptId).then(async () => {
        if (text === undefined) return;
        const prompts = await getPrompts();
        const title = prompts.find((p) => p.id === promptId)?.title ?? '';
        await addInsertion({ id: uuid(), promptId, at: Date.now(), title, text, values: values ?? {}, host });
      });
      return work.then(() => ({ ok: true as const }));
    }
    case 'SAVE_SELECTION': {
      const tabId = sender.tab?.id;
      if (tabId) void openSaveModal(tabId, msg.text, msg.sourceUrl);
      return { ok: true as const };
    }
    case 'OPEN_OPTIONS': {
      const url = chrome.runtime.getURL(
        'src/options/index.html' + (msg.section ? `#${msg.section}` : ''),
      );
      chrome.tabs.create({ url });
      return { ok: true as const };
    }
    case 'SET_POPUP_MODE':
      if (msg.mode !== undefined && msg.mode !== 'default' && msg.mode !== 'window' && msg.mode !== 'panel') {
        return { ok: false as const, error: 'common.invalidRequest' };
      }
      return (msg.mode === undefined ? getSettings() : setSettings({ popupMode: msg.mode }))
        .then(({ popupMode }) => applyActionMode(popupMode))
        .then(() => ({ ok: true as const }));
    case 'PING':
      return { ok: true as const, data: 'pong' };
    default:
      return { ok: false as const, error: 'unhandled message' };
  }
});

/* ---------- helpers ---------- */

function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function nullableString(value: unknown): boolean {
  return value === null || typeof value === 'string';
}

function isVariableValues(value: unknown): value is Record<string, string> {
  if (!isRecord(value)) return false;
  const entries = Object.entries(value);
  return entries.length <= 1000 && entries.every(([name, text]) =>
    isNonEmptyString(name) && name !== '__proto__' && name !== 'constructor' && name !== 'prototype'
      && typeof text === 'string');
}

function isPagePromptPatch(value: unknown): value is PagePromptPatch {
  if (!isRecord(value) || Object.keys(value).length !== 1) return false;
  if (Object.hasOwn(value, 'rememberedValues')) return isVariableValues(value.rememberedValues);
  const preset = value.preset;
  return Object.hasOwn(value, 'preset') && isRecord(preset) && Object.keys(preset).length === 2
    && Object.hasOwn(preset, 'name') && isNonEmptyString(preset.name)
    && Object.hasOwn(preset, 'values') && isVariableValues(preset.values);
}

function isNewPagePrompt(value: unknown): value is NewPagePrompt {
  return isRecord(value) && Object.keys(value).length === 6
    && typeof value.title === 'string'
    && typeof value.body === 'string'
    && (value.folderId === null || isNonEmptyString(value.folderId))
    && Array.isArray(value.tags) && value.tags.length <= 1000 && value.tags.every((tag) => typeof tag === 'string')
    && nullableString(value.memo)
    && nullableString(value.sourceUrl);
}

function patchPagePrompt(promptId: string, patch: PagePromptPatch): Promise<boolean> {
  return patchPrompt(promptId, (current) => {
    if ('rememberedValues' in patch) {
      const { rememberedValues } = patch;
      const variables = mergeVariables(variableSource(current), current.variables).map((variable) => {
        const value = Object.hasOwn(rememberedValues, variable.name) ? rememberedValues[variable.name] : undefined;
        return value === undefined ? variable : { ...variable, lastValue: value };
      });
      return { variables };
    }
    const { name, values } = patch.preset;
    return { presets: [...(current.presets ?? []).filter((preset) => preset.name !== name), { name, values }] };
  });
}

function savePagePrompt({ title, body, folderId, tags, memo, sourceUrl }: NewPagePrompt): Promise<void> {
  const now = Date.now();
  const prompt: Omit<Prompt, 'folderId'> = {
    id: uuid(), title, body, tags, memo, sourceUrl, variables: extractVariables(body),
    favorite: false, createdAt: now, updatedAt: now, lastUsedAt: null, useCount: 0,
  };
  return updateLibrary(({ prompts, folders }) => {
    const resolvedFolderId = folders.some((folder) => folder.id === folderId) ? folderId : null;
    return { prompts: [{ ...prompt, folderId: resolvedFolderId }, ...prompts] };
  });
}

async function insertIntoTab(promptId: string, windowId?: number): Promise<InsertResponse> {
  // The side panel supplies its owning window. Other modes target a normal window.
  const targetWindowId = windowId ?? (await chrome.windows.getLastFocused({ windowTypes: ['normal'] })).id;
  if (targetWindowId === undefined) return { ok: false, error: 'no browser window' };
  const [tab] = await chrome.tabs.query({ active: true, windowId: targetWindowId });
  if (tab?.id === undefined) return { ok: false, error: 'no active tab' };
  if (!(await ensureContentScript(tab.id))) {
    return { ok: false, error: 'content script unavailable' };
  }
  const response = await sendToTab(tab.id, { type: 'INSERT_PROMPT', promptId });
  return response ?? { ok: false, error: 'no response from content script' };
}

async function sendToTab<M extends Message>(tabId: number, msg: M): Promise<ResponseFor<M> | undefined> {
  try {
    return await chrome.tabs.sendMessage(tabId, msg);
  } catch {
    return undefined;
  }
}

async function pingTab(tabId: number): Promise<boolean> {
  const pong = await sendToTab(tabId, { type: 'PING' });
  return pong?.ok ?? false;
}

/**
 * Make sure the content script is running in `tabId`. On allowed (LLM) sites
 * it's already there statically. On other sites we inject it on demand when
 * a toolbar click, context menu, or command has granted activeTab.
 * The crxjs content script is an ESM loader that imports its
 * real module asynchronously, so executeScript resolves BEFORE the message
 * listener is live; we poll PING until it actually answers before returning,
 * otherwise the caller's follow-up message races ahead and is dropped.
 */
async function ensureContentScript(tabId: number): Promise<boolean> {
  if (await pingTab(tabId)) return true;
  if (!(CS_FILE && chrome.scripting?.executeScript)) return false;
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: [CS_FILE] });
  } catch {
    return false; // e.g. chrome:// page, web store — injection not allowed
  }
  for (let i = 0; i < 40; i++) {
    if (await pingTab(tabId)) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}

async function openSaveModal(tabId: number, text: string, sourceUrl: string) {
  await sendToTab(tabId, { type: 'SAVE_SELECTION', text, sourceUrl });
}
