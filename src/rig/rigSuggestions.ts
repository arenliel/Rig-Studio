import { BODY_SLOT_META, HEAD_SLOT_META } from './defaultProfiles';
import { evaluateCurve, NEUTRAL_TRANSFORM } from './interpolation';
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
  RigSlotId,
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
    backHairCompressFactor: 1.15,
    farEarFrontalFrac: 0.026,
    farEarQ3ShiftZ: 0.34,
    headBaseShiftZ: 0.22,
    headBaseCompressFactor: 1.35,
    frontHairShiftZ: 0.38,
    frontHairCompressFactor: 0.85,
    middleLockShiftZ: 0.88,
    middleLockHeightRefRatio: 0.46,
    middleLockFactorMin: 0.8,
    middleLockFactorMax: 1.25,
    middleLockCompressFactor: 1.1,
    nearEarQ3PlusZ: 0.3,
    nearEarQ3MinusZ: 0.62,
    nearEarDefaultZ: 0.28,
    nearEarCompressFactor: 1.65,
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
    angleDegFront: 11,
    angleDegOther: 12,
    headRadiusVFrac: 0.45,
    backHairShiftZ: 0.25,
    earShiftZ: 0.22,
    earCompressFactor: 0.8,
    headBaseShiftZ: 0.12,
    hairShiftZ: 0.46,
    noseShiftZ: 0.74,
    faceGroupShiftZ: 0.62,
    faceGroupCompressFactor: 1.4,
    eyeBrowShiftZ: 0.56,
    eyeBrowCompressFactor: 1.5,
    neckShiftFrac: 0.026,
  },
  body: {
    angleDeg: 7.5,
    torsoShiftZ: 0.28,
    torsoDyFracH: 0.0042,
    torsoCompressFactor: 2.2,
    torsoRotDeg: 2.4,
    torsoShadowShiftZ: 0.95,
    armShiftZ: 0.42,
    armRecedeDyFracH: 0.0042,
    armAdvanceDyFracH: -0.0021,
    armRotDeg: 1.8,
    legsShiftFracW: 0.015,
    neckBodyShiftFracW: 0.02,
    neckBodyDyFracH: 0.0021,
    neckBodyRotDeg: 1.2,
    shirtBackShiftFracW: 0.01,
    cloakShiftFracW: 0.03,
    cloakRotDeg: 1.5,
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

function getViewPrefix(ang: HeadAngle): string {
  return ang === 'fr'
    ? 'Frt'
    : ang === 'profile'
      ? 'Prof'
      : ang === 'back34'
        ? 'Back34'
        : ang === 'back0'
          ? 'Back0'
          : 'Aren';
}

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
    aiClampBounds: { ...TURN_ROLE_COEFFICIENTS.aiClampBounds },
  };
}

export interface SuggestHeadOptions {
  /** Arco de rotación opcional para cabello frontal/mechón central (desactivado por defecto). */
  includeHairArcRotation?: boolean;
}

