import { BODY_SLOT_META, HEAD_SLOT_META, neutralHeadMap } from './defaultProfiles';
import { evaluateCurve, getPivotPointPx, NEUTRAL_TRANSFORM } from './interpolation';
import { headAngleToInternalPrefix } from './zStack';
import type {
  BodyKeyMap,
  BodySlotId,
  HeadAngle,
  HeadKeyMap,
  HeadSlotId,
  KeyExtreme,
  LayerKeyTransform,
  Pivot9,
  PoseAxis,
  RigAssetBundle,
  RigDefinition,
  RigSlotId,
  TurnCalibrationGroupId,
  TurnCalibrationProfile,
} from '../types/rig';

/**
 * Computes real 2D animation & cylindrical rigging transforms strictly relative to
 * each layer's actual dimensions and the character's head/torso proportions.
 *
 * Core 2D Rigging Principles Applied:
 * 1. Scale Invariance: All displacements are derived from head radius (R = headW / 2,
 *    Rv = headH * 0.45), torso dimensions (torsoW, torsoH), and piece geometry — never
 *    hardcoded pixel shifts or Aren-specific denominators.
 * 2. Single Coefficient Table: TURN_ROLE_COEFFICIENTS centralizes all yaw/pitch/body
 *    movement ratios per role so rigging stays coherent across proportions.
 * 3. Cylinder Depth Z-Ratio: Features protruding forward (Nose, Middle-Lock, Face)
 *    travel further horizontally; Back-Hair sits behind the pivot axis and shifts in
 *    counter-direction.
 * 4. Directional Edge-Pivoted Foreshortening & Far-Eye Projection.
 */

export const TURN_ROLE_COEFFICIENTS = {
  yaw: {
    angleDegFront: 8.5,
    angleDegQ3Plus: 13.5,
    angleDegQ3Minus: 10.5,
    backHairShiftZ: 0.28,
    backHairWidthRatioMin: 0.8,
    backHairWidthRatioMax: 1.25,
    backHairCompressFactor: 0,
    farEarFrontalFrac: 0.026,
    farEarQ3ShiftZ: 0.34,
    headBaseShiftZ: 0.22,
    headBaseCompressFactor: 0.75,
    frontHairShiftZ: 0.38,
    frontHairCompressFactor: 0.85,
    middleLockShiftZ: 0.88,
    middleLockHeightRefRatio: 0.46,
    middleLockFactorMin: 0.8,
    middleLockFactorMax: 1.25,
    middleLockCompressFactor: 0.65,
    nearEarQ3PlusZ: 0.3,
    nearEarQ3MinusZ: 0.62,
    nearEarDefaultZ: 0.28,
    nearEarCompressFactor: 0.95,
    faceGroupShiftZ: 0.78,
    faceGroupCompressFactor: 0.65,
    noseShiftZ: 0.86,
    noseTipOffsetFrac: 0.08,
    farEyeFrontalShiftZ: 0.74,
    farEyeQ3PlusZ: 0.66,
    farEyeQ3MinusZ: 0.45,
    nearEyeShiftZ: 0.78,
    nearEyeCompressFactor: 0.7,
    neckShiftFrac: 0.01,
  },
  pitch: {
    angleDegFront: 21,
    angleDegOther: 23,
    headRadiusVFrac: 0.5,
    backHairShiftZ: 0.52,
    earShiftZ: 0.44,
    earCompressFactor: 0.9,
    headBaseShiftZ: 0.14,
    hairShiftZ: 0.56,
    noseShiftZ: 0.88,
    faceGroupShiftZ: 0.68,
    faceGroupCompressFactor: 1.4,
    eyeBrowShiftZ: 0.62,
    eyeBrowCompressFactor: 1.6,
    neckShiftFrac: 0.045,
  },
  body: {
    angleDeg: 7.5,
    torsoShiftZ: 0,
    torsoDyFracH: 0,
    torsoCompressFactor: 2.2,
    torsoRotDeg: 0,
    torsoShadowShiftZ: 0.12,
    armShiftZ: 0.42,
    armRecedeDyFracH: 0,
    armAdvanceDyFracH: 0,
    armRotDeg: 0,
    legsShiftFracW: 0,
    neckBodyShiftFracW: 0.012,
    neckBodyDyFracH: 0,
    neckBodyRotDeg: 0,
    shirtBackShiftFracW: 0,
    cloakShiftFracW: 0.03,
    cloakRotDeg: 0,
  },
  /** Safe validation bounds for AI-suggested or automated relative transforms. */
  aiClampBounds: {
    maxDxFracHeadW: 0.35,
    maxDyFracHeadH: 0.3,
    minScale: 0.65,
    maxScale: 1.35,
    maxRotationDeg: 18,
  },
} as const;

export interface RigReferenceProportions {
  view: HeadAngle;
  canvasWidth: number;
  canvasHeight: number;
  headW: number;
  headH: number;
  headAspect: number;
  /** Horizontal cylinder radius (headW * 0.5) */
  R: number;
  /** Vertical cylinder radius (headH * 0.45) */
  Rv: number;
  torsoW: number;
  torsoH: number;
  torsoAspect: number;
  torsoR: number;
  headToCanvasHeightRatio: number;
  torsoToHeadHeightRatio: number;
  hasMeasuredHead: boolean;
  hasMeasuredTorso: boolean;
}

