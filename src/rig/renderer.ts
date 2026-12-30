import {
  applyPivotTransform,
  computeTransformedBounds,
  evaluateBodySlotAxes,
  evaluateCustomBodySlotAxes,
  evaluateCustomHeadSlotAxes,
  evaluateHeadSlotAxes,
  getPivotPointPx,
  IDENTITY_TRANSFORM,
  type DualAxisBodyTransform,
  type DualAxisEvaluatedTransform,
  type EvaluatedTransform,
} from './interpolation';
import {
  applyMat2DToCanvas,
  applyMat2DToPoint,
  buildCanvasPivotMat2D,
  buildDualAxisMat2D,
  buildPivotMat2D,
  computeDefaultSocketAnchor,
  evaluateHierarchyChain,
  hasCustomParentOverride,
  IDENTITY_MAT2D,
  invertMat2D,
  mulMat2D,
  resolveEffectiveParentMap,
  type HierarchicalSlotInput,
  type Mat2D,
  type SolvedSlotTransform,
} from './parentHierarchy';
import {
  clampForearmRotation,
  computeSmartDefaultElbowPivotNorm,
  extractForearmRuleKey,
  hasOwnBehindArmAsset,
  resolveArmEffectiveRule,
  resolveArmPoseId,
  resolveForearmLinkRule,
} from './armResolver';
import {
  getBodyPitchKeys,
  getBodyPoseKeys,
  getFaceClusterDeformer,
  getHeadAxisKeys,
  resolveEffectiveBodyPitch,
  resolveEffectiveBrowPivot,
  resolveEffectiveClipPupils,
  resolveEffectiveShadowFollow,
  resolveEffectiveTorsoShadowOffsetX,
  RIG_CONSTANTS,
} from './defaultProfiles';
import { getBodyPitchPerspectiveParams } from './rigSuggestions';
import { findMatchingVariantToken } from './morphologySemantics';
import { isClosedEyeStateName } from './nomenclature';
import {
  evaluateBodyPitchNeckRotation,
  evaluateBodyYawNeckAdjust,
  evaluateCervicalAdjust,
} from './studioEditHelpers';
import {
  getDrawableHeadSlotFallbackOrder,
  headAngleToInternalPrefix,
  isSlotHiddenInPreview,
  parseArmPassEntryId,
  resolveGlobalZStackOrder,
} from './zStack';
import { resolvePivotsForView } from './rigLoader';
import { getSharedPanoramaRenderer360 } from './panoramaRenderer360';
import { projectFloorPointToScreen, type CubemapFaceId } from './scene360';
import type {
  BodySlotId,
  CameraViewId,
  CustomRigSlotDef,
  ExpressionState,
  HeadAngle,
  HeadSlotId,
  LayerBounds,
  Pivot9,
  ReactionFlag,
  RigAssetBundle,
  RigLayerAsset,
  RigPoseProfile,
  RigSlotId,
} from '../types/rig';

export interface RenderedSlotInfo {
  slotId: RigSlotId;
  sourceBounds: LayerBounds;
  transformedBounds: LayerBounds;
  pivotPx: { x: number; y: number };
  pivot9: Pivot9;
  dx: number;
  dy: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  restCenter: { x: number; y: number };
  currentCenter: { x: number; y: number };
  socketPx?: { x: number; y: number };
  socketManual?: boolean;
  elbowPivotPx?: { x: number; y: number };
  elbowPivotManual?: boolean;
  forearmBounds?: LayerBounds;
  forearmPreRotateMat?: Mat2D;
}

export interface RenderOptions {
  view: CameraViewId;
  zoomMultiplier?: number;
  panX?: number;
  panY?: number;
  onionSkinZero?: boolean;
  showGizmo?: boolean;
  selectedSlot?: RigSlotId | null;
  hideHair?: boolean;
  hiddenSlots?: ReadonlySet<string>;
  armEditTarget?: 'upper' | 'forearm';
  pickingElbowPivot?: boolean;
}

export interface RenderResult {
  slotBoxes: Partial<Record<RigSlotId, RenderedSlotInfo>>;
  hitOrder: RigSlotId[];
}

export function getLateralRollLimitsDeg(ang: HeadAngle): {
  bodyMaxDeg: number;
  headMaxDeg: number;
} {
  return {
    bodyMaxDeg: ang === 'profile' ? 11 : 14,
    headMaxDeg: ang === 'profile' ? 20 : 22,
  };
}

const BASE_HEAD_ASSEMBLY_SLOTS: readonly string[] = [
  'headBase',
  'faceGroup',
  'mole',
  'faceHair',
  'nose',
  'farEye',
  'nearEye',
  'farBrow',
  'nearBrow',
  'farEar',
  'nearEar',
  'frontHair',
  'middleLock',
  'sideHairRight',
  'sideHairLeft',
  'blush',
  'foreheadShadow',
  'sweatDrop',
  'angerVein',
  'backHair',
];

function buildHeadAssemblySlotSet(
  customSlots: Pick<CustomRigSlotDef, 'id' | 'axisGroup'>[] = []
): Set<string> {
  const set = new Set<string>(BASE_HEAD_ASSEMBLY_SLOTS);
  for (const cs of customSlots) {
    if (cs.axisGroup !== 'body') set.add(cs.id);
  }
  return set;
}

/**
 * Applies rigid lateral Z-roll (bodyRoll around waist with legs pinned; headRoll split 25% neck base / 75% skull
 * + -16% gravity counter-roll on hanging backHair) post-hierarchy so dual-axis matrices remain pivot-stable.
 */
export function applyLateralRollToHierarchy(opts: {
  solvedHierarchy: Record<string, SolvedSlotTransform>;
  ang: HeadAngle;
  bodyRoll: number;
  headRoll: number;
  shadowFollow?: boolean;
  waistPivot: { x: number; y: number };
  neckJointLocal: { x: number; y: number };
  skullJointLocalFromNeck?: { x: number; y: number };
  skullFallbackLocalFromHead?: { x: number; y: number };
  backHairBounds?: LayerBounds;
  customSlots?: Pick<CustomRigSlotDef, 'id' | 'axisGroup'>[];
}): void {
  const {
    solvedHierarchy,
    ang,
    bodyRoll,
    headRoll,
    shadowFollow,
    waistPivot,
    neckJointLocal,
    skullJointLocalFromNeck,
    skullFallbackLocalFromHead,
    backHairBounds,
    customSlots = [],
  } = opts;

  const rawBodyRoll = Math.max(-1, Math.min(1, bodyRoll));
  const rawHeadRoll = Math.max(-1, Math.min(1, headRoll));
  const { bodyMaxDeg, headMaxDeg } = getLateralRollLimitsDeg(ang);
  const bodyRollRad = (rawBodyRoll * bodyMaxDeg * Math.PI) / 180;
  const headRollRad = (rawHeadRoll * headMaxDeg * Math.PI) / 180;

  if (Math.abs(bodyRollRad) <= 1e-5 && Math.abs(headRollRad) <= 1e-5) return;

  const bodyRollMat: Mat2D =
    Math.abs(bodyRollRad) > 1e-5
      ? buildCanvasPivotMat2D(waistPivot, 0, 0, bodyRollRad, 1, 1)
      : IDENTITY_MAT2D;

  const BODY_ROLL_SLOTS = new Set<string>([
    'torso',
    'torsoShadow',
    'armRight',
    'armLeft',
    'neckBody',
    'shirtBack',
    'cloak',
  ]);
  const HEAD_ROLL_SLOTS = buildHeadAssemblySlotSet(customSlots);
  for (const cs of customSlots) {
    if (cs.axisGroup === 'body') BODY_ROLL_SLOTS.add(cs.id);
  }

  // 1. Rotate upper body around waist (legs NEVER receive bodyRoll!)
  if (Math.abs(bodyRollRad) > 1e-5) {
    for (const id of Object.keys(solvedHierarchy)) {
      if (id === 'legs') continue;
      if (BODY_ROLL_SLOTS.has(id) || HEAD_ROLL_SLOTS.has(id) || id === 'neck' || id === 'neckShadow') {
        solvedHierarchy[id].worldMatrix = mulMat2D(bodyRollMat, solvedHierarchy[id].worldMatrix);
      }
    }
  }

  // 2. Split headRoll organically: 25% neck base, 75% skull joint, -16% gravity counter-roll on backHair
  if (Math.abs(headRollRad) > 1e-5) {
    const neckJointWorld = solvedHierarchy.neck
      ? applyMat2DToPoint(solvedHierarchy.neck.worldMatrix, neckJointLocal)
      : applyMat2DToPoint(bodyRollMat, neckJointLocal);
    const neckRollMat: Mat2D = buildCanvasPivotMat2D(neckJointWorld, 0, 0, headRollRad * 0.25, 1, 1);

    if (solvedHierarchy.neck) {
      solvedHierarchy.neck.worldMatrix = mulMat2D(neckRollMat, solvedHierarchy.neck.worldMatrix);
    }
    if (solvedHierarchy.neckShadow && !shadowFollow) {
      solvedHierarchy.neckShadow.worldMatrix = mulMat2D(neckRollMat, solvedHierarchy.neckShadow.worldMatrix);
    }

    const skullJointWorld =
      skullJointLocalFromNeck && solvedHierarchy.neck
        ? applyMat2DToPoint(solvedHierarchy.neck.worldMatrix, skullJointLocalFromNeck)
        : skullFallbackLocalFromHead && solvedHierarchy.headBase
          ? applyMat2DToPoint(
              mulMat2D(neckRollMat, solvedHierarchy.headBase.worldMatrix),
              skullFallbackLocalFromHead
            )
          : neckJointWorld;
    const skullExtraMat: Mat2D = buildCanvasPivotMat2D(skullJointWorld, 0, 0, headRollRad * 0.75, 1, 1);
    const fullHeadRollMat = mulMat2D(skullExtraMat, neckRollMat);

    for (const id of HEAD_ROLL_SLOTS) {
      if (solvedHierarchy[id]) {
        solvedHierarchy[id].worldMatrix = mulMat2D(fullHeadRollMat, solvedHierarchy[id].worldMatrix);
      }
    }
    if (solvedHierarchy.neckShadow && shadowFollow) {
      solvedHierarchy.neckShadow.worldMatrix = mulMat2D(
        fullHeadRollMat,
        solvedHierarchy.neckShadow.worldMatrix
      );
    }

    // Gravity counter-rotation on hanging backHair so tips keep hanging downward
    if (backHairBounds && solvedHierarchy.backHair) {
      const hairAnchorWorld = applyMat2DToPoint(solvedHierarchy.backHair.worldMatrix, {
        x: backHairBounds.x + backHairBounds.w * 0.5,
        y: backHairBounds.y + backHairBounds.h * 0.18,
      });
      const gravityMat = buildCanvasPivotMat2D(hairAnchorWorld, 0, 0, -headRollRad * 0.16, 1, 1);
      solvedHierarchy.backHair.worldMatrix = mulMat2D(
        gravityMat,
        solvedHierarchy.backHair.worldMatrix
      );
    }
  }
}

const ARM_POSE_FILES: Record<'Behind' | 'Front', Record<string, string[]>> = {
  Behind: {
    rest: ['Resting-Down-0°', '0°'],
    palm: ['45°', 'Palm-Up-45°'],
    point: ['75°', 'Pointing-Up-75°'],
  },
  Front: {
    rest: ['Resting-Down-0°', '0°'],
    palm: ['45°', 'Palm-Up-45°'],
    waist: ['On-Waist-75°', '75°'],
  },
};

export type DrawableHeadLayerSlot =
  | 'backHair'
  | 'farEar'
  | 'neck'
  | 'headBase'
  | 'nearEar'
  | 'frontHair'
  | 'middleLock'
  | 'faceBlock';

function getBodyNode(
  bundle: RigAssetBundle,
  pfx: string,
  path: string
) {
  return bundle.nodes[`${pfx}/${path}`] || bundle.nodes[path] || null;
}

const FACE_BLOCK_ENTRY_IDS = new Set([
  'faceHair',
  'mole',
  'faceGroup',
  'blush',
  'farEye',
  'nearEye',
  'farBrow',
  'nearBrow',
  'nose',
  'foreheadShadow',
  'sweatDrop',
  'angerVein',
]);

/**
 * Projects the authoritative bottom-to-top `resolveGlobalZStackOrder` (`zStack.ts`)
 * onto the 8 drawable head-layer buckets so Canvas and PSD export share a single Z-order source of truth.
 */
export function getEffectiveHeadZOrder(
  bundle: RigAssetBundle,
  profile: RigPoseProfile,
  ang: HeadAngle
): DrawableHeadLayerSlot[] {
  const globalOrder = resolveGlobalZStackOrder(bundle, profile, ang);
  const result: DrawableHeadLayerSlot[] = [];
  const placed = new Set<DrawableHeadLayerSlot>();
  const pushOnce = (slot: DrawableHeadLayerSlot) => {
    if (placed.has(slot)) return;
    placed.add(slot);
    result.push(slot);
  };

  for (const entry of globalOrder) {
    if (entry.isCustom) continue;
    if (
      entry.id === 'backHair' ||
      entry.id === 'neck' ||
      entry.id === 'farEar' ||
      entry.id === 'headBase' ||
      entry.id === 'nearEar' ||
      entry.id === 'frontHair' ||
      entry.id === 'middleLock'
    ) {
      pushOnce(entry.id);
    } else if (FACE_BLOCK_ENTRY_IDS.has(entry.id)) {
      pushOnce('faceBlock');
    }
  }

  for (const fallbackSlot of getDrawableHeadSlotFallbackOrder(ang)) {
    pushOnce(fallbackSlot);
  }
  return result;
}

// Reusable offscreen scratch canvases
let pupilCanvas: HTMLCanvasElement | null = null;
let neckCanvas: HTMLCanvasElement | null = null;
let torsoCanvas: HTMLCanvasElement | null = null;
let tripletCanvas: HTMLCanvasElement | null = null;
let headClipCanvas: HTMLCanvasElement | null = null;

function ensureScratch(
  ref: HTMLCanvasElement | null,
  w: number,
  h: number
): HTMLCanvasElement {
  if (!ref) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  if (ref.width !== w || ref.height !== h) {
    ref.width = w;
    ref.height = h;
  }
  return ref;
}

function drawTripletAsset(
  ctx: CanvasRenderingContext2D,
  bundle: RigAssetBundle,
  n: RigLayerAsset,
  dx = 0,
  dy = 0,
  shadowShiftX = 0,
  shadowShiftY = 0
): void {
  const shNode = bundle.nodes[`${n.path}__Shadow`];
  const lnNode = bundle.nodes[`${n.path}__Line`];

  ctx.drawImage(n.image, n.x + dx, n.y + dy);

  if (shNode) {
    const ox = Math.floor(n.x + dx) - 36;
    const oy = Math.floor(n.y + dy) - 36;
    const cw = Math.max(64, n.w + 72);
    const ch = Math.max(64, n.h + 72);
    tripletCanvas = ensureScratch(tripletCanvas, cw, ch);
    const sctx = tripletCanvas.getContext('2d');
    if (sctx) {
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.clearRect(0, 0, cw, ch);
      sctx.globalCompositeOperation = 'source-over';
      sctx.drawImage(shNode.image, shNode.x + dx + shadowShiftX - ox, shNode.y + dy + shadowShiftY - oy);
      sctx.globalCompositeOperation = 'destination-in';
      sctx.drawImage(n.image, n.x + dx - ox, n.y + dy - oy);
      sctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(tripletCanvas, ox, oy);
    }
  }

  if (lnNode) {
    ctx.drawImage(lnNode.image, lnNode.x + dx, lnNode.y + dy);
  }
}

function drawNode(
  ctx: CanvasRenderingContext2D,
  bundle: RigAssetBundle,
  path: string,
  dx = 0,
  dy = 0,
  pfx?: string,
  shadowShiftX = 0,
  shadowShiftY = 0
): void {
  const n = (pfx && path.startsWith('Body/') ? bundle.nodes[`${pfx}/${path}`] : undefined) || bundle.nodes[path];
  if (!n) return;
  drawTripletAsset(ctx, bundle, n, dx, dy, shadowShiftX, shadowShiftY);
}

function nativePupil(state: string): string {
  if (state === 'Wide-Open') return 'Wide-Pupils';
  if (state === 'Thin-Narrowed' || state === 'Narrowed') return 'Narrow-Pupils';
  return 'Pupils';
}

const CLOSED_EYE_FALLBACK_NAMES = new Set(['Closed', 'Softly-Closed', 'Tight-Closed', 'Blink']);

function resolveAvailableEyeState(
  bundle: RigAssetBundle,
  pfx: string,
  side: 'Left' | 'Right',
  state: string
): string {
  const hasState = (st: string) => {
    const base = `${pfx}/Face/Eyes/${st}/${side}`;
    return Boolean(bundle.nodes[base] || bundle.nodes[`${base}/Eyelids`] || bundle.nodes[`${base}/Base`]);
  };
  if (hasState(state)) return state;
  const caps = bundle.capabilities;
  const normalizedMatch = findMatchingVariantToken(caps.eyeStates, state);
  if (normalizedMatch && hasState(normalizedMatch)) return normalizedMatch;

  const wantsClosed =
    isClosedEyeStateName(state) ||
    caps.closedEyeStates.includes(state) ||
    CLOSED_EYE_FALLBACK_NAMES.has(state) ||
    (RIG_CONSTANTS.closedEyes as readonly string[]).includes(state);
  if (wantsClosed) {
    if (/tight(ly)?[-_\s]?clos|squeeze/i.test(state)) {
      const tight = caps.closedEyeStates.find(
        (c) => /tight(ly)?[-_\s]?clos|squeeze/i.test(c) && hasState(c)
      );
      if (tight) return tight;
    }
    if (/soft(ly)?[-_\s]?clos|gentle/i.test(state)) {
      const soft = caps.closedEyeStates.find(
        (c) => /soft(ly)?[-_\s]?clos|gentle/i.test(c) && hasState(c)
      );
      if (soft) return soft;
    }
    for (const c of caps.closedEyeStates) {
      if (hasState(c)) return c;
    }
  }
  const preferred = ['Open', 'Neutral', ...caps.eyeStates.filter((st) => !caps.closedEyeStates.includes(st)), ...caps.eyeStates];
  for (const cand of preferred) {
    if (hasState(cand)) return cand;
  }
  return state;
}

function resolveAvailableBrowState(
  bundle: RigAssetBundle,
  pfx: string,
  side: 'Left' | 'Right',
  state: string
): string {
  if (bundle.nodes[`${pfx}/Face/Eyebrows/${state}/${side}`]) return state;
  const normalizedMatch = findMatchingVariantToken(bundle.capabilities.browStates, state);
  if (normalizedMatch && bundle.nodes[`${pfx}/Face/Eyebrows/${normalizedMatch}/${side}`]) {
    return normalizedMatch;
  }
  const preferred = ['Neutral', ...bundle.capabilities.browStates];
  for (const cand of preferred) {
    if (bundle.nodes[`${pfx}/Face/Eyebrows/${cand}/${side}`]) return cand;
  }
  return state;
}

function eyeRefNode(
  bundle: RigAssetBundle,
  pfx: string,
  side: 'Left' | 'Right',
  state: string
) {
  const resolved = resolveAvailableEyeState(bundle, pfx, side, state);
  const base = `${pfx}/Face/Eyes/${resolved}/${side}`;
  return (
    bundle.nodes[base] ||
    bundle.nodes[`${base}/Eyelids`] ||
    bundle.nodes[`${base}/Base`] ||
    null
  );
}

function drawPupilClipped(
  ctx: CanvasRenderingContext2D,
  bundle: RigAssetBundle,
  pupilPath: string,
  basePath: string,
  gx: number,
  gy: number,
  clip: boolean
): void {
  const p = bundle.nodes[pupilPath];
  const b = bundle.nodes[basePath];
  if (!p || !b) return;
  if (!clip) {
    drawNode(ctx, bundle, pupilPath, gx, gy);
    return;
  }
  const ox = Math.floor(Math.min(p.x + gx, b.x)) - 6;
  const oy = Math.floor(Math.min(p.y + gy, b.y)) - 6;
  pupilCanvas = ensureScratch(pupilCanvas, 260, 220);
  const sctx = pupilCanvas.getContext('2d');
  if (!sctx) return;

  sctx.setTransform(1, 0, 0, 1, 0, 0);
  sctx.clearRect(0, 0, pupilCanvas.width, pupilCanvas.height);
  sctx.globalCompositeOperation = 'source-over';
  sctx.drawImage(p.image, p.x + gx - ox, p.y + gy - oy);
  sctx.globalCompositeOperation = 'destination-in';
  sctx.drawImage(b.image, b.x - ox, b.y - oy);
  sctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(pupilCanvas, ox, oy);
}

function drawEyeSide(
  ctx: CanvasRenderingContext2D,
  bundle: RigAssetBundle,
  pfx: string,
  side: 'Left' | 'Right',
  state: string,
  pupilChoice: string,
  s: ExpressionState
): void {
  const resolvedState = resolveAvailableEyeState(bundle, pfx, side, state);
  const basePath = `${pfx}/Face/Eyes/${resolvedState}/${side}`;
  if (bundle.nodes[basePath] && !bundle.nodes[`${basePath}/Base`] && !bundle.nodes[`${basePath}/Eyelids`]) {
    drawNode(ctx, bundle, basePath);
    return;
  }
  if (
    isClosedEyeStateName(resolvedState) ||
    bundle.capabilities.closedEyeStates.includes(resolvedState) ||
    (RIG_CONSTANTS.closedEyes as readonly string[]).includes(resolvedState)
  ) {
    drawNode(ctx, bundle, basePath);
    drawNode(ctx, bundle, `${basePath}/Eyelids`);
    return;
  }
  state = resolvedState;
  const nat = nativePupil(state);
  const use =
    pupilChoice === 'auto'
      ? nat
      : findMatchingVariantToken(bundle.capabilities.pupilTypes, pupilChoice) || pupilChoice;
  const natPath = `${basePath}/${nat}`;
  const srcState = RIG_CONSTANTS.pupilSrc[use] || 'Open';
  let usePath = `${pfx}/Face/Eyes/${srcState}/${side}/${use}`;
  if (!bundle.nodes[usePath]) {
    usePath = `${basePath}/${use}`;
  }
  if (!bundle.nodes[usePath]) {
    usePath = `${basePath}/Pupils`;
  }
  const n = bundle.nodes[natPath];
  const u = bundle.nodes[usePath];
  const cx = n && u ? n.x + n.w / 2 - (u.x + u.w / 2) : 0;
  const cy = n && u ? n.y + n.h / 2 - (u.y + u.h / 2) : 0;

  drawNode(ctx, bundle, `${basePath}/Base`);
  const clipPupils = resolveEffectiveClipPupils(bundle.rigDefinition, s);
  const eyeBaseNode = bundle.nodes[`${basePath}/Base`];
  // Subtle optical micro-parallax of the recessed iris/pupil plane relative to the eyelids during Yaw/Pitch.
  // Strictly zero at Pose 0 and bounded when clipped so expressions remain intact.
  const pxScale = clipPupils && eyeBaseNode ? 1 : 0;
  const eyeParallaxX =
    pxScale *
    Math.max(
      -4,
      Math.min(4, (s.yaw || 0) * Math.max(2, (eyeBaseNode?.w || 60) * 0.04))
    );
  const eyeParallaxY =
    pxScale *
    Math.max(
      -3.5,
      Math.min(3.5, (s.pitch || 0) * Math.max(1.5, (eyeBaseNode?.h || 45) * 0.04))
    );
  if (eyeBaseNode && bundle.nodes[usePath]) {
    drawPupilClipped(
      ctx,
      bundle,
      usePath,
      `${basePath}/Base`,
      s.gx + cx + eyeParallaxX,
      s.gy + cy + eyeParallaxY,
      clipPupils
    );
  } else if (bundle.nodes[usePath]) {
    drawNode(ctx, bundle, usePath, s.gx + cx + eyeParallaxX, s.gy + cy + eyeParallaxY);
  }
  drawNode(ctx, bundle, `${basePath}/Eyelids`);
}

function drawTears(
  ctx: CanvasRenderingContext2D,
  bundle: RigAssetBundle,
  pfx: string,
  s: ExpressionState,
  side: 'Left' | 'Right'
): void {
  const set = s.tears === 'small' ? 'Small-Tears' : s.tears === 'big' ? 'Tears' : null;
  if (!set) return;
  const st = side === 'Right' ? s.eyeR : s.eyeL;
  const openRef = eyeRefNode(bundle, pfx, side, 'Open');
  const curRef = eyeRefNode(bundle, pfx, side, st);
  const ox = openRef && curRef ? Math.round(curRef.x + curRef.w / 2 - (openRef.x + openRef.w / 2)) : 0;
  const oy = openRef && curRef ? curRef.y + curRef.h - (openRef.y + openRef.h) : 0;
  drawNode(ctx, bundle, `${pfx}/Face/${set}/${side}`, ox, oy);
}

