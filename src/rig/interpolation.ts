import type {
  BodyKeyMap,
  BodySlotId,
  HeadKeyMap,
  HeadSlotId,
  InterpCurve,
  LayerBounds,
  LayerKeyTransform,
  Pivot9,
} from '../types/rig';

export const PIVOT_LABELS: Record<Pivot9, string> = {
  'top-left': 'Superior Izq',
  'top-center': 'Superior Centro',
  'top-right': 'Superior Der',
  'middle-left': 'Centro Izq',
  'middle-center': 'Centro',
  'middle-right': 'Centro Der',
  'bottom-left': 'Inferior Izq',
  'bottom-center': 'Inferior Centro',
  'bottom-right': 'Inferior Der',
};

export function pivotLocalFraction(pivot9: Pivot9): { fx: number; fy: number } {
  const fx = pivot9.endsWith('left') ? 0 : pivot9.endsWith('right') ? 1 : 0.5;
  const fy = pivot9.startsWith('top') ? 0 : pivot9.startsWith('bottom') ? 1 : 0.5;
  return { fx, fy };
}

export function getPivotPointPx(bounds: LayerBounds, pivot9: Pivot9): { x: number; y: number } {
  const { fx, fy } = pivotLocalFraction(pivot9);
  return {
    x: bounds.x + bounds.w * fx,
    y: bounds.y + bounds.h * fy,
  };
}

/**
 * Evaluates a normalized curve t in [0, 1] for a given InterpCurve and midRatio.
 */
export function evaluateCurve(t: number, curve: InterpCurve, midRatio = 0.5): number {
  const clamped = Math.max(0, Math.min(1, t));
  switch (curve) {
    case 'smoothstep':
      return clamped * clamped * (3 - 2 * clamped);
    case 'easeOut':
      return 1 - Math.pow(1 - clamped, 2.2);
    case 'twoStage': {
      // Piece-wise linear with customizable breakpoint at t = 0.5 ("sweet spot")
      const mr = Math.max(0.05, Math.min(0.95, midRatio));
      if (clamped <= 0.5) {
        return (clamped / 0.5) * mr;
      }
      return mr + ((clamped - 0.5) / 0.5) * (1 - mr);
    }
    case 'linear':
    default:
      return clamped;
  }
}

export interface EvaluatedTransform {
  dx: number;
  dy: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  pivot9: Pivot9;
}

export const IDENTITY_TRANSFORM: EvaluatedTransform = {
  dx: 0,
  dy: 0,
  scaleX: 1,
  scaleY: 1,
  rotation: 0,
  pivot9: 'middle-center',
};

export const NEUTRAL_TRANSFORM: LayerKeyTransform = {
  dx: 0,
  dy: 0,
  scaleX: 1,
  scaleY: 1,
  rotation: 0,
  pivot9: 'middle-center',
  curve: 'smoothstep',
  midRatio: 0.5,
  note: '',
};

/**
 * Interpolates a single axis value v in [-1, 1] between `zero` (default identity)
 * and either `minus1` or `plus1`.
 */
export function interpolateKeyTransform(
  v: number,
  minus1: LayerKeyTransform,
  plus1: LayerKeyTransform,
  zero?: LayerKeyTransform
): EvaluatedTransform {
  const z = zero || NEUTRAL_TRANSFORM;
  if (Math.abs(v) < 1e-4) {
    return {
      dx: z.dx,
      dy: z.dy,
      scaleX: z.scaleX,
      scaleY: z.scaleY,
      rotation: z.rotation,
      pivot9: z.pivot9,
    };
  }

  const key = v >= 0 ? plus1 : minus1;
  const k = evaluateCurve(Math.abs(v), key.curve, key.midRatio);

  return {
    dx: z.dx + (key.dx - z.dx) * k,
    dy: z.dy + (key.dy - z.dy) * k,
    scaleX: z.scaleX + (key.scaleX - z.scaleX) * k,
    scaleY: z.scaleY + (key.scaleY - z.scaleY) * k,
    rotation: z.rotation + (key.rotation - z.rotation) * k,
    pivot9: key.pivot9,
  };
}

/**
 * Combines yaw and pitch evaluated transforms cleanly on the same layer.
 */
export function combineEvaluatedTransforms(
  yawVal: number,
  yawT: EvaluatedTransform,
  pitchVal: number,
  pitchT: EvaluatedTransform
): EvaluatedTransform {
  const yawActive = Math.abs(yawVal) >= 0.01;
  const pitchActive = Math.abs(pitchVal) >= 0.01;
  const pitchNonNeutral =
    Math.abs(pitchT.dx) > 0.01 ||
    Math.abs(pitchT.dy) > 0.01 ||
    Math.abs(pitchT.scaleX - 1) > 0.001 ||
    Math.abs(pitchT.scaleY - 1) > 0.001 ||
    Math.abs(pitchT.rotation) > 0.01;
  const yawNonNeutral =
    Math.abs(yawT.dx) > 0.01 ||
    Math.abs(yawT.dy) > 0.01 ||
    Math.abs(yawT.scaleX - 1) > 0.001 ||
    Math.abs(yawT.scaleY - 1) > 0.001 ||
    Math.abs(yawT.rotation) > 0.01;

  const pivot9 =
    yawActive && !pitchActive
      ? yawT.pivot9
      : pitchActive && !yawActive
        ? pitchT.pivot9
        : !yawActive && !pitchActive && pitchNonNeutral && !yawNonNeutral
          ? pitchT.pivot9
          : Math.abs(yawVal) >= Math.abs(pitchVal)
            ? yawT.pivot9
            : pitchT.pivot9;

  return {
    dx: yawT.dx + pitchT.dx,
    dy: yawT.dy + pitchT.dy,
    scaleX: yawT.scaleX * pitchT.scaleX,
    scaleY: yawT.scaleY * pitchT.scaleY,
    rotation: yawT.rotation + pitchT.rotation,
    pivot9,
  };
}

