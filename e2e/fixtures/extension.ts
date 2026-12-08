import { test as base, chromium, expect, type BrowserContext, type Page, type Worker } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  textareaFixtureHtml,
  contentEditableFixtureHtml,
  prosemirrorFixtureHtml,
  nonLlmFixtureHtml,
} from './pages';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DIST_PATH = process.env.SNAPPROMPT_DIST_PATH
  ? path.resolve(process.env.SNAPPROMPT_DIST_PATH)
  : path.resolve(__dirname, '../../dist');
export const SCREENSHOT_DIR = path.resolve(__dirname, '../screenshots');

export interface ExtensionHelpers {
  context: BrowserContext;
  serviceWorker: Worker;
  extensionId: string;
  sendToTab: (tabId: number, msg: unknown) => Promise<unknown>;
  readStorage: <T = Record<string, unknown>>(keys?: string | string[] | null) => Promise<T>;
  writeStorage: (items: Record<string, unknown>) => Promise<void>;
  clearStorage: () => Promise<void>;
  queryTabs: () => Promise<Array<{ id?: number; active: boolean; url?: string; windowId: number }>>;
  waitForContentScript: (tabId: number, timeoutMs?: number) => Promise<boolean>;
  openMockPage: (url: string, opts?: { waitForContentScript?: boolean }) => Promise<{ page: Page; tabId: number }>;
  openExtensionPage: (relativePath: string) => Promise<Page>;
  waitForOnboardingPage: () => Promise<Page>;
}

