import { BODY_SLOT_META, HEAD_SLOT_META } from './defaultProfiles';
import { getPivotPointPx, type EvaluatedTransform } from './interpolation';
import type {
  CustomRigSlotDef,
  HeadAngle,
  LayerBounds,
  RigDefinition,
  RigSlotId,
  SlotParentRule,
} from '../types/rig';

/** Matriz afín 2D en formato Canvas: [a, b, c, d, tx, ty] */
export type Mat2D = [number, number, number, number, number, number];

export const IDENTITY_MAT2D: Mat2D = [1, 0, 0, 1, 0, 0];

/** Jerarquía anatómica predefinida cuando el usuario no ha configurado overrides */
export const DEFAULT_PARENT_HIERARCHY: Record<string, SlotParentRule> = {
  // Raíz corporal y extremidades
  legs: {
    parentSlotId: 'root',
    inheritance: { inheritPosition: false, inheritRotation: false, inheritScale: false },
  },
  legRight: {
    parentSlotId: 'root',
    inheritance: { inheritPosition: false, inheritRotation: false, inheritScale: false },
  },
  legLeft: {
    parentSlotId: 'root',
    inheritance: { inheritPosition: false, inheritRotation: false, inheritScale: false },
  },
  torso: {
    parentSlotId: 'root',
    inheritance: { inheritPosition: false, inheritRotation: false, inheritScale: false },
    socket: { mode: 'auto' },
  },
  torsoShadow: {
    parentSlotId: 'torso',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    socket: { mode: 'auto' },
  },
  armRight: {
    parentSlotId: 'torso',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: false },
    socket: { mode: 'auto' },
  },
  armLeft: {
    parentSlotId: 'torso',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: false },
    socket: { mode: 'auto' },
  },
  neckBody: {
    parentSlotId: 'torso',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: false },
    socket: { mode: 'auto' },
  },
  shirtBack: {
    parentSlotId: 'torso',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: false },
    socket: { mode: 'auto' },
  },
  cloak: {
    parentSlotId: 'torso',
    inheritance: { inheritPosition: true, inheritRotation: false, inheritScale: false },
    socket: { mode: 'auto' },
  },
  // Puente anatómico Torso -> Cuello -> Cráneo (inheritScale: false evita aplastar la cabeza)
  neck: {
    parentSlotId: 'torso',
    inheritance: { inheritPosition: true, inheritRotation: false, inheritScale: false },
    socket: { mode: 'auto' },
  },
  neckShadow: {
    parentSlotId: 'neck',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    socket: { mode: 'auto' },
  },
  headBase: {
    parentSlotId: 'neck',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: false },
    socket: { mode: 'auto' },
  },
  // Hijos de Head-Base
  frontHair: {
    parentSlotId: 'headBase',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    socket: { mode: 'auto' },
  },
  sideHairRight: {
    parentSlotId: 'frontHair',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    socket: { mode: 'auto' },
  },
  sideHairLeft: {
    parentSlotId: 'frontHair',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    socket: { mode: 'auto' },
  },
  backHair: {
    parentSlotId: 'headBase',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    socket: { mode: 'auto' },
  },
  middleLock: {
    parentSlotId: 'headBase',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    socket: { mode: 'auto' },
  },
  nearEar: {
    parentSlotId: 'headBase',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    socket: { mode: 'auto' },
  },
  farEar: {
    parentSlotId: 'headBase',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    socket: { mode: 'auto' },
  },
  nose: {
    parentSlotId: 'headBase',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    socket: { mode: 'auto' },
  },
  faceGroup: {
    parentSlotId: 'headBase',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    socket: { mode: 'auto' },
  },
  mole: {
    parentSlotId: 'faceGroup',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: false },
    socket: { mode: 'auto' },
  },
  faceHair: {
    parentSlotId: 'headBase',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    socket: { mode: 'auto' },
  },
  farEye: {
    parentSlotId: 'headBase',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    socket: { mode: 'auto' },
  },
  nearEye: {
    parentSlotId: 'headBase',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    socket: { mode: 'auto' },
  },
  farBrow: {
    parentSlotId: 'headBase',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    socket: { mode: 'auto' },
  },
  nearBrow: {
    parentSlotId: 'headBase',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    socket: { mode: 'auto' },
  },
  blush: {
    parentSlotId: 'headBase',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    socket: { mode: 'auto' },
  },
  foreheadShadow: {
    parentSlotId: 'headBase',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    socket: { mode: 'auto' },
  },
  sweatDrop: {
    parentSlotId: 'headBase',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    socket: { mode: 'auto' },
  },
  angerVein: {
    parentSlotId: 'headBase',
    inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    socket: { mode: 'auto' },
  },
};

