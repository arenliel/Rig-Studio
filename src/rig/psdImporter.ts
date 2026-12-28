import { readPsd, type Layer } from 'ag-psd';
import {
  autoDetectVariantFoldersByView,
  computeCharacterCenterAxisX,
  inferSideFromAxisX,
  normalizeToken,
  parseLayerNomenclature,
  parseRefAnchorLayer,
  SLOT_NOMENCLATURE_ALIASES,
} from './nomenclature';
import {
  buildRigBundleFromRaw,
  createDefaultArenRigDefinition,
  createFlexibleRigDefinition,
  getCanonicalSlots,
  type RemapSlotSpec,
} from './rigLoader';
import type {
  HeadAngle,
  ParsedLayerTokens,
  RigAssetBundle,
  RigDefinition,
  RigLayerViewScope,
  VariantGroupAssignments,
} from '../types/rig';

export interface PsdLayerSummary {
  path: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
}

export interface PsdTreeNode {
  id: string;
  name: string;
  path: string;
  type: 'folder' | 'layer';
  zIndex?: number;
  w?: number;
  h?: number;
  thumbUrl?: string;
  parsedTokens?: ParsedLayerTokens;
  children?: PsdTreeNode[];
}

export type PsdImportMode = 'update_current' | 'new_character';

export interface PsdImportResult {
  bundle: RigAssetBundle;
  mode: PsdImportMode;
  characterName: string;
  fileName: string;
  canvasWidth: number;
  canvasHeight: number;
  extractedLayers: PsdLayerSummary[];
  tree: PsdTreeNode[];
  thumbnails: Record<string, string>;
  psdOnlyPaths: string[];
  canonicalSlots: RemapSlotSpec[];
  matchedSlotPaths: string[];
  unmatchedSlotPaths: string[];
  slotMap: Record<string, string>;
  rawLayers: Record<string, PsdLayerSummary>;
  rawImages: Record<string, HTMLImageElement | HTMLCanvasElement>;
}

export interface ViewReadinessInfo {
  ang: HeadAngle;
  label: string;
  status: 'ready' | 'partial' | 'inactive';
  presentCount: number;
  totalChecks: number;
  missingItems: string[];
}

export interface MissingRigPartInfo {
  id: string;
  category: 'essential' | 'recommended';
  group: 'Base' | 'Ojos' | 'Cejas' | 'Bocas' | 'Brazos';
  label: string;
  detail: string;
}

export interface CharacterReadinessReport {
  mvpReady: boolean;
  mvpChecks: Array<{ id: string; label: string; ok: boolean }>;
  optionalHighlights: Array<{ id: string; label: string; ok: boolean }>;
  missingParts: MissingRigPartInfo[];
  views: ViewReadinessInfo[];
}

const thumbnailCache = new WeakMap<HTMLImageElement | HTMLCanvasElement, string>();

function makeThumbnailDataUrl(canvas: HTMLCanvasElement, maxSize = 64): string {
  const cached = thumbnailCache.get(canvas);
  if (cached !== undefined && maxSize <= 64) return cached;
  const w = canvas.width || 1;
  const h = canvas.height || 1;
  const scale = Math.min(1, maxSize / Math.max(w, h));
  const tw = Math.max(1, Math.round(w * scale));
  const th = Math.max(1, Math.round(h * scale));
  const thumb = document.createElement('canvas');
  thumb.width = tw;
  thumb.height = th;
  try {
    const ctx = thumb.getContext('2d');
    if (ctx) {
      ctx.drawImage(canvas, 0, 0, tw, th);
    }
    const url = thumb.toDataURL('image/png');
    if (maxSize <= 64) thumbnailCache.set(canvas, url);
    return url;
  } catch {
    return '';
  } finally {
    thumb.width = 0;
    thumb.height = 0;
  }
}

export function buildThumbnailsMap(
  rawImages: Record<string, HTMLImageElement | HTMLCanvasElement>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [path, img] of Object.entries(rawImages)) {
    const cached = thumbnailCache.get(img);
    if (cached !== undefined) {
      out[path] = cached;
      continue;
    }
    if (img instanceof HTMLCanvasElement) {
      out[path] = makeThumbnailDataUrl(img, 56);
    } else if (img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0) {
      const c = document.createElement('canvas');
      try {
        const scale = Math.min(1, 56 / Math.max(img.naturalWidth, img.naturalHeight));
        c.width = Math.max(1, Math.round(img.naturalWidth * scale));
        c.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = c.getContext('2d');
        ctx?.drawImage(img, 0, 0, c.width, c.height);
        const url = c.toDataURL('image/png');
        thumbnailCache.set(img, url);
        out[path] = url;
      } catch {
        // ignore tainted canvas
      } finally {
        c.width = 0;
        c.height = 0;
      }
    }
  }
  return out;
}

export function buildPsdTreeFromRawLayers(
  rawLayers: Record<string, PsdLayerSummary>,
  thumbnails: Record<string, string> = {},
  extraFolders: string[] = []
): PsdTreeNode[] {
  const rootNodes: PsdTreeNode[] = [];
  const folderMap = new Map<string, PsdTreeNode>();

  const ensureFolder = (folderPath: string): PsdTreeNode => {
    const clean = folderPath.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/');
    const existing = folderMap.get(clean);
    if (existing) return existing;
    const parts = clean.split('/');
    const name = parts[parts.length - 1];
    const node: PsdTreeNode = {
      id: `folder:${clean}`,
      name,
      path: clean,
      type: 'folder',
      children: [],
    };
    folderMap.set(clean, node);
    if (parts.length > 1) {
      const parent = ensureFolder(parts.slice(0, -1).join('/'));
      parent.children!.push(node);
    } else {
      rootNodes.push(node);
    }
    return node;
  };

  const sorted = Object.values(rawLayers).sort((a, b) => a.zIndex - b.zIndex);
  for (const layer of sorted) {
    const parts = layer.path.split('/');
    const leafNode: PsdTreeNode = {
      id: `layer:${layer.path}`,
      name: layer.name,
      path: layer.path,
      type: 'layer',
      zIndex: layer.zIndex,
      w: layer.w,
      h: layer.h,
      thumbUrl: thumbnails[layer.path],
      parsedTokens: parseLayerNomenclature(layer.path),
    };
    if (parts.length > 1) {
      const parent = ensureFolder(parts.slice(0, -1).join('/'));
      parent.children!.push(leafNode);
    } else {
      rootNodes.push(leafNode);
    }
  }

  for (const folder of extraFolders) {
    const clean = folder.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/');
    if (clean) ensureFolder(clean);
  }

  return rootNodes;
}

