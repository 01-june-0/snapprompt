import { test, expect } from '../fixtures/extension';

test.describe('1. Onboarding', () => {
  test('fresh install suggests both shortcuts and displays Chrome’s assignments', async ({ ext }) => {
    const { commands, suggested } = await ext.serviceWorker.evaluate(async () => ({
      commands: await chrome.commands.getAll(),
      suggested: chrome.runtime.getManifest().commands,
    }));
    expect(suggested?.['open-picker']?.suggested_key).toEqual({ default: 'Ctrl+Shift+L', mac: 'Command+Shift+L' });
    expect(suggested?.['save-selection']?.suggested_key).toEqual({ default: 'Alt+Shift+S', mac: 'Alt+Shift+S' });
    const picker = commands.find((command) => command.name === 'open-picker')?.shortcut;
    const save = commands.find((command) => command.name === 'save-selection')?.shortcut ?? '';
    // Chromium uses Ctrl/Command+Shift+L for collapsing vertical tabs.
    expect(picker).toMatch(/^(?:Ctrl\+Shift\+L|⇧⌘L|⌘⇧L)?$/);
    expect(save).toMatch(/^(?:Alt\+Shift\+S|⇧⌥S|⌥⇧S)$/);

    const settingsKey = 'snapprompt:settings';
    const settings = await ext.readStorage<Record<string, Record<string, unknown>>>(settingsKey);
    await ext.writeStorage({ [settingsKey]: { ...settings[settingsKey], language: 'en' } });

    const onboarding = await ext.waitForOnboardingPage();
    await expect(onboarding.locator('.kbd-display')).toHaveText(picker || 'Not set');
    await expect(onboarding.getByRole('button', { name: 'Open chrome://extensions/shortcuts' })).toBeVisible();

    const options = await ext.openExtensionPage('src/options/index.html');
    await options.getByRole('button', { name: 'Shortcuts', exact: true }).click();
    const pickerRow = options.locator('.op-setting').filter({ hasText: 'Open prompt picker' });
    const saveRow = options.locator('.op-setting').filter({ hasText: 'Save selected text' });
    await expect(pickerRow.getByText(picker || 'Not set', { exact: true })).toBeVisible();
    await expect(saveRow.locator('kbd')).toHaveText(save);
    await expect(options.getByRole('button', { name: 'Open shortcut settings' })).toBeVisible();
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