export const test = base.extend<{ ext: ExtensionHelpers; reloadableExtension: boolean }>({
  reloadableExtension: [false, { option: true }],
  ext: async ({ reloadableExtension }, use) => {
    if (!fs.existsSync(path.join(DIST_PATH, 'manifest.json'))) {
      throw new Error(`Extension dist/ not built at ${DIST_PATH}. Run "npm run build" first.`);
    }

    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'snapprompt-e2e-'));
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: 'chromium',
      headless: process.env.PW_HEADLESS !== 'false',
      ignoreDefaultArgs: reloadableExtension ? ['--disable-extensions'] : undefined,
      args: reloadableExtension
        ? ['--enable-unsafe-extension-debugging']
        : [`--disable-extensions-except=${DIST_PATH}`, `--load-extension=${DIST_PATH}`],
      acceptDownloads: true,
    });

    if (reloadableExtension) {
      // A reload rechecks Chromium's developer-mode requirement for unpacked extensions.
      const manager = await context.newPage();
      await manager.goto('chrome://extensions');
      await manager.locator('#devMode').click();
      await manager.close();
      const session = await context.browser()!.newBrowserCDPSession();
      try {
        await session.send('Extensions.loadUnpacked', { path: DIST_PATH });
      } finally {
        await session.detach();
      }
    }

    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    // Route LLM sites and example.com to local HTML fixtures; block all other external requests.
    await context.route('https://chatgpt.com/**', async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith('/ce')) {
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: contentEditableFixtureHtml() });
      } else {
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: textareaFixtureHtml() });
      }
    });

    await context.route('https://claude.ai/**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: prosemirrorFixtureHtml() });
    });

    await context.route('https://example.com/**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: nonLlmFixtureHtml() });
    });

    await context.route(/^https?:\/\/(?!127\.0\.0\.1|localhost).*/, async (route) => {
      const url = route.request().url();
      if (
        url.startsWith('https://chatgpt.com/') ||
        url.startsWith('https://claude.ai/') ||
        url.startsWith('https://example.com/')
      ) {
        await route.fallback();
        return;
      }
      await route.abort('blockedbyclient');
    });

    let [serviceWorker] = context.serviceWorkers();
    if (!serviceWorker) {
      serviceWorker = await context.waitForEvent('serviceworker', { timeout: 10_000 });
    }
    const extensionId = new URL(serviceWorker.url()).host;

    // Wait for onInstalled -> ensureSchema() to finish so storage writes in tests never race startup.
    const expectedMinSchema = process.env.SNAPPROMPT_DIST_PATH ? 2 : 3;
    await expect
      .poll(
        async () => {
          const data = await serviceWorker.evaluate(async () => chrome.storage.local.get('snapprompt:meta'));
          return (data as Record<string, { schemaVersion?: number } | undefined>)['snapprompt:meta']?.schemaVersion ?? 0;
        },
        { timeout: 10_000 },
      )
      .toBeGreaterThanOrEqual(expectedMinSchema);

    const sendToTab = async (tabId: number, msg: unknown): Promise<unknown> => {
      return serviceWorker.evaluate(
        async ({ id, payload }) => {
          try {
            return await chrome.tabs.sendMessage(id, payload);
          } catch (err) {
            return { ok: false, error: String(err) };
          }
        },
        { id: tabId, payload: msg },
      );
    };

    const readStorage = async <T = Record<string, unknown>>(keys?: string | string[] | null): Promise<T> => {
      return serviceWorker.evaluate(async (k) => {
        const get = chrome.storage.local.get as unknown as (key?: unknown) => Promise<Record<string, unknown>>;
        return await get.call(chrome.storage.local, k ?? null);
      }, keys ?? null) as Promise<T>;
    };

    const writeStorage = async (items: Record<string, unknown>): Promise<void> => {
      await serviceWorker.evaluate(async (data) => {
        await chrome.storage.local.set(data);
      }, items);
    };

    const clearStorage = async (): Promise<void> => {
      await serviceWorker.evaluate(async () => {
        await chrome.storage.local.clear();
      });
    };

    const queryTabs = async () => {
      return serviceWorker.evaluate(async () => {
        const tabs = await chrome.tabs.query({});
        return tabs.map((t) => ({ id: t.id, active: t.active, url: t.url, windowId: t.windowId }));
      });
    };

    const waitForContentScript = async (tabId: number, timeoutMs = 5_000): Promise<boolean> => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const res = (await sendToTab(tabId, { type: 'PING' })) as { ok?: boolean } | undefined;
        if (res?.ok) return true;
        await new Promise((r) => setTimeout(r, 80));
      }
      return false;
    };

    const waitForOnboardingPage = async (): Promise<Page> => {
      const targetUrl = `chrome-extension://${extensionId}/src/options/index.html#onboarding`;
      const existing = context.pages().find((p) => p.url() === targetUrl);
      if (existing) {
        await existing.waitForLoadState('domcontentloaded');
        return existing;
      }
      const deadline = Date.now() + 8_000;
      while (Date.now() < deadline) {
        const found = context.pages().find((p) => p.url() === targetUrl);
        if (found) {
          await found.waitForLoadState('domcontentloaded');
          return found;
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error(`Timed out waiting for onboarding page: ${targetUrl}`);
    };

    const openMockPage = async (url: string, opts?: { waitForContentScript?: boolean }) => {
      const waitCs = opts?.waitForContentScript ?? !url.startsWith('https://example.com');
      const before = new Set((await queryTabs()).map((t) => t.id).filter((id): id is number => typeof id === 'number'));
      const page = await context.newPage();
      let tabId: number | undefined;
      for (let i = 0; i < 30; i++) {
        const tabs = await queryTabs();
        const added = tabs.find((t) => typeof t.id === 'number' && !before.has(t.id) && !t.url?.startsWith('chrome-extension://'));
        if (added?.id) {
          tabId = added.id;
          break;
        }
        await new Promise((r) => setTimeout(r, 50));
      }
      if (!tabId) throw new Error('Could not resolve tabId for newly created page');

      await page.goto(url, { waitUntil: 'domcontentloaded' });
      if (waitCs) {
        const ready = await waitForContentScript(tabId);
        if (!ready) throw new Error(`Content script did not respond to PING on ${url} (tab ${tabId})`);
      }
      return { page, tabId };
    };

    const openExtensionPage = async (relativePath: string): Promise<Page> => {
      const page = await context.newPage();
      await page.goto(`chrome-extension://${extensionId}/${relativePath}`, { waitUntil: 'domcontentloaded' });
      return page;
    };

    try {
      await use({
        context,
        serviceWorker,
        extensionId,
        sendToTab,
        readStorage,
        writeStorage,
        clearStorage,
        queryTabs,
        waitForContentScript,
        openMockPage,
        openExtensionPage,
        waitForOnboardingPage,
      });
    } finally {
      await context.close();
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  },
});

export async function triggerExtensionAction(ext: ExtensionHelpers, page: Page) {
  const session = await ext.context.browser()!.newBrowserCDPSession();
  try {
    const { targetInfos } = await session.send('Target.getTargets', { filter: [{ type: 'tab' }] });
    const target = targetInfos.find((info) => info.url === page.url());
    if (!target) throw new Error(`Could not find Chromium tab target for ${page.url()}`);
    await session.send('Extensions.triggerAction', { id: ext.extensionId, targetId: target.targetId });
  } finally {
    await session.detach();
  }
}

export { expect };
