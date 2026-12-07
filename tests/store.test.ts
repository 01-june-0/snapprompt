import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ensureSchema, getFolders, getInsertions, getPrompts, getSnapshots, maybeSnapshot, recordUsage, restoreSnapshot,
  setFolders, setPrompts, storageErrorKey, StorageQuotaError, subscribe, takeSnapshot, updateLibrary,
} from '@shared/store';
import { SCHEMA_VERSION, STORAGE_KEYS as keys, type Folder, type Prompt, type Snapshot } from '@shared/types';
import { installChromeStorage, storageBytes } from './helpers/chromeStorage';

const day = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 0, 1);
const folder: Folder = { id: 'folder', name: 'Folder', parentId: null, createdAt: 1, order: 0 };
const liveVersion = { at: 1, title: 'Live history', body: 'A previous edit' };

function prompt(id = 'p', patch: Partial<Prompt> = {}): Prompt {
  return {
    id,
    title: 'Prompt',
    body: 'Current content',
    variables: [],
    folderId: folder.id,
    tags: [],
    memo: null,
    sourceUrl: null,
    favorite: false,
    createdAt: 1,
    updatedAt: 2,
    useCount: 0,
    lastUsedAt: null,
    ...patch,
  };
}

function snapshot(createdAt: number, prompts: Prompt[] = []): Snapshot {
  return { createdAt, prompts, folders: [folder] };
}

function legacyLibrary(...prompts: Prompt[]) {
  return { [keys.meta]: { schemaVersion: 2 }, [keys.prompts]: prompts };
}

function currentLibrary(...prompts: Prompt[]) {
  return {
    [keys.meta]: { schemaVersion: SCHEMA_VERSION },
    [keys.prompts]: prompts.map(({ useCount, lastUsedAt, ...stored }) => stored),
  };
}

