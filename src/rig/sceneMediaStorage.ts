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

export interface MediaStorageWriteResult {
  ok: boolean;
  error?: 'quota' | 'unknown';
}

function classifyStorageError(err: unknown): 'quota' | 'unknown' {
  if (err && typeof err === 'object') {
    const name = 'name' in err ? String((err as { name?: unknown }).name || '') : '';
    const message = 'message' in err ? String((err as { message?: unknown }).message || '') : '';
    if (
      name === 'QuotaExceededError' ||
      name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      /quota/i.test(message)
    ) {
      return 'quota';
    }
  }
  return 'unknown';
}

function normalizeCubemapFields(
  blobs?: Partial<Record<CubemapFaceId, Blob | null>>,
  names?: Partial<Record<CubemapFaceId, string | null>>
): {
  cubemapFaceBlobs: Partial<Record<CubemapFaceId, Blob>>;
  cubemapFaceNames: Partial<Record<CubemapFaceId, string>>;
} {
  const cubemapFaceBlobs: Partial<Record<CubemapFaceId, Blob>> = {};
  const cubemapFaceNames: Partial<Record<CubemapFaceId, string>> = {};
  if (blobs) {
    for (const [k, b] of Object.entries(blobs) as Array<
      [CubemapFaceId, Blob | null | undefined]
    >) {
      if (b) {
        cubemapFaceBlobs[k] = b;
        const name = names?.[k];
        if (name) cubemapFaceNames[k] = name;
      }
    }
  }
  return { cubemapFaceBlobs, cubemapFaceNames };
}

let writeQueue: Promise<void> = Promise.resolve();

function enqueueDbTask<T>(
  task: (db: IDBDatabase) => Promise<T>,
  onError: (err: unknown) => T
): Promise<T> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(onError(new Error('IndexedDB unavailable')));
  }
  const next = writeQueue.then(async () => {
    try {
      return await withDb(task);
    } catch (err) {
      return onError(err);
    }
  });
  writeQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function enqueueUpdate(
  mutator: (current: PersistedSceneMediaRecord) => PersistedSceneMediaRecord
): Promise<MediaStorageWriteResult> {
  if (typeof indexedDB === 'undefined') return Promise.resolve({ ok: true });
  return enqueueDbTask<MediaStorageWriteResult>(
    async (db) => {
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
      return { ok: true };
    },
    (err) => ({ ok: false, error: classifyStorageError(err) })
  );
}

export function loadActiveSceneMedia(): Promise<PersistedSceneMediaRecord | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return enqueueDbTask<PersistedSceneMediaRecord | null>(
    async (db) => {
      const rec = await new Promise<PersistedSceneMediaRecord | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(ACTIVE_KEY);
        req.onsuccess = () => resolve(req.result as PersistedSceneMediaRecord | undefined);
        req.onerror = () => reject(req.error);
      });
      return rec || null;
    },
    () => null
  );
}

export function saveActiveSceneAudio(
  audioBlob: Blob | null,
  audioName: string | null = null
): Promise<MediaStorageWriteResult> {
  return enqueueUpdate((cur) => ({
    ...cur,
    audioBlob,
    audioName: audioBlob ? audioName : null,
  }));
}

export function saveActiveSceneSecondaryAudio(
  secondaryAudioBlob: Blob | null,
  secondaryAudioName: string | null = null
): Promise<MediaStorageWriteResult> {
  return enqueueUpdate((cur) => ({
    ...cur,
    secondaryAudioBlob,
    secondaryAudioName: secondaryAudioBlob ? secondaryAudioName : null,
  }));
}

export function saveActiveSceneBackground(
  backgroundImageBlob: Blob | null,
  backgroundImageName: string | null = null
): Promise<MediaStorageWriteResult> {
  return enqueueUpdate((cur) => ({
    ...cur,
    backgroundImageBlob,
    backgroundImageName: backgroundImageBlob ? backgroundImageName : null,
  }));
}

