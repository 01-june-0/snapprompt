import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { applyPrompt, insertPromptById, openPicker, openSave, view } from '@/content/ui';
import { getPrompts, getSettings } from '@shared/store';
import { insertText, tryInsertText } from '@/content/insertion';
import { DEFAULT_SETTINGS, type Prompt, type Settings } from '@shared/types';

vi.mock('@shared/store', () => ({ getPrompts: vi.fn(), getSettings: vi.fn() }));
vi.mock('@/content/insertion', () => ({
  captureActiveElement: vi.fn(),
  getTargetElement: vi.fn(() => ({})),
  insertText: vi.fn(),
  tryInsertText: vi.fn(),
}));

const prompt: Prompt = {
  id: 'doc', title: 'Document', body: '{{doc:textarea}}', variables: [],
  folderId: null, tags: [], memo: null, sourceUrl: null, favorite: false,
  createdAt: 1, updatedAt: 1, lastUsedAt: null, useCount: 0,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('chrome', { runtime: { id: 'test-extension' } });
  openPicker();
});

afterEach(() => vi.unstubAllGlobals());

it('drops a picker request when the picker closes while settings load', async () => {
  const settings = Promise.withResolvers<Settings>();
  vi.mocked(getSettings).mockReturnValueOnce(settings.promise);

  const opening = applyPrompt(prompt, 'insert');
  expect(getSettings).toHaveBeenCalledOnce();
  view.value = { kind: 'none' };
  settings.resolve(DEFAULT_SETTINGS);
  await opening;

  expect(view.value.kind).toBe('none');
  expect(insertText).not.toHaveBeenCalled();
});

it('reports cancellation when another view opens during a popup modal request', async () => {
  const settings = Promise.withResolvers<Settings>();
  vi.mocked(getPrompts).mockResolvedValueOnce([prompt]);
  vi.mocked(getSettings).mockReturnValueOnce(settings.promise);

  const opening = insertPromptById(prompt.id);
  await vi.waitFor(() => expect(getSettings).toHaveBeenCalledOnce());
  openSave('Selection', 'https://example.test/');
  const saveView = view.value;
  settings.resolve(DEFAULT_SETTINGS);

  await expect(opening).resolves.toBe('cancelled');
  expect(view.value).toBe(saveView);
  expect(tryInsertText).not.toHaveBeenCalled();
});
