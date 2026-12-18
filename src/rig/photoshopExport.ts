import {
  BODY_SLOT_META,
  getBodyPoseKeys,
  getHeadAxisKeys,
  HEAD_ANGLE_LABELS,
  HEAD_SLOT_META,
  neutralBodyMap,
  neutralHeadMap,
} from './defaultProfiles';
import { getEffectiveHeadZOrder } from './renderer';
import {
  computeTransformedBounds,
  evaluateBodySlot,
  evaluateCustomBodySlot,
  evaluateCustomHeadSlot,
  evaluateHeadSlot,
  getPivotPointPx,
  NEUTRAL_TRANSFORM,
  PIVOT_LABELS,
  pivotLocalFraction,
} from './interpolation';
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
  | { kind: 'body'; ang?: HeadAngle; extreme: KeyExtreme }
  | { kind: 'live'; ang: HeadAngle; yaw: number; pitch: number; bodyTurn: number };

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
): { bounds: LayerBounds; internalPath: string; psdPath: string | null } {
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
  const pathMap: Record<HeadSlotId, string> = {
    backHair: `${pfx}/Back-Hair`,
    farEar: `${pfx}/Right-Ear`,
    headBase: `${pfx}/Head-Base`,
    frontHair: `${pfx}/Front-Hair`,
    middleLock: `${pfx}/Middle-Lock`,
    nearEar: `${pfx}/Left-Ear`,
    faceGroup: `${pfx}/Face/Resting-Mouth/Neutral`,
    nose: `${pfx}/Face/Nose`,
    farEye: `${pfx}/Face/Eyes/Open/Right/Base`,
    nearEye: `${pfx}/Face/Eyes/Open/Left/Base`,
    farBrow: `${pfx}/Face/Eyebrows/Neutral/Right`,
    nearBrow: `${pfx}/Face/Eyebrows/Neutral/Left`,
    neck: `${pfx}/Neck/Base/Color`,
  };

  const internalPath = pathMap[slot];
  const node = bundle.nodes[internalPath];
  const unshiftX = -(bundle.rigDefinition?.viewAnchors?.centerOffsetX ?? bundle.centerOffsetX); // restore exact PSD X coordinates

  if (!node) {
    return {
      bounds: { x: 0, y: 0, w: 100, h: 100 },
      internalPath,
      psdPath: bundle.slotMap[internalPath] || null,
    };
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
): { bounds: LayerBounds; internalPath: string; psdPath: string | null } {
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
  const pathMap: Record<BodySlotId, string[]> = {
    torso: [`${pfx}/Body/Torso/Base`, 'Body/Torso/Base'],
    torsoShadow: [`${pfx}/Body/Torso/Shadow`, 'Body/Torso/Shadow'],
    armRight: [`${pfx}/Body/Right-Arm-Behind/Resting-Down-0°`, 'Body/Right-Arm-Behind/Resting-Down-0°'],
    armLeft: [`${pfx}/Body/Left-Arm-Front/Palm-Up-45°`, 'Body/Left-Arm-Front/Palm-Up-45°'],
    legs: [`${pfx}/${legsSharedPath}`, legsSharedPath, 'Body/Legs-S', 'Body/Legs-F'],
    neckBody: [`${pfx}/Neck/Shirt-Front`, 'Shared/Neck/Shirt-Front', 'Aren/Neck/Shirt-Front'],
  };

  const candidates = pathMap[slot];
  const internalPath = candidates.find((p) => Boolean(bundle.nodes[p])) || candidates[candidates.length - 1];
  const node = bundle.nodes[internalPath];
  const unshiftX = -(bundle.rigDefinition?.viewAnchors?.centerOffsetX ?? bundle.centerOffsetX);

  if (!node) {
    return {
      bounds: { x: 0, y: 0, w: 100, h: 100 },
      internalPath,
      psdPath: bundle.slotMap[internalPath] || null,
    };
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
): { bounds: LayerBounds; internalPath: string; psdPath: string | null } {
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
    return {
      bounds: { x: 0, y: 0, w: 100, h: 100 },
      internalPath: `Custom/${slotDef.id}`,
      psdPath: paths[0] || null,
    };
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
    const layers: PhotoshopTransformEntry[] = headOrder.map((slot, idx) => {
      const k = keyMap[slot] || NEUTRAL_TRANSFORM;
      const { bounds, internalPath, psdPath } = getHeadSlotBoundsInPsd(bundle, target.ang, slot);
      return makeTransformEntry(
        slot,
        HEAD_SLOT_META[slot].label,
        internalPath,
        psdPath,
        idx + 1,
        bounds,
        {
          dx: k.dx,
          dy: k.dy,
          scaleX: k.scaleX,
          scaleY: k.scaleY,
          rotation: k.rotation,
          pivot9: k.pivot9,
        },
        k.curve,
        k.midRatio,
        k.note || HEAD_SLOT_META[slot].tip
      );
    });

    const activeCustomHead = bundle.capabilities.customSlots.filter(
      (c) => c.axisGroup === 'head' && (c.views === 'all' || c.views.includes(target.ang))
    );
    activeCustomHead.forEach((cSlot, idx) => {
      const k = customMap[cSlot.id] || { ...NEUTRAL_TRANSFORM, pivot9: cSlot.defaultPivot9 };
      const { bounds, internalPath, psdPath } = getCustomSlotBoundsInPsd(bundle, cSlot);
      layers.push(
        makeTransformEntry(
          cSlot.id,
          `${cSlot.label} (Custom)`,
          internalPath,
          psdPath,
          headOrder.length + idx + 1,
          bounds,
          {
            dx: k.dx,
            dy: k.dy,
            scaleX: k.scaleX,
            scaleY: k.scaleY,
            rotation: k.rotation,
            pivot9: k.pivot9,
          },
          k.curve,
          k.midRatio,
          k.note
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
    const bodyKeys = getBodyPoseKeys(profile, bodyAng);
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
    const layers: PhotoshopTransformEntry[] = bodyOrder.map((slot, idx) => {
      const k = keyMap[slot] || NEUTRAL_TRANSFORM;
      const { bounds, internalPath, psdPath } = getBodySlotBoundsInPsd(bundle, slot, bodyAng);
      return makeTransformEntry(
        slot,
        BODY_SLOT_META[slot].label,
        internalPath,
        psdPath,
        idx + 1,
        bounds,
        {
          dx: k.dx,
          dy: k.dy,
          scaleX: k.scaleX,
          scaleY: k.scaleY,
          rotation: k.rotation,
          pivot9: k.pivot9,
        },
        k.curve,
        k.midRatio,
        k.note || BODY_SLOT_META[slot].tip
      );
    });

    const activeCustomBody = bundle.capabilities.customSlots.filter(
      (c) => c.axisGroup === 'body' && (c.views === 'all' || c.views.includes(bodyAng))
    );
    activeCustomBody.forEach((cSlot, idx) => {
      const k = customMap[cSlot.id] || { ...NEUTRAL_TRANSFORM, pivot9: cSlot.defaultPivot9 };
      const { bounds, internalPath, psdPath } = getCustomSlotBoundsInPsd(bundle, cSlot);
      layers.push(
        makeTransformEntry(
          cSlot.id,
          `${cSlot.label} (Custom)`,
          internalPath,
          psdPath,
          bodyOrder.length + idx + 1,
          bounds,
          {
            dx: k.dx,
            dy: k.dy,
            scaleX: k.scaleX,
            scaleY: k.scaleY,
            rotation: k.rotation,
            pivot9: k.pivot9,
          },
          k.curve,
          k.midRatio,
          k.note
        )
      );
    });

    const extremeBadge = val > 0 ? '+1' : val < 0 ? '-1' : '0';
    return {
      schemaVersion: '1.0.0',
      exporter: bundle.rigDefinition.name || 'Rig Studio',
      exportedAt,
      poseId: `body-pose-${bodyAng}-${target.extreme}`,
      poseTitle: `${HEAD_ANGLE_LABELS[bodyAng]} · Giro Corporal ${extremeBadge}`,
      characterView: HEAD_ANGLE_LABELS[bodyAng],
      axis: 'body',
      targetValue: val,
      psdCanvas: {
        width: bundle.canvasWidth,
        height: bundle.canvasHeight,
        units: 'px',
        rigCenterOffsetX: bundle.centerOffsetX,
      },
      coordinateNotes:
        'Valores de Transformación Libre compatibles con Photoshop para cada grupo del cuerpo (Torso, Sombra, Brazos y Piernas) sobre el lienzo del PSD.',
      layers,
    };
  }

  // Live interpolated snapshot (combines yaw + pitch on current head view + bodyTurn)
  const viewLabel = HEAD_ANGLE_LABELS[target.ang];
  const yawKeys = getHeadAxisKeys(profile, target.ang, 'yaw');
  const pitchKeys = getHeadAxisKeys(profile, target.ang, 'pitch');
  const headOrder = getExportHeadZOrder(bundle, profile, target.ang).filter(
    (slot) =>
      bundle.capabilities.availableHeadSlots.length === 0 ||
      bundle.capabilities.availableHeadSlots.includes(slot)
  );

  const headLayers: PhotoshopTransformEntry[] = headOrder.map((slot, idx) => {
    const ev = evaluateHeadSlot(slot, target.yaw, target.pitch, yawKeys, pitchKeys);
    const { bounds, internalPath, psdPath } = getHeadSlotBoundsInPsd(bundle, target.ang, slot);
    return makeTransformEntry(
      slot,
      HEAD_SLOT_META[slot].label,
      internalPath,
      psdPath,
      idx + 1,
      bounds,
      ev,
      'smoothstep',
      0.5
    );
  });

  const activeCustomHead = bundle.capabilities.customSlots.filter(
    (c) => c.axisGroup === 'head' && (c.views === 'all' || c.views.includes(target.ang))
  );
  activeCustomHead.forEach((cSlot, idx) => {
    const ev = evaluateCustomHeadSlot(
      cSlot.id,
      target.yaw,
      target.pitch,
      yawKeys.custom,
      pitchKeys.custom,
      cSlot.defaultPivot9
    );
    const { bounds, internalPath, psdPath } = getCustomSlotBoundsInPsd(bundle, cSlot);
    headLayers.push(
      makeTransformEntry(
        cSlot.id,
        `${cSlot.label} (Custom)`,
        internalPath,
        psdPath,
        headOrder.length + idx + 1,
        bounds,
        ev,
        'smoothstep',
        0.5
      )
    );
  });

  const liveBodyKeys = getBodyPoseKeys(profile, target.ang);
  const bodyOrder = BODY_Z_ORDER.filter(
    (slot) =>
      bundle.capabilities.availableBodySlots.length === 0 ||
      bundle.capabilities.availableBodySlots.includes(slot)
  );
  const bodyLayers: PhotoshopTransformEntry[] = bodyOrder.map((slot, idx) => {
    const ev = evaluateBodySlot(slot, target.bodyTurn, liveBodyKeys);
    const { bounds, internalPath, psdPath } = getBodySlotBoundsInPsd(bundle, slot, target.ang);
    return makeTransformEntry(
      slot,
      BODY_SLOT_META[slot].label,
      internalPath,
      psdPath,
      headLayers.length + idx + 1,
      bounds,
      ev,
      'smoothstep',
      0.5
    );
  });

  const activeCustomBody = bundle.capabilities.customSlots.filter(
    (c) => c.axisGroup === 'body' && (c.views === 'all' || c.views.includes(target.ang))
  );
  activeCustomBody.forEach((cSlot, idx) => {
    const ev = evaluateCustomBodySlot(
      cSlot.id,
      target.bodyTurn,
      liveBodyKeys.custom,
      cSlot.defaultPivot9
    );
    const { bounds, internalPath, psdPath } = getCustomSlotBoundsInPsd(bundle, cSlot);
    bodyLayers.push(
      makeTransformEntry(
        cSlot.id,
        `${cSlot.label} (Custom)`,
        internalPath,
        psdPath,
        headLayers.length + bodyOrder.length + idx + 1,
        bounds,
        ev,
        'smoothstep',
        0.5
      )
    );
  });

  const primaryAxis: PoseAxis =
    Math.abs(target.bodyTurn) > Math.max(Math.abs(target.yaw), Math.abs(target.pitch))
      ? 'body'
      : Math.abs(target.pitch) > Math.abs(target.yaw)
        ? 'pitch'
        : 'yaw';

  return {
    schemaVersion: '1.0.0',
    exporter: bundle.rigDefinition.name || 'Rig Studio',
    exportedAt,
    poseId: `live-snapshot-${target.ang}`,
    poseTitle: `Pose Interpolada Actual (${viewLabel} · Yaw ${round2(target.yaw)} / Pitch ${round2(target.pitch)} / Body ${round2(target.bodyTurn)})`,
    characterView: viewLabel,
    axis: primaryAxis,
    targetValue: round2(
      primaryAxis === 'body' ? target.bodyTurn : primaryAxis === 'pitch' ? target.pitch : target.yaw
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
  URL.revokeObjectURL(url);
}
