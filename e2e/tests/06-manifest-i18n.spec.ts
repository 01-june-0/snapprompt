import { chromium, expect, test, type BrowserContext } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DIST_PATH, test as extensionTest } from '../fixtures/extension';

extensionTest('Options About shows the installed manifest version', async ({ ext }) => {
  const page = await ext.openExtensionPage('src/options/index.html');
  const version = await page.evaluate(() => chrome.runtime.getManifest().version);
  await page.getByRole('button', { name: /^(정보|About|情報|关于)$/ }).click();
  await expect(page.getByText(`v${version}`, { exact: true })).toBeVisible();
});

test('Chrome resolves both shortcut descriptions in English', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'snapprompt-manifest-i18n-'));
  let context: BrowserContext | undefined;

  try {
    const env = { ...process.env, LC_ALL: 'en_US.UTF-8' };
    const launchOptions: Parameters<typeof chromium.launchPersistentContext>[1] = {
      channel: 'chromium',
      headless: process.env.PW_HEADLESS !== 'false',
      args: ['--lang=en-US', `--disable-extensions-except=${DIST_PATH}`, `--load-extension=${DIST_PATH}`],
      env,
    };

    if (process.platform === 'darwin') {
      // macOS uses Cocoa's AppleLanguages for the browser UI. Playwright's args
      // reject the separate language value, and headless Chromium allows one positional argument.
      const launcher = path.join(tempDir, 'chromium-en');
      fs.writeFileSync(launcher, '#!/bin/sh\nexec "$SNAPPROMPT_CHROMIUM" -AppleLanguages \'(en-US)\' "$@"\n', { mode: 0o700 });
      launchOptions.executablePath = launcher;
      launchOptions.ignoreDefaultArgs = ['about:blank'];
      launchOptions.env = { ...env, SNAPPROMPT_CHROMIUM: chromium.executablePath() };
    }

    context = await chromium.launchPersistentContext(path.join(tempDir, 'profile'), launchOptions);
    const worker = context.serviceWorkers()[0] ??
      await context.waitForEvent('serviceworker', { timeout: 10_000 });
    const { locale, commands } = await worker.evaluate(async () => ({
      locale: chrome.i18n.getUILanguage(),
      commands: await chrome.commands.getAll(),
    }));
    expect(locale).toMatch(/^en(?:-|$)/);
    expect(commands).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'open-picker', description: 'Open prompt picker' }),
      expect.objectContaining({ name: 'save-selection', description: 'Save selected text as a prompt' }),
    ]));
  } finally {
    await context?.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
