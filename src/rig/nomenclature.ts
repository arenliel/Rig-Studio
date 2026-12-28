import type {
  HeadAngle,
  MouthChartId,
  ParsedLayerTokens,
  RigDepth,
  RigLayerViewScope,
  RigRole,
  RigSide,
  VariantGroupAssignments,
} from '../types/rig';

export interface RawLayerMeta {
  path: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
}

export interface DiscoveredMouthVariant {
  kind: 'rest' | 'chart';
  chart?: MouthChartId;
  key: string;
  label: string;
  rawPath: string;
}

export interface DiscoveredEyeVariant {
  stateName: string;
  isClosed: boolean;
  previewPath: string;
  basePath?: string;
  eyelidsPath?: string;
  pupilPaths: Array<{ name: string; rawPath: string }>;
  flatPath?: string;
}

export interface DiscoveredSimpleVariant {
  key: string;
  label: string;
  rawPath: string;
}

export function normalizeToken(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^front-view\//, '')
    .replace(/[\s_]+/g, '-');
}

export function getPsdFolders(rawLayers: Record<string, RawLayerMeta>): string[] {
  const folderSet = new Set<string>();
  for (const fullPath of Object.keys(rawLayers)) {
    const parts = fullPath.split('/');
    for (let i = 1; i < parts.length; i++) {
      folderSet.add(parts.slice(0, i).join('/'));
    }
  }
  return Array.from(folderSet).sort((a, b) => a.localeCompare(b));
}

function isArmPassSegment(seg: string): boolean {
  return (
    /(?:^|-)(?:left|right)-arm-(?:front|behind|over|under)$/.test(seg) ||
    /^arm-(?:left|right)-(?:front|behind|over|under)$/.test(seg)
  );
}

export function detectViewFromNormalizedPath(normPath: string): RigLayerViewScope {
  const segments = normPath.split('/');
  const joined = segments.join('/');
  const root = segments[0] || '';
  if (root === 'shared' || root === 'compartido' || root === 'common' || root === 'global') {
    return 'shared';
  }

  if (
    segments.some(
      (s) =>
        s === 'view-back-3q' ||
        s === 'view-back3q' ||
        s === 'vista-espalda-3q' ||
        s === 'head-back-3q' ||
        s === 'head-back3q' ||
        s === '3-4-back-head' ||
        s === 'back-3q' ||
        s === 'back34' ||
        /-back-?3q$/.test(s)
    )
  ) {
    return 'back34';
  }
  if (
    segments.some(
      (s) =>
        s === 'view-back-0' ||
        s === 'view-back0' ||
        s === 'vista-espalda-0' ||
        s === 'head-back-0' ||
        s === 'head-back0' ||
        s === '0-back-head' ||
        s === 'back-0' ||
        s === 'back0' ||
        /-back-?0$/.test(s)
    )
  ) {
    return 'back0';
  }
  if (
    segments.some(
      (s) =>
        s === 'view-side' ||
        s === 'view-profile' ||
        s === 'view-90' ||
        s === 'vista-perfil' ||
        s === 'head-side' ||
        s === 'head-profile' ||
        s === 'profile-head' ||
        s === 'side-head' ||
        /-(side|profile)$/.test(s)
    )
  ) {
    return 'profile';
  }
  if (
    segments.some(
      (s) =>
        s === 'view-3q' ||
        s === 'view-3-4' ||
        s === 'vista-3q' ||
        s === 'head-3q' ||
        s === '3q-head' ||
        s === '3-4-head' ||
        s === 'head-3-4' ||
        /-3q$/.test(s)
    ) ||
    joined.includes('far-eye/')
  ) {
    return 'q3';
  }
  if (
    segments.some(
      (s) =>
        s === 'view-front' ||
        s === 'view-0' ||
        s === 'vista-frontal' ||
        s === 'head-front' ||
        s === 'front-head' ||
        s === '0-head' ||
        s === 'head-0' ||
        (!isArmPassSegment(s) && /-front$/.test(s))
    ) ||
    joined.includes('right-side/')
  ) {
    return 'fr';
  }
  return 'shared';
}

export function parseLayerNomenclature(rawPath: string): ParsedLayerTokens {
  const norm = normalizeToken(rawPath);
  const parts = norm.split('/');
  const leaf = parts[parts.length - 1] || '';
  const parent = parts.length >= 2 ? parts[parts.length - 2] : '';
  const allTokens = norm.split(/[/\-]+/).filter(Boolean);
  const leafTokens = leaf.split('-').filter(Boolean);

  const view = detectViewFromNormalizedPath(norm);

  // Perspective / Anatomical side (never force near/far into left/right)
  let side: RigSide | undefined;
  if (allTokens.includes('near') || allTokens.includes('cercano') || allTokens.includes('cercana')) {
    side = 'near';
  } else if (allTokens.includes('far') || allTokens.includes('lejano') || allTokens.includes('lejana')) {
    side = 'far';
  } else if (allTokens.includes('left') || allTokens.includes('izq') || allTokens.includes('izquierda')) {
    side = 'left';
  } else if (allTokens.includes('right') || allTokens.includes('der') || allTokens.includes('derecha')) {
    side = 'right';
  } else if (allTokens.includes('side') || allTokens.includes('profile') || allTokens.includes('perfil')) {
    side = 'side';
  } else if (allTokens.includes('center') || allTokens.includes('central') || allTokens.includes('middle')) {
    side = 'center';
  }

  // Internal rig stacking order (Over/Under never changes with view or flip).
  // Do NOT match view folders like "view-front/" or "head-front/" as "over".
  const hasArmFrontFolder = parts.slice(0, -1).some((p) => isArmPassSegment(p) && p.endsWith('-front'));
  const hasArmBehindFolder = parts.slice(0, -1).some((p) => isArmPassSegment(p) && (p.endsWith('-behind') || p.endsWith('-under')));

  let depth: RigDepth | undefined;
  if (leafTokens.includes('shadow') || leafTokens.includes('sombra')) {
    depth = 'shadow';
  } else if (leafTokens.includes('line') || leafTokens.includes('linea') || leafTokens.includes('lineart')) {
    depth = 'line';
  } else if (leaf === 'base' || leaf === 'color' || leaf === 'fill' || leaf === 'relleno') {
    depth = 'base';
  } else if (
    allTokens.includes('under') ||
    allTokens.includes('rear') ||
    leaf === 'back-hair' ||
    leaf === 'back-head' ||
    leaf === 'back-shirt' ||
    hasArmBehindFolder
  ) {
    depth = 'under';
  } else if (
    allTokens.includes('over') ||
    allTokens.includes('fore') ||
    leaf === 'front-hair' ||
    leaf === 'front-shirt' ||
    hasArmFrontFolder
  ) {
    depth = 'over';
  }

  const isFaceHair =
    leaf === 'face-hair' ||
    leaf === 'facehair' ||
    leaf.includes('face-hair') ||
    leaf.includes('vello-facial') ||
    leafTokens.includes('stubble') ||
    leafTokens.includes('beard') ||
    leafTokens.includes('barba') ||
    leafTokens.includes('mustache') ||
    leafTokens.includes('bigote') ||
    (allTokens.includes('face') && allTokens.includes('hair')) ||
    (allTokens.includes('vello') && allTokens.includes('facial'));

  const isMole =
    leaf === 'mole' ||
    leafTokens.includes('mole') ||
    leafTokens.includes('lunar') ||
    leaf.includes('birthmark');

  let role: RigRole = 'custom';
  let subRole: string | undefined;
  let confidence: ParsedLayerTokens['confidence'] = 'inferred';

  if (leaf.startsWith('head-base') || (parent === 'head-base' && depth === 'base')) {
    role = 'headBase';
    confidence = 'exact';
  } else if (isMole) {
    role = 'mole';
    confidence = 'exact';
  } else if (isFaceHair) {
    role = 'faceHair';
    confidence = 'exact';
  } else if (leaf.includes('middle-lock') || leaf.includes('hair-lock') || leaf.includes('mechon')) {
    role = 'middleLock';
    depth = depth || 'over';
    confidence = 'exact';
  } else if (
    allTokens.includes('hair') ||
    allTokens.includes('pelo') ||
    allTokens.includes('cabello') ||
    leaf === 'back-head'
  ) {
    role = 'hair';
    if (leaf.includes('side-hair')) {
      role = 'secondary';
      subRole = 'side-hair';
    }
    confidence = 'exact';
  } else if (allTokens.includes('ear') || allTokens.includes('oreja')) {
    role = 'ear';
    confidence = 'exact';
  } else if (
    allTokens.includes('brow') ||
    allTokens.includes('brows') ||
    allTokens.includes('eyebrow') ||
    allTokens.includes('eyebrows') ||
    allTokens.includes('ceja') ||
    allTokens.includes('cejas')
  ) {
    role = 'brow';
    confidence = 'exact';
  } else if (
    allTokens.includes('eye') ||
    allTokens.includes('eyes') ||
    allTokens.includes('ojo') ||
    allTokens.includes('ojos') ||
    leaf === 'sclera' ||
    leaf === 'lids' ||
    leaf === 'eyelids' ||
    leaf.includes('pupil') ||
    leaf.includes('tear')
  ) {
    role = 'eye';
    if (leaf === 'sclera' || leaf === 'base') subRole = 'sclera';
    else if (leaf === 'lids' || leaf === 'eyelids') subRole = 'lids';
    else if (leaf.includes('pupil')) subRole = 'pupil';
    else if (leaf.includes('tear')) subRole = 'tears';
    confidence = 'exact';
  } else if (allTokens.includes('nose') || allTokens.includes('nariz')) {
    role = 'nose';
    confidence = 'exact';
  } else if (allTokens.includes('mouth') || allTokens.includes('boca')) {
    role = 'mouth';
    confidence = 'exact';
  } else if (
    allTokens.includes('shirt') ||
    allTokens.includes('camisa') ||
    allTokens.includes('collar') ||
    norm.includes('cuello-camisa')
  ) {
    role = 'shirt';
    confidence = 'exact';
  } else if (allTokens.includes('neck') || allTokens.includes('cuello')) {
    role = 'neck';
    confidence = 'exact';
  } else if (allTokens.includes('torso') || allTokens.includes('chest')) {
    role = 'torso';
    confidence = 'exact';
  } else if (
    norm.includes('upper-arm') ||
    (allTokens.includes('upper') && allTokens.includes('arm'))
  ) {
    role = 'upperArm';
    confidence = 'exact';
  } else if (allTokens.includes('forearm') || allTokens.includes('antebrazo')) {
    role = 'forearm';
    confidence = 'exact';
  } else if (
    allTokens.includes('hand') ||
    allTokens.includes('hands') ||
    allTokens.includes('mano') ||
    allTokens.includes('manos')
  ) {
    role = 'hand';
    confidence = 'exact';
  } else if (allTokens.includes('arm') || allTokens.includes('brazo')) {
    role = 'arm';
    confidence = 'exact';
  } else if (allTokens.includes('legs') || allTokens.includes('leg') || allTokens.includes('piernas')) {
    role = 'legs';
    confidence = 'exact';
  } else if (
    allTokens.includes('reactions') ||
    ['blush', 'forehead-shadow', 'sweat-drop', 'anger-vein'].includes(leaf)
  ) {
    role = 'reaction';
    confidence = 'exact';
  } else if (
    allTokens.includes('secondary') ||
    allTokens.includes('cloak') ||
    leafTokens.includes('cape')
  ) {
    role = 'secondary';
    confidence = 'exact';
  } else {
    confidence = 'unclassified';
  }

  return {
    role,
    side,
    depth,
    view,
    subRole,
    confidence,
  };
}

