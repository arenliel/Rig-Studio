import type { GestureBeat, SceneAccentMarker, ViewBeat } from './sceneDirector';

export type EasingPreset =
  | 'linear'
  | 'easeIn'
  | 'easeOut'
  | 'easeInOut'
  | 'overshoot'
  | 'hold';

export interface EasingPresetMeta {
  id: EasingPreset;
  label: string;
  hint: string;
  /** SVG cubic path inside a 0..24 viewBox (y=20 bottom/0, y=4 top/1) */
  svgPath: string;
}

export const EASING_PRESETS: EasingPresetMeta[] = [
  {
    id: 'linear',
    label: 'Lineal',
    hint: 'Velocidad constante',
    svgPath: 'M 2 20 L 22 4',
  },
  {
    id: 'easeIn',
    label: 'Acelera',
    hint: 'Arranque suave',
    svgPath: 'M 2 20 C 12 20, 18 14, 22 4',
  },
  {
    id: 'easeOut',
    label: 'Frena',
    hint: 'Llegada suave',
    svgPath: 'M 2 20 C 6 10, 12 4, 22 4',
  },
  {
    id: 'easeInOut',
    label: 'Suave',
    hint: 'Acelera y frena',
    svgPath: 'M 2 20 C 10 20, 14 4, 22 4',
  },
  {
    id: 'overshoot',
    label: 'Rebote',
    hint: 'Ligero impulso extra',
    svgPath: 'M 2 20 C 7 6, 13 1, 17 3 C 19 4, 20 4, 22 4',
  },
  {
    id: 'hold',
    label: 'Salto',
    hint: 'Cambio escalonado',
    svgPath: 'M 2 20 L 21 20 L 21 4 L 22 4',
  },
];

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

export function applyEasing(t: number, preset: EasingPreset = 'easeOut'): number {
  const u = clamp01(t);
  switch (preset) {
    case 'linear':
      return u;
    case 'easeIn':
      return u * u * u;
    case 'easeOut':
      return 1 - Math.pow(1 - u, 3);
    case 'easeInOut':
      return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    case 'overshoot': {
      const c1 = 1.15;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
    }
    case 'hold':
      return u >= 1 ? 1 : 0;
    default:
      return 1 - Math.pow(1 - u, 3);
  }
}

export interface SceneTrackLocks {
  views?: boolean;
  gestures?: boolean;
  accents?: boolean;
}

export interface SceneProposalSelection {
  acceptViews?: boolean;
  acceptGestures?: boolean;
  acceptAccents?: boolean;
  excludedViewIds?: string[];
  excludedGestureIds?: string[];
  excludedAccentIds?: string[];
}

export interface SceneTracksSnapshot {
  viewBeats: ViewBeat[];
  gestureBeats: GestureBeat[];
  accents: SceneAccentMarker[];
}

export type DiffStatus = 'added' | 'modified' | 'removed' | 'locked';

export interface DiffEntry<T = unknown> {
  id: string;
  status: DiffStatus;
  label: string;
  detail: string;
  timeRange: string;
  item?: T;
}

export interface SceneProposalDiffReport {
  views: DiffEntry<ViewBeat>[];
  gestures: DiffEntry<GestureBeat>[];
  accents: DiffEntry<SceneAccentMarker>[];
  counts: {
    viewsAdded: number;
    viewsModified: number;
    viewsRemoved: number;
    viewsLocked: number;
    gesturesAdded: number;
    gesturesModified: number;
    gesturesRemoved: number;
    gesturesLocked: number;
    accentsAdded: number;
    accentsModified: number;
    accentsRemoved: number;
    accentsLocked: number;
  };
}

function fmtSec(sec: number): string {
  return `${Math.max(0, sec).toFixed(2)}s`;
}

function fmtRange(start: number, end: number): string {
  return `${fmtSec(start)}–${fmtSec(end)}`;
}

function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd - 0.005 && bStart < aEnd - 0.005;
}

function viewSummary(vb: ViewBeat): string {
  return `${vb.ang}${vb.flipX ? ' Inv.' : ''} · ${vb.framing} · ${vb.transition}`;
}

function gestureSummary(gb: GestureBeat): string {
  return `${gb.gestureId}${gb.bodyPoseId ? ` · ${gb.bodyPoseId}` : ''}`;
}