export interface PieceBoundsRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RelativeTransformClampResult {
  transform: Pick<LayerKeyTransform, 'dx' | 'dy' | 'scaleX' | 'scaleY' | 'rotation'>;
  relative: {
    dxFracHeadW: number;
    dyFracHeadH: number;
    dxFracPieceW: number;
    dyFracPieceH: number;
    scaleX: number;
    scaleY: number;
    rotation: number;
  };
  clampedFields: Array<'dx' | 'dy' | 'scaleX' | 'scaleY' | 'rotation'>;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

const getViewPrefix = headAngleToInternalPrefix;

function getBoundsOrProportionalFallback(
  bundle: RigAssetBundle,
  path: string,
  fallbackW: number,
  fallbackH: number
): PieceBoundsRect {
  const n = bundle.nodes[path];
  if (n && n.w > 0 && n.h > 0) {
    return { w: n.w, h: n.h, x: n.x, y: n.y };
  }
  return {
    w: fallbackW,
    h: fallbackH,
    x: bundle.canvasWidth * 0.5 - fallbackW * 0.5,
    y: bundle.canvasHeight * 0.25,
  };
}

function getEyeBoundsOrFallback(
  bundle: RigAssetBundle,
  pfx: string,
  side: 'Right' | 'Left',
  fallbackW: number,
  fallbackH: number
): PieceBoundsRect {
  const candidates = [
    `${pfx}/Face/Eyes/Open/${side}/Base`,
    `${pfx}/Face/Eyes/Open/${side}`,
  ];
  for (const st of bundle.capabilities.eyeStates) {
    candidates.push(`${pfx}/Face/Eyes/${st}/${side}/Base`, `${pfx}/Face/Eyes/${st}/${side}`);
  }
  for (const c of candidates) {
    const n = bundle.nodes[c];
    if (n && n.w > 0 && n.h > 0) return { w: n.w, h: n.h, x: n.x, y: n.y };
  }
  const anyEye = Object.values(bundle.nodes).find(
    (n) =>
      n.path.startsWith(`${pfx}/Face/Eyes/`) &&
      (n.path.includes(`/${side}/`) || n.path.endsWith(`/${side}`)) &&
      !n.path.endsWith('__Shadow') &&
      !n.path.endsWith('__Line') &&
      n.w > 0 &&
      n.h > 0
  );
  return anyEye
    ? { w: anyEye.w, h: anyEye.h, x: anyEye.x, y: anyEye.y }
    : {
        w: fallbackW,
        h: fallbackH,
        x: bundle.canvasWidth * 0.5 - fallbackW * 0.5,
        y: bundle.canvasHeight * 0.28,
      };
}

/**
 * Returns real measured proportions of head, torso, and canvas for any character size
 * or aspect ratio. All fallbacks are proportional to canvas dimensions.
 */
export function getRigReferenceProportions(
  bundle: RigAssetBundle,
  ang: HeadAngle = 'q3'
): RigReferenceProportions {
  const pfx = getViewPrefix(ang);
  const cw = Math.max(1, bundle.canvasWidth);
  const ch = Math.max(1, bundle.canvasHeight);

  const headNode =
    bundle.nodes[`${pfx}/Head-Base`] ||
    bundle.nodes['Aren/Head-Base'] ||
    bundle.nodes['Frt/Head-Base'];
  const torsoNode =
    bundle.nodes[`${pfx}/Body/Torso/Base`] ||
    bundle.nodes['Body/Torso/Base'];

  const fallbackHeadW = ang === 'fr' ? cw * 0.187 : cw * 0.243;
  const fallbackHeadH = ch * 0.2;
  const headW = headNode && headNode.w > 0 ? headNode.w : fallbackHeadW;
  const headH = headNode && headNode.h > 0 ? headNode.h : fallbackHeadH;

  const fallbackTorsoW = cw * 0.308;
  const fallbackTorsoH = ch * 0.37;
  const torsoW = torsoNode && torsoNode.w > 0 ? torsoNode.w : fallbackTorsoW;
  const torsoH = torsoNode && torsoNode.h > 0 ? torsoNode.h : fallbackTorsoH;

  return {
    view: ang,
    canvasWidth: cw,
    canvasHeight: ch,
    headW: round2(headW),
    headH: round2(headH),
    headAspect: round4(headW / Math.max(1, headH)),
    R: Math.max(1, headW * 0.5),
    Rv: Math.max(1, headH * TURN_ROLE_COEFFICIENTS.pitch.headRadiusVFrac),
    torsoW: round2(torsoW),
    torsoH: round2(torsoH),
    torsoAspect: round4(torsoW / Math.max(1, torsoH)),
    torsoR: Math.max(1, torsoW * 0.5),
    headToCanvasHeightRatio: round4(headH / ch),
    torsoToHeadHeightRatio: round4(torsoH / Math.max(1, headH)),
    hasMeasuredHead: Boolean(headNode && headNode.w > 0 && headNode.h > 0),
    hasMeasuredTorso: Boolean(torsoNode && torsoNode.w > 0 && torsoNode.h > 0),
  };
}

/**
 * Validates and clamps any automated/AI-suggested transform relative to actual piece
 * and head proportions, returning both clamped pixel values and relative fractions.
 */
export function clampRelativeTransformToPiece(
  delta: Partial<Pick<LayerKeyTransform, 'dx' | 'dy' | 'scaleX' | 'scaleY' | 'rotation'>>,
  pieceBounds: Pick<PieceBoundsRect, 'w' | 'h'>,
  refDims: Pick<RigReferenceProportions, 'headW' | 'headH'>
): RelativeTransformClampResult {
  const bounds = TURN_ROLE_COEFFICIENTS.aiClampBounds;
  const maxDx = Math.max(1, refDims.headW * bounds.maxDxFracHeadW);
  const maxDy = Math.max(1, refDims.headH * bounds.maxDyFracHeadH);
  const clampedFields: Array<'dx' | 'dy' | 'scaleX' | 'scaleY' | 'rotation'> = [];

  const clampAxis = (
    raw: number | undefined,
    min: number,
    max: number,
    def: number,
    field: 'dx' | 'dy' | 'scaleX' | 'scaleY' | 'rotation'
  ) => {
    const val = typeof raw === 'number' && Number.isFinite(raw) ? raw : def;
    const clamped = Math.max(min, Math.min(max, val));
    if (Math.abs(clamped - val) > 1e-6) clampedFields.push(field);
    return round2(clamped);
  };

  const dx = clampAxis(delta.dx, -maxDx, maxDx, 0, 'dx');
  const dy = clampAxis(delta.dy, -maxDy, maxDy, 0, 'dy');
  const scaleX = clampAxis(delta.scaleX, bounds.minScale, bounds.maxScale, 1, 'scaleX');
  const scaleY = clampAxis(delta.scaleY, bounds.minScale, bounds.maxScale, 1, 'scaleY');
  const rotation = clampAxis(
    delta.rotation,
    -bounds.maxRotationDeg,
    bounds.maxRotationDeg,
    0,
    'rotation'
  );

  return {
    transform: { dx, dy, scaleX, scaleY, rotation },
    relative: {
      dxFracHeadW: round4(dx / Math.max(1, refDims.headW)),
      dyFracHeadH: round4(dy / Math.max(1, refDims.headH)),
      dxFracPieceW: round4(dx / Math.max(1, pieceBounds.w)),
      dyFracPieceH: round4(dy / Math.max(1, pieceBounds.h)),
      scaleX,
      scaleY,
      rotation,
    },
    clampedFields,
  };
}

/**
 * Concise summary of relative turn rules for AI context packages so Scenes/Studio AI
 * stay synchronized with rig proportions and scale-invariant constraints.
 */
export function summarizeTurnCoefficientsForAi() {
  return {
    units: 'relative_to_head_and_torso_dimensions',
    yawShiftZByRole: {
      backHair: -TURN_ROLE_COEFFICIENTS.yaw.backHairShiftZ,
      headBase: TURN_ROLE_COEFFICIENTS.yaw.headBaseShiftZ,
      frontHair: TURN_ROLE_COEFFICIENTS.yaw.frontHairShiftZ,
      middleLock: TURN_ROLE_COEFFICIENTS.yaw.middleLockShiftZ,
      faceGroup: TURN_ROLE_COEFFICIENTS.yaw.faceGroupShiftZ,
      nose: TURN_ROLE_COEFFICIENTS.yaw.noseShiftZ,
      nearEye: TURN_ROLE_COEFFICIENTS.yaw.nearEyeShiftZ,
      farEye: TURN_ROLE_COEFFICIENTS.yaw.farEyeQ3PlusZ,
    },
    pitchShiftZByRole: {
      backHair: -TURN_ROLE_COEFFICIENTS.pitch.backHairShiftZ,
      ears: -TURN_ROLE_COEFFICIENTS.pitch.earShiftZ,
      headBase: TURN_ROLE_COEFFICIENTS.pitch.headBaseShiftZ,
      hair: TURN_ROLE_COEFFICIENTS.pitch.hairShiftZ,
      faceGroup: TURN_ROLE_COEFFICIENTS.pitch.faceGroupShiftZ,
      nose: TURN_ROLE_COEFFICIENTS.pitch.noseShiftZ,
      eyesAndBrows: TURN_ROLE_COEFFICIENTS.pitch.eyeBrowShiftZ,
    },
    bodyPitchPerspective: {
      range: [-1, 1],
      meaning: { '-1': 'lean_back_chest_up', '0': 'neutral', '1': 'lean_forward_bow' },
      waistLocked: true,
      facingSignByView: { fr: 0, back0: 0, q3: -1, profile: -1, back34: -1 },
      note: 'Waist stays pinned to legs while shoulders use perspective trapezoid warp, arms follow drop/spread with foreshortening, collar front/back uses vertical parallax, and neck follows a cervical spine arc.',
    },
    aiClampBounds: { ...TURN_ROLE_COEFFICIENTS.aiClampBounds },
  };
}

export const TURN_CALIBRATION_BOUNDS = {
  min: 0.4,
  max: 1.6,
  default: 1.0,
} as const;

export const TURN_CALIBRATION_GROUP_LABELS: Record<TurnCalibrationGroupId, string> = {
  hair: 'Cabello',
  ears: 'Orejas',
  faceFeatures: 'Rasgos faciales',
  eyes: 'Ojos',
};

export const DEFAULT_TURN_CALIBRATION_PROFILE: TurnCalibrationProfile = {
  version: 1,
  globalIntensity: 1,
  groups: {
    hair: 1,
    ears: 1,
    faceFeatures: 1,
    eyes: 1,
  },
};

function clampTurnMultiplier(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return TURN_CALIBRATION_BOUNDS.default;
  const clamped = Math.max(TURN_CALIBRATION_BOUNDS.min, Math.min(TURN_CALIBRATION_BOUNDS.max, raw));
  return round2(clamped);
}

/**
 * Sanitizes and clamps any user- or AI-provided turn calibration profile into safe bounds.
 */
export function sanitizeTurnCalibrationProfile(raw: unknown): TurnCalibrationProfile {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const g = src.groups && typeof src.groups === 'object' ? (src.groups as Record<string, unknown>) : {};
  const rationale =
    typeof src.rationale === 'string' && src.rationale.trim()
      ? src.rationale.trim().slice(0, 240)
      : undefined;
  return {
    version: 1,
    globalIntensity: clampTurnMultiplier(src.globalIntensity),
    groups: {
      hair: clampTurnMultiplier(g.hair),
      ears: clampTurnMultiplier(g.ears),
      faceFeatures: clampTurnMultiplier(g.faceFeatures),
      eyes: clampTurnMultiplier(g.eyes),
    },
    ...(rationale ? { rationale } : {}),
  };
}

export function resolveTurnCalibrationProfile(
  rigDef?: Pick<RigDefinition, 'turnCalibrationProfile'> | null
): TurnCalibrationProfile {
  if (!rigDef?.turnCalibrationProfile) return DEFAULT_TURN_CALIBRATION_PROFILE;
  return sanitizeTurnCalibrationProfile(rigDef.turnCalibrationProfile);
}

export function isDefaultTurnCalibrationProfile(profile?: TurnCalibrationProfile | null): boolean {
  if (!profile) return true;
  return (
    Math.abs(profile.globalIntensity - 1) <= 1e-4 &&
    Math.abs(profile.groups.hair - 1) <= 1e-4 &&
    Math.abs(profile.groups.ears - 1) <= 1e-4 &&
    Math.abs(profile.groups.faceFeatures - 1) <= 1e-4 &&
    Math.abs(profile.groups.eyes - 1) <= 1e-4
  );
}

export function getSlotTurnGroup(slot: RigSlotId): TurnCalibrationGroupId | null {
  switch (slot) {
    case 'backHair':
    case 'frontHair':
    case 'middleLock':
    case 'sideHairRight':
    case 'sideHairLeft':
    case 'foreheadShadow':
      return 'hair';
    case 'farEar':
    case 'nearEar':
      return 'ears';
    case 'faceGroup':
    case 'faceHair':
    case 'mole':
    case 'nose':
      return 'faceFeatures';
    case 'farEye':
    case 'nearEye':
    case 'farBrow':
    case 'nearBrow':
      return 'eyes';
    default:
      return null;
  }
}

function getEffectiveHeadSlotMultiplier(
  slot: HeadSlotId,
  profile: TurnCalibrationProfile
): number {
  const group = getSlotTurnGroup(slot);
  const groupMult = group ? profile.groups[group] : 1;
  return profile.globalIntensity * groupMult;
}

function applyTurnMultiplierToTransform(
  t: LayerKeyTransform,
  multiplier: number
): LayerKeyTransform {
  if (Math.abs(multiplier - 1) <= 1e-6) return t;
  return {
    ...t,
    dx: round2(t.dx * multiplier),
    dy: round2(t.dy * multiplier),
    scaleX: round2(1 + (t.scaleX - 1) * multiplier),
    scaleY: round2(1 + (t.scaleY - 1) * multiplier),
    rotation: round2(t.rotation * multiplier),
  };
}

export function suggestHeadLayerTransform(
  bundle: RigAssetBundle,
  ang: HeadAngle,
  axis: 'yaw' | 'pitch',
  extreme: KeyExtreme,
  slot: HeadSlotId,
  profileOverride?: TurnCalibrationProfile
): LayerKeyTransform {
  const base = suggestHeadLayerTransformBase(bundle, ang, axis, extreme, slot);
  if (extreme === 'zero') return base;
  const profile = profileOverride
    ? sanitizeTurnCalibrationProfile(profileOverride)
    : resolveTurnCalibrationProfile(bundle.rigDefinition);
  if (isDefaultTurnCalibrationProfile(profile)) return base;
  const mult = getEffectiveHeadSlotMultiplier(slot, profile);
  return applyTurnMultiplierToTransform(base, mult);
}

function suggestHeadLayerTransformBase(
  bundle: RigAssetBundle,
  ang: HeadAngle,
  axis: 'yaw' | 'pitch',
  extreme: KeyExtreme,
  slot: HeadSlotId
): LayerKeyTransform {
  if (extreme === 'zero') {
    const neutralPivot: Pivot9 = neutralHeadMap()[slot]?.pivot9 || 'middle-center';
    return {
      ...NEUTRAL_TRANSFORM,
      pivot9: neutralPivot,
      note: 'Pose neutra (0): posición base de descanso entre −1 y +1.',
    };
  }
  const isAdditive = bundle.rigDefinition?.hierarchyCompensation !== 'socket_deltas_only';
  const pfx = getViewPrefix(ang);
  const sign = extreme === 'plus1' ? 1 : -1;
  const props = getRigReferenceProportions(bundle, ang);
  const headBox = getBoundsOrProportionalFallback(bundle, `${pfx}/Head-Base`, props.headW, props.headH);
  const backHairBox = getBoundsOrProportionalFallback(
    bundle,
    `${pfx}/Back-Hair`,
    headBox.w * 1.2,
    headBox.h * 1.35
  );
  const frontHairBox = getBoundsOrProportionalFallback(
    bundle,
    `${pfx}/Front-Hair`,
    headBox.w * 1.11,
    headBox.h * 0.69
  );
  const midLockBox = getBoundsOrProportionalFallback(
    bundle,
    `${pfx}/Middle-Lock`,
    headBox.w * 0.27,
    headBox.h * TURN_ROLE_COEFFICIENTS.yaw.middleLockHeightRefRatio
  );
  const noseBox = getBoundsOrProportionalFallback(
    bundle,
    `${pfx}/Face/Nose`,
    headBox.w * 0.14,
    headBox.h * 0.14
  );
  const farEyeBox = getEyeBoundsOrFallback(bundle, pfx, 'Right', headBox.w * 0.13, headBox.h * 0.17);
  const nearEyeBox = getEyeBoundsOrFallback(bundle, pfx, 'Left', headBox.w * 0.17, headBox.h * 0.17);

  // Strict scale-invariant cylinder radii from actual Head-Base size
  const R = Math.max(1, headBox.w * 0.5);
  const Rv = Math.max(1, headBox.h * TURN_ROLE_COEFFICIENTS.pitch.headRadiusVFrac);
  const cYaw = TURN_ROLE_COEFFICIENTS.yaw;
  const cPitch = TURN_ROLE_COEFFICIENTS.pitch;

  if (axis === 'yaw') {
    const thetaDeg =
      ang === 'fr'
        ? cYaw.angleDegFront
        : extreme === 'plus1'
          ? cYaw.angleDegQ3Plus
          : cYaw.angleDegQ3Minus;
    const rad = (thetaDeg * Math.PI) / 180;
    const sinT = Math.sin(rad);
    const cosT = Math.cos(rad);
    const headBaseYawDx = isAdditive ? round2(sign * cYaw.headBaseShiftZ * R * sinT) : 0;
    const headBaseYawScaleX = isAdditive ? round2(1 - (1 - cosT) * cYaw.headBaseCompressFactor) : 1;
    const relYawScale = (targetScaleX: number) =>
      isAdditive && headBaseYawScaleX > 0.01
        ? round2(Math.min(targetScaleX <= 1 ? 0.992 : 1.35, targetScaleX / headBaseYawScaleX))
        : targetScaleX;

    switch (slot) {
      case 'backHair': {
        const widthRatioToHead = backHairBox.w / Math.max(1, headBox.w * 1.16);
        const widthFactor = Math.min(
          cYaw.backHairWidthRatioMax,
          Math.max(cYaw.backHairWidthRatioMin, widthRatioToHead)
        );
        const dx = round2(-sign * cYaw.backHairShiftZ * R * sinT * widthFactor - headBaseYawDx);
        const pivot9: Pivot9 = dx <= 0 ? 'middle-right' : 'middle-left';
        const scaleX = isAdditive
          ? 1
          : round2(1 - (1 - cosT) * cYaw.backHairCompressFactor);
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9,
          curve: 'smoothstep',
          midRatio: 0.5,
          note: `Contramovimiento relativo al radio craneal (R=${Math.round(R)}px, ancho/cabeza=${round2(backHairBox.w / Math.max(1, headBox.w))}); hereda escorzo de Head-Base.`,
        };
      }

      case 'farEar': {
        if (ang === 'fr') {
          const turningAwayBehindCheek = sign < 0;
          return {
            dx: round2(
              (turningAwayBehindCheek ? -sign * 0.08 * R * sinT : sign * 0.12 * R * sinT) -
                headBaseYawDx
            ),
            dy: 0,
            scaleX: turningAwayBehindCheek ? 0.84 : 1.06,
            scaleY: 1,
            rotation: 0,
            pivot9: 'middle-right',
            curve: 'smoothstep',
            midRatio: 0.5,
            note: turningAwayBehindCheek
              ? 'Oreja derecha gira hacia atrás y se comprime detrás de la mejilla.'
              : 'Oreja derecha gira hacia cámara abriendo levemente su ancho proyectado.',
          };
        }
        const dx = round2(-sign * cYaw.farEarQ3ShiftZ * R * sinT - headBaseYawDx);
        const scaleX = extreme === 'plus1' ? 1.05 : 0.8;
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9: 'middle-right',
          curve: 'smoothstep',
          midRatio: 0.5,
          note:
            extreme === 'plus1'
              ? 'Asoma gradualmente al abrir el rostro hacia el frente (anclada al borde craneal derecho en pantalla).'
              : 'Se oculta y comprime detrás de la mandíbula al cerrar hacia perfil (anclada al borde craneal).',
        };
      }

      case 'headBase': {
        const dx = round2(sign * cYaw.headBaseShiftZ * R * sinT);
        const scaleX = round2(1 - (1 - cosT) * cYaw.headBaseCompressFactor);
        const pivot9: Pivot9 =
          ang === 'q3'
            ? extreme === 'plus1'
              ? 'middle-left'
              : 'middle-right'
            : sign > 0
              ? 'middle-left'
              : 'middle-right';
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9,
          curve: 'smoothstep',
          midRatio: 0.5,
          note: `Desplazamiento proporcional (${dx}px, ${round2((dx / Math.max(1, headBox.w)) * 100)}% del ancho craneal) con compresión cilíndrica (${round2(scaleX * 100)}%).`,
        };
      }

