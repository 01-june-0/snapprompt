import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const entry = 'virtual:shot-data';
const { output } = await build({
  root,
  configFile: false,
  publicDir: false,
  logLevel: 'error',
  plugins: [{
    name: 'shot-data',
    resolveId: (id) => id === entry ? '\0' + id : undefined,
    load: (id) => id === '\0' + entry ? `
      export { locale, t } from '/src/shared/i18n.ts';
      export { buildSamplePrompts } from '/src/shared/samples.ts';
      export { PARAM_PACKS, buildParam } from '/src/shared/imageparams.ts';
      export { assemblePrompt, renderParam } from '/src/shared/assemble.ts';
      export { firstLine } from '/src/shared/text.ts';
    ` : undefined,
  }],
  build: { write: false, rollupOptions: { input: entry, preserveEntrySignatures: 'strict' } },
});
const { locale, t, buildSamplePrompts, PARAM_PACKS, buildParam, assemblePrompt, renderParam, firstLine } =
  await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));

const html = await readFile(new URL('../design/shots.html', import.meta.url), 'utf8');
const keys = [...new Set(Array.from(html.matchAll(/data-i18n(?:-placeholder|-title|-label)?="([^"]+)"/g), ([, key]) => key))].sort();
const midjourney = PARAM_PACKS.find((pack) => pack.id === 'midjourney');
const data = {};
for (const lang of ['ko', 'en', 'ja', 'zh']) {
  locale.value = lang;
  const copy = Object.fromEntries(keys.map((key) => {
    const value = t(key);
    if (value === key) throw new Error(`Missing shot translation: ${lang}/${key}`);
    return [key, value];
  }));
  const [summary, review, , image] = buildSamplePrompts();
  image.params = ['ar', 'version'].map((key) =>
    buildParam(midjourney.presets.find((preset) => preset.key === key), lang));
  image.params[0].value = '16:9';
  image.references = [{ url: 'https://example.com/ref-studio.jpg' }];
  image.negativeStyle = 'mj';

  const [language, code] = review.variables;
  const codeSlot = `{{${code.name}:code}}`;
  const draft = review.body.match(/^[^.。\n]+[.。]?/)[0] + '\n\n' + codeSlot;
  const bodies = [review.body, draft, codeSlot];
  data[lang] = {
    copy,
    cards: [review, image, summary].map(({ title, body, variables, tags }) =>
      ({ title, line: firstLine(body), count: variables.length, tags })),
    reviewBody: review.body,
    image: {
      body: image.body,
      reference: image.references[0].url,
      presets: midjourney.presets.map(({ label }) => label[lang]),
      params: image.params.map(({ label, token, options, value, enabled, control }) =>
        ({ label, token, options, value, preview: renderParam({ token, value, enabled, control }) })),
      negative: image.negativePrompt,
      output: assemblePrompt(image, {}),
    },
    history: bodies.map((body) => ({
      line: firstLine(body),
      output: assemblePrompt({ ...review, body, variables: [] }, {}),
    })),
    vars: {
      language: { name: language.name, options: language.options },
      code: { name: code.name },
      preview: assemblePrompt(review, { [language.name]: 'TypeScript' }),
    },
    selection: summary.body.split('\n\n')[0],
  };
}

await writeFile(new URL('../design/shots-data.js', import.meta.url),
  '// Generated from the extension catalogs and samples by scripts/sync-shot-data.mjs.\n' +
  'const shotData = ' + JSON.stringify(data, null, 2) + ';\n');