function drawBrow(
  ctx: CanvasRenderingContext2D,
  bundle: RigAssetBundle,
  pfx: string,
  side: 'Left' | 'Right',
  state: string,
  dy: number,
  rot: number,
  mode: 'center' | 'inner'
): void {
  const resolvedBrow = resolveAvailableBrowState(bundle, pfx, side, state);
  const p = `${pfx}/Face/Eyebrows/${resolvedBrow}/${side}`;
  const n = bundle.nodes[p];
  if (!n) return;
  let cx = n.x + n.w / 2;
  const cy = n.y + n.h / 2;
  if (mode === 'inner') {
    cx = side === 'Right' ? n.x + n.w : n.x;
  }
  ctx.save();
  ctx.translate(cx, cy + dy);
  ctx.rotate(((side === 'Right' ? rot : -rot) * Math.PI) / 180);
  ctx.translate(-cx, -cy);
  ctx.drawImage(n.image, n.x, n.y);
  ctx.restore();
}

function drawMouthNodeWithScale(
  ctx: CanvasRenderingContext2D,
  bundle: RigAssetBundle,
  path: string,
  mouthScale?: number
): void {
  const node = bundle.nodes[path];
  if (!node) return;
  const scale = typeof mouthScale === 'number' && Number.isFinite(mouthScale) ? mouthScale : 1;
  if (Math.abs(scale - 1) <= 1e-4) {
    drawNode(ctx, bundle, path);
    return;
  }
  const cx = node.x + node.w * 0.5;
  const cy = node.y + node.h * 0.5;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);
  drawNode(ctx, bundle, path);
  ctx.restore();
}

const SAME_CHART_LETTER_FALLBACKS: Record<string, readonly string[]> = {
  A: ['A', 'B'],
  B: ['B', 'A', 'C'],
  C: ['C', 'D', 'B'],
  D: ['D', 'C', 'B'],
  E: ['E', 'C', 'D', 'B'],
  F: ['F', 'B', 'C', 'A'],
  G: ['G', 'B', 'A'],
  H: ['H', 'B', 'C'],
};

export function resolveMouthChartNodePath(
  bundle: RigAssetBundle,
  pfx: string,
  chartName: string,
  letter: string
): string | null {
  const fallbacks = SAME_CHART_LETTER_FALLBACKS[letter] ?? [letter, 'B', 'A'];
  for (const candLetter of fallbacks) {
    const p = `${pfx}/Face/Mouth-${chartName}/${candLetter}`;
    if (bundle.nodes[p]) return p;
  }
  return null;
}

function drawMouth(
  ctx: CanvasRenderingContext2D,
  bundle: RigAssetBundle,
  pfx: string,
  s: ExpressionState
): void {
  const matchedRest =
    findMatchingVariantToken(bundle.capabilities.restingMouths, s.rest) || s.rest;
  if (s.mouthMode === 'rest') {
    const restPath = `${pfx}/Face/Resting-Mouth/${matchedRest}`;
    if (bundle.nodes[restPath]) {
      drawNode(ctx, bundle, restPath);
      return;
    }
    const fallbackRest = bundle.capabilities.restingMouths.find(
      (r) => bundle.nodes[`${pfx}/Face/Resting-Mouth/${r}`]
    );
    if (fallbackRest) {
      drawNode(ctx, bundle, `${pfx}/Face/Resting-Mouth/${fallbackRest}`);
    }
    return;
  }
  const matchedChart =
    findMatchingVariantToken(bundle.capabilities.mouthCharts, s.mouthMode) || s.mouthMode;
  const activeChartHit =
    resolveMouthChartNodePath(bundle, pfx, s.mouthMode, s.letter) ||
    (matchedChart !== s.mouthMode
      ? resolveMouthChartNodePath(bundle, pfx, matchedChart, s.letter)
      : null);
  if (activeChartHit) {
    drawMouthNodeWithScale(ctx, bundle, activeChartHit, s.mouthScale);
    return;
  }
  const neutralHit = resolveMouthChartNodePath(bundle, pfx, 'Neutral', s.letter);
  if (neutralHit) {
    drawMouthNodeWithScale(ctx, bundle, neutralHit, s.mouthScale);
    return;
  }
  const restPath = `${pfx}/Face/Resting-Mouth/${matchedRest}`;
  if (bundle.nodes[restPath]) {
    drawMouthNodeWithScale(ctx, bundle, restPath, s.mouthScale);
  }
}

function makeHeadMotion(s: ExpressionState) {
  const bd = s.bodyDy || 0;
  const nk = s.neck || 0;
  const pi = s.pitch || 0;
  return {
    hdx: (s.headDx || 0) + nk * 14,
    hdy: (s.headDy || 0) + bd + 12 * pi,
    hrot: (nk * 3 * Math.PI) / 180,
    bd,
  };
}

function applyHeadGlobal(
  ctx: CanvasRenderingContext2D,
  bundle: RigAssetBundle,
  P: ReturnType<typeof makeHeadMotion>,
  factor: number,
  squashX = 1,
  squashY = 1,
  ang?: HeadAngle
) {
  const pv = resolvePivotsForView(bundle.rigDefinition, ang).headPivot;
  ctx.translate(pv.x + P.hdx * factor, pv.y + P.hdy * factor);
  ctx.rotate(P.hrot * factor);
  if (Math.abs(squashX - 1) > 1e-4 || Math.abs(squashY - 1) > 1e-4) {
    ctx.scale(squashX, squashY);
  }
  ctx.translate(-pv.x, -pv.y);
}

function applyNeckGlobal(
  ctx: CanvasRenderingContext2D,
  bundle: RigAssetBundle,
  P: ReturnType<typeof makeHeadMotion>,
  posRatio: number,
  rotRatio: number,
  ang?: HeadAngle
) {
  const np = resolvePivotsForView(bundle.rigDefinition, ang).neckPivot;
  ctx.translate(np.x + P.hdx * posRatio, np.y + P.bd);
  ctx.rotate(P.hrot * rotRatio);
  ctx.translate(-np.x, -np.y);
}

export function resolveArmLayerPaths(
  bundle: RigAssetBundle,
  side: 'Left' | 'Right',
  code: string,
  view?: HeadAngle
): {
  pass: 'Behind' | 'Front';
  paths: string[];
  isSplit: boolean;
  upperArmPath?: string;
  forearmPath?: string;
  matchAngle?: string;
} {
  if (!code) {
    return {
      pass: 'Behind',
      paths: [],
      isSplit: false,
    };
  }
  const list =
    side === 'Right' ? bundle.capabilities.armPosesRight : bundle.capabilities.armPosesLeft;
  const discoveredMatch = list.find((a) => a.id === code);
  if (discoveredMatch) {
    return {
      pass: discoveredMatch.pass,
      paths: discoveredMatch.layerPaths,
      isSplit: Boolean(discoveredMatch.isSplit),
      upperArmPath:
        discoveredMatch.upperArmPath ||
        (discoveredMatch.isSplit ? discoveredMatch.layerPaths[0] : undefined),
      forearmPath:
        discoveredMatch.forearmPath ||
        (discoveredMatch.isSplit ? discoveredMatch.layerPaths[1] : undefined),
      matchAngle: discoveredMatch.matchAngle,
    };
  }
  if (code.startsWith('split:')) {
    const pass = code.startsWith('split:Behind') ? 'Behind' : 'Front';
    return {
      pass,
      paths: [`Body/${side}-Upper-Arm`, `Body/${side}-Forearm`],
      isSplit: true,
      upperArmPath: `Body/${side}-Upper-Arm`,
      forearmPath: `Body/${side}-Forearm`,
    };
  }
  const pass = code.charAt(0) === 'B' ? 'Behind' : 'Front';
  const files = ARM_POSE_FILES[pass][code.slice(2)] || [];
  const candidatePaths = files.map((f) => `Body/${side}-Arm-${pass}/${f}`);
  const hasAnyNode = candidatePaths.some(
    (p) =>
      Boolean(bundle.nodes[p]) ||
      Boolean(bundle.nodes[`Frt/${p}`]) ||
      Boolean(bundle.nodes[`Aren/${p}`]) ||
      Boolean(bundle.nodes[`Prof/${p}`]) ||
      Boolean(bundle.nodes[`Back34/${p}`]) ||
      Boolean(bundle.nodes[`Back0/${p}`])
  );
  if (!hasAnyNode && bundle.rigDefinition.rigMode !== 'aren_legacy') {
    const fallbackId = resolveArmPoseId(bundle.capabilities, side, code, view);
    if (fallbackId && fallbackId !== code) {
      return resolveArmLayerPaths(bundle, side, fallbackId, view);
    }
  }
  return {
    pass,
    paths: candidatePaths,
    isSplit: false,
  };
}

