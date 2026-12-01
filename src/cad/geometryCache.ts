/**
 * Per-piece geometry cache.
 *
 * A solid is reused when its piece version and the inputs that piece reads are
 * unchanged. The copy in memory serves the open page; IndexedDB serves the next
 * time the page is opened. Export builds stay on the raw builders, at their own
 * segment counts, and never read this cache.
 */
import { geometries } from "@jscad/modeling";
import type { Geom3 } from "@jscad/modeling/src/geometries/types";

const DB_NAME = "fv0-cad";
const DB_VERSION = 1;
const META = "meta";
const BINS = "bins";
/** A couple of setups can stay cached for each piece. Older copies are dropped. */
const KEEP_PER_PART = 4;

export type PartLoadSource = "memory" | "browser" | "built";

export type PartLoad = {
  part: string;
  source: PartLoadSource;
};

type MetaRow = { key: string; part: string; savedAt: number };
type BinRow = { key: string; bin: ArrayBuffer };

const memory = new Map<string, Geom3>();
const inflight = new Map<string, Promise<{ solid: Geom3; source: PartLoadSource }>>();
const recent: PartLoad[] = [];

let opening: Promise<IDBDatabase | null> | null = null;

function note(part: string, source: PartLoadSource): void {
  recent.push({ part, source });
  if (recent.length > 30) recent.shift();
  if (typeof window === "undefined") return;
  (window as unknown as { __fv0PartLoads?: PartLoad[] }).__fv0PartLoads = recent.slice();
}

/** Loads recorded since this page was opened, oldest first. */
export function recentPartLoads(): readonly PartLoad[] {
  return recent;
}

/** JSON with object keys sorted, so the same inputs always produce the same cache key. */
export function stableJson(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value === "number" || typeof value === "boolean" || typeof value === "string") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) return `[${value.map((item) => stableJson(item)).join(",")}]`;
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(",")}}`;
  }
  return "null";
}

function cacheKey(part: string, rev: number, params: unknown): string {
  return `${part}:${rev}:${stableJson(params)}`;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (opening) return opening;
  opening = new Promise((resolve) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(META)) {
        const meta = db.createObjectStore(META, { keyPath: "key" });
        meta.createIndex("part", "part", { unique: false });
      }
      if (!db.objectStoreNames.contains(BINS)) {
        db.createObjectStore(BINS, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  return opening;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readBin(key: string): Promise<ArrayBuffer | null> {
  const db = await openDb();
  if (!db) return null;
  const tx = db.transaction(BINS, "readonly");
  const row = await requestResult(tx.objectStore(BINS).get(key) as IDBRequest<BinRow | undefined>);
  return row?.bin ?? null;
}

async function deleteKey(key: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([META, BINS], "readwrite");
    tx.objectStore(META).delete(key);
    tx.objectStore(BINS).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function writeBin(part: string, key: string, bin: ArrayBuffer): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([META, BINS], "readwrite");
    const meta = tx.objectStore(META);
    const bins = tx.objectStore(BINS);
    meta.put({ key, part, savedAt: Date.now() } satisfies MetaRow);
    bins.put({ key, bin } satisfies BinRow);
    const listed = meta.index("part").getAll(part) as IDBRequest<MetaRow[]>;
    listed.onsuccess = () => {
      const rows = listed.result;
      if (rows.length <= KEEP_PER_PART) return;
      rows.sort((a, b) => b.savedAt - a.savedAt);
      for (const old of rows.slice(KEEP_PER_PART)) {
        meta.delete(old.key);
        bins.delete(old.key);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function resolveSolid(
  part: string,
  key: string,
  build: () => Geom3 | Promise<Geom3>,
): Promise<{ solid: Geom3; source: PartLoadSource }> {
  try {
    const bin = await readBin(key);
    if (bin) {
      try {
        const solid = geometries.geom3.fromCompactBinary(new Float32Array(bin));
        memory.set(key, solid);
        note(part, "browser");
        return { solid, source: "browser" };
      } catch {
        await deleteKey(key).catch(() => undefined);
      }
    }
  } catch {
    /* A cache miss falls through to a fresh build. */
  }

  const solid = await build();
  memory.set(key, solid);
  try {
    const packed = geometries.geom3.toCompactBinary(solid);
    const copy = new ArrayBuffer(packed.byteLength);
    new Uint8Array(copy).set(new Uint8Array(packed.buffer, packed.byteOffset, packed.byteLength));
    await writeBin(part, key, copy);
  } catch {
    /* This page still holds the solid in memory. */
  }
  note(part, "built");
  return { solid, source: "built" };
}

/**
 * Return the solid for `part` at `rev` and `params`.
 * Memory is checked first, then the browser store, then `build`.
 */
export function loadCachedSolid(
  part: string,
  rev: number,
  params: unknown,
  build: () => Geom3 | Promise<Geom3>,
): Promise<{ solid: Geom3; source: PartLoadSource }> {
  const key = cacheKey(part, rev, params);
  const remembered = memory.get(key);
  if (remembered) {
    note(part, "memory");
    return Promise.resolve({ solid: remembered, source: "memory" });
  }
  const pending = inflight.get(key);
  if (pending) return pending;
  const work = resolveSolid(part, key, build);
  inflight.set(key, work);
  void work.finally(() => {
    if (inflight.get(key) === work) inflight.delete(key);
  });
  return work;
}
