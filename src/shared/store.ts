/**
 * Storage abstraction over chrome.storage.local.
 * - Typed getters/setters per entity
 * - onChanged subscription helper
 * - schema migration hook
 */
import {
  STORAGE_KEYS,
  DEFAULT_SETTINGS,
  DEFAULT_ALLOWED_HOSTS,
  SCHEMA_VERSION,
  MAX_SNAPSHOTS,
  MAX_VERSIONS,
  MAX_INSERTIONS,
  type Prompt,
  type Folder,
  type Settings,
  type Snapshot,
  type Meta,
  type PromptVersion,
  type InsertionRecord,
} from './types';

type Area = chrome.storage.StorageArea;

function area(): Area {
  return chrome.storage.local;
}

async function getRaw<T>(key: string, fallback: T): Promise<T> {
  const res = await area().get(key);
  return (res[key] as T) ?? fallback;
}

export class StorageQuotaError extends Error {
  override name = 'StorageQuotaError';
}

export function storageErrorKey(error: unknown): 'common.storageFull' | 'common.storageFailed' {
  return error instanceof StorageQuotaError ? 'common.storageFull' : 'common.storageFailed';
}

async function setRaw(entries: Record<string, unknown>): Promise<void> {
  try {
    await area().set(entries);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/quota/i.test(message)) throw new StorageQuotaError(message, { cause: error });
    throw error;
  }
}

let pendingWrite: Promise<unknown> = Promise.resolve();

function write<T>(work: () => Promise<T>): Promise<T> {
  const next = pendingWrite.then(async (): Promise<T> =>
    // Extension pages and the worker share the storage lock.
    globalThis.location?.protocol === 'chrome-extension:'
      ? await navigator.locks.request('snapprompt:storage', work)
      : work(),
  );
  pendingWrite = next.catch(() => {});
  return next;
}

/* ---------- Prompts ---------- */

type Usage = Record<string, { count: number; lastUsedAt: number | null }>;
type StoredPrompt = Omit<Prompt, 'useCount' | 'lastUsedAt'> & Partial<Pick<Prompt, 'useCount' | 'lastUsedAt'>>;

function withoutUsage({ useCount, lastUsedAt, ...prompt }: StoredPrompt): StoredPrompt {
  return prompt;
}

function mergeUsage(prompts: StoredPrompt[], usage: Usage, legacy: boolean): Prompt[] {
  return prompts.map((prompt) => {
    const stats = Object.hasOwn(usage, prompt.id) ? usage[prompt.id] : undefined;
    return {
      ...prompt,
      useCount: stats?.count ?? (legacy ? prompt.useCount ?? 0 : 0),
      lastUsedAt: stats ? stats.lastUsedAt : legacy ? prompt.lastUsedAt ?? null : null,
    };
  });
}

export function normalizeUsage(useCount: unknown, lastUsedAt: unknown): Pick<Prompt, 'useCount' | 'lastUsedAt'> {
  return {
    useCount: typeof useCount === 'number' && Number.isSafeInteger(useCount) && useCount >= 0 ? useCount : 0,
    lastUsedAt: typeof lastUsedAt === 'number' && lastUsedAt >= 0 && lastUsedAt <= 8.64e15 ? lastUsedAt : null,
  };
}

function usageEntries(prompts: StoredPrompt[]): Usage {
  return Object.fromEntries(prompts.flatMap((p) => {
    const { useCount: count, lastUsedAt } = normalizeUsage(p.useCount, p.lastUsedAt);
    return count || lastUsedAt !== null ? [[p.id, { count, lastUsedAt }] as const] : [];
  }));
}

function readPrompts(entries: Record<string, unknown>): StoredPrompt[] {
  return (entries[STORAGE_KEYS.prompts] as StoredPrompt[] | undefined) ?? [];
}

function readUsage(entries: Record<string, unknown>): Usage {
  return (entries[STORAGE_KEYS.usage] as Usage | undefined) ?? {};
}

function schemaOf(entries: Record<string, unknown>): number {
  return (entries[STORAGE_KEYS.meta] as Meta | undefined)?.schemaVersion ?? 0;
}

export async function getPrompts(): Promise<Prompt[]> {
  const entries = await area().get([STORAGE_KEYS.prompts, STORAGE_KEYS.usage, STORAGE_KEYS.meta]);
  return mergeUsage(readPrompts(entries), readUsage(entries), schemaOf(entries) < 3);
}

type Library = { prompts: Prompt[]; folders: Folder[]; settings: Settings };
type LibraryUpdate = Partial<Library> & { importedUsage?: Prompt[] };

