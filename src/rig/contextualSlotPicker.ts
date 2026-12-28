import {
  autoDetectVariantFoldersByView,
  normalizeToken,
  parseLayerNomenclature,
  type RawLayerMeta,
} from './nomenclature';
import { OFFICIAL_VIEW_FOLDERS } from './psdTemplateGenerator';
import type { RemapSlotSpec } from './rigLoader';
import type {
  CustomSlotParent,
  HeadAngle,
  RigDefinition,
  RigLayerAsset,
  RigLayerViewScope,
  RigRole,
  RigSide,
  VariantGroupAssignments,
} from '../types/rig';

export type SlotContextGroupId =
  | 'matched'
  | 'required'
  | 'head_hair'
  | 'face'
  | 'neck'
  | 'torso_legs'
  | 'arms'
  | 'hands'
  | 'reactions'
  | 'secondary';

export interface ContextualSlotOption {
  slot: RemapSlotSpec;
  isEmpty: boolean;
  shortLabel: string;
}

export interface ContextualSlotGroup {
  id: SlotContextGroupId;
  label: string;
  items: ContextualSlotOption[];
  emptyCount: number;
}

export interface ContextualBaseSlotResult {
  contextLabel: string;
  isFiltered: boolean;
  groups: ContextualSlotGroup[];
  shownCount: number;
  totalCount: number;
  hiddenCount: number;
  contextHint?: string;
}

export type VariantContextGroupId = 'face' | 'arms' | 'hands';

export interface VariantContextOption {
  field: keyof VariantGroupAssignments;
  group: VariantContextGroupId;
}

export interface ContextualVariantGroup {
  id: VariantContextGroupId;
  label: string;
  fields: Array<keyof VariantGroupAssignments>;
}

export interface ContextualVariantFolderResult {
  isRootContainer: boolean;
  contextLabel: string;
  isFiltered: boolean;
  groups: ContextualVariantGroup[];
  shownCount: number;
  totalCount: number;
  hiddenCount: number;
}

export const SLOT_GROUP_LABELS: Record<SlotContextGroupId, string> = {
  matched: 'Coincide con esta capa',
  required: 'Base esencial',
  head_hair: 'Cabeza y cabello',
  face: 'Rostro',
  neck: 'Cuello',
  torso_legs: 'Torso y piernas',
  arms: 'Brazos',
  hands: 'Manos',
  reactions: 'Reacciones',
  secondary: 'Secundarios (mechones y capa)',
};

const SLOT_GROUP_ORDER: SlotContextGroupId[] = [
  'matched',
  'required',
  'head_hair',
  'face',
  'neck',
  'torso_legs',
  'arms',
  'hands',
  'reactions',
  'secondary',
];

const VIEW_PREFIX_MAP: Record<HeadAngle, string> = {
  fr: 'Frt/',
  q3: 'Aren/',
  profile: 'Prof/',
  back34: 'Back34/',
  back0: 'Back0/',
};

export const VIEW_LABELS: Record<RigLayerViewScope, string> = {
  fr: 'Vista Frontal (0)',
  q3: 'Vista 3/4',
  profile: 'Perfil 90°',
  back34: 'Espalda 3/4',
  back0: 'Espalda 0',
  shared: 'Shared',
};

const ROLE_LABELS: Partial<Record<RigRole, string>> = {
  headBase: 'Cráneo',
  hair: 'Cabello',
  middleLock: 'Mechón',
  ear: 'Oreja',
  eye: 'Ojo',
  brow: 'Ceja',
  nose: 'Nariz',
  mouth: 'Boca',
  mole: 'Lunar',
  faceHair: 'Vello facial',
  neck: 'Cuello',
  shirt: 'Cuello camisa',
  torso: 'Torso',
  arm: 'Brazo',
  upperArm: 'Brazo sup.',
  forearm: 'Antebrazo',
  hand: 'Mano',
  legs: 'Piernas',
  reaction: 'Reacción',
  secondary: 'Secundario',
};

const ROOT_CONTAINERS = new Set<string>(['shared', ...OFFICIAL_VIEW_FOLDERS.map((f) => f.toLowerCase())]);

export const VARIANT_FIELD_GROUPS: ReadonlyArray<{
  id: VariantContextGroupId;
  label: string;
  fields: Array<keyof VariantGroupAssignments>;
}> = [
  {
    id: 'face',
    label: 'Expresión facial',
    fields: [
      'mouthFolder',
      'eyesLeftFolder',
      'eyesRightFolder',
      'browsLeftFolder',
      'browsRightFolder',
    ],
  },
  {
    id: 'arms',
    label: 'Poses de brazos',
    fields: [
      'armsLeftBehindFolder',
      'armsLeftFrontFolder',
      'armsRightBehindFolder',
      'armsRightFrontFolder',
    ],
  },
  {
    id: 'hands',
    label: 'Manos',
    fields: ['handsLeftFolder', 'handsRightFolder'],
  },
];

