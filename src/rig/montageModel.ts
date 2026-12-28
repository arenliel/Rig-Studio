import {
  findAncestorVariantAssignments,
  getSlotViewScope,
  getVariantAssignmentsForFolder,
  resolveSlotInheritanceInfo,
  type ResolvedVariantAssignment,
  type SlotInheritanceInfo,
} from './contextualSlotPicker';
import {
  normalizeToken,
  parseLayerNomenclature,
  scanEyeFolder,
  scanMouthFolder,
  scanSimpleFolder,
  type RawLayerMeta,
} from './nomenclature';
import type { RemapSlotSpec } from './rigLoader';
import { getNodeTripletInfo, stripFrontBackToken, type NodeTripletInfo } from './slotMapping';
import type {
  CustomRigSlotDef,
  HeadAngle,
  RigAssetBundle,
  RigLayerViewScope,
  VariantGroupAssignments,
} from '../types/rig';

export type MontageFilterTag =
  | 'shared'
  | 'view'
  | 'csl'
  | 'uo'
  | 'variant'
  | 'shadow'
  | 'custom'
  | 'unused';

export type MontagePieceKind =
  | 'simple'
  | 'csl'
  | 'uo'
  | 'variant'
  | 'overlay_shadow'
  | 'custom'
  | 'root_container'
  | 'folder';

export interface MontageParentPieceRef {
  label: string;
  folderPath: string;
  kind: 'csl' | 'uo' | 'variant';
  slotInternalPath?: string;
}

export interface MontageNodeSemantics {
  path: string;
  isFolder: boolean;
  scope: RigLayerViewScope;
  isRootContainer: boolean;
  pieceKind: MontagePieceKind;
  isCslGroup: boolean;
  cslChannels: { color?: string; shadow?: string; line?: string };
  isCslSubchannel: boolean;
  cslChannel?: 'color' | 'shadow' | 'line';
  isOverlayShadow: boolean;
  isDepthPairGroup: boolean;
  depthMembers: { under?: string; mid?: string; over?: string };
  isDepthMember: boolean;
  depthRole?: 'under' | 'mid' | 'over';
  variantAssignments: ResolvedVariantAssignment[];
  ancestorVariantAssignments: ResolvedVariantAssignment[];
  directBaseSlots: string[];
  parentPiece?: MontageParentPieceRef;
  customSlots: CustomRigSlotDef[];
  isAssigned: boolean;
  tags: MontageFilterTag[];
}

const COLOR_LEAVES = new Set(['color', 'base', 'fill', 'relleno']);
const SHADOW_LEAVES = new Set(['shadow', 'sombra']);
const LINE_LEAVES = new Set(['line', 'linea', 'lineart']);
const UNDER_LEAVES = new Set(['under', 'back', 'behind', 'detras', 'atras', 'trasero', 'trasera']);
const MID_LEAVES = new Set(['mid', 'middle', 'center', 'medio', 'media', 'central']);
const OVER_LEAVES = new Set(['over', 'front', 'delante', 'frente', 'delantero', 'delantera']);

const OFFICIAL_ROOTS = new Set([
  'shared',
  'view-front',
  'view-3q',
  'view-side',
  'view-back-3q',
  'view-back-0',
]);

function detectScope(rawPath: string): RigLayerViewScope {
  const seg = normalizeToken(rawPath).split('/').filter(Boolean)[0] || '';
  if (seg === 'shared' || seg === 'compartido' || seg === 'common' || seg === 'global') return 'shared';
  if (seg === 'view-front' || seg === 'head-front' || seg === 'vista-frontal') return 'fr';
  if (seg === 'view-3q' || seg === 'head-3q' || seg === 'vista-3q') return 'q3';
  if (seg === 'view-side' || seg === 'view-profile' || seg === 'view-90' || seg === 'head-side') return 'profile';
  if (seg === 'view-back-3q' || seg === 'view-back3q' || seg === 'head-back-3q') return 'back34';
  if (seg === 'view-back-0' || seg === 'view-back0' || seg === 'head-back-0') return 'back0';
  return parseLayerNomenclature(rawPath).view || 'shared';
}

function getDirectChildLayers(
  folderPath: string,
  rawLayers: Record<string, RawLayerMeta>
): Array<{ leaf: string; path: string }> {
  const prefix = `${folderPath}/`;
  const out: Array<{ leaf: string; path: string }> = [];
  for (const key of Object.keys(rawLayers)) {
    if (!key.startsWith(prefix)) continue;
    const rem = key.slice(prefix.length);
    if (!rem || rem.includes('/')) continue;
    out.push({ leaf: rem, path: key });
  }
  return out;
}

export function detectCslChannelsInFolder(
  folderPath: string,
  rawLayers: Record<string, RawLayerMeta>
): { isCsl: boolean; color?: string; shadow?: string; line?: string } {
  const children = getDirectChildLayers(folderPath, rawLayers);
  if (children.length === 0) return { isCsl: false };
  let color: string | undefined;
  let shadow: string | undefined;
  let line: string | undefined;
  for (const ch of children) {
    const low = normalizeToken(ch.leaf);
    if (!color && COLOR_LEAVES.has(low)) color = ch.path;
    else if (!shadow && SHADOW_LEAVES.has(low)) shadow = ch.path;
    else if (!line && LINE_LEAVES.has(low)) line = ch.path;
  }
  const count = (color ? 1 : 0) + (shadow ? 1 : 0) + (line ? 1 : 0);
  // A folder containing non-channel siblings like Shirt-Under/Over is a mixed container, not a pure C·S·L group.
  const isCsl = count >= 2 && Boolean(color || (shadow && line));
  return { isCsl, color, shadow, line };
}

