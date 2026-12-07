import { test, expect, triggerExtensionAction, type ExtensionHelpers } from '../fixtures/extension';

async function openDetachedPopup(ext: ExtensionHelpers) {
  const url = `chrome-extension://${ext.extensionId}/src/popup/index.html?mode=window`;
  const [page] = await Promise.all([
    ext.context.waitForEvent('page'),
    ext.serviceWorker.evaluate(
      (u) => chrome.windows.create({ url: u, type: 'popup', width: 480, height: 640 }),
      url,
    ),
  ]);
  await page.waitForLoadState('domcontentloaded');
  return page;
}

async function seedPrompts(
  ext: ExtensionHelpers,
  prompts: Array<{
    id: string;
    title: string;
    body: string;
    variables?: Array<{
      name: string;
      type: string;
      defaultValue: string | null;
      options: string[];
      lastValue: string | null;
      multiline: boolean;
    }>;
  }>,
  extraSettings: Record<string, unknown> = {},
) {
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
      allowedHosts: ['chatgpt.com', 'claude.ai'],
      popupMode: 'window',
      ...extraSettings,
    },
    'snapprompt:prompts': prompts.map((p, idx) => ({
      id: p.id,
      title: p.title,
      body: p.body,
      variables: p.variables ?? [],
      folderId: null,
      tags: [],
      memo: null,
      sourceUrl: null,
      favorite: false,
      createdAt: idx + 1,
      updatedAt: idx + 1,
      lastUsedAt: null,
      useCount: 0,
    })),
  });
}