      case 'frontHair': {
        const dx = round2(sign * cYaw.frontHairShiftZ * R * sinT - headBaseYawDx);
        const hairAspect = frontHairBox.w / Math.max(1, frontHairBox.h);
        const scaleX = relYawScale(round2(1 - (1 - cosT) * cYaw.frontHairCompressFactor));
        const pivot9: Pivot9 = sign > 0 ? 'middle-left' : 'middle-right';
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9,
          curve: 'smoothstep',
          midRatio: 0.5,
          note: `Cabello frontal (relación=${round2(hairAspect)}): paralaje frontal relativo sobre Head-Base.`,
        };
      }

      case 'middleLock': {
        const lockHeightRatio =
          midLockBox.h / Math.max(1, headBox.h * cYaw.middleLockHeightRefRatio);
        const lockFactor = Math.min(
          cYaw.middleLockFactorMax,
          Math.max(cYaw.middleLockFactorMin, lockHeightRatio)
        );
        const dx = round2(sign * cYaw.middleLockShiftZ * R * sinT * lockFactor - headBaseYawDx);
        const scaleX = relYawScale(round2(1 - (1 - cosT) * cYaw.middleLockCompressFactor));
        const pivot9: Pivot9 = sign > 0 ? 'middle-left' : 'middle-right';
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9,
          curve: 'smoothstep',
          midRatio: 0.5,
          note: 'Mechón frontal saliente: paralaje proporcional con escorzo suave sobre Head-Base.',
        };
      }

      case 'nearEar': {
        if (ang === 'fr') {
          const turningAwayBehindCheek = sign > 0;
          return {
            dx: round2(
              (turningAwayBehindCheek ? -sign * 0.08 * R * sinT : sign * 0.12 * R * sinT) -
                headBaseYawDx
            ),
            dy: 0,
            scaleX: turningAwayBehindCheek ? 0.84 : 1.06,
            scaleY: 1,
            rotation: 0,
            pivot9: 'middle-left',
            curve: 'smoothstep',
            midRatio: 0.5,
            note: turningAwayBehindCheek
              ? 'Oreja izquierda gira hacia atrás y se comprime detrás de la mejilla.'
              : 'Oreja izquierda gira hacia cámara abriendo levemente su ancho proyectado.',
          };
        }
        const zFactor =
          ang === 'q3'
            ? extreme === 'plus1'
              ? cYaw.nearEarQ3PlusZ
              : cYaw.nearEarQ3MinusZ
            : cYaw.nearEarDefaultZ;
        const dx = round2(sign * zFactor * R * sinT - headBaseYawDx);
        const scaleX = relYawScale(round2(1 - (1 - cosT) * cYaw.nearEarCompressFactor));
        const pivot9: Pivot9 = 'middle-left';
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9,
          curve: 'smoothstep',
          midRatio: 0.5,
          note: 'Oreja cercana (izquierda anatómica en 3/4) anclada en su borde interno izquierdo junto al cráneo.',
        };
      }

      case 'faceGroup': {
        const dx = round2(sign * cYaw.faceGroupShiftZ * R * sinT - headBaseYawDx);
        const rawScaleX = round2(1 - (1 - cosT) * cYaw.faceGroupCompressFactor);
        const scaleX = isAdditive ? Math.min(0.985, relYawScale(rawScaleX)) : rawScaleX;
        const pivot9: Pivot9 = sign > 0 ? 'middle-left' : 'middle-right';
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9,
          curve: 'smoothstep',
          midRatio: 0.5,
          note: 'Plano facial (boca y mentón) proyectado sobre la superficie frontal del cilindro.',
        };
      }

      case 'faceHair': {
        const dx = round2(sign * (isAdditive ? 0.38 : 0.22) * R * sinT - headBaseYawDx);
        const scaleX = isAdditive ? 0.992 : round2(1 - (1 - cosT) * 0.45);
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9: sign > 0 ? 'middle-left' : 'middle-right',
          curve: 'smoothstep',
          midRatio: 0.5,
          note: 'Anclado al contorno mandibular de la cabeza base con paralaje suave al girar.',
        };
      }

      case 'mole': {
        // Mole is parented to faceGroup by default so it follows the mouth at a consistent distance.
        // Zero local offset in additive mode; retain legacy delta for socket_deltas_only compat.
        const dx = isAdditive
          ? 0
          : round2(sign * 0.52 * R * sinT - headBaseYawDx);
        const scaleX = isAdditive ? 1 : round2(1 - (1 - cosT) * 0.25);
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9: 'middle-center',
          curve: 'smoothstep',
          midRatio: 0.5,
          note: 'Sigue fielmente a la boca (faceGroup) conservando su distancia relativa al girar.',
        };
      }

      case 'sideHairRight':
      case 'sideHairLeft': {
        const isLeftAnatomical = slot === 'sideHairLeft';
        if (ang === 'fr') {
          const turningAway = isLeftAnatomical ? sign > 0 : sign < 0;
          return {
            dx: round2(sign * (turningAway ? 0.08 : 0.12) * R * sinT - headBaseYawDx),
            dy: 0,
            scaleX: relYawScale(round2(1 - (1 - cosT) * (turningAway ? 0.55 : 0.25))),
            scaleY: 1,
            rotation: 0,
            pivot9: isLeftAnatomical ? 'middle-left' : 'middle-right',
            curve: 'smoothstep',
            midRatio: 0.5,
            note: turningAway
              ? 'Mechón lateral se pliega suavemente hacia el contorno posterior (anclado al lado craneal).'
              : 'Mechón lateral acompaña el giro frontal manteniendo volumen legible.',
          };
        }
        return {
          dx: round2(sign * (isLeftAnatomical ? 0.16 : 0.08) * R * sinT - headBaseYawDx),
          dy: 0,
          scaleX: relYawScale(round2(1 - (1 - cosT) * (isLeftAnatomical ? 0.35 : 0.55))),
          scaleY: 1,
          rotation: 0,
          pivot9: isLeftAnatomical ? 'middle-left' : 'middle-right',
          curve: 'smoothstep',
          midRatio: 0.5,
          note: isLeftAnatomical
            ? 'Mechón lateral cercano (izquierdo en 3/4): paralaje extra suave y escorzo leve.'
            : 'Mechón lateral lejano (derecho en 3/4): se recoge con mayor escorzo en el borde.',
        };
      }
      case 'blush':
      case 'sweatDrop':
      case 'angerVein':
        return {
          ...NEUTRAL_TRANSFORM,
          pivot9: 'middle-center',
          note: 'Hereda el movimiento de su padre en la jerarquía; ajusta ΔX/ΔY si deseas paralaje extra.',
        };
      case 'foreheadShadow':
        return {
          dx: isAdditive ? round2(sign * 0.04 * R * sinT) : round2(sign * 0.08 * R * sinT),
          dy: 0,
          scaleX: 1,
          scaleY: 1,
          rotation: 0,
          pivot9: 'top-center',
          curve: 'smoothstep',
          midRatio: 0.5,
          note: 'Sombra de frente acompaña suavemente el giro del flequillo sin salirse del cráneo.',
        };
      case 'neckShadow':
        return {
          dx: round2(sign * 0.1 * R * sinT),
          dy: 0,
          scaleX: ang === 'fr' ? 0.98 : sign > 0 ? 1.04 : 0.95,
          scaleY: 1,
          rotation: 0,
          pivot9: 'top-center',
          curve: 'smoothstep',
          midRatio: 0.5,
          note: 'Sombra bajo la mandíbula se desplaza suavemente siguiendo el giro horizontal de la cabeza.',
        };

      case 'nose': {
        const noseOffset = noseBox.w * cYaw.noseTipOffsetFrac;
        const dx = round2(sign * (cYaw.noseShiftZ * R * sinT + noseOffset) - headBaseYawDx);
        return {
          dx,
          dy: 0,
          scaleX: 1,
          scaleY: 1,
          rotation: 0,
          pivot9: 'top-center',
          curve: 'smoothstep',
          midRatio: 0.5,
          note: 'Nariz con mayor radio Z: supera el recorrido del plano facial anclada al puente nasal sin ensancharse.',
        };
      }

      case 'farEye': {
        if (ang === 'fr') {
          const dx = round2(sign * cYaw.farEyeFrontalShiftZ * R * sinT - headBaseYawDx);
          const compressing = sign < 0;
          return {
            dx,
            dy: 0,
            scaleX: compressing ? 0.87 : 1.03,
            scaleY: 1,
            rotation: 0,
            pivot9: compressing ? 'middle-right' : 'middle-left',
            curve: 'smoothstep',
            midRatio: 0.5,
            note: 'Escorzo simétrico del ojo derecho según dirección del giro frontal.',
          };
        }
        const baseRatio = Math.min(
          1.32,
          Math.max(1.12, nearEyeBox.w / Math.max(1, farEyeBox.w))
        );
        const dx = round2(
          sign * (extreme === 'plus1' ? cYaw.farEyeQ3PlusZ : cYaw.farEyeQ3MinusZ) * R * sinT -
            headBaseYawDx
        );
        const scaleX =
          extreme === 'plus1'
            ? round2(Math.min(1.25, 1 + (baseRatio - 1) * 0.68))
            : round2(0.74);
        const pivot9: Pivot9 = extreme === 'plus1' ? 'middle-right' : 'middle-left';
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9,
          curve: 'smoothstep',
          midRatio: 0.5,
          note:
            extreme === 'plus1'
              ? `Ensancha (${round2(scaleX * 100)}%) proporcionalmente a la relación ocular (${round2(baseRatio)}×).`
              : 'Se comprime al girar hacia perfil manteniendo el borde externo como ancla.',
        };
      }

      case 'nearEye': {
        const dx = round2(sign * cYaw.nearEyeShiftZ * R * sinT - headBaseYawDx);
        const scaleX =
          ang === 'fr'
            ? sign > 0
              ? 0.87
              : 1.03
            : relYawScale(round2(1 - (1 - cosT) * cYaw.nearEyeCompressFactor));
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9: ang === 'fr' ? (sign > 0 ? 'middle-left' : 'middle-right') : 'middle-center',
          curve: 'smoothstep',
          midRatio: 0.5,
          note: 'Ojo cercano conserva proporción estable en 3/4 o comprime al acercarse al borde en vista frontal.',
        };
      }

      case 'farBrow': {
        const eyeT = suggestHeadLayerTransformBase(bundle, ang, 'yaw', extreme, 'farEye');
        return {
          ...eyeT,
          scaleX: round2(1 + (eyeT.scaleX - 1) * 0.8),
          rotation: ang === 'q3' ? round2(-sign * 1.4) : 0,
          note: 'Ceja lejana sigue la anchura y arco del ojo lejano.',
        };
      }

      case 'nearBrow': {
        const eyeT = suggestHeadLayerTransformBase(bundle, ang, 'yaw', extreme, 'nearEye');
        return {
          ...eyeT,
          scaleX: round2(1 + (eyeT.scaleX - 1) * 0.8),
          note: 'Ceja cercana acompaña la curvatura superior de la frente con amortiguación simétrica (0.8×).',
        };
      }

      case 'neck': {
        return {
          dx: round2(sign * cYaw.neckShiftFrac * R),
          dy: 0,
          scaleX: 1,
          scaleY: 1,
          rotation: 0,
          pivot9: 'bottom-center',
          curve: 'linear',
          midRatio: 0.5,
          note: 'Eje cervical estable con traslación proporcional mínima.',
        };
      }
    }
  }

  // Vertical Pitch (-1 = up, +1 = down) — Symmetric spherical pitch without lateral tilt or horizontal warp
  const pitchRad =
    ((ang === 'fr' ? cPitch.angleDegFront : cPitch.angleDegOther) * Math.PI) / 180;
  const sinP = Math.sin(pitchRad);
  const cosP = Math.cos(pitchRad);
  const up = extreme === 'minus1';
  const isBackView = ang === 'back34' || ang === 'back0';
  const headBasePitchDy = isAdditive ? round2(sign * cPitch.headBaseShiftZ * Rv * sinP) : 0;
  const headBasePitchScaleY = isAdditive ? round2(cosP * 0.99) : 1;
  const relPitchScaleY = (targetScaleY: number, cap = 1) =>
    isAdditive && headBasePitchScaleY > 0.01
      ? round2(Math.min(cap, targetScaleY / headBasePitchScaleY))
      : targetScaleY;

  switch (slot) {
    case 'backHair':
      return {
        dx: 0,
        dy: round2(-sign * cPitch.backHairShiftZ * Rv * sinP - headBasePitchDy),
        scaleX: 1,
        scaleY: relPitchScaleY(isBackView ? round2(cosP * 0.97) : round2(cosP * 0.99)),
        rotation: 0,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: isBackView
          ? 'Contramovimiento vertical simétrico del cabello trasero anclado en la coronilla.'
          : 'Contramovimiento esférico simétrico del cabello trasero (hereda escorzo vertical de Head-Base).',
      };
    case 'farEar':
    case 'nearEar': {
      const isSymView = ang === 'fr' || ang === 'back0';
      const earRot = isSymView
        ? round2((slot === 'farEar' ? -1 : 1) * sign * 1.5)
        : round2(sign * 1.0);
      return {
        dx: 0,
        dy: round2(-sign * cPitch.earShiftZ * Rv * sinP - headBasePitchDy),
        scaleX: 1,
        scaleY: relPitchScaleY(round2(1 - (1 - cosP) * cPitch.earCompressFactor)),
        rotation: earRot,
        pivot9: slot === 'farEar' ? 'middle-right' : 'middle-left',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Contramovimiento esférico e inclinación sutil de orejas respecto a Head-Base.',
      };
    }
    case 'headBase':
      return {
        dx: 0,
        dy: round2(sign * cPitch.headBaseShiftZ * Rv * sinP),
        scaleX: 1,
        scaleY: round2(cosP * 0.99),
        rotation: 0,
        pivot9: 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Escorzo vertical anclado en la base craneal (unión con el cuello) sin despegarse.',
      };
    case 'frontHair':
    case 'middleLock':
      return {
        dx: 0,
        dy: round2(sign * cPitch.hairShiftZ * Rv * sinP - headBasePitchDy),
        scaleX: 1,
        scaleY: relPitchScaleY(round2(cosP * 0.96), 0.99),
        rotation: 0,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Desplazamiento vertical y escorzo relativo del flequillo anclado en la coronilla.',
      };
    case 'sideHairRight':
    case 'sideHairLeft': {
      const isSymView = ang === 'fr' || ang === 'back0';
      const sideHairRot = isSymView
        ? round2((slot === 'sideHairRight' ? 1 : -1) * sign * 1.4)
        : round2(sign * 1.1);
      return {
        dx: 0,
        dy: round2(sign * (isAdditive ? 0.32 : 0.25) * Rv * sinP - headBasePitchDy),
        scaleX: 1,
        scaleY: relPitchScaleY(round2(cosP * 0.98)),
        rotation: sideHairRot,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Mechones laterales acompañan el recorrido vertical con caída sutil por gravedad.',
      };
    }
    case 'nose':
      return {
        dx: 0,
        dy: round2(sign * cPitch.noseShiftZ * Rv * sinP - headBasePitchDy),
        scaleX: 1,
        scaleY: relPitchScaleY(round2(cosP * 0.96), 0.99),
        rotation: 0,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Paralaje vertical simétrico de la nariz anclada al puente nasal.',
      };
    case 'faceGroup':
      return {
        dx: 0,
        dy: round2(sign * cPitch.faceGroupShiftZ * Rv * sinP - headBasePitchDy),
        scaleX: 1,
        scaleY: relPitchScaleY(round2(cosP * 0.96), 0.99),
        rotation: 0,
        pivot9: 'middle-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Boca y mentón recorren verticalmente el rostro de forma simétrica sobre Head-Base.',
      };
    case 'faceHair':
      return {
        dx: 0,
        dy: round2(sign * (isAdditive ? 0.3 : 0.22) * Rv * sinP - headBasePitchDy),
        scaleX: 1,
        scaleY: relPitchScaleY(round2(cosP * 0.98)),
        rotation: 0,
        pivot9: 'middle-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Anclado a la mandíbula de la cabeza base con seguimiento vertical simétrico.',
      };
    case 'mole':
      return {
        dx: 0,
        dy: isAdditive ? 0 : round2(sign * 0.48 * Rv * sinP - headBasePitchDy),
        scaleX: 1,
        scaleY: isAdditive ? 1 : relPitchScaleY(round2(cosP * 0.98)),
        rotation: 0,
        pivot9: 'middle-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Sigue por defecto a la boca (faceGroup) al inclinar arriba o abajo.',
      };
    case 'farEye':
    case 'nearEye':
      return {
        dx: 0,
        dy: round2(sign * cPitch.eyeBrowShiftZ * Rv * sinP - headBasePitchDy),
        scaleX: 1,
        scaleY: relPitchScaleY(round2(1 - (1 - cosP) * cPitch.eyeBrowCompressFactor), 0.98),
        rotation: 0,
        pivot9: 'middle-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Ojos se escorzan verticalmente de forma simétrica entre mirar arriba y abajo.',
      };
    case 'farBrow':
    case 'nearBrow':
      return {
        dx: 0,
        dy: round2(sign * cPitch.eyeBrowShiftZ * 1.12 * Rv * sinP - headBasePitchDy),
        scaleX: 1,
        scaleY: relPitchScaleY(round2(1 - (1 - cosP) * cPitch.eyeBrowCompressFactor), 0.98),
        rotation: 0,
        pivot9: 'middle-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Cejas con recorrido vertical simétrico mayor al ojo para comprimir el arco superior.',
      };
    case 'neck':
      return {
        dx: 0,
        dy: round2(sign * cPitch.neckShiftFrac * Rv),
        scaleX: 1,
        scaleY: up ? 1.04 : 0.96,
        rotation: 0,
        pivot9: 'bottom-center',
        curve: 'linear',
        midRatio: 0.5,
        note: 'El cuello se descubre suavemente al mirar arriba y se comprime bajo el mentón al mirar abajo.',
      };
    case 'neckShadow':
      return {
        dx: 0,
        dy: round2(up ? -0.26 * Rv * sinP : 0.34 * Rv * sinP),
        scaleX: 1,
        scaleY: up ? 0.88 : 1.08,
        rotation: 0,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: up
          ? 'Al mirar arriba (−1), la sombra bajo la mandíbula sube y se recoge iluminando el cuello.'
          : 'Al mirar abajo (+1), la sombra bajo la mandíbula baja y se expande cubriendo más cuello.',
      };
    case 'foreheadShadow':
      return {
        dx: 0,
        dy: round2(
          (up ? -0.22 * Rv * sinP : 0.28 * Rv * sinP) - (isAdditive ? headBasePitchDy : 0)
        ),
        scaleX: 1,
        scaleY: up ? 0.92 : 1.05,
        rotation: 0,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: up
          ? 'Al mirar arriba (−1), la sombra bajo el flequillo sube y se recoge despejando la frente.'
          : 'Al mirar abajo (+1), la sombra bajo el flequillo baja y se expande cubriendo más frente (recortada a headBase).',
      };
    default:
      return {
        ...NEUTRAL_TRANSFORM,
        pivot9: 'middle-center',
        note: 'Hereda la inclinación de su padre en la jerarquía; añade ΔY si requieres ajuste fino.',
      };
  }
}