export function isOfficialRootFolder(folderPath: string): boolean {
  const clean = folderPath.trim().replace(/^\/+|\/+$/g, '');
  if (!clean || clean.includes('/')) return false;
  return ROOT_CONTAINERS.has(clean.toLowerCase());
}

export function getSlotViewScope(slot: RemapSlotSpec): RigLayerViewScope {
  const p = slot.internalPath;
  if (p.startsWith('Frt/')) return 'fr';
  if (p.startsWith('Aren/')) return 'q3';
  if (p.startsWith('Prof/')) return 'profile';
  if (p.startsWith('Back34/')) return 'back34';
  if (p.startsWith('Back0/')) return 'back0';
  return 'shared';
}

export function getSlotSide(slot: RemapSlotSpec): RigSide | undefined {
  const p = slot.internalPath;
  if (p.includes('/Right-') || p.includes('-Right') || p.endsWith('/Right')) return 'right';
  if (p.includes('/Left-') || p.includes('-Left') || p.endsWith('/Left')) return 'left';
  return undefined;
}

export function classifySlotContextGroup(slot: RemapSlotSpec): Exclude<SlotContextGroupId, 'matched' | 'required'> {
  const p = slot.internalPath;
  if (p.startsWith('Reactions/')) return 'reactions';
  if (p.startsWith('Secondary/')) return 'secondary';
  if (p.includes('-Hand/')) return 'hands';
  if (p.includes('-Arm-') || p.includes('Upper-Arm') || p.includes('Forearm')) return 'arms';
  if (p.includes('/Neck/')) return 'neck';
  if (p.includes('/Body/Torso/') || p.includes('/Body/Legs') || p.startsWith('Body/Torso/') || p.startsWith('Body/Legs')) {
    return 'torso_legs';
  }
  if (
    p.includes('/Face/') ||
    p.endsWith('/Mole') ||
    p.endsWith('/Left-Ear') ||
    p.endsWith('/Right-Ear')
  ) {
    return 'face';
  }
  return 'head_hair';
}

function getSlotShortLabel(slot: RemapSlotSpec, stripViewPrefix: boolean): string {
  if (!stripViewPrefix) return slot.label;
  const idx = slot.label.indexOf(' · ');
  return idx >= 0 ? slot.label.slice(idx + 3) : slot.label;
}

function isSlotMapped(slot: RemapSlotSpec, slotMap: Record<string, string>): boolean {
  return Boolean(slotMap[slot.internalPath]);
}

export type SlotInheritanceStatus =
  | 'own'
  | 'inherited_shared'
  | 'mirrored'
  | 'empty';

export interface SlotInheritanceInfo {
  status: SlotInheritanceStatus;
  mappedRawPath?: string;
  sharedSourceSlot?: string;
  effectiveRawPath?: string;
  sourceLabel?: string;
  canInheritShared: boolean;
  inheritableSharedSlot?: string;
}

export function getInheritableSharedSlot(internalPath: string): string | undefined {
  const m = internalPath.match(/^(?:Frt|Aren|Prof|Back34|Back0)\/(.+)$/);
  if (!m) return undefined;
  const rest = m[1];
  if (rest === 'Body/Torso/Base' || rest.startsWith('Body/Legs')) {
    return rest;
  }
  if (rest === 'Neck/Base/Color' || rest === 'Neck/Shirt-Back' || rest === 'Neck/Shirt-Front') {
    return `Shared/${rest}`;
  }
  if (rest === 'Face/Nose' || rest === 'Mole' || rest === 'Face/Resting-Mouth/Face-Hair') {
    return `Shared/${rest}`;
  }
  return undefined;
}