function accentSummary(ac: SceneAccentMarker): string {
  return ac.kind === 'animated_gesture'
    ? `Acción: ${ac.gesturePresetId ?? 'gesto'}`
    : ac.kind;
}

export function computeSceneProposalDiff(
  current: SceneTracksSnapshot,
  proposed: SceneTracksSnapshot,
  locks: SceneTrackLocks = {}
): SceneProposalDiffReport {
  const counts = {
    viewsAdded: 0,
    viewsModified: 0,
    viewsRemoved: 0,
    viewsLocked: 0,
    gesturesAdded: 0,
    gesturesModified: 0,
    gesturesRemoved: 0,
    gesturesLocked: 0,
    accentsAdded: 0,
    accentsModified: 0,
    accentsRemoved: 0,
    accentsLocked: 0,
  };

  // Views (Planos)
  const views: DiffEntry<ViewBeat>[] = [];
  if (locks.views) {
    for (const vb of current.viewBeats) {
      counts.viewsLocked += 1;
      views.push({
        id: vb.id,
        status: 'locked',
        label: viewSummary(vb),
        detail: 'Pista de Planos bloqueada: se conserva intacta.',
        timeRange: fmtRange(vb.startSec, vb.endSec),
        item: vb,
      });
    }
  } else {
    const curById = new Map(current.viewBeats.map((v) => [v.id, v]));
    const propById = new Map(proposed.viewBeats.map((v) => [v.id, v]));
    const lockedViews = current.viewBeats.filter((v) => v.locked);

    for (const lv of lockedViews) {
      counts.viewsLocked += 1;
      views.push({
        id: lv.id,
        status: 'locked',
        label: viewSummary(lv),
        detail: 'Plano bloqueado manualmente.',
        timeRange: fmtRange(lv.startSec, lv.endSec),
        item: lv,
      });
    }

    for (const p of proposed.viewBeats) {
      if (lockedViews.some((lv) => lv.id === p.id || rangesOverlap(lv.startSec, lv.endSec, p.startSec, p.endSec))) {
        continue;
      }
      const prev = curById.get(p.id);
      if (!prev) {
        counts.viewsAdded += 1;
        views.push({
          id: p.id,
          status: 'added',
          label: viewSummary(p),
          detail: 'Nuevo plano propuesto',
          timeRange: fmtRange(p.startSec, p.endSec),
          item: p,
        });
      } else if (
        prev.ang !== p.ang ||
        prev.flipX !== p.flipX ||
        prev.framing !== p.framing ||
        prev.transition !== p.transition ||
        Math.abs(prev.startSec - p.startSec) > 0.02 ||
        Math.abs(prev.endSec - p.endSec) > 0.02
      ) {
        counts.viewsModified += 1;
        views.push({
          id: p.id,
          status: 'modified',
          label: viewSummary(p),
          detail: `Antes: ${viewSummary(prev)} (${fmtRange(prev.startSec, prev.endSec)})`,
          timeRange: fmtRange(p.startSec, p.endSec),
          item: p,
        });
      }
    }

    for (const c of current.viewBeats) {
      if (!c.locked && !propById.has(c.id)) {
        counts.viewsRemoved += 1;
        views.push({
          id: c.id,
          status: 'removed',
          label: viewSummary(c),
          detail: 'Se reemplazaría por la nueva propuesta',
          timeRange: fmtRange(c.startSec, c.endSec),
          item: c,
        });
      }
    }
  }

  // Gestures (Líneas / Actuaciones)
  const gestures: DiffEntry<GestureBeat>[] = [];
  if (locks.gestures) {
    for (const gb of current.gestureBeats) {
      counts.gesturesLocked += 1;
      gestures.push({
        id: gb.id,
        status: 'locked',
        label: gestureSummary(gb),
        detail: 'Pista de Actuaciones bloqueada: se conserva intacta.',
        timeRange: fmtRange(gb.startSec, gb.endSec),
        item: gb,
      });
    }
  } else {
    const curById = new Map(current.gestureBeats.map((g) => [g.id, g]));
    const propById = new Map(proposed.gestureBeats.map((g) => [g.id, g]));
    const lockedGestures = current.gestureBeats.filter((g) => g.locked);

    for (const lg of lockedGestures) {
      counts.gesturesLocked += 1;
      gestures.push({
        id: lg.id,
        status: 'locked',
        label: gestureSummary(lg),
        detail: 'Actuación bloqueada manualmente.',
        timeRange: fmtRange(lg.startSec, lg.endSec),
        item: lg,
      });
    }

    for (const p of proposed.gestureBeats) {
      if (lockedGestures.some((lg) => lg.id === p.id || rangesOverlap(lg.startSec, lg.endSec, p.startSec, p.endSec))) {
        continue;
      }
      const prev = curById.get(p.id);
      if (!prev) {
        counts.gesturesAdded += 1;
        gestures.push({
          id: p.id,
          status: 'added',
          label: gestureSummary(p),
          detail: 'Nueva actuación propuesta',
          timeRange: fmtRange(p.startSec, p.endSec),
          item: p,
        });
      } else if (
        prev.gestureId !== p.gestureId ||
        prev.bodyPoseId !== p.bodyPoseId ||
        prev.entryDynamic !== p.entryDynamic ||
        Math.abs(prev.startSec - p.startSec) > 0.02 ||
        Math.abs(prev.endSec - p.endSec) > 0.02
      ) {
        counts.gesturesModified += 1;
        gestures.push({
          id: p.id,
          status: 'modified',
          label: gestureSummary(p),
          detail: `Antes: ${gestureSummary(prev)} (${fmtRange(prev.startSec, prev.endSec)})`,
          timeRange: fmtRange(p.startSec, p.endSec),
          item: p,
        });
      }
    }

    for (const c of current.gestureBeats) {
      if (!c.locked && !propById.has(c.id)) {
        counts.gesturesRemoved += 1;
        gestures.push({
          id: c.id,
          status: 'removed',
          label: gestureSummary(c),
          detail: 'Se reemplazaría por la nueva propuesta',
          timeRange: fmtRange(c.startSec, c.endSec),
          item: c,
        });
      }
    }
  }

  // Accents
  const accents: DiffEntry<SceneAccentMarker>[] = [];
  if (locks.accents) {
    for (const ac of current.accents) {
      counts.accentsLocked += 1;
      accents.push({
        id: ac.id,
        status: 'locked',
        label: accentSummary(ac),
        detail: 'Pista de Acentos bloqueada: se conserva intacta.',
        timeRange: fmtSec(ac.timeSec),
        item: ac,
      });
    }
  } else {
    const curById = new Map(current.accents.map((a) => [a.id, a]));
    const propById = new Map(proposed.accents.map((a) => [a.id, a]));
    const lockedAccents = current.accents.filter((a) => a.locked);

    for (const la of lockedAccents) {
      counts.accentsLocked += 1;
      accents.push({
        id: la.id,
        status: 'locked',
        label: accentSummary(la),
        detail: 'Acento bloqueado manualmente.',
        timeRange: fmtSec(la.timeSec),
        item: la,
      });
    }

    for (const p of proposed.accents) {
      if (lockedAccents.some((la) => la.id === p.id || Math.abs(la.timeSec - p.timeSec) < 0.08)) {
        continue;
      }
      const prev = curById.get(p.id);
      if (!prev) {
        counts.accentsAdded += 1;
        accents.push({
          id: p.id,
          status: 'added',
          label: accentSummary(p),
          detail: 'Nuevo acento propuesto',
          timeRange: fmtSec(p.timeSec),
          item: p,
        });
      } else if (
        prev.kind !== p.kind ||
        prev.gesturePresetId !== p.gesturePresetId ||
        Math.abs(prev.timeSec - p.timeSec) > 0.02
      ) {
        counts.accentsModified += 1;
        accents.push({
          id: p.id,
          status: 'modified',
          label: accentSummary(p),
          detail: `Antes: ${accentSummary(prev)} (${fmtSec(prev.timeSec)})`,
          timeRange: fmtSec(p.timeSec),
          item: p,
        });
      }
    }

    for (const c of current.accents) {
      if (!c.locked && !propById.has(c.id)) {
        counts.accentsRemoved += 1;
        accents.push({
          id: c.id,
          status: 'removed',
          label: accentSummary(c),
          detail: 'Se quitaría al aplicar la propuesta',
          timeRange: fmtSec(c.timeSec),
          item: c,
        });
      }
    }
  }

  return { views, gestures, accents, counts };
}