export function detectDepthPairInFolder(
  folderPath: string,
  rawLayers: Record<string, RawLayerMeta>
): { isDepthPair: boolean; under?: string; mid?: string; over?: string } {
  const children = getDirectChildLayers(folderPath, rawLayers);
  if (children.length < 2) return { isDepthPair: false };
  let under: string | undefined;
  let mid: string | undefined;
  let over: string | undefined;
  for (const ch of children) {
    const low = normalizeToken(ch.leaf);
    if (!under && UNDER_LEAVES.has(low)) under = ch.path;
    else if (!mid && MID_LEAVES.has(low)) mid = ch.path;
    else if (!over && OVER_LEAVES.has(low)) over = ch.path;
  }
  if (under && over) {
    return { isDepthPair: true, under, mid, over };
  }
  // Check stem-based sibling pairs inside the same folder (e.g. Scarf-Under + Scarf-Over)
  const stems = new Map<string, { under?: string; mid?: string; over?: string }>();
  for (const ch of children) {
    const parsed = stripFrontBackToken(ch.leaf);
    if (!parsed.role || !parsed.stem) continue;
    const entry = stems.get(parsed.stem) || {};
    if (parsed.role === 'back' && !entry.under) entry.under = ch.path;
    if (parsed.role === 'mid' && !entry.mid) entry.mid = ch.path;
    if (parsed.role === 'front' && !entry.over) entry.over = ch.path;
    stems.set(parsed.stem, entry);
  }
  for (const entry of stems.values()) {
    if (entry.under && entry.over) {
      return { isDepthPair: true, ...entry };
    }
  }
  return { isDepthPair: false };
}

function isStandaloneOverlayShadow(rawPath: string, isCslSubchannel: boolean): boolean {
  if (isCslSubchannel) return false;
  const leafLow = normalizeToken(rawPath.split('/').pop() || rawPath);
  if (leafLow === 'forehead-shadow' || leafLow === 'neck-cast-shadow' || leafLow === 'cast-shadow') {
    return true;
  }
  const parsed = parseLayerNomenclature(rawPath);
  return parsed.role === 'reaction' && /shadow|sombra/.test(leafLow);
}

/**
 * Single source of truth for classifying any PSD folder or layer in Montaje.
 * Mirrors Studio's distinction between:
 *  - `csl`: finish channels (Color/Shadow/Line) belonging to one component
 *  - `overlay_shadow`: independent cast/reaction shadow (e.g. Forehead-Shadow)
 *  - `uo`: physical depth pair (Under/Mid/Over)
 *  - `variant`: Switch folder with interchangeable states
 */
