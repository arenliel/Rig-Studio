import type { SceneProject } from './sceneDirector';

export const SCENE_SEQUENCE_STORAGE_KEY = 'aren-rig-studio-scene-sequence-v1';

export interface SceneSequenceEntry {
  id: string;
  scene: SceneProject;
  updatedAt: string;
}

export interface SceneSequenceStore {
  version: '1.0.0';
  activeSceneId: string;
  entries: SceneSequenceEntry[];
}

function makeId(): string {
  return `sc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createSequenceEntry(scene: SceneProject, id?: string): SceneSequenceEntry {
  return {
    id: id ?? makeId(),
    scene: structuredClone(scene),
    updatedAt: new Date().toISOString(),
  };
}

export function createInitialSequenceStore(activeScene: SceneProject): SceneSequenceStore {
  const first = createSequenceEntry(activeScene, 'sc_initial');
  return {
    version: '1.0.0',
    activeSceneId: first.id,
    entries: [first],
  };
}

export function getTotalSequenceDurationSec(entries: SceneSequenceEntry[]): number {
  return entries.reduce((sum, e) => sum + Math.max(0, e.scene.durationSec || 0), 0);
}

export function addSceneToSequence(
  store: SceneSequenceStore,
  scene: SceneProject
): SceneSequenceStore {
  const entry = createSequenceEntry(scene);
  return {
    ...store,
    activeSceneId: entry.id,
    entries: [...store.entries, entry],
  };
}

export function duplicateSceneInSequence(
  store: SceneSequenceStore,
  targetId: string
): SceneSequenceStore {
  const idx = store.entries.findIndex((e) => e.id === targetId);
  if (idx < 0) return store;
  const src = store.entries[idx];
  const copy = createSequenceEntry({
    ...structuredClone(src.scene),
    name: `${src.scene.name} (copia)`,
  });
  const next = [...store.entries];
  next.splice(idx + 1, 0, copy);
  return {
    ...store,
    activeSceneId: copy.id,
    entries: next,
  };
}

export function renameSceneInSequence(
  store: SceneSequenceStore,
  targetId: string,
  name: string
): SceneSequenceStore {
  const trimmed = name.trim();
  if (!trimmed) return store;
  return {
    ...store,
    entries: store.entries.map((e) =>
      e.id === targetId
        ? { ...e, scene: { ...e.scene, name: trimmed }, updatedAt: new Date().toISOString() }
        : e
    ),
  };
}

export function moveSceneInSequence(
  store: SceneSequenceStore,
  targetId: string,
  direction: -1 | 1
): SceneSequenceStore {
  const idx = store.entries.findIndex((e) => e.id === targetId);
  const swapIdx = idx + direction;
  if (idx < 0 || swapIdx < 0 || swapIdx >= store.entries.length) return store;
  const next = [...store.entries];
  [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
  return {
    ...store,
    entries: next,
  };
}

export function deleteSceneFromSequence(
  store: SceneSequenceStore,
  targetId: string
): SceneSequenceStore {
  if (store.entries.length <= 1) return store;
  const next = store.entries.filter((e) => e.id !== targetId);
  const activeStillExists = next.some((e) => e.id === store.activeSceneId);
  return {
    ...store,
    activeSceneId: activeStillExists ? store.activeSceneId : next[0].id,
    entries: next,
  };
}

export function updateSceneInSequence(
  store: SceneSequenceStore,
  targetId: string,
  scene: SceneProject
): SceneSequenceStore {
  return {
    ...store,
    entries: store.entries.map((e) =>
      e.id === targetId
        ? { ...e, scene: structuredClone(scene), updatedAt: new Date().toISOString() }
        : e
    ),
  };
}

export function loadStoredSceneSequence(fallbackScene: SceneProject): SceneSequenceStore {
  try {
    const raw = localStorage.getItem(SCENE_SEQUENCE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SceneSequenceStore;
      if (parsed && Array.isArray(parsed.entries) && parsed.entries.length > 0) {
        const activeExists = parsed.entries.some((e) => e.id === parsed.activeSceneId);
        return {
          version: '1.0.0',
          activeSceneId: activeExists ? parsed.activeSceneId : parsed.entries[0].id,
          entries: parsed.entries,
        };
      }
    }
  } catch {
    // ignore corrupted localStorage
  }
  return createInitialSequenceStore(fallbackScene);
}

export function saveStoredSceneSequence(store: SceneSequenceStore): void {
  try {
    localStorage.setItem(SCENE_SEQUENCE_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota
  }
}
