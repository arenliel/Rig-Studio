import {
  BODY_SLOT_META,
  getHeadAxisKeys,
  HEAD_ANGLE_LABELS,
  HEAD_SLOT_META,
} from './defaultProfiles';
import { getEffectiveHeadZOrder } from './renderer';
import {
  computeTransformedBounds,
  evaluateBodySlot,
  evaluateHeadSlot,
  getPivotPointPx,
  PIVOT_LABELS,
  pivotLocalFraction,
} from './interpolation';
import type {
  BodySlotId,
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
  | { kind: 'body'; extreme: KeyExtreme }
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
  const unshiftX = -bundle.centerOffsetX; // restore exact PSD X coordinates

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
  slot: BodySlotId
): { bounds: LayerBounds; internalPath: string; psdPath: string | null } {
  const pathMap: Record<BodySlotId, string> = {
    torso: 'Body/Torso/Base',
    torsoShadow: 'Body/Torso/Shadow',
    armRight: 'Body/Right-Arm-Behind/Resting-Down-0°',
    armLeft: 'Body/Left-Arm-Front/Palm-Up-45°',
    legs: 'Body/Legs-S',
    neckBody: 'Aren/Neck/Shirt-Front',
  };

  const internalPath = pathMap[slot];
  const node = bundle.nodes[internalPath];
  const unshiftX = -bundle.centerOffsetX;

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
    const keyMap = getHeadAxisKeys(profile, target.ang, target.axis)[target.extreme];

    const val = target.extreme === 'plus1' ? 1 : -1;
    const poseId = `head-${target.ang}-${target.axis}-${target.extreme}`;
    const poseTitle = `${viewLabel} · ${target.axis === 'yaw' ? 'Giro Horizontal (Yaw)' : 'Inclinación Vertical (Pitch)'} ${val > 0 ? '+1' : '-1'}`;

    const headOrder = getExportHeadZOrder(bundle, profile, target.ang);
    const layers: PhotoshopTransformEntry[] = headOrder.map((slot, idx) => {
      const k = keyMap[slot];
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

    return {
      schemaVersion: '1.0.0',
      exporter: 'Aren Rig Studio',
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
    const keyMap = profile.bodyPose[target.extreme];
    const val = target.extreme === 'plus1' ? 1 : -1;
    const layers: PhotoshopTransformEntry[] = BODY_Z_ORDER.map((slot, idx) => {
      const k = keyMap[slot];
      const { bounds, internalPath, psdPath } = getBodySlotBoundsInPsd(bundle, slot);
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

    return {
      schemaVersion: '1.0.0',
      exporter: 'Aren Rig Studio',
      exportedAt,
      poseId: `body-pose-${target.extreme}`,
      poseTitle: `Cuerpo Completo · Giro Corporal ${val > 0 ? '+1' : '-1'}`,
      characterView: 'Full Body',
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
  const headOrder = getExportHeadZOrder(bundle, profile, target.ang);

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

  const bodyLayers: PhotoshopTransformEntry[] = BODY_Z_ORDER.map((slot, idx) => {
    const ev = evaluateBodySlot(slot, target.bodyTurn, profile.bodyPose);
    const { bounds, internalPath, psdPath } = getBodySlotBoundsInPsd(bundle, slot);
    return makeTransformEntry(
      slot,
      BODY_SLOT_META[slot].label,
      internalPath,
      psdPath,
      headOrder.length + idx + 1,
      bounds,
      ev,
      'smoothstep',
      0.5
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
    exporter: 'Aren Rig Studio',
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
