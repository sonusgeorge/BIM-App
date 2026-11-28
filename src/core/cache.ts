import { createStore, del, get, keys, set, delMany } from "idb-keyval";

const store = createStore("bim-viewer", "fragments-cache");

/**
 * Cached fragments are only readable by the fragments library version that
 * wrote them, so every key is prefixed with that version (injected at build
 * time by vite.config.ts). Upgrading the library then misses the cache and
 * re-converts instead of failing to open stale data.
 */
const FORMAT_PREFIX = `frags-${__FRAGMENTS_VERSION__}|`;

export function cacheKey(file: {
  name: string;
  size: number;
  lastModified: number;
}): string {
  return `${file.name}|${file.size}|${file.lastModified}`;
}

export async function getCachedFragments(
  key: string,
): Promise<ArrayBuffer | undefined> {
  return get<ArrayBuffer>(FORMAT_PREFIX + key, store);
}

/** The file-name part of a cache key (`name|size|lastModified`). */
function fileNameOfKey(key: string): string {
  const last = key.lastIndexOf("|");
  const prev = last > 0 ? key.lastIndexOf("|", last - 1) : -1;
  return prev >= 0 ? key.slice(0, prev) : key;
}

/**
 * Cache entries for older versions of the same file name. Each Revit
 * re-export (or edited IFC) gets a new key, so without this every version
 * would stay in the browser's storage.
 */
export function supersededKeys(
  allKeys: IDBValidKey[],
  key: string,
  formatPrefix: string,
): string[] {
  const name = fileNameOfKey(key);
  return allKeys.filter((k): k is string => {
    if (typeof k !== "string") return false;
    const bare = k.startsWith(formatPrefix)
      ? k.slice(formatPrefix.length)
      : k.startsWith("units|")
        ? k.slice("units|".length)
        : null;
    return bare !== null && bare !== key && fileNameOfKey(bare) === name;
  });
}

export async function putCachedFragments(
  key: string,
  buffer: ArrayBuffer,
): Promise<void> {
  const old = supersededKeys(await keys(store), key, FORMAT_PREFIX);
  if (old.length > 0) await delMany(old, store);
  await set(FORMAT_PREFIX + key, buffer, store);
}

export async function deleteCachedFragments(key: string): Promise<void> {
  await del(FORMAT_PREFIX + key, store);
}

/** Removes entries written by other fragments versions (unreadable now). */
export async function pruneStaleCache(): Promise<number> {
  const stale = (await keys(store)).filter(
    (k) =>
      typeof k !== "string" ||
      (!k.startsWith(FORMAT_PREFIX) && !k.startsWith("units|")),
  );
  if (stale.length > 0) await delMany(stale, store);
  return stale.length;
}

export async function getCachedUnitSystem(
  key: string,
): Promise<"metric" | "imperial" | undefined> {
  return get(`units|${key}`, store);
}

export async function putCachedUnitSystem(
  key: string,
  system: "metric" | "imperial",
): Promise<void> {
  await set(`units|${key}`, system, store);
}
