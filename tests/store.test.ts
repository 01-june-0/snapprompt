import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deletePrompt, getPrompts, patchPrompt } from '@shared/store';
import { SCHEMA_VERSION, STORAGE_KEYS, type Prompt } from '@shared/types';

const { lastUsedAt, useCount, ...prompt }: Prompt = {
  id: 'p', title: 'Original', body: 'Hello',
  variables: [], folderId: null, tags: [], memo: null, sourceUrl: null, favorite: false,
  createdAt: 1, updatedAt: 1, lastUsedAt: 2, useCount: 3,
};

describe('patchPrompt', () => {
  let storage: Record<string, unknown>;
  const set = vi.fn(async (patch: Record<string, unknown>) => { Object.assign(storage, structuredClone(patch)); });

  beforeEach(() => {
    storage = {
      [STORAGE_KEYS.meta]: { schemaVersion: SCHEMA_VERSION },
      [STORAGE_KEYS.prompts]: [prompt],
      [STORAGE_KEYS.usage]: { p: { count: useCount, lastUsedAt } },
    };
    set.mockClear();
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: async (keys: string[]) => structuredClone(Object.fromEntries(keys.map((key) => [key, storage[key]]))),
          set,
        },
      },
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('applies object and updater patches to the latest prompt without rewriting usage', async () => {
    const results = await Promise.all([
      patchPrompt('p', { body: 'Edited', favorite: true }),
      patchPrompt('p', (current) => ({ title: current.body, favorite: !current.favorite })),
    ]);
    expect(results).toEqual([true, true]);
    expect(await getPrompts()).toEqual([{ ...prompt, title: 'Edited', body: 'Edited', favorite: false, lastUsedAt, useCount }]);
    expect(set.mock.calls.every(([patch]) => !Object.hasOwn(patch, STORAGE_KEYS.usage))).toBe(true);
  });

  it('returns false without calling the updater or writing after a concurrent delete', async () => {
    const deletion = deletePrompt('p');
    const update = vi.fn(() => ({ body: 'Stale edit' }));
    const patch = patchPrompt('p', update);
    await deletion;

    await expect(patch).resolves.toBe(false);
    expect(update).not.toHaveBeenCalled();
    expect(set).toHaveBeenCalledTimes(1);
    expect(await getPrompts()).toEqual([]);
  });
});