/** Build a batch from the latest library and commit its affected keys together. */
export function updateLibrary(update: (current: Library) => LibraryUpdate | Promise<LibraryUpdate>): Promise<void> {
  return write(async () => {
    const entries = await area().get([
      STORAGE_KEYS.prompts, STORAGE_KEYS.usage, STORAGE_KEYS.folders, STORAGE_KEYS.settings, STORAGE_KEYS.meta,
    ]);
    const patch = migrationPatch(entries);
    const migrated = { ...entries, ...patch };
    const usage = readUsage(migrated);
    const prompts = mergeUsage(readPrompts(migrated), usage, false);
    const folders = (migrated[STORAGE_KEYS.folders] as Folder[] | undefined) ?? [];
    const settings = { ...DEFAULT_SETTINGS, ...(migrated[STORAGE_KEYS.settings] as Partial<Settings> | undefined) };
    const next = await update({ prompts, folders, settings });
    if (next.prompts) {
      const ids = new Set(next.prompts.map((p) => p.id));
      const nextUsage = Object.fromEntries(Object.entries(usage).filter(([id]) => ids.has(id)));
      const imported = next.importedUsage?.filter((p) => ids.has(p.id)) ?? [];
      for (const p of imported) delete nextUsage[p.id];
      if (imported.length || Object.keys(nextUsage).length !== Object.keys(usage).length) {
        patch[STORAGE_KEYS.usage] = { ...nextUsage, ...usageEntries(imported) };
      }
      patch[STORAGE_KEYS.prompts] = next.prompts.map(withoutUsage);
    }
    if (next.folders) patch[STORAGE_KEYS.folders] = next.folders;
    if (next.settings) patch[STORAGE_KEYS.settings] = next.settings;
    if (Object.keys(patch).length) await setRaw(patch);
  });
}

export function setPrompts(update: Prompt[] | ((prompts: Prompt[]) => Prompt[])): Promise<void> {
  return updateLibrary(({ prompts }) => ({ prompts: typeof update === 'function' ? update(prompts) : update }));
}

type PromptPatch = Partial<Omit<Prompt, 'id'>>;

/** Apply a patch to an existing prompt under the storage lock. */
export async function patchPrompt(id: string, patch: PromptPatch | ((current: Prompt) => PromptPatch)): Promise<boolean> {
  let found = false;
  await updateLibrary(({ prompts }) => {
    const index = prompts.findIndex((p) => p.id === id);
    if (index < 0) return {};
    found = true;
    const current = prompts[index];
    const changes = typeof patch === 'function' ? patch(current) : patch;
    if (changes === current || Object.keys(changes).length === 0) return {};
    prompts[index] = { ...current, ...changes, id };
    return { prompts };
  });
  return found;
}

export function upsertPrompt(prompt: Prompt): Promise<void> {
  return write(async () => {
    const entries = await area().get([STORAGE_KEYS.prompts, STORAGE_KEYS.meta]);
    const legacy = schemaOf(entries) < 3;
    const prompts = readPrompts(entries).map((p) =>
      !legacy && ('useCount' in p || 'lastUsedAt' in p) ? withoutUsage(p) : p,
    );
    const idx = prompts.findIndex((p) => p.id === prompt.id);
    const next = withoutUsage(prompt);
    if (idx >= 0) {
      // An edit can arrive while install migration is pending.
      if (legacy) {
        next.useCount = prompts[idx].useCount;
        next.lastUsedAt = prompts[idx].lastUsedAt;
      }
      prompts[idx] = next;
    } else {
      prompts.unshift(next);
    }
    await setRaw({ [STORAGE_KEYS.prompts]: prompts });
  });
}

export function deletePrompt(id: string): Promise<void> {
  return setPrompts((prompts) => prompts.filter((p) => p.id !== id));
}

export function recordUsage(id: string): Promise<void> {
  return write(async () => {
    await migrateSchema();
    const entries = await area().get([STORAGE_KEYS.prompts, STORAGE_KEYS.usage]);
    if (!readPrompts(entries).some((p) => p.id === id)) return;
    const usage = readUsage(entries);
    const count = Object.hasOwn(usage, id) ? usage[id].count : 0;
    await setRaw({ [STORAGE_KEYS.usage]: { ...usage, [id]: { count: count + 1, lastUsedAt: Date.now() } } });
  });
}

/* ---------- History: edit versions (Round D) ---------- */

/** Snapshot a prompt's current editable content as a version entry. */
export function makeVersion(p: Pick<Prompt,
  'title' | 'body' | 'kind' | 'negativePrompt' | 'negativeStyle' | 'params' | 'references'>,
  at: number,
): PromptVersion {
  return {
    at,
    title: p.title,
    body: p.body,
    kind: p.kind,
    negativePrompt: p.negativePrompt,
    negativeStyle: p.negativeStyle,
    params: p.params,
    references: p.references,
  };
}

