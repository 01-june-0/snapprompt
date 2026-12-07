import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildBackup, countImportConflicts, importBackup, normalizePrompt } from '@shared/backup';
import { getFolders, getPrompts, getSettings } from '@shared/store';
import { DEFAULT_ALLOWED_HOSTS, SCHEMA_VERSION, STORAGE_KEYS } from '@shared/types';
import { installChromeStorage } from './helpers/chromeStorage';

const basePrompt = { id: 'p', title: 'Prompt', body: 'Hello' };

describe('normalizePrompt', () => {
  it.each([
    null,
    { title: 'Prompt', body: 'Hello' },
    { id: 'p', title: false, body: 'Hello' },
    { id: 'p', title: 'Prompt', body: {} },
  ])('drops a prompt without string id, title, and body (%j)', (raw) => {
    expect(normalizePrompt(raw)).toBeNull();
  });

  it('fills defaults and recomputes variables from the body and negative prompt', () => {
    const prompt = normalizePrompt({
      ...basePrompt,
      body: 'Make {{n:number|3}} images',
      kind: 'unknown',
      negativePrompt: 'Exclude {{item}}',
      negativeStyle: 1,
      variables: [
        null,
        { name: 'n', type: 'text', lastValue: '5' },
        { name: 'item', lastValue: 5 },
        { name: 'unused', lastValue: 'old' },
      ],
      folderId: 1,
      tags: ['art', {}, 1],
      memo: [],
      sourceUrl: true,
      favorite: 'yes',
      params: [
        { id: 'size', token: '--ar {}', control: 'unknown', value: 1, enabled: 'yes', options: ['1:1', 2] },
        { id: 'bad', token: null },
      ],
      references: [null, { id: 'img', url: 'https://example.com/reference.png', note: false }],
      presets: [{ name: 'Saved', values: { n: '7', item: false } }, { name: 'Bad', values: [] }],
      versions: [null, { at: 2, title: 'Old', body: 'Old body', references: {} }],
      createdAt: '12',
      updatedAt: Infinity,
      useCount: '3',
      lastUsedAt: -1,
    }, 42);

    expect(prompt).toMatchObject({
      folderId: null,
      tags: ['art'],
      memo: null,
      sourceUrl: null,
      favorite: false,
      kind: 'general',
      negativeStyle: 'label',
      variables: [
        { name: 'n', type: 'number', defaultValue: '3', lastValue: '5' },
        { name: 'item', type: 'text', lastValue: null },
      ],
      params: [{ id: 'size', label: '--ar {}', control: 'text', value: '', enabled: false, options: ['1:1'] }],
      references: [{ id: 'img', url: 'https://example.com/reference.png' }],
      presets: [{ name: 'Saved', values: { n: '7' } }],
      versions: [{ at: 2, title: 'Old', body: 'Old body', references: [] }],
      createdAt: 42,
      updatedAt: 42,
      useCount: 0,
      lastUsedAt: null,
    });
  });
});

