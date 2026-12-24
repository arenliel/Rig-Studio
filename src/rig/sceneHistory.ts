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

export function findContiguousBeatAtTime<
  T extends { id: string; startSec: number; endSec: number },
>(beats: readonly T[], timeSec: number): T | undefined {
  if (beats.length === 0) return undefined;
  const eps = 1e-4;
  for (let i = 0; i < beats.length; i++) {
    const b = beats[i];
    const isLast = i === beats.length - 1;
    if (timeSec >= b.startSec - eps && (isLast ? timeSec <= b.endSec + eps : timeSec < b.endSec - eps)) {
      return b;
    }
  }
  return timeSec >= beats[beats.length - 1].startSec - eps ? beats[beats.length - 1] : beats[0];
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

export function snapTimeToFrame(timeSec: number, fps = 24): number {
  const safeFps = Math.max(1, fps);
  return roundSec(Math.round(timeSec * safeFps) / safeFps);
}

/**
 * Resizes the shared boundary between two adjacent contiguous beats (Track 1 or Track 2),
 * enforcing MIN_BEAT_DURATION_SEC on both neighbors and snapping cleanly to the frame grid.
 */
export function resizeAdjacentBeatBoundary<
  T extends { id: string; startSec: number; endSec: number },
>(
  beats: T[],
  leftBeatId: string,
  desiredTimeSec: number,
  minDur = MIN_BEAT_DURATION_SEC,
  fps = 24
): T[] {
  const idx = beats.findIndex((b) => b.id === leftBeatId);
  if (idx < 0 || idx >= beats.length - 1) return beats;
  const left = beats[idx];
  const right = beats[idx + 1];
  const minAllowed = left.startSec + minDur;
  const maxAllowed = right.endSec - minDur;
  if (maxAllowed < minAllowed) return beats;

  const clamped = Math.max(minAllowed, Math.min(maxAllowed, desiredTimeSec));
  const snapped = snapTimeToFrame(clamped, fps);
  const nextBoundary =
    snapped >= minAllowed - 1e-6 && snapped <= maxAllowed + 1e-6
      ? roundSec(Math.max(minAllowed, Math.min(maxAllowed, snapped)))
      : roundSec(clamped);

  if (
    Math.abs(nextBoundary - left.endSec) < 1e-4 &&
    Math.abs(nextBoundary - right.startSec) < 1e-4
  ) {
    return beats;
  }

  return beats.map((b, i) => {
    if (i === idx) return { ...b, endSec: nextBoundary };
    if (i === idx + 1) return { ...b, startSec: nextBoundary };
    return b;
  });
}

/**
 * Moves a Track 3 accent/action marker horizontally across the timeline,
 * clamped to the scene bounds and snapped to the 24 fps grid.
 */
export function moveAccentMarkerTime(
  accents: SceneAccentMarker[],
  targetId: string,
  desiredTimeSec: number,
  maxDurationSec: number,
  fps = 24
): SceneAccentMarker[] {
  const safeMax = Math.max(0, maxDurationSec - 0.04);
  const clamped = Math.max(0, Math.min(safeMax, desiredTimeSec));
  const snapped = snapTimeToFrame(clamped, fps);
  const nextTime = roundSec(Math.max(0, Math.min(safeMax, snapped)));
  let changed = false;
  const next = accents.map((ac) => {
    if (ac.id !== targetId) return ac;
    if (Math.abs(ac.timeSec - nextTime) < 1e-4) return ac;
    changed = true;
    return { ...ac, timeSec: nextTime };
  });
  return changed ? next : accents;
}

/**
 * Resizes an editable Track 3 accent marker's duration cleanly within bounds.
 */
export function resizeAccentMarkerDuration(
  accents: SceneAccentMarker[],
  targetId: string,
  desiredDurationSec: number,
  minDur = 0.08,
  maxDur = 2.0,
  fps = 24
): SceneAccentMarker[] {
  const clamped = Math.max(minDur, Math.min(maxDur, desiredDurationSec));
  const snapped = snapTimeToFrame(clamped, fps);
  const nextDur = roundSec(Math.max(minDur, Math.min(maxDur, snapped)));
  let changed = false;
  const next = accents.map((ac) => {
    if (ac.id !== targetId) return ac;
    if (Math.abs(ac.durationSec - nextDur) < 1e-4) return ac;
    changed = true;
    return { ...ac, durationSec: nextDur };
  });
  return changed ? next : accents;
}

export interface TimelineRulerTick {
  timeSec: number;
  isMajor: boolean;
  label: string;
}

/**
 * Computes zoom-adaptive time ruler ticks for the scene timeline.
 */
export function computeTimelineRulerTicks(
  durationSec: number,
  zoom = 1
): {
  majorStepSec: number;
  minorStepSec: number;
  ticks: TimelineRulerTick[];
} {
  const dur = Math.max(0.2, durationSec);
  const visibleSec = Math.max(0.4, dur / Math.max(1, zoom));
  let majorStepSec = 5;
  let minorStepSec = 1;
  if (visibleSec <= 3.5) {
    majorStepSec = 0.5;
    minorStepSec = 0.1;
  } else if (visibleSec <= 8) {
    majorStepSec = 1;
    minorStepSec = 0.2;
  } else if (visibleSec <= 18) {
    majorStepSec = 2;
    minorStepSec = 0.5;
  } else if (visibleSec <= 40) {
    majorStepSec = 5;
    minorStepSec = 1;
  } else if (visibleSec <= 90) {
    majorStepSec = 10;
    minorStepSec = 2;
  } else {
    majorStepSec = 15;
    minorStepSec = 5;
  }

  const ticks: TimelineRulerTick[] = [];
  const totalSteps = Math.floor((dur + 1e-6) / minorStepSec);
  for (let i = 0; i <= totalSteps; i += 1) {
    const t = roundSec(i * minorStepSec);
    if (t > dur + 1e-4) break;
    const majorRatio = t / majorStepSec;
    const isMajor = Math.abs(majorRatio - Math.round(majorRatio)) < 1e-3;
    const isInt = Math.abs(t - Math.round(t)) < 1e-3;
    const label = isMajor ? (isInt ? `${Math.round(t)}s` : `${t.toFixed(1)}s`) : '';
    ticks.push({ timeSec: t, isMajor, label });
  }
  return { majorStepSec, minorStepSec, ticks };
}

export type PlaybackLoopMode = 'off' | 'scene' | 'beat';

/**
 * Resolves the active [startSec, endSec] playback bounds based on loop mode.
 * For 'beat' mode, constrains playback to the selected/active beat if >= 0.1s wide.
 */
export function resolvePlaybackLoopBounds(
  loopMode: PlaybackLoopMode,
  sceneDurationSec: number,
  activeBeat?: { startSec: number; endSec: number } | null
): { startSec: number; endSec: number; isLooped: boolean } {
  const safeDur = Math.max(0.1, sceneDurationSec);
  if (loopMode === 'beat' && activeBeat) {
    const startSec = Math.max(0, Math.min(safeDur - 0.1, activeBeat.startSec));
    const endSec = Math.max(startSec + 0.1, Math.min(safeDur, activeBeat.endSec));
    if (endSec - startSec >= 0.1) {
      return { startSec: roundSec(startSec), endSec: roundSec(endSec), isLooped: true };
    }
  }
  if (loopMode === 'scene') {
    return { startSec: 0, endSec: roundSec(safeDur), isLooped: true };
  }
  return { startSec: 0, endSec: roundSec(safeDur), isLooped: false };
}

/**
 * Computes horizontal scrollLeft to keep the playhead smoothly inside the visible timeline viewport.
 * Returns null if the playhead is already comfortably inside [15%, 82%] of the viewport.
 */
export function computeTimelineFollowScrollLeft(
  playheadFrac: number,
  scrollWidth: number,
  viewportWidth: number,
  currentScrollLeft: number
): number | null {
  if (scrollWidth <= viewportWidth + 4 || viewportWidth <= 0) return null;
  const maxScroll = Math.max(0, scrollWidth - viewportWidth);
  const clampedFrac = Math.max(0, Math.min(1, playheadFrac));
  const playPx = clampedFrac * scrollWidth;
  const leftSafe = currentScrollLeft + viewportWidth * 0.12;
  const rightSafe = currentScrollLeft + viewportWidth * 0.85;
  if (playPx >= leftSafe && playPx <= rightSafe) {
    return null;
  }
  const desired = playPx - viewportWidth * 0.25;
  return Math.max(0, Math.min(maxScroll, Math.round(desired)));
}
