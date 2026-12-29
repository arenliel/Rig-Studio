import { writePsd, type Layer, type Psd } from 'ag-psd';
import {
  OFFICIAL_CLOSED_EYE_STATES,
  OFFICIAL_MOUTH_LETTERS,
  OFFICIAL_VIEW_FOLDERS,
} from './psdTemplateGenerator';
import { buildRigBundleFromRaw } from './rigLoader';
import type { HeadAngle, RigAssetBundle, VariantGroupAssignments } from '../types/rig';

export interface MouthChartParityItem {
  chart: string;
  presentLetters: string[];
  missingLetters: string[];
  isComplete: boolean;
}

export interface ViewSideAudit {
  present: boolean;
  eyeStateCount: number;
  hasClosedEyeState: boolean;
  browStateCount: number;
  hasRestingMouth: boolean;
  mouthChartLetters: string[];
  missingMouthLetters: string[];
  isComplete: boolean;
}

export interface StrictPathCheck {
  rawPath: string;
  ok: boolean;
  isFolder?: boolean;
  issue?: string;
  suggestedPath?: string;
}

export interface PsdStandardAuditReport {
  canvasWidth: number;
  canvasHeight: number;
  isStandardCanvas: boolean;
  mouthChartParity: MouthChartParityItem[];
  allMouthChartsComplete: boolean;
  viewSide: ViewSideAudit;
  strictPathIssues: StrictPathCheck[];
  nonStandardCount: number;
  tripletNodesCount: number;
}

const VALID_ROOT_FOLDERS = new Set<string>(['Shared', ...OFFICIAL_VIEW_FOLDERS]);
const CANONICAL_ROOT_BY_LOWER = new Map<string, string>(
  Array.from(VALID_ROOT_FOLDERS).map((r) => [r.toLowerCase(), r])
);

const VIEW_FOLDER_TO_ANGLE: Record<string, HeadAngle> = {
  'view-front': 'fr',
  'view-3q': 'q3',
  'view-side': 'profile',
  'view-back-3q': 'back34',
  'view-back-0': 'back0',
};

function inferScopeFromPath(path: string): HeadAngle | 'shared' | null {
  const clean = normalizeLayerPath(path);
  const root = clean.split('/')[0]?.toLowerCase();
  if (!root) return null;
  if (root === 'shared') return 'shared';
  return VIEW_FOLDER_TO_ANGLE[root] ?? null;
}

