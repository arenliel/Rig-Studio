import { resolveArmPoseForIntent } from './armResolver';
import {
  BODY_SLOT_META,
  getBodyPitchKeys,
  getBodyPoseKeys,
  getFaceClusterDeformer,
  getHeadAxisKeys,
  getProfileMapKey,
  HEAD_SLOT_META,
  neutralBodyMap,
  neutralHeadMap,
} from './defaultProfiles';
import { getPivotPointPx, NEUTRAL_TRANSFORM } from './interpolation';
import { resolveEffectiveParentMap } from './parentHierarchy';
import { headAngleToInternalPrefix } from './rigLoader';
import { detectFrontBackPairs } from './slotMapping';
import { mirrorKeymapToOpposite, resetSlotsInKeymap } from './studioEditHelpers';
import type {
  BodySlotId,
  CharacterView,
  CervicalBodyPitchAdjust,
  CervicalBodyYawAdjust,
  ExpressionState,
  FaceClusterDeformer,
  HeadAngle,
  HeadSlotId,
  KeyExtreme,
  LayerBounds,
  LayerKeyTransform,
  PoseAxis,
  RigAssetBundle,
  RigCapabilities,
  RigPoseProfile,
  RigSlotId,
  SlotParentRule,
  StudioAxis,
  StudioGroupId,
  StudioInspectorMode,
  StudioPreviewScope,
} from '../types/rig';

export interface StudioGroupDescriptor {
  id: StudioGroupId;
  label: string;
  description: string;
  slots: RigSlotId[];
  headSlots: RigSlotId[];
  bodySlots: RigSlotId[];
  frontSlots: RigSlotId[];
  midSlots: RigSlotId[];
  backSlots: RigSlotId[];
  hasParallax: boolean;
  isBodyGroup: boolean;
  isHeadGroup: boolean;
}

export interface StudioAxisControlFilter {
  showHorizontal: boolean;
  showVertical: boolean;
  showParallaxX: boolean;
  showParallaxY: boolean;
  showArmFollowRot: boolean;
  showArmForeshorten: boolean;
}

const GROUP_BASE_DEFS: Record<
  StudioGroupId,
  {
    label: string;
    description: string;
    slots: RigSlotId[];
    frontSlots: RigSlotId[];
    midSlots: RigSlotId[];
    backSlots: RigSlotId[];
  }
> = {
  headFace: {
    label: 'Cabeza y Rostro',
    description: 'Cráneo, cabello, orejas, rasgos faciales y sombra de la frente.',
    slots: [
      'headBase',
      'farEar',
      'nearEar',
      'frontHair',
      'middleLock',
      'sideHairRight',
      'sideHairLeft',
      'backHair',
      'faceGroup',
      'farEye',
      'nearEye',
      'farBrow',
      'nearBrow',
      'nose',
      'mole',
      'faceHair',
      'blush',
      'foreheadShadow',
      'sweatDrop',
      'angerVein',
    ],
    frontSlots: ['nose', 'faceGroup', 'middleLock', 'frontHair', 'sideHairRight', 'sideHairLeft'],
    midSlots: ['headBase', 'nearEye', 'nearBrow', 'mole', 'faceHair'],
    backSlots: ['farEar', 'nearEar', 'backHair', 'farEye', 'farBrow'],
  },
  neckCollar: {
    label: 'Cuello y Camisa',
    description: 'Cuello principal, cuello de camisa (Front + Back) y sombra del cuello.',
    slots: ['neck', 'neckBody', 'shirtBack', 'neckShadow'],
    frontSlots: ['neckBody'],
    midSlots: ['neck', 'neckShadow'],
    backSlots: ['shirtBack'],
  },
  bodyLegs: {
    label: 'Cuerpo y Piernas',
    description: 'Torso, capa trasera, piernas y sombra del pecho.',
    slots: ['torso', 'legs', 'legRight', 'legLeft', 'cloak', 'torsoShadow'],
    frontSlots: ['torso'],
    midSlots: ['torsoShadow'],
    backSlots: ['cloak'],
  },
  arms: {
    label: 'Brazos',
    description: 'Calibración en Pose 0 y deformación horizontal/vertical activa en extremos.',
    slots: ['armRight', 'armLeft'],
    frontSlots: [],
    midSlots: [],
    backSlots: [],
  },
};

export const STUDIO_GROUP_ORDER: StudioGroupId[] = [
  'headFace',
  'neckCollar',
  'bodyLegs',
  'arms',
];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function isBodyStudioSlot(slot: RigSlotId, capabilities?: RigCapabilities): boolean {
  const custom = capabilities?.customSlots.find((c) => c.id === slot);
  if (custom) return custom.axisGroup === 'body';
  return slot in BODY_SLOT_META;
}

export function getStorageAxisForSlot(
  slot: RigSlotId,
  studioAxis: StudioAxis,
  capabilities?: RigCapabilities
): PoseAxis {
  const isBody = isBodyStudioSlot(slot, capabilities);
  if (studioAxis === 'pitch') {
    return isBody ? 'bodyPitch' : 'pitch';
  }
  return isBody ? 'body' : 'yaw';
}

export function mapStudioAxisFromPoseAxis(axis: PoseAxis): StudioAxis {
  return axis === 'pitch' || axis === 'bodyPitch' ? 'pitch' : 'yaw';
}

export function getVisibleControlsForAxis(
  studioAxis: StudioAxis,
  extreme: KeyExtreme
): StudioAxisControlFilter {
  if (extreme === 'zero') {
    return {
      showHorizontal: true,
      showVertical: true,
      showParallaxX: true,
      showParallaxY: true,
      showArmFollowRot: true,
      showArmForeshorten: true,
    };
  }
  if (studioAxis === 'yaw') {
    return {
      showHorizontal: true,
      showVertical: false,
      showParallaxX: true,
      showParallaxY: false,
      showArmFollowRot: false,
      showArmForeshorten: true,
    };
  }
  return {
    showHorizontal: false,
    showVertical: true,
    showParallaxX: false,
    showParallaxY: true,
    showArmFollowRot: true,
    showArmForeshorten: false,
  };
}

/**
 * Snaps a continuous axis value (-1..1) to the nearest studio keyframe toggle.
 */
export function snapValueToKeyExtreme(value: number, threshold = 0.35): KeyExtreme {
  if (value <= -threshold) return 'minus1';
  if (value >= threshold) return 'plus1';
  return 'zero';
}

/**
 * Resolves which axis value drives the live turntable extreme toggle highlight.
 */
export function resolveLiveTurntableExtreme(args: {
  mode: 'active_axis' | 'yaw_sweep' | 'pitch_sweep' | 'full_rig';
  studioAxis: StudioAxis;
  previewScope: StudioPreviewScope;
  expr: Pick<ExpressionState, 'yaw' | 'pitch' | 'bodyTurn' | 'bodyPitch'>;
}): { extreme: KeyExtreme; targetAxis: StudioAxis } {
  const { mode, studioAxis, previewScope, expr } = args;
  const pickAxisVal = (axis: StudioAxis): number => {
    if (axis === 'pitch') {
      return previewScope === 'body'
        ? (expr.bodyPitch ?? 0)
        : previewScope === 'head'
          ? expr.pitch
          : Math.abs(expr.pitch) >= Math.abs(expr.bodyPitch ?? 0)
            ? expr.pitch
            : (expr.bodyPitch ?? 0);
    }
    return previewScope === 'body'
      ? expr.bodyTurn
      : previewScope === 'head'
        ? expr.yaw
        : Math.abs(expr.yaw) >= Math.abs(expr.bodyTurn)
          ? expr.yaw
          : expr.bodyTurn;
  };

  let targetAxis: StudioAxis;
  if (mode === 'pitch_sweep') {
    targetAxis = 'pitch';
  } else if (mode === 'yaw_sweep') {
    targetAxis = 'yaw';
  } else if (mode === 'full_rig') {
    const yawAbs = Math.abs(pickAxisVal('yaw'));
    const pitchAbs = Math.abs(pickAxisVal('pitch'));
    if (pitchAbs > yawAbs + 0.08) {
      targetAxis = 'pitch';
    } else if (yawAbs > pitchAbs + 0.08) {
      targetAxis = 'yaw';
    } else {
      targetAxis = studioAxis;
    }
  } else {
    targetAxis = studioAxis;
  }

  return { extreme: snapValueToKeyExtreme(pickAxisVal(targetAxis)), targetAxis };
}

export function buildUnifiedAxisPreviewPatch(
  studioAxis: StudioAxis,
  extremeVal: number,
  scope: StudioPreviewScope,
  isolateOpposite = true
): Partial<ExpressionState> {
  const patch: Partial<ExpressionState> = {};
  if (studioAxis === 'yaw') {
    if (scope === 'both') {
      patch.yaw = extremeVal;
      patch.bodyTurn = extremeVal;
    } else if (scope === 'head') {
      patch.yaw = extremeVal;
      patch.bodyTurn = 0;
    } else {
      patch.yaw = 0;
      patch.bodyTurn = extremeVal;
    }
    if (isolateOpposite) {
      patch.pitch = 0;
      patch.bodyPitch = 0;
    }
  } else {
    if (scope === 'both') {
      patch.pitch = extremeVal;
      patch.bodyPitch = extremeVal;
    } else if (scope === 'head') {
      patch.pitch = extremeVal;
      patch.bodyPitch = 0;
    } else {
      patch.pitch = 0;
      patch.bodyPitch = extremeVal;
    }
    if (isolateOpposite) {
      patch.yaw = 0;
      patch.bodyTurn = 0;
    }
  }
  return patch;
}

export type TurntableProbeMode =
  | 'active_axis'
  | 'full_rig'
  | 'orbit_3d'
  | 'body_pitch_stress'
  | 'bow_combo'
  | 'roll_nod_combo'
  | 'full_3axis_stress';

export interface ContextualTurntablePlan {
  primaryAxes: PoseAxis[];
  includeHeadRoll: boolean;
  includeBodyRoll: boolean;
}

