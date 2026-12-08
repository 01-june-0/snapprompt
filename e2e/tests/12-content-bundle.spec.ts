import fs from 'node:fs';
import path from 'node:path';
import { DIST_PATH, test, expect, triggerExtensionAction, type ExtensionHelpers } from '../fixtures/extension';

test('a regular web page cannot fetch the content script or an extension asset', async ({ ext }) => {
  const contentScript = await ext.serviceWorker.evaluate(() => chrome.runtime.getManifest().content_scripts![0].js![0]);
  const asset = fs.readdirSync(path.join(DIST_PATH, 'assets')).find((file) => file.endsWith('.js'));
  expect(asset).toBeDefined();
  const paths = [contentScript, `assets/${asset}`];
  const urls = paths.map((file) => `chrome-extension://${ext.extensionId}/${file}`);
  expect(await ext.serviceWorker.evaluate(async (urls) => {
    return Promise.all(urls.map(async (url) => (await fetch(url)).ok));
  }, urls)).toEqual([true, true]);

  const { page } = await ext.openMockPage('https://example.com/');
  const outcomes = await page.evaluate(async (urls) => {
    return (await Promise.allSettled(urls.map((url) => fetch(url)))).map(({ status }) => status);
  }, urls);
  expect(outcomes).toEqual(['rejected', 'rejected']);
});

test('reinjecting the statically loaded bundle keeps one overlay and one message listener', async ({ ext }) => {
  const { page, tabId } = await ext.openMockPage('https://chatgpt.com/');
  await triggerExtensionAction(ext, page);
  const registrations = await ext.serviceWorker.evaluate(async (tabId) => {
    const target = { tabId };
    const [file] = chrome.runtime.getManifest().content_scripts![0].js!;
    // Count registrations in the same isolated world as the static script.
    await chrome.scripting.executeScript({
      target,
      func: () => {
        const event = chrome.runtime.onMessage;
        const originalAddListener = event.addListener;
        let calls = 0;
        event.addListener = (listener) => {
          calls++;
          originalAddListener.call(event, listener);
        };
        (globalThis as typeof globalThis & { readRegistrations?: () => number }).readRegistrations = () => calls;
      },
    });
    await chrome.scripting.executeScript({ target, files: [file] });
    const [{ result }] = await chrome.scripting.executeScript({
      target,
      func: () => (globalThis as typeof globalThis & { readRegistrations: () => number }).readRegistrations(),
    });
    return result;
  }, tabId);

  expect(registrations).toBe(0);
  expect(await ext.sendToTab(tabId, { type: 'OPEN_PICKER' })).toEqual({ ok: true });
  await expect(page.locator('#snapprompt-root')).toHaveCount(1);
  await expect(page.locator('#snapprompt-root .sp-picker')).toBeVisible();
});