const ROLE_LABELS_ES: Record<RigRole, string> = {
  headBase: 'Cráneo',
  hair: 'Cabello',
  middleLock: 'Mechón',
  ear: 'Oreja',
  eye: 'Ojo',
  brow: 'Ceja',
  nose: 'Nariz',
  mouth: 'Boca',
  mole: 'Lunar / Marca',
  faceHair: 'Vello Facial',
  neck: 'Cuello',
  shirt: 'Cuello Camisa',
  torso: 'Torso',
  arm: 'Brazo',
  upperArm: 'Brazo Sup.',
  forearm: 'Antebrazo',
  hand: 'Mano',
  legs: 'Piernas',
  reaction: 'Reacción',
  secondary: 'Secundario',
  custom: 'Extra',
};

const VIEW_LABELS_SHORT: Record<RigLayerViewScope, string> = {
  shared: 'Base',
  fr: 'Frontal',
  q3: '3/4',
  profile: 'Perfil',
  back34: 'Esp. 3/4',
  back0: 'Esp. 0',
};

export function formatParsedTokensLabel(tokens: ParsedLayerTokens): string {
  if (tokens.confidence === 'unclassified') return 'Sin clasificar';
  const parts = [ROLE_LABELS_ES[tokens.role]];
  if (tokens.side) {
    parts.push(
      tokens.side === 'left'
        ? 'Izq'
        : tokens.side === 'right'
          ? 'Der'
          : tokens.side === 'near'
            ? 'Near'
            : tokens.side === 'far'
              ? 'Far'
              : tokens.side === 'side'
                ? 'Perfil'
                : 'Centro'
    );
  }
  if (tokens.depth) {
    parts.push(tokens.depth.charAt(0).toUpperCase() + tokens.depth.slice(1));
  }
  parts.push(VIEW_LABELS_SHORT[tokens.view]);
  return parts.join(' · ');
}

export function detectViewsFromRawLayers(rawLayers: Record<string, RawLayerMeta>): HeadAngle[] {
  const found = new Set<HeadAngle>();
  for (const rawPath of Object.keys(rawLayers)) {
    const view = detectViewFromNormalizedPath(normalizeToken(rawPath));
    if (view !== 'shared') {
      found.add(view);
    }
  }
  const ordered: HeadAngle[] = ['fr', 'q3', 'profile', 'back34', 'back0'];
  return ordered.filter((v) => found.has(v));
}

/**
 * Aliases for structural head/body slots under Standardized Flexible Nomenclature
 * (Shared/ + View-Front/ + View-3Q/ + View-Side/ + View-Back-3Q/ + View-Back-0/)
 * as well as legacy Head-* / Aren paths when remapping manually.
 */
