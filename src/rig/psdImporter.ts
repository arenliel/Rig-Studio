import { readPsd, type Layer } from 'ag-psd';
import { buildRigBundleFromRaw, getCanonicalSlots, type RemapSlotSpec } from './rigLoader';
import type { RigAssetBundle } from '../types/rig';

export interface PsdLayerSummary {
  path: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
}

export interface PsdImportResult {
  bundle: RigAssetBundle;
  fileName: string;
  canvasWidth: number;
  canvasHeight: number;
  extractedLayers: PsdLayerSummary[];
  psdOnlyPaths: string[];
  canonicalSlots: RemapSlotSpec[];
  matchedSlotPaths: string[];
  unmatchedSlotPaths: string[];
  slotMap: Record<string, string>;
}

function normalizePathToken(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^front-view\//, '')
    .replace(/[\s_]+/g, '-');
}

function extractLayersRecursive(
  layers: Layer[] | undefined,
  parentPath: string,
  rawLayers: Record<string, PsdLayerSummary>,
  rawImages: Record<string, HTMLCanvasElement>,
  zState: { counter: number }
) {
  if (!layers) return;
  for (const layer of layers) {
    const cleanName = (layer.name || 'Layer').trim();
    const fullPath = parentPath ? `${parentPath}/${cleanName}` : cleanName;

    if (layer.children && layer.children.length > 0) {
      extractLayersRecursive(layer.children, fullPath, rawLayers, rawImages, zState);
    }

    if (layer.canvas && layer.canvas.width > 0 && layer.canvas.height > 0) {
      const left = typeof layer.left === 'number' ? layer.left : 0;
      const top = typeof layer.top === 'number' ? layer.top : 0;
      const w = layer.canvas.width;
      const h = layer.canvas.height;

      // Disambiguate duplicate paths if any exist
      let uniquePath = fullPath;
      let idx = 2;
      while (rawLayers[uniquePath]) {
        uniquePath = `${fullPath}__${idx++}`;
      }

      rawLayers[uniquePath] = {
        path: uniquePath,
        name: cleanName,
        x: left,
        y: top,
        w,
        h,
        zIndex: zState.counter++,
      };
      rawImages[uniquePath] = layer.canvas;
    }
  }
}

export function autoMatchPsdLayers(
  rawLayers: Record<string, PsdLayerSummary>,
  previousBundle?: RigAssetBundle | null
): {
  slotMap: Record<string, string>;
  matchedSlotPaths: string[];
  unmatchedSlotPaths: string[];
} {
  const allRawPaths = Object.keys(rawLayers);
  const normalizedLookup = new Map<string, string>();
  const tail2Lookup = new Map<string, string[]>();
  const leafLookup = new Map<string, string[]>();

  for (const rawPath of allRawPaths) {
    const norm = normalizePathToken(rawPath);
    if (!normalizedLookup.has(norm)) {
      normalizedLookup.set(norm, rawPath);
    }
    const parts = norm.split('/');
    const leaf = parts[parts.length - 1];
    const tail2 = parts.slice(-2).join('/');
    tail2Lookup.set(tail2, [...(tail2Lookup.get(tail2) || []), rawPath]);
    leafLookup.set(leaf, [...(leafLookup.get(leaf) || []), rawPath]);
  }

  const slotMap: Record<string, string> = {};
  const matchedSlotPaths: string[] = [];
  const unmatchedSlotPaths: string[] = [];

  const canonical = getCanonicalSlots();
  const findBestMatch = (defaultRawPath: string, internalPath: string): string | null => {
    // 0. Exact previous mapping if still present
    const prev = previousBundle?.slotMap[internalPath];
    if (prev && rawLayers[prev]) return prev;

    // 1. Exact path
    if (rawLayers[defaultRawPath]) return defaultRawPath;

    // 2. Normalized path (with or without Front-View/)
    const normDefault = normalizePathToken(defaultRawPath);
    if (normalizedLookup.has(normDefault)) {
      return normalizedLookup.get(normDefault)!;
    }

    // 3. Context-aware 2-segment suffix match (respecting view and side/pass tokens)
    const parts = normDefault.split('/');
    const tail2 = parts.slice(-2).join('/');
    const tail2Candidates = tail2Lookup.get(tail2) || [];
    if (tail2Candidates.length === 1) {
      return tail2Candidates[0];
    }
    if (tail2Candidates.length > 1) {
      const wants34 = normDefault.includes('3-4-head');
      const wants0 = normDefault.includes('0-head');
      const wantsProf = normDefault.includes('profile-head');
      const wantsBack34 = normDefault.includes('3-4-back-head');
      const wantsBack0 = normDefault.includes('0-back-head');
      const wantsRightArm = normDefault.includes('right-arm');
      const wantsLeftArm = normDefault.includes('left-arm');
      const wantsBehind = normDefault.includes('-behind/');
      const wantsFrontArm = normDefault.includes('-front/');

      const scoped = tail2Candidates.find((c) => {
        const nc = normalizePathToken(c);
        if (wantsBack34) return nc.includes('3-4-back');
        if (wantsBack0) return nc.includes('0-back');
        if (wantsProf) return nc.includes('profile-head');
        if (wants34) return nc.includes('3-4-head');
        if (wants0) return nc.includes('0-head') || nc.includes('head-front');
        if (wantsRightArm) {
          if (!nc.includes('right-arm')) return false;
          if (wantsBehind) return nc.includes('behind');
          if (wantsFrontArm) return nc.includes('front');
          return true;
        }
        if (wantsLeftArm) {
          if (!nc.includes('left-arm')) return false;
          if (wantsBehind) return nc.includes('behind');
          if (wantsFrontArm) return nc.includes('front');
          return true;
        }
        return false;
      });
      if (scoped) return scoped;
    }

    // 4. Unique leaf name fallback
    const leaf = parts[parts.length - 1];
    const leafCandidates = leafLookup.get(leaf) || [];
    if (leafCandidates.length === 1) {
      return leafCandidates[0];
    }
    return null;
  };

  for (const spec of canonical) {
    const match = findBestMatch(spec.defaultRawPath, spec.internalPath);
    if (match) {
      slotMap[spec.internalPath] = match;
      matchedSlotPaths.push(spec.internalPath);
    } else {
      unmatchedSlotPaths.push(spec.internalPath);
    }
  }

  // Also carry over auto-matched expression/arm/mouth layers into slotMap if normalized path differs
  if (previousBundle) {
    for (const [internalPath, defaultRaw] of Object.entries(previousBundle.slotMap)) {
      if (slotMap[internalPath]) continue;
      const match = findBestMatch(defaultRaw, internalPath);
      if (match) {
        slotMap[internalPath] = match;
      }
    }
  }

  return { slotMap, matchedSlotPaths, unmatchedSlotPaths };
}

