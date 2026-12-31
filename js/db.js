/**
 * IndexedDB storage for the diary, water, weights, settings and API keys.
 *
 * API keys live in their own `secrets` store so backups can never include
 * them: export reads only DATA_STORES.
 */

const DB_NAME = 'nutrition-tracker';
const DB_VERSION = 1;

/** Stores included in backups. `secrets` is deliberately absent. */
export const DATA_STORES = ['entries', 'water', 'weights', 'meta'];

let dbPromise = null;

/**
 * Open the database, creating stores on first run.
 *
 * @returns The open database.
 */
export function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of ['entries', 'water', 'weights']) {
        if (!db.objectStoreNames.contains(name)) {
          const store = db.createObjectStore(name, { keyPath: 'id' });
          store.createIndex('date', 'date');
        }
      }
      for (const name of ['meta', 'secrets']) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: 'key' });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

async function run(storeName, mode, makeRequest) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const req = makeRequest(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
}

/**
 * Read one record by key.
 *
 * @param store - Store name.
 * @param key - Primary key.
 * @returns The record, or undefined.
 */
export function getOne(store, key) {
  return run(store, 'readonly', (s) => s.get(key));
}

/**
 * Insert or replace one record.
 *
 * @param store - Store name.
 * @param value - The record, including its key.
 */
export function putOne(store, value) {
  return run(store, 'readwrite', (s) => s.put(value));
}

/**
 * Insert or replace several records in one transaction.
 *
 * If any write fails, none of them are kept.
 *
 * @param store - Store name.
 * @param values - The records.
 */
export async function putMany(store, values) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    const s = tx.objectStore(store);
    for (const v of values) s.put(v);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
}

/**
 * Delete one record by key.
 *
 * @param store - Store name.
 * @param key - Primary key.
 */
export function deleteOne(store, key) {
  return run(store, 'readwrite', (s) => s.delete(key));
}

/**
 * Read every record in a store.
 *
 * @param store - Store name.
 * @returns All records.
 */
export function getAll(store) {
  return run(store, 'readonly', (s) => s.getAll());
}

/**
 * Read records for one date, or for an inclusive range of dates.
 *
 * @param store - 'entries', 'water' or 'weights'.
 * @param start - First date key.
 * @param end - Last date key; defaults to `start`.
 * @returns Matching records.
 */
export function getByDate(store, start, end = start) {
  return run(store, 'readonly', (s) =>
    s.index('date').getAll(IDBKeyRange.bound(start, end)),
  );
}

/**
 * Read a setting from the meta store.
 *
 * @param key - Setting name.
 * @param fallback - Value when unset.
 * @returns The stored value or the fallback.
 */
export async function getMeta(key, fallback = null) {
  const row = await getOne('meta', key);
  return row === undefined ? fallback : row.value;
}

/**
 * Save a setting to the meta store.
 *
 * @param key - Setting name.
 * @param value - Any structured-cloneable value.
 */
export function setMeta(key, value) {
  return putOne('meta', { key, value });
}

/**
 * Read an API key from on-device storage.
 *
 * @param key - Secret name, e.g. 'geminiKey'.
 * @returns The secret, or an empty string.
 */
export async function getSecret(key) {
  const row = await getOne('secrets', key);
  return row?.value ?? '';
}

/**
 * Save an API key on the device, or delete it when empty.
 *
 * @param key - Secret name.
 * @param value - The secret.
 */
export function setSecret(key, value) {
  const v = String(value ?? '').trim();
  return v ? putOne('secrets', { key, value: v }) : deleteOne('secrets', key);
}

/**
 * Read every backed-up store in one consistent transaction.
 *
 * @returns An object keyed by store name.
 */
export async function readAllData() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DATA_STORES, 'readonly');
    const out = {};
    for (const name of DATA_STORES) {
      const req = tx.objectStore(name).getAll();
      req.onsuccess = () => {
        out[name] = req.result;
      };
    }
    tx.oncomplete = () => resolve(out);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
}

/**
 * Replace every backed-up store with new data, atomically.
 *
 * If any write fails the transaction aborts and the old data stays.
 *
 * @param data - An object keyed by store name, each an array of records.
 */
export async function replaceAllData(data) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DATA_STORES, 'readwrite');
    for (const name of DATA_STORES) {
      const store = tx.objectStore(name);
      store.clear();
      for (const row of data[name] ?? []) store.put(row);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
}

/**
 * List diary entries for a date, oldest first.
 *
 * @param date - A date key.
 * @returns Entries.
 */
export async function listEntries(date) {
  const rows = await getByDate('entries', date);
  return rows.sort((a, b) => a.createdAt - b.createdAt);
}

/**
 * Check whether the diary has at least one entry.
 *
 * @returns True if any entry exists.
 */
export async function hasAnyEntry() {
  const count = await run('entries', 'readonly', (s) => s.count());
  return count > 0;
}

/**
 * Record the first time the app was opened, once.
 */
export async function markFirstUse() {
  if ((await getMeta('firstUse')) === null) {
    await setMeta('firstUse', Date.now());
  }
}

/**
 * Ask the browser not to evict this app's storage under pressure.
 *
 * @returns True if storage is persistent.
 */
export async function requestPersistence() {
  try {
    if (await navigator.storage?.persisted?.()) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