export interface DualAxisEvaluatedTransform {
  yawT: EvaluatedTransform;
  pitchT: EvaluatedTransform;
  combined: EvaluatedTransform;
}

export function evaluateHeadSlotAxes(
  slot: HeadSlotId,
  yaw: number,
  pitch: number,
  yawKeys: { minus1: HeadKeyMap; zero?: HeadKeyMap; plus1: HeadKeyMap },
  pitchKeys: { minus1: HeadKeyMap; zero?: HeadKeyMap; plus1: HeadKeyMap }
): DualAxisEvaluatedTransform {
  const yawT = interpolateKeyTransform(
    yaw,
    yawKeys.minus1[slot] || NEUTRAL_TRANSFORM,
    yawKeys.plus1[slot] || NEUTRAL_TRANSFORM,
    yawKeys.zero?.[slot]
  );
  const pitchT = interpolateKeyTransform(
    pitch,
    pitchKeys.minus1[slot] || NEUTRAL_TRANSFORM,
    pitchKeys.plus1[slot] || NEUTRAL_TRANSFORM,
    pitchKeys.zero?.[slot]
  );
  return {
    yawT,
    pitchT,
    combined: combineEvaluatedTransforms(yaw, yawT, pitch, pitchT),
  };
}

export function evaluateHeadSlot(
  slot: HeadSlotId,
  yaw: number,
  pitch: number,
  yawKeys: { minus1: HeadKeyMap; zero?: HeadKeyMap; plus1: HeadKeyMap },
  pitchKeys: { minus1: HeadKeyMap; zero?: HeadKeyMap; plus1: HeadKeyMap }
): EvaluatedTransform {
  return evaluateHeadSlotAxes(slot, yaw, pitch, yawKeys, pitchKeys).combined;
}

export function evaluateBodySlot(
  slot: BodySlotId,
  bodyTurn: number,
  bodyKeys: { minus1: BodyKeyMap; zero?: BodyKeyMap; plus1: BodyKeyMap }
): EvaluatedTransform {
  return interpolateKeyTransform(
    bodyTurn,
    bodyKeys.minus1[slot] || NEUTRAL_TRANSFORM,
    bodyKeys.plus1[slot] || NEUTRAL_TRANSFORM,
    bodyKeys.zero?.[slot]
  );
}

export function evaluateCustomHeadSlotAxes(
  slotId: string,
  yaw: number,
  pitch: number,
  yawCustom?: {
    minus1?: Record<string, LayerKeyTransform>;
    zero?: Record<string, LayerKeyTransform>;
    plus1?: Record<string, LayerKeyTransform>;
  },
  pitchCustom?: {
    minus1?: Record<string, LayerKeyTransform>;
    zero?: Record<string, LayerKeyTransform>;
    plus1?: Record<string, LayerKeyTransform>;
  },
  fallbackPivot: Pivot9 = 'middle-center'
): DualAxisEvaluatedTransform {
  const defT = { ...NEUTRAL_TRANSFORM, pivot9: fallbackPivot };
  const yawT = interpolateKeyTransform(
    yaw,
    yawCustom?.minus1?.[slotId] || defT,
    yawCustom?.plus1?.[slotId] || defT,
    yawCustom?.zero?.[slotId] || defT
  );
  const pitchT = interpolateKeyTransform(
    pitch,
    pitchCustom?.minus1?.[slotId] || defT,
    pitchCustom?.plus1?.[slotId] || defT,
    pitchCustom?.zero?.[slotId] || defT
  );
  return {
    yawT,
    pitchT,
    combined: combineEvaluatedTransforms(yaw, yawT, pitch, pitchT),
  };
}

export function evaluateCustomHeadSlot(
  slotId: string,
  yaw: number,
  pitch: number,
  yawCustom?: {
    minus1?: Record<string, LayerKeyTransform>;
    zero?: Record<string, LayerKeyTransform>;
    plus1?: Record<string, LayerKeyTransform>;
  },
  pitchCustom?: {
    minus1?: Record<string, LayerKeyTransform>;
    zero?: Record<string, LayerKeyTransform>;
    plus1?: Record<string, LayerKeyTransform>;
  },
  fallbackPivot: Pivot9 = 'middle-center'
): EvaluatedTransform {
  return evaluateCustomHeadSlotAxes(slotId, yaw, pitch, yawCustom, pitchCustom, fallbackPivot).combined;
}