export function resolveSlotInheritanceInfo(
  slot: Pick<RemapSlotSpec, 'internalPath'>,
  slotMap: Record<string, string>,
  nodes?: Record<string, RigLayerAsset>
): SlotInheritanceInfo {
  const inheritableSharedSlot = getInheritableSharedSlot(slot.internalPath);
  const canInheritShared = Boolean(inheritableSharedSlot);
  const directMapped = slotMap[slot.internalPath];
  const node = nodes?.[slot.internalPath];

  if (directMapped) {
    return {
      status: 'own',
      mappedRawPath: directMapped,
      effectiveRawPath: directMapped,
      canInheritShared,
      inheritableSharedSlot,
    };
  }

  if (node?.provenance === 'mirrored') {
    return {
      status: 'mirrored',
      effectiveRawPath: node.sourcePath,
      sourceLabel: node.provenanceDetail || 'Espejado automático',
      canInheritShared,
      inheritableSharedSlot,
    };
  }

  if (inheritableSharedSlot) {
    const sharedRaw =
      slotMap[inheritableSharedSlot] || nodes?.[inheritableSharedSlot]?.sourcePath;
    if (sharedRaw || node?.provenance === 'shared') {
      return {
        status: 'inherited_shared',
        sharedSourceSlot: inheritableSharedSlot,
        effectiveRawPath: sharedRaw || node?.sourcePath,
        sourceLabel: `Shared (${inheritableSharedSlot})`,
        canInheritShared: true,
        inheritableSharedSlot,
      };
    }
  }

  if (node) {
    return {
      status: node.provenance === 'shared' ? 'inherited_shared' : 'own',
      mappedRawPath: node.sourcePath,
      effectiveRawPath: node.sourcePath,
      canInheritShared,
      inheritableSharedSlot,
    };
  }

  return {
    status: 'empty',
    canInheritShared,
    inheritableSharedSlot,
  };
}

function doesSlotMatchRole(slot: RemapSlotSpec, role: RigRole): boolean {
  if (role === 'custom') return false;
  const slotParsed = parseLayerNomenclature(slot.defaultRawPath);
  if (slotParsed.role === role) return true;
  if (role === 'hair' && slotParsed.role === 'middleLock') return true;
  if (role === 'middleLock' && slotParsed.role === 'hair') return true;
  if (
    (role === 'arm' || role === 'upperArm' || role === 'forearm') &&
    (slotParsed.role === 'arm' || slotParsed.role === 'upperArm' || slotParsed.role === 'forearm')
  ) {
    return true;
  }
  if (role === 'neck' && slotParsed.role === 'shirt') return true;
  if (role === 'shirt' && slotParsed.role === 'neck') return true;
  return false;
}

function normalizeSideForView(side: RigSide | undefined): 'left' | 'right' | undefined {
  if (side === 'left' || side === 'near') return 'left';
  if (side === 'right' || side === 'far') return 'right';
  return undefined;
}

function detectExplicitViewFromPath(rawPath: string): RigLayerViewScope | null {
  const norm = normalizeToken(rawPath);
  const segs = norm.split('/').filter(Boolean);
  const root = segs[0] || '';
  if (root === 'shared' || root === 'compartido' || root === 'common' || root === 'global') {
    return 'shared';
  }
  if (root === 'view-front' || root === 'head-front' || root === 'vista-frontal') return 'fr';
  if (root === 'view-3q' || root === 'head-3q' || root === 'vista-3q') return 'q3';
  if (root === 'view-side' || root === 'view-profile' || root === 'head-side' || root === 'view-90') {
    return 'profile';
  }
  if (root === 'view-back-3q' || root === 'view-back3q' || root === 'head-back-3q') return 'back34';
  if (root === 'view-back-0' || root === 'view-back0' || root === 'head-back-0') return 'back0';
  return null;
}

function buildGroupsFromSlots(
  items: Array<{ slot: RemapSlotSpec; group: SlotContextGroupId }>,
  slotMap: Record<string, string>,
  stripViewPrefix: boolean
): ContextualSlotGroup[] {
  const map = new Map<SlotContextGroupId, ContextualSlotOption[]>();
  for (const { slot, group } of items) {
    const isEmpty = !isSlotMapped(slot, slotMap);
    const list = map.get(group) || [];
    list.push({
      slot,
      isEmpty,
      shortLabel: getSlotShortLabel(slot, stripViewPrefix),
    });
    map.set(group, list);
  }
  const groups: ContextualSlotGroup[] = [];
  for (const id of SLOT_GROUP_ORDER) {
    const list = map.get(id);
    if (!list || list.length === 0) continue;
    // Show empty slots first within each contextual group.
    list.sort((a, b) => Number(b.isEmpty) - Number(a.isEmpty));
    groups.push({
      id,
      label: SLOT_GROUP_LABELS[id],
      items: list,
      emptyCount: list.filter((i) => i.isEmpty).length,
    });
  }
  return groups;
}

