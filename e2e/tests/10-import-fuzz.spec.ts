import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { test, expect, type ExtensionHelpers } from '../fixtures/extension';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKUPS_DIR = path.resolve(__dirname, '../fixtures/backups');

const DEFAULT_ALLOWED_HOSTS = [
  'chatgpt.com',
  'chat.openai.com',
  'claude.ai',
  'gemini.google.com',
  'aistudio.google.com',
  'perplexity.ai',
  'copilot.microsoft.com',
  'chat.deepseek.com',
  'grok.com',
  'poe.com',
  'chat.mistral.ai',
];

const KNOWN_SETTINGS_KEYS = new Set([
  'floatingButton',
  'lastBackupAt',
  'defaultFolderId',
  'insertionMode',
  'rememberVariableValues',
  'theme',
  'language',
  'onboardingCompletedAt',
  'allowedHosts',
  'popupMode',
]);

const VALID_THEMES = new Set(['system', 'light', 'dark']);
const VALID_LANGUAGES = new Set(['system', 'ko', 'en', 'ja', 'zh']);
const VALID_POPUP_MODES = new Set(['default', 'panel', 'window']);
const VALID_INSERTION_MODES = new Set(['auto', 'clipboard-fallback']);

// Matches opt.backup.toast.imported, opt.backup.invalidFile, opt.backup.fileTooLarge, or storage errors across all 4 locales.
const IMPORT_TOAST_RE =
  /(?:Imported:|가져오기 완료:|インポート:|已导入:|not a valid SnapPrompt|유효한 SnapPrompt|有効なSnapPrompt|不是有效的 SnapPrompt|too large|너무 커요|大きすぎます|过大|storage|저장 공간|容量|存储)/i;