function computeArmGroupBounds(
  bundle: RigAssetBundle,
  pfx: string,
  side: 'Left' | 'Right',
  poseCode: string,
  view?: HeadAngle
): LayerBounds {
  const { paths } = resolveArmLayerPaths(bundle, side, poseCode, view);
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of paths) {
    const n = getBodyNode(bundle, pfx, p);
    if (n) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.w);
      maxY = Math.max(maxY, n.y + n.h);
    }
  }
  if (!Number.isFinite(minX)) {
    return { x: side === 'Right' ? 350 : 700, y: 480, w: 180, h: 300 };
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function computeFaceGroupBounds(
  bundle: RigAssetBundle,
  pfx: string,
  s: ExpressionState
): LayerBounds {
  const stableMouthNode =
    bundle.nodes[`${pfx}/Face/Resting-Mouth/Neutral`] ||
    bundle.nodes[
      s.mouthMode === 'rest'
        ? `${pfx}/Face/Resting-Mouth/${s.rest}`
        : `${pfx}/Face/Mouth-${s.mouthMode}/${s.letter}`
    ];
  const candidates = [
    stableMouthNode,
    bundle.nodes[`${pfx}/Face/Nose`],
    eyeRefNode(bundle, pfx, 'Right', s.eyeR),
    eyeRefNode(bundle, pfx, 'Left', s.eyeL),
  ].filter((x): x is NonNullable<typeof x> => Boolean(x));

  if (candidates.length === 0) {
    return { x: 470, y: 270, w: 200, h: 175 };
  }
  const minX = Math.min(...candidates.map((c) => c.x));
  const minY = Math.min(...candidates.map((c) => c.y));
  const maxX = Math.max(...candidates.map((c) => c.x + c.w));
  const maxY = Math.max(...candidates.map((c) => c.y + c.h));
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function drawRigScene(
  ctx: CanvasRenderingContext2D,
  bundle: RigAssetBundle,
  s: ExpressionState,
  profile: RigPoseProfile,
  options: {
    hideHair?: boolean;
    hiddenSlots?: ReadonlySet<string>;
    recordSlots?: Partial<Record<RigSlotId, RenderedSlotInfo>>;
  }
): void {
  const pfx = headAngleToInternalPrefix(s.ang);
  const yawKeys = getHeadAxisKeys(profile, s.ang, 'yaw');
  const pitchKeys = getHeadAxisKeys(profile, s.ang, 'pitch');
  const bodyKeys = getBodyPoseKeys(profile, s.ang);
  const bodyPitchKeys = getBodyPitchKeys(profile, s.ang);
  const effectiveBodyPitch = resolveEffectiveBodyPitch(s);

  const P = makeHeadMotion(s);
  const hx = (s.hairX || 0) * 10;
  const hy = (s.hairY || 0) * 8 + (s.hairDy || 0);
  const headSqX = s.headSquashX ?? 1;
  const headSqY = s.headSquashY ?? 1;
  const bodySqX = s.bodySquashX ?? 1;
  const bodySqY = s.bodySquashY ?? 1;
  const isBackView = s.ang === 'back34' || s.ang === 'back0';
  const isProfile = s.ang === 'profile';

  const headAxesCache: Partial<Record<HeadSlotId, DualAxisEvaluatedTransform>> = {};
  const getHeadAxes = (slot: HeadSlotId): DualAxisEvaluatedTransform => {
    const existing = headAxesCache[slot];
    if (existing) return existing;
    const res = evaluateHeadSlotAxes(slot, s.yaw, s.pitch, yawKeys, pitchKeys);
    headAxesCache[slot] = res;
    return res;
  };
  const getHeadT = (slot: HeadSlotId): EvaluatedTransform => getHeadAxes(slot).combined;
  const getHeadLocalMat = (slot: HeadSlotId, bounds: LayerBounds): Mat2D => {
    const axes = getHeadAxes(slot);
    return buildDualAxisMat2D(bounds, axes.yawT, axes.pitchT);
  };
  const bodyAxesCache: Partial<Record<BodySlotId, DualAxisBodyTransform>> = {};
  const getBodyAxes = (slot: BodySlotId): DualAxisBodyTransform => {
    const existing = bodyAxesCache[slot];
    if (existing) return existing;
    const res = evaluateBodySlotAxes(slot, s.bodyTurn, effectiveBodyPitch, bodyKeys, bodyPitchKeys);
    bodyAxesCache[slot] = res;
    return res;
  };
  const getBodyT = (slot: BodySlotId): EvaluatedTransform => getBodyAxes(slot).combined;
  const getBodyLocalMat = (slot: BodySlotId, bounds: LayerBounds): Mat2D => {
    const axes = getBodyAxes(slot);
    return buildDualAxisMat2D(bounds, axes.turnT, axes.pitchT);
  };

  const recordSlot = (
    slotId: RigSlotId,
    bounds: LayerBounds,
    t: EvaluatedTransform,
    extraDx = 0,
    extraDy = 0
  ) => {
    if (!options.recordSlots) return;
    const effectiveT: EvaluatedTransform = {
      ...t,
      dx: t.dx + extraDx,
      dy: t.dy + extraDy,
    };
    const transformed = computeTransformedBounds(bounds, effectiveT);
    const pivotPx = getPivotPointPx(bounds, effectiveT.pivot9);
    options.recordSlots[slotId] = {
      slotId,
      sourceBounds: bounds,
      transformedBounds: transformed,
      pivotPx: { x: pivotPx.x + effectiveT.dx, y: pivotPx.y + effectiveT.dy },
      pivot9: effectiveT.pivot9,
      dx: effectiveT.dx,
      dy: effectiveT.dy,
      scaleX: effectiveT.scaleX,
      scaleY: effectiveT.scaleY,
      rotation: effectiveT.rotation,
      restCenter: { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 },
      currentCenter: {
        x: transformed.x + transformed.w / 2,
        y: transformed.y + transformed.h / 2,
      },
    };
  };

  // Evaluate Head & Body transforms
  const tBackHair = getHeadT('backHair');
  const tFarEar = getHeadT('farEar');
  const tHeadBase = getHeadT('headBase');
  const tFrontHair = getHeadT('frontHair');
  const tMiddleLock = getHeadT('middleLock');
  const tNearEar = getHeadT('nearEar');
  const tFaceGroup = getHeadT('faceGroup');
  const tNose = getHeadT('nose');
  const tFarEye = getHeadT('farEye');
  const tNearEye = getHeadT('nearEye');
  const tFarBrow = getHeadT('farBrow');
  const tNearBrow = getHeadT('nearBrow');
  const tMole = getHeadT('mole');
  const tFaceHair = getHeadT('faceHair');
  const tSideHairR = getHeadT('sideHairRight');
  const tSideHairL = getHeadT('sideHairLeft');
  const tBlush = getHeadT('blush');
  const tForeheadShadow = getHeadT('foreheadShadow');
  const tSweatDrop = getHeadT('sweatDrop');
  const tAngerVein = getHeadT('angerVein');
  const tNeckHead = getHeadT('neck');
  const tNeckShadow = getHeadT('neckShadow');

  const tTorso = getBodyT('torso');
  const tTorsoShadow = getBodyT('torsoShadow');
  const tArmR = getBodyT('armRight');
  const tArmL = getBodyT('armLeft');
  const tLegs = getBodyT('legs');
  const tNeckBody = getBodyT('neckBody');
  const tShirtBack = getBodyT('shirtBack');
  const tCloak = getBodyT('cloak');

  // Evaluate Pose-0 baselines (allows Pose 0 edits on parent to drive children cleanly even in legacy compatibility mode)
  const headBaseZeroAxes = evaluateHeadSlotAxes('headBase', 0, 0, yawKeys, pitchKeys);
  const torsoZeroAxes = evaluateBodySlotAxes('torso', 0, 0, bodyKeys, bodyPitchKeys);

  const viewPivots = resolvePivotsForView(bundle.rigDefinition, s.ang);
  const squashPivot = viewPivots.bodySquashPivot;
  const bodySqMat: Mat2D =
    Math.abs(bodySqX - 1) > 1e-4 || Math.abs(bodySqY - 1) > 1e-4
      ? buildCanvasPivotMat2D(squashPivot, 0, 0, 0, bodySqX, bodySqY)
      : IDENTITY_MAT2D;

  // Active Custom Rig Slots for this angle
  const activeCustomSlots = (bundle.rigDefinition?.customSlots || []).filter(
    (cs) => cs.views === 'all' || cs.views.includes(s.ang)
  );

  const computeCustomSlotNodes = (cs: CustomRigSlotDef) =>
    cs.sourcePaths
      .map((_, idx) => bundle.nodes[`Custom/${cs.id}/${idx}`])
      .filter((n): n is NonNullable<typeof n> => Boolean(n));

  const computeCustomSlotBounds = (cs: CustomRigSlotDef): LayerBounds | null => {
    const cNodes = computeCustomSlotNodes(cs);
    if (cNodes.length === 0) return null;
    const minX = Math.min(...cNodes.map((n) => n.x));
    const minY = Math.min(...cNodes.map((n) => n.y));
    const maxX = Math.max(...cNodes.map((n) => n.x + n.w));
    const maxY = Math.max(...cNodes.map((n) => n.y + n.h));
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  };

  const evaluateCustomSlotTransform = (cs: CustomRigSlotDef): EvaluatedTransform => {
    const vo = cs.viewOffsets?.[s.ang];
    const baseT =
      cs.axisGroup === 'head'
        ? evaluateCustomHeadSlotAxes(
            cs.id,
            s.yaw,
            s.pitch,
            yawKeys.custom,
            pitchKeys.custom,
            cs.defaultPivot9
          ).combined
        : evaluateCustomBodySlotAxes(
            cs.id,
            s.bodyTurn,
            effectiveBodyPitch,
            bodyKeys.custom,
            bodyPitchKeys.custom,
            cs.defaultPivot9
          ).combined;

    if (!vo) return baseT;
    return {
      ...baseT,
      dx: baseT.dx + (vo.dx || 0),
      dy: baseT.dy + (vo.dy || 0),
      scaleX: baseT.scaleX * (vo.scale ?? 1),
      scaleY: baseT.scaleY * (vo.scale ?? 1),
    };
  };

  const evaluateCustomSlotLocalMat = (cs: CustomRigSlotDef, bounds: LayerBounds): Mat2D => {
    const vo = cs.viewOffsets?.[s.ang];
    const dual =
      cs.axisGroup === 'head'
        ? (() => {
            const axes = evaluateCustomHeadSlotAxes(
              cs.id,
              s.yaw,
              s.pitch,
              yawKeys.custom,
              pitchKeys.custom,
              cs.defaultPivot9
            );
            return buildDualAxisMat2D(bounds, axes.yawT, axes.pitchT);
          })()
        : (() => {
            const axes = evaluateCustomBodySlotAxes(
              cs.id,
              s.bodyTurn,
              effectiveBodyPitch,
              bodyKeys.custom,
              bodyPitchKeys.custom,
              cs.defaultPivot9
            );
            return buildDualAxisMat2D(bounds, axes.turnT, axes.pitchT);
          })();
    if (!vo) return dual;
    const cx = bounds.x + bounds.w / 2;
    const cy = bounds.y + bounds.h / 2;
    const voMat = buildCanvasPivotMat2D(
      { x: cx, y: cy },
      vo.dx || 0,
      vo.dy || 0,
      0,
      vo.scale ?? 1,
      vo.scale ?? 1
    );
    return mulMat2D(voMat, dual);
  };

  // Pre-resolve layer assets so the Parent-Child 2D solver runs ONCE topologically before painting Z-order
  const legsPath =
    s.legsMode === 'front'
      ? 'Body/Legs-F'
      : s.legsMode === 'q3'
        ? 'Body/Legs-S'
        : s.legsMode === 'side'
          ? 'Body/Legs-Side'
          : s.legsMode === 'back34'
            ? 'Body/Legs-Back-3Q'
            : s.legsMode === 'back0'
              ? 'Body/Legs-Back-0'
              : s.ang === 'fr'
                ? 'Body/Legs-F'
                : s.ang === 'profile'
                  ? 'Body/Legs-Side'
                  : s.ang === 'back34'
                    ? 'Body/Legs-Back-3Q'
                    : s.ang === 'back0'
                      ? 'Body/Legs-Back-0'
                      : 'Body/Legs-S';
  const legsNode =
    getBodyNode(bundle, pfx, legsPath) ||
    (legsPath === 'Body/Legs-Side' ? getBodyNode(bundle, pfx, 'Body/Legs-S') : null) ||
    (legsPath === 'Body/Legs-Back-3Q' ? getBodyNode(bundle, pfx, 'Body/Legs-S') : null) ||
    (legsPath === 'Body/Legs-Back-0' ? getBodyNode(bundle, pfx, 'Body/Legs-F') : null) ||
    getBodyNode(bundle, pfx, 'Body/Legs-F') ||
    getBodyNode(bundle, pfx, 'Body/Legs-S');

  const legRightNode =
    getBodyNode(bundle, pfx, 'Body/Right-Leg') ||
    getBodyNode(bundle, pfx, 'Body/Legs/Right') ||
    null;
  const legLeftNode =
    getBodyNode(bundle, pfx, 'Body/Left-Leg') ||
    getBodyNode(bundle, pfx, 'Body/Legs/Left') ||
    null;
  const hasSeparateLegs = Boolean(legRightNode || legLeftNode);
  const tLegRight = getBodyT('legRight');
  const tLegLeft = getBodyT('legLeft');

  const hasViewTorso = Boolean(
    bundle.nodes[`${pfx}/Body/Torso/Base`] || bundle.nodes[`${pfx}/Body/Torso/Line`]
  );
  const torsoBase = getBodyNode(bundle, pfx, 'Body/Torso/Base');
  const torsoShadow = hasViewTorso
    ? bundle.nodes[`${pfx}/Body/Torso/Shadow`] || null
    : getBodyNode(bundle, pfx, 'Body/Torso/Shadow');
  const torsoLine = hasViewTorso
    ? bundle.nodes[`${pfx}/Body/Torso/Line`] || null
    : getBodyNode(bundle, pfx, 'Body/Torso/Line');
  const torsoShadowOffsetOverride = resolveEffectiveTorsoShadowOffsetX(bundle.rigDefinition, s, s.ang);
  const baseTsh =
    torsoShadowOffsetOverride !== null
      ? torsoShadowOffsetOverride
      : s.ang === 'fr' || s.ang === 'back0'
        ? bodyKeys.torsoShadowBaseFr
        : bodyKeys.torsoShadowBaseQ3;

  const legacyArenFallback = bundle.rigDefinition?.rigMode === 'aren_legacy';
  const hasViewNeckBase = Boolean(
    bundle.nodes[`${pfx}/Neck/Base/Color`] || bundle.nodes[`${pfx}/Neck/Base/Line`]
  );
  const neckColor =
    bundle.nodes[`${pfx}/Neck/Base/Color`] ||
    (!hasViewNeckBase ? bundle.nodes['Shared/Neck/Base/Color'] : undefined) ||
    (legacyArenFallback ? bundle.nodes['Aren/Neck/Base/Color'] : undefined);
  const neckShadow =
    bundle.nodes[`${pfx}/Neck/Base/Shadow`] ||
    (!hasViewNeckBase ? bundle.nodes['Shared/Neck/Base/Shadow'] : undefined) ||
    (legacyArenFallback ? bundle.nodes['Aren/Neck/Base/Shadow'] : undefined);
  const neckLine =
    bundle.nodes[`${pfx}/Neck/Base/Line`] ||
    (!hasViewNeckBase ? bundle.nodes['Shared/Neck/Base/Line'] : undefined) ||
    (legacyArenFallback ? bundle.nodes['Aren/Neck/Base/Line'] : undefined);
  const neckBackShirt =
    bundle.nodes[`${pfx}/Neck/Shirt-Back`] ||
    bundle.nodes['Shared/Neck/Shirt-Back'] ||
    (legacyArenFallback ? bundle.nodes['Aren/Neck/Shirt-Back'] : undefined);
  const neckFrontShirt =
    bundle.nodes[`${pfx}/Neck/Shirt-Front`] ||
    bundle.nodes['Shared/Neck/Shirt-Front'] ||
    (legacyArenFallback ? bundle.nodes['Aren/Neck/Shirt-Front'] : undefined);

  const parentRules = resolveEffectiveParentMap(
    bundle.rigDefinition,
    s.ang,
    activeCustomSlots
  );
  const isFullAdditiveMode =
    bundle.rigDefinition?.hierarchyCompensation !== 'socket_deltas_only';
  const isCompatChild = (slotId: RigSlotId): boolean =>
    !isFullAdditiveMode && !hasCustomParentOverride(bundle.rigDefinition, s.ang, slotId);

  const connectsToTorsoWithPos = (slotId: RigSlotId): boolean => {
    if (!torsoBase) return false;
    const visited = new Set<string>([slotId]);
    let cur: RigSlotId = slotId;
    while (true) {
      const rule = parentRules[cur];
      if (!rule || rule.parentSlotId === 'root' || !rule.inheritance.inheritPosition) {
        return false;
      }
      if (rule.parentSlotId === 'torso') return true;
      if (visited.has(rule.parentSlotId)) return false;
      visited.add(rule.parentSlotId);
      cur = rule.parentSlotId;
    }
  };

  const armRBounds = computeArmGroupBounds(bundle, pfx, 'Right', s.armR, s.ang);
  const armLBounds = computeArmGroupBounds(bundle, pfx, 'Left', s.armL, s.ang);
  const backHairNode = bundle.nodes[`${pfx}/Back-Hair`];
  const farEarNode = bundle.nodes[`${pfx}/Right-Ear`];
  const headBaseNode = bundle.nodes[`${pfx}/Head-Base`];
  const frontHairNode = bundle.nodes[`${pfx}/Front-Hair`];
  const midLockNode = bundle.nodes[`${pfx}/Middle-Lock`];
  const nearEarNode = bundle.nodes[`${pfx}/Left-Ear`];
  const faceClusterBounds = computeFaceGroupBounds(bundle, pfx, s);
  const activeMouthNode =
    isProfile && bundle.nodes['Prof/Face/Mouth']
      ? bundle.nodes['Prof/Face/Mouth']
      : bundle.nodes[
          s.mouthMode === 'rest'
            ? `${pfx}/Face/Resting-Mouth/${s.rest}`
            : `${pfx}/Face/Mouth-${s.mouthMode}/${s.letter}`
        ];
  const faceBounds: LayerBounds = activeMouthNode
    ? { x: activeMouthNode.x, y: activeMouthNode.y, w: activeMouthNode.w, h: activeMouthNode.h }
    : faceClusterBounds;
  const noseNode = bundle.nodes[`${pfx}/Face/Nose`];
  const farEyeRef = eyeRefNode(bundle, pfx, 'Right', s.eyeR);
  const nearEyeRef = isProfile
    ? bundle.nodes['Prof/Face/Eye'] || eyeRefNode(bundle, 'Prof', 'Left', s.eyeL)
    : eyeRefNode(bundle, pfx, 'Left', s.eyeL);
  const farBrowResolved = resolveAvailableBrowState(bundle, pfx, 'Right', s.browR);
  const farBrowNode = bundle.nodes[`${pfx}/Face/Eyebrows/${farBrowResolved}/Right`];
  const nearBrowResolved = resolveAvailableBrowState(bundle, pfx, 'Left', s.browL);
  const nearBrowNode = isProfile
    ? bundle.nodes['Prof/Face/Eyebrow'] ||
      bundle.nodes[`Prof/Face/Eyebrows/${nearBrowResolved}/Left`] ||
      bundle.nodes[`Prof/Face/Eyebrows/${s.browL}/Left`]
    : bundle.nodes[`${pfx}/Face/Eyebrows/${nearBrowResolved}/Left`];
  const moleNodeRef = bundle.nodes[`${pfx}/Mole`];
  const faceHairNodeRef = bundle.nodes[`${pfx}/Face/Resting-Mouth/Face-Hair`];
  const sideHairRNode = bundle.nodes['Secondary/Side-Hair-Right'];
  const sideHairLNode = bundle.nodes['Secondary/Side-Hair-Left'];
  const cloakNode = bundle.nodes['Secondary/Cloak'];
  const blushNode = bundle.nodes['Reactions/Blush'];
  const foreheadShadowNode = bundle.nodes['Reactions/Forehead-Shadow'];
  const sweatDropNode = bundle.nodes['Reactions/Sweat-Drop'];
  const angerVeinNode = bundle.nodes['Reactions/Anger-Vein'];

  const pv = viewPivots.headPivot;
  const np = viewPivots.neckPivot;
  const headOnlyHdy = (s.headDy || 0) + 12 * (s.pitch || 0);
  const headOnlyMat = buildCanvasPivotMat2D(
    pv,
    P.hdx,
    headOnlyHdy,
    P.hrot,
    headSqX,
    headSqY
  );
  const headFullMat = buildCanvasPivotMat2D(
    pv,
    P.hdx,
    P.hdy,
    P.hrot,
    headSqX,
    headSqY
  );
  const torsoParentedToLegs =
    Boolean(legsNode) &&
    parentRules.torso?.parentSlotId === 'legs' &&
    parentRules.torso?.inheritance?.inheritPosition;
  const neckFollowsTorso = connectsToTorsoWithPos('neck');
  const headFollowsTorso = connectsToTorsoWithPos('headBase');
  const torsoGlobalMat = mulMat2D(bodySqMat, [1, 0, 0, 1, 0, P.bd]);
  const torsoOwnGlobalMat: Mat2D = torsoParentedToLegs
    ? [1, 0, 0, 1, 0, P.bd]
    : torsoGlobalMat;

  const hierarchyInputs: Record<string, HierarchicalSlotInput> = {};

  if (legsNode && !hasSeparateLegs) {
    const lb: LayerBounds = { x: legsNode.x, y: legsNode.y, w: legsNode.w, h: legsNode.h };
    hierarchyInputs.legs = {
      slotId: 'legs',
      bounds: lb,
      localTransform: tLegs,
      localMatrixOverride: getBodyLocalMat('legs', lb),
      globalExtraMatrix: bodySqMat,
    };
  }
  if (legRightNode) {
    const lrb: LayerBounds = { x: legRightNode.x, y: legRightNode.y, w: legRightNode.w, h: legRightNode.h };
    hierarchyInputs.legRight = {
      slotId: 'legRight',
      bounds: lrb,
      localTransform: tLegRight,
      localMatrixOverride: getBodyLocalMat('legRight', lrb),
      globalExtraMatrix: bodySqMat,
    };
  }
  if (legLeftNode) {
    const llb: LayerBounds = { x: legLeftNode.x, y: legLeftNode.y, w: legLeftNode.w, h: legLeftNode.h };
    hierarchyInputs.legLeft = {
      slotId: 'legLeft',
      bounds: llb,
      localTransform: tLegLeft,
      localMatrixOverride: getBodyLocalMat('legLeft', llb),
      globalExtraMatrix: bodySqMat,
    };
  }
  if (torsoBase) {
    const tb: LayerBounds = { x: torsoBase.x, y: torsoBase.y, w: torsoBase.w, h: torsoBase.h };
    const torsoPitchParams = getBodyPitchPerspectiveParams(s.ang);
    const hasTorsoPitchWarp = Math.abs(effectiveBodyPitch) > 1e-4;
    const torsoCenterX = tb.x + tb.w * 0.5;
    const torsoH = Math.max(1, tb.h);
    const torsoWarpFn = hasTorsoPitchWarp
      ? (pt: { x: number; y: number }) => {
          const v = Math.max(0, Math.min(1, (pt.y - tb.y) / torsoH));
          const w = Math.pow(1 - v, 1.12);
          const rowScaleX =
            effectiveBodyPitch >= 0
              ? 1 + effectiveBodyPitch * torsoPitchParams.topScaleXDelta * w
              : 1 +
                Math.abs(effectiveBodyPitch) *
                  (torsoPitchParams.topScaleXDeltaBack ?? 0.03) *
                  w;
          const rowShiftX =
            effectiveBodyPitch *
            torsoPitchParams.facingSign *
            torsoPitchParams.topShiftFracW *
            tb.w *
            w;
          return {
            x: torsoCenterX + (pt.x - torsoCenterX) * rowScaleX + rowShiftX,
            y: pt.y,
          };
        }
      : undefined;
    hierarchyInputs.torso = {
      slotId: 'torso',
      bounds: tb,
      localTransform: tTorso,
      localMatrixOverride: getBodyLocalMat('torso', tb),
      globalExtraMatrix: torsoOwnGlobalMat,
      baselineParentMatrix: mulMat2D(
        torsoOwnGlobalMat,
        buildDualAxisMat2D(tb, torsoZeroAxes.turnT, torsoZeroAxes.pitchT)
      ),
      skipParentLocalTransform: isCompatChild('torso'),
      parentPointWarpFn: torsoWarpFn,
    };
  }
  if (torsoShadow) {
    const tsb: LayerBounds = { x: torsoShadow.x + baseTsh, y: torsoShadow.y, w: torsoShadow.w, h: torsoShadow.h };
    hierarchyInputs.torsoShadow = {
      slotId: 'torsoShadow',
      bounds: tsb,
      localTransform: tTorsoShadow,
      localMatrixOverride: getBodyLocalMat('torsoShadow', tsb),
      skipParentLocalTransform: isCompatChild('torsoShadow'),
    };
  }
  // Física coherente de rotación del torso en Pitch de vistas anguladas (q3/profile/back34):
  // - Cuello (y headBase por herencia) sigue una fracción sutil (35%) para no verse desconectado.
  // - Brazos compensan parcialmente por gravedad (75%) alrededor del socket del hombro para colgar natural.
  const isAngledPitchView = s.ang === 'q3' || s.ang === 'profile' || s.ang === 'back34';
  const torsoBoundsForSocket: LayerBounds | undefined = torsoBase
    ? { x: torsoBase.x, y: torsoBase.y, w: torsoBase.w, h: torsoBase.h }
    : undefined;
  const torsoPitchAxes =
    isAngledPitchView && torsoBase && Math.abs(effectiveBodyPitch) > 1e-4
      ? evaluateBodySlotAxes('torso', s.bodyTurn, effectiveBodyPitch, bodyKeys, bodyPitchKeys)
      : null;
  const torsoPitchRotRad =
    torsoPitchAxes && Math.abs(torsoPitchAxes.pitchT.rotation) > 1e-4
      ? (torsoPitchAxes.pitchT.rotation * Math.PI) / 180
      : 0;
  const TORSO_PITCH_HEAD_FOLLOW = 0.35;
  const TORSO_PITCH_ARM_GRAVITY_COMP = 0.75;

  const armRCompMat =
    torsoPitchRotRad !== 0 &&
    torsoBoundsForSocket &&
    parentRules.armRight?.parentSlotId === 'torso' &&
    parentRules.armRight.inheritance.inheritRotation &&
    !isCompatChild('armRight')
      ? buildCanvasPivotMat2D(
          computeDefaultSocketAnchor(
            armRBounds,
            torsoBoundsForSocket,
            parentRules.armRight,
            'armRight'
          ),
          0,
          0,
          -torsoPitchRotRad * TORSO_PITCH_ARM_GRAVITY_COMP,
          1,
          1
        )
      : undefined;
  const armLCompMat =
    torsoPitchRotRad !== 0 &&
    torsoBoundsForSocket &&
    parentRules.armLeft?.parentSlotId === 'torso' &&
    parentRules.armLeft.inheritance.inheritRotation &&
    !isCompatChild('armLeft')
      ? buildCanvasPivotMat2D(
          computeDefaultSocketAnchor(
            armLBounds,
            torsoBoundsForSocket,
            parentRules.armLeft,
            'armLeft'
          ),
          0,
          0,
          -torsoPitchRotRad * TORSO_PITCH_ARM_GRAVITY_COMP,
          1,
          1
        )
      : undefined;

  hierarchyInputs.armRight = {
    slotId: 'armRight',
    bounds: armRBounds,
    localTransform: tArmR,
    localMatrixOverride: getBodyLocalMat('armRight', armRBounds),
    globalExtraMatrix: parentRules.armRight?.parentSlotId === 'torso' ? armRCompMat : torsoGlobalMat,
    skipParentLocalTransform: isCompatChild('armRight'),
  };
  hierarchyInputs.armLeft = {
    slotId: 'armLeft',
    bounds: armLBounds,
    localTransform: tArmL,
    localMatrixOverride: getBodyLocalMat('armLeft', armLBounds),
    globalExtraMatrix: parentRules.armLeft?.parentSlotId === 'torso' ? armLCompMat : torsoGlobalMat,
    skipParentLocalTransform: isCompatChild('armLeft'),
  };
  if (neckFrontShirt || neckBackShirt) {
    const nbRef = neckFrontShirt || neckBackShirt!;
    const nbb: LayerBounds = { x: nbRef.x, y: nbRef.y, w: nbRef.w, h: nbRef.h };
    hierarchyInputs.neckBody = {
      slotId: 'neckBody',
      bounds: nbb,
      localTransform: tNeckBody,
      localMatrixOverride: getBodyLocalMat('neckBody', nbb),
      globalExtraMatrix:
        parentRules.neckBody?.parentSlotId === 'torso'
          ? undefined
          : [1, 0, 0, 1, 0, P.bd],
    };
  }
  if (neckBackShirt) {
    const sbb: LayerBounds = { x: neckBackShirt.x, y: neckBackShirt.y, w: neckBackShirt.w, h: neckBackShirt.h };
    hierarchyInputs.shirtBack = {
      slotId: 'shirtBack',
      bounds: sbb,
      localTransform: tShirtBack,
      localMatrixOverride: getBodyLocalMat('shirtBack', sbb),
      globalExtraMatrix:
        parentRules.shirtBack?.parentSlotId === 'torso'
          ? undefined
          : [1, 0, 0, 1, 0, P.bd],
    };
  }
  if (cloakNode) {
    const cb: LayerBounds = { x: cloakNode.x, y: cloakNode.y, w: cloakNode.w, h: cloakNode.h };
    hierarchyInputs.cloak = {
      slotId: 'cloak',
      bounds: cb,
      localTransform: tCloak,
      localMatrixOverride: getBodyLocalMat('cloak', cb),
      globalExtraMatrix: [1, 0, 0, 1, (s.cloakX || 0) * 12, (s.cloakY || 0) * 8],
      skipParentLocalTransform: isCompatChild('cloak'),
    };
  }
  if (neckColor) {
    const nb: LayerBounds = { x: neckColor.x, y: neckColor.y, w: neckColor.w, h: neckColor.h };
    // Doble canal sumativo del cuello:
    // Canal Cuerpo: aporta seguimiento cervical en Pitch (cervicalAdjust) + ajuste clavicular en Yaw (bodyNeckAdjust).
    // Canal Cabeza: conserva íntegros los keyframes propios del cuello en head*Yaw / head*Pitch (tNeckHead).
    const bodyPitchParams = getBodyPitchPerspectiveParams(s.ang);
    const cervicalRefW = torsoBase?.w || nb.w * 2.6;
    const hasBodyPitch = Math.abs(effectiveBodyPitch) > 1e-4;
    const cervicalAdj = evaluateCervicalAdjust(bodyPitchKeys, effectiveBodyPitch);
    const cervicalRotCustomDeg = evaluateBodyPitchNeckRotation(bodyPitchKeys, effectiveBodyPitch);
    const bodyYawNeckAdj = evaluateBodyYawNeckAdjust(bodyKeys, s.bodyTurn);
    const neckReceivesTorsoWarp = Boolean(torsoBase) && neckFollowsTorso && !isCompatChild('neck');
    const netNeckSpineFracW = neckReceivesTorsoWarp
      ? bodyPitchParams.spineArcDxFracW - bodyPitchParams.topShiftFracW
      : bodyPitchParams.spineArcDxFracW;
    const cervicalExtraDx =
      (hasBodyPitch
        ? effectiveBodyPitch *
          bodyPitchParams.facingSign *
          netNeckSpineFracW *
          cervicalRefW
        : 0) +
      cervicalAdj.dx +
      bodyYawNeckAdj.dx;
    const cervicalExtraDy = cervicalAdj.dy;
    const cervicalScaleY = Math.max(0.65, Math.min(1.3, cervicalAdj.scaleY));
    const torsoPitchHeadFollowRad =
      torsoPitchRotRad !== 0 &&
      parentRules.neck?.parentSlotId === 'torso' &&
      !parentRules.neck.inheritance.inheritRotation &&
      !isCompatChild('neck')
        ? torsoPitchRotRad * TORSO_PITCH_HEAD_FOLLOW
        : 0;
    const cervicalRotRad =
      (hasBodyPitch
        ? effectiveBodyPitch * bodyPitchParams.facingSign * bodyPitchParams.cervicalRotRad
        : 0) +
      ((cervicalRotCustomDeg + bodyYawNeckAdj.rotation) * Math.PI) / 180 +
      torsoPitchHeadFollowRad;
    const neckMat = buildCanvasPivotMat2D(
      np,
      P.hdx * bodyKeys.neckFollowHeadPos + cervicalExtraDx,
      (neckFollowsTorso ? 0 : torsoBase ? 0 : P.bd) + cervicalExtraDy,
      P.hrot * bodyKeys.neckFollowHeadRot + cervicalRotRad,
      bodyYawNeckAdj.scaleX,
      cervicalScaleY
    );
    hierarchyInputs.neck = {
      slotId: 'neck',
      bounds: nb,
      localTransform: tNeckHead,
      localMatrixOverride: getHeadLocalMat('neck', nb),
      globalExtraMatrix: neckMat,
    };
  }
  if (neckShadow) {
    const nsb: LayerBounds = { x: neckShadow.x, y: neckShadow.y, w: neckShadow.w, h: neckShadow.h };
    hierarchyInputs.neckShadow = {
      slotId: 'neckShadow',
      bounds: nsb,
      localTransform: tNeckShadow,
      localMatrixOverride: getHeadLocalMat('neckShadow', nsb),
      skipParentLocalTransform: isCompatChild('neckShadow'),
    };
  }
  if (headBaseNode) {
    const hb: LayerBounds = { x: headBaseNode.x, y: headBaseNode.y, w: headBaseNode.w, h: headBaseNode.h };
    const headBaseMat = headFollowsTorso ? headOnlyMat : torsoBase ? headOnlyMat : headFullMat;
    hierarchyInputs.headBase = {
      slotId: 'headBase',
      bounds: hb,
      localTransform: tHeadBase,
      localMatrixOverride: getHeadLocalMat('headBase', hb),
      globalExtraMatrix: headBaseMat,
      baselineParentMatrix: mulMat2D(
        headBaseMat,
        buildDualAxisMat2D(hb, headBaseZeroAxes.yawT, headBaseZeroAxes.pitchT)
      ),
    };
  }
  if (backHairNode) {
    const bhb: LayerBounds = { x: backHairNode.x, y: backHairNode.y, w: backHairNode.w, h: backHairNode.h };
    hierarchyInputs.backHair = {
      slotId: 'backHair',
      bounds: bhb,
      localTransform: tBackHair,
      localMatrixOverride: getHeadLocalMat('backHair', bhb),
      globalExtraMatrix: [1, 0, 0, 1, hx, hy],
      skipParentLocalTransform: isCompatChild('backHair'),
    };
  }
  if (farEarNode) {
    const feb: LayerBounds = { x: farEarNode.x, y: farEarNode.y, w: farEarNode.w, h: farEarNode.h };
    hierarchyInputs.farEar = {
      slotId: 'farEar',
      bounds: feb,
      localTransform: tFarEar,
      localMatrixOverride: getHeadLocalMat('farEar', feb),
      skipParentLocalTransform: isCompatChild('farEar'),
    };
  }
  if (frontHairNode) {
    const fhBounds: LayerBounds = { x: frontHairNode.x, y: frontHairNode.y, w: frontHairNode.w, h: frontHairNode.h };
    const fhLocalMat = getHeadLocalMat('frontHair', fhBounds);
    hierarchyInputs.frontHair = {
      slotId: 'frontHair',
      bounds: fhBounds,
      localTransform: tFrontHair,
      localMatrixOverride: fhLocalMat,
      globalExtraMatrix: [1, 0, 0, 1, 0.5 * hx, 0.5 * hy],
      baselineParentMatrix: mulMat2D([1, 0, 0, 1, 0.5 * hx, 0.5 * hy], fhLocalMat),
      skipParentLocalTransform: isCompatChild('frontHair'),
    };
  }
  if (midLockNode) {
    const mlb: LayerBounds = { x: midLockNode.x, y: midLockNode.y, w: midLockNode.w, h: midLockNode.h };
    hierarchyInputs.middleLock = {
      slotId: 'middleLock',
      bounds: mlb,
      localTransform: tMiddleLock,
      localMatrixOverride: getHeadLocalMat('middleLock', mlb),
      globalExtraMatrix: [1, 0, 0, 1, 0.5 * hx, 0.5 * hy],
      skipParentLocalTransform: isCompatChild('middleLock'),
    };
  }
  if (nearEarNode) {
    const neb: LayerBounds = { x: nearEarNode.x, y: nearEarNode.y, w: nearEarNode.w, h: nearEarNode.h };
    hierarchyInputs.nearEar = {
      slotId: 'nearEar',
      bounds: neb,
      localTransform: tNearEar,
      localMatrixOverride: getHeadLocalMat('nearEar', neb),
      skipParentLocalTransform: isCompatChild('nearEar'),
    };
  }
  // Live2D-style orthogonal parent deformer (`faceCluster`) above facial features.
  // Separates block Posición X/Y and Escorzo from individual child parallax without mutating children.
  const smoothT = (v: number) => {
    const t = Math.max(0, Math.min(1, Math.abs(v || 0)));
    return t * t * (3 - 2 * t);
  };
  const buildFaceClusterMat = (): Mat2D => {
    const yawAmt = smoothT(s.yaw);
    const pitchAmt = smoothT(s.pitch);
    const yDef = yawAmt > 1e-4 ? getFaceClusterDeformer(yawKeys, s.yaw < 0 ? 'minus1' : 'plus1') : null;
    const pDef = pitchAmt > 1e-4 ? getFaceClusterDeformer(pitchKeys, s.pitch < 0 ? 'minus1' : 'plus1') : null;

    let mat: Mat2D = IDENTITY_MAT2D;
    if (yDef) {
      const dx = yDef.dx * yawAmt;
      const dy = yDef.dy * yawAmt;
      const sx = 1 + (yDef.scaleX - 1) * yawAmt;
      const sy = 1 + (yDef.scaleY - 1) * yawAmt;
      if (
        Math.abs(dx) > 1e-4 ||
        Math.abs(dy) > 1e-4 ||
        Math.abs(sx - 1) > 1e-4 ||
        Math.abs(sy - 1) > 1e-4
      ) {
        let biasX = 0.5;
        if (s.ang === 'fr' || s.ang === 'back0') {
          biasX = s.yaw < 0 ? 0.3 : 0.7;
        } else if (farEyeRef && noseNode) {
          const backCx = farEyeRef.x + farEyeRef.w * 0.5;
          const frontCx = noseNode.x + noseNode.w * 0.5;
          biasX = backCx < frontCx ? 0.3 : 0.7;
        } else {
          biasX = 0.3;
        }
        const yPiv = {
          x: faceClusterBounds.x + faceClusterBounds.w * biasX,
          y: faceClusterBounds.y + faceClusterBounds.h * 0.5,
        };
        mat = mulMat2D(buildCanvasPivotMat2D(yPiv, dx, dy, 0, sx, sy), mat);
      }
    }
    if (pDef) {
      const dx = pDef.dx * pitchAmt;
      const dy = pDef.dy * pitchAmt;
      const sx = 1 + (pDef.scaleX - 1) * pitchAmt;
      const sy = 1 + (pDef.scaleY - 1) * pitchAmt;
      if (
        Math.abs(dx) > 1e-4 ||
        Math.abs(dy) > 1e-4 ||
        Math.abs(sx - 1) > 1e-4 ||
        Math.abs(sy - 1) > 1e-4
      ) {
        const pPiv = {
          x: faceClusterBounds.x + faceClusterBounds.w * 0.5,
          y: faceClusterBounds.y + faceClusterBounds.h * 0.5,
        };
        mat = mulMat2D(buildCanvasPivotMat2D(pPiv, dx, dy, 0, sx, sy), mat);
      }
    }
    return mat;
  };
  const faceClusterMat = buildFaceClusterMat();
  const hasFaceCluster = faceClusterMat !== IDENTITY_MAT2D;

  const faceLocalMat = getHeadLocalMat('faceGroup', faceBounds);
  hierarchyInputs.faceGroup = {
    slotId: 'faceGroup',
    bounds: faceBounds,
    localTransform: tFaceGroup,
    localMatrixOverride: faceLocalMat,
    globalExtraMatrix: hasFaceCluster ? faceClusterMat : undefined,
    baselineParentMatrix: hasFaceCluster ? mulMat2D(faceClusterMat, faceLocalMat) : faceLocalMat,
    skipParentLocalTransform: isCompatChild('faceGroup'),
  };
  if (noseNode) {
    const nb: LayerBounds = { x: noseNode.x, y: noseNode.y, w: noseNode.w, h: noseNode.h };
    hierarchyInputs.nose = {
      slotId: 'nose',
      bounds: nb,
      localTransform: tNose,
      localMatrixOverride: getHeadLocalMat('nose', nb),
      globalExtraMatrix: hasFaceCluster ? faceClusterMat : undefined,
      skipParentLocalTransform: isCompatChild('nose'),
    };
  }
  if (farEyeRef) {
    const eb: LayerBounds = { x: farEyeRef.x, y: farEyeRef.y, w: farEyeRef.w, h: farEyeRef.h };
    hierarchyInputs.farEye = {
      slotId: 'farEye',
      bounds: eb,
      localTransform: tFarEye,
      localMatrixOverride: getHeadLocalMat('farEye', eb),
      globalExtraMatrix: hasFaceCluster ? faceClusterMat : undefined,
      skipParentLocalTransform: isCompatChild('farEye'),
    };
  }
  if (nearEyeRef) {
    const eb: LayerBounds = { x: nearEyeRef.x, y: nearEyeRef.y, w: nearEyeRef.w, h: nearEyeRef.h };
    hierarchyInputs.nearEye = {
      slotId: 'nearEye',
      bounds: eb,
      localTransform: tNearEye,
      localMatrixOverride: getHeadLocalMat('nearEye', eb),
      globalExtraMatrix: hasFaceCluster ? faceClusterMat : undefined,
      skipParentLocalTransform: isCompatChild('nearEye'),
    };
  }
  if (farBrowNode) {
    const bb: LayerBounds = { x: farBrowNode.x, y: farBrowNode.y, w: farBrowNode.w, h: farBrowNode.h };
    hierarchyInputs.farBrow = {
      slotId: 'farBrow',
      bounds: bb,
      localTransform: tFarBrow,
      localMatrixOverride: getHeadLocalMat('farBrow', bb),
      globalExtraMatrix: hasFaceCluster ? faceClusterMat : undefined,
      skipParentLocalTransform: isCompatChild('farBrow'),
    };
  }
  if (nearBrowNode) {
    const bb: LayerBounds = { x: nearBrowNode.x, y: nearBrowNode.y, w: nearBrowNode.w, h: nearBrowNode.h };
    hierarchyInputs.nearBrow = {
      slotId: 'nearBrow',
      bounds: bb,
      localTransform: tNearBrow,
      localMatrixOverride: getHeadLocalMat('nearBrow', bb),
      globalExtraMatrix: hasFaceCluster ? faceClusterMat : undefined,
      skipParentLocalTransform: isCompatChild('nearBrow'),
    };
  }
  if (moleNodeRef) {
    const mb: LayerBounds = { x: moleNodeRef.x, y: moleNodeRef.y, w: moleNodeRef.w, h: moleNodeRef.h };
    hierarchyInputs.mole = {
      slotId: 'mole',
      bounds: mb,
      localTransform: tMole,
      localMatrixOverride: getHeadLocalMat('mole', mb),
      skipParentLocalTransform: isCompatChild('mole'),
    };
  }
  if (faceHairNodeRef) {
    const fhb: LayerBounds = { x: faceHairNodeRef.x, y: faceHairNodeRef.y, w: faceHairNodeRef.w, h: faceHairNodeRef.h };
    hierarchyInputs.faceHair = {
      slotId: 'faceHair',
      bounds: fhb,
      localTransform: tFaceHair,
      localMatrixOverride: getHeadLocalMat('faceHair', fhb),
      globalExtraMatrix: hasFaceCluster ? faceClusterMat : undefined,
      skipParentLocalTransform: isCompatChild('faceHair'),
    };
  }
  if (sideHairRNode) {
    const srb: LayerBounds = { x: sideHairRNode.x, y: sideHairRNode.y, w: sideHairRNode.w, h: sideHairRNode.h };
    hierarchyInputs.sideHairRight = {
      slotId: 'sideHairRight',
      bounds: srb,
      localTransform: tSideHairR,
      localMatrixOverride: getHeadLocalMat('sideHairRight', srb),
      globalExtraMatrix: [1, 0, 0, 1, 0.4 * hx, 0.4 * hy],
      skipParentLocalTransform: isCompatChild('sideHairRight'),
    };
  }
  if (sideHairLNode) {
    const slb: LayerBounds = { x: sideHairLNode.x, y: sideHairLNode.y, w: sideHairLNode.w, h: sideHairLNode.h };
    hierarchyInputs.sideHairLeft = {
      slotId: 'sideHairLeft',
      bounds: slb,
      localTransform: tSideHairL,
      localMatrixOverride: getHeadLocalMat('sideHairLeft', slb),
      globalExtraMatrix: [1, 0, 0, 1, 0.4 * hx, 0.4 * hy],
      skipParentLocalTransform: isCompatChild('sideHairLeft'),
    };
  }
  if (blushNode) {
    const blb: LayerBounds = { x: blushNode.x, y: blushNode.y, w: blushNode.w, h: blushNode.h };
    hierarchyInputs.blush = {
      slotId: 'blush',
      bounds: blb,
      localTransform: tBlush,
      localMatrixOverride: getHeadLocalMat('blush', blb),
      skipParentLocalTransform: isCompatChild('blush'),
    };
  }
  if (foreheadShadowNode) {
    const fsb: LayerBounds = {
      x: foreheadShadowNode.x,
      y: foreheadShadowNode.y,
      w: foreheadShadowNode.w,
      h: foreheadShadowNode.h,
    };
    hierarchyInputs.foreheadShadow = {
      slotId: 'foreheadShadow',
      bounds: fsb,
      localTransform: tForeheadShadow,
      localMatrixOverride: getHeadLocalMat('foreheadShadow', fsb),
      skipParentLocalTransform: isCompatChild('foreheadShadow'),
    };
  }
  if (sweatDropNode) {
    const sdb: LayerBounds = { x: sweatDropNode.x, y: sweatDropNode.y, w: sweatDropNode.w, h: sweatDropNode.h };
    hierarchyInputs.sweatDrop = {
      slotId: 'sweatDrop',
      bounds: sdb,
      localTransform: tSweatDrop,
      localMatrixOverride: getHeadLocalMat('sweatDrop', sdb),
      skipParentLocalTransform: isCompatChild('sweatDrop'),
    };
  }
  if (angerVeinNode) {
    const avb: LayerBounds = { x: angerVeinNode.x, y: angerVeinNode.y, w: angerVeinNode.w, h: angerVeinNode.h };
    hierarchyInputs.angerVein = {
      slotId: 'angerVein',
      bounds: avb,
      localTransform: tAngerVein,
      localMatrixOverride: getHeadLocalMat('angerVein', avb),
      skipParentLocalTransform: isCompatChild('angerVein'),
    };
  }
  for (const cs of activeCustomSlots) {
    const csBounds = computeCustomSlotBounds(cs);
    if (!csBounds) continue;
    const ct = evaluateCustomSlotTransform(cs);
    hierarchyInputs[cs.id] = {
      slotId: cs.id,
      bounds: csBounds,
      localTransform: ct,
      localMatrixOverride: evaluateCustomSlotLocalMat(cs, csBounds),
    };
  }

  const solvedHierarchy = evaluateHierarchyChain(hierarchyInputs, parentRules);

  const neckJointLocal = neckColor
    ? { x: neckColor.x + neckColor.w * 0.5, y: neckColor.y + neckColor.h * 0.9 }
    : np;
  const skullJointLocalFromNeck = neckColor
    ? { x: neckColor.x + neckColor.w * 0.5, y: neckColor.y + neckColor.h * 0.12 }
    : undefined;
  const skullFallbackLocalFromHead = headBaseNode
    ? { x: headBaseNode.x + headBaseNode.w * 0.5, y: headBaseNode.y + headBaseNode.h * 0.92 }
    : undefined;

  const waistPivot = torsoBase
    ? { x: torsoBase.x + torsoBase.w * 0.5, y: torsoBase.y + torsoBase.h + P.bd }
    : legsNode
      ? { x: legsNode.x + legsNode.w * 0.5, y: legsNode.y + P.bd }
      : { x: pv.x, y: pv.y + 220 };
  const effectiveShadowFollow = resolveEffectiveShadowFollow(bundle.rigDefinition, s);
  applyLateralRollToHierarchy({
    solvedHierarchy,
    ang: s.ang,
    bodyRoll: s.bodyRoll ?? 0,
    headRoll: s.headRoll ?? 0,
    shadowFollow: effectiveShadowFollow,
    waistPivot,
    neckJointLocal,
    skullJointLocalFromNeck,
    skullFallbackLocalFromHead,
    backHairBounds: backHairNode
      ? { x: backHairNode.x, y: backHairNode.y, w: backHairNode.w, h: backHairNode.h }
      : undefined,
    customSlots: activeCustomSlots,
  });

  const headShadowShiftY = s.pitch * 4;
  const headDetailShadowShiftY = s.pitch * 3;
  const bodyShadowShiftY = effectiveBodyPitch * 5;
  const bodyDetailShadowShiftY = effectiveBodyPitch * 3.5;

  const recordSlotFromSolved = (
    slotId: RigSlotId,
    bounds: LayerBounds,
    localT: EvaluatedTransform,
    solved?: SolvedSlotTransform
  ) => {
    if (!options.recordSlots) return;
    if (!solved) {
      recordSlot(slotId, bounds, localT);
      return;
    }
    const m = solved.worldMatrix;
    const c0 = applyMat2DToPoint(m, { x: bounds.x, y: bounds.y });
    const c1 = applyMat2DToPoint(m, { x: bounds.x + bounds.w, y: bounds.y });
    const c2 = applyMat2DToPoint(m, { x: bounds.x + bounds.w, y: bounds.y + bounds.h });
    const c3 = applyMat2DToPoint(m, { x: bounds.x, y: bounds.y + bounds.h });
    const minX = Math.min(c0.x, c1.x, c2.x, c3.x);
    const maxX = Math.max(c0.x, c1.x, c2.x, c3.x);
    const minY = Math.min(c0.y, c1.y, c2.y, c3.y);
    const maxY = Math.max(c0.y, c1.y, c2.y, c3.y);
    const transformed: LayerBounds = {
      x: minX,
      y: minY,
      w: maxX - minX,
      h: maxY - minY,
    };
    const piv = applyMat2DToPoint(m, getPivotPointPx(bounds, localT.pivot9));
    const restCenter = { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 };
    const currentCenter = applyMat2DToPoint(m, restCenter);
    options.recordSlots[slotId] = {
      slotId,
      sourceBounds: bounds,
      transformedBounds: transformed,
      pivotPx: piv,
      pivot9: localT.pivot9,
      dx: solved.effectiveTransform.dx,
      dy: solved.effectiveTransform.dy,
      scaleX: solved.effectiveTransform.scaleX,
      scaleY: solved.effectiveTransform.scaleY,
      rotation: solved.effectiveTransform.rotation,
      restCenter,
      currentCenter,
      ...(solved.socketCanvasPt
        ? {
            socketPx: solved.socketCanvasPt,
            socketManual: parentRules[slotId]?.socket?.mode === 'manual',
          }
        : {}),
    };
  };

  const drawCustomSlot = (cs: CustomRigSlotDef) => {
    const cNodes = computeCustomSlotNodes(cs);
    const bounds = computeCustomSlotBounds(cs);
    const solved = solvedHierarchy[cs.id];
    if (!bounds || cNodes.length === 0 || !solved) return;
    const ct = evaluateCustomSlotTransform(cs);

    ctx.save();
    applyMat2DToCanvas(ctx, solved.worldMatrix);
    const coveredSourceFolders = new Set(
      cNodes
        .filter((cn) => Boolean(bundle.nodes[`${cn.path}__Shadow`] || bundle.nodes[`${cn.path}__Line`]))
        .map((cn) => cn.sourcePath.slice(0, Math.max(0, cn.sourcePath.lastIndexOf('/'))))
    );
    for (const cn of cNodes) {
      const parentDir = cn.sourcePath.slice(0, Math.max(0, cn.sourcePath.lastIndexOf('/')));
      const isSiblingOfTriplet =
        !bundle.nodes[`${cn.path}__Shadow`] &&
        !bundle.nodes[`${cn.path}__Line`] &&
        coveredSourceFolders.has(parentDir) &&
        /\/(shadow|sombra|line|linea|lineart)$/i.test(cn.sourcePath);
      if (isSiblingOfTriplet) continue;
      drawTripletAsset(
        ctx,
        bundle,
        cn,
        0,
        0,
        cs.axisGroup === 'head' ? s.yaw * 5 : s.bodyTurn * 8,
        cs.axisGroup === 'head' ? headShadowShiftY : bodyShadowShiftY
      );
    }
    ctx.restore();
    recordSlotFromSolved(cs.id, bounds, ct, solved);
  };

  const isHidden = (entryOrSlot: string, armSide?: 'Left' | 'Right', armPass?: 'Behind' | 'Front') =>
    isSlotHiddenInPreview(options.hiddenSlots, entryOrSlot, armSide, armPass);

  const customSlotById = new Map(activeCustomSlots.map((cs) => [cs.id, cs]));
  const solvedNeckBody = solvedHierarchy.neckBody;
  const skullWorldMat = solvedHierarchy.headBase?.worldMatrix || solvedHierarchy.faceGroup?.worldMatrix;
  const solvedFace = solvedHierarchy.faceGroup;

  const drawCloakLayer = () => {
    if (!cloakNode || isHidden('cloak')) return;
    const cb: LayerBounds = { x: cloakNode.x, y: cloakNode.y, w: cloakNode.w, h: cloakNode.h };
    const solvedCloak = solvedHierarchy.cloak;
    ctx.save();
    if (solvedCloak) {
      applyMat2DToCanvas(ctx, solvedCloak.worldMatrix);
    } else {
      ctx.translate((s.cloakX || 0) * 12, P.bd + (s.cloakY || 0) * 8);
      applyPivotTransform(ctx, cb, tCloak);
    }
    drawTripletAsset(ctx, bundle, cloakNode, 0, 0, s.bodyTurn * 6, bodyShadowShiftY);
    ctx.restore();
    recordSlotFromSolved('cloak', cb, tCloak, solvedCloak);
  };

  const drawBackHairLayer = () => {
    if (!backHairNode || options.hideHair || isHidden('backHair')) return;
    const b: LayerBounds = { x: backHairNode.x, y: backHairNode.y, w: backHairNode.w, h: backHairNode.h };
    const solved = solvedHierarchy.backHair;
    ctx.save();
    if (solved) {
      applyMat2DToCanvas(ctx, solved.worldMatrix);
    } else {
      applyHeadGlobal(ctx, bundle, P, 0.75, headSqX, headSqY, s.ang);
      ctx.translate(hx, hy);
      applyPivotTransform(ctx, b, tBackHair);
    }
    drawTripletAsset(ctx, bundle, backHairNode, 0, 0, s.yaw * 5, headShadowShiftY);
    ctx.restore();
    recordSlotFromSolved('backHair', b, tBackHair, solved);
  };

  const drawFarEarLayer = () => {
    if (!farEarNode || isHidden('farEar')) return;
    const b: LayerBounds = { x: farEarNode.x, y: farEarNode.y, w: farEarNode.w, h: farEarNode.h };
    const solved = solvedHierarchy.farEar;
    ctx.save();
    if (solved) {
      applyMat2DToCanvas(ctx, solved.worldMatrix);
    } else {
      applyHeadGlobal(ctx, bundle, P, 1, headSqX, headSqY, s.ang);
      applyPivotTransform(ctx, b, tFarEar);
    }
    drawTripletAsset(ctx, bundle, farEarNode, 0, 0, s.yaw * 4, headDetailShadowShiftY);
    ctx.restore();
    recordSlotFromSolved('farEar', b, tFarEar, solved);
  };

  // Body Behind Arms + Legs + Torso + Front Arms resolved through Parent-Child worldMatrix & ArmRigConfig
  const drawArmPass = (side: 'Left' | 'Right', pass: 'Behind' | 'Front') => {
    const code = side === 'Left' ? s.armL : s.armR;
    const resolved = resolveArmLayerPaths(bundle, side, code, s.ang);
    const hasOwnBehind = hasOwnBehindArmAsset(bundle, s.ang, resolved.pass, resolved.paths);
    const armPoseInfo = (
      side === 'Right'
        ? bundle.capabilities.armPosesRight
        : bundle.capabilities.armPosesLeft
    ).find((p) => p.id === code);
    const armRule = resolveArmEffectiveRule(
      bundle.rigDefinition,
      s.ang,
      code,
      resolved.forearmPath,
      resolved.pass,
      isBackView,
      hasOwnBehind,
      resolved.upperArmPath,
      side,
      armPoseInfo?.label
    );

    const drawUpperHere = armRule.resolvedUpperPass === pass;
    const drawForeHere = resolved.isSplit
      ? armRule.resolvedForearmPass === pass
      : false;
    const drawNonSplitHere = !resolved.isSplit && armRule.resolvedUpperPass === pass;

    if (!drawUpperHere && !drawForeHere && !drawNonSplitHere) return;

    const slotId: RigSlotId = side === 'Right' ? 'armRight' : 'armLeft';
    const ov = side === 'Right' ? s.armOverrideR : s.armOverrideL;
    const bounds = side === 'Right' ? armRBounds : armLBounds;
    const solvedArm = solvedHierarchy[slotId];
    const effectiveUpperPath =
      armRule.resolvedUpperArmPath === 'none'
        ? null
        : armRule.resolvedUpperArmPath || resolved.upperArmPath || `Body/${side}-Upper-Arm`;
    const upperRef =
      resolved.isSplit && effectiveUpperPath
        ? getBodyNode(bundle, pfx, effectiveUpperPath)
        : null;
    const isArenLegacy = bundle.rigDefinition.rigMode === 'aren_legacy';
    const shoulderX =
      armRule.shoulderPivotNorm && upperRef
        ? upperRef.x + upperRef.w * armRule.shoulderPivotNorm.x
        : armRule.shoulderPivotNorm
          ? bounds.x + bounds.w * armRule.shoulderPivotNorm.x
          : isArenLegacy
            ? side === 'Right'
              ? 458
              : 652
            : upperRef
              ? upperRef.x + (side === 'Right' ? upperRef.w * 0.78 : upperRef.w * 0.22)
              : bounds.x + (side === 'Right' ? bounds.w * 0.78 : bounds.w * 0.22);
    const shoulderY =
      armRule.shoulderPivotNorm && upperRef
        ? upperRef.y + upperRef.h * armRule.shoulderPivotNorm.y
        : armRule.shoulderPivotNorm
          ? bounds.y + bounds.h * armRule.shoulderPivotNorm.y
          : isArenLegacy
            ? 502
            : upperRef
              ? upperRef.y + Math.min(upperRef.h * 0.16, 36)
              : bounds.y + Math.min(bounds.h * 0.14, 36);
    const armT = side === 'Right' ? tArmR : tArmL;
    let forearmOverlayInfo: {
      elbowPivotPx: { x: number; y: number };
      elbowPivotManual: boolean;
      forearmBounds: LayerBounds;
      forearmPreRotateMat: Mat2D;
    } | null = null;

    if (ov?.ghostPose && ov.ghostAlpha && ov.ghostAlpha > 0.01 && (drawUpperHere || drawNonSplitHere)) {
      const ghostRes = resolveArmLayerPaths(bundle, side, ov.ghostPose, s.ang);
      ctx.save();
      ctx.globalAlpha = ov.ghostAlpha;
      if (solvedArm) {
        applyMat2DToCanvas(ctx, solvedArm.worldMatrix);
      } else {
        ctx.translate(0, P.bd);
        applyPivotTransform(ctx, bounds, armT);
      }
      for (const gp of ghostRes.paths) {
        drawNode(ctx, bundle, gp, 0, 0, pfx);
      }
      ctx.restore();
    }

    let armBaseMat: Mat2D = solvedArm
      ? solvedArm.worldMatrix
      : mulMat2D([1, 0, 0, 1, 0, P.bd], buildPivotMat2D(bounds, armT));
    if (ov && (ov.rotDeg || (ov.scaleX && ov.scaleX !== 1) || (ov.scaleY && ov.scaleY !== 1))) {
      const ovMat = buildCanvasPivotMat2D(
        { x: shoulderX, y: shoulderY },
        0,
        0,
        ((ov.rotDeg || 0) * Math.PI) / 180,
        ov.scaleX ?? 1,
        ov.scaleY ?? 1
      );
      armBaseMat = mulMat2D(armBaseMat, ovMat);
    }

    ctx.save();
    if (solvedArm) {
      applyMat2DToCanvas(ctx, solvedArm.worldMatrix);
    } else {
      ctx.translate(0, P.bd);
      applyPivotTransform(ctx, bounds, armT);
    }
    if (ov && (ov.rotDeg || (ov.scaleX && ov.scaleX !== 1) || (ov.scaleY && ov.scaleY !== 1))) {
      ctx.translate(shoulderX, shoulderY);
      if (ov.rotDeg) ctx.rotate((ov.rotDeg * Math.PI) / 180);
      ctx.scale(ov.scaleX ?? 1, ov.scaleY ?? 1);
      ctx.translate(-shoulderX, -shoulderY);
    }

    if (resolved.isSplit) {
      const forePath = resolved.forearmPath || `Body/${side}-Forearm`;
      const upperNode = effectiveUpperPath ? getBodyNode(bundle, pfx, effectiveUpperPath) : null;
      const foreNode = getBodyNode(bundle, pfx, forePath);

      const drawUpperSegment = () => {
        if (upperNode) drawTripletAsset(ctx, bundle, upperNode, 0, 0, s.bodyTurn * 6, bodyShadowShiftY);
      };

      const drawForearmSegment = () => {
        const foreKey = extractForearmRuleKey(resolved.forearmPath, code);
        const linkTransform = resolveForearmLinkRule(
          bundle.rigDefinition,
          s.ang,
          foreKey,
          resolved.upperArmPath,
          {
            side,
            armPoseId: code,
            forearmPath: resolved.forearmPath,
            label: armPoseInfo?.label,
          }
        );
        const dynamicElbowRot =
          (side === 'Right' ? s.forearmRotR || 0 : s.forearmRotL || 0) +
          (ov?.forearmRotDeg || 0);
        const elbowRot =
          linkTransform.rotDeg + clampForearmRotation(dynamicElbowRot, armRule);
        const manualElbowNorm = linkTransform.elbowPivotNorm || armRule.elbowPivotNorm;
        const resolvedElbowNorm =
          manualElbowNorm ||
          computeSmartDefaultElbowPivotNorm(upperNode, foreNode, code, resolved.forearmPath);
        const elbowX = foreNode
          ? foreNode.x + foreNode.w * resolvedElbowNorm.x
          : upperNode
            ? upperNode.x + upperNode.w * 0.5
            : shoulderX;
        const elbowY = foreNode
          ? foreNode.y + foreNode.h * resolvedElbowNorm.y
          : upperNode
            ? upperNode.y + upperNode.h * 0.88
            : shoulderY + 120;

        let pitchOverlapDy = 0;
        if (
          armRule.resolvedElbowOrder === 'upper_over_forearm' &&
          Math.abs(effectiveBodyPitch) > 1e-4 &&
          bodyPitchKeys.forearmPitchOverlap
        ) {
          const extKey = effectiveBodyPitch >= 0 ? 'plus1' : 'minus1';
          const sideKey = side === 'Right' ? 'right' : 'left';
          const rawOv = bodyPitchKeys.forearmPitchOverlap[extKey]?.[sideKey] ?? 0;
          pitchOverlapDy = Math.max(-45, Math.min(45, rawOv)) * Math.abs(effectiveBodyPitch);
        }

        const preRotateMat: Mat2D =
          linkTransform.offsetX || linkTransform.offsetY || pitchOverlapDy
            ? mulMat2D(armBaseMat, [1, 0, 0, 1, linkTransform.offsetX, linkTransform.offsetY + pitchOverlapDy])
            : armBaseMat;

        if (foreNode) {
          forearmOverlayInfo = {
            elbowPivotPx: applyMat2DToPoint(preRotateMat, { x: elbowX, y: elbowY }),
            elbowPivotManual: Boolean(manualElbowNorm),
            forearmBounds: { x: foreNode.x, y: foreNode.y, w: foreNode.w, h: foreNode.h },
            forearmPreRotateMat: preRotateMat,
          };
        }

        ctx.save();
        if (linkTransform.offsetX || linkTransform.offsetY || pitchOverlapDy) {
          ctx.translate(linkTransform.offsetX, linkTransform.offsetY + pitchOverlapDy);
        }
        ctx.translate(elbowX, elbowY);
        if (elbowRot) ctx.rotate((elbowRot * Math.PI) / 180);
        const sx = (ov?.forearmScaleX ?? 1) * (linkTransform.scaleX ?? 1);
        const sy = (ov?.forearmScaleY ?? 1) * (linkTransform.scaleY ?? 1);
        if (sx !== 1 || sy !== 1) {
          ctx.scale(sx, sy);
        }
        ctx.translate(-elbowX, -elbowY);
        if (foreNode) drawTripletAsset(ctx, bundle, foreNode, 0, 0, s.bodyTurn * 6, bodyShadowShiftY);
        const handList =
          side === 'Right' ? bundle.capabilities.handsRight : bundle.capabilities.handsLeft;
        // Solo dibujar overlay de mano si el rig realmente tiene carpeta Hands/
        if (handList.length > 0) {
          const baseHand =
            ov?.handPose || (side === 'Right' ? s.handR : s.handL) || handList[0];
          if (baseHand) {
            const angleHand =
              resolved.matchAngle && handList.includes(`${baseHand}-${resolved.matchAngle}`)
                ? `${baseHand}-${resolved.matchAngle}`
                : baseHand;
            drawNode(ctx, bundle, `Body/${side}-Hand/${angleHand}`, 0, 0, pfx, s.bodyTurn * 4, bodyDetailShadowShiftY);
          }
        }
        ctx.restore();
      };

      if (drawUpperHere && drawForeHere) {
        if (armRule.resolvedElbowOrder === 'upper_over_forearm') {
          drawForearmSegment();
          drawUpperSegment();
        } else {
          drawUpperSegment();
          drawForearmSegment();
        }
      } else if (drawUpperHere) {
        drawUpperSegment();
      } else if (drawForeHere) {
        drawForearmSegment();
      }
    } else if (drawNonSplitHere) {
      for (const p of resolved.paths) {
        drawNode(ctx, bundle, p, 0, 0, pfx, s.bodyTurn * 6, bodyShadowShiftY);
      }
      const handList =
        side === 'Right' ? bundle.capabilities.handsRight : bundle.capabilities.handsLeft;
      if (handList.length > 0) {
        const chosenHandOverlay = ov?.handPose || (side === 'Right' ? s.handR : s.handL);
        if (chosenHandOverlay) {
          drawNode(ctx, bundle, `Body/${side}-Hand/${chosenHandOverlay}`, 0, 0, pfx, s.bodyTurn * 4, bodyDetailShadowShiftY);
        }
      }
    }
    ctx.restore();
    if (drawUpperHere || drawNonSplitHere || drawForeHere) {
      const prevElbowOverlay = options.recordSlots?.[slotId];
      recordSlotFromSolved(slotId, bounds, armT, solvedArm);
      if (options.recordSlots?.[slotId]) {
        if (forearmOverlayInfo) {
          Object.assign(options.recordSlots[slotId]!, forearmOverlayInfo);
        } else if (prevElbowOverlay?.elbowPivotPx) {
          options.recordSlots[slotId]!.elbowPivotPx = prevElbowOverlay.elbowPivotPx;
          options.recordSlots[slotId]!.elbowPivotManual = prevElbowOverlay.elbowPivotManual;
          options.recordSlots[slotId]!.forearmBounds = prevElbowOverlay.forearmBounds;
          options.recordSlots[slotId]!.forearmPreRotateMat = prevElbowOverlay.forearmPreRotateMat;
        }
      }
    }
  };

  const renderLegs = () => {
    if (hasSeparateLegs) {
      const drawLegPart = (
        slotId: 'legRight' | 'legLeft',
        node: typeof legRightNode,
        tLeg: typeof tLegRight
      ) => {
        if (!node || isHidden(slotId)) return;
        const b: LayerBounds = { x: node.x, y: node.y, w: node.w, h: node.h };
        const solved = solvedHierarchy[slotId];
        ctx.save();
        if (solved) applyMat2DToCanvas(ctx, solved.worldMatrix);
        else applyPivotTransform(ctx, b, tLeg);
        drawTripletAsset(ctx, bundle, node, 0, 0, s.bodyTurn * 8, 0);
        ctx.restore();
        recordSlotFromSolved(slotId, b, tLeg, solved);
      };
      drawLegPart('legRight', legRightNode, tLegRight);
      drawLegPart('legLeft', legLeftNode, tLegLeft);
      return;
    }
    if (!legsNode || isHidden('legs')) return;
    const b: LayerBounds = { x: legsNode.x, y: legsNode.y, w: legsNode.w, h: legsNode.h };
    const solvedLegs = solvedHierarchy.legs;
    ctx.save();
    if (solvedLegs) {
      applyMat2DToCanvas(ctx, solvedLegs.worldMatrix);
    } else {
      applyPivotTransform(ctx, b, tLegs);
    }
    drawTripletAsset(ctx, bundle, legsNode, 0, 0, s.bodyTurn * 8, 0);
    ctx.restore();
    recordSlotFromSolved('legs', b, tLegs, solvedLegs);
  };

  const renderTorso = () => {
    if (!torsoBase || isHidden('torso')) return;
    const b: LayerBounds = { x: torsoBase.x, y: torsoBase.y, w: torsoBase.w, h: torsoBase.h };
    const solvedTorso = solvedHierarchy.torso;
    const pitchParams = getBodyPitchPerspectiveParams(s.ang);
    const useTrapezoidWarp = Math.abs(effectiveBodyPitch) > 1e-4;

    ctx.save();
    if (solvedTorso) {
      applyMat2DToCanvas(ctx, solvedTorso.worldMatrix);
    } else {
      ctx.translate(0, P.bd);
      applyPivotTransform(ctx, b, tTorso);
    }

    if (useTrapezoidWarp) {
      // Compone base + sombra recortada + línea en scratch y aplica deformación trapecial
      // (cintura 100% fija a las piernas; hombros se ensanchan/inclinan en perspectiva).
      const padX = Math.max(100, Math.ceil(torsoBase.w * 0.12));
      const padTop = 24;
      const padBottom = 24;
      const ox = Math.floor(torsoBase.x) - padX;
      const oy = Math.floor(torsoBase.y) - padTop;
      torsoCanvas = ensureScratch(
        torsoCanvas,
        torsoBase.w + padX * 2,
        torsoBase.h + padTop + padBottom
      );
      const stctx = torsoCanvas.getContext('2d');
      if (stctx) {
        stctx.setTransform(1, 0, 0, 1, 0, 0);
        stctx.clearRect(0, 0, torsoCanvas.width, torsoCanvas.height);
        stctx.globalCompositeOperation = 'source-over';
        stctx.drawImage(torsoBase.image, torsoBase.x - ox, torsoBase.y - oy);

        if (torsoShadow) {
          const tsbLocal: LayerBounds = {
            x: torsoShadow.x + baseTsh - ox,
            y: torsoShadow.y - oy,
            w: torsoShadow.w,
            h: torsoShadow.h,
          };
          stctx.save();
          stctx.globalCompositeOperation = 'source-atop';
          applyPivotTransform(stctx, tsbLocal, tTorsoShadow);
          stctx.drawImage(torsoShadow.image, tsbLocal.x, tsbLocal.y);
          stctx.restore();
          stctx.globalCompositeOperation = 'source-over';
          recordSlotFromSolved(
            'torsoShadow',
            { x: torsoShadow.x + baseTsh, y: torsoShadow.y, w: torsoShadow.w, h: torsoShadow.h },
            tTorsoShadow,
            solvedHierarchy.torsoShadow
          );
        }

        if (torsoLine) {
          stctx.drawImage(torsoLine.image, torsoLine.x - ox, torsoLine.y - oy);
        }

        const stripH = 4;
        const centerX = torsoBase.x + torsoBase.w * 0.5;
        const srcW = torsoCanvas.width;
        const srcH = torsoCanvas.height;
        const torsoH = Math.max(1, torsoBase.h);
        for (let sy = 0; sy < srcH; sy += stripH) {
          const sh = Math.min(stripH, srcH - sy);
          const midY = oy + sy + sh * 0.5;
          const v = Math.max(0, Math.min(1, (midY - torsoBase.y) / torsoH));
          const w = Math.pow(1 - v, 1.12);
          const rowScaleX =
            effectiveBodyPitch >= 0
              ? 1 + effectiveBodyPitch * pitchParams.topScaleXDelta * w
              : 1 +
                Math.abs(effectiveBodyPitch) *
                  (pitchParams.topScaleXDeltaBack ?? 0.03) *
                  w;
          const rowShiftX =
            effectiveBodyPitch * pitchParams.facingSign * pitchParams.topShiftFracW * torsoBase.w * w;
          const destX = centerX + (ox - centerX) * rowScaleX + rowShiftX;
          const destW = srcW * rowScaleX;
          const destH = sy + sh < srcH ? sh + 0.5 : sh;
          ctx.drawImage(torsoCanvas, 0, sy, srcW, sh, destX, oy + sy, destW, destH);
        }
      }
    } else {
      ctx.drawImage(torsoBase.image, torsoBase.x, torsoBase.y);

      if (torsoShadow) {
        const ox = Math.floor(torsoBase.x) - 100;
        const oy = Math.floor(torsoBase.y) - 20;
        torsoCanvas = ensureScratch(torsoCanvas, torsoBase.w + 220, torsoBase.h + 120);
        const stctx = torsoCanvas.getContext('2d');
        if (stctx) {
          stctx.setTransform(1, 0, 0, 1, 0, 0);
          stctx.clearRect(0, 0, torsoCanvas.width, torsoCanvas.height);
          stctx.save();
          stctx.globalCompositeOperation = 'source-over';
          const tsbLocal: LayerBounds = {
            x: torsoShadow.x + baseTsh - ox,
            y: torsoShadow.y - oy,
            w: torsoShadow.w,
            h: torsoShadow.h,
          };
          applyPivotTransform(stctx, tsbLocal, tTorsoShadow);
          stctx.drawImage(torsoShadow.image, tsbLocal.x, tsbLocal.y);
          stctx.restore();
          stctx.globalCompositeOperation = 'destination-in';
          stctx.drawImage(torsoBase.image, torsoBase.x - ox, torsoBase.y - oy);
          stctx.globalCompositeOperation = 'source-over';
          ctx.drawImage(torsoCanvas, ox, oy);
        }
        recordSlotFromSolved(
          'torsoShadow',
          { x: torsoShadow.x + baseTsh, y: torsoShadow.y, w: torsoShadow.w, h: torsoShadow.h },
          tTorsoShadow,
          solvedHierarchy.torsoShadow
        );
      }

      if (torsoLine) {
        ctx.drawImage(torsoLine.image, torsoLine.x, torsoLine.y);
      }
    }
    ctx.restore();
    recordSlotFromSolved('torso', b, tTorso, solvedTorso);
  };

  const renderShirtBack = () => {
    if (!neckBackShirt || isHidden('shirtBack')) return;
    const sbb: LayerBounds = {
      x: neckBackShirt.x,
      y: neckBackShirt.y,
      w: neckBackShirt.w,
      h: neckBackShirt.h,
    };
    const solvedShirtBack = solvedHierarchy.shirtBack;
    ctx.save();
    if (solvedShirtBack) {
      applyMat2DToCanvas(ctx, solvedShirtBack.worldMatrix);
    } else if (solvedNeckBody) {
      applyMat2DToCanvas(ctx, solvedNeckBody.worldMatrix);
    } else {
      ctx.translate(tShirtBack.dx, P.bd + tShirtBack.dy);
      applyPivotTransform(ctx, sbb, tShirtBack);
    }
    drawTripletAsset(ctx, bundle, neckBackShirt, 0, 0, s.bodyTurn * 4, bodyDetailShadowShiftY);
    ctx.restore();
    recordSlotFromSolved('shirtBack', sbb, tShirtBack, solvedShirtBack || solvedNeckBody);
  };

  const renderNeckBlock = () => {
    if (!neckColor || isHidden('neck')) return;
    const nb: LayerBounds = { x: neckColor.x, y: neckColor.y, w: neckColor.w, h: neckColor.h };
    const solvedNeck = solvedHierarchy.neck;
    ctx.save();
    if (solvedNeck) {
      applyMat2DToCanvas(ctx, solvedNeck.worldMatrix);
    } else {
      applyNeckGlobal(ctx, bundle, P, bodyKeys.neckFollowHeadPos, bodyKeys.neckFollowHeadRot, s.ang);
      applyPivotTransform(ctx, nb, tNeckHead);
    }
    ctx.drawImage(neckColor.image, neckColor.x, neckColor.y);
    ctx.restore();

    if (neckShadow) {
      const ox = Math.floor(neckColor.x) - 100;
      const oy = Math.floor(neckColor.y) - 80;
      neckCanvas = ensureScratch(neckCanvas, Math.max(420, neckColor.w + 220), Math.max(340, neckColor.h + 180));
      const snctx = neckCanvas.getContext('2d');
      if (snctx) {
        snctx.setTransform(1, 0, 0, 1, 0, 0);
        snctx.clearRect(0, 0, neckCanvas.width, neckCanvas.height);
        snctx.globalCompositeOperation = 'source-over';
        snctx.setTransform(1, 0, 0, 1, -ox, -oy);
        const solvedHeadShadow = solvedHierarchy.headBase;
        if (solvedHierarchy.neckShadow && effectiveShadowFollow && solvedHeadShadow) {
          applyMat2DToCanvas(snctx, solvedHeadShadow.worldMatrix);
          applyPivotTransform(
            snctx,
            { x: neckShadow.x, y: neckShadow.y, w: neckShadow.w, h: neckShadow.h },
            tNeckShadow
          );
        } else if (solvedHierarchy.neckShadow && !effectiveShadowFollow) {
          applyMat2DToCanvas(snctx, solvedHierarchy.neckShadow.worldMatrix);
        } else if (effectiveShadowFollow && solvedHeadShadow) {
          applyMat2DToCanvas(snctx, solvedHeadShadow.worldMatrix);
        } else if (!effectiveShadowFollow && solvedNeck) {
          applyMat2DToCanvas(snctx, solvedNeck.worldMatrix);
        } else if (!effectiveShadowFollow) {
          applyNeckGlobal(snctx, bundle, P, bodyKeys.neckFollowHeadPos, bodyKeys.neckFollowHeadRot, s.ang);
        } else {
          applyHeadGlobal(snctx, bundle, P, 1, headSqX, headSqY, s.ang);
          snctx.translate(tHeadBase.dx, tHeadBase.dy);
        }
        snctx.drawImage(neckShadow.image, neckShadow.x, neckShadow.y);
        snctx.setTransform(1, 0, 0, 1, -ox, -oy);
        snctx.globalCompositeOperation = 'destination-in';
        if (solvedNeck) {
          applyMat2DToCanvas(snctx, solvedNeck.worldMatrix);
        } else {
          applyNeckGlobal(snctx, bundle, P, bodyKeys.neckFollowHeadPos, bodyKeys.neckFollowHeadRot, s.ang);
          applyPivotTransform(snctx, nb, tNeckHead);
        }
        snctx.drawImage(neckColor.image, neckColor.x, neckColor.y);
        snctx.globalCompositeOperation = 'source-over';
        snctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(neckCanvas, ox, oy);
      }
      recordSlotFromSolved(
        'neckShadow',
        { x: neckShadow.x, y: neckShadow.y, w: neckShadow.w, h: neckShadow.h },
        tNeckShadow,
        solvedHierarchy.neckShadow
      );
    }

    if (neckLine) {
      ctx.save();
      if (solvedNeck) {
        applyMat2DToCanvas(ctx, solvedNeck.worldMatrix);
      } else {
        applyNeckGlobal(ctx, bundle, P, bodyKeys.neckFollowHeadPos, bodyKeys.neckFollowHeadRot, s.ang);
        applyPivotTransform(ctx, nb, tNeckHead);
      }
      ctx.drawImage(neckLine.image, neckLine.x, neckLine.y);
      ctx.restore();
    }
    recordSlotFromSolved('neck', nb, tNeckHead, solvedNeck);
  };

  const renderShirtFront = () => {
    if (!neckFrontShirt || isHidden('neckBody')) return;
    const sb: LayerBounds = {
      x: neckFrontShirt.x,
      y: neckFrontShirt.y,
      w: neckFrontShirt.w,
      h: neckFrontShirt.h,
    };
    ctx.save();
    if (solvedNeckBody) {
      applyMat2DToCanvas(ctx, solvedNeckBody.worldMatrix);
    } else {
      applyPivotTransform(ctx, sb, tNeckBody);
      ctx.translate(0, P.bd);
    }
    drawTripletAsset(ctx, bundle, neckFrontShirt, 0, 0, s.bodyTurn * 4, bodyDetailShadowShiftY);
    ctx.restore();
    recordSlotFromSolved('neckBody', sb, tNeckBody, solvedNeckBody);
  };

  const drawHeadBaseLayer = () => {
    if (!headBaseNode || isHidden('headBase')) return;
    const b: LayerBounds = { x: headBaseNode.x, y: headBaseNode.y, w: headBaseNode.w, h: headBaseNode.h };
    const solved = solvedHierarchy.headBase;
    ctx.save();
    if (solved) applyMat2DToCanvas(ctx, solved.worldMatrix);
    else {
      applyHeadGlobal(ctx, bundle, P, 1, headSqX, headSqY, s.ang);
      applyPivotTransform(ctx, b, tHeadBase);
    }
    drawTripletAsset(ctx, bundle, headBaseNode, 0, 0, s.yaw * 5, headShadowShiftY);
    ctx.restore();
    recordSlotFromSolved('headBase', b, tHeadBase, solved);
  };

  const drawFrontHairLayer = () => {
    if (!frontHairNode || options.hideHair || isHidden('frontHair')) return;
    const b: LayerBounds = { x: frontHairNode.x, y: frontHairNode.y, w: frontHairNode.w, h: frontHairNode.h };
    const solved = solvedHierarchy.frontHair;
    ctx.save();
    if (solved) applyMat2DToCanvas(ctx, solved.worldMatrix);
    else {
      applyHeadGlobal(ctx, bundle, P, 1, headSqX, headSqY, s.ang);
      ctx.translate(0.5 * hx, 0.5 * hy);
      applyPivotTransform(ctx, b, tFrontHair);
    }
    drawTripletAsset(ctx, bundle, frontHairNode, 0, 0, s.yaw * 5, headShadowShiftY);
    ctx.restore();
    recordSlotFromSolved('frontHair', b, tFrontHair, solved);
  };

  const drawSideHairLayer = (
    slotId: 'sideHairRight' | 'sideHairLeft',
    sn: RigLayerAsset | undefined,
    localT: EvaluatedTransform
  ) => {
    if (!sn || options.hideHair || isHidden(slotId)) return;
    const sb: LayerBounds = { x: sn.x, y: sn.y, w: sn.w, h: sn.h };
    const solved = solvedHierarchy[slotId];
    ctx.save();
    if (solved) {
      applyMat2DToCanvas(ctx, solved.worldMatrix);
    } else {
      const anchorMat = solvedHierarchy.frontHair?.worldMatrix || solvedHierarchy.headBase?.worldMatrix;
      if (anchorMat) {
        applyMat2DToCanvas(ctx, mulMat2D(anchorMat, [1, 0, 0, 1, 0.4 * hx, 0.4 * hy]));
      } else {
        applyHeadGlobal(ctx, bundle, P, 1, headSqX, headSqY, s.ang);
        ctx.translate(0.9 * hx, 0.9 * hy);
      }
      applyPivotTransform(ctx, sb, localT);
    }
    drawTripletAsset(ctx, bundle, sn, 0, 0, s.yaw * 4, headDetailShadowShiftY);
    ctx.restore();
    recordSlotFromSolved(slotId, sb, localT, solved);
  };

  const drawMiddleLockLayer = () => {
    if (!midLockNode || options.hideHair || isHidden('middleLock')) return;
    const b: LayerBounds = { x: midLockNode.x, y: midLockNode.y, w: midLockNode.w, h: midLockNode.h };
    const solved = solvedHierarchy.middleLock;
    ctx.save();
    if (solved) applyMat2DToCanvas(ctx, solved.worldMatrix);
    else {
      applyHeadGlobal(ctx, bundle, P, 1, headSqX, headSqY, s.ang);
      ctx.translate(0.5 * hx, 0.5 * hy);
      applyPivotTransform(ctx, b, tMiddleLock);
    }
    drawTripletAsset(ctx, bundle, midLockNode, 0, 0, s.yaw * 5, headShadowShiftY);
    ctx.restore();
    recordSlotFromSolved('middleLock', b, tMiddleLock, solved);
  };

  const drawNearEarLayer = () => {
    if (!nearEarNode || isHidden('nearEar')) return;
    const b: LayerBounds = { x: nearEarNode.x, y: nearEarNode.y, w: nearEarNode.w, h: nearEarNode.h };
    const solved = solvedHierarchy.nearEar;
    ctx.save();
    if (solved) applyMat2DToCanvas(ctx, solved.worldMatrix);
    else {
      applyHeadGlobal(ctx, bundle, P, 1, headSqX, headSqY, s.ang);
      applyPivotTransform(ctx, b, tNearEar);
    }
    drawTripletAsset(ctx, bundle, nearEarNode, 0, 0, s.yaw * 4, headDetailShadowShiftY);
    ctx.restore();
    recordSlotFromSolved('nearEar', b, tNearEar, solved);
  };

  const drawFaceItem = (entryId: string) => {
    if (isBackView || isHidden(entryId)) return;

    if (entryId === 'nose') {
      if (!noseNode) return;
      const b: LayerBounds = { x: noseNode.x, y: noseNode.y, w: noseNode.w, h: noseNode.h };
      const solved = solvedHierarchy.nose;
      ctx.save();
      if (solved) applyMat2DToCanvas(ctx, solved.worldMatrix);
      else {
        applyHeadGlobal(ctx, bundle, P, 1, headSqX, headSqY, s.ang);
        applyPivotTransform(ctx, b, tNose);
      }
      if (isProfile) {
        drawTripletAsset(ctx, bundle, noseNode, 0, 0, s.yaw * 4, 0);
      } else {
        ctx.drawImage(noseNode.image, noseNode.x, noseNode.y);
      }
      ctx.restore();
      recordSlotFromSolved('nose', b, tNose, solved);
      return;
    }

    if (entryId === 'nearEye') {
      if (isProfile) {
        const profEye = bundle.nodes['Prof/Face/Eye'];
        const profFolderEye = eyeRefNode(bundle, 'Prof', 'Left', s.eyeL);
        const ref = profEye || profFolderEye;
        if (!ref) return;
        const b: LayerBounds = { x: ref.x, y: ref.y, w: ref.w, h: ref.h };
        const solved = solvedHierarchy.nearEye;
        ctx.save();
        if (solved) applyMat2DToCanvas(ctx, solved.worldMatrix);
        else {
          applyHeadGlobal(ctx, bundle, P, 1, headSqX, headSqY, s.ang);
          applyPivotTransform(ctx, b, tNearEye);
        }
        if (profEye) drawTripletAsset(ctx, bundle, profEye);
        else drawEyeSide(ctx, bundle, 'Prof', 'Left', s.eyeL, s.pupL, s);
        ctx.restore();
        recordSlotFromSolved('nearEye', b, tNearEye, solved);
        return;
      }
      if (!nearEyeRef) return;
      const b: LayerBounds = { x: nearEyeRef.x, y: nearEyeRef.y, w: nearEyeRef.w, h: nearEyeRef.h };
      const solved = solvedHierarchy.nearEye;
      ctx.save();
      if (solved) applyMat2DToCanvas(ctx, solved.worldMatrix);
      else {
        applyHeadGlobal(ctx, bundle, P, 1, headSqX, headSqY, s.ang);
        applyPivotTransform(ctx, b, tNearEye);
      }
      drawEyeSide(ctx, bundle, pfx, 'Left', s.eyeL, s.pupL, s);
      drawTears(ctx, bundle, pfx, s, 'Left');
      ctx.restore();
      recordSlotFromSolved('nearEye', b, tNearEye, solved);
      return;
    }

    if (entryId === 'farEye') {
      if (isProfile || !farEyeRef) return;
      const b: LayerBounds = { x: farEyeRef.x, y: farEyeRef.y, w: farEyeRef.w, h: farEyeRef.h };
      const solved = solvedHierarchy.farEye;
      ctx.save();
      if (solved) applyMat2DToCanvas(ctx, solved.worldMatrix);
      else {
        applyHeadGlobal(ctx, bundle, P, 1, headSqX, headSqY, s.ang);
        applyPivotTransform(ctx, b, tFarEye);
      }
      drawEyeSide(ctx, bundle, pfx, 'Right', s.eyeR, s.pupR, s);
      drawTears(ctx, bundle, pfx, s, 'Right');
      ctx.restore();
      recordSlotFromSolved('farEye', b, tFarEye, solved);
      return;
    }

    const effectiveBrowPivot = resolveEffectiveBrowPivot(bundle.rigDefinition, s);

    if (entryId === 'nearBrow') {
      if (isProfile) {
        const profBrow = bundle.nodes['Prof/Face/Eyebrow'];
        const profFolderBrow = bundle.nodes[`Prof/Face/Eyebrows/${s.browL}/Left`];
        const ref = profBrow || profFolderBrow;
        if (!ref) return;
        const b: LayerBounds = { x: ref.x, y: ref.y, w: ref.w, h: ref.h };
        const solved = solvedHierarchy.nearBrow;
        ctx.save();
        if (solved) applyMat2DToCanvas(ctx, solved.worldMatrix);
        else {
          applyHeadGlobal(ctx, bundle, P, 1, headSqX, headSqY, s.ang);
          applyPivotTransform(ctx, b, tNearBrow);
        }
        if (profBrow) drawTripletAsset(ctx, bundle, profBrow);
        else drawBrow(ctx, bundle, 'Prof', 'Left', s.browL, s.browLy, s.browLr, effectiveBrowPivot);
        ctx.restore();
        recordSlotFromSolved('nearBrow', b, tNearBrow, solved);
        return;
      }
      if (!nearBrowNode) return;
      const b: LayerBounds = { x: nearBrowNode.x, y: nearBrowNode.y, w: nearBrowNode.w, h: nearBrowNode.h };
      const solved = solvedHierarchy.nearBrow;
      ctx.save();
      if (solved) applyMat2DToCanvas(ctx, solved.worldMatrix);
      else {
        applyHeadGlobal(ctx, bundle, P, 1, headSqX, headSqY, s.ang);
        applyPivotTransform(ctx, b, tNearBrow);
      }
      drawBrow(ctx, bundle, pfx, 'Left', nearBrowResolved, s.browLy, s.browLr, effectiveBrowPivot);
      ctx.restore();
      recordSlotFromSolved('nearBrow', b, tNearBrow, solved);
      return;
    }

    if (entryId === 'farBrow') {
      if (isProfile || !farBrowNode) return;
      const b: LayerBounds = { x: farBrowNode.x, y: farBrowNode.y, w: farBrowNode.w, h: farBrowNode.h };
      const solved = solvedHierarchy.farBrow;
      ctx.save();
      if (solved) applyMat2DToCanvas(ctx, solved.worldMatrix);
      else {
        applyHeadGlobal(ctx, bundle, P, 1, headSqX, headSqY, s.ang);
        applyPivotTransform(ctx, b, tFarBrow);
      }
      drawBrow(ctx, bundle, pfx, 'Right', farBrowResolved, s.browRy, s.browRr, effectiveBrowPivot);
      ctx.restore();
      recordSlotFromSolved('farBrow', b, tFarBrow, solved);
      return;
    }

    if (entryId === 'faceGroup') {
      ctx.save();
      if (solvedFace) applyMat2DToCanvas(ctx, solvedFace.worldMatrix);
      else {
        applyHeadGlobal(ctx, bundle, P, 1, headSqX, headSqY, s.ang);
        applyPivotTransform(ctx, faceBounds, tFaceGroup);
      }
      if (isProfile && bundle.nodes['Prof/Face/Mouth']) {
        drawMouthNodeWithScale(
          ctx,
          bundle,
          'Prof/Face/Mouth',
          s.mouthMode === 'rest' ? 1 : s.mouthScale
        );
      } else {
        drawMouth(ctx, bundle, pfx, s);
      }
      ctx.restore();
      recordSlotFromSolved('faceGroup', faceBounds, tFaceGroup, solvedFace);
      return;
    }

    const drawClippedToHeadBase = (
      contentBounds: LayerBounds,
      contentWorldMat: Mat2D | undefined,
      paintContent: (mctx: CanvasRenderingContext2D) => void
    ): boolean => {
      if (!headBaseNode || isHidden('headBase')) return false;
      const hb: LayerBounds = {
        x: headBaseNode.x,
        y: headBaseNode.y,
        w: headBaseNode.w,
        h: headBaseNode.h,
      };
      const hbMat = solvedHierarchy.headBase?.worldMatrix;
      const projectBounds = (b: LayerBounds, mat?: Mat2D): LayerBounds => {
        if (!mat) return b;
        const pts = [
          applyMat2DToPoint(mat, { x: b.x, y: b.y }),
          applyMat2DToPoint(mat, { x: b.x + b.w, y: b.y }),
          applyMat2DToPoint(mat, { x: b.x + b.w, y: b.y + b.h }),
          applyMat2DToPoint(mat, { x: b.x, y: b.y + b.h }),
        ];
        const minX = Math.min(...pts.map((p) => p.x));
        const minY = Math.min(...pts.map((p) => p.y));
        const maxX = Math.max(...pts.map((p) => p.x));
        const maxY = Math.max(...pts.map((p) => p.y));
        return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
      };
      const tb = projectBounds(contentBounds, contentWorldMat);
      const tHb = projectBounds(hb, hbMat);
      const pad = 24;
      const ox = Math.floor(Math.min(tb.x, tHb.x)) - pad;
      const oy = Math.floor(Math.min(tb.y, tHb.y)) - pad;
      const cw = Math.max(64, Math.ceil(Math.max(tb.x + tb.w, tHb.x + tHb.w)) + pad - ox);
      const ch = Math.max(64, Math.ceil(Math.max(tb.y + tb.h, tHb.y + tHb.h)) + pad - oy);

      headClipCanvas = ensureScratch(
        headClipCanvas,
        Math.max(headClipCanvas?.width || 0, cw),
        Math.max(headClipCanvas?.height || 0, ch)
      );
      const mctx = headClipCanvas.getContext('2d');
      if (!mctx) return false;

      mctx.setTransform(1, 0, 0, 1, 0, 0);
      mctx.clearRect(0, 0, cw, ch);
      mctx.globalCompositeOperation = 'source-over';
      mctx.setTransform(1, 0, 0, 1, -ox, -oy);
      paintContent(mctx);

      mctx.setTransform(1, 0, 0, 1, -ox, -oy);
      mctx.globalCompositeOperation = 'destination-in';
      if (hbMat) {
        applyMat2DToCanvas(mctx, hbMat);
      } else {
        applyHeadGlobal(mctx, bundle, P, 1, headSqX, headSqY, s.ang);
        applyPivotTransform(mctx, hb, tHeadBase);
      }
      mctx.drawImage(headBaseNode.image, headBaseNode.x, headBaseNode.y);
      mctx.globalCompositeOperation = 'source-over';
      mctx.setTransform(1, 0, 0, 1, 0, 0);

      ctx.drawImage(headClipCanvas, 0, 0, cw, ch, ox, oy, cw, ch);
      return true;
    };

    if (entryId === 'faceHair') {
      if (isProfile || !faceHairNodeRef) return;
      const fb: LayerBounds = {
        x: faceHairNodeRef.x,
        y: faceHairNodeRef.y,
        w: faceHairNodeRef.w,
        h: faceHairNodeRef.h,
      };
      const solvedFaceHair = solvedHierarchy.faceHair;
      const clipFaceHair = bundle.rigDefinition?.clipToHeadBase?.faceHair ?? true;
      const paintFaceHair = (targetCtx: CanvasRenderingContext2D) => {
        if (solvedFaceHair) applyMat2DToCanvas(targetCtx, solvedFaceHair.worldMatrix);
        else if (skullWorldMat) {
          applyMat2DToCanvas(targetCtx, skullWorldMat);
          applyPivotTransform(targetCtx, fb, tFaceHair);
        } else {
          applyHeadGlobal(targetCtx, bundle, P, 1, headSqX, headSqY, s.ang);
          applyPivotTransform(targetCtx, fb, tFaceHair);
        }
        drawNode(targetCtx, bundle, `${pfx}/Face/Resting-Mouth/Face-Hair`);
      };
      const clipped =
        clipFaceHair &&
        drawClippedToHeadBase(fb, solvedFaceHair?.worldMatrix || skullWorldMat, paintFaceHair);
      if (!clipped) {
        ctx.save();
        paintFaceHair(ctx);
        ctx.restore();
      }
      recordSlotFromSolved('faceHair', fb, tFaceHair, solvedFaceHair);
      return;
    }

    if (entryId === 'mole') {
      if (isProfile) return;
      const clipMole = bundle.rigDefinition?.clipToHeadBase?.mole ?? false;
      if (s.flipX && s.preserveMoleSide !== false && moleNodeRef) {
        const targetMoleX = noseNode ? noseNode.x - 12 : moleNodeRef.x - 58;
        const mbFlip: LayerBounds = {
          x: targetMoleX,
          y: moleNodeRef.y,
          w: moleNodeRef.w * 0.85,
          h: moleNodeRef.h,
        };
        const solvedMole = solvedHierarchy.mole;
        const paintFlipMole = (targetCtx: CanvasRenderingContext2D) => {
          if (solvedMole) applyMat2DToCanvas(targetCtx, solvedMole.worldMatrix);
          else if (skullWorldMat) applyMat2DToCanvas(targetCtx, skullWorldMat);
          else applyHeadGlobal(targetCtx, bundle, P, 1, headSqX, headSqY, s.ang);
          targetCtx.drawImage(moleNodeRef.image, targetMoleX, moleNodeRef.y, moleNodeRef.w * 0.85, moleNodeRef.h);
        };
        const clipped =
          clipMole &&
          drawClippedToHeadBase(mbFlip, solvedMole?.worldMatrix || skullWorldMat, paintFlipMole);
        if (!clipped) {
          ctx.save();
          paintFlipMole(ctx);
          ctx.restore();
        }
        return;
      }
      if (!moleNodeRef) return;
      const mb: LayerBounds = { x: moleNodeRef.x, y: moleNodeRef.y, w: moleNodeRef.w, h: moleNodeRef.h };
      const solvedMole = solvedHierarchy.mole;
      const paintMole = (targetCtx: CanvasRenderingContext2D) => {
        if (solvedMole) applyMat2DToCanvas(targetCtx, solvedMole.worldMatrix);
        else if (skullWorldMat) {
          applyMat2DToCanvas(targetCtx, skullWorldMat);
          applyPivotTransform(targetCtx, mb, tMole);
        } else {
          applyHeadGlobal(targetCtx, bundle, P, 1, headSqX, headSqY, s.ang);
          applyPivotTransform(targetCtx, mb, tMole);
        }
        drawNode(targetCtx, bundle, `${pfx}/Mole`);
      };
      const clipped =
        clipMole &&
        drawClippedToHeadBase(mb, solvedMole?.worldMatrix || skullWorldMat, paintMole);
      if (!clipped) {
        ctx.save();
        paintMole(ctx);
        ctx.restore();
      }
      recordSlotFromSolved('mole', mb, tMole, solvedMole);
      return;
    }

    if (entryId === 'blush') {
      if (isProfile || !s.reactions?.blush || !blushNode) return;
      const bb: LayerBounds = { x: blushNode.x, y: blushNode.y, w: blushNode.w, h: blushNode.h };
      const solvedBlush = solvedHierarchy.blush;
      ctx.save();
      if (solvedBlush) applyMat2DToCanvas(ctx, solvedBlush.worldMatrix);
      else if (solvedFace) applyMat2DToCanvas(ctx, solvedFace.worldMatrix);
      else applyHeadGlobal(ctx, bundle, P, 1, headSqX, headSqY, s.ang);
      drawNode(ctx, bundle, 'Reactions/Blush');
      ctx.restore();
      recordSlotFromSolved('blush', bb, tBlush, solvedBlush);
      return;
    }

    const rxMap: Record<
      string,
      [ReactionFlag, RigSlotId, string, RigLayerAsset | undefined, EvaluatedTransform]
    > = {
      foreheadShadow: ['foreheadShadow', 'foreheadShadow', 'Reactions/Forehead-Shadow', foreheadShadowNode, tForeheadShadow],
      sweatDrop: ['sweatDrop', 'sweatDrop', 'Reactions/Sweat-Drop', sweatDropNode, tSweatDrop],
      angerVein: ['angerVein', 'angerVein', 'Reactions/Anger-Vein', angerVeinNode, tAngerVein],
    };
    const rxEntry = rxMap[entryId];
    if (rxEntry && !isProfile) {
      const [flag, slotId, path, rNode, localT] = rxEntry;
      if (!s.reactions?.[flag] || !rNode) return;
      const rb: LayerBounds = { x: rNode.x, y: rNode.y, w: rNode.w, h: rNode.h };
      const solvedRx = solvedHierarchy[slotId];
      const paintRx = (targetCtx: CanvasRenderingContext2D) => {
        if (solvedRx) applyMat2DToCanvas(targetCtx, solvedRx.worldMatrix);
        else if (solvedFace) applyMat2DToCanvas(targetCtx, solvedFace.worldMatrix);
        else {
          applyHeadGlobal(targetCtx, bundle, P, 1, headSqX, headSqY, s.ang);
          applyPivotTransform(targetCtx, faceBounds, tFaceGroup);
        }
        drawNode(targetCtx, bundle, path);
      };
      const shouldClipForehead =
        entryId === 'foreheadShadow' && (bundle.rigDefinition?.clipToHeadBase?.foreheadShadow ?? true);
      if (shouldClipForehead && drawClippedToHeadBase(rb, solvedRx?.worldMatrix, paintRx)) {
        recordSlotFromSolved(slotId, rb, localT, solvedRx);
        return;
      }
      ctx.save();
      paintRx(ctx);
      ctx.restore();
      recordSlotFromSolved(slotId, rb, localT, solvedRx);
    }
  };

  // Single authoritative bottom-to-top global Z-stack render pass
  const globalZStack = resolveGlobalZStackOrder(bundle, profile, s.ang);
  for (const entry of globalZStack) {
    if (entry.isCustom) {
      const cs = customSlotById.get(entry.slotId);
      if (cs && !isHidden(entry.id) && !isHidden(cs.id)) {
        drawCustomSlot(cs);
      }
      continue;
    }
    const armPass = parseArmPassEntryId(entry.id);
    if (armPass) {
      if (!isHidden(entry.id, armPass.side, armPass.pass)) {
        drawArmPass(armPass.side, armPass.pass);
      }
      continue;
    }
    switch (entry.id) {
      case 'cloak':
        drawCloakLayer();
        break;
      case 'backHair':
        drawBackHairLayer();
        break;
      case 'legs':
        renderLegs();
        break;
      case 'torso':
        renderTorso();
        break;
      case 'shirtBack':
        renderShirtBack();
        break;
      case 'neck':
        renderNeckBlock();
        break;
      case 'neckBody':
        renderShirtFront();
        break;
      case 'farEar':
        drawFarEarLayer();
        break;
      case 'headBase':
        drawHeadBaseLayer();
        break;
      case 'nearEar':
        drawNearEarLayer();
        break;
      case 'frontHair':
        drawFrontHairLayer();
        break;
      case 'sideHairRight':
        drawSideHairLayer('sideHairRight', sideHairRNode, tSideHairR);
        break;
      case 'sideHairLeft':
        drawSideHairLayer('sideHairLeft', sideHairLNode, tSideHairL);
        break;
      case 'middleLock':
        drawMiddleLockLayer();
        break;
      default:
        drawFaceItem(entry.id);
        break;
    }
  }
}

export function getCameraViewsForBundle(
  bundle?: RigAssetBundle
): Record<CameraViewId, { x: number; y: number; w: number; h: number; label: string }> {
  if (!bundle || bundle.rigDefinition?.rigMode !== 'flexible_standard') {
    return RIG_CONSTANTS.views;
  }
  const allNodes = Object.values(bundle.nodes);
  if (allNodes.length === 0) return RIG_CONSTANTS.views;

  const minX = Math.min(...allNodes.map((n) => n.x));
  const minY = Math.min(...allNodes.map((n) => n.y));
  const maxX = Math.max(...allNodes.map((n) => n.x + n.w));
  const maxY = Math.max(...allNodes.map((n) => n.y + n.h));
  const bodyW = Math.max(40, maxX - minX);
  const bodyH = Math.max(40, maxY - minY);
  const fullPadX = Math.round(bodyW * 0.1);
  const fullPadY = Math.round(bodyH * 0.06);
  const fullCx = (minX + maxX) / 2;

  const head =
    bundle.nodes['Aren/Head-Base'] ||
    bundle.nodes['Frt/Head-Base'] ||
    bundle.nodes['Prof/Head-Base'] ||
    bundle.nodes['Back34/Head-Base'] ||
    bundle.nodes['Back0/Head-Base'];
  const torso =
    bundle.nodes['Body/Torso/Base'] ||
    bundle.nodes['Frt/Body/Torso/Base'] ||
    bundle.nodes['Aren/Body/Torso/Base'] ||
    bundle.nodes['Prof/Body/Torso/Base'];
  const hasLegs = Boolean(
    bundle.nodes['Body/Legs-S'] ||
      bundle.nodes['Body/Legs-F'] ||
      bundle.nodes['Body/Legs-Side'] ||
      bundle.nodes['Body/Legs-Back-3Q'] ||
      bundle.nodes['Body/Legs-Back-0'] ||
      bundle.nodes['Frt/Body/Legs-F'] ||
      bundle.nodes['Aren/Body/Legs-S'] ||
      bundle.nodes['Prof/Body/Legs-Side']
  );

  const fullW = Math.max(40, Math.round(bodyW + fullPadX * 2));
  const fullH = Math.max(40, Math.round(bodyH + fullPadY * 2));

  const isFullBody =
    hasLegs || (head ? bodyH / Math.max(1, head.h) >= 5.0 : false);
  const hx = head ? head.x + head.w / 2 : fullCx;
  const hy = head ? head.y + head.h / 2 : minY + bodyH * (isFullBody ? 0.11 : 0.25);
  const headDim = head
    ? Math.max(head.w, head.h)
    : Math.round(bodyH * (isFullBody ? 0.16 : 0.28));

  // Cinematic Medium Close-Up (Bust): chest-up on fullbody rigs instead of cutting at knees
  const bustTop = Math.round(minY - fullPadY);
  const bustBottom = isFullBody
    ? Math.round(
        torso
          ? torso.y + torso.h * 0.6
          : (head ? head.y : minY) + headDim * 2.55
      )
    : Math.round(minY + bodyH * 0.72);
  const minBustH = Math.round(headDim * 2.1);
  const maxBustH = Math.round(bodyH * 0.78);
  const bustH = Math.max(
    40,
    Math.min(maxBustH, Math.max(minBustH, bustBottom - bustTop))
  );
  const bustW = Math.max(
    Math.round(bustH * 0.95),
    torso ? Math.round(torso.w * 1.45) : Math.round(bustH * 1.05)
  );

  const faceBox = Math.max(40, Math.round(headDim * 1.45));
  const headBox = Math.max(40, Math.round(headDim * 1.85));

  return {
    full: {
      x: Math.round(fullCx - fullW / 2),
      y: Math.round(minY - fullPadY),
      w: fullW,
      h: fullH,
      label: 'Completo',
    },
    bust: {
      x: Math.round(hx - bustW / 2),
      y: bustTop,
      w: bustW,
      h: bustH,
      label: 'Busto',
    },
    face: {
      x: Math.round(hx - faceBox / 2),
      y: Math.round(hy - faceBox * 0.48),
      w: faceBox,
      h: faceBox,
      label: 'Cara',
    },
    head: {
      x: Math.round(hx - headBox / 2),
      y: Math.round(hy - headBox * 0.52),
      w: headBox,
      h: headBox,
      label: 'Cabeza',
    },
  };
}

/**
 * Computes screen-space scale & offset following cinematic/broadcast framing rules
 * (headroom & eye-line bias on tall/vertical frames) independent of imported rig dimensions.
 */
export function computeCinematicScenePlacement(
  outWidth: number,
  outHeight: number,
  baseView: { x: number; y: number; w: number; h: number },
  framing: CameraViewId,
  zoomMultiplier = 1
): { scale: number; offsetX: number; offsetY: number; viewBox: { x: number; y: number; w: number; h: number } } {
  const safeZoom = Math.max(0.1, zoomMultiplier);
  const w = baseView.w / safeZoom;
  const h = baseView.h / safeZoom;
  const cx = baseView.x + baseView.w / 2;
  const cy = baseView.y + baseView.h / 2;
  const x = cx - w / 2;
  const y = cy - h / 2;

  // Base fit preserves aspect ratio across any output resolution (1080×1920, 1920×1080, 1:1, etc.)
  const baseScale = Math.min(outWidth / Math.max(1, w), outHeight / Math.max(1, h));
  const outAspect = outWidth / Math.max(1, outHeight);
  const isPortraitOut = outAspect < 0.85;

  // Align vertically with generous headroom / lower-third caption space in portrait scenes
  const alignY =
    framing === 'full'
      ? 0.5
      : isPortraitOut
        ? 0.34
        : 0.44;

  const freeW = outWidth - w * baseScale;
  const freeH = outHeight - h * baseScale;
  const offsetX = freeW / 2 - x * baseScale;
  const offsetY = (freeH > 0 ? freeH * alignY : freeH / 2) - y * baseScale;

  return {
    scale: baseScale,
    offsetX,
    offsetY,
    viewBox: { x, y, w, h },
  };
}

/**
 * Scales reference camera shake offsets (calibrated around a ~1000px shot box)
 * proportionally to the active shot dimensions so handheld/impact feel matches across rig sizes.
 */
export function scaleCameraShakeToView(
  bundle: RigAssetBundle | undefined,
  viewId: CameraViewId,
  shakeX = 0,
  shakeY = 0
): { x: number; y: number } {
  if (!shakeX && !shakeY) return { x: 0, y: 0 };
  const baseView = getCameraViewsForBundle(bundle)[viewId];
  return {
    x: shakeX * (baseView.w / 1000),
    y: shakeY * (baseView.h / 1000),
  };
}

export function getViewportTransform(
  canvasWidth: number,
  canvasHeight: number,
  viewId: CameraViewId,
  zoomMultiplier = 1,
  panX = 0,
  panY = 0,
  bundle?: RigAssetBundle,
  useCinematicComposition = false
) {
  const views = getCameraViewsForBundle(bundle);
  const baseView = views[viewId];

  if (useCinematicComposition) {
    return computeCinematicScenePlacement(
      canvasWidth,
      canvasHeight,
      {
        x: baseView.x - panX,
        y: baseView.y - panY,
        w: baseView.w,
        h: baseView.h,
      },
      viewId,
      zoomMultiplier
    );
  }

  const w = baseView.w / zoomMultiplier;
  const h = baseView.h / zoomMultiplier;
  const cx = baseView.x + baseView.w / 2 - panX;
  const cy = baseView.y + baseView.h / 2 - panY;
  const x = cx - w / 2;
  const y = cy - h / 2;

  const scale = Math.min(canvasWidth / w, canvasHeight / h);
  const offsetX = (canvasWidth - w * scale) / 2 - x * scale;
  const offsetY = (canvasHeight - h * scale) / 2 - y * scale;
  return { scale, offsetX, offsetY, viewBox: { x, y, w, h } };
}

export function paintRigStage(
  canvas: HTMLCanvasElement,
  bundle: RigAssetBundle,
  s: ExpressionState,
  profile: RigPoseProfile,
  options: RenderOptions
): RenderResult {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = Math.max(1, canvas.clientWidth || 640);
  const cssH = Math.max(1, canvas.clientHeight || 640);
  const pw = Math.round(cssW * dpr);
  const ph = Math.round(cssH * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return { slotBoxes: {}, hitOrder: [] };

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, pw, ph);

  const shake = scaleCameraShakeToView(bundle, options.view, s.camShakeX || 0, s.camShakeY || 0);
  const vt = getViewportTransform(
    pw,
    ph,
    options.view,
    options.zoomMultiplier || 1,
    (options.panX || 0) + shake.x,
    (options.panY || 0) + shake.y,
    bundle
  );

  const flipCenter = resolvePivotsForView(bundle.rigDefinition, s.ang).neckPivot.x;

  // Optional Onion-Skin Ghost at 0 Pose (mirrored identically with flipX)
  if (
    options.onionSkinZero &&
    (Math.abs(s.yaw) > 0.01 ||
      Math.abs(s.pitch) > 0.01 ||
      Math.abs(s.headRoll ?? 0) > 0.01 ||
      Math.abs(s.bodyTurn) > 0.01 ||
      Math.abs(s.bodyPitch ?? 0) > 0.01 ||
      Math.abs(s.bodyRoll ?? 0) > 0.01)
  ) {
    ctx.save();
    ctx.setTransform(vt.scale, 0, 0, vt.scale, vt.offsetX, vt.offsetY);
    if (s.flipX) {
      ctx.translate(flipCenter, 0);
      ctx.scale(-1, 1);
      ctx.translate(-flipCenter, 0);
    }
    ctx.globalAlpha = 0.25;
    drawRigScene(
      ctx,
      bundle,
      {
        ...s,
        yaw: 0,
        pitch: 0,
        headRoll: 0,
        bodyTurn: 0,
        bodyPitch: 0,
        bodyRoll: 0,
        neck: 0,
        hairX: 0,
        hairY: 0,
      },
      profile,
      { hideHair: options.hideHair, hiddenSlots: options.hiddenSlots }
    );
    ctx.restore();
  }

  // Active Pose Render (supports Studio Trigger style impact frame invert & flash)
  const slotBoxes: Partial<Record<RigSlotId, RenderedSlotInfo>> = {};
  ctx.save();
  ctx.setTransform(vt.scale, 0, 0, vt.scale, vt.offsetX, vt.offsetY);
  if (s.impactInvert) {
    ctx.filter = 'invert(1) contrast(1.85) grayscale(1)';
  }
  if (s.flipX) {
    ctx.translate(flipCenter, 0);
    ctx.scale(-1, 1);
    ctx.translate(-flipCenter, 0);
  }
  drawRigScene(ctx, bundle, s, profile, {
    hideHair: options.hideHair,
    hiddenSlots: options.hiddenSlots,
    recordSlots: slotBoxes,
  });
  ctx.restore();

  if (s.impactFlash && s.impactFlash > 0.02) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = `rgba(248, 250, 252, ${Math.min(0.45, s.impactFlash)})`;
    ctx.fillRect(0, 0, pw, ph);
    ctx.restore();
  }

  // Active Layer Gizmo & Pivot Crosshair Overlay
  if (options.showGizmo && options.selectedSlot && slotBoxes[options.selectedSlot]) {
    const info = slotBoxes[options.selectedSlot]!;
    const toScreen = (pt: { x: number; y: number }) => ({
      x: pt.x * vt.scale + vt.offsetX,
      y: pt.y * vt.scale + vt.offsetY,
    });

    const tl = toScreen({ x: info.transformedBounds.x, y: info.transformedBounds.y });
    const br = toScreen({
      x: info.transformedBounds.x + info.transformedBounds.w,
      y: info.transformedBounds.y + info.transformedBounds.h,
    });
    const piv = toScreen(info.pivotPx);
    const restC = toScreen(info.restCenter);
    const curC = toScreen(info.currentCenter);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    const rTl = toScreen({ x: info.sourceBounds.x, y: info.sourceBounds.y });
    const rBr = toScreen({
      x: info.sourceBounds.x + info.sourceBounds.w,
      y: info.sourceBounds.y + info.sourceBounds.h,
    });
    ctx.strokeStyle = 'rgba(217, 119, 6, 0.55)';
    ctx.lineWidth = 1.25 * dpr;
    ctx.setLineDash([4 * dpr, 4 * dpr]);
    ctx.strokeRect(rTl.x, rTl.y, rBr.x - rTl.x, rBr.y - rTl.y);

    ctx.setLineDash([]);
    ctx.strokeStyle = '#3B82F6';
    ctx.lineWidth = 1.75 * dpr;
    ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);

    const dist = Math.hypot(curC.x - restC.x, curC.y - restC.y);
    if (dist > 3 * dpr) {
      ctx.beginPath();
      ctx.moveTo(restC.x, restC.y);
      ctx.lineTo(curC.x, curC.y);
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2 * dpr;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(curC.x, curC.y, 3.5 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = '#F59E0B';
      ctx.fill();
    }

    const r = 7 * dpr;
    ctx.beginPath();
    ctx.arc(piv.x, piv.y, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fill();
    ctx.lineWidth = 2 * dpr;
    ctx.strokeStyle = '#60A5FA';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(piv.x - r * 1.45, piv.y);
    ctx.lineTo(piv.x + r * 1.45, piv.y);
    ctx.moveTo(piv.x, piv.y - r * 1.45);
    ctx.lineTo(piv.x, piv.y + r * 1.45);
    ctx.strokeStyle = '#F8FAFC';
    ctx.lineWidth = 1.25 * dpr;
    ctx.stroke();

    if (info.socketPx && info.socketManual) {
      const sp = toScreen(info.socketPx);
      const sr = 5.5 * dpr;

      ctx.beginPath();
      ctx.setLineDash([3 * dpr, 3 * dpr]);
      ctx.moveTo(sp.x, sp.y);
      ctx.lineTo(piv.x, piv.y);
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.75)';
      ctx.lineWidth = 1.25 * dpr;
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y - sr);
      ctx.lineTo(sp.x + sr, sp.y);
      ctx.lineTo(sp.x, sp.y + sr);
      ctx.lineTo(sp.x - sr, sp.y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(16, 185, 129, 0.9)';
      ctx.fill();
      ctx.lineWidth = 1.5 * dpr;
      ctx.strokeStyle = '#ECFDF5';
      ctx.stroke();
    }

    if (
      (options.selectedSlot === 'armRight' || options.selectedSlot === 'armLeft') &&
      (options.armEditTarget === 'forearm' || options.pickingElbowPivot) &&
      info.elbowPivotPx
    ) {
      const elbowWorld = s.flipX
        ? { x: 2 * flipCenter - info.elbowPivotPx.x, y: info.elbowPivotPx.y }
        : info.elbowPivotPx;
      const ep = toScreen(elbowWorld);
      const er = (options.pickingElbowPivot ? 9.5 : 7.5) * dpr;

      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(ep.x, ep.y, er, 0, Math.PI * 2);
      ctx.fillStyle = options.pickingElbowPivot
        ? 'rgba(6, 182, 212, 0.35)'
        : 'rgba(15, 23, 42, 0.85)';
      ctx.fill();
      ctx.lineWidth = 2.2 * dpr;
      ctx.strokeStyle = info.elbowPivotManual ? '#22D3EE' : '#34D399';
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(ep.x - er * 1.45, ep.y);
      ctx.lineTo(ep.x + er * 1.45, ep.y);
      ctx.moveTo(ep.x, ep.y - er * 1.45);
      ctx.lineTo(ep.x, ep.y + er * 1.45);
      ctx.strokeStyle = '#ECFEFF';
      ctx.lineWidth = 1.4 * dpr;
      ctx.stroke();
    }

    ctx.restore();
  }

  const hitOrder: RigSlotId[] = [];
  const seenHit = new Set<RigSlotId>();
  const reversedStack = [...resolveGlobalZStackOrder(bundle, profile, s.ang)].reverse();
  for (const entry of reversedStack) {
    if (isSlotHiddenInPreview(options.hiddenSlots, entry.id, entry.armSide, entry.armPass)) continue;
    if (!seenHit.has(entry.slotId)) {
      hitOrder.push(entry.slotId);
      seenHit.add(entry.slotId);
    }
  }

  return { slotBoxes, hitOrder };
}

export function paintRigThumbnail(
  canvas: HTMLCanvasElement,
  bundle: RigAssetBundle,
  s: ExpressionState,
  profile: RigPoseProfile,
  cropBox: { x: number; y: number; w: number; h: number },
  outWidth: number
): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pw = Math.max(1, Math.round(outWidth * dpr));
  const ph = Math.max(1, Math.round((outWidth * cropBox.h) / cropBox.w * dpr));
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const k = pw / cropBox.w;
  const flipCenter = resolvePivotsForView(bundle.rigDefinition, s.ang).neckPivot.x;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, pw, ph);
  ctx.save();
  ctx.setTransform(k, 0, 0, k, -cropBox.x * k, -cropBox.y * k);
  if (s.flipX) {
    ctx.translate(flipCenter, 0);
    ctx.scale(-1, 1);
    ctx.translate(-flipCenter, 0);
  }
  drawRigScene(ctx, bundle, s, profile, {});
  ctx.restore();
}