export function classifyRawNodeSemantics(
  nodePath: string,
  isFolder: boolean,
  bundle: RigAssetBundle,
  assignedRawPathSet: Set<string>
): MontageNodeSemantics {
  const scope = detectScope(nodePath);
  const clean = nodePath.replace(/^\/+|\/+$/g, '');
  const isRootContainer = isFolder && !clean.includes('/') && OFFICIAL_ROOTS.has(clean.toLowerCase());

  const customSlots = bundle.rigDefinition.customSlots.filter((cs) =>
    isFolder
      ? cs.sourcePaths.some((sp) => sp.startsWith(`${nodePath}/`))
      : cs.sourcePaths.includes(nodePath)
  );

  const variantAssignments = isFolder
    ? getVariantAssignmentsForFolder(
        nodePath,
        bundle.rigDefinition.variantFolders,
        bundle.rigDefinition.viewVariantFolders
      )
    : [];

  const ancestorVariantAssignments =
    variantAssignments.length === 0
      ? findAncestorVariantAssignments(
          nodePath,
          bundle.rigDefinition.variantFolders,
          bundle.rigDefinition.viewVariantFolders
        )
      : [];

  const directBaseSlots = Object.entries(bundle.slotMap)
    .filter(([, raw]) => raw === nodePath)
    .map(([internalPath]) => internalPath);

  const cslInfo = isFolder ? detectCslChannelsInFolder(nodePath, bundle.rawLayers) : { isCsl: false };
  const depthInfo = isFolder
    ? detectDepthPairInFolder(nodePath, bundle.rawLayers)
    : { isDepthPair: false };

  let isCslSubchannel = false;
  let cslChannel: 'color' | 'shadow' | 'line' | undefined;
  let isDepthMember = false;
  let depthRole: 'under' | 'mid' | 'over' | undefined;
  let parentPiece: MontageParentPieceRef | undefined;

  if (!isFolder) {
    const lastSlash = nodePath.lastIndexOf('/');
    const parentFolder = lastSlash >= 0 ? nodePath.slice(0, lastSlash) : '';
    const leaf = lastSlash >= 0 ? nodePath.slice(lastSlash + 1) : nodePath;
    const leafLow = normalizeToken(leaf);

    if (parentFolder) {
      const parentCsl = detectCslChannelsInFolder(parentFolder, bundle.rawLayers);
      if (parentCsl.isCsl) {
        if (parentCsl.color === nodePath) {
          isCslSubchannel = true;
          cslChannel = 'color';
        } else if (parentCsl.shadow === nodePath) {
          isCslSubchannel = true;
          cslChannel = 'shadow';
        } else if (parentCsl.line === nodePath) {
          isCslSubchannel = true;
          cslChannel = 'line';
        }
        if (isCslSubchannel) {
          const parentSlot = Object.entries(bundle.slotMap).find(
            ([, raw]) =>
              raw === parentFolder ||
              raw === parentCsl.color ||
              raw === parentCsl.shadow ||
              raw === parentCsl.line
          )?.[0];
          parentPiece = {
            label: parentFolder.split('/').pop() || parentFolder,
            folderPath: parentFolder,
            kind: 'csl',
            slotInternalPath: parentSlot,
          };
        }
      }

      if (!isCslSubchannel) {
        const parentDepth = detectDepthPairInFolder(parentFolder, bundle.rawLayers);
        if (parentDepth.isDepthPair) {
          if (parentDepth.under === nodePath) {
            isDepthMember = true;
            depthRole = 'under';
          } else if (parentDepth.mid === nodePath) {
            isDepthMember = true;
            depthRole = 'mid';
          } else if (parentDepth.over === nodePath) {
            isDepthMember = true;
            depthRole = 'over';
          }
          if (isDepthMember) {
            parentPiece = {
              label: parentFolder.split('/').pop() || parentFolder,
              folderPath: parentFolder,
              kind: 'uo',
            };
          }
        }
      }
    }

    if (!isDepthMember) {
      if (UNDER_LEAVES.has(leafLow) || /(^|-)under$/.test(leafLow)) {
        isDepthMember = true;
        depthRole = 'under';
      } else if (MID_LEAVES.has(leafLow) || leafLow === 'middle-lock') {
        isDepthMember = true;
        depthRole = 'mid';
      } else if (OVER_LEAVES.has(leafLow) || /(^|-)over$/.test(leafLow)) {
        isDepthMember = true;
        depthRole = 'over';
      }
    }
  } else {
    // Folder-level check for arm pass folders (Arm-Left-Over / Arm-Left-Under)
    const leafLow = normalizeToken(nodePath.split('/').pop() || nodePath);
    if (/arm-(?:left|right)-under$/.test(leafLow)) {
      isDepthMember = true;
      depthRole = 'under';
    } else if (/arm-(?:left|right)-over$/.test(leafLow)) {
      isDepthMember = true;
      depthRole = 'over';
    }
  }

  if (!parentPiece && ancestorVariantAssignments.length > 0) {
    const anc = ancestorVariantAssignments[0];
    parentPiece = {
      label: anc.folderPath.split('/').pop() || anc.folderPath,
      folderPath: anc.folderPath,
      kind: 'variant',
    };
  }

  const isOverlayShadow = !isFolder && isStandaloneOverlayShadow(nodePath, isCslSubchannel);

  const isAssigned = isFolder
    ? directBaseSlots.length > 0 ||
      variantAssignments.length > 0 ||
      ancestorVariantAssignments.length > 0 ||
      customSlots.length > 0 ||
      Object.keys(bundle.rawLayers).some(
        (k) => k.startsWith(`${nodePath}/`) && assignedRawPathSet.has(k)
      )
    : assignedRawPathSet.has(nodePath) ||
      Boolean(parentPiece?.slotInternalPath) ||
      directBaseSlots.length > 0 ||
      customSlots.length > 0;

  let pieceKind: MontagePieceKind = isFolder ? 'folder' : 'simple';
  if (isRootContainer) pieceKind = 'root_container';
  else if (variantAssignments.length > 0) pieceKind = 'variant';
  else if (cslInfo.isCsl) pieceKind = 'csl';
  else if (depthInfo.isDepthPair) pieceKind = 'uo';
  else if (isOverlayShadow) pieceKind = 'overlay_shadow';
  else if (customSlots.length > 0 && directBaseSlots.length === 0) pieceKind = 'custom';

  const tags: MontageFilterTag[] = [];
  if (scope === 'shared') tags.push('shared');
  else tags.push('view');
  if (cslInfo.isCsl || isCslSubchannel) tags.push('csl');
  if (depthInfo.isDepthPair || isDepthMember) tags.push('uo');
  if (variantAssignments.length > 0 || ancestorVariantAssignments.length > 0) tags.push('variant');
  if (isOverlayShadow) tags.push('shadow');
  if (customSlots.length > 0) tags.push('custom');
  if (!isAssigned && !isRootContainer) tags.push('unused');

  return {
    path: nodePath,
    isFolder,
    scope,
    isRootContainer,
    pieceKind,
    isCslGroup: cslInfo.isCsl,
    cslChannels: { color: cslInfo.color, shadow: cslInfo.shadow, line: cslInfo.line },
    isCslSubchannel,
    cslChannel,
    isOverlayShadow,
    isDepthPairGroup: depthInfo.isDepthPair,
    depthMembers: { under: depthInfo.under, mid: depthInfo.mid, over: depthInfo.over },
    isDepthMember,
    depthRole,
    variantAssignments,
    ancestorVariantAssignments,
    directBaseSlots,
    parentPiece,
    customSlots,
    isAssigned,
    tags,
  };
}

/**
 * Finds the matching canonical slot when a user selects a component folder
 * (e.g. `Shared/Torso`, `View-3Q/Torso`, `Shared/Neck/Base`, `View-Front/Head-Base`).
 */
export function findFolderAssignableBaseSlot(
  folderPath: string,
  canonicalSlots: RemapSlotSpec[]
): RemapSlotSpec | null {
  const norm = normalizeToken(folderPath).replace(/^\/+|\/+$/g, '');
  const scope = detectScope(folderPath);

  const checkMatch = (slot: RemapSlotSpec): boolean => {
    const slotScope = getSlotViewScope(slot);
    if (slotScope !== scope) return false;
    const defNorm = normalizeToken(slot.defaultRawPath);
    if (defNorm === norm) return true;
    const defDir = defNorm.replace(/\/(color|base|fill|relleno)$/, '');
    return defDir === norm;
  };

  return canonicalSlots.find(checkMatch) || null;
}

export type UnifiedVariantField = keyof VariantGroupAssignments;

export interface UnifiedVariantState {
  field: UnifiedVariantField;
  title: string;
  shortLabel: string;
  kind: 'mouth' | 'eye' | 'simple';
  status: 'own' | 'inherited_shared' | 'mirrored' | 'empty';
  ownFolderPath?: string;
  sharedFolderPath?: string;
  effectiveFolderPath?: string;
  count: number;
}