const LEGACY_ROOT_SUGGESTIONS: Array<[RegExp, string]> = [
  [/^Front-View\/0-Head\/Head-Front\//i, 'View-Front/'],
  [/^Front-View\/3-4-Head\/Front-Head\//i, 'View-3Q/'],
  [/^Front-View\/Profile-Head\/Front-Head\//i, 'View-Side/'],
  [/^Front-View\/Profile-Head\//i, 'View-Side/'],
  [/^Front-View\/3-4-Back-Head\/Head-Back\//i, 'View-Back-3Q/'],
  [/^Front-View\/0-Back-Head\/Head-Back\//i, 'View-Back-0/'],
  [/^Front-View\/Mouth\//i, 'Shared/Mouth/'],
  [/^Front-View\/Torso\//i, 'Shared/Torso/'],
  [/^Front-View\/Left-Side\/Eye\//i, 'Shared/Eye-Left/'],
  [/^Front-View\/Left-Side\/Eyebrow\//i, 'Shared/Brow-Left/'],
  [/^Front-View\/Right-Side\/Eye\//i, 'Shared/Eye-Right/'],
  [/^Front-View\/Right-Side\/Eyebrow\//i, 'Shared/Brow-Right/'],
  [/^Front-View\/Far-Eye\/Eyes\//i, 'View-3Q/Eye-Far/'],
  [/^Front-View\/Far-Eye\/Eyebrows\//i, 'View-3Q/Brow-Far/'],
  [/^Front-View\/Left-Arm-Front\//i, 'Shared/Arm-Left-Over/'],
  [/^Front-View\/Left-Arm-Behind\//i, 'Shared/Arm-Left-Under/'],
  [/^Front-View\/Right-Arm-Front\//i, 'Shared/Arm-Right-Over/'],
  [/^Front-View\/Right-Arm-Behind\//i, 'Shared/Arm-Right-Under/'],
  [/^Front-View\/Reactions\//i, 'Shared/Reactions/'],
  [/^Front-View\//i, 'Shared/'],
  [/^Head-Front\//i, 'View-Front/'],
  [/^Head-3Q\//i, 'View-3Q/'],
  [/^Head-Side\//i, 'View-Side/'],
  [/^Head-Back-3Q\//i, 'View-Back-3Q/'],
  [/^Head-Back-0\//i, 'View-Back-0/'],
];

export function evaluateStrictOfficialPath(rawPath: string, isFolder = false): StrictPathCheck {
  const clean = normalizeLayerPath(rawPath);
  const segs = clean.split('/').filter(Boolean);
  if (segs.length === 0) {
    return { rawPath, ok: true };
  }
  const finalize = (check: StrictPathCheck): StrictPathCheck => {
    const withKind: StrictPathCheck = isFolder ? { ...check, isFolder: true } : check;
    if (withKind.ok || !withKind.suggestedPath) return withKind;
    const normSuggested = normalizeLayerPath(withKind.suggestedPath);
    if (
      !normSuggested ||
      normSuggested === clean ||
      (isFolder && normSuggested.startsWith(`${clean}/`))
    ) {
      const { suggestedPath: _drop, ...rest } = withKind;
      return rest;
    }
    return { ...withKind, suggestedPath: normSuggested };
  };

  if (isFolder && segs.length === 1) {
    const root = segs[0];
    if (VALID_ROOT_FOLDERS.has(root)) {
      return { rawPath: clean, ok: true, isFolder: true };
    }
    const canonicalRoot = CANONICAL_ROOT_BY_LOWER.get(root.toLowerCase());
    if (canonicalRoot) {
      return finalize({
        rawPath: clean,
        ok: false,
        issue: `Usa mayúscula inicial oficial: "${canonicalRoot}".`,
        suggestedPath: canonicalRoot,
      });
    }
    let suggested: string | undefined;
    for (const [rx, rep] of LEGACY_ROOT_SUGGESTIONS) {
      if (rx.test(`${clean}/`)) {
        suggested = `${clean}/`.replace(rx, rep).replace(/\/+$/, '');
        break;
      }
    }
    return finalize({
      rawPath: clean,
      ok: false,
      issue: `Carpeta raíz "${root}" no sigue el estándar oficial.`,
      ...(suggested && suggested !== clean ? { suggestedPath: suggested } : {}),
    });
  }
  if (segs.length < 2) {
    const root = segs[0];
    if (VALID_ROOT_FOLDERS.has(root)) {
      return { rawPath: clean, ok: true };
    }
    const canonicalRoot = CANONICAL_ROOT_BY_LOWER.get(root.toLowerCase());
    if (canonicalRoot) {
      return finalize({
        rawPath: clean,
        ok: false,
        issue: `Usa mayúscula inicial oficial: "${canonicalRoot}".`,
        suggestedPath: canonicalRoot,
      });
    }
    return finalize({
      rawPath: clean,
      ok: false,
      issue: 'Capa fuera de carpeta oficial (Shared/ o View-*).',
      suggestedPath: `Shared/${clean}`,
    });
  }
  const root = segs[0];
  if (!VALID_ROOT_FOLDERS.has(root)) {
    const canonicalRoot = CANONICAL_ROOT_BY_LOWER.get(root.toLowerCase());
    if (canonicalRoot) {
      const folderSegCount = isFolder ? segs.length : segs.length - 1;
      const collapsed: string[] = [canonicalRoot];
      for (let i = 1; i < folderSegCount; i++) {
        if (segs[i].toLowerCase() === collapsed[collapsed.length - 1].toLowerCase()) continue;
        collapsed.push(segs[i]);
      }
      if (!isFolder) collapsed.push(segs[segs.length - 1]);
      return finalize({
        rawPath: clean,
        ok: false,
        issue: `Usa mayúscula inicial oficial: "${canonicalRoot}".`,
        suggestedPath: collapsed.join('/'),
      });
    }
    let suggested: string | undefined;
    for (const [rx, rep] of LEGACY_ROOT_SUGGESTIONS) {
      if (rx.test(clean)) {
        suggested = clean.replace(rx, rep);
        break;
      }
    }
    return finalize({
      rawPath: clean,
      ok: false,
      issue: `Carpeta raíz "${root}" no sigue el estándar oficial.`,
      suggestedPath: suggested ?? `Shared/${clean}`,
    });
  }

  // Auto-repair accidentally duplicated consecutive folders (e.g. Shared/Shared/...,
  // View-Front/View-Front/..., Neck/Base/Base/..., Neck/Shirt/Shirt/...).
  // For leaf layers, only inspect folder segments (exclude matching final leaf name like Nose/Nose).
  const folderSegCount = isFolder ? segs.length : segs.length - 1;
  if (folderSegCount >= 2) {
    const collapsed: string[] = [segs[0]];
    let foundDuplicateSeg: string | null = null;
    for (let i = 1; i < folderSegCount; i++) {
      if (segs[i].toLowerCase() === collapsed[collapsed.length - 1].toLowerCase()) {
        if (!foundDuplicateSeg) foundDuplicateSeg = segs[i];
        continue;
      }
      collapsed.push(segs[i]);
    }
    if (foundDuplicateSeg) {
      if (!isFolder) collapsed.push(segs[segs.length - 1]);
      return finalize({
        rawPath: clean,
        ok: false,
        issue: `Carpeta "${foundDuplicateSeg}" duplicada en la ruta.`,
        suggestedPath: collapsed.join('/'),
      });
    }
  }

  const lower = clean.toLowerCase();
  if (lower.includes('paint layer')) {
    return finalize({
      rawPath: clean,
      ok: false,
      issue: 'Nombre genérico de capa ("Paint Layer"). Renómbrala con su estado artístico.',
    });
  }
  if (lower.includes('thin-pupils')) {
    return finalize({
      rawPath: clean,
      ok: false,
      issue: 'Nombre heredado ("Thin-Pupils"). Usa "Narrow-Pupils" o "Wide-Pupils".',
      suggestedPath: clean
        .replace(/Thin-Pupils-2/gi, 'Narrow-Pupils')
        .replace(/Thin-Pupils/gi, 'Wide-Pupils'),
    });
  }
  if (/(^|\/)(frente|medio|trasero)(\/|$)/i.test(clean)) {
    return finalize({
      rawPath: clean,
      ok: false,
      issue: 'Usa sufijos oficiales en inglés (Over/Under o Front/Mid/Back).',
    });
  }
  if (!isFolder) {
    const flatNeckShirt = clean.match(/^(.*\/Neck)\/Shirt-(Under|Over)$/i);
    if (flatNeckShirt) {
      const side = flatNeckShirt[2].toLowerCase() === 'over' ? 'Over' : 'Under';
      return finalize({
        rawPath: clean,
        ok: false,
        issue: 'Separa el cuello de camisa en la subcarpeta oficial Neck/Shirt/[Under, Over].',
        suggestedPath: `${flatNeckShirt[1]}/Shirt/${side}`,
      });
    }
    const flatNeckBase = clean.match(/^(.*\/Neck)\/(Color|Base|Shadow|Line)$/i);
    if (flatNeckBase) {
      const leafLower = flatNeckBase[2].toLowerCase();
      const targetLeaf =
        leafLower === 'shadow' ? 'Shadow' : leafLower === 'line' ? 'Line' : 'Color';
      return finalize({
        rawPath: clean,
        ok: false,
        issue: 'Separa el cuello base en la subcarpeta oficial Neck/Base/[Color, Shadow, Line].',
        suggestedPath: `${flatNeckBase[1]}/Base/${targetLeaf}`,
      });
    }
  }
  return isFolder ? { rawPath: clean, ok: true, isFolder: true } : { rawPath: clean, ok: true };
}

export function evaluateMouthChartParity(bundle: RigAssetBundle): MouthChartParityItem[] {
  const chartMap = new Map<string, Set<string>>();

  // 1. Inspect resolved rig nodes
  for (const key of Object.keys(bundle.nodes)) {
    const m = key.match(/\/Face\/Mouth\/([^/]+)\/([A-H])$/);
    if (m) {
      const [, chart, letter] = m;
      if (!chartMap.has(chart)) chartMap.set(chart, new Set());
      chartMap.get(chart)!.add(letter);
    }
  }

  // 2. Also inspect raw PSD layers directly under Mouth/ folders
  for (const rp of Object.keys(bundle.rawLayers)) {
    const m = rp.match(/(?:^|\/)Mouth\/([^/]+)\/([A-Ha-h])(?:\/|$)/);
    if (m) {
      const chart = m[1];
      const letter = m[2].toUpperCase();
      if (chart.toLowerCase() === 'resting') continue;
      if (!chartMap.has(chart)) chartMap.set(chart, new Set());
      chartMap.get(chart)!.add(letter);
    }
  }

  // Include declared capabilities charts even if empty
  for (const ch of bundle.capabilities.mouthCharts || []) {
    if (!chartMap.has(ch)) chartMap.set(ch, new Set());
  }

  const out: MouthChartParityItem[] = [];
  for (const [chart, set] of Array.from(chartMap.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  )) {
    const presentLetters = OFFICIAL_MOUTH_LETTERS.filter((l) => set.has(l));
    const missingLetters = OFFICIAL_MOUTH_LETTERS.filter((l) => !set.has(l));
    out.push({
      chart,
      presentLetters,
      missingLetters,
      isComplete: missingLetters.length === 0,
    });
  }
  return out;
}

export function evaluateViewSideCompleteness(bundle: RigAssetBundle): ViewSideAudit {
  const rawKeys = Object.keys(bundle.rawLayers);
  const sideKeys = rawKeys.filter((k) => /^View-Side\//i.test(k));
  const present = sideKeys.length > 0 || Boolean(bundle.nodes['Prof/Head-Base']);

  const eyeStates = new Set<string>();
  const browStates = new Set<string>();
  let hasRestingMouth = false;
  const mouthLetters = new Set<string>();

  for (const k of sideKeys) {
    const eyeMatch = k.match(/^View-Side\/Eye-Side\/([^/]+)\//i);
    if (eyeMatch) eyeStates.add(eyeMatch[1]);

    const browMatch = k.match(/^View-Side\/Brow-Side\/([^/]+)/i);
    if (browMatch) browStates.add(browMatch[1]);

    if (/^View-Side\/Mouth-Side\/Resting\//i.test(k)) hasRestingMouth = true;
    const mLetter = k.match(/^View-Side\/Mouth-Side\/[^/]+\/([A-Ha-h])(?:\/|$)/i);
    if (mLetter && !/\/Resting\//i.test(k)) {
      mouthLetters.add(mLetter[1].toUpperCase());
    }
  }

  const hasClosedEyeState = Array.from(eyeStates).some((st) =>
    OFFICIAL_CLOSED_EYE_STATES.has(st) || /closed|blink/i.test(st)
  );
  const presentLetters = OFFICIAL_MOUTH_LETTERS.filter((l) => mouthLetters.has(l));
  const missingMouthLetters = OFFICIAL_MOUTH_LETTERS.filter((l) => !mouthLetters.has(l));

  return {
    present,
    eyeStateCount: eyeStates.size,
    hasClosedEyeState,
    browStateCount: browStates.size,
    hasRestingMouth,
    mouthChartLetters: presentLetters,
    missingMouthLetters,
    isComplete:
      present &&
      eyeStates.size >= 2 &&
      hasClosedEyeState &&
      browStates.size >= 2 &&
      hasRestingMouth &&
      missingMouthLetters.length === 0,
  };
}

export function evaluatePsdStandardAudit(
  bundle: RigAssetBundle,
  extraFolders: string[] = []
): PsdStandardAuditReport {
  const mouthChartParity = evaluateMouthChartParity(bundle);
  const viewSide = evaluateViewSideCompleteness(bundle);
  const strictPathIssues: StrictPathCheck[] = [];
  const rawLayerKeys = Object.keys(bundle.rawLayers);

  for (const rp of rawLayerKeys) {
    const check = evaluateStrictOfficialPath(rp, false);
    if (!check.ok) strictPathIssues.push(check);
  }

  // Also audit empty virtual folders that have no child layers yet.
  const checkedFolders = new Set<string>();
  for (const rawFp of extraFolders) {
    const fp = normalizeLayerPath(rawFp);
    if (!fp || checkedFolders.has(fp)) continue;
    checkedFolders.add(fp);
    const hasLayerInside = rawLayerKeys.some((k) => k === fp || k.startsWith(`${fp}/`));
    if (hasLayerInside) continue;
    const check = evaluateStrictOfficialPath(fp, true);
    if (!check.ok) strictPathIssues.push({ ...check, isFolder: true });
  }

  return {
    canvasWidth: bundle.canvasWidth,
    canvasHeight: bundle.canvasHeight,
    isStandardCanvas: bundle.canvasWidth === 2048 && bundle.canvasHeight === 2048,
    mouthChartParity,
    allMouthChartsComplete:
      mouthChartParity.length > 0 && mouthChartParity.every((c) => c.isComplete),
    viewSide,
    strictPathIssues,
    nonStandardCount: strictPathIssues.length,
    tripletNodesCount: bundle.capabilities.tripletNodesCount ?? 0,
  };
}

function replacePathPrefix(
  value: string,
  oldPath: string,
  newPath: string,
  isFolder: boolean
): string {
  if (!isFolder) return value === oldPath ? newPath : value;
  if (value === oldPath) return newPath;
  if (value.startsWith(`${oldPath}/`)) return `${newPath}${value.slice(oldPath.length)}`;
  return value;
}

export function normalizeLayerPath(raw: string): string {
  return raw
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\/{2,}/g, '/');
}

function matchesPathOrPrefix(value: string, targetPath: string, isFolder: boolean): boolean {
  if (!isFolder) return value === targetPath;
  return value === targetPath || value.startsWith(`${targetPath}/`);
}

function buildUniqueLayerPath(existing: Record<string, unknown>, desiredPath: string): string {
  const clean = normalizeLayerPath(desiredPath) || 'Layer';
  if (!Object.prototype.hasOwnProperty.call(existing, clean)) return clean;
  let idx = 2;
  while (Object.prototype.hasOwnProperty.call(existing, `${clean}-${idx}`)) {
    idx += 1;
  }
  return `${clean}-${idx}`;
}

export function applyRawPathRename(
  bundle: RigAssetBundle,
  oldPathRaw: string,
  newPathRaw: string,
  isFolder: boolean
): RigAssetBundle {
  const oldPath = normalizeLayerPath(oldPathRaw);
  const newPath = normalizeLayerPath(newPathRaw);
  if (!oldPath || !newPath || newPath === oldPath) return bundle;
  // Never nest a folder inside itself (prevents Base/Base/Base corruption).
  if (isFolder && newPath.startsWith(`${oldPath}/`)) return bundle;

  const nextRawLayers: RigAssetBundle['rawLayers'] = {};
  const nextRawImages: RigAssetBundle['rawImages'] = {};
  const remappedLayerPaths = new Map<string, string>();

  // Copy untouched layers first so collisions during merge/flatten are resolved safely.
  for (const [k, meta] of Object.entries(bundle.rawLayers)) {
    if (matchesPathOrPrefix(k, oldPath, isFolder)) continue;
    nextRawLayers[k] = meta;
    const img = bundle.rawImages[k];
    if (img) nextRawImages[k] = img;
  }

  for (const [k, meta] of Object.entries(bundle.rawLayers)) {
    if (!matchesPathOrPrefix(k, oldPath, isFolder)) continue;
    const desired = replacePathPrefix(k, oldPath, newPath, isFolder);
    const nk = Object.prototype.hasOwnProperty.call(nextRawLayers, desired)
      ? buildUniqueLayerPath(nextRawLayers, desired)
      : desired;
    remappedLayerPaths.set(k, nk);
    nextRawLayers[nk] = {
      ...meta,
      path: nk,
      name: nk.split('/').pop() || meta.name,
    };
    const img = bundle.rawImages[k];
    if (img) nextRawImages[nk] = img;
  }

  const remapRef = (val: string): string => {
    const exact = remappedLayerPaths.get(val);
    if (exact) return exact;
    return replacePathPrefix(val, oldPath, newPath, isFolder);
  };

  const nextSlotMap: Record<string, string> = {};
  for (const [slotKey, rawVal] of Object.entries(bundle.slotMap)) {
    nextSlotMap[slotKey] = remapRef(rawVal);
  }

  const nextSharedVariants: VariantGroupAssignments = {};
  const nextViewVariantFolders: Partial<Record<HeadAngle, VariantGroupAssignments>> = {};

  const assignViewField = (ang: HeadAngle, field: keyof VariantGroupAssignments, pathVal: string, prefer: boolean) => {
    const cur = nextViewVariantFolders[ang] || {};
    if (prefer || !cur[field]) {
      nextViewVariantFolders[ang] = { ...cur, [field]: pathVal };
    }
  };

  // Remap global Shared variant folders; migrate field to per-view if moved into View-*.
  for (const [fk, fv] of Object.entries(bundle.rigDefinition.variantFolders || {}) as Array<
    [keyof VariantGroupAssignments, string | undefined]
  >) {
    if (typeof fv !== 'string') continue;
    const wasTouched = matchesPathOrPrefix(fv, oldPath, isFolder);
    const remapped = wasTouched ? replacePathPrefix(fv, oldPath, newPath, isFolder) : fv;
    const destScope = wasTouched ? inferScopeFromPath(remapped) : null;
    if (wasTouched && destScope && destScope !== 'shared') {
      assignViewField(destScope, fk, remapped, false);
    } else {
      nextSharedVariants[fk] = remapped;
    }
  }

  // Remap per-view variant folders; migrate to Shared or another View-* if scope changed.
  if (bundle.rigDefinition.viewVariantFolders) {
    for (const [ang, vf] of Object.entries(bundle.rigDefinition.viewVariantFolders) as Array<
      [HeadAngle, VariantGroupAssignments]
    >) {
      for (const [fk, fv] of Object.entries(vf || {}) as Array<
        [keyof VariantGroupAssignments, string | undefined]
      >) {
        if (typeof fv !== 'string') continue;
        const wasTouched = matchesPathOrPrefix(fv, oldPath, isFolder);
        const remapped = wasTouched ? replacePathPrefix(fv, oldPath, newPath, isFolder) : fv;
        const destScope = wasTouched ? inferScopeFromPath(remapped) : null;
        if (wasTouched && destScope === 'shared') {
          if (!nextSharedVariants[fk]) {
            nextSharedVariants[fk] = remapped;
          } else {
            assignViewField(ang, fk, remapped, true);
          }
        } else if (wasTouched && destScope && destScope !== 'shared' && destScope !== ang) {
          assignViewField(destScope, fk, remapped, false);
        } else {
          assignViewField(ang, fk, remapped, true);
        }
      }
    }
  }

  const nextCustomSlots = bundle.rigDefinition.customSlots.map((cs) => ({
    ...cs,
    sourcePaths: cs.sourcePaths.map((sp) => remapRef(sp)),
  }));

  const nextCustomArmCombos = bundle.rigDefinition.customArmCombinations?.map((combo) => ({
    ...combo,
    upperArmPath: combo.upperArmPath ? remapRef(combo.upperArmPath) : combo.upperArmPath,
    forearmPath: combo.forearmPath ? remapRef(combo.forearmPath) : combo.forearmPath,
  }));

  let nextViewOverrides: RigAssetBundle['rigDefinition']['viewOverrides'] | undefined;
  if (bundle.rigDefinition.viewOverrides) {
    nextViewOverrides = {};
    for (const [ang, ovMap] of Object.entries(bundle.rigDefinition.viewOverrides) as Array<
      [HeadAngle, Record<string, { hidden?: boolean; sourceRawPath?: string }>]
    >) {
      const nextMap: Record<string, { hidden?: boolean; sourceRawPath?: string }> = {};
      for (const [slotKey, ov] of Object.entries(ovMap || {})) {
        nextMap[slotKey] = ov.sourceRawPath
          ? { ...ov, sourceRawPath: remapRef(ov.sourceRawPath) }
          : ov;
      }
      nextViewOverrides[ang] = nextMap;
    }
  }

  const nextDef = {
    ...bundle.rigDefinition,
    variantFolders: nextSharedVariants,
    viewVariantFolders:
      Object.keys(nextViewVariantFolders).length > 0 ? nextViewVariantFolders : undefined,
    ...(nextCustomArmCombos ? { customArmCombinations: nextCustomArmCombos } : {}),
    ...(nextViewOverrides ? { viewOverrides: nextViewOverrides } : {}),
    customSlots: nextCustomSlots,
  };

  return buildRigBundleFromRaw(
    bundle.sourceName,
    bundle.isPsd,
    bundle.canvasWidth,
    bundle.canvasHeight,
    nextRawLayers,
    nextRawImages,
    nextSlotMap,
    nextDef
  );
}

/**
 * Deletes one raw layer or an entire folder prefix from the bundle and cleans
 * all references across slotMap, variantFolders, customSlots, customArmCombinations,
 * and viewOverrides before rebuilding the rig bundle.
 */
export function applyRawPathDelete(
  bundle: RigAssetBundle,
  targetPath: string,
  isFolder: boolean
): RigAssetBundle {
  const clean = normalizeLayerPath(targetPath);
  if (!clean) return bundle;

  const shouldRemove = (val: string) => matchesPathOrPrefix(val, clean, isFolder);
  return removeRawPathsByPredicate(bundle, shouldRemove);
}

/**
 * Deletes a batch of exact raw layer paths (e.g. "Limpiar capas en desuso").
 */
export function applyRawPathsDeleteBatch(
  bundle: RigAssetBundle,
  exactPaths: string[]
): RigAssetBundle {
  if (exactPaths.length === 0) return bundle;
  const set = new Set(exactPaths.map(normalizeLayerPath).filter(Boolean));
  return removeRawPathsByPredicate(bundle, (val) => set.has(val));
}

function removeRawPathsByPredicate(
  bundle: RigAssetBundle,
  shouldRemove: (path: string) => boolean
): RigAssetBundle {
  const nextRawLayers: RigAssetBundle['rawLayers'] = {};
  const nextRawImages: RigAssetBundle['rawImages'] = {};
  let removedAny = false;

  for (const [k, meta] of Object.entries(bundle.rawLayers)) {
    if (shouldRemove(k)) {
      removedAny = true;
      continue;
    }
    nextRawLayers[k] = meta;
    const img = bundle.rawImages[k];
    if (img) nextRawImages[k] = img;
  }
  if (!removedAny) return bundle;

  const nextSlotMap: Record<string, string> = {};
  for (const [slotKey, rawVal] of Object.entries(bundle.slotMap)) {
    if (!shouldRemove(rawVal)) {
      nextSlotMap[slotKey] = rawVal;
    }
  }

  const pruneVariantObj = (vf?: VariantGroupAssignments): VariantGroupAssignments => {
    const out: VariantGroupAssignments = {};
    if (!vf) return out;
    for (const [fk, fv] of Object.entries(vf) as Array<[keyof VariantGroupAssignments, string | undefined]>) {
      if (typeof fv === 'string' && !shouldRemove(fv)) {
        out[fk] = fv;
      }
    }
    return out;
  };

  const nextViewVariantFolders: Partial<Record<HeadAngle, VariantGroupAssignments>> = {};
  if (bundle.rigDefinition.viewVariantFolders) {
    for (const [ang, vf] of Object.entries(bundle.rigDefinition.viewVariantFolders) as Array<
      [HeadAngle, VariantGroupAssignments]
    >) {
      const pruned = pruneVariantObj(vf);
      if (Object.keys(pruned).length > 0) nextViewVariantFolders[ang] = pruned;
    }
  }

  const nextCustomSlots = bundle.rigDefinition.customSlots
    .map((cs) => ({
      ...cs,
      sourcePaths: cs.sourcePaths.filter((sp) => !shouldRemove(sp)),
    }))
    .filter((cs) => cs.sourcePaths.length > 0);

  const nextCustomArmCombos = bundle.rigDefinition.customArmCombinations?.filter(
    (combo) =>
      (!combo.upperArmPath || !shouldRemove(combo.upperArmPath)) &&
      (!combo.forearmPath || !shouldRemove(combo.forearmPath))
  );

  let nextViewOverrides: RigAssetBundle['rigDefinition']['viewOverrides'] | undefined;
  if (bundle.rigDefinition.viewOverrides) {
    nextViewOverrides = {};
    for (const [ang, ovMap] of Object.entries(bundle.rigDefinition.viewOverrides) as Array<
      [HeadAngle, Record<string, { hidden?: boolean; sourceRawPath?: string }>]
    >) {
      const nextMap: Record<string, { hidden?: boolean; sourceRawPath?: string }> = {};
      for (const [slotKey, ov] of Object.entries(ovMap || {})) {
        if (ov.sourceRawPath && shouldRemove(ov.sourceRawPath)) {
          if (ov.hidden) nextMap[slotKey] = { hidden: ov.hidden };
          continue;
        }
        nextMap[slotKey] = ov;
      }
      if (Object.keys(nextMap).length > 0) nextViewOverrides[ang] = nextMap;
    }
  }

  const nextDef = {
    ...bundle.rigDefinition,
    variantFolders: pruneVariantObj(bundle.rigDefinition.variantFolders),
    ...(Object.keys(nextViewVariantFolders).length > 0
      ? { viewVariantFolders: nextViewVariantFolders }
      : { viewVariantFolders: undefined }),
    ...(nextCustomArmCombos ? { customArmCombinations: nextCustomArmCombos } : {}),
    ...(nextViewOverrides && Object.keys(nextViewOverrides).length > 0
      ? { viewOverrides: nextViewOverrides }
      : { viewOverrides: undefined }),
    customSlots: nextCustomSlots,
  };

  return buildRigBundleFromRaw(
    bundle.sourceName,
    bundle.isPsd,
    bundle.canvasWidth,
    bundle.canvasHeight,
    nextRawLayers,
    nextRawImages,
    nextSlotMap,
    nextDef
  );
}

/**
 * Duplicates a single layer or folder prefix with a non-colliding `-copia` suffix.
 */
export function applyRawPathDuplicate(
  bundle: RigAssetBundle,
  targetPath: string,
  isFolder: boolean
): { bundle: RigAssetBundle; newPath: string } {
  const clean = normalizeLayerPath(targetPath);
  if (!clean) return { bundle, newPath: targetPath };

  const nextRawLayers: RigAssetBundle['rawLayers'] = { ...bundle.rawLayers };
  const nextRawImages: RigAssetBundle['rawImages'] = { ...bundle.rawImages };
  let maxZ = Object.values(bundle.rawLayers).reduce((m, l) => Math.max(m, l.zIndex), 0);

  if (!isFolder) {
    const src = bundle.rawLayers[clean];
    const srcImg = bundle.rawImages[clean];
    if (!src || !srcImg) return { bundle, newPath: clean };
    const newPath = buildUniqueLayerPath(nextRawLayers, `${clean}-copia`);
    nextRawLayers[newPath] = {
      ...src,
      path: newPath,
      name: newPath.split('/').pop() || src.name,
      zIndex: ++maxZ,
    };
    nextRawImages[newPath] = srcImg;
    return {
      bundle: buildRigBundleFromRaw(
        bundle.sourceName,
        bundle.isPsd,
        bundle.canvasWidth,
        bundle.canvasHeight,
        nextRawLayers,
        nextRawImages,
        bundle.slotMap,
        bundle.rigDefinition
      ),
      newPath,
    };
  }

  let newFolderPath = `${clean}-copia`;
  let idx = 2;
  const folderExists = (fp: string) =>
    Object.keys(nextRawLayers).some((k) => k === fp || k.startsWith(`${fp}/`));
  while (folderExists(newFolderPath)) {
    newFolderPath = `${clean}-copia-${idx++}`;
  }

  let duplicatedAny = false;
  for (const [k, meta] of Object.entries(bundle.rawLayers)) {
    if (!k.startsWith(`${clean}/`)) continue;
    const nk = `${newFolderPath}${k.slice(clean.length)}`;
    nextRawLayers[nk] = {
      ...meta,
      path: nk,
      name: nk.split('/').pop() || meta.name,
      zIndex: ++maxZ,
    };
    if (bundle.rawImages[k]) nextRawImages[nk] = bundle.rawImages[k];
    duplicatedAny = true;
  }
  if (!duplicatedAny) return { bundle, newPath: clean };

  return {
    bundle: buildRigBundleFromRaw(
      bundle.sourceName,
      bundle.isPsd,
      bundle.canvasWidth,
      bundle.canvasHeight,
      nextRawLayers,
      nextRawImages,
      bundle.slotMap,
      bundle.rigDefinition
    ),
    newPath: newFolderPath,
  };
}

/**
 * Replaces the image pixels (and optionally bounds) of an existing raw layer in-place,
 * preserving its exact path, slot links, folder membership, and rig calibrations.
 */
export function applyReplaceRawLayerImage(
  bundle: RigAssetBundle,
  targetPath: string,
  replacement: {
    image: HTMLCanvasElement;
    x?: number;
    y?: number;
    w: number;
    h: number;
    adoptBounds?: boolean;
  }
): RigAssetBundle {
  const existing = bundle.rawLayers[targetPath];
  if (!existing) return bundle;
  const adopt = replacement.adoptBounds ?? true;
  const nextRawLayers: RigAssetBundle['rawLayers'] = {
    ...bundle.rawLayers,
    [targetPath]: {
      ...existing,
      x: adopt && typeof replacement.x === 'number' ? replacement.x : existing.x,
      y: adopt && typeof replacement.y === 'number' ? replacement.y : existing.y,
      w: replacement.w,
      h: replacement.h,
    },
  };
  const nextRawImages: RigAssetBundle['rawImages'] = {
    ...bundle.rawImages,
    [targetPath]: replacement.image,
  };
  return buildRigBundleFromRaw(
    bundle.sourceName,
    bundle.isPsd,
    bundle.canvasWidth,
    bundle.canvasHeight,
    nextRawLayers,
    nextRawImages,
    bundle.slotMap,
    bundle.rigDefinition
  );
}

/**
 * Merges a selected subset of layers from an inspected external .PSD into the active bundle.
 * When `targetFolder` is specified, layers are placed cleanly under that folder using their leaf names
 * (or relative subpaths when `stripCommonPrefix` is passed).
 */
export function applyMergeExternalPsdLayers(
  bundle: RigAssetBundle,
  source: {
    rawLayers: Record<string, RigAssetBundle['rawLayers'][string]>;
    rawImages: Record<string, HTMLCanvasElement>;
    canvasWidth?: number;
    canvasHeight?: number;
  },
  selectedPaths: string[],
  options: {
    targetFolder?: string;
    overwriteExisting?: boolean;
  } = {}
): { bundle: RigAssetBundle; importedPaths: string[] } {
  const targetFolder = options.targetFolder ? normalizeLayerPath(options.targetFolder) : '';
  const overwrite = options.overwriteExisting ?? true;
  const nextRawLayers: RigAssetBundle['rawLayers'] = { ...bundle.rawLayers };
  const nextRawImages: RigAssetBundle['rawImages'] = { ...bundle.rawImages };
  let maxZ = Object.values(bundle.rawLayers).reduce((m, l) => Math.max(m, l.zIndex), 0);
  const importedPaths: string[] = [];

  const isFirst = Object.keys(bundle.rawLayers).length === 0;
  const nextW = isFirst && source.canvasWidth ? source.canvasWidth : bundle.canvasWidth;
  const nextH = isFirst && source.canvasHeight ? source.canvasHeight : bundle.canvasHeight;

  const sortedPaths = [...selectedPaths].sort(
    (a, b) => (source.rawLayers[a]?.zIndex ?? 0) - (source.rawLayers[b]?.zIndex ?? 0)
  );

  // Determine longest common directory across selected layers so importing a whole folder
  // preserves nested subfolders (e.g. Neck/Color, Eye-Side/Open/Base) under targetFolder,
  // while single-layer selection still resolves to just its leaf name.
  let commonDirSegs: string[] | null = null;
  for (const sp of sortedPaths) {
    if (!source.rawLayers[sp] || !source.rawImages[sp]) continue;
    const dirSegs = normalizeLayerPath(sp).split('/').slice(0, -1);
    if (commonDirSegs === null) {
      commonDirSegs = dirSegs;
    } else {
      let i = 0;
      while (i < commonDirSegs.length && i < dirSegs.length && commonDirSegs[i] === dirSegs[i]) {
        i++;
      }
      commonDirSegs = commonDirSegs.slice(0, i);
    }
  }
  const commonPrefix = commonDirSegs && commonDirSegs.length > 0 ? `${commonDirSegs.join('/')}/` : '';

  for (const srcPath of sortedPaths) {
    const srcMeta = source.rawLayers[srcPath];
    const srcImg = source.rawImages[srcPath];
    if (!srcMeta || !srcImg) continue;
    const normSrc = normalizeLayerPath(srcPath);
    const leafName = srcMeta.name || normSrc.split('/').pop() || normSrc;
    let desiredPath = normSrc;
    if (targetFolder) {
      if (normSrc.toLowerCase().startsWith(`${targetFolder.toLowerCase()}/`)) {
        desiredPath = normSrc;
      } else if (commonPrefix && normSrc.startsWith(commonPrefix)) {
        desiredPath = `${targetFolder}/${normSrc.slice(commonPrefix.length)}`;
      } else {
        desiredPath = `${targetFolder}/${leafName}`;
      }
    }
    const finalPath = overwrite ? normalizeLayerPath(desiredPath) : buildUniqueLayerPath(nextRawLayers, desiredPath);
    const prevMeta = nextRawLayers[finalPath];
    nextRawLayers[finalPath] = {
      path: finalPath,
      name: finalPath.split('/').pop() || leafName,
      x: srcMeta.x,
      y: srcMeta.y,
      w: srcMeta.w,
      h: srcMeta.h,
      zIndex: prevMeta ? prevMeta.zIndex : ++maxZ,
    };
    nextRawImages[finalPath] = srcImg;
    importedPaths.push(finalPath);
  }

  if (importedPaths.length === 0) return { bundle, importedPaths };

  return {
    bundle: buildRigBundleFromRaw(
      bundle.sourceName,
      bundle.isPsd,
      nextW,
      nextH,
      nextRawLayers,
      nextRawImages,
      bundle.slotMap,
      bundle.rigDefinition
    ),
    importedPaths,
  };
}

/**
 * Adds one or more uploaded image files (PNG/WebP) directly into the layer tree.
 */
export function applyAddRawImages(
  bundle: RigAssetBundle,
  items: Array<{
    folderPath?: string;
    name: string;
    image: HTMLCanvasElement;
    w: number;
    h: number;
    x?: number;
    y?: number;
  }>
): { bundle: RigAssetBundle; addedPaths: string[] } {
  if (items.length === 0) return { bundle, addedPaths: [] };
  const nextRawLayers: RigAssetBundle['rawLayers'] = { ...bundle.rawLayers };
  const nextRawImages: RigAssetBundle['rawImages'] = { ...bundle.rawImages };
  let maxZ = Object.values(bundle.rawLayers).reduce((m, l) => Math.max(m, l.zIndex), 0);
  const addedPaths: string[] = [];

  const isFirst = Object.keys(bundle.rawLayers).length === 0;
  const nextW = isFirst ? items[0].w || bundle.canvasWidth : bundle.canvasWidth;
  const nextH = isFirst ? items[0].h || bundle.canvasHeight : bundle.canvasHeight;

  for (const item of items) {
    const cleanName = item.name.replace(/\.[^.]+$/, '').trim() || 'Layer';
    const cleanFolder = item.folderPath ? normalizeLayerPath(item.folderPath) : '';
    const desired = cleanFolder ? `${cleanFolder}/${cleanName}` : cleanName;
    const finalPath = buildUniqueLayerPath(nextRawLayers, desired);
    nextRawLayers[finalPath] = {
      path: finalPath,
      name: finalPath.split('/').pop() || cleanName,
      x: item.x ?? 0,
      y: item.y ?? 0,
      w: item.w,
      h: item.h,
      zIndex: ++maxZ,
    };
    nextRawImages[finalPath] = item.image;
    addedPaths.push(finalPath);
  }

  return {
    bundle: buildRigBundleFromRaw(
      bundle.sourceName,
      bundle.isPsd,
      nextW,
      nextH,
      nextRawLayers,
      nextRawImages,
      bundle.slotMap,
      bundle.rigDefinition
    ),
    addedPaths,
  };
}

export interface TrimBoundsResult {
  x: number;
  y: number;
  w: number;
  h: number;
  trimmed: boolean;
  isEmpty: boolean;
}

/**
 * Computes the tight non-transparent bounding box of an RGBA pixel buffer.
 */
export function computeTrimBoundsFromPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  alphaThreshold = 8
): TrimBoundsResult {
  if (width <= 0 || height <= 0) {
    return { x: 0, y: 0, w: 0, h: 0, trimmed: false, isEmpty: true };
  }
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x++) {
      const a = data[rowOffset + x * 4 + 3];
      if (a > alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return { x: 0, y: 0, w: 0, h: 0, trimmed: false, isEmpty: true };
  }
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const trimmed = minX > 0 || minY > 0 || w < width || h < height;
  return { x: minX, y: minY, w, h, trimmed, isEmpty: false };
}

/**
 * Trims transparent outer margins from an HTMLCanvasElement or HTMLImageElement.
 * Returns null if the image is completely transparent or cannot be read.
 */
export function trimCanvasTransparentMargins(
  source: HTMLImageElement | HTMLCanvasElement,
  alphaThreshold = 8
): {
  canvas: HTMLCanvasElement;
  offsetX: number;
  offsetY: number;
  w: number;
  h: number;
  trimmed: boolean;
} | null {
  const srcW = source instanceof HTMLCanvasElement ? source.width : source.naturalWidth;
  const srcH = source instanceof HTMLCanvasElement ? source.height : source.naturalHeight;
  if (srcW <= 0 || srcH <= 0) return null;

  const srcCanvas = sourceToCanvas(source, srcW, srcH);
  const ctx = srcCanvas.getContext('2d');
  if (!ctx) return null;

  let imgData: ImageData;
  try {
    imgData = ctx.getImageData(0, 0, srcCanvas.width, srcCanvas.height);
  } catch {
    return null;
  }

  const bounds = computeTrimBoundsFromPixels(
    imgData.data,
    srcCanvas.width,
    srcCanvas.height,
    alphaThreshold
  );
  if (bounds.isEmpty) return null;
  if (!bounds.trimmed) {
    return {
      canvas: srcCanvas,
      offsetX: 0,
      offsetY: 0,
      w: srcCanvas.width,
      h: srcCanvas.height,
      trimmed: false,
    };
  }

  const out = document.createElement('canvas');
  out.width = bounds.w;
  out.height = bounds.h;
  const outCtx = out.getContext('2d');
  if (!outCtx) return null;
  outCtx.drawImage(
    srcCanvas,
    bounds.x,
    bounds.y,
    bounds.w,
    bounds.h,
    0,
    0,
    bounds.w,
    bounds.h
  );
  return {
    canvas: out,
    offsetX: bounds.x,
    offsetY: bounds.y,
    w: bounds.w,
    h: bounds.h,
    trimmed: true,
  };
}

/**
 * Trims transparent outer margins of an existing raw layer in-place while shifting
 * its (x, y) offset so it stays at the exact same visual position on the rig canvas.
 */
export function applyTrimRawLayer(
  bundle: RigAssetBundle,
  targetPath: string,
  alphaThreshold = 8
): { bundle: RigAssetBundle; trimmed: boolean; savedPx: number } {
  const existing = bundle.rawLayers[targetPath];
  const img = bundle.rawImages[targetPath];
  if (!existing || !img) return { bundle, trimmed: false, savedPx: 0 };

  const res = trimCanvasTransparentMargins(img, alphaThreshold);
  if (!res || !res.trimmed) {
    return { bundle, trimmed: false, savedPx: 0 };
  }
  const savedPx = existing.w * existing.h - res.w * res.h;
  const nextBundle = applyReplaceRawLayerImage(bundle, targetPath, {
    image: res.canvas,
    x: existing.x + res.offsetX,
    y: existing.y + res.offsetY,
    w: res.w,
    h: res.h,
    adoptBounds: true,
  });
  return { bundle: nextBundle, trimmed: true, savedPx: Math.max(0, savedPx) };
}

/**
 * Moves a layer or folder into `targetFolderPath` (empty string = root) safely,
 * preventing cycles and collisions while updating all rig references.
 */
export function applyMoveRawNode(
  bundle: RigAssetBundle,
  sourcePath: string,
  targetFolderPath: string,
  isFolder: boolean
): { bundle: RigAssetBundle; movedPath: string | null; error?: string } {
  const cleanSrc = normalizeLayerPath(sourcePath);
  const cleanTarget = normalizeLayerPath(targetFolderPath);
  if (!cleanSrc) return { bundle, movedPath: null };

  const leafName = cleanSrc.split('/').pop() || cleanSrc;
  const nextPath = cleanTarget ? `${cleanTarget}/${leafName}` : leafName;
  if (nextPath === cleanSrc) {
    return { bundle, movedPath: null };
  }
  if (isFolder && (cleanTarget === cleanSrc || cleanTarget.startsWith(`${cleanSrc}/`))) {
    return {
      bundle,
      movedPath: null,
      error: 'No puedes mover una carpeta dentro de sí misma.',
    };
  }
  const nextLower = nextPath.toLowerCase();
  if (
    !isFolder &&
    Object.keys(bundle.rawLayers).some((k) => k.toLowerCase() === nextLower)
  ) {
    return {
      bundle,
      movedPath: null,
      error: `Ya existe una capa llamada "${leafName}" en "${cleanTarget || 'raíz'}".`,
    };
  }
  if (
    isFolder &&
    Object.keys(bundle.rawLayers).some((k) => {
      const kl = k.toLowerCase();
      return kl === nextLower || kl.startsWith(`${nextLower}/`);
    })
  ) {
    return {
      bundle,
      movedPath: null,
      error: `Ya existe una carpeta llamada "${leafName}" en "${cleanTarget || 'raíz'}".`,
    };
  }

  const nextBundle = applyRawPathRename(bundle, cleanSrc, nextPath, isFolder);
  return { bundle: nextBundle, movedPath: nextPath };
}

/**
 * Draws a crisp solid silhouette over any rendered canvas (for art direction readability tests).
 */
export function applySilhouetteFilterToCanvas(
  canvas: HTMLCanvasElement,
  color: [number, number, number] = [18, 22, 30]
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width <= 0 || canvas.height <= 0) return;
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imgData.data;
  const [r, g, b] = color;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a > 12) {
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = Math.min(255, a);
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

export function findMirrorPairSlot(internalPath: string): string | null {
  if (internalPath.includes('/Left-')) return internalPath.replace('/Left-', '/Right-');
  if (internalPath.includes('/Right-')) return internalPath.replace('/Right-', '/Left-');
  if (/(^|[\/\-_])Left([\/\-_]|$)/.test(internalPath)) {
    return internalPath.replace(/(^|[\/\-_])Left([\/\-_]|$)/, '$1Right$2');
  }
  if (/(^|[\/\-_])Right([\/\-_]|$)/.test(internalPath)) {
    return internalPath.replace(/(^|[\/\-_])Right([\/\-_]|$)/, '$1Left$2');
  }
  return null;
}

export function findSharedTargetSlot(internalPath: string): string | null {
  const m = internalPath.match(/^(?:Frt|Aren|Prof|Back34|Back0)\/(.+)$/);
  if (!m) return null;
  const rest = m[1];
  if (rest.startsWith('Body/')) {
    return rest;
  }
  if (rest.startsWith('Neck/')) {
    return `Shared/${rest}`;
  }
  if (rest === 'Face/Nose' || rest === 'Mole' || rest === 'Face/Resting-Mouth/Face-Hair') {
    return `Shared/${rest}`;
  }
  return null;
}

function sourceToCanvas(img: HTMLImageElement | HTMLCanvasElement, w: number, h: number): HTMLCanvasElement {
  if (img instanceof HTMLCanvasElement) return img;
  const c = document.createElement('canvas');
  c.width = Math.max(1, w || img.naturalWidth || 1);
  c.height = Math.max(1, h || img.naturalHeight || 1);
  const ctx = c.getContext('2d');
  ctx?.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/**
 * Rebuilds a real multi-layer .PSD from the current rawLayers/rawImages (preserving any user renames)
 * and downloads it to disk.
 */
export function downloadNormalizedPsd(bundle: RigAssetBundle, baseName?: string): void {
  const rootChildren: Layer[] = [];
  const folderLookup = new Map<string, Layer>();

  const getOrCreateFolder = (folderPath: string): Layer => {
    const existing = folderLookup.get(folderPath);
    if (existing) return existing;
    const parts = folderPath.split('/');
    const name = parts[parts.length - 1];
    const node: Layer = { name, opened: parts.length <= 1, children: [] };
    folderLookup.set(folderPath, node);
    if (parts.length === 1) {
      rootChildren.push(node);
    } else {
      const parent = getOrCreateFolder(parts.slice(0, -1).join('/'));
      parent.children = parent.children || [];
      parent.children.push(node);
    }
    return node;
  };

  const sortedEntries = Object.values(bundle.rawLayers).sort((a, b) => a.zIndex - b.zIndex);
  for (const meta of sortedEntries) {
    const img = bundle.rawImages[meta.path];
    if (!img) continue;
    const parts = meta.path.split('/');
    const leafName = parts[parts.length - 1];
    const layer: Layer = {
      name: leafName,
      left: Math.round(meta.x),
      top: Math.round(meta.y),
      canvas: sourceToCanvas(img, meta.w, meta.h),
    };
    if (parts.length === 1) {
      rootChildren.push(layer);
    } else {
      const parent = getOrCreateFolder(parts.slice(0, -1).join('/'));
      parent.children = parent.children || [];
      parent.children.push(layer);
    }
  }

  const psd: Psd = {
    width: bundle.canvasWidth || 2048,
    height: bundle.canvasHeight || 2048,
    channels: 4,
    bitsPerChannel: 8,
    children: rootChildren,
  };

  const buffer = writePsd(psd, { generateThumbnail: false, noBackground: true });
  const blob = new Blob([buffer], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const safeName = (baseName || bundle.rigDefinition.name || 'personaje')
    .trim()
    .replace(/[^\w\-áéíóúñÁÉÍÓÚÑ]+/g, '_');
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}_normalizado.psd`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