interface StoredLibrary {
  'snapprompt:prompts'?: unknown[];
  'snapprompt:folders'?: unknown[];
  'snapprompt:settings'?: Record<string, unknown>;
  'snapprompt:usage'?: Record<string, unknown>;
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

async function assertLibraryWellFormed(ext: ExtensionHelpers): Promise<{ promptCount: number; folderCount: number }> {
  const storage = await ext.readStorage<StoredLibrary>(null);
  const violations: string[] = [];

  const rawFolders = storage['snapprompt:folders'];
  if (rawFolders !== undefined && !Array.isArray(rawFolders)) {
    violations.push('snapprompt:folders must be an array');
  }
  const folders = (Array.isArray(rawFolders) ? rawFolders : []) as Array<Record<string, unknown>>;
  const folderById = new Map<string, Record<string, unknown>>();

  for (const f of folders) {
    if (!isPlainRecord(f)) { violations.push('folder entry must be an object'); continue; }
    if (typeof f.id !== 'string') violations.push(`folder id not string: ${String(f.id)}`);
    if (typeof f.name !== 'string') violations.push(`folder name not string: ${String(f.name)}`);
    if (f.parentId !== null && typeof f.parentId !== 'string') violations.push(`folder parentId invalid: ${String(f.parentId)}`);
    if (typeof f.id === 'string') {
      if (folderById.has(f.id)) violations.push(`duplicate folder id: ${f.id}`);
      folderById.set(f.id, f);
    }
  }

  // No dangling folder.parentId and no folder cycles
  for (const f of folders) {
    if (!isPlainRecord(f) || typeof f.id !== 'string') continue;
    if (f.parentId !== null && typeof f.parentId === 'string' && !folderById.has(f.parentId)) {
      violations.push(`dangling folder parentId: ${f.parentId}`);
    }
    const seen = new Set<string>();
    let cur: Record<string, unknown> | undefined = f;
    while (cur && typeof cur.id === 'string') {
      if (seen.has(cur.id)) {
        violations.push(`folder cycle detected involving id="${cur.id}"`);
        break;
      }
      seen.add(cur.id);
      cur = cur.parentId === null || typeof cur.parentId !== 'string' ? undefined : folderById.get(cur.parentId);
    }
  }

  const rawPrompts = storage['snapprompt:prompts'];
  if (rawPrompts !== undefined && !Array.isArray(rawPrompts)) {
    violations.push('snapprompt:prompts must be an array');
  }
  const prompts = (Array.isArray(rawPrompts) ? rawPrompts : []) as Array<Record<string, unknown>>;
  const seenPromptIds = new Set<string>();

  for (const p of prompts) {
    if (!isPlainRecord(p)) { violations.push('prompt entry must be an object'); continue; }
    if (typeof p.id !== 'string') { violations.push(`prompt id not string: ${String(p.id)}`); continue; }
    if (typeof p.title !== 'string') violations.push(`prompt ${p.id} title not string`);
    if (typeof p.body !== 'string') violations.push(`prompt ${p.id} body not string`);
    if (seenPromptIds.has(p.id)) violations.push(`duplicate prompt id: ${p.id}`);
    seenPromptIds.add(p.id);

    if (!Array.isArray(p.variables)) violations.push(`prompt ${p.id} variables not array`);
    if (!Array.isArray(p.tags) || p.tags.some((t) => typeof t !== 'string')) {
      violations.push(`prompt ${p.id} tags invalid`);
    }
    if (p.folderId !== null && (typeof p.folderId !== 'string' || !folderById.has(p.folderId))) {
      violations.push(`prompt ${p.id} has dangling folderId=${String(p.folderId)}`);
    }
    if (p.memo !== null && typeof p.memo !== 'string') violations.push(`prompt ${p.id} memo invalid`);
    if (p.sourceUrl !== null && typeof p.sourceUrl !== 'string') violations.push(`prompt ${p.id} sourceUrl invalid`);
    if (typeof p.favorite !== 'boolean') violations.push(`prompt ${p.id} favorite not boolean`);
    if (p.params !== undefined && !Array.isArray(p.params)) violations.push(`prompt ${p.id} params not array`);
    if (p.references !== undefined && !Array.isArray(p.references)) violations.push(`prompt ${p.id} references not array`);
    if (p.versions !== undefined && !Array.isArray(p.versions)) violations.push(`prompt ${p.id} versions not array`);
    if (p.presets !== undefined) {
      if (!Array.isArray(p.presets)) {
        violations.push(`prompt ${p.id} presets not array`);
      } else {
        for (const preset of p.presets as Array<Record<string, unknown>>) {
          if (!isPlainRecord(preset) || typeof preset.name !== 'string' || !isPlainRecord(preset.values)) {
            violations.push(`prompt ${p.id} has invalid preset`);
          } else if (Object.values(preset.values).some((v) => typeof v !== 'string')) {
            violations.push(`prompt ${p.id} has non-string preset value`);
          }
        }
      }
    }
  }

  const settings = storage['snapprompt:settings'];
  if (settings !== undefined) {
    if (!isPlainRecord(settings)) {
      violations.push('snapprompt:settings must be an object');
    } else {
      for (const key of Object.keys(settings)) {
        if (!KNOWN_SETTINGS_KEYS.has(key)) violations.push(`unexpected settings key: ${key}`);
      }
      if (settings.allowedHosts !== undefined) {
        if (!Array.isArray(settings.allowedHosts)) {
          violations.push('allowedHosts must be an array');
        } else {
          for (const host of settings.allowedHosts as unknown[]) {
            if (typeof host !== 'string' || !DEFAULT_ALLOWED_HOSTS.includes(host)) {
              violations.push(`non-default host in allowedHosts: ${String(host)}`);
            }
          }
        }
      }
      if (settings.theme !== undefined && !VALID_THEMES.has(settings.theme as string)) violations.push('invalid theme');
      if (settings.language !== undefined && !VALID_LANGUAGES.has(settings.language as string)) violations.push('invalid language');
      if (settings.popupMode !== undefined && !VALID_POPUP_MODES.has(settings.popupMode as string)) violations.push('invalid popupMode');
      if (settings.insertionMode !== undefined && !VALID_INSERTION_MODES.has(settings.insertionMode as string)) violations.push('invalid insertionMode');
      if (
        settings.defaultFolderId !== undefined &&
        settings.defaultFolderId !== null &&
        (typeof settings.defaultFolderId !== 'string' || !folderById.has(settings.defaultFolderId))
      ) {
        violations.push('dangling settings.defaultFolderId');
      }
    }
  }

  const usage = storage['snapprompt:usage'];
  if (usage !== undefined) {
    if (!isPlainRecord(usage)) {
      violations.push('snapprompt:usage must be an object');
    } else {
      for (const [id, stat] of Object.entries(usage)) {
        if (!seenPromptIds.has(id)) violations.push(`usage entry for missing prompt: ${id}`);
        if (
          !isPlainRecord(stat) ||
          typeof stat.count !== 'number' ||
          !Number.isSafeInteger(stat.count) ||
          stat.count < 0 ||
          (stat.lastUsedAt !== null && (typeof stat.lastUsedAt !== 'number' || !Number.isFinite(stat.lastUsedAt) || stat.lastUsedAt < 0))
        ) {
          violations.push(`invalid usage stat for ${id}`);
        }
      }
    }
  }

  expect(violations).toEqual([]);
  return { promptCount: prompts.length, folderCount: folders.length };
}

async function assertPrototypeClean(ext: ExtensionHelpers, pages: Page[]) {
  const swPolluted = await ext.serviceWorker.evaluate(() => {
    const o = {} as Record<string, unknown>;
    return Object.keys(Object.prototype).length > 0 || o.polluted !== undefined;
  });
  expect(swPolluted, 'Object.prototype polluted in service worker').toBe(false);

  for (const page of pages) {
    const pagePolluted = await page.evaluate(() => {
      const o = {} as Record<string, unknown>;
      return Object.keys(Object.prototype).length > 0 || o.polluted !== undefined;
    });
    expect(pagePolluted, `Object.prototype polluted in ${page.url()}`).toBe(false);
  }
}

function trackPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  return errors;
}