test.describe('extension reload', () => {
  test.use({ reloadableExtension: true });

  async function reloadExtension(ext: ExtensionHelpers) {
    await Promise.all([
      ext.serviceWorker.waitForEvent('close', { timeout: 8_000 }),
      ext.serviceWorker.evaluate(() => { setTimeout(() => chrome.runtime.reload(), 0); }),
    ]);
    // Chromium can wait for a message before starting the replacement worker.
    const options = await ext.context.newPage();
    await expect(async () => {
      await options.goto(`chrome-extension://${ext.extensionId}/src/options/index.html`);
      expect(await options.evaluate(() => chrome.runtime.sendMessage({ type: 'PING' })))
        .toEqual({ ok: true, data: 'pong' });
    }).toPass({ timeout: 8_000 });
    const [worker] = ext.context.serviceWorkers();
    expect(worker).not.toBe(ext.serviceWorker);
    await options.close();
    return worker;
  }

  test('replaces the orphaned overlay and restores picker and insertion in an existing tab', async ({ ext }) => {
    await (await ext.waitForOnboardingPage()).close();
    const prompt = {
      id: 'before-reload', title: 'Saved before reload', body: 'Prompt survives reload',
      variables: [], folderId: null, tags: [], memo: null, sourceUrl: null,
      favorite: false, createdAt: 1, updatedAt: 1, lastUsedAt: null, useCount: 0,
    };
    await ext.writeStorage({
      'snapprompt:settings': { language: 'en', popupMode: 'window', onboardingCompletedAt: 1 },
      'snapprompt:prompts': [prompt],
    });

    const { page, tabId } = await ext.openMockPage('https://chatgpt.com/');
    const editor = page.locator('#editor');
    await editor.focus();
    expect(await ext.sendToTab(tabId, { type: 'OPEN_PICKER' })).toEqual({ ok: true });
    const host = page.locator('#snapprompt-root');
    await expect(host.locator('.sp-picker')).toBeVisible();
    const oldHost = await host.elementHandle();

    const worker = await reloadExtension(ext);
    expect(await worker.evaluate(async (tabId) => {
      try {
        await chrome.tabs.sendMessage(tabId, { type: 'PING' });
        return true;
      } catch {
        return false;
      }
    }, tabId)).toBe(false);

    // A toolbar gesture grants activeTab for the regular popup insertion path.
    await expect.poll(() => worker.evaluate(() => chrome.action.getPopup({}))).toBe('');
    await editor.focus();
    const [popup] = await Promise.all([
      ext.context.waitForEvent('page'),
      triggerExtensionAction(ext, page),
    ]);
    await popup.locator('.pp-card-actions button.primary').click();
    await expect(host).toHaveCount(1);
    expect(await oldHost.evaluate((node) => node.isConnected)).toBe(false);
    await expect(host.locator('.sp-picker')).toHaveCount(0);
    await expect(editor).toHaveValue(prompt.body);

    await popup.close();
    await editor.fill('');
    await editor.focus();
    expect(await worker.evaluate((tabId) => chrome.tabs.sendMessage(tabId, { type: 'PING' }), tabId))
      .toEqual({ ok: true, data: 'pong' });
    expect(await worker.evaluate((tabId) => chrome.tabs.sendMessage(tabId, { type: 'OPEN_PICKER' }), tabId))
      .toEqual({ ok: true });
    await expect(host).toHaveCount(1);
    const picker = host.locator('.sp-picker');
    await expect(picker).toBeVisible();
    await picker.getByText(prompt.title, { exact: true }).click();
    await expect(editor).toHaveValue(prompt.body);
    expect(ext.context.pages().some((tab) => tab.url().endsWith('#onboarding'))).toBe(false);
  });

  test('an orphaned script that never mounted cannot mount on editor focus after reload', async ({ ext }) => {
    await (await ext.waitForOnboardingPage()).close();
    const prompt = {
      id: 'reload-focus', title: 'Reload focus test', body: 'Inserted by the fresh picker',
      variables: [], folderId: null, tags: [], memo: null, sourceUrl: null,
      favorite: false, createdAt: 1, updatedAt: 1, lastUsedAt: null, useCount: 0,
    };
    await ext.writeStorage({
      'snapprompt:settings': {
        language: 'en', popupMode: 'window', onboardingCompletedAt: 1,
        floatingButton: true, allowedHosts: ['chatgpt.com'],
      },
      'snapprompt:prompts': [prompt],
    });

    const { page, tabId } = await ext.openMockPage('https://chatgpt.com/');
    const editor = page.locator('#editor');
    const host = page.locator('#snapprompt-root');
    await expect(host).toHaveCount(0);

    const worker = await reloadExtension(ext);
    // Use a toolbar gesture to grant activeTab for on-demand injection.
    await expect.poll(() => worker.evaluate(() => chrome.action.getPopup({}))).toBe('');
    const [popup] = await Promise.all([
      ext.context.waitForEvent('page'),
      triggerExtensionAction(ext, page),
    ]);
    await popup.close();
    expect(await worker.evaluate(async (tabId) => {
      const files = chrome.runtime.getManifest().content_scripts![0].js!;
      await chrome.scripting.executeScript({ target: { tabId }, files });
      return chrome.tabs.sendMessage(tabId, { type: 'OPEN_PICKER' });
    }, tabId)).toEqual({ ok: true });

    const picker = host.locator('.sp-picker');
    await expect(host).toHaveCount(1);
    await picker.locator('input').press('Escape');
    await expect(picker).toHaveCount(0);
    await editor.focus();
    await expect(host).toHaveCount(1);

    await host.locator('.sp-fab').click();
    await expect(picker).toBeVisible();
    await picker.getByText(prompt.title, { exact: true }).click();
    await expect(editor).toHaveValue(prompt.body);
    await expect(host).toHaveCount(1);
  });
});