export function suggestHeadLayerTransform(
  bundle: RigAssetBundle,
  ang: HeadAngle,
  axis: 'yaw' | 'pitch',
  extreme: KeyExtreme,
  slot: HeadSlotId,
  options: SuggestHeadOptions = {}
): LayerKeyTransform {
  if (extreme === 'zero') {
    return {
      ...NEUTRAL_TRANSFORM,
      pivot9: slot === 'neck' ? 'bottom-center' : 'middle-center',
      note: 'Pose neutra (0): posición base de descanso entre −1 y +1.',
    };
  }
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

    switch (slot) {
      case 'backHair': {
        const widthRatioToHead = backHairBox.w / Math.max(1, headBox.w * 1.16);
        const widthFactor = Math.min(
          cYaw.backHairWidthRatioMax,
          Math.max(cYaw.backHairWidthRatioMin, widthRatioToHead)
        );
        const dx = round2(-sign * cYaw.backHairShiftZ * R * sinT * widthFactor);
        const pivot9: Pivot9 = dx <= 0 ? 'middle-right' : 'middle-left';
        const scaleX = round2(1 - (1 - cosT) * cYaw.backHairCompressFactor);
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9,
          curve: 'smoothstep',
          midRatio: 0.5,
          note: `Contramovimiento relativo al radio craneal (R=${Math.round(R)}px, ancho/cabeza=${round2(backHairBox.w / Math.max(1, headBox.w))}); encoge desde su borde exterior de fuga.`,
        };
      }

      case 'farEar': {
        if (ang === 'fr') {
          const isTurnTowardThisEar = sign < 0;
          return {
            dx: round2(-sign * cYaw.farEarFrontalFrac * R),
            dy: 0,
            scaleX: isTurnTowardThisEar ? 0.88 : 0.94,
            scaleY: 1,
            rotation: 0,
            pivot9: 'middle-right',
            curve: 'smoothstep',
            midRatio: 0.5,
            note: 'Oreja derecha proyectada proporcionalmente alrededor del borde lateral del cráneo.',
          };
        }
        const dx = round2(-sign * cYaw.farEarQ3ShiftZ * R * sinT);
        const scaleX = extreme === 'plus1' ? 1.05 : 0.8;
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9: extreme === 'plus1' ? 'middle-right' : 'middle-left',
          curve: 'smoothstep',
          midRatio: 0.5,
          note:
            extreme === 'plus1'
              ? 'Asoma gradualmente al abrir el rostro hacia el frente.'
              : 'Se oculta y comprime detrás de la mandíbula al cerrar hacia perfil.',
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
        const dx = round2(sign * cYaw.frontHairShiftZ * R * sinT);
        const hairAspect = frontHairBox.w / Math.max(1, frontHairBox.h);
        const scaleX = round2(1 - (1 - cosT) * cYaw.frontHairCompressFactor);
        const rotation = options.includeHairArcRotation
          ? round2(sign * Math.min(3.5, 1.4 * hairAspect))
          : 0;
        const pivot9: Pivot9 =
          ang === 'q3' ? 'middle-left' : sign > 0 ? 'middle-left' : 'middle-right';
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation,
          pivot9,
          curve: 'smoothstep',
          midRatio: 0.5,
          note: options.includeHairArcRotation
            ? `Cabello frontal (relación=${round2(hairAspect)}): pivote fijo en borde de giro y rotación de arco (${rotation}°).`
            : `Cabello frontal (relación=${round2(hairAspect)}): pivote fijo en borde de giro sin rotación automática.`,
        };
      }

      case 'middleLock': {
        const lockHeightRatio =
          midLockBox.h / Math.max(1, headBox.h * cYaw.middleLockHeightRefRatio);
        const lockFactor = Math.min(
          cYaw.middleLockFactorMax,
          Math.max(cYaw.middleLockFactorMin, lockHeightRatio)
        );
        const dx = round2(sign * cYaw.middleLockShiftZ * R * sinT * lockFactor);
        const scaleX = round2(1 - (1 - cosT) * cYaw.middleLockCompressFactor);
        const rotation = options.includeHairArcRotation ? round2(sign * 1.3) : 0;
        const pivot9: Pivot9 =
          ang === 'q3' ? 'middle-left' : sign > 0 ? 'middle-left' : 'middle-right';
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation,
          pivot9,
          curve: 'smoothstep',
          midRatio: 0.5,
          note: 'Mechón frontal saliente: paralaje proporcional a su altura respecto a la cabeza.',
        };
      }

      case 'nearEar': {
        const zFactor =
          ang === 'q3'
            ? extreme === 'plus1'
              ? cYaw.nearEarQ3PlusZ
              : cYaw.nearEarQ3MinusZ
            : cYaw.nearEarDefaultZ;
        const dx = round2(sign * zFactor * R * sinT);
        const scaleX = round2(1 - (1 - cosT) * cYaw.nearEarCompressFactor);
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
          note: 'Oreja cercana pivota desde su borde de anclaje comprimiéndose al rodear el cráneo.',
        };
      }

      case 'faceGroup': {
        const dx = round2(sign * cYaw.faceGroupShiftZ * R * sinT);
        const scaleX = round2(1 - (1 - cosT) * cYaw.faceGroupCompressFactor);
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

      case 'mole':
      case 'faceHair':
      case 'sideHairRight':
      case 'sideHairLeft':
      case 'blush':
      case 'foreheadShadow':
      case 'sweatDrop':
      case 'angerVein':
      case 'neckShadow':
        return {
          ...NEUTRAL_TRANSFORM,
          pivot9: 'middle-center',
          note: 'Hereda el movimiento de su padre en la jerarquía; ajusta ΔX/ΔY si deseas paralaje extra.',
        };

      case 'nose': {
        const noseOffset = noseBox.w * cYaw.noseTipOffsetFrac;
        const dx = round2(sign * (cYaw.noseShiftZ * R * sinT + noseOffset));
        const scaleX = ang === 'q3' && extreme === 'minus1' ? 1.04 : 1;
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9: ang === 'q3' && extreme === 'minus1' ? 'middle-right' : 'middle-center',
          curve: 'smoothstep',
          midRatio: 0.5,
          note: 'Nariz con mayor radio Z: supera el recorrido del plano facial en proporción al ancho nasal.',
        };
      }

      case 'farEye': {
        if (ang === 'fr') {
          const dx = round2(sign * cYaw.farEyeFrontalShiftZ * R * sinT);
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
          sign * (extreme === 'plus1' ? cYaw.farEyeQ3PlusZ : cYaw.farEyeQ3MinusZ) * R * sinT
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
        const dx = round2(sign * cYaw.nearEyeShiftZ * R * sinT);
        const scaleX =
          ang === 'fr'
            ? sign > 0
              ? 0.87
              : 1.03
            : round2(1 - (1 - cosT) * cYaw.nearEyeCompressFactor);
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9: ang === 'fr' && sign > 0 ? 'middle-left' : 'middle-center',
          curve: 'smoothstep',
          midRatio: 0.5,
          note: 'Ojo cercano conserva proporción estable en 3/4 o comprime al acercarse al borde en vista frontal.',
        };
      }

      case 'farBrow': {
        const eyeT = suggestHeadLayerTransform(bundle, ang, 'yaw', extreme, 'farEye');
        return {
          ...eyeT,
          scaleX: round2(1 + (eyeT.scaleX - 1) * 0.8),
          rotation: ang === 'q3' ? round2(-sign * 1.4) : 0,
          note: 'Ceja lejana sigue la anchura y arco del ojo lejano.',
        };
      }

      case 'nearBrow': {
        const eyeT = suggestHeadLayerTransform(bundle, ang, 'yaw', extreme, 'nearEye');
        return {
          ...eyeT,
          note: 'Ceja cercana acompaña la curvatura superior de la frente.',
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

  // Vertical Pitch (-1 = up, +1 = down)
  const pitchRad =
    ((ang === 'fr' ? cPitch.angleDegFront : cPitch.angleDegOther) * Math.PI) / 180;
  const sinP = Math.sin(pitchRad);
  const cosP = Math.cos(pitchRad);
  const up = extreme === 'minus1';

  switch (slot) {
    case 'backHair':
      return {
        dx: 0,
        dy: round2(-sign * cPitch.backHairShiftZ * Rv * sinP),
        scaleX: 1,
        scaleY: round2(cosP),
        rotation: 0,
        pivot9: up ? 'top-center' : 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Contramovimiento vertical de la nuca/cabello trasero al inclinar la cabeza.',
      };
    case 'farEar':
    case 'nearEar':
      return {
        dx: 0,
        dy: round2(-sign * cPitch.earShiftZ * Rv * sinP),
        scaleX: 1,
        scaleY: round2(1 - (1 - cosP) * cPitch.earCompressFactor),
        rotation: 0,
        pivot9: 'middle-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Las orejas se mueven en sentido contrario a la nariz (suben al mirar abajo, bajan al mirar arriba).',
      };
    case 'headBase':
      return {
        dx: 0,
        dy: round2(sign * cPitch.headBaseShiftZ * Rv * sinP),
        scaleX: 1,
        scaleY: round2(cosP),
        rotation: 0,
        pivot9: up ? 'bottom-center' : 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Ligero acortamiento vertical del cráneo manteniendo volumen de mandíbula.',
      };
    case 'frontHair':
    case 'middleLock':
      return {
        dx: 0,
        dy: round2(sign * cPitch.hairShiftZ * Rv * sinP),
        scaleX: 1,
        scaleY: up ? round2(cosP * 0.97) : 1.03,
        rotation: 0,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Flequillo cae sobre la frente al bajar la cabeza y se acorta al mirar arriba.',
      };
    case 'nose':
      return {
        dx: 0,
        dy: round2(sign * cPitch.noseShiftZ * Rv * sinP),
        scaleX: 1,
        scaleY: up ? 0.95 : 1.04,
        rotation: 0,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Mayor desplazamiento vertical en nariz por su proyección hacia adelante.',
      };
    case 'faceGroup':
      return {
        dx: 0,
        dy: round2(sign * cPitch.faceGroupShiftZ * Rv * sinP),
        scaleX: 1,
        scaleY: round2(1 - (1 - cosP) * cPitch.faceGroupCompressFactor),
        rotation: 0,
        pivot9: up ? 'top-center' : 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Bloque facial sigue la curvatura vertical de la esfera.',
      };
    case 'farEye':
    case 'nearEye':
    case 'farBrow':
    case 'nearBrow':
      return {
        dx: 0,
        dy: round2(sign * cPitch.eyeBrowShiftZ * Rv * sinP),
        scaleX: 1,
        scaleY: round2(1 - (1 - cosP) * cPitch.eyeBrowCompressFactor),
        rotation: 0,
        pivot9: up ? 'top-center' : 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Ojos y cejas se escorzan verticalmente en el eje de inclinación.',
      };
    case 'neck':
      return {
        dx: 0,
        dy: round2(sign * cPitch.neckShiftFrac * Rv),
        scaleX: 1,
        scaleY: up ? 1.02 : 0.97,
        rotation: 0,
        pivot9: 'bottom-center',
        curve: 'linear',
        midRatio: 0.5,
        note: 'Compresión o estiramiento sutil proporcional al tamaño craneal.',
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
        slot === 'torso' || slot === 'neckBody'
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
  const torsoH = Math.max(1, props.torsoH);
  const cBody = TURN_ROLE_COEFFICIENTS.body;
  const rad = (cBody.angleDeg * Math.PI) / 180;
  const sinT = Math.sin(rad);
  const cosT = Math.cos(rad);

  switch (slot) {
    case 'torso':
      return {
        dx: round2(sign * cBody.torsoShiftZ * torsoR * sinT),
        dy: round2(cBody.torsoDyFracH * torsoH),
        scaleX: round2(1 - (1 - cosT) * cBody.torsoCompressFactor),
        scaleY: 1,
        rotation: round2(sign * cBody.torsoRotDeg),
        pivot9: 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Torso rota desde la cintura con leve compresión lateral proporcional a los hombros.',
      };
    case 'torsoShadow':
      return {
        dx: round2(sign * cBody.torsoShadowShiftZ * torsoR * sinT),
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        pivot9: 'middle-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Sombra proyectada recorre el ancho del pecho según el giro corporal.',
      };
    case 'armRight': {
      const recedes = sign > 0 ? false : true;
      return {
        dx: round2(-sign * cBody.armShiftZ * torsoR * sinT),
        dy: round2((recedes ? cBody.armRecedeDyFracH : cBody.armAdvanceDyFracH) * torsoH),
        scaleX: recedes ? 0.93 : 1.02,
        scaleY: 1,
        rotation: round2(-sign * cBody.armRotDeg),
        pivot9: 'top-right',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Hombro derecho avanza o retrocede en profundidad acompañando la línea de clavícula.',
      };
    }
    case 'armLeft': {
      const recedes = sign > 0 ? true : false;
      return {
        dx: round2(sign * cBody.armShiftZ * torsoR * sinT),
        dy: round2((recedes ? cBody.armRecedeDyFracH : cBody.armAdvanceDyFracH) * torsoH),
        scaleX: recedes ? 0.93 : 1.02,
        scaleY: 1,
        rotation: round2(sign * cBody.armRotDeg),
        pivot9: 'top-left',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Hombro izquierdo avanza o retrocede en profundidad opuesta al hombro derecho.',
      };
    }
    case 'legs':
      return {
        dx: round2(sign * cBody.legsShiftFracW * torsoR),
        dy: 0,
        scaleX: 0.98,
        scaleY: 1,
        rotation: 0,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Estabilidad de cadera con traslado de peso proporcional al torso.',
      };
    case 'neckBody':
      return {
        dx: round2(sign * cBody.neckBodyShiftFracW * torsoR),
        dy: round2(cBody.neckBodyDyFracH * torsoH),
        scaleX: 0.98,
        scaleY: 1,
        rotation: round2(sign * cBody.neckBodyRotDeg),
        pivot9: 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Cuello de camisa sigue la rotación superior del torso.',
      };
    case 'shirtBack':
      return {
        dx: round2(sign * cBody.shirtBackShiftFracW * torsoR),
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        pivot9: 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Borde trasero de camisa acompaña al torso con desplazamiento amortiguado.',
      };
    case 'cloak':
      return {
        dx: round2(-sign * cBody.cloakShiftFracW * torsoR),
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: round2(-sign * cBody.cloakRotDeg),
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Capa/chaqueta trasera reacciona en leve contramovimiento proporcional al giro del torso.',
      };
  }
}

export function suggestSingleSlotTransform(
  bundle: RigAssetBundle,
  ang: HeadAngle,
  axis: PoseAxis,
  extreme: KeyExtreme,
  slot: RigSlotId,
  options: SuggestHeadOptions = {}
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
  return suggestHeadLayerTransform(bundle, ang, axis, extreme, slot as HeadSlotId, options);
}

export function suggestFullHeadPose(
  bundle: RigAssetBundle,
  ang: HeadAngle,
  axis: 'yaw' | 'pitch',
  extreme: KeyExtreme,
  options: SuggestHeadOptions = {}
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
    result[s] = suggestHeadLayerTransform(bundle, ang, axis, extreme, s, options);
  }
  return result;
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

export { evaluateCurve };