export function resolveContextualTurntablePlan(args: {
  mode: TurntableProbeMode;
  studioAxis: StudioAxis;
  previewScope: StudioPreviewScope;
  inspectorMode: StudioInspectorMode;
  editAxis: PoseAxis;
  riggedAxes: PoseAxis[];
}): ContextualTurntablePlan {
  const { mode, studioAxis, previewScope, inspectorMode, editAxis, riggedAxes } = args;

  if (mode === 'active_axis') {
    if (inspectorMode === 'piece') {
      return {
        primaryAxes: [editAxis],
        includeHeadRoll: false,
        includeBodyRoll: false,
      };
    }
    if (studioAxis === 'pitch') {
      const primaryAxes: PoseAxis[] =
        previewScope === 'head'
          ? ['pitch']
          : previewScope === 'body'
            ? ['bodyPitch']
            : ['pitch', 'bodyPitch'];
      return { primaryAxes, includeHeadRoll: false, includeBodyRoll: false };
    }
    const primaryAxes: PoseAxis[] =
      previewScope === 'head'
        ? ['yaw']
        : previewScope === 'body'
          ? ['body']
          : ['yaw', 'body'];
    return { primaryAxes, includeHeadRoll: false, includeBodyRoll: false };
  }

  if (mode === 'roll_nod_combo') {
    const primaryAxes: PoseAxis[] =
      previewScope === 'head'
        ? ['pitch']
        : previewScope === 'body'
          ? ['bodyPitch']
          : ['pitch', 'bodyPitch'];
    return {
      primaryAxes,
      includeHeadRoll: previewScope !== 'body',
      includeBodyRoll: previewScope !== 'head',
    };
  }

  if (mode === 'orbit_3d' || mode === 'bow_combo' || mode === 'body_pitch_stress') {
    const primaryAxes: PoseAxis[] =
      previewScope === 'head'
        ? ['yaw', 'pitch']
        : previewScope === 'body'
          ? ['body', 'bodyPitch']
          : ['yaw', 'pitch', 'body', 'bodyPitch'];
    return { primaryAxes, includeHeadRoll: false, includeBodyRoll: false };
  }

  if (mode === 'full_3axis_stress') {
    const primaryAxes: PoseAxis[] =
      previewScope === 'head'
        ? ['yaw', 'pitch']
        : previewScope === 'body'
          ? ['body', 'bodyPitch']
          : ['yaw', 'pitch', 'body', 'bodyPitch'];
    return {
      primaryAxes,
      includeHeadRoll: previewScope !== 'body',
      includeBodyRoll: previewScope !== 'head',
    };
  }

  // 'full_rig': respect previewScope when scoped to Cabeza / Cuerpo
  const baseRigged = riggedAxes.length > 0 ? riggedAxes : (['yaw', 'body'] as PoseAxis[]);
  if (previewScope === 'head') {
    const headOnly = baseRigged.filter((a) => a === 'yaw' || a === 'pitch');
    return {
      primaryAxes: headOnly.length > 0 ? headOnly : [studioAxis],
      includeHeadRoll: false,
      includeBodyRoll: false,
    };
  }
  if (previewScope === 'body') {
    const bodyOnly = baseRigged.filter((a) => a === 'body' || a === 'bodyPitch');
    return {
      primaryAxes: bodyOnly.length > 0 ? bodyOnly : [studioAxis === 'pitch' ? 'bodyPitch' : 'body'],
      includeHeadRoll: false,
      includeBodyRoll: false,
    };
  }
  return {
    primaryAxes: baseRigged,
    includeHeadRoll: false,
    includeBodyRoll: false,
  };
}

export function evaluateTurntableTickPatch(args: {
  mode: TurntableProbeMode;
  elapsedSec: number;
  studioAxis: StudioAxis;
  previewScope: StudioPreviewScope;
  inspectorMode: StudioInspectorMode;
  editAxis: PoseAxis;
  riggedAxes: PoseAxis[];
  prev: Pick<
    ExpressionState,
    'yaw' | 'pitch' | 'bodyTurn' | 'bodyPitch' | 'bodyPitchFollowHead' | 'headRoll' | 'bodyRoll'
  >;
  isolateAxisPreview?: boolean;
}): Partial<ExpressionState> {
  const {
    mode,
    elapsedSec: t,
    studioAxis,
    previewScope,
    inspectorMode,
    editAxis,
    riggedAxes,
    prev,
    isolateAxisPreview = true,
  } = args;

  const waveVal = Number(Math.sin(t * 1.45).toFixed(3));
  const plan = resolveContextualTurntablePlan({
    mode,
    studioAxis,
    previewScope,
    inspectorMode,
    editAxis,
    riggedAxes,
  });
  const activeSet = new Set(plan.primaryAxes);
  const headZeroIfIsolated = (cur: number | undefined, axis: 'yaw' | 'pitch') => {
    if (previewScope === 'body') return 0;
    if (mode === 'active_axis' && isolateAxisPreview && !activeSet.has(axis)) return 0;
    return cur ?? 0;
  };
  const bodyZeroIfIsolated = (cur: number | undefined, axis: 'body' | 'bodyPitch') => {
    if (previewScope === 'head') return 0;
    if (mode === 'active_axis' && isolateAxisPreview && !activeSet.has(axis)) return 0;
    return cur ?? 0;
  };

  if (mode === 'active_axis') {
    const yaw = activeSet.has('yaw') ? waveVal : headZeroIfIsolated(prev.yaw, 'yaw');
    const pitch = activeSet.has('pitch') ? waveVal : headZeroIfIsolated(prev.pitch, 'pitch');
    const bodyTurn = activeSet.has('body') ? waveVal : bodyZeroIfIsolated(prev.bodyTurn, 'body');
    const bodyPitch = activeSet.has('bodyPitch')
      ? prev.bodyPitchFollowHead && activeSet.has('pitch')
        ? Number((waveVal * 0.62).toFixed(3))
        : waveVal
      : bodyZeroIfIsolated(prev.bodyPitch, 'bodyPitch');
    return { yaw, pitch, bodyTurn, bodyPitch };
  }

  if (mode === 'orbit_3d') {
    const secondaryWave = Number((Math.sin(t * 0.725) * 0.55).toFixed(3));
    const secondaryBodyPitch = Number((Math.sin(t * 0.725) * 0.35).toFixed(3));
    const pitchLeads = studioAxis === 'pitch';
    const yawTarget = pitchLeads ? secondaryWave : waveVal;
    const pitchTarget = pitchLeads ? waveVal : secondaryWave;
    const bodyPitchTarget = pitchLeads ? waveVal : secondaryBodyPitch;
    return {
      yaw: activeSet.has('yaw') ? yawTarget : 0,
      bodyTurn: activeSet.has('body') ? yawTarget : 0,
      pitch: activeSet.has('pitch') ? pitchTarget : 0,
      bodyPitch: !activeSet.has('bodyPitch')
        ? 0
        : prev.bodyPitchFollowHead && activeSet.has('pitch')
          ? pitchLeads
            ? Number((waveVal * 0.62).toFixed(3))
            : prev.bodyPitch
          : bodyPitchTarget,
    };
  }

  if (mode === 'body_pitch_stress') {
    const cycle = (t * 0.45) % 2;
    const extremePitch = cycle < 1 ? 1 : -1;
    const headPitchVal = Number((extremePitch * 0.65).toFixed(3));
    return {
      yaw: activeSet.has('yaw') ? waveVal : 0,
      bodyTurn: activeSet.has('body') ? waveVal : 0,
      pitch: activeSet.has('pitch') ? headPitchVal : 0,
      bodyPitch: !activeSet.has('bodyPitch')
        ? 0
        : prev.bodyPitchFollowHead && activeSet.has('pitch')
          ? prev.bodyPitch
          : extremePitch,
    };
  }

  if (mode === 'bow_combo') {
    const leanWave = Number((Math.sin(t * 1.15) * 0.85).toFixed(3));
    const gentleTurn = Number((Math.sin(t * 0.58) * 0.5).toFixed(3));
    const headPitchWave = Number((leanWave * 0.48).toFixed(3));
    return {
      yaw: activeSet.has('yaw') ? gentleTurn : 0,
      bodyTurn: activeSet.has('body') ? Number((gentleTurn * 0.75).toFixed(3)) : 0,
      pitch: activeSet.has('pitch') ? headPitchWave : 0,
      bodyPitch: !activeSet.has('bodyPitch')
        ? 0
        : prev.bodyPitchFollowHead && activeSet.has('pitch')
          ? prev.bodyPitch
          : leanWave,
    };
  }

  if (mode === 'roll_nod_combo') {
    const nodWave = Number((Math.sin(t * 1.65) * 0.65).toFixed(3));
    const rollWave = Number((Math.sin(t * 1.05) * 0.78).toFixed(3));
    const swayWave = Number((Math.sin(t * 0.52) * 0.72).toFixed(3));
    return {
      pitch: activeSet.has('pitch') ? nodWave : 0,
      headRoll: plan.includeHeadRoll ? rollWave : 0,
      bodyRoll: plan.includeBodyRoll ? swayWave : 0,
      bodyPitch: !activeSet.has('bodyPitch')
        ? 0
        : prev.bodyPitchFollowHead && activeSet.has('pitch')
          ? prev.bodyPitch
          : Number((nodWave * 0.25).toFixed(3)),
    };
  }

  if (mode === 'full_3axis_stress') {
    const slowWave = Number(Math.sin(t * 0.62).toFixed(3));
    const fastRoll = Number(Math.sin(t * 1.35).toFixed(3));
    const cycle = (t * 0.42) % 2;
    const extremePitch = cycle < 1 ? 0.85 : -0.85;
    return {
      yaw: activeSet.has('yaw') ? waveVal : 0,
      bodyTurn: activeSet.has('body') ? waveVal : 0,
      pitch: activeSet.has('pitch') ? Number((extremePitch * 0.65).toFixed(3)) : 0,
      bodyPitch: !activeSet.has('bodyPitch')
        ? 0
        : prev.bodyPitchFollowHead && activeSet.has('pitch')
          ? prev.bodyPitch
          : extremePitch,
      headRoll: plan.includeHeadRoll ? fastRoll : 0,
      bodyRoll: plan.includeBodyRoll ? slowWave : 0,
    };
  }

  // 'full_rig'
  return {
    yaw: activeSet.has('yaw') ? waveVal : previewScope === 'body' ? 0 : prev.yaw,
    pitch: activeSet.has('pitch') ? waveVal : previewScope === 'body' ? 0 : prev.pitch,
    bodyTurn: activeSet.has('body') ? waveVal : previewScope === 'head' ? 0 : prev.bodyTurn,
    bodyPitch: !activeSet.has('bodyPitch')
      ? previewScope === 'head'
        ? 0
        : prev.bodyPitch
      : prev.bodyPitchFollowHead && activeSet.has('pitch')
        ? prev.bodyPitch
        : Number((waveVal * 0.7).toFixed(3)),
  };
}

function isHeadSlotVisibleForView(slot: RigSlotId, ang: HeadAngle): boolean {
  if (ang === 'profile' && (slot === 'farEye' || slot === 'farBrow' || slot === 'farEar')) {
    return false;
  }
  const isBack = ang === 'back34' || ang === 'back0';
  if (
    isBack &&
    (slot === 'faceGroup' ||
      slot === 'farEye' ||
      slot === 'nearEye' ||
      slot === 'farBrow' ||
      slot === 'nearBrow' ||
      slot === 'nose' ||
      slot === 'mole' ||
      slot === 'faceHair' ||
      slot === 'blush' ||
      slot === 'sweatDrop' ||
      slot === 'angerVein')
  ) {
    return false;
  }
  return true;
}

function classifyCustomSlotToGroup(
  slotId: string,
  label: string,
  parentSlotId: RigSlotId,
  axisGroup: 'head' | 'body'
): StudioGroupId {
  const hay = `${slotId} ${label}`.toLowerCase();
  if (
    hay.includes('arm') ||
    hay.includes('brazo') ||
    hay.includes('mano') ||
    parentSlotId === 'armRight' ||
    parentSlotId === 'armLeft'
  ) {
    return 'arms';
  }
  if (
    hay.includes('neck') ||
    hay.includes('cuello') ||
    hay.includes('collar') ||
    hay.includes('solapa') ||
    parentSlotId === 'neck' ||
    parentSlotId === 'neckBody'
  ) {
    return 'neckCollar';
  }
  if (
    axisGroup === 'body' ||
    parentSlotId === 'torso' ||
    parentSlotId === 'legs' ||
    parentSlotId === 'cloak' ||
    hay.includes('leg') ||
    hay.includes('pierna')
  ) {
    return 'bodyLegs';
  }
  return 'headFace';
}