export type UnifiedViewRow =
  | {
      id: string;
      kind: 'slot';
      label: string;
      slot: RemapSlotSpec;
      inheritance: SlotInheritanceInfo;
      tripletInfo: NodeTripletInfo;
      isOverlayShadow?: boolean;
      subChannelPaths: Array<{ label: string; rawPath: string }>;
    }
  | {
      id: string;
      kind: 'depth_group';
      label: string;
      status: 'own' | 'inherited_shared' | 'partial' | 'empty';
      members: Array<{
        roleLabel: string;
        slot: RemapSlotSpec;
        inheritance: SlotInheritanceInfo;
      }>;
    }
  | {
      id: string;
      kind: 'variant';
      label: string;
      status: 'own' | 'inherited_shared' | 'mirrored' | 'empty';
      state: UnifiedVariantState;
    }
  | {
      id: string;
      kind: 'variant_pair';
      label: string;
      status: 'own' | 'inherited_shared' | 'partial' | 'empty';
      members: Array<{
        roleLabel: string;
        state: UnifiedVariantState;
      }>;
    }
  | {
      id: string;
      kind: 'custom';
      label: string;
      customSlot: CustomRigSlotDef;
    };

export type UnifiedSectionId =
  | 'q3'
  | 'fr'
  | 'profile'
  | 'back34'
  | 'back0'
  | 'shared'
  | 'extras';

export interface UnifiedViewSection {
  id: UnifiedSectionId;
  label: string;
  hint: string;
  targetPsdFolder: string;
  angle?: HeadAngle;
  rows: UnifiedViewRow[];
  totalCount: number;
  filledCount: number;
  ownCount: number;
  sharedCount: number;
  mirroredCount: number;
  emptyCount: number;
  status: 'ready' | 'partial' | 'inactive';
}

const VIEW_PREFIX_BY_ANGLE: Record<HeadAngle, 'Aren' | 'Frt' | 'Prof' | 'Back34' | 'Back0'> = {
  q3: 'Aren',
  fr: 'Frt',
  profile: 'Prof',
  back34: 'Back34',
  back0: 'Back0',
};

const VARIANT_META: Record<
  UnifiedVariantField,
  { title: string; shortLabel: string; kind: 'mouth' | 'eye' | 'simple' }
> = {
  mouthFolder: { title: 'Bocas (Mouth & Lip-Sync)', shortLabel: 'Boca', kind: 'mouth' },
  eyesLeftFolder: { title: 'Ojo Izq / Cercano', shortLabel: 'Ojo Izq / Cercano', kind: 'eye' },
  eyesRightFolder: { title: 'Ojo Der / Lejano', shortLabel: 'Ojo Der / Lejano', kind: 'eye' },
  browsLeftFolder: { title: 'Ceja Izq / Cercana', shortLabel: 'Ceja Izq / Cercana', kind: 'simple' },
  browsRightFolder: { title: 'Ceja Der / Lejana', shortLabel: 'Ceja Der / Lejana', kind: 'simple' },
  armsLeftBehindFolder: { title: 'Brazo Izq · Under', shortLabel: 'Under', kind: 'simple' },
  armsLeftFrontFolder: { title: 'Brazo Izq · Over', shortLabel: 'Over', kind: 'simple' },
  armsRightBehindFolder: { title: 'Brazo Der · Under', shortLabel: 'Under', kind: 'simple' },
  armsRightFrontFolder: { title: 'Brazo Der · Over', shortLabel: 'Over', kind: 'simple' },
  handsLeftFolder: { title: 'Manos Izq', shortLabel: 'Manos Izq', kind: 'simple' },
  handsRightFolder: { title: 'Manos Der', shortLabel: 'Manos Der', kind: 'simple' },
};

function countVariantFolderItems(
  kind: 'mouth' | 'eye' | 'simple',
  rawLayers: Record<string, RawLayerMeta>,
  folderPath: string | undefined
): number {
  if (!folderPath) return 0;
  if (kind === 'mouth') return scanMouthFolder(rawLayers, folderPath).length;
  if (kind === 'eye') return scanEyeFolder(rawLayers, folderPath).length;
  return scanSimpleFolder(rawLayers, folderPath).length;
}

function resolveVariantStateForScope(
  bundle: RigAssetBundle,
  field: UnifiedVariantField,
  scope: RigLayerViewScope
): UnifiedVariantState {
  const meta = VARIANT_META[field];
  const sharedFp = bundle.rigDefinition.variantFolders[field] || '';
  if (scope === 'shared') {
    const count = countVariantFolderItems(meta.kind, bundle.rawLayers, sharedFp);
    return {
      field,
      title: meta.title,
      shortLabel: meta.shortLabel,
      kind: meta.kind,
      status: sharedFp ? 'own' : 'empty',
      ownFolderPath: sharedFp || undefined,
      sharedFolderPath: sharedFp || undefined,
      effectiveFolderPath: sharedFp || undefined,
      count,
    };
  }

  const ownFp = bundle.rigDefinition.viewVariantFolders?.[scope]?.[field] || '';
  if (ownFp) {
    return {
      field,
      title: meta.title,
      shortLabel: meta.shortLabel,
      kind: meta.kind,
      status: 'own',
      ownFolderPath: ownFp,
      sharedFolderPath: sharedFp || undefined,
      effectiveFolderPath: ownFp,
      count: countVariantFolderItems(meta.kind, bundle.rawLayers, ownFp),
    };
  }

  // Frontal auto-mirror awareness for eyes, brows, arms, hands
  if (scope === 'fr' && !bundle.rigDefinition.disableFrontalAutoMirror) {
    const mirrorMap: Partial<Record<UnifiedVariantField, UnifiedVariantField>> = {
      eyesRightFolder: 'eyesLeftFolder',
      eyesLeftFolder: 'eyesRightFolder',
      browsRightFolder: 'browsLeftFolder',
      browsLeftFolder: 'browsRightFolder',
      armsRightBehindFolder: 'armsLeftBehindFolder',
      armsLeftBehindFolder: 'armsRightBehindFolder',
      armsRightFrontFolder: 'armsLeftFrontFolder',
      armsLeftFrontFolder: 'armsRightFrontFolder',
      handsRightFolder: 'handsLeftFolder',
      handsLeftFolder: 'handsRightFolder',
    };
    const opp = mirrorMap[field];
    if (opp) {
      const oppOwn = bundle.rigDefinition.viewVariantFolders?.fr?.[opp];
      const oppShared = bundle.rigDefinition.variantFolders[opp];
      const oppPath = oppOwn || oppShared;
      if (oppPath && !sharedFp) {
        return {
          field,
          title: meta.title,
          shortLabel: meta.shortLabel,
          kind: meta.kind,
          status: 'mirrored',
          effectiveFolderPath: oppPath,
          count: countVariantFolderItems(meta.kind, bundle.rawLayers, oppPath),
        };
      }
    }
  }

  // 3/4 does not inherit Shared/Eye-Right or Shared/Brow-Right
  const q3Blocked =
    scope === 'q3' && (field === 'eyesRightFolder' || field === 'browsRightFolder');
  if (sharedFp && !q3Blocked) {
    return {
      field,
      title: meta.title,
      shortLabel: meta.shortLabel,
      kind: meta.kind,
      status: 'inherited_shared',
      sharedFolderPath: sharedFp,
      effectiveFolderPath: sharedFp,
      count: countVariantFolderItems(meta.kind, bundle.rawLayers, sharedFp),
    };
  }

  return {
    field,
    title: meta.title,
    shortLabel: meta.shortLabel,
    kind: meta.kind,
    status: 'empty',
    sharedFolderPath: sharedFp && !q3Blocked ? sharedFp : undefined,
    count: 0,
  };
}