export function getContextualBaseSlotGroups(
  rawPath: string,
  canonicalSlots: RemapSlotSpec[],
  slotMap: Record<string, string>,
  showAll: boolean
): ContextualBaseSlotResult {
  const parsed = parseLayerNomenclature(rawPath);
  const explicitView = detectExplicitViewFromPath(rawPath);
  const normSide = normalizeSideForView(parsed.side);
  const normPath = normalizeToken(rawPath);
  const isArmOver = /arm-(?:left|right)-over|left-arm-front|right-arm-front/.test(normPath);
  const isArmUnder = /arm-(?:left|right)-under|left-arm-behind|right-arm-behind/.test(normPath);
  const isInArmFolder = isArmOver || isArmUnder;
  const isInHandsSubfolder = /\/hands?(?:\/|$)/.test(normPath);
  const effectiveRole: RigRole = isInArmFolder
    ? isInHandsSubfolder
      ? 'hand'
      : 'arm'
    : parsed.role;

  const hasSpecificView = explicitView !== null;
  const targetView: RigLayerViewScope | null = explicitView;

  const contextParts: string[] = [];
  if (targetView) contextParts.push(VIEW_LABELS[targetView]);
  if (effectiveRole !== 'custom' && ROLE_LABELS[effectiveRole]) {
    contextParts.push(ROLE_LABELS[effectiveRole]!);
  }
  if (normSide) contextParts.push(normSide === 'left' ? 'Izq./Near' : 'Der./Far');
  const contextLabel = contextParts.join(' · ') || 'Sin contexto detectado';

  if (showAll) {
    const allItems = canonicalSlots.map((slot) => {
      const matched =
        (targetView ? getSlotViewScope(slot) === targetView : true) &&
        doesSlotMatchRole(slot, effectiveRole) &&
        (!normSide || !getSlotSide(slot) || getSlotSide(slot) === normSide);
      return {
        slot,
        group: (matched ? 'matched' : classifySlotContextGroup(slot)) as SlotContextGroupId,
      };
    });
    const groups = buildGroupsFromSlots(allItems, slotMap, false);
    return {
      contextLabel,
      isFiltered: false,
      groups,
      shownCount: canonicalSlots.length,
      totalCount: canonicalSlots.length,
      hiddenCount: 0,
    };
  }

  let scopedSlots = canonicalSlots;
  let stripViewPrefix = false;

  if (hasSpecificView && targetView) {
    if (
      effectiveRole === 'arm' ||
      effectiveRole === 'upperArm' ||
      effectiveRole === 'forearm' ||
      effectiveRole === 'hand'
    ) {
      return {
        contextLabel,
        isFiltered: true,
        groups: [],
        shownCount: 0,
        totalCount: canonicalSlots.length,
        hiddenCount: canonicalSlots.length,
        contextHint:
          'Los brazos y manos se asignan seleccionando su carpeta padre como Carpeta de Variantes.',
      };
    }

    if (targetView === 'shared') {
      if (effectiveRole === 'mouth' || effectiveRole === 'eye' || effectiveRole === 'brow') {
        return {
          contextLabel,
          isFiltered: true,
          groups: [],
          shownCount: 0,
          totalCount: canonicalSlots.length,
          hiddenCount: canonicalSlots.length,
          contextHint:
            'Las bocas, ojos y cejas compartidos se asignan seleccionando su carpeta padre como Carpeta de Variantes.',
        };
      }
      scopedSlots = canonicalSlots.filter((s) => getSlotViewScope(s) === 'shared');
      // Narrow further by role group inside Shared when clearly detected
      if (effectiveRole === 'reaction') {
        const onlyReactions = scopedSlots.filter((s) => classifySlotContextGroup(s) === 'reactions');
        if (onlyReactions.length > 0) scopedSlots = onlyReactions;
      } else if (effectiveRole === 'secondary') {
        const onlySec = scopedSlots.filter((s) => classifySlotContextGroup(s) === 'secondary');
        if (onlySec.length > 0) scopedSlots = onlySec;
      } else if (effectiveRole === 'neck' || effectiveRole === 'shirt') {
        const onlyNeck = scopedSlots.filter((s) => classifySlotContextGroup(s) === 'neck');
        if (onlyNeck.length > 0) scopedSlots = onlyNeck;
      } else if (effectiveRole === 'nose' || effectiveRole === 'mole' || effectiveRole === 'faceHair') {
        const onlyFace = scopedSlots.filter((s) => classifySlotContextGroup(s) === 'face');
        if (onlyFace.length > 0) scopedSlots = onlyFace;
      } else if (effectiveRole === 'torso' || effectiveRole === 'legs') {
        const onlyBody = scopedSlots.filter((s) => classifySlotContextGroup(s) === 'torso_legs');
        if (onlyBody.length > 0) scopedSlots = onlyBody;
      }
      stripViewPrefix = true;
    } else {
      if (
        targetView !== 'profile' &&
        (effectiveRole === 'mouth' || effectiveRole === 'eye' || effectiveRole === 'brow')
      ) {
        return {
          contextLabel,
          isFiltered: true,
          groups: [],
          shownCount: 0,
          totalCount: canonicalSlots.length,
          hiddenCount: canonicalSlots.length,
          contextHint:
            'Las bocas, ojos y cejas de esta vista se asignan seleccionando su carpeta padre como Carpeta de Variantes.',
        };
      }
      const prefix = VIEW_PREFIX_MAP[targetView];
      const viewOnly = canonicalSlots.filter((s) => s.internalPath.startsWith(prefix));
      if (viewOnly.length > 0) {
        scopedSlots = viewOnly;
        stripViewPrefix = true;
      }
    }
  } else if (effectiveRole !== 'custom') {
    const roleMatches = canonicalSlots.filter((s) => doesSlotMatchRole(s, effectiveRole));
    if (roleMatches.length > 0) {
      scopedSlots = roleMatches;
    }
  }

  const tagged = scopedSlots.map((slot) => {
    const isRoleMatch =
      doesSlotMatchRole(slot, effectiveRole) &&
      (!normSide || !getSlotSide(slot) || getSlotSide(slot) === normSide);
    const group: SlotContextGroupId = isRoleMatch
      ? 'matched'
      : classifySlotContextGroup(slot);
    return { slot, group };
  });

  const groups = buildGroupsFromSlots(tagged, slotMap, stripViewPrefix);
  const shownCount = scopedSlots.length;
  return {
    contextLabel,
    isFiltered: shownCount < canonicalSlots.length,
    groups,
    shownCount,
    totalCount: canonicalSlots.length,
    hiddenCount: canonicalSlots.length - shownCount,
  };
}