export const SLOT_NOMENCLATURE_ALIASES: Record<string, string[]> = {
  // 3/4 View (Aren internal prefix; official relative perspective: Ear-Near / Ear-Far)
  'Aren/Head-Base': ['view-3q/head-base', 'view-3q/head-base/color', 'view-3q/head-base/base', 'head-3q/head-base', 'head-3q/head-base/color', 'head-3q/head-base/base', 'head-3q/head-base-3q', '3q-head/head-base', '3-4-head/front-head/head-base', 'head-base-3q', 'cabeza-3q/base'],
  'Aren/Back-Hair': ['view-3q/hair-under', 'view-3q/hair-under/color', 'view-3q/hair-under/base', 'head-3q/hair-under', 'head-3q/hair-far', 'head-3q/back-hair', 'head-3q/back-head', '3-4-head/back-head', 'hair-under-3q', 'hair-far-3q', 'pelo-trasero-3q'],
  'Aren/Front-Hair': ['view-3q/hair-over', 'view-3q/hair-over/color', 'view-3q/hair-over/base', 'head-3q/hair-over', 'head-3q/hair-near', 'head-3q/front-hair', '3-4-head/front-head/front-hair', 'hair-over-3q', 'hair-near-3q', 'pelo-frontal-3q'],
  'Aren/Middle-Lock': ['view-3q/middle-lock', 'view-3q/middle-lock/color', 'view-3q/middle-lock/base', 'head-3q/middle-lock', 'head-3q/hair-lock', '3-4-head/front-head/middle-lock', 'middle-lock-3q', 'mechon-3q'],
  'Aren/Left-Ear': ['view-3q/ear-near', 'view-3q/ear-near/color', 'view-3q/ear-near/base', 'head-3q/ear-near', 'view-3q/ear-left', 'view-3q/ear-left/color', 'view-3q/ear-left/base', 'head-3q/ear-left', 'head-3q/left-ear', '3-4-head/front-head/left-ear', 'ear-near-3q', 'ear-left-3q', 'oreja-izq-3q'],
  'Aren/Right-Ear': ['view-3q/ear-far', 'view-3q/ear-far/color', 'view-3q/ear-far/base', 'head-3q/ear-far', 'view-3q/ear-right', 'view-3q/ear-right/color', 'view-3q/ear-right/base', 'head-3q/ear-right', 'head-3q/right-ear', '0-head/head-front/right-ear', 'ear-far-3q', 'ear-right-3q', 'oreja-der-3q'],
  'Aren/Face/Nose': ['view-3q/nose', 'head-3q/nose', 'head-3q/nose-3q', '3-4-head/nose', 'nose-3q', 'nariz-3q', 'shared/nose', 'nose'],
  'Aren/Mole': ['view-3q/facial-features/mole', 'view-3q/mole', 'head-3q/mole', '3-4-head/mole', 'shared/facial-features/mole', 'shared/mole', 'lunar'],
  'Aren/Face/Resting-Mouth/Face-Hair': ['view-3q/facial-features/face-hair', 'view-3q/face-hair', 'head-3q/face-hair', '3-4-head/face-hair', 'shared/facial-features/face-hair', 'shared/face-hair'],
  'Aren/Neck/Base/Color': ['view-3q/neck/color', 'view-3q/neck/base', 'head-3q/neck/color', 'head-3q/neck/base', 'shared/neck/color', 'shared/neck/base', '3-4-head/neck/base/color', 'neck/color', 'neck/base', 'cuello/color'],
  'Aren/Neck/Base/Shadow': ['view-3q/neck/shadow', 'head-3q/neck/shadow', 'shared/neck/shadow', '3-4-head/neck/base/shadow', 'neck/shadow', 'cuello/sombra'],
  'Aren/Neck/Base/Line': ['view-3q/neck/line', 'head-3q/neck/line', 'shared/neck/line', '3-4-head/neck/line', 'neck/line', 'cuello/linea'],
  'Aren/Neck/Shirt-Back': ['view-3q/neck/shirt-under', 'view-3q/shirt-under', 'head-3q/shirt-under', 'head-3q/neck/shirt-under', 'shared/neck/shirt-under', 'shared/shirt-under', '3-4-head/neck/back-shirt', 'shirt-under', 'cuello/camisa-atras'],
  'Aren/Neck/Shirt-Front': ['view-3q/neck/shirt-over', 'view-3q/shirt-over', 'head-3q/shirt-over', 'head-3q/neck/shirt-over', 'shared/neck/shirt-over', 'shared/shirt-over', '3-4-head/neck/front-shirt', 'shirt-over', 'cuello/camisa-frente'],
  'Aren/Body/Torso/Base': ['view-3q/torso/base', 'view-3q/torso/color', 'view-3q/torso', 'head-3q/torso/base', 'head-3q/torso/color', 'head-3q/torso'],
  'Aren/Body/Torso/Shadow': ['view-3q/torso/shadow', 'head-3q/torso/shadow'],
  'Aren/Body/Torso/Line': ['view-3q/torso/line', 'head-3q/torso/line'],
  'Aren/Body/Legs-S': ['view-3q/legs', 'view-3q/legs/color', 'view-3q/legs/base', 'view-3q/legs-3q', 'view-3q/legs-3q/color', 'view-3q/legs-3q/base', 'head-3q/legs', 'head-3q/legs-3q'],

  // Front (0) View
  'Frt/Head-Base': ['view-front/head-base', 'view-front/head-base/color', 'view-front/head-base/base', 'head-front/head-base', 'head-front/head-base/color', 'head-front/head-base/base', 'front-head/head-base', '0-head/head-front/head-base', 'head-base-front', 'cabeza-frontal/base'],
  'Frt/Back-Hair': ['view-front/hair-under', 'view-front/hair-under/color', 'view-front/hair-under/base', 'head-front/hair-under', 'head-front/hair-far', 'head-front/back-hair', 'head-front/back-head', '0-head/back-head', 'hair-under-front', 'hair-far-front'],
  'Frt/Front-Hair': ['view-front/hair-over', 'view-front/hair-over/color', 'view-front/hair-over/base', 'head-front/hair-over', 'head-front/hair-near', 'head-front/front-hair', '0-head/head-front/front-hair', 'hair-over-front', 'hair-near-front'],
  'Frt/Middle-Lock': ['view-front/middle-lock', 'view-front/middle-lock/color', 'view-front/middle-lock/base', 'head-front/middle-lock', '0-head/head-front/middle-lock', 'middle-lock-front'],
  'Frt/Left-Ear': ['view-front/ear-left', 'view-front/ear-left/color', 'view-front/ear-left/base', 'head-front/ear-left', 'head-front/left-ear', '0-head/head-front/left-ear', 'ear-left-front', 'oreja-izq-frontal'],
  'Frt/Right-Ear': ['view-front/ear-right', 'view-front/ear-right/color', 'view-front/ear-right/base', 'head-front/ear-right', 'head-front/right-ear', '0-head/head-front/right-ear', 'ear-right-front', 'oreja-der-frontal'],
  'Frt/Face/Nose': ['view-front/nose', 'head-front/nose', 'head-front/nose-front', '0-head/nose', 'nose-front', 'nariz-frontal', 'shared/nose', 'nose'],
  'Frt/Mole': ['view-front/facial-features/mole', 'view-front/mole', 'head-front/mole', '0-head/mole', 'shared/facial-features/mole', 'shared/mole'],
  'Frt/Face/Resting-Mouth/Face-Hair': ['view-front/facial-features/face-hair', 'view-front/face-hair', 'head-front/face-hair', '0-head/face-hair', 'shared/facial-features/face-hair', 'shared/face-hair'],
  'Frt/Neck/Base/Color': ['view-front/neck/color', 'view-front/neck/base', 'head-front/neck/color', 'head-front/neck/base', 'shared/neck/color', 'shared/neck/base', '0-head/neck/base/color', 'neck/color', 'neck/base'],
  'Frt/Neck/Base/Shadow': ['view-front/neck/shadow', 'head-front/neck/shadow', 'shared/neck/shadow', '0-head/neck/base/shadow', 'neck/shadow'],
  'Frt/Neck/Base/Line': ['view-front/neck/line', 'head-front/neck/line', 'shared/neck/line', '0-head/neck/line', 'neck/line'],
  'Frt/Neck/Shirt-Back': ['view-front/neck/shirt-under', 'view-front/shirt-under', 'head-front/shirt-under', 'head-front/neck/shirt-under', 'shared/neck/shirt-under', 'shared/shirt-under', '0-head/neck/back-shirt', 'shirt-under'],
  'Frt/Neck/Shirt-Front': ['view-front/neck/shirt-over', 'view-front/shirt-over', 'head-front/shirt-over', 'head-front/neck/shirt-over', 'shared/neck/shirt-over', 'shared/shirt-over', '0-head/neck/front-shirt', 'shirt-over'],
  'Frt/Body/Torso/Base': ['view-front/torso/base', 'view-front/torso/color', 'view-front/torso', 'head-front/torso/base', 'head-front/torso/color', 'head-front/torso'],
  'Frt/Body/Torso/Shadow': ['view-front/torso/shadow', 'head-front/torso/shadow'],
  'Frt/Body/Torso/Line': ['view-front/torso/line', 'head-front/torso/line'],
  'Frt/Body/Legs-F': ['view-front/legs', 'view-front/legs/color', 'view-front/legs/base', 'view-front/legs-front', 'view-front/legs-front/color', 'view-front/legs-front/base', 'head-front/legs', 'head-front/legs-front'],

  // Profile (90) View
  'Prof/Head-Base': ['view-side/head-base', 'view-side/head-base/color', 'view-side/head-base/base', 'head-side/head-base', 'head-profile/head-base', 'profile-head/front-head/head-base', 'head-base-side'],
  'Prof/Back-Hair': ['view-side/hair-under', 'view-side/hair-under/color', 'view-side/hair-under/base', 'head-side/hair-under', 'head-side/hair-far', 'head-side/back-hair', 'profile-head/back-head', 'hair-under-side'],
  'Prof/Front-Hair': ['view-side/hair-over', 'view-side/hair-over/color', 'view-side/hair-over/base', 'head-side/hair-over', 'head-side/hair-near', 'head-side/front-hair', 'profile-head/front-head/front-hair', 'hair-over-side'],
  'Prof/Middle-Lock': ['view-side/middle-lock', 'view-side/middle-lock/color', 'view-side/middle-lock/base', 'head-side/middle-lock', 'profile-head/front-head/middle-lock', 'middle-lock-side'],
  'Prof/Left-Ear': ['view-side/ear-side', 'view-side/ear', 'view-side/ear-left', 'head-side/ear-side', 'head-side/ear-near', 'head-side/ear-left', 'head-side/ear', 'profile-head/front-head/left-ear', 'ear-side'],
  'Prof/Right-Ear': ['view-side/ear-right', 'head-side/ear-right', 'profile-head/front-head/right-ear'],
  'Prof/Face/Nose': ['view-side/nose-side', 'view-side/nose', 'head-side/nose-side', 'head-side/nose', 'profile-head/nose', 'nose-side'],
  'Prof/Face/Eye': ['view-side/eye-side', 'view-side/eye', 'head-side/eye-side', 'head-side/eye', 'profile-head/eye', 'eye-side'],
  'Prof/Face/Eyebrow': ['view-side/brow-side', 'view-side/brow', 'head-side/brow-side', 'head-side/brow', 'profile-head/eyebrow', 'brow-side'],
  'Prof/Face/Mouth': ['view-side/mouth-side', 'view-side/mouth', 'head-side/mouth-side', 'head-side/mouth', 'profile-head/mouth', 'mouth-side'],
  'Prof/Neck/Base/Color': ['view-side/neck/color', 'view-side/neck/base', 'head-side/neck/color', 'head-side/neck/base', 'shared/neck/color', 'shared/neck/base', 'neck/color', 'neck/base'],
  'Prof/Neck/Base/Shadow': ['view-side/neck/shadow', 'head-side/neck/shadow', 'shared/neck/shadow', 'neck/shadow'],
  'Prof/Neck/Base/Line': ['view-side/neck/line', 'head-side/neck/line', 'shared/neck/line', 'neck/line'],
  'Prof/Neck/Shirt-Back': ['view-side/neck/shirt-under', 'view-side/shirt-under', 'head-side/shirt-under', 'shared/neck/shirt-under', 'shared/shirt-under', 'shirt-under'],
  'Prof/Neck/Shirt-Front': ['view-side/neck/shirt-over', 'view-side/shirt-over', 'head-side/shirt-over', 'shared/neck/shirt-over', 'shared/shirt-over', 'shirt-over'],
  'Prof/Body/Torso/Base': ['view-side/torso/base', 'view-side/torso/color', 'view-side/torso', 'head-side/torso/base', 'head-side/torso'],
  'Prof/Body/Torso/Shadow': ['view-side/torso/shadow', 'head-side/torso/shadow'],
  'Prof/Body/Torso/Line': ['view-side/torso/line', 'head-side/torso/line'],
  'Prof/Body/Legs-Side': ['view-side/legs', 'view-side/legs/color', 'view-side/legs/base', 'view-side/legs-side', 'view-side/legs-side/color', 'view-side/legs-side/base', 'head-side/legs', 'head-side/legs-side'],

  // Back 3/4 & Back 0 Views
  'Back34/Head-Base': ['view-back-3q/head-base', 'view-back-3q/head-base/color', 'view-back-3q/head-base/base', 'head-back-3q/head-base', 'head-back3q/head-base', '3-4-back-head/head-back/head-base'],
  'Back34/Back-Hair': ['view-back-3q/hair-under', 'view-back-3q/hair-under/color', 'view-back-3q/hair-under/base', 'head-back-3q/hair-under', 'head-back3q/hair-far', '3-4-back-head/back-head'],
  'Back34/Front-Hair': ['view-back-3q/hair-over', 'view-back-3q/hair-over/color', 'view-back-3q/hair-over/base', 'head-back-3q/hair-over', 'head-back3q/hair-near', '3-4-back-head/head-back/front-hair'],
  'Back34/Left-Ear': ['view-back-3q/ear-left', 'view-back-3q/ear-near', 'head-back-3q/ear-near', 'head-back-3q/ear-left', '3-4-back-head/head-back/left-ear'],
  'Back34/Right-Ear': ['view-back-3q/ear-right', 'view-back-3q/ear-far', 'head-back-3q/ear-far', 'head-back-3q/ear-right', '3-4-back-head/head-back/right-ear'],
  'Back34/Neck/Base/Color': ['view-back-3q/neck/color', 'view-back-3q/neck/base', 'head-back-3q/neck/color', 'shared/neck/color', 'shared/neck/base', 'neck/color'],
  'Back34/Neck/Base/Shadow': ['view-back-3q/neck/shadow', 'head-back-3q/neck/shadow', 'shared/neck/shadow'],
  'Back34/Neck/Base/Line': ['view-back-3q/neck/line', 'head-back-3q/neck/line', 'shared/neck/line'],
  'Back34/Neck/Shirt-Back': ['view-back-3q/neck/shirt-under', 'view-back-3q/shirt-under', 'head-back-3q/shirt-under', 'shared/neck/shirt-under', 'shared/shirt-under', 'shirt-under'],
  'Back34/Neck/Shirt-Front': ['view-back-3q/neck/shirt-over', 'view-back-3q/shirt-over', 'head-back-3q/shirt-over', 'shared/neck/shirt-over', 'shared/shirt-over', 'shirt-over'],
  'Back34/Body/Torso/Base': ['view-back-3q/torso/base', 'view-back-3q/torso/color', 'view-back-3q/torso', 'head-back-3q/torso/base', 'head-back-3q/torso'],
  'Back34/Body/Torso/Shadow': ['view-back-3q/torso/shadow', 'head-back-3q/torso/shadow'],
  'Back34/Body/Torso/Line': ['view-back-3q/torso/line', 'head-back-3q/torso/line'],
  'Back34/Body/Legs-Back-3Q': ['view-back-3q/legs', 'view-back-3q/legs/color', 'view-back-3q/legs/base', 'view-back-3q/legs-back-3q', 'view-back-3q/legs-back-3q/color', 'view-back-3q/legs-back-3q/base', 'head-back-3q/legs'],

  'Back0/Head-Base': ['view-back-0/head-base', 'view-back-0/head-base/color', 'view-back-0/head-base/base', 'head-back-0/head-base', 'head-back0/head-base', '0-back-head/head-back/head-base'],
  'Back0/Back-Hair': ['view-back-0/hair-under', 'view-back-0/hair-under/color', 'view-back-0/hair-under/base', 'head-back-0/hair-under', 'head-back0/hair-far', '0-back-head/back-head'],
  'Back0/Front-Hair': ['view-back-0/hair-over', 'view-back-0/hair-over/color', 'view-back-0/hair-over/base', 'head-back-0/hair-over', 'head-back0/hair-near', '0-back-head/head-back/front-hair'],
  'Back0/Left-Ear': ['view-back-0/ear-left', 'head-back-0/ear-left', 'head-back0/ear-left', '0-back-head/head-back/left-ear'],
  'Back0/Right-Ear': ['view-back-0/ear-right', 'head-back-0/ear-right', 'head-back0/ear-right', '0-back-head/head-back/right-ear'],
  'Back0/Neck/Base/Color': ['view-back-0/neck/color', 'view-back-0/neck/base', 'head-back-0/neck/color', 'shared/neck/color', 'shared/neck/base', 'neck/color'],
  'Back0/Neck/Base/Shadow': ['view-back-0/neck/shadow', 'head-back-0/neck/shadow', 'shared/neck/shadow'],
  'Back0/Neck/Base/Line': ['view-back-0/neck/line', 'head-back-0/neck/line', 'shared/neck/line'],
  'Back0/Neck/Shirt-Back': ['view-back-0/neck/shirt-under', 'view-back-0/shirt-under', 'head-back-0/shirt-under', 'shared/neck/shirt-under', 'shared/shirt-under', 'shirt-under'],
  'Back0/Neck/Shirt-Front': ['view-back-0/neck/shirt-over', 'view-back-0/shirt-over', 'head-back-0/shirt-over', 'shared/neck/shirt-over', 'shared/shirt-over', 'shirt-over'],
  'Back0/Body/Torso/Base': ['view-back-0/torso/base', 'view-back-0/torso/color', 'view-back-0/torso', 'head-back-0/torso/base', 'head-back-0/torso'],
  'Back0/Body/Torso/Shadow': ['view-back-0/torso/shadow', 'head-back-0/torso/shadow'],
  'Back0/Body/Torso/Line': ['view-back-0/torso/line', 'head-back-0/torso/line'],
  'Back0/Body/Legs-Back-0': ['view-back-0/legs', 'view-back-0/legs/color', 'view-back-0/legs/base', 'view-back-0/legs-back-0', 'view-back-0/legs-back-0/color', 'view-back-0/legs-back-0/base', 'head-back-0/legs'],

  // Shared Body (Torso + Explicit Legs)
  'Body/Torso/Base': ['shared/torso/base', 'shared/torso/color', 'shared/torso', 'torso/base', 'torso/color', 'body/torso/base', 'torso', 'cuerpo/torso'],
  'Body/Torso/Shadow': ['shared/torso/shadow', 'torso/shadow', 'body/torso/shadow', 'torso-shadow'],
  'Body/Torso/Line': ['shared/torso/line', 'torso/line', 'body/torso/line', 'torso-line'],
  'Body/Legs-F': ['shared/legs-front/color', 'shared/legs-front/base', 'shared/legs-front', 'shared/legs/color', 'shared/legs/base', 'shared/legs', 'legs-front', 'legs-front-view', 'body/legs-front', 'piernas-frontal', 'legs/color', 'legs/base', 'legs'],
  'Body/Legs-S': ['shared/legs-3q/color', 'shared/legs-3q/base', 'shared/legs-3q', 'legs-3q', 'body/legs-3q', 'piernas-3q'],
  'Body/Legs-Side': ['shared/legs-side/color', 'shared/legs-side/base', 'shared/legs-side', 'legs-side', 'legs-side-view', 'legs-90', 'body/legs-side', 'piernas-perfil', 'piernas-lado'],
  'Body/Legs-Back-3Q': ['shared/legs-back-3q/color', 'shared/legs-back-3q/base', 'shared/legs-back-3q', 'legs-back-3q'],
  'Body/Legs-Back-0': ['shared/legs-back-0/color', 'shared/legs-back-0/base', 'shared/legs-back-0', 'legs-back-0'],

  // Split arms
  'Body/Right-Upper-Arm': ['shared/arm-right-split/upper-arm', 'arm-right-split/upper-arm', 'arm-right/upper-arm', 'right-arm-split/upper-arm'],
  'Body/Right-Forearm': ['shared/arm-right-split/forearm', 'arm-right-split/forearm', 'arm-right/forearm', 'right-arm-split/forearm'],
  'Body/Left-Upper-Arm': ['shared/arm-left-split/upper-arm', 'arm-left-split/upper-arm', 'arm-left/upper-arm', 'left-arm-split/upper-arm'],
  'Body/Left-Forearm': ['shared/arm-left-split/forearm', 'arm-left-split/forearm', 'arm-left/forearm', 'left-arm-split/forearm'],

  // Reactions & Secondary
  'Reactions/Blush': ['shared/reactions/blush', 'reactions/blush'],
  'Reactions/Forehead-Shadow': ['shared/reactions/forehead-shadow', 'reactions/forehead-shadow'],
  'Reactions/Sweat-Drop': ['shared/reactions/sweat-drop', 'reactions/sweat-drop'],
  'Reactions/Anger-Vein': ['shared/reactions/anger-vein', 'reactions/anger-vein'],
  'Secondary/Side-Hair-Right': ['shared/secondary/side-hair-right', 'secondary/side-hair-right'],
  'Secondary/Side-Hair-Left': ['shared/secondary/side-hair-left', 'secondary/side-hair-left'],
  'Secondary/Cloak': ['shared/secondary/cloak/color', 'shared/secondary/cloak/base', 'shared/secondary/cloak', 'secondary/cloak'],
};

