import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { folderPath } from '@shared/folders';
import { locale } from '@shared/i18n';
import { buildPack, hasStarterPack, STARTER_PACKS } from '@shared/starterpacks';

const source = readFileSync(new URL('../src/shared/i18n.ts', import.meta.url), 'utf8');

function catalogKeys(locale: string): string[] {
  const pattern = new RegExp(`^const ${locale}: Record<string, string> = \\{([\\s\\S]*?)^\\};`, 'm');
  const block = source.match(pattern)?.[1];
  expect(block, `${locale} catalog block`).toBeDefined();
  const keys = [...(block ?? '').matchAll(/(?:^|,)\s*'([^'\r\n]+)'\s*:/gm)].map((match) => match[1]);
  expect(keys.length, `${locale} catalog key count`).toBeGreaterThan(0);
  return [...new Set(keys)].sort();
}

it.each(['en', 'ja', 'zh'])('%s has exactly the same catalog keys as ko', (locale) => {
  expect(catalogKeys(locale)).toEqual(catalogKeys('ko'));
});

it('localizes uncategorized and missing folder labels', () => {
  const previous = locale.value;
  try {
    locale.value = 'ja';
    expect(folderPath([], null)).toBe('未分類');
    expect(folderPath([], 'missing')).toBe('未分類');
  } finally {
    locale.value = previous;
  }
});

it('identifies renamed and legacy starter packs independently of the active locale', () => {
  const pack = STARTER_PACKS.find(({ id }) => id === 'image')!;
  const { folder } = buildPack(pack, 'Renamed');
  expect(folder.packId).toBe(pack.id);
  expect(hasStarterPack([folder], pack.id)).toBe(true);
  for (const name of ['이미지 생성', 'Image gen', '画像生成', '图像生成']) {
    expect(hasStarterPack([{ ...folder, name, packId: undefined }], pack.id)).toBe(true);
    expect(hasStarterPack([{ ...folder, name, packId: 'video' }], pack.id)).toBe(false);
  }
});
