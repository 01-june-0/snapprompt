import { test, expect } from '../fixtures/extension';
import type { Prompt } from '../../src/shared/types';

test.describe('4. Variable Modal & 5. Image/Video Prompt Assembly', () => {
  test('renders text/select/date/number/color/code/boolean, resolves {{#if}}, and inserts assembled text', async ({ ext }) => {
    const body = [
      'Name={{user|Guest}}',
      'Tone={{tone:select(formal,casual)|formal}}',
      'Date={{due:date}}',
      'Count={{cnt:number|1}}',
      'Color={{hex:color}}',
      'Code={{code:code(ts)}}',
      'Flag={{#if flag}}ENABLED{{/if}}',
    ].join('\n');

    await ext.writeStorage({
      'snapprompt:prompts': [
        {
          id: 'p-vars',
          title: 'All Var Types',
          body,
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
    await page.locator('#editor').focus();
    await ext.sendToTab(tabId, { type: 'INSERT_PROMPT', promptId: 'p-vars' });

    const modal = page.locator('#snapprompt-root .sp-modal');
    await expect(modal).toBeVisible();

    const fieldFor = (name: string) =>
      modal.locator('.sp-modal-body .sp-field').filter({ has: page.locator('.sp-name-tag', { hasText: `{{${name}}}` }) });

    await fieldFor('user').locator('input.sp-input').fill('Minjun');
    await fieldFor('tone').locator('select.sp-input').selectOption('casual');
    await fieldFor('due').locator('input[type="date"]').fill('2026-12-25');
    await fieldFor('cnt').locator('input[type="number"]').fill('42');
    await fieldFor('hex').locator('.sp-color input.sp-input').fill('#10B981');
    await fieldFor('code').locator('textarea.sp-textarea').fill('const x = 1;');
    // Toggle boolean via label because input[type="checkbox"] has display: none
    await fieldFor('flag').locator('label.sp-toggle').click();

    await expect(modal.locator('.sp-preview')).toContainText('ENABLED');

    await modal.locator('.sp-modal-foot button.sp-btn.primary').click();
    await expect(modal).toBeHidden();

    const editorVal = await page.locator('#editor').inputValue();
    expect(editorVal).toBe(
      [
        'Name=Minjun',
        'Tone=casual',
        'Date=2026-12-25',
        'Count=42',
        'Color=#10B981',
        'Code=```ts\nconst x = 1;\n```',
        'Flag=ENABLED',
      ].join('\n'),
    );
  });

  test('omits {{#if}} block when boolean is off and applies recent fill chip', async ({ ext }) => {
    const promptId = 'p-recent';
    await ext.writeStorage({
      'snapprompt:settings': {
        floatingButton: true,
        lastBackupAt: null,
        defaultFolderId: null,
        insertionMode: 'auto',
        rememberVariableValues: false,
        theme: 'system',
        language: 'ko',
        onboardingCompletedAt: Date.now(),
        allowedHosts: ['chatgpt.com'],
        popupMode: 'default',
      },
      'snapprompt:prompts': [
        {
          id: promptId,
          title: 'Recent Fill Test',
          body: 'Topic={{topic|default}}{{#if extra}} +EXTRA{{/if}}',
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
      'snapprompt:usage': { [promptId]: { count: 1, lastUsedAt: null } },
      'snapprompt:insertions': [
        {
          id: 'ins-1',
          promptId,
          at: Date.now() - 1000,
          title: 'Recent Fill Test',
          text: 'Topic=Quantum',
          values: { topic: 'Quantum', extra: '' },
          host: 'chatgpt.com',
        },
      ],
    });

    const { page, tabId } = await ext.openMockPage('https://chatgpt.com/');
    await page.locator('#editor').focus();
    await ext.sendToTab(tabId, { type: 'INSERT_PROMPT', promptId });

    const modal = page.locator('#snapprompt-root .sp-modal');
    await expect(modal).toBeVisible();

    const chip = modal.locator('.sp-recent .sp-recent-chip').first();
    await expect(chip).toBeVisible();
    await expect(chip).toContainText('Quantum');
    await chip.click();

    await expect(modal.locator('.sp-preview')).toContainText('Topic=Quantum');
    await expect(modal.locator('.sp-preview')).not.toContainText('+EXTRA');

    await modal.locator('.sp-modal-foot button.sp-btn.primary').click();
    await expect(modal).toBeHidden();
    expect(await page.locator('#editor').inputValue()).toBe('Topic=Quantum');
  });

  test('saving modal values preserves concurrent prompt edits and does not resurrect a deleted prompt', async ({ ext }) => {
    const key = 'snapprompt:prompts';
    const original: Prompt = {
      id: 'p-modal-race', title: 'Modal Race', body: 'Original {{name}}', variables: [],
      folderId: null, tags: [], memo: null, sourceUrl: null, favorite: false,
      createdAt: 1, updatedAt: 1, lastUsedAt: null, useCount: 0,
    };
    await ext.writeStorage({ [key]: [original], 'snapprompt:settings': { rememberVariableValues: true, language: 'en' } });

    const { page, tabId } = await ext.openMockPage('https://chatgpt.com/ce');
    const editor = page.locator('#editor');
    const modal = page.locator('#snapprompt-root .sp-modal');
    const nameField = modal.locator('.sp-field').filter({ hasText: '{{name}}' }).locator('input');
    const insert = modal.locator('.sp-modal-foot button.sp-btn.primary');

    await editor.evaluate((el) => {
      el.textContent = 'A  B';
      el.focus();
      window.getSelection()!.collapse(el.firstChild!, 2);
    });
    await ext.sendToTab(tabId, { type: 'INSERT_PROMPT', promptId: original.id });
    await expect(modal).toBeVisible();
    await nameField.fill('Ada');

    const updatedBody = 'Edited {{name|Current default}} {{new}}';
    const versions = [{ title: original.title, body: original.body, at: 1 }];
    const concurrentPreset = { name: 'From another tab', values: { name: 'Grace' } };
    await ext.writeStorage({
      [key]: [{ ...original, body: updatedBody, versions, updatedAt: 2, presets: [concurrentPreset] }],
    });
    await modal.locator('.sp-presetbar .sp-btn.ghost').click();
    await modal.getByPlaceholder('Preset name').fill('From this modal');
    await modal.locator('.sp-presetbar .sp-btn.primary').click();
    await expect(modal.getByPlaceholder('Preset name')).toBeHidden();
    await insert.click();
    await expect(modal).toBeHidden();
    await expect(editor).toHaveText('A Original Ada B');

    const [saved] = (await ext.readStorage<Record<string, Prompt[]>>(key))[key];
    expect(saved).toMatchObject({
      body: updatedBody, versions, updatedAt: 2,
      variables: [
        { name: 'name', defaultValue: 'Current default', lastValue: 'Ada' },
        { name: 'new', lastValue: null },
      ],
      presets: [concurrentPreset, { name: 'From this modal', values: { name: 'Ada' } }],
    });

    await editor.focus();
    await ext.sendToTab(tabId, { type: 'INSERT_PROMPT', promptId: original.id });
    await expect(nameField).toHaveValue('Ada');
    await nameField.fill('Lin');
    await ext.writeStorage({ [key]: [] });
    await modal.locator('.sp-presetbar .sp-btn.ghost').click();
    await modal.getByPlaceholder('Preset name').fill('Deleted prompt preset');
    await modal.locator('.sp-presetbar .sp-btn.primary').click();
    const toast = page.locator('#snapprompt-root .sp-toast');
    await expect(toast).toHaveText('This prompt has already been deleted.');
    await expect(modal.locator('.sp-presetbar option[value="Deleted prompt preset"]')).toHaveCount(0);
    await expect(modal.getByPlaceholder('Preset name')).toBeVisible();
    await insert.click();
    await expect(modal).toBeHidden();
    await expect(toast).toHaveText('This prompt has already been deleted.');
    expect((await ext.readStorage<Record<string, Prompt[]>>(key))[key]).toEqual([]);
  });

  test('saves and remembers a 300,000-character textarea value', async ({ ext }) => {
    const key = 'snapprompt:prompts';
    const doc = 'a'.repeat(300_000);
    await ext.writeStorage({ 'snapprompt:settings': { rememberVariableValues: true, language: 'en' } });
    const popup = await ext.openExtensionPage('src/popup/index.html');
    const response = await popup.evaluate(async (body) => chrome.runtime.sendMessage({
      type: 'SAVE_PROMPT',
      prompt: { title: 'Long document', body, folderId: null, tags: [], memo: null, sourceUrl: null },
    }), `${doc}\n{{doc:textarea}}`);
    expect(response).toEqual({ ok: true });
    const [prompt] = (await ext.readStorage<Record<string, Prompt[]>>(key))[key];
    expect(prompt.body).toBe(`${doc}\n{{doc:textarea}}`);

    const { page, tabId } = await ext.openMockPage('https://chatgpt.com/');
    const editor = page.locator('#editor');
    await editor.focus();
    expect(await ext.sendToTab(tabId, { type: 'INSERT_PROMPT', promptId: prompt.id }))
      .toEqual({ ok: true, data: 'modal-opened' });
    const modal = page.locator('#snapprompt-root .sp-modal');
    await modal.locator('textarea').fill(doc);
    await modal.locator('.sp-presetbar .sp-btn.ghost').click();
    await modal.getByPlaceholder('Preset name').fill('Long preset');
    await modal.locator('.sp-presetbar .sp-btn.primary').click();
    await expect(modal.locator('.sp-presetbar select')).toBeVisible();
    await modal.locator('.sp-modal-foot button.sp-btn.primary').click();
    await expect(modal).toBeHidden();
    expect(await editor.inputValue()).toBe(`${doc}\n${doc}`);
    const [saved] = (await ext.readStorage<Record<string, Prompt[]>>(key))[key];
    expect(saved.presets).toEqual([{ name: 'Long preset', values: { doc } }]);
    expect(saved.variables[0].lastValue).toBe(doc);
  });

  test('image prompt assembles [ref] [body] [--params] [neg] with mj negativeStyle and param toggling', async ({ ext }) => {
    await ext.writeStorage({
      'snapprompt:prompts': [
        {
          id: 'p-img',
          title: 'Cyberpunk MJ',
          kind: 'image',
          body: 'A futuristic city in {{style}}',
          variables: [],
          references: [{ id: 'r1', url: 'https://example.com/ref.png' }],
          params: [
            { id: 'pm1', label: 'Aspect ratio', token: '--ar {}', control: 'select', value: '16:9', options: ['1:1', '16:9'], enabled: true },
            { id: 'pm2', label: 'Raw style', token: '--style raw', control: 'toggle', value: '', enabled: true },
            { id: 'pm3', label: 'Tile', token: '--tile', control: 'toggle', value: '', enabled: false },
          ],
          negativePrompt: 'blurry, text',
          negativeStyle: 'mj',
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
    await page.locator('#editor').focus();
    await ext.sendToTab(tabId, { type: 'INSERT_PROMPT', promptId: 'p-img' });

    const modal = page.locator('#snapprompt-root .sp-modal');
    await expect(modal).toBeVisible();

    await modal.locator('.sp-modal-body .sp-field').first().locator('input.sp-input').fill('neon');
    // Toggle Tile ON (3rd param row)
    await modal.locator('.sp-param-row').nth(2).locator('label.sp-toggle').click();

    await modal.locator('.sp-modal-foot button.sp-btn.primary').click();
    await expect(modal).toBeHidden();

    const value = await page.locator('#editor').inputValue();
    expect(value).toBe('https://example.com/ref.png A futuristic city in neon --ar 16:9 --style raw --tile --no blurry, text');
  });

  test('video prompt without variables opens modal and assembles [ref] [body] [--params] with label negativeStyle', async ({ ext }) => {
    await ext.writeStorage({
      'snapprompt:prompts': [
        {
          id: 'p-vid',
          title: 'Ocean Pika',
          kind: 'video',
          body: 'Ocean waves at sunset',
          variables: [],
          references: [{ id: 'r1', url: 'https://example.com/vid.png' }],
          params: [
            { id: 'pv1', label: 'Aspect ratio', token: '-ar {}', control: 'select', value: '16:9', options: ['16:9', '9:16'], enabled: true },
            { id: 'pv2', label: 'FPS', token: '-fps {}', control: 'number', value: '24', enabled: false },
          ],
          negativePrompt: 'lowres, jitter',
          negativeStyle: 'label',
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
    await page.locator('#editor').focus();
    await ext.sendToTab(tabId, { type: 'INSERT_PROMPT', promptId: 'p-vid' });

    const modal = page.locator('#snapprompt-root .sp-modal');
    await expect(modal).toBeVisible();

    await modal.locator('.sp-modal-foot button.sp-btn.primary').click();
    await expect(modal).toBeHidden();

    const value = await page.locator('#editor').inputValue();
    expect(value).toBe('https://example.com/vid.png Ocean waves at sunset -ar 16:9\nNegative prompt: lowres, jitter');
  });
});