export function mergeProposalWithLocks(
  current: SceneTracksSnapshot,
  proposed: SceneTracksSnapshot,
  locks: SceneTrackLocks = {},
  selection: SceneProposalSelection = {}
): {
  viewBeats: ViewBeat[];
  gestureBeats: GestureBeat[];
  accents: SceneAccentMarker[];
  keptLockedCount: number;
} {
  const acceptViews = selection.acceptViews ?? true;
  const acceptGestures = selection.acceptGestures ?? true;
  const acceptAccents = selection.acceptAccents ?? true;
  const excludedViews = new Set(selection.excludedViewIds ?? []);
  const excludedGestures = new Set(selection.excludedGestureIds ?? []);
  const excludedAccents = new Set(selection.excludedAccentIds ?? []);

  let keptLockedCount = 0;

  // View beats
  let nextViews: ViewBeat[];
  if (locks.views || !acceptViews) {
    nextViews = current.viewBeats;
    if (locks.views) keptLockedCount += current.viewBeats.length;
  } else {
    const lockedViews = current.viewBeats.filter((v) => v.locked);
    keptLockedCount += lockedViews.length;
    const curById = new Map(current.viewBeats.map((v) => [v.id, v]));
    const picked: ViewBeat[] = [...lockedViews];

    for (const p of proposed.viewBeats) {
      const overlapsLocked = lockedViews.some(
        (lv) => lv.id === p.id || rangesOverlap(lv.startSec, lv.endSec, p.startSec, p.endSec)
      );
      if (overlapsLocked) continue;
      if (excludedViews.has(p.id)) {
        const fallback = curById.get(p.id);
        if (fallback) picked.push(fallback);
        continue;
      }
      picked.push(p);
    }

    nextViews =
      picked.length > 0
        ? picked.sort((a, b) => a.startSec - b.startSec)
        : current.viewBeats;
  }

  // Gesture beats
  let nextGestures: GestureBeat[];
  if (locks.gestures || !acceptGestures) {
    nextGestures = current.gestureBeats;
    if (locks.gestures) keptLockedCount += current.gestureBeats.length;
  } else {
    const lockedGestures = current.gestureBeats.filter((g) => g.locked);
    keptLockedCount += lockedGestures.length;
    const curById = new Map(current.gestureBeats.map((g) => [g.id, g]));
    const picked: GestureBeat[] = [...lockedGestures];

    for (const p of proposed.gestureBeats) {
      const overlapsLocked = lockedGestures.some(
        (lg) => lg.id === p.id || rangesOverlap(lg.startSec, lg.endSec, p.startSec, p.endSec)
      );
      if (overlapsLocked) continue;
      if (excludedGestures.has(p.id)) {
        const fallback = curById.get(p.id);
        if (fallback) picked.push(fallback);
        continue;
      }
      picked.push(p);
    }

    nextGestures =
      picked.length > 0
        ? picked.sort((a, b) => a.startSec - b.startSec)
        : current.gestureBeats;
  }

  // Accents
  let nextAccents: SceneAccentMarker[];
  if (locks.accents || !acceptAccents) {
    nextAccents = current.accents;
    if (locks.accents) keptLockedCount += current.accents.length;
  } else {
    const lockedAccents = current.accents.filter((a) => a.locked);
    keptLockedCount += lockedAccents.length;
    const curById = new Map(current.accents.map((a) => [a.id, a]));
    const picked: SceneAccentMarker[] = [...lockedAccents];

    for (const p of proposed.accents) {
      const overlapsLocked = lockedAccents.some(
        (la) => la.id === p.id || Math.abs(la.timeSec - p.timeSec) < 0.08
      );
      if (overlapsLocked) continue;
      if (excludedAccents.has(p.id)) {
        const fallback = curById.get(p.id);
        if (fallback) picked.push(fallback);
        continue;
      }
      picked.push(p);
    }

    nextAccents = picked.sort((a, b) => a.timeSec - b.timeSec);
  }

  return {
    viewBeats: nextViews,
    gestureBeats: nextGestures,
    accents: nextAccents,
    keptLockedCount,
  };
}
