import {
  applyPivotTransform,
  computeTransformedBounds,
  evaluateBodySlot,
  evaluateHeadSlot,
  getPivotPointPx,
  IDENTITY_TRANSFORM,
  type EvaluatedTransform,
} from './interpolation';
import { getHeadAxisKeys, RIG_CONSTANTS } from './defaultProfiles';
import type {
  BodySlotId,
  CameraViewId,
  ExpressionState,
  HeadAngle,
  HeadSlotId,
  LayerBounds,
  Pivot9,
  ReactionFlag,
  RigAssetBundle,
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
}

export interface RenderResult {
  slotBoxes: Partial<Record<RigSlotId, RenderedSlotInfo>>;
  hitOrder: RigSlotId[];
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

const BASE_HEAD_RANK_Q3: Record<DrawableHeadLayerSlot, number> = {
  backHair: 100,
  farEar: 200,
  neck: 300,
  headBase: 400,
  frontHair: 500,
  middleLock: 520,
  nearEar: 560,
  faceBlock: 700,
};

const BASE_HEAD_RANK_OTHER: Record<DrawableHeadLayerSlot, number> = {
  backHair: 100,
  neck: 300,
  headBase: 400,
  farEar: 450,
  nearEar: 460,
  frontHair: 500,
  middleLock: 520,
  faceBlock: 700,
};

function getAngleFolderToken(ang: HeadAngle): string {
  if (ang === 'fr') return '0-Head';
  if (ang === 'profile') return 'Profile-Head';
  if (ang === 'back34') return '3-4-Back-Head';
  if (ang === 'back0') return '0-Back-Head';
  return '3-4-Head';
}

function getAnglePrefix(ang: HeadAngle): 'Aren' | 'Frt' | 'Prof' | 'Back34' | 'Back0' {
  if (ang === 'fr') return 'Frt';
  if (ang === 'profile') return 'Prof';
  if (ang === 'back34') return 'Back34';
  if (ang === 'back0') return 'Back0';
  return 'Aren';
}

/**
 * Computes effective bottom-to-top Z-order of head layers using real PSD stacking order
 * (when layers share the active view's folder) plus manual profile.zOverrides.
 */
export function getEffectiveHeadZOrder(
  bundle: RigAssetBundle,
  profile: RigPoseProfile,
  ang: HeadAngle
): DrawableHeadLayerSlot[] {
  const pfx = getAnglePrefix(ang);
  const viewFolder = getAngleFolderToken(ang);
  const baseRanks = ang === 'q3' ? BASE_HEAD_RANK_Q3 : BASE_HEAD_RANK_OTHER;
  const overrides = profile.zOverrides?.[ang] || {};

  const slotToNodePath: Record<DrawableHeadLayerSlot, string> = {
    backHair: `${pfx}/Back-Hair`,
    farEar: `${pfx}/Right-Ear`,
    neck: `${pfx}/Neck/Base/Color`,
    headBase: `${pfx}/Head-Base`,
    frontHair: `${pfx}/Front-Hair`,
    middleLock: `${pfx}/Middle-Lock`,
    nearEar: `${pfx}/Left-Ear`,
    faceBlock: `${pfx}/Face/Nose`,
  };

  // Check if nodes in this view come from the same PSD view group so zIndex is directly comparable
  const entries = (Object.keys(baseRanks) as DrawableHeadLayerSlot[]).map((slot) => {
    const node = bundle.nodes[slotToNodePath[slot]];
    const manualOffset = slot === 'faceBlock' ? 0 : overrides[slot as RigSlotId] ?? 0;
    const sameView = node ? node.sourcePath.includes(viewFolder) : false;

    // Anchor PSD relative zIndex around headBase rank when both live inside viewFolder
    const headNode = bundle.nodes[`${pfx}/Head-Base`];
    const headSameView = headNode ? headNode.sourcePath.includes(viewFolder) : false;
    let rank = baseRanks[slot];
    if (node && sameView && headNode && headSameView && slot !== 'faceBlock' && slot !== 'neck') {
      rank = baseRanks.headBase + (node.zIndex - headNode.zIndex) * 8;
    }

    return {
      slot,
      rank: rank + manualOffset * 45,
      baseRank: baseRanks[slot],
    };
  });

  entries.sort((a, b) => a.rank - b.rank || a.baseRank - b.baseRank);
  return entries.map((e) => e.slot);
}

// Reusable offscreen scratch canvases
let pupilCanvas: HTMLCanvasElement | null = null;
let neckCanvas: HTMLCanvasElement | null = null;
let torsoCanvas: HTMLCanvasElement | null = null;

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

function drawNode(
  ctx: CanvasRenderingContext2D,
  bundle: RigAssetBundle,
  path: string,
  dx = 0,
  dy = 0
): void {
  const n = bundle.nodes[path];
  if (!n) return;
  ctx.drawImage(n.image, n.x + dx, n.y + dy);
}

function nativePupil(state: string): string {
  if (state === 'Wide-Open') return 'Thin-Pupils';
  if (state === 'Thin-Narrowed') return 'Thin-Pupils-2';
  return 'Pupils';
}

function eyeRefNode(
  bundle: RigAssetBundle,
  pfx: string,
  side: 'Left' | 'Right',
  state: string
) {
  const base = `${pfx}/Face/Eyes/${state}/${side}`;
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
  const basePath = `${pfx}/Face/Eyes/${state}/${side}`;
  if ((RIG_CONSTANTS.closedEyes as readonly string[]).includes(state)) {
    drawNode(ctx, bundle, basePath);
    return;
  }
  const nat = nativePupil(state);
  const use = pupilChoice === 'auto' ? nat : pupilChoice;
  const natPath = `${basePath}/${nat}`;
  const srcState = RIG_CONSTANTS.pupilSrc[use] || 'Open';
  const usePath = `${pfx}/Face/Eyes/${srcState}/${side}/${use}`;
  const n = bundle.nodes[natPath];
  const u = bundle.nodes[usePath];
  const cx = n && u ? n.x + n.w / 2 - (u.x + u.w / 2) : 0;
  const cy = n && u ? n.y + n.h / 2 - (u.y + u.h / 2) : 0;

  drawNode(ctx, bundle, `${basePath}/Base`);
  drawPupilClipped(ctx, bundle, usePath, `${basePath}/Base`, s.gx + cx, s.gy + cy, s.clip);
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
  const p = `${pfx}/Face/Eyebrows/${state}/${side}`;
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

function drawMouth(
  ctx: CanvasRenderingContext2D,
  bundle: RigAssetBundle,
  pfx: string,
  s: ExpressionState
): void {
  if (s.mouthMode === 'rest') {
    drawNode(ctx, bundle, `${pfx}/Face/Resting-Mouth/${s.rest}`);
    return;
  }
  const candidates = [
    `${pfx}/Face/Mouth-${s.mouthMode}/${s.letter}`,
    ...(s.letter === 'H' ? [`${pfx}/Face/Mouth-${s.mouthMode}/B`] : []),
    `${pfx}/Face/Mouth-Neutral/${s.letter}`,
    ...(s.letter === 'H' ? [`${pfx}/Face/Mouth-Neutral/B`] : []),
    `${pfx}/Face/Resting-Mouth/${s.rest}`,
  ];
  for (const path of candidates) {
    if (bundle.nodes[path]) {
      drawNode(ctx, bundle, path);
      return;
    }
  }
}

function makeHeadMotion(s: ExpressionState) {
  const bd = s.bodyDy || 0;
  const nk = s.neck || 0;
  const pi = s.pitch || 0;
  return {
    hdx: (s.headDx || 0) + nk * 14,
    hdy: (s.headDy || 0) + bd + 6 * pi,
    hrot: ((nk * 3 + 1.5 * pi) * Math.PI) / 180,
    bd,
  };
}

function applyHeadGlobal(
  ctx: CanvasRenderingContext2D,
  P: ReturnType<typeof makeHeadMotion>,
  factor: number,
  squashX = 1,
  squashY = 1
) {
  const pv = RIG_CONSTANTS.headPivot;
  ctx.translate(pv.x + P.hdx * factor, pv.y + P.hdy * factor);
  ctx.rotate(P.hrot * factor);
  if (Math.abs(squashX - 1) > 1e-4 || Math.abs(squashY - 1) > 1e-4) {
    ctx.scale(squashX, squashY);
  }
  ctx.translate(-pv.x, -pv.y);
}

function applyNeckGlobal(
  ctx: CanvasRenderingContext2D,
  P: ReturnType<typeof makeHeadMotion>,
  posRatio: number,
  rotRatio: number
) {
  const np = RIG_CONSTANTS.neckPivot;
  ctx.translate(np.x + P.hdx * posRatio, np.y + P.bd);
  ctx.rotate(P.hrot * rotRatio);
  ctx.translate(-np.x, -np.y);
}

function resolveArmLayerPaths(
  bundle: RigAssetBundle,
  side: 'Left' | 'Right',
  code: string
): { pass: 'Behind' | 'Front'; paths: string[]; isSplit: boolean } {
  if (code.startsWith('split:')) {
    const pass = code.endsWith('Behind') ? 'Behind' : 'Front';
    return {
      pass,
      paths: [`Body/${side}-Upper-Arm`, `Body/${side}-Forearm`],
      isSplit: true,
    };
  }
  if (code.startsWith('ext:')) {
    const list =
      side === 'Right' ? bundle.capabilities.armPosesRight : bundle.capabilities.armPosesLeft;
    const found = list.find((a) => a.id === code);
    if (found) {
      return { pass: found.pass, paths: found.layerPaths, isSplit: false };
    }
  }
  const pass = code.charAt(0) === 'B' ? 'Behind' : 'Front';
  const files = ARM_POSE_FILES[pass][code.slice(2)] || [];
  return {
    pass,
    paths: files.map((f) => `Body/${side}-Arm-${pass}/${f}`),
    isSplit: false,
  };
}

function computeArmGroupBounds(
  bundle: RigAssetBundle,
  side: 'Left' | 'Right',
  poseCode: string
): LayerBounds {
  const { paths } = resolveArmLayerPaths(bundle, side, poseCode);
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of paths) {
    const n = bundle.nodes[p];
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
  const candidates = [
    bundle.nodes[
      s.mouthMode === 'rest'
        ? `${pfx}/Face/Resting-Mouth/${s.rest}`
        : `${pfx}/Face/Mouth-${s.mouthMode}/${s.letter}`
    ],
    bundle.nodes[`${pfx}/Face/Resting-Mouth/Face-Hair`],
    bundle.nodes[`${pfx}/Mole`],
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
  options: { hideHair?: boolean; recordSlots?: Partial<Record<RigSlotId, RenderedSlotInfo>> }
): void {
  const pfx = getAnglePrefix(s.ang);
  const yawKeys = getHeadAxisKeys(profile, s.ang, 'yaw');
  const pitchKeys = getHeadAxisKeys(profile, s.ang, 'pitch');
  const bodyKeys = profile.bodyPose;

  const P = makeHeadMotion(s);
  const hx = (s.hairX || 0) * 10;
  const hy = (s.hairY || 0) * 8 + (s.hairDy || 0);
  const headSqX = s.headSquashX ?? 1;
  const headSqY = s.headSquashY ?? 1;
  const bodySqX = s.bodySquashX ?? 1;
  const bodySqY = s.bodySquashY ?? 1;
  const isBackView = s.ang === 'back34' || s.ang === 'back0';
  const isProfile = s.ang === 'profile';

  const getHeadT = (slot: HeadSlotId): EvaluatedTransform =>
    evaluateHeadSlot(slot, s.yaw, s.pitch, yawKeys, pitchKeys);
  const getBodyT = (slot: BodySlotId): EvaluatedTransform =>
    evaluateBodySlot(slot, s.bodyTurn, bodyKeys);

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
  const tNeckHead = getHeadT('neck');

  const tTorso = getBodyT('torso');
  const tTorsoShadow = getBodyT('torsoShadow');
  const tArmR = getBodyT('armRight');
  const tArmL = getBodyT('armLeft');
  const tLegs = getBodyT('legs');
  const tNeckBody = getBodyT('neckBody');

  const drawBodySquashWrap = (fn: () => void) => {
    ctx.save();
    if (Math.abs(bodySqX - 1) > 1e-4 || Math.abs(bodySqY - 1) > 1e-4) {
      ctx.translate(555, 1120);
      ctx.scale(bodySqX, bodySqY);
      ctx.translate(-555, -1120);
    }
    fn();
    ctx.restore();
  };

  // 0. Optional Cloak / Jacket tail behind everything
  const cloakNode = bundle.nodes['Secondary/Cloak'];
  if (cloakNode) {
    ctx.save();
    ctx.translate((s.cloakX || 0) * 12, P.bd + (s.cloakY || 0) * 8);
    ctx.drawImage(cloakNode.image, cloakNode.x, cloakNode.y);
    ctx.restore();
  }

  // Determine effective Z-order for head layers
  const zOrder = getEffectiveHeadZOrder(bundle, profile, s.ang);

  const drawHeadBehindLayer = (slot: DrawableHeadLayerSlot) => {
    if (slot === 'backHair') {
      const backNode = bundle.nodes[`${pfx}/Back-Hair`];
      if (backNode && !options.hideHair) {
        const b: LayerBounds = { x: backNode.x, y: backNode.y, w: backNode.w, h: backNode.h };
        ctx.save();
        applyHeadGlobal(ctx, P, 0.75, headSqX, headSqY);
        ctx.translate(hx, hy);
        applyPivotTransform(ctx, b, tBackHair);
        ctx.drawImage(backNode.image, backNode.x, backNode.y);
        ctx.restore();
        recordSlot('backHair', b, tBackHair, hx + P.hdx * 0.75, hy + P.hdy * 0.75);
      }
    } else if (slot === 'farEar') {
      const farEarNode = bundle.nodes[`${pfx}/Right-Ear`];
      if (farEarNode) {
        const b: LayerBounds = { x: farEarNode.x, y: farEarNode.y, w: farEarNode.w, h: farEarNode.h };
        ctx.save();
        applyHeadGlobal(ctx, P, 1, headSqX, headSqY);
        applyPivotTransform(ctx, b, tFarEar);
        ctx.drawImage(farEarNode.image, farEarNode.x, farEarNode.y);
        ctx.restore();
        recordSlot('farEar', b, tFarEar, P.hdx, P.hdy);
      }
    }
  };

  // Pre-body head layers (those stacked below 'neck' in Z-order — e.g. backHair and behind-head farEar)
  const neckRankIndex = zOrder.indexOf('neck');
  for (let i = 0; i < neckRankIndex; i++) {
    drawHeadBehindLayer(zOrder[i]);
  }

  // Body Behind Arms + Legs + Torso + Front Arms wrapped in squash/stretch
  const drawArmPass = (side: 'Left' | 'Right', pass: 'Behind' | 'Front') => {
    const code = side === 'Left' ? s.armL : s.armR;
    const resolved = resolveArmLayerPaths(bundle, side, code);
    if (resolved.pass !== pass) return;

    const ov = side === 'Right' ? s.armOverrideR : s.armOverrideL;
    const shoulderX = side === 'Right' ? 458 : 652;
    const shoulderY = 502;
    const bounds = computeArmGroupBounds(bundle, side, code);
    const armT = side === 'Right' ? tArmR : tArmL;

    if (ov?.ghostPose && ov.ghostAlpha && ov.ghostAlpha > 0.01) {
      const ghostRes = resolveArmLayerPaths(bundle, side, ov.ghostPose);
      ctx.save();
      ctx.globalAlpha = ov.ghostAlpha;
      ctx.translate(0, P.bd);
      applyPivotTransform(ctx, bounds, armT);
      for (const gp of ghostRes.paths) {
        drawNode(ctx, bundle, gp);
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(0, P.bd);
    applyPivotTransform(ctx, bounds, armT);
    if (ov && (ov.rotDeg || (ov.scaleX && ov.scaleX !== 1) || (ov.scaleY && ov.scaleY !== 1))) {
      ctx.translate(shoulderX, shoulderY);
      if (ov.rotDeg) ctx.rotate((ov.rotDeg * Math.PI) / 180);
      ctx.scale(ov.scaleX ?? 1, ov.scaleY ?? 1);
      ctx.translate(-shoulderX, -shoulderY);
    }

    if (resolved.isSplit) {
      const upperNode = bundle.nodes[`Body/${side}-Upper-Arm`];
      const foreNode = bundle.nodes[`Body/${side}-Forearm`];
      if (upperNode) ctx.drawImage(upperNode.image, upperNode.x, upperNode.y);
      const elbowRot =
        (side === 'Right' ? s.forearmRotR || 0 : s.forearmRotL || 0) +
        (ov?.forearmRotDeg || 0);
      const elbowX = foreNode
        ? foreNode.x + foreNode.w * 0.5
        : upperNode
          ? upperNode.x + upperNode.w * 0.5
          : shoulderX;
      const elbowY = foreNode
        ? foreNode.y + 12
        : upperNode
          ? upperNode.y + upperNode.h * 0.88
          : shoulderY + 120;

      ctx.save();
      ctx.translate(elbowX, elbowY);
      if (elbowRot) ctx.rotate((elbowRot * Math.PI) / 180);
      if (ov && ((ov.forearmScaleX && ov.forearmScaleX !== 1) || (ov.forearmScaleY && ov.forearmScaleY !== 1))) {
        ctx.scale(ov.forearmScaleX ?? 1, ov.forearmScaleY ?? 1);
      }
      ctx.translate(-elbowX, -elbowY);
      if (foreNode) ctx.drawImage(foreNode.image, foreNode.x, foreNode.y);
      const handList =
        side === 'Right' ? bundle.capabilities.handsRight : bundle.capabilities.handsLeft;
      const chosenHand =
        ov?.handPose || (side === 'Right' ? s.handR : s.handL) || handList[0];
      if (chosenHand) {
        drawNode(ctx, bundle, `Body/${side}-Hand/${chosenHand}`);
      }
      ctx.restore();
    } else {
      for (const p of resolved.paths) {
        drawNode(ctx, bundle, p);
      }
      const chosenHandOverlay = ov?.handPose || (side === 'Right' ? s.handR : s.handL);
      if (chosenHandOverlay) {
        drawNode(ctx, bundle, `Body/${side}-Hand/${chosenHandOverlay}`);
      }
    }
    ctx.restore();
    recordSlot(side === 'Right' ? 'armRight' : 'armLeft', bounds, armT, 0, P.bd);
  };

  drawBodySquashWrap(() => {
    drawArmPass('Left', 'Behind');
    drawArmPass('Right', 'Behind');

    // Legs
    const legsPath =
      s.legsMode === 'front'
        ? 'Body/Legs-F'
        : s.legsMode === 'side'
          ? 'Body/Legs-S'
          : s.ang === 'fr' || s.ang === 'back0'
            ? 'Body/Legs-F'
            : 'Body/Legs-S';
    const legsNode = bundle.nodes[legsPath] || bundle.nodes['Body/Legs-F'] || bundle.nodes['Body/Legs-S'];
    if (legsNode) {
      const b: LayerBounds = { x: legsNode.x, y: legsNode.y, w: legsNode.w, h: legsNode.h };
      ctx.save();
      applyPivotTransform(ctx, b, tLegs);
      ctx.drawImage(legsNode.image, legsNode.x, legsNode.y);
      ctx.restore();
      recordSlot('legs', b, tLegs);
    }

    // Torso
    const torsoBase = bundle.nodes['Body/Torso/Base'];
    const torsoShadow = bundle.nodes['Body/Torso/Shadow'];
    const torsoLine = bundle.nodes['Body/Torso/Line'];
    if (torsoBase) {
      const b: LayerBounds = { x: torsoBase.x, y: torsoBase.y, w: torsoBase.w, h: torsoBase.h };
      ctx.save();
      ctx.translate(0, P.bd);
      applyPivotTransform(ctx, b, tTorso);
      ctx.drawImage(torsoBase.image, torsoBase.x, torsoBase.y);

      if (torsoShadow) {
        const baseTsh =
          s.tsh !== null && s.tsh !== undefined
            ? s.tsh
            : s.ang === 'fr' || s.ang === 'back0'
              ? bodyKeys.torsoShadowBaseFr
              : bodyKeys.torsoShadowBaseQ3;
        const ox = Math.floor(torsoBase.x) - 100;
        const oy = Math.floor(torsoBase.y) - 20;
        torsoCanvas = ensureScratch(torsoCanvas, torsoBase.w + 220, torsoBase.h + 120);
        const stctx = torsoCanvas.getContext('2d');
        if (stctx) {
          stctx.setTransform(1, 0, 0, 1, 0, 0);
          stctx.clearRect(0, 0, torsoCanvas.width, torsoCanvas.height);
          stctx.globalCompositeOperation = 'source-over';
          stctx.drawImage(
            torsoShadow.image,
            torsoShadow.x + baseTsh + tTorsoShadow.dx - ox,
            torsoShadow.y + tTorsoShadow.dy - oy
          );
          stctx.globalCompositeOperation = 'destination-in';
          stctx.drawImage(torsoBase.image, torsoBase.x - ox, torsoBase.y - oy);
          stctx.globalCompositeOperation = 'source-over';
          ctx.drawImage(torsoCanvas, ox, oy);
        }
        recordSlot(
          'torsoShadow',
          { x: torsoShadow.x + baseTsh, y: torsoShadow.y, w: torsoShadow.w, h: torsoShadow.h },
          tTorsoShadow,
          tTorso.dx,
          P.bd + tTorso.dy
        );
      }

      if (torsoLine) {
        ctx.drawImage(torsoLine.image, torsoLine.x, torsoLine.y);
      }
      ctx.restore();
      recordSlot('torso', b, tTorso, 0, P.bd);
    }

    drawArmPass('Right', 'Front');
    drawArmPass('Left', 'Front');
  });

  // Neck + Shirt Collar
  const neckColor = bundle.nodes[`${pfx}/Neck/Base/Color`] || bundle.nodes['Aren/Neck/Base/Color'];
  const neckShadow = bundle.nodes[`${pfx}/Neck/Base/Shadow`] || bundle.nodes['Aren/Neck/Base/Shadow'];
  const neckLine = bundle.nodes[`${pfx}/Neck/Base/Line`] || bundle.nodes['Aren/Neck/Base/Line'];
  const neckBackShirt = bundle.nodes[`${pfx}/Neck/Shirt-Back`] || bundle.nodes['Aren/Neck/Shirt-Back'];
  const neckFrontShirt = bundle.nodes[`${pfx}/Neck/Shirt-Front`] || bundle.nodes['Aren/Neck/Shirt-Front'];

  if (neckBackShirt) {
    ctx.save();
    ctx.translate(tNeckBody.dx, P.bd + tNeckBody.dy);
    ctx.drawImage(neckBackShirt.image, neckBackShirt.x, neckBackShirt.y);
    ctx.restore();
  }

  if (neckColor) {
    const nb: LayerBounds = { x: neckColor.x, y: neckColor.y, w: neckColor.w, h: neckColor.h };
    ctx.save();
    applyNeckGlobal(ctx, P, bodyKeys.neckFollowHeadPos, bodyKeys.neckFollowHeadRot);
    applyPivotTransform(ctx, nb, tNeckHead);
    ctx.drawImage(neckColor.image, neckColor.x, neckColor.y);
    ctx.restore();

    if (neckShadow) {
      const ox = 380;
      const oy = 240;
      neckCanvas = ensureScratch(neckCanvas, 420, 340);
      const snctx = neckCanvas.getContext('2d');
      if (snctx) {
        snctx.setTransform(1, 0, 0, 1, 0, 0);
        snctx.clearRect(0, 0, neckCanvas.width, neckCanvas.height);
        snctx.globalCompositeOperation = 'source-over';
        snctx.setTransform(1, 0, 0, 1, -ox, -oy);
        if (!s.shadowFollow) {
          applyNeckGlobal(snctx, P, bodyKeys.neckFollowHeadPos, bodyKeys.neckFollowHeadRot);
        } else {
          applyHeadGlobal(snctx, P, 1, headSqX, headSqY);
          snctx.translate(tHeadBase.dx, tHeadBase.dy);
        }
        snctx.drawImage(neckShadow.image, neckShadow.x, neckShadow.y);
        snctx.setTransform(1, 0, 0, 1, -ox, -oy);
        snctx.globalCompositeOperation = 'destination-in';
        applyNeckGlobal(snctx, P, bodyKeys.neckFollowHeadPos, bodyKeys.neckFollowHeadRot);
        applyPivotTransform(snctx, nb, tNeckHead);
        snctx.drawImage(neckColor.image, neckColor.x, neckColor.y);
        snctx.globalCompositeOperation = 'source-over';
        snctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(neckCanvas, ox, oy);
      }
    }

    if (neckLine) {
      ctx.save();
      applyNeckGlobal(ctx, P, bodyKeys.neckFollowHeadPos, bodyKeys.neckFollowHeadRot);
      applyPivotTransform(ctx, nb, tNeckHead);
      ctx.drawImage(neckLine.image, neckLine.x, neckLine.y);
      ctx.restore();
    }
    recordSlot('neck', nb, tNeckHead, P.hdx * bodyKeys.neckFollowHeadPos, P.bd);
  }

  if (neckFrontShirt) {
    const sb: LayerBounds = {
      x: neckFrontShirt.x,
      y: neckFrontShirt.y,
      w: neckFrontShirt.w,
      h: neckFrontShirt.h,
    };
    ctx.save();
    applyPivotTransform(ctx, sb, tNeckBody);
    ctx.translate(0, P.bd);
    ctx.drawImage(neckFrontShirt.image, neckFrontShirt.x, neckFrontShirt.y);
    ctx.restore();
    recordSlot('neckBody', sb, tNeckBody, 0, P.bd);
  }

  // Remaining head layers from neckRankIndex onward sorted dynamically by effective Z-order
  const drawHeadMainSlot = (slot: DrawableHeadLayerSlot) => {
    if (slot === 'backHair' || slot === 'farEar') {
      drawHeadBehindLayer(slot);
      return;
    }
    if (slot === 'headBase') {
      const headBaseNode = bundle.nodes[`${pfx}/Head-Base`];
      if (headBaseNode) {
        const b: LayerBounds = { x: headBaseNode.x, y: headBaseNode.y, w: headBaseNode.w, h: headBaseNode.h };
        ctx.save();
        applyHeadGlobal(ctx, P, 1, headSqX, headSqY);
        applyPivotTransform(ctx, b, tHeadBase);
        ctx.drawImage(headBaseNode.image, headBaseNode.x, headBaseNode.y);
        ctx.restore();
        recordSlot('headBase', b, tHeadBase, P.hdx, P.hdy);
      }
    } else if (slot === 'frontHair') {
      const frontHairNode = bundle.nodes[`${pfx}/Front-Hair`];
      if (frontHairNode && !options.hideHair) {
        const b: LayerBounds = { x: frontHairNode.x, y: frontHairNode.y, w: frontHairNode.w, h: frontHairNode.h };
        ctx.save();
        applyHeadGlobal(ctx, P, 1, headSqX, headSqY);
        ctx.translate(0.5 * hx, 0.5 * hy);
        applyPivotTransform(ctx, b, tFrontHair);
        ctx.drawImage(frontHairNode.image, frontHairNode.x, frontHairNode.y);
        ctx.restore();
        recordSlot('frontHair', b, tFrontHair, 0.5 * hx + P.hdx, 0.5 * hy + P.hdy);
      }
      // Optional secondary side hair locks follow hair spring slightly stronger
      if (!options.hideHair) {
        ['Secondary/Side-Hair-Right', 'Secondary/Side-Hair-Left'].forEach((sp) => {
          const sn = bundle.nodes[sp];
          if (!sn) return;
          ctx.save();
          applyHeadGlobal(ctx, P, 1, headSqX, headSqY);
          ctx.translate(0.9 * hx, 0.9 * hy);
          ctx.drawImage(sn.image, sn.x, sn.y);
          ctx.restore();
        });
      }
    } else if (slot === 'middleLock') {
      const midLockNode = bundle.nodes[`${pfx}/Middle-Lock`];
      if (midLockNode && !options.hideHair) {
        const b: LayerBounds = { x: midLockNode.x, y: midLockNode.y, w: midLockNode.w, h: midLockNode.h };
        ctx.save();
        applyHeadGlobal(ctx, P, 1, headSqX, headSqY);
        ctx.translate(0.5 * hx, 0.5 * hy);
        applyPivotTransform(ctx, b, tMiddleLock);
        ctx.drawImage(midLockNode.image, midLockNode.x, midLockNode.y);
        ctx.restore();
        recordSlot('middleLock', b, tMiddleLock, 0.5 * hx + P.hdx, 0.5 * hy + P.hdy);
      }
    } else if (slot === 'nearEar') {
      const nearEarNode = bundle.nodes[`${pfx}/Left-Ear`];
      if (nearEarNode) {
        const b: LayerBounds = { x: nearEarNode.x, y: nearEarNode.y, w: nearEarNode.w, h: nearEarNode.h };
        ctx.save();
        applyHeadGlobal(ctx, P, 1, headSqX, headSqY);
        applyPivotTransform(ctx, b, tNearEar);
        ctx.drawImage(nearEarNode.image, nearEarNode.x, nearEarNode.y);
        ctx.restore();
        recordSlot('nearEar', b, tNearEar, P.hdx, P.hdy);
      }
    } else if (slot === 'faceBlock' && !isBackView) {
      if (isProfile) {
        // Optional profile face layers
        ctx.save();
        applyHeadGlobal(ctx, P, 1, headSqX, headSqY);
        const noseNode = bundle.nodes['Prof/Face/Nose'];
        if (noseNode) {
          const b: LayerBounds = { x: noseNode.x, y: noseNode.y, w: noseNode.w, h: noseNode.h };
          ctx.save();
          applyPivotTransform(ctx, b, tNose);
          ctx.drawImage(noseNode.image, noseNode.x, noseNode.y);
          ctx.restore();
          recordSlot('nose', b, tNose, P.hdx, P.hdy);
        }
        drawNode(ctx, bundle, 'Prof/Face/Eye');
        drawNode(ctx, bundle, 'Prof/Face/Eyebrow');
        drawNode(ctx, bundle, 'Prof/Face/Mouth');
        ctx.restore();
        return;
      }

      const faceBounds = computeFaceGroupBounds(bundle, pfx, s);
      ctx.save();
      applyHeadGlobal(ctx, P, 1, headSqX, headSqY);

      ctx.save();
      applyPivotTransform(ctx, faceBounds, tFaceGroup);
      drawNode(ctx, bundle, `${pfx}/Face/Resting-Mouth/Face-Hair`);
      drawMouth(ctx, bundle, pfx, s);
      if (!(s.flipX && s.preserveMoleSide !== false)) {
        drawNode(ctx, bundle, `${pfx}/Mole`);
      }
      if (s.reactions?.blush) drawNode(ctx, bundle, 'Reactions/Blush');
      if (s.reactions?.foreheadShadow) drawNode(ctx, bundle, 'Reactions/Forehead-Shadow');
      if (s.reactions?.sweatDrop) drawNode(ctx, bundle, 'Reactions/Sweat-Drop');
      if (s.reactions?.angerVein) drawNode(ctx, bundle, 'Reactions/Anger-Vein');
      ctx.restore();
      recordSlot('faceGroup', faceBounds, tFaceGroup, P.hdx, P.hdy);

      const farEyeRef = eyeRefNode(bundle, pfx, 'Right', s.eyeR);
      if (farEyeRef) {
        const b: LayerBounds = { x: farEyeRef.x, y: farEyeRef.y, w: farEyeRef.w, h: farEyeRef.h };
        ctx.save();
        applyPivotTransform(ctx, b, tFarEye);
        drawEyeSide(ctx, bundle, pfx, 'Right', s.eyeR, s.pupR, s);
        drawTears(ctx, bundle, pfx, s, 'Right');
        ctx.restore();
        recordSlot('farEye', b, tFarEye, P.hdx, P.hdy);
      }

      const nearEyeRef = eyeRefNode(bundle, pfx, 'Left', s.eyeL);
      if (nearEyeRef) {
        const b: LayerBounds = { x: nearEyeRef.x, y: nearEyeRef.y, w: nearEyeRef.w, h: nearEyeRef.h };
        ctx.save();
        applyPivotTransform(ctx, b, tNearEye);
        drawEyeSide(ctx, bundle, pfx, 'Left', s.eyeL, s.pupL, s);
        drawTears(ctx, bundle, pfx, s, 'Left');
        ctx.restore();
        recordSlot('nearEye', b, tNearEye, P.hdx, P.hdy);
      }

      const farBrowNode = bundle.nodes[`${pfx}/Face/Eyebrows/${s.browR}/Right`];
      if (farBrowNode) {
        const b: LayerBounds = { x: farBrowNode.x, y: farBrowNode.y, w: farBrowNode.w, h: farBrowNode.h };
        ctx.save();
        applyPivotTransform(ctx, b, tFarBrow);
        drawBrow(ctx, bundle, pfx, 'Right', s.browR, s.browRy, s.browRr, s.bpivot);
        ctx.restore();
        recordSlot('farBrow', b, tFarBrow, P.hdx, P.hdy);
      }

      const nearBrowNode = bundle.nodes[`${pfx}/Face/Eyebrows/${s.browL}/Left`];
      if (nearBrowNode) {
        const b: LayerBounds = { x: nearBrowNode.x, y: nearBrowNode.y, w: nearBrowNode.w, h: nearBrowNode.h };
        ctx.save();
        applyPivotTransform(ctx, b, tNearBrow);
        drawBrow(ctx, bundle, pfx, 'Left', s.browL, s.browLy, s.browLr, s.bpivot);
        ctx.restore();
        recordSlot('nearBrow', b, tNearBrow, P.hdx, P.hdy);
      }

      const noseNode = bundle.nodes[`${pfx}/Face/Nose`];
      if (noseNode) {
        const b: LayerBounds = { x: noseNode.x, y: noseNode.y, w: noseNode.w, h: noseNode.h };
        ctx.save();
        applyPivotTransform(ctx, b, tNose);
        ctx.drawImage(noseNode.image, noseNode.x, noseNode.y);
        ctx.restore();
        recordSlot('nose', b, tNose, P.hdx, P.hdy);
      }

      if (s.flipX && s.preserveMoleSide !== false) {
        const moleNode = bundle.nodes[`${pfx}/Mole`];
        if (moleNode) {
          const targetMoleX = noseNode ? noseNode.x - 12 : moleNode.x - 58;
          ctx.save();
          applyPivotTransform(ctx, faceBounds, tFaceGroup);
          ctx.drawImage(
            moleNode.image,
            targetMoleX,
            moleNode.y,
            moleNode.w * 0.85,
            moleNode.h
          );
          ctx.restore();
        }
      }

      // Optional Anime Reactions over forehead/temple
      const rxList: Array<[ReactionFlag, string]> = [
        ['foreheadShadow', 'Reactions/Forehead-Shadow'],
        ['sweatDrop', 'Reactions/Sweat-Drop'],
        ['angerVein', 'Reactions/Anger-Vein'],
      ];
      for (const [flag, path] of rxList) {
        if (s.reactions?.[flag]) {
          ctx.save();
          applyPivotTransform(ctx, faceBounds, tFaceGroup);
          drawNode(ctx, bundle, path);
          ctx.restore();
        }
      }

      ctx.restore();
    }
  };

  for (let i = Math.max(0, neckRankIndex + 1); i < zOrder.length; i++) {
    drawHeadMainSlot(zOrder[i]);
  }
}

export function getViewportTransform(
  canvasWidth: number,
  canvasHeight: number,
  viewId: CameraViewId,
  zoomMultiplier = 1,
  panX = 0,
  panY = 0
) {
  const baseView = RIG_CONSTANTS.views[viewId];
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

  const vt = getViewportTransform(
    pw,
    ph,
    options.view,
    options.zoomMultiplier || 1,
    (options.panX || 0) + (s.camShakeX || 0),
    (options.panY || 0) + (s.camShakeY || 0)
  );

  // Optional Onion-Skin Ghost at 0 Pose
  if (
    options.onionSkinZero &&
    (Math.abs(s.yaw) > 0.01 || Math.abs(s.pitch) > 0.01 || Math.abs(s.bodyTurn) > 0.01)
  ) {
    ctx.save();
    ctx.setTransform(vt.scale, 0, 0, vt.scale, vt.offsetX, vt.offsetY);
    ctx.globalAlpha = 0.25;
    drawRigScene(
      ctx,
      bundle,
      { ...s, yaw: 0, pitch: 0, bodyTurn: 0, neck: 0, hairX: 0, hairY: 0 },
      profile,
      { hideHair: options.hideHair }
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
    const cx = RIG_CONSTANTS.neckPivot.x;
    ctx.translate(cx, 0);
    ctx.scale(-1, 1);
    ctx.translate(-cx, 0);
  }
  drawRigScene(ctx, bundle, s, profile, {
    hideHair: options.hideHair,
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

    ctx.restore();
  }

  const hitOrder: RigSlotId[] = [
    'nose',
    'farBrow',
    'nearBrow',
    'farEye',
    'nearEye',
    'faceGroup',
    'middleLock',
    'frontHair',
    'nearEar',
    'headBase',
    'farEar',
    'armLeft',
    'armRight',
    'torsoShadow',
    'torso',
    'neck',
    'neckBody',
    'legs',
    'backHair',
  ];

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
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, pw, ph);
  ctx.save();
  ctx.setTransform(k, 0, 0, k, -cropBox.x * k, -cropBox.y * k);
  if (s.flipX) {
    const cx = RIG_CONSTANTS.neckPivot.x;
    ctx.translate(cx, 0);
    ctx.scale(-1, 1);
    ctx.translate(-cx, 0);
  }
  drawRigScene(ctx, bundle, s, profile, {});
  ctx.restore();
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

  const vt = getViewportTransform(
    outWidth,
    outHeight,
    framing,
    1,
    s.camShakeX || 0,
    s.camShakeY || 0
  );

  ctx.save();
  ctx.setTransform(vt.scale, 0, 0, vt.scale, vt.offsetX, vt.offsetY);
  if (s.impactInvert) {
    ctx.filter = 'invert(1) contrast(1.85) grayscale(1)';
  }
  if (s.flipX) {
    const cx = RIG_CONSTANTS.neckPivot.x;
    ctx.translate(cx, 0);
    ctx.scale(-1, 1);
    ctx.translate(-cx, 0);
  }
  drawRigScene(ctx, bundle, s, profile, {});
  ctx.restore();
}

export function findSlotAtCssPoint(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
  renderResult: RenderResult,
  view: CameraViewId,
  zoomMultiplier = 1,
  panX = 0,
  panY = 0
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
    panY
  );
  const rigX = (px - vt.offsetX) / vt.scale;
  const rigY = (py - vt.offsetY) / vt.scale;

  for (const slot of renderResult.hitOrder) {
    const info = renderResult.slotBoxes[slot];
    if (!info) continue;
    const b = info.transformedBounds;
    if (rigX >= b.x && rigX <= b.x + b.w && rigY >= b.y && rigY <= b.y + b.h) {
      return slot;
    }
  }
  return null;
}

export { IDENTITY_TRANSFORM };