/**
 * Returns the exact transformed world-space bounds of every rendered character slot
 * for a given expression/angle so overlays and Model Sheet proportion guides track
 * real separated PSD layers instead of static camera crop estimates.
 */
export function measureRigRenderedSlots(
  bundle: RigAssetBundle,
  s: ExpressionState,
  profile: RigPoseProfile
): Partial<Record<RigSlotId, RenderedSlotInfo>> {
  const cv = document.createElement('canvas');
  cv.width = 4;
  cv.height = 4;
  const ctx = cv.getContext('2d');
  if (!ctx) return {};
  const recordSlots: Partial<Record<RigSlotId, RenderedSlotInfo>> = {};
  drawRigScene(ctx, bundle, s, profile, { recordSlots });
  return recordSlots;
}

/**
 * Renders a tight Photoshop-style cropped thumbnail containing ONLY the assets
 * of the selected component/slot (ignoring occlusion from surrounding layers).
 */
export function paintSlotCroppedPreview(
  canvas: HTMLCanvasElement,
  bundle: RigAssetBundle,
  slotId: RigSlotId,
  activeNodeKey: string,
  s: ExpressionState,
  armSegmentFilter: 'all' | 'upper' | 'forearm' = 'all'
): { w: number; h: number; layerCount: number } | null {
  const pfx = headAngleToInternalPrefix(s.ang);
  const isProfile = s.ang === 'profile';
  const assets: RigLayerAsset[] = [];

  const pushNode = (node: RigLayerAsset | undefined) => {
    if (!node) return;
    assets.push(node);
    const sh = bundle.nodes[`${node.path}__Shadow`];
    const ln = bundle.nodes[`${node.path}__Line`];
    if (sh) assets.push(sh);
    if (ln) assets.push(ln);
  };

  if (slotId === 'armRight' || slotId === 'armLeft') {
    const side = slotId === 'armRight' ? 'Right' : 'Left';
    const code = side === 'Right' ? s.armR : s.armL;
    const resolved = resolveArmLayerPaths(bundle, side, code, s.ang);
    if (resolved.isSplit) {
      const upperNode = getBodyNode(
        bundle,
        pfx,
        resolved.upperArmPath || `Body/${side}-Upper-Arm`
      );
      const foreNode = getBodyNode(
        bundle,
        pfx,
        resolved.forearmPath || `Body/${side}-Forearm`
      );
      if (armSegmentFilter !== 'forearm') pushNode(upperNode);
      if (armSegmentFilter !== 'upper') {
        pushNode(foreNode);
        const handList =
          side === 'Right' ? bundle.capabilities.handsRight : bundle.capabilities.handsLeft;
        const baseHand = (side === 'Right' ? s.handR : s.handL) || handList[0];
        if (baseHand) {
          const angleHand =
            resolved.matchAngle && handList.includes(`${baseHand}-${resolved.matchAngle}`)
              ? `${baseHand}-${resolved.matchAngle}`
              : baseHand;
          pushNode(getBodyNode(bundle, pfx, `Body/${side}-Hand/${angleHand}`));
        }
      }
    } else {
      for (const p of resolved.paths) {
        pushNode(getBodyNode(bundle, pfx, p));
      }
      const hand = side === 'Right' ? s.handR : s.handL;
      if (hand) pushNode(getBodyNode(bundle, pfx, `Body/${side}-Hand/${hand}`));
    }
  } else if (slotId === 'torso') {
    const base = bundle.nodes[`${pfx}/Body/Torso/Base`] || bundle.nodes['Body/Torso/Base'];
    const line = bundle.nodes[`${pfx}/Body/Torso/Line`] || bundle.nodes['Body/Torso/Line'];
    pushNode(base);
    if (line && line !== base) assets.push(line);
  } else if (slotId === 'neck') {
    pushNode(bundle.nodes[`${pfx}/Neck/Base/Color`]);
    pushNode(bundle.nodes[`${pfx}/Neck/Base/Shadow`]);
    pushNode(bundle.nodes[`${pfx}/Neck/Base/Line`]);
  } else if (slotId === 'farEye' || slotId === 'nearEye') {
    const side = slotId === 'farEye' ? 'Right' : 'Left';
    const st = side === 'Right' ? s.eyeR : s.eyeL;
    const pup = side === 'Right' ? s.pupR : s.pupL;
    if (isProfile) {
      pushNode(bundle.nodes['Prof/Face/Eye'] || bundle.nodes[`Prof/Face/Eye/${st}`]);
    } else {
      const base = bundle.nodes[`${pfx}/Face/Eyes/${side}/${st}/Base`];
      const sclera = bundle.nodes[`${pfx}/Face/Eyes/${side}/${st}/Sclera`];
      const eyelids = bundle.nodes[`${pfx}/Face/Eyes/${side}/${st}/Eyelids`];
      const chosenPup =
        pup === 'auto'
          ? st === 'Narrowed' || st === 'Thin-Narrowed'
            ? 'Narrow-Pupils'
            : st === 'Wide-Open'
              ? 'Wide-Pupils'
              : 'Pupils'
          : pup;
      const pupilNode =
        bundle.nodes[`${pfx}/Face/Eyes/${side}/${st}/${chosenPup}`] ||
        bundle.nodes[`${pfx}/Face/Eyes/${side}/${st}/Pupils`];
      pushNode(base);
      pushNode(sclera);
      pushNode(pupilNode);
      pushNode(eyelids);
      if (!base && !sclera && !eyelids) {
        pushNode(bundle.nodes[activeNodeKey]);
      }
    }
  } else if (slotId === 'faceGroup') {
    if (isProfile) {
      pushNode(
        bundle.nodes[`Prof/Face/Mouth/${s.rest}`] ||
          bundle.nodes['Prof/Face/Mouth']
      );
    } else {
      const matchedChart =
        findMatchingVariantToken(bundle.capabilities.mouthCharts, s.mouthMode) || s.mouthMode;
      const chartNodePath =
        s.mouthMode !== 'rest'
          ? resolveMouthChartNodePath(bundle, pfx, s.mouthMode, s.letter) ||
            (matchedChart !== s.mouthMode
              ? resolveMouthChartNodePath(bundle, pfx, matchedChart, s.letter)
              : null)
          : null;
      const node =
        s.mouthMode === 'rest'
          ? bundle.nodes[`${pfx}/Face/Resting-Mouth/${s.rest}`]
          : (chartNodePath ? bundle.nodes[chartNodePath] : undefined) ||
            bundle.nodes[`${pfx}/Face/Resting-Mouth/${s.rest}`];
      pushNode(node || bundle.nodes[activeNodeKey]);
    }
  } else if (slotId === 'neckShadow') {
    pushNode(bundle.nodes[`${pfx}/Neck/Base/Shadow`] || bundle.nodes['Shared/Neck/Base/Shadow']);
  } else if (slotId === 'shirtBack') {
    pushNode(bundle.nodes[`${pfx}/Neck/Shirt-Back`] || bundle.nodes['Shared/Neck/Shirt-Back']);
  } else if (slotId === 'cloak') {
    pushNode(bundle.nodes['Secondary/Cloak']);
  } else if (slotId === 'sideHairRight') {
    pushNode(bundle.nodes['Secondary/Side-Hair-Right']);
  } else if (slotId === 'sideHairLeft') {
    pushNode(bundle.nodes['Secondary/Side-Hair-Left']);
  } else if (slotId === 'blush') {
    pushNode(bundle.nodes['Reactions/Blush']);
  } else if (slotId === 'foreheadShadow') {
    pushNode(bundle.nodes['Reactions/Forehead-Shadow']);
  } else if (slotId === 'sweatDrop') {
    pushNode(bundle.nodes['Reactions/Sweat-Drop']);
  } else if (slotId === 'angerVein') {
    pushNode(bundle.nodes['Reactions/Anger-Vein']);
  } else if (slotId === 'mole') {
    pushNode(bundle.nodes[`${pfx}/Mole`]);
  } else if (slotId === 'faceHair') {
    pushNode(bundle.nodes[`${pfx}/Face/Resting-Mouth/Face-Hair`]);
  } else {
    pushNode(bundle.nodes[activeNodeKey]);
  }

  const valid = assets.filter((a) => a && a.w > 0 && a.h > 0);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = canvas.clientWidth || 160;
  const cssH = canvas.clientHeight || 88;
  const pw = Math.max(2, Math.round(cssW * dpr));
  const ph = Math.max(2, Math.round(cssH * dpr));
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, pw, ph);

  if (valid.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const a of valid) {
    minX = Math.min(minX, a.x);
    minY = Math.min(minY, a.y);
    maxX = Math.max(maxX, a.x + a.w);
    maxY = Math.max(maxY, a.y + a.h);
  }
  const bw = Math.max(1, maxX - minX);
  const bh = Math.max(1, maxY - minY);
  const pad = Math.max(4, Math.min(bw, bh) * 0.08);
  const totalW = bw + pad * 2;
  const totalH = bh + pad * 2;
  const scale = Math.min(pw / totalW, ph / totalH);
  const ox = (pw - bw * scale) * 0.5 - minX * scale;
  const oy = (ph - bh * scale) * 0.5 - minY * scale;

  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, ox, oy);
  for (const a of valid) {
    ctx.drawImage(a.image, a.x, a.y);
  }
  ctx.restore();

  return { w: Math.round(bw), h: Math.round(bh), layerCount: valid.length };
}

