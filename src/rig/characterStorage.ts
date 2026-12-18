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

async function imageToPngBlob(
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
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0);
  return new Promise((resolve) => c.toBlob((b) => resolve(b), 'image/png'));
}

function blobToImage(blob: Blob): Promise<HTMLImageElement> {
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

export async function saveCustomCharacter(
  id: string,
  name: string,
  bundle: RigAssetBundle,
  profile: RigPoseProfile
): Promise<CharacterLibraryEntry> {
  const layerBlobs: Record<string, Blob> = {};
  const entries = Object.entries(bundle.rawImages);
  await Promise.all(
    entries.map(async ([path, img]) => {
      if (!bundle.rawLayers[path]) return;
      const blob = await imageToPngBlob(img);
      if (blob) layerBlobs[path] = blob;
    })
  );

  const now = new Date().toISOString();
  const record: StoredCharacterRecord = {
    id,
    name: name.trim() || bundle.rigDefinition.name || 'Nuevo Personaje',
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

  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('No se pudo guardar el personaje.'));
  });
  db.close();

  const meta: CharacterLibraryEntry = {
    id,
    name: record.name,
    sourceName: record.sourceName,
    isSystemDefault: false,
    updatedAt: now,
    canvasWidth: record.canvasWidth,
    canvasHeight: record.canvasHeight,
  };

  const currentIndex = loadCharacterIndex();
  const exists = currentIndex.some((c) => c.id === id);
  const nextIndex = exists
    ? currentIndex.map((c) => (c.id === id ? meta : c))
    : [...currentIndex, meta];
  saveCharacterIndex(nextIndex);
  return meta;
}

export async function updateCustomCharacterProfileOnly(
  id: string,
  profile: RigPoseProfile
): Promise<void> {
  if (id === AREN_SYSTEM_ID) return;
  try {
    const db = await openDb();
    const record = await new Promise<StoredCharacterRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as StoredCharacterRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!record) {
      db.close();
      return;
    }
    record.profile = profile;
    record.updatedAt = new Date().toISOString();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // non-fatal
  }
}

export async function loadCustomCharacter(id: string): Promise<LoadedCharacterData | null> {
  const db = await openDb();
  const record = await new Promise<StoredCharacterRecord | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve(req.result as StoredCharacterRecord | undefined);
    req.onerror = () => reject(req.error);
  });
  db.close();
  if (!record) return null;

  const rawImages: Record<string, HTMLImageElement> = {};
  await Promise.all(
    Object.entries(record.layerBlobs || {}).map(async ([path, blob]) => {
      try {
        rawImages[path] = await blobToImage(blob);
      } catch {
        // skip corrupted sprite
      }
    })
  );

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
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
  const next = loadCharacterIndex().filter((c) => c.id !== id);
  saveCharacterIndex(next);
}
