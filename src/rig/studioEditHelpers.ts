import type {
  HeadAngle,
  HeadSlotId,
  LayerKeyTransform,
  RigSlotId,
} from '../types/rig';
import { NEUTRAL_TRANSFORM } from './interpolation';

export interface RelativeMultiDelta {
  dx?: number;
  dy?: number;
  scaleDelta?: number;
  rotDelta?: number;
}

export type OutlinerQuickGroup = 'head' | 'headFull' | 'hair' | 'features' | 'ears';

const HEAD_BASE_GROUP: HeadSlotId[] = [
  'headBase',
  'backHair',
  'frontHair',
  'middleLock',
  'sideHairRight',
  'sideHairLeft',
  'farEar',
  'nearEar',
  'faceGroup',
  'mole',
  'faceHair',
  'nose',
  'farEye',
  'nearEye',
  'farBrow',
  'nearBrow',
];

const QUICK_GROUP_SLOTS: Record<OutlinerQuickGroup, HeadSlotId[]> = {
  head: HEAD_BASE_GROUP,
  headFull: [...HEAD_BASE_GROUP, 'neck', 'neckShadow'],
  hair: ['backHair', 'frontHair', 'middleLock', 'sideHairRight', 'sideHairLeft'],
  features: ['faceGroup', 'mole', 'faceHair', 'nose', 'farEye', 'nearEye', 'farBrow', 'nearBrow'],
  ears: ['farEar', 'nearEar'],
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function getOutlinerQuickGroupSlots(
  group: OutlinerQuickGroup,
  availableHeadSlots: HeadSlotId[],
  ang: HeadAngle
): HeadSlotId[] {
  const isBack = ang === 'back34' || ang === 'back0';
  return QUICK_GROUP_SLOTS[group].filter((slot) => {
    if (!availableHeadSlots.includes(slot)) return false;
    if (ang === 'profile' && (slot === 'farEye' || slot === 'farBrow' || slot === 'farEar')) {
      return false;
    }
    if (isBack && group === 'features') return false;
    return true;
  });
}

/**
 * Applies a relative transform delta to a single layer keeping its own pivot9 intact.
 * Used by Outliner multi-selection (strictly separate from parent/child hierarchy).
 */
export function applyRelativeTransformDelta(
  base: LayerKeyTransform | undefined,
  delta: RelativeMultiDelta
): LayerKeyTransform {
  const cur = base || NEUTRAL_TRANSFORM;
  return {
    ...cur,
    dx: delta.dx !== undefined ? round2(clamp(cur.dx + delta.dx, -90, 90)) : cur.dx,
    dy: delta.dy !== undefined ? round2(clamp(cur.dy + delta.dy, -90, 90)) : cur.dy,
    scaleX:
      delta.scaleDelta !== undefined
        ? round2(clamp(cur.scaleX + delta.scaleDelta, 0.55, 1.45))
        : cur.scaleX,
    scaleY:
      delta.scaleDelta !== undefined
        ? round2(clamp(cur.scaleY + delta.scaleDelta, 0.7, 1.3))
        : cur.scaleY,
    rotation:
      delta.rotDelta !== undefined
        ? round2(clamp(cur.rotation + delta.rotDelta, -25, 25))
        : cur.rotation,
    editedManually: true,
  };
}

/**
 * Merges Auto-rig suggested transforms into an existing keyframe map while:
 * 1. Restricting updates to `targetSlots` when provided (multi-selection scope).
 * 2. Preserving any slot marked with `editedManually: true`.
 */
export function applyAutoRigWithProtection<K extends string>(
  existing: Record<K, LayerKeyTransform>,
  suggested: Record<K, LayerKeyTransform>,
  targetSlots?: RigSlotId[]
): {
  next: Record<K, LayerKeyTransform>;
  appliedCount: number;
  skippedCount: number;
} {
  const next = { ...existing } as Record<K, LayerKeyTransform>;
  const targetSet = targetSlots && targetSlots.length > 0 ? new Set<string>(targetSlots) : null;
  let appliedCount = 0;
  let skippedCount = 0;

  for (const key of Object.keys(suggested) as K[]) {
    if (targetSet && !targetSet.has(key)) continue;
    const prev = existing[key];
    if (prev?.editedManually) {
      skippedCount += 1;
      continue;
    }
    next[key] = {
      ...suggested[key],
      editedManually: false,
    };
    appliedCount += 1;
  }

  return { next, appliedCount, skippedCount };
}
