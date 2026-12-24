import { HEAD_ANGLE_LABELS } from './defaultProfiles';
import {
  computeGroupSummary,
  readSlotTransformFromProfile,
  resolveStudioGroups,
  type StudioGroupDescriptor,
} from './studioGroups';
import type {
  HeadAngle,
  KeyExtreme,
  LayerKeyTransform,
  RigAssetBundle,
  RigCapabilities,
  RigPoseProfile,
  RigSlotId,
  StudioAxis,
} from '../types/rig';

export interface ActiveSliderComparison {
  /** Stable identifier for the slider being edited */
  id: string;
  /** Human-readable parameter name */
  label: string;
  /** Axis/extreme label (e.g. "Yaw +1", "Pitch −1", "Pose 0") */
  extremeLabel: string;
  /** Unit displayed after numeric values ("px", "%", "°") */
  unit: string;
  /** Decimal digits used when formatting numbers */
  decimals: number;
  /** Current value in display units (e.g. scale 0.92 -> 92) */
  currentDisplayVal: number;
  /** Reference view being compared against */
  refAng: HeadAngle;
  /** Whether a meaningful numeric value exists in the reference view */
  comparable: boolean;
  /** Reference value in display units (null if unavailable) */
  refDisplayVal: number | null;
  /** Normalized position [0..1] on the slider track for the ghost tick */
  refTickFraction: number | null;
  /** Optional contextual tag when asymmetrical, missing, or mirrored */
  note?: string;
  /** Optional 1-click handler to equalize the active slider to the reference view */
  onMatch?: () => void;
}

export interface SliderComparisonConfig {
  id: string;
  label: string;
  extremeLabel: string;
  unit: string;
  decimals: number;
  currentDisplayVal: number;
  refAng: HeadAngle;
  comparable: boolean;
  refDisplayVal: number | null;
  refRawVal: number | null;
  refTickFraction: number | null;
  note?: string;
  onMatch?: () => void;
}

export function formatExtremeShortLabel(axis: StudioAxis, extreme: KeyExtreme): string {
  const ax = axis === 'pitch' ? 'Pitch' : 'Yaw';
  if (extreme === 'zero') return 'Pose 0';
  return `${ax} ${extreme === 'plus1' ? '+1' : '−1'}`;
}

export function formatShortViewLabel(ang: HeadAngle): string {
  if (ang === 'fr') return 'Fr';
  if (ang === 'q3') return '3/4';
  if (ang === 'profile') return 'Perf';
  if (ang === 'back34') return 'E3/4';
  if (ang === 'back0') return 'E0';
  return HEAD_ANGLE_LABELS[ang];
}

export function formatComparisonValue(val: number, unit: string, decimals = 1): string {
  const safe = Math.abs(val) < 1e-4 ? 0 : val;
  const fixed = safe.toFixed(decimals);
  const showPlus = (unit === 'px' || unit === '°') && safe > 0;
  return `${showPlus ? '+' : ''}${fixed}${unit ? (unit === '%' || unit === '°' ? unit : ` ${unit}`) : ''}`;
}

export function formatComparisonDelta(
  current: number,
  ref: number,
  unit: string,
  decimals = 1
): string {
  const diff = current - ref;
  const threshold = decimals === 0 ? 0.45 : 0.09;
  if (Math.abs(diff) <= threshold) return 'Igual';
  const sign = diff > 0 ? '+' : '';
  return `Δ ${sign}${diff.toFixed(decimals)}${unit === '%' || unit === '°' ? unit : unit ? ` ${unit}` : ''}`;
}

export function computeRefTickFraction(
  refRaw: number | null,
  min: number,
  max: number
): number | null {
  if (refRaw === null || !Number.isFinite(refRaw)) return null;
  if (max <= min) return null;
  const frac = (refRaw - min) / (max - min);
  if (frac < 0 || frac > 1) return Math.max(0, Math.min(1, frac));
  return frac;
}

/**
 * Checks whether a given logical slot has any backing node/layer in the target view angle.
 * Falls back to `true` when bundle metadata isn't available so sliders stay comparable.
 */
export function isSlotPresentInView(
  slot: RigSlotId,
  targetAng: HeadAngle,
  capabilities?: RigCapabilities,
  bundle?: RigAssetBundle
): boolean {
  if (!capabilities) return true;
  if (targetAng === 'back34' || targetAng === 'back0') {
    const faceOnly = new Set<RigSlotId>([
      'eye',
      'farEye',
      'brow',
      'farBrow',
      'mouth',
      'nose',
      'blush',
      'mole',
      'foreheadShadow',
    ]);
    if (faceOnly.has(slot)) return false;
  }
  const refGroups = resolveStudioGroups(capabilities, targetAng);
  const inAnyGroup = refGroups.some((g) => g.slots.includes(slot));
  if (inAnyGroup) return true;
  if (bundle) {
    const custom = capabilities.customSlots.find((c) => c.id === slot);
    if (custom) return custom.views === 'all' || custom.views.includes(targetAng);
  }
  return true;
}

