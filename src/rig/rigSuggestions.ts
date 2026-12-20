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
    torsoShadowShiftZ: 1.15,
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

export function suggestHeadLayerTransform(
  bundle: RigAssetBundle,
  ang: HeadAngle,
  axis: 'yaw' | 'pitch',
  extreme: KeyExtreme,
  slot: HeadSlotId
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
          const turningAwayBehindCheek = sign < 0;
          return {
            dx: turningAwayBehindCheek
              ? round2(-sign * 0.08 * R * sinT)
              : round2(sign * 0.12 * R * sinT),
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
        const pivot9: Pivot9 =
          ang === 'q3' ? 'middle-left' : sign > 0 ? 'middle-left' : 'middle-right';
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9,
          curve: 'smoothstep',
          midRatio: 0.5,
          note: `Cabello frontal (relación=${round2(hairAspect)}): pivote en borde de giro con escorzo cilíndrico.`,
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
        const pivot9: Pivot9 =
          ang === 'q3' ? 'middle-left' : sign > 0 ? 'middle-left' : 'middle-right';
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9,
          curve: 'smoothstep',
          midRatio: 0.5,
          note: 'Mechón frontal saliente: paralaje proporcional a su altura respecto a la cabeza.',
        };
      }

      case 'nearEar': {
        if (ang === 'fr') {
          const turningAwayBehindCheek = sign > 0;
          return {
            dx: turningAwayBehindCheek
              ? round2(-sign * 0.08 * R * sinT)
              : round2(sign * 0.12 * R * sinT),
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

      case 'faceHair': {
        const dx = round2(sign * 0.22 * R * sinT);
        const scaleX = round2(1 - (1 - cosT) * 0.45);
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
        const dx = round2(sign * 0.08 * R * sinT);
        const scaleX = round2(1 - (1 - cosT) * 0.25);
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9: 'middle-center',
          curve: 'smoothstep',
          midRatio: 0.5,
          note: 'Sigue al bloque facial y añade un paralaje suave de superficie de mejilla al girar.',
        };
      }

      case 'sideHairRight':
      case 'sideHairLeft':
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
          dx: round2(sign * 0.08 * R * sinT),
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

  // Vertical Pitch (-1 = up, +1 = down) — Balanced Live2D-style spherical model (21°–23°)
  const pitchRad =
    ((ang === 'fr' ? cPitch.angleDegFront : cPitch.angleDegOther) * Math.PI) / 180;
  const sinP = Math.sin(pitchRad);
  const cosP = Math.cos(pitchRad);
  const up = extreme === 'minus1';
  const isBackView = ang === 'back34' || ang === 'back0';

  switch (slot) {
    case 'backHair':
      return {
        dx: 0,
        dy: round2(-sign * cPitch.backHairShiftZ * Rv * sinP),
        scaleX: up ? 1.02 : 0.98,
        scaleY: isBackView ? (up ? 1.04 : 0.92) : up ? 1.03 : round2(cosP * 0.99),
        rotation: 0,
        pivot9: up ? 'top-center' : 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: isBackView
          ? 'En vista trasera el cabello cae hacia los hombros al mirar arriba y sube descubriendo la nuca al mirar abajo.'
          : 'Contramovimiento esférico del cabello trasero (baja al mirar arriba, sube al mirar abajo).',
      };
    case 'farEar':
    case 'nearEar':
      return {
        dx: 0,
        dy: round2(-sign * cPitch.earShiftZ * Rv * sinP),
        scaleX: 0.99,
        scaleY: round2(1 - (1 - cosP) * cPitch.earCompressFactor),
        rotation: 0,
        pivot9: 'middle-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Contramovimiento esférico de orejas: bajan al mirar arriba y suben al mirar abajo.',
      };
    case 'headBase':
      return {
        dx: 0,
        dy: round2(sign * cPitch.headBaseShiftZ * Rv * sinP),
        scaleX: up ? 0.98 : 0.99,
        scaleY: up ? round2(cosP * 0.98) : round2(cosP * 1.01),
        rotation: 0,
        pivot9: up ? 'bottom-center' : 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Escorzo vertical asimétrico del cráneo conservando el volumen de la esfera.',
      };
    case 'frontHair':
    case 'middleLock':
      return {
        dx: 0,
        dy: round2(sign * cPitch.hairShiftZ * Rv * sinP),
        scaleX: up ? 0.97 : 1.02,
        scaleY: up ? 0.88 : 1.05,
        rotation: 0,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Al mirar arriba el flequillo se acorta sobre la curvatura superior; al mirar abajo cae hacia el frente.',
      };
    case 'sideHairRight':
    case 'sideHairLeft':
      return {
        dx: 0,
        dy: round2(sign * 0.25 * Rv * sinP),
        scaleX: up ? 0.98 : 1.01,
        scaleY: up ? 0.94 : 1.03,
        rotation: 0,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Mechones laterales acompañan suavemente el arco vertical del flequillo.',
      };
    case 'nose':
      return {
        dx: 0,
        dy: round2(sign * cPitch.noseShiftZ * Rv * sinP),
        scaleX: up ? 0.98 : 1.03,
        scaleY: up ? 0.88 : 1.07,
        rotation: 0,
        pivot9: up ? 'bottom-center' : 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Máximo paralaje vertical en la nariz por su proyección frontal sobre la esfera.',
      };
    case 'faceGroup':
      return {
        dx: 0,
        dy: round2(sign * cPitch.faceGroupShiftZ * Rv * sinP),
        scaleX: up ? 0.97 : 0.98,
        scaleY: up ? 0.91 : 0.94,
        rotation: 0,
        pivot9: up ? 'top-center' : 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Boca y mentón recorren el hemisferio inferior descubriendo o cubriendo el cuello.',
      };
    case 'faceHair':
      return {
        dx: 0,
        dy: round2(sign * 0.22 * Rv * sinP),
        scaleX: up ? 0.98 : 0.99,
        scaleY: up ? 0.94 : 0.97,
        rotation: 0,
        pivot9: up ? 'top-center' : 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Anclado a la mandíbula de la cabeza base con seguimiento sutil vertical para evitar salirse hacia el cuello.',
      };
    case 'mole':
      return {
        dx: 0,
        dy: round2(sign * 0.14 * Rv * sinP),
        scaleX: 1,
        scaleY: up ? 0.94 : 0.97,
        rotation: 0,
        pivot9: 'middle-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Sigue al bloque facial con ligero ajuste vertical de curvatura de mejilla.',
      };
    case 'farEye':
    case 'nearEye':
      return {
        dx: 0,
        dy: round2(sign * cPitch.eyeBrowShiftZ * Rv * sinP),
        scaleX: up ? 0.98 : 1.01,
        scaleY: up ? 0.88 : 0.95,
        rotation: 0,
        pivot9: up ? 'top-center' : 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Ojos se escorzan con mayor fuerza en el hemisferio superior al mirar arriba.',
      };
    case 'farBrow':
    case 'nearBrow':
      return {
        dx: 0,
        dy: round2(sign * cPitch.eyeBrowShiftZ * 1.12 * Rv * sinP),
        scaleX: up ? 0.98 : 1.01,
        scaleY: up ? 0.89 : 0.96,
        rotation: 0,
        pivot9: up ? 'top-center' : 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Cejas con mayor recorrido que los ojos para comprimir el arco superior al mirar arriba.',
      };
    case 'neck':
      return {
        dx: 0,
        dy: round2(sign * cPitch.neckShiftFrac * Rv),
        scaleX: up ? 0.99 : 1.01,
        scaleY: up ? 1.05 : 0.94,
        rotation: 0,
        pivot9: 'bottom-center',
        curve: 'linear',
        midRatio: 0.5,
        note: 'El cuello se descubre y elonga sutilmente al mirar arriba y se comprime bajo el mentón al mirar abajo.',
      };
    case 'neckShadow':
      return {
        dx: 0,
        dy: round2(sign * 0.28 * Rv * sinP),
        scaleX: 1,
        scaleY: up ? 0.86 : 1.12,
        rotation: 0,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Sombra bajo la mandíbula se recoge al mirar arriba y se proyecta hacia abajo al inclinar el mentón.',
      };
    case 'foreheadShadow':
      return {
        dx: 0,
        dy: round2(sign * 0.18 * Rv * sinP),
        scaleX: up ? 0.98 : 1.02,
        scaleY: up ? 0.88 : 1.12,
        rotation: 0,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Sombra bajo el flequillo se comprime al mirar arriba y se extiende suavemente al bajar el rostro.',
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
  const neckNode =
    bundle.nodes[`${pfx}/Neck/Base/Color`] ||
    bundle.nodes[`${pfx}/Neck/Base/Line`] ||
    bundle.nodes['Shared/Neck/Base/Color'] ||
    bundle.nodes['Shared/Neck/Base/Line'] ||
    bundle.nodes['Aren/Neck/Base/Color'];

  const torsoScaleX = isAngledView
    ? extreme === 'plus1'
      ? 1.03
      : 0.91
    : isSymmetricView
      ? 0.92
      : 0.94;

  // Compensación exacta del eje cervical: al comprimir el torso alrededor de bottom-center,
  // ajustamos dx para que el centro X del cuello permanezca fijo (0 deriva en cuello y cabeza).
  let cervicalAxisDx = 0;
  if (torsoNode && neckNode && torsoNode.w > 0 && neckNode.w > 0) {
    const torsoCenterX = torsoNode.x + torsoNode.w * 0.5;
    const neckCenterX = neckNode.x + neckNode.w * 0.5;
    const rawComp = (1 - torsoScaleX) * (neckCenterX - torsoCenterX);
    const maxComp = torsoNode.w * 0.08;
    cervicalAxisDx = round2(Math.max(-maxComp, Math.min(maxComp, rawComp)));
  }

  switch (slot) {
    case 'torso': {
      return {
        dx: cervicalAxisDx,
        dy: 0,
        scaleX: torsoScaleX,
        scaleY: 1,
        rotation: 0,
        pivot9: 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Torso cilíndrico anclado al eje cervical: compresión horizontal centrada sin desplazar cuello ni cabeza.',
      };
    }
    case 'torsoShadow':
      return {
        dx: round2(surfaceSign * cBody.torsoShadowShiftZ * torsoR * sinT),
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        pivot9: 'middle-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Sombra proyectada recorre el ancho del pecho siguiendo el giro del cilindro.',
      };
    case 'armRight': {
      const recedes = sign < 0;
      const dx = isSymmetricView
        ? round2((recedes ? 0.075 : 0.04) * torsoR)
        : isAngledView && extreme === 'minus1'
          ? round2((recedes ? 0.075 : 0.05) * torsoR)
          : round2(-sign * cBody.armShiftZ * torsoR * sinT);
      return {
        dx,
        dy: 0,
        scaleX: recedes ? 0.91 : 1.02,
        scaleY: 1,
        rotation: 0,
        pivot9: 'top-right',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Hombro derecho acompaña el contorno comprimido del torso con profundidad sin despegarse ni rotar.',
      };
    }
    case 'armLeft': {
      const recedes = sign > 0;
      const dx = isSymmetricView
        ? round2(-(recedes ? 0.075 : 0.04) * torsoR)
        : isAngledView && extreme === 'minus1'
          ? round2(-(recedes ? 0.075 : 0.05) * torsoR)
          : round2(sign * cBody.armShiftZ * torsoR * sinT);
      return {
        dx,
        dy: 0,
        scaleX: recedes ? 0.91 : 1.02,
        scaleY: 1,
        rotation: 0,
        pivot9: 'top-left',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Hombro izquierdo acompaña el contorno comprimido del torso en dirección opuesta sin despegarse ni rotar.',
      };
    }
    case 'legs':
      return {
        dx: cervicalAxisDx,
        dy: 0,
        scaleX: torsoScaleX,
        scaleY: 1,
        rotation: 0,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Piernas y cadera acompañan la compresión horizontal del torso para no sobresalir de la silueta.',
      };
    case 'neckBody': {
      const neckBodyScaleX = isAngledView ? (extreme === 'plus1' ? 1.02 : 0.92) : 0.93;
      return {
        dx: round2(surfaceSign * cBody.neckBodyShiftFracW * torsoR),
        dy: 0,
        scaleX: neckBodyScaleX,
        scaleY: 1,
        rotation: 0,
        pivot9: 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Cuello de camisa delantero acompaña al torso y cuello sin escalones en el borde.',
      };
    }
    case 'shirtBack': {
      const neckBodyScaleX = isAngledView ? (extreme === 'plus1' ? 1.02 : 0.92) : 0.93;
      const shirtBackScaleX = Math.min(torsoScaleX, neckBodyScaleX, 1);
      return {
        dx: cervicalAxisDx,
        dy: 0,
        scaleX: shirtBackScaleX,
        scaleY: 1,
        rotation: 0,
        pivot9: 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Borde trasero de camisa comprime alineado al torso y cuello para nunca sobresalir de la silueta.',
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

export interface BodyPitchPerspectiveParams {
  /** −1 cuando el personaje mira hacia la izquierda de pantalla (q3/profile/back34), 0 en frontal/trasera 0° */
  facingSign: number;
  /** Cambio relativo de ancho en la parte superior del torso (hombros) en +1 (la cintura queda clavada al 100%) */
  topScaleXDelta: number;
  /** Desplazamiento horizontal del borde superior del torso como fracción de torsoW en +1 */
  topShiftFracW: number;
  /** Desplazamiento horizontal adicional del eje cervical (cuello + cabeza) como fracción de torsoW en +1 */
  spineArcDxFracW: number;
  /** Compresión/extensión vertical del torso alrededor de la cintura */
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
        topShiftFracW: 0,
        spineArcDxFracW: 0,
        torsoScaleYFwd: 0.88,
        torsoScaleYBack: 1.05,
        cervicalDropFracH: 0.038,
        cervicalScaleYDelta: -0.085,
        cervicalRotRad: 0,
      };
    case 'q3':
      return {
        facingSign: -1,
        topScaleXDelta: 0.075,
        topShiftFracW: 0.065,
        spineArcDxFracW: 0.075,
        torsoScaleYFwd: 0.89,
        torsoScaleYBack: 1.05,
        cervicalDropFracH: 0.036,
        cervicalScaleYDelta: -0.08,
        cervicalRotRad: 0.07,
      };
    case 'profile':
      return {
        facingSign: -1,
        topScaleXDelta: 0.04,
        topShiftFracW: 0.12,
        spineArcDxFracW: 0.135,
        torsoScaleYFwd: 0.9,
        torsoScaleYBack: 1.04,
        cervicalDropFracH: 0.03,
        cervicalScaleYDelta: -0.065,
        cervicalRotRad: 0.12,
      };
    case 'back34':
      return {
        facingSign: -1,
        topScaleXDelta: -0.065,
        topShiftFracW: 0.055,
        spineArcDxFracW: 0.062,
        torsoScaleYFwd: 0.9,
        torsoScaleYBack: 1.05,
        cervicalDropFracH: 0.032,
        cervicalScaleYDelta: -0.07,
        cervicalRotRad: 0.06,
      };
    case 'back0':
      return {
        facingSign: 0,
        topScaleXDelta: -0.07,
        topShiftFracW: 0,
        spineArcDxFracW: 0,
        torsoScaleYFwd: 0.89,
        torsoScaleYBack: 1.05,
        cervicalDropFracH: 0.032,
        cervicalScaleYDelta: -0.07,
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
        slot === 'torso' || slot === 'neckBody' || slot === 'shirtBack'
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
  // La cintura/base queda 100% clavada a las piernas: el ensanchamiento y la inclinación
  // superior los aplica el warp trapecial en renderer.ts sin despegar la cadera.
  const shoulderDropY = round2((1 - torsoScaleY) * torsoH);
  const shoulderShiftX = round2(sign * params.facingSign * params.topShiftFracW * torsoW);
  const shoulderSpreadX = round2(sign * params.topScaleXDelta * torsoR * 0.72);

  switch (slot) {
    case 'legs':
      return {
        dx: 0,
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Piernas ancladas fijas al suelo/cadera: no giran ni bajan al inclinar el torso.',
      };
    case 'torso':
      return {
        dx: 0,
        dy: 0,
        scaleX: 1,
        scaleY: torsoScaleY,
        rotation: 0,
        pivot9: 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: fwd
          ? 'Inclinación hacia adelante con cintura fija: el warp trapecial acerca los hombros a cámara y comprime la altura del pecho.'
          : 'Inclinación hacia atrás con cintura fija: los hombros se estrechan/alejan y el pecho se abre ligeramente.',
      };
    case 'torsoShadow':
      return {
        dx: round2(shoulderShiftX * 0.45),
        dy: round2(sign * (isBack ? -0.025 : 0.048) * torsoH),
        scaleX: round2(1 + sign * params.topScaleXDelta * 0.4),
        scaleY: isBack ? (fwd ? 0.92 : 1.06) : fwd ? 1.1 : 0.9,
        rotation: 0,
        pivot9: fwd ? 'top-center' : 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Sombra del pecho acompaña la inclinación y se acentúa bajo el cuello al inclinarse adelante.',
      };
    case 'armRight': {
      // Brazo derecho (pantalla izquierda; lejano en 3/4) sigue caída + apertura lateral del hombro trapecial
      const scaleY = fwd ? (isAngled ? 0.94 : 0.92) : 1.03;
      const scaleX = round2(1 + sign * params.topScaleXDelta * 0.3);
      const dy = round2(shoulderDropY * (isAngled ? 0.92 : 1));
      const dx = round2(shoulderShiftX - shoulderSpreadX);
      return {
        dx,
        dy,
        scaleX,
        scaleY,
        rotation: 0,
        pivot9: 'top-right',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Brazo derecho acompaña caída, apertura lateral y leve escorzo del hombro.',
      };
    }
    case 'armLeft': {
      // Brazo izquierdo (pantalla derecha; cercano en 3/4) acentúa ligeramente el escorzo y descenso
      const scaleY = fwd ? (isAngled ? 0.91 : 0.92) : 1.04;
      const scaleX = round2(1 + sign * params.topScaleXDelta * 0.38);
      const dy = round2(shoulderDropY * (isAngled ? 1.05 : 1));
      const dx = round2(shoulderShiftX + shoulderSpreadX);
      return {
        dx,
        dy,
        scaleX,
        scaleY,
        rotation: 0,
        pivot9: 'top-left',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Brazo izquierdo acompaña el hombro trapecial con escorzo vertical (más marcado en lado cercano 3/4).',
      };
    }
    case 'neckBody':
      return {
        dx: shoulderShiftX,
        dy: round2((isBack ? -0.015 : 0.022) * torsoH * sign),
        scaleX: round2(1 + sign * params.topScaleXDelta * 0.72),
        scaleY: fwd ? 0.9 : 1.05,
        rotation: 0,
        pivot9: 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Cuello de camisa delantero sigue el avance lateral del pecho y se comprime ligeramente.',
      };
    case 'shirtBack':
      return {
        dx: round2(shoulderShiftX * 0.85),
        dy: round2((isBack ? 0.028 : -0.042) * torsoH * sign),
        scaleX: round2(1 + sign * params.topScaleXDelta * 0.55),
        scaleY: fwd ? 0.94 : 1.04,
        rotation: 0,
        pivot9: 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Contramovimiento de solapa trasera: se eleva detrás del cuello al inclinarse adelante.',
      };
    case 'cloak':
      return {
        dx: round2(shoulderShiftX * 0.6),
        dy: round2(shoulderDropY * 0.52),
        scaleX: round2(1 + sign * params.topScaleXDelta * 0.4),
        scaleY: fwd ? 0.96 : 1.03,
        rotation: 0,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Capa/chaqueta trasera con contramovimiento suave y apertura proporcional en inclinación.',
      };
  }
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

export function suggestFullHeadPose(
  bundle: RigAssetBundle,
  ang: HeadAngle,
  axis: 'yaw' | 'pitch',
  extreme: KeyExtreme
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
    result[s] = suggestHeadLayerTransform(bundle, ang, axis, extreme, s);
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