export function paintRigExportFrame(
  canvas: HTMLCanvasElement,
  bundle: RigAssetBundle,
  s: ExpressionState,
  profile: RigPoseProfile,
  outWidth: number,
  outHeight: number,
  framing: CameraViewId
): void {
  if (canvas.width !== outWidth || canvas.height !== outHeight) {
    canvas.width = outWidth;
    canvas.height = outHeight;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, outWidth, outHeight);

  const shake = scaleCameraShakeToView(bundle, framing, s.camShakeX || 0, s.camShakeY || 0);
  const vt = getViewportTransform(
    outWidth,
    outHeight,
    framing,
    1,
    shake.x,
    shake.y,
    bundle
  );
  const flipCenter = resolvePivotsForView(bundle.rigDefinition, s.ang).neckPivot.x;

  ctx.save();
  ctx.setTransform(vt.scale, 0, 0, vt.scale, vt.offsetX, vt.offsetY);
  if (s.impactInvert) {
    ctx.filter = 'invert(1) contrast(1.85) grayscale(1)';
  }
  if (s.flipX) {
    ctx.translate(flipCenter, 0);
    ctx.scale(-1, 1);
    ctx.translate(-flipCenter, 0);
  }
  drawRigScene(ctx, bundle, s, profile, {});
  ctx.restore();
}