const MOUTH_CHART_ALIASES: Array<{ chart: MouthChartId; tokens: string[] }> = [
  { chart: 'Neutral', tokens: ['neutral-chart', 'chart-neutral', 'neutral', 'neutro', 'base-chart', 'default'] },
  { chart: 'Smirk', tokens: ['smirk-chart', 'chart-smirk', 'smirk', 'sonrisa', 'smile', 'happy'] },
  { chart: 'Angry', tokens: ['angry-chart', 'chart-angry', 'angry-tense-chart', 'angry', 'enojo', 'furia'] },
  { chart: 'Disgust', tokens: ['disgust-chart', 'chart-disgust', 'disgust-sad-chart', 'disgust', 'sad', 'asco', 'tristeza'] },
  { chart: 'Clenched', tokens: ['clenched-chart', 'chart-clenched', 'clenched', 'tense', 'dientes-apretados'] },
];

export function matchMouthChartName(folderName: string): MouthChartId | null {
  const norm = normalizeToken(folderName);
  for (const entry of MOUTH_CHART_ALIASES) {
    if (entry.tokens.some((t) => norm === t || (t.includes('chart') && norm.includes(t)))) {
      return entry.chart;
    }
  }
  return null;
}

const EYE_STATE_CANONICAL_ORDER = [
  'Open',
  'Neutral',
  'Lower-Lifted',
  'Upper-Closed',
  'Narrowed',
  'Thin-Narrowed',
  'Wide-Open',
  'Softly-Closed',
  'Tight-Closed',
  'Closed',
];