function buildSlotRow(
  bundle: RigAssetBundle,
  slot: RemapSlotSpec,
  overrideLabel?: string
): Extract<UnifiedViewRow, { kind: 'slot' }> {
  const inheritance = resolveSlotInheritanceInfo(slot, bundle.slotMap, bundle.nodes);
  const tripletTargetKey =
    inheritance.status === 'inherited_shared' && inheritance.sharedSourceSlot
      ? inheritance.sharedSourceSlot
      : slot.internalPath;
  const tripletInfo = getNodeTripletInfo(bundle.nodes, tripletTargetKey);

  const subChannelPaths: Array<{ label: string; rawPath: string }> = [];
  if (tripletInfo.hasTriplet) {
    if (tripletInfo.colorKey && bundle.nodes[tripletInfo.colorKey]) {
      subChannelPaths.push({ label: 'Color', rawPath: bundle.nodes[tripletInfo.colorKey].sourcePath });
    }
    if (tripletInfo.shadowKey && bundle.nodes[tripletInfo.shadowKey]) {
      subChannelPaths.push({ label: 'Shadow', rawPath: bundle.nodes[tripletInfo.shadowKey].sourcePath });
    }
    if (tripletInfo.lineKey && bundle.nodes[tripletInfo.lineKey]) {
      subChannelPaths.push({ label: 'Line', rawPath: bundle.nodes[tripletInfo.lineKey].sourcePath });
    }
  }

  const cleanLabel =
    overrideLabel ||
    (slot.label.includes(' · ') ? slot.label.slice(slot.label.indexOf(' · ') + 3) : slot.label);

  return {
    id: `slot:${slot.internalPath}`,
    kind: 'slot',
    label: cleanLabel,
    slot,
    inheritance,
    tripletInfo,
    isOverlayShadow: slot.internalPath === 'Reactions/Forehead-Shadow',
    subChannelPaths,
  };
}

function aggregateStatuses(
  statuses: Array<'own' | 'inherited_shared' | 'mirrored' | 'empty'>
): 'own' | 'inherited_shared' | 'partial' | 'empty' {
  const filled = statuses.filter((s) => s !== 'empty');
  if (filled.length === 0) return 'empty';
  if (filled.length < statuses.length) return 'partial';
  if (filled.every((s) => s === 'inherited_shared')) return 'inherited_shared';
  if (filled.some((s) => s === 'own' || s === 'mirrored')) return 'own';
  return 'inherited_shared';
}

function computeSectionStats(
  rows: UnifiedViewRow[],
  isView: boolean,
  hasOwnHeadBase: boolean
): Pick<
  UnifiedViewSection,
  'totalCount' | 'filledCount' | 'ownCount' | 'sharedCount' | 'mirroredCount' | 'emptyCount' | 'status'
> {
  let ownCount = 0;
  let sharedCount = 0;
  let mirroredCount = 0;
  let emptyCount = 0;

  for (const r of rows) {
    if (r.kind === 'custom') {
      ownCount += 1;
      continue;
    }
    const st =
      r.kind === 'slot'
        ? r.inheritance.status
        : r.kind === 'variant'
          ? r.state.status
          : r.status;
    if (st === 'own') ownCount += 1;
    else if (st === 'inherited_shared') sharedCount += 1;
    else if (st === 'mirrored') mirroredCount += 1;
    else if (st === 'partial') ownCount += 1;
    else emptyCount += 1;
  }

  const totalCount = rows.length;
  const filledCount = ownCount + sharedCount + mirroredCount;
  const status: 'ready' | 'partial' | 'inactive' = isView
    ? !hasOwnHeadBase && ownCount === 0
      ? 'inactive'
      : hasOwnHeadBase && emptyCount <= Math.floor(totalCount * 0.45)
        ? 'ready'
        : hasOwnHeadBase || ownCount > 0
          ? 'partial'
          : 'inactive'
    : filledCount > 0
      ? emptyCount === 0
        ? 'ready'
        : 'partial'
      : 'inactive';

  return { totalCount, filledCount, ownCount, sharedCount, mirroredCount, emptyCount, status };
}

/**
 * Builds the unified Inspector tree grouped by View (complete character view per angle),
 * Shared base, and Extras (Reactions & Secondary) — eliminating the isolated
 * Partes Base / Variantes / Custom islands.
 */