async function seedCleanBaseline(ext: ExtensionHelpers) {
  const now = Date.now();
  await ext.writeStorage({
    'snapprompt:settings': {
      floatingButton: true,
      lastBackupAt: now,
      defaultFolderId: null,
      insertionMode: 'auto',
      rememberVariableValues: true,
      theme: 'light',
      language: 'en',
      onboardingCompletedAt: now,
      allowedHosts: ['chatgpt.com'],
      popupMode: 'default',
    },
    // Keep a fresh snapshot so maybeSnapshot() on Options mount does not write concurrently.
    'snapprompt:snapshots': [{ createdAt: now, prompts: [], folders: [] }],
    'snapprompt:folders': [],
    'snapprompt:prompts': [],
    'snapprompt:usage': {},
    'snapprompt:insertions': [],
  });
}

async function openOptionsBackupTab(ext: ExtensionHelpers): Promise<{ page: Page; errors: string[] }> {
  const page = await ext.openExtensionPage('src/options/index.html');
  const errors = trackPageErrors(page);
  await page.locator('.op-nav .op-tab').nth(6).click(); // Backup tab
  await expect(page.locator('input[type="file"][accept="application/json"]')).toBeAttached();
  return { page, errors };
}

async function assertOptionsAndPopupRender(
  ext: ExtensionHelpers,
  optionsPage: Page,
  expectedCount: number,
  optionsErrors: string[],
) {
  // Options Prompts tab (index 3)
  await optionsPage.locator('.op-nav .op-tab').nth(3).click();
  if (expectedCount === 0) {
    await expect(optionsPage.locator('.op-list .op-row')).toHaveCount(1);
  } else {
    await expect(optionsPage.locator('.op-list .op-row')).toHaveCount(expectedCount);
  }

  // Popup page list
  const popup = await ext.openExtensionPage('src/popup/index.html');
  const popupErrors = trackPageErrors(popup);
  if (expectedCount === 0) {
    await expect(popup.locator('.pp-empty')).toBeVisible();
  } else {
    await expect(popup.locator('.pp-card')).toHaveCount(expectedCount);
  }
  await expect(popup.locator('.pp-count')).toBeVisible();

  await assertPrototypeClean(ext, [optionsPage, popup]);
  expect(optionsErrors, 'Options page had uncaught/console errors').toEqual([]);
  expect(popupErrors, 'Popup page had uncaught/console errors').toEqual([]);
  await popup.close();
}

async function uploadAndExpectToast(
  optionsPage: Page,
  input: string | { name: string; mimeType: string; buffer: Buffer },
  strategy: 'skip' | 'overwrite' | 'duplicate' = 'skip',
): Promise<string> {
  const fileInput = optionsPage.locator('input[type="file"][accept="application/json"]');
  await fileInput.setInputFiles(input);

  const banner = optionsPage.locator('.op-banner.warn');
  const toast = optionsPage.locator('.op-toast');

  await expect(banner.or(toast).first()).toBeVisible();
  if (await banner.isVisible()) {
    const idx = strategy === 'skip' ? 0 : strategy === 'overwrite' ? 1 : 2;
    await banner.locator('button').nth(idx).click();
    await expect(banner).toBeHidden();
  }

  await expect(toast).toBeVisible();
  const text = (await toast.textContent()) ?? '';
  expect(text).toMatch(IMPORT_TOAST_RE);
  return text;
}

