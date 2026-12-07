import { test, expect } from '../fixtures/extension';

test.describe('6. Floating Button', () => {
  test('shows on allowed host focus, absent on non-LLM site, disappears immediately when disabled in Options', async ({ ext }) => {
    // 1. Non-LLM site: no static content script, no floating button
    const { page: nonLlmPage } = await ext.openMockPage('https://example.com/', { waitForContentScript: false });
    await nonLlmPage.locator('#editor').click();
    await nonLlmPage.waitForTimeout(250);
    await expect(nonLlmPage.locator('#snapprompt-root')).toHaveCount(0);

    // 2. Allowed host (chatgpt.com): shows floating button on focus
    const { page: chatPage } = await ext.openMockPage('https://chatgpt.com/');
    await chatPage.locator('#editor').click();
    const fab = chatPage.locator('#snapprompt-root .sp-fab');
    await expect(fab).toBeVisible();

    // 3. Open Options page and toggle floatingButton OFF (first .op-toggle in General)
    const optionsPage = await ext.openExtensionPage('src/options/index.html');
    const floatingToggle = optionsPage.locator('label.op-toggle').first();
    await expect(floatingToggle).toBeVisible();
    await floatingToggle.click();

    // Verify storage updated and FAB disappeared immediately on chatPage without reload
    await expect.poll(async () => {
      const stored = await ext.readStorage<{ 'snapprompt:settings'?: { floatingButton: boolean } }>('snapprompt:settings');
      return stored['snapprompt:settings']?.floatingButton;
    }).toBe(false);
    await expect(fab).toBeHidden();
  });
});