export function suggestBodyLayerTransform(
  bundle: RigAssetBundle,
  extreme: KeyExtreme,
  slot: BodySlotId,
  ang: HeadAngle = 'q3'
): LayerKeyTransform {
  if (extreme === 'zero') {
    return {
      ...NEUTRAL_TRANSFORM,
      pivot9:
        slot === 'torso' || slot === 'torsoShadow' || slot === 'neckBody' || slot === 'shirtBack'
          ? 'bottom-center'
          : slot === 'armRight'
            ? 'top-right'
            : slot === 'armLeft'
              ? 'top-left'
              : slot === 'legs'
                ? 'top-center'
                : 'middle-center',
      note: 'Pose neutra corporal (0): posición base de descanso entre −1 y +1.',
    };
  }
  const sign = extreme === 'plus1' ? 1 : -1;
  const props = getRigReferenceProportions(bundle, ang);
  const torsoR = props.torsoR;
  const cBody = TURN_ROLE_COEFFICIENTS.body;
  const rad = (cBody.angleDeg * Math.PI) / 180;
  const sinT = Math.sin(rad);
  const isSymmetricView = ang === 'fr' || ang === 'back0';
  const isAngledView = ang === 'q3' || ang === 'back34';
  const surfaceSign = ang === 'back34' || ang === 'back0' ? -sign : sign;

  const pfx = getViewPrefix(ang);
  const torsoNode =
    bundle.nodes[`${pfx}/Body/Torso/Base`] ||
    bundle.nodes['Body/Torso/Base'] ||
    bundle.nodes['Shared/Body/Torso/Base'];

  const torsoScaleX = isSymmetricView
    ? 0.92
    : isAngledView
      ? extreme === 'plus1'
        ? 0.93
        : 0.91
      : 0.93;

  // Pivote desplazado al lado opuesto al giro (bottom-left al girar hacia derecha +1; bottom-right en -1)
  // más desplazamiento coherente hacia la dirección del giro para que el centro del pecho gire
  // en el mismo sentido que la cabeza sin desfasar el borde trasero ni los hombros.
  const pivotSide: Pivot9 = extreme === 'plus1' ? 'bottom-left' : 'bottom-right';
  const torsoRefW = Math.max(140, torsoNode?.w || torsoR * 2);
  const torsoDx = round2(sign * torsoRefW * 0.082);
  const torsoLeftEdgeDx =
    extreme === 'plus1' ? torsoDx : round2(torsoDx + (1 - torsoScaleX) * torsoRefW);
  const torsoRightEdgeDx =
    extreme === 'plus1' ? round2(torsoDx - (1 - torsoScaleX) * torsoRefW) : torsoDx;

  const isAdditive = bundle.rigDefinition?.hierarchyCompensation !== 'socket_deltas_only';

  switch (slot) {
    case 'torso': {
      return {
        dx: torsoDx,
        dy: 0,
        scaleX: torsoScaleX,
        scaleY: 1,
        rotation: 0,
        pivot9: pivotSide,
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Torso cilíndrico: pivote en el borde opuesto al giro, compresión horizontal leve y desplazamiento coherente con la cabeza.',
      };
    }
    case 'torsoShadow':
      return {
        dx: round2(-surfaceSign * cBody.torsoShadowShiftZ * torsoR * sinT) || 0,
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        pivot9: 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Contramovimiento horizontal sutil envolviendo la curvatura del torso (recortada a su silueta).',
      };
    case 'armRight': {
      const recedes = sign < 0;
      const dx = isAdditive
        ? recedes
          ? round2(0.075 * torsoR)
          : round2(0.045 * torsoR)
        : recedes
          ? round2(torsoLeftEdgeDx + 0.075 * torsoR)
          : round2(torsoLeftEdgeDx + 0.045 * torsoR);
      return {
        dx,
        dy: 0,
        scaleX: recedes ? 0.89 : 1.03,
        scaleY: 1,
        rotation: 0,
        pivot9: 'top-right',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: recedes
          ? 'Brazo derecho retrocede detrás del borde del torso y se comprime ligeramente en X (sin heredarse el squash del pecho).'
          : 'Brazo derecho avanza hacia el centro/frente acompañando el hombro del torso.',
      };
    }
    case 'armLeft': {
      const recedes = sign > 0;
      const dx = isAdditive
        ? recedes
          ? round2(-0.075 * torsoR)
          : round2(-0.045 * torsoR)
        : recedes
          ? round2(torsoRightEdgeDx - 0.075 * torsoR)
          : round2(torsoRightEdgeDx - 0.045 * torsoR);
      return {
        dx,
        dy: 0,
        scaleX: recedes ? 0.89 : 1.03,
        scaleY: 1,
        rotation: 0,
        pivot9: 'top-left',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: recedes
          ? 'Brazo izquierdo retrocede detrás del borde del torso y se comprime ligeramente en X (sin heredarse el squash del pecho).'
          : 'Brazo izquierdo avanza hacia el centro/frente acompañando el hombro del torso.',
      };
    }
    case 'legs':
      return {
        dx: torsoDx,
        dy: 0,
        scaleX: torsoScaleX,
        scaleY: 1,
        rotation: 0,
        pivot9: extreme === 'plus1' ? 'top-left' : 'top-right',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Piernas y cadera acompañan el pivote y compresión horizontal del torso sin sobresalir.',
      };
    case 'legRight':
    case 'legLeft': {
      const isRight = slot === 'legRight';
      const recedes = isRight ? sign < 0 : sign > 0;
      return {
        dx: round2(torsoDx + (isRight ? 1 : -1) * (recedes ? 0.035 : 0.02) * torsoR),
        dy: 0,
        scaleX: recedes ? Math.max(0.84, torsoScaleX - 0.04) : torsoScaleX,
        scaleY: 1,
        rotation: 0,
        pivot9: isRight ? 'top-right' : 'top-left',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Pierna individual acompaña el giro con paralaje y escorzo relativo respecto a la cadera.',
      };
    }
    case 'neckBody': {
      const neckBodyScaleX = Math.min(torsoScaleX + 0.01, 0.94);
      return {
        dx: isAdditive
          ? round2(surfaceSign * cBody.neckBodyShiftFracW * torsoR)
          : round2(sign * torsoR * 0.048 + surfaceSign * cBody.neckBodyShiftFracW * torsoR),
        dy: 0,
        scaleX: neckBodyScaleX,
        scaleY: 1,
        rotation: 0,
        pivot9: 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Cuello de camisa delantero acompaña las clavículas sobre el torso sin despegarse.',
      };
    }
    case 'shirtBack': {
      const shirtBackScaleX = Math.min(torsoScaleX, 0.92);
      return {
        dx: isAdditive
          ? round2(-surfaceSign * cBody.neckBodyShiftFracW * 0.5 * torsoR)
          : round2(sign * torsoR * 0.04),
        dy: 0,
        scaleX: shirtBackScaleX,
        scaleY: 1,
        rotation: 0,
        pivot9: 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Borde trasero de camisa comprime alineado al torso y clavículas.',
      };
    }
    case 'cloak':
      return {
        dx: round2(-sign * cBody.cloakShiftFracW * torsoR),
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Capa/chaqueta trasera reacciona en contramovimiento horizontal proporcional al giro del torso.',
      };
  }
}