export function getContextualVariantFolderGroups(
  folderPath: string,
  showAll: boolean
): ContextualVariantFolderResult {
  const totalCount = VARIANT_FIELD_GROUPS.reduce((acc, g) => acc + g.fields.length, 0);
  if (isOfficialRootFolder(folderPath) && !showAll) {
    return {
      isRootContainer: true,
      contextLabel: 'Carpeta raíz de vista',
      isFiltered: true,
      groups: [],
      shownCount: 0,
      totalCount,
      hiddenCount: totalCount,
    };
  }

  if (showAll) {
    return {
      isRootContainer: isOfficialRootFolder(folderPath),
      contextLabel: 'Todas las categorías',
      isFiltered: false,
      groups: VARIANT_FIELD_GROUPS.map((g) => ({
        id: g.id,
        label: g.label,
        fields: [...g.fields],
      })),
      shownCount: totalCount,
      totalCount,
      hiddenCount: 0,
    };
  }

  const norm = normalizeToken(folderPath);
  const leaf = norm.split('/').filter(Boolean).pop() || '';
  const isLeft = /(?:^|[-/])(left|izq|izquierda|near|cercan)/.test(norm);
  const isRight = /(?:^|[-/])(right|der|derecha|far|lejan)/.test(norm);
  const isOver = /(?:^|[-/])(over|front|delante|frente)/.test(norm);
  const isUnder = /(?:^|[-/])(under|behind|detras|atras)/.test(norm);

  const isMouth = /(mouth|boca|lip|viseme)/.test(norm);
  const isEye = /(eye|ojo)/.test(norm) && !/(eyebrow|brow|ceja)/.test(norm);
  const isBrow = /(eyebrow|brow|ceja)/.test(norm);
  const isHand = /(hand|mano)/.test(leaf) || /\/hands?(?:\/|$)/.test(norm);
  const isArm = !isHand && /(arm|brazo)/.test(norm);

  let matchedFields: Array<keyof VariantGroupAssignments> = [];
  let contextLabel = 'Sin categoría sugerida';

  if (isMouth) {
    matchedFields = ['mouthFolder'];
    contextLabel = 'Bocas';
  } else if (isEye) {
    matchedFields =
      isLeft && !isRight
        ? ['eyesLeftFolder']
        : isRight && !isLeft
          ? ['eyesRightFolder']
          : ['eyesLeftFolder', 'eyesRightFolder'];
    contextLabel = isLeft && !isRight ? 'Ojo Izquierdo' : isRight && !isLeft ? 'Ojo Derecho' : 'Ojos';
  } else if (isBrow) {
    matchedFields =
      isLeft && !isRight
        ? ['browsLeftFolder']
        : isRight && !isLeft
          ? ['browsRightFolder']
          : ['browsLeftFolder', 'browsRightFolder'];
    contextLabel = isLeft && !isRight ? 'Ceja Izquierda' : isRight && !isLeft ? 'Ceja Derecha' : 'Cejas';
  } else if (isHand) {
    matchedFields =
      isLeft && !isRight
        ? ['handsLeftFolder']
        : isRight && !isLeft
          ? ['handsRightFolder']
          : ['handsLeftFolder', 'handsRightFolder'];
    contextLabel = isLeft && !isRight ? 'Manos Izquierdas' : isRight && !isLeft ? 'Manos Derechas' : 'Manos';
  } else if (isArm) {
    const candidates: Array<keyof VariantGroupAssignments> = [];
    if (!isRight) {
      if (!isOver) candidates.push('armsLeftBehindFolder');
      if (!isUnder) candidates.push('armsLeftFrontFolder');
    }
    if (!isLeft) {
      if (!isOver) candidates.push('armsRightBehindFolder');
      if (!isUnder) candidates.push('armsRightFrontFolder');
    }
    matchedFields = candidates;
    contextLabel =
      isLeft && !isRight
        ? isOver
          ? 'Brazo Izq. · Delante'
          : isUnder
            ? 'Brazo Izq. · Detrás'
            : 'Brazo Izquierdo'
        : isRight && !isLeft
          ? isOver
            ? 'Brazo Der. · Delante'
            : isUnder
              ? 'Brazo Der. · Detrás'
              : 'Brazo Derecho'
          : 'Brazos';
  }

  if (matchedFields.length === 0) {
    return {
      isRootContainer: false,
      contextLabel,
      isFiltered: false,
      groups: VARIANT_FIELD_GROUPS.map((g) => ({
        id: g.id,
        label: g.label,
        fields: [...g.fields],
      })),
      shownCount: totalCount,
      totalCount,
      hiddenCount: 0,
    };
  }

  const matchedSet = new Set(matchedFields);
  const groups: ContextualVariantGroup[] = VARIANT_FIELD_GROUPS.map((g) => ({
    id: g.id,
    label: g.label,
    fields: g.fields.filter((f) => matchedSet.has(f)),
  })).filter((g) => g.fields.length > 0);

  return {
    isRootContainer: false,
    contextLabel,
    isFiltered: matchedFields.length < totalCount,
    groups,
    shownCount: matchedFields.length,
    totalCount,
    hiddenCount: totalCount - matchedFields.length,
  };
}

