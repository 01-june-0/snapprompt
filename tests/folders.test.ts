import { expect, it } from 'vitest';
import { folderPath, folderPathMap, wouldCycle } from '@shared/folders';
import type { Folder } from '@shared/types';

function folder(id: string, name: string, parentId: string | null = null): Folder {
  return { id, name, parentId, createdAt: 1, order: 0 };
}

it('detects an empty-string self-cycle and keeps absent parents valid', () => {
  const folders = [folder('', 'Legacy', ''), folder('root', 'Root'), folder('child', 'Child', 'root')];
  expect(wouldCycle(folders, '', '')).toBe(true);
  expect(wouldCycle(folders, '', null)).toBe(false);
  expect(wouldCycle(folders, 'root', '')).toBe(false);
  expect(wouldCycle(folders, 'root', 'child')).toBe(true);
});

it('indexes nested and orphan paths and leaves fallback labels to the caller', () => {
  const folders = [
    folder('child', 'Child', 'root'), folder('root', 'Root'), folder('orphan', 'Orphan', 'missing'),
    folder('unnamed', ''), folder('', 'Legacy'),
  ];
  expect(folderPathMap(folders)).toEqual(new Map([
    ['child', 'Root / Child'], ['root', 'Root'], ['orphan', 'Orphan'],
  ]));
});

it('keeps the existing path traversal limit for cyclic legacy folders', () => {
  const folders = [folder('a', 'A', 'b'), folder('b', 'B', 'a')];
  const paths = folderPathMap(folders);
  expect(paths.get('a')).toBe(Array.from({ length: 50 }, () => 'B / A').join(' / '));
  expect(paths.get('b')).toBe(folderPath(folders, 'b'));
});
