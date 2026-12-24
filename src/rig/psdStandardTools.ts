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

export function evaluateStrictOfficialPath(rawPath: string): StrictPathCheck {
  const segs = rawPath.split('/').filter(Boolean);
  if (segs.length < 2) {
    return {
      rawPath,
      ok: false,
      issue: 'Capa fuera de carpeta oficial (Shared/ o View-*).',
      suggestedPath: `Shared/${rawPath}`,
    };
  }
  const root = segs[0];
  if (!VALID_ROOT_FOLDERS.has(root)) {
    let suggested: string | undefined;
    for (const [rx, rep] of LEGACY_ROOT_SUGGESTIONS) {
      if (rx.test(rawPath)) {
        suggested = rawPath.replace(rx, rep);
        break;
      }
    }
    return {
      rawPath,
      ok: false,
      issue: `Carpeta raíz "${root}" no sigue el estándar oficial.`,
      suggestedPath: suggested ?? `Shared/${rawPath}`,
    };
  }
  const lower = rawPath.toLowerCase();
  if (lower.includes('paint layer')) {
    return {
      rawPath,
      ok: false,
      issue: 'Nombre genérico de capa ("Paint Layer"). Renómbrala con su estado artístico.',
    };
  }
  if (lower.includes('thin-pupils')) {
    return {
      rawPath,
      ok: false,
      issue: 'Nombre heredado ("Thin-Pupils"). Usa "Narrow-Pupils" o "Wide-Pupils".',
      suggestedPath: rawPath
        .replace(/Thin-Pupils-2/gi, 'Narrow-Pupils')
        .replace(/Thin-Pupils/gi, 'Wide-Pupils'),
    };
  }
  if (/(^|\/)(frente|medio|trasero)(\/|$)/i.test(rawPath)) {
    return {
      rawPath,
      ok: false,
      issue: 'Usa sufijos oficiales en inglés (Over/Under o Front/Mid/Back).',
    };
  }
  return { rawPath, ok: true };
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

export function evaluatePsdStandardAudit(bundle: RigAssetBundle): PsdStandardAuditReport {
  const mouthChartParity = evaluateMouthChartParity(bundle);
  const viewSide = evaluateViewSideCompleteness(bundle);
  const strictPathIssues: StrictPathCheck[] = [];

  for (const rp of Object.keys(bundle.rawLayers)) {
    const check = evaluateStrictOfficialPath(rp);
    if (!check.ok) strictPathIssues.push(check);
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

export function applyRawPathRename(
  bundle: RigAssetBundle,
  oldPath: string,
  newPathRaw: string,
  isFolder: boolean
): RigAssetBundle {
  const newPath = newPathRaw
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\/{2,}/g, '/');
  if (!newPath || newPath === oldPath) return bundle;

  const nextRawLayers: RigAssetBundle['rawLayers'] = {};
  const nextRawImages: RigAssetBundle['rawImages'] = {};

  for (const [k, meta] of Object.entries(bundle.rawLayers)) {
    const nk = replacePathPrefix(k, oldPath, newPath, isFolder);
    nextRawLayers[nk] = {
      ...meta,
      path: nk,
      name: nk.split('/').pop() || meta.name,
    };
    const img = bundle.rawImages[k];
    if (img) nextRawImages[nk] = img;
  }

  const nextSlotMap: Record<string, string> = {};
  for (const [slotKey, rawVal] of Object.entries(bundle.slotMap)) {
    nextSlotMap[slotKey] = replacePathPrefix(rawVal, oldPath, newPath, isFolder);
  }

  const remapVariantObj = (vf?: VariantGroupAssignments): VariantGroupAssignments | undefined => {
    if (!vf) return undefined;
    const out: VariantGroupAssignments = {};
    for (const [fk, fv] of Object.entries(vf) as Array<[keyof VariantGroupAssignments, string | undefined]>) {
      if (typeof fv === 'string') {
        out[fk] = replacePathPrefix(fv, oldPath, newPath, isFolder);
      }
    }
    return out;
  };

  const nextViewVariantFolders: Partial<Record<HeadAngle, VariantGroupAssignments>> = {};
  if (bundle.rigDefinition.viewVariantFolders) {
    for (const [ang, vf] of Object.entries(bundle.rigDefinition.viewVariantFolders) as Array<
      [HeadAngle, VariantGroupAssignments]
    >) {
      const remapped = remapVariantObj(vf);
      if (remapped) nextViewVariantFolders[ang] = remapped;
    }
  }

  const nextCustomSlots = bundle.rigDefinition.customSlots.map((cs) => ({
    ...cs,
    sourcePaths: cs.sourcePaths.map((sp) => replacePathPrefix(sp, oldPath, newPath, isFolder)),
  }));

  const nextDef = {
    ...bundle.rigDefinition,
    variantFolders: remapVariantObj(bundle.rigDefinition.variantFolders) || {},
    ...(Object.keys(nextViewVariantFolders).length > 0
      ? { viewVariantFolders: nextViewVariantFolders }
      : {}),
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
  if (internalPath.includes('Left')) return internalPath.replace('Left', 'Right');
  if (internalPath.includes('Right')) return internalPath.replace('Right', 'Left');
  return null;
}

export function findSharedTargetSlot(internalPath: string): string | null {
  const m = internalPath.match(/^(?:Frt|Aren|Prof|Back34|Back0)\/(.+)$/);
  if (!m) return null;
  const rest = m[1];
  if (rest.startsWith('Body/') || rest.startsWith('Neck/') || rest.startsWith('Face/')) {
    return rest;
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