export function isClosedEyeStateName(stateName: string): boolean {
  const n = normalizeToken(stateName);
  if (
    n.includes('upper-closed') ||
    n.includes('upperclosed') ||
    n.includes('semi-closed') ||
    n.includes('semiclosed') ||
    n.includes('half-closed') ||
    n.includes('halfclosed') ||
    n.includes('partial-closed') ||
    n.includes('partially-closed') ||
    n.includes('lower-lifted') ||
    n.includes('entrecerrad')
  ) {
    return false;
  }
  return (
    n === 'closed' ||
    n === 'softly-closed' ||
    n === 'soft-closed' ||
    n === 'tight-closed' ||
    n === 'tightly-closed' ||
    n === 'blink' ||
    n === 'cerrado' ||
    n === 'cerrados' ||
    (n.includes('closed') &&
      !n.includes('upper') &&
      !n.includes('semi') &&
      !n.includes('half') &&
      !n.includes('partial')) ||
    n.includes('cerrad')
  );
}

/**
 * Resolves a child layer inside an Eye state folder under standardized names
 * (Sclera/Base, Lids/Eyelids, Pupil/Pupils, Narrow-Pupils, Wide-Pupils), plus custom pupil shapes.
 */
export function classifyEyeChildRole(
  leafName: string
): 'base' | 'eyelids' | 'pupil' | 'other' {
  const n = normalizeToken(leafName);
  if (n === 'base' || n === 'sclera' || n === 'esclerotica' || n === 'white') return 'base';
  if (n === 'eyelids' || n === 'lids' || n === 'parpados' || n === 'line') return 'eyelids';
  if (
    n === 'pupils' ||
    n === 'pupil' ||
    n === 'iris' ||
    n === 'pupila' ||
    n.includes('pupil') ||
    n.includes('pupila')
  ) {
    return 'pupil';
  }
  return 'other';
}

export function scanMouthFolder(
  rawLayers: Record<string, RawLayerMeta>,
  folderPath: string
): DiscoveredMouthVariant[] {
  const prefix = `${folderPath}/`;
  const results: DiscoveredMouthVariant[] = [];
  const entries = Object.values(rawLayers)
    .filter((l) => l.path.startsWith(prefix))
    .sort((a, b) => a.zIndex - b.zIndex);

  for (const layer of entries) {
    const rel = layer.path.slice(prefix.length);
    const parts = rel.split('/');
    if (parts.length >= 2) {
      const groupName = parts[0];
      const leaf = parts.slice(1).join('/');
      const normGroup = normalizeToken(groupName);
      if (normGroup.includes('resting') || normGroup.includes('reposo') || normGroup === 'moods') {
        results.push({
          kind: 'rest',
          key: leaf,
          label: leaf,
          rawPath: layer.path,
        });
        continue;
      }
      const chart = matchMouthChartName(groupName);
      if (chart) {
        results.push({
          kind: 'chart',
          chart,
          key: leaf.toUpperCase(),
          label: `${chart} · ${leaf}`,
          rawPath: layer.path,
        });
        continue;
      }
      // Dynamic custom mouth charts (e.g. Chart-Wide-open -> Wide-open, Chart-Downward -> Downward, Chart-teeth -> teeth):
      // strip optional Chart-/Mouth- prefix/suffix while keeping the folder's own name casing.
      const strippedChart = groupName
        .trim()
        .replace(/^(?:chart|mouth)[-_\s]+/i, '')
        .replace(/[-_\s]+(?:chart|mouth)$/i, '')
        .trim();
      const cleanChartName = strippedChart || groupName.trim();
      if (cleanChartName) {
        const isSingleLetter = /^[A-Ha-h]$/.test(leaf.trim());
        results.push({
          kind: 'chart',
          chart: cleanChartName,
          key: isSingleLetter ? leaf.trim().toUpperCase() : leaf.trim(),
          label: `${cleanChartName} · ${leaf.trim()}`,
          rawPath: layer.path,
        });
        continue;
      }
    }

    // Flat mouth layers directly in the folder: check if single letter A-H or resting expression
    const cleanName = layer.name.trim();
    if (/^[A-Ha-h]$/.test(cleanName)) {
      results.push({
        kind: 'chart',
        chart: 'Neutral',
        key: cleanName.toUpperCase(),
        label: `Neutral · ${cleanName.toUpperCase()}`,
        rawPath: layer.path,
      });
    } else {
      results.push({
        kind: 'rest',
        key: cleanName,
        label: cleanName,
        rawPath: layer.path,
      });
    }
  }

  return results;
}

export function scanEyeFolder(
  rawLayers: Record<string, RawLayerMeta>,
  folderPath: string
): DiscoveredEyeVariant[] {
  const prefix = `${folderPath}/`;
  const entries = Object.values(rawLayers)
    .filter((l) => l.path.startsWith(prefix))
    .sort((a, b) => a.zIndex - b.zIndex);

  const byState = new Map<string, RawLayerMeta[]>();
  const closedContainerStates = new Set<string>();
  for (const layer of entries) {
    const rel = layer.path.slice(prefix.length);
    const parts = rel.split('/');
    const top = parts[0];
    // Skip tears or brow layers if user pointed to a shared eye/brow folder
    const nt = normalizeToken(top);
    if (
      nt === 'tear' ||
      nt === 'tears' ||
      nt === 'small-tear' ||
      nt === 'small-tears' ||
      nt === 'eyebrow' ||
      nt === 'eyebrows' ||
      nt === 'brow' ||
      nt === 'brows'
    ) {
      continue;
    }

    // Rescue nested variants inside Closed/ container (e.g. Closed/Softly-Closed, Closed/Tight-Closed, Closed/Softly-Closed/Eyelids)
    const isClosedContainer =
      nt === 'closed' || nt === 'closed-eyes' || nt === 'cerrado' || nt === 'cerrados';
    if (isClosedContainer && parts.length >= 2) {
      const subName = parts[1];
      const subRole = classifyEyeChildRole(subName);
      if (subRole === 'other') {
        const subKey = subName;
        closedContainerStates.add(subKey);
        byState.set(subKey, [...(byState.get(subKey) || []), layer]);
        continue;
      }
      closedContainerStates.add(top);
    } else if (isClosedContainer) {
      closedContainerStates.add(top);
    }

    byState.set(top, [...(byState.get(top) || []), layer]);
  }

  const variants: DiscoveredEyeVariant[] = [];
  for (const [stateName, layers] of byState.entries()) {
    const fromClosedContainer = closedContainerStates.has(stateName);
    const directFlatMatch =
      layers.length === 1 &&
      (layers[0].path === `${prefix}${stateName}` ||
        layers[0].path.endsWith(`/${stateName}`));
    if (directFlatMatch) {
      variants.push({
        stateName,
        isClosed: fromClosedContainer || isClosedEyeStateName(stateName),
        previewPath: layers[0].path,
        flatPath: layers[0].path,
        pupilPaths: [],
      });
      continue;
    }

    let basePath: string | undefined;
    let eyelidsPath: string | undefined;
    const pupilPaths: Array<{ name: string; rawPath: string }> = [];

    for (const l of layers) {
      const role = classifyEyeChildRole(l.name);
      if (role === 'base' && !basePath) basePath = l.path;
      else if (role === 'eyelids' && !eyelidsPath) eyelidsPath = l.path;
      else if (role === 'pupil') {
        const norm = normalizeToken(l.name);
        const canonicalPupilName =
          norm === 'pupil' || norm === 'pupils' || norm === 'iris'
            ? 'Pupils'
            : l.name;
        pupilPaths.push({ name: canonicalPupilName, rawPath: l.path });
      }
    }

    // Fallback if an eye state folder has layers with non-standard names
    if (!basePath && !eyelidsPath && pupilPaths.length === 0 && layers.length > 0) {
      const flat = layers[layers.length - 1];
      variants.push({
        stateName,
        isClosed: fromClosedContainer || isClosedEyeStateName(stateName),
        previewPath: flat.path,
        flatPath: flat.path,
        pupilPaths: [],
      });
      continue;
    }

    const nState = normalizeToken(stateName);
    const isSemiClosed =
      nState.includes('upper-closed') ||
      nState.includes('upperclosed') ||
      nState.includes('semi-closed') ||
      nState.includes('half-closed') ||
      nState.includes('lower-lifted') ||
      nState.includes('entrecerrad');
    const previewPath = eyelidsPath || basePath || pupilPaths[0]?.rawPath || layers[0].path;
    variants.push({
      stateName,
      isClosed:
        fromClosedContainer ||
        isClosedEyeStateName(stateName) ||
        (!isSemiClosed && !basePath && !pupilPaths.length && Boolean(eyelidsPath)),
      previewPath,
      basePath,
      eyelidsPath,
      pupilPaths,
    });
  }

  // Sort canonical states first, then custom ones
  variants.sort((a, b) => {
    const ia = EYE_STATE_CANONICAL_ORDER.indexOf(a.stateName);
    const ib = EYE_STATE_CANONICAL_ORDER.indexOf(b.stateName);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.stateName.localeCompare(b.stateName);
  });

  return variants;
}

function isTripletLeafName(name: string): 'base' | 'shadow' | 'line' | null {
  const n = normalizeToken(name);
  if (n === 'base' || n === 'color' || n === 'fill' || n === 'relleno') return 'base';
  if (n === 'shadow' || n === 'sombra') return 'shadow';
  if (n === 'line' || n === 'linea' || n === 'lineart') return 'line';
  return null;
}

