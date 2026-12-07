/** Export / import helpers shared by options + background. */
import {
  getPrompts, getFolders, getSettings, normalizeUsage, updateLibrary,
} from './store';
import {
  DEFAULT_ALLOWED_HOSTS, MAX_VERSIONS,
  type BackupFile, type Folder, type ImageParam, type Prompt, type Settings,
} from './types';
import { variableSource } from './assemble';
import { wouldCycle } from './folders';
import { uuid } from './id';
import { sendToBackground } from './messaging';
import { mergeVariables } from './variables';

const MAX_IMPORT_PROMPTS = 10_000;
const MAX_IMPORT_FOLDERS = 1_000;
export const MAX_BACKUP_BYTES = 32 * 1024 * 1024;

export class BackupImportError extends Error {
  constructor(readonly key: 'opt.backup.invalidFile' | 'opt.backup.fileTooLarge') {
    super(key);
  }
}

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return raw !== null && typeof raw === 'object' && !Array.isArray(raw);
}

function hasText(raw: unknown): raw is Record<string, unknown> & Pick<Prompt, 'title' | 'body'> {
  return isRecord(raw) && typeof raw.title === 'string' && typeof raw.body === 'string';
}

function hasPromptFields(raw: unknown): raw is Record<string, unknown> & Pick<Prompt, 'id' | 'title' | 'body'> {
  return hasText(raw) && typeof raw.id === 'string' && raw.id.trim().length > 0;
}

function records(raw: unknown): Record<string, unknown>[] {
  return Array.isArray(raw) ? raw.filter(isRecord) : [];
}

function strings(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((value): value is string => typeof value === 'string') : [];
}

function stringOrNull(raw: unknown): string | null {
  return typeof raw === 'string' ? raw : null;
}

function isTimestamp(raw: unknown): raw is number {
  return typeof raw === 'number' && raw >= 0 && raw <= 8.64e15;
}

function normalizeContent(raw: Record<string, unknown>) {
  return {
    kind: raw.kind === 'image' || raw.kind === 'video' ? raw.kind : 'general',
    negativePrompt: stringOrNull(raw.negativePrompt),
    negativeStyle: raw.negativeStyle === 'mj' ? 'mj' : 'label',
    params: records(raw.params).flatMap((param): ImageParam[] => {
      if (typeof param.id !== 'string' || typeof param.token !== 'string') return [];
      return [{
        id: param.id,
        label: stringOrNull(param.label) ?? param.token,
        token: param.token,
        control: param.control === 'select' || param.control === 'number' || param.control === 'toggle'
          ? param.control : 'text',
        value: stringOrNull(param.value) ?? '',
        options: Array.isArray(param.options) ? strings(param.options) : undefined,
        enabled: param.enabled === true,
      }];
    }),
    references: records(raw.references).flatMap((ref) =>
      typeof ref.id === 'string' && typeof ref.url === 'string'
        ? [{ id: ref.id, url: ref.url, note: stringOrNull(ref.note) ?? undefined }]
        : [],
    ),
  } satisfies Pick<Prompt, 'kind' | 'negativePrompt' | 'negativeStyle' | 'params' | 'references'>;
}