export function inferDefaultCustomParent(rawPath: string): {
  parent: CustomSlotParent;
  axis: 'head' | 'body';
} {
  const parsed = parseLayerNomenclature(rawPath);
  const norm = normalizeToken(rawPath);
  const side = normalizeSideForView(parsed.side);
  if (/arm-(?:left|right)-(?:over|under)|(?:left|right)-arm-(?:front|behind)/.test(norm)) {
    return {
      parent: side === 'right' ? 'armRight' : 'armLeft',
      axis: 'body',
    };
  }
  switch (parsed.role) {
    case 'eye':
    case 'brow':
    case 'nose':
    case 'mouth':
    case 'mole':
    case 'faceHair':
      return { parent: 'faceGroup', axis: 'head' };
    case 'hair':
    case 'middleLock':
      return { parent: 'frontHair', axis: 'head' };
    case 'headBase':
    case 'ear':
      return { parent: 'headBase', axis: 'head' };
    case 'neck':
    case 'shirt':
      return { parent: 'neck', axis: 'head' };
    case 'arm':
    case 'upperArm':
    case 'forearm':
    case 'hand':
      return {
        parent: side === 'right' ? 'armRight' : 'armLeft',
        axis: 'body',
      };
    case 'legs':
      return { parent: 'legs', axis: 'body' };
    case 'torso':
    case 'secondary':
    case 'reaction':
      return { parent: 'torso', axis: 'body' };
    default: {
      const view = detectExplicitViewFromPath(rawPath);
      if (view && view !== 'shared') {
        return { parent: 'headBase', axis: 'head' };
      }
      return { parent: 'torso', axis: 'body' };
    }
  }
}

export type SummaryOptionalGroupId =
  | 'view_q3'
  | 'view_fr'
  | 'view_profile'
  | 'view_back34'
  | 'view_back0'
  | 'shared_body'
  | 'shared_extras';

export interface SummaryOptionalGroup {
  id: SummaryOptionalGroupId;
  label: string;
  hint: string;
  targetPsdFolder: string;
  isViewGroup: boolean;
  slots: RemapSlotSpec[];
  emptyCount: number;
}

const SUMMARY_OPTIONAL_GROUP_META: Record<
  SummaryOptionalGroupId,
  { label: string; hint: string; targetPsdFolder: string; isViewGroup: boolean }