export function extractArmAngleToken(name: string): string | undefined {
  const m = /(\d+(?:\.\d+)?)\s*°/.exec(name);
  if (m) return `${m[1]}°`;
  const deg = /(\d+(?:\.\d+)?)\s*deg\b/i.exec(name);
  if (deg) return `${deg[1]}°`;
  return undefined;
}

export function scanSimpleFolder(
  rawLayers: Record<string, RawLayerMeta>,
  folderPath: string
): DiscoveredSimpleVariant[] {
  const prefix = `${folderPath}/`;
  const entries = Object.values(rawLayers)
    .filter((l) => l.path.startsWith(prefix))
    .sort((a, b) => a.zIndex - b.zIndex);

  // Group direct/nested triplet folders like "Resting-Down-0°/[Color, Shadow, Line]"
  // or "Upper-Arm/75°/[Color, Shadow, Line]" into 1 variant
  const byParent = new Map<string, RawLayerMeta[]>();
  const flatLeaves: Array<{ rel: string; layer: RawLayerMeta }> = [];

  for (const l of entries) {
    const rel = l.path.slice(prefix.length);
    const lastSlash = rel.lastIndexOf('/');
    if (lastSlash === -1) {
      flatLeaves.push({ rel, layer: l });
    } else {
      const parentRel = rel.slice(0, lastSlash);
      byParent.set(parentRel, [...(byParent.get(parentRel) || []), l]);
    }
  }

  const results: DiscoveredSimpleVariant[] = [];
  for (const { rel, layer } of flatLeaves) {
    results.push({
      key: rel,
      label: rel,
      rawPath: layer.path,
    });
  }

  for (const [parentRel, list] of byParent.entries()) {
    const tripletRoles = list.map((l) => ({ l, role: isTripletLeafName(l.name) }));
    const baseEntry = tripletRoles.find((r) => r.role === 'base')?.l;
    const allTripletLeaves = tripletRoles.every((r) => r.role !== null);
    if (baseEntry && allTripletLeaves) {
      results.push({
        key: parentRel,
        label: parentRel,
        rawPath: baseEntry.path,
      });
      continue;
    }
    for (const l of list) {
      const rel = l.path.slice(prefix.length);
      results.push({
        key: rel,
        label: rel,
        rawPath: l.path,
      });
    }
  }
  return results;
}

/**
 * Checks whether an assigned Eye folder accidentally contains Brow layers inside it
 * (which should instead live in sibling Brow-Left / Brow-Right folders per rig standard).
 */
export function detectNestedBrowInEyesWarning(
  rawLayers: Record<string, RawLayerMeta>,
  eyeFolder?: string
): boolean {
  if (!eyeFolder) return false;
  const prefix = `${eyeFolder}/`;
  return Object.keys(rawLayers).some((path) => {
    if (!path.startsWith(prefix)) return false;
    const rel = normalizeToken(path.slice(prefix.length));
    return rel.split('/').some((seg) => seg === 'brow' || seg === 'brows' || seg === 'eyebrow' || seg === 'eyebrows' || seg === 'ceja' || seg === 'cejas');
  });
}

function isExplicitlySidedFolder(norm: string): boolean {
  const tokens = norm.split(/[\/\-_\s]+/).filter(Boolean);
  return tokens.some((t) =>
    [
      'left',
      'right',
      'near',
      'far',
      'side',
      'profile',
      'perfil',
      'izq',
      'izquierda',
      'der',
      'derecha',
      'cercano',
      'cercana',
      'lejano',
      'lejana',
    ].includes(t)
  );
}

/**
 * Infers character-relative side from a horizontal bounding box and character center axis.
 * Remember convention: viewer's left (cx < axisX) = character's RIGHT ('right');
 * viewer's right (cx > axisX) = character's LEFT ('left').
 * Returns null if the piece center lies within `deadzonePx` of the axis.
 */
export function inferSideFromAxisX(
  bounds: { x: number; w: number },
  axisX: number,
  deadzonePx = 4
): 'left' | 'right' | null {
  const cx = bounds.x + bounds.w * 0.5;
  if (Math.abs(cx - axisX) <= deadzonePx) return null;
  return cx < axisX ? 'right' : 'left';
}

/**
 * Computes the character's Frontal horizontal symmetry axis from Head-Base
 * (falling back to Front-Hair, Back-Hair, Torso, or canvas midpoint).
 */
export function computeCharacterCenterAxisX(
  rawLayers: Record<string, RawLayerMeta>,
  canvasWidth = 0
): number {
  const entries = Object.values(rawLayers);
  const pickCenter = (predicate: (normPath: string) => boolean): number | null => {
    const matches = entries.filter((l) => {
      const w = l.w ?? 0;
      if (w <= 0) return false;
      return predicate(normalizeToken(l.path));
    });
    if (matches.length === 0) return null;
    let minX = Infinity;
    let maxX = -Infinity;
    for (const m of matches) {
      minX = Math.min(minX, m.x ?? 0);
      maxX = Math.max(maxX, (m.x ?? 0) + (m.w ?? 0));
    }
    return Number.isFinite(minX) ? (minX + maxX) * 0.5 : null;
  };

  return (
    pickCenter(
      (n) =>
        (n.includes('view-front/') || n.includes('head-front/') || n.includes('0-head/')) &&
        n.includes('head-base')
    ) ??
    pickCenter(
      (n) =>
        (n.includes('view-front/') || n.includes('head-front/') || n.includes('0-head/')) &&
        (n.includes('hair-over') || n.includes('front-hair') || n.includes('hair-under') || n.includes('back-hair'))
    ) ??
    pickCenter((n) => n.includes('head-base')) ??
    pickCenter((n) => n.includes('/torso/') || n.endsWith('/torso')) ??
    (canvasWidth > 0 ? canvasWidth * 0.5 : 0)
  );
}

function getFolderBoundsX(
  rawLayers: Record<string, RawLayerMeta>,
  folderPath: string
): { x: number; w: number } | null {
  const prefix = `${folderPath}/`;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const l of Object.values(rawLayers)) {
    if (!l.path.startsWith(prefix)) continue;
    const w = l.w ?? 0;
    if (w <= 0) continue;
    minX = Math.min(minX, l.x ?? 0);
    maxX = Math.max(maxX, (l.x ?? 0) + w);
  }
  if (!Number.isFinite(minX)) return null;
  return { x: minX, w: Math.max(0, maxX - minX) };
}

export interface VariantSideInferenceOptions {
  rawLayers?: Record<string, RawLayerMeta>;
  canvasWidth?: number;
  axisX?: number;
}