export function suggestBodyYawNeckAdjust(
  bundle: RigAssetBundle,
  extreme: KeyExtreme,
  ang: HeadAngle = 'q3'
): { dx: number; scaleX: number; rotation: number } {
  if (extreme === 'zero') return { dx: 0, scaleX: 1, rotation: 0 };
  const sign = extreme === 'plus1' ? 1 : -1;
  const props = getRigReferenceProportions(bundle, ang);
  return {
    dx: round2(sign * props.torsoW * 0.012),
    scaleX: 0.97,
    rotation: 0,
  };
}

export interface BodyPitchPerspectiveParams {
  /** −1 cuando el personaje mira hacia la izquierda de pantalla (q3/profile/back34), 0 en frontal/trasera 0° */
  facingSign: number;
  /** Cambio relativo de ancho en la parte superior del torso (hombros) en +1 (la cintura queda clavada al 100%) */
  topScaleXDelta: number;
  /** Apertura sutil de pecho superior al inclinarse hacia atrás (−1) */
  topScaleXDeltaBack?: number;
  /** Desplazamiento horizontal del borde superior del torso como fracción de torsoW en +1 */
  topShiftFracW: number;
  /** Desplazamiento horizontal adicional del eje cervical (cuello + cabeza) como fracción de torsoW en +1 */
  spineArcDxFracW: number;
  /** Compresión/escorzo vertical del torso alrededor de la cintura (< 1 tanto adelante como atrás) */
  torsoScaleYFwd: number;
  torsoScaleYBack: number;
  /** Caída/tuck cervical adicional en cuello respecto a torsoH */
  cervicalDropFracH: number;
  /** Escorzo vertical relativo del cilindro cervical en +1 */
  cervicalScaleYDelta: number;
  /** Rotación cervical sutil (radianes positivos en sentido horario; se multiplica por facingSign) */
  cervicalRotRad: number;
}

/**
 * Parámetros compartidos entre el warp trapecial en renderer.ts y el auto-rig
 * de inclinación vertical corporal (bodyPitch) para garantizar alineación exacta
 * de cintura fija, hombros, brazos, cuello y solapas de camisa.
 */
export function getBodyPitchPerspectiveParams(ang: HeadAngle): BodyPitchPerspectiveParams {
  switch (ang) {
    case 'fr':
      return {
        facingSign: 0,
        topScaleXDelta: 0.085,
        topScaleXDeltaBack: 0.032,
        topShiftFracW: 0,
        spineArcDxFracW: 0,
        torsoScaleYFwd: 0.88,
        torsoScaleYBack: 0.95,
        cervicalDropFracH: 0.038,
        cervicalScaleYDelta: -0.09,
        cervicalRotRad: 0,
      };
    case 'q3':
      return {
        facingSign: -1,
        topScaleXDelta: 0.075,
        topScaleXDeltaBack: 0.028,
        topShiftFracW: 0.065,
        spineArcDxFracW: 0.075,
        torsoScaleYFwd: 0.89,
        torsoScaleYBack: 0.95,
        cervicalDropFracH: 0.036,
        cervicalScaleYDelta: -0.085,
        cervicalRotRad: 0.07,
      };
    case 'profile':
      return {
        facingSign: -1,
        topScaleXDelta: 0.04,
        topScaleXDeltaBack: 0.02,
        topShiftFracW: 0.12,
        spineArcDxFracW: 0.135,
        torsoScaleYFwd: 0.9,
        torsoScaleYBack: 0.96,
        cervicalDropFracH: 0.03,
        cervicalScaleYDelta: -0.07,
        cervicalRotRad: 0.12,
      };
    case 'back34':
      return {
        facingSign: -1,
        topScaleXDelta: -0.065,
        topScaleXDeltaBack: 0.015,
        topShiftFracW: 0.055,
        spineArcDxFracW: 0.062,
        torsoScaleYFwd: 0.9,
        torsoScaleYBack: 0.96,
        cervicalDropFracH: 0.032,
        cervicalScaleYDelta: -0.075,
        cervicalRotRad: 0.06,
      };
    case 'back0':
      return {
        facingSign: 0,
        topScaleXDelta: -0.07,
        topScaleXDeltaBack: 0.018,
        topShiftFracW: 0,
        spineArcDxFracW: 0,
        torsoScaleYFwd: 0.89,
        torsoScaleYBack: 0.95,
        cervicalDropFracH: 0.032,
        cervicalScaleYDelta: -0.075,
        cervicalRotRad: 0,
      };
  }
}

