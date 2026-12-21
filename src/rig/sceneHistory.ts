import type { GestureBeat, SceneAccentMarker, SceneProject, ViewBeat } from './sceneDirector';

export const MAX_SCENE_HISTORY_STEPS = 40;
export const SCENE_HISTORY_COALESCE_MS = 450;
export const MIN_BEAT_DURATION_SEC = 0.15;

export interface SceneHistoryState {
  past: SceneProject[];
  future: SceneProject[];
  lastCoalesceKey: string | null;
  lastPushAtMs: number;
}

export function createSceneHistory(): SceneHistoryState {
  return {
    past: [],
    future: [],
    lastCoalesceKey: null,
    lastPushAtMs: 0,
  };
}

export function resetSceneHistory(): SceneHistoryState {
  return createSceneHistory();
}

export interface PushSceneHistoryOptions {
  /** Optional grouping key to coalesce consecutive slider/drag edits within coalesceMs. */
  coalesceKey?: string;
  nowMs?: number;
  coalesceMs?: number;
  maxSteps?: number;
}

/**
 * Records a scene mutation onto the bounded undo stack and clears redo history.
 * When consecutive edits share the same coalesceKey within coalesceMs, the existing
 * top entry is kept so dragging a slider creates one logical undo step.
 */
export function pushSceneHistory(
  history: SceneHistoryState,
  prevScene: SceneProject,
  nextScene: SceneProject,
  opts: PushSceneHistoryOptions = {}
): SceneHistoryState {
  if (Object.is(prevScene, nextScene)) return history;
  const maxSteps = opts.maxSteps ?? MAX_SCENE_HISTORY_STEPS;
  const coalesceMs = opts.coalesceMs ?? SCENE_HISTORY_COALESCE_MS;
  const nowMs = opts.nowMs ?? Date.now();
  const key = opts.coalesceKey ?? null;

  const canCoalesce =
    key !== null &&
    key === history.lastCoalesceKey &&
    history.past.length > 0 &&
    nowMs - history.lastPushAtMs <= coalesceMs;

  if (canCoalesce) {
    return {
      past: history.past,
      future: [],
      lastCoalesceKey: key,
      lastPushAtMs: nowMs,
    };
  }

  const nextPast =
    history.past.length >= maxSteps
      ? [...history.past.slice(history.past.length - maxSteps + 1), prevScene]
      : [...history.past, prevScene];

  return {
    past: nextPast,
    future: [],
    lastCoalesceKey: key,
    lastPushAtMs: nowMs,
  };
}

export function undoSceneHistory(
  history: SceneHistoryState,
  currentScene: SceneProject
): { history: SceneHistoryState; scene: SceneProject } | null {
  if (history.past.length === 0) return null;
  const previous = history.past[history.past.length - 1];
  const nextPast = history.past.slice(0, -1);
  const nextFuture = [currentScene, ...history.future].slice(0, MAX_SCENE_HISTORY_STEPS);
  return {
    scene: previous,
    history: {
      past: nextPast,
      future: nextFuture,
      lastCoalesceKey: null,
      lastPushAtMs: 0,
    },
  };
}

export function redoSceneHistory(
  history: SceneHistoryState,
  currentScene: SceneProject
): { history: SceneHistoryState; scene: SceneProject } | null {
  if (history.future.length === 0) return null;
  const next = history.future[0];
  const nextFuture = history.future.slice(1);
  const nextPast = [...history.past, currentScene].slice(-MAX_SCENE_HISTORY_STEPS);
  return {
    scene: next,
    history: {
      past: nextPast,
      future: nextFuture,
      lastCoalesceKey: null,
      lastPushAtMs: 0,
    },
  };
}

function roundSec(v: number): number {
  return Number(v.toFixed(3));
}

