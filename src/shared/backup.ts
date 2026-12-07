/** Export / import helpers shared by options + background. */
import {
  getPrompts, getFolders, getSettings, updateLibrary,
} from './store';
import type { BackupFile, Prompt } from './types';
import { uuid } from './id';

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
}

export async function importBackup(
  file: BackupFile,
  strategy: ImportStrategy,
): Promise<ImportResult> {
  if (file.app !== 'snapprompt') throw new Error('SnapPrompt 백업 파일이 아니에요.');
  const result: ImportResult = { added: 0, overwritten: 0, skipped: 0 };

  await updateLibrary(({ prompts, folders, settings }) => {
    const byId = new Map(prompts.map((p) => [p.id, p]));
    const imported = new Map<string, Prompt>();
    for (const incoming of file.prompts ?? []) {
      let next = incoming;
      if (byId.has(incoming.id)) {
        if (strategy === 'skip') { result.skipped++; continue; }
        if (strategy === 'overwrite') result.overwritten++;
        else {
          next = { ...incoming, id: uuid() };
          result.added++;
        }
      } else {
        result.added++;
      }
      byId.set(next.id, next);
      imported.set(next.id, next);
    }

    const folderIds = new Set(folders.map((f) => f.id));
    return {
      prompts: [...byId.values()],
      importedUsage: [...imported.values()],
      folders: file.folders?.length ? [...folders, ...file.folders.filter((f) => !folderIds.has(f.id))] : undefined,
      settings: file.settings ? { ...settings, ...file.settings } : undefined,
    };
  });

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