export function cloneRule(rule: SlotParentRule): SlotParentRule {
  return {
    parentSlotId: rule.parentSlotId,
    inheritance: { ...rule.inheritance },
    socket: rule.socket
      ? {
          mode: rule.socket.mode,
          ...(rule.socket.parentAnchorNorm
            ? { parentAnchorNorm: { ...rule.socket.parentAnchorNorm } }
            : {}),
        }
      : { mode: 'auto' },
  };
}

export function mulMat2D(m1: Mat2D, m2: Mat2D): Mat2D {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

export function applyMat2DToPoint(
  m: Mat2D,
  p: { x: number; y: number }
): { x: number; y: number } {
  return {
    x: m[0] * p.x + m[2] * p.y + m[4],
    y: m[1] * p.x + m[3] * p.y + m[5],
  };
}

export function invertMat2D(m: Mat2D): Mat2D | null {
  const det = m[0] * m[3] - m[1] * m[2];
  if (Math.abs(det) < 1e-8) return null;
  const inv = 1 / det;
  const a = m[3] * inv;
  const b = -m[1] * inv;
  const c = -m[2] * inv;
  const d = m[0] * inv;
  const tx = -(a * m[4] + c * m[5]);
  const ty = -(b * m[4] + d * m[5]);
  return [a, b, c, d, tx, ty];
}

/** Construye matriz 2D equivalente a applyPivotTransform(ctx, bounds, t) */
export function buildPivotMat2D(bounds: LayerBounds, t: EvaluatedTransform): Mat2D {
  const piv = getPivotPointPx(bounds, t.pivot9);
  const rad = (t.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  // T(piv.x + dx, piv.y + dy) * R(rad) * S(sx, sy) * T(-piv.x, -piv.y)
  const a = cos * t.scaleX;
  const b = sin * t.scaleX;
  const c = -sin * t.scaleY;
  const d = cos * t.scaleY;
  const tx = piv.x + t.dx - (a * piv.x + c * piv.y);
  const ty = piv.y + t.dy - (b * piv.x + d * piv.y);
  return [a, b, c, d, tx, ty];
}

/**
 * Compone de forma continua Yaw (en su pivote) × Pitch (en su pivote).
 * Evita saltos bruscos cuando |yaw| cruza |pitch| con escala activa en ambos ejes.
 */
export function buildDualAxisMat2D(
  bounds: LayerBounds,
  yawT: EvaluatedTransform,
  pitchT: EvaluatedTransform
): Mat2D {
  return mulMat2D(buildPivotMat2D(bounds, yawT), buildPivotMat2D(bounds, pitchT));
}

/** Construye matriz de Squash/Rotación respecto a un pivote arbitrario en px del canvas */
export function buildCanvasPivotMat2D(
  pivotPx: { x: number; y: number },
  dx: number,
  dy: number,
  rotRad: number,
  scaleX = 1,
  scaleY = 1
): Mat2D {
  const cos = Math.cos(rotRad);
  const sin = Math.sin(rotRad);
  const a = cos * scaleX;
  const b = sin * scaleX;
  const c = -sin * scaleY;
  const d = cos * scaleY;
  const tx = pivotPx.x + dx - (a * pivotPx.x + c * pivotPx.y);
  const ty = pivotPx.y + dy - (b * pivotPx.x + d * pivotPx.y);
  return [a, b, c, d, tx, ty];
}

/** Resuelve la regla efectiva combinando defaults, customSlots, RigDefinition y vista activa */
export function resolveEffectiveParentMap(
  rigDef: RigDefinition | undefined,
  ang: HeadAngle,
  customSlots: CustomRigSlotDef[] = []
): Record<string, SlotParentRule> {
  const merged: Record<string, SlotParentRule> = {};
  for (const [k, v] of Object.entries(DEFAULT_PARENT_HIERARCHY)) {
    merged[k] = cloneRule(v);
  }
  for (const cs of customSlots) {
    merged[cs.id] = {
      parentSlotId: cs.parentSlotId || 'headBase',
      inheritance: {
        inheritPosition: true,
        inheritRotation: true,
        inheritScale: cs.axisGroup === 'head',
      },
      socket: { mode: 'auto' },
    };
  }
  if (rigDef?.parentHierarchy) {
    for (const [slotId, rule] of Object.entries(rigDef.parentHierarchy)) {
      if (rule) merged[slotId] = cloneRule(rule);
    }
  }
  const viewOverrides = rigDef?.parentHierarchyByView?.[ang];
  if (viewOverrides) {
    for (const [slotId, rule] of Object.entries(viewOverrides)) {
      if (rule) merged[slotId] = cloneRule(rule);
    }
  }
  return merged;
}

/** Indica si una regla difiere del default predefinido (global o en la vista activa) */
export function hasCustomParentOverride(
  rigDef: RigDefinition | undefined,
  ang: HeadAngle,
  slotId: RigSlotId
): boolean {
  return Boolean(
    rigDef?.parentHierarchy?.[slotId] || rigDef?.parentHierarchyByView?.[ang]?.[slotId]
  );
}

/** Indica si existe override global en `rigDef.parentHierarchy` */
export function hasGlobalParentOverride(
  rigDef: RigDefinition | undefined,
  slotId: RigSlotId
): boolean {
  return Boolean(rigDef?.parentHierarchy?.[slotId]);
}

/** Indica si existe override específico para la vista `ang` en `rigDef.parentHierarchyByView` */
export function hasViewParentOverride(
  rigDef: RigDefinition | undefined,
  ang: HeadAngle,
  slotId: RigSlotId
): boolean {
  return Boolean(rigDef?.parentHierarchyByView?.[ang]?.[slotId]);
}

/** Detector estricto anti-ciclos para el UI del Inspector y validadores */
export function wouldCreateParentCycle(
  rules: Record<string, SlotParentRule>,
  childId: RigSlotId,
  candidateParentId: RigSlotId | 'root'
): boolean {
  if (candidateParentId === 'root') return false;
  if (candidateParentId === childId) return true;
  const visited = new Set<string>([childId]);
  let cursor: string | undefined = candidateParentId;
  while (cursor && cursor !== 'root') {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    cursor = rules[cursor]?.parentSlotId;
  }
  return false;
}

/** Profundidad de anidamiento (0 = raíz) segura ante ciclos */
export function getHierarchyDepth(
  slotId: RigSlotId,
  rules: Record<string, SlotParentRule>
): number {
  let depth = 0;
  const visited = new Set<string>([slotId]);
  let cursor = rules[slotId]?.parentSlotId;
  while (cursor && cursor !== 'root' && !visited.has(cursor)) {
    depth++;
    visited.add(cursor);
    cursor = rules[cursor]?.parentSlotId;
  }
  return depth;
}

/** Devuelve true si `slotId` desciende (directa o indirectamente) de `ancestorId` */
export function isDescendantOf(
  slotId: RigSlotId,
  ancestorId: RigSlotId,
  rules: Record<string, SlotParentRule>
): boolean {
  const visited = new Set<string>([slotId]);
  let cursor = rules[slotId]?.parentSlotId;
  while (cursor && cursor !== 'root' && !visited.has(cursor)) {
    if (cursor === ancestorId) return true;
    visited.add(cursor);
    cursor = rules[cursor]?.parentSlotId;
  }
  return false;
}

/** Ordenamiento topológico seguro (Padres antes que Hijos) */
export function topologicalSortSlots(
  slotIds: RigSlotId[],
  rules: Record<string, SlotParentRule>
): RigSlotId[] {
  const present = new Set<string>(slotIds);
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const ordered: RigSlotId[] = [];

  const visit = (id: RigSlotId) => {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      console.warn(`[parentHierarchy] Ciclo detectado en jerarquía al visitar "${id}"; se interrumpe la dependencia.`);
      return;
    }
    visiting.add(id);
    const parent = rules[id]?.parentSlotId;
    if (parent && parent !== 'root' && present.has(parent)) {
      visit(parent as RigSlotId);
    }
    visiting.delete(id);
    visited.add(id);
    ordered.push(id);
  };

  for (const id of slotIds) visit(id);
  return ordered;
}

/**
 * Calcula el Socket Anchor en Bind Pose: punto de contacto anatómico entre hijo y padre.
 * - Si el hijo está encima del padre (ej. headBase sobre neck, neck sobre torso), ancla en la unión.
 * - En otro caso usa el centro del hijo proyectado dentro de los límites del padre.
 */
export function computeDefaultSocketAnchor(
  childBounds: LayerBounds,
  parentBounds: LayerBounds,
  rule?: SlotParentRule,
  childSlotId?: string
): { x: number; y: number } {
  if (rule?.socket?.mode === 'manual' && rule.socket.parentAnchorNorm) {
    return {
      x: parentBounds.x + parentBounds.w * rule.socket.parentAnchorNorm.x,
      y: parentBounds.y + parentBounds.h * rule.socket.parentAnchorNorm.y,
    };
  }
  const childCenterX = childBounds.x + childBounds.w / 2;
  const childBottom = childBounds.y + childBounds.h;
  const parentTop = parentBounds.y;

  const clampToParent = (x: number, y: number) => ({
    x: Math.max(parentBounds.x, Math.min(parentBounds.x + parentBounds.w, x)),
    y: Math.max(parentBounds.y, Math.min(parentBounds.y + parentBounds.h, y)),
  });

  // Hombro anatómico en la parte superior del brazo (nunca el centro/antebrazo colgante)
  if (childSlotId === 'armRight' || childSlotId === 'armLeft') {
    const shoulderX =
      childSlotId === 'armRight'
        ? childBounds.x + childBounds.w * 0.78
        : childBounds.x + childBounds.w * 0.22;
    const shoulderY =
      childBounds.y + Math.min(childBounds.h * 0.14, parentBounds.h * 0.16);
    return clampToParent(shoulderX, shoulderY);
  }
  if (childSlotId === 'cloak') {
    return clampToParent(
      childCenterX,
      childBounds.y + Math.min(childBounds.h * 0.12, parentBounds.h * 0.14)
    );
  }

  // Unión vertical anatómica (ej. cabeza/cuello o cuello/torso)
  if (childBottom <= parentTop + parentBounds.h * 0.35) {
    return clampToParent(childCenterX, childBottom);
  }
  // Unión estándar (rasgos faciales, pelo): centro del hijo proyectado dentro del padre
  return clampToParent(childCenterX, childBounds.y + childBounds.h / 2);
}

/** Convierte el anclaje automático en coordenadas normalizadas [0..1] respecto al padre */
export function computeAutoSocketAnchorNorm(
  childBounds: LayerBounds,
  parentBounds: LayerBounds
): { x: number; y: number } {
  const autoPt = computeDefaultSocketAnchor(childBounds, parentBounds);
  const nx = parentBounds.w > 0 ? (autoPt.x - parentBounds.x) / parentBounds.w : 0.5;
  const ny = parentBounds.h > 0 ? (autoPt.y - parentBounds.y) / parentBounds.h : 0.5;
  return {
    x: Math.max(0, Math.min(1, Number(nx.toFixed(3)))),
    y: Math.max(0, Math.min(1, Number(ny.toFixed(3)))),
  };
}

export interface SolvedSlotTransform {
  /** Matriz global acumulada en coordenadas de canvas del rig */
  worldMatrix: Mat2D;
  /** Matriz del carry heredado exclusivamente del padre (sin la transformación propia) */
  inheritedCarryMatrix: Mat2D;
  /** Delta de desplazamiento final (heredado + local) respecto al origen Bind Pose */
  effectiveTransform: EvaluatedTransform;
  /** Delta puro introducido por el padre */
  inheritedDx: number;
  inheritedDy: number;
  inheritedRotDeg: number;
  inheritedScaleX: number;
  inheritedScaleY: number;
  /** Punto de socket en Bind Pose (px del lienzo) si el slot tiene padre */
  socketRestCanvasPt?: { x: number; y: number };
  /** Punto de socket transformado por el padre (px del lienzo) si el slot tiene padre */
  socketCanvasPt?: { x: number; y: number };
}

export interface HierarchicalSlotInput {
  slotId: RigSlotId;
  bounds: LayerBounds;
  localTransform: EvaluatedTransform;
  /** Matriz extra del motor global (ej. bodySquashWrap, applyHeadGlobal, hair spring) */
  globalExtraMatrix?: Mat2D;
  /**
   * Matriz usada como base del padre cuando el hijo tiene `skipParentLocalTransform: true`
   * (incluye Pose 0 + movimiento global/squash, excluyendo extremos ±1 pre-calibrados).
   */
  baselineParentMatrix?: Mat2D;
  /**
   * Cuando true, propaga únicamente `baselineParentMatrix` + ancestros sin duplicar
   * extremos ±1 pre-calibrados en Yaw/Pitch/Body legacy.
   */
  skipParentLocalTransform?: boolean;
  /**
   * Matriz local precompuesta opcional (p. ej. composición continua M_yaw * M_pitch
   * que evita saltos de pivote en diagonales). Si está presente, reemplaza buildPivotMat2D(bounds, localTransform).
   */
  localMatrixOverride?: Mat2D;
  /**
   * Deformación local opcional del espacio del padre antes de aplicar `effectiveParentMat`
   * (ej. warp trapecial del torso en Body Pitch para alinear hombros y cuello con la silueta real).
   */
  parentPointWarpFn?: (pt: { x: number; y: number }) => { x: number; y: number };
}

/**
 * Resuelve la cadena completa Padre -> Hijo en orden topológico.
 * Evita que el squash del torso aplaste la cabeza o que backHair pierda seguimiento de headBase.
 */
export function evaluateHierarchyChain(
  inputs: Record<string, HierarchicalSlotInput>,
  rules: Record<string, SlotParentRule>
): Record<string, SolvedSlotTransform> {
  const orderedIds = topologicalSortSlots(Object.keys(inputs) as RigSlotId[], rules);
  const results: Record<string, SolvedSlotTransform> = {};

  for (const id of orderedIds) {
    const item = inputs[id];
    const rule = rules[id];
    const localMat = item.localMatrixOverride ?? buildPivotMat2D(item.bounds, item.localTransform);
    const ownGlobalMat = item.globalExtraMatrix
      ? mulMat2D(item.globalExtraMatrix, localMat)
      : localMat;

    const parentId = rule?.parentSlotId;
    const parentSolved =
      parentId && parentId !== 'root' ? results[parentId] : undefined;
    const parentInput =
      parentId && parentId !== 'root' ? inputs[parentId] : undefined;

    if (!parentSolved || !parentInput || !rule) {
      results[id] = {
        worldMatrix: ownGlobalMat,
        inheritedCarryMatrix: IDENTITY_MAT2D,
        effectiveTransform: item.localTransform,
        inheritedDx: 0,
        inheritedDy: 0,
        inheritedRotDeg: 0,
        inheritedScaleX: 1,
        inheritedScaleY: 1,
      };
      continue;
    }

    // En modo skipParentLocalTransform (p.ej. rigs pre-calibrados con su padre default)
    // heredamos la cadena superior + baselineParentMatrix sin duplicar keyframes ±1 del padre.
    const effectiveParentMat: Mat2D = item.skipParentLocalTransform
      ? mulMat2D(
          parentSolved.inheritedCarryMatrix,
          parentInput.baselineParentMatrix || parentInput.globalExtraMatrix || IDENTITY_MAT2D
        )
      : parentSolved.worldMatrix;

    const socket = computeDefaultSocketAnchor(item.bounds, parentInput.bounds, rule, id);
    const warpedLocalSocket =
      !item.skipParentLocalTransform && parentInput.parentPointWarpFn
        ? parentInput.parentPointWarpFn(socket)
        : socket;
    const movedSocket = applyMat2DToPoint(effectiveParentMat, warpedLocalSocket);

    const inhDx = rule.inheritance.inheritPosition ? movedSocket.x - socket.x : 0;
    const inhDy = rule.inheritance.inheritPosition ? movedSocket.y - socket.y : 0;

    // Extraer rotación y escala aproximada de la matriz 2D del padre.
    // Nota: esta descomposición preserva reflexión negativa vía determinante (det < 0),
    // pero no representa cizalla (shear) producida por escalas no uniformes rotadas.
    const pm = effectiveParentMat;
    const det = pm[0] * pm[3] - pm[1] * pm[2];
    const signX = det < 0 ? -1 : 1;
    const pScaleX = (Math.hypot(pm[0], pm[1]) || 1) * signX;
    const pScaleY = Math.hypot(pm[2], pm[3]) || 1;
    const pRotDeg = (Math.atan2(pm[1] * signX, pm[0] * signX) * 180) / Math.PI;

    const inhRot = rule.inheritance.inheritRotation ? pRotDeg : 0;
    const inhSx = rule.inheritance.inheritScale ? pScaleX : 1;
    const inhSy = rule.inheritance.inheritScale ? pScaleY : 1;

    // Componer delta heredado alrededor del socket sin deformar hijos cuando inheritScale=false
    const parentCarryMat = buildCanvasPivotMat2D(
      socket,
      inhDx,
      inhDy,
      (inhRot * Math.PI) / 180,
      inhSx,
      inhSy
    );
    const worldMatrix = mulMat2D(parentCarryMat, ownGlobalMat);

    results[id] = {
      worldMatrix,
      inheritedCarryMatrix: parentCarryMat,
      inheritedDx: inhDx,
      inheritedDy: inhDy,
      inheritedRotDeg: inhRot,
      inheritedScaleX: inhSx,
      inheritedScaleY: inhSy,
      socketRestCanvasPt: socket,
      socketCanvasPt: movedSocket,
      effectiveTransform: {
        ...item.localTransform,
        dx: item.localTransform.dx + inhDx,
        dy: item.localTransform.dy + inhDy,
        rotation: item.localTransform.rotation + inhRot,
        scaleX: item.localTransform.scaleX * inhSx,
        scaleY: item.localTransform.scaleY * inhSy,
      },
    };
  }

  return results;
}

/** Lista ordenada de todos los posibles padres disponibles para el selector del Inspector */
export function getAssignableParentOptions(
  rules: Record<string, SlotParentRule>,
  childId: RigSlotId,
  customSlots: CustomRigSlotDef[] = []
): Array<{ id: RigSlotId | 'root'; label: string }> {
  const options: Array<{ id: RigSlotId | 'root'; label: string }> = [
    { id: 'root', label: 'Raíz independiente (Root)' },
  ];
  const allBuiltIn: Array<[RigSlotId, string]> = [
    ...Object.entries(HEAD_SLOT_META).map(
      ([id, m]) => [id as RigSlotId, m.label] as [RigSlotId, string]
    ),
    ...Object.entries(BODY_SLOT_META).map(
      ([id, m]) => [id as RigSlotId, m.label] as [RigSlotId, string]
    ),
  ];
  for (const [id, label] of allBuiltIn) {
    if (!wouldCreateParentCycle(rules, childId, id)) {
      options.push({ id, label: label.split(' (')[0] });
    }
  }
  for (const cs of customSlots) {
    if (!wouldCreateParentCycle(rules, childId, cs.id)) {
      options.push({ id: cs.id, label: `${cs.label} (Custom)` });
    }
  }
  return options;
}

/** Obtiene la etiqueta legible corta de un slot o 'Raíz' */
export function getParentShortLabel(
  parentSlotId: RigSlotId | 'root',
  customSlots: CustomRigSlotDef[] = []
): string {
  if (parentSlotId === 'root') return 'Raíz';
  if (parentSlotId in HEAD_SLOT_META) {
    return HEAD_SLOT_META[parentSlotId as keyof typeof HEAD_SLOT_META].label.split(' (')[0];
  }
  if (parentSlotId in BODY_SLOT_META) {
    return BODY_SLOT_META[parentSlotId as keyof typeof BODY_SLOT_META].label.split(' (')[0];
  }
  const cs = customSlots.find((c) => c.id === parentSlotId);
  return cs ? cs.label : String(parentSlotId);
}

/** Helper rápido para pintar cualquier slot usando su matriz 2D resuelta */
export function applyMat2DToCanvas(ctx: CanvasRenderingContext2D, m: Mat2D): void {
  ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
}