function duplicateContiguousBeat<T extends { id: string; startSec: number; endSec: number }>(
  beats: T[],
  targetId: string,
  newId: string,
  minDur = MIN_BEAT_DURATION_SEC
): { beats: T[]; duplicatedId: string } | null {
  const idx = beats.findIndex((b) => b.id === targetId);
  if (idx < 0) return null;

  const target = beats[idx];
  const dur = target.endSec - target.startSec;
  const nextBeat = beats[idx + 1];

  // Strategy 1: If next beat has room to donate, place clone right after target
  if (nextBeat) {
    const nextDur = nextBeat.endSec - nextBeat.startSec;
    const maxDonate = nextDur - minDur;
    if (maxDonate >= minDur) {
      const cloneDur = roundSec(Math.min(dur, maxDonate));
      const cloneStart = roundSec(target.endSec);
      const cloneEnd = roundSec(cloneStart + cloneDur);
      const clone: T = { ...target, id: newId, startSec: cloneStart, endSec: cloneEnd };
      const trimmedNext: T = { ...nextBeat, startSec: cloneEnd };
      const out = [...beats];
      out.splice(idx + 1, 1, clone, trimmedNext);
      return { beats: out, duplicatedId: newId };
    }
  }

  // Strategy 2: Bisect target beat into two back-to-back identical copies
  if (dur >= minDur * 2) {
    const mid = roundSec(target.startSec + dur * 0.5);
    if (mid - target.startSec >= minDur && target.endSec - mid >= minDur) {
      const first: T = { ...target, endSec: mid };
      const clone: T = { ...target, id: newId, startSec: mid, endSec: target.endSec };
      const out = [...beats];
      out.splice(idx, 1, first, clone);
      return { beats: out, duplicatedId: newId };
    }
  }

  return null;
}

export function duplicateViewBeatInList(
  viewBeats: ViewBeat[],
  targetId: string,
  newId = `vb_dup_${Date.now()}`
): { viewBeats: ViewBeat[]; duplicatedId: string } | null {
  const res = duplicateContiguousBeat(viewBeats, targetId, newId);
  if (!res) return null;
  return { viewBeats: res.beats, duplicatedId: res.duplicatedId };
}

export function duplicateGestureBeatInList(
  gestureBeats: GestureBeat[],
  targetId: string,
  newId = `gb_dup_${Date.now()}`
): { gestureBeats: GestureBeat[]; duplicatedId: string } | null {
  const res = duplicateContiguousBeat(gestureBeats, targetId, newId);
  if (!res) return null;
  return { gestureBeats: res.beats, duplicatedId: res.duplicatedId };
}

export function duplicateAccentInList(
  accents: SceneAccentMarker[],
  targetId: string,
  maxDurationSec: number,
  newId = `ac_dup_${Date.now()}`
): { accents: SceneAccentMarker[]; duplicatedId: string } | null {
  const target = accents.find((a) => a.id === targetId);
  if (!target) return null;
  const step = Math.max(0.25, target.durationSec + 0.1);
  const safeMax = Math.max(0.1, maxDurationSec - 0.05);
  let cloneTime = target.timeSec + step;
  if (cloneTime > safeMax) {
    cloneTime = Math.max(0, target.timeSec - step);
  }
  const clone: SceneAccentMarker = {
    ...target,
    id: newId,
    timeSec: roundSec(Math.min(safeMax, Math.max(0, cloneTime))),
  };
  return {
    accents: [...accents, clone],
    duplicatedId: newId,
  };
}

/**
 * Reconciles selection IDs after undo/redo so inspectors never point to removed blocks.
 */
export function reconcileSceneSelections(
  scene: SceneProject,
  selectedViewBeatId: string,
  selectedGestureBeatId: string,
  selectedAccentId: string | null
): {
  viewBeatId: string;
  gestureBeatId: string;
  accentId: string | null;
} {
  const hasView = scene.viewBeats.some((v) => v.id === selectedViewBeatId);
  const hasGesture = scene.gestureBeats.some((g) => g.id === selectedGestureBeatId);
  const hasAccent =
    selectedAccentId !== null && scene.accents.some((a) => a.id === selectedAccentId);
  return {
    viewBeatId: hasView ? selectedViewBeatId : (scene.viewBeats[0]?.id ?? 'vb_0'),
    gestureBeatId: hasGesture ? selectedGestureBeatId : (scene.gestureBeats[0]?.id ?? 'gb_0'),
    accentId: hasAccent ? selectedAccentId : null,
  };
}
