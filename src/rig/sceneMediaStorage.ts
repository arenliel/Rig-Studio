import type { CubemapFaceId } from './scene360';

const DB_NAME = 'aren_rig_studio_scene_media_db';
const DB_VERSION = 1;
const STORE_NAME = 'scene_media';
const ACTIVE_KEY = 'active';

export interface PersistedSceneMediaRecord {
  id: string;
  audioBlob: Blob | null;
  audioName: string | null;
  secondaryAudioBlob?: Blob | null;
  secondaryAudioName?: string | null;
  backgroundImageBlob: Blob | null;
  backgroundImageName: string | null;
  cubemapFaceBlobs: Partial<Record<CubemapFaceId, Blob>>;
  cubemapFaceNames: Partial<Record<CubemapFaceId, string>>;
  updatedAt: string;
}

function emptyRecord(id: string = ACTIVE_KEY): PersistedSceneMediaRecord {
  return {
    id,
    audioBlob: null,
    audioName: null,
    secondaryAudioBlob: null,
    secondaryAudioName: null,
    backgroundImageBlob: null,
    backgroundImageName: null,
    cubemapFaceBlobs: {},
    cubemapFaceNames: {},
    updatedAt: new Date().toISOString(),
  };
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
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

let writeQueue: Promise<void> = Promise.resolve();

function enqueueUpdate(
  mutator: (current: PersistedSceneMediaRecord) => PersistedSceneMediaRecord
): Promise<void> {
  if (typeof indexedDB === 'undefined') return Promise.resolve();
  const next = writeQueue.then(async () => {
    try {
      await withDb(async (db) => {
        const existing = await new Promise<PersistedSceneMediaRecord | undefined>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const req = tx.objectStore(STORE_NAME).get(ACTIVE_KEY);
          req.onsuccess = () => resolve(req.result as PersistedSceneMediaRecord | undefined);
          req.onerror = () => reject(req.error);
        });
        const base: PersistedSceneMediaRecord = existing
          ? {
              ...emptyRecord(),
              ...existing,
              cubemapFaceBlobs: { ...(existing.cubemapFaceBlobs || {}) },
              cubemapFaceNames: { ...(existing.cubemapFaceNames || {}) },
            }
          : emptyRecord();
        const updated = mutator(base);
        updated.id = ACTIVE_KEY;
        updated.updatedAt = new Date().toISOString();
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).put(updated);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      });
    } catch {
      // ignore IndexedDB quota or private browsing errors
    }
  });
  writeQueue = next.catch(() => {});
  return next;
}

export async function loadActiveSceneMedia(): Promise<PersistedSceneMediaRecord | null> {
  if (typeof indexedDB === 'undefined') return null;
  await writeQueue;
  try {
    return await withDb(async (db) => {
      const rec = await new Promise<PersistedSceneMediaRecord | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(ACTIVE_KEY);
        req.onsuccess = () => resolve(req.result as PersistedSceneMediaRecord | undefined);
        req.onerror = () => reject(req.error);
      });
      return rec || null;
    });
  } catch {
    return null;
  }
}

export function saveActiveSceneAudio(
  audioBlob: Blob | null,
  audioName: string | null = null
): Promise<void> {
  return enqueueUpdate((cur) => ({
    ...cur,
    audioBlob,
    audioName: audioBlob ? audioName : null,
  }));
}

export function saveActiveSceneSecondaryAudio(
  secondaryAudioBlob: Blob | null,
  secondaryAudioName: string | null = null
): Promise<void> {
  return enqueueUpdate((cur) => ({
    ...cur,
    secondaryAudioBlob,
    secondaryAudioName: secondaryAudioBlob ? secondaryAudioName : null,
  }));
}

export function saveActiveSceneBackground(
  backgroundImageBlob: Blob | null,
  backgroundImageName: string | null = null
): Promise<void> {
  return enqueueUpdate((cur) => ({
    ...cur,
    backgroundImageBlob,
    backgroundImageName: backgroundImageBlob ? backgroundImageName : null,
  }));
}

export function saveActiveSceneCubemapFaces(
  faces: Partial<Record<CubemapFaceId, Blob | null>>,
  names?: Partial<Record<CubemapFaceId, string | null>>
): Promise<void> {
  return enqueueUpdate((cur) => {
    const nextBlobs: Partial<Record<CubemapFaceId, Blob>> = {};
    const nextNames: Partial<Record<CubemapFaceId, string>> = {};
    for (const [k, b] of Object.entries(faces) as Array<[CubemapFaceId, Blob | null | undefined]>) {
      if (b) {
        nextBlobs[k] = b;
        const name = names?.[k];
        if (name) nextNames[k] = name;
      }
    }
    return {
      ...cur,
      cubemapFaceBlobs: nextBlobs,
      cubemapFaceNames: nextNames,
    };
  });
}