// Deterministic Mulberry32 PRNG for seeded random mutations
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildMutatedBackupPayload(rng: () => number, variantIndex: number): { name: string; buffer: Buffer } {
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];
  const base: Record<string, unknown> = {
    version: 1,
    app: 'snapprompt',
    exportedAt: 1700000000000,
    folders: [
      { id: 'f-base-1', name: 'Base Folder', parentId: null, createdAt: 100, order: 0 },
      { id: 'f-base-2', name: 'Child Folder', parentId: 'f-base-1', createdAt: 101, order: 1 },
    ],
    prompts: [
      {
        id: 'p-conflict',
        title: `Mutated Conflict #${variantIndex}`,
        body: 'Hello {{name|world}}',
        kind: 'general',
        folderId: 'f-base-2',
        tags: ['fuzz', 'tag2'],
        memo: 'memo text',
        sourceUrl: 'https://example.com',
        favorite: true,
        variables: [{ name: 'name', type: 'text', defaultValue: 'world', options: [], lastValue: 'Bob', multiline: false }],
        presets: [{ name: 'p1', values: { name: 'Alice' } }],
        versions: [{ at: 1000, title: 'Old', body: 'Old body' }],
        createdAt: 1000,
        updatedAt: 2000,
        useCount: 3,
        lastUsedAt: 2000,
      },
      {
        id: `p-new-${variantIndex}`,
        title: `New Prompt ${variantIndex}`,
        body: 'Draw {{subject}}',
        kind: 'image',
        negativePrompt: 'blurry',
        negativeStyle: 'mj',
        folderId: 'f-base-1',
        tags: ['img'],
        params: [{ id: 'ar', label: 'AR', token: '--ar {}', control: 'text', value: '16:9', enabled: true }],
        references: [{ id: 'ref1', url: 'https://example.com/a.png', note: 'ref' }],
        createdAt: 1000,
        updatedAt: 2000,
        useCount: 1,
        lastUsedAt: 1500,
      },
    ],
    settings: {
      floatingButton: true,
      allowedHosts: ['chatgpt.com', 'claude.ai'],
      theme: 'light',
      language: 'en',
      popupMode: 'default',
    },
  };

  // Apply 1 to 3 mutations
  const numOps = 1 + Math.floor(rng() * 3);
  const garbageValues = [null, 123, -1, 1e30, true, false, '', 'bad', [], {}, { nested: [1, 'x'] }];
  const prompts = base.prompts as Array<Record<string, unknown>>;
  const folders = base.folders as Array<Record<string, unknown>>;
  const settings = base.settings as Record<string, unknown>;

  let corruptJson = false;
  for (let op = 0; op < numOps; op++) {
    const kind = Math.floor(rng() * 12);
    switch (kind) {
      case 0:
        if (rng() < 0.35) corruptJson = true;
        else base.app = pick(['other', 123, null, undefined]);
        break;
      case 1:
        base.prompts = pick([null, 42, 'not-array', { a: prompts[0] }]);
        break;
      case 2:
        if (Array.isArray(base.prompts) && prompts.length > 0) {
          const target = pick(prompts);
          const field = pick(['id', 'title', 'body']);
          if (rng() < 0.5) delete target[field];
          else target[field] = pick([null, 99, {}, []]);
        }
        break;
      case 3:
        if (Array.isArray(base.prompts) && prompts.length > 0) {
          const target = pick(prompts);
          const field = pick(['tags', 'variables', 'params', 'references', 'presets', 'versions', 'memo', 'sourceUrl', 'kind', 'negativeStyle', 'favorite']);
          target[field] = pick(garbageValues);
        }
        break;
      case 4:
        if (Array.isArray(base.prompts) && prompts.length > 0) {
          const target = pick(prompts);
          target.folderId = pick(['missing-folder', 123, null, 'f-base-1']);
        }
        break;
      case 5:
        if (Array.isArray(base.folders) && folders.length >= 2) {
          if (rng() < 0.5) {
            folders[0].parentId = folders[1].id;
            folders[1].parentId = folders[0].id; // 2-cycle
          } else {
            folders[0].parentId = folders[0].id; // self-cycle
          }
        }
        break;
      case 6:
        if (Array.isArray(base.folders)) {
          folders.push({ id: pick([123, null, 'f-dup']), name: pick([456, 'Bad']), parentId: pick(['missing', 99, null]) });
        }
        break;
      case 7:
        if (Array.isArray(base.prompts) && prompts.length > 0) {
          const target = pick(prompts);
          target.useCount = pick([-5, 1.5, 1e25, 'NaN', null]);
          target.lastUsedAt = pick([-10, 9e15, 'bad', null]);
          target.createdAt = pick([-1, 'bad', 9e15]);
          target.updatedAt = pick([-1, 'bad', 9e15]);
        }
        break;
      case 8:
        settings.unknownKey = { bad: true };
        settings.allowedHosts = pick([['evil.com', 'chatgpt.com', 123], 'not-array']);
        settings.theme = pick(['neon', 123, 'dark']);
        settings.language = pick(['fr', 99, 'en']);
        settings.popupMode = pick(['invalid', 42, 'default']);
        settings.defaultFolderId = pick(['missing', 123, null]);
        break;
      case 9:
        if (Array.isArray(base.prompts) && prompts.length > 0) {
          const target = pick(prompts);
          target.title = '\u202E\u200B' + 'A'.repeat(2048) + '\u202C';
          target.body = '\u200F\uFEFF' + 'B'.repeat(4096);
          target.tags = ['\u200Btag', 'שלום'];
        }
        break;
      case 10:
        if (Array.isArray(base.prompts)) {
          prompts.push({
            id: 'p-conflict',
            title: 'Duplicate Inside File',
            body: 'Dup body',
          });
        }
        break;
      case 11:
        // Inject __proto__ / constructor keys into serialized JSON
        Object.defineProperty(settings, 'constructor', {
          value: { prototype: { polluted: true } },
          enumerable: true,
          configurable: true,
        });
        if (Array.isArray(base.prompts) && prompts.length > 0) {
          prompts[0].presets = [{ name: 'proto', values: { __proto__: 'evil', constructor: 'evil' } }];
        }
        break;
    }
  }

  let json = JSON.stringify(base);
  if (variantIndex % 7 === 0 && !corruptJson) {
    // Also inject literal "__proto__" key into top-level JSON
    json = json.replace('{', '{"__proto__":{"polluted":"fuzz"},');
  }
  if (corruptJson) {
    json = json.slice(0, Math.max(5, Math.floor(json.length / 2))) + '{{{invalid';
  }
  return { name: `mutation-${variantIndex}.json`, buffer: Buffer.from(json, 'utf-8') };
}

