import {
  resolveArmPoseForIntent,
  resolveBrowForBundle,
  resolveEyeForBundle,
  resolveRestMouthForBundle,
} from './armResolver';
import {
  BODY_SLOT_META,
  getBodyPitchKeys,
  getBodyPoseKeys,
  getHeadAxisKeys,
  HEAD_ANGLE_LABELS,
  HEAD_SLOT_META,
  neutralBodyMap,
  neutralHeadMap,
} from './defaultProfiles';
import { getEffectiveHeadZOrder } from './renderer';
import { headAngleToInternalPrefix } from './zStack';
import {
  computeTransformedBounds,
  evaluateBodySlotAxes,
  evaluateCustomBodySlotAxes,
  evaluateCustomHeadSlotAxes,
  evaluateHeadSlotAxes,
  getPivotPointPx,
  NEUTRAL_TRANSFORM,
  PIVOT_LABELS,
  pivotLocalFraction,
} from './interpolation';
import {
  buildDualAxisMat2D,
  buildPivotMat2D,
  evaluateHierarchyChain,
  hasCustomParentOverride,
  resolveEffectiveParentMap,
  type HierarchicalSlotInput,
} from './parentHierarchy';
import type {
  BodySlotId,
  CustomRigSlotDef,
  HeadAngle,
  HeadSlotId,
  KeyExtreme,
  LayerBounds,
  LayerKeyTransform,
  PhotoshopPoseExport,
  PhotoshopTransformEntry,
  PoseAxis,
  RigAssetBundle,
  RigPoseProfile,
} from '../types/rig';

export type ExportTargetPreset =
  | { kind: 'head'; ang: HeadAngle; axis: 'yaw' | 'pitch'; extreme: KeyExtreme }
  | { kind: 'body'; ang?: HeadAngle; axis?: 'body' | 'bodyPitch'; extreme: KeyExtreme }
  | { kind: 'live'; ang: HeadAngle; yaw: number; pitch: number; bodyTurn: number; bodyPitch?: number };

const FACE_BLOCK_Z_ORDER: HeadSlotId[] = [
  'faceGroup',
  'farEye',
  'nearEye',
  'farBrow',
  'nearBrow',
  'nose',
];

function getExportHeadZOrder(
  bundle: RigAssetBundle,
  profile: RigPoseProfile,
  ang: HeadAngle
): HeadSlotId[] {
  const effective = getEffectiveHeadZOrder(bundle, profile, ang);
  const result: HeadSlotId[] = [];
  for (const dSlot of effective) {
    if (dSlot === 'faceBlock') {
      result.push(...FACE_BLOCK_Z_ORDER);
    } else {
      result.push(dSlot);
    }
  }
  return result;
}

const BODY_Z_ORDER: BodySlotId[] = [
  'legs',
  'torso',
  'torsoShadow',
  'armRight',
  'armLeft',
  'neckBody',
];