export function suggestBodyPitchLayerTransform(
  bundle: RigAssetBundle,
  extreme: KeyExtreme,
  slot: BodySlotId,
  ang: HeadAngle = 'q3'
): LayerKeyTransform {
  if (extreme === 'zero') {
    return {
      ...NEUTRAL_TRANSFORM,
      pivot9:
        slot === 'torso' || slot === 'torsoShadow' || slot === 'neckBody' || slot === 'shirtBack'
          ? 'bottom-center'
          : slot === 'armRight'
            ? 'top-right'
            : slot === 'armLeft'
              ? 'top-left'
              : slot === 'legs'
                ? 'top-center'
                : 'middle-center',
      note: 'Pose neutra corporal vertical (0): postura erguida sin inclinación.',
    };
  }

  const fwd = extreme === 'plus1';
  const sign = fwd ? 1 : -1;
  const pfx = getViewPrefix(ang);
  const props = getRigReferenceProportions(bundle, ang);
  const torsoNode =
    bundle.nodes[`${pfx}/Body/Torso/Base`] ||
    bundle.nodes['Body/Torso/Base'] ||
    bundle.nodes['Shared/Body/Torso/Base'];
  const torsoH = Math.max(180, torsoNode?.h || props.torsoR * 2.2);
  const torsoW = Math.max(140, torsoNode?.w || props.torsoR * 2);
  const torsoR = props.torsoR;

  const isAngled = ang === 'q3' || ang === 'back34';
  const isBack = ang === 'back34' || ang === 'back0';
  const params = getBodyPitchPerspectiveParams(ang);

  const torsoScaleY = fwd ? params.torsoScaleYFwd : params.torsoScaleYBack;
  const torsoShiftDy = fwd ? round2(0.014 * torsoH) : round2(-0.012 * torsoH);
  // Caída de hombros en inclinación +1 y ascenso sutil en inclinación −1
  const shoulderDropY = fwd
    ? round2((1 - torsoScaleY) * torsoH + torsoShiftDy)
    : round2(-0.022 * torsoH);
  const shoulderShiftX = round2(sign * params.facingSign * params.topShiftFracW * torsoW);
  const shoulderSpreadX = round2(sign * params.topScaleXDelta * torsoR * 0.68);

  // Follow-through rotacional de hombros (CW positivo): evita brazos rígidos como tablas
  const armRightRot = isSymmetricOrBackZero(ang)
    ? fwd
      ? -3.2
      : 2.6
    : fwd
      ? 2.8
      : -2.4;
  const armLeftRot = isSymmetricOrBackZero(ang)
    ? fwd
      ? 3.2
      : -2.6
    : fwd
      ? 3.6
      : -3.0;

  const isAdditive = bundle.rigDefinition?.hierarchyCompensation !== 'socket_deltas_only';

  switch (slot) {
    case 'legs':
    case 'legRight':
    case 'legLeft':
      return {
        dx: 0,
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        pivot9: slot === 'legRight' ? 'top-right' : slot === 'legLeft' ? 'top-left' : 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Piernas ancladas fijas al suelo/cadera: no giran ni bajan al inclinar el torso.',
      };
    case 'torso': {
      // Subtle gravity-aligned lean in angled views (facingSign = -1 -> CCW forward bow is negative deg).
      // Neck/head follow a subtle fraction and arms compensate gravity in renderer.ts;
      // collar (neckBody/shirtBack) inherits torso rotation automatically without double-tilting.
      const torsoRot =
        params.facingSign !== 0 ? round2(sign * params.facingSign * (fwd ? 2.2 : 1.6)) : 0;
      return {
        dx: 0,
        dy: torsoShiftDy,
        scaleX: 1,
        scaleY: torsoScaleY,
        rotation: torsoRot,
        pivot9: 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: fwd
          ? 'Inclinación adelante (+1): compresión vertical, asentamiento e inclinación sutil con cadera anclada.'
          : 'Pecho arriba (−1): escorzo vertical leve (<100%) con elevación y apertura superior del pecho.',
      };
    }
    case 'torsoShadow':
      return {
        dx: round2(shoulderShiftX * 0.42),
        dy: fwd
          ? round2((isBack ? -0.02 : 0.048) * torsoH)
          : round2(0.042 * torsoH),
        scaleX: round2(1 + (fwd ? params.topScaleXDelta : params.topScaleXDeltaBack ?? 0.025) * 0.35),
        scaleY: fwd ? (isBack ? 0.92 : 1.08) : 0.88,
        rotation: 0,
        pivot9: fwd ? 'top-center' : 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: fwd
          ? 'Sombra del pecho se profundiza bajo cuello y clavículas al inclinarse adelante.'
          : 'Sombra del pecho baja y se recoge hacia la base del torso al recibir más luz arriba.',
      };
    case 'armRight': {
      const scaleY = fwd ? (isAngled ? 0.94 : 0.92) : 0.97;
      const scaleX = isAdditive
        ? 1
        : round2(1 + (fwd ? params.topScaleXDelta : params.topScaleXDeltaBack ?? 0.025) * 0.28);
      const dy = isAdditive
        ? fwd
          ? round2(0.008 * torsoH)
          : round2(-0.006 * torsoH)
        : round2(shoulderDropY * (isAngled ? 0.92 : 1));
      const dx = isAdditive ? 0 : round2(shoulderShiftX - shoulderSpreadX);
      return {
        dx,
        dy,
        scaleX,
        scaleY,
        rotation: armRightRot,
        pivot9: 'top-right',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: fwd
          ? 'Brazo derecho hereda caída/perspectiva del hombro desde el torso y aporta escorzo + follow-through.'
          : 'Brazo derecho acompaña subida del hombro desde el torso y gira atrás por gravedad.',
      };
    }
    case 'armLeft': {
      const scaleY = fwd ? (isAngled ? 0.91 : 0.92) : 0.97;
      const scaleX = isAdditive
        ? 1
        : round2(1 + (fwd ? params.topScaleXDelta : params.topScaleXDeltaBack ?? 0.025) * 0.34);
      const dy = isAdditive
        ? fwd
          ? round2((isAngled ? 0.011 : 0.008) * torsoH)
          : round2(-0.006 * torsoH)
        : round2(shoulderDropY * (isAngled ? 1.05 : 1));
      const dx = isAdditive ? 0 : round2(shoulderShiftX + shoulderSpreadX);
      return {
        dx,
        dy,
        scaleX,
        scaleY,
        rotation: armLeftRot,
        pivot9: 'top-left',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: fwd
          ? 'Brazo izquierdo hereda caída/perspectiva del hombro desde el torso y aporta escorzo + follow-through.'
          : 'Brazo izquierdo acompaña subida del pecho desde el torso y cede atrás por gravedad.',
      };
    }
    case 'neckBody':
      return {
        dx: isAdditive ? 0 : shoulderShiftX,
        dy: round2((isBack ? -0.012 : isAdditive ? 0.018 : 0.024) * torsoH * sign),
        scaleX: round2(1 + sign * params.topScaleXDelta * 0.65),
        scaleY: fwd ? 0.9 : 0.96,
        rotation: 0,
        pivot9: 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Cuello de camisa delantero acompaña clavículas y compresión del pecho.',
      };
    case 'shirtBack':
      return {
        dx: isAdditive ? 0 : round2(shoulderShiftX * 0.85),
        dy: round2((isBack ? 0.024 : -0.036) * torsoH * sign),
        scaleX: round2(1 + sign * params.topScaleXDelta * 0.5),
        scaleY: fwd ? 0.94 : 0.97,
        rotation: 0,
        pivot9: 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Contramovimiento de solapa trasera detrás del cuello.',
      };
    case 'cloak':
      return {
        dx: isAdditive ? round2(-shoulderShiftX * 0.25) : round2(shoulderShiftX * 0.55),
        dy: isAdditive ? round2(-shoulderDropY * 0.25) : round2(shoulderDropY * 0.5),
        scaleX: isAdditive ? 1 : round2(1 + sign * params.topScaleXDelta * 0.35),
        scaleY: fwd ? 0.96 : 0.98,
        rotation: 0,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Capa/chaqueta trasera con contramovimiento suave.',
      };
  }
}

function isSymmetricOrBackZero(ang: HeadAngle): boolean {
  return ang === 'fr' || ang === 'back0';
}

export function suggestSingleSlotTransform(
  bundle: RigAssetBundle,
  ang: HeadAngle,
  axis: PoseAxis,
  extreme: KeyExtreme,
  slot: RigSlotId
): LayerKeyTransform {
  const customSlot = bundle.capabilities.customSlots.find((c) => c.id === slot);
  if (customSlot || (!(slot in HEAD_SLOT_META) && !(slot in BODY_SLOT_META))) {
    return {
      ...NEUTRAL_TRANSFORM,
      pivot9: customSlot?.defaultPivot9 || 'middle-center',
      note: customSlot
        ? `Slot personalizado adjunto a «${customSlot.parentSlotId}»: ya hereda su movimiento; añade ΔX/ΔY o escala para paralaje extra.`
        : 'Pose neutra base.',
    };
  }
  if (axis === 'body') {
    return suggestBodyLayerTransform(bundle, extreme, slot as BodySlotId, ang);
  }
  if (axis === 'bodyPitch') {
    return suggestBodyPitchLayerTransform(bundle, extreme, slot as BodySlotId, ang);
  }
  return suggestHeadLayerTransform(bundle, ang, axis, extreme, slot as HeadSlotId);
}

export interface TurnCalibrationPieceStatus {
  key: string;
  label: string;
  source: 'measured' | 'fallback';
  w: number;
  h: number;
  nodePath?: string;
  fallbackReason?: string;
}

export interface TurnCalibrationAuditReport {
  view: HeadAngle;
  canvasWidth: number;
  canvasHeight: number;
  measuredCount: number;
  fallbackCount: number;
  usesFallbacks: boolean;
  pieces: TurnCalibrationPieceStatus[];
}

function findMeasuredNode(
  bundle: RigAssetBundle,
  paths: string[]
): { path: string; x: number; y: number; w: number; h: number } | null {
  for (const p of paths) {
    const n = bundle.nodes[p];
    if (n && n.w > 0 && n.h > 0) {
      return { path: n.path || p, x: n.x, y: n.y, w: n.w, h: n.h };
    }
  }
  return null;
}

function findMeasuredEyeNode(
  bundle: RigAssetBundle,
  pfx: string,
  side: 'Right' | 'Left'
): { path: string; x: number; y: number; w: number; h: number } | null {
  const candidates = [
    `${pfx}/Face/Eyes/Open/${side}/Base`,
    `${pfx}/Face/Eyes/Open/${side}`,
  ];
  for (const st of bundle.capabilities.eyeStates) {
    candidates.push(`${pfx}/Face/Eyes/${st}/${side}/Base`, `${pfx}/Face/Eyes/${st}/${side}`);
  }
  const direct = findMeasuredNode(bundle, candidates);
  if (direct) return direct;
  const anyEye = Object.values(bundle.nodes).find(
    (n) =>
      n.path.startsWith(`${pfx}/Face/Eyes/`) &&
      (n.path.includes(`/${side}/`) || n.path.endsWith(`/${side}`)) &&
      !n.path.endsWith('__Shadow') &&
      !n.path.endsWith('__Line') &&
      n.w > 0 &&
      n.h > 0
  );
  return anyEye ? { path: anyEye.path, x: anyEye.x, y: anyEye.y, w: anyEye.w, h: anyEye.h } : null;
}

/**
 * Generates a load-time audit of which anatomical pieces used measured node bounds
 * versus proportional canvas/head fallbacks for the active view.
 */
