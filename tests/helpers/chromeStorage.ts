import { vi } from 'vitest';

type Entries = Record<string, unknown>;
type KeyList = string | string[] | null;
type ChangeListener = Parameters<typeof chrome.storage.onChanged.addListener>[0];
type Protocol = 'chrome-extension:' | 'https:';

export const QUOTA_BYTES = 10_485_760;

function matchingEntries(data: Entries, keys: KeyList): Entries {
  if (keys === null) return data;
  return Object.fromEntries(
    (typeof keys === 'string' ? [keys] : keys)
      .filter((key) => Object.hasOwn(data, key))
      .map((key) => [key, data[key]]),
  );
}

export function storageBytes(data: Entries): number {
  return Object.entries(data).reduce((sum, [key, value]) => sum + key.length + JSON.stringify(value).length, 0);
}

export function installChromeStorage({
  initial = {},
  quotaBytes,
  protocol = 'chrome-extension:',
  runtime,
}: {
  initial?: Entries;
  quotaBytes?: number;
  protocol?: Protocol;
  runtime?: { sendMessage: (message: unknown) => Promise<unknown> };
} = {}) {
  let data: Entries = JSON.parse(JSON.stringify(initial));
  const listeners = new Set<ChangeListener>();

  const emitChange: ChangeListener = (changes, areaName) => {
    for (const listener of listeners) listener(structuredClone(changes), areaName);
  };

  function commit(next: Entries, keys: string[]) {
    const changes = Object.fromEntries(keys.flatMap((key) => {
      if (JSON.stringify(data[key]) === JSON.stringify(next[key])) return [];
      const change: chrome.storage.StorageChange = {};
      if (Object.hasOwn(data, key)) change.oldValue = data[key];
      if (Object.hasOwn(next, key)) change.newValue = next[key];
      return [[key, change]];
    }));
    data = next;
    if (Object.keys(changes).length) emitChange(changes, 'local');
  }

  const local = {
    QUOTA_BYTES,
    get: async (keys: KeyList | Entries = null) => {
      if (keys !== null && typeof keys === 'object' && !Array.isArray(keys)) {
        return structuredClone({ ...keys, ...matchingEntries(data, Object.keys(keys)) });
      }
      return structuredClone(matchingEntries(data, keys));
    },
    set: vi.fn(async (patch: Entries) => {
      const storedPatch: Entries = JSON.parse(JSON.stringify(patch));
      const next = { ...data, ...storedPatch };
      if (quotaBytes !== undefined && storageBytes(next) > quotaBytes) {
        throw new Error('QUOTA_BYTES quota exceeded');
      }
      commit(next, Object.keys(storedPatch));
    }),
    remove: async (keys: string | string[]) => {
      const removed = typeof keys === 'string' ? [keys] : keys;
      const next = { ...data };
      for (const key of removed) delete next[key];
      commit(next, removed);
    },
    clear: async () => commit({}, Object.keys(data)),
    getBytesInUse: async (keys: KeyList = null) => storageBytes(matchingEntries(data, keys)),
  };

  const pendingLocks = new Map<string, Promise<void>>();
  const locks = {
    request: vi.fn(async <T>(name: string, work: (lock: Pick<Lock, 'name' | 'mode'>) => T | Promise<T>): Promise<T> => {
      const result = (pendingLocks.get(name) ?? Promise.resolve()).then(() => work({ name, mode: 'exclusive' }));
      const settled = result.then(() => {}, () => {});
      pendingLocks.set(name, settled);
      try {
        return await result;
      } finally {
        if (pendingLocks.get(name) === settled) pendingLocks.delete(name);
      }
    }),
  };

  function setProtocol(next: Protocol) {
    vi.stubGlobal('location', { protocol: next });
  }

  vi.stubGlobal('chrome', {
    storage: {
      local,
      onChanged: {
        addListener: (listener: ChangeListener) => listeners.add(listener),
        removeListener: (listener: ChangeListener) => listeners.delete(listener),
      },
    },
    runtime,
  });
  vi.stubGlobal('navigator', { locks });
  setProtocol(protocol);
  return { local, locks, setProtocol, emitChange };
}