export function buildUnifiedViewSections(
  bundle: RigAssetBundle,
  canonicalSlots: RemapSlotSpec[]
): UnifiedViewSection[] {
  const slotByPath = new Map(canonicalSlots.map((s) => [s.internalPath, s]));
  const sections: UnifiedViewSection[] = [];

  const viewDefs: Array<{
    id: HeadAngle;
    label: string;
    hint: string;
    targetPsdFolder: string;
    legsKey: string;
    isBack: boolean;
  }> = [
    {
      id: 'q3',
      label: 'Vista 3/4',
      hint: 'Todas las piezas de la vista 3/4: cabeza, cabello, rostro, cuello, torso, brazos, piernas y accesorios.',
      targetPsdFolder: 'View-3Q',
      legsKey: 'Legs-S',
      isBack: false,
    },
    {
      id: 'fr',
      label: 'Vista Frontal (0)',
      hint: 'Todas las piezas de la vista Frontal (simetría Left / Right).',
      targetPsdFolder: 'View-Front',
      legsKey: 'Legs-F',
      isBack: false,
    },
    {
      id: 'profile',
      label: 'Perfil 90°',
      hint: 'Vista lateral completa: ojo, ceja, boca, nariz, cuello, torso y extremidades.',
      targetPsdFolder: 'View-Side',
      legsKey: 'Legs-Side',
      isBack: false,
    },
    {
      id: 'back34',
      label: 'Espalda 3/4',
      hint: 'Vista trasera 3/4 sin rostro: nuca, cabello, oreja cercana, torso, brazos y piernas.',
      targetPsdFolder: 'View-Back-3Q',
      legsKey: 'Legs-Back-3Q',
      isBack: true,
    },
    {
      id: 'back0',
      label: 'Espalda 0',
      hint: 'Vista trasera simétrica sin rostro: nuca, cabello, orejas, torso, brazos y piernas.',
      targetPsdFolder: 'View-Back-0',
      legsKey: 'Legs-Back-0',
      isBack: true,
    },
  ];

  for (const vd of viewDefs) {
    const pfx = VIEW_PREFIX_BY_ANGLE[vd.id];
    const rows: UnifiedViewRow[] = [];

    const pushSlot = (internalPath: string, overrideLabel?: string) => {
      const s = slotByPath.get(internalPath);
      if (s) rows.push(buildSlotRow(bundle, s, overrideLabel));
    };

    const pushDepthSlots = (
      id: string,
      label: string,
      members: Array<{ roleLabel: string; internalPath: string }>
    ) => {
      const resolved = members
        .map((m) => {
          const s = slotByPath.get(m.internalPath);
          if (!s) return null;
          return {
            roleLabel: m.roleLabel,
            slot: s,
            inheritance: resolveSlotInheritanceInfo(s, bundle.slotMap, bundle.nodes),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      if (resolved.length === 0) return;
      rows.push({
        id,
        kind: 'depth_group',
        label,
        status: aggregateStatuses(resolved.map((m) => m.inheritance.status)),
        members: resolved,
      });
    };

    const pushVariant = (field: UnifiedVariantField, label: string) => {
      const state = resolveVariantStateForScope(bundle, field, vd.id);
      rows.push({
        id: `var:${vd.id}:${field}`,
        kind: 'variant',
        label,
        status: state.status,
        state,
      });
    };

    const pushVariantPair = (
      id: string,
      label: string,
      members: Array<{ roleLabel: string; field: UnifiedVariantField }>
    ) => {
      const resolved = members.map((m) => ({
        roleLabel: m.roleLabel,
        state: resolveVariantStateForScope(bundle, m.field, vd.id),
      }));
      rows.push({
        id,
        kind: 'variant_pair',
        label,
        status: aggregateStatuses(resolved.map((m) => m.state.status)),
        members: resolved,
      });
    };

    // Anatomical order mirroring Studio
    pushSlot(`${pfx}/Head-Base`, 'Cráneo Base [C·S·L]');
    pushDepthSlots(`depth:${vd.id}:hair`, 'Cabello [U/M/O]', [
      { roleLabel: 'Under', internalPath: `${pfx}/Back-Hair` },
      ...(vd.isBack ? [] : [{ roleLabel: 'Mid', internalPath: `${pfx}/Middle-Lock` }]),
      { roleLabel: 'Over', internalPath: `${pfx}/Front-Hair` },
    ]);

    if (vd.id === 'profile') {
      pushSlot(`${pfx}/Left-Ear`, 'Oreja (Ear-Side)');
    } else if (vd.id === 'q3' || vd.id === 'back34') {
      pushSlot(`${pfx}/Left-Ear`, 'Oreja Cercana (Ear-Near)');
      pushSlot(`${pfx}/Right-Ear`, 'Oreja Lejana (Ear-Far)');
    } else {
      pushSlot(`${pfx}/Left-Ear`, 'Oreja Izquierda (Ear-Left)');
      pushSlot(`${pfx}/Right-Ear`, 'Oreja Derecha (Ear-Right)');
    }

    if (!vd.isBack) {
      if (vd.id === 'profile') {
        pushSlot('Prof/Face/Eye', 'Ojo Único (Eye-Side)');
        pushSlot('Prof/Face/Eyebrow', 'Ceja Única (Brow-Side)');
        pushSlot('Prof/Face/Mouth', 'Boca Lateral (Mouth-Side)');
      } else {
        pushVariant('eyesLeftFolder', vd.id === 'q3' ? 'Ojo Cercano (Near)' : 'Ojo Izquierdo (Left)');
        pushVariant('eyesRightFolder', vd.id === 'q3' ? 'Ojo Lejano (Far)' : 'Ojo Derecho (Right)');
        pushVariant('browsLeftFolder', vd.id === 'q3' ? 'Ceja Cercana (Near)' : 'Ceja Izquierda (Left)');
        pushVariant('browsRightFolder', vd.id === 'q3' ? 'Ceja Lejana (Far)' : 'Ceja Derecha (Right)');
        pushVariant('mouthFolder', 'Boca y Lip-Sync');
      }
      pushSlot(`${pfx}/Face/Nose`, vd.id === 'profile' ? 'Nariz (Nose-Side)' : 'Nariz (Nose)');
      pushSlot(`${pfx}/Mole`, 'Lunar / Marca (Mole)');
      pushSlot(`${pfx}/Face/Resting-Mouth/Face-Hair`, 'Vello Facial (Face-Hair)');
    }

    pushSlot(`${pfx}/Neck/Base/Color`, 'Cuello Base [C·S·L]');
    pushDepthSlots(`depth:${vd.id}:shirt`, 'Cuello de Camisa [U/O]', [
      { roleLabel: 'Under', internalPath: `${pfx}/Neck/Shirt-Back` },
      { roleLabel: 'Over', internalPath: `${pfx}/Neck/Shirt-Front` },
    ]);

    pushSlot(`${pfx}/Body/Torso/Base`, 'Torso [C·S·L]');
    pushVariantPair(`varpair:${vd.id}:arm-left`, 'Brazo Izquierdo [U/O]', [
      { roleLabel: 'Under', field: 'armsLeftBehindFolder' },
      { roleLabel: 'Over', field: 'armsLeftFrontFolder' },
    ]);
    pushVariantPair(`varpair:${vd.id}:arm-right`, 'Brazo Derecho [U/O]', [
      { roleLabel: 'Under', field: 'armsRightBehindFolder' },
      { roleLabel: 'Over', field: 'armsRightFrontFolder' },
    ]);
    pushVariant('handsLeftFolder', 'Manos Izquierdas');
    pushVariant('handsRightFolder', 'Manos Derechas');
    pushSlot(`${pfx}/Body/${vd.legsKey}`, 'Piernas [C·S·L]');

    // Custom accessories visible in this view
    for (const cs of bundle.rigDefinition.customSlots) {
      if (cs.views === 'all' || cs.views.includes(vd.id)) {
        rows.push({
          id: `custom:${vd.id}:${cs.id}`,
          kind: 'custom',
          label: cs.label,
          customSlot: cs,
        });
      }
    }

    const hasOwnHeadBase = Boolean(bundle.slotMap[`${pfx}/Head-Base`] || bundle.nodes[`${pfx}/Head-Base`]);
    sections.push({
      id: vd.id,
      label: vd.label,
      hint: vd.hint,
      targetPsdFolder: vd.targetPsdFolder,
      angle: vd.id,
      rows,
      ...computeSectionStats(rows, true, hasOwnHeadBase),
    });
  }

  // SHARED SECTION (Base común reutilizable)
  const sharedRows: UnifiedViewRow[] = [];
  const pushSharedSlot = (internalPath: string, overrideLabel?: string) => {
    const s = slotByPath.get(internalPath);
    if (s) sharedRows.push(buildSlotRow(bundle, s, overrideLabel));
  };
  const pushSharedDepth = (
    id: string,
    label: string,
    members: Array<{ roleLabel: string; internalPath: string }>
  ) => {
    const resolved = members
      .map((m) => {
        const s = slotByPath.get(m.internalPath);
        if (!s) return null;
        return {
          roleLabel: m.roleLabel,
          slot: s,
          inheritance: resolveSlotInheritanceInfo(s, bundle.slotMap, bundle.nodes),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    if (resolved.length === 0) return;
    sharedRows.push({
      id,
      kind: 'depth_group',
      label,
      status: aggregateStatuses(resolved.map((m) => m.inheritance.status)),
      members: resolved,
    });
  };
  const pushSharedVar = (field: UnifiedVariantField, label: string) => {
    const state = resolveVariantStateForScope(bundle, field, 'shared');
    sharedRows.push({
      id: `var:shared:${field}`,
      kind: 'variant',
      label,
      status: state.status,
      state,
    });
  };
  const pushSharedVarPair = (
    id: string,
    label: string,
    members: Array<{ roleLabel: string; field: UnifiedVariantField }>
  ) => {
    const resolved = members.map((m) => ({
      roleLabel: m.roleLabel,
      state: resolveVariantStateForScope(bundle, m.field, 'shared'),
    }));
    sharedRows.push({
      id,
      kind: 'variant_pair',
      label,
      status: aggregateStatuses(resolved.map((m) => m.state.status)),
      members: resolved,
    });
  };

  pushSharedSlot('Body/Torso/Base', 'Torso Base [C·S·L]');
  pushSharedSlot('Shared/Neck/Base/Color', 'Cuello Base [C·S·L]');
  pushSharedDepth('depth:shared:shirt', 'Cuello de Camisa [U/O]', [
    { roleLabel: 'Under', internalPath: 'Shared/Neck/Shirt-Back' },
    { roleLabel: 'Over', internalPath: 'Shared/Neck/Shirt-Front' },
  ]);
  pushSharedVar('mouthFolder', 'Bocas (Mouth & Lip-Sync)');
  pushSharedVar('eyesLeftFolder', 'Ojo Izquierdo (Eye-Left)');
  pushSharedVar('eyesRightFolder', 'Ojo Derecho (Eye-Right)');
  pushSharedVar('browsLeftFolder', 'Ceja Izquierda (Brow-Left)');
  pushSharedVar('browsRightFolder', 'Ceja Derecha (Brow-Right)');
  pushSharedVarPair('varpair:shared:arm-left', 'Brazo Izquierdo [U/O]', [
    { roleLabel: 'Under', field: 'armsLeftBehindFolder' },
    { roleLabel: 'Over', field: 'armsLeftFrontFolder' },
  ]);
  pushSharedVarPair('varpair:shared:arm-right', 'Brazo Derecho [U/O]', [
    { roleLabel: 'Under', field: 'armsRightBehindFolder' },
    { roleLabel: 'Over', field: 'armsRightFrontFolder' },
  ]);
  pushSharedVar('handsLeftFolder', 'Manos Izquierdas');
  pushSharedVar('handsRightFolder', 'Manos Derechas');
  pushSharedSlot('Body/Legs-F', 'Piernas Frontal');
  pushSharedSlot('Body/Legs-S', 'Piernas 3/4');
  pushSharedSlot('Body/Legs-Side', 'Piernas Perfil 90°');
  pushSharedSlot('Body/Legs-Back-3Q', 'Piernas Espalda 3/4');
  pushSharedSlot('Body/Legs-Back-0', 'Piernas Espalda 0');
  pushSharedSlot('Shared/Face/Nose', 'Nariz Compartida');
  pushSharedSlot('Shared/Mole', 'Lunar / Marca');
  pushSharedSlot('Shared/Face/Resting-Mouth/Face-Hair', 'Vello Facial');

  sections.push({
    id: 'shared',
    label: 'Shared · Base Compartida',
    hint: 'Activos que se reutilizan automáticamente en todas las vistas sin override propio.',
    targetPsdFolder: 'Shared',
    rows: sharedRows,
    ...computeSectionStats(sharedRows, false, false),
  });

  // EXTRAS (Reacciones y Secundarios)
  const extraRows: UnifiedViewRow[] = [];
  for (const path of [
    'Reactions/Blush',
    'Reactions/Forehead-Shadow',
    'Reactions/Sweat-Drop',
    'Reactions/Anger-Vein',
    'Secondary/Side-Hair-Right',
    'Secondary/Side-Hair-Left',
    'Secondary/Cloak',
  ]) {
    const s = slotByPath.get(path);
    if (s) extraRows.push(buildSlotRow(bundle, s));
  }
  sections.push({
    id: 'extras',
    label: 'Reacciones y Secundarios',
    hint: 'Rubor, sombra dramática (independiente de C·S·L), gotas, mechones laterales y capa trasera.',
    targetPsdFolder: 'Shared',
    rows: extraRows,
    ...computeSectionStats(extraRows, false, false),
  });

  return sections;
}

export interface CompactInheritanceRow {
  angle: HeadAngle;
  label: string;
  cells: Array<{
    key: string;
    label: string;
    status: 'own' | 'inherited_shared' | 'mirrored' | 'empty' | 'na';
    hasTriplet: boolean;
  }>;
}

/**
 * Single source of truth for the compact, clickable Inheritance overview matrix.
 * Reads directly from `buildUnifiedViewSections` so it never drifts from the Inspector.
 */
export function buildCompactInheritanceMatrix(
  sections: UnifiedViewSection[]
): CompactInheritanceRow[] {
  const byId = new Map(sections.map((s) => [s.id, s]));
  const defs: Array<{ angle: HeadAngle; label: string }> = [
    { angle: 'q3', label: '3/4' },
    { angle: 'fr', label: 'Frontal' },
    { angle: 'profile', label: 'Perfil' },
    { angle: 'back34', label: 'Esp. 3/4' },
    { angle: 'back0', label: 'Esp. 0' },
  ];

  const getRowStatus = (
    sec: UnifiedViewSection,
    predicate: (r: UnifiedViewRow) => boolean
  ): { status: 'own' | 'inherited_shared' | 'mirrored' | 'empty' | 'na'; hasTriplet: boolean } => {
    const found = sec.rows.find(predicate);
    if (!found) return { status: 'na', hasTriplet: false };
    if (found.kind === 'slot') {
      return {
        status: found.inheritance.status,
        hasTriplet: found.tripletInfo.hasTriplet,
      };
    }
    if (found.kind === 'variant') {
      return { status: found.state.status, hasTriplet: false };
    }
    if (found.kind === 'depth_group' || found.kind === 'variant_pair') {
      return {
        status: found.status === 'partial' ? 'own' : found.status,
        hasTriplet: false,
      };
    }
    return { status: 'own', hasTriplet: false };
  };

  return defs.map(({ angle, label }) => {
    const sec = byId.get(angle);
    if (!sec) {
      return { angle, label, cells: [] };
    }
    const isBack = angle === 'back34' || angle === 'back0';
    return {
      angle,
      label,
      cells: [
        {
          key: 'head',
          label: 'Cráneo',
          ...getRowStatus(sec, (r) => r.kind === 'slot' && r.slot.internalPath.endsWith('/Head-Base')),
        },
        {
          key: 'torso',
          label: 'Torso',
          ...getRowStatus(sec, (r) => r.kind === 'slot' && r.slot.internalPath.endsWith('/Body/Torso/Base')),
        },
        {
          key: 'neck',
          label: 'Cuello',
          ...getRowStatus(sec, (r) => r.kind === 'slot' && r.slot.internalPath.endsWith('/Neck/Base/Color')),
        },
        {
          key: 'eyes',
          label: 'Ojos',
          ...(isBack
            ? { status: 'na' as const, hasTriplet: false }
            : getRowStatus(
                sec,
                (r) =>
                  (r.kind === 'variant' && r.state.field === 'eyesLeftFolder') ||
                  (r.kind === 'slot' && r.slot.internalPath === 'Prof/Face/Eye')
              )),
        },
        {
          key: 'mouth',
          label: 'Boca',
          ...(isBack
            ? { status: 'na' as const, hasTriplet: false }
            : getRowStatus(
                sec,
                (r) =>
                  (r.kind === 'variant' && r.state.field === 'mouthFolder') ||
                  (r.kind === 'slot' && r.slot.internalPath === 'Prof/Face/Mouth')
              )),
        },
        {
          key: 'arms',
          label: 'Brazos',
          ...getRowStatus(sec, (r) => r.id.endsWith(':arm-left')),
        },
      ],
    };
  });
}