export interface SceneCompositionOptions {
  framing: CameraViewId;
  /** Character zoom multiplier inside output canvas (1 = default fit). */
  charScale?: number;
  /** Character horizontal offset as fraction of output width (-1..1). */
  charOffsetX?: number;
  /** Character vertical offset as fraction of output height (-1..1). */
  charOffsetY?: number;
  /** Background layer configuration. */
  backgroundMode?: 'transparent' | 'color' | 'image' | 'bg360';
  backgroundColor?: string;
  backgroundImage?: HTMLImageElement | null;
  backgroundCubemapFaces?: Partial<Record<CubemapFaceId, HTMLImageElement | null>>;
  background360Format?: 'equirectangular' | 'cubemap';
  backgroundFit?: 'cover' | 'contain';
  backgroundOpacity?: number;
  /** Blur in px normalized to a 1080px reference short edge so preview matches export. */
  backgroundBlurPx?: number;
  backgroundScale?: number;
  backgroundOffsetX?: number;
  backgroundOffsetY?: number;
  /** Subtle counter-parallax strength relative to camera/stage motion (0..1). */
  backgroundParallax?: number;
  /** Used when exporting formats without alpha (MP4 H.264) while backgroundMode is transparent. */
  opaqueFallbackColor?: string;
  /** Preview-only Action Safe (90%), Title Safe (80%), and Reels/TikTok vertical UI guide overlay. */
  showSafeGuides?: boolean;
  /** Preview-only 360° floor grid, horizon, and clickable waypoint overlay (never drawn in exports). */
  bg360EditOverlay?: {
    showFloorGrid: boolean;
    floorHeightM: number;
    waypoints: Array<{ id: string; label: string; x: number; z: number }>;
    activeWaypointId?: string;
    fromWaypointId?: string;
    hoverHit?: { x: number; z: number } | null;
  };
}