export function buildSlotSliderComparison(params: {
  id: string;
  label: string;
  slot: RigSlotId;
  field: keyof Pick<LayerKeyTransform, 'dx' | 'dy' | 'scaleX' | 'scaleY' | 'rotation'>;
  activeAng: HeadAngle;
  refAng: HeadAngle;
  studioAxis: StudioAxis;
  extreme: KeyExtreme;
  profile: RigPoseProfile;
  currentDisplayVal: number;
  min: number;
  max: number;
  unit: string;
  decimals?: number;
  isScaleDisplayPct?: boolean;
  capabilities?: RigCapabilities;
  bundle?: RigAssetBundle;
  onApplyRaw?: (rawVal: number) => void;
}): SliderComparisonConfig {
  const {
    id,
    label,
    slot,
    field,
    activeAng,
    refAng,
    studioAxis,
    extreme,
    profile,
    currentDisplayVal,
    min,
    max,
    unit,
    decimals = field === 'scaleX' || field === 'scaleY' ? 1 : 1,
    isScaleDisplayPct = field === 'scaleX' || field === 'scaleY',
    capabilities,
    bundle,
    onApplyRaw,
  } = params;

  const extremeLabel = formatExtremeShortLabel(studioAxis, extreme);
  const present = isSlotPresentInView(slot, refAng, capabilities, bundle);
  if (!present) {
    return {
      id,
      label,
      extremeLabel,
      unit,
      decimals,
      currentDisplayVal,
      refAng,
      comparable: false,
      refDisplayVal: null,
      refRawVal: null,
      refTickFraction: null,
      note: `No existe en ${HEAD_ANGLE_LABELS[refAng]}`,
    };
  }

  const refT = readSlotTransformFromProfile(
    profile,
    refAng,
    studioAxis,
    extreme,
    slot,
    capabilities
  );
  const refRawVal = refT[field];
  const refDisplayVal = isScaleDisplayPct ? refRawVal * 100 : refRawVal;
  const asymmetricHint =
    (field === 'dx' || field === 'rotation') &&
    ((activeAng === 'fr' && refAng !== 'fr') || (activeAng !== 'fr' && refAng === 'fr'))
      ? 'Simetría distinta'
      : undefined;

  return {
    id,
    label,
    extremeLabel,
    unit,
    decimals,
    currentDisplayVal,
    refAng,
    comparable: true,
    refDisplayVal,
    refRawVal,
    refTickFraction: computeRefTickFraction(refRawVal, min, max),
    note: asymmetricHint,
    onMatch: onApplyRaw ? () => onApplyRaw(refRawVal) : undefined,
  };
}

export type GroupSummaryField =
  | 'avgDisplacement'
  | 'avgScalePct'
  | 'parallaxPx'
  | 'armDepthSpread'
  | 'armForeshorten'
  | 'armAvgRotDeg';

export function buildGroupSliderComparison(params: {
  id: string;
  label: string;
  group: StudioGroupDescriptor;
  field: GroupSummaryField;
  activeAng: HeadAngle;
  refAng: HeadAngle;
  studioAxis: StudioAxis;
  extreme: KeyExtreme;
  profile: RigPoseProfile;
  currentDisplayVal: number;
  min: number;
  max: number;
  unit: string;
  decimals?: number;
  capabilities?: RigCapabilities;
  onApplyVal?: (refVal: number) => void;
}): SliderComparisonConfig {
  const {
    id,
    label,
    group,
    field,
    activeAng,
    refAng,
    studioAxis,
    extreme,
    profile,
    currentDisplayVal,
    min,
    max,
    unit,
    decimals = 1,
    capabilities,
    onApplyVal,
  } = params;

  const extremeLabel = formatExtremeShortLabel(studioAxis, extreme);
  const refGroup = capabilities
    ? resolveStudioGroups(capabilities, refAng).find((g) => g.id === group.id)
    : group;

  if (!refGroup || refGroup.slots.length === 0) {
    return {
      id,
      label,
      extremeLabel,
      unit,
      decimals,
      currentDisplayVal,
      refAng,
      comparable: false,
      refDisplayVal: null,
      refRawVal: null,
      refTickFraction: null,
      note: `No existe en ${HEAD_ANGLE_LABELS[refAng]}`,
    };
  }

  const refSummary = computeGroupSummary(
    refGroup,
    profile,
    refAng,
    studioAxis,
    extreme,
    capabilities
  );
  const refRawVal = refSummary[field];
  const refDisplayVal = field === 'armForeshorten' ? refRawVal * 100 : refRawVal;

  const asymmetricHint =
    (field === 'avgDisplacement' || field === 'parallaxPx' || field === 'armDepthSpread') &&
    studioAxis === 'yaw' &&
    ((activeAng === 'fr' && refAng !== 'fr') || (activeAng !== 'fr' && refAng === 'fr'))
      ? 'Simetría distinta'
      : undefined;

  return {
    id,
    label,
    extremeLabel,
    unit,
    decimals,
    currentDisplayVal,
    refAng,
    comparable: true,
    refDisplayVal,
    refRawVal,
    refTickFraction: computeRefTickFraction(refRawVal, min, max),
    note: asymmetricHint,
    onMatch: onApplyVal ? () => onApplyVal(refRawVal) : undefined,
  };
}