export function resolveStudioGroups(
  capabilities: RigCapabilities | undefined,
  ang: HeadAngle
): StudioGroupDescriptor[] {
  const availHead = new Set<string>(capabilities?.availableHeadSlots || Object.keys(HEAD_SLOT_META));
  const availBody = new Set<string>(capabilities?.availableBodySlots || Object.keys(BODY_SLOT_META));
  const customSlots = (capabilities?.customSlots || []).filter(
    (cs) => cs.views === 'all' || cs.views.includes(ang)
  );
  const pairs = detectFrontBackPairs(
    capabilities?.availableHeadSlots || [],
    capabilities?.availableBodySlots || [],
    customSlots
  );

  const buckets = new Map<StudioGroupId, StudioGroupDescriptor>();
  for (const id of STUDIO_GROUP_ORDER) {
    const def = GROUP_BASE_DEFS[id];
    const visibleSlots = def.slots.filter((slot) => {
      if (slot in HEAD_SLOT_META) {
        return availHead.has(slot) && isHeadSlotVisibleForView(slot, ang);
      }
      return availBody.has(slot);
    });
    const visibleSet = new Set<RigSlotId>(visibleSlots);
    const frontSlots = def.frontSlots.filter((s) => visibleSet.has(s));
    const midSlots = def.midSlots.filter((s) => visibleSet.has(s));
    const backSlots = def.backSlots.filter((s) => visibleSet.has(s));
    buckets.set(id, {
      id,
      label: def.label,
      description: def.description,
      slots: visibleSlots,
      headSlots: visibleSlots.filter((s) => !isBodyStudioSlot(s, capabilities)),
      bodySlots: visibleSlots.filter((s) => isBodyStudioSlot(s, capabilities)),
      frontSlots,
      midSlots,
      backSlots,
      hasParallax: frontSlots.length > 0 && backSlots.length > 0,
      isBodyGroup: id === 'bodyLegs' || id === 'arms' || id === 'neckCollar',
      isHeadGroup: id === 'headFace' || id === 'neckCollar',
    });
  }

  for (const cs of customSlots) {
    const gId = classifyCustomSlotToGroup(cs.id, cs.label, cs.parentSlotId, cs.axisGroup);
    const bucket = buckets.get(gId)!;
    if (!bucket.slots.includes(cs.id)) {
      bucket.slots.push(cs.id);
      if (cs.axisGroup === 'body') bucket.bodySlots.push(cs.id);
      else bucket.headSlots.push(cs.id);
      const low = `${cs.id} ${cs.label}`.toLowerCase();
      if (low.includes('back') || low.includes('tras') || cs.zPosition === 'behindParent') {
        bucket.backSlots.push(cs.id);
      } else if (low.includes('mid') || low.includes('medio')) {
        bucket.midSlots.push(cs.id);
      } else if (low.includes('front') || low.includes('delant')) {
        bucket.frontSlots.push(cs.id);
      }
    }
  }

  for (const pair of pairs) {
    for (const bucket of buckets.values()) {
      if (bucket.slots.includes(pair.frontSlot) || bucket.slots.includes(pair.backSlot)) {
        if (bucket.slots.includes(pair.frontSlot) && !bucket.frontSlots.includes(pair.frontSlot)) {
          bucket.frontSlots.push(pair.frontSlot);
        }
        for (const m of pair.middleSlots) {
          if (bucket.slots.includes(m) && !bucket.midSlots.includes(m)) {
            bucket.midSlots.push(m);
          }
        }
        if (bucket.slots.includes(pair.backSlot) && !bucket.backSlots.includes(pair.backSlot)) {
          bucket.backSlots.push(pair.backSlot);
        }
        bucket.hasParallax = bucket.frontSlots.length > 0 && bucket.backSlots.length > 0;
      }
    }
  }

  return STUDIO_GROUP_ORDER.map((id) => buckets.get(id)!).filter((g) => g.slots.length > 0);
}

export function findGroupForSlot(
  slot: RigSlotId,
  groups: StudioGroupDescriptor[]
): StudioGroupId {
  for (const g of groups) {
    if (g.slots.includes(slot)) return g.id;
  }
  return 'headFace';
}

export function readSlotTransformFromProfile(
  profile: RigPoseProfile,
  ang: HeadAngle,
  studioAxis: StudioAxis,
  extreme: KeyExtreme,
  slot: RigSlotId,
  capabilities?: RigCapabilities
): LayerKeyTransform {
  const axis = getStorageAxisForSlot(slot, studioAxis, capabilities);
  const customDef = capabilities?.customSlots.find((c) => c.id === slot);
  const fb: LayerKeyTransform = {
    ...NEUTRAL_TRANSFORM,
    pivot9: customDef?.defaultPivot9 || 'middle-center',
  };
  if (customDef) {
    if (axis === 'bodyPitch') return getBodyPitchKeys(profile, ang).custom?.[extreme]?.[slot] || fb;
    if (axis === 'body') return getBodyPoseKeys(profile, ang).custom?.[extreme]?.[slot] || fb;
    return getHeadAxisKeys(profile, ang, axis).custom?.[extreme]?.[slot] || fb;
  }
  if (axis === 'bodyPitch') {
    const keys = getBodyPitchKeys(profile, ang);
    return (extreme === 'zero' ? keys.zero?.[slot as BodySlotId] : keys[extreme]?.[slot as BodySlotId]) || NEUTRAL_TRANSFORM;
  }
  if (axis === 'body') {
    const keys = getBodyPoseKeys(profile, ang);
    return (extreme === 'zero' ? keys.zero?.[slot as BodySlotId] : keys[extreme]?.[slot as BodySlotId]) || NEUTRAL_TRANSFORM;
  }
  const keys = getHeadAxisKeys(profile, ang, axis);
  return (extreme === 'zero' ? keys.zero?.[slot as HeadSlotId] : keys[extreme]?.[slot as HeadSlotId]) || NEUTRAL_TRANSFORM;
}

export interface StudioGroupSummary {
  avgDisplacement: number;
  avgScalePct: number;
  parallaxPx: number;
  armDepthSpread: number;
  armForeshorten: number;
  armRightScaleXPct: number;
  armLeftScaleXPct: number;
  armAvgRotDeg: number;
  activeCount: number;
  manualCount: number;
  editableSlots: RigSlotId[];
}

export const FACE_REACTION_SLOTS: ReadonlySet<RigSlotId> = new Set<RigSlotId>([
  'blush',
  'sweatDrop',
  'angerVein',
]);

export interface DynamicNeckSafeRange {
  minDx: number;
  maxDx: number;
  hasCollarBounds: boolean;
  neckW: number;
  collarW: number;
}

export function computeDynamicNeckSafeRange(
  bundle: RigAssetBundle | undefined,
  ang: HeadAngle
): DynamicNeckSafeRange {
  if (!bundle) {
    return { minDx: -25, maxDx: 25, hasCollarBounds: false, neckW: 100, collarW: 140 };
  }
  const pfx = headAngleToInternalPrefix(ang);
  const neckNode =
    bundle.nodes[`${pfx}/Neck/Base/Color`] ||
    bundle.nodes[`${pfx}/Neck/Base/Line`] ||
    bundle.nodes[`${pfx}/Neck/Base`] ||
    bundle.nodes[`${pfx}/Neck`] ||
    bundle.nodes['Shared/Neck/Base/Color'] ||
    bundle.nodes['Shared/Neck/Base/Line'] ||
    bundle.nodes['Aren/Neck/Base/Color'] ||
    bundle.nodes['Aren/Neck/Base'];
  const neckB = nodeToBounds(neckNode);

  const collarFront =
    bundle.nodes[`${pfx}/Neck/Shirt-Front`] ||
    bundle.nodes['Shared/Neck/Shirt-Front'] ||
    bundle.nodes['Body/Neck/Shirt-Front'] ||
    bundle.nodes['Aren/Neck/Shirt-Front'];
  const collarBack =
    bundle.nodes[`${pfx}/Neck/Shirt-Back`] ||
    bundle.nodes['Shared/Neck/Shirt-Back'] ||
    bundle.nodes['Body/Neck/Shirt-Back'] ||
    bundle.nodes['Aren/Neck/Shirt-Back'];

  const collarBoxes = [nodeToBounds(collarFront), nodeToBounds(collarBack)].filter(
    (b): b is LayerBounds => Boolean(b)
  );

  if (neckB && collarBoxes.length > 0) {
    const collarLeft = Math.min(...collarBoxes.map((b) => b.x));
    const collarRight = Math.max(...collarBoxes.map((b) => b.x + b.w));
    const collarW = collarRight - collarLeft;

    const rawLeftGap = Math.max(0, neckB.x - collarLeft);
    const rawRightGap = Math.max(0, collarRight - (neckB.x + neckB.w));

    // Clamp gaps anatomically:
    // Minimum slack so user can still give subtle tilt/travel even if collar is snug
    const minSlack = Math.max(2, neckB.w * 0.08);
    // Maximum slack caps wide-lapel runaway so neck never slides out of the collar opening
    const maxSlack = neckB.w * 0.38;

    const safeLeft = Math.max(minSlack, Math.min(maxSlack, rawLeftGap));
    const safeRight = Math.max(minSlack, Math.min(maxSlack, rawRightGap));

    return {
      minDx: -round2(safeLeft),
      maxDx: round2(safeRight),
      hasCollarBounds: true,
      neckW: neckB.w,
      collarW,
    };
  }

  // Fallback when collar layers are absent: proportional to neck width
  if (neckB) {
    const fallbackHalf = Math.max(8, round2(neckB.w * 0.18));
    return {
      minDx: -fallbackHalf,
      maxDx: fallbackHalf,
      hasCollarBounds: false,
      neckW: neckB.w,
      collarW: neckB.w * 1.3,
    };
  }

  // Fallback when neck layer is also absent: proportional to canvas width
  const cw = bundle.canvasWidth || 1000;
  const canvasFallback = Math.max(12, round2(cw * 0.025));
  return {
    minDx: -canvasFallback,
    maxDx: canvasFallback,
    hasCollarBounds: false,
    neckW: cw * 0.12,
    collarW: cw * 0.16,
  };
}

export function clampNeckHorizontalToSafeRange(
  dx: number,
  range: DynamicNeckSafeRange
): number {
  return round2(clamp(dx, range.minDx, range.maxDx));
}

export function resolveStudioRestingArmsForView(
  caps: RigCapabilities | undefined,
  view: CharacterView
): { armR: string; armL: string } {
  const armR = resolveArmPoseForIntent(caps, 'Right', 'rest', undefined, view);
  const armL = resolveArmPoseForIntent(caps, 'Left', 'rest', undefined, view);
  return { armR, armL };
}

/**
 * Returns the slots directly edited by group-level sliders (excluding:
 * - `legs` and `torsoShadow` in `bodyLegs` so legs and chest shadow stay independent,
 * - `neckShadow` in `neckCollar` so neck shadow stays independent,
 * - reaction overlays and `foreheadShadow` in `headFace` so reactions/shadows aren't distorted).
 */
export function getGroupEditableSlots(group: StudioGroupDescriptor): RigSlotId[] {
  if (group.id === 'bodyLegs') {
    return group.slots.filter((s) => s !== 'legs' && s !== 'torsoShadow');
  }
  if (group.id === 'neckCollar') {
    return group.slots.filter((s) => s !== 'neckShadow');
  }
  if (group.id === 'headFace') {
    return group.slots.filter((s) => !FACE_REACTION_SLOTS.has(s) && s !== 'foreheadShadow');
  }
  return group.slots;
}