function getHeadSlotBoundsInPsd(
  bundle: RigAssetBundle,
  ang: HeadAngle,
  slot: HeadSlotId
): { bounds: LayerBounds; internalPath: string; psdPath: string | null } | null {
  const pfx = headAngleToInternalPrefix(ang);
  const caps = bundle.capabilities;
  const openEye = resolveEyeForBundle(caps, 'Open');
  const neutralBrow = resolveBrowForBundle(caps, 'Neutral');
  const restMouth = resolveRestMouthForBundle(caps, 'Neutral');
  const nodeKeys = Object.keys(bundle.nodes);

  const firstMatch = (candidates: string[], fallbackPrefix?: string, mustInclude?: string): string => {
    for (const c of candidates) {
      if (bundle.nodes[c]) return c;
    }
    if (fallbackPrefix) {
      const found = nodeKeys.find(
        (k) =>
          k.startsWith(fallbackPrefix) &&
          !k.endsWith('__Shadow') &&
          !k.endsWith('__Line') &&
          (!mustInclude || k.includes(mustInclude))
      );
      if (found) return found;
    }
    return candidates[0];
  };

  const resolveEyePath = (side: 'Left' | 'Right'): string => {
    if (pfx === 'Prof') return 'Prof/Face/Eye';
    return firstMatch(
      [
        `${pfx}/Face/Eyes/${openEye}/${side}/Base`,
        `${pfx}/Face/Eyes/${openEye}/${side}`,
        `${pfx}/Face/Eyes/Open/${side}/Base`,
        `${pfx}/Face/Eyes/Open/${side}`,
      ],
      `${pfx}/Face/Eyes/`,
      `/${side}`
    );
  };

  const resolveBrowPath = (side: 'Left' | 'Right'): string => {
    if (pfx === 'Prof') return 'Prof/Face/Eyebrow';
    return firstMatch(
      [
        `${pfx}/Face/Eyebrows/${neutralBrow}/${side}`,
        `${pfx}/Face/Eyebrows/Neutral/${side}`,
      ],
      `${pfx}/Face/Eyebrows/`,
      `/${side}`
    );
  };

  const resolveMouthPath = (): string => {
    if (pfx === 'Prof') return 'Prof/Face/Mouth';
    const restKey = nodeKeys.find(
      (k) =>
        k.startsWith(`${pfx}/Face/Resting-Mouth/`) &&
        !k.endsWith('/Face-Hair') &&
        !k.endsWith('__Shadow') &&
        !k.endsWith('__Line')
    );
    return firstMatch(
      [
        `${pfx}/Face/Resting-Mouth/${restMouth}`,
        `${pfx}/Face/Resting-Mouth/Neutral`,
        ...(restKey ? [restKey] : []),
      ],
      `${pfx}/Face/Mouth-`
    );
  };

  const pathMap: Record<HeadSlotId, string> = {
    backHair: `${pfx}/Back-Hair`,
    farEar: `${pfx}/Right-Ear`,
    headBase: `${pfx}/Head-Base`,
    frontHair: `${pfx}/Front-Hair`,
    middleLock: `${pfx}/Middle-Lock`,
    nearEar: `${pfx}/Left-Ear`,
    faceGroup: resolveMouthPath(),
    mole: `${pfx}/Mole`,
    faceHair: `${pfx}/Face/Resting-Mouth/Face-Hair`,
    nose: `${pfx}/Face/Nose`,
    farEye: resolveEyePath('Right'),
    nearEye: resolveEyePath('Left'),
    farBrow: resolveBrowPath('Right'),
    nearBrow: resolveBrowPath('Left'),
    sideHairRight: 'Secondary/Side-Hair-Right',
    sideHairLeft: 'Secondary/Side-Hair-Left',
    blush: 'Reactions/Blush',
    foreheadShadow: 'Reactions/Forehead-Shadow',
    sweatDrop: 'Reactions/Sweat-Drop',
    angerVein: 'Reactions/Anger-Vein',
    neck: firstMatch([
      `${pfx}/Neck/Base/Color`,
      `${pfx}/Neck/Base/Shadow`,
      `${pfx}/Neck/Base/Line`,
    ]),
    neckShadow: firstMatch([`${pfx}/Neck/Base/Shadow`, 'Shared/Neck/Base/Shadow']),
  };

  const internalPath = pathMap[slot];
  const node = bundle.nodes[internalPath];
  const unshiftX = -(bundle.rigDefinition?.viewAnchors?.centerOffsetX ?? bundle.centerOffsetX); // restore exact PSD X coordinates

  if (!node) {
    return null;
  }

  return {
    bounds: {
      x: node.x + unshiftX,
      y: node.y,
      w: node.w,
      h: node.h,
    },
    internalPath,
    psdPath: node.sourcePath || bundle.slotMap[internalPath] || null,
  };
}

function getBodySlotBoundsInPsd(
  bundle: RigAssetBundle,
  slot: BodySlotId,
  ang: HeadAngle = 'q3'
): { bounds: LayerBounds; internalPath: string; psdPath: string | null } | null {
  const pfx =
    ang === 'fr'
      ? 'Frt'
      : ang === 'profile'
        ? 'Prof'
        : ang === 'back34'
          ? 'Back34'
          : ang === 'back0'
            ? 'Back0'
            : 'Aren';
  const legsSharedPath =
    ang === 'fr'
      ? 'Body/Legs-F'
      : ang === 'profile'
        ? 'Body/Legs-Side'
        : ang === 'back34'
          ? 'Body/Legs-Back-3Q'
          : ang === 'back0'
            ? 'Body/Legs-Back-0'
            : 'Body/Legs-S';

  const armPoseCandidates = (side: 'Right' | 'Left', legacyFallbacks: string[]): string[] => {
    const list =
      side === 'Right'
        ? bundle.capabilities.armPosesRight
        : bundle.capabilities.armPosesLeft;
    const preferredId = resolveArmPoseForIntent(
      bundle.capabilities,
      side,
      side === 'Right' ? 'rest' : ang === 'fr' ? 'rest' : 'palm',
      undefined,
      ang
    );
    const preferred = list.find((p) => p.id === preferredId) || list[0];
    const cands: string[] = [];
    if (preferred) {
      for (const lp of preferred.layerPaths) {
        cands.push(`${pfx}/${lp}`, lp);
      }
    }
    for (const pose of list) {
      for (const lp of pose.layerPaths) {
        cands.push(`${pfx}/${lp}`, lp);
      }
    }
    return [...cands, ...legacyFallbacks];
  };

  const pathMap: Record<BodySlotId, string[]> = {
    torso: [`${pfx}/Body/Torso/Base`, 'Body/Torso/Base', `${pfx}/Body/Torso/Line`, 'Body/Torso/Line'],
    torsoShadow: [`${pfx}/Body/Torso/Shadow`, 'Body/Torso/Shadow'],
    armRight: armPoseCandidates('Right', [
      `${pfx}/Body/Right-Arm-Behind/Resting-Down-0°`,
      'Body/Right-Arm-Behind/Resting-Down-0°',
    ]),
    armLeft: armPoseCandidates('Left', [
      `${pfx}/Body/Left-Arm-Front/Palm-Up-45°`,
      'Body/Left-Arm-Front/Palm-Up-45°',
    ]),
    legs: [
      `${pfx}/${legsSharedPath}`,
      legsSharedPath,
      'Body/Legs-S',
      'Body/Legs-F',
      'Body/Legs-Side',
      'Body/Legs-Back-3Q',
      'Body/Legs-Back-0',
    ],
    legRight: [
      `${pfx}/Body/Right-Leg`,
      'Body/Right-Leg',
      `${pfx}/Body/Legs/Right`,
      'Body/Legs/Right',
    ],
    legLeft: [
      `${pfx}/Body/Left-Leg`,
      'Body/Left-Leg',
      `${pfx}/Body/Legs/Left`,
      'Body/Legs/Left',
    ],
    neckBody: [
      `${pfx}/Neck/Shirt-Front`,
      'Shared/Neck/Shirt-Front',
      'Aren/Neck/Shirt-Front',
      `${pfx}/Neck/Shirt-Back`,
      'Shared/Neck/Shirt-Back',
    ],
    shirtBack: [
      `${pfx}/Neck/Shirt-Back`,
      'Shared/Neck/Shirt-Back',
      'Aren/Neck/Shirt-Back',
    ],
    cloak: ['Secondary/Cloak'],
  };

  const candidates = pathMap[slot];
  const internalPath = candidates.find((p) => Boolean(bundle.nodes[p])) || candidates[candidates.length - 1];
  const node = bundle.nodes[internalPath];
  const unshiftX = -(bundle.rigDefinition?.viewAnchors?.centerOffsetX ?? bundle.centerOffsetX);

  if (!node) {
    return null;
  }

  return {
    bounds: {
      x: node.x + unshiftX,
      y: node.y,
      w: node.w,
      h: node.h,
    },
    internalPath,
    psdPath: node.sourcePath || bundle.slotMap[internalPath] || null,
  };
}

