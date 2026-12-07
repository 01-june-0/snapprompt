import fs from 'node:fs';
import path from 'node:path';
import { DIST_PATH, test, expect, triggerExtensionAction } from '../fixtures/extension';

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
