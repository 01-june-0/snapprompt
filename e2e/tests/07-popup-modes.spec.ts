import { test, expect } from '../fixtures/extension';

test.describe('10. Popup 3 Modes & Detached Window Insert Check', () => {
  test('renders default, ?mode=window, and ?mode=panel popup modes', async ({ ext }) => {
    await ext.writeStorage({
      'snapprompt:prompts': [
        {
          id: 'p-mode',
          title: 'Mode Test Prompt',
          body: 'Hello from popup',
          variables: [],
          folderId: null,
          tags: [],
          memo: null,
          sourceUrl: null,
          favorite: false,
          createdAt: 1,
          updatedAt: 1,
          lastUsedAt: null,
          useCount: 0,
        },
      ],
    });

    // 1. Default mode
    const defaultPage = await ext.openExtensionPage('src/popup/index.html');
    await expect(defaultPage.locator('.pp-header .pp-name')).toHaveText('SnapPrompt');
    await expect(defaultPage.locator('.pp-card')).toHaveCount(1);
    await expect(defaultPage.locator('html')).not.toHaveClass(/mode-window|mode-panel/);
    await expect(defaultPage.locator('.pp-modes button').nth(0)).toHaveClass(/active/);

    // 2. Window mode
    const windowPage = await ext.openExtensionPage('src/popup/index.html?mode=window');
    await expect(windowPage.locator('.pp-card')).toHaveCount(1);
    await expect(windowPage.locator('html')).toHaveClass(/mode-window/);
    await expect(windowPage.locator('.pp-modes button').nth(1)).toHaveClass(/active/);

    // 3. Panel mode
    const panelPage = await ext.openExtensionPage('src/popup/index.html?mode=panel');
    await expect(panelPage.locator('.pp-card')).toHaveCount(1);
    await expect(panelPage.locator('html')).toHaveClass(/mode-panel/);
    await expect(panelPage.locator('.pp-modes button').nth(2)).toHaveClass(/active/);
  });

  test('detached ?mode=window Insert button inserts into chatgpt.com fixture tab rather than falling back to clipboard', async ({ ext }) => {
    await ext.writeStorage({
      'snapprompt:settings': {
        floatingButton: true,
        lastBackupAt: null,
        defaultFolderId: null,
        insertionMode: 'auto',
        rememberVariableValues: true,
        theme: 'light',
        language: 'ko',
        onboardingCompletedAt: Date.now(),
        allowedHosts: ['chatgpt.com'],
        popupMode: 'window',
      },
      'snapprompt:prompts': [
        {
          id: 'p-win-insert',
          title: 'Window Insert Target',
          body: 'INSERTED_FROM_WINDOW',
          variables: [],
          folderId: null,
          tags: [],
          memo: null,
          sourceUrl: null,
          favorite: false,
          createdAt: 1,
          updatedAt: 1,
          lastUsedAt: null,
          useCount: 0,
        },
      ],
    });

    // Open chatgpt.com fixture tab and focus textarea so lastActive is captured
    const { page: chatPage } = await ext.openMockPage('https://chatgpt.com/');
    await chatPage.locator('#editor').click();
    await chatPage.locator('#editor').focus();

    // Open src/popup/index.html?mode=window in a separate Chrome popup window
    const windowUrl = `chrome-extension://${ext.extensionId}/src/popup/index.html?mode=window`;
    const [detachedPage] = await Promise.all([
      ext.context.waitForEvent('page'),
      ext.serviceWorker.evaluate(
        (url) => chrome.windows.create({ url, type: 'popup', width: 480, height: 640 }),
        windowUrl,
      ),
    ]);
    await detachedPage.waitForLoadState('domcontentloaded');
    await expect(detachedPage.locator('.pp-card')).toHaveCount(1);

    // Click Insert button on the card
    await detachedPage.locator('.pp-card-actions button.primary').click();

    // Observe toast & clipboard to diagnose fallback vs actual insertion
    const toast = detachedPage.locator('.pp-toast');
    await expect(toast).toBeVisible();
    const toastText = (await toast.textContent()) ?? '';
    const editorVal = await chatPage.locator('#editor').inputValue();
    const clipboardText = await detachedPage.evaluate(() => navigator.clipboard.readText()).catch(() => '');

    expect(
      editorVal,
      `Expected direct insertion into chatgpt.com textarea, but got toast="${toastText}", clipboard="${clipboardText}"`,
    ).toBe('INSERTED_FROM_WINDOW');
  });
});