function detectVariantFoldersInScope(
  folders: string[],
  scopePrefixNorm?: string,
  sideInference?: { rawLayers: Record<string, RawLayerMeta>; axisX: number },
  allowSidelessFallback = false,
  inferredSideNotes?: string[]
): VariantGroupAssignments {
  const scopedFolders = scopePrefixNorm
    ? folders.filter((f) => normalizeToken(f).startsWith(`${scopePrefixNorm}/`))
    : folders.filter((f) => detectViewFromNormalizedPath(normalizeToken(f)) === 'shared');

  const sourceList = scopedFolders.length > 0 ? scopedFolders : scopePrefixNorm ? [] : folders;
  const normPairs = sourceList.map((f) => ({ raw: f, norm: normalizeToken(f) }));

  const findFolder = (
    candidates: string[],
    predicates?: Array<(norm: string) => boolean>
  ): string | undefined => {
    for (const c of candidates) {
      const fullCand = scopePrefixNorm ? `${scopePrefixNorm}/${c}` : c;
      const exact = normPairs.find((p) => p.norm === fullCand || (!scopePrefixNorm && p.norm === c));
      if (exact) return exact.raw;
    }
    if (predicates) {
      for (const pred of predicates) {
        const hit = normPairs.find((p) => pred(p.norm));
        if (hit) return hit.raw;
      }
    }
    return undefined;
  };

  const isProfileScope = Boolean(
    scopePrefixNorm && (scopePrefixNorm.includes('side') || scopePrefixNorm.includes('profile'))
  );

  const result: VariantGroupAssignments = {
    mouthFolder: findFolder(
      [
        'shared/mouth',
        'mouth',
        ...(isProfileScope ? ['mouth-side', 'boca-perfil'] : []),
        'bocas',
        'boca',
      ],
      [
        (n) =>
          n.endsWith('/mouth') ||
          n.endsWith('/bocas') ||
          n.includes('mouth-charts') ||
          (isProfileScope && n.endsWith('/mouth-side')),
      ]
    ),
    eyesLeftFolder: findFolder(
      [
        'eye-near',
        'eyes-near',
        ...(isProfileScope ? ['eye-side', 'eyes-side'] : []),
        'shared/eye-left',
        'eye-left',
        'eyes-left',
        'left-side/eye',
        'ojos-izq',
        'ojo-izq',
      ],
      [
        (n) =>
          n.endsWith('/eye-near') ||
          n.endsWith('/eyes-near') ||
          n.endsWith('/eye-left') ||
          n.endsWith('/eyes-left') ||
          (isProfileScope && (n.endsWith('/eye-side') || n.endsWith('/eyes-side'))) ||
          (n.includes('left') && n.endsWith('/eye')),
      ]
    ),
    eyesRightFolder: findFolder(
      [
        'eye-far',
        'eyes-far',
        'shared/eye-right',
        'eye-right',
        'eyes-right',
        'far-eye/eyes',
        'right-side/eye',
        'ojos-der',
        'ojo-der',
      ],
      [
        (n) =>
          n.endsWith('/eye-far') ||
          n.endsWith('/eyes-far') ||
          n.endsWith('/eye-right') ||
          n.endsWith('/eyes-right') ||
          n.endsWith('far-eye/eyes') ||
          (n.includes('right') && n.endsWith('/eye')),
      ]
    ),
    browsLeftFolder: findFolder(
      [
        'brow-near',
        'brows-near',
        ...(isProfileScope ? ['brow-side', 'brows-side'] : []),
        'shared/brow-left',
        'brow-left',
        'brows-left',
        'left-side/eyebrow',
        'cejas-izq',
        'ceja-izq',
      ],
      [
        (n) =>
          n.endsWith('/brow-near') ||
          n.endsWith('/brows-near') ||
          n.endsWith('/brow-left') ||
          n.endsWith('/brows-left') ||
          (isProfileScope && (n.endsWith('/brow-side') || n.endsWith('/brows-side'))) ||
          (n.includes('left') && (n.endsWith('/brow') || n.endsWith('/eyebrow'))),
      ]
    ),
    browsRightFolder: findFolder(
      [
        'brow-far',
        'brows-far',
        'shared/brow-right',
        'brow-right',
        'brows-right',
        'far-eye/eyebrows',
        'right-side/eyebrow',
        'cejas-der',
        'ceja-der',
      ],
      [
        (n) =>
          n.endsWith('/brow-far') ||
          n.endsWith('/brows-far') ||
          n.endsWith('/brow-right') ||
          n.endsWith('/brows-right') ||
          n.endsWith('far-eye/eyebrows') ||
          (n.includes('right') && (n.endsWith('/brow') || n.endsWith('/eyebrow'))),
      ]
    ),
    armsLeftBehindFolder: findFolder(
      [
        'shared/arm-left-under',
        'arm-left-under',
        'arm-near-under',
        'left-arm-under',
        'left-arm-behind',
        'brazo-izq-detras',
      ],
      [
        (n) =>
          n.includes('arm-left-under') ||
          n.includes('arm-near-under') ||
          n.includes('left-arm-under') ||
          n.includes('left-arm-behind'),
      ]
    ),
    armsLeftFrontFolder: findFolder(
      [
        'shared/arm-left-over',
        'arm-left-over',
        'arm-near-over',
        'left-arm-over',
        'left-arm-front',
        'brazo-izq-frente',
      ],
      [
        (n) =>
          n.includes('arm-left-over') ||
          n.includes('arm-near-over') ||
          n.includes('left-arm-over') ||
          n.includes('left-arm-front'),
      ]
    ),
    armsRightBehindFolder: findFolder(
      [
        'shared/arm-right-under',
        'arm-right-under',
        'arm-far-under',
        'right-arm-under',
        'right-arm-behind',
        'brazo-der-detras',
      ],
      [
        (n) =>
          n.includes('arm-right-under') ||
          n.includes('arm-far-under') ||
          n.includes('right-arm-under') ||
          n.includes('right-arm-behind'),
      ]
    ),
    armsRightFrontFolder: findFolder(
      [
        'shared/arm-right-over',
        'arm-right-over',
        'arm-far-over',
        'right-arm-over',
        'right-arm-front',
        'brazo-der-frente',
      ],
      [
        (n) =>
          n.includes('arm-right-over') ||
          n.includes('arm-far-over') ||
          n.includes('right-arm-over') ||
          n.includes('right-arm-front'),
      ]
    ),
    handsLeftFolder: findFolder(
      [
        'shared/hands-left',
        'hands-left',
        'hands-near',
        'shared/arm-left-over/hands',
        'shared/arm-left-under/hands',
        'arm-left-over/hands',
        'arm-left-under/hands',
        'arm-near-over/hands',
        'arm-near-under/hands',
        'shared/arm-left-split/hands',
        'left-arm-split/hands',
        'manos-izq',
      ],
      [(n) => (n.includes('left') || n.includes('near')) && (n.endsWith('/hands') || n.endsWith('/manos'))]
    ),
    handsRightFolder: findFolder(
      [
        'shared/hands-right',
        'hands-right',
        'hands-far',
        'shared/arm-right-over/hands',
        'shared/arm-right-under/hands',
        'arm-right-over/hands',
        'arm-right-under/hands',
        'arm-far-over/hands',
        'arm-far-under/hands',
        'shared/arm-right-split/hands',
        'right-arm-split/hands',
        'manos-der',
      ],
      [(n) => (n.includes('right') || n.includes('far')) && (n.endsWith('/hands') || n.endsWith('/manos'))]
    ),
  };

  // Side-less fallback for mirrorable groups (Shared & Frontal scopes only):
  // If neither explicit Left nor Right folder exists, detect a side-less folder
  // (e.g. "Shared/Eye", "View-Front/Brow", "Shared/Arm-Over", "Shared/Hands")
  // and assign it to the character side inferred from its horizontal center vs axisX.
  if (allowSidelessFallback && sideInference) {
    const assignSideless = (
      label: string,
      leftField: keyof VariantGroupAssignments,
      rightField: keyof VariantGroupAssignments,
      candidates: string[],
      predicates: Array<(norm: string) => boolean>
    ) => {
      if (result[leftField] || result[rightField]) return;
      const folder = findFolder(
        candidates,
        predicates.map((pred) => (n) => !isExplicitlySidedFolder(n) && pred(n))
      );
      if (!folder || isExplicitlySidedFolder(normalizeToken(folder))) return;
      const bounds = getFolderBoundsX(sideInference.rawLayers, folder);
      const inferred = bounds ? inferSideFromAxisX(bounds, sideInference.axisX) : null;
      const chosenSide: 'left' | 'right' = inferred ?? 'left';
      if (chosenSide === 'left') {
        result[leftField] = folder;
      } else {
        result[rightField] = folder;
      }
      if (inferredSideNotes) {
        const sideLabel = chosenSide === 'left' ? 'Izquierdo (Left)' : 'Derecho (Right)';
        const reason = inferred
          ? `por posición respecto al eje central`
          : `centrado en el eje (se usó ${sideLabel} por defecto)`;
        inferredSideNotes.push(
          `${label}: «${folder}» sin lado explícito → asignado a ${sideLabel} ${reason}; se espejará en Frontal.`
        );
      }
    };

    assignSideless(
      'Ojos',
      'eyesLeftFolder',
      'eyesRightFolder',
      ['shared/eye', 'shared/eyes', 'eye', 'eyes', 'ojo', 'ojos'],
      [
        (n) =>
          n.endsWith('/eye') ||
          n.endsWith('/eyes') ||
          n.endsWith('/ojo') ||
          n.endsWith('/ojos'),
      ]
    );
    assignSideless(
      'Cejas',
      'browsLeftFolder',
      'browsRightFolder',
      ['shared/brow', 'shared/brows', 'shared/eyebrow', 'shared/eyebrows', 'brow', 'brows', 'eyebrow', 'eyebrows', 'ceja', 'cejas'],
      [
        (n) =>
          n.endsWith('/brow') ||
          n.endsWith('/brows') ||
          n.endsWith('/eyebrow') ||
          n.endsWith('/eyebrows') ||
          n.endsWith('/ceja') ||
          n.endsWith('/cejas'),
      ]
    );
    const underCandidates = ['shared/arm-under', 'arm-under', 'arm-behind', 'arms-under', 'arms-behind', 'brazo-detras'];
    const underPreds: Array<(norm: string) => boolean> = [
      (n) =>
        !isExplicitlySidedFolder(n) &&
        (n.endsWith('/arm-under') ||
          n.endsWith('/arm-behind') ||
          n.endsWith('/arms-under') ||
          n.endsWith('/arms-behind') ||
          n.endsWith('/brazo-detras') ||
          n.endsWith('/arm')),
    ];
    const overCandidates = ['shared/arm-over', 'arm-over', 'arm-front', 'arms-over', 'arms-front', 'brazo-frente'];
    const overPreds: Array<(norm: string) => boolean> = [
      (n) =>
        !isExplicitlySidedFolder(n) &&
        (n.endsWith('/arm-over') ||
          n.endsWith('/arm-front') ||
          n.endsWith('/arms-over') ||
          n.endsWith('/arms-front') ||
          n.endsWith('/brazo-frente')),
    ];

    const hasBehindExplicit = Boolean(result.armsLeftBehindFolder || result.armsRightBehindFolder);
    const hasFrontExplicit = Boolean(result.armsLeftFrontFolder || result.armsRightFrontFolder);
    const sidelessUnder = !hasBehindExplicit ? findFolder(underCandidates, underPreds) : undefined;
    const sidelessOver = !hasFrontExplicit ? findFolder(overCandidates, overPreds) : undefined;
    const validSidelessUnder =
      sidelessUnder && !isExplicitlySidedFolder(normalizeToken(sidelessUnder))
        ? sidelessUnder
        : undefined;
    const validSidelessOver =
      sidelessOver && !isExplicitlySidedFolder(normalizeToken(sidelessOver))
        ? sidelessOver
        : undefined;

    if (validSidelessUnder || validSidelessOver) {
      const explicitLeftOnly =
        Boolean(result.armsLeftBehindFolder || result.armsLeftFrontFolder) &&
        !result.armsRightBehindFolder &&
        !result.armsRightFrontFolder;
      const explicitRightOnly =
        Boolean(result.armsRightBehindFolder || result.armsRightFrontFolder) &&
        !result.armsLeftBehindFolder &&
        !result.armsLeftFrontFolder;

      const uBounds = validSidelessUnder
        ? getFolderBoundsX(sideInference.rawLayers, validSidelessUnder)
        : null;
      const oBounds = validSidelessOver
        ? getFolderBoundsX(sideInference.rawLayers, validSidelessOver)
        : null;
      const combinedBounds =
        uBounds && oBounds
          ? {
              x: Math.min(uBounds.x, oBounds.x),
              w: Math.max(uBounds.x + uBounds.w, oBounds.x + oBounds.w) - Math.min(uBounds.x, oBounds.x),
            }
          : uBounds || oBounds;
      const inferred = combinedBounds ? inferSideFromAxisX(combinedBounds, sideInference.axisX) : null;
      const chosenSide: 'left' | 'right' = explicitLeftOnly
        ? 'left'
        : explicitRightOnly
          ? 'right'
          : (inferred ?? 'left');

      if (validSidelessUnder) {
        if (chosenSide === 'left') result.armsLeftBehindFolder = validSidelessUnder;
        else result.armsRightBehindFolder = validSidelessUnder;
      }
      if (validSidelessOver) {
        if (chosenSide === 'left') result.armsLeftFrontFolder = validSidelessOver;
        else result.armsRightFrontFolder = validSidelessOver;
      }

      if (inferredSideNotes) {
        const sideLabel = chosenSide === 'left' ? 'Izquierdo (Left)' : 'Derecho (Right)';
        const reason = explicitLeftOnly || explicitRightOnly
          ? 'alineado al mismo lado del brazo ya asignado'
          : inferred
            ? 'por posición combinada respecto al eje central'
            : `centrado en el eje (se usó ${sideLabel} por defecto)`;
        const names = [validSidelessUnder, validSidelessOver]
          .filter(Boolean)
          .map((f) => `«${f}»`)
          .join(' y ');
        inferredSideNotes.push(
          `Brazos (Over/Under): ${names} sin lado explícito → tratados como el mismo brazo ${sideLabel} ${reason}; en Frontal se espejan ambas variantes, y en 3/4 el lado far solo hereda poses Under/Behind (nunca Over).`
        );
      }
    }

    // Side-less Hands follow single resolved arm side if present, else infer from axisX
    if (!result.handsLeftFolder && !result.handsRightFolder) {
      const handsCandidates = [
        'shared/hands',
        'hands',
        'hand',
        'manos',
        'mano',
        'shared/arm-over/hands',
        'shared/arm-under/hands',
        'arm-over/hands',
        'arm-under/hands',
      ];
      const handsFolder = findFolder(handsCandidates, [
        (n) => !isExplicitlySidedFolder(n) && (n.endsWith('/hands') || n.endsWith('/manos')),
      ]);
      if (handsFolder && !isExplicitlySidedFolder(normalizeToken(handsFolder))) {
        const hasOnlyLeftArm =
          Boolean(result.armsLeftBehindFolder || result.armsLeftFrontFolder) &&
          !result.armsRightBehindFolder &&
          !result.armsRightFrontFolder;
        const hasOnlyRightArm =
          Boolean(result.armsRightBehindFolder || result.armsRightFrontFolder) &&
          !result.armsLeftBehindFolder &&
          !result.armsLeftFrontFolder;
        const bounds = getFolderBoundsX(sideInference.rawLayers, handsFolder);
        const inferred = bounds ? inferSideFromAxisX(bounds, sideInference.axisX) : null;
        const chosenSide: 'left' | 'right' = hasOnlyLeftArm
          ? 'left'
          : hasOnlyRightArm
            ? 'right'
            : (inferred ?? 'left');
        if (chosenSide === 'left') result.handsLeftFolder = handsFolder;
        else result.handsRightFolder = handsFolder;
        if (inferredSideNotes) {
          const sideLabel = chosenSide === 'left' ? 'Izquierdo (Left)' : 'Derecho (Right)';
          const reason = hasOnlyLeftArm || hasOnlyRightArm
            ? 'alineado al brazo único detectado'
            : inferred
              ? 'por posición respecto al eje central'
              : `centrado en el eje (se usó ${sideLabel} por defecto)`;
          inferredSideNotes.push(
            `Manos: «${handsFolder}» sin lado explícito → asignado a ${sideLabel} ${reason}; se espejará en Frontal y 3/4.`
          );
        }
      }
    }
  }

  return result;
}