export function normalizePrompt(raw: unknown, now = Date.now()): Prompt | null {
  if (!hasPromptFields(raw)) return null;
  const createdAt = isTimestamp(raw.createdAt) ? raw.createdAt : now;
  const prompt: Prompt = {
    id: raw.id,
    title: raw.title,
    body: raw.body,
    ...normalizeContent(raw),
    variables: [],
    folderId: stringOrNull(raw.folderId) || null,
    tags: strings(raw.tags),
    memo: stringOrNull(raw.memo),
    sourceUrl: stringOrNull(raw.sourceUrl),
    favorite: raw.favorite === true,
    presets: records(raw.presets).flatMap((preset) => {
      if (typeof preset.name !== 'string' || !isRecord(preset.values)) return [];
      const values = Object.fromEntries(Object.entries(preset.values)
        .filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
      return [{ name: preset.name, values }];
    }),
    versions: Array.isArray(raw.versions)
      ? raw.versions.slice(0, MAX_VERSIONS).flatMap((version) => {
        if (!hasText(version) || !isTimestamp(version.at)) return [];
        return [{ at: version.at, title: version.title, body: version.body, ...normalizeContent(version) }];
      })
      : undefined,
    createdAt,
    updatedAt: isTimestamp(raw.updatedAt) ? raw.updatedAt : createdAt,
    ...normalizeUsage(raw.useCount, raw.lastUsedAt),
  };
  const remembered = records(raw.variables).flatMap((variable) =>
    typeof variable.name === 'string' ? [{ name: variable.name, lastValue: stringOrNull(variable.lastValue) }] : [],
  );
  prompt.variables = mergeVariables(variableSource(prompt), remembered);
  return prompt;
}

function normalizeSettings(raw: unknown): Partial<Settings> {
  if (!isRecord(raw)) return {};
  const {
    floatingButton, lastBackupAt, defaultFolderId, insertionMode, rememberVariableValues,
    theme, language, onboardingCompletedAt, allowedHosts, popupMode,
  } = raw;
  const settings: Partial<Settings> = {};
  if (typeof floatingButton === 'boolean') settings.floatingButton = floatingButton;
  if (lastBackupAt === null || isTimestamp(lastBackupAt)) settings.lastBackupAt = lastBackupAt;
  if (defaultFolderId === null || typeof defaultFolderId === 'string') settings.defaultFolderId = defaultFolderId;
  if (insertionMode === 'auto' || insertionMode === 'clipboard-fallback') settings.insertionMode = insertionMode;
  if (typeof rememberVariableValues === 'boolean') settings.rememberVariableValues = rememberVariableValues;
  if (theme === 'system' || theme === 'light' || theme === 'dark') settings.theme = theme;
  if (language === 'system' || language === 'ko' || language === 'en' || language === 'ja' || language === 'zh') {
    settings.language = language;
  }
  if (onboardingCompletedAt === null || isTimestamp(onboardingCompletedAt)) {
    settings.onboardingCompletedAt = onboardingCompletedAt;
  }
  if (Array.isArray(allowedHosts)) {
    const requested = new Set(allowedHosts);
    settings.allowedHosts = DEFAULT_ALLOWED_HOSTS.filter((host) => requested.has(host));
  }
  if (popupMode === 'default' || popupMode === 'panel' || popupMode === 'window') settings.popupMode = popupMode;
  return settings;
}

function mergeFolders(existing: Folder[], incoming: Folder[]): Map<string, Folder> {
  const merged = new Map(existing.map((folder) => [folder.id, folder]));
  const added = new Map<string, Folder>();
  for (const folder of incoming) {
    if (merged.has(folder.id)) continue;
    const copy = { ...folder };
    merged.set(copy.id, copy);
    added.set(copy.id, copy);
  }
  for (const folder of added.values()) {
    if (folder.parentId !== null && !merged.has(folder.parentId)) folder.parentId = null;
  }

  // Visit each parent chain once, including local folders that point into the import.
  const checked = new Set<string>();
  for (const folder of added.values()) {
    const chain: Folder[] = [];
    let current: Folder | undefined = folder;
    while (current && !checked.has(current.id)) {
      chain.push(current);
      checked.add(current.id);
      current = current.parentId === null ? undefined : merged.get(current.parentId);
    }
    if (!current) continue;
    const repeatedId = current.id;
    const cycleStart = chain.findIndex((node) => node.id === repeatedId);
    if (cycleStart === -1) continue;
    const cycle = chain.slice(cycleStart);
    const edge = cycle.find((node) => added.has(node.id));
    if (edge && wouldCycle(cycle, edge.id, edge.parentId)) edge.parentId = null;
  }
  return merged;
}

function readBackup(raw: unknown) {
  if (!isRecord(raw) || raw.app !== 'snapprompt') throw new BackupImportError('opt.backup.invalidFile');
  const prompts: unknown[] = Array.isArray(raw.prompts) ? raw.prompts : [];
  const folders: unknown[] = Array.isArray(raw.folders) ? raw.folders : [];
  return { prompts, folders, settings: raw.settings };
}

/** Only valid prompts within the import limit can conflict with local IDs. */
export function countImportConflicts(raw: unknown, ids: Set<string>): number {
  const { prompts } = readBackup(raw);
  return prompts.slice(0, MAX_IMPORT_PROMPTS).filter((p) => hasPromptFields(p) && ids.has(p.id)).length;
}

export async function buildBackup(): Promise<BackupFile> {
  const [prompts, folders, settings] = await Promise.all([
    getPrompts(), getFolders(), getSettings(),
  ]);
  return {
    version: 1,
    app: 'snapprompt',
    exportedAt: Date.now(),
    prompts,
    folders,
    settings,
  };
}

export type ImportStrategy = 'skip' | 'overwrite' | 'duplicate';

export interface ImportResult {
  added: number;
  overwritten: number;
  skipped: number;
  invalid: number;
}

export async function importBackup(
  raw: unknown,
  strategy: ImportStrategy,
): Promise<ImportResult> {
  const file = readBackup(raw);
  const now = Date.now();
  const incomingPrompts = file.prompts.slice(0, MAX_IMPORT_PROMPTS)
    .map((prompt) => normalizePrompt(prompt, now)).filter((prompt) => prompt !== null);
  const incomingFolders = new Map<string, Folder>();
  for (const folder of file.folders.slice(0, MAX_IMPORT_FOLDERS)) {
    if (!isRecord(folder) || typeof folder.id !== 'string' || !folder.id || typeof folder.name !== 'string') continue;
    if (incomingFolders.has(folder.id)) continue;
    incomingFolders.set(folder.id, {
      id: folder.id,
      name: folder.name,
      parentId: stringOrNull(folder.parentId) || null,
      createdAt: isTimestamp(folder.createdAt) ? folder.createdAt : now,
      order: typeof folder.order === 'number' && Number.isFinite(folder.order) ? folder.order : 0,
      packId: stringOrNull(folder.packId) ?? undefined,
    });
  }
  const settingsPatch = normalizeSettings(file.settings);
  const result: ImportResult = {
    added: 0, overwritten: 0, skipped: 0,
    invalid: file.prompts.length - incomingPrompts.length + file.folders.length - incomingFolders.size,
  };
  let popupModeChanged = false;

  await updateLibrary(({ prompts, folders, settings }) => {
    const mergedFolders = mergeFolders(folders, [...incomingFolders.values()]);
    const byId = new Map(prompts.map((p) => [p.id, p]));
    const imported = new Map<string, Prompt>();
    for (const incoming of incomingPrompts) {
      let next = incoming.folderId !== null && !mergedFolders.has(incoming.folderId)
        ? { ...incoming, folderId: null }
        : incoming;
      if (byId.has(incoming.id)) {
        if (strategy === 'skip') { result.skipped++; continue; }
        if (strategy === 'overwrite') result.overwritten++;
        else {
          next = { ...next, id: uuid() };
          result.added++;
        }
      } else {
        result.added++;
      }
      byId.set(next.id, next);
      imported.set(next.id, next);
    }

    const nextSettings = { ...settings, ...settingsPatch };
    if (settingsPatch.defaultFolderId != null && !mergedFolders.has(settingsPatch.defaultFolderId)) {
      nextSettings.defaultFolderId = null;
    }
    popupModeChanged = nextSettings.popupMode !== settings.popupMode;
    return {
      prompts: [...byId.values()],
      importedUsage: [...imported.values()],
      folders: mergedFolders.size > folders.length ? [...mergedFolders.values()] : undefined,
      settings: Object.keys(settingsPatch).length ? nextSettings : undefined,
    };
  });

  if (popupModeChanged) {
    const response = await sendToBackground({ type: 'SET_POPUP_MODE' });
    if (!response.ok) console.warn('SnapPrompt: could not sync the toolbar mode', response.error);
  }
  return result;
}

export function downloadBackup(file: BackupFile): void {
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const d = new Date(file.exportedAt);
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  a.href = url;
  a.download = `snapprompt-backup-${stamp}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