export function saveActiveSceneCubemapFaces(
  faces: Partial<Record<CubemapFaceId, Blob | null>>,
  names?: Partial<Record<CubemapFaceId, string | null>>
): Promise<MediaStorageWriteResult> {
  return enqueueUpdate((cur) => {
    const { cubemapFaceBlobs, cubemapFaceNames } = normalizeCubemapFields(faces, names);
    return {
      ...cur,
      cubemapFaceBlobs,
      cubemapFaceNames,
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
}): Promise<MediaStorageWriteResult> {
  return enqueueUpdate(() => {
    const { cubemapFaceBlobs, cubemapFaceNames } = normalizeCubemapFields(
      params.cubemapFaceBlobs,
      params.cubemapFaceNames
    );
    return {
      id: ACTIVE_KEY,
      audioBlob: params.audioBlob,
      audioName: params.audioBlob ? params.audioName : null,
      secondaryAudioBlob: params.secondaryAudioBlob ?? null,
      secondaryAudioName: params.secondaryAudioBlob ? (params.secondaryAudioName ?? null) : null,
      backgroundImageBlob: params.backgroundImageBlob,
      backgroundImageName: params.backgroundImageBlob ? params.backgroundImageName : null,
      cubemapFaceBlobs,
      cubemapFaceNames,
      updatedAt: new Date().toISOString(),
    };
  });
}

function sceneKey(sceneId: string): string {
  return `scene:${sceneId}`;
}

export function saveSceneMediaById(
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
): Promise<MediaStorageWriteResult> {
  if (typeof indexedDB === 'undefined') return Promise.resolve({ ok: true });
  return enqueueDbTask<MediaStorageWriteResult>(
    async (db) => {
      const { cubemapFaceBlobs, cubemapFaceNames } = normalizeCubemapFields(
        params.cubemapFaceBlobs,
        params.cubemapFaceNames
      );
      const record: PersistedSceneMediaRecord = {
        id: sceneKey(sceneId),
        audioBlob: params.audioBlob,
        audioName: params.audioBlob ? params.audioName : null,
        secondaryAudioBlob: params.secondaryAudioBlob ?? null,
        secondaryAudioName: params.secondaryAudioBlob ? (params.secondaryAudioName ?? null) : null,
        backgroundImageBlob: params.backgroundImageBlob,
        backgroundImageName: params.backgroundImageBlob ? params.backgroundImageName : null,
        cubemapFaceBlobs,
        cubemapFaceNames,
        updatedAt: new Date().toISOString(),
      };
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return { ok: true };
    },
    (err) => ({ ok: false, error: classifyStorageError(err) })
  );
}

export function loadSceneMediaById(
  sceneId: string
): Promise<PersistedSceneMediaRecord | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return enqueueDbTask<PersistedSceneMediaRecord | null>(
    async (db) => {
      const rec = await new Promise<PersistedSceneMediaRecord | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(sceneKey(sceneId));
        req.onsuccess = () => resolve(req.result as PersistedSceneMediaRecord | undefined);
        req.onerror = () => reject(req.error);
      });
      return rec || null;
    },
    () => null
  );
}

export function deleteSceneMediaById(sceneId: string): Promise<MediaStorageWriteResult> {
  if (typeof indexedDB === 'undefined') return Promise.resolve({ ok: true });
  return enqueueDbTask<MediaStorageWriteResult>(
    async (db) => {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(sceneKey(sceneId));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return { ok: true };
    },
    (err) => ({ ok: false, error: classifyStorageError(err) })
  );
}

export function copySceneMediaById(
  fromId: string,
  toId: string
): Promise<MediaStorageWriteResult> {
  if (typeof indexedDB === 'undefined') return Promise.resolve({ ok: true });
  return enqueueDbTask<MediaStorageWriteResult>(
    async (db) => {
      const existing = await new Promise<PersistedSceneMediaRecord | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(sceneKey(fromId));
        req.onsuccess = () => resolve(req.result as PersistedSceneMediaRecord | undefined);
        req.onerror = () => reject(req.error);
      });
      if (!existing) return { ok: true };
      const { cubemapFaceBlobs, cubemapFaceNames } = normalizeCubemapFields(
        existing.cubemapFaceBlobs,
        existing.cubemapFaceNames
      );
      const copy: PersistedSceneMediaRecord = {
        id: sceneKey(toId),
        audioBlob: existing.audioBlob,
        audioName: existing.audioName,
        secondaryAudioBlob: existing.secondaryAudioBlob ?? null,
        secondaryAudioName: existing.secondaryAudioBlob ? (existing.secondaryAudioName ?? null) : null,
        backgroundImageBlob: existing.backgroundImageBlob,
        backgroundImageName: existing.backgroundImageBlob ? existing.backgroundImageName : null,
        cubemapFaceBlobs,
        cubemapFaceNames,
        updatedAt: new Date().toISOString(),
      };
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(copy);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return { ok: true };
    },
    (err) => ({ ok: false, error: classifyStorageError(err) })
  );
}