function extractLayersRecursive(
  layers: Layer[] | undefined,
  parentPath: string,
  rawLayers: Record<string, PsdLayerSummary>,
  rawImages: Record<string, HTMLCanvasElement>,
  thumbnails: Record<string, string>,
  zState: { counter: number }
): PsdTreeNode[] {
  if (!layers) return [];
  const treeNodes: PsdTreeNode[] = [];

  for (const layer of layers) {
    const cleanName = (layer.name || 'Layer').trim();
    const fullPath = parentPath ? `${parentPath}/${cleanName}` : cleanName;

    if (layer.children && layer.children.length > 0) {
      const childNodes = extractLayersRecursive(
        layer.children,
        fullPath,
        rawLayers,
        rawImages,
        thumbnails,
        zState
      );
      treeNodes.push({
        id: `folder:${fullPath}`,
        name: cleanName,
        path: fullPath,
        type: 'folder',
        children: childNodes,
      });
    }

    if (layer.canvas && layer.canvas.width > 0 && layer.canvas.height > 0) {
      const left = typeof layer.left === 'number' ? layer.left : 0;
      const top = typeof layer.top === 'number' ? layer.top : 0;
      const w = layer.canvas.width;
      const h = layer.canvas.height;

      if (zState.counter >= MAX_PSD_LAYER_COUNT) {
        throw new Error(
          `El archivo PSD supera el máximo de ${MAX_PSD_LAYER_COUNT} capas con píxeles.`
        );
      }

      let uniquePath = fullPath;
      let idx = 2;
      while (Object.prototype.hasOwnProperty.call(rawLayers, uniquePath)) {
        uniquePath = `${fullPath}__${idx++}`;
      }

      const zIndex = zState.counter++;
      const thumbUrl = makeThumbnailDataUrl(layer.canvas, 56);

      rawLayers[uniquePath] = {
        path: uniquePath,
        name: cleanName,
        x: left,
        y: top,
        w,
        h,
        zIndex,
      };
      rawImages[uniquePath] = layer.canvas;
      thumbnails[uniquePath] = thumbUrl;

      treeNodes.push({
        id: `layer:${uniquePath}`,
        name: cleanName,
        path: uniquePath,
        type: 'layer',
        zIndex,
        w,
        h,
        thumbUrl,
        parsedTokens: parseLayerNomenclature(uniquePath),
      });
    }
  }

  return treeNodes;
}

