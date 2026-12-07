import { test, expect } from '../fixtures/extension';

test.describe('1. Onboarding', () => {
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
