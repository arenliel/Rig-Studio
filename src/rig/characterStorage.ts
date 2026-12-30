import type {
  CharacterLibraryEntry,
  RigAssetBundle,
  RigDefinition,
  RigPoseProfile,
} from '../types/rig';
import type { RawLayerEntry } from './rigLoader';

const DB_NAME = 'aren_rig_studio_characters_db';
const DB_VERSION = 1;
const STORE_NAME = 'characters';

const INDEX_STORAGE_KEY = 'rig_studio_character_index_v1';
const ACTIVE_CHAR_KEY = 'rig_studio_active_character_v1';

export const AREN_SYSTEM_ID = 'aren-base';

export interface StoredCharacterRecord {
  id: string;
  name: string;
  sourceName: string;
  updatedAt: string;
  canvasWidth: number;
  canvasHeight: number;
  rawLayers: Record<string, RawLayerEntry>;
  layerBlobs: Record<string, Blob>;
  slotMap: Record<string, string>;
  rigDefinition: RigDefinition;
  profile: RigPoseProfile;
}

export interface LoadedCharacterData {
  id: string;
  name: string;
  sourceName: string;
  updatedAt: string;
  canvasWidth: number;
  canvasHeight: number;
  rawLayers: Record<string, RawLayerEntry>;
  rawImages: Record<string, HTMLImageElement | HTMLCanvasElement>;
  slotMap: Record<string, string>;
  rigDefinition: RigDefinition;
  profile: RigPoseProfile;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no está disponible en este navegador.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Error abriendo IndexedDB'));
  });
}

async function withDb<T>(fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const db = await openDb();
  try {
    return await fn(db);
  } finally {
    db.close();
  }
}

export async function imageToPngBlob(
  img: HTMLImageElement | HTMLCanvasElement
): Promise<Blob | null> {
  if (img instanceof HTMLCanvasElement) {
    return new Promise((resolve) => img.toBlob((b) => resolve(b), 'image/png'));
  }
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) {
    c.width = 0;
    c.height = 0;
    return null;
  }
  ctx.drawImage(img, 0, 0);
  return new Promise((resolve) =>
    c.toBlob((b) => {
      c.width = 0;
      c.height = 0;
      resolve(b);
    }, 'image/png')
  );
}

export function blobToImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Error decodificando sprite de personaje'));
    };
    img.src = url;
  });
}

export function loadCharacterIndex(): CharacterLibraryEntry[] {
  try {
    const raw = localStorage.getItem(INDEX_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CharacterLibraryEntry[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((e) => e && e.id && e.id !== AREN_SYSTEM_ID);
  } catch {
    return [];
  }
}

function saveCharacterIndex(entries: CharacterLibraryEntry[]): void {
  try {
    const customs = entries.filter((e) => e.id !== AREN_SYSTEM_ID);
    localStorage.setItem(INDEX_STORAGE_KEY, JSON.stringify(customs));
  } catch {
    // ignore quota
  }
}

export function getActiveCharacterId(): string {
  try {
    const saved = localStorage.getItem(ACTIVE_CHAR_KEY);
    if (!saved || saved === AREN_SYSTEM_ID) {
      const list = loadCharacterIndex();
      return list[0]?.id || '';
    }
    return saved;
  } catch {
    return '';
  }
}

export function setActiveCharacterId(id: string): void {
  try {
    if (!id) {
      localStorage.removeItem(ACTIVE_CHAR_KEY);
    } else {
      localStorage.setItem(ACTIVE_CHAR_KEY, id);
    }
  } catch {
    // ignore
  }
}

export interface SaveCustomCharacterOptions {
  /** Reutiliza layerBlobs existentes en IndexedDB cuando las imágenes/capas no cambiaron. */
  reuseBlobsIfUnchanged?: boolean;
}

const characterWriteQueues = new Map<string, Promise<unknown>>();
const characterWriteSeq = new Map<string, number>();

function nextWriteSeq(id: string): number {
  const next = (characterWriteSeq.get(id) || 0) + 1;
  characterWriteSeq.set(id, next);
  return next;
}

function isLatestWriteSeq(id: string, seq: number): boolean {
  return (characterWriteSeq.get(id) || 0) === seq;
}

function enqueueCharacterWrite<T>(id: string, task: () => Promise<T>): Promise<T> {
  const previous = characterWriteQueues.get(id) || Promise.resolve();
  const run = previous.catch(() => undefined).then(task);
  const tracked = run.finally(() => {
    if (characterWriteQueues.get(id) === tracked) {
      characterWriteQueues.delete(id);
    }
  });
  characterWriteQueues.set(id, tracked);
  return run;
}

function buildMetaFromRecord(record: StoredCharacterRecord): CharacterLibraryEntry {
  return {
    id: record.id,
    name: record.name,
    sourceName: record.sourceName,
    isSystemDefault: false,
    updatedAt: record.updatedAt,
    canvasWidth: record.canvasWidth,
    canvasHeight: record.canvasHeight,
  };
}

function buildMetaFromBundle(
  id: string,
  name: string,
  bundle: RigAssetBundle,
  updatedAt = new Date().toISOString()
): CharacterLibraryEntry {
  return {
    id,
    name: name.trim() || bundle.rigDefinition.name || 'Nuevo Personaje',
    sourceName: bundle.sourceName,
    isSystemDefault: false,
    updatedAt,
    canvasWidth: bundle.canvasWidth,
    canvasHeight: bundle.canvasHeight,
  };
}

async function putStoredCharacterRecordUnlocked(
  record: StoredCharacterRecord
): Promise<CharacterLibraryEntry> {
  await withDb(async (db) => {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('No se pudo guardar el personaje.'));
    });
  });

  const meta = buildMetaFromRecord(record);
  const currentIndex = loadCharacterIndex();
  const exists = currentIndex.some((c) => c.id === record.id);
  const nextIndex = exists
    ? currentIndex.map((c) => (c.id === record.id ? meta : c))
    : [...currentIndex, meta];
  saveCharacterIndex(nextIndex);
  return meta;
}