export function autoMatchPsdLayers(
  rawLayers: Record<string, PsdLayerSummary>,
  previousBundle?: RigAssetBundle | null,
  isNewCleanCharacter = false,
  canvasWidth?: number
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
    const norm = normalizeToken(rawPath);
    if (!normalizedLookup.has(norm)) {
      normalizedLookup.set(norm, rawPath);
    }
    const parts = norm.split('/');
    const leaf = parts[parts.length - 1];
    const tail2 = parts.slice(-2).join('/');
    tail2Lookup.set(tail2, [...(tail2Lookup.get(tail2) || []), rawPath]);
    leafLookup.set(leaf, [...(leafLookup.get(leaf) || []), rawPath]);
  }

  const presentViews = new Set<HeadAngle>();
  for (const rawPath of allRawPaths) {
    const v = parseLayerNomenclature(rawPath).view;
    if (v !== 'shared') presentViews.add(v);
  }

  const slotMap: Record<string, string> = {};
  const matchedSlotPaths: string[] = [];
  const unmatchedSlotPaths: string[] = [];

  const canonical = getCanonicalSlots(isNewCleanCharacter ? 0 : undefined);

  const GENERIC_CHANNEL_LEAVES = new Set([
    'color',
    'base',
    'fill',
    'relleno',
    'shadow',
    'sombra',
    'line',
    'linea',
    'lineart',
    'over',
    'under',
    'front',
    'behind',
    'sclera',
    'pupil',
    'pupils',
    'lids',
    'eyelids',
    'open',
    'neutral',
    'closed',
    'resting',
    'left',
    'right',
    'near',
    'far',
  ]);

  const areRolesCompatible = (wantRole: string, candRole: string): boolean => {
    if (wantRole === 'custom' || candRole === 'custom') return true;
    if (wantRole === candRole) return true;
    if (
      (wantRole === 'hair' && candRole === 'middleLock') ||
      (wantRole === 'middleLock' && candRole === 'hair')
    ) {
      return true;
    }
    if (
      (wantRole === 'arm' || wantRole === 'upperArm' || wantRole === 'forearm') &&
      (candRole === 'arm' || candRole === 'upperArm' || candRole === 'forearm')
    ) {
      return true;
    }
    return false;
  };

  const isCandidateCompatible = (
    rawPath: string,
    targetView: RigLayerViewScope,
    allowSharedFallback: boolean
  ): boolean => {
    const candView = parseLayerNomenclature(rawPath).view;
    if (targetView === 'shared') {
      // Shared slots (Body/Torso/*, Shared/Neck/*, Body/Legs-*, Reactions/*, Secondary/*)
      // must never claim layers living inside an explicit View-* folder.
      return candView === 'shared';
    }
    if (candView === targetView) return true;
    return allowSharedFallback && candView === 'shared';
  };

  const findBestMatch = (defaultRawPath: string, internalPath: string): string | null => {
    // 0. Exact previous mapping if updating existing character
    if (!isNewCleanCharacter) {
      const prev = previousBundle?.slotMap[internalPath];
      if (prev && rawLayers[prev]) return prev;
    }

    const targetPrefix = internalPath.split('/')[0];
    const targetView: RigLayerViewScope =
      targetPrefix === 'Frt'
        ? 'fr'
        : targetPrefix === 'Aren'
          ? 'q3'
          : targetPrefix === 'Prof'
            ? 'profile'
            : targetPrefix === 'Back34'
              ? 'back34'
              : targetPrefix === 'Back0'
                ? 'back0'
                : 'shared';

    // Never auto-map layers into a view that has no layers in the PSD
    if (targetView !== 'shared' && !presentViews.has(targetView)) {
      return null;
    }

    // Shared assets always stay in Shared/* canonical slots; per-view slots only receive own View-* overrides.
    const allowSharedFallback = false;
    const wantToken = parseLayerNomenclature(defaultRawPath);

    // 1. Exact path
    if (rawLayers[defaultRawPath] && isCandidateCompatible(defaultRawPath, targetView, allowSharedFallback)) {
      return defaultRawPath;
    }

    // 2. Standardized Nomenclature Alias Table lookup
    const aliases = SLOT_NOMENCLATURE_ALIASES[internalPath] || [];
    for (const alias of aliases) {
      if (targetView !== 'shared' && alias.startsWith('shared/')) {
        continue;
      }
      const exactNormMatch = normalizedLookup.get(alias);
      if (exactNormMatch && isCandidateCompatible(exactNormMatch, targetView, allowSharedFallback)) {
        return exactNormMatch;
      }
      // Also check suffix match for nested root folders in flexible PSDs
      const suffixMatch = allRawPaths.find((rp) => {
        const nr = normalizeToken(rp);
        if (nr !== alias && !nr.endsWith(`/${alias}`)) return false;
        return isCandidateCompatible(rp, targetView, allowSharedFallback);
      });
      if (suffixMatch) return suffixMatch;
    }

    // 3. Normalized default path (with/without Front-View/, optional /color or /base triplet leaf, or line-only fallback)
    const normDefault = normalizeToken(defaultRawPath);
    const defaultFolder = normDefault.replace(/\/(?:color|base|fill|relleno)$/, '');
    const normKeys = [normDefault, `${normDefault}/color`, `${normDefault}/base`];
    if (defaultFolder !== normDefault) {
      normKeys.push(`${defaultFolder}/fill`, `${defaultFolder}/relleno`, defaultFolder, `${defaultFolder}/line`);
    }
    for (const key of normKeys) {
      const candidate = normalizedLookup.get(key);
      if (candidate && isCandidateCompatible(candidate, targetView, allowSharedFallback)) {
        return candidate;
      }
    }

    // 4. Context-aware 2-segment suffix match (role-guarded)
    const parts = normDefault.split('/');
    const tail2 = parts.slice(-2).join('/');
    const tail2Candidates = (tail2Lookup.get(tail2) || []).filter(
      (c) =>
        isCandidateCompatible(c, targetView, allowSharedFallback) &&
        areRolesCompatible(wantToken.role, parseLayerNomenclature(c).role)
    );
    if (tail2Candidates.length === 1) {
      return tail2Candidates[0];
    }
    if (tail2Candidates.length > 1) {
      const wants34 = normDefault.includes('view-3q') || normDefault.includes('3-4-head') || normDefault.includes('head-3q');
      const wants0 = normDefault.includes('view-front') || normDefault.includes('0-head') || normDefault.includes('head-front');
      const wantsProf = normDefault.includes('view-side') || normDefault.includes('profile-head') || normDefault.includes('head-side');
      const wantsBack34 = normDefault.includes('view-back-3q') || normDefault.includes('head-back-3q') || normDefault.includes('3-4-back-head');
      const wantsBack0 = normDefault.includes('view-back-0') || normDefault.includes('head-back-0') || normDefault.includes('0-back-head');
      const wantsRightArm = normDefault.includes('right-arm') || normDefault.includes('arm-right');
      const wantsLeftArm = normDefault.includes('left-arm') || normDefault.includes('arm-left');
      const wantsBehind = normDefault.includes('-behind/') || normDefault.includes('-under/');
      const wantsFrontArm = normDefault.includes('-front/') || normDefault.includes('-over/');

      const scoped = tail2Candidates.find((c) => {
        const nc = normalizeToken(c);
        if (wantsBack34) return nc.includes('view-back-3q') || nc.includes('head-back-3q') || nc.includes('3-4-back') || nc.includes('back3q');
        if (wantsBack0) return nc.includes('view-back-0') || nc.includes('head-back-0') || nc.includes('0-back') || nc.includes('back0');
        if (wantsProf) return nc.includes('view-side') || nc.includes('profile-head') || nc.includes('head-side');
        if (wants34) return nc.includes('view-3q') || nc.includes('3-4-head') || nc.includes('head-3q');
        if (wants0) return nc.includes('view-front') || nc.includes('0-head') || nc.includes('head-front');
        if (wantsRightArm) {
          if (!nc.includes('right-arm') && !nc.includes('arm-right')) return false;
          if (wantsBehind) return nc.includes('behind') || nc.includes('under');
          if (wantsFrontArm) return nc.includes('front') || nc.includes('over');
          return true;
        }
        if (wantsLeftArm) {
          if (!nc.includes('left-arm') && !nc.includes('arm-left')) return false;
          if (wantsBehind) return nc.includes('behind') || nc.includes('under');
          if (wantsFrontArm) return nc.includes('front') || nc.includes('over');
          return true;
        }
        return false;
      });
      if (scoped) return scoped;
    }

    // 5. Semantic token-based match (Role + Side + Depth + View anywhere in PSD tree)
    const getLegsVariantTag = (rawPath: string): string | null => {
      const n = normalizeToken(rawPath);
      if (/(?:legs|piernas)[-_]?(?:back[-_]?3q|back3q)/.test(n)) return 'back34';
      if (/(?:legs|piernas)[-_]?(?:back[-_]?0|back0)/.test(n)) return 'back0';
      if (/(?:legs|piernas)[-_]?(?:side|90|perfil|lado)/.test(n)) return 'profile';
      if (/(?:legs|piernas)[-_]?(?:3q|3-4|-s\b)/.test(n) || n.endsWith('/legs-s')) return 'q3';
      if (/(?:legs|piernas)[-_]?(?:front|frontal|-f\b)/.test(n) || n.endsWith('/legs-f')) return 'fr';
      return null;
    };

    const wantLegsTag = wantToken.role === 'legs' ? getLegsVariantTag(defaultRawPath) : null;
    if (wantToken.confidence !== 'unclassified') {
      const tokenMatches = allRawPaths.filter((rp) => {
        if (!isCandidateCompatible(rp, targetView, allowSharedFallback)) return false;
        const pt = parseLayerNomenclature(rp);
        if (pt.role !== wantToken.role) return false;
        if (wantToken.role === 'legs') {
          const candLegsTag = getLegsVariantTag(rp);
          if (wantLegsTag && candLegsTag && wantLegsTag !== candLegsTag) return false;
        }
        if (wantToken.side && !pt.side && targetView === 'fr' && wantToken.role === 'ear') {
          return false;
        }
        if (wantToken.side && pt.side && pt.side !== wantToken.side) {
          // Allow Ear-Side in Profile
          if (!(targetView === 'profile' && pt.side === 'side' && wantToken.role === 'ear')) return false;
        }
        if (wantToken.depth && pt.depth !== wantToken.depth) {
          // Handle neck/torso base/color/line equivalence
          const isBaseComponent = wantToken.role === 'neck' || wantToken.role === 'torso';
          if (
            !(
              isBaseComponent &&
              wantToken.depth === 'base' &&
              (pt.depth === 'base' || pt.depth === undefined)
            )
          ) {
            return false;
          }
        }
        if (wantToken.subRole && pt.subRole !== wantToken.subRole) return false;
        return pt.view === targetView;
      });
      if (tokenMatches.length > 0) {
        // Prefer Color/Base over Shadow/Line when matching a unified component slot
        const preferredBase = tokenMatches.find((rp) => {
          const d = parseLayerNomenclature(rp).depth;
          return d === 'base' || d === undefined;
        });
        return preferredBase || tokenMatches[0];
      }
    }

    // 6. Unique non-generic leaf name fallback (never match generic channel names like Color/Shadow/Line/Base)
    const leaf = parts[parts.length - 1];
    if (!GENERIC_CHANNEL_LEAVES.has(leaf)) {
      const leafCandidates = (leafLookup.get(leaf) || []).filter(
        (c) =>
          isCandidateCompatible(c, targetView, allowSharedFallback) &&
          areRolesCompatible(wantToken.role, parseLayerNomenclature(c).role)
      );
      if (leafCandidates.length === 1 && !internalPath.startsWith('Prof/') && !internalPath.startsWith('Back')) {
        return leafCandidates[0];
      }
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

  if (!isNewCleanCharacter && previousBundle) {
    for (const [internalPath, defaultRaw] of Object.entries(previousBundle.slotMap)) {
      if (slotMap[internalPath]) continue;
      const match = findBestMatch(defaultRaw, internalPath);
      if (match) {
        slotMap[internalPath] = match;
      }
    }
  }

  // Side-less Frontal Ear fallback: if neither Frt/Left-Ear nor Frt/Right-Ear
  // matched an explicitly sided layer, locate a side-less Ear/Oreja in View-Front,
  // infer its character-relative side against the Frontal center axis, and map
  // only that side so rigLoader mirrors the opposite ear automatically.
  if (!slotMap['Frt/Left-Ear'] && !slotMap['Frt/Right-Ear'] && presentViews.has('fr')) {
    const sidelessFrtEar = allRawPaths.find((rp) => {
      const pt = parseLayerNomenclature(rp);
      return pt.view === 'fr' && pt.role === 'ear' && !pt.side && (pt.depth === undefined || pt.depth === 'base');
    });
    if (sidelessFrtEar) {
      const meta = rawLayers[sidelessFrtEar];
      const axisX = computeCharacterCenterAxisX(rawLayers, canvasWidth);
      const inferred = meta && meta.w > 0 ? inferSideFromAxisX({ x: meta.x, w: meta.w }, axisX) : null;
      const targetSlot = inferred === 'right' ? 'Frt/Right-Ear' : 'Frt/Left-Ear';
      slotMap[targetSlot] = sidelessFrtEar;
      if (!matchedSlotPaths.includes(targetSlot)) matchedSlotPaths.push(targetSlot);
      const idx = unmatchedSlotPaths.indexOf(targetSlot);
      if (idx !== -1) unmatchedSlotPaths.splice(idx, 1);
    }
  }

  return { slotMap, matchedSlotPaths, unmatchedSlotPaths };
}

export interface ImportPsdOptions {
  mode: PsdImportMode;
  characterName?: string;
  previousBundle?: RigAssetBundle | null;
  fallbackBaseBundle?: RigAssetBundle | null;
}

const TEMPLATE_SKELETON_MARKERS = new Set([
  'shared',
  'view-front',
  'view-3q',
  'view-side',
  'view-back-3q',
  'view-back-0',
  'head-base',
  'upper-arm',
  'forearm',
]);

export function classifyEmptyPsdError(layers: Layer[] | undefined): string {
  if (!layers || layers.length === 0) {
    return 'El archivo PSD no contiene capas legibles o está vacío.';
  }
  let totalNodes = 0;
  let templateMarkerHits = 0;
  const walk = (nodes: Layer[]) => {
    for (const node of nodes) {
      totalNodes += 1;
      const norm = normalizeToken(node.name || '');
      if (TEMPLATE_SKELETON_MARKERS.has(norm)) {
        templateMarkerHits += 1;
      }
      if (node.children && node.children.length > 0) {
        walk(node.children);
      }
    }
  };
  walk(layers);

  if (templateMarkerHits >= 2) {
    return 'Este PSD contiene la estructura de carpetas de la plantilla oficial, pero sus capas aún están vacías (0 píxeles dibujados). Ábrelo en Photoshop o Clip Studio, pinta tu personaje dentro de las capas y vuelve a importarlo (o usa «Crear desde PNGs» si ya tienes tus sprites).';
  }
  if (totalNodes > 0) {
    return `El archivo PSD contiene ${totalNodes} capas o carpetas, pero ninguna tiene píxeles renderizables. Si usas objetos inteligentes, textos o vectores, rasterízalos y guarda el PSD con «Maximizar compatibilidad».`;
  }
  return 'El archivo PSD no contiene capas legibles o está vacío.';
}

export function collectAssignedRawPaths(bundle: RigAssetBundle): Set<string> {
  const used = new Set<string>();
  const rawPaths = Object.keys(bundle.rawLayers);

  // 1. Mapeos explícitos de slotMap
  Object.values(bundle.slotMap).forEach((p) => {
    if (p) used.add(p);
  });

  // 2. Carpetas de variantes (compartidas y por vista)
  const folderPrefixes: string[] = [];
  Object.values(bundle.rigDefinition.variantFolders).forEach((v) => {
    if (v) folderPrefixes.push(v);
  });
  Object.values(bundle.rigDefinition.viewVariantFolders || {}).forEach((viewMap) => {
    if (!viewMap) return;
    Object.values(viewMap).forEach((v) => {
      if (v) folderPrefixes.push(v);
    });
  });
  for (const rp of rawPaths) {
    if (folderPrefixes.some((fp) => rp.startsWith(`${fp}/`))) {
      used.add(rp);
    }
  }

  // 3. Slots personalizados y combinaciones personalizadas de brazos
  for (const cs of bundle.rigDefinition.customSlots) {
    cs.sourcePaths.forEach((sp) => used.add(sp));
  }
  for (const combo of bundle.rigDefinition.customArmCombinations || []) {
    if (combo.upperArmPath && bundle.rawLayers[combo.upperArmPath]) {
      used.add(combo.upperArmPath);
    }
    if (combo.forearmPath && bundle.rawLayers[combo.forearmPath]) {
      used.add(combo.forearmPath);
    }
  }

  // 4. Overrides explícitos activos en cualquier vista
  Object.values(bundle.rigDefinition.viewOverrides || {}).forEach((ovMap) => {
    if (!ovMap) return;
    Object.values(ovMap).forEach((ov) => {
      if (!ov.hidden && ov.sourceRawPath && bundle.rawLayers[ov.sourceRawPath]) {
        used.add(ov.sourceRawPath);
      }
    });
  });

  // 5. Fuente única de verdad: nodos realmente montados en el rig (incluye Shadow/Line hermanas,
  // carpetas auto-detectadas por vista como View-3Q/Eye-Far, cuello compartido y brazos)
  Object.values(bundle.nodes).forEach((node) => {
    if (node?.sourcePath && bundle.rawLayers[node.sourcePath]) {
      used.add(node.sourcePath);
    }
  });

  // 6. Capas locator Ref-* que posicionan grupos compartidos dentro de cada View-*
  for (const rp of rawPaths) {
    if (parseRefAnchorLayer(rp)) {
      used.add(rp);
    }
  }

  return used;
}

export const MAX_PSD_FILE_BYTES = 200 * 1024 * 1024;
export const MAX_PSD_CANVAS_DIM = 8192;
export const MAX_PSD_LAYER_COUNT = 2500;

export interface PsdInspectionResult {
  fileName: string;
  canvasWidth: number;
  canvasHeight: number;
  tree: PsdTreeNode[];
  rawLayers: Record<string, PsdLayerSummary>;
  rawImages: Record<string, HTMLCanvasElement>;
  thumbnails: Record<string, string>;
}

/**
 * Parses a .PSD file solely for browsing/selecting individual layers or folders
 * without modifying or auto-matching the active character bundle.
 */
export async function inspectPsdFileLayers(file: File): Promise<PsdInspectionResult> {
  if (file.size > MAX_PSD_FILE_BYTES) {
    throw new Error(
      `El archivo PSD es demasiado grande (${Math.round(file.size / (1024 * 1024))} MB). El máximo recomendado es ${Math.round(MAX_PSD_FILE_BYTES / (1024 * 1024))} MB.`
    );
  }
  const buffer = await file.arrayBuffer();
  const psd = readPsd(buffer, {
    skipCompositeImageData: true,
    skipThumbnail: true,
  });
  if (!psd || !psd.children || psd.children.length === 0) {
    throw new Error(classifyEmptyPsdError(psd?.children));
  }
  const canvasWidth = psd.width || 2048;
  const canvasHeight = psd.height || 2048;
  if (
    canvasWidth <= 0 ||
    canvasHeight <= 0 ||
    canvasWidth > MAX_PSD_CANVAS_DIM ||
    canvasHeight > MAX_PSD_CANVAS_DIM
  ) {
    throw new Error(
      `Las dimensiones del PSD (${canvasWidth}×${canvasHeight}px) superan el límite seguro de ${MAX_PSD_CANVAS_DIM}×${MAX_PSD_CANVAS_DIM}px.`
    );
  }
  const rawLayers: Record<string, PsdLayerSummary> = {};
  const rawImages: Record<string, HTMLCanvasElement> = {};
  const thumbnails: Record<string, string> = {};
  const tree = extractLayersRecursive(psd.children, '', rawLayers, rawImages, thumbnails, {
    counter: 0,
  });
  if (Object.keys(rawLayers).length === 0) {
    throw new Error(classifyEmptyPsdError(psd.children));
  }
  return {
    fileName: file.name,
    canvasWidth,
    canvasHeight,
    tree,
    rawLayers,
    rawImages,
    thumbnails,
  };
}

export async function importPsdFile(
  file: File,
  options: ImportPsdOptions
): Promise<PsdImportResult> {
  if (file.size > MAX_PSD_FILE_BYTES) {
    throw new Error(
      `El archivo PSD es demasiado grande (${Math.round(file.size / (1024 * 1024))} MB). El máximo recomendado es ${Math.round(MAX_PSD_FILE_BYTES / (1024 * 1024))} MB.`
    );
  }

  const buffer = await file.arrayBuffer();
  const psd = readPsd(buffer, {
    skipCompositeImageData: true,
    skipThumbnail: true,
  });

  if (!psd || !psd.children || psd.children.length === 0) {
    throw new Error(classifyEmptyPsdError(psd?.children));
  }

  const canvasWidth = psd.width || 2048;
  const canvasHeight = psd.height || 2048;
  if (
    canvasWidth <= 0 ||
    canvasHeight <= 0 ||
    canvasWidth > MAX_PSD_CANVAS_DIM ||
    canvasHeight > MAX_PSD_CANVAS_DIM
  ) {
    throw new Error(
      `Las dimensiones del PSD (${canvasWidth}×${canvasHeight}px) superan el límite seguro de ${MAX_PSD_CANVAS_DIM}×${MAX_PSD_CANVAS_DIM}px.`
    );
  }
  const psdRawLayers: Record<string, PsdLayerSummary> = {};
  const psdRawImages: Record<string, HTMLCanvasElement> = {};
  const thumbnails: Record<string, string> = {};

  const tree = extractLayersRecursive(
    psd.children,
    '',
    psdRawLayers,
    psdRawImages,
    thumbnails,
    { counter: 0 }
  );

  const extractedLayers = Object.values(psdRawLayers).sort((a, b) =>
    a.path.localeCompare(b.path)
  );

  if (extractedLayers.length === 0) {
    throw new Error(classifyEmptyPsdError(psd.children));
  }

  const isNewClean = options.mode === 'new_character';
  const characterName =
    (options.characterName || file.name.replace(/\.psd$/i, '')).trim() || 'Nuevo Personaje';

  const { slotMap, matchedSlotPaths, unmatchedSlotPaths } = autoMatchPsdLayers(
    psdRawLayers,
    options.previousBundle,
    isNewClean,
    canvasWidth
  );

  const detectedFolders = autoDetectVariantFoldersByView(psdRawLayers, {
    rawLayers: psdRawLayers,
    canvasWidth,
  });
  const detectedVariantFolders: VariantGroupAssignments = detectedFolders.shared;
  const detectedViewVariantFolders = detectedFolders.byView;

  const mergedLayers: Record<string, PsdLayerSummary> = { ...psdRawLayers };
  const mergedImages: Record<string, HTMLImageElement | HTMLCanvasElement> = { ...psdRawImages };
  const finalSlotMap: Record<string, string> = { ...slotMap };

  const shouldUseFallback =
    !isNewClean && options.fallbackBaseBundle && options.previousBundle?.rigDefinition.rigMode === 'aren_legacy';

  if (shouldUseFallback && options.fallbackBaseBundle) {
    for (const [baseRawPath, baseMeta] of Object.entries(options.fallbackBaseBundle.rawLayers)) {
      const baseImg = options.fallbackBaseBundle.rawImages[baseRawPath];
      if (!baseImg) continue;
      if (!mergedLayers[baseRawPath]) {
        mergedLayers[baseRawPath] = baseMeta;
        mergedImages[baseRawPath] = baseImg;
      }
    }
    for (const [internalPath, baseRawPath] of Object.entries(options.fallbackBaseBundle.slotMap)) {
      if (!finalSlotMap[internalPath] && mergedLayers[baseRawPath]) {
        finalSlotMap[internalPath] = baseRawPath;
      }
    }
  }

  let rigDefinition: RigDefinition;
  if (isNewClean) {
    rigDefinition = createFlexibleRigDefinition(
      `char_${Date.now()}`,
      characterName,
      detectedVariantFolders,
      [],
      {
        viewVariantFolders: detectedViewVariantFolders,
      }
    );
  } else if (options.previousBundle?.rigDefinition.rigMode === 'flexible_standard') {
    const prevDef = options.previousBundle.rigDefinition;
    const mergedViewFolders: Partial<Record<HeadAngle, VariantGroupAssignments>> = {
      ...(prevDef.viewVariantFolders || {}),
    };
    for (const [angKey, viewFolderMap] of Object.entries(detectedViewVariantFolders) as Array<
      [HeadAngle, VariantGroupAssignments]
    >) {
      mergedViewFolders[angKey] = {
        ...(mergedViewFolders[angKey] || {}),
        ...viewFolderMap,
      };
    }
    rigDefinition = createFlexibleRigDefinition(
      prevDef.id,
      characterName || prevDef.name,
      {
        ...prevDef.variantFolders,
        ...detectedVariantFolders,
      },
      prevDef.customSlots,
      {
        viewAnchors: prevDef.viewAnchors,
        viewVariantFolders: mergedViewFolders,
        viewOverrides: prevDef.viewOverrides,
        parentHierarchy: prevDef.parentHierarchy,
        parentHierarchyByView: prevDef.parentHierarchyByView,
        hierarchyCompensation: prevDef.hierarchyCompensation,
        armRigConfig: prevDef.armRigConfig,
        customArmCombinations: prevDef.customArmCombinations,
        bodyPoses: prevDef.bodyPoses,
        bridgePoses: prevDef.bridgePoses,
        turnCalibrationProfile: prevDef.turnCalibrationProfile,
        clipToHeadBase: prevDef.clipToHeadBase,
        facialRigRules: prevDef.facialRigRules,
        shadowRigRules: prevDef.shadowRigRules,
        pivotsByView: prevDef.pivotsByView,
        disableFrontalAutoMirror: prevDef.disableFrontalAutoMirror,
        variantAiNotes: prevDef.variantAiNotes,
      }
    );
  } else {
    rigDefinition = createDefaultArenRigDefinition(canvasWidth, {
      id: options.previousBundle?.rigDefinition.id || 'aren-base',
      name: options.previousBundle?.rigDefinition.name || 'Aren (Base)',
      variantFolders: {
        ...(options.previousBundle?.rigDefinition.variantFolders || {}),
        ...detectedVariantFolders,
      },
      customSlots: options.previousBundle?.rigDefinition.customSlots || [],
      hierarchyCompensation:
        options.previousBundle?.rigDefinition.hierarchyCompensation ?? 'additive_from_bind',
      armRigConfig: options.previousBundle?.rigDefinition.armRigConfig,
      customArmCombinations: options.previousBundle?.rigDefinition.customArmCombinations,
      bodyPoses: options.previousBundle?.rigDefinition.bodyPoses,
      bridgePoses: options.previousBundle?.rigDefinition.bridgePoses,
      turnCalibrationProfile: options.previousBundle?.rigDefinition.turnCalibrationProfile,
      clipToHeadBase: options.previousBundle?.rigDefinition.clipToHeadBase,
      facialRigRules: options.previousBundle?.rigDefinition.facialRigRules,
      shadowRigRules: options.previousBundle?.rigDefinition.shadowRigRules,
      pivotsByView: options.previousBundle?.rigDefinition.pivotsByView,
      disableFrontalAutoMirror: options.previousBundle?.rigDefinition.disableFrontalAutoMirror,
      variantAiNotes: options.previousBundle?.rigDefinition.variantAiNotes,
    });
  }

  const bundle = buildRigBundleFromRaw(
    file.name,
    true,
    canvasWidth,
    canvasHeight,
    mergedLayers,
    mergedImages,
    finalSlotMap,
    rigDefinition
  );

  return {
    bundle,
    mode: options.mode,
    characterName,
    fileName: file.name,
    canvasWidth,
    canvasHeight,
    extractedLayers,
    tree,
    thumbnails,
    psdOnlyPaths: Object.keys(psdRawLayers),
    canonicalSlots: getCanonicalSlots(
      bundle.centerOffsetX,
      bundle.rigDefinition.viewAnchors.q3FarEarOffsetX
    ),
    matchedSlotPaths,
    unmatchedSlotPaths,
    slotMap: finalSlotMap,
    rawLayers: mergedLayers,
    rawImages: mergedImages,
  };
}

export function rebuildBundleWithDefinition(
  bundle: RigAssetBundle,
  newSlotMap: Record<string, string>,
  nextDefinition: RigDefinition
): RigAssetBundle {
  return buildRigBundleFromRaw(
    bundle.sourceName,
    bundle.isPsd,
    bundle.canvasWidth,
    bundle.canvasHeight,
    bundle.rawLayers,
    bundle.rawImages,
    newSlotMap,
    nextDefinition
  );
}

export function rebuildBundleWithCustomSlotMap(
  bundle: RigAssetBundle,
  newSlotMap: Record<string, string>
): RigAssetBundle {
  return rebuildBundleWithDefinition(bundle, newSlotMap, bundle.rigDefinition);
}

export function evaluateCharacterReadiness(bundle: RigAssetBundle): CharacterReadinessReport {
  const n = bundle.nodes;
  const caps = bundle.capabilities;

  const hasAnyHeadBase = Boolean(
    n['Frt/Head-Base'] ||
      n['Aren/Head-Base'] ||
      n['Prof/Head-Base'] ||
      n['Back34/Head-Base'] ||
      n['Back0/Head-Base']
  );
  const hasOpenEye = caps.eyeStates.some((st) => !caps.closedEyeStates.includes(st)) || Boolean(n['Prof/Face/Eye']);
  const hasClosedEye = caps.closedEyeStates.length > 0;
  const hasClosedMouth =
    caps.restingMouths.length > 0 ||
    caps.mouthLetters.includes('A') ||
    caps.mouthCharts.length > 0 ||
    Boolean(n['Prof/Face/Mouth']);
  const hasOpenMouth =
    caps.mouthLetters.some((l) => ['C', 'D', 'E', 'B'].includes(l)) ||
    caps.restingMouths.some((r) => /open|smile|jaw|teeth/i.test(r)) ||
    Boolean(n['Prof/Face/Mouth']);
  const hasTorso = Boolean(
    n['Body/Torso/Base'] ||
      n['Frt/Body/Torso/Base'] ||
      n['Aren/Body/Torso/Base'] ||
      n['Prof/Body/Torso/Base'] ||
      n['Back34/Body/Torso/Base'] ||
      n['Back0/Body/Torso/Base']
  );

  const mvpChecks = [
    { id: 'head', label: 'Cráneo (Head-Base) en al menos 1 vista', ok: hasAnyHeadBase },
    { id: 'eye_open', label: 'Al menos 1 estado de ojo abierto', ok: hasOpenEye },
    { id: 'eye_closed', label: 'Al menos 1 estado de ojo cerrado', ok: hasClosedEye },
    { id: 'mouth_closed', label: 'Al menos 1 boca cerrada / reposo', ok: hasClosedMouth },
    { id: 'mouth_open', label: 'Al menos 1 boca abierta (ej. D / A)', ok: hasOpenMouth },
    { id: 'torso', label: 'Torso Base (Shared o propio por vista)', ok: hasTorso },
  ];

  const optionalHighlights = [
    { id: 'brows', label: 'Cejas separadas (Brow-Left / Right)', ok: caps.hasBrows },
    { id: 'ears', label: 'Orejas (Ear-Left / Right)', ok: caps.hasEars },
    { id: 'nose', label: 'Nariz (Nose)', ok: caps.hasNose },
    { id: 'split_arms', label: 'Brazos / Manos (Over / Under · Completo o Articulado)', ok: caps.armPosesLeft.length > 0 || caps.armPosesRight.length > 0 || caps.hasSplitArmsLeft || caps.hasSplitArmsRight },
    { id: 'reactions', label: 'Reacciones anime (Rubor/Sombra/Vena)', ok: caps.reactions.length > 0 },
    { id: 'custom', label: `Custom Rig Slots (${caps.customSlots.length})`, ok: caps.customSlots.length > 0 },
  ];

  const evaluateView = (
    ang: HeadAngle,
    label: string,
    pfx: string,
    rule: 'full_face' | 'profile' | 'back'
  ): ViewReadinessInfo => {
    const hasOwnOrSharedNeck = Boolean(
      n[`${pfx}/Neck/Base/Color`] ||
        n[`${pfx}/Neck/Base/Line`] ||
        n['Shared/Neck/Base/Color'] ||
        n['Shared/Neck/Base/Line']
    );
    const hasOwnOrSharedTorso = Boolean(n[`${pfx}/Body/Torso/Base`] || n['Body/Torso/Base']);
    const checks: Array<[string, boolean]> = [
      ['Head-Base', Boolean(n[`${pfx}/Head-Base`])],
      ['Torso', hasOwnOrSharedTorso],
      ['Cuello (Neck)', hasOwnOrSharedNeck],
      ['Hair-Over (opcional)', Boolean(n[`${pfx}/Front-Hair`])],
    ];
    if (rule === 'full_face') {
      checks.push(
        ['Ojos', caps.eyeStates.length > 0],
        ['Bocas', caps.restingMouths.length > 0 || caps.mouthCharts.length > 0]
      );
    } else if (rule === 'profile') {
      checks.push(
        ['Ojo único (Eye-Side)', Boolean(n['Prof/Face/Eye'] || caps.eyeStates.length > 0)],
        ['Boca lateral (Mouth-Side)', Boolean(n['Prof/Face/Mouth'] || caps.restingMouths.length > 0)]
      );
    }
    const torsoNode = n[`${pfx}/Body/Torso/Base`];
    const coreViewExists = Boolean(
      n[`${pfx}/Head-Base`] ||
        n[`${pfx}/Back-Hair`] ||
        n[`${pfx}/Front-Hair`] ||
        (torsoNode && torsoNode.provenance !== 'shared')
    );
    const presentCount = checks.filter((c) => c[1]).length;
    const missingItems = checks.filter((c) => !c[1]).map((c) => c[0]);
    const status: ViewReadinessInfo['status'] = !coreViewExists
      ? 'inactive'
      : missingItems.length === 0
        ? 'ready'
        : 'partial';

    return {
      ang,
      label,
      status,
      presentCount,
      totalChecks: checks.length,
      missingItems,
    };
  };

  const views: ViewReadinessInfo[] = [
    evaluateView('fr', 'Vista Frontal 0 (Simétrica)', 'Frt', 'full_face'),
    evaluateView('q3', 'Vista 3/4 (Near / Far)', 'Aren', 'full_face'),
    evaluateView('profile', 'Vista Perfil 90° (1 Ojo/Oreja)', 'Prof', 'profile'),
    evaluateView('back34', 'Vista Espalda 3/4 (Sin rostro)', 'Back34', 'back'),
    evaluateView('back0', 'Vista Espalda 0 (Sin rostro)', 'Back0', 'back'),
  ];

  // Detailed checklist of missing essential & recommended canonical parts
  const missingParts: MissingRigPartInfo[] = [];
  if (!hasAnyHeadBase) {
    missingParts.push({
      id: 'core-head',
      category: 'essential',
      group: 'Base',
      label: 'Head-Base (cráneo)',
      detail: 'Necesario en al menos una vista (View-Front o View-3Q).',
    });
  }
  if (!hasOpenEye) {
    missingParts.push({
      id: 'core-eye-open',
      category: 'essential',
      group: 'Ojos',
      label: 'Ojo abierto',
      detail: 'Agrega al menos un estado de ojo abierto (ej. Open o Neutral).',
    });
  }
  if (!hasClosedEye) {
    missingParts.push({
      id: 'core-eye-closed',
      category: 'essential',
      group: 'Ojos',
      label: 'Ojo cerrado (parpadeo)',
      detail: 'Agrega Closed, Softly-Closed o Tight-Closed para parpadeos y expresiones.',
    });
  }
  if (!hasClosedMouth) {
    missingParts.push({
      id: 'core-mouth-closed',
      category: 'essential',
      group: 'Bocas',
      label: 'Boca de reposo / cerrada',
      detail: 'Agrega al menos una boca en Resting/ o la forma A de un mouth-chart.',
    });
  }
  if (!hasOpenMouth) {
    missingParts.push({
      id: 'core-mouth-open',
      category: 'essential',
      group: 'Bocas',
      label: 'Boca abierta (ej. D / Open-Jaw-Drop)',
      detail: 'Necesaria para lip-sync y expresiones de énfasis o sorpresa.',
    });
  }
  if (!hasTorso) {
    missingParts.push({
      id: 'core-torso',
      category: 'essential',
      group: 'Base',
      label: 'Torso Base',
      detail: 'Colócalo en Shared/Torso o dentro de cada vista.',
    });
  }

  // Recommended canonical expression variants (skipped automatically if absent)
  const expectedEyes: Array<[string, string]> = [
    ['Open', 'Ojo base para mirada neutra y pupilas.'],
    ['Wide-Open', 'Usado en presets de sorpresa y énfasis.'],
    ['Narrowed', 'Usado en expresiones de enfoque o enojo.'],
    ['Softly-Closed', 'Parpadeo suave y expresiones tranquilas.'],
    ['Tight-Closed', 'Usado en grito, risa fuerte o anticipación.'],
  ];
  const compactMatch = (list: string[], target: string): boolean => {
    const normTarget = target.toLowerCase().replace(/[-_\s]+/g, '');
    return list.some((item) => item.toLowerCase().replace(/[-_\s]+/g, '') === normTarget);
  };

  for (const [eyeName, detail] of expectedEyes) {
    if (!compactMatch(caps.eyeStates, eyeName)) {
      missingParts.push({
        id: `rec-eye-${eyeName}`,
        category: 'recommended',
        group: 'Ojos',
        label: `Ojo: ${eyeName}`,
        detail,
      });
    }
  }

  if (!caps.hasBrows) {
    missingParts.push({
      id: 'rec-brows',
      category: 'recommended',
      group: 'Cejas',
      label: 'Cejas separadas (Brow-Left / Right)',
      detail: 'Permiten modular emoción de forma independiente a los ojos.',
    });
  } else {
    const expectedBrows: Array<[string, string]> = [
      ['Neutral', 'Base para poses neutras.'],
      ['Raised', 'Elevada (sorpresa / duda).'],
      ['Upward', 'Inclinada hacia arriba (tristeza / preocupación).'],
      ['Downward', 'Inclinada hacia abajo (determinación / enojo).'],
      ['Furrowed', 'Fruncida (sospecha / concentración).'],
    ];
    for (const [browName, detail] of expectedBrows) {
      if (!caps.browStates.includes(browName)) {
        missingParts.push({
          id: `rec-brow-${browName}`,
          category: 'recommended',
          group: 'Cejas',
          label: `Ceja: ${browName}`,
          detail,
        });
      }
    }
  }

  if (!caps.hasNose) {
    missingParts.push({
      id: 'rec-nose',
      category: 'recommended',
      group: 'Base',
      label: 'Nariz (Nose)',
      detail: 'Mejora la lectura de profundidad en los giros de cabeza.',
    });
  }
  if (!caps.hasEars) {
    missingParts.push({
      id: 'rec-ears',
      category: 'recommended',
      group: 'Base',
      label: 'Orejas (Ear-Left / Right)',
      detail: 'Aportan paralaje lateral durante los giros yaw.',
    });
  }
  if (caps.mouthCharts.length === 0) {
    missingParts.push({
      id: 'rec-mouth-charts',
      category: 'recommended',
      group: 'Bocas',
      label: 'Mouth-Chart (Neutral A–H)',
      detail: 'Habilita sincronización labial automática.',
    });
  }
  if (caps.armPosesLeft.length === 0 && caps.armPosesRight.length === 0) {
    missingParts.push({
      id: 'rec-arms',
      category: 'recommended',
      group: 'Brazos',
      label: 'Brazos (Over / Under)',
      detail: 'Sin poses de brazo detectadas.',
    });
  }

  return {
    mvpReady: mvpChecks.every((c) => c.ok),
    mvpChecks,
    optionalHighlights,
    missingParts,
    views,
  };
}