export interface BackgroundParallaxTransform {
  offsetXNorm: number;
  offsetYNorm: number;
  scaleMult: number;
  rollDeg: number;
}

export function computeBackgroundParallaxTransform(
  s: Pick<ExpressionState, 'camShakeX' | 'camShakeY' | 'camZoom' | 'camRollDeg' | 'stageOffsetX' | 'stageOffsetY' | 'bgParallax'>,
  fallbackParallax = 0
): BackgroundParallaxTransform {
  const raw = typeof s.bgParallax === 'number' && Number.isFinite(s.bgParallax) ? s.bgParallax : fallbackParallax;
  const strength = Math.max(0, Math.min(1, raw));
  if (strength <= 0.005) {
    return { offsetXNorm: 0, offsetYNorm: 0, scaleMult: 1, rollDeg: 0 };
  }
  // Subtle opposite shift against camera shake/handheld and character stage movement
  const shakeXNorm = Math.max(-0.18, Math.min(0.18, -(s.camShakeX ?? 0) * 0.0022));
  const shakeYNorm = Math.max(-0.18, Math.min(0.18, -(s.camShakeY ?? 0) * 0.0022));
  const stageCounterX = Math.max(-0.22, Math.min(0.22, -(s.stageOffsetX ?? 0) * 0.2));
  const stageCounterY = Math.max(-0.18, Math.min(0.18, -(s.stageOffsetY ?? 0) * 0.16));
  const offsetXNorm = (shakeXNorm + stageCounterX) * strength;
  const offsetYNorm = (shakeYNorm + stageCounterY) * strength;
  const zoomFollow = 1 + ((s.camZoom ?? 1) - 1) * 0.38 * strength;
  const overscan = 1 + 0.12 * strength + Math.max(Math.abs(offsetXNorm), Math.abs(offsetYNorm)) * 0.9;
  const rollDeg = Math.max(-2, Math.min(2, -(s.camRollDeg ?? 0) * 0.28 * strength));
  return {
    offsetXNorm,
    offsetYNorm,
    scaleMult: Math.max(1, zoomFollow * overscan),
    rollDeg,
  };
}

export function computeBackgroundCompositionTransform(
  s: Pick<ExpressionState, 'camShakeX' | 'camShakeY' | 'camZoom' | 'camRollDeg' | 'stageOffsetX' | 'stageOffsetY' | 'bgParallax'>,
  fallbackParallax = 0
): BackgroundParallaxTransform {
  const parallax = computeBackgroundParallaxTransform(s, fallbackParallax);
  const camShakeXNorm = Math.max(-0.22, Math.min(0.22, (s.camShakeX ?? 0) * 0.0022));
  const camShakeYNorm = Math.max(-0.22, Math.min(0.22, (s.camShakeY ?? 0) * 0.0022));
  const camZoom = Math.max(0.75, Math.min(1.6, s.camZoom ?? 1));
  const camRollDeg = Math.max(-5, Math.min(5, s.camRollDeg ?? 0));

  const offsetXNorm = camShakeXNorm + parallax.offsetXNorm;
  const offsetYNorm = camShakeYNorm + parallax.offsetYNorm;
  const rollDeg = camRollDeg + parallax.rollDeg;

  const hasCamShakeOrRoll =
    Math.abs(camShakeXNorm) > 0.0005 ||
    Math.abs(camShakeYNorm) > 0.0005 ||
    Math.abs(camRollDeg) > 0.01;
  const camOverscan = hasCamShakeOrRoll
    ? 1 + Math.max(Math.abs(offsetXNorm), Math.abs(offsetYNorm)) * 1.15 + Math.abs(rollDeg) * 0.025
    : 1;

  return {
    offsetXNorm,
    offsetYNorm,
    scaleMult: Math.max(parallax.scaleMult, camZoom * camOverscan, parallax.scaleMult * camOverscan),
    rollDeg,
  };
}

function drawCompositionBackground(
  ctx: CanvasRenderingContext2D,
  outWidth: number,
  outHeight: number,
  opts: SceneCompositionOptions,
  bgTransform: BackgroundParallaxTransform,
  bg360State?: ExpressionState['bg360']
): void {
  const mode = opts.backgroundMode ?? 'transparent';
  const fallback = opts.opaqueFallbackColor;

  if (mode === 'transparent') {
    if (fallback) {
      ctx.fillStyle = fallback;
      ctx.fillRect(0, 0, outWidth, outHeight);
    }
    return;
  }

  // Base fill (used for color mode, or behind contain/transparent/unloaded 360 backgrounds)
  ctx.fillStyle = opts.backgroundColor || fallback || '#0F172A';
  ctx.fillRect(0, 0, outWidth, outHeight);

  if (mode === 'bg360' && bg360State?.active) {
    const renderer360 = getSharedPanoramaRenderer360();
    const panoCanvas =
      opts.background360Format === 'cubemap'
        ? renderer360.renderCubemap({
            faces: opts.backgroundCubemapFaces || {},
            outWidth,
            outHeight,
            yawDeg: bg360State.camYawDeg,
            pitchDeg: bg360State.camPitchDeg,
            rollDeg: bg360State.camRollDeg,
            fovDeg: bg360State.fovDeg,
          })
        : opts.backgroundImage && opts.backgroundImage.complete && opts.backgroundImage.naturalWidth > 0
          ? renderer360.renderEquirectangular({
              image: opts.backgroundImage,
              outWidth,
              outHeight,
              yawDeg: bg360State.camYawDeg,
              pitchDeg: bg360State.camPitchDeg,
              rollDeg: bg360State.camRollDeg,
              fovDeg: bg360State.fovDeg,
            })
          : null;

    if (panoCanvas) {
      ctx.save();
      ctx.globalAlpha = Math.max(0.05, Math.min(1, opts.backgroundOpacity ?? 1));
      const blurRef = opts.backgroundBlurPx ?? 0;
      if (blurRef > 0.1) {
        const scaledBlur = (blurRef * Math.min(outWidth, outHeight)) / 1080;
        ctx.filter = `blur(${scaledBlur.toFixed(2)}px)`;
      }
      ctx.drawImage(panoCanvas, 0, 0, outWidth, outHeight);
      ctx.restore();
    }
    return;
  }

  if (mode === 'image' && opts.backgroundImage && opts.backgroundImage.complete && opts.backgroundImage.naturalWidth > 0) {
    const img = opts.backgroundImage;
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const fit = opts.backgroundFit ?? 'cover';
    const baseScale =
      fit === 'contain'
        ? Math.min(outWidth / iw, outHeight / ih)
        : Math.max(outWidth / iw, outHeight / ih);
    const scale = baseScale * (opts.backgroundScale ?? 1) * bgTransform.scaleMult;
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (outWidth - dw) / 2 + ((opts.backgroundOffsetX ?? 0) + bgTransform.offsetXNorm) * outWidth * 0.5;
    const dy = (outHeight - dh) / 2 + ((opts.backgroundOffsetY ?? 0) + bgTransform.offsetYNorm) * outHeight * 0.5;

    ctx.save();
    if (Math.abs(bgTransform.rollDeg) > 0.01) {
      ctx.translate(outWidth * 0.5, outHeight * 0.5);
      ctx.rotate((bgTransform.rollDeg * Math.PI) / 180);
      ctx.translate(-outWidth * 0.5, -outHeight * 0.5);
    }
    ctx.globalAlpha = Math.max(0.05, Math.min(1, opts.backgroundOpacity ?? 1));
    const blurRef = opts.backgroundBlurPx ?? 0;
    if (blurRef > 0.1) {
      const scaledBlur = (blurRef * Math.min(outWidth, outHeight)) / 1080;
      ctx.filter = `blur(${scaledBlur.toFixed(2)}px)`;
    }
    // Slight bleed when blurred so edges don't feather inward
    const pad = blurRef > 0.1 ? (blurRef * Math.min(outWidth, outHeight)) / 540 : 0;
    ctx.drawImage(img, dx - pad, dy - pad, dw + pad * 2, dh + pad * 2);
    ctx.restore();
  }
}

