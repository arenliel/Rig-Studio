import {
  resolveArmPoseForIntent,
  resolveBrowForBundle,
  resolveEyeForBundle,
  resolveRestMouthForBundle,
} from './armResolver';
import { DEFAULT_EXPRESSION } from './defaultProfiles';
import {
  getCameraViewsForBundle,
  measureRigRenderedSlots,
  paintRigThumbnail,
} from './renderer';
import type {
  ExpressionState,
  HeadAngle,
  LayerBounds,
  RigAssetBundle,
  RigPoseProfile,
} from '../types/rig';

export interface PaletteSwatch {
  hex: string;
  rgb: [number, number, number];
  /** Share of sampled character pixels in [0, 1]. */
  share: number;
  label: string;
}

export interface ProportionGuide {
  id: string;
  label: string;
  /** Exact world-space vertical coordinate inside the rig canvas. */
  yWorld: number;
  /** Normalized vertical position within the active crop box [0..1]. */
  yNorm: number;
}

export interface MeasuredRigBounds {
  topY: number;
  bottomY: number;
  leftX: number;
  rightX: number;
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`.toUpperCase();
}

function colorDist(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db);
}

function classifySwatchLabel(rgb: [number, number, number], idx: number): string {
  const [r, g, b] = rgb;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max === 0 ? 0 : (max - min) / max;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

  if (lum < 0.13) return 'Tinta';
  if (lum > 0.88 && sat < 0.12) return 'Base clara';
  if (r > g + 12 && g > b + 8 && lum > 0.52 && sat >= 0.14 && sat <= 0.55) {
    return 'Piel';
  }
  if (idx === 0) return 'Dominante';
  if (lum < 0.34) return 'Oscuro';
  if (sat > 0.42) return 'Acento';
  return 'Medio';
}

function buildProbeExpr(
  bundle: RigAssetBundle,
  ang: HeadAngle,
  override?: Partial<ExpressionState>
): ExpressionState {
  const caps = bundle.capabilities;
  return {
    ...DEFAULT_EXPRESSION,
    ang,
    yaw: 0,
    pitch: 0,
    bodyTurn: 0,
    eyeR: resolveEyeForBundle(caps, 'Open'),
    eyeL: resolveEyeForBundle(caps, 'Open'),
    browR: resolveBrowForBundle(caps, 'Neutral'),
    browL: resolveBrowForBundle(caps, 'Neutral'),
    rest: resolveRestMouthForBundle(caps, 'Neutral'),
    mouthMode: 'rest',
    armR: resolveArmPoseForIntent(caps, 'Right', 'rest', undefined, ang),
    armL: resolveArmPoseForIntent(caps, 'Left', 'rest', undefined, ang),
    ...override,
  };
}

/**
 * Scans actual rendered opaque pixels inside `searchCrop` and converts tight visible
 * bounds back into rig world coordinates.
 */
function scanOpaqueWorldBounds(
  bundle: RigAssetBundle,
  profile: RigPoseProfile,
  expr: ExpressionState,
  searchCrop: { x: number; y: number; w: number; h: number }
): MeasuredRigBounds | null {
  const cv = document.createElement('canvas');
  paintRigThumbnail(cv, bundle, expr, profile, searchCrop, 240);
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (!ctx || cv.width === 0 || cv.height === 0) return null;

  const { width, height } = cv;
  const data = ctx.getImageData(0, 0, width, height).data;
  let minPx = width;
  let maxPx = -1;
  let minPy = height;
  let maxPy = -1;

  for (let y = 0; y < height; y++) {
    const rowOff = y * width * 4;
    for (let x = 0; x < width; x++) {
      const a = data[rowOff + x * 4 + 3];
      if (a > 24) {
        if (x < minPx) minPx = x;
        if (x > maxPx) maxPx = x;
        if (y < minPy) minPy = y;
        if (y > maxPy) maxPy = y;
      }
    }
  }

  if (maxPx < minPx || maxPy < minPy) return null;

  const scaleX = searchCrop.w / width;
  const scaleY = searchCrop.h / height;
  return {
    leftX: searchCrop.x + minPx * scaleX,
    rightX: searchCrop.x + (maxPx + 1) * scaleX,
    topY: searchCrop.y + minPy * scaleY,
    bottomY: searchCrop.y + (maxPy + 1) * scaleY,
  };
}

/**
 * Computes a clean, tight turnaround crop box fitted across all requested angles
 * using the actual rendered pixels so every view shares identical vertical scale
 * and sits centered on the sheet with balanced margins.
 */
export function computeTurnaroundCrop(
  bundle: RigAssetBundle,
  profile: RigPoseProfile,
  angles: readonly HeadAngle[],
  framing: 'full' | 'bust'
): { x: number; y: number; w: number; h: number } {
  const views = getCameraViewsForBundle(bundle);
  if (framing === 'bust') return views.bust;

  const searchCrop = {
    x: Math.min(0, views.full.x - 40),
    y: Math.min(0, views.full.y - 40),
    w: Math.max(bundle.canvasWidth || views.full.w, views.full.w + 80),
    h: Math.max(bundle.canvasHeight || views.full.h, views.full.h + 80),
  };

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const ang of angles) {
    const b = scanOpaqueWorldBounds(bundle, profile, buildProbeExpr(bundle, ang), searchCrop);
    if (!b) continue;
    minX = Math.min(minX, b.leftX);
    maxX = Math.max(maxX, b.rightX);
    minY = Math.min(minY, b.topY);
    maxY = Math.max(maxY, b.bottomY);
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return views.full;

  const bodyW = Math.max(60, maxX - minX);
  const bodyH = Math.max(80, maxY - minY);
  const padX = Math.round(bodyW * 0.14);
  const padTop = Math.round(bodyH * 0.05);
  const padBot = Math.round(bodyH * 0.05);

  return {
    x: Math.round(minX - padX),
    y: Math.round(minY - padTop),
    w: Math.round(bodyW + padX * 2),
    h: Math.round(bodyH + padTop + padBot),
  };
}

/**
 * Extracts dominant perceptual color swatches directly from the rendered character.
 */
export function extractCharacterPalette(
  bundle: RigAssetBundle,
  profile: RigPoseProfile,
  ang: HeadAngle,
  maxSwatches = 8
): PaletteSwatch[] {
  const views = getCameraViewsForBundle(bundle);
  const cv = document.createElement('canvas');
  const expr = buildProbeExpr(bundle, ang);

  paintRigThumbnail(cv, bundle, expr, profile, views.full, 220);
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (!ctx || cv.width === 0 || cv.height === 0) return [];

  const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
  const buckets = new Map<number, { r: number; g: number; b: number; count: number }>();
  let totalOpaque = 0;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 210) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const qr = r >> 4;
    const qg = g >> 4;
    const qb = b >> 4;
    const key = (qr << 8) | (qg << 4) | qb;
    const existing = buckets.get(key);
    if (existing) {
      existing.r += r;
      existing.g += g;
      existing.b += b;
      existing.count += 1;
    } else {
      buckets.set(key, { r, g, b, count: 1 });
    }
    totalOpaque++;
  }

  if (totalOpaque === 0) return [];

  const candidates = Array.from(buckets.values())
    .map((bk) => ({
      rgb: [bk.r / bk.count, bk.g / bk.count, bk.b / bk.count] as [number, number, number],
      count: bk.count,
    }))
    .sort((a, b) => b.count - a.count);

  const selected: Array<{ rgb: [number, number, number]; count: number }> = [];
  const minDist = 52;

  for (const cand of candidates) {
    if (selected.length >= maxSwatches) break;
    if (selected.some((s) => colorDist(s.rgb, cand.rgb) < minDist)) continue;
    selected.push({ ...cand });
  }

  if (selected.length < Math.min(5, maxSwatches)) {
    for (const cand of candidates) {
      if (selected.length >= maxSwatches) break;
      if (selected.some((s) => colorDist(s.rgb, cand.rgb) < 28)) continue;
      selected.push({ ...cand });
    }
  }

  const mergedCounts = new Array(selected.length).fill(0);
  for (const cand of candidates) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < selected.length; i++) {
      const d = colorDist(selected[i].rgb, cand.rgb);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (selected.length > 0) mergedCounts[bestIdx] += cand.count;
  }

  const totalMerged = mergedCounts.reduce((a, b) => a + b, 0) || totalOpaque;

  return selected
    .map((s, i) => ({
      hex: rgbToHex(s.rgb[0], s.rgb[1], s.rgb[2]),
      rgb: [Math.round(s.rgb[0]), Math.round(s.rgb[1]), Math.round(s.rgb[2])] as [
        number,
        number,
        number,
      ],
      share: mergedCounts[i] / totalMerged,
      label: '',
    }))
    .sort((a, b) => b.share - a.share)
    .map((sw, idx) => ({ ...sw, label: classifySwatchLabel(sw.rgb, idx) }));
}

/**
 * Selects the visually most contrasting resting mouths using greedy farthest-point sampling.
 */
export function selectDistinctMouths(
  bundle: RigAssetBundle,
  profile: RigPoseProfile,
  ang: HeadAngle,
  restOptions: readonly string[],
  maxCount = 6
): string[] {
  if (restOptions.length <= maxCount) return [...restOptions];

  const views = getCameraViewsForBundle(bundle);
  const isLegacy = bundle.rigDefinition.rigMode === 'aren_legacy';
  const shift = ang === 'fr' ? 82 : 0;
  const mouthCrop = isLegacy
    ? { x: 418 + shift, y: 350, w: 124, h: 92 }
    : {
        x: Math.round(views.face.x + views.face.w * 0.24),
        y: Math.round(views.face.y + views.face.h * 0.56),
        w: Math.round(views.face.w * 0.52),
        h: Math.round(views.face.h * 0.34),
      };

  const cv = document.createElement('canvas');
  const vectors: Array<{ name: string; vec: Uint8Array }> = [];

  for (const name of restOptions) {
    paintRigThumbnail(
      cv,
      bundle,
      buildProbeExpr(bundle, ang, { mouthMode: 'rest', rest: name }),
      profile,
      mouthCrop,
      48
    );
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    if (!ctx || cv.width === 0 || cv.height === 0) continue;
    const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
    const vec = new Uint8Array(Math.floor(d.length / 4));
    for (let i = 0, j = 0; i < d.length; i += 4, j++) {
      const a = d[i + 3] / 255;
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      vec[j] = Math.round(lum * a);
    }
    vectors.push({ name, vec });
  }

  if (vectors.length <= maxCount) return [...restOptions].slice(0, maxCount);

  const l1Dist = (a: Uint8Array, b: Uint8Array): number => {
    const n = Math.min(a.length, b.length);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += Math.abs(a[i] - b[i]);
    return sum / Math.max(1, n);
  };

  const neutralIdx = Math.max(
    0,
    vectors.findIndex((v) => /neutral|cerrada|reposo/i.test(v.name))
  );
  const pickedIndices = new Set<number>([neutralIdx]);

  while (pickedIndices.size < maxCount) {
    let bestIdx = -1;
    let bestMinDist = -1;
    for (let i = 0; i < vectors.length; i++) {
      if (pickedIndices.has(i)) continue;
      let minDist = Infinity;
      for (const pIdx of pickedIndices) {
        const d = l1Dist(vectors[i].vec, vectors[pIdx].vec);
        if (d < minDist) minDist = d;
      }
      if (minDist > bestMinDist) {
        bestMinDist = minDist;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;
    pickedIndices.add(bestIdx);
  }

  return Array.from(pickedIndices).map((i) => vectors[i].name);
}

function padEyeCrop(bounds: LayerBounds): { x: number; y: number; w: number; h: number } {
  const padX = Math.max(18, bounds.w * 0.45);
  const padY = Math.max(18, bounds.h * 0.55);
  const sideLen = Math.max(bounds.w + padX * 2, (bounds.h + padY * 2) * 1.25);
  const cx = bounds.x + bounds.w / 2;
  const cy = bounds.y + bounds.h / 2;
  return {
    x: Math.round(cx - sideLen / 2),
    y: Math.round(cy - sideLen * 0.42),
    w: Math.round(sideLen),
    h: Math.round(sideLen * 0.84),
  };
}

/**
 * Finds a tight, crisp bounding box around ONE eye (Left or Right) using real
 * rendered slot bounds first (so it works for any PSD folder naming), then node
 * keys, with camera crop fallback.
 */
export function findEyeDetailCrop(
  bundle: RigAssetBundle,
  ang: HeadAngle,
  side: 'Left' | 'Right',
  eyeState: string,
  profile?: RigPoseProfile
): { x: number; y: number; w: number; h: number } {
  if (profile) {
    const slots = measureRigRenderedSlots(
      bundle,
      buildProbeExpr(bundle, ang, { eyeR: eyeState, eyeL: eyeState }),
      profile
    );
    const farB = slots.farEye?.transformedBounds;
    const nearB = slots.nearEye?.transformedBounds;
    const valid = [farB, nearB].filter(
      (b): b is LayerBounds => Boolean(b && b.w > 4 && b.h > 4)
    );
    if (valid.length === 2) {
      // Pick left-most or right-most eye as displayed on screen for predictable UX
      valid.sort((a, b) => a.x - b.x);
      return padEyeCrop(side === 'Right' ? valid[0] : valid[1]);
    }
    if (valid.length === 1) {
      return padEyeCrop(valid[0]);
    }
  }

  const viewPrefix =
    ang === 'fr'
      ? 'fr'
      : ang === 'q3'
        ? 'q3'
        : ang === 'profile'
          ? 'profile'
          : ang === 'back34'
            ? 'back34'
            : 'back0';

  const nodeKeys = Object.keys(bundle.nodes);
  const targetPrefixes = [
    `${viewPrefix}/Face/Eyes/`,
    'Shared/Face/Eyes/',
    'fr/Face/Eyes/',
    'q3/Face/Eyes/',
  ];
  const stateLower = eyeState.toLowerCase();
  const sideLower = side.toLowerCase();

  let matchedBounds: LayerBounds[] = [];

  for (const pfx of targetPrefixes) {
    const exact = nodeKeys.filter((k) => {
      if (!k.startsWith(pfx)) return false;
      const kl = k.toLowerCase();
      return kl.includes(`/${stateLower}/${sideLower}`);
    });
    if (exact.length > 0) {
      matchedBounds = exact
        .map((k) => bundle.nodes[k])
        .filter((n) => n && n.w > 4 && n.h > 4)
        .map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.h }));
      if (matchedBounds.length > 0) break;
    }

    const bySide = nodeKeys.filter((k) => {
      if (!k.startsWith(pfx)) return false;
      return k.toLowerCase().includes(`/${sideLower}`);
    });
    if (bySide.length > 0) {
      matchedBounds = bySide
        .map((k) => bundle.nodes[k])
        .filter((n) => n && n.w > 4 && n.h > 4)
        .map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.h }));
      if (matchedBounds.length > 0) break;
    }
  }

  if (matchedBounds.length > 0) {
    const minX = Math.min(...matchedBounds.map((b) => b.x));
    const minY = Math.min(...matchedBounds.map((b) => b.y));
    const maxX = Math.max(...matchedBounds.map((b) => b.x + b.w));
    const maxY = Math.max(...matchedBounds.map((b) => b.y + b.h));
    return padEyeCrop({ x: minX, y: minY, w: maxX - minX, h: maxY - minY });
  }

  const views = getCameraViewsForBundle(bundle);
  const isLegacy = bundle.rigDefinition.rigMode === 'aren_legacy';
  const shift = ang === 'fr' ? 82 : 0;
  if (isLegacy) {
    return side === 'Right'
      ? { x: 405 + shift, y: 274, w: 96, h: 78 }
      : { x: 486 + shift, y: 274, w: 96, h: 78 };
  }

  return {
    x: Math.round(
      side === 'Right'
        ? views.face.x + views.face.w * 0.16
        : views.face.x + views.face.w * 0.46
    ),
    y: Math.round(views.face.y + views.face.h * 0.36),
    w: Math.round(views.face.w * 0.38),
    h: Math.round(views.face.h * 0.3),
  };
}

export interface WorldProportionGuide {
  id: 'crown' | 'eyes' | 'chin' | 'shoulders' | 'hip' | 'base';
  label: string;
  yWorld: number;
}

/**
 * Computes pixel-accurate animation-studio proportion guide lines directly in
 * rig world coordinates from the character's REAL rendered separated layers
 * (`measureRigRenderedSlots`) and opaque rendered pixel bounds (`crown` and `base`).
 */
export function computeWorldProportionGuides(
  bundle: RigAssetBundle,
  profile: RigPoseProfile,
  ang: HeadAngle,
  searchCrop?: { x: number; y: number; w: number; h: number }
): {
  guides: WorldProportionGuide[];
  headUnits: number;
} {
  const views = getCameraViewsForBundle(bundle);
  const cropBox = searchCrop || views.full;
  const expr = buildProbeExpr(bundle, ang);
  const slots = measureRigRenderedSlots(bundle, expr, profile);
  const opaque = scanOpaqueWorldBounds(bundle, profile, expr, cropBox);

  const headBox = slots.headBase?.transformedBounds;
  const eyeBoxes = [slots.farEye?.transformedBounds, slots.nearEye?.transformedBounds].filter(
    (b): b is LayerBounds => Boolean(b && b.h > 2)
  );
  const hairBoxes = [
    slots.frontHair?.transformedBounds,
    slots.middleLock?.transformedBounds,
    slots.sideHairRight?.transformedBounds,
    slots.sideHairLeft?.transformedBounds,
    slots.backHair?.transformedBounds,
  ].filter((b): b is LayerBounds => Boolean(b && b.h > 4));
  const neckBox = slots.neck?.transformedBounds;
  const torsoBox = slots.torso?.transformedBounds;
  const legsBox = slots.legs?.transformedBounds;

  const fallbackTop = Math.min(
    ...(headBox ? [headBox.y] : []),
    ...hairBoxes.map((b) => b.y),
    views.head.y
  );
  const crownY = opaque ? opaque.topY : fallbackTop;
  const baseY = opaque ? opaque.bottomY : views.full.y + views.full.h;

  // Chin = real bottom edge of headBase layer
  const chinY = headBox
    ? headBox.y + headBox.h
    : views.head.y + views.head.h;

  // Eyes = exact vertical midpoint of visible eye layers
  const eyesY =
    eyeBoxes.length > 0
      ? eyeBoxes.reduce((sum, b) => sum + (b.y + b.h * 0.5), 0) / eyeBoxes.length
      : headBox
        ? headBox.y + headBox.h * 0.56
        : views.face.y + views.face.h * 0.5;

  // Shoulders = real shoulder socket / arm attachment height (avoiding collar overlap under chin)
  const armSocketsY = [slots.armRight?.socketPx?.y, slots.armLeft?.socketPx?.y].filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v)
  );
  const avgSocketY =
    armSocketsY.length > 0
      ? armSocketsY.reduce((sum, y) => sum + y, 0) / armSocketsY.length
      : null;
  const rawShouldersY =
    avgSocketY !== null && torsoBox
      ? Math.max(torsoBox.y + torsoBox.h * 0.08, Math.min(torsoBox.y + torsoBox.h * 0.34, avgSocketY))
      : torsoBox
        ? torsoBox.y + torsoBox.h * 0.14
        : neckBox
          ? neckBox.y + neckBox.h * 0.85
          : chinY + (chinY - crownY) * 0.22;
  const shouldersY = Math.max(chinY + 12, Math.min(baseY - 12, rawShouldersY));

  // Hip / Waist = visible bottom hem of torso (legs often extend up behind the shirt for rotation)
  const torsoHemY = torsoBox ? torsoBox.y + torsoBox.h : null;
  const hasRealLegs = Boolean(legsBox && legsBox.h > 20);
  const hipY =
    torsoHemY !== null && baseY - torsoHemY > 18
      ? torsoHemY
      : hasRealLegs
        ? legsBox!.y
        : null;

  const realHeadH = Math.max(24, chinY - crownY);
  const realTotalH = Math.max(realHeadH, baseY - crownY);
  const headUnits = Math.max(1.5, Math.min(12, Number((realTotalH / realHeadH).toFixed(1))));

  const guides: WorldProportionGuide[] = [
    { id: 'crown', label: 'Coronilla', yWorld: crownY },
    { id: 'eyes', label: 'Ojos', yWorld: eyesY },
    { id: 'chin', label: 'Mentón', yWorld: chinY },
  ];

  // Keep shoulders line when visually distinct from chin (avoid overlapping collar/neck ambiguity)
  if (shouldersY - chinY >= realHeadH * 0.12) {
    guides.push({ id: 'shoulders', label: 'Hombros', yWorld: shouldersY });
  }

  if (hipY !== null && hipY > shouldersY + 24 && hipY < baseY - 24) {
    guides.push({ id: 'hip', label: 'Cadera', yWorld: hipY });
  }

  guides.push({ id: 'base', label: 'Base', yWorld: baseY });

  return { guides, headUnits };
}

/**
 * Computes pixel-accurate animation-studio proportion guide lines directly from
 * the character's REAL rendered separated layers (`measureRigRenderedSlots`) and
 * opaque rendered pixel bounds (`crown` and `base`), normalized to `cropBox`.
 */
export function computeProportionGuides(
  bundle: RigAssetBundle,
  profile: RigPoseProfile,
  ang: HeadAngle,
  cropBox: { x: number; y: number; w: number; h: number }
): {
  guides: ProportionGuide[];
  headUnits: number;
} {
  const { guides, headUnits } = computeWorldProportionGuides(bundle, profile, ang, cropBox);
  const toNorm = (yWorld: number) =>
    Math.max(0.01, Math.min(0.99, (yWorld - cropBox.y) / Math.max(1, cropBox.h)));

  return {
    headUnits,
    guides: guides.map((g) => ({ ...g, yNorm: toNorm(g.yWorld) })),
  };
}
