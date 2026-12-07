import type { CDPSession, Page } from '@playwright/test';
import { test, expect, type ExtensionHelpers } from '../fixtures/extension';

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
const VALID_POPUP_MODES = new Set(['default', 'panel', 'window']);
const INVALID_REQUEST = { ok: false, error: 'common.invalidRequest' };

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

interface ContentScriptSender {
  send: (payload: unknown) => Promise<unknown>;
  sendRawJson: (rawJson: string) => Promise<unknown>;
  sendFromExpression: (expr: string) => Promise<unknown>;
  ping: () => Promise<unknown>;
  checkPrototypeClean: () => Promise<boolean>;
  close: () => Promise<void>;
}

/**
 * Attach to the extension's isolated content-script world on a mock page via CDP
 * so chrome.runtime.sendMessage executes from a real content-script context.
 */
async function attachContentScriptSender(ext: ExtensionHelpers, page: Page): Promise<ContentScriptSender> {
  const cdp: CDPSession = await ext.context.newCDPSession(page);
  const contexts: Array<{ id: number; origin?: string; auxData?: { type?: string } }> = [];
  cdp.on('Runtime.executionContextCreated', (ev) => {
    contexts.push(ev.context);
  });
  await cdp.send('Runtime.enable');

  let contextId: number | undefined;
  const expectedOrigin = `chrome-extension://${ext.extensionId}`;
  for (let i = 0; i < 30; i++) {
    const match = contexts.find(
      (c) => c.origin === expectedOrigin || (c.auxData?.type === 'isolated' && c.origin?.startsWith('chrome-extension://')),
    );
    if (match) {
      contextId = match.id;
      break;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  if (!contextId) {
    throw new Error(`Could not locate content-script isolated execution context for ${expectedOrigin}`);
  }

  const evalInIsolatedWorld = async (expression: string): Promise<unknown> => {
    const res = await cdp.send('Runtime.evaluate', {
      contextId,
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      return { __evalException: res.exceptionDetails.text || res.exceptionDetails.exception?.description || 'eval error' };
    }
    return res.result?.value;
  };

  const sendFromExpression = (payloadExpr: string) =>
    evalInIsolatedWorld(`(async () => {
      try {
        const msg = (${payloadExpr});
        const resp = await chrome.runtime.sendMessage(msg);
        return resp === undefined ? { __undefinedResponse: true } : resp;
      } catch (err) {
        return { __sendError: String(err) };
      }
    })()`);

  return {
    send: (payload: unknown) => sendFromExpression(JSON.stringify(payload)),
    sendRawJson: (rawJson: string) => sendFromExpression(`JSON.parse(${JSON.stringify(rawJson)})`),
    sendFromExpression,
    ping: () => sendFromExpression(`{ type: 'PING' }`),
    checkPrototypeClean: async () => {
      const clean = await evalInIsolatedWorld(`(() => {
        const o = {};
        return Object.keys(Object.prototype).length === 0 && o.polluted === undefined;
      })()`);
      return clean === true;
    },
    close: () => cdp.detach().catch(() => {}),
  };
}

async function seedMessageBaseline(ext: ExtensionHelpers) {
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
    'snapprompt:snapshots': [{ createdAt: now, prompts: [], folders: [] }],
    'snapprompt:folders': [{ id: 'f-1', name: 'Work', parentId: null, createdAt: now, order: 0 }],
    'snapprompt:prompts': [
      {
        id: 'p-1',
        title: 'Prompt One',
        body: 'Hello {{name|world}}',
        variables: [
          {
            name: 'name',
            type: 'text',
            defaultValue: 'world',
            options: [],
            lastValue: 'old',
            multiline: false,
          },
        ],
        folderId: 'f-1',
        tags: ['work'],
        memo: 'base memo',
        sourceUrl: 'https://chatgpt.com',
        favorite: false,
        presets: [{ name: 'Default', values: { name: 'Alice' } }],
        createdAt: now,
        updatedAt: now,
      },
    ],
    'snapprompt:usage': { 'p-1': { count: 1, lastUsedAt: now } },
    'snapprompt:insertions': [],
  });
}

async function assertStorageWellFormed(ext: ExtensionHelpers, opts?: { checkFolderId?: boolean }) {
  const storage = await ext.readStorage<Record<string, unknown>>(null);

  const folders = (storage['snapprompt:folders'] ?? []) as Array<Record<string, unknown>>;
  expect(Array.isArray(folders)).toBe(true);
  const folderIds = new Set<string>();
  for (const f of folders) {
    expect(isPlainRecord(f)).toBe(true);
    expect(typeof f.id).toBe('string');
    expect(typeof f.name).toBe('string');
    folderIds.add(f.id as string);
  }

  const prompts = (storage['snapprompt:prompts'] ?? []) as Array<Record<string, unknown>>;
  expect(Array.isArray(prompts)).toBe(true);
  const promptIds = new Set<string>();

  for (const p of prompts) {
    expect(isPlainRecord(p)).toBe(true);
    expect(typeof p.id).toBe('string');
    expect(typeof p.title).toBe('string');
    expect(typeof p.body).toBe('string');
    expect(p.id).not.toBe('p-deleted');
    expect(promptIds.has(p.id as string)).toBe(false);
    promptIds.add(p.id as string);

    expect(Array.isArray(p.variables)).toBe(true);
    expect(Array.isArray(p.tags)).toBe(true);
    for (const tg of p.tags as unknown[]) {
      expect(typeof tg).toBe('string');
    }

    if (opts?.checkFolderId ?? true) {
      expect(p.folderId === null || (typeof p.folderId === 'string' && folderIds.has(p.folderId))).toBe(true);
    } else {
      expect(p.folderId === null || typeof p.folderId === 'string').toBe(true);
    }
    expect(p.memo === null || typeof p.memo === 'string').toBe(true);
    expect(p.sourceUrl === null || typeof p.sourceUrl === 'string').toBe(true);
    expect(typeof p.favorite).toBe('boolean');

    if (p.presets !== undefined) {
      expect(Array.isArray(p.presets)).toBe(true);
      for (const preset of p.presets as Array<Record<string, unknown>>) {
        expect(isPlainRecord(preset)).toBe(true);
        expect(typeof preset.name).toBe('string');
        expect(isPlainRecord(preset.values)).toBe(true);
        for (const val of Object.values(preset.values as Record<string, unknown>)) {
          expect(typeof val).toBe('string');
        }
      }
    }
  }

  const settings = storage['snapprompt:settings'] as Record<string, unknown> | undefined;
  if (settings !== undefined) {
    expect(isPlainRecord(settings)).toBe(true);
    for (const k of Object.keys(settings)) {
      expect(KNOWN_SETTINGS_KEYS.has(k)).toBe(true);
    }
    if (settings.popupMode !== undefined) {
      expect(VALID_POPUP_MODES.has(settings.popupMode as string)).toBe(true);
    }
  }

  const insertions = (storage['snapprompt:insertions'] ?? []) as Array<Record<string, unknown>>;
  expect(Array.isArray(insertions)).toBe(true);
  for (const r of insertions) {
    expect(isPlainRecord(r)).toBe(true);
    expect(typeof r.id).toBe('string');
    expect(typeof r.promptId).toBe('string');
    expect(typeof r.at).toBe('number');
    expect(typeof r.title).toBe('string');
    expect(typeof r.text).toBe('string');
    expect(isPlainRecord(r.values)).toBe(true);
    for (const v of Object.values(r.values as Record<string, unknown>)) {
      expect(typeof v).toBe('string');
    }
    expect(r.host === undefined || typeof r.host === 'string').toBe(true);
  }
}

async function assertSwAliveAndUiHealthy(ext: ExtensionHelpers, sender: ContentScriptSender) {
  expect(await sender.ping()).toEqual({ ok: true, data: 'pong' });
  expect(await sender.checkPrototypeClean()).toBe(true);
  const swClean = await ext.serviceWorker.evaluate(() => {
    const o = {} as Record<string, unknown>;
    return Object.keys(Object.prototype).length === 0 && o.polluted === undefined;
  });
  expect(swClean).toBe(true);

  const popup = await ext.openExtensionPage('src/popup/index.html');
  const popupErrors: string[] = [];
  popup.on('pageerror', (e) => popupErrors.push(e.message));
  await expect(popup.locator('.pp-card').first()).toBeVisible();
  await popup.close();
  expect(popupErrors).toEqual([]);

  const options = await ext.openExtensionPage('src/options/index.html');
  const optErrors: string[] = [];
  options.on('pageerror', (e) => optErrors.push(e.message));
  await options.locator('.op-nav .op-tab').nth(3).click(); // Prompts
  await expect(options.locator('.op-list .op-row').first()).toBeVisible();
  await options.locator('.op-nav .op-tab').nth(2).click(); // History
  await options.close();
  expect(optErrors).toEqual([]);
}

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

test.describe('A4-2: Message Payload Fuzzing (Content Script -> Background)', () => {
  test('unknown message types, non-object payloads, and __proto__ keys return {ok:false} without crashing SW', async ({ ext }) => {
    await seedMessageBaseline(ext);
    const { page } = await ext.openMockPage('https://chatgpt.com/');
    const sender = await attachContentScriptSender(ext, page);

    for (const payload of [123, 'PING', true, []]) {
      expect(await sender.send(payload)).toEqual(INVALID_REQUEST);
    }

    const payloads = [
      {},
      { type: '' },
      { type: 123 },
      { type: 'UNKNOWN_MESSAGE_TYPE', nested: { a: [1, 2, 3] } },
      { type: '__proto__' },
      { type: 'constructor' },
    ];

    for (const p of payloads) {
      const res = await sender.send(p);
      expect(res).toEqual({ ok: false, error: 'unhandled message' });
    }

    const protoRes = await sender.sendRawJson('{"__proto__":{"type":"PING","polluted":true}}');
    expect(protoRes).toEqual({ ok: false, error: 'unhandled message' });

    await assertStorageWellFormed(ext);
    await assertSwAliveAndUiHealthy(ext, sender);
    await sender.close();
  });

  test('PATCH_PROMPT with non-existent/deleted/bad promptId, missing/bad patch, bad rememberedValues, and __proto__ keys', async ({ ext }) => {
    await seedMessageBaseline(ext);
    const { page } = await ext.openMockPage('https://chatgpt.com/');
    const sender = await attachContentScriptSender(ext, page);

    // Non-existent / deleted prompt IDs must not resurrect prompts
    for (const badId of ['p-deleted', 'non-existent', '', 123, null, {}]) {
      const res = await sender.send({
        type: 'PATCH_PROMPT',
        promptId: badId,
        patch: { rememberedValues: { name: 'Injected' } },
      });
      expect(res).toEqual(typeof badId === 'string' && badId
        ? { ok: false, error: 'common.promptDeleted' } : INVALID_REQUEST);
    }

    // Missing / null / empty patch on existing p-1 must fail cleanly without corrupting p-1
    for (const badPatch of [
      undefined, null, 'bad', 42, {}, { rememberedValues: null }, { preset: null },
      { rememberedValues: 'bad' }, { rememberedValues: { name: 999 } },
    ]) {
      const res = await sender.send({ type: 'PATCH_PROMPT', promptId: 'p-1', patch: badPatch });
      expect(res).toEqual(INVALID_REQUEST);
    }

    expect(await sender.sendRawJson(
      '{"type":"PATCH_PROMPT","promptId":"p-1","patch":{"rememberedValues":{"__proto__":"evil","constructor":"evil","toString":"evil"}}}',
    )).toEqual(INVALID_REQUEST);
    expect(await sender.sendRawJson(
      '{"type":"PATCH_PROMPT","promptId":"p-1","patch":{"preset":{"name":"SafePreset","values":{"__proto__":"evil","name":"Bob"}}}}',
    )).toEqual(INVALID_REQUEST);

    const stored = (await ext.readStorage('snapprompt:prompts'))['snapprompt:prompts'] as Array<{
      id: string;
      variables: Array<{ name: string; lastValue: string | null }>;
    }>;
    expect(stored).toHaveLength(1);
    expect(stored[0].variables[0].lastValue).toBe('old');

    await assertStorageWellFormed(ext);
    await assertSwAliveAndUiHealthy(ext, sender);
    await sender.close();
  });

  test('PATCH_PROMPT and SAVE_PROMPT with huge strings (1-5 MB and >10 MB quota)', async ({ ext }) => {
    test.setTimeout(60_000);
    await seedMessageBaseline(ext);
    const { page } = await ext.openMockPage('https://chatgpt.com/');
    const sender = await attachContentScriptSender(ext, page);

    // 1.5 MB SAVE_PROMPT fits in 10MB storage
    const res15m = (await sender.sendFromExpression(
      `({ type: 'SAVE_PROMPT', prompt: { title: 'Huge 1.5MB', body: 'A'.repeat(1_500_000), folderId: null, tags: [], memo: null, sourceUrl: null } })`,
    )) as { ok?: boolean };
    expect(res15m?.ok).toBe(true);

    // 2 MB PATCH_PROMPT rememberedValues fits
    const resPatch2m = (await sender.sendFromExpression(
      `({ type: 'PATCH_PROMPT', promptId: 'p-1', patch: { rememberedValues: { name: 'B'.repeat(2_000_000) } } })`,
    )) as { ok?: boolean };
    expect(resPatch2m?.ok).toBe(true);

    // 5 MB SAVE_PROMPT + 6 MB SAVE_PROMPT -> exceeds 10 MB quota -> { ok: false, error: 'common.storageFull' }
    const res5m = (await sender.sendFromExpression(
      `({ type: 'SAVE_PROMPT', prompt: { title: 'Huge 5MB', body: 'C'.repeat(5_000_000), folderId: null, tags: [], memo: null, sourceUrl: null } })`,
    )) as { ok?: boolean; error?: string };
    if (res5m?.ok === false) {
      expect(res5m.error).toBe('common.storageFull');
    }

    const resOverQuota = (await sender.sendFromExpression(
      `({ type: 'SAVE_PROMPT', prompt: { title: 'Too Big', body: 'D'.repeat(11_000_000), folderId: null, tags: [], memo: null, sourceUrl: null } })`,
    )) as { ok?: boolean; error?: string };
    expect(resOverQuota).toEqual({ ok: false, error: 'common.storageFull' });

    await assertStorageWellFormed(ext);
    await assertSwAliveAndUiHealthy(ext, sender);
    await sender.close();
  });

  test('SAVE_PROMPT with extra __proto__/constructor keys does not pollute Object.prototype', async ({ ext }) => {
    await seedMessageBaseline(ext);
    const { page } = await ext.openMockPage('https://chatgpt.com/');
    const sender = await attachContentScriptSender(ext, page);

    const before = await ext.readStorage('snapprompt:prompts');
    const protoSave = await sender.sendRawJson(
      '{"type":"SAVE_PROMPT","prompt":{"title":"Proto Safe","body":"Body","folderId":null,"tags":[],"memo":null,"sourceUrl":null,"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}}',
    );
    expect(protoSave).toEqual(INVALID_REQUEST);
    expect(await ext.readStorage('snapprompt:prompts')).toEqual(before);

    await assertStorageWellFormed(ext);
    await assertSwAliveAndUiHealthy(ext, sender);
    await sender.close();
  });

  test('PROMPT_USED without text on non-existent/bad promptId, INSERT_INTO_TAB malformed, SET_POPUP_MODE undefined', async ({ ext }) => {
    await seedMessageBaseline(ext);
    const { page } = await ext.openMockPage('https://chatgpt.com/');
    const sender = await attachContentScriptSender(ext, page);

    const historyKeys = ['snapprompt:usage', 'snapprompt:insertions'];
    const before = await ext.readStorage(historyKeys);
    for (const missingId of ['p-deleted', 'missing']) {
      expect(await sender.send({ type: 'PROMPT_USED', promptId: missingId })).toEqual({ ok: true });
    }
    for (const badId of [undefined, '', ' ', 123, null]) {
      expect(await sender.send({ type: 'PROMPT_USED', promptId: badId })).toEqual(INVALID_REQUEST);
    }
    expect(await ext.readStorage(historyKeys)).toEqual(before);

    // INSERT_INTO_TAB malformed inputs
    const insertCases = [
      { type: 'INSERT_INTO_TAB' },
      { type: 'INSERT_INTO_TAB', promptId: 'p-deleted' },
      { type: 'INSERT_INTO_TAB', promptId: 123 },
      { type: 'INSERT_INTO_TAB', promptId: 'p-1', windowId: 'not-a-number' },
      { type: 'INSERT_INTO_TAB', promptId: 'p-1', windowId: 9999999 },
    ];
    for (const msg of insertCases) {
      const res = (await sender.send(msg)) as { ok?: boolean; data?: unknown };
      if (res?.ok === true) {
        expect(res.data).toBe('needs-copy');
      } else {
        expect(res?.ok).toBe(false);
      }
    }

    // SET_POPUP_MODE with undefined mode harmlessly re-syncs stored mode
    const modeSync = (await sender.send({ type: 'SET_POPUP_MODE' })) as { ok?: boolean };
    expect(modeSync).toEqual({ ok: true });
    expect(await page.locator('#editor').inputValue()).toBe('');

    await assertStorageWellFormed(ext);
    await assertSwAliveAndUiHealthy(ext, sender);
    await sender.close();
  });

  test('seeded 40-case random message fuzzer keeps SW alive and storage well-formed', async ({ ext }) => {
    test.setTimeout(60_000);
    const SEED = 20261208;
    console.log(`[A4-2] Running 40 seeded message fuzz payloads with SEED=${SEED}`);
    const rng = mulberry32(SEED);
    const pick = <T,>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];

    await seedMessageBaseline(ext);
    const { page } = await ext.openMockPage('https://chatgpt.com/');
    const sender = await attachContentScriptSender(ext, page);

    for (let i = 0; i < 40; i++) {
      const category = i % 5;
      let payload: unknown;
      if (category === 0) {
        payload = pick([123, 'str', [], {}, { type: `UNKNOWN_${i}` }, { type: '__proto__' }]);
      } else if (category === 1) {
        payload = {
          type: 'PATCH_PROMPT',
          promptId: pick(['missing', 'p-deleted', 123, null, 'p-1']),
          patch: pick([null, 'bad', {}, { rememberedValues: null }, { rememberedValues: { name: 123 } }, { preset: null }]),
        };
      } else if (category === 2) {
        payload = {
          type: 'INSERT_INTO_TAB',
          promptId: pick(['p-deleted', 'non-existent', 123, null]),
          windowId: pick(['bad', -1, 999999]),
        };
      } else if (category === 3) {
        payload = {
          type: 'PROMPT_USED',
          promptId: pick(['missing', 'p-deleted', 123, 'p-1']),
        };
      } else {
        payload = {
          type: 'SET_POPUP_MODE',
        };
      }

      const res = (await sender.send(payload)) as { ok?: boolean; data?: unknown };
      expect(res && typeof res === 'object' && 'ok' in res).toBe(true);
      expect(await sender.ping()).toEqual({ ok: true, data: 'pong' });
    }

    await assertStorageWellFormed(ext);
    await assertSwAliveAndUiHealthy(ext, sender);
    await sender.close();
  });

  test('null messages and malformed SAVE_PROMPT receive an invalid request response', async ({ ext }) => {
    await seedMessageBaseline(ext);
    const { page } = await ext.openMockPage('https://chatgpt.com/');
    const sender = await attachContentScriptSender(ext, page);

    const invalidPayloads = [
      null,
      { type: 'SAVE_PROMPT' },
      { type: 'SAVE_PROMPT', prompt: null },
      { type: 'SAVE_PROMPT', prompt: 'not-object' },
      { type: 'SAVE_PROMPT', prompt: { title: 'No body', folderId: null, tags: [], memo: null, sourceUrl: null } },
      { type: 'SAVE_PROMPT', prompt: { title: 'Num body', body: 123, folderId: null, tags: [], memo: null, sourceUrl: null } },
    ];

    const before = await ext.readStorage('snapprompt:prompts');
    for (const payload of invalidPayloads) {
      expect(await sender.send(payload)).toEqual(INVALID_REQUEST);
    }
    expect(await ext.readStorage('snapprompt:prompts')).toEqual(before);

    await sender.close();
  });

  test('PATCH_PROMPT rejects malformed presets and non-string values', async ({ ext }) => {
    await seedMessageBaseline(ext);
    const { page } = await ext.openMockPage('https://chatgpt.com/');
    const sender = await attachContentScriptSender(ext, page);

    const badPresets: unknown[] = [
      'bad',
      { name: 123, values: 'not-an-object' },
      { name: 'bad-vals', values: { name: 123, extra: null, nested: { a: 1 } } },
      {},
    ];
    const before = await ext.readStorage('snapprompt:prompts');
    for (const preset of badPresets) {
      const res = await sender.send({
        type: 'PATCH_PROMPT',
        promptId: 'p-1',
        patch: { preset },
      });
      expect(res).toEqual(INVALID_REQUEST);
    }
    expect(await ext.readStorage('snapprompt:prompts')).toEqual(before);

    await assertStorageWellFormed(ext);
    await sender.close();
  });

  test('SAVE_PROMPT rejects wrong field types and keeps library/UI intact', async ({ ext }) => {
    await seedMessageBaseline(ext);
    const { page } = await ext.openMockPage('https://chatgpt.com/');
    const sender = await attachContentScriptSender(ext, page);

    const before = await ext.readStorage('snapprompt:prompts');
    const res1 = await sender.send({
      type: 'SAVE_PROMPT',
      prompt: {
        title: 123,
        body: 'Valid body',
        folderId: 999,
        tags: 'not-an-array',
        memo: ['bad'],
        sourceUrl: false,
      },
    });
    expect(res1).toEqual(INVALID_REQUEST);

    const res2 = await sender.send({
      type: 'SAVE_PROMPT',
      prompt: { body: 'Missing required fields' },
    });
    expect(res2).toEqual(INVALID_REQUEST);
    expect(await ext.readStorage('snapprompt:prompts')).toEqual(before);

    await assertStorageWellFormed(ext);
    await assertSwAliveAndUiHealthy(ext, sender);
    await sender.close();
  });

  test('SAVE_PROMPT saves a prompt with a dangling folderId as uncategorized', async ({ ext }) => {
    await seedMessageBaseline(ext);
    const { page } = await ext.openMockPage('https://chatgpt.com/');
    const sender = await attachContentScriptSender(ext, page);

    const res = await sender.send({
      type: 'SAVE_PROMPT',
      prompt: {
        title: 'Dangling Folder',
        body: 'Body',
        folderId: 'non-existent-folder',
        tags: [],
        memo: null,
        sourceUrl: null,
      },
    });
    expect(res).toEqual({ ok: true });

    const stored = await ext.readStorage('snapprompt:prompts');
    expect(stored['snapprompt:prompts']).toMatchObject([
      { title: 'Dangling Folder', folderId: null },
      { id: 'p-1', folderId: 'f-1' },
    ]);
    await assertStorageWellFormed(ext, { checkFolderId: true });
    await sender.close();
  });

  test('PROMPT_USED validates text, values, and host before writing usage or history', async ({ ext }) => {
    await seedMessageBaseline(ext);
    const { page } = await ext.openMockPage('https://chatgpt.com/');
    const sender = await attachContentScriptSender(ext, page);

    const historyKeys = ['snapprompt:usage', 'snapprompt:insertions'];
    const before = await ext.readStorage(historyKeys);
    for (const fields of [
      { text: 12345, values: 'not-a-record', host: { bad: true } },
      { text: 12345 }, { text: null }, { values: [] }, { values: null },
      { values: { name: 12345 } }, { host: { bad: true } }, { host: null },
    ]) {
      const res = await sender.send({ type: 'PROMPT_USED', promptId: 'p-1', text: 'Valid text', ...fields });
      expect(res).toEqual(INVALID_REQUEST);
    }
    expect(await ext.readStorage(historyKeys)).toEqual(before);

    await assertStorageWellFormed(ext);
    await assertSwAliveAndUiHealthy(ext, sender);
    await sender.close();
  });

  test('Options History displays usable entries when legacy insertion data is malformed', async ({ ext }) => {
    await seedMessageBaseline(ext);
    const shared = { at: Date.now(), promptId: 'p-1', title: 'Prompt One' };
    await ext.writeStorage({
      'snapprompt:insertions': [
        { ...shared, id: 'bad-text', text: 12345, values: {}, host: 'bad-text.example' },
        null,
        { ...shared, id: 'bad-metadata', text: 'Usable legacy text', values: 'not-a-record', host: { bad: true } },
        { ...shared, id: 'valid', text: 'Valid history text', values: { name: 'Alice' }, host: 'chatgpt.com' },
      ],
    });

    const options = await ext.openExtensionPage('src/options/index.html');
    const errors: string[] = [];
    options.on('pageerror', (error) => errors.push(error.message));
    await options.getByRole('button', { name: 'History', exact: true }).click();
    const rows = options.locator('.op-list .op-row');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText('Usable legacy text');
    await expect(rows.nth(0).locator('.op-row-sub')).toHaveCount(1);
    await expect(rows.nth(1)).toContainText('Valid history text');
    await expect(rows.nth(1)).toContainText('chatgpt.com');
    expect(errors).toEqual([]);
  });

  test('SET_POPUP_MODE rejects invalid mode values and preserves saved settings', async ({ ext }) => {
    await seedMessageBaseline(ext);
    const { page } = await ext.openMockPage('https://chatgpt.com/');
    const sender = await attachContentScriptSender(ext, page);

    const before = await ext.readStorage('snapprompt:settings');
    for (const badMode of ['invalid-mode', 123, null, '__proto__', {}]) {
      const res = await sender.send({ type: 'SET_POPUP_MODE', mode: badMode });
      expect(res).toEqual(INVALID_REQUEST);
    }
    expect(await ext.readStorage('snapprompt:settings')).toEqual(before);

    await assertStorageWellFormed(ext);
    await sender.close();
  });
});