export function computeGroupSummary(
  group: StudioGroupDescriptor,
  profile: RigPoseProfile,
  ang: HeadAngle,
  studioAxis: StudioAxis,
  extreme: KeyExtreme,
  capabilities?: RigCapabilities
): StudioGroupSummary {
  const editableSlots = getGroupEditableSlots(group);
  const list = editableSlots.length > 0 ? editableSlots : group.slots;
  const transforms = list.map((s) =>
    readSlotTransformFromProfile(profile, ang, studioAxis, extreme, s, capabilities)
  );
  const count = Math.max(1, transforms.length);
  const dispSum = transforms.reduce(
    (acc, t) => acc + (studioAxis === 'yaw' ? t.dx : t.dy),
    0
  );
  const scaleSum = transforms.reduce(
    (acc, t) => acc + (studioAxis === 'yaw' ? t.scaleX : t.scaleY) * 100,
    0
  );

  let parallaxPx = 0;
  if (group.hasParallax) {
    const avgAxis = (slots: RigSlotId[]) => {
      if (slots.length === 0) return 0;
      const sum = slots.reduce((acc, s) => {
        const t = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, s, capabilities);
        return acc + (studioAxis === 'yaw' ? t.dx : t.dy);
      }, 0);
      return sum / slots.length;
    };
    parallaxPx = round2(avgAxis(group.frontSlots) - avgAxis(group.backSlots));
  }

  let armDepthSpread = 0;
  let armForeshorten = 0;
  let armRightScaleXPct = 100;
  let armLeftScaleXPct = 100;
  let armAvgRotDeg = 0;
  if (group.id === 'arms') {
    const armR = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'armRight', capabilities);
    const armL = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'armLeft', capabilities);
    armDepthSpread = round2(armR.dx - armL.dx);
    armForeshorten = round3(armR.scaleX - armL.scaleX);
    armRightScaleXPct = Math.round(armR.scaleX * 100);
    armLeftScaleXPct = Math.round(armL.scaleX * 100);
    armAvgRotDeg = round2((armR.rotation + armL.rotation) * 0.5);
  }

  const activeCount = transforms.filter(
    (t) =>
      Math.abs(t.dx) > 0.2 ||
      Math.abs(t.dy) > 0.2 ||
      Math.abs(t.scaleX - 1) > 0.004 ||
      Math.abs(t.scaleY - 1) > 0.004 ||
      Math.abs(t.rotation) > 0.2
  ).length;
  const manualCount = transforms.filter((t) => Boolean(t.editedManually)).length;

  return {
    avgDisplacement: round2(dispSum / count),
    avgScalePct: Math.round((scaleSum / count) * 10) / 10,
    parallaxPx,
    armDepthSpread,
    armForeshorten,
    armRightScaleXPct,
    armLeftScaleXPct,
    armAvgRotDeg,
    activeCount,
    manualCount,
    editableSlots: list,
  };
}

function updateSlotMapInProfile(
  profile: RigPoseProfile,
  ang: HeadAngle,
  axis: PoseAxis,
  extreme: KeyExtreme,
  slot: RigSlotId,
  capabilities: RigCapabilities | undefined,
  transformUpdater: (cur: LayerKeyTransform) => LayerKeyTransform
): RigPoseProfile {
  const customDef = capabilities?.customSlots.find((c) => c.id === slot);
  const next: RigPoseProfile = { ...profile, updatedAt: new Date().toISOString() };

  if (customDef) {
    const fb: LayerKeyTransform = { ...NEUTRAL_TRANSFORM, pivot9: customDef.defaultPivot9 };
    if (axis === 'bodyPitch' || axis === 'body') {
      const curBk =
        axis === 'bodyPitch' ? getBodyPitchKeys(next, ang) : getBodyPoseKeys(next, ang);
      const curCustom = curBk.custom || { minus1: {}, zero: {}, plus1: {} };
      const curExt = curCustom[extreme] || {};
      const updatedBk = {
        ...curBk,
        custom: {
          ...curCustom,
          [extreme]: {
            ...curExt,
            [slot]: transformUpdater(curExt[slot] || fb),
          },
        },
      };
      if (axis === 'bodyPitch') {
        const bodyPitchByView = { ...(next.bodyPitchByView || {}), [ang]: updatedBk as NonNullable<RigPoseProfile['bodyPitch']> };
        return { ...next, bodyPitchByView, bodyPitch: ang === 'q3' ? (updatedBk as NonNullable<RigPoseProfile['bodyPitch']>) : next.bodyPitch };
      }
      const bodyPoseByView = { ...(next.bodyPoseByView || {}), [ang]: updatedBk as RigPoseProfile['bodyPose'] };
      return { ...next, bodyPoseByView, bodyPose: ang === 'q3' ? (updatedBk as RigPoseProfile['bodyPose']) : next.bodyPose };
    }
    const mapKey = getProfileMapKey(ang, axis);
    const curMap = next[mapKey] || {
      minus1: neutralHeadMap(),
      zero: neutralHeadMap(),
      plus1: neutralHeadMap(),
    };
    const curCustom = curMap.custom || {};
    const curExt = curCustom[extreme] || {};
    next[mapKey] = {
      ...curMap,
      custom: {
        ...curCustom,
        [extreme]: {
          ...curExt,
          [slot]: transformUpdater(curExt[slot] || fb),
        },
      },
    };
    return next;
  }

  if (axis === 'bodyPitch' || axis === 'body') {
    const bSlot = slot as BodySlotId;
    const curBk = axis === 'bodyPitch' ? getBodyPitchKeys(next, ang) : getBodyPoseKeys(next, ang);
    const curExt = curBk[extreme] || neutralBodyMap();
    const updatedBk = {
      ...curBk,
      [extreme]: {
        ...curExt,
        [bSlot]: transformUpdater(curExt[bSlot] || NEUTRAL_TRANSFORM),
      },
    };
    if (axis === 'bodyPitch') {
      const bodyPitchByView = { ...(next.bodyPitchByView || {}), [ang]: updatedBk as NonNullable<RigPoseProfile['bodyPitch']> };
      return { ...next, bodyPitchByView, bodyPitch: ang === 'q3' ? (updatedBk as NonNullable<RigPoseProfile['bodyPitch']>) : next.bodyPitch };
    }
    const bodyPoseByView = { ...(next.bodyPoseByView || {}), [ang]: updatedBk as RigPoseProfile['bodyPose'] };
    return { ...next, bodyPoseByView, bodyPose: ang === 'q3' ? (updatedBk as RigPoseProfile['bodyPose']) : next.bodyPose };
  }

  const hSlot = slot as HeadSlotId;
  const mapKey = getProfileMapKey(ang, axis);
  const curMap = next[mapKey] || {
    minus1: neutralHeadMap(),
    zero: neutralHeadMap(),
    plus1: neutralHeadMap(),
  };
  const curExt = curMap[extreme] || neutralHeadMap();
  next[mapKey] = {
    ...curMap,
    [extreme]: {
      ...curExt,
      [hSlot]: transformUpdater(curExt[hSlot] || NEUTRAL_TRANSFORM),
    },
  };
  return next;
}

export type StudioSubGroupId =
  | 'headBase'
  | 'hair'
  | 'sideHair'
  | 'ears'
  | 'face'
  | 'foreheadShadow'
  | 'neck'
  | 'collar'
  | 'neckShadow'
  | 'torso'
  | 'cloak'
  | 'legs'
  | 'separateLegs'
  | 'torsoShadow'
  | 'arms';

/**
 * Resolves front vs receding facial slots dynamically by view, axis, and turn side:
 * - Pitch (all views): nose/faceGroup vs BOTH eyes & brows (never isolating farEye alone).
 * - Frontal / Back-0 Yaw: receding eye/brow swaps with turn side (-1 = viewer left/farEye, +1 = viewer right/nearEye).
 * - 3/4 / Back-3/4 / Profile Yaw: farEye/farBrow are anatomically the receding pair.
 */
export function getFaceDepthPlaneSlots(
  ang: HeadAngle,
  studioAxis: StudioAxis,
  extreme: KeyExtreme
): { front: RigSlotId[]; back: RigSlotId[] } {
  if (studioAxis === 'pitch') {
    return {
      front: ['nose', 'faceGroup'],
      back: ['farEye', 'nearEye', 'farBrow', 'nearBrow'],
    };
  }
  if (ang === 'fr' || ang === 'back0') {
    const recedingRight = extreme === 'minus1';
    return {
      front: ['nose', 'faceGroup'],
      back: recedingRight ? ['farEye', 'farBrow'] : ['nearEye', 'nearBrow'],
    };
  }
  return {
    front: ['nose', 'faceGroup'],
    back: ['farEye', 'farBrow'],
  };
}

/**
 * Resolves front vs receding ear slots for Yaw parallax:
 * - Pitch: parallel vertical shift + rotation (no opposing front/back parallax).
 * - Frontal / Back-0 Yaw: camera-facing ear vs turning-away ear swaps with turn side.
 * - 3/4 / Back-3/4 / Profile Yaw: nearEar vs farEar.
 */
export function getEarDepthPlaneSlots(
  ang: HeadAngle,
  studioAxis: StudioAxis,
  extreme: KeyExtreme
): { front: RigSlotId[]; back: RigSlotId[] } {
  if (studioAxis === 'pitch') {
    return { front: [], back: [] };
  }
  if (ang === 'fr' || ang === 'back0') {
    const recedingRight = extreme === 'minus1';
    return {
      front: recedingRight ? ['nearEar'] : ['farEar'],
      back: recedingRight ? ['farEar'] : ['nearEar'],
    };
  }
  return {
    front: ['nearEar'],
    back: ['farEar'],
  };
}

/**
 * Excludes any slot whose ancestor in `parentMap` is already inside `slots`
 * (and propagates position/scale/rotation), preventing double-transforms when
 * editing unified groups like `face` (mole -> faceGroup) or `hair` (sideHair -> frontHair).
 */
export function filterOutNestedDescendants(
  slots: RigSlotId[],
  parentMap: Record<string, SlotParentRule>
): RigSlotId[] {
  const slotSet = new Set<string>(slots);
  return slots.filter((slot) => {
    const visited = new Set<string>([slot]);
    let cur: string = slot;
    let inheritsAny = false;
    while (true) {
      const rule = parentMap[cur];
      const pid = rule?.parentSlotId;
      if (!pid || pid === 'root' || visited.has(pid)) return true;
      if (
        rule.inheritance.inheritPosition ||
        rule.inheritance.inheritScale ||
        rule.inheritance.inheritRotation
      ) {
        inheritsAny = true;
      } else {
        return true;
      }
      if (slotSet.has(pid) && inheritsAny) return false;
      visited.add(pid);
      cur = pid;
    }
  });
}

export interface GroupAxisDeltaInput {
  targetSubGroup?: StudioSubGroupId;
  dispDelta?: number;
  scaleFactor?: number;
  /** Optional explicit scale axis (allows editing W% on Pitch for headBase, collar, and torso) */
  scaleAxis?: 'active' | 'x' | 'y';
  rotDelta?: number;
  parallaxDelta?: number;
  earForeshortenDelta?: number;
  sideHairForeshortenDelta?: number;
  legForeshortenDelta?: number;
  armDepthSpreadDelta?: number;
  armForeshortenDelta?: number;
  armFollowRotDelta?: number;
  /** When scaling headBase in Pitch, also propagate proportional scaleY + neck-anchored dy to head children (compat rigs) */
  propagateHeadChildren?: boolean;
  /** Optional bundle used to resolve source bounds & hierarchy mode when propagating headBase foreshortening */
  bundle?: RigAssetBundle;
  /** Optional live sourceBounds map from the latest render frame (exact active eye/brow/mouth bounds) */
  slotSourceBounds?: Partial<Record<RigSlotId, LayerBounds>>;
}

const HEAD_CHILD_SLOTS_FOR_FORESHORTEN: readonly HeadSlotId[] = [
  'backHair',
  'frontHair',
  'middleLock',
  'sideHairRight',
  'sideHairLeft',
  'farEar',
  'nearEar',
  'faceGroup',
  'nose',
  'farEye',
  'nearEye',
  'farBrow',
  'nearBrow',
  'mole',
  'faceHair',
  'blush',
  'foreheadShadow',
  'sweatDrop',
  'angerVein',
];

export const CERVICAL_PITCH_LIMITS = {
  dxMin: -60,
  dxMax: 60,
  dyMin: -60,
  dyMax: 60,
  scaleYMin: 0.7,
  scaleYMax: 1.2,
} as const;