/** True when the editable content of two prompts/versions differs. */
export function contentChanged(
  a: Pick<Prompt, 'title' | 'body' | 'negativePrompt' | 'kind' | 'params' | 'references' | 'negativeStyle'>,
  b: Pick<Prompt, 'title' | 'body' | 'negativePrompt' | 'kind' | 'params' | 'references' | 'negativeStyle'>,
): boolean {
  const norm = (p: typeof a) => JSON.stringify({
    title: p.title, body: p.body, kind: p.kind ?? 'general',
    negativePrompt: p.negativePrompt ?? '', negativeStyle: p.negativeStyle ?? 'label',
    params: p.params ?? [], references: p.references ?? [],
  });
  return norm(a) !== norm(b);
}

/** Prepend a version, dropping the oldest beyond MAX_VERSIONS. */
export function pushVersion(versions: PromptVersion[] | undefined, v: PromptVersion): PromptVersion[] {
  return [v, ...(versions ?? [])].slice(0, MAX_VERSIONS);
}

/* ---------- History: insertion log (Round D) ---------- */

export async function getInsertions(): Promise<InsertionRecord[]> {
  const stored = await getRaw<InsertionRecord[]>(STORAGE_KEYS.insertions, []);
  if (!Array.isArray(stored)) return [];
  return stored.flatMap((entry): InsertionRecord[] => {
    if (!entry || typeof entry !== 'object') return [];
    const { id, promptId, at, title, text, values, host } = entry;
    if (typeof id !== 'string' || typeof promptId !== 'string' || typeof at !== 'number' || typeof text !== 'string') return [];
    return [{
      id, promptId, at, text,
      title: typeof title === 'string' ? title : '',
      host: typeof host === 'string' ? host : undefined,
      values: values && typeof values === 'object' && !Array.isArray(values)
        ? Object.fromEntries(Object.entries(values).filter(([, value]) => typeof value === 'string'))
        : {},
    }];
  });
}

export async function addInsertion(rec: InsertionRecord): Promise<void> {
  return write(async () => {
    const list = await getRaw<InsertionRecord[]>(STORAGE_KEYS.insertions, []);
    const previous = Array.isArray(list) ? list : [];
    await setRaw({ [STORAGE_KEYS.insertions]: [rec, ...previous].slice(0, MAX_INSERTIONS) });
  });
}

export async function clearInsertions(): Promise<void> {
  await write(() => setRaw({ [STORAGE_KEYS.insertions]: [] }));
}

/* ---------- Folders ---------- */

export async function getFolders(): Promise<Folder[]> {
  return getRaw<Folder[]>(STORAGE_KEYS.folders, []);
}

export function setFolders(update: Folder[] | ((folders: Folder[]) => Folder[])): Promise<void> {
  return write(async () => {
    const folders = typeof update === 'function' ? update(await getFolders()) : update;
    await setRaw({ [STORAGE_KEYS.folders]: folders });
  });
}

/* ---------- Settings ---------- */

export async function getSettings(): Promise<Settings> {
  const stored = await getRaw<Partial<Settings>>(STORAGE_KEYS.settings, {});
  return { ...DEFAULT_SETTINGS, ...stored };
}

export type SettingsUpdate = Partial<Settings> | ((settings: Settings) => Partial<Settings>);

export function setSettings(update: SettingsUpdate): Promise<Settings> {
  return write(async () => {
    const current = await getSettings();
    const patch = typeof update === 'function' ? update(current) : update;
    const next = { ...current, ...patch };
    await setRaw({ [STORAGE_KEYS.settings]: next });
    return next;
  });
}

/* ---------- Snapshots ---------- */

export async function getSnapshots(): Promise<Snapshot[]> {
  return getRaw<Snapshot[]>(STORAGE_KEYS.snapshots, []);
}

function compactSnapshot(snapshot: Snapshot): Snapshot {
  return { ...snapshot, prompts: snapshot.prompts.map(({ versions, ...prompt }) => prompt) };
}

async function captureSnapshot(snapshots: Snapshot[]): Promise<void> {
  const [prompts, folders] = await Promise.all([getPrompts(), getFolders()]);
  const snap = compactSnapshot({ createdAt: Date.now(), prompts, folders });
  const next = [snap, ...snapshots].slice(0, MAX_SNAPSHOTS);
  try {
    await setRaw({ [STORAGE_KEYS.snapshots]: next });
  } catch (error) {
    if (!(error instanceof StorageQuotaError)) throw error;
    if (next.length === 1) return;
    try {
      await setRaw({ [STORAGE_KEYS.snapshots]: next.slice(0, -1) });
    } catch (retryError) {
      if (!(retryError instanceof StorageQuotaError)) throw retryError;
    }
  }
}

