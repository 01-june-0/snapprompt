import fs from 'node:fs';
import path from 'node:path';
import { test, expect, SCREENSHOT_DIR } from '../fixtures/extension';

const CASES: Array<{
  lang: 'ko' | 'en' | 'ja' | 'zh';
  navGeneral: string;
  popupSearch: string;
  pickerSearch: string;
}> = [
  {
    lang: 'ko',
    navGeneral: '일반',
    popupSearch: '프롬프트 검색...',
    pickerSearch: '프롬프트 검색하거나 ↑↓로 탐색...',
  },
  {
    lang: 'en',
    navGeneral: 'General',
    popupSearch: 'Search prompts...',
    pickerSearch: 'Search prompts or navigate with ↑↓...',
  },
  {
    lang: 'ja',
    navGeneral: '一般',
    popupSearch: 'プロンプトを検索...',
    pickerSearch: 'プロンプトを検索、↑↓で移動...',
  },
  {
    lang: 'zh',
    navGeneral: '常规',
    popupSearch: '搜索提示词...',
    pickerSearch: '搜索提示词，或用 ↑↓ 浏览...',
  },
];

const THEMES = ['light', 'dark'] as const;

test.describe('9. 4 Languages x Light/Dark Theme & Shadow DOM Propagation', () => {
  test('switches ko/en/ja/zh x light/dark live across Options, Popup, and already-mounted Shadow DOM, saving screenshots', async ({ ext }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

    await ext.writeStorage({
      'snapprompt:prompts': [
        {
          id: 'p-i18n',
          title: 'Sample Prompt',
          body: 'Hello world',
          variables: [],
          folderId: null,
          tags: ['demo'],
          memo: null,
          sourceUrl: null,
          favorite: true,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      'snapprompt:usage': { 'p-i18n': { count: 1, lastUsedAt: null } },
    });

    // Mount content script Shadow DOM upfront (with initial default light theme)
    const { page: chatPage, tabId } = await ext.openMockPage('https://chatgpt.com/');
    await chatPage.locator('#editor').click();
    await expect(chatPage.locator('#snapprompt-root .sp-fab')).toBeVisible();

    const optionsPage = await ext.openExtensionPage('src/options/index.html');
    const popupPage = await ext.openExtensionPage('src/popup/index.html');
    await popupPage.setViewportSize({ width: 420, height: 600 });

    for (const c of CASES) {
      for (const theme of THEMES) {
        // Switch theme & language from Options UI
        const themeIdx = theme === 'light' ? 1 : 2;
        await optionsPage.locator('.op-seg button').nth(themeIdx).click();
        await optionsPage.locator('.op-card select.op-select').first().selectOption(c.lang);

        // Verify Options page
        await expect.soft(optionsPage.locator('html')).toHaveAttribute('data-theme', theme);
        await expect.soft(optionsPage.locator('.op-nav .op-tab').first()).toContainText(c.navGeneral);
        await optionsPage.screenshot({
          path: path.join(SCREENSHOT_DIR, `${c.lang}-${theme}-options.png`),
        });

        // Verify Popup page
        await expect.soft(popupPage.locator('html')).toHaveAttribute('data-theme', theme);
        await expect.soft(popupPage.locator('.pp-search input')).toHaveAttribute('placeholder', c.popupSearch);
        await popupPage.screenshot({
          path: path.join(SCREENSHOT_DIR, `${c.lang}-${theme}-popup.png`),
        });

        // Open Picker inside Shadow DOM on chatPage and verify i18n + theme inside Shadow DOM
        await ext.sendToTab(tabId, { type: 'OPEN_PICKER' });
        const picker = chatPage.locator('#snapprompt-root .sp-picker');
        await expect(picker).toBeVisible();
        await expect.soft(picker.locator('.sp-search input')).toHaveAttribute('placeholder', c.pickerSearch);

        const shadowState = await chatPage.evaluate(() => {
          const host = document.getElementById('snapprompt-root') as HTMLElement | null;
          const pickerEl = host?.shadowRoot?.querySelector('.sp-picker') as HTMLElement | null;
          return {
            hostTheme: host?.dataset.theme ?? null,
            pickerBg: pickerEl ? getComputedStyle(pickerEl).backgroundColor : null,
          };
        });

        const expectedBg = theme === 'dark' ? 'rgb(19, 24, 38)' : 'rgb(255, 255, 255)';
        expect.soft(shadowState.hostTheme, `Shadow host data-theme for ${c.lang}/${theme}`).toBe(theme);
        expect.soft(shadowState.pickerBg, `Shadow .sp-picker bg for ${c.lang}/${theme}`).toBe(expectedBg);

        await chatPage.screenshot({
          path: path.join(SCREENSHOT_DIR, `${c.lang}-${theme}-shadow-picker.png`),
        });

        // Close picker before next combo
        await picker.locator('.sp-search input').press('Escape');
        await expect(picker).toBeHidden();
      }
    }
  });

  test('freshly mounted Shadow DOM resolves dark theme tokens when dark theme is set prior to mount', async ({ ext }) => {
    await ext.writeStorage({
      'snapprompt:settings': {
        floatingButton: true,
        lastBackupAt: null,
        defaultFolderId: null,
        insertionMode: 'auto',
        rememberVariableValues: true,
        theme: 'dark',
        language: 'en',
        onboardingCompletedAt: Date.now(),
        allowedHosts: ['chatgpt.com'],
        popupMode: 'default',
      },
      'snapprompt:prompts': [
        {
          id: 'p-dark',
          title: 'Dark Check',
          body: 'Dark body',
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

    const { page, tabId } = await ext.openMockPage('https://chatgpt.com/');
    await ext.sendToTab(tabId, { type: 'OPEN_PICKER' });
    const picker = page.locator('#snapprompt-root .sp-picker');
    await expect(picker).toBeVisible();

    const state = await page.evaluate(() => {
      const host = document.getElementById('snapprompt-root') as HTMLElement | null;
      const pickerEl = host?.shadowRoot?.querySelector('.sp-picker') as HTMLElement | null;
      return {
        hostTheme: host?.dataset.theme ?? null,
        pickerBg: pickerEl ? getComputedStyle(pickerEl).backgroundColor : null,
      };
    });
    expect(state.hostTheme).toBe('dark');
    expect(state.pickerBg).toBe('rgb(19, 24, 38)');
  });

  test('mounted save modal follows system theme and styles its dark backdrop and duplicate warning', async ({ ext }) => {
    const body = 'Duplicate warning sample';
    await ext.writeStorage({
      'snapprompt:settings': { theme: 'system' },
      'snapprompt:prompts': [{ id: 'p-duplicate', title: 'Duplicate', body, tags: [] }],
    });
    const { page, tabId } = await ext.openMockPage('https://chatgpt.com/');
    await page.emulateMedia({ colorScheme: 'light' });
    await ext.sendToTab(tabId, { type: 'SAVE_SELECTION', text: body, sourceUrl: page.url() });
    const host = page.locator('#snapprompt-root');
    const backdrop = host.locator('.sp-backdrop');
    const warning = host.locator('.sp-warn');
    await expect(warning).toBeVisible();
    await expect(host).toHaveAttribute('data-theme', 'light');
    await expect(backdrop).toHaveCSS('background-color', 'rgba(15, 23, 42, 0.45)');

    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(host).toHaveAttribute('data-theme', 'dark');
    await expect(backdrop).toHaveCSS('background-color', 'rgba(0, 0, 0, 0.6)');
    await expect(warning).toHaveCSS('color', 'rgb(252, 211, 77)');
    await expect(warning.locator('.ico')).toHaveCSS('color', 'rgb(245, 158, 11)');

    await ext.writeStorage({ 'snapprompt:settings': { theme: 'light' } });
    await expect(host).toHaveAttribute('data-theme', 'light');
    await page.emulateMedia({ colorScheme: 'light' });
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(host).toHaveAttribute('data-theme', 'light');
  });
});
