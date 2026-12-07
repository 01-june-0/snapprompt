import { variableSource } from './assemble';
import { contentChanged, makeVersion, pushVersion } from './store';
import type { Prompt } from './types';
import { mergeVariables } from './variables';

export function promptDraft(prompt: Prompt) {
  return {
    title: prompt.title,
    body: prompt.body,
    folderId: prompt.folderId,
    tags: prompt.tags.join(', '),
    memo: prompt.memo ?? '',
    sourceUrl: prompt.sourceUrl,
    kind: prompt.kind ?? 'general',
    negativePrompt: prompt.negativePrompt ?? '',
    negativeStyle: prompt.negativeStyle ?? 'label',
    params: prompt.params ?? [],
    references: prompt.references ?? [],
  };
}

type PromptDraft = ReturnType<typeof promptDraft>;
type EditableFields = Pick<Prompt, keyof PromptDraft>;
export type PromptEdits = Partial<EditableFields>;

export function promptEdits(draft: PromptDraft, fallbackTitle: string, opened?: PromptDraft): PromptEdits {
  const fields: EditableFields = {
    ...draft,
    title: draft.title.trim() || fallbackTitle,
    tags: draft.tags.split(',').map((tag) => tag.trim().replace(/^#/, '')).filter(Boolean),
    memo: draft.memo.trim() || null,
    negativePrompt: draft.negativePrompt.trim() || null,
  };
  if (!opened) return fields;

  // Compare the form values so trimming and legacy defaults don't count as edits.
  const keys = Object.keys(draft) as (keyof PromptDraft)[];
  return Object.fromEntries(keys
    .filter((key) => JSON.stringify(opened[key]) !== JSON.stringify(draft[key]))
    .map((key) => [key, fields[key]]));
}

export function mergePromptEdit(current: Prompt, edits: PromptEdits, at: number): Prompt {
  if (!Object.keys(edits).length) return current;
  const next = { ...current, ...edits, updatedAt: at };
  const source = variableSource(next);
  if (source !== variableSource(current)) next.variables = mergeVariables(source, current.variables);
  if (contentChanged(current, next)) {
    next.versions = pushVersion(current.versions, makeVersion(current, current.updatedAt));
  }
  return next;
}