function getRigGroundPivot(bundle: RigAssetBundle, ang?: HeadAngle): {
  centerX: number;
  feetY: number;
  charHeightPx: number;
} {
  const centerX = resolvePivotsForView(bundle.rigDefinition, ang).neckPivot.x;
  const allNodes = Object.values(bundle.nodes);
  if (allNodes.length === 0) {
    const vFull = RIG_CONSTANTS.views.full;
    return { centerX, feetY: vFull.y + vFull.h * 0.94, charHeightPx: vFull.h * 0.88 };
  }
  const minY = Math.min(...allNodes.map((n) => n.y));
  const maxY = Math.max(...allNodes.map((n) => n.y + n.h));
  const legNodes = allNodes.filter((n) => /legs/i.test(n.path));
  const feetY =
    legNodes.length > 0 ? Math.max(...legNodes.map((n) => n.y + n.h)) : maxY;
  const charHeightPx = Math.max(80, feetY - minY);
  return { centerX, feetY, charHeightPx };
}

function draw360FloorGuideOverlay(
  ctx: CanvasRenderingContext2D,
  outWidth: number,
  outHeight: number,
  bg360: NonNullable<ExpressionState['bg360']>,
  overlay: NonNullable<SceneCompositionOptions['bg360EditOverlay']>,
  charScale: number
): void {
  const proj = (x: number, z: number) =>
    projectFloorPointToScreen({
      x,
      z,
      floorHeightM: overlay.floorHeightM,
      camYawDeg: bg360.camYawDeg,
      camPitchDeg: bg360.camPitchDeg,
      camRollDeg: bg360.camRollDeg,
      fovDeg: bg360.fovDeg,
      outWidth,
      outHeight,
      charScale,
    });

  const lw = Math.max(1, Math.round(Math.min(outWidth, outHeight) / 560));
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  if (overlay.showFloorGrid) {
    // Subtle perspective rings at 2m, 4m, 7m, 12m
    ctx.lineWidth = lw;
    for (const r of [2, 4, 7, 12]) {
      ctx.strokeStyle = r === 4 ? 'rgba(126, 182, 255, 0.34)' : 'rgba(255, 255, 255, 0.16)';
      ctx.setLineDash([lw * 3, lw * 4]);
      ctx.beginPath();
      let started = false;
      for (let deg = 0; deg <= 360; deg += 10) {
        const rad = (deg * Math.PI) / 180;
        const p = proj(Math.sin(rad) * r, -Math.cos(rad) * r);
        if (p.depthM > 0.35) {
          if (!started) {
            ctx.moveTo(p.screenX, p.screenY);
            started = true;
          } else {
            ctx.lineTo(p.screenX, p.screenY);
          }
        } else {
          started = false;
        }
      }
      ctx.stroke();
    }

    // Subtle radial spokes
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.setLineDash([lw * 2, lw * 4]);
    for (let deg = 0; deg < 360; deg += 45) {
      const rad = (deg * Math.PI) / 180;
      const p1 = proj(Math.sin(rad) * 1.2, -Math.cos(rad) * 1.2);
      const p2 = proj(Math.sin(rad) * 12, -Math.cos(rad) * 12);
      if (p1.depthM > 0.3 && p2.depthM > 0.3) {
        ctx.beginPath();
        ctx.moveTo(p1.screenX, p1.screenY);
        ctx.lineTo(p2.screenX, p2.screenY);
        ctx.stroke();
      }
    }

    // Subtle horizon cue line (points at 28m distance)
    ctx.strokeStyle = 'rgba(126, 182, 255, 0.45)';
    ctx.setLineDash([lw * 6, lw * 4]);
    ctx.beginPath();
    let hStarted = false;
    for (let deg = bg360.camYawDeg - 85; deg <= bg360.camYawDeg + 85; deg += 5) {
      const rad = (deg * Math.PI) / 180;
      const hp = proj(Math.sin(rad) * 28, -Math.cos(rad) * 28);
      if (hp.depthM > 1) {
        if (!hStarted) {
          ctx.moveTo(hp.screenX, hp.screenY);
          hStarted = true;
        } else {
          ctx.lineTo(hp.screenX, hp.screenY);
        }
      }
    }
    ctx.stroke();
  }

  // Draw active route arrow between fromWaypoint and activeWaypoint
  if (overlay.fromWaypointId && overlay.activeWaypointId && overlay.fromWaypointId !== overlay.activeWaypointId) {
    const wpFrom = overlay.waypoints.find((w) => w.id === overlay.fromWaypointId);
    const wpTo = overlay.waypoints.find((w) => w.id === overlay.activeWaypointId);
    if (wpFrom && wpTo) {
      const pA = proj(wpFrom.x, wpFrom.z);
      const pB = proj(wpTo.x, wpTo.z);
      if (pA.depthM > 0.3 && pB.depthM > 0.3) {
        ctx.setLineDash([lw * 5, lw * 4]);
        ctx.strokeStyle = 'rgba(126, 182, 255, 0.85)';
        ctx.lineWidth = lw * 1.8;
        ctx.beginPath();
        ctx.moveTo(pA.screenX, pA.screenY);
        ctx.lineTo(pB.screenX, pB.screenY);
        ctx.stroke();
      }
    }
  }

  // Draw all walkable floor waypoints
  const fontPx = Math.max(10, Math.round(lw * 9.5));
  ctx.font = `600 ${fontPx}px "DM Sans", system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.setLineDash([]);

  for (const wp of overlay.waypoints) {
    const p = proj(wp.x, wp.z);
    if (p.depthM <= 0.35) continue;
    if (p.screenX < -60 || p.screenX > outWidth + 60 || p.screenY < -60 || p.screenY > outHeight + 60) {
      continue;
    }
    const isTarget = wp.id === overlay.activeWaypointId;
    const isStart = wp.id === overlay.fromWaypointId;
    const rx = Math.max(7, Math.min(26, p.charPixelHeight * 0.095));
    const ry = Math.max(3.5, rx * 0.42 * p.shadowTiltFactor);

    ctx.beginPath();
    ctx.ellipse(p.screenX, p.screenY, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = isTarget
      ? 'rgba(29, 99, 184, 0.48)'
      : isStart
        ? 'rgba(16, 185, 129, 0.4)'
        : 'rgba(15, 23, 42, 0.55)';
    ctx.fill();
    ctx.lineWidth = lw * 1.6;
    ctx.strokeStyle = isTarget
      ? '#7EB6FF'
      : isStart
        ? '#34D399'
        : 'rgba(255, 255, 255, 0.78)';
    ctx.stroke();

    // Label pill right beneath disc
    const textW = ctx.measureText(wp.label).width;
    const pillW = textW + fontPx * 0.9;
    const pillH = fontPx * 1.45;
    const px = p.screenX - pillW / 2;
    const py = p.screenY + ry + lw * 3;
    buildRoundedRectPath(ctx, px, py, pillW, pillH, pillH * 0.35);
    ctx.fillStyle = isTarget ? 'rgba(29, 99, 184, 0.92)' : 'rgba(15, 23, 42, 0.84)';
    ctx.fill();
    ctx.strokeStyle = isTarget ? '#D6E4FF' : 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = Math.max(1, lw * 0.8);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.fillText(wp.label, p.screenX, py + pillH * 0.52);
  }

  // Hover ghost preview marker when placing a point on the floor
  if (overlay.hoverHit) {
    const hp = proj(overlay.hoverHit.x, overlay.hoverHit.z);
    if (hp.depthM > 0.3) {
      const rx = Math.max(8, Math.min(28, hp.charPixelHeight * 0.1));
      const ry = Math.max(4, rx * 0.44 * hp.shadowTiltFactor);
      ctx.beginPath();
      ctx.ellipse(hp.screenX, hp.screenY, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(126, 182, 255, 0.26)';
      ctx.fill();
      ctx.lineWidth = lw * 1.5;
      ctx.strokeStyle = '#7EB6FF';
      ctx.stroke();

      // Ghost character height indicator vertical stem
      ctx.setLineDash([lw * 3, lw * 3]);
      ctx.beginPath();
      ctx.moveTo(hp.screenX, hp.screenY);
      ctx.lineTo(hp.screenX, hp.screenY - hp.charPixelHeight);
      ctx.strokeStyle = 'rgba(126, 182, 255, 0.55)';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(hp.screenX, hp.screenY - hp.charPixelHeight, lw * 3, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(126, 182, 255, 0.85)';
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawSafeGuidesOverlay(
  ctx: CanvasRenderingContext2D,
  outWidth: number,
  outHeight: number
): void {
  const lw = Math.max(1, Math.round(Math.min(outWidth, outHeight) / 520));
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  // Subtle center crosshair
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = lw;
  ctx.setLineDash([lw * 4, lw * 4]);
  ctx.beginPath();
  ctx.moveTo(outWidth / 2, outHeight * 0.04);
  ctx.lineTo(outWidth / 2, outHeight * 0.96);
  ctx.moveTo(outWidth * 0.04, outHeight / 2);
  ctx.lineTo(outWidth * 0.96, outHeight / 2);
  ctx.stroke();

  // Action Safe (90%)
  ctx.setLineDash([lw * 6, lw * 4]);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.strokeRect(outWidth * 0.05, outHeight * 0.05, outWidth * 0.9, outHeight * 0.9);

  // Title Safe (80%)
  ctx.setLineDash([lw * 3, lw * 3]);
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
  ctx.strokeRect(outWidth * 0.1, outHeight * 0.1, outWidth * 0.8, outHeight * 0.8);

  // Vertical 9:16 Reels / TikTok / Shorts UI exclusion overlay
  if (outHeight / Math.max(1, outWidth) > 1.35) {
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    // Right action buttons rail
    ctx.fillRect(outWidth * 0.83, outHeight * 0.42, outWidth * 0.17, outHeight * 0.42);
    // Bottom caption/controls zone
    ctx.fillRect(0, outHeight * 0.8, outWidth, outHeight * 0.2);

    ctx.strokeStyle = 'rgba(248, 113, 113, 0.45)';
    ctx.setLineDash([lw * 4, lw * 3]);
    ctx.strokeRect(0, outHeight * 0.8, outWidth, outHeight * 0.2);
  }

  ctx.restore();
}

function buildRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function paintRigCompositionFrame(
  canvas: HTMLCanvasElement,
  bundle: RigAssetBundle,
  s: ExpressionState,
  profile: RigPoseProfile,
  outWidth: number,
  outHeight: number,
  opts: SceneCompositionOptions
): void {
  const safeW = Math.max(2, Math.round(outWidth));
  const safeH = Math.max(2, Math.round(outHeight));
  if (canvas.width !== safeW || canvas.height !== safeH) {
    canvas.width = safeW;
    canvas.height = safeH;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, safeW, safeH);

  // 1. Background layer (transparent / solid / image / 360° WebGL) moves synchronously with camera
  const bgTransform = computeBackgroundCompositionTransform(s, opts.backgroundParallax ?? 0);
  drawCompositionBackground(ctx, safeW, safeH, opts, bgTransform, s.bg360);

  const dynZoom = Math.max(0.75, Math.min(1.6, s.camZoom ?? 1));
  const rollDeg = Math.max(-5, Math.min(5, s.camRollDeg ?? 0));
  const hasHandheldMotion =
    Math.abs(rollDeg) > 0.01 || Math.abs(s.camShakeX || 0) > 0.25 || Math.abs(s.camShakeY || 0) > 0.25;
  // Tiny safety overscan when camera tilts/oscillates so borders never flash empty
  const safetyScale = hasHandheldMotion ? 1.03 : 1;
  const flipCenter = resolvePivotsForView(bundle.rigDefinition, s.ang).neckPivot.x;

  // 2. Character rig layer — PiP corner frame, 360° virtual ground projection, or standard 2D frame
  const pipMode = s.pipMode && s.pipMode !== 'none' ? s.pipMode : 'none';
  if (pipMode !== 'none') {
    const isCircle = s.pipShape === 'circle';
    const shortEdge = Math.min(safeW, safeH);
    const margin = Math.round(shortEdge * 0.045);
    const boxW = isCircle ? Math.round(shortEdge * 0.36) : Math.round(shortEdge * 0.42);
    const boxH = isCircle ? boxW : Math.round(shortEdge * 0.42);
    const boxX = pipMode === 'corner_br' || pipMode === 'corner_tr' ? safeW - boxW - margin : margin;
    const boxY = pipMode === 'corner_bl' || pipMode === 'corner_br' ? safeH - boxH - margin : margin;
    const borderRad = isCircle ? boxW * 0.5 : Math.round(shortEdge * 0.028);

    // Subtle elevation shadow behind PiP frame
    ctx.save();
    ctx.shadowColor = 'rgba(2, 6, 23, 0.52)';
    ctx.shadowBlur = Math.max(8, Math.round(shortEdge * 0.028));
    ctx.shadowOffsetY = Math.max(3, Math.round(shortEdge * 0.009));
    buildRoundedRectPath(ctx, boxX, boxY, boxW, boxH, borderRad);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fill();
    ctx.restore();

    // Clipped inner character frame
    ctx.save();
    buildRoundedRectPath(ctx, boxX, boxY, boxW, boxH, borderRad);
    ctx.clip();

    const pipBgGrad = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
    pipBgGrad.addColorStop(0, 'rgba(30, 41, 59, 0.92)');
    pipBgGrad.addColorStop(1, 'rgba(15, 23, 42, 0.96)');
    ctx.fillStyle = pipBgGrad;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    const pipScale = Math.max(0.25, (opts.charScale ?? 1) * dynZoom * safetyScale);
    const shake = scaleCameraShakeToView(bundle, opts.framing, s.camShakeX || 0, s.camShakeY || 0);
    const vt = getViewportTransform(
      boxW,
      boxH,
      opts.framing,
      pipScale,
      shake.x * 0.45,
      shake.y * 0.45,
      bundle,
      true
    );
    const pipShiftY = Math.max(-0.25, Math.min(0.25, s.stageOffsetY ?? 0)) * boxH * 0.35;

    ctx.translate(boxX, boxY);
    if (Math.abs(rollDeg) > 0.005) {
      ctx.translate(boxW * 0.5, boxH * 0.5);
      ctx.rotate((rollDeg * 0.65 * Math.PI) / 180);
      ctx.translate(-boxW * 0.5, -boxH * 0.5);
    }
    ctx.transform(vt.scale, 0, 0, vt.scale, vt.offsetX, vt.offsetY + pipShiftY);
    if (s.impactInvert) {
      ctx.filter = 'invert(1) contrast(1.85) grayscale(1)';
    }
    if (s.flipX) {
      ctx.translate(flipCenter, 0);
      ctx.scale(-1, 1);
      ctx.translate(-flipCenter, 0);
    }
    drawRigScene(ctx, bundle, s, profile, {});
    ctx.restore();

    // Crisp rim border around PiP frame
    ctx.save();
    buildRoundedRectPath(ctx, boxX, boxY, boxW, boxH, borderRad);
    ctx.lineWidth = Math.max(2, Math.round(shortEdge * 0.0045));
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.6)';
    ctx.stroke();
    ctx.restore();
  } else if (opts.backgroundMode === 'bg360' && s.bg360?.active) {
    // 360° Virtual Ground Plane composition
    if (opts.bg360EditOverlay) {
      draw360FloorGuideOverlay(
        ctx,
        safeW,
        safeH,
        s.bg360,
        opts.bg360EditOverlay,
        opts.charScale ?? 1
      );
    }

    const proj = projectFloorPointToScreen({
      x: s.bg360.charX,
      z: s.bg360.charZ,
      floorHeightM: s.bg360.floorHeightM,
      camYawDeg: s.bg360.camYawDeg,
      camPitchDeg: s.bg360.camPitchDeg,
      camRollDeg: s.bg360.camRollDeg,
      fovDeg: s.bg360.fovDeg,
      outWidth: safeW,
      outHeight: safeH,
      charScale: opts.charScale ?? 1,
    });

    if (proj.visible && proj.charPixelHeight > 4) {
      const groundPivot = getRigGroundPivot(bundle, s.ang);
      const rigScale = proj.charPixelHeight / groundPivot.charHeightPx;
      const jumpLiftPx = (s.bg360.jumpOffsetM ?? 0) * (proj.charPixelHeight / 1.65);

      // Soft elliptical contact shadow on the 360° floor right under feet
      const shadowAirShrink = Math.max(0.45, 1 - (s.bg360.jumpOffsetM ?? 0) * 1.1);
      const shadowRx = Math.max(8, proj.charPixelHeight * 0.145 * shadowAirShrink);
      const shadowRy = Math.max(3, proj.charPixelHeight * 0.038 * proj.shadowTiltFactor * shadowAirShrink);
      ctx.save();
      ctx.translate(proj.screenX, proj.screenY);
      if (Math.abs(s.bg360.camRollDeg) > 0.01) {
        ctx.rotate((s.bg360.camRollDeg * Math.PI) / 180);
      }
      const grad = ctx.createRadialGradient(0, 0, shadowRx * 0.12, 0, 0, shadowRx);
      grad.addColorStop(0, `rgba(6, 10, 18, ${(0.42 * shadowAirShrink).toFixed(2)})`);
      grad.addColorStop(0.55, `rgba(6, 10, 18, ${(0.2 * shadowAirShrink).toFixed(2)})`);
      grad.addColorStop(1, 'rgba(6, 10, 18, 0)');
      ctx.save();
      ctx.scale(1, shadowRy / Math.max(1, shadowRx));
      ctx.beginPath();
      ctx.arc(0, 0, shadowRx, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();

      // Anchor rig ground pivot strictly to projected floor coordinates (screenX, screenY)
      ctx.translate(0, -jumpLiftPx);
      ctx.scale(rigScale, rigScale);
      ctx.translate(-groundPivot.centerX, -groundPivot.feetY);

      if (s.impactInvert) {
        ctx.filter = 'invert(1) contrast(1.85) grayscale(1)';
      }
      if (s.flipX) {
        ctx.translate(flipCenter, 0);
        ctx.scale(-1, 1);
        ctx.translate(-flipCenter, 0);
      }
      drawRigScene(ctx, bundle, s, profile, {});
      ctx.restore();
    }
  } else {
    const rawStageScale = Math.max(0, Math.min(1.8, s.stageScale ?? 1));
    const isOffscreenRest =
      rawStageScale <= 0.015 ||
      Math.abs(s.stageOffsetX ?? 0) >= 2.45 ||
      Math.abs(s.stageOffsetY ?? 0) >= 2.45;
    if (!isOffscreenRest) {
      const baseScale = Math.max(0.01, (opts.charScale ?? 1) * rawStageScale);
      const zoom = baseScale * dynZoom * safetyScale;
      const shake = scaleCameraShakeToView(bundle, opts.framing, s.camShakeX || 0, s.camShakeY || 0);
      const vt = getViewportTransform(
        safeW,
        safeH,
        opts.framing,
        zoom,
        shake.x,
        shake.y,
        bundle,
        true
      );
      const shiftX = ((opts.charOffsetX ?? 0) + (s.stageOffsetX ?? 0)) * safeW * 0.5;
      const shiftY = ((opts.charOffsetY ?? 0) + (s.stageOffsetY ?? 0)) * safeH * 0.5;

      ctx.save();
      if (Math.abs(rollDeg) > 0.005) {
        ctx.translate(safeW * 0.5, safeH * 0.5);
        ctx.rotate((rollDeg * Math.PI) / 180);
        ctx.translate(-safeW * 0.5, -safeH * 0.5);
      }
      ctx.transform(vt.scale, 0, 0, vt.scale, vt.offsetX + shiftX, vt.offsetY + shiftY);
      if (s.impactInvert) {
        ctx.filter = 'invert(1) contrast(1.85) grayscale(1)';
      }
      if (s.flipX) {
        ctx.translate(flipCenter, 0);
        ctx.scale(-1, 1);
        ctx.translate(-flipCenter, 0);
      }
      drawRigScene(ctx, bundle, s, profile, {});
      ctx.restore();
    }
  }

  // 3. Impact flash overlay
  if (s.impactFlash && s.impactFlash > 0.02) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = `rgba(248, 250, 252, ${Math.min(0.45, s.impactFlash)})`;
    ctx.fillRect(0, 0, safeW, safeH);
    ctx.restore();
  }

  // 4. Preview-only safe margins overlay
  if (opts.showSafeGuides) {
    drawSafeGuidesOverlay(ctx, safeW, safeH);
  }
}

export function findSlotAtCssPoint(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
  renderResult: RenderResult,
  view: CameraViewId,
  zoomMultiplier = 1,
  panX = 0,
  panY = 0,
  bundle?: RigAssetBundle,
  lockedSlots?: ReadonlySet<string>
): RigSlotId | null {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const px = (clientX - rect.left) * dpr;
  const py = (clientY - rect.top) * dpr;

  const vt = getViewportTransform(
    canvas.width,
    canvas.height,
    view,
    zoomMultiplier,
    panX,
    panY,
    bundle
  );
  const rigX = (px - vt.offsetX) / vt.scale;
  const rigY = (py - vt.offsetY) / vt.scale;

  for (const slot of renderResult.hitOrder) {
    if (lockedSlots && lockedSlots.has(slot)) continue;
    const info = renderResult.slotBoxes[slot];
    if (!info) continue;
    const b = info.transformedBounds;
    if (rigX >= b.x && rigX <= b.x + b.w && rigY >= b.y && rigY <= b.y + b.h) {
      return slot;
    }
  }
  return null;
}

export function mapCssPointToForearmElbowNorm(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
  renderResult: RenderResult,
  slotId: 'armRight' | 'armLeft',
  view: CameraViewId,
  zoomMultiplier = 1,
  panX = 0,
  panY = 0,
  bundle?: RigAssetBundle,
  flipX = false,
  ang?: HeadAngle
): { x: number; y: number } | null {
  const info = renderResult.slotBoxes[slotId];
  if (!info?.forearmBounds || !info.forearmPreRotateMat) return null;

  const invMat = invertMat2D(info.forearmPreRotateMat);
  if (!invMat) return null;

  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const px = (clientX - rect.left) * dpr;
  const py = (clientY - rect.top) * dpr;

  const vt = getViewportTransform(
    canvas.width,
    canvas.height,
    view,
    zoomMultiplier,
    panX,
    panY,
    bundle
  );
  let rigX = (px - vt.offsetX) / vt.scale;
  const rigY = (py - vt.offsetY) / vt.scale;
  if (flipX) {
    const flipCenter = resolvePivotsForView(bundle?.rigDefinition, ang).neckPivot.x;
    rigX = 2 * flipCenter - rigX;
  }

  const localPt = applyMat2DToPoint(invMat, { x: rigX, y: rigY });
  const fb = info.forearmBounds;
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  return {
    x: Math.round(clamp01((localPt.x - fb.x) / Math.max(1, fb.w)) * 1000) / 1000,
    y: Math.round(clamp01((localPt.y - fb.y) / Math.max(1, fb.h)) * 1000) / 1000,
  };
}

export function cssDeltaToRigDelta(
  canvas: HTMLCanvasElement,
  dxCss: number,
  dyCss: number,
  view: CameraViewId,
  zoomMultiplier = 1,
  bundle?: RigAssetBundle
): { dx: number; dy: number } {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const vt = getViewportTransform(
    canvas.width,
    canvas.height,
    view,
    zoomMultiplier,
    0,
    0,
    bundle
  );
  const factor = dpr / Math.max(0.01, vt.scale);
  return {
    dx: dxCss * factor,
    dy: dyCss * factor,
  };
}

export { IDENTITY_TRANSFORM };