function usage(count: number, lastUsedAt: number | null = null) {
  return { count, lastUsedAt };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('normalizes legacy insertion records on read', async () => {
  const base = { promptId: 'p', at: now, title: 'Prompt', text: 'Used prompt' };
  const { local } = installChromeStorage({ initial: { [keys.insertions]: [
    null,
    { ...base, id: 'bad-text', text: 1 },
    { ...base, id: 'bad-metadata', host: {}, values: ['bad'] },
    { ...base, id: 'partial-values', host: 'chatgpt.com', values: { name: 'Alice', count: 1 } },
  ] } });
  expect(await getInsertions()).toEqual([
    { ...base, id: 'bad-metadata', values: {} },
    { ...base, id: 'partial-values', host: 'chatgpt.com', values: { name: 'Alice' } },
  ]);
  expect(local.set).not.toHaveBeenCalled();
});

describe('v2 to v3 migration', () => {
  const legacyPrompt = prompt('p', { useCount: 4, lastUsedAt: now - day, versions: [liveVersion] });

  it('reads legacy usage without writing and migrates usage and metadata once', async () => {
    const { local } = installChromeStorage({ initial: legacyLibrary(legacyPrompt, prompt('unused')) });

    expect(await getPrompts()).toEqual([legacyPrompt, prompt('unused')]);
    expect(local.set).not.toHaveBeenCalled();

    await ensureSchema();
    expect(await local.get([keys.meta, keys.usage])).toEqual({
      [keys.meta]: { schemaVersion: 3 },
      [keys.usage]: { p: usage(4, now - day) },
    });
    expect(await getPrompts()).toEqual([legacyPrompt, prompt('unused')]);

    const afterMigration = await local.get(null);
    expect(local.set).toHaveBeenCalledTimes(1);
    await ensureSchema();
    expect(local.set).toHaveBeenCalledTimes(1);
    expect(await local.get(null)).toEqual(afterMigration);
  });

  it('reads migrated usage even when raw legacy fields differ', async () => {
    const { local } = installChromeStorage({ initial: legacyLibrary(legacyPrompt) });

    await ensureSchema();

    expect(await local.get(keys.prompts)).toEqual({
      [keys.prompts]: [legacyPrompt],
    });
    await local.set({
      [keys.prompts]: [{ ...legacyPrompt, useCount: 99, lastUsedAt: now }],
    });
    expect(await getPrompts()).toEqual([legacyPrompt]);
  });

  it('removes legacy usage fields from all raw prompts on the next prompts write', async () => {
    const secondPrompt = prompt('second', { useCount: 2, lastUsedAt: now - 2 * day });
    const newPrompt = prompt('new');
    const { local } = installChromeStorage({ initial: legacyLibrary(legacyPrompt, secondPrompt) });

    await ensureSchema();
    await setPrompts((prompts) => [...prompts, newPrompt]);

    expect(await local.get(keys.prompts)).toEqual({
      [keys.prompts]: currentLibrary(legacyPrompt, secondPrompt, newPrompt)[keys.prompts],
    });
    expect(await getPrompts()).toEqual([legacyPrompt, secondPrompt, newPrompt]);
  });

  it('migrates before recording usage and increments from the legacy count', async () => {
    const { local } = installChromeStorage({ initial: legacyLibrary(legacyPrompt) });

    await recordUsage('p');

    expect(local.set).toHaveBeenNthCalledWith(1, {
      [keys.meta]: { schemaVersion: 3 },
      [keys.usage]: { p: usage(4, now - day) },
    });
    expect(local.set).toHaveBeenNthCalledWith(2, { [keys.usage]: { p: usage(5, now) } });
    expect(local.set).toHaveBeenCalledTimes(2);
    expect(await getPrompts()).toEqual([{ ...legacyPrompt, useCount: 5, lastUsedAt: now }]);
  });

  it('compacts snapshot history under quota and keeps live versions', async () => {
    const { versions, ...compactPrompt } = legacyPrompt;
    const historicalPrompt = { ...legacyPrompt, versions: [{ ...liveVersion, body: 'x'.repeat(1_024) }] };
    const initial = {
      ...legacyLibrary(legacyPrompt),
      [keys.snapshots]: [snapshot(now - day, [historicalPrompt])],
    };
    const { local } = installChromeStorage({ initial, quotaBytes: storageBytes(initial) });

    await ensureSchema();

    expect(local.set).toHaveBeenCalledTimes(2);
    await expect(local.set.mock.results[0].value).rejects.toThrow('QUOTA_BYTES quota exceeded');
    expect(await local.get([keys.meta, keys.usage])).toEqual({
      [keys.meta]: { schemaVersion: 3 },
      [keys.usage]: { p: usage(4, now - day) },
    });
    expect(await getSnapshots()).toEqual([snapshot(now - day, [compactPrompt])]);
    expect((await getPrompts())[0].versions).toEqual(versions);
  });
});

describe('library writes', () => {
  it('records 20 concurrent uses with only usage writes', async () => {
    const { local, locks } = installChromeStorage({ initial: currentLibrary(prompt()) });
    const trackChanges = vi.fn();
    const unsubscribe = subscribe(trackChanges);

    await Promise.all(Array.from({ length: 20 }, () => recordUsage('p')));
    await recordUsage('missing');
    unsubscribe();

    expect(locks.request).toHaveBeenCalledTimes(21);
    expect(local.set.mock.calls).toEqual(Array.from({ length: 20 }, (_, i) => [
      { [keys.usage]: { p: usage(i + 1, now) } },
    ]));
    expect(trackChanges).toHaveBeenCalledTimes(20);
    expect(await getPrompts()).toEqual([prompt('p', { useCount: 20, lastUsedAt: now })]);
  });

  it('batches the library update and keeps usage only for ids in the resulting library', async () => {
    const kept = prompt('kept');
    const replaced = prompt('replaced');
    const added = prompt('added');
    const { local } = installChromeStorage({
      initial: {
        ...currentLibrary(kept, replaced, prompt('deleted')),
        [keys.usage]: { kept: usage(5), replaced: usage(6), deleted: usage(7) },
      },
    });

    await updateLibrary(({ settings }) => ({
      prompts: [kept, replaced, added],
      folders: [folder],
      settings: { ...settings, theme: 'dark' },
      importedUsage: [
        { ...replaced, useCount: 8, lastUsedAt: now },
        { ...added, useCount: 3 },
        prompt('unknown', { useCount: 99 }),
      ],
    }));

    expect(local.set).toHaveBeenCalledExactlyOnceWith({
      [keys.prompts]: currentLibrary(kept, replaced, added)[keys.prompts],
      [keys.usage]: { kept: usage(5), replaced: usage(8, now), added: usage(3) },
      [keys.folders]: [folder],
      [keys.settings]: expect.objectContaining({ theme: 'dark' }),
    });
    expect(await getPrompts()).toEqual([
      { ...kept, useCount: 5 },
      { ...replaced, useCount: 8, lastUsedAt: now },
      { ...added, useCount: 3 },
    ]);
  });

  it('serializes 20 concurrent prompt updaters in an HTTPS context', async () => {
    const { locks, setProtocol } = installChromeStorage({ initial: currentLibrary(prompt()) });
    setProtocol('https:');

    await Promise.all(Array.from({ length: 20 }, () =>
      setPrompts((prompts) => prompts.map((p) => ({ ...p, updatedAt: p.updatedAt + 1 }))),
    ));

    expect(await getPrompts()).toEqual([prompt('p', { updatedAt: 22 })]);
    expect(locks.request).not.toHaveBeenCalled();
  });

  it('serializes 20 concurrent folder updaters in an HTTPS context', async () => {
    const { locks } = installChromeStorage({ initial: { [keys.folders]: [folder] }, protocol: 'https:' });

    await Promise.all(Array.from({ length: 20 }, () =>
      setFolders((folders) => folders.map((f) => ({ ...f, order: f.order + 1 }))),
    ));

    expect(await getFolders()).toEqual([{ ...folder, order: 20 }]);
    expect(locks.request).not.toHaveBeenCalled();
  });
});

describe('snapshots', () => {
  it('takes a daily snapshot only once the newest is more than 24 hours old', async () => {
    const { local } = installChromeStorage({ initial: currentLibrary(prompt()) });

    await Promise.all([maybeSnapshot(), maybeSnapshot()]);
    vi.setSystemTime(now + day - 1);
    await maybeSnapshot();
    vi.setSystemTime(now + day);
    await maybeSnapshot();

    expect(local.set).toHaveBeenCalledTimes(1);

    vi.setSystemTime(now + day + 1);
    await maybeSnapshot();
    expect((await getSnapshots()).map(({ createdAt }) => createdAt)).toEqual([now + day + 1, now]);
  });

  it('keeps the newest seven compacted snapshots and preserves live history', async () => {
    const live = prompt('p', { versions: [liveVersion] });
    installChromeStorage({ initial: { ...currentLibrary(live), [keys.folders]: [folder] } });

    for (let i = 0; i < 8; i++) {
      vi.setSystemTime(now + i);
      await takeSnapshot();
    }

    expect(await getSnapshots()).toEqual(
      Array.from({ length: 7 }, (_, i) => snapshot(now + 7 - i, [prompt()])),
    );
    expect(await getPrompts()).toEqual([live]);
  });

  it.each([
    { outcome: 'succeeds', oldestBody: 'x'.repeat(1_024), succeeds: true },
    { outcome: 'still exceeds quota', oldestBody: 'Short', succeeds: false },
  ])('drops the oldest and retries once when the retry $outcome', async ({ oldestBody, succeeds }) => {
    const current = prompt('p', { body: 'y'.repeat(512) });
    const prior = [snapshot(now - day), snapshot(now - 2 * day, [prompt('old', { body: oldestBody })])];
    const initial = { ...currentLibrary(current), [keys.folders]: [folder], [keys.snapshots]: prior };
    const { local } = installChromeStorage({ initial, quotaBytes: storageBytes(initial) });

    await takeSnapshot();

    const newest = snapshot(now, [current]);
    expect(local.set.mock.calls).toEqual([
      [{ [keys.snapshots]: [newest, ...prior] }],
      [{ [keys.snapshots]: [newest, prior[0]] }],
    ]);
    expect(await getSnapshots()).toEqual(succeeds ? [newest, prior[0]] : prior);
  });

  it('restores snapshot content and folders while keeping current history and usage', async () => {
    const captured = prompt('p', { body: 'Captured content', useCount: 2 });
    const live = prompt('p', { versions: [liveVersion] });
    const oldFolder = { ...folder, name: 'Captured folder' };
    const { local } = installChromeStorage({
      initial: {
        ...currentLibrary(live),
        [keys.usage]: { p: usage(9, now) },
        [keys.folders]: [folder],
        [keys.snapshots]: [{ ...snapshot(now - day, [captured]), folders: [oldFolder] }],
      },
    });

    expect(await restoreSnapshot(now)).toBe(false);
    expect(local.set).not.toHaveBeenCalled();
    expect(await restoreSnapshot(now - day)).toBe(true);
    expect(await getPrompts()).toEqual([
      { ...captured, useCount: 9, lastUsedAt: now, versions: [liveVersion] },
    ]);
    expect(await getFolders()).toEqual([oldFolder]);
  });
});

describe('storage errors and subscriptions', () => {
  it('maps a quota rejection to StorageQuotaError and can write again afterward', async () => {
    const { local } = installChromeStorage({ quotaBytes: 256 });

    const result = setFolders([{ ...folder, name: 'x'.repeat(512) }]);
    await expect(result).rejects.toBeInstanceOf(StorageQuotaError);
    await expect(result).rejects.toMatchObject({
      cause: { message: 'QUOTA_BYTES quota exceeded' },
    });
    await expect(result.catch(storageErrorKey)).resolves.toBe('common.storageFull');
    expect(await local.get(keys.folders)).toEqual({});
    await setFolders([folder]);
    expect(await getFolders()).toEqual([folder]);
  });

  it('preserves non-quota errors and maps them to the generic storage error key', async () => {
    const { local } = installChromeStorage();
    const error = new Error('Storage unavailable');
    local.set.mockRejectedValueOnce(error);

    await expect(setFolders([folder])).rejects.toBe(error);
    expect(storageErrorKey(error)).toBe('common.storageFailed');
  });

  it('fires once per relevant local batch and stops after unsubscribe', async () => {
    const { local, emitChange } = installChromeStorage();
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);

    await local.set({ unrelated: true });
    emitChange({ [keys.usage]: { newValue: {} } }, 'sync');
    expect(listener).not.toHaveBeenCalled();

    await local.set({ [keys.usage]: { p: usage(1) }, [keys.folders]: [folder] });
    expect(listener).toHaveBeenCalledTimes(1);
    await local.remove(keys.folders);
    expect(listener).toHaveBeenCalledTimes(2);
    await local.clear();
    expect(listener).toHaveBeenCalledTimes(3);

    unsubscribe();
    await local.set({ [keys.prompts]: [] });
    expect(listener).toHaveBeenCalledTimes(3);
  });
});
