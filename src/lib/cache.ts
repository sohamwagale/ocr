import type { EngineConfig, ParsedDocument } from '../types/schema';

const DB_NAME = 'bento-ocr-cache-v1';
const STORE_NAME = 'parsed-docs';

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes.slice());
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function buildCacheKey(fileHash: string, config: EngineConfig): string {
  const modelKey =
    config.engine === 'paddle-js'
      ? `${config.paddleModel}-${config.paddleBackend}`
      : config.tesseractLangs.slice().sort().join('+');
  const rangeKey = config.pageRange?.join(',') || 'all';
  const rotKey = `${config.autoRotate ? 'auto' : 'noauto'}:${JSON.stringify(config.pageRotations ?? {})}`;
  return `${fileHash}::${config.engine}::${modelKey}::${config.resolution}::${config.binarize}::${rangeKey}::${rotKey}`;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getCachedDocument(key: string): Promise<ParsedDocument | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as ParsedDocument) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function setCachedDocument(key: string, doc: ParsedDocument): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(doc, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore storage quota errors
  }
}
