import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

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