function nodeToBounds(
  node?: {
    x?: number;
    y?: number;
    w?: number;
    h?: number;
    width?: number;
    height?: number;
    bounds?: { x: number; y: number; w: number; h: number };
  }
): LayerBounds | undefined {
  if (!node) return undefined;
  if (node.bounds && node.bounds.w > 0 && node.bounds.h > 0) {
    return { x: node.bounds.x, y: node.bounds.y, w: node.bounds.w, h: node.bounds.h };
  }
  const w = node.w ?? node.width ?? 0;
  const h = node.h ?? node.height ?? 0;
  if (w <= 0 || h <= 0) return undefined;
  return { x: node.x ?? 0, y: node.y ?? 0, w, h };
}

function findFirstMatchingNodeBounds(
  bundle: RigAssetBundle,
  predicate: (path: string) => boolean
): LayerBounds | undefined {
  for (const key of Object.keys(bundle.nodes)) {
    if (key.endsWith('__Shadow') || key.endsWith('__Line')) continue;
    if (predicate(key)) {
      const b = nodeToBounds(bundle.nodes[key]);
      if (b) return b;
    }
  }
  return undefined;
}

/**
 * Collects source bounding boxes for `headBase` and all head child layers in `ang`,
 * preferring live rendered `sourceBounds` and falling back to `bundle.nodes` so
 * inactive reaction layers or headless tests also stay accurately anchored.
 */
export function collectHeadSlotSourceBounds(
  bundle: RigAssetBundle | undefined,
  ang: HeadAngle,
  renderedBounds?: Partial<Record<RigSlotId, LayerBounds>>
): Partial<Record<RigSlotId, LayerBounds>> {
  const out: Partial<Record<RigSlotId, LayerBounds>> = { ...(renderedBounds || {}) };
  if (!bundle) return out;
  const pfx = headAngleToInternalPrefix(ang);
  const put = (slot: RigSlotId, b?: LayerBounds) => {
    if (!out[slot] && b) out[slot] = b;
  };

  put('headBase', nodeToBounds(bundle.nodes[`${pfx}/Head-Base`]));
  put('backHair', nodeToBounds(bundle.nodes[`${pfx}/Back-Hair`]));
  put('frontHair', nodeToBounds(bundle.nodes[`${pfx}/Front-Hair`]));
  put('middleLock', nodeToBounds(bundle.nodes[`${pfx}/Middle-Lock`]));
  put('farEar', nodeToBounds(bundle.nodes[`${pfx}/Right-Ear`]));
  put('nearEar', nodeToBounds(bundle.nodes[`${pfx}/Left-Ear`]));
  put('nose', nodeToBounds(bundle.nodes[`${pfx}/Face/Nose`]));
  put('mole', nodeToBounds(bundle.nodes[`${pfx}/Mole`]));
  put('faceHair', nodeToBounds(bundle.nodes[`${pfx}/Face/Resting-Mouth/Face-Hair`]));
  put('sideHairRight', nodeToBounds(bundle.nodes['Secondary/Side-Hair-Right']));
  put('sideHairLeft', nodeToBounds(bundle.nodes['Secondary/Side-Hair-Left']));
  put('blush', nodeToBounds(bundle.nodes['Reactions/Blush']));
  put('foreheadShadow', nodeToBounds(bundle.nodes['Reactions/Forehead-Shadow']));
  put('sweatDrop', nodeToBounds(bundle.nodes['Reactions/Sweat-Drop']));
  put('angerVein', nodeToBounds(bundle.nodes['Reactions/Anger-Vein']));

  if (!out.farEye) {
    put(
      'farEye',
      findFirstMatchingNodeBounds(bundle, (p) => p.startsWith(`${pfx}/Face/Eyes/`) && p.endsWith('/Right'))
    );
  }
  if (!out.nearEye) {
    put(
      'nearEye',
      nodeToBounds(bundle.nodes['Prof/Face/Eye']) ||
        findFirstMatchingNodeBounds(bundle, (p) => p.startsWith(`${pfx}/Face/Eyes/`) && p.endsWith('/Left'))
    );
  }
  if (!out.farBrow) {
    put(
      'farBrow',
      findFirstMatchingNodeBounds(bundle, (p) => p.startsWith(`${pfx}/Face/Eyebrows/`) && p.endsWith('/Right'))
    );
  }
  if (!out.nearBrow) {
    put(
      'nearBrow',
      nodeToBounds(bundle.nodes['Prof/Face/Eyebrow']) ||
        findFirstMatchingNodeBounds(bundle, (p) => p.startsWith(`${pfx}/Face/Eyebrows/`) && p.endsWith('/Left'))
    );
  }
  if (!out.faceGroup) {
    const mouthB =
      nodeToBounds(bundle.nodes[`${pfx}/Face/Resting-Mouth/Neutral`]) ||
      findFirstMatchingNodeBounds(
        bundle,
        (p) =>
          p.startsWith(`${pfx}/Face/Resting-Mouth/`) && !p.endsWith('/Face-Hair')
      );
    if (mouthB) {
      out.faceGroup = mouthB;
    }
  }
  for (const cs of bundle.capabilities.customSlots) {
    if (cs.axisGroup === 'head' && (cs.views === 'all' || cs.views.includes(ang))) {
      const parts = cs.sourcePaths
        .map((sp) => nodeToBounds(bundle.nodes[sp]))
        .filter((b): b is LayerBounds => Boolean(b));
      if (parts.length > 0) {
        const minX = Math.min(...parts.map((b) => b.x));
        const minY = Math.min(...parts.map((b) => b.y));
        const maxX = Math.max(...parts.map((b) => b.x + b.w));
        const maxY = Math.max(...parts.map((b) => b.y + b.h));
        put(cs.id, { x: minX, y: minY, w: maxX - minX, h: maxY - minY });
      }
    }
  }
  return out;
}

/**
 * Applies proportional group edits along ONLY `studioAxis` (leaving perpendicular axis
 * values intact and preserving each slot's individual `pivot9`).
 * When scaling `headBase` in Pitch on compat rigs, optionally propagates proportional
 * `scaleY` and neck-anchored `dy` deltas directly into real head child keyframes so
 * the whole head foreshortens cohesively while individual child overrides stay intact.
 */
