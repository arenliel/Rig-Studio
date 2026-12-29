import type {
  BodyAxisKeySet,
  BodyPoseKeySet,
  HeadAngle,
  HeadSlotId,
  LayerKeyTransform,
  Pivot9,
  PoseAxis,
  RigPoseProfile,
  RigSlotId,
} from '../types/rig';
import { getBodyPitchKeys, getBodyPoseKeys, getHeadAxisKeys } from './defaultProfiles';
import { NEUTRAL_TRANSFORM } from './interpolation';

export interface RelativeMultiDelta {
  dx?: number;
  dy?: number;
  scaleDelta?: number;
  rotDelta?: number;
  mirrorArms?: boolean;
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
  features: ['mole', 'faceHair'],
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

function isTransformActive(t?: LayerKeyTransform): boolean {
  if (!t) return false;
  return (
    Math.abs(t.dx) > 0.2 ||
    Math.abs(t.dy) > 0.2 ||
    Math.abs(t.scaleX - 1) > 0.004 ||
    Math.abs(t.scaleY - 1) > 0.004 ||
    Math.abs(t.rotation) > 0.2
  );
}

function mapHasRiggedMotion(
  axisMap: {
    minus1?: Record<string, LayerKeyTransform>;
    plus1?: Record<string, LayerKeyTransform>;
    custom?: {
      minus1?: Record<string, LayerKeyTransform>;
      plus1?: Record<string, LayerKeyTransform>;
    };
  }
): boolean {
  for (const rec of [axisMap.minus1, axisMap.plus1, axisMap.custom?.minus1, axisMap.custom?.plus1]) {
    if (!rec) continue;
    for (const tr of Object.values(rec)) {
      if (isTransformActive(tr)) return true;
    }
  }
  return false;
}

/**
 * Returns every axis (`yaw`, `pitch`, `body`) that has calibrated non-neutral keyframes
 * in `ang`. Falls back to `['yaw', 'body']` if none have been sculpted yet.
 */
export function getRiggedAxesForView(profile: RigPoseProfile, ang: HeadAngle): PoseAxis[] {
  const axes: PoseAxis[] = [];
  if (mapHasRiggedMotion(getHeadAxisKeys(profile, ang, 'yaw'))) axes.push('yaw');
  if (mapHasRiggedMotion(getHeadAxisKeys(profile, ang, 'pitch'))) axes.push('pitch');
  if (mapHasRiggedMotion(getBodyPoseKeys(profile, ang))) axes.push('body');
  if (mapHasRiggedMotion(getBodyPitchKeys(profile, ang))) axes.push('bodyPitch');
  return axes.length > 0 ? axes : ['yaw', 'body'];
}

/**
 * Anatomical Left/Right pairs that MUST swap when mirroring a horizontal pose
 * (`yaw` or `body`) between −1 and +1 so perspective foreshortening, width,
 * rotation magnitudes, and shifts reflect identically across the character axis.
 */
const HORIZONTAL_MIRROR_PAIRS: Partial<Record<RigSlotId, RigSlotId>> = {
  armRight: 'armLeft',
  armLeft: 'armRight',
  farEye: 'nearEye',
  nearEye: 'farEye',
  farBrow: 'nearBrow',
  nearBrow: 'farBrow',
  farEar: 'nearEar',
  nearEar: 'farEar',
  sideHairRight: 'sideHairLeft',
  sideHairLeft: 'sideHairRight',
  legRight: 'legLeft',
  legLeft: 'legRight',
};

const SEPARATED_SHADOW_CHILDREN: Partial<Record<RigSlotId, RigSlotId[]>> = {
  torso: ['torsoShadow'],
  neck: ['neckShadow'],
  headBase: ['foreheadShadow'],
};

function mirrorPivotHorizontal(p: Pivot9): Pivot9 {
  return p
    .replace('left', '__TMP__')
    .replace('right', 'left')
    .replace('__TMP__', 'right') as Pivot9;
}

export function getMirrorPartnerSlot(slot: RigSlotId, axis: PoseAxis): RigSlotId {
  if (axis === 'pitch' || axis === 'bodyPitch') return slot;
  return HORIZONTAL_MIRROR_PAIRS[slot] ?? slot;
}

export function expandMirrorSlots(
  slots: RigSlotId[],
  availableSlots?: ReadonlySet<string>
): RigSlotId[] {
  const out = new Set<RigSlotId>();
  for (const s of slots) {
    out.add(s);
    const children = SEPARATED_SHADOW_CHILDREN[s];
    if (children) {
      for (const child of children) {
        if (!availableSlots || availableSlots.has(child)) {
          out.add(child);
        }
      }
    }
  }
  return Array.from(out);
}

export function mirrorTransformForAxis(
  src: LayerKeyTransform,
  axis: PoseAxis,
  swapHorizontalPartners = true
): LayerKeyTransform {
  const isVerticalAxis = axis === 'pitch' || axis === 'bodyPitch';
  return {
    ...src,
    dx: !isVerticalAxis ? (src.dx === 0 ? 0 : -src.dx) : src.dx,
    dy: isVerticalAxis ? (src.dy === 0 ? 0 : -src.dy) : src.dy,
    rotation: !isVerticalAxis ? (src.rotation === 0 ? 0 : -src.rotation) : src.rotation,
    pivot9:
      !isVerticalAxis && swapHorizontalPartners
        ? mirrorPivotHorizontal(src.pivot9)
        : src.pivot9,
    editedManually: true,
  };
}

/**
 * Mirrors `slots` from an immutable `sourceMap` into a cloned `targetMap` across
 * `axis`. When `swapHorizontalPartners` is true (default, used for symmetric
 * Frontal / Back-0 views), Left/Right anatomical partners swap on horizontal axes.
 * For asymmetric views (3/4, Back-3/4, Profile), pass `false` so each slot mirrors
 * its own sign without swapping near/far anatomy.
 */
export function mirrorKeymapToOpposite<K extends string>(
  sourceMap: Partial<Record<K, LayerKeyTransform>>,
  targetMap: Partial<Record<K, LayerKeyTransform>>,
  slots: RigSlotId[],
  axis: PoseAxis,
  fallbackTransform: (slot: RigSlotId) => LayerKeyTransform = () => NEUTRAL_TRANSFORM,
  swapHorizontalPartners = true
): Partial<Record<K, LayerKeyTransform>> {
  const next = { ...targetMap } as Partial<Record<K, LayerKeyTransform>>;
  for (const slot of slots) {
    const src = sourceMap[slot as K] || fallbackTransform(slot);
    const dstSlot = (
      swapHorizontalPartners ? getMirrorPartnerSlot(slot, axis) : slot
    ) as K;
    next[dstSlot] = mirrorTransformForAxis(src, axis, swapHorizontalPartners);
  }
  return next;
}

/**
 * Preserves horizontal vs vertical orientation when switching selection between
 * head and body layers (pitch ↔ bodyPitch, yaw ↔ body).
 */
export function mapAxisPreservingOrientation(
  curAxis: PoseAxis,
  targetGroup: 'head' | 'body'
): PoseAxis {
  const isVertical = curAxis === 'pitch' || curAxis === 'bodyPitch';
  if (targetGroup === 'body') return isVertical ? 'bodyPitch' : 'body';
  return isVertical ? 'pitch' : 'yaw';
}

/**
 * Produces the linked opposite-arm transform directly from `src` using absolute
 * mirrored or same-direction values (never compounding relative deltas onto old values).
 */
export function applyLinkedArmTransform(
  src: LayerKeyTransform,
  useMirror: boolean,
  editedManually?: boolean
): LayerKeyTransform {
  return {
    ...src,
    dx: useMirror ? (src.dx === 0 ? 0 : -src.dx) : src.dx,
    dy: src.dy,
    scaleX: src.scaleX,
    scaleY: src.scaleY,
    rotation: useMirror ? (src.rotation === 0 ? 0 : -src.rotation) : src.rotation,
    pivot9: useMirror ? mirrorPivotHorizontal(src.pivot9) : src.pivot9,
    editedManually: editedManually ?? src.editedManually,
  };
}

/**
 * Resets all `slots` inside a cloned keyframe map to neutral defaults without
 * affecting unselected slots.
 */
export function resetSlotsInKeymap<K extends string>(
  targetMap: Partial<Record<K, LayerKeyTransform>>,
  slots: RigSlotId[],
  fallbackTransform: (slot: RigSlotId) => LayerKeyTransform = () => NEUTRAL_TRANSFORM
): Partial<Record<K, LayerKeyTransform>> {
  const next = { ...targetMap } as Partial<Record<K, LayerKeyTransform>>;
  for (const slot of slots) {
    next[slot as K] = {
      ...fallbackTransform(slot),
      editedManually: false,
    };
  }
  return next;
}

/**
 * Evaluates optional user cervical offset/compression for bodyPitch (−1..+1).
 * Returns exact neutral { dx: 0, dy: 0, scaleY: 1 } when unset or at Pose 0.
 */
export function evaluateCervicalAdjust(
  bodyPitchKeys: Pick<BodyAxisKeySet, 'cervicalAdjust'> | undefined,
  effectiveBodyPitch: number
): { dx: number; dy: number; scaleY: number } {
  if (Math.abs(effectiveBodyPitch) < 1e-4) {
    return { dx: 0, dy: 0, scaleY: 1 };
  }
  const adj =
    effectiveBodyPitch >= 0
      ? bodyPitchKeys?.cervicalAdjust?.plus1
      : bodyPitchKeys?.cervicalAdjust?.minus1;
  if (!adj) return { dx: 0, dy: 0, scaleY: 1 };
  const k = Math.min(1, Math.abs(effectiveBodyPitch));
  const dx = (adj.dx ?? 0) * k;
  const dy = (adj.dy ?? 0) * k;
  const scaleY = 1 + ((adj.scaleY ?? 1) - 1) * k;
  return {
    dx: dx === 0 ? 0 : dx,
    dy: dy === 0 ? 0 : dy,
    scaleY: Math.max(0.65, Math.min(1.3, scaleY)),
  };
}

/**
 * Evaluates optional user cervical rotation (degrees) for bodyPitch (−1..+1).
 */
export function evaluateBodyPitchNeckRotation(
  bodyPitchKeys: Pick<BodyAxisKeySet, 'cervicalAdjust'> | undefined,
  effectiveBodyPitch: number
): number {
  if (Math.abs(effectiveBodyPitch) < 1e-4) return 0;
  const adj =
    effectiveBodyPitch >= 0
      ? bodyPitchKeys?.cervicalAdjust?.plus1
      : bodyPitchKeys?.cervicalAdjust?.minus1;
  if (!adj || adj.rotation === undefined) return 0;
  const k = Math.min(1, Math.abs(effectiveBodyPitch));
  const rot = adj.rotation * k;
  return rot === 0 ? 0 : clamp(rot, -20, 20);
}

/**
 * Evaluates optional user body-channel neck adjustment for bodyTurn (Yaw −1..+1).
 * Keeps head neck keyframes independent while allowing clavicle-anchored body yaw tracking.
 */
export function evaluateBodyYawNeckAdjust(
  bodyPoseKeys: Pick<BodyPoseKeySet, 'bodyNeckAdjust'> | undefined,
  bodyTurn: number
): { dx: number; scaleX: number; rotation: number } {
  if (Math.abs(bodyTurn) < 1e-4) {
    return { dx: 0, scaleX: 1, rotation: 0 };
  }
  const adj =
    bodyTurn >= 0
      ? bodyPoseKeys?.bodyNeckAdjust?.plus1
      : bodyPoseKeys?.bodyNeckAdjust?.minus1;
  if (!adj) return { dx: 0, scaleX: 1, rotation: 0 };
  const k = Math.min(1, Math.abs(bodyTurn));
  const dx = (adj.dx ?? 0) * k;
  const scaleX = 1 + ((adj.scaleX ?? 1) - 1) * k;
  const rotation = (adj.rotation ?? 0) * k;
  return {
    dx: dx === 0 ? 0 : clamp(dx, -40, 40),
    scaleX: clamp(scaleX, 0.7, 1.3),
    rotation: rotation === 0 ? 0 : clamp(rotation, -20, 20),
  };
}


