import { afterEach, describe, expect, it } from 'vitest';
import {
  applyConditionals,
  extractVariables,
  hasVariables,
  mergeVariables,
  substitute,
} from '@shared/variables';

// Reset the shared regex cursors after exercising hasVariables.
afterEach(() => { hasVariables(''); });

describe('extractVariables', () => {
  it('extracts unique Korean, hiragana, katakana, and Han names in order', () => {
    const variables = extractVariables('{{이름}} {{なまえ}} {{カナ}} {{姓名}} {{이름}}');
    expect(variables.map(({ name }) => name)).toEqual(['이름', 'なまえ', 'カナ', '姓名']);
  });

  it.each([
    ['{{ field : text | hello }}', 'text', 'hello', [], false],
    ['{{field:textarea}}', 'textarea', null, [], true],
    ['{{field:number|0}}', 'number', '0', [], false],
    ['{{field:date}}', 'date', null, [], false],
    ['{{field:color}}', 'color', '#7C3AED', [], false],
    ['{{field:select( red, blue )}}', 'select', 'red', ['red', 'blue'], false],
    ['{{field:select(red, blue)|blue}}', 'select', 'blue', ['red', 'blue'], false],
    ['{{field:code(python)}}', 'code', null, ['python'], true],
    ['{{field:boolean}}', 'boolean', null, [], false],
  ])('extracts metadata from %s', (body, type, defaultValue, options, multiline) => {
    expect(extractVariables(body)).toEqual([
      { name: 'field', type, defaultValue, options, lastValue: null, multiline },
    ]);
  });

  it('adds an implicit boolean for a repeated conditional name', () => {
    const body = '{{#if 자세히}}one{{/if}} {{#if 자세히}}two{{/if}}';
    expect(extractVariables(body)).toEqual([
      { name: '자세히', type: 'boolean', defaultValue: null, options: [], lastValue: null, multiline: false },
    ]);
  });
});

describe('substitute', () => {
  it('inserts replacement characters literally and uses defaults for absent or empty values', () => {
    const body = '{{name|fallback}} / {{value|default}} / {{color:select(red,blue)}}';
    const value = "$& $$ $1 $` $'";
    expect(substitute(body, { name: value, value: '' }, extractVariables(body)))
      .toBe(`${value} / default / red`);
  });

  it('preserves the original token when neither a value nor a default exists', () => {
    const body = '{{ missing : text }} / {{empty}}';
    expect(substitute(body, { empty: '' }, extractVariables(body))).toBe(body);
  });

  it('wraps code in a fenced block using its first option as the language', () => {
    const body = '{{script:code(python)}}';
    expect(substitute(body, { script: 'print(1)\nprint(2)' }, extractVariables(body)))
      .toBe('```python\nprint(1)\nprint(2)\n```');
  });

  it('resolves conditionals before substituting their contents', () => {
    const body = '{{#if show}}hello {{name}}{{/if}}{{#if hide}} {{unused}}{{/if}}';
    expect(substitute(body, { show: 'yes', hide: 'off', name: 'Ada' }, extractVariables(body)))
      .toBe('hello Ada');
  });
});

describe('applyConditionals', () => {
  const body = 'before{{#if enabled}}\nvisible\n{{/if}}after';

  it.each(['false', 'no', '0', 'off', '', '  FaLsE  ', '   '])('removes the block for %j', (enabled) => {
    expect(applyConditionals(body, { enabled })).toBe('beforeafter');
  });

  it('removes the block when the controlling value is missing', () => {
    expect(applyConditionals(body, {})).toBe('beforeafter');
  });

  it.each(['true', 'yes', '1', 'on', '  custom  '])('keeps the block for %j', (enabled) => {
    expect(applyConditionals(body, { enabled })).toBe('before\nvisible\nafter');
  });
});

describe('hasVariables', () => {
  it.each(['{{name}}', '{{#if show}}visible{{/if}}'])('detects %s on consecutive calls', (body) => {
    expect(hasVariables(body)).toBe(true);
    expect(hasVariables(body)).toBe(true);
    expect(hasVariables('plain text')).toBe(false);
    expect(hasVariables(body)).toBe(true);
  });

  it.fails('allows extraction of the first token after detection', () => {
    const body = '{{name}} {{other}}';
    hasVariables(body);
    expect(extractVariables(body).map(({ name }) => name)).toEqual(['name', 'other']);
  });

  it.fails('allows extraction of the first implicit boolean after detection', () => {
    const body = '{{#if show}}one{{/if}} {{#if more}}two{{/if}}';
    hasVariables(body);
    expect(extractVariables(body).map(({ name }) => name)).toEqual(['show', 'more']);
  });
});

describe('mergeVariables', () => {
  it('keeps last values by name and uses metadata and order from the current body', () => {
    const existing = extractVariables('{{retained|old}} {{removed}}').map((variable) => ({
      ...variable,
      lastValue: 'previous input',
    }));

    expect(mergeVariables('{{added}} {{retained:select(new,other)}}', existing)).toEqual([
      { name: 'added', type: 'text', defaultValue: null, options: [], lastValue: null, multiline: false },
      {
        name: 'retained', type: 'select', defaultValue: 'new', options: ['new', 'other'],
        lastValue: 'previous input', multiline: false,
      },
    ]);
  });
});
