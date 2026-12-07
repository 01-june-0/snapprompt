import { describe, expect, it } from 'vitest';
import { mergePromptEdit, promptDraft, promptEdits } from '@shared/prompt-edit';
import { extractVariables, mergeVariables } from '@shared/variables';
import type { Prompt } from '@shared/types';

const opened: Prompt = {
  id: 'p', title: 'Original', body: 'Hello {{name}} {{removed}}',
  variables: extractVariables('Hello {{name}} {{removed}}'),
  folderId: null, tags: ['old'], memo: null, sourceUrl: null, favorite: false,
  createdAt: 1, updatedAt: 1, lastUsedAt: null, useCount: 0,
};

describe('prompt editor merge', () => {
  it('applies only edited fields and keeps the latest preset, favorite, and variable values', () => {
    const initial = promptDraft(opened);
    const edits = promptEdits({ ...initial, body: 'Hi {{name:textarea}} {{added}}' }, 'Untitled', initial);
    expect(edits).toEqual({ body: 'Hi {{name:textarea}} {{added}}' });

    const current: Prompt = {
      ...opened,
      title: 'Renamed elsewhere',
      body: 'Latest {{name}}',
      tags: ['new'],
      folderId: 'folder',
      favorite: true,
      presets: [{ name: 'Saved', values: { name: 'preset value' } }],
      variables: mergeVariables('Latest {{name}}', [{ name: 'name', lastValue: 'remembered' }]),
      updatedAt: 2,
      versions: [{ at: 1, title: opened.title, body: opened.body }],
    };

    const saved = mergePromptEdit(current, edits, 3);
    expect(saved).toMatchObject({
      title: current.title,
      body: 'Hi {{name:textarea}} {{added}}',
      tags: current.tags,
      folderId: current.folderId,
      favorite: true,
      presets: current.presets,
      variables: [
        { name: 'name', type: 'textarea', lastValue: 'remembered' },
        { name: 'added', type: 'text', lastValue: null },
      ],
      versions: [{ at: 2, title: current.title, body: current.body }, ...current.versions!],
      updatedAt: 3,
    });
    expect(mergePromptEdit(saved, edits, 4).versions).toBe(saved.versions);
  });

  it('keeps concurrent body edits and history when saving metadata alone', () => {
    const initial = promptDraft(opened);
    const edits = promptEdits({ ...initial, memo: '  new memo  ' }, 'Untitled', initial);
    const current = { ...opened, body: 'Latest', variables: [], versions: [{ at: 1, title: opened.title, body: opened.body }] };
    expect(mergePromptEdit(current, edits, 3)).toEqual({ ...current, memo: 'new memo', updatedAt: 3 });
    expect(mergePromptEdit(current, promptEdits(initial, 'Untitled', initial), 3)).toBe(current);
  });

  it('recomputes variable definitions when generation options change', () => {
    const current: Prompt = { ...opened, kind: 'image', negativePrompt: 'Exclude {{noise}}' };
    current.variables = mergeVariables(current.body + '\n' + current.negativePrompt, [
      { name: 'noise', lastValue: 'grain' },
    ]);
    const initial = promptDraft(current);
    const edits = promptEdits({ ...initial, negativePrompt: '  No {{noise|blur}}  ' }, 'Untitled', initial);

    const saved = mergePromptEdit(current, edits, 2);
    expect(saved.negativePrompt).toBe('No {{noise|blur}}');
    expect(saved.variables.find((v) => v.name === 'noise')).toMatchObject({ defaultValue: 'blur', lastValue: 'grain' });
    expect(saved.versions?.[0]).toMatchObject({ negativePrompt: current.negativePrompt });
  });
});
