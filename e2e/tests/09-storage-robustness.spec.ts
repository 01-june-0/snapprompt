import { test, expect, type ExtensionHelpers } from '../fixtures/extension';

const QUOTA_BYTES = 10 * 1024 * 1024; // 10MB MV3 chrome.storage.local quota (no unlimitedStorage)

async function fillStorageLeavingFree(ext: ExtensionHelpers, targetFreeBytes: number) {
  await ext.serviceWorker.evaluate(async (freeBytes) => {
    const quota = chrome.storage.local.QUOTA_BYTES ?? 10 * 1024 * 1024;
    await chrome.storage.local.remove('__e2e_filler__');
    const used = await chrome.storage.local.getBytesInUse(null);
    // Account for key name + JSON quotes overhead (~20 bytes)
    const fillerLen = Math.max(0, quota - used - freeBytes - 20);
    if (fillerLen > 0) {
      await chrome.storage.local.set({ __e2e_filler__: 'x'.repeat(fillerLen) });
    }
  }, targetFreeBytes);
}

test.describe('A3: Storage Robustness (Quota, Concurrency Race, Migration)', () => {
  test('1a. Quota: popup & options show storageFull toast without uncaught errors when storage is near 10MB quota', async ({ ext }) => {
    const now = Date.now();
    await ext.writeStorage({
      'snapprompt:settings': {
        floatingButton: true,
        lastBackupAt: null,
        defaultFolderId: null,
        insertionMode: 'auto',
        rememberVariableValues: true,
        theme: 'light',
        language: 'ko',
        onboardingCompletedAt: now,
        allowedHosts: ['chatgpt.com'],
        popupMode: 'default',
      },
      // Keep a fresh snapshot so maybeSnapshot() on open doesn't write during this check.
      'snapprompt:snapshots': [{ createdAt: now, prompts: [], folders: [] }],
      'snapprompt:prompts': [
        {
          id: 'p-quota',
          title: 'Quota Prompt',
          body: 'Original short body',
          variables: [],
          folderId: null,
          tags: [],
          memo: null,
          sourceUrl: null,
          favorite: false,
          createdAt: now,
          updatedAt: now,
          lastUsedAt: null,
          useCount: 0,
        },
      ],
    });

    // Fill storage to ~9.9MB+ leaving only ~2KB free so a ~5KB prompt edit hits the 10MB quota.
    await fillStorageLeavingFree(ext, 2048);
    const bytesBefore = await ext.serviceWorker.evaluate(() => chrome.storage.local.getBytesInUse(null));
    expect(bytesBefore).toBeGreaterThan(9.9 * 1024 * 1024);
    expect(bytesBefore).toBeLessThan(QUOTA_BYTES);

    // 1) Popup edit save under quota
    const popupErrors: string[] = [];
    const popup = await ext.openExtensionPage('src/popup/index.html');
    popup.on('pageerror', (e) => popupErrors.push(e.message));

    await popup.locator('.pp-card').first().click();
    await popup.locator('.pp-textarea').fill('P'.repeat(5000));
    await popup.locator('.pp-detail-foot button.primary').click();

    await expect(popup.locator('.pp-toast')).toHaveText('저장 공간이 가득 찼어요.');
    expect(popupErrors).toEqual([]);

    // 2) Options edit save under quota
    const optErrors: string[] = [];
    const options = await ext.openExtensionPage('src/options/index.html');
    options.on('pageerror', (e) => optErrors.push(e.message));

    await options.locator('.op-nav .op-tab').nth(3).click(); // Prompts tab
    await options.locator('.op-list .op-row button').first().click();
    await options.locator('.op-card textarea').first().fill('O'.repeat(5000));
    await options.locator('.op-card button.op-btn.primary').click();

    await expect(options.locator('.op-toast')).toHaveText('저장 공간이 가득 찼어요.');
    expect(optErrors).toEqual([]);

    // Original prompt data remains intact
    const stored = await ext.readStorage('snapprompt:prompts');
    const prompts = stored['snapprompt:prompts'] as Array<{ body: string }>;
    expect(prompts[0].body).toBe('Original short body');
  });

  test('1b. Quota: maybeSnapshot() drops oldest snapshot under near-full storage without failing user saves', async ({ ext }) => {
    // Let the auto-opened onboarding tab finish its initial maybeSnapshot() before we seed test snapshots.
    await ext.waitForOnboardingPage();
    await expect
      .poll(async () => ((await ext.readStorage('snapprompt:snapshots'))['snapprompt:snapshots'] as unknown[] | undefined)?.length ?? 0)
      .toBeGreaterThan(0);

    const now = Date.now();
    const bigBody = 'S'.repeat(30_000);
    const makePrompt = (id: string) => ({
      id,
      title: `Prompt ${id}`,
      body: bigBody,
      variables: [],
      folderId: null,
      tags: [],
      memo: null,
      sourceUrl: null,
      favorite: false,
      createdAt: now - 10_000,
      updatedAt: now - 10_000,
      lastUsedAt: null,
      useCount: 0,
    });

    const snapNewerTs = now - 2 * 86_400_000;
    const snapOldestTs = now - 3 * 86_400_000;

    await ext.writeStorage({
      'snapprompt:settings': {
        floatingButton: true,
        lastBackupAt: null,
        defaultFolderId: null,
        insertionMode: 'auto',
        rememberVariableValues: true,
        theme: 'light',
        language: 'ko',
        onboardingCompletedAt: now,
        allowedHosts: ['chatgpt.com'],
        popupMode: 'default',
      },
      'snapprompt:prompts': [makePrompt('p-snap-1')],
      'snapprompt:snapshots': [
        { createdAt: snapNewerTs, prompts: [makePrompt('p-snap-1')], folders: [] },
        { createdAt: snapOldestTs, prompts: [makePrompt('p-snap-1')], folders: [] },
      ],
    });

    // Leave ~15KB free: adding a 3rd ~30KB snapshot exceeds quota, but dropping snapOldestTs (~30KB) fits.
    await fillStorageLeavingFree(ext, 15_000);

    const optErrors: string[] = [];
    const options = await ext.openExtensionPage('src/options/index.html');
    options.on('pageerror', (e) => optErrors.push(e.message));

    await expect
      .poll(async () => {
        const st = await ext.readStorage('snapprompt:snapshots');
        const snaps = (st['snapprompt:snapshots'] as Array<{ createdAt: number }>) ?? [];
        return snaps[0]?.createdAt ?? 0;
      })
      .toBeGreaterThan(snapNewerTs);

    const snapsAfter = (await ext.readStorage('snapprompt:snapshots'))['snapprompt:snapshots'] as Array<{
      createdAt: number;
    }>;
    expect(snapsAfter).toHaveLength(2);
    expect(snapsAfter[0].createdAt).toBeGreaterThan(snapNewerTs);
    expect(snapsAfter[1].createdAt).toBe(snapNewerTs);
    expect(snapsAfter.some((s) => s.createdAt === snapOldestTs)).toBe(false);
    expect(optErrors).toEqual([]);

    // Subsequent user edit (small metadata change that doesn't duplicate the 30KB body into versions) still succeeds
    await options.locator('.op-nav .op-tab').nth(3).click();
    await options.locator('.op-list .op-row button').first().click();
    await options.locator('.op-card input.op-input').nth(2).fill('Updated Memo');
    await options.locator('.op-card button.op-btn.primary').click();
    await expect(options.locator('.op-toast')).toHaveText('저장했어요');
  });

  test('2a. Race: 20 concurrent rounds of Options edit + SW PROMPT_USED + Popup fav toggle have 0 loss across extension contexts', async ({ ext }) => {
    const now = Date.now();
    await ext.writeStorage({
      'snapprompt:settings': {
        floatingButton: true,
        lastBackupAt: null,
        defaultFolderId: null,
        insertionMode: 'auto',
        rememberVariableValues: true,
        theme: 'light',
        language: 'ko',
        onboardingCompletedAt: now,
        allowedHosts: ['chatgpt.com'],
        popupMode: 'default',
      },
      'snapprompt:snapshots': [{ createdAt: now, prompts: [], folders: [] }],
      'snapprompt:usage': {},
      'snapprompt:prompts': [
        {
          id: 'p-race',
          title: 'Race Prompt',
          body: 'initial',
          variables: [],
          folderId: null,
          tags: [],
          memo: null,
          sourceUrl: null,
          favorite: false,
          createdAt: now,
          updatedAt: now,
          lastUsedAt: null,
          useCount: 0,
        },
        {
          id: 'p-fav',
          title: 'Fav Target',
          body: 'fav body',
          variables: [],
          folderId: null,
          tags: [],
          memo: null,
          sourceUrl: null,
          favorite: false,
          createdAt: now - 10,
          updatedAt: now - 10,
          lastUsedAt: null,
          useCount: 0,
        },
      ],
    });

    const options = await ext.openExtensionPage('src/options/index.html');
    await options.locator('.op-nav .op-tab').nth(3).click(); // Prompts tab

    const popup = await ext.openExtensionPage('src/popup/index.html');
    await expect(popup.locator('.pp-card')).toHaveCount(2);

    const ROUNDS = 20;
    let lostEdits = 0;
    let lostFavs = 0;

    for (let r = 1; r <= ROUNDS; r++) {
      // Open editor for Race Prompt in Options and type round r body
      await options.locator('.op-list .op-row', { hasText: 'Race Prompt' }).locator('button').click();
      await options.locator('.op-card textarea').first().fill(`edit-round-${r}`);

      // Locate Fav Target card's fav button in Popup
      const favCard = popup.locator('.pp-card', { hasText: 'Fav Target' });
      const expectedFav = r % 2 === 1;

      // Fire all 3 cross-context writes concurrently
      const [_, usedRes] = await Promise.all([
        options.locator('.op-card button.op-btn.primary').click(),
        ext.serviceWorker.evaluate(async (round) => {
          // Invoke the SW message path directly / via runtime message handler
          return new Promise<unknown>((resolve) => {
            chrome.runtime.sendMessage(
              { type: 'PROMPT_USED', promptId: 'p-race', text: `used-${round}`, values: {} },
              resolve,
            );
          }).catch(() => undefined);
        }, r).then(async () => {
          // Also send via popupPage runtime.sendMessage since SW sendMessage doesn't loop back to self
          return popup.evaluate(
            (round) => chrome.runtime.sendMessage({ type: 'PROMPT_USED', promptId: 'p-race', text: `used-${round}`, values: {} }),
            r,
          );
        }),
        favCard.locator('.pp-fav').click(),
      ]);
      void usedRes;

      // Wait for Options editor to close and Popup's storage subscription to settle before next round
      await expect(options.locator('.op-list')).toBeVisible();
      await new Promise((res) => setTimeout(res, 40));

      const snap = await ext.readStorage(['snapprompt:prompts']);
      const list = snap['snapprompt:prompts'] as Array<{ id: string; body: string; favorite: boolean }>;
      const raceP = list.find((p) => p.id === 'p-race');
      const favP = list.find((p) => p.id === 'p-fav');
      if (raceP?.body !== `edit-round-${r}`) lostEdits++;
      if (favP?.favorite !== expectedFav) lostFavs++;
    }

    const finalStore = await ext.readStorage(['snapprompt:prompts', 'snapprompt:usage']);
    const finalPrompts = finalStore['snapprompt:prompts'] as Array<{
      id: string;
      body: string;
      favorite: boolean;
      useCount?: number;
    }>;
    const usage = (finalStore['snapprompt:usage'] as Record<string, { count: number }> | undefined) ?? {};
    const finalRace = finalPrompts.find((p) => p.id === 'p-race');
    const finalUseCount = usage['p-race']?.count ?? finalRace?.useCount ?? 0;
    const lostUsage = ROUNDS - finalUseCount;

    console.log(`[A3.2 cross-context race] rounds=${ROUNDS} lostEdits=${lostEdits} lostFavs=${lostFavs} lostUsage=${lostUsage} finalBody=${finalRace?.body} finalUseCount=${finalUseCount}`);

    expect(lostEdits, `Lost ${lostEdits} edits across ${ROUNDS} rounds`).toBe(0);
    expect(lostFavs, `Lost ${lostFavs} favorite toggles across ${ROUNDS} rounds`).toBe(0);
    expect(lostUsage, `Lost ${lostUsage} usage counts across ${ROUNDS} rounds`).toBe(0);
    expect(finalRace?.body).toBe(`edit-round-${ROUNDS}`);
  });

  test('2b. Race: content-script remember-values and Options edit both persist', async ({ ext }) => {
    const now = Date.now();
    await ext.writeStorage({
      'snapprompt:settings': {
        floatingButton: true,
        lastBackupAt: null,
        defaultFolderId: null,
        insertionMode: 'auto',
        rememberVariableValues: true,
        theme: 'light',
        language: 'ko',
        onboardingCompletedAt: now,
        allowedHosts: ['chatgpt.com'],
        popupMode: 'default',
      },
      'snapprompt:snapshots': [{ createdAt: now, prompts: [], folders: [] }],
      'snapprompt:prompts': [
        {
          id: 'p-cs-race',
          title: 'CS Race Prompt',
          body: 'Init {{who}}',
          variables: [
            { name: 'who', type: 'text', defaultValue: null, options: [], lastValue: null, multiline: false },
          ],
          folderId: null,
          tags: [],
          memo: null,
          sourceUrl: null,
          favorite: false,
          createdAt: now,
          updatedAt: now,
          lastUsedAt: null,
          useCount: 0,
        },
      ],
    });

    const { page: chatPage, tabId } = await ext.openMockPage('https://chatgpt.com/');
    const options = await ext.openExtensionPage('src/options/index.html');
    await options.locator('.op-nav .op-tab').nth(3).click();

    const ROUNDS = 10;
    let lostOptionsEdits = 0;
    let lostRememberedVars = 0;

    for (let r = 1; r <= ROUNDS; r++) {
      await chatPage.locator('#editor').focus();
      await ext.sendToTab(tabId, { type: 'INSERT_PROMPT', promptId: 'p-cs-race' });
      const modal = chatPage.locator('#snapprompt-root .sp-modal');
      await expect(modal).toBeVisible();
      await modal.locator('.sp-modal-body input.sp-input').first().fill(`var-${r}`);

      await options.locator('.op-list .op-row button').first().click();
      await options.locator('.op-card textarea').first().fill(`opt-${r} {{who}}`);

      // Fire the content-script remember-values and Options edit writes concurrently.
      await Promise.all([
        modal.locator('.sp-modal-foot button.sp-btn.primary').click(),
        options.locator('.op-card button.op-btn.primary').click(),
      ]);

      await expect(modal).toBeHidden();
      await expect(options.locator('.op-list')).toBeVisible();
      await new Promise((res) => setTimeout(res, 50));

      const st = await ext.readStorage('snapprompt:prompts');
      const p = (st['snapprompt:prompts'] as Array<{
        body: string;
        variables: Array<{ lastValue: string | null }>;
      }>)[0];
      if (p.body !== `opt-${r} {{who}}`) lostOptionsEdits++;
      if (p.variables?.[0]?.lastValue !== `var-${r}`) lostRememberedVars++;
    }

    console.log(`[A3.2 content-script race] rounds=${ROUNDS} lostOptionsEdits=${lostOptionsEdits} lostRememberedVars=${lostRememberedVars}`);
    expect(lostOptionsEdits, `lostOptionsEdits=${lostOptionsEdits}`).toBe(0);
    expect(lostRememberedVars, `lostRememberedVars=${lostRememberedVars}`).toBe(0);
  });

  test('2c. Same-prompt race: Popup favorite toggle and Options body edit both persist', async ({ ext }) => {
    const now = Date.now();
    await ext.writeStorage({
      'snapprompt:settings': {
        floatingButton: true,
        lastBackupAt: null,
        defaultFolderId: null,
        insertionMode: 'auto',
        rememberVariableValues: true,
        theme: 'light',
        language: 'ko',
        onboardingCompletedAt: now,
        allowedHosts: ['chatgpt.com'],
        popupMode: 'default',
      },
      'snapprompt:snapshots': [{ createdAt: now, prompts: [], folders: [] }],
      'snapprompt:prompts': [
        {
          id: 'p-same',
          title: 'Same Prompt',
          body: 'initial',
          variables: [],
          folderId: null,
          tags: [],
          memo: null,
          sourceUrl: null,
          favorite: false,
          createdAt: now,
          updatedAt: now,
          lastUsedAt: null,
          useCount: 0,
        },
      ],
    });

    const options = await ext.openExtensionPage('src/options/index.html');
    await options.locator('.op-nav .op-tab').nth(3).click();
    const popup = await ext.openExtensionPage('src/popup/index.html');
    await expect(popup.locator('.pp-card')).toHaveCount(1);

    const ROUNDS = 10;
    let lostEdits = 0;
    let lostFavs = 0;

    for (let r = 1; r <= ROUNDS; r++) {
      await options.locator('.op-list .op-row button').first().click();
      await options.locator('.op-card textarea').first().fill(`same-edit-${r}`);
      const expectedFav = r % 2 === 1;

      await Promise.all([
        options.locator('.op-card button.op-btn.primary').click(),
        popup.locator('.pp-card .pp-fav').first().click(),
      ]);

      await expect(options.locator('.op-list')).toBeVisible();
      await new Promise((res) => setTimeout(res, 50));

      const st = await ext.readStorage('snapprompt:prompts');
      const p = (st['snapprompt:prompts'] as Array<{ body: string; favorite: boolean }>)[0];
      if (p.body !== `same-edit-${r}`) lostEdits++;
      if (p.favorite !== expectedFav) lostFavs++;
    }

    console.log(`[A3.2 same-prompt race] rounds=${ROUNDS} lostEdits=${lostEdits} lostFavs=${lostFavs}`);
    expect(lostEdits).toBe(0);
    expect(lostFavs).toBe(0);
  });

  test('2d. Options editor saves beside a favorite toggle and cannot recreate a deleted prompt', async ({ ext }) => {
    const now = Date.now();
    await ext.writeStorage({
      'snapprompt:settings': { language: 'ko', onboardingCompletedAt: now },
      'snapprompt:snapshots': [{ createdAt: now, prompts: [], folders: [] }],
      'snapprompt:prompts': [{
        id: 'p-open', title: 'Open in Options', body: 'original', variables: [],
        folderId: null, tags: [], memo: null, sourceUrl: null, favorite: false,
        createdAt: now, updatedAt: now,
      }],
    });

    const options = await ext.openExtensionPage('src/options/index.html');
    await options.locator('.op-nav .op-tab').nth(3).click();
    const edit = options.locator('.op-list .op-row button');
    const body = options.locator('.op-card textarea').first();
    const save = options.locator('.op-card button.op-btn.primary');
    await edit.click();
    await body.fill('edit from Options');

    const popup = await ext.openExtensionPage('src/popup/index.html');
    const card = popup.locator('.pp-card');
    const favorite = card.locator('.pp-fav');
    await favorite.click();
    await expect(favorite).not.toHaveClass(/\boff\b/);

    await save.click();
    await expect(options.locator('.op-toast')).toHaveText('저장했어요');
    const stored = await ext.readStorage('snapprompt:prompts');
    expect(stored['snapprompt:prompts']).toMatchObject([{ id: 'p-open', favorite: true, body: 'edit from Options' }]);

    await edit.click();
    await body.fill('edit after deletion');
    await card.click();
    popup.once('dialog', (dialog) => dialog.accept());
    await popup.locator('.pp-header button[title="삭제"]').click();
    await expect(popup.locator('.pp-toast')).toHaveText('삭제했어요');

    await save.click();
    await expect(options.locator('.op-toast')).toHaveText('이 프롬프트는 이미 삭제됐어요.');
    expect((await ext.readStorage('snapprompt:prompts'))['snapprompt:prompts']).toEqual([]);
  });

  test('2e. Prompt write messages reject malformed payloads and oversized collections without changing storage', async ({ ext }) => {
    const popup = await ext.openExtensionPage('src/popup/index.html');
    const validPrompt = { title: 'From page', body: 'Hello {{who}}', folderId: null, tags: ['test'], memo: null, sourceUrl: null };
    const send = (message: unknown) =>
      popup.evaluate((json) => chrome.runtime.sendMessage(JSON.parse(json)), JSON.stringify(message));
    const storedPrompts = async () => (await ext.readStorage<{ 'snapprompt:prompts': Array<{ id: string }> }>(
      'snapprompt:prompts',
    ))['snapprompt:prompts'];

    expect(await send({ type: 'SAVE_PROMPT', prompt: validPrompt })).toEqual({ ok: true });
    const [{ id }] = await storedPrompts();
    expect(await send({ type: 'PATCH_PROMPT', promptId: id, patch: { preset: { name: 'Named', values: { who: 'Alice' } } } }))
      .toEqual({ ok: true });
    const before = await storedPrompts();
    expect(before).toMatchObject([{ ...validPrompt, presets: [{ name: 'Named', values: { who: 'Alice' } }] }]);

    for (const prompt of [
      null,
      { ...validPrompt, title: 42 },
      { ...validPrompt, body: 42 },
      { ...validPrompt, folderId: [] },
      { ...validPrompt, folderId: '' },
      { ...validPrompt, tags: ['test', false] },
      { ...validPrompt, tags: Array.from({ length: 1001 }, (_, i) => `tag-${i}`) },
      { ...validPrompt, memo: {} },
      { ...validPrompt, sourceUrl: 0 },
    ]) {
      expect(await send({ type: 'SAVE_PROMPT', prompt })).toEqual({ ok: false, error: 'common.invalidRequest' });
    }
    for (const patch of [
      null,
      { rememberedValues: ['Alice'] },
      { rememberedValues: { who: false } },
      { rememberedValues: Object.fromEntries(Array.from({ length: 1001 }, (_, i) => [`var-${i}`, 'value'])) },
      { preset: { name: 42, values: {} } },
      { preset: { name: 'Named', values: { who: 42 } } },
      { preset: { name: 'Named', values: {}, extra: true } },
      { preset: { name: 'Named', values: {} }, rememberedValues: {} },
      ...['__proto__', 'constructor', 'prototype'].map((key) => ({ rememberedValues: { [key]: 'value' } })),
    ]) {
      expect(await send({ type: 'PATCH_PROMPT', promptId: id, patch })).toEqual({ ok: false, error: 'common.invalidRequest' });
    }
    for (const promptId of [0, '']) {
      expect(await send({ type: 'PATCH_PROMPT', promptId, patch: { rememberedValues: {} } }))
        .toEqual({ ok: false, error: 'common.invalidRequest' });
    }
    expect(await storedPrompts()).toEqual(before);
  });

  test('3a. Migration: v2 -> v3 preserves usage counts, sort orders, and live prompt versions', async ({ ext }) => {
    const now = Date.now();
    await ext.serviceWorker.evaluate(async () => {
      await chrome.storage.local.remove('snapprompt:usage');
    });

    await ext.writeStorage({
      'snapprompt:meta': { schemaVersion: 2 },
      'snapprompt:settings': {
        floatingButton: true,
        lastBackupAt: null,
        defaultFolderId: null,
        insertionMode: 'auto',
        rememberVariableValues: true,
        theme: 'light',
        language: 'ko',
        onboardingCompletedAt: now,
        allowedHosts: ['chatgpt.com'],
        popupMode: 'default',
      },
      'snapprompt:prompts': [
        {
          id: 'p-1',
          title: 'Alpha',
          body: 'Body A',
          variables: [],
          folderId: null,
          tags: [],
          memo: null,
          sourceUrl: null,
          favorite: false,
          versions: [{ at: now - 500_000, title: 'Alpha v0', body: 'Old A', kind: 'general' }],
          createdAt: now - 1_000_000,
          updatedAt: now - 400_000,
          lastUsedAt: now - 300_000,
          useCount: 5,
        },
        {
          id: 'p-2',
          title: 'Beta',
          body: 'Body B',
          variables: [],
          folderId: null,
          tags: [],
          memo: null,
          sourceUrl: null,
          favorite: false,
          versions: [{ at: now - 700_000, title: 'Beta v0', body: 'Old B', kind: 'general' }],
          createdAt: now - 1_000_000,
          updatedAt: now - 500_000,
          lastUsedAt: now - 600_000,
          useCount: 20,
        },
        {
          id: 'p-3',
          title: 'Gamma',
          body: 'Body G',
          variables: [],
          folderId: null,
          tags: [],
          memo: null,
          sourceUrl: null,
          favorite: false,
          versions: [],
          createdAt: now - 1_000_000,
          updatedAt: now - 200_000,
          lastUsedAt: now - 100_000,
          useCount: 2,
        },
      ],
      'snapprompt:snapshots': [
        {
          createdAt: now - 10_000,
          prompts: [
            {
              id: 'p-1',
              title: 'Alpha',
              body: 'Body A',
              variables: [],
              folderId: null,
              tags: [],
              memo: null,
              sourceUrl: null,
              favorite: false,
              versions: [{ at: now - 500_000, title: 'Alpha v0', body: 'Old A' }],
              createdAt: now - 1_000_000,
              updatedAt: now - 400_000,
              lastUsedAt: now - 300_000,
              useCount: 5,
            },
          ],
          folders: [],
        },
      ],
    });

    // Trigger ensureSchema / migrateSchema path via PROMPT_USED (probe id doesn't mutate prompt counts)
    const popup = await ext.openExtensionPage('src/popup/index.html');
    await popup.evaluate(() => chrome.runtime.sendMessage({ type: 'PROMPT_USED', promptId: '__migration_probe__' }));

    await expect
      .poll(async () => {
        const meta = (await ext.readStorage('snapprompt:meta'))['snapprompt:meta'] as { schemaVersion?: number } | undefined;
        return meta?.schemaVersion;
      })
      .toBe(3);

    const migrated = await ext.readStorage(['snapprompt:usage', 'snapprompt:prompts']);
    const usage = migrated['snapprompt:usage'] as Record<string, { count: number; lastUsedAt: number | null }>;
    expect(usage['p-1']?.count).toBe(5);
    expect(usage['p-2']?.count).toBe(20);
    expect(usage['p-3']?.count).toBe(2);

    const prompts = migrated['snapprompt:prompts'] as Array<{ id: string; versions?: Array<{ body: string }> }>;
    expect(prompts.find((p) => p.id === 'p-1')?.versions?.[0]?.body).toBe('Old A');
    expect(prompts.find((p) => p.id === 'p-2')?.versions?.[0]?.body).toBe('Old B');

    // Verify popup sort order: recent-used (default) and most-used
    await popup.reload({ waitUntil: 'domcontentloaded' });
    await expect(popup.locator('.pp-card-title')).toHaveText(['Gamma', 'Alpha', 'Beta']);

    await popup.locator('.pp-sort').selectOption('most-used');
    await expect(popup.locator('.pp-card-title')).toHaveText(['Beta', 'Alpha', 'Gamma']);
  });

  test('3b. Migration: near-full storage compacts snapshot versions so v2 -> v3 migration still completes', async ({ ext }) => {
    const now = Date.now();
    await ext.serviceWorker.evaluate(async () => {
      await chrome.storage.local.remove('snapprompt:usage');
    });

    const bigVersionBody = 'V'.repeat(40_000);
    await ext.writeStorage({
      'snapprompt:meta': { schemaVersion: 2 },
      'snapprompt:settings': {
        floatingButton: true,
        lastBackupAt: null,
        defaultFolderId: null,
        insertionMode: 'auto',
        rememberVariableValues: true,
        theme: 'light',
        language: 'ko',
        onboardingCompletedAt: now,
        allowedHosts: ['chatgpt.com'],
        popupMode: 'default',
      },
      'snapprompt:prompts': [
        {
          id: 'p-m1',
          title: 'Mig One',
          body: 'Body 1',
          variables: [],
          folderId: null,
          tags: [],
          memo: null,
          sourceUrl: null,
          favorite: false,
          versions: [{ at: now - 5000, title: 'Mig One v0', body: 'Live version kept' }],
          createdAt: now - 10_000,
          updatedAt: now - 1000,
          lastUsedAt: now - 1000,
          useCount: 7,
        },
        {
          id: 'p-m2',
          title: 'Mig Two',
          body: 'Body 2',
          variables: [],
          folderId: null,
          tags: [],
          memo: null,
          sourceUrl: null,
          favorite: false,
          versions: [],
          createdAt: now - 10_000,
          updatedAt: now - 2000,
          lastUsedAt: now - 2000,
          useCount: 3,
        },
      ],
      'snapprompt:snapshots': [
        {
          createdAt: now - 1000,
          prompts: [
            {
              id: 'p-m1',
              title: 'Mig One',
              body: 'Body 1',
              variables: [],
              folderId: null,
              tags: [],
              memo: null,
              sourceUrl: null,
              favorite: false,
              versions: [
                { at: now - 5000, title: 'v1', body: bigVersionBody },
                { at: now - 6000, title: 'v2', body: bigVersionBody },
              ],
              createdAt: now - 10_000,
              updatedAt: now - 1000,
            },
          ],
          folders: [],
        },
      ],
    });

    // Leave only ~40 bytes free: writing snapprompt:usage (~90 bytes) overflows quota,
    // forcing migrateSchema() to compact snapshot versions (~80KB freed) so migration finishes.
    await fillStorageLeavingFree(ext, 40);

    const popup = await ext.openExtensionPage('src/popup/index.html');
    const res = await popup.evaluate(() =>
      chrome.runtime.sendMessage({ type: 'PROMPT_USED', promptId: '__migration_probe__' }),
    );
    expect(res).toEqual({ ok: true });

    const after = await ext.readStorage(['snapprompt:meta', 'snapprompt:usage', 'snapprompt:prompts', 'snapprompt:snapshots']);
    expect((after['snapprompt:meta'] as { schemaVersion: number }).schemaVersion).toBe(3);

    const usage = after['snapprompt:usage'] as Record<string, { count: number }>;
    expect(usage['p-m1']?.count).toBe(7);
    expect(usage['p-m2']?.count).toBe(3);

    // Live prompt versions preserved, snapshot versions compacted away
    const livePrompts = after['snapprompt:prompts'] as Array<{ id: string; versions?: Array<{ body: string }> }>;
    expect(livePrompts.find((p) => p.id === 'p-m1')?.versions?.[0]?.body).toBe('Live version kept');

    const snaps = after['snapprompt:snapshots'] as Array<{ prompts: Array<{ versions?: unknown }> }>;
    expect(snaps[0].prompts[0].versions).toBeUndefined();
  });
});
