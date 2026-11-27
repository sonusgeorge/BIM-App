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

export async function putCachedFragments(
  key: string,
  buffer: ArrayBuffer,
): Promise<void> {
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