export function autoDetectVariantFolders(
  rawLayers: Record<string, RawLayerMeta>,
  options?: VariantSideInferenceOptions
): VariantGroupAssignments {
  const axisX = options?.axisX ?? computeCharacterCenterAxisX(rawLayers, options?.canvasWidth);
  return detectVariantFoldersInScope(
    getPsdFolders(rawLayers),
    undefined,
    { rawLayers: options?.rawLayers ?? rawLayers, axisX },
    true
  );
}

export function autoDetectVariantFoldersByView(
  rawLayers: Record<string, RawLayerMeta>,
  options?: VariantSideInferenceOptions
): {
  shared: VariantGroupAssignments;
  byView: Partial<Record<HeadAngle, VariantGroupAssignments>>;
  inferredSideNotes: string[];
} {
  const folders = getPsdFolders(rawLayers);
  const inferredSideNotes: string[] = [];
  const axisX = options?.axisX ?? computeCharacterCenterAxisX(rawLayers, options?.canvasWidth);
  const sideInference = { rawLayers: options?.rawLayers ?? rawLayers, axisX };

  const shared = detectVariantFoldersInScope(
    folders,
    undefined,
    sideInference,
    true,
    inferredSideNotes
  );
  const byView: Partial<Record<HeadAngle, VariantGroupAssignments>> = {};

  const viewPrefixes: Array<[HeadAngle, string[]]> = [
    ['fr', ['view-front', 'head-front']],
    ['q3', ['view-3q', 'head-3q']],
    ['profile', ['view-side', 'head-side']],
    ['back34', ['view-back-3q', 'head-back-3q']],
    ['back0', ['view-back-0', 'head-back-0']],
  ];

  for (const [ang, pfxList] of viewPrefixes) {
    // Only Frontal (0°) uses side-less fallback + bidirectional symmetry mirroring;
    // 3/4, Profile, Back-3Q and Back-0 rely on explicit Near/Far/Side/Left/Right names.
    const allowSideless = ang === 'fr';
    for (const pfx of pfxList) {
      const detected = detectVariantFoldersInScope(
        folders,
        pfx,
        sideInference,
        allowSideless,
        inferredSideNotes
      );
      const hasAny = Object.values(detected).some(Boolean);
      if (hasAny) {
        byView[ang] = { ...(byView[ang] || {}), ...detected };
      }
    }
  }

  return { shared, byView, inferredSideNotes };
}

export type RefAnchorTarget =
  | 'eyeLeft'
  | 'eyeRight'
  | 'browLeft'
  | 'browRight'
  | 'mouth'
  | 'nose'
  | 'mole'
  | 'faceHair'
  | 'pivotHead'
  | 'pivotNeck'
  | 'pivotBody';

export interface ParsedRefAnchor {
  view: HeadAngle;
  target: RefAnchorTarget;
}

/**
 * Recognizes flattened reference locator layers like:
 * - View-3Q/Ref-Shared-Eye-Left  (or Ref-Eye-Near)
 * - View-3Q/Ref-Shared-Eye-Right (or Ref-Eye-Far)
 * - View-3Q/Ref-Shared-Brow-Left (or Ref-Brow-Near)
 * - View-3Q/Ref-Mouth            (or Ref-Shared-Mouth)
 * - View-Front/Ref-Pivot-Head    (or Ref-Pivot-Neck / Ref-Pivot-Body)
 * Their pixels are never drawn; only their bounding center is used to offset
 * the inherited Shared/ group or override that view's anatomical pivot.
 */
export function parseRefAnchorLayer(rawPath: string): ParsedRefAnchor | null {
  const parts = rawPath.split('/');
  if (parts.length < 2) return null;
  const leafNorm = normalizeToken(parts[parts.length - 1]);
  if (!leafNorm.startsWith('ref-')) return null;

  const view = detectViewFromNormalizedPath(normalizeToken(parts.slice(0, -1).join('/')));
  if (!view || view === 'shared') return null;

  const body = leafNorm.slice(4).replace(/^shared-/, '');
  let target: RefAnchorTarget | null = null;
  if (/^(pivot-head|head-pivot)$/.test(body)) {
    target = 'pivotHead';
  } else if (/^(pivot-neck|neck-pivot)$/.test(body)) {
    target = 'pivotNeck';
  } else if (/^(pivot-body|body-pivot|pivot-torso|torso-pivot)$/.test(body)) {
    target = 'pivotBody';
  } else if (view === 'back34' || view === 'back0') {
    return null;
  } else if (/^(eye|eyes)-(left|near|side)$/.test(body) || body === 'eye') {
    target = 'eyeLeft';
  } else if (/^(eye|eyes)-(right|far)$/.test(body)) {
    target = 'eyeRight';
  } else if (/^(brow|brows|eyebrow|eyebrows)-(left|near|side)$/.test(body) || body === 'brow' || body === 'eyebrow') {
    target = 'browLeft';
  } else if (/^(brow|brows|eyebrow|eyebrows)-(right|far)$/.test(body)) {
    target = 'browRight';
  } else if (body.includes('mouth') || body.includes('boca')) {
    target = 'mouth';
  } else if (body.includes('nose') || body.includes('nariz')) {
    target = 'nose';
  } else if (body.includes('mole') || body.includes('lunar')) {
    target = 'mole';
  } else if (body.includes('face-hair') || body.includes('beard') || body.includes('mustache')) {
    target = 'faceHair';
  }

  if (!target) return null;
  return { view, target };
}
