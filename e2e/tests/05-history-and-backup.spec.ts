import fs from 'node:fs';
import { test, expect } from '../fixtures/extension';

test.describe('7. History & 8. Backup', () => {
  test('edit history caps versions at 15, supports A/B compare and restore, and caps insertions at 200', async ({ ext }) => {
    const now = Date.now();
    const initialVersions = Array.from({ length: 14 }, (_, i) => ({
      at: now - (i + 1) * 60_000,
      title: `Title v${14 - i}`,
      body: `Body v${14 - i}`,
      kind: 'general',
    }));

    await ext.writeStorage({
      'snapprompt:prompts': [
        {
          id: 'p-hist',
          title: 'Title v15',
          body: 'Body v15',
          variables: [],
          folderId: null,
          tags: [],
          memo: null,
          sourceUrl: null,
          favorite: false,
          versions: initialVersions,
          createdAt: now - 1_000_000,
          updatedAt: now - 10_000,
        },
      ],
    });

    const optionsPage = await ext.openExtensionPage('src/options/index.html');
    // Go to Prompts tab (index 3)
    await optionsPage.locator('.op-nav .op-tab').nth(3).click();
    await optionsPage.locator('.op-list .op-row button').first().click();

    // Edit #1: v15 -> v16 (versions becomes 15)
    const titleInput = optionsPage.locator('.op-card input.op-input').first();
    const bodyTextarea = optionsPage.locator('.op-card textarea').first();
    await titleInput.fill('Title v16');
    await bodyTextarea.fill('Body v16');
    await optionsPage.locator('.op-card button.op-btn.primary').click();
    await expect(optionsPage.locator('.op-list .op-row').first()).toContainText('Title v16');

    // Re-open editor and Edit #2: v16 -> v17 (versions capped at 15)
    await optionsPage.locator('.op-list .op-row button').first().click();
    await titleInput.fill('Title v17');
    await bodyTextarea.fill('Body v17');
    await optionsPage.locator('.op-card button.op-btn.primary').click();
    await expect(optionsPage.locator('.op-list .op-row').first()).toContainText('Title v17');

    const afterEdits = await ext.readStorage('snapprompt:prompts');
    const editedPrompt = (afterEdits['snapprompt:prompts'] as Array<{ versions?: Array<{ body: string }> }>)[0];
    expect(editedPrompt.versions).toHaveLength(15);
    expect(editedPrompt.versions![0].body).toBe('Body v16');

    // Re-open editor to test A/B compare & restore
    await optionsPage.locator('.op-list .op-row button').first().click();
    const dh = optionsPage.locator('.dh');
    await expect(dh).toBeVisible();
    await expect(dh.locator('.dh-row')).toHaveCount(16); // current + 15 versions

    // Select 2 entries for A/B compare (current + first past version)
    await dh.locator('.dh-row').nth(0).locator('input[type="checkbox"]').check();
    await dh.locator('.dh-row').nth(1).locator('input[type="checkbox"]').check();
    await expect(dh.locator('.dh-compare .dh-col')).toHaveCount(2);
    await expect(dh.locator('.dh-compare .dh-col').nth(0)).toContainText('Body v17');
    await expect(dh.locator('.dh-compare .dh-col').nth(1)).toContainText('Body v16');

    // Restore an older version (e.g. index 2 -> Body v15)
    await dh.locator('.dh-row').nth(2).locator('button.dh-restore').click();
    await expect(titleInput).toHaveValue('Title v15');
    await expect(bodyTextarea).toHaveValue('Body v15');
    await optionsPage.locator('.op-card button.op-btn.primary').click();
    await expect(optionsPage.locator('.op-list .op-row').first()).toContainText('Title v15');

    // Insertion log cap 200
    const seedInsertions = Array.from({ length: 200 }, (_, i) => ({
      id: `ins-${i}`,
      promptId: 'p-hist',
      at: now - i * 1000,
      title: 'Title v15',
      text: `Log entry ${i}`,
      values: {},
      host: 'chatgpt.com',
    }));
    await ext.writeStorage({ 'snapprompt:insertions': seedInsertions });

    const { page: chatPage, tabId } = await ext.openMockPage('https://chatgpt.com/');
    await chatPage.locator('#editor').focus();
    await ext.sendToTab(tabId, { type: 'INSERT_PROMPT', promptId: 'p-hist' });

    await expect
      .poll(async () => {
        const st = await ext.readStorage('snapprompt:insertions');
        const list = st['snapprompt:insertions'] as Array<{ text: string }>;
        return { len: list?.length ?? 0, first: list?.[0]?.text };
      })
      .toEqual({ len: 200, first: 'Body v15' });

    // Verify History tab renders entries
    await optionsPage.locator('.op-nav .op-tab').nth(2).click();
    await expect(optionsPage.locator('.op-list .op-row').first()).toContainText('Body v15');
  });

  test('backup export download, 3 import strategies (skip/overwrite/duplicate), and snapshot restore', async ({ ext }) => {
    // Let the auto-opened onboarding tab run its initial maybeSnapshot() before we seed data.
    await ext.waitForOnboardingPage();
    await expect
      .poll(async () => {
        const st = await ext.readStorage('snapprompt:snapshots');
        return ((st['snapprompt:snapshots'] as unknown[]) ?? []).length;
      })
      .toBeGreaterThan(0);

    const now = Date.now();
    await ext.writeStorage({
      'snapprompt:snapshots': [],
      'snapprompt:folders': [
        { id: 'f-1', name: 'Work', parentId: null, createdAt: now, order: 0 },
      ],
      'snapprompt:prompts': [
        {
          id: 'p-1',
          title: 'Original One',
          body: 'Body One',
          variables: [],
          folderId: 'f-1',
          tags: ['t1'],
          memo: null,
          sourceUrl: null,
          favorite: false,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'p-2',
          title: 'Original Two',
          body: 'Body Two',
          variables: [],
          folderId: null,
          tags: [],
          memo: null,
          sourceUrl: null,
          favorite: false,
          createdAt: now,
          updatedAt: now,
        },
      ],
    });

    const optionsPage = await ext.openExtensionPage('src/options/index.html');
    optionsPage.on('dialog', (d) => d.accept());

    // Wait for initial maybeSnapshot() to record a snapshot
    await expect
      .poll(async () => {
        const st = await ext.readStorage('snapprompt:snapshots');
        return ((st['snapprompt:snapshots'] as unknown[]) ?? []).length;
      })
      .toBeGreaterThan(0);

    // Go to Backup tab (index 6)
    await optionsPage.locator('.op-nav .op-tab').nth(6).click();

    // 1. Export download
    const [download] = await Promise.all([
      optionsPage.waitForEvent('download'),
      optionsPage.locator('button.op-btn.secondary.sm').first().click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^snapprompt-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const dlPath = await download.path();
    expect(dlPath).toBeTruthy();
    const exported = JSON.parse(fs.readFileSync(dlPath!, 'utf-8')) as {
      app: string;
      version: number;
      prompts: Array<{ id: string; title: string }>;
    };
    expect(exported.app).toBe('snapprompt');
    expect(exported.version).toBe(1);
    expect(exported.prompts).toHaveLength(2);

    // Mutate storage so p-1 has a conflict and p-2 is missing (so import adds p-2 + conflicts on p-1)
    await ext.writeStorage({
      'snapprompt:prompts': [
        {
          id: 'p-1',
          title: 'Local Modified One',
          body: 'Local Body',
          variables: [],
          folderId: 'f-1',
          tags: [],
          memo: null,
          sourceUrl: null,
          favorite: false,
          createdAt: now,
          updatedAt: now + 1000,
        },
      ],
    });

    const fileInput = optionsPage.locator('input[type="file"][accept="application/json"]');

    // 2a. Import strategy: skip
    await fileInput.setInputFiles(dlPath!);
    const conflictBanner = optionsPage.locator('.op-banner.warn');
    await expect(conflictBanner).toBeVisible();
    await conflictBanner.locator('button').nth(0).click(); // skip
    await expect(conflictBanner).toBeHidden();

    let prompts = (await ext.readStorage('snapprompt:prompts'))['snapprompt:prompts'] as Array<{ id: string; title: string }>;
    expect(prompts).toHaveLength(2);
    expect(prompts.find((p) => p.id === 'p-1')?.title).toBe('Local Modified One');
    expect(prompts.find((p) => p.id === 'p-2')?.title).toBe('Original Two');

    // 2b. Import strategy: overwrite
    await fileInput.setInputFiles(dlPath!);
    await expect(conflictBanner).toBeVisible();
    await conflictBanner.locator('button').nth(1).click(); // overwrite
    await expect(conflictBanner).toBeHidden();

    prompts = (await ext.readStorage('snapprompt:prompts'))['snapprompt:prompts'] as Array<{ id: string; title: string }>;
    expect(prompts).toHaveLength(2);
    expect(prompts.find((p) => p.id === 'p-1')?.title).toBe('Original One');

    // 2c. Import strategy: duplicate
    await fileInput.setInputFiles(dlPath!);
    await expect(conflictBanner).toBeVisible();
    await conflictBanner.locator('button').nth(2).click(); // duplicate
    await expect(conflictBanner).toBeHidden();

    prompts = (await ext.readStorage('snapprompt:prompts'))['snapprompt:prompts'] as Array<{ id: string; title: string }>;
    expect(prompts).toHaveLength(4); // 2 existing + 2 duplicated with new UUIDs

    // 3. Clear data (Data tab index 8) then restore snapshot in Backup tab
    await optionsPage.locator('.op-nav .op-tab').nth(8).click();
    await optionsPage.locator('.op-danger-zone button.op-btn.danger').click();
    await expect
      .poll(async () => ((await ext.readStorage('snapprompt:prompts'))['snapprompt:prompts'] as unknown[]).length)
      .toBe(0);

    await optionsPage.locator('.op-nav .op-tab').nth(6).click();
    const restoreBtn = optionsPage.locator('.op-card').nth(1).locator('button').first();
    await expect(restoreBtn).toBeVisible();
    await restoreBtn.click();

    await expect
      .poll(async () => ((await ext.readStorage('snapprompt:prompts'))['snapprompt:prompts'] as unknown[]).length)
      .toBe(2);
  });
});
