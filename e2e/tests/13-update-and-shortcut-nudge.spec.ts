import type { Page } from '@playwright/test';
import { test, expect, type ExtensionHelpers } from '../fixtures/extension';

const OPTIONS = 'src/options/index.html';
const POPUP = 'src/popup/index.html';
const STORE_BUILD = 'normal';
const REMINDER = 'No shortcut is set for the prompt picker.';

async function openAbout(ext: ExtensionHelpers, page: Page) {
  await ext.writeStorage({ 'snapprompt:settings': { language: 'en' } });
  await page.goto(`chrome-extension://${ext.extensionId}/${OPTIONS}`);
  await page.getByRole('button', { name: 'About', exact: true }).click();
}

test.describe('About update check', () => {
  for (const [outcome, message] of [
    ['no_update', 'You’re on the latest version.'],
    ['throttled', 'Please try again later.'],
    ['error', 'Couldn’t check for updates. Please try again later.'],
  ] as const) {
    test(`shows the ${outcome} result`, async ({ ext }) => {
      const page = await ext.context.newPage();
      await page.addInitScript(({ outcome, installType }) => {
        chrome.management.getSelf = async () => ({ installType }) as chrome.management.ExtensionInfo;
        chrome.runtime.requestUpdateCheck = (async () => {
          if (outcome === 'error') throw new Error('internal update error');
          return { status: outcome };
        }) as typeof chrome.runtime.requestUpdateCheck;
      }, { outcome, installType: STORE_BUILD });
      await openAbout(ext, page);
      const check = page.getByRole('button', { name: 'Check for updates' });
      await check.click();
      await expect(page.getByRole('status')).toHaveText(message);
      await expect(check).toBeEnabled();
      await expect(page.getByRole('button', { name: 'Apply now' })).toHaveCount(0);
    });
  }

  test('shows the version and asks before reloading', async ({ ext }) => {
    const page = await ext.context.newPage();
    await page.addInitScript((installType) => {
      chrome.management.getSelf = async () => ({ installType }) as chrome.management.ExtensionInfo;
      chrome.runtime.requestUpdateCheck = (() => new Promise((resolve) => {
        window.addEventListener('finish-update-check', () => {
          resolve({ status: 'update_available', version: '1.2.0' });
        }, { once: true });
      })) as typeof chrome.runtime.requestUpdateCheck;
      chrome.runtime.reload = () => sessionStorage.setItem('update-reload-called', 'true');
    }, STORE_BUILD);
    await openAbout(ext, page);
    const check = page.getByRole('button', { name: 'Check for updates' });
    await check.click();
    await expect(check).toBeDisabled();
    await expect(page.getByRole('status')).toHaveText('Checking for updates…');
    await page.evaluate(() => window.dispatchEvent(new Event('finish-update-check')));
    await expect(page.getByRole('status')).toHaveText('Version 1.2.0 is available.');
    await expect(check).toBeEnabled();

    const apply = page.getByRole('button', { name: 'Apply now' });
    const canceled = page.waitForEvent('dialog').then(async (dialog) => {
      const message = dialog.message();
      await dialog.dismiss();
      return message;
    });
    await apply.click();
    expect(await canceled).toBe('SnapPrompt will restart. Your saved data will be kept.');
    expect(await page.evaluate(() => sessionStorage.getItem('update-reload-called'))).toBeNull();

    page.once('dialog', (dialog) => dialog.accept());
    await apply.click();
    expect(await page.evaluate(() => sessionStorage.getItem('update-reload-called'))).toBe('true');
  });

  test('explains why an unpacked build cannot check for store updates', async ({ ext }) => {
    const page = await ext.context.newPage();
    await page.addInitScript(() => {
      chrome.runtime.requestUpdateCheck = (async () => {
        sessionStorage.setItem('update-check-called', 'true');
        return { status: 'no_update' };
      }) as typeof chrome.runtime.requestUpdateCheck;
    });
    await openAbout(ext, page);
    await page.getByRole('button', { name: 'Check for updates' }).click();
    await expect(page.getByRole('status')).toHaveText('Update checks are available for Chrome Web Store installs.');
    expect(await page.evaluate(() => sessionStorage.getItem('update-check-called'))).toBeNull();
  });
});

async function openWithShortcut(ext: ExtensionHelpers, path: string, shortcut = '') {
  const page = await ext.context.newPage();
  await page.addInitScript((shortcut) => {
    window.addEventListener('set-picker-shortcut', () => { shortcut = 'Alt+Shift+U'; });
    chrome.commands.getAll = (async () => {
      document.documentElement.dataset.testCommandsRead = 'true';
      return [{ name: 'open-picker', shortcut }];
    }) as typeof chrome.commands.getAll;
  }, shortcut);
  await page.goto(`chrome-extension://${ext.extensionId}/${path}`);
  return page;
}

test.describe('picker shortcut reminder', () => {
  test.beforeEach(async ({ ext }) => {
    await ext.writeStorage({ 'snapprompt:settings': { language: 'en' } });
  });

  test('opens Chrome shortcut settings and shares dismissal across popup and Options reloads', async ({ ext }) => {
    const popup = await openWithShortcut(ext, POPUP);
    const options = await openWithShortcut(ext, OPTIONS);
    await expect(popup.getByText(REMINDER)).toBeVisible();
    await expect(options.getByText(REMINDER)).toBeVisible();
    const [shortcuts] = await Promise.all([
      ext.context.waitForEvent('page'),
      options.getByRole('button', { name: 'Open shortcut settings' }).click(),
    ]);
    await expect(shortcuts).toHaveURL('chrome://extensions/shortcuts');
    await shortcuts.close();

    await popup.getByRole('button', { name: 'Dismiss shortcut reminder' }).click();
    await expect(popup.getByText(REMINDER)).toHaveCount(0);
    await expect(options.getByText(REMINDER)).toHaveCount(0);
    for (const page of [popup, options]) {
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-test-commands-read', 'true');
      await expect(page.getByText(REMINDER)).toHaveCount(0);
    }
    expect(await ext.readStorage('snapprompt:pickerShortcutNudgeDismissed'))
      .toEqual({ 'snapprompt:pickerShortcutNudgeDismissed': true });
  });

  for (const [name, path] of [['popup', POPUP], ['Options', OPTIONS]]) {
    test(`${name} hides the reminder when the picker shortcut is already set`, async ({ ext }) => {
      const page = await openWithShortcut(ext, path, 'Alt+Shift+U');
      await expect(page.locator('html')).toHaveAttribute('data-test-commands-read', 'true');
      await expect(page.getByText(REMINDER)).toHaveCount(0);
    });

    test(`${name} refreshes the shortcut when focus returns`, async ({ ext }) => {
      const page = await openWithShortcut(ext, path);
      await expect(page.getByText(REMINDER)).toBeVisible();
      await page.evaluate(() => {
        window.dispatchEvent(new Event('set-picker-shortcut'));
        window.dispatchEvent(new Event('focus'));
      });
      await expect(page.getByText(REMINDER)).toHaveCount(0);
      expect(await ext.readStorage('snapprompt:pickerShortcutNudgeDismissed')).toEqual({});
    });
  }
});