export function applyGroupDeltaToProfile(
  profile: RigPoseProfile,
  group: StudioGroupDescriptor,
  ang: HeadAngle,
  studioAxis: StudioAxis,
  extreme: KeyExtreme,
  input: GroupAxisDeltaInput,
  capabilities?: RigCapabilities
): RigPoseProfile {
  let next = profile;
  const resolveTargetSlots = (): RigSlotId[] => {
    if (!input.targetSubGroup) return getGroupEditableSlots(group);
    switch (input.targetSubGroup) {
      case 'headBase':
        return ['headBase'];
      case 'hair':
        return ['frontHair', 'middleLock', 'sideHairRight', 'sideHairLeft', 'backHair'].filter((s) =>
          group.slots.includes(s as RigSlotId)
        ) as RigSlotId[];
      case 'sideHair':
        return ['sideHairRight', 'sideHairLeft'].filter((s) =>
          group.slots.includes(s as RigSlotId)
        ) as RigSlotId[];
      case 'ears':
        return ['farEar', 'nearEar'].filter((s) =>
          group.slots.includes(s as RigSlotId)
        ) as RigSlotId[];
      case 'face':
        return [
          'faceGroup',
          'farEye',
          'nearEye',
          'farBrow',
          'nearBrow',
          'nose',
          'mole',
          'faceHair',
        ].filter((s) => group.slots.includes(s as RigSlotId)) as RigSlotId[];
      case 'foreheadShadow':
        return ['foreheadShadow'];
      case 'neck':
        return ['neck'];
      case 'collar':
        return ['neckBody', 'shirtBack'].filter((s) => group.slots.includes(s as RigSlotId)) as RigSlotId[];
      case 'neckShadow':
        return ['neckShadow'];
      case 'torso':
        return ['torso'];
      case 'cloak':
        return ['cloak'];
      case 'legs':
        return ['legs'];
      case 'separateLegs':
        return ['legRight', 'legLeft'].filter((s) =>
          group.slots.includes(s as RigSlotId)
        ) as RigSlotId[];
      case 'torsoShadow':
        return ['torsoShadow'];
      case 'arms':
        return ['armRight', 'armLeft'];
    }
  };
  const rawEditable = resolveTargetSlots();
  const parentMap = resolveEffectiveParentMap(
    input.bundle?.rigDefinition,
    ang,
    capabilities?.customSlots || []
  );
  const editableBase = filterOutNestedDescendants(rawEditable, parentMap);
  const editableBaseSet = new Set<RigSlotId>(editableBase);
  const facePlanes = getFaceDepthPlaneSlots(ang, studioAxis, extreme);

  const getSubGroupParallaxSets = () => {
    if (input.targetSubGroup === 'hair') {
      return {
        frontSet: new Set<RigSlotId>(['middleLock', 'frontHair', 'sideHairRight', 'sideHairLeft']),
        backSet: new Set<RigSlotId>(['backHair']),
      };
    }
    if (input.targetSubGroup === 'sideHair') {
      const recedingRight = (ang === 'fr' || ang === 'back0') ? extreme === 'minus1' : true;
      return {
        frontSet: new Set<RigSlotId>([recedingRight ? 'sideHairLeft' : 'sideHairRight']),
        backSet: new Set<RigSlotId>([recedingRight ? 'sideHairRight' : 'sideHairLeft']),
      };
    }
    if (input.targetSubGroup === 'ears') {
      const earPlanes = getEarDepthPlaneSlots(ang, studioAxis, extreme);
      return {
        frontSet: new Set<RigSlotId>(earPlanes.front),
        backSet: new Set<RigSlotId>(earPlanes.back),
      };
    }
    if (input.targetSubGroup === 'separateLegs') {
      const recedingRight = (ang === 'fr' || ang === 'back0') ? extreme === 'minus1' : true;
      return {
        frontSet: new Set<RigSlotId>([recedingRight ? 'legLeft' : 'legRight']),
        backSet: new Set<RigSlotId>([recedingRight ? 'legRight' : 'legLeft']),
      };
    }
    if (input.targetSubGroup === 'face') {
      return {
        frontSet: new Set<RigSlotId>(facePlanes.front),
        backSet: new Set<RigSlotId>(facePlanes.back),
      };
    }
    if (input.targetSubGroup === 'collar' || group.id === 'neckCollar' || (group.id as string) === 'neck') {
      return {
        frontSet: new Set<RigSlotId>(['neckBody']),
        backSet: new Set<RigSlotId>(['shirtBack']),
      };
    }
    if (
      input.targetSubGroup === 'torso' ||
      input.targetSubGroup === 'cloak' ||
      group.id === 'bodyLegs' ||
      (group.id as string) === 'body'
    ) {
      return {
        frontSet: new Set<RigSlotId>(['torso']),
        backSet: new Set<RigSlotId>(['cloak']),
      };
    }
    return {
      frontSet: new Set<RigSlotId>(group.frontSlots),
      backSet: new Set<RigSlotId>(group.backSlots),
    };
  };
  const rawParallaxSets = getSubGroupParallaxSets();
  // Keep same-side nested descendants excluded (e.g. sideHair under frontHair, mole under faceGroup),
  // while preserving explicit opposing front-vs-back counter-motion pairs (e.g. torso vs cloak).
  const frontSet = new Set<RigSlotId>(
    [...rawParallaxSets.frontSet].filter((s) => editableBaseSet.has(s))
  );
  const opposingBackParallaxOnly = new Set<RigSlotId>();
  const backSet = new Set<RigSlotId>();
  for (const s of rawParallaxSets.backSet) {
    if (editableBaseSet.has(s)) {
      backSet.add(s);
    } else if (rawEditable.includes(s)) {
      const parentId = parentMap[s]?.parentSlotId;
      if (parentId && frontSet.has(parentId as RigSlotId)) {
        backSet.add(s);
        opposingBackParallaxOnly.add(s);
      }
    }
  }
  const editable: RigSlotId[] =
    input.parallaxDelta !== undefined && input.parallaxDelta !== 0 && opposingBackParallaxOnly.size > 0
      ? [...editableBase, ...opposingBackParallaxOnly]
      : editableBase;

  const isHeadGroupOrBase =
    group.id === 'headFace' || (group.id as string) === 'headBase';
  const prevHeadBaseScale =
    isHeadGroupOrBase && (!input.targetSubGroup || input.targetSubGroup === 'headBase')
      ? readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'headBase', capabilities)
      : null;
  let nextHeadBaseScaleX = prevHeadBaseScale?.scaleX ?? 1;
  let nextHeadBaseScaleY = prevHeadBaseScale?.scaleY ?? 1;

  // Anchor-aware uniform compression for `hair` (facial block lives on orthogonal `faceCluster`)
  const isHairUniformScale =
    input.targetSubGroup === 'hair' &&
    input.scaleFactor !== undefined &&
    Math.abs(input.scaleFactor - 1) > 1e-5;
  const boundsForUniform =
    isHairUniformScale ||
    (isHeadGroupOrBase &&
      input.scaleFactor !== undefined &&
      Math.abs(input.scaleFactor - 1) > 1e-5)
      ? collectHeadSlotSourceBounds(input.bundle, ang, input.slotSourceBounds)
      : undefined;

  let uniformAnchorX: number | null = null;
  let uniformAnchorY: number | null = null;
  if (isHairUniformScale && boundsForUniform?.headBase) {
    uniformAnchorX = boundsForUniform.headBase.x + boundsForUniform.headBase.w * 0.5;
    uniformAnchorY = boundsForUniform.headBase.y + boundsForUniform.headBase.h * 0.5;
  }

  const isFaceSubGroup = input.targetSubGroup === 'face';
  const useFaceClusterChannel =
    isFaceSubGroup && (studioAxis === 'yaw' || studioAxis === 'pitch') && extreme !== 'zero';
  if (
    useFaceClusterChannel &&
    ((input.dispDelta !== undefined && input.dispDelta !== 0) ||
      (input.scaleFactor !== undefined && Math.abs(input.scaleFactor - 1) > 1e-5))
  ) {
    const mapKey = getProfileMapKey(ang, studioAxis);
    const curMap = next[mapKey] || {
      minus1: neutralHeadMap(),
      zero: neutralHeadMap(),
      plus1: neutralHeadMap(),
    };
    const curCluster = getFaceClusterDeformer(curMap, extreme);
    const nextCluster: FaceClusterDeformer = { ...curCluster };
    if (input.dispDelta !== undefined && input.dispDelta !== 0) {
      if (studioAxis === 'yaw') {
        nextCluster.dx = round2(clamp(curCluster.dx + input.dispDelta, -90, 90));
      } else {
        nextCluster.dy = round2(clamp(curCluster.dy + input.dispDelta, -90, 90));
      }
    }
    if (input.scaleFactor !== undefined && Math.abs(input.scaleFactor - 1) > 1e-5) {
      const resolvedScaleAxis: 'x' | 'y' =
        input.scaleAxis === 'x' || input.scaleAxis === 'y'
          ? input.scaleAxis
          : studioAxis === 'yaw'
            ? 'x'
            : 'y';
      if (resolvedScaleAxis === 'x') {
        nextCluster.scaleX = round3(clamp(curCluster.scaleX * input.scaleFactor, 0.55, 1.45));
      } else {
        nextCluster.scaleY = round3(clamp(curCluster.scaleY * input.scaleFactor, 0.65, 1.35));
      }
    }
    next = {
      ...next,
      updatedAt: new Date().toISOString(),
      [mapKey]: {
        ...curMap,
        faceCluster: {
          ...(curMap.faceCluster || {}),
          [extreme]: nextCluster,
        },
      },
    };
  }

  for (const slot of editable) {
    const axis = getStorageAxisForSlot(slot, studioAxis, capabilities);
    const slotBound = boundsForUniform?.[slot];
    const isParallaxOnlySlot = opposingBackParallaxOnly.has(slot);
    // When using the Live2D faceCluster parent deformer, Posición & Escorzo stay strictly
    // on faceCluster and NEVER mutate child slot dx/dy/scale.
    const skipSlotDisp = isParallaxOnlySlot || useFaceClusterChannel;
    const skipSlotScale = isParallaxOnlySlot || useFaceClusterChannel;
    if (
      skipSlotDisp &&
      skipSlotScale &&
      (!input.parallaxDelta || input.parallaxDelta === 0) &&
      (!input.rotDelta || input.rotDelta === 0) &&
      (!input.earForeshortenDelta || input.earForeshortenDelta === 0) &&
      (!input.sideHairForeshortenDelta || input.sideHairForeshortenDelta === 0) &&
      (!input.legForeshortenDelta || input.legForeshortenDelta === 0)
    ) {
      continue;
    }
    next = updateSlotMapInProfile(next, ang, axis, extreme, slot, capabilities, (cur) => {
      const updated: LayerKeyTransform = { ...cur, editedManually: true };

      if (!skipSlotDisp && input.dispDelta !== undefined && input.dispDelta !== 0) {
        if (studioAxis === 'yaw') {
          let nextDx = cur.dx + input.dispDelta;
          if (slot === 'neck' && input.bundle) {
            const neckRange = computeDynamicNeckSafeRange(input.bundle, ang);
            nextDx = clampNeckHorizontalToSafeRange(nextDx, neckRange);
          } else {
            nextDx = clamp(nextDx, -90, 90);
          }
          updated.dx = round2(nextDx);
        } else {
          updated.dy = round2(clamp(cur.dy + input.dispDelta, -90, 90));
        }
      }

      if (!skipSlotScale && input.scaleFactor !== undefined && Math.abs(input.scaleFactor - 1) > 1e-5) {
        const slotScaleFactor = input.scaleFactor;
        const resolvedScaleAxis: 'x' | 'y' =
          input.scaleAxis === 'x' || input.scaleAxis === 'y'
            ? input.scaleAxis
            : studioAxis === 'yaw'
              ? 'x'
              : 'y';

        if (resolvedScaleAxis === 'x') {
          const prevSX = cur.scaleX || 1;
          updated.scaleX = round3(clamp(prevSX * slotScaleFactor, 0.55, 1.45));
          if (slot === 'headBase') {
            if (!cur.pivot9) {
              updated.pivot9 =
                studioAxis === 'pitch'
                  ? 'bottom-center'
                  : extreme === 'plus1'
                    ? 'middle-left'
                    : extreme === 'minus1'
                      ? 'middle-right'
                      : 'bottom-center';
            }
            nextHeadBaseScaleX = updated.scaleX;
          } else if (isHairUniformScale && slotBound && uniformAnchorX !== null && prevSX > 1e-4) {
            const actualPosF = updated.scaleX / prevSX;
            const pivX = getPivotPointPx(slotBound, updated.pivot9).x;
            const curPosX = pivX + (updated.dx ?? cur.dx);
            const nextPosX = uniformAnchorX + (curPosX - uniformAnchorX) * actualPosF;
            updated.dx = round2(clamp((updated.dx ?? cur.dx) + (nextPosX - curPosX), -120, 120));
          }
        } else {
          const prevSY = cur.scaleY || 1;
          updated.scaleY = round3(clamp(prevSY * slotScaleFactor, 0.65, 1.35));
          if (slot === 'headBase') {
            // Anchor Pitch foreshortening at the skull-neck joint (bottom-center) when unset
            if (!cur.pivot9) {
              updated.pivot9 = 'bottom-center';
            }
            nextHeadBaseScaleY = updated.scaleY;
          } else if (
            (slot === 'frontHair' || slot === 'middleLock' || slot === 'backHair') &&
            !cur.pivot9
          ) {
            updated.pivot9 = 'top-center';
          } else if (isHairUniformScale && slotBound && uniformAnchorY !== null && prevSY > 1e-4) {
            const actualPosF = updated.scaleY / prevSY;
            const pivY = getPivotPointPx(slotBound, updated.pivot9).y;
            const curPosY = pivY + (updated.dy ?? cur.dy);
            const nextPosY = uniformAnchorY + (curPosY - uniformAnchorY) * actualPosF;
            updated.dy = round2(clamp((updated.dy ?? cur.dy) + (nextPosY - curPosY), -120, 120));
          }
        }
      }

      if (input.parallaxDelta !== undefined && input.parallaxDelta !== 0 && (group.hasParallax || Boolean(input.targetSubGroup))) {
        let half = 0;
        if (input.targetSubGroup === 'face') {
          // Differentiated depth tiers in BOTH Yaw & Pitch:
          // nose front (+0.5), mouth mid-front (+0.25), receding eye/brow back (-0.5)
          half =
            slot === 'nose'
              ? input.parallaxDelta * 0.5
              : slot === 'faceGroup'
                ? input.parallaxDelta * 0.25
                : backSet.has(slot)
                  ? -input.parallaxDelta * 0.5
                  : 0;
        } else if (input.targetSubGroup === 'hair') {
          // Differentiated 3-plane hair parallax: middleLock leads (+0.65) over frontHair (+0.45) vs backHair (-0.5)
          half =
            slot === 'middleLock'
              ? input.parallaxDelta * 0.65
              : slot === 'frontHair'
                ? input.parallaxDelta * 0.45
                : backSet.has(slot)
                  ? -input.parallaxDelta * 0.5
                  : 0;
        } else if (
          input.targetSubGroup === 'ears' &&
          studioAxis === 'yaw' &&
          (ang === 'fr' || ang === 'back0')
        ) {
          // Rectangular ears in symmetric Yaw: both ears translate opposite the face turn so the
          // turning-away ear tucks clearly behind the cheek while the camera-facing ear opens outward.
          const turnDir = extreme === 'minus1' ? 1 : -1;
          half = frontSet.has(slot) || backSet.has(slot) ? input.parallaxDelta * 0.5 * turnDir : 0;
        } else {
          half = frontSet.has(slot)
            ? input.parallaxDelta * 0.5
            : backSet.has(slot)
              ? -input.parallaxDelta * 0.5
              : 0;
        }
        if (half !== 0) {
          if (studioAxis === 'yaw') {
            updated.dx = round2(clamp((updated.dx ?? cur.dx) + half, -90, 90));
          } else {
            updated.dy = round2(clamp((updated.dy ?? cur.dy) + half, -90, 90));
          }
        }
      }

      if (!isParallaxOnlySlot && input.rotDelta !== undefined && input.rotDelta !== 0) {
        const isSymView = ang === 'fr' || ang === 'back0';
        let mirrorSign = 1;
        if (input.targetSubGroup === 'ears') {
          // Ensure ears rotate from their skull attachment edge when not manually pinned elsewhere
          if (!cur.pivot9 || cur.pivot9 === 'middle-center') {
            updated.pivot9 = slot === 'farEar' ? 'middle-right' : 'middle-left';
          }
          if (isSymView && slot === 'farEar') mirrorSign = -1;
        } else if (input.targetSubGroup === 'sideHair') {
          if (!cur.pivot9 || cur.pivot9 === 'middle-center') {
            updated.pivot9 = 'top-center';
          }
          if (isSymView && slot === 'sideHairRight') mirrorSign = -1;
        } else if (input.targetSubGroup === 'separateLegs') {
          if (!cur.pivot9 || cur.pivot9 === 'middle-center') {
            updated.pivot9 = slot === 'legRight' ? 'top-right' : 'top-left';
          }
          if (isSymView && slot === 'legRight') mirrorSign = -1;
        }
        updated.rotation = round2(
          clamp((updated.rotation ?? cur.rotation) + input.rotDelta * mirrorSign, -25, 25)
        );
      }

      // Symmetric relative horizontal foreshortening (W%) for paired anatomy: ears, sideHair, separateLegs
      if (studioAxis === 'yaw') {
        if (input.targetSubGroup === 'ears' && input.earForeshortenDelta !== undefined && input.earForeshortenDelta !== 0) {
          const sign = slot === 'farEar' ? 0.5 : slot === 'nearEar' ? -0.5 : 0;
          if (sign !== 0) {
            if (!cur.pivot9 || cur.pivot9 === 'middle-center') {
              updated.pivot9 = slot === 'farEar' ? 'middle-right' : 'middle-left';
            }
            updated.scaleX = round3(
              clamp((updated.scaleX ?? cur.scaleX) + input.earForeshortenDelta * sign, 0.65, 1.35)
            );
          }
        }
        if (input.targetSubGroup === 'sideHair' && input.sideHairForeshortenDelta !== undefined && input.sideHairForeshortenDelta !== 0) {
          const sign = slot === 'sideHairRight' ? 0.5 : slot === 'sideHairLeft' ? -0.5 : 0;
          if (sign !== 0) {
            if (!cur.pivot9 || cur.pivot9 === 'middle-center') {
              updated.pivot9 = slot === 'sideHairRight' ? 'middle-right' : 'middle-left';
            }
            updated.scaleX = round3(
              clamp((updated.scaleX ?? cur.scaleX) + input.sideHairForeshortenDelta * sign, 0.65, 1.35)
            );
          }
        }
        if (input.targetSubGroup === 'separateLegs' && input.legForeshortenDelta !== undefined && input.legForeshortenDelta !== 0) {
          const sign = slot === 'legRight' ? 0.5 : slot === 'legLeft' ? -0.5 : 0;
          if (sign !== 0) {
            if (!cur.pivot9 || cur.pivot9 === 'middle-center') {
              updated.pivot9 = slot === 'legRight' ? 'top-right' : 'top-left';
            }
            updated.scaleX = round3(
              clamp((updated.scaleX ?? cur.scaleX) + input.legForeshortenDelta * sign, 0.65, 1.35)
            );
          }
        }
      }

      if (group.id === 'arms' || input.targetSubGroup === 'arms') {
        if (input.armDepthSpreadDelta !== undefined && input.armDepthSpreadDelta !== 0 && studioAxis === 'yaw') {
          const sign = slot === 'armRight' ? 0.5 : slot === 'armLeft' ? -0.5 : 0;
          if (sign !== 0) {
            updated.dx = round2(clamp((updated.dx ?? cur.dx) + input.armDepthSpreadDelta * sign, -90, 90));
          }
        }
        if (input.armForeshortenDelta !== undefined && input.armForeshortenDelta !== 0 && studioAxis === 'yaw') {
          const sign = slot === 'armRight' ? 0.5 : slot === 'armLeft' ? -0.5 : 0;
          if (sign !== 0) {
            updated.scaleX = round3(
              clamp((updated.scaleX ?? cur.scaleX) + input.armForeshortenDelta * sign, 0.65, 1.35)
            );
          }
        }
        if (input.armFollowRotDelta !== undefined && input.armFollowRotDelta !== 0 && studioAxis === 'pitch') {
          const mirrorSign =
            (ang === 'fr' || ang === 'back0') && slot === 'armRight' ? -1 : 1;
          updated.rotation = round2(
            clamp(cur.rotation + input.armFollowRotDelta * mirrorSign, -25, 25)
          );
        }
      }

      return updated;
    });
  }

  // Always propagate real headBase foreshortening to head children in BOTH Yaw & Pitch on compat rigs
  // (additive_from_bind rigs already inherit headBase scale live in renderer.ts).
  const isFullAdditiveMode =
    input.bundle?.rigDefinition?.hierarchyCompensation !== 'socket_deltas_only';
  const shouldPropagateHead =
    isHeadGroupOrBase &&
    (!input.targetSubGroup || input.targetSubGroup === 'headBase') &&
    input.scaleFactor !== undefined &&
    Math.abs(input.scaleFactor - 1) > 1e-5 &&
    !isFullAdditiveMode;

  if (shouldPropagateHead && prevHeadBaseScale) {
    const prevBase = studioAxis === 'yaw' ? prevHeadBaseScale.scaleX : prevHeadBaseScale.scaleY;
    const nextBase = studioAxis === 'yaw' ? nextHeadBaseScaleX : nextHeadBaseScaleY;
    if (prevBase > 1e-4) {
      const actualFactor = nextBase / prevBase;
      if (Math.abs(actualFactor - 1) > 1e-5) {
        const boundsMap = boundsForUniform || collectHeadSlotSourceBounds(input.bundle, ang, input.slotSourceBounds);
        const headBounds = boundsMap.headBase;
        const neckPivotY = headBounds ? headBounds.y + headBounds.h : null;
        const skullCenterX = headBounds ? headBounds.x + headBounds.w * 0.5 : null;
        const customHeadSlots = (capabilities?.customSlots || [])
          .filter((cs) => cs.axisGroup === 'head' && (cs.views === 'all' || cs.views.includes(ang)))
          .map((cs) => cs.id as RigSlotId);
        const childSlots: RigSlotId[] = [
          ...HEAD_CHILD_SLOTS_FOR_FORESHORTEN,
          ...customHeadSlots,
        ];
        const targetAxis: PoseAxis = studioAxis === 'yaw' ? 'yaw' : 'pitch';

        for (const childSlot of childSlots) {
          const childBounds = boundsMap[childSlot];
          if (!childBounds && input.bundle) continue;
          next = updateSlotMapInProfile(next, ang, targetAxis, extreme, childSlot, capabilities, (cur) => {
            if (studioAxis === 'yaw') {
              const nextScaleX = round3(clamp(cur.scaleX * actualFactor, 0.55, 1.45));
              let nextDx = cur.dx;
              if (childBounds && skullCenterX !== null) {
                const childPivotX = getPivotPointPx(childBounds, cur.pivot9).x + cur.dx;
                const contractedPivotX = skullCenterX + (childPivotX - skullCenterX) * actualFactor;
                nextDx = round2(clamp(cur.dx + (contractedPivotX - childPivotX), -120, 120));
              }
              return {
                ...cur,
                scaleX: nextScaleX,
                dx: nextDx,
                editedManually: true,
              };
            }
            const nextScaleY = round3(clamp(cur.scaleY * actualFactor, 0.55, 1.45));
            let nextDy = cur.dy;
            if (childBounds && neckPivotY !== null) {
              const childPivotY = getPivotPointPx(childBounds, cur.pivot9).y + cur.dy;
              const contractedPivotY = neckPivotY + (childPivotY - neckPivotY) * actualFactor;
              nextDy = round2(clamp(cur.dy + (contractedPivotY - childPivotY), -120, 120));
            }
            return {
              ...cur,
              scaleY: nextScaleY,
              dy: nextDy,
              editedManually: true,
            };
          });
        }
      }
    }
  }

  return next;
}