export function buildTurnCalibrationReport(
  bundle: RigAssetBundle,
  ang: HeadAngle = 'q3'
): TurnCalibrationAuditReport {
  const pfx = getViewPrefix(ang);
  const props = getRigReferenceProportions(bundle, ang);
  const cw = Math.max(1, bundle.canvasWidth);
  const ch = Math.max(1, bundle.canvasHeight);

  const pieces: TurnCalibrationPieceStatus[] = [];
  const pushPiece = (
    key: string,
    label: string,
    node: { path: string; w: number; h: number } | null,
    fallbackW: number,
    fallbackH: number,
    fallbackReason: string
  ) => {
    if (node) {
      pieces.push({
        key,
        label,
        source: 'measured',
        w: round2(node.w),
        h: round2(node.h),
        nodePath: node.path,
      });
    } else {
      pieces.push({
        key,
        label,
        source: 'fallback',
        w: round2(fallbackW),
        h: round2(fallbackH),
        fallbackReason,
      });
    }
  };

  const headNode = findMeasuredNode(bundle, [`${pfx}/Head-Base`, 'Aren/Head-Base', 'Frt/Head-Base']);
  const headW = headNode ? headNode.w : props.headW;
  const headH = headNode ? headNode.h : props.headH;
  pushPiece(
    'headBase',
    'Cabeza base',
    headNode,
    props.headW,
    props.headH,
    `Sin ${pfx}/Head-Base; reserva proporcional al lienzo (${cw}×${ch}).`
  );

  const torsoNode = findMeasuredNode(bundle, [
    `${pfx}/Body/Torso/Base`,
    'Body/Torso/Base',
    'Shared/Body/Torso/Base',
  ]);
  pushPiece(
    'torso',
    'Torso base',
    torsoNode,
    props.torsoW,
    props.torsoH,
    `Sin ${pfx}/Body/Torso/Base; reserva proporcional al lienzo.`
  );

  pushPiece(
    'backHair',
    'Cabello trasero',
    findMeasuredNode(bundle, [`${pfx}/Back-Hair`]),
    headW * 1.2,
    headH * 1.35,
    `Sin ${pfx}/Back-Hair; escala proporcional a cabeza.`
  );
  pushPiece(
    'frontHair',
    'Cabello frontal',
    findMeasuredNode(bundle, [`${pfx}/Front-Hair`]),
    headW * 1.11,
    headH * 0.69,
    `Sin ${pfx}/Front-Hair; escala proporcional a cabeza.`
  );
  pushPiece(
    'middleLock',
    'Mechón central',
    findMeasuredNode(bundle, [`${pfx}/Middle-Lock`]),
    headW * 0.27,
    headH * TURN_ROLE_COEFFICIENTS.yaw.middleLockHeightRefRatio,
    `Sin ${pfx}/Middle-Lock; escala proporcional a cabeza.`
  );
  pushPiece(
    'nose',
    'Nariz',
    findMeasuredNode(bundle, [`${pfx}/Face/Nose`]),
    headW * 0.14,
    headH * 0.14,
    `Sin ${pfx}/Face/Nose; escala proporcional a cabeza.`
  );
  pushPiece(
    'farEye',
    'Ojo derecho',
    findMeasuredEyeNode(bundle, pfx, 'Right'),
    headW * 0.13,
    headH * 0.17,
    `Sin ojo derecho en ${pfx}/Face/Eyes; reserva proporcional a cabeza.`
  );
  pushPiece(
    'nearEye',
    'Ojo izquierdo',
    findMeasuredEyeNode(bundle, pfx, 'Left'),
    headW * 0.17,
    headH * 0.17,
    `Sin ojo izquierdo en ${pfx}/Face/Eyes; reserva proporcional a cabeza.`
  );
  pushPiece(
    'farEar',
    'Oreja derecha',
    findMeasuredNode(bundle, [`${pfx}/Right-Ear`]),
    headW * 0.14,
    headH * 0.26,
    `Sin ${pfx}/Right-Ear; solo se valida si existe capa real.`
  );
  pushPiece(
    'nearEar',
    'Oreja izquierda',
    findMeasuredNode(bundle, [`${pfx}/Left-Ear`]),
    headW * 0.14,
    headH * 0.26,
    `Sin ${pfx}/Left-Ear; solo se valida si existe capa real.`
  );
  pushPiece(
    'neck',
    'Cuello',
    findMeasuredNode(bundle, [
      `${pfx}/Neck/Base/Color`,
      `${pfx}/Neck/Base/Line`,
      'Shared/Neck/Base/Color',
      'Shared/Neck/Base/Line',
      'Aren/Neck/Base/Color',
    ]),
    headW * 0.42,
    headH * 0.35,
    'Sin capa de cuello; sin compensación cervical por centro medido.'
  );

  const measuredCount = pieces.filter((p) => p.source === 'measured').length;
  const fallbackCount = pieces.length - measuredCount;
  return {
    view: ang,
    canvasWidth: cw,
    canvasHeight: ch,
    measuredCount,
    fallbackCount,
    usesFallbacks: fallbackCount > 0,
    pieces,
  };
}

export type TurnInvariantWarningCode =
  | 'excessive_relative_delta'
  | 'eye_outside_head_contour'
  | 'eye_order_inverted'
  | 'ear_eye_inverted';

export interface TurnInvariantWarning {
  code: TurnInvariantWarningCode;
  slot: HeadSlotId;
  axis: 'yaw' | 'pitch';
  extreme: 'minus1' | 'plus1';
  message: string;
  clamped: boolean;
  respectedManual: boolean;
}

export interface TurnInvariantValidationResult {
  sanitizedMap: HeadKeyMap;
  warnings: TurnInvariantWarning[];
  clampedSlots: HeadSlotId[];
}

function projectRectWithTransform(
  box: PieceBoundsRect,
  t: LayerKeyTransform,
  parentShiftX = 0,
  parentShiftY = 0
): PieceBoundsRect {
  const pv = getPivotPointPx(box, t.pivot9);
  const left = pv.x + (box.x - pv.x) * t.scaleX + t.dx + parentShiftX;
  const right = pv.x + (box.x + box.w - pv.x) * t.scaleX + t.dx + parentShiftX;
  const top = pv.y + (box.y - pv.y) * t.scaleY + t.dy + parentShiftY;
  const bottom = pv.y + (box.y + box.h - pv.y) * t.scaleY + t.dy + parentShiftY;
  return {
    x: Math.min(left, right),
    y: Math.min(top, bottom),
    w: Math.abs(right - left),
    h: Math.abs(bottom - top),
  };
}

function getSlotMeasuredBoundsForValidation(
  bundle: RigAssetBundle,
  pfx: string,
  slot: HeadSlotId
): PieceBoundsRect | null {
  switch (slot) {
    case 'headBase':
      return findMeasuredNode(bundle, [`${pfx}/Head-Base`, 'Aren/Head-Base', 'Frt/Head-Base']);
    case 'backHair':
      return findMeasuredNode(bundle, [`${pfx}/Back-Hair`]);
    case 'frontHair':
      return findMeasuredNode(bundle, [`${pfx}/Front-Hair`]);
    case 'middleLock':
      return findMeasuredNode(bundle, [`${pfx}/Middle-Lock`]);
    case 'nose':
      return findMeasuredNode(bundle, [`${pfx}/Face/Nose`]);
    case 'farEye':
      return findMeasuredEyeNode(bundle, pfx, 'Right');
    case 'nearEye':
      return findMeasuredEyeNode(bundle, pfx, 'Left');
    case 'farEar':
      return findMeasuredNode(bundle, [`${pfx}/Right-Ear`]);
    case 'nearEar':
      return findMeasuredNode(bundle, [`${pfx}/Left-Ear`]);
    default:
      return null;
  }
}

/**
 * Validates a head turn keyframe against Pose-0 geometric invariants (relative bounds,
 * eye-to-head contour containment, eye-to-eye order, and ear-to-eye separation).
 * Automated transforms are clamped safely; transforms with `editedManually: true`
 * are warned only and NEVER modified.
 */
