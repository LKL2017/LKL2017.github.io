const storeMap = new Map<string, string>();
let setItemCallCount = 0;

const memoryStorage: Storage = {
  get length() {
    return storeMap.size;
  },
  clear() {
    storeMap.clear();
  },
  getItem(key: string) {
    return storeMap.get(key) ?? null;
  },
  key(index: number) {
    return Array.from(storeMap.keys())[index] ?? null;
  },
  removeItem(key: string) {
    storeMap.delete(key);
  },
  setItem(key: string, value: string) {
    setItemCallCount += 1;
    storeMap.set(key, String(value));
  },
};

Object.defineProperty(globalThis, 'localStorage', {
  value: memoryStorage,
  configurable: true,
  writable: true,
});

if (typeof (globalThis as { window?: unknown }).window === 'undefined') {
  Object.defineProperty(globalThis, 'window', {
    value: globalThis,
    configurable: true,
    writable: true,
  });
}

export function getStorageSetItemCount(): number {
  return setItemCallCount;
}

export function resetStorageSpy(): void {
  setItemCallCount = 0;
}

export function getRawStorageMap(): Map<string, string> {
  return storeMap;
}