export function evaluateCustomBodySlot(
  slotId: string,
  bodyTurn: number,
  bodyCustom?: {
    minus1?: Record<string, LayerKeyTransform>;
    zero?: Record<string, LayerKeyTransform>;
    plus1?: Record<string, LayerKeyTransform>;
  },
  fallbackPivot: Pivot9 = 'middle-center'
): EvaluatedTransform {
  const defT = { ...NEUTRAL_TRANSFORM, pivot9: fallbackPivot };
  return interpolateKeyTransform(
    bodyTurn,
    bodyCustom?.minus1?.[slotId] || defT,
    bodyCustom?.plus1?.[slotId] || defT,
    bodyCustom?.zero?.[slotId] || defT
  );
}

export interface DualAxisBodyTransform {
  turnT: EvaluatedTransform;
  pitchT: EvaluatedTransform;
  combined: EvaluatedTransform;
}

export function evaluateBodySlotAxes(
  slot: BodySlotId,
  bodyTurn: number,
  bodyPitch: number,
  turnKeys: { minus1: BodyKeyMap; zero?: BodyKeyMap; plus1: BodyKeyMap },
  pitchKeys?: { minus1: BodyKeyMap; zero?: BodyKeyMap; plus1: BodyKeyMap }
): DualAxisBodyTransform {
  const turnT = evaluateBodySlot(slot, bodyTurn, turnKeys);
  const pitchT =
    pitchKeys && Math.abs(bodyPitch) >= 1e-4
      ? evaluateBodySlot(slot, bodyPitch, pitchKeys)
      : { ...IDENTITY_TRANSFORM, pivot9: turnT.pivot9 };
  return {
    turnT,
    pitchT,
    combined:
      pitchKeys && Math.abs(bodyPitch) >= 1e-4
        ? combineEvaluatedTransforms(bodyTurn, turnT, bodyPitch, pitchT)
        : turnT,
  };
}

export function evaluateCustomBodySlotAxes(
  slotId: string,
  bodyTurn: number,
  bodyPitch: number,
  turnCustom?: {
    minus1?: Record<string, LayerKeyTransform>;
    zero?: Record<string, LayerKeyTransform>;
    plus1?: Record<string, LayerKeyTransform>;
  },
  pitchCustom?: {
    minus1?: Record<string, LayerKeyTransform>;
    zero?: Record<string, LayerKeyTransform>;
    plus1?: Record<string, LayerKeyTransform>;
  },
  fallbackPivot: Pivot9 = 'middle-center'
): DualAxisBodyTransform {
  const turnT = evaluateCustomBodySlot(slotId, bodyTurn, turnCustom, fallbackPivot);
  const pitchT =
    pitchCustom && Math.abs(bodyPitch) >= 1e-4
      ? evaluateCustomBodySlot(slotId, bodyPitch, pitchCustom, fallbackPivot)
      : { ...IDENTITY_TRANSFORM, pivot9: turnT.pivot9 };
  return {
    turnT,
    pitchT,
    combined:
      pitchCustom && Math.abs(bodyPitch) >= 1e-4
        ? combineEvaluatedTransforms(bodyTurn, turnT, bodyPitch, pitchT)
        : turnT,
  };
}

/**
 * Applies a transform anchored at pivot9 on a canvas 2D context.
 */
export function applyPivotTransform(
  ctx: CanvasRenderingContext2D,
  bounds: LayerBounds,
  t: EvaluatedTransform
): void {
  const p = getPivotPointPx(bounds, t.pivot9);
  ctx.translate(p.x + t.dx, p.y + t.dy);
  if (Math.abs(t.rotation) > 1e-4) {
    ctx.rotate((t.rotation * Math.PI) / 180);
  }
  if (Math.abs(t.scaleX - 1) > 1e-4 || Math.abs(t.scaleY - 1) > 1e-4) {
    ctx.scale(t.scaleX, t.scaleY);
  }
  ctx.translate(-p.x, -p.y);
}

/**
 * Computes the axis-aligned transformed bounding box of a layer (after pivot transform).
 */
export function computeTransformedBounds(
  bounds: LayerBounds,
  t: EvaluatedTransform
): LayerBounds {
  const p = getPivotPointPx(bounds, t.pivot9);
  const rad = (t.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const corners = [
    { x: bounds.x, y: bounds.y },
    { x: bounds.x + bounds.w, y: bounds.y },
    { x: bounds.x + bounds.w, y: bounds.y + bounds.h },
    { x: bounds.x, y: bounds.y + bounds.h },
  ].map((pt) => {
    const lx = (pt.x - p.x) * t.scaleX;
    const ly = (pt.y - p.y) * t.scaleY;
    return {
      x: p.x + t.dx + lx * cos - ly * sin,
      y: p.y + t.dy + lx * sin + ly * cos,
    };
  });

  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  return {
    x: minX,
    y: minY,
    w: maxX - minX,
    h: maxY - minY,
  };
}