/** Capture a snapshot of the current data, keeping at most MAX_SNAPSHOTS. */
export function takeSnapshot(): Promise<void> {
  return write(async () => captureSnapshot(await getSnapshots()));
}

/** Take a rollback snapshot if the newest one is older than ~a day. */
export async function maybeSnapshot(): Promise<void> {
  try {
    await write(async () => {
      const snaps = await getSnapshots();
      if (Date.now() - (snaps[0]?.createdAt ?? 0) > 24 * 60 * 60 * 1000) {
        await captureSnapshot(snaps);
      }
    });
  } catch (error) {
    console.warn('SnapPrompt: could not take a rollback snapshot', error);
  }
}

export async function restoreSnapshot(createdAt: number): Promise<boolean> {
  let restored = false;
  await updateLibrary(async ({ prompts }) => {
    const snap = (await getSnapshots()).find((s) => s.createdAt === createdAt);
    if (!snap) return {};
    const current = new Map(prompts.map((p) => [p.id, p]));
    restored = true;
    return {
      prompts: snap.prompts.map((p) => current.has(p.id) ? { ...p, versions: current.get(p.id)?.versions } : p),
      folders: snap.folders,
      importedUsage: snap.prompts.filter((p) => !current.has(p.id)),
    };
  });
  return restored;
}

/* ---------- Meta / migration ---------- */

export function ensureSchema(): Promise<void> {
  return write(migrateSchema);
}

function migrationPatch(entries: Record<string, unknown>): Record<string, unknown> {
  const from = schemaOf(entries);
  if (from >= SCHEMA_VERSION) return {};
  const patch: Record<string, unknown> = {
    [STORAGE_KEYS.meta]: { schemaVersion: SCHEMA_VERSION },
    [STORAGE_KEYS.usage]: usageEntries(readPrompts(entries)),
  };
  // v2: blacklist (disabledHosts) → allowlist (allowedHosts); drop downloads/alarms-era fields.
  if (from < 2 && entries[STORAGE_KEYS.settings]) {
    const raw = { ...(entries[STORAGE_KEYS.settings] as Record<string, unknown>) };
    if (!Array.isArray(raw.allowedHosts)) raw.allowedHosts = [...DEFAULT_ALLOWED_HOSTS];
    delete raw.disabledHosts;
    delete raw.backupFrequency;
    patch[STORAGE_KEYS.settings] = raw;
  }
  return patch;
}

async function migrateSchema(): Promise<void> {
  const meta = await getRaw<Meta | null>(STORAGE_KEYS.meta, null);
  if ((meta?.schemaVersion ?? 0) >= SCHEMA_VERSION) return;
  const entries = await area().get([STORAGE_KEYS.meta, STORAGE_KEYS.prompts, STORAGE_KEYS.settings]);
  const patch = migrationPatch(entries);
  if (!Object.keys(patch).length) return;
  // Keep the prompt array out of this write so a content-script edit can proceed during migration.
  try {
    await setRaw(patch);
  } catch (error) {
    if (!(error instanceof StorageQuotaError)) throw error;
    const snapshots = await getSnapshots();
    if (!snapshots.some((s) => s.prompts.some((p) => p.versions?.length))) throw error;
    await setRaw({ ...patch, [STORAGE_KEYS.snapshots]: snapshots.map(compactSnapshot) });
  }
}

/* ---------- UI preferences ---------- */

export function getPickerShortcutNudgeDismissed(): Promise<boolean> {
  return getRaw(STORAGE_KEYS.pickerShortcutNudgeDismissed, false);
}

export function dismissPickerShortcutNudge(): Promise<void> {
  return setRaw({ [STORAGE_KEYS.pickerShortcutNudgeDismissed]: true });
}

/* ---------- onChanged subscription ---------- */

export type StoreListener = () => void;

/** Subscribe to any SnapPrompt data change. Returns an unsubscribe fn. */
export function subscribe(listener: StoreListener, key?: typeof STORAGE_KEYS[keyof typeof STORAGE_KEYS]): () => void {
  const keys: readonly string[] = key ? [key] : Object.values(STORAGE_KEYS);
  const handler = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ) => {
    if (areaName !== 'local') return;
    if (Object.keys(changes).some((k) => keys.includes(k))) listener();
  };
  chrome.storage.onChanged.addListener(handler);
  return () => chrome.storage.onChanged.removeListener(handler);
}