test.describe('A2: Insertion Paths Verification', () => {
  test('1. detached window (?mode=window) inserts into focused textarea in normal window', async ({ ext }) => {
    await seedPrompts(ext, [{ id: 'p-ta', title: 'Textarea Prompt', body: 'HELLO_TEXTAREA' }]);

    const { page: chatPage } = await ext.openMockPage('https://chatgpt.com/');
    await chatPage.locator('#editor').click();
    await chatPage.locator('#editor').focus();

    const popup = await openDetachedPopup(ext);
    await expect(popup.locator('.pp-card')).toHaveCount(1);
    await popup.locator('.pp-card-actions button.primary').click();

    await expect(popup.locator('.pp-toast')).toHaveText('삽입했어요');
    await expect(chatPage.locator('#editor')).toHaveValue('HELLO_TEXTAREA');
    expect(popup.isClosed()).toBe(false);
  });

  test('2a. detached window (?mode=window) inserts into focused contenteditable fixture', async ({ ext }) => {
    await seedPrompts(ext, [{ id: 'p-ce', title: 'ContentEditable Prompt', body: 'HELLO_CE' }]);

    const { page: chatPage } = await ext.openMockPage('https://chatgpt.com/ce');
    await chatPage.locator('#editor').click();
    await chatPage.locator('#editor').focus();

    const popup = await openDetachedPopup(ext);
    await expect(popup.locator('.pp-card')).toHaveCount(1);
    await popup.locator('.pp-card-actions button.primary').click();

    await expect(popup.locator('.pp-toast')).toHaveText('삽입했어요');
    // Note: caret preservation is tracked in a separate ticket; verify text insertion landed.
    await expect(chatPage.locator('#editor')).toContainText('HELLO_CE');
  });

  test('2b. detached window (?mode=window) inserts into focused ProseMirror-like fixture', async ({ ext }) => {
    await seedPrompts(ext, [{ id: 'p-pm', title: 'ProseMirror Prompt', body: 'HELLO_PM' }]);

    const { page: claudePage } = await ext.openMockPage('https://claude.ai/');
    await claudePage.locator('#editor').click();
    await claudePage.locator('#editor').focus();

    const popup = await openDetachedPopup(ext);
    await expect(popup.locator('.pp-card')).toHaveCount(1);
    await popup.locator('.pp-card-actions button.primary').click();

    await expect(popup.locator('.pp-toast')).toHaveText('삽입했어요');
    // Note: caret preservation is tracked in a separate ticket; verify text insertion landed.
    await expect(claudePage.locator('#editor')).toContainText('HELLO_PM');
  });

  test('3. non-LLM page (example.com) without activeTab gesture falls back to copy gracefully', async ({ ext }) => {
    await seedPrompts(ext, [{ id: 'p-nonllm', title: 'Non-LLM Prompt', body: 'NON_LLM_TEXT' }]);

    const { page: exPage } = await ext.openMockPage('https://example.com/', { waitForContentScript: false });
    await exPage.locator('#editor').click();
    await exPage.locator('#editor').focus();

    const popupErrors: string[] = [];
    const popup = await openDetachedPopup(ext);
    popup.on('pageerror', (err) => popupErrors.push(err.message));

    await popup.locator('.pp-card-actions button.primary').click();

    // Without a real user gesture granting activeTab, scripting.executeScript fails and popup copies instead.
    await expect(popup.locator('.pp-toast')).toHaveText('이 페이지엔 삽입할 수 없어 복사했어요');
    expect(await popup.evaluate(() => navigator.clipboard.readText())).toBe('NON_LLM_TEXT');
    await expect(exPage.locator('#editor')).toHaveValue('');
    expect(popupErrors).toEqual([]);
  });

  test('3b. toolbar action grants activeTab for on-demand injection and insertion on example.com', async ({ ext }) => {
    await seedPrompts(ext, [{ id: 'p-active-tab', title: 'Active Tab Prompt', body: 'ACTIVE_TAB_TEXT' }]);
    const { page, tabId } = await ext.openMockPage('https://example.com/');
    await page.locator('#editor').focus();
    const unavailable = await ext.sendToTab(tabId, { type: 'PING' });
    expect(unavailable).toMatchObject({ ok: false });

    // The toolbar action opens the detached UI in window mode.
    await ext.serviceWorker.evaluate(() => chrome.action.setPopup({ popup: '' }));
    const [popup] = await Promise.all([
      ext.context.waitForEvent('page'),
      triggerExtensionAction(ext, page),
    ]);
    await popup.locator('.pp-card-actions button.primary').click();

    await expect(popup.locator('.pp-toast')).toHaveText('삽입했어요');
    await expect(page.locator('#editor')).toHaveValue('ACTIVE_TAB_TEXT');
    expect(await ext.sendToTab(tabId, { type: 'PING' })).toEqual({ ok: true, data: 'pong' });
  });

  test('4a. page with unfocused editable falls back to copy and does not modify page', async ({ ext }) => {
    await seedPrompts(ext, [{ id: 'p-unfocused', title: 'Unfocused Prompt', body: 'SHOULD_COPY' }]);

    const { page: chatPage } = await ext.openMockPage('https://chatgpt.com/');
    await chatPage.evaluate(() => {
      const ed = document.getElementById('editor') as HTMLTextAreaElement;
      ed.value = 'KEEP_ORIGINAL_TEXT';
    });

    const popup = await openDetachedPopup(ext);
    await popup.locator('.pp-card-actions button.primary').click();

    await expect(popup.locator('.pp-toast')).toHaveText('이 페이지엔 삽입할 수 없어 복사했어요');
    expect(await popup.evaluate(() => navigator.clipboard.readText())).toBe('SHOULD_COPY');
    await expect(chatPage.locator('#editor')).toHaveValue('KEEP_ORIGINAL_TEXT');
  });

  test('4b. page with no editable element falls back to copy and leaves page untouched', async ({ ext }) => {
    await seedPrompts(ext, [{ id: 'p-noed', title: 'No Editor Prompt', body: 'COPIED_NO_EDITOR' }]);

    const url = 'https://chatgpt.com/read-only';
    await ext.context.route(url, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><html><body><p id="content">Read-only content</p></body></html>',
      }),
    );
    const { page: roPage } = await ext.openMockPage(url);

    const popup = await openDetachedPopup(ext);
    await popup.locator('.pp-card-actions button.primary').click();

    await expect(popup.locator('.pp-toast')).toHaveText('이 페이지엔 삽입할 수 없어 복사했어요');
    expect(await popup.evaluate(() => navigator.clipboard.readText())).toBe('COPIED_NO_EDITOR');
    await expect(roPage.locator('#content')).toHaveText('Read-only content');
  });

  test('5a. prompt with variables opens variable modal in page from detached window (?mode=window)', async ({ ext }) => {
    await seedPrompts(ext, [
      {
        id: 'p-vars',
        title: 'Var Prompt',
        body: 'Hello {{name}}!',
        variables: [
          { name: 'name', type: 'text', defaultValue: null, options: [], lastValue: null, multiline: false },
        ],
      },
    ]);

    const { page: chatPage } = await ext.openMockPage('https://chatgpt.com/');
    await chatPage.locator('#editor').click();
    await chatPage.locator('#editor').focus();

    const popup = await openDetachedPopup(ext);
    await popup.locator('.pp-card-actions button.primary').click();

    await expect(popup.locator('.pp-toast')).toHaveText('삽입했어요');
    expect(popup.isClosed()).toBe(false);

    const modal = chatPage.locator('#snapprompt-root .sp-modal');
    await expect(modal).toBeVisible();
    await modal.locator('.sp-modal-body input.sp-input').first().fill('World');
    await modal.locator('.sp-modal-foot button.sp-btn.primary').click();
    await expect(modal).toBeHidden();
    await expect(chatPage.locator('#editor')).toHaveValue('Hello World!');
  });

  test('5b. prompt with variables opens variable modal in page and closes default popup', async ({ ext }) => {
    await seedPrompts(
      ext,
      [
        {
          id: 'p-vars-def',
          title: 'Var Default Popup',
          body: 'Hi {{who}}',
          variables: [
            { name: 'who', type: 'text', defaultValue: null, options: [], lastValue: null, multiline: false },
          ],
        },
      ],
      { popupMode: 'default' },
    );

    const { page: chatPage, tabId: chatTabId } = await ext.openMockPage('https://chatgpt.com/');
    await chatPage.locator('#editor').click();
    await chatPage.locator('#editor').focus();

    // Open default popup in a tab of the same normal window, then re-activate chatTab so
    // getLastFocused({ windowTypes: ['normal'] }) resolves chatTab as the active tab.
    const defaultPopup = await ext.openExtensionPage('src/popup/index.html');
    await expect(defaultPopup.locator('.pp-card')).toHaveCount(1);
    await ext.serviceWorker.evaluate((id) => chrome.tabs.update(id, { active: true }), chatTabId);

    const closedPromise = defaultPopup.waitForEvent('close', { timeout: 5_000 });
    await defaultPopup.evaluate(() => {
      (document.querySelector('.pp-card-actions button.primary') as HTMLButtonElement).click();
    });
    await closedPromise;

    await expect(chatPage.locator('#snapprompt-root .sp-modal')).toBeVisible();
  });

  test('6. side-panel mode (?mode=panel) inserts into its own window A even when window B is last-focused', async ({ ext }) => {
    await seedPrompts(
      ext,
      [{ id: 'p-panel', title: 'Panel Target', body: 'INSERTED_IN_WINDOW_A' }],
      { popupMode: 'panel' },
    );

    // Window A: chatgpt.com active tab + ?mode=panel tab in the same window
    const { page: pageA, tabId: tabA } = await ext.openMockPage('https://chatgpt.com/');
    await pageA.locator('#editor').click();
    await pageA.locator('#editor').focus();

    const tabsBefore = await ext.queryTabs();
    const winA = tabsBefore.find((t) => t.id === tabA)!.windowId;

    const panelUrl = `chrome-extension://${ext.extensionId}/src/popup/index.html?mode=panel`;
    const [panelPage] = await Promise.all([
      ext.context.waitForEvent('page'),
      ext.serviceWorker.evaluate(
        ({ windowId, url }) => chrome.tabs.create({ windowId, url, active: false }),
        { windowId: winA, url: panelUrl },
      ),
    ]);
    await panelPage.waitForLoadState('domcontentloaded');
    await expect(panelPage.locator('.pp-card')).toHaveCount(1);

    // Window B: separate normal window with its own chatgpt.com tab, focused last
    const beforeWinBTabs = new Set(
      (await ext.queryTabs()).map((t) => t.id).filter((id): id is number => typeof id === 'number'),
    );
    const [pageB] = await Promise.all([
      ext.context.waitForEvent('page'),
      ext.serviceWorker.evaluate(() =>
        chrome.windows.create({ url: 'about:blank', type: 'normal', focused: true }),
      ),
    ]);
    const tabsAfter = await ext.queryTabs();
    const tabBInfo = tabsAfter.find((t) => typeof t.id === 'number' && !beforeWinBTabs.has(t.id) && t.windowId !== winA)!;
    expect(tabBInfo?.id).toBeTruthy();
    await pageB.goto('https://chatgpt.com/', { waitUntil: 'domcontentloaded' });
    await ext.waitForContentScript(tabBInfo.id!);
    await pageB.locator('#editor').focus();

    // Ensure Window B is truly the last-focused normal window and Window A's active tab is tabA
    await ext.serviceWorker.evaluate(
      async ({ aTab, bWin }) => {
        await chrome.tabs.update(aTab, { active: true });
        await chrome.windows.update(bWin, { focused: true });
      },
      { aTab: tabA, bWin: tabBInfo.windowId },
    );

    const lastFocusedId = await ext.serviceWorker.evaluate(
      async () => (await chrome.windows.getLastFocused({ windowTypes: ['normal'] })).id,
    );
    expect(lastFocusedId).toBe(tabBInfo.windowId);

    // Trigger Insert on panelPage without changing active tab in Window A or focusing Window A
    await panelPage.evaluate(() => {
      (document.querySelector('.pp-card-actions button.primary') as HTMLButtonElement).click();
    });

    await expect(panelPage.locator('.pp-toast')).toHaveText('삽입했어요');
    await expect(pageA.locator('#editor')).toHaveValue('INSERTED_IN_WINDOW_A');
    await expect(pageB.locator('#editor')).toHaveValue('');
  });

  test('7a. chrome:// active tab falls back to copy gracefully with no uncaught errors', async ({ ext }) => {
    await seedPrompts(ext, [{ id: 'p-chrome', title: 'Chrome Page Prompt', body: 'SAFE_FALLBACK_CHROME' }]);

    const chromePage = await ext.context.newPage();
    await chromePage.goto('chrome://version', { waitUntil: 'domcontentloaded' });

    const errors: string[] = [];
    const popup = await openDetachedPopup(ext);
    popup.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    popup.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
    });

    await popup.locator('.pp-card-actions button.primary').click();

    await expect(popup.locator('.pp-toast')).toHaveText('이 페이지엔 삽입할 수 없어 복사했어요');
    expect(await popup.evaluate(() => navigator.clipboard.readText())).toBe('SAFE_FALLBACK_CHROME');
    expect(errors).toEqual([]);
  });

  test('7b. chrome-extension:// options page as active tab falls back to copy gracefully with no uncaught errors', async ({ ext }) => {
    await seedPrompts(ext, [{ id: 'p-ext', title: 'Ext Page Prompt', body: 'SAFE_FALLBACK_EXT' }]);

    await ext.openExtensionPage('src/options/index.html');

    const errors: string[] = [];
    const popup = await openDetachedPopup(ext);
    popup.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    popup.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
    });

    await popup.locator('.pp-card-actions button.primary').click();

    await expect(popup.locator('.pp-toast')).toHaveText('이 페이지엔 삽입할 수 없어 복사했어요');
    expect(await popup.evaluate(() => navigator.clipboard.readText())).toBe('SAFE_FALLBACK_EXT');
    expect(errors).toEqual([]);
  });
});