test.describe('A4-1: Backup Import Fuzzing', () => {
  const handcraftedFiles = [
    { file: 'not-json.json', expectedCount: 0, expectToast: /not a valid SnapPrompt|유효한/i },
    { file: 'wrong-app.json', expectedCount: 0, expectToast: /not a valid SnapPrompt|유효한/i },
    { file: 'prompts-not-array.json', expectedCount: 0, expectToast: /\+0/ },
    { file: 'missing-fields.json', expectedCount: 1, expectToast: /\+1.*invalid 7|유효하지 않은 항목 7/i },
    { file: 'wrong-types.json', expectedCount: 2, expectToast: /\+2.*invalid 3|유효하지 않은 항목 3/i },
    { file: 'folder-cycles.json', expectedCount: 2, expectToast: /\+2/ },
    { file: 'dangling-folders.json', expectedCount: 2, expectToast: /\+2/ },
    { file: 'duplicate-ids.json', expectedCount: 2, expectToast: /\+2.*skipped 2|건너뜀 2/i },
    { file: 'bad-settings.json', expectedCount: 1, expectToast: /\+1/ },
    { file: 'proto-pollution.json', expectedCount: 2, expectToast: /\+2/ },
    { file: 'unicode-rtl-zw.json', expectedCount: 1, expectToast: /\+1/ },
    { file: 'bad-usage.json', expectedCount: 5, expectToast: /\+5/ },
  ];

  for (const tc of handcraftedFiles) {
    test(`handcrafted fixture: ${tc.file}`, async ({ ext }) => {
      await seedCleanBaseline(ext);
      const { page: optionsPage, errors: optionsErrors } = await openOptionsBackupTab(ext);

      const toastText = await uploadAndExpectToast(optionsPage, path.join(BACKUPS_DIR, tc.file));
      expect(toastText).toMatch(tc.expectToast);

      const { promptCount } = await assertLibraryWellFormed(ext);
      expect(promptCount).toBe(tc.expectedCount);
      await assertOptionsAndPopupRender(ext, optionsPage, tc.expectedCount, optionsErrors);
    });
  }

  test('handcrafted: non-object JSON payloads ([], null, primitive)', async ({ ext }) => {
    await seedCleanBaseline(ext);
    const { page: optionsPage, errors: optionsErrors } = await openOptionsBackupTab(ext);

    for (const raw of ['[]', 'null', '"just a string"', '12345']) {
      const toastText = await uploadAndExpectToast(optionsPage, {
        name: 'non-object.json',
        mimeType: 'application/json',
        buffer: Buffer.from(raw, 'utf-8'),
      });
      expect(toastText).toMatch(/not a valid SnapPrompt|유효한/i);
      const { promptCount } = await assertLibraryWellFormed(ext);
      expect(promptCount).toBe(0);
    }

    await assertOptionsAndPopupRender(ext, optionsPage, 0, optionsErrors);
  });

  test('handcrafted: duplicate-ids.json with existing conflict tests skip, overwrite, and duplicate strategies', async ({ ext }) => {
    await seedCleanBaseline(ext);
    const now = Date.now();
    await ext.writeStorage({
      'snapprompt:prompts': [
        {
          id: 'dup-1',
          title: 'Local Existing',
          body: 'Local body',
          variables: [],
          folderId: null,
          tags: [],
          memo: null,
          sourceUrl: null,
          favorite: false,
          createdAt: now,
          updatedAt: now,
        },
      ],
    });

    const { page: optionsPage, errors: optionsErrors } = await openOptionsBackupTab(ext);
    const dupPath = path.join(BACKUPS_DIR, 'duplicate-ids.json');

    // skip: adds unique-1 (+1), skips all 3 dup-1 entries (skipped 3)
    const skipToast = await uploadAndExpectToast(optionsPage, dupPath, 'skip');
    expect(skipToast).toMatch(/\+1.*overwritten 0.*skipped 3/i);
    let lib = await assertLibraryWellFormed(ext);
    expect(lib.promptCount).toBe(2);

    // overwrite: skips nothing, overwrites dup-1 3x and unique-1 1x (overwritten 4)
    const overwriteToast = await uploadAndExpectToast(optionsPage, dupPath, 'overwrite');
    expect(overwriteToast).toMatch(/\+0.*overwritten 4.*skipped 0/i);
    lib = await assertLibraryWellFormed(ext);
    expect(lib.promptCount).toBe(2);

    // duplicate: adds 4 new UUID clones
    const dupToast = await uploadAndExpectToast(optionsPage, dupPath, 'duplicate');
    expect(dupToast).toMatch(/\+4.*overwritten 0.*skipped 0/i);
    lib = await assertLibraryWellFormed(ext);
    expect(lib.promptCount).toBe(6);

    await assertOptionsAndPopupRender(ext, optionsPage, 6, optionsErrors);
  });

  test('handcrafted: 1,001 folders cap drops excess and clears dangling prompt folderId', async ({ ext }) => {
    await seedCleanBaseline(ext);
    const { page: optionsPage, errors: optionsErrors } = await openOptionsBackupTab(ext);

    const folders = Array.from({ length: 1_001 }, (_, i) => ({
      id: `f-${i}`,
      name: `Folder ${i}`,
      parentId: null,
      createdAt: 1000,
      order: i,
    }));
    const prompts = [
      { id: 'p-f-in', title: 'Inside Cap', body: 'Body', folderId: 'f-999' },
      { id: 'p-f-out', title: 'Beyond Cap', body: 'Body', folderId: 'f-1000' },
    ];

    const toastText = await uploadAndExpectToast(optionsPage, {
      name: 'over-folder-limit.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ version: 1, app: 'snapprompt', folders, prompts }), 'utf-8'),
    });
    expect(toastText).toMatch(/\+2.*invalid 1|유효하지 않은 항목 1/i);

    const { promptCount, folderCount } = await assertLibraryWellFormed(ext);
    expect(promptCount).toBe(2);
    expect(folderCount).toBe(1_000);
    await assertOptionsAndPopupRender(ext, optionsPage, 2, optionsErrors);
  });

  test('handcrafted: 10,001 prompts cap imports 10,000 and marks 1 invalid', async ({ ext }) => {
    test.setTimeout(30_000);
    await seedCleanBaseline(ext);
    const { page: optionsPage, errors: optionsErrors } = await openOptionsBackupTab(ext);

    const prompts = Array.from({ length: 10_001 }, (_, i) => ({
      id: `p-${i}`,
      title: `Prompt ${i}`,
      body: `Body ${i}`,
    }));

    const toastText = await uploadAndExpectToast(optionsPage, {
      name: 'over-prompt-limit.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ version: 1, app: 'snapprompt', prompts }), 'utf-8'),
    });
    expect(toastText).toMatch(/\+10000.*invalid 1|유효하지 않은 항목 1/i);

    const { promptCount } = await assertLibraryWellFormed(ext);
    expect(promptCount).toBe(10_000);

    // Check Options Prompts tab and Popup render 10,000 prompts without crashing
    await optionsPage.locator('.op-nav .op-tab').nth(3).click();
    await expect(optionsPage.locator('.op-list .op-row').first()).toBeVisible();

    const popup = await ext.openExtensionPage('src/popup/index.html');
    const popupErrors = trackPageErrors(popup);
    await expect(popup.locator('.pp-card').first()).toBeVisible();
    await expect(popup.locator('.pp-count')).toContainText('10000');

    await assertPrototypeClean(ext, [optionsPage, popup]);
    expect(optionsErrors).toEqual([]);
    expect(popupErrors).toEqual([]);
    await popup.close();
  });

  test('handcrafted: file > 32 MiB rejected with fileTooLarge toast', async ({ ext }) => {
    await seedCleanBaseline(ext);
    const { page: optionsPage, errors: optionsErrors } = await openOptionsBackupTab(ext);

    const overLimitBuf = Buffer.alloc(32 * 1024 * 1024 + 64, 0x20);
    Buffer.from('{"app":"snapprompt","prompts":[]}').copy(overLimitBuf, 0);

    const toastText = await uploadAndExpectToast(optionsPage, {
      name: 'too-large.json',
      mimeType: 'application/json',
      buffer: overLimitBuf,
    });
    expect(toastText).toMatch(/too large|32 MiB|너무 커요/i);

    const { promptCount } = await assertLibraryWellFormed(ext);
    expect(promptCount).toBe(0);
    await assertOptionsAndPopupRender(ext, optionsPage, 0, optionsErrors);
  });

  test('handcrafted: extremely long strings (500KB title, 1MB body, 100KB folder/tag/memo)', async ({ ext }) => {
    await seedCleanBaseline(ext);
    const { page: optionsPage, errors: optionsErrors } = await openOptionsBackupTab(ext);

    const payload = {
      version: 1,
      app: 'snapprompt',
      folders: [{ id: 'f-long', name: 'F'.repeat(100_000), parentId: null }],
      prompts: [
        {
          id: 'p-long',
          title: 'T'.repeat(500_000),
          body: 'B'.repeat(1_000_000),
          folderId: 'f-long',
          tags: ['tag-' + 'X'.repeat(100_000)],
          memo: 'M'.repeat(100_000),
        },
      ],
    };

    const toastText = await uploadAndExpectToast(optionsPage, {
      name: 'long-strings.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(payload), 'utf-8'),
    });
    expect(toastText).toMatch(/\+1/);

    const { promptCount } = await assertLibraryWellFormed(ext);
    expect(promptCount).toBe(1);
    await assertOptionsAndPopupRender(ext, optionsPage, 1, optionsErrors);
  });

  test('popupMode changes on import sync chrome.action popup and chrome.sidePanel behavior', async ({ ext }) => {
    await seedCleanBaseline(ext);
    const { page: optionsPage, errors: optionsErrors } = await openOptionsBackupTab(ext);

    const getActionState = () =>
      ext.serviceWorker.evaluate(async () => {
        const popup = await chrome.action.getPopup({});
        const panel = await chrome.sidePanel.getPanelBehavior();
        return { popup, openPanelOnActionClick: panel.openPanelOnActionClick };
      });

    // 1) Switch to panel
    await uploadAndExpectToast(optionsPage, {
      name: 'mode-panel.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ app: 'snapprompt', prompts: [], settings: { popupMode: 'panel' } })),
    });
    await expect.poll(getActionState).toEqual({ popup: '', openPanelOnActionClick: true });

    // 2) Switch to window
    await uploadAndExpectToast(optionsPage, {
      name: 'mode-window.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ app: 'snapprompt', prompts: [], settings: { popupMode: 'window' } })),
    });
    await expect.poll(getActionState).toEqual({ popup: '', openPanelOnActionClick: false });

    // 3) Switch back to default
    await uploadAndExpectToast(optionsPage, {
      name: 'mode-default.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ app: 'snapprompt', prompts: [], settings: { popupMode: 'default' } })),
    });
    await expect
      .poll(async () => {
        const st = await getActionState();
        return { endsWithPopup: st.popup.endsWith('src/popup/index.html'), openPanelOnActionClick: st.openPanelOnActionClick };
      })
      .toEqual({ endsWithPopup: true, openPanelOnActionClick: false });

    await assertLibraryWellFormed(ext);
    await assertOptionsAndPopupRender(ext, optionsPage, 0, optionsErrors);
  });

  test('handcrafted: empty folder ids are rejected and empty folder references become null', async ({ ext }) => {
    await seedCleanBaseline(ext);
    const { page: optionsPage } = await openOptionsBackupTab(ext);

    const toast = await uploadAndExpectToast(optionsPage, {
      name: 'empty-id-cycle.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          app: 'snapprompt',
          folders: [
            { id: '', name: 'Empty ID Folder', parentId: '' },
            { id: 'valid', name: 'Valid Folder', parentId: '' },
          ],
          prompts: [{ id: 'prompt', title: 'Prompt', body: 'Body', folderId: '' }],
        }),
      ),
    });

    expect(toast).toMatch(/\+1.*invalid 1|유효하지 않은 항목 1/i);
    const stored = await ext.readStorage(['snapprompt:folders', 'snapprompt:prompts']);
    expect(stored['snapprompt:folders']).toMatchObject([{ id: 'valid', parentId: null }]);
    expect(stored['snapprompt:prompts']).toMatchObject([{ id: 'prompt', folderId: null }]);
    await assertLibraryWellFormed(ext);
  });

  test('seeded random mutations: 50 deterministic variants tested across UI strategies (skip / overwrite)', async ({ ext }) => {
    test.setTimeout(120_000);
    const SEED = 20261207;
    console.log(`[A4-1] Running 50 seeded backup mutations with SEED=${SEED}`);
    const rng = mulberry32(SEED);

    const { page: optionsPage, errors: optionsErrors } = await openOptionsBackupTab(ext);
    let conflictVariants = 0;

    for (let i = 0; i < 50; i++) {
      const mutation = buildMutatedBackupPayload(rng, i);

      // Seed local conflict prompt so variants with p-conflict trigger the conflict UI dialog
      const resetWithConflict = async () => {
        await seedCleanBaseline(ext);
        await ext.writeStorage({
          'snapprompt:prompts': [
            {
              id: 'p-conflict',
              title: 'Local Conflict Base',
              body: 'Local {{name}}',
              variables: [{ name: 'name', type: 'text', defaultValue: null, options: [], lastValue: null, multiline: false }],
              folderId: null,
              tags: ['local'],
              memo: null,
              sourceUrl: null,
              favorite: false,
              createdAt: 1,
              updatedAt: 1,
            },
          ],
        });
        await optionsPage.reload({ waitUntil: 'domcontentloaded' });
        await optionsPage.locator('.op-nav .op-tab').nth(6).click();
      };

      await resetWithConflict();
      const fileInput = optionsPage.locator('input[type="file"][accept="application/json"]');
      await fileInput.setInputFiles({
        name: mutation.name,
        mimeType: 'application/json',
        buffer: mutation.buffer,
      });

      const banner = optionsPage.locator('.op-banner.warn');
      const toast = optionsPage.locator('.op-toast');
      await expect(banner.or(toast).first()).toBeVisible();

      if (await banner.isVisible()) {
        conflictVariants++;
        // Strategy 1: skip
        await banner.locator('button').nth(0).click();
        await expect(banner).toBeHidden();
        await expect(toast).toBeVisible();
        expect((await toast.textContent()) ?? '').toMatch(IMPORT_TOAST_RE);
        await assertLibraryWellFormed(ext);

        // Strategy 2: overwrite on the same variant
        await resetWithConflict();
        await fileInput.setInputFiles({
          name: mutation.name,
          mimeType: 'application/json',
          buffer: mutation.buffer,
        });
        await expect(banner).toBeVisible();
        await banner.locator('button').nth(1).click();
        await expect(banner).toBeHidden();
        await expect(toast).toBeVisible();
        expect((await toast.textContent()) ?? '').toMatch(IMPORT_TOAST_RE);
        await assertLibraryWellFormed(ext);
      } else {
        await expect(toast).toBeVisible();
        expect((await toast.textContent()) ?? '').toMatch(IMPORT_TOAST_RE);
        await assertLibraryWellFormed(ext);
      }
    }

    expect(conflictVariants).toBeGreaterThan(0);
    const { promptCount } = await assertLibraryWellFormed(ext);
    await assertOptionsAndPopupRender(ext, optionsPage, promptCount, optionsErrors);
  });
});