function getCustomSlotBoundsInPsd(
  bundle: RigAssetBundle,
  slotDef: CustomRigSlotDef
): { bounds: LayerBounds; internalPath: string; psdPath: string | null } | null {
  const unshiftX = -(bundle.rigDefinition?.viewAnchors?.centerOffsetX ?? bundle.centerOffsetX);
  const paths = slotDef.sourcePaths || [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let firstRawPath: string | null = null;

  for (const rawPath of paths) {
    const raw = bundle.rawLayers[rawPath];
    if (!raw) continue;
    if (!firstRawPath) firstRawPath = raw.path;
    if (raw.x < minX) minX = raw.x;
    if (raw.y < minY) minY = raw.y;
    if (raw.x + raw.w > maxX) maxX = raw.x + raw.w;
    if (raw.y + raw.h > maxY) maxY = raw.y + raw.h;
  }

  if (!Number.isFinite(minX)) {
    return null;
  }

  return {
    bounds: {
      x: minX + unshiftX,
      y: minY,
      w: maxX - minX,
      h: maxY - minY,
    },
    internalPath: `Custom/${slotDef.id}`,
    psdPath: firstRawPath,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function buildAutoRiggingNote(
  label: string,
  t: { dx: number; dy: number; scaleX: number; scaleY: number; rotation: number; pivot9: LayerKeyTransform['pivot9'] },
  customNote?: string
): string {
  if (customNote && customNote.trim().length > 0) {
    return customNote.trim();
  }
  const parts: string[] = [];
  if (Math.abs(t.dx) >= 0.5) {
    parts.push(`Desplazar ${t.dx > 0 ? `+${round2(t.dx)}` : round2(t.dx)}px horizontal`);
  }
  if (Math.abs(t.dy) >= 0.5) {
    parts.push(`${t.dy > 0 ? `+${round2(t.dy)}` : round2(t.dy)}px vertical`);
  }
  if (Math.abs(t.scaleX - 1) >= 0.002) {
    parts.push(`anchura al ${round2(t.scaleX * 100)}% desde pivote ${PIVOT_LABELS[t.pivot9]}`);
  }
  if (Math.abs(t.scaleY - 1) >= 0.002) {
    parts.push(`altura al ${round2(t.scaleY * 100)}%`);
  }
  if (Math.abs(t.rotation) >= 0.1) {
    parts.push(`rotación ${t.rotation > 0 ? `+${round2(t.rotation)}` : round2(t.rotation)}°`);
  }
  return parts.length > 0
    ? `${label}: ${parts.join(', ')}.`
    : `${label}: sin transformación respecto a pose 0.`;
}

function makeTransformEntry(
  slotId: string,
  label: string,
  internalPath: string,
  psdPath: string | null,
  zOrder: number,
  bounds: LayerBounds,
  evaluated: { dx: number; dy: number; scaleX: number; scaleY: number; rotation: number; pivot9: LayerKeyTransform['pivot9'] },
  curve: LayerKeyTransform['curve'],
  midRatio: number,
  note?: string
): PhotoshopTransformEntry {
  const pivotPx = getPivotPointPx(bounds, evaluated.pivot9);
  const { fx, fy } = pivotLocalFraction(evaluated.pivot9);
  const target = computeTransformedBounds(bounds, evaluated);

  return {
    slotId,
    label,
    layerPath: internalPath,
    psdSourcePath: psdPath,
    zOrder,
    sourceBounds: {
      left: round2(bounds.x),
      top: round2(bounds.y),
      right: round2(bounds.x + bounds.w),
      bottom: round2(bounds.y + bounds.h),
      width: round2(bounds.w),
      height: round2(bounds.h),
      centerX: round2(bounds.x + bounds.w / 2),
      centerY: round2(bounds.y + bounds.h / 2),
    },
    photoshopFreeTransform: {
      referencePoint9Grid: evaluated.pivot9,
      referencePointLabel: PIVOT_LABELS[evaluated.pivot9],
      referencePointCanvasPx: {
        x: round2(pivotPx.x),
        y: round2(pivotPx.y),
      },
      referencePointLocalPct: {
        x: round2(fx * 100),
        y: round2(fy * 100),
      },
      deltaX_px: round2(evaluated.dx),
      deltaY_px: round2(evaluated.dy),
      scaleX_pct: round2(evaluated.scaleX * 100),
      scaleY_pct: round2(evaluated.scaleY * 100),
      rotation_deg: round2(evaluated.rotation),
    },
    targetBoundsAfterTransform: {
      left: round2(target.x),
      top: round2(target.y),
      width: round2(target.w),
      height: round2(target.h),
    },
    interpolation: {
      curve,
      midRatioAtHalf: round2(midRatio),
    },
    riggingNote: buildAutoRiggingNote(label, evaluated, note),
  };
}

export function buildPhotoshopPoseExport(
  bundle: RigAssetBundle,
  profile: RigPoseProfile,
  target: ExportTargetPreset
): PhotoshopPoseExport {
  const exportedAt = new Date().toISOString();

  const isFullAdditiveMode =
    bundle.rigDefinition?.hierarchyCompensation !== 'socket_deltas_only';

  if (target.kind === 'head') {
    const viewLabel = HEAD_ANGLE_LABELS[target.ang];
    const axisKeys = getHeadAxisKeys(profile, target.ang, target.axis);
    const keyMap =
      target.extreme === 'zero'
        ? axisKeys.zero || neutralHeadMap()
        : axisKeys[target.extreme];
    const customMap = axisKeys.custom?.[target.extreme] || {};

    const val = target.extreme === 'plus1' ? 1 : target.extreme === 'minus1' ? -1 : 0;
    const poseId = `head-${target.ang}-${target.axis}-${target.extreme}`;
    const extremeBadge = val > 0 ? '+1' : val < 0 ? '-1' : '0';
    const poseTitle = `${viewLabel} · ${target.axis === 'yaw' ? 'Giro Horizontal (Yaw)' : 'Inclinación Vertical (Pitch)'} ${extremeBadge}`;

    const headOrder = getExportHeadZOrder(bundle, profile, target.ang).filter(
      (slot) =>
        bundle.capabilities.availableHeadSlots.length === 0 ||
        bundle.capabilities.availableHeadSlots.includes(slot)
    );
    const activeCustomHead = bundle.capabilities.customSlots.filter(
      (c) => c.axisGroup === 'head' && (c.views === 'all' || c.views.includes(target.ang))
    );
    const bodyOrder = BODY_Z_ORDER.filter(
      (slot) =>
        bundle.capabilities.availableBodySlots.length === 0 ||
        bundle.capabilities.availableBodySlots.includes(slot)
    );
    const activeCustomBody = bundle.capabilities.customSlots.filter(
      (c) => c.axisGroup === 'body' && (c.views === 'all' || c.views.includes(target.ang))
    );
    const rules = resolveEffectiveParentMap(bundle.rigDefinition, target.ang, [
      ...activeCustomHead,
      ...activeCustomBody,
    ]);
    const inputs: Record<string, HierarchicalSlotInput> = {};

    const bodyZeroKeys = getBodyPoseKeys(profile, target.ang).zero || neutralBodyMap();
    const bodyZeroCustom = getBodyPoseKeys(profile, target.ang).custom?.zero || {};
    bodyOrder.forEach((slot) => {
      const k = bodyZeroKeys[slot] || NEUTRAL_TRANSFORM;
      const metaBounds = getBodySlotBoundsInPsd(bundle, slot, target.ang);
      if (!metaBounds) return;
      const localT = {
        dx: k.dx,
        dy: k.dy,
        scaleX: k.scaleX,
        scaleY: k.scaleY,
        rotation: k.rotation,
        pivot9: k.pivot9,
      };
      inputs[slot] = {
        slotId: slot,
        bounds: metaBounds.bounds,
        localTransform: localT,
        baselineParentMatrix: buildPivotMat2D(metaBounds.bounds, localT),
        skipParentLocalTransform:
          !isFullAdditiveMode && !hasCustomParentOverride(bundle.rigDefinition, target.ang, slot),
      };
    });
    activeCustomBody.forEach((cSlot) => {
      const k = bodyZeroCustom[cSlot.id] || { ...NEUTRAL_TRANSFORM, pivot9: cSlot.defaultPivot9 };
      const metaBounds = getCustomSlotBoundsInPsd(bundle, cSlot);
      if (!metaBounds) return;
      inputs[cSlot.id] = {
        slotId: cSlot.id,
        bounds: metaBounds.bounds,
        localTransform: {
          dx: k.dx,
          dy: k.dy,
          scaleX: k.scaleX,
          scaleY: k.scaleY,
          rotation: k.rotation,
          pivot9: k.pivot9,
        },
      };
    });

    const headZeroKeys = axisKeys.zero || neutralHeadMap();
    const headResolvedInfo = headOrder
      .map((slot) => {
        const k = keyMap[slot] || NEUTRAL_TRANSFORM;
        const kz = headZeroKeys[slot] || NEUTRAL_TRANSFORM;
        const metaBounds = getHeadSlotBoundsInPsd(bundle, target.ang, slot);
        if (!metaBounds) return null;
        inputs[slot] = {
          slotId: slot,
          bounds: metaBounds.bounds,
          localTransform: {
            dx: k.dx,
            dy: k.dy,
            scaleX: k.scaleX,
            scaleY: k.scaleY,
            rotation: k.rotation,
            pivot9: k.pivot9,
          },
          baselineParentMatrix: buildPivotMat2D(metaBounds.bounds, {
            dx: kz.dx,
            dy: kz.dy,
            scaleX: kz.scaleX,
            scaleY: kz.scaleY,
            rotation: kz.rotation,
            pivot9: kz.pivot9,
          }),
          skipParentLocalTransform:
            !isFullAdditiveMode && !hasCustomParentOverride(bundle.rigDefinition, target.ang, slot),
        };
        return { slot, k, ...metaBounds };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const customHeadInfo = activeCustomHead
      .map((cSlot) => {
        const k = customMap[cSlot.id] || { ...NEUTRAL_TRANSFORM, pivot9: cSlot.defaultPivot9 };
        const metaBounds = getCustomSlotBoundsInPsd(bundle, cSlot);
        if (!metaBounds) return null;
        inputs[cSlot.id] = {
          slotId: cSlot.id,
          bounds: metaBounds.bounds,
          localTransform: {
            dx: k.dx,
            dy: k.dy,
            scaleX: k.scaleX,
            scaleY: k.scaleY,
            rotation: k.rotation,
            pivot9: k.pivot9,
          },
        };
        return { cSlot, k, ...metaBounds };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const solved = evaluateHierarchyChain(inputs, rules);

    const layers: PhotoshopTransformEntry[] = headResolvedInfo.map((item, idx) =>
      makeTransformEntry(
        item.slot,
        HEAD_SLOT_META[item.slot].label,
        item.internalPath,
        item.psdPath,
        idx + 1,
        item.bounds,
        solved[item.slot]?.effectiveTransform || item.k,
        item.k.curve,
        item.k.midRatio,
        item.k.note || HEAD_SLOT_META[item.slot].tip
      )
    );

    customHeadInfo.forEach((item, idx) => {
      layers.push(
        makeTransformEntry(
          item.cSlot.id,
          `${item.cSlot.label} (Custom)`,
          item.internalPath,
          item.psdPath,
          headOrder.length + idx + 1,
          item.bounds,
          solved[item.cSlot.id]?.effectiveTransform || item.k,
          item.k.curve,
          item.k.midRatio,
          item.k.note
        )
      );
    });

    return {
      schemaVersion: '1.0.0',
      exporter: bundle.rigDefinition.name || 'Rig Studio',
      exportedAt,
      poseId,
      poseTitle,
      characterView: viewLabel,
      axis: target.axis,
      targetValue: val,
      psdCanvas: {
        width: bundle.canvasWidth,
        height: bundle.canvasHeight,
        units: 'px',
        rigCenterOffsetX: bundle.centerOffsetX,
      },
      coordinateNotes:
        'Para aplicar en Photoshop (Ctrl/Cmd+T): selecciona el punto de referencia de 9 cuadros (referencePoint9Grid), ingresa deltaX_px / deltaY_px respecto al punto de referencia original, aplica W = scaleX_pct%, H = scaleY_pct% y Ángulo = rotation_deg (horario).',
      layers,
    };
  }

  if (target.kind === 'body') {
    const bodyAng = target.ang || 'q3';
    const isBodyPitch = target.axis === 'bodyPitch';
    const bodyKeys = isBodyPitch
      ? getBodyPitchKeys(profile, bodyAng)
      : getBodyPoseKeys(profile, bodyAng);
    const keyMap =
      target.extreme === 'zero'
        ? bodyKeys.zero || neutralBodyMap()
        : bodyKeys[target.extreme];
    const customMap = bodyKeys.custom?.[target.extreme] || {};
    const val = target.extreme === 'plus1' ? 1 : target.extreme === 'minus1' ? -1 : 0;
    const bodyOrder = BODY_Z_ORDER.filter(
      (slot) =>
        bundle.capabilities.availableBodySlots.length === 0 ||
        bundle.capabilities.availableBodySlots.includes(slot)
    );
    const headOrder = getExportHeadZOrder(bundle, profile, bodyAng).filter(
      (slot) =>
        bundle.capabilities.availableHeadSlots.length === 0 ||
        bundle.capabilities.availableHeadSlots.includes(slot)
    );
    const activeCustomHead = bundle.capabilities.customSlots.filter(
      (c) => c.axisGroup === 'head' && (c.views === 'all' || c.views.includes(bodyAng))
    );
    const activeCustomBody = bundle.capabilities.customSlots.filter(
      (c) => c.axisGroup === 'body' && (c.views === 'all' || c.views.includes(bodyAng))
    );
    const rules = resolveEffectiveParentMap(bundle.rigDefinition, bodyAng, [
      ...activeCustomHead,
      ...activeCustomBody,
    ]);
    const inputs: Record<string, HierarchicalSlotInput> = {};

    const headZeroKeys = getHeadAxisKeys(profile, bodyAng, 'yaw').zero || neutralHeadMap();
    const headZeroCustom = getHeadAxisKeys(profile, bodyAng, 'yaw').custom?.zero || {};
    headOrder.forEach((slot) => {
      const k = headZeroKeys[slot] || NEUTRAL_TRANSFORM;
      const metaBounds = getHeadSlotBoundsInPsd(bundle, bodyAng, slot);
      if (!metaBounds) return;
      const localT = {
        dx: k.dx,
        dy: k.dy,
        scaleX: k.scaleX,
        scaleY: k.scaleY,
        rotation: k.rotation,
        pivot9: k.pivot9,
      };
      inputs[slot] = {
        slotId: slot,
        bounds: metaBounds.bounds,
        localTransform: localT,
        baselineParentMatrix: buildPivotMat2D(metaBounds.bounds, localT),
        skipParentLocalTransform:
          !isFullAdditiveMode && !hasCustomParentOverride(bundle.rigDefinition, bodyAng, slot),
      };
    });
    activeCustomHead.forEach((cSlot) => {
      const k = headZeroCustom[cSlot.id] || { ...NEUTRAL_TRANSFORM, pivot9: cSlot.defaultPivot9 };
      const metaBounds = getCustomSlotBoundsInPsd(bundle, cSlot);
      if (!metaBounds) return;
      inputs[cSlot.id] = {
        slotId: cSlot.id,
        bounds: metaBounds.bounds,
        localTransform: {
          dx: k.dx,
          dy: k.dy,
          scaleX: k.scaleX,
          scaleY: k.scaleY,
          rotation: k.rotation,
          pivot9: k.pivot9,
        },
      };
    });

    const bodyZeroKeys = bodyKeys.zero || neutralBodyMap();
    const bodyInfo = bodyOrder
      .map((slot) => {
        const k = keyMap[slot] || NEUTRAL_TRANSFORM;
        const kz = bodyZeroKeys[slot] || NEUTRAL_TRANSFORM;
        const metaBounds = getBodySlotBoundsInPsd(bundle, slot, bodyAng);
        if (!metaBounds) return null;
        inputs[slot] = {
          slotId: slot,
          bounds: metaBounds.bounds,
          localTransform: {
            dx: k.dx,
            dy: k.dy,
            scaleX: k.scaleX,
            scaleY: k.scaleY,
            rotation: k.rotation,
            pivot9: k.pivot9,
          },
          baselineParentMatrix: buildPivotMat2D(metaBounds.bounds, {
            dx: kz.dx,
            dy: kz.dy,
            scaleX: kz.scaleX,
            scaleY: kz.scaleY,
            rotation: kz.rotation,
            pivot9: kz.pivot9,
          }),
          skipParentLocalTransform:
            !isFullAdditiveMode && !hasCustomParentOverride(bundle.rigDefinition, bodyAng, slot),
        };
        return { slot, k, ...metaBounds };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const customBodyInfo = activeCustomBody
      .map((cSlot) => {
        const k = customMap[cSlot.id] || { ...NEUTRAL_TRANSFORM, pivot9: cSlot.defaultPivot9 };
        const metaBounds = getCustomSlotBoundsInPsd(bundle, cSlot);
        if (!metaBounds) return null;
        inputs[cSlot.id] = {
          slotId: cSlot.id,
          bounds: metaBounds.bounds,
          localTransform: {
            dx: k.dx,
            dy: k.dy,
            scaleX: k.scaleX,
            scaleY: k.scaleY,
            rotation: k.rotation,
            pivot9: k.pivot9,
          },
        };
        return { cSlot, k, ...metaBounds };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const solved = evaluateHierarchyChain(inputs, rules);

    const layers: PhotoshopTransformEntry[] = bodyInfo.map((item, idx) =>
      makeTransformEntry(
        item.slot,
        BODY_SLOT_META[item.slot].label,
        item.internalPath,
        item.psdPath,
        idx + 1,
        item.bounds,
        solved[item.slot]?.effectiveTransform || item.k,
        item.k.curve,
        item.k.midRatio,
        item.k.note || BODY_SLOT_META[item.slot].tip
      )
    );

    customBodyInfo.forEach((item, idx) => {
      layers.push(
        makeTransformEntry(
          item.cSlot.id,
          `${item.cSlot.label} (Custom)`,
          item.internalPath,
          item.psdPath,
          bodyOrder.length + idx + 1,
          item.bounds,
          solved[item.cSlot.id]?.effectiveTransform || item.k,
          item.k.curve,
          item.k.midRatio,
          item.k.note
        )
      );
    });

    const extremeBadge = val > 0 ? '+1' : val < 0 ? '-1' : '0';
    return {
      schemaVersion: '1.0.0',
      exporter: bundle.rigDefinition.name || 'Rig Studio',
      exportedAt,
      poseId: isBodyPitch
        ? `body-pitch-${bodyAng}-${target.extreme}`
        : `body-pose-${bodyAng}-${target.extreme}`,
      poseTitle: `${HEAD_ANGLE_LABELS[bodyAng]} · ${isBodyPitch ? 'Pitch Corporal' : 'Giro Corporal'} ${extremeBadge}`,
      characterView: HEAD_ANGLE_LABELS[bodyAng],
      axis: isBodyPitch ? 'bodyPitch' : 'body',
      targetValue: val,
      psdCanvas: {
        width: bundle.canvasWidth,
        height: bundle.canvasHeight,
        units: 'px',
        rigCenterOffsetX: bundle.centerOffsetX,
      },
      coordinateNotes: isBodyPitch
        ? 'Valores de Transformación Libre compatibles con Photoshop para cada grupo del cuerpo en inclinación vertical (Pitch Corporal) sobre el lienzo del PSD.'
        : 'Valores de Transformación Libre compatibles con Photoshop para cada grupo del cuerpo (Torso, Sombra, Brazos y Piernas) sobre el lienzo del PSD.',
      layers,
    };
  }

  // Live interpolated snapshot (combines yaw + pitch on current head view + bodyTurn + Parent-Child hierarchy)
  const viewLabel = HEAD_ANGLE_LABELS[target.ang];
  const yawKeys = getHeadAxisKeys(profile, target.ang, 'yaw');
  const pitchKeys = getHeadAxisKeys(profile, target.ang, 'pitch');
  const headOrder = getExportHeadZOrder(bundle, profile, target.ang).filter(
    (slot) =>
      bundle.capabilities.availableHeadSlots.length === 0 ||
      bundle.capabilities.availableHeadSlots.includes(slot)
  );
  const liveBodyKeys = getBodyPoseKeys(profile, target.ang);
  const liveBodyPitchKeys = getBodyPitchKeys(profile, target.ang);
  const liveBodyPitch = target.bodyPitch ?? 0;
  const bodyOrder = BODY_Z_ORDER.filter(
    (slot) =>
      bundle.capabilities.availableBodySlots.length === 0 ||
      bundle.capabilities.availableBodySlots.includes(slot)
  );
  const activeCustomHead = bundle.capabilities.customSlots.filter(
    (c) => c.axisGroup === 'head' && (c.views === 'all' || c.views.includes(target.ang))
  );
  const activeCustomBody = bundle.capabilities.customSlots.filter(
    (c) => c.axisGroup === 'body' && (c.views === 'all' || c.views.includes(target.ang))
  );

  const liveRules = resolveEffectiveParentMap(bundle.rigDefinition, target.ang, [
    ...activeCustomHead,
    ...activeCustomBody,
  ]);
  const liveInputs: Record<string, HierarchicalSlotInput> = {};

  const headLiveInfo = headOrder
    .map((slot) => {
      const axes = evaluateHeadSlotAxes(slot, target.yaw, target.pitch, yawKeys, pitchKeys);
      const ev = axes.combined;
      const zeroAxes = evaluateHeadSlotAxes(slot, 0, 0, yawKeys, pitchKeys);
      const metaBounds = getHeadSlotBoundsInPsd(bundle, target.ang, slot);
      if (!metaBounds) return null;
      liveInputs[slot] = {
        slotId: slot,
        bounds: metaBounds.bounds,
        localTransform: ev,
        localMatrixOverride: buildDualAxisMat2D(metaBounds.bounds, axes.yawT, axes.pitchT),
        baselineParentMatrix: buildDualAxisMat2D(metaBounds.bounds, zeroAxes.yawT, zeroAxes.pitchT),
        skipParentLocalTransform:
          !isFullAdditiveMode && !hasCustomParentOverride(bundle.rigDefinition, target.ang, slot),
      };
      return { slot, ev, ...metaBounds };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const customHeadLiveInfo = activeCustomHead
    .map((cSlot) => {
      const axes = evaluateCustomHeadSlotAxes(
        cSlot.id,
        target.yaw,
        target.pitch,
        yawKeys.custom,
        pitchKeys.custom,
        cSlot.defaultPivot9
      );
      const ev = axes.combined;
      const metaBounds = getCustomSlotBoundsInPsd(bundle, cSlot);
      if (!metaBounds) return null;
      liveInputs[cSlot.id] = {
        slotId: cSlot.id,
        bounds: metaBounds.bounds,
        localTransform: ev,
        localMatrixOverride: buildDualAxisMat2D(metaBounds.bounds, axes.yawT, axes.pitchT),
      };
      return { cSlot, ev, ...metaBounds };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const bodyLiveInfo = bodyOrder
    .map((slot) => {
      const axes = evaluateBodySlotAxes(
        slot,
        target.bodyTurn,
        liveBodyPitch,
        liveBodyKeys,
        liveBodyPitchKeys
      );
      const ev = axes.combined;
      const zeroAxes = evaluateBodySlotAxes(slot, 0, 0, liveBodyKeys, liveBodyPitchKeys);
      const metaBounds = getBodySlotBoundsInPsd(bundle, slot, target.ang);
      if (!metaBounds) return null;
      liveInputs[slot] = {
        slotId: slot,
        bounds: metaBounds.bounds,
        localTransform: ev,
        localMatrixOverride: buildDualAxisMat2D(metaBounds.bounds, axes.turnT, axes.pitchT),
        baselineParentMatrix: buildDualAxisMat2D(metaBounds.bounds, zeroAxes.turnT, zeroAxes.pitchT),
        skipParentLocalTransform:
          !isFullAdditiveMode && !hasCustomParentOverride(bundle.rigDefinition, target.ang, slot),
      };
      return { slot, ev, ...metaBounds };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const customBodyLiveInfo = activeCustomBody
    .map((cSlot) => {
      const axes = evaluateCustomBodySlotAxes(
        cSlot.id,
        target.bodyTurn,
        liveBodyPitch,
        liveBodyKeys.custom,
        liveBodyPitchKeys.custom,
        cSlot.defaultPivot9
      );
      const ev = axes.combined;
      const metaBounds = getCustomSlotBoundsInPsd(bundle, cSlot);
      if (!metaBounds) return null;
      liveInputs[cSlot.id] = {
        slotId: cSlot.id,
        bounds: metaBounds.bounds,
        localTransform: ev,
        localMatrixOverride: buildDualAxisMat2D(metaBounds.bounds, axes.turnT, axes.pitchT),
      };
      return { cSlot, ev, ...metaBounds };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const liveSolved = evaluateHierarchyChain(liveInputs, liveRules);

  const headLayers: PhotoshopTransformEntry[] = headLiveInfo.map((item, idx) =>
    makeTransformEntry(
      item.slot,
      HEAD_SLOT_META[item.slot].label,
      item.internalPath,
      item.psdPath,
      idx + 1,
      item.bounds,
      liveSolved[item.slot]?.effectiveTransform || item.ev,
      'smoothstep',
      0.5
    )
  );

  customHeadLiveInfo.forEach((item, idx) => {
    headLayers.push(
      makeTransformEntry(
        item.cSlot.id,
        `${item.cSlot.label} (Custom)`,
        item.internalPath,
        item.psdPath,
        headOrder.length + idx + 1,
        item.bounds,
        liveSolved[item.cSlot.id]?.effectiveTransform || item.ev,
        'smoothstep',
        0.5
      )
    );
  });

  const bodyLayers: PhotoshopTransformEntry[] = bodyLiveInfo.map((item, idx) =>
    makeTransformEntry(
      item.slot,
      BODY_SLOT_META[item.slot].label,
      item.internalPath,
      item.psdPath,
      headLayers.length + idx + 1,
      item.bounds,
      liveSolved[item.slot]?.effectiveTransform || item.ev,
      'smoothstep',
      0.5
    )
  );

  customBodyLiveInfo.forEach((item, idx) => {
    bodyLayers.push(
      makeTransformEntry(
        item.cSlot.id,
        `${item.cSlot.label} (Custom)`,
        item.internalPath,
        item.psdPath,
        headLayers.length + bodyOrder.length + idx + 1,
        item.bounds,
        liveSolved[item.cSlot.id]?.effectiveTransform || item.ev,
        'smoothstep',
        0.5
      )
    );
  });

  const primaryAxis: PoseAxis =
    Math.abs(liveBodyPitch) >
    Math.max(Math.abs(target.bodyTurn), Math.abs(target.yaw), Math.abs(target.pitch))
      ? 'bodyPitch'
      : Math.abs(target.bodyTurn) > Math.max(Math.abs(target.yaw), Math.abs(target.pitch))
        ? 'body'
        : Math.abs(target.pitch) > Math.abs(target.yaw)
          ? 'pitch'
          : 'yaw';

  return {
    schemaVersion: '1.0.0',
    exporter: bundle.rigDefinition.name || 'Rig Studio',
    exportedAt,
    poseId: `live-snapshot-${target.ang}`,
    poseTitle: `Pose Interpolada Actual (${viewLabel} · Yaw ${round2(target.yaw)} / Pitch ${round2(target.pitch)} / Body ${round2(target.bodyTurn)} / BodyPitch ${round2(liveBodyPitch)})`,
    characterView: viewLabel,
    axis: primaryAxis,
    targetValue: round2(
      primaryAxis === 'bodyPitch'
        ? liveBodyPitch
        : primaryAxis === 'body'
          ? target.bodyTurn
          : primaryAxis === 'pitch'
            ? target.pitch
            : target.yaw
    ),
    psdCanvas: {
      width: bundle.canvasWidth,
      height: bundle.canvasHeight,
      units: 'px',
      rigCenterOffsetX: bundle.centerOffsetX,
    },
    coordinateNotes:
      'Instantánea interpolada combinando giro horizontal (Yaw), inclinación vertical (Pitch) y pose corporal en coordenadas exactas del PSD.',
    layers: [...headLayers, ...bodyLayers],
  };
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
