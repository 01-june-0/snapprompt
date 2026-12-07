import { test, expect } from '../fixtures/extension';

test.describe('2. Save & 3. Picker Insertion', () => {
  test('SAVE_SELECTION opens Shadow DOM SaveModal and persists title/folder/tags to storage', async ({ ext }) => {
    const folderId = 'folder-e2e-1';
    await ext.writeStorage({
      'snapprompt:folders': [
        { id: folderId, name: 'E2E Folder', parentId: null, createdAt: Date.now(), order: 0 },
      ],
      'snapprompt:prompts': [],
    });

    const { page, tabId } = await ext.openMockPage('https://chatgpt.com/');
    await ext.sendToTab(tabId, {
      type: 'SAVE_SELECTION',
      text: 'Summarize {{article}} in 3 bullets.',
      sourceUrl: 'https://chatgpt.com/c/test-1',
    });

    // Verify modal is inside #snapprompt-root Shadow DOM
    const modal = page.locator('#snapprompt-root .sp-modal');
    await expect(modal).toBeVisible();
    const inShadow = await page.evaluate(() => {
      const host = document.getElementById('snapprompt-root');
      return !!host?.shadowRoot?.querySelector('.sp-modal');
    });
    expect(inShadow).toBe(true);

    // Fill title, select folder, enter tags (inputs in modal body: 0=title, 1=tags, 2=memo, 3=source)
    const body = modal.locator('.sp-modal-body');
    await body.locator('input.sp-input').nth(0).fill('Article Summarizer');
    await body.locator('select.sp-input').selectOption(folderId);
    await body.locator('input.sp-input').nth(1).fill('summary, #reading');

    await modal.locator('.sp-modal-foot button.sp-btn.primary').click();
    await expect(modal).toBeHidden();
    await expect(page.locator('#snapprompt-root .sp-toast')).toBeVisible();

    const stored = await ext.readStorage('snapprompt:prompts');
    const prompts = stored['snapprompt:prompts'] as Array<{
      title: string;
      body: string;
      folderId: string | null;
      tags: string[];
      sourceUrl: string | null;
      variables: Array<{ name: string }>;
    }>;
    expect(prompts).toHaveLength(1);
    expect(prompts[0].title).toBe('Article Summarizer');
    expect(prompts[0].body).toBe('Summarize {{article}} in 3 bullets.');
    expect(prompts[0].folderId).toBe(folderId);
    expect(prompts[0].tags).toEqual(['summary', 'reading']);
    expect(prompts[0].sourceUrl).toBe('https://chatgpt.com/c/test-1');
    expect(prompts[0].variables.map((v) => v.name)).toEqual(['article']);
  });

  test('OPEN_PICKER search + Enter inserts into <textarea> preserving cursor and firing input event', async ({ ext }) => {
    const insertedBody = 'ALPHA';
    await ext.writeStorage({
      'snapprompt:prompts': [
        {
          id: 'p-other', title: 'Other Prompt', body: 'OTHER', variables: [],
          folderId: null, tags: [], memo: null, sourceUrl: null, favorite: false,
          createdAt: 1, updatedAt: 1, lastUsedAt: null, useCount: 0,
        },
        {
          id: 'p-target', title: 'Insert Alpha', body: insertedBody, variables: [],
          folderId: null, tags: [], memo: null, sourceUrl: null, favorite: false,
          createdAt: 2, updatedAt: 2, lastUsedAt: null, useCount: 0,
        },
      ],
    });

    const { page, tabId } = await ext.openMockPage('https://chatgpt.com/');
    await page.evaluate(() => {
      const ta = document.getElementById('editor') as HTMLTextAreaElement;
      ta.value = 'Hello  world';
      ta.focus();
      ta.setSelectionRange(6, 6);
      (window as unknown as { __inputEvents: unknown[] }).__inputEvents = [];
    });

    await ext.sendToTab(tabId, { type: 'OPEN_PICKER' });
    const picker = page.locator('#snapprompt-root .sp-picker');
    await expect(picker).toBeVisible();

    const searchInput = picker.locator('.sp-search input');
    await searchInput.fill('Alpha');
    await expect(picker.locator('.sp-item')).toHaveCount(1);
    await searchInput.press('Enter');

    await expect(picker).toBeHidden();

    const result = await page.evaluate(() => {
      const ta = document.getElementById('editor') as HTMLTextAreaElement;
      return {
        value: ta.value,
        selectionStart: ta.selectionStart,
        selectionEnd: ta.selectionEnd,
        events: (window as unknown as { __inputEvents: Array<{ type: string; inputType: string }> }).__inputEvents,
      };
    });

    expect(result.value).toBe('Hello ALPHA world');
    expect(result.selectionStart).toBe(6 + insertedBody.length);
    expect(result.selectionEnd).toBe(6 + insertedBody.length);
    expect(result.events.length).toBeGreaterThan(0);
    expect(result.events.some((e) => e.type === 'input')).toBe(true);
  });

  test('OPEN_PICKER search + Enter inserts into contenteditable div preserving cursor and firing input event', async ({ ext }) => {
    const insertedBody = 'BETA';
    await ext.writeStorage({
      'snapprompt:prompts': [
        {
          id: 'p-ce', title: 'Insert Beta', body: insertedBody, variables: [],
          folderId: null, tags: [], memo: null, sourceUrl: null, favorite: false,
          createdAt: 1, updatedAt: 1, lastUsedAt: null, useCount: 0,
        },
      ],
    });

    const { page, tabId } = await ext.openMockPage('https://chatgpt.com/ce');
    await page.evaluate(() => {
      const ed = document.getElementById('editor')!;
      ed.textContent = 'Hello  world';
      ed.focus();
      const range = document.createRange();
      range.setStart(ed.firstChild!, 6);
      range.setEnd(ed.firstChild!, 6);
      const sel = window.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(range);
      (window as unknown as { __inputEvents: unknown[] }).__inputEvents = [];
    });

    await ext.sendToTab(tabId, { type: 'OPEN_PICKER' });
    const picker = page.locator('#snapprompt-root .sp-picker');
    await expect(picker).toBeVisible();

    const searchInput = picker.locator('.sp-search input');
    await searchInput.fill('Beta');
    await expect(picker.locator('.sp-item')).toHaveCount(1);
    await searchInput.press('Enter');

    await expect(picker).toBeHidden();

    const result = await page.evaluate(() => {
      const ed = document.getElementById('editor')!;
      const sel = window.getSelection();
      return {
        text: ed.textContent,
        anchorOffset: sel?.anchorOffset ?? -1,
        events: (window as unknown as { __inputEvents: Array<{ type: string; inputType: string }> }).__inputEvents,
      };
    });

    expect(result.events.length).toBeGreaterThan(0);
    expect(result.events.some((e) => e.type === 'input')).toBe(true);
    expect(result.text).toBe('Hello BETA world');
    expect(result.anchorOffset).toBe(6 + insertedBody.length);
  });

  test('OPEN_PICKER search + Enter inserts into ProseMirror-like editor via execCommand preserving cursor and firing input event', async ({ ext }) => {
    const insertedBody = 'GAMMA';
    await ext.writeStorage({
      'snapprompt:prompts': [
        {
          id: 'p-pm', title: 'Insert Gamma', body: insertedBody, variables: [],
          folderId: null, tags: [], memo: null, sourceUrl: null, favorite: false,
          createdAt: 1, updatedAt: 1, lastUsedAt: null, useCount: 0,
        },
      ],
    });

    const { page, tabId } = await ext.openMockPage('https://claude.ai/pm');
    await page.evaluate(() => {
      const ed = document.getElementById('editor')!;
      const p = ed.querySelector('p')!;
      p.textContent = 'Hello  world';
      ed.focus();
      const range = document.createRange();
      range.setStart(p.firstChild!, 6);
      range.setEnd(p.firstChild!, 6);
      const sel = window.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(range);
      (window as unknown as { __inputEvents: unknown[]; __beforeInputEvents: unknown[] }).__inputEvents = [];
      (window as unknown as { __beforeInputEvents: unknown[] }).__beforeInputEvents = [];
    });

    await ext.sendToTab(tabId, { type: 'OPEN_PICKER' });
    const picker = page.locator('#snapprompt-root .sp-picker');
    await expect(picker).toBeVisible();

    const searchInput = picker.locator('.sp-search input');
    await searchInput.fill('Gamma');
    await expect(picker.locator('.sp-item')).toHaveCount(1);
    await searchInput.press('Enter');

    await expect(picker).toBeHidden();

    const result = await page.evaluate(() => {
      const ed = document.getElementById('editor')!;
      const p = ed.querySelector('p')!;
      const sel = window.getSelection();
      return {
        text: p.textContent,
        anchorOffset: sel?.anchorOffset ?? -1,
        beforeInputs: (window as unknown as { __beforeInputEvents: Array<{ inputType: string }> }).__beforeInputEvents,
        inputs: (window as unknown as { __inputEvents: Array<{ type: string; inputType: string }> }).__inputEvents,
      };
    });

    expect(result.inputs.some((e) => e.type === 'input' && e.inputType === 'insertText')).toBe(true);
    expect(result.text).toBe('Hello GAMMA world');
    expect(result.anchorOffset).toBe(6 + insertedBody.length);
  });

  test.skip('chrome.commands keyboard shortcuts (open-picker / save-selection)', async () => {
    // Skipped: Playwright cannot invoke browser-level MV3 chrome.commands shortcuts; bypassed via SW messages.
  });

  test.skip('chrome.contextMenus right-click menu items (Save / Open Picker)', async () => {
    // Skipped: Playwright cannot interact with native Chromium context menu items; bypassed via SW messages.
  });

  test.skip('non-LLM site on-demand activeTab + chrome.scripting.executeScript injection', async () => {
    // Skipped: Requires real browser user gesture (shortcut or context menu click) to grant activeTab permission.
  });
});