describe('importBackup', () => {
  let local: ReturnType<typeof installChromeStorage>['local'];
  const sendMessage = vi.fn(async (_message: unknown) => ({ ok: true }));

  beforeEach(() => {
    sendMessage.mockClear();
    const mock = installChromeStorage({
      initial: { [STORAGE_KEYS.meta]: { schemaVersion: SCHEMA_VERSION } },
      runtime: { sendMessage },
    });
    local = mock.local;
  });

  afterEach(() => vi.unstubAllGlobals());

  it('rejects a different app before previewing or writing using a localization key', async () => {
    const foreign = { app: 'another-app', prompts: [basePrompt] };
    expect(() => countImportConflicts(foreign, new Set(['p']))).toThrow('opt.backup.invalidFile');
    await expect(importBackup(foreign, 'skip')).rejects.toMatchObject({ key: 'opt.backup.invalidFile' });
    expect(local.set).not.toHaveBeenCalled();
  });

  it('drops malformed entries, repairs cycles and dangling links, and preserves existing folders', async () => {
    await local.set({
      [STORAGE_KEYS.folders]: [{ id: 'local', name: 'Local', parentId: 'bridge', createdAt: 1, order: 0 }],
    });
    const result = await importBackup({
      app: 'snapprompt',
      folders: [
        { id: 'a', name: 'A', parentId: 'b', packId: 'image' },
        { id: 'b', name: 'B', parentId: 'a' },
        { id: 'bridge', name: 'Bridge', parentId: 'local' },
        { id: 'orphan', name: 'Orphan', parentId: 'missing' },
        { id: 'dropped', name: 7 },
      ],
      prompts: [
        { ...basePrompt, folderId: 'dropped' },
        { ...basePrompt, id: 'other', folderId: 'a' },
        { id: 'invalid', body: 'missing title' },
      ],
    }, 'skip');
    expect(result).toEqual({ added: 2, overwritten: 0, skipped: 0, invalid: 2 });
    expect(await getFolders()).toMatchObject([
      { id: 'local', parentId: 'bridge' },
      { id: 'a', parentId: null, packId: 'image' },
      { id: 'b', parentId: 'a' },
      { id: 'bridge', parentId: null },
      { id: 'orphan', parentId: null },
    ]);
    expect(await getPrompts()).toMatchObject([{ folderId: null }, { folderId: 'a' }]);
  });

  it('drops blank prompt IDs and excludes them from conflict counts', async () => {
    const blankIds = ['', ' \t\n'];
    const prompts = [...blankIds.map((id) => ({ ...basePrompt, id })), basePrompt];
    const file = { app: 'snapprompt', prompts };

    expect(countImportConflicts(file, new Set([...blankIds, basePrompt.id]))).toBe(1);
    expect(await importBackup(file, 'skip')).toEqual({ added: 1, overwritten: 0, skipped: 0, invalid: 2 });
    expect((await getPrompts()).map(({ id }) => id)).toEqual([basePrompt.id]);
  });

  it('caps prompt processing in both import and conflict preview', async () => {
    const prompts = Array.from({ length: 10_002 }, (_, i) => ({ ...basePrompt, id: String(i) }));
    const file = { app: 'snapprompt', prompts };
    expect(countImportConflicts(file, new Set(['0', '10000']))).toBe(1);
    expect(await importBackup(file, 'skip')).toEqual({ added: 10_000, overwritten: 0, skipped: 0, invalid: 2 });
    expect((await local.get(STORAGE_KEYS.prompts))[STORAGE_KEYS.prompts]).toHaveLength(10_000);
  });

  it('caps folder processing and clears links to folders beyond the limit', async () => {
    const folders = Array.from({ length: 1_001 }, (_, i) => ({ id: String(i), name: String(i) }));
    const result = await importBackup({
      app: 'snapprompt',
      folders,
      prompts: [{ ...basePrompt, folderId: '1000' }],
    }, 'skip');
    expect(result.invalid).toBe(1);
    expect(await getFolders()).toHaveLength(1_000);
    expect(await getPrompts()).toMatchObject([{ folderId: null }]);
  });

  it('applies only valid settings and syncs the toolbar after storing a changed mode', async () => {
    const [first, second] = DEFAULT_ALLOWED_HOSTS;
    const file = {
      app: 'snapprompt',
      settings: {
        floatingButton: false,
        rememberVariableValues: 'false',
        allowedHosts: [first, 'example.com', second, first, 3],
        defaultFolderId: 'missing',
        language: 'ja',
        theme: 'sepia',
        popupMode: 'panel',
        lastBackupAt: '123',
        onboardingCompletedAt: 123,
        unknown: true,
      },
    };
    sendMessage.mockImplementationOnce(async () => {
      expect((await getSettings()).popupMode).toBe('panel');
      return { ok: true };
    });
    await importBackup(file, 'skip');
    expect(await getSettings()).toMatchObject({
      floatingButton: false,
      rememberVariableValues: true,
      allowedHosts: [first, second],
      defaultFolderId: null,
      theme: 'system',
      language: 'ja',
      popupMode: 'panel',
      lastBackupAt: null,
      onboardingCompletedAt: 123,
    });
    expect(await getSettings()).not.toHaveProperty('unknown');
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith({ type: 'SET_POPUP_MODE' });
    await importBackup(file, 'skip');
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  it('stores valid imported usage separately and includes it in exported backups', async () => {
    await importBackup({
      app: 'snapprompt',
      prompts: [
        { ...basePrompt, useCount: 3, lastUsedAt: 100 },
        { ...basePrompt, id: 'wrong', useCount: '3', lastUsedAt: '100' },
        { id: 'dropped', useCount: 99, lastUsedAt: 100 },
      ],
    }, 'skip');
    expect(local.set).toHaveBeenCalledTimes(1);
    const stored = await local.get([STORAGE_KEYS.usage, STORAGE_KEYS.prompts]);
    expect(stored[STORAGE_KEYS.usage]).toEqual({ p: { count: 3, lastUsedAt: 100 } });
    for (const prompt of stored[STORAGE_KEYS.prompts] as unknown[]) {
      expect(prompt).not.toHaveProperty('useCount');
      expect(prompt).not.toHaveProperty('lastUsedAt');
    }
    expect((await buildBackup()).prompts).toMatchObject([
      { id: 'p', useCount: 3, lastUsedAt: 100 },
      { id: 'wrong', useCount: 0, lastUsedAt: null },
    ]);
  });
});