export function updateBodyYawNeckAdjustInProfile(
  profile: RigPoseProfile,
  ang: HeadAngle,
  extreme: 'minus1' | 'plus1',
  patch: Partial<CervicalBodyYawAdjust>
): RigPoseProfile {
  const curBk = getBodyPoseKeys(profile, ang);
  const curExt = curBk.bodyNeckAdjust?.[extreme] || {};
  const updatedBk = {
    ...curBk,
    bodyNeckAdjust: {
      ...(curBk.bodyNeckAdjust || {}),
      [extreme]: {
        ...curExt,
        ...patch,
      },
    },
  };
  const bodyPoseByView = { ...(profile.bodyPoseByView || {}), [ang]: updatedBk };
  return {
    ...profile,
    updatedAt: new Date().toISOString(),
    bodyPoseByView,
    bodyPose: ang === 'q3' ? updatedBk : profile.bodyPose,
  };
}

export function updateBodyPitchForearmOverlapInProfile(
  profile: RigPoseProfile,
  ang: HeadAngle,
  extreme: 'minus1' | 'plus1',
  side: 'right' | 'left' | 'both',
  overlapPx: number
): RigPoseProfile {
  const clamped = round2(clamp(overlapPx, -45, 45));
  const curBk = getBodyPitchKeys(profile, ang);
  const curExt = curBk.forearmPitchOverlap?.[extreme] || {};
  const nextExt =
    side === 'both'
      ? { right: clamped, left: clamped }
      : { ...curExt, [side]: clamped };
  const updatedBk = {
    ...curBk,
    forearmPitchOverlap: {
      ...(curBk.forearmPitchOverlap || {}),
      [extreme]: nextExt,
    },
  };
  const bodyPitchByView = { ...(profile.bodyPitchByView || {}), [ang]: updatedBk };
  return {
    ...profile,
    updatedAt: new Date().toISOString(),
    bodyPitchByView,
    bodyPitch: ang === 'q3' ? updatedBk : profile.bodyPitch,
  };
}

export function updateBodyPitchCervicalAdjustInProfile(
  profile: RigPoseProfile,
  ang: HeadAngle,
  extreme: 'minus1' | 'plus1',
  patch: Partial<CervicalBodyPitchAdjust>
): RigPoseProfile {
  const curBk = getBodyPitchKeys(profile, ang);
  const curExt = curBk.cervicalAdjust?.[extreme] || {};
  const clampedPatch: Partial<CervicalBodyPitchAdjust> = { ...patch };
  if (clampedPatch.dx !== undefined && Number.isFinite(clampedPatch.dx)) {
    clampedPatch.dx = round2(
      clamp(clampedPatch.dx, CERVICAL_PITCH_LIMITS.dxMin, CERVICAL_PITCH_LIMITS.dxMax)
    );
  }
  if (clampedPatch.dy !== undefined && Number.isFinite(clampedPatch.dy)) {
    clampedPatch.dy = round2(
      clamp(clampedPatch.dy, CERVICAL_PITCH_LIMITS.dyMin, CERVICAL_PITCH_LIMITS.dyMax)
    );
  }
  if (clampedPatch.scaleY !== undefined && Number.isFinite(clampedPatch.scaleY)) {
    clampedPatch.scaleY = round3(
      clamp(clampedPatch.scaleY, CERVICAL_PITCH_LIMITS.scaleYMin, CERVICAL_PITCH_LIMITS.scaleYMax)
    );
  }
  const updatedBk = {
    ...curBk,
    cervicalAdjust: {
      ...(curBk.cervicalAdjust || {}),
      [extreme]: {
        ...curExt,
        ...clampedPatch,
      },
    },
  };
  const bodyPitchByView = { ...(profile.bodyPitchByView || {}), [ang]: updatedBk };
  return {
    ...profile,
    updatedAt: new Date().toISOString(),
    bodyPitchByView,
    bodyPitch: ang === 'q3' ? updatedBk : profile.bodyPitch,
  };
}