> = {
  view_q3: {
    label: 'Vista 3/4',
    hint: 'Cabeza, cabello, orejas, rostro, cuello y torso/piernas propios de 3/4.',
    targetPsdFolder: 'View-3Q',
    isViewGroup: true,
  },
  view_fr: {
    label: 'Vista Frontal (0)',
    hint: 'Cabeza, cabello, orejas, rostro y cuello propios de la vista frontal.',
    targetPsdFolder: 'View-Front',
    isViewGroup: true,
  },
  view_profile: {
    label: 'Perfil 90° (Side)',
    hint: 'Vista lateral opcional: cráneo, ojo único, ceja, boca lateral y cuello.',
    targetPsdFolder: 'View-Side',
    isViewGroup: true,
  },
  view_back34: {
    label: 'Espalda 3/4 (Back 3Q)',
    hint: 'Vista opcional de espaldas en 3/4: cráneo, cabello, orejas y cuello trasero.',
    targetPsdFolder: 'View-Back-3Q',
    isViewGroup: true,
  },
  view_back0: {
    label: 'Espalda 0 (Back 0)',
    hint: 'Vista opcional totalmente de espaldas: cráneo, cabello, orejas y cuello.',
    targetPsdFolder: 'View-Back-0',
    isViewGroup: true,
  },
  shared_body: {
    label: 'Compartido · Cuerpo, Cuello y Rasgos',
    hint: 'Piezas compartidas entre todas las vistas desde Shared/ (torso, cuello, piernas, nariz, lunar y vello facial).',
    targetPsdFolder: 'Shared',
    isViewGroup: false,
  },
  shared_extras: {
    label: 'Compartido · Reacciones y secundarios',
    hint: 'Rubor, sombra dramática, gotas, mechones laterales y capa/chaqueta trasera.',
    targetPsdFolder: 'Shared',
    isViewGroup: false,
  },
};

function classifySummaryOptionalGroup(slot: RemapSlotSpec): SummaryOptionalGroupId {
  const scope = getSlotViewScope(slot);
  switch (scope) {
    case 'q3':
      return 'view_q3';
    case 'fr':
      return 'view_fr';
    case 'profile':
      return 'view_profile';
    case 'back34':
      return 'view_back34';
    case 'back0':
      return 'view_back0';
    default: {
      const grp = classifySlotContextGroup(slot);
      if (grp === 'reactions' || grp === 'secondary') return 'shared_extras';
      return 'shared_body';
    }
  }
}

export function groupSlotsForSummary(
  slots: RemapSlotSpec[],
  slotMap: Record<string, string>,
  nodes?: Record<string, RigLayerAsset>
): {
  required: RemapSlotSpec[];
  optionalGroups: SummaryOptionalGroup[];
} {
  const required: RemapSlotSpec[] = [];
  const buckets = new Map<SummaryOptionalGroupId, RemapSlotSpec[]>();

  for (const slot of slots) {
    if (!slot.optional || slot.isMinimumViable) {
      required.push(slot);
      continue;
    }
    const g = classifySummaryOptionalGroup(slot);
    const list = buckets.get(g) || [];
    list.push(slot);
    buckets.set(g, list);
  }

  const optionalOrder: SummaryOptionalGroupId[] = [
    'view_q3',
    'view_fr',
    'view_profile',
    'view_back34',
    'view_back0',
    'shared_body',
    'shared_extras',
  ];

  const optionalGroups = optionalOrder
    .map((id): SummaryOptionalGroup | null => {
      const list = buckets.get(id) || [];
      if (list.length === 0) return null;
      const meta = SUMMARY_OPTIONAL_GROUP_META[id];
      return {
        id,
        label: meta.label,
        hint: meta.hint,
        targetPsdFolder: meta.targetPsdFolder,
        isViewGroup: meta.isViewGroup,
        slots: list,
        emptyCount: list.filter(
          (s) => resolveSlotInheritanceInfo(s, slotMap, nodes).status === 'empty'
        ).length,
      };
    })
    .filter((g): g is SummaryOptionalGroup => g !== null);

  return { required, optionalGroups };
}

export interface ResolvedVariantAssignment {
  field: keyof VariantGroupAssignments;
  folderPath: string;
  scope: RigLayerViewScope;
}

const HEAD_ANGLE_ORDER: HeadAngle[] = ['q3', 'fr', 'profile', 'back34', 'back0'];

export function detectVariantScopeFromPath(folderPath: string): RigLayerViewScope {
  const explicit = detectExplicitViewFromPath(folderPath);
  if (explicit) return explicit;
  const parsedView = parseLayerNomenclature(folderPath).view;
  return parsedView || 'shared';
}

