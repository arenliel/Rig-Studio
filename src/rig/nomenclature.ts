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

export function detectViewFromNormalizedPath(normPath: string): RigLayerViewScope {
  const segments = normPath.split('/');
  const joined = segments.join('/');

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
        s === 'back34'
    ) ||
    /-back-?3q$/.test(segments[segments.length - 1] || '')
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
        s === 'back0'
    ) ||
    /-back-?0$/.test(segments[segments.length - 1] || '')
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
        s === 'side-head'
    ) ||
    /-(side|profile)$/.test(segments[segments.length - 1] || '')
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
        s === 'head-3-4'
    ) ||
    joined.includes('far-eye/') ||
    /-3q$/.test(segments[segments.length - 1] || '')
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
        s === 'head-0'
    ) ||
    joined.includes('right-side/') ||
    /-front$/.test(segments[segments.length - 1] || '')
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

  let side: RigSide | undefined;
  if (allTokens.includes('left') || allTokens.includes('izq') || allTokens.includes('izquierda')) {
    side = 'left';
  } else if (allTokens.includes('right') || allTokens.includes('der') || allTokens.includes('derecha')) {
    side = 'right';
  } else if (allTokens.includes('side') || allTokens.includes('profile') || allTokens.includes('perfil')) {
    side = 'side';
  } else if (allTokens.includes('center') || allTokens.includes('central') || allTokens.includes('middle')) {
    side = 'center';
  }

  let depth: RigDepth | undefined;
  if (
    allTokens.includes('over') ||
    allTokens.includes('fore') ||
    leaf === 'front-hair' ||
    leaf === 'front-shirt' ||
    norm.includes('-front/')
  ) {
    depth = 'over';
  } else if (
    allTokens.includes('under') ||
    allTokens.includes('rear') ||
    leaf === 'back-hair' ||
    leaf === 'back-head' ||
    leaf === 'back-shirt' ||
    norm.includes('-behind/')
  ) {
    depth = 'under';
  } else if (allTokens.includes('near')) {
    depth = 'near';
  } else if (allTokens.includes('far')) {
    depth = 'far';
  } else if (leaf === 'shadow' || allTokens.includes('shadow') || allTokens.includes('sombra')) {
    depth = 'shadow';
  } else if (leaf === 'line' || allTokens.includes('line') || allTokens.includes('linea')) {
    depth = 'line';
  } else if (leaf === 'base' || leaf === 'color') {
    depth = 'base';
  }

  let role: RigRole = 'custom';
  let subRole: string | undefined;
  let confidence: ParsedLayerTokens['confidence'] = 'inferred';

  if (leaf.startsWith('head-base') || (parent === 'head-base' && depth === 'base')) {
    role = 'headBase';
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
    if (!side && depth === 'near') side = 'left';
    if (!side && depth === 'far') side = 'right';
    confidence = 'exact';
  } else if (allTokens.includes('brow') || allTokens.includes('brows') || allTokens.includes('eyebrow') || allTokens.includes('eyebrows') || allTokens.includes('ceja') || allTokens.includes('cejas')) {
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
  } else if (allTokens.includes('mouth') || allTokens.includes('boca') || allTokens.includes('face-hair') || allTokens.includes('mole')) {
    role = 'mouth';
    if (leaf === 'mole') subRole = 'mole';
    if (leaf === 'face-hair') subRole = 'face-hair';
    confidence = 'exact';
  } else if (allTokens.includes('shirt') || allTokens.includes('camisa') || allTokens.includes('collar') || allTokens.includes('cuello-camisa')) {
    role = 'shirt';
    confidence = 'exact';
  } else if (allTokens.includes('neck') || allTokens.includes('cuello')) {
    role = 'neck';
    confidence = 'exact';
  } else if (allTokens.includes('torso') || allTokens.includes('chest')) {
    role = 'torso';
    confidence = 'exact';
  } else if (allTokens.includes('upper-arm') || (allTokens.includes('upper') && allTokens.includes('arm'))) {
    role = 'upperArm';
    confidence = 'exact';
  } else if (allTokens.includes('forearm') || allTokens.includes('antebrazo')) {
    role = 'forearm';
    confidence = 'exact';
  } else if (allTokens.includes('hand') || allTokens.includes('hands') || allTokens.includes('mano') || allTokens.includes('manos')) {
    role = 'hand';
    confidence = 'exact';
  } else if (allTokens.includes('arm') || allTokens.includes('brazo')) {
    role = 'arm';
    confidence = 'exact';
  } else if (allTokens.includes('legs') || allTokens.includes('leg') || allTokens.includes('piernas')) {
    role = 'legs';
    confidence = 'exact';
  } else if (allTokens.includes('reactions') || ['blush', 'forehead-shadow', 'sweat-drop', 'anger-vein'].includes(leaf)) {
    role = 'reaction';
    confidence = 'exact';
  } else if (allTokens.includes('secondary') || allTokens.includes('cloak') || leafTokens.includes('cape')) {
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
 * (Shared/ + Head-Front/ + Head-3Q/ + Head-Side/ + Head-Back-3Q/ + Head-Back-0/)
 * as well as Aren legacy paths when remapping manually.
 */
export const SLOT_NOMENCLATURE_ALIASES: Record<string, string[]> = {
  // 3/4 View (Aren internal prefix)
  'Aren/Head-Base': ['view-3q/head-base', 'view-3q/head-base/color', 'view-3q/head-base/base', 'head-3q/head-base', 'head-3q/head-base/color', 'head-3q/head-base/base', 'head-3q/head-base-3q', '3q-head/head-base', '3-4-head/front-head/head-base', 'head-base-3q', 'cabeza-3q/base'],
  'Aren/Back-Hair': ['view-3q/hair-under', 'view-3q/hair-under/color', 'view-3q/hair-under/base', 'head-3q/hair-under', 'head-3q/hair-far', 'head-3q/back-hair', 'head-3q/back-head', '3-4-head/back-head', 'hair-under-3q', 'hair-far-3q', 'pelo-trasero-3q'],
  'Aren/Front-Hair': ['view-3q/hair-over', 'view-3q/hair-over/color', 'view-3q/hair-over/base', 'head-3q/hair-over', 'head-3q/hair-near', 'head-3q/front-hair', '3-4-head/front-head/front-hair', 'hair-over-3q', 'hair-near-3q', 'pelo-frontal-3q'],
  'Aren/Middle-Lock': ['view-3q/middle-lock', 'view-3q/middle-lock/color', 'view-3q/middle-lock/base', 'head-3q/middle-lock', 'head-3q/hair-lock', '3-4-head/front-head/middle-lock', 'middle-lock-3q', 'mechon-3q'],
  'Aren/Left-Ear': ['view-3q/ear-left', 'view-3q/ear-left/color', 'view-3q/ear-left/base', 'head-3q/ear-left', 'head-3q/left-ear', 'head-3q/ear-near', '3-4-head/front-head/left-ear', 'ear-left-3q', 'oreja-izq-3q'],
  'Aren/Right-Ear': ['view-3q/ear-right', 'view-3q/ear-right/color', 'view-3q/ear-right/base', 'head-3q/ear-right', 'head-3q/right-ear', 'head-3q/ear-far', '0-head/head-front/right-ear', 'ear-right-3q', 'oreja-der-3q'],
  'Aren/Face/Nose': ['view-3q/nose', 'head-3q/nose', 'head-3q/nose-3q', '3-4-head/nose', 'nose-3q', 'nariz-3q', 'shared/nose', 'nose'],
  'Aren/Mole': ['view-3q/mole', 'head-3q/mole', '3-4-head/mole', 'shared/mole', 'lunar'],
  'Aren/Face/Resting-Mouth/Face-Hair': ['view-3q/face-hair', 'head-3q/face-hair', '3-4-head/face-hair', 'shared/face-hair'],
  'Aren/Neck/Base/Color': ['view-3q/neck/color', 'view-3q/neck/base', 'head-3q/neck/color', 'head-3q/neck/base', 'shared/neck/color', 'shared/neck/base', '3-4-head/neck/base/color', 'neck/color', 'neck/base', 'cuello/color'],
  'Aren/Neck/Base/Shadow': ['view-3q/neck/shadow', 'head-3q/neck/shadow', 'shared/neck/shadow', '3-4-head/neck/base/shadow', 'neck/shadow', 'cuello/sombra'],
  'Aren/Neck/Base/Line': ['view-3q/neck/line', 'head-3q/neck/line', 'shared/neck/line', '3-4-head/neck/line', 'neck/line', 'cuello/linea'],
  'Aren/Neck/Shirt-Back': ['view-3q/neck/shirt-under', 'view-3q/shirt-under', 'head-3q/shirt-under', 'head-3q/neck/shirt-under', 'shared/neck/shirt-under', 'shared/shirt-under', '3-4-head/neck/back-shirt', 'shirt-under', 'cuello/camisa-atras'],
  'Aren/Neck/Shirt-Front': ['view-3q/neck/shirt-over', 'view-3q/shirt-over', 'head-3q/shirt-over', 'head-3q/neck/shirt-over', 'shared/neck/shirt-over', 'shared/shirt-over', '3-4-head/neck/front-shirt', 'shirt-over', 'cuello/camisa-frente'],
  'Aren/Body/Torso/Base': ['view-3q/torso/base', 'view-3q/torso/color', 'view-3q/torso', 'head-3q/torso/base', 'head-3q/torso/color', 'head-3q/torso'],
  'Aren/Body/Torso/Shadow': ['view-3q/torso/shadow', 'head-3q/torso/shadow'],
  'Aren/Body/Torso/Line': ['view-3q/torso/line', 'head-3q/torso/line'],
  'Aren/Body/Legs-S': ['view-3q/legs', 'view-3q/legs/color', 'view-3q/legs/base', 'view-3q/legs-3q', 'head-3q/legs'],

  // Front (0) View
  'Frt/Head-Base': ['view-front/head-base', 'view-front/head-base/color', 'view-front/head-base/base', 'head-front/head-base', 'head-front/head-base/color', 'head-front/head-base/base', 'front-head/head-base', '0-head/head-front/head-base', 'head-base-front', 'cabeza-frontal/base'],
  'Frt/Back-Hair': ['view-front/hair-under', 'view-front/hair-under/color', 'view-front/hair-under/base', 'head-front/hair-under', 'head-front/hair-far', 'head-front/back-hair', 'head-front/back-head', '0-head/back-head', 'hair-under-front', 'hair-far-front'],
  'Frt/Front-Hair': ['view-front/hair-over', 'view-front/hair-over/color', 'view-front/hair-over/base', 'head-front/hair-over', 'head-front/hair-near', 'head-front/front-hair', '0-head/head-front/front-hair', 'hair-over-front', 'hair-near-front'],
  'Frt/Middle-Lock': ['view-front/middle-lock', 'view-front/middle-lock/color', 'view-front/middle-lock/base', 'head-front/middle-lock', '0-head/head-front/middle-lock', 'middle-lock-front'],
  'Frt/Left-Ear': ['view-front/ear-left', 'view-front/ear-left/color', 'view-front/ear-left/base', 'head-front/ear-left', 'head-front/left-ear', '0-head/head-front/left-ear', 'ear-left-front', 'oreja-izq-frontal'],
  'Frt/Right-Ear': ['view-front/ear-right', 'view-front/ear-right/color', 'view-front/ear-right/base', 'head-front/ear-right', 'head-front/right-ear', '0-head/head-front/right-ear', 'ear-right-front', 'oreja-der-frontal'],
  'Frt/Face/Nose': ['view-front/nose', 'head-front/nose', 'head-front/nose-front', '0-head/nose', 'nose-front', 'nariz-frontal', 'shared/nose', 'nose'],
  'Frt/Mole': ['view-front/mole', 'head-front/mole', '0-head/mole', 'shared/mole'],
  'Frt/Face/Resting-Mouth/Face-Hair': ['view-front/face-hair', 'head-front/face-hair', '0-head/face-hair', 'shared/face-hair'],
  'Frt/Neck/Base/Color': ['view-front/neck/color', 'view-front/neck/base', 'head-front/neck/color', 'head-front/neck/base', 'shared/neck/color', 'shared/neck/base', '0-head/neck/base/color', 'neck/color', 'neck/base'],
  'Frt/Neck/Base/Shadow': ['view-front/neck/shadow', 'head-front/neck/shadow', 'shared/neck/shadow', '0-head/neck/base/shadow', 'neck/shadow'],
  'Frt/Neck/Base/Line': ['view-front/neck/line', 'head-front/neck/line', 'shared/neck/line', '0-head/neck/line', 'neck/line'],
  'Frt/Neck/Shirt-Back': ['view-front/neck/shirt-under', 'view-front/shirt-under', 'head-front/shirt-under', 'head-front/neck/shirt-under', 'shared/neck/shirt-under', 'shared/shirt-under', '0-head/neck/back-shirt', 'shirt-under'],
  'Frt/Neck/Shirt-Front': ['view-front/neck/shirt-over', 'view-front/shirt-over', 'head-front/shirt-over', 'head-front/neck/shirt-over', 'shared/neck/shirt-over', 'shared/shirt-over', '0-head/neck/front-shirt', 'shirt-over'],
  'Frt/Body/Torso/Base': ['view-front/torso/base', 'view-front/torso/color', 'view-front/torso', 'head-front/torso/base', 'head-front/torso/color', 'head-front/torso'],
  'Frt/Body/Torso/Shadow': ['view-front/torso/shadow', 'head-front/torso/shadow'],
  'Frt/Body/Torso/Line': ['view-front/torso/line', 'head-front/torso/line'],
  'Frt/Body/Legs-F': ['view-front/legs', 'view-front/legs/color', 'view-front/legs/base', 'view-front/legs-front', 'head-front/legs'],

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
  'Prof/Body/Legs-Side': ['view-side/legs', 'view-side/legs/color', 'view-side/legs/base', 'view-side/legs-side', 'head-side/legs'],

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
  'Back34/Body/Legs-Back-3Q': ['view-back-3q/legs', 'view-back-3q/legs/color', 'view-back-3q/legs/base', 'head-back-3q/legs'],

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
  'Back0/Body/Legs-Back-0': ['view-back-0/legs', 'view-back-0/legs/color', 'view-back-0/legs/base', 'head-back-0/legs'],

  // Shared Body (Torso + Explicit Legs)
  'Body/Torso/Base': ['shared/torso/base', 'shared/torso/color', 'shared/torso', 'torso/base', 'torso/color', 'body/torso/base', 'torso', 'cuerpo/torso'],
  'Body/Torso/Shadow': ['shared/torso/shadow', 'torso/shadow', 'body/torso/shadow', 'torso-shadow'],
  'Body/Torso/Line': ['shared/torso/line', 'torso/line', 'body/torso/line', 'torso-line'],
  'Body/Legs-F': ['shared/legs-front/color', 'shared/legs-front/base', 'shared/legs-front', 'legs-front', 'legs-front-view', 'body/legs-front', 'piernas-frontal', 'legs'],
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
  { chart: 'Neutral', tokens: ['neutral-chart', 'neutral', 'neutro', 'base-chart', 'default'] },
  { chart: 'Smirk', tokens: ['smirk-chart', 'smirk', 'sonrisa', 'smile', 'happy'] },
  { chart: 'Angry', tokens: ['angry-chart', 'angry-tense-chart', 'angry', 'enojo', 'furia'] },
  { chart: 'Disgust', tokens: ['disgust-chart', 'disgust-sad-chart', 'disgust', 'sad', 'asco', 'tristeza'] },
  { chart: 'Clenched', tokens: ['clenched-chart', 'clenched', 'tense', 'dientes-apretados'] },
];

export function matchMouthChartName(folderName: string): MouthChartId | null {
  const norm = normalizeToken(folderName);
  for (const entry of MOUTH_CHART_ALIASES) {
    if (entry.tokens.some((t) => norm === t || norm.includes(t))) {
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
  return (
    n === 'closed' ||
    n === 'softly-closed' ||
    n === 'tight-closed' ||
    n.includes('closed') ||
    n.includes('cerrad') ||
    n === 'blink'
  );
}

/**
 * Resolves a child layer inside an Eye state folder under both Aren names
 * (Base, Eyelids, Pupils, Thin-Pupils, Thin-Pupils-2) and standardized names
 * (Sclera, Lids, Pupil).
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
    n === 'thin-pupils' ||
    n === 'thin-pupils-2'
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
  for (const layer of entries) {
    const rel = layer.path.slice(prefix.length);
    const top = rel.split('/')[0];
    // Skip tears or brow layers if user pointed to a shared eye/brow folder
    const nt = normalizeToken(top);
    if (nt === 'tear' || nt === 'tears' || nt === 'small-tear' || nt === 'small-tears' || nt === 'eyebrow' || nt === 'eyebrows' || nt === 'brow' || nt === 'brows') {
      continue;
    }
    byState.set(top, [...(byState.get(top) || []), layer]);
  }

  const variants: DiscoveredEyeVariant[] = [];
  for (const [stateName, layers] of byState.entries()) {
    if (layers.length === 1 && layers[0].path === `${prefix}${stateName}`) {
      variants.push({
        stateName,
        isClosed: isClosedEyeStateName(stateName),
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
        isClosed: isClosedEyeStateName(stateName),
        previewPath: flat.path,
        flatPath: flat.path,
        pupilPaths: [],
      });
      continue;
    }

    const previewPath = eyelidsPath || basePath || pupilPaths[0]?.rawPath || layers[0].path;
    variants.push({
      stateName,
      isClosed: isClosedEyeStateName(stateName) || (!basePath && !pupilPaths.length && Boolean(eyelidsPath)),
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

export function scanSimpleFolder(
  rawLayers: Record<string, RawLayerMeta>,
  folderPath: string
): DiscoveredSimpleVariant[] {
  const prefix = `${folderPath}/`;
  const entries = Object.values(rawLayers)
    .filter((l) => l.path.startsWith(prefix))
    .sort((a, b) => a.zIndex - b.zIndex);

  // Group direct/nested triplet folders like "Resting-Down-0°/[Color, Shadow, Line]" into 1 variant
  const byTop = new Map<string, RawLayerMeta[]>();
  for (const l of entries) {
    const rel = l.path.slice(prefix.length);
    const top = rel.split('/')[0];
    byTop.set(top, [...(byTop.get(top) || []), l]);
  }

  const results: DiscoveredSimpleVariant[] = [];
  for (const [topKey, list] of byTop.entries()) {
    const hasNested = list.some((l) => l.path.slice(prefix.length).includes('/'));
    if (hasNested) {
      const tripletRoles = list.map((l) => ({ l, role: isTripletLeafName(l.name) }));
      const baseEntry = tripletRoles.find((r) => r.role === 'base')?.l;
      const allTripletLeaves = tripletRoles.every((r) => r.role !== null);
      if (baseEntry && allTripletLeaves) {
        results.push({
          key: topKey,
          label: topKey,
          rawPath: baseEntry.path,
        });
        continue;
      }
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

function detectVariantFoldersInScope(
  folders: string[],
  scopePrefixNorm?: string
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

  return {
    mouthFolder: findFolder(
      ['shared/mouth', 'mouth', 'bocas', 'boca'],
      [(n) => n.endsWith('/mouth') || n.endsWith('/bocas') || n.includes('mouth-charts')]
    ),
    eyesLeftFolder: findFolder(
      ['shared/eye-left', 'eye-left', 'eyes-left', 'left-side/eye', 'ojos-izq', 'ojo-izq'],
      [
        (n) =>
          n.endsWith('/eye-left') ||
          n.endsWith('/eyes-left') ||
          (n.includes('left') && n.endsWith('/eye')),
      ]
    ),
    eyesRightFolder: findFolder(
      [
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
          n.endsWith('/eye-right') ||
          n.endsWith('/eyes-right') ||
          n.endsWith('far-eye/eyes') ||
          (n.includes('right') && n.endsWith('/eye')),
      ]
    ),
    browsLeftFolder: findFolder(
      [
        'shared/brow-left',
        'brow-left',
        'brows-left',
        'left-side/eyebrow',
        'cejas-izq',
        'ceja-izq',
      ],
      [
        (n) =>
          n.endsWith('/brow-left') ||
          n.endsWith('/brows-left') ||
          (n.includes('left') && (n.endsWith('/brow') || n.endsWith('/eyebrow'))),
      ]
    ),
    browsRightFolder: findFolder(
      [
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
        'left-arm-under',
        'left-arm-behind',
        'brazo-izq-detras',
      ],
      [
        (n) =>
          n.includes('arm-left-under') ||
          n.includes('left-arm-under') ||
          n.includes('left-arm-behind'),
      ]
    ),
    armsLeftFrontFolder: findFolder(
      [
        'shared/arm-left-over',
        'arm-left-over',
        'left-arm-over',
        'left-arm-front',
        'brazo-izq-frente',
      ],
      [
        (n) =>
          n.includes('arm-left-over') ||
          n.includes('left-arm-over') ||
          n.includes('left-arm-front'),
      ]
    ),
    armsRightBehindFolder: findFolder(
      [
        'shared/arm-right-under',
        'arm-right-under',
        'right-arm-under',
        'right-arm-behind',
        'brazo-der-detras',
      ],
      [
        (n) =>
          n.includes('arm-right-under') ||
          n.includes('right-arm-under') ||
          n.includes('right-arm-behind'),
      ]
    ),
    armsRightFrontFolder: findFolder(
      [
        'shared/arm-right-over',
        'arm-right-over',
        'right-arm-over',
        'right-arm-front',
        'brazo-der-frente',
      ],
      [
        (n) =>
          n.includes('arm-right-over') ||
          n.includes('right-arm-over') ||
          n.includes('right-arm-front'),
      ]
    ),
    handsLeftFolder: findFolder(
      [
        'shared/hands-left',
        'hands-left',
        'shared/arm-left-split/hands',
        'left-arm-split/hands',
        'manos-izq',
      ],
      [(n) => n.includes('left') && (n.endsWith('/hands') || n.endsWith('/manos'))]
    ),
    handsRightFolder: findFolder(
      [
        'shared/hands-right',
        'hands-right',
        'shared/arm-right-split/hands',
        'right-arm-split/hands',
        'manos-der',
      ],
      [(n) => n.includes('right') && (n.endsWith('/hands') || n.endsWith('/manos'))]
    ),
  };
}

export function autoDetectVariantFolders(
  rawLayers: Record<string, RawLayerMeta>
): VariantGroupAssignments {
  return detectVariantFoldersInScope(getPsdFolders(rawLayers));
}

export function autoDetectVariantFoldersByView(
  rawLayers: Record<string, RawLayerMeta>
): {
  shared: VariantGroupAssignments;
  byView: Partial<Record<HeadAngle, VariantGroupAssignments>>;
} {
  const folders = getPsdFolders(rawLayers);
  const shared = detectVariantFoldersInScope(folders);
  const byView: Partial<Record<HeadAngle, VariantGroupAssignments>> = {};

  const viewPrefixes: Array<[HeadAngle, string[]]> = [
    ['fr', ['view-front', 'head-front']],
    ['q3', ['view-3q', 'head-3q']],
    ['profile', ['view-side', 'head-side']],
    ['back34', ['view-back-3q', 'head-back-3q']],
    ['back0', ['view-back-0', 'head-back-0']],
  ];

  for (const [ang, pfxList] of viewPrefixes) {
    for (const pfx of pfxList) {
      const detected = detectVariantFoldersInScope(folders, pfx);
      const hasAny = Object.values(detected).some(Boolean);
      if (hasAny) {
        byView[ang] = { ...(byView[ang] || {}), ...detected };
      }
    }
  }

  return { shared, byView };
}