async function readExistingLayerBlobs(id: string): Promise<Record<string, Blob> | null> {
  const existing = await withDb(async (db) => {
    return new Promise<StoredCharacterRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as StoredCharacterRecord | undefined);
      req.onerror = () => reject(req.error);
    });
  });
  if (!existing?.layerBlobs || Object.keys(existing.layerBlobs).length === 0) {
    return null;
  }
  return existing.layerBlobs;
}

export async function saveCustomCharacter(
  id: string,
  name: string,
  bundle: RigAssetBundle,
  profile: RigPoseProfile,
  options?: SaveCustomCharacterOptions
): Promise<CharacterLibraryEntry> {
  const seq = nextWriteSeq(id);
  const resolvedName = name.trim() || bundle.rigDefinition.name || 'Nuevo Personaje';

  return enqueueCharacterWrite(id, async () => {
    if (!isLatestWriteSeq(id, seq)) {
      const existingMeta = loadCharacterIndex().find((c) => c.id === id);
      return existingMeta || buildMetaFromBundle(id, resolvedName, bundle);
    }

    let layerBlobs: Record<string, Blob> | null = null;
    if (options?.reuseBlobsIfUnchanged) {
      layerBlobs = await readExistingLayerBlobs(id);
      if (!isLatestWriteSeq(id, seq)) {
        const existingMeta = loadCharacterIndex().find((c) => c.id === id);
        return existingMeta || buildMetaFromBundle(id, resolvedName, bundle);
      }
    }

    if (!layerBlobs) {
      const encodedBlobs: Record<string, Blob> = {};
      const entries = Object.entries(bundle.rawImages);
      const SAVE_BATCH_SIZE = 8;
      for (let i = 0; i < entries.length; i += SAVE_BATCH_SIZE) {
        if (!isLatestWriteSeq(id, seq)) {
          const existingMeta = loadCharacterIndex().find((c) => c.id === id);
          return existingMeta || buildMetaFromBundle(id, resolvedName, bundle);
        }
        const batch = entries.slice(i, i + SAVE_BATCH_SIZE);
        await Promise.all(
          batch.map(async ([path, img]) => {
            if (!bundle.rawLayers[path]) return;
            const blob = await imageToPngBlob(img);
            if (blob) encodedBlobs[path] = blob;
          })
        );
      }
      layerBlobs = encodedBlobs;
    }

    if (!isLatestWriteSeq(id, seq)) {
      const existingMeta = loadCharacterIndex().find((c) => c.id === id);
      return existingMeta || buildMetaFromBundle(id, resolvedName, bundle);
    }

    const now = new Date().toISOString();
    const record: StoredCharacterRecord = {
      id,
      name: resolvedName,
      sourceName: bundle.sourceName,
      updatedAt: now,
      canvasWidth: bundle.canvasWidth,
      canvasHeight: bundle.canvasHeight,
      rawLayers: bundle.rawLayers,
      layerBlobs,
      slotMap: bundle.slotMap,
      rigDefinition: { ...bundle.rigDefinition, id, name: name.trim() || bundle.rigDefinition.name },
      profile: { ...profile, updatedAt: now },
    };

    return putStoredCharacterRecordUnlocked(record);
  });
}