export function validateTurnPose0Invariants(
  bundle: RigAssetBundle,
  ang: HeadAngle,
  axis: 'yaw' | 'pitch',
  extreme: KeyExtreme,
  poseMap: HeadKeyMap
): TurnInvariantValidationResult {
  const sanitizedMap = { ...poseMap } as HeadKeyMap;
  const warnings: TurnInvariantWarning[] = [];
  const clampedSet = new Set<HeadSlotId>();

  if (extreme === 'zero') {
    return { sanitizedMap, warnings, clampedSlots: [] };
  }

  const pfx = getViewPrefix(ang);
  const props = getRigReferenceProportions(bundle, ang);
  const headBox = findMeasuredNode(bundle, [`${pfx}/Head-Base`, 'Aren/Head-Base', 'Frt/Head-Base']);
  const refHeadW = Math.max(1, headBox?.w ?? props.headW);
  const refHeadH = Math.max(1, headBox?.h ?? props.headH);

  // 1. Relative delta clamping against TURN_ROLE_COEFFICIENTS.aiClampBounds
  for (const slot of Object.keys(sanitizedMap) as HeadSlotId[]) {
    const t = sanitizedMap[slot];
    if (!t) continue;
    const slotBox = getSlotMeasuredBoundsForValidation(bundle, pfx, slot) ?? {
      x: 0,
      y: 0,
      w: refHeadW,
      h: refHeadH,
    };
    const res = clampRelativeTransformToPiece(t, slotBox, { headW: refHeadW, headH: refHeadH });
    if (res.clampedFields.length > 0) {
      if (t.editedManually) {
        warnings.push({
          code: 'excessive_relative_delta',
          slot,
          axis,
          extreme,
          message: `«${slot}» supera los límites relativos seguros (${res.clampedFields.join(', ')}), respetado por edición manual.`,
          clamped: false,
          respectedManual: true,
        });
      } else {
        sanitizedMap[slot] = { ...t, ...res.transform };
        clampedSet.add(slot);
        warnings.push({
          code: 'excessive_relative_delta',
          slot,
          axis,
          extreme,
          message: `«${slot}» fue limitado automáticamente (${res.clampedFields.join(', ')}) según proporciones de cabeza.`,
          clamped: true,
          respectedManual: false,
        });
      }
    }
  }

  // Geometric invariants require measured headBase bounds
  if (!headBox) {
    return { sanitizedMap, warnings, clampedSlots: Array.from(clampedSet) };
  }

  const headT = sanitizedMap.headBase ?? NEUTRAL_TRANSFORM;
  const projHead = projectRectWithTransform(headBox, headT);
  const headShiftX = projHead.x + projHead.w * 0.5 - (headBox.x + headBox.w * 0.5);
  const headShiftY = projHead.y + projHead.h * 0.5 - (headBox.y + headBox.h * 0.5);

  const farEyeBox = findMeasuredEyeNode(bundle, pfx, 'Right');
  const nearEyeBox = findMeasuredEyeNode(bundle, pfx, 'Left');
  const farEarBox = findMeasuredNode(bundle, [`${pfx}/Right-Ear`]);
  const nearEarBox = findMeasuredNode(bundle, [`${pfx}/Left-Ear`]);

  // Helper to apply safe horizontal/vertical center clamp to a child slot
  const clampChildCenterX = (slot: HeadSlotId, box: PieceBoundsRect, minCx: number, maxCx: number): boolean => {
    const t = sanitizedMap[slot];
    if (!t) return false;
    const proj = projectRectWithTransform(box, t, headShiftX, headShiftY);
    const cx = proj.x + proj.w * 0.5;
    if (cx >= minCx - 1e-3 && cx <= maxCx + 1e-3) return false;
    if (t.editedManually) return true;
    const targetCx = Math.max(minCx, Math.min(maxCx, cx));
    sanitizedMap[slot] = { ...t, dx: round2(t.dx + (targetCx - cx)) };
    clampedSet.add(slot);
    return true;
  };

  const clampChildCenterY = (slot: HeadSlotId, box: PieceBoundsRect, minCy: number, maxCy: number): boolean => {
    const t = sanitizedMap[slot];
    if (!t) return false;
    const proj = projectRectWithTransform(box, t, headShiftX, headShiftY);
    const cy = proj.y + proj.h * 0.5;
    if (cy >= minCy - 1e-3 && cy <= maxCy + 1e-3) return false;
    if (t.editedManually) return true;
    const targetCy = Math.max(minCy, Math.min(maxCy, cy));
    sanitizedMap[slot] = { ...t, dy: round2(t.dy + (targetCy - cy)) };
    clampedSet.add(slot);
    return true;
  };

  // 2. Eye inside head contour
  const marginX = refHeadW * 0.04;
  const marginY = refHeadH * 0.04;
  const eyeEntries: Array<{ slot: 'farEye' | 'nearEye'; box: PieceBoundsRect; label: string }> = [];
  if (farEyeBox) eyeEntries.push({ slot: 'farEye', box: farEyeBox, label: 'Ojo derecho' });
  if (nearEyeBox) eyeEntries.push({ slot: 'nearEye', box: nearEyeBox, label: 'Ojo izquierdo' });

  for (const { slot, box, label } of eyeEntries) {
    const t = sanitizedMap[slot];
    if (!t) continue;
    if (axis === 'yaw') {
      const p0Cx = box.x + box.w * 0.5;
      if (p0Cx < headBox.x || p0Cx > headBox.x + headBox.w) continue;
      const minCx = projHead.x + marginX;
      const maxCx = projHead.x + projHead.w - marginX;
      const proj = projectRectWithTransform(box, t, headShiftX, headShiftY);
      const cx = proj.x + proj.w * 0.5;
      if (cx < minCx || cx > maxCx) {
        const hit = clampChildCenterX(slot, box, minCx, maxCx);
        if (hit) {
          warnings.push({
            code: 'eye_outside_head_contour',
            slot,
            axis,
            extreme,
            message: t.editedManually
              ? `${label} sale del contorno craneal en ${extreme === 'plus1' ? '+1' : '−1'} (edición manual respetada).`
              : `${label} se limitó para no salir del contorno de la cabeza.`,
            clamped: !t.editedManually,
            respectedManual: Boolean(t.editedManually),
          });
        }
      }
    } else {
      const p0Cy = box.y + box.h * 0.5;
      if (p0Cy < headBox.y || p0Cy > headBox.y + headBox.h) continue;
      const minCy = projHead.y + marginY;
      const maxCy = projHead.y + projHead.h - marginY;
      const proj = projectRectWithTransform(box, t, headShiftX, headShiftY);
      const cy = proj.y + proj.h * 0.5;
      if (cy < minCy || cy > maxCy) {
        const hit = clampChildCenterY(slot, box, minCy, maxCy);
        if (hit) {
          warnings.push({
            code: 'eye_outside_head_contour',
            slot,
            axis,
            extreme,
            message: t.editedManually
              ? `${label} sale del límite vertical craneal en ${extreme === 'plus1' ? '+1' : '−1'} (edición manual respetada).`
              : `${label} se limitó para mantenerse dentro de la silueta vertical.`,
            clamped: !t.editedManually,
            respectedManual: Boolean(t.editedManually),
          });
        }
      }
    }
  }

  // 3. Eye-to-eye order & minimum separation (yaw only)
  if (axis === 'yaw' && farEyeBox && nearEyeBox) {
    const p0FarCx = farEyeBox.x + farEyeBox.w * 0.5;
    const p0NearCx = nearEyeBox.x + nearEyeBox.w * 0.5;
    const p0Dist = Math.abs(p0NearCx - p0FarCx);
    const p0Sign = Math.sign(p0NearCx - p0FarCx);
    if (p0Sign !== 0 && p0Dist > Math.max(4, refHeadW * 0.05)) {
      const minSep = p0Dist * 0.3;
      const fT = sanitizedMap.farEye ?? NEUTRAL_TRANSFORM;
      const nT = sanitizedMap.nearEye ?? NEUTRAL_TRANSFORM;
      const fProj = projectRectWithTransform(farEyeBox, fT, headShiftX, headShiftY);
      const nProj = projectRectWithTransform(nearEyeBox, nT, headShiftX, headShiftY);
      const curSigned = (nProj.x + nProj.w * 0.5 - (fProj.x + fProj.w * 0.5)) * p0Sign;
      if (curSigned < minSep) {
        const deficit = minSep - curSigned;
        const canMoveFar = !fT.editedManually;
        const canMoveNear = !nT.editedManually;
        if (canMoveFar && canMoveNear) {
          sanitizedMap.farEye = { ...fT, dx: round2(fT.dx - p0Sign * deficit * 0.5) };
          sanitizedMap.nearEye = { ...nT, dx: round2(nT.dx + p0Sign * deficit * 0.5) };
          clampedSet.add('farEye');
          clampedSet.add('nearEye');
          warnings.push({
            code: 'eye_order_inverted',
            slot: 'farEye',
            axis,
            extreme,
            message: 'Separación entre ojos ajustada automáticamente para evitar cruce o colapso respecto a pose 0.',
            clamped: true,
            respectedManual: false,
          });
        } else if (canMoveFar) {
          sanitizedMap.farEye = { ...fT, dx: round2(fT.dx - p0Sign * deficit) };
          clampedSet.add('farEye');
          warnings.push({
            code: 'eye_order_inverted',
            slot: 'farEye',
            axis,
            extreme,
            message: 'Ojo derecho ajustado para mantener separación mínima respecto al ojo izquierdo (manual).',
            clamped: true,
            respectedManual: true,
          });
        } else if (canMoveNear) {
          sanitizedMap.nearEye = { ...nT, dx: round2(nT.dx + p0Sign * deficit) };
          clampedSet.add('nearEye');
          warnings.push({
            code: 'eye_order_inverted',
            slot: 'nearEye',
            axis,
            extreme,
            message: 'Ojo izquierdo ajustado para mantener separación mínima respecto al ojo derecho (manual).',
            clamped: true,
            respectedManual: true,
          });
        } else {
          warnings.push({
            code: 'eye_order_inverted',
            slot: 'farEye',
            axis,
            extreme,
            message: 'Los ojos se cruzan o comprimen bajo el mínimo de pose 0 (edición manual respetada).',
            clamped: false,
            respectedManual: true,
          });
        }
      }
    }
  }

  // 4. Ear-to-eye relative side preservation (yaw only)
  if (axis === 'yaw') {
    const earPairs: Array<{
      earSlot: 'farEar' | 'nearEar';
      earLabel: string;
      earBox: PieceBoundsRect | null;
      eyeSlot: 'farEye' | 'nearEye';
      eyeBox: PieceBoundsRect | null;
    }> = [
      { earSlot: 'farEar', earLabel: 'Oreja derecha', earBox: farEarBox, eyeSlot: 'farEye', eyeBox: farEyeBox },
      { earSlot: 'nearEar', earLabel: 'Oreja izquierda', earBox: nearEarBox, eyeSlot: 'nearEye', eyeBox: nearEyeBox },
    ];
    for (const pair of earPairs) {
      if (!pair.earBox || !pair.eyeBox) continue;
      const p0EarCx = pair.earBox.x + pair.earBox.w * 0.5;
      const p0EyeCx = pair.eyeBox.x + pair.eyeBox.w * 0.5;
      const p0Diff = p0EarCx - p0EyeCx;
      const p0Sign = Math.sign(p0Diff);
      const p0Dist = Math.abs(p0Diff);
      if (p0Sign === 0 || p0Dist < Math.max(6, pair.eyeBox.w * 0.25)) continue;

      const earT = sanitizedMap[pair.earSlot];
      const eyeT = sanitizedMap[pair.eyeSlot];
      if (!earT || !eyeT) continue;
      const earProj = projectRectWithTransform(pair.earBox, earT, headShiftX, headShiftY);
      const eyeProj = projectRectWithTransform(pair.eyeBox, eyeT, headShiftX, headShiftY);
      const minGap = p0Dist * 0.1;
      const curSigned = (earProj.x + earProj.w * 0.5 - (eyeProj.x + eyeProj.w * 0.5)) * p0Sign;
      if (curSigned < minGap) {
        if (earT.editedManually) {
          warnings.push({
            code: 'ear_eye_inverted',
            slot: pair.earSlot,
            axis,
            extreme,
            message: `${pair.earLabel} cruza la posición de su ojo respecto a pose 0 (edición manual respetada).`,
            clamped: false,
            respectedManual: true,
          });
        } else {
          const shift = (minGap - curSigned) * p0Sign;
          sanitizedMap[pair.earSlot] = { ...earT, dx: round2(earT.dx + shift) };
          clampedSet.add(pair.earSlot);
          warnings.push({
            code: 'ear_eye_inverted',
            slot: pair.earSlot,
            axis,
            extreme,
            message: `${pair.earLabel} limitada automáticamente para no cruzar la posición de su ojo.`,
            clamped: true,
            respectedManual: false,
          });
        }
      }
    }
  }

  return { sanitizedMap, warnings, clampedSlots: Array.from(clampedSet) };
}

export function suggestFullHeadPose(
  bundle: RigAssetBundle,
  ang: HeadAngle,
  axis: 'yaw' | 'pitch',
  extreme: KeyExtreme,
  profileOverride?: TurnCalibrationProfile
): HeadKeyMap {
  const slots: HeadSlotId[] = [
    'backHair',
    'farEar',
    'headBase',
    'frontHair',
    'middleLock',
    'nearEar',
    'faceGroup',
    'mole',
    'faceHair',
    'nose',
    'farEye',
    'nearEye',
    'farBrow',
    'nearBrow',
    'sideHairRight',
    'sideHairLeft',
    'blush',
    'foreheadShadow',
    'sweatDrop',
    'angerVein',
    'neck',
    'neckShadow',
  ];
  const result = {} as HeadKeyMap;
  for (const s of slots) {
    result[s] = suggestHeadLayerTransform(bundle, ang, axis, extreme, s, profileOverride);
  }
  return result;
}

/**
 * Generates a full head turn pose using the rig's calibration profile and validates/auto-clamps
 * Pose-0 geometric invariants while preserving any manually edited layers in `existingMap`.
 */
export function suggestFullHeadPoseWithValidation(
  bundle: RigAssetBundle,
  ang: HeadAngle,
  axis: 'yaw' | 'pitch',
  extreme: KeyExtreme,
  existingMap?: Partial<HeadKeyMap>,
  profileOverride?: TurnCalibrationProfile
): {
  pose: HeadKeyMap;
  warnings: TurnInvariantWarning[];
  clampedSlots: HeadSlotId[];
} {
  const suggested = suggestFullHeadPose(bundle, ang, axis, extreme, profileOverride);
  if (existingMap) {
    for (const slot of Object.keys(existingMap) as HeadSlotId[]) {
      const prev = existingMap[slot];
      if (prev?.editedManually) {
        suggested[slot] = prev;
      }
    }
  }
  const checked = validateTurnPose0Invariants(bundle, ang, axis, extreme, suggested);
  return {
    pose: checked.sanitizedMap,
    warnings: checked.warnings,
    clampedSlots: checked.clampedSlots,
  };
}

export function suggestFullBodyPose(
  bundle: RigAssetBundle,
  extreme: KeyExtreme,
  ang: HeadAngle = 'q3'
): BodyKeyMap {
  const slots: BodySlotId[] = [
    'torso',
    'torsoShadow',
    'armRight',
    'armLeft',
    'legs',
    'neckBody',
    'shirtBack',
    'cloak',
  ];
  const result = {} as BodyKeyMap;
  for (const s of slots) {
    result[s] = suggestBodyLayerTransform(bundle, extreme, s, ang);
  }
  return result;
}

export function suggestFullBodyPitchPose(
  bundle: RigAssetBundle,
  extreme: KeyExtreme,
  ang: HeadAngle = 'q3'
): BodyKeyMap {
  const slots: BodySlotId[] = [
    'torso',
    'torsoShadow',
    'armRight',
    'armLeft',
    'legs',
    'neckBody',
    'shirtBack',
    'cloak',
  ];
  const result = {} as BodyKeyMap;
  for (const s of slots) {
    result[s] = suggestBodyPitchLayerTransform(bundle, extreme, s, ang);
  }
  return result;
}

export { evaluateCurve };
