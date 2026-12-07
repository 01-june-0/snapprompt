import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { onMessage } from '@shared/messaging';
import { StorageQuotaError } from '@shared/store';

type Listener = Parameters<typeof chrome.runtime.onMessage.addListener>[0];
const addListener = vi.fn<(listener: Listener) => void>();

beforeEach(() => {
  addListener.mockClear();
  vi.stubGlobal('chrome', { runtime: { onMessage: { addListener } } });
});

afterEach(() => vi.unstubAllGlobals());

it.each([
  [new Error('handler failed'), 'Error: handler failed'],
  [new StorageQuotaError('quota exceeded'), 'common.storageFull'],
])('replies when the handler throws synchronously (%s)', (error, key) => {
  onMessage(() => { throw error; });
  const listener = addListener.mock.calls[0][0];
  const reply = vi.fn();
  expect(listener({ type: 'PING' }, {}, reply)).toBe(false);
  expect(reply).toHaveBeenCalledExactlyOnceWith({ ok: false, error: key });
});

it('keeps the channel open and maps an asynchronous quota rejection', async () => {
  onMessage(async () => { throw new StorageQuotaError('quota exceeded'); });
  const listener = addListener.mock.calls[0][0];
  const response = new Promise((resolve) => {
    expect(listener({ type: 'PING' }, {}, resolve)).toBe(true);
  });
  await expect(response).resolves.toEqual({ ok: false, error: 'common.storageFull' });
});

it('rejects non-object messages before calling the handler', () => {
  const handler = vi.fn();
  onMessage(handler);
  const listener = addListener.mock.calls[0][0];
  for (const payload of [null, 'PING', 42, []]) {
    const reply = vi.fn();
    expect(listener(payload, {}, reply)).toBe(false);
    expect(reply).toHaveBeenCalledExactlyOnceWith({ ok: false, error: 'common.invalidRequest' });
  }
  expect(handler).not.toHaveBeenCalled();
});