export async function saveStoredCharacterRecord(
  record: StoredCharacterRecord
): Promise<CharacterLibraryEntry> {
  const seq = nextWriteSeq(record.id);
  return enqueueCharacterWrite(record.id, async () => {
    if (!isLatestWriteSeq(record.id, seq)) {
      const existingMeta = loadCharacterIndex().find((c) => c.id === record.id);
      return existingMeta || buildMetaFromRecord(record);
    }
    return putStoredCharacterRecordUnlocked(record);
  });
}

export async function updateCustomCharacterProfileOnly(
  id: string,
  profile: RigPoseProfile
): Promise<void> {
  if (id === AREN_SYSTEM_ID) return;
  const seqAtSchedule = characterWriteSeq.get(id) || 0;
  try {
    await enqueueCharacterWrite(id, async () => {
      // Si ya se encoló una escritura completa más reciente para este id, ella ya lleva el profile nuevo.
      if ((characterWriteSeq.get(id) || 0) > seqAtSchedule) return;

      let updatedAt: string | null = null;
      await withDb(async (db) => {
        const record = await new Promise<StoredCharacterRecord | undefined>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const req = tx.objectStore(STORE_NAME).get(id);
          req.onsuccess = () => resolve(req.result as StoredCharacterRecord | undefined);
          req.onerror = () => reject(req.error);
        });
        if (!record) return;
        const now = new Date().toISOString();
        record.profile = profile;
        record.updatedAt = now;
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).put(record);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
        updatedAt = now;
      });
      if (updatedAt) {
        const currentIndex = loadCharacterIndex();
        if (currentIndex.some((c) => c.id === id)) {
          saveCharacterIndex(
            currentIndex.map((c) => (c.id === id ? { ...c, updatedAt: updatedAt! } : c))
          );
        }
      }
    });
  } catch (err) {
    console.warn('[characterStorage] No se pudo actualizar el perfil del personaje:', err);
  }
}

export async function loadStoredCharacterRecord(
  id: string
): Promise<StoredCharacterRecord | null> {
  const record = await withDb(async (db) => {
    return new Promise<StoredCharacterRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as StoredCharacterRecord | undefined);
      req.onerror = () => reject(req.error);
    });
  });
  return record || null;
}

export async function loadCustomCharacter(id: string): Promise<LoadedCharacterData | null> {
  const record = await loadStoredCharacterRecord(id);
  if (!record) return null;

  const rawImages: Record<string, HTMLImageElement> = {};
  const blobEntries = Object.entries(record.layerBlobs || {});
  const LOAD_BATCH_SIZE = 12;
  for (let i = 0; i < blobEntries.length; i += LOAD_BATCH_SIZE) {
    const batch = blobEntries.slice(i, i + LOAD_BATCH_SIZE);
    await Promise.all(
      batch.map(async ([path, blob]) => {
        try {
          rawImages[path] = await blobToImage(blob);
        } catch {
          // skip corrupted sprite
        }
      })
    );
  }

  return {
    id: record.id,
    name: record.name,
    sourceName: record.sourceName,
    updatedAt: record.updatedAt,
    canvasWidth: record.canvasWidth,
    canvasHeight: record.canvasHeight,
    rawLayers: record.rawLayers,
    rawImages,
    slotMap: record.slotMap,
    rigDefinition: record.rigDefinition,
    profile: record.profile,
  };
}

export async function deleteCustomCharacter(id: string): Promise<void> {
  if (id === AREN_SYSTEM_ID) return;
  const seq = nextWriteSeq(id);
  try {
    await enqueueCharacterWrite(id, async () => {
      if (!isLatestWriteSeq(id, seq)) return;
      await withDb(async (db) => {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).delete(id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      });
    });
  } catch {
    // ignore
  }
  const next = loadCharacterIndex().filter((c) => c.id !== id);
  saveCharacterIndex(next);
}
