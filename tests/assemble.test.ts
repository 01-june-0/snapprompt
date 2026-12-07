import { expect, it } from 'vitest';
import { assemblePrompt, synthPrompt } from '@/shared/assemble';
import type { ImageParam } from '@shared/types';

const params: ImageParam[] = [
  { id: 'ratio', label: 'Ratio', token: '--ar {}', control: 'select', value: '16:9', enabled: true },
  { id: 'fast', label: 'Fast', token: '--fast {}', control: 'toggle', value: 'true', enabled: true },
  { id: 'seed', label: 'Seed', token: '--seed', control: 'number', value: '   ', enabled: true },
  { id: 'quality', label: 'Quality', token: '--quality', control: 'number', value: '2', enabled: false },
];

it.each([undefined, 'general'] as const)('preserves whitespace for kind %s and only substitutes variables', (kind) => {
  const prompt = synthPrompt({
    kind,
    body: '  paint {{subject}}\n',
    references: [{ id: 'ref', url: 'https://example.com/ref.png' }],
    params,
    negativePrompt: 'blur',
  });

  expect(assemblePrompt(prompt, { subject: 'a fox' })).toBe('  paint a fox\n');
});

it.each([
  ['image', 'mj', ' --no blur'],
  ['video', 'label', '\nNegative prompt: blur'],
] as const)('assembles a %s prompt with %s negative style', (kind, negativeStyle, suffix) => {
  const prompt = synthPrompt({
    kind,
    body: '  paint {{subject}}  ',
    references: [
      { id: 'a', url: ' https://example.com/a.png ' },
      { id: 'b', url: 'https://example.com/b.png' },
    ],
    params,
    negativePrompt: ' {{unwanted|noise}} ',
    negativeStyle,
  });

  expect(assemblePrompt(prompt, { subject: 'a fox', unwanted: 'blur' })).toBe(
    `https://example.com/a.png https://example.com/b.png paint a fox --ar 16:9 --fast${suffix}`,
  );
});