export async function importPsdFile(
  file: File,
  previousBundle?: RigAssetBundle | null,
  fallbackBaseBundle?: RigAssetBundle | null
): Promise<PsdImportResult> {
  const buffer = await file.arrayBuffer();
  const psd = readPsd(buffer, {
    skipCompositeImageData: true,
    skipThumbnail: true,
  });

  if (!psd || !psd.children || psd.children.length === 0) {
    throw new Error('El archivo PSD no contiene capas legibles o está vacío.');
  }

  const canvasWidth = psd.width || 1274;
  const canvasHeight = psd.height || 1274;
  const psdRawLayers: Record<string, PsdLayerSummary> = {};
  const psdRawImages: Record<string, HTMLCanvasElement> = {};

  extractLayersRecursive(psd.children, '', psdRawLayers, psdRawImages, { counter: 0 });

  const extractedLayers = Object.values(psdRawLayers).sort((a, b) =>
    a.path.localeCompare(b.path)
  );

  if (extractedLayers.length === 0) {
    throw new Error(
      'No se encontraron capas de píxeles renderizables en el PSD. Asegúrate de guardar con "Maximizar compatibilidad" o rasterizar grupos inteligentes.'
    );
  }

  const { slotMap, matchedSlotPaths, unmatchedSlotPaths } = autoMatchPsdLayers(
    psdRawLayers,
    previousBundle
  );

  // Merge base Aren layers under distinct "[Aren Base]/..." keys as safe fallback for unmatched slots
  const mergedLayers: Record<string, PsdLayerSummary> = { ...psdRawLayers };
  const mergedImages: Record<string, HTMLImageElement | HTMLCanvasElement> = { ...psdRawImages };
  const finalSlotMap: Record<string, string> = { ...slotMap };

  if (fallbackBaseBundle) {
    for (const [baseRawPath, baseMeta] of Object.entries(fallbackBaseBundle.rawLayers)) {
      const baseImg = fallbackBaseBundle.rawImages[baseRawPath];
      if (!baseImg) continue;
      if (!mergedLayers[baseRawPath]) {
        mergedLayers[baseRawPath] = baseMeta;
        mergedImages[baseRawPath] = baseImg;
      }
    }
    // Preserve expression/mouth/eye/arm defaults from base if PSD didn't include them
    for (const [internalPath, baseRawPath] of Object.entries(fallbackBaseBundle.slotMap)) {
      if (!finalSlotMap[internalPath] && mergedLayers[baseRawPath]) {
        finalSlotMap[internalPath] = baseRawPath;
      }
    }
  }

  const bundle = buildRigBundleFromRaw(
    file.name,
    true,
    canvasWidth,
    canvasHeight,
    mergedLayers,
    mergedImages,
    finalSlotMap
  );

  return {
    bundle,
    fileName: file.name,
    canvasWidth,
    canvasHeight,
    extractedLayers,
    psdOnlyPaths: Object.keys(psdRawLayers),
    canonicalSlots: getCanonicalSlots(bundle.centerOffsetX),
    matchedSlotPaths,
    unmatchedSlotPaths,
    slotMap: finalSlotMap,
  };
}

export function rebuildBundleWithCustomSlotMap(
  bundle: RigAssetBundle,
  newSlotMap: Record<string, string>
): RigAssetBundle {
  return buildRigBundleFromRaw(
    bundle.sourceName,
    bundle.isPsd,
    bundle.canvasWidth,
    bundle.canvasHeight,
    bundle.rawLayers,
    bundle.rawImages,
    newSlotMap
  );
}
