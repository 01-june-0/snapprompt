/**
 * Content script entry. Mounts a Shadow-DOM-isolated Preact app and routes
 * messages from the background (OPEN_PICKER / SAVE_SELECTION).
 */
import { render, h } from 'preact';
import tokensCss from '@shared/tokens.css?inline';
import overlayCss from './overlay.css?inline';
import { ContentApp, openPicker, openSave, insertPromptById, floatingEnabled, floatingTarget } from './ui';
import { onMessage } from '@shared/messaging';
import { applyTheme, watchSystemTheme } from '@shared/theme';
import { setLocale } from '@shared/i18n';
import { getSettings, subscribe } from '@shared/store';
import type { ThemePref } from '@shared/types';
import { startFocusTracking, isEditable } from './insertion';
import { hasRuntimeContext } from './runtime';

// Allowlist (F9.9): this script is statically declared only on the built-in
// LLM sites. The passive floating button shows only on hosts the user keeps in
// allowedHosts (self-gated, so toggling a site off applies immediately). On any
// other site the script is injected on demand by the background (right-click /
// shortcut), where explicit actions still run — see the onMessage note below.
function hostMatches(hosts: string[]): boolean {
  const h = location.hostname;
  return hosts.some((d) => !!d && (h === d || h.endsWith('.' + d)));
}

const HOST_ID = 'snapprompt-root';
let theme: ThemePref = 'system';
let stopWatchingTheme: (() => void) | undefined;

function applyOverlayTheme(host: HTMLElement) {
  applyTheme(theme, host);
  stopWatchingTheme?.();
  stopWatchingTheme = watchSystemTheme(theme, host, hasRuntimeContext);
}

function mount() {
  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText = 'all: initial; position: fixed; z-index: 2147483647;';
  document.documentElement.appendChild(host);

  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = tokensCss + '\n' + overlayCss;
  shadow.appendChild(style);

  const mountPoint = document.createElement('div');
  shadow.appendChild(mountPoint);

  // theme: set data-theme on the HOST element so `:host([data-theme="dark"])`
  // in tokens.css resolves and its custom properties inherit into the shadow tree.
  applyOverlayTheme(host);

  render(h(ContentApp, null), mountPoint);
}

// mount lazily on first trigger to avoid touching every page eagerly
let mounted = false;
function ensureMounted() {
  if (!hasRuntimeContext()) return;
  if (!mounted) { mount(); mounted = true; }
}

/* ---------- Floating button (Phase 2) ---------- */
let floatEl: HTMLElement | null = null;

const FAB = 28;

function positionFloat() {
  if (!hasRuntimeContext()) return;
  if (!floatEl || !document.contains(floatEl)) {
    floatEl = null;
    floatingTarget.value = null;
    return;
  }
  const r = floatEl.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) { floatingTarget.value = null; return; }

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const gap = 8;

  // Place the button ABOVE the input, anchored to its LEFT edge. Sites often
  // put the mic / send controls inside/right-of the field, so the top-left
  // corner is the most reliably clear spot.
  let x = r.left;
  let y = r.top - FAB - gap;
  if (y < 4) y = r.bottom + gap; // no room above → just below the field

  // clamp into the viewport
  x = Math.min(Math.max(4, x), vw - FAB - 4);
  y = Math.min(Math.max(4, y), vh - FAB - 4);

  floatingTarget.value = { x, y };
}

async function refreshSettings() {
  if (!hasRuntimeContext()) return;
  const s = await getSettings().catch((error: unknown) => {
    if (hasRuntimeContext()) throw error;
  });
  if (!s || !hasRuntimeContext()) return;
  if (theme !== s.theme) {
    theme = s.theme;
    const host = document.getElementById(HOST_ID);
    if (host) applyOverlayTheme(host);
  }
  floatingEnabled.value = s.floatingButton && hostMatches(s.allowedHosts);
  setLocale(s.language);
  if (!floatingEnabled.value) { floatEl = null; floatingTarget.value = null; }
}

function initialize() {
  // A reload invalidates the old script but leaves its Shadow DOM host in the tab.
  document.getElementById(HOST_ID)?.remove();

  // Track the last-focused editable even after the popup steals focus.
  startFocusTracking();

  void refreshSettings();
  subscribe(refreshSettings);

  document.addEventListener('focusin', () => {
    if (!hasRuntimeContext() || !floatingEnabled.value) return;
    const el = document.activeElement as HTMLElement | null;
    if (!el || el.id === HOST_ID) return;
    if (isEditable(el)) { ensureMounted(); floatEl = el; positionFloat(); }
  }, true);

  document.addEventListener('focusout', () => {
    if (!hasRuntimeContext()) return;
    setTimeout(() => {
      if (!hasRuntimeContext()) return;
      const el = document.activeElement as HTMLElement | null;
      if (!el || !isEditable(el)) { floatEl = null; floatingTarget.value = null; }
    }, 150);
  }, true);

  window.addEventListener('scroll', () => { if (floatEl) positionFloat(); }, true);
  window.addEventListener('resize', () => { if (floatEl) positionFloat(); });

  onMessage((msg) => {
    if (!hasRuntimeContext()) return;
    // Explicit user actions (picker/save/insert) work wherever the script runs —
    // including sites injected on demand via the shortcut or right-click. Only the
    // passive floating button is gated by the allowlist (see floatingEnabled).
    switch (msg.type) {
      case 'OPEN_PICKER':
        ensureMounted();
        openPicker();
        return { ok: true };
      case 'SAVE_SELECTION':
        ensureMounted();
        openSave(msg.text, msg.sourceUrl);
        return { ok: true };
      case 'INSERT_PROMPT':
        ensureMounted();
        return insertPromptById(msg.promptId).then((data) => ({ ok: true, data }));
      case 'CAPTURE_AND_SAVE': {
        ensureMounted();
        const sel = window.getSelection()?.toString().trim() ?? '';
        openSave(sel, location.href);
        return { ok: true };
      }
      case 'PING':
        return { ok: true, data: 'pong' };
      default:
        return undefined;
    }
  });
}

// Static and on-demand injection share the extension's isolated world.
const contentWorld = globalThis as typeof globalThis & { __snapPromptContentInitialized?: boolean };
if (!contentWorld.__snapPromptContentInitialized) {
  contentWorld.__snapPromptContentInitialized = true;
  initialize();
}