export function replaceAllActiveSceneMedia(params: {
  audioBlob: Blob | null;
  audioName: string | null;
  secondaryAudioBlob?: Blob | null;
  secondaryAudioName?: string | null;
  backgroundImageBlob: Blob | null;
  backgroundImageName: string | null;
  cubemapFaceBlobs?: Partial<Record<CubemapFaceId, Blob | null>>;
  cubemapFaceNames?: Partial<Record<CubemapFaceId, string | null>>;
}): Promise<void> {
  return enqueueUpdate(() => {
    const nextBlobs: Partial<Record<CubemapFaceId, Blob>> = {};
    const nextNames: Partial<Record<CubemapFaceId, string>> = {};
    if (params.cubemapFaceBlobs) {
      for (const [k, b] of Object.entries(params.cubemapFaceBlobs) as Array<
        [CubemapFaceId, Blob | null | undefined]
      >) {
        if (b) {
          nextBlobs[k] = b;
          const name = params.cubemapFaceNames?.[k];
          if (name) nextNames[k] = name;
        }
      }
    }
    return {
      id: ACTIVE_KEY,
      audioBlob: params.audioBlob,
      audioName: params.audioBlob ? params.audioName : null,
      secondaryAudioBlob: params.secondaryAudioBlob ?? null,
      secondaryAudioName: params.secondaryAudioBlob ? (params.secondaryAudioName ?? null) : null,
      backgroundImageBlob: params.backgroundImageBlob,
      backgroundImageName: params.backgroundImageBlob ? params.backgroundImageName : null,
      cubemapFaceBlobs: nextBlobs,
      cubemapFaceNames: nextNames,
      updatedAt: new Date().toISOString(),
    };
  });
}

function sceneKey(sceneId: string): string {
  return `scene:${sceneId}`;
}

export async function saveSceneMediaById(
  sceneId: string,
  params: {
    audioBlob: Blob | null;
    audioName: string | null;
    secondaryAudioBlob?: Blob | null;
    secondaryAudioName?: string | null;
    backgroundImageBlob: Blob | null;
    backgroundImageName: string | null;
    cubemapFaceBlobs?: Partial<Record<CubemapFaceId, Blob | null>>;
    cubemapFaceNames?: Partial<Record<CubemapFaceId, string | null>>;
  }
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const nextBlobs: Partial<Record<CubemapFaceId, Blob>> = {};
    const nextNames: Partial<Record<CubemapFaceId, string>> = {};
    if (params.cubemapFaceBlobs) {
      for (const [k, b] of Object.entries(params.cubemapFaceBlobs) as Array<
        [CubemapFaceId, Blob | null | undefined]
      >) {
        if (b) {
          nextBlobs[k] = b;
          const name = params.cubemapFaceNames?.[k];
          if (name) nextNames[k] = name;
        }
      }
    }
    const record: PersistedSceneMediaRecord = {
      id: sceneKey(sceneId),
      audioBlob: params.audioBlob,
      audioName: params.audioBlob ? params.audioName : null,
      secondaryAudioBlob: params.secondaryAudioBlob ?? null,
      secondaryAudioName: params.secondaryAudioBlob ? (params.secondaryAudioName ?? null) : null,
      backgroundImageBlob: params.backgroundImageBlob,
      backgroundImageName: params.backgroundImageBlob ? params.backgroundImageName : null,
      cubemapFaceBlobs: nextBlobs,
      cubemapFaceNames: nextNames,
      updatedAt: new Date().toISOString(),
    };
    await withDb(async (db) => {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    });
  } catch {
    // ignore quota errors
  }
}

export async function loadSceneMediaById(
  sceneId: string
): Promise<PersistedSceneMediaRecord | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    return await withDb(async (db) => {
      const rec = await new Promise<PersistedSceneMediaRecord | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(sceneKey(sceneId));
        req.onsuccess = () => resolve(req.result as PersistedSceneMediaRecord | undefined);
        req.onerror = () => reject(req.error);
      });
      return rec || null;
    });
  } catch {
    return null;
  }
}

export async function deleteSceneMediaById(sceneId: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    await withDb(async (db) => {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(sceneKey(sceneId));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    });
  } catch {
    // ignore
  }
}

export async function copySceneMediaById(fromId: string, toId: string): Promise<void> {
  const existing = await loadSceneMediaById(fromId);
  if (!existing) return;
  await saveSceneMediaById(toId, {
    audioBlob: existing.audioBlob,
    audioName: existing.audioName,
    secondaryAudioBlob: existing.secondaryAudioBlob ?? null,
    secondaryAudioName: existing.secondaryAudioName ?? null,
    backgroundImageBlob: existing.backgroundImageBlob,
    backgroundImageName: existing.backgroundImageName,
    cubemapFaceBlobs: existing.cubemapFaceBlobs,
    cubemapFaceNames: existing.cubemapFaceNames,
  });
}