export function mirrorStudioGroupInProfile(
  profile: RigPoseProfile,
  group: StudioGroupDescriptor,
  ang: HeadAngle,
  studioAxis: StudioAxis,
  fromExtreme: KeyExtreme,
  capabilities?: RigCapabilities
): RigPoseProfile {
  if (fromExtreme === 'zero') return profile;
  const toExtreme: KeyExtreme = fromExtreme === 'plus1' ? 'minus1' : 'plus1';
  let next: RigPoseProfile = { ...profile, updatedAt: new Date().toISOString() };

  const customMap = new Map((capabilities?.customSlots || []).map((c) => [c.id, c]));
  // Only Frontal and Back-0 swap Left/Right anatomical partners on horizontal mirroring.
  // Asymmetric views (3/4, Back-3/4, Profile) preserve each slot's near/far identity and flip signs only.
  const swapHorizontalPartners = ang === 'fr' || ang === 'back0';

  if (group.headSlots.length > 0) {
    const headAxis: 'yaw' | 'pitch' = studioAxis === 'pitch' ? 'pitch' : 'yaw';
    const mapKey = getProfileMapKey(ang, headAxis);
    const curMap = next[mapKey] || {
      minus1: neutralHeadMap(),
      zero: neutralHeadMap(),
      plus1: neutralHeadMap(),
    };
    const stdSlots = group.headSlots.filter((s) => !customMap.has(s));
    const custSlots = group.headSlots.filter((s) => customMap.has(s));
    const curCustom = curMap.custom || {};
    const srcCluster = curMap.faceCluster?.[fromExtreme];
    const shouldMirrorCluster =
      srcCluster !== undefined &&
      (group.id === 'headFace' || (group.id as string) === 'face');
    next[mapKey] = {
      ...curMap,
      [toExtreme]:
        stdSlots.length > 0
          ? (mirrorKeymapToOpposite(
              curMap[fromExtreme],
              curMap[toExtreme],
              stdSlots,
              headAxis,
              undefined,
              swapHorizontalPartners
            ) as typeof curMap.plus1)
          : curMap[toExtreme],
      ...(custSlots.length > 0
        ? {
            custom: {
              ...curCustom,
              [toExtreme]: mirrorKeymapToOpposite(
                curCustom[fromExtreme] || {},
                curCustom[toExtreme] || {},
                custSlots,
                headAxis,
                (s) => ({ ...NEUTRAL_TRANSFORM, pivot9: customMap.get(s)?.defaultPivot9 || 'middle-center' }),
                swapHorizontalPartners
              ) as Record<string, LayerKeyTransform>,
            },
          }
        : {}),
      ...(shouldMirrorCluster
        ? {
            faceCluster: {
              ...(curMap.faceCluster || {}),
              [toExtreme]: {
                dx: headAxis === 'yaw' && srcCluster.dx ? -srcCluster.dx : srcCluster.dx ?? 0,
                dy: headAxis === 'pitch' && srcCluster.dy ? -srcCluster.dy : srcCluster.dy ?? 0,
                scaleX: srcCluster.scaleX ?? 1,
                scaleY: srcCluster.scaleY ?? 1,
              },
            },
          }
        : {}),
    };
  }

  if (group.bodySlots.length > 0) {
    const bodyAxis: PoseAxis = studioAxis === 'pitch' ? 'bodyPitch' : 'body';
    const stdSlots = group.bodySlots.filter((s) => !customMap.has(s));
    const custSlots = group.bodySlots.filter((s) => customMap.has(s));
    if (bodyAxis === 'bodyPitch') {
      const curBk = getBodyPitchKeys(next, ang);
      const curCustom = curBk.custom || {};
      const updatedBk = {
        ...curBk,
        [toExtreme]:
          stdSlots.length > 0
            ? (mirrorKeymapToOpposite(
                curBk[fromExtreme],
                curBk[toExtreme],
                stdSlots,
                'bodyPitch',
                undefined,
                false
              ) as typeof curBk.plus1)
            : curBk[toExtreme],
        ...(custSlots.length > 0
          ? {
              custom: {
                ...curCustom,
                [toExtreme]: mirrorKeymapToOpposite(
                  curCustom[fromExtreme] || {},
                  curCustom[toExtreme] || {},
                  custSlots,
                  'bodyPitch',
                  (s) => ({ ...NEUTRAL_TRANSFORM, pivot9: customMap.get(s)?.defaultPivot9 || 'middle-center' }),
                  false
                ) as Record<string, LayerKeyTransform>,
              },
            }
          : {}),
      };
      next = {
        ...next,
        bodyPitchByView: { ...(next.bodyPitchByView || {}), [ang]: updatedBk },
        ...(ang === 'q3' ? { bodyPitch: updatedBk } : {}),
      };
    } else {
      const curBk = getBodyPoseKeys(next, ang);
      const curCustom = curBk.custom || {};
      const updatedBk = {
        ...curBk,
        [toExtreme]:
          stdSlots.length > 0
            ? (mirrorKeymapToOpposite(
                curBk[fromExtreme],
                curBk[toExtreme],
                stdSlots,
                'body',
                undefined,
                swapHorizontalPartners
              ) as typeof curBk.plus1)
            : curBk[toExtreme],
        ...(custSlots.length > 0
          ? {
              custom: {
                ...curCustom,
                [toExtreme]: mirrorKeymapToOpposite(
                  curCustom[fromExtreme] || {},
                  curCustom[toExtreme] || {},
                  custSlots,
                  'body',
                  (s) => ({ ...NEUTRAL_TRANSFORM, pivot9: customMap.get(s)?.defaultPivot9 || 'middle-center' }),
                  swapHorizontalPartners
                ) as Record<string, LayerKeyTransform>,
              },
            }
          : {}),
      };
      next = {
        ...next,
        bodyPoseByView: { ...(next.bodyPoseByView || {}), [ang]: updatedBk },
        ...(ang === 'q3' ? { bodyPose: updatedBk } : {}),
      };
    }
  }

  // Also mirror Body Neck Channel when mirroring Cuello group
  if (group.id === 'neckCollar' || (group.id as string) === 'neck') {
    if (studioAxis === 'yaw') {
      const curBk = getBodyPoseKeys(next, ang);
      const src = curBk.bodyNeckAdjust?.[fromExtreme];
      if (src) {
        next = updateBodyYawNeckAdjustInProfile(next, ang, toExtreme, {
          dx: src.dx ? -src.dx : 0,
          scaleX: src.scaleX,
          rotation: src.rotation ? -src.rotation : 0,
        });
      }
    } else {
      const curBk = getBodyPitchKeys(next, ang);
      const src = curBk.cervicalAdjust?.[fromExtreme];
      if (src) {
        next = updateBodyPitchCervicalAdjustInProfile(next, ang, toExtreme, {
          dx: src.dx,
          dy: src.dy ? -src.dy : 0,
          scaleY:
            src.scaleY !== undefined
              ? round3(
                  clamp(2 - src.scaleY, CERVICAL_PITCH_LIMITS.scaleYMin, CERVICAL_PITCH_LIMITS.scaleYMax)
                )
              : undefined,
          rotation: src.rotation ? -src.rotation : 0,
        });
      }
    }
  }

  return next;
}

export function resetStudioGroupInProfile(
  profile: RigPoseProfile,
  group: StudioGroupDescriptor,
  ang: HeadAngle,
  studioAxis: StudioAxis,
  extreme: KeyExtreme,
  capabilities?: RigCapabilities
): RigPoseProfile {
  let next: RigPoseProfile = { ...profile, updatedAt: new Date().toISOString() };
  const customMap = new Map((capabilities?.customSlots || []).map((c) => [c.id, c]));

  if (group.headSlots.length > 0) {
    const headAxis: 'yaw' | 'pitch' = studioAxis === 'pitch' ? 'pitch' : 'yaw';
    const mapKey = getProfileMapKey(ang, headAxis);
    const curMap = next[mapKey] || {
      minus1: neutralHeadMap(),
      zero: neutralHeadMap(),
      plus1: neutralHeadMap(),
    };
    const stdSlots = group.headSlots.filter((s) => !customMap.has(s));
    const custSlots = group.headSlots.filter((s) => customMap.has(s));
    const curCustom = curMap.custom || {};
    const shouldResetCluster =
      extreme !== 'zero' &&
      Boolean(curMap.faceCluster?.[extreme]) &&
      (group.id === 'headFace' || (group.id as string) === 'face');
    const nextFaceCluster = shouldResetCluster
      ? {
          ...(curMap.faceCluster || {}),
          [extreme]: undefined,
        }
      : curMap.faceCluster;
    next[mapKey] = {
      ...curMap,
      [extreme]:
        stdSlots.length > 0
          ? (resetSlotsInKeymap(curMap[extreme] || neutralHeadMap(), stdSlots) as typeof curMap.plus1)
          : curMap[extreme],
      ...(custSlots.length > 0
        ? {
            custom: {
              ...curCustom,
              [extreme]: resetSlotsInKeymap(curCustom[extreme] || {}, custSlots, (s) => ({
                ...NEUTRAL_TRANSFORM,
                pivot9: customMap.get(s)?.defaultPivot9 || 'middle-center',
              })) as Record<string, LayerKeyTransform>,
            },
          }
        : {}),
      ...(shouldResetCluster ? { faceCluster: nextFaceCluster } : {}),
    };
  }

  if (group.bodySlots.length > 0) {
    const stdSlots = group.bodySlots.filter((s) => !customMap.has(s));
    const custSlots = group.bodySlots.filter((s) => customMap.has(s));
    if (studioAxis === 'pitch') {
      const curBk = getBodyPitchKeys(next, ang);
      const curCustom = curBk.custom || {};
      const updatedBk = {
        ...curBk,
        [extreme]:
          stdSlots.length > 0
            ? (resetSlotsInKeymap(curBk[extreme] || neutralBodyMap(), stdSlots) as typeof curBk.plus1)
            : curBk[extreme],
        ...(custSlots.length > 0
          ? {
              custom: {
                ...curCustom,
                [extreme]: resetSlotsInKeymap(curCustom[extreme] || {}, custSlots, (s) => ({
                  ...NEUTRAL_TRANSFORM,
                  pivot9: customMap.get(s)?.defaultPivot9 || 'middle-center',
                })) as Record<string, LayerKeyTransform>,
              },
            }
          : {}),
      };
      next = {
        ...next,
        bodyPitchByView: { ...(next.bodyPitchByView || {}), [ang]: updatedBk },
        ...(ang === 'q3' ? { bodyPitch: updatedBk } : {}),
      };
    } else {
      const curBk = getBodyPoseKeys(next, ang);
      const curCustom = curBk.custom || {};
      const updatedBk = {
        ...curBk,
        [extreme]:
          stdSlots.length > 0
            ? (resetSlotsInKeymap(curBk[extreme] || neutralBodyMap(), stdSlots) as typeof curBk.plus1)
            : curBk[extreme],
        ...(custSlots.length > 0
          ? {
              custom: {
                ...curCustom,
                [extreme]: resetSlotsInKeymap(curCustom[extreme] || {}, custSlots, (s) => ({
                  ...NEUTRAL_TRANSFORM,
                  pivot9: customMap.get(s)?.defaultPivot9 || 'middle-center',
                })) as Record<string, LayerKeyTransform>,
              },
            }
          : {}),
      };
      next = {
        ...next,
        bodyPoseByView: { ...(next.bodyPoseByView || {}), [ang]: updatedBk },
        ...(ang === 'q3' ? { bodyPose: updatedBk } : {}),
      };
    }
  }

  if ((group.id === 'neckCollar' || (group.id as string) === 'neck') && extreme !== 'zero') {
    if (studioAxis === 'yaw') {
      next = updateBodyYawNeckAdjustInProfile(next, ang, extreme, { dx: 0, scaleX: 1, rotation: 0 });
    } else {
      next = updateBodyPitchCervicalAdjustInProfile(next, ang, extreme, {
        dx: 0,
        dy: 0,
        scaleY: 1,
        rotation: 0,
      });
    }
  }

  return next;
}
