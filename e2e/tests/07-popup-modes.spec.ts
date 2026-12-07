import { test, expect, type ExtensionHelpers } from '../fixtures/extension';

async function openDetachedPopup(ext: ExtensionHelpers) {
  const url = `chrome-extension://${ext.extensionId}/src/popup/index.html?mode=window`;
  const [page] = await Promise.all([
    ext.context.waitForEvent('page'),
    ext.serviceWorker.evaluate(
      (url) => chrome.windows.create({ url, type: 'popup', width: 480, height: 640 }),
      url,
    ),
  ]);
  await page.waitForLoadState('domcontentloaded');
  return page;
}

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
        },
      ],
    });

    // Open chatgpt.com fixture tab and focus textarea so lastActive is captured
    const { page: chatPage } = await ext.openMockPage('https://chatgpt.com/');
    await chatPage.locator('#editor').click();
    await chatPage.locator('#editor').focus();

    // Open src/popup/index.html?mode=window in a separate Chrome popup window
    const detachedPage = await openDetachedPopup(ext);
    await expect(detachedPage.locator('.pp-card')).toHaveCount(1);

    // Click Insert button on the card
    await detachedPage.locator('.pp-card-actions button.primary').click();

    // Observe toast & clipboard to diagnose fallback vs actual insertion
    const toast = detachedPage.locator('.pp-toast');
    await expect(toast).toBeVisible();
    await expect(toast).toHaveText('삽입했어요');
    const toastText = (await toast.textContent()) ?? '';
    const editorVal = await chatPage.locator('#editor').inputValue();
    const clipboardText = await detachedPage.evaluate(() => navigator.clipboard.readText()).catch(() => '');

    expect(
      editorVal,
      `Expected direct insertion into chatgpt.com textarea, but got toast="${toastText}", clipboard="${clipboardText}"`,
    ).toBe('INSERTED_FROM_WINDOW');
  });

  test('detached ?mode=window Insert copies from the popup when the page has no editable', async ({ ext }) => {
    const promptText = 'COPIED_FROM_WINDOW';
    await ext.writeStorage({
      'snapprompt:settings': { language: 'ko', popupMode: 'window' },
      'snapprompt:prompts': [
        {
          id: 'p-win-copy',
          title: 'Window Copy Fallback',
          body: promptText,
          variables: [],
          folderId: null,
          tags: [],
          memo: null,
          sourceUrl: null,
          favorite: false,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
    });

    const url = 'https://chatgpt.com/no-editor';
    await ext.context.route(url, (route) => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>No editor</title><p>Read-only page</p>',
    }));
    await ext.openMockPage(url);

    const detachedPage = await openDetachedPopup(ext);
    await detachedPage.locator('.pp-card-actions button.primary').click();

    await expect(detachedPage.locator('.pp-toast')).toHaveText('이 페이지엔 삽입할 수 없어 복사했어요');
    expect(await detachedPage.evaluate(() => navigator.clipboard.readText())).toBe(promptText);
  });
});
