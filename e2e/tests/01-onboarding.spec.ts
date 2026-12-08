import { test, expect, type ExtensionHelpers } from '../fixtures/extension';

async function useEnglish(ext: ExtensionHelpers) {
  const settingsKey = 'snapprompt:settings';
  const settings = await ext.readStorage<Record<string, Record<string, unknown>>>(settingsKey);
  await ext.writeStorage({ [settingsKey]: { ...settings[settingsKey], language: 'en' } });
}

test.describe('1. Onboarding', () => {
  test('fresh install suggests both shortcuts and displays Chrome’s assignments', async ({ ext }, testInfo) => {
    const { commands, suggested } = await ext.serviceWorker.evaluate(async () => ({
      commands: await chrome.commands.getAll(),
      suggested: chrome.runtime.getManifest().commands,
    }));
    await testInfo.attach('Chrome command bindings', { body: JSON.stringify(commands, null, 2), contentType: 'application/json' });
    expect(suggested?.['open-picker']?.suggested_key).toEqual({ default: 'Alt+Shift+U', mac: 'Alt+Shift+U' });
    expect(suggested?.['save-selection']?.suggested_key).toEqual({ default: 'Alt+Shift+S', mac: 'Alt+Shift+S' });
    const picker = commands.find((command) => command.name === 'open-picker')?.shortcut ?? '';
    const save = commands.find((command) => command.name === 'save-selection')?.shortcut ?? '';
    expect(picker).toMatch(/^(?:Alt\+Shift\+U|⇧⌥U|⌥⇧U)$/);
    expect(save).toMatch(/^(?:Alt\+Shift\+S|⇧⌥S|⌥⇧S)$/);

    await useEnglish(ext);

    const onboarding = await ext.waitForOnboardingPage();
    await expect(onboarding.locator('.kbd-display kbd')).toHaveText(picker);
    await expect(onboarding.getByRole('button', { name: 'Open chrome://extensions/shortcuts' })).toBeVisible();

    const options = await ext.openExtensionPage('src/options/index.html');
    await options.getByRole('button', { name: 'Shortcuts', exact: true }).click();
    const pickerRow = options.locator('.op-setting').filter({ hasText: 'Open prompt picker' });
    const saveRow = options.locator('.op-setting').filter({ hasText: 'Save selected text' });
    await expect(pickerRow.locator('kbd')).toHaveText(picker);
    await expect(saveRow.locator('kbd')).toHaveText(save);
    await expect(options.getByRole('button', { name: 'Open shortcut settings' })).toBeVisible();
  });

  test('unbound shortcuts show Not set and refresh when the page regains focus', async ({ ext }) => {
    await useEnglish(ext);
    const onboarding = await ext.waitForOnboardingPage();
    const options = await ext.context.newPage();
    const unbound = [
      { name: 'open-picker', shortcut: '' },
      { name: 'save-selection', shortcut: '' },
    ];

    for (const page of [onboarding, options]) {
      await page.addInitScript((commands) => {
        chrome.commands.getAll = async () => commands;
      }, unbound);
    }
    await onboarding.reload();
    await options.goto(`chrome-extension://${ext.extensionId}/src/options/index.html`);
    await options.getByRole('button', { name: 'Shortcuts', exact: true }).click();
    const pickerRow = options.locator('.op-setting').filter({ hasText: 'Open prompt picker' });
    const saveRow = options.locator('.op-setting').filter({ hasText: 'Save selected text' });
    await expect(onboarding.locator('.kbd-display')).toHaveText('Not set');
    await expect(pickerRow.getByText('Not set', { exact: true })).toBeVisible();
    await expect(saveRow.getByText('Not set', { exact: true })).toBeVisible();

    const rebound = [
      { name: 'open-picker', shortcut: 'Alt+Shift+P' },
      { name: 'save-selection', shortcut: 'Alt+Shift+T' },
    ];
    for (const page of [onboarding, options]) {
      await page.evaluate((commands) => {
        chrome.commands.getAll = async () => commands;
        window.dispatchEvent(new Event('focus'));
      }, rebound);
    }
    await expect(onboarding.locator('.kbd-display kbd')).toHaveText(rebound[0].shortcut);
    await expect(pickerRow.locator('kbd')).toHaveText(rebound[0].shortcut);
    await expect(saveRow.locator('kbd')).toHaveText(rebound[1].shortcut);
  });

  test('fresh install opens options #onboarding tab and completes 4-step flow', async ({ ext }) => {
    const onboarding = await ext.waitForOnboardingPage();
    expect(onboarding.url()).toBe(
      `chrome-extension://${ext.extensionId}/src/options/index.html#onboarding`,
    );

    // Step 1
    await expect(onboarding.locator('.ob-kicker')).toContainText('STEP 1 / 4');
    await onboarding.locator('.ob-foot .op-btn.primary').click();

    // Step 2: sample prompts cards visible and selected by default
    await expect(onboarding.locator('.ob-kicker')).toContainText('STEP 2 / 4');
    const sampleCards = onboarding.locator('.sample-card.sel');
    expect(await sampleCards.count()).toBeGreaterThan(0);
    await onboarding.locator('.ob-foot .op-btn.primary').click();

    // Step 3: feature overview
    await expect(onboarding.locator('.ob-kicker')).toContainText('STEP 3 / 4');
    await onboarding.locator('.ob-foot .op-btn.primary').click();

    // Step 4: theme/language confirmation & finish
    await expect(onboarding.locator('.ob-kicker')).toContainText('STEP 4 / 4');
    await onboarding.locator('.ob-foot .op-btn.primary').click();

    // Hash clears (leaving optional trailing '#') and Options page renders
    await expect(onboarding).toHaveURL(
      new RegExp(`^chrome-extension://${ext.extensionId}/src/options/index\\.html#?$`),
    );
    await expect(onboarding.locator('.op-layout')).toBeVisible();

    // Storage reflects sample prompts and onboardingCompletedAt
    const stored = await ext.readStorage(['snapprompt:prompts', 'snapprompt:settings']);
    const prompts = (stored['snapprompt:prompts'] as Array<{ id: string }>) ?? [];
    const settings = stored['snapprompt:settings'] as { onboardingCompletedAt?: number | null };
    expect(prompts.length).toBeGreaterThan(0);
    expect(typeof settings.onboardingCompletedAt).toBe('number');
  });
});