export function getVariantAssignmentsForFolder(
  folderPath: string,
  variantFolders: VariantGroupAssignments,
  viewVariantFolders?: Partial<Record<HeadAngle, VariantGroupAssignments>>
): ResolvedVariantAssignment[] {
  const out: ResolvedVariantAssignment[] = [];
  for (const [field, fp] of Object.entries(variantFolders) as Array<
    [keyof VariantGroupAssignments, string | undefined]
  >) {
    if (fp === folderPath) {
      out.push({ field, folderPath: fp, scope: 'shared' });
    }
  }
  if (viewVariantFolders) {
    for (const ang of HEAD_ANGLE_ORDER) {
      const vf = viewVariantFolders[ang];
      if (!vf) continue;
      for (const [field, fp] of Object.entries(vf) as Array<
        [keyof VariantGroupAssignments, string | undefined]
      >) {
        if (fp === folderPath) {
          out.push({ field, folderPath: fp, scope: ang });
        }
      }
    }
  }
  return out;
}

export function findAncestorVariantAssignments(
  nodePath: string,
  variantFolders: VariantGroupAssignments,
  viewVariantFolders?: Partial<Record<HeadAngle, VariantGroupAssignments>>
): ResolvedVariantAssignment[] {
  const hits: ResolvedVariantAssignment[] = [];
  const checkMap = (vf: VariantGroupAssignments | undefined, scope: RigLayerViewScope) => {
    if (!vf) return;
    for (const [field, fp] of Object.entries(vf) as Array<
      [keyof VariantGroupAssignments, string | undefined]
    >) {
      if (fp && nodePath.startsWith(`${fp}/`)) {
        hits.push({ field, folderPath: fp, scope });
      }
    }
  };
  checkMap(variantFolders, 'shared');
  if (viewVariantFolders) {
    for (const ang of HEAD_ANGLE_ORDER) {
      checkMap(viewVariantFolders[ang], ang);
    }
  }
  hits.sort((a, b) => b.folderPath.length - a.folderPath.length);
  return hits;
}

export function listViewVariantAssignmentsForField(
  field: keyof VariantGroupAssignments,
  viewVariantFolders?: Partial<Record<HeadAngle, VariantGroupAssignments>>
): Array<{ angle: HeadAngle; label: string; folderPath: string }> {
  if (!viewVariantFolders) return [];
  const out: Array<{ angle: HeadAngle; label: string; folderPath: string }> = [];
  for (const ang of HEAD_ANGLE_ORDER) {
    const fp = viewVariantFolders[ang]?.[field];
    if (fp) {
      out.push({
        angle: ang,
        label: VIEW_LABELS[ang],
        folderPath: fp,
      });
    }
  }
  return out;
}

export function mergeTouchedVariantFolders(
  rigDefinition: RigDefinition,
  rawLayers: Record<string, RawLayerMeta>,
  touchedPaths: string[],
  canvasWidth?: number
): RigDefinition | null {
  if (touchedPaths.length === 0) return null;
  const detected = autoDetectVariantFoldersByView(rawLayers, { rawLayers, canvasWidth });
  const touches = (folderPath: string) =>
    touchedPaths.some(
      (tp) =>
        tp === folderPath ||
        tp.startsWith(`${folderPath}/`) ||
        folderPath.startsWith(`${tp}/`)
    );

  let changed = false;
  const nextShared: VariantGroupAssignments = { ...rigDefinition.variantFolders };
  for (const [field, fp] of Object.entries(detected.shared) as Array<
    [keyof VariantGroupAssignments, string | undefined]
  >) {
    if (fp && !nextShared[field] && touches(fp)) {
      nextShared[field] = fp;
      changed = true;
    }
  }

  const nextByView: Partial<Record<HeadAngle, VariantGroupAssignments>> = {
    ...(rigDefinition.viewVariantFolders || {}),
  };
  for (const [ang, map] of Object.entries(detected.byView) as Array<
    [HeadAngle, VariantGroupAssignments]
  >) {
    const currentViewMap = { ...(nextByView[ang] || {}) };
    let viewChanged = false;
    for (const [field, fp] of Object.entries(map) as Array<
      [keyof VariantGroupAssignments, string | undefined]
    >) {
      if (fp && !currentViewMap[field] && touches(fp)) {
        currentViewMap[field] = fp;
        viewChanged = true;
        changed = true;
      }
    }
    if (viewChanged) {
      nextByView[ang] = currentViewMap;
    }
  }

  if (!changed) return null;
  return {
    ...rigDefinition,
    variantFolders: nextShared,
    ...(Object.keys(nextByView).length > 0 ? { viewVariantFolders: nextByView } : {}),
  };
}

