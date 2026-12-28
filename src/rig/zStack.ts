import type {
  CharacterView,
  CustomRigSlotDef,
  HeadAngle,
  RigAssetBundle,
  RigPoseProfile,
  RigSlotId,
} from '../types/rig';

export type ArmPassSuffix = 'Behind' | 'Front';

export interface ZStackEntryInfo {
  /** Unique entry id inside the global draw-order stack */
  id: string;
  /** Corresponding selectable RigSlotId in Studio (for inspector & gizmo) */
  slotId: RigSlotId;
  /** Human-readable single-line label */
  label: string;
  /** Category label shown as quiet metadata (no pill box) */
  category: 'Cuerpo' | 'Cabeza' | 'Rostro' | 'Cabello' | 'Brazo' | 'Secundario' | 'Reacción' | 'Custom';
  /** Present only for split arm passes */
  armSide?: 'Left' | 'Right';
  armPass?: ArmPassSuffix;
  /** True if this entry carries a clipped shadow mask (torsoShadow / neckShadow) */
  hasClippedShadow?: boolean;
  /** True for custom rig slots */
  isCustom?: boolean;
  /** True when the entry is hidden in the current view's anatomy (e.g. face in back views) */
  isBackViewHidden?: boolean;
  /** Default anatomical rank (lower draws earlier / further behind) */
  baseRank: number;
}

export function makeArmPassEntryId(side: 'Left' | 'Right', pass: ArmPassSuffix): string {
  return `arm${side}:${pass}`;
}

export function makeCustomEntryId(customId: string): string {
  return `custom:${customId}`;
}

export function parseArmPassEntryId(
  entryId: string
): { side: 'Left' | 'Right'; pass: ArmPassSuffix } | null {
  if (entryId === 'armLeft:Behind') return { side: 'Left', pass: 'Behind' };
  if (entryId === 'armLeft:Front') return { side: 'Left', pass: 'Front' };
  if (entryId === 'armRight:Behind') return { side: 'Right', pass: 'Behind' };
  if (entryId === 'armRight:Front') return { side: 'Right', pass: 'Front' };
  return null;
}

export function isSlotHiddenInPreview(
  hiddenSet: ReadonlySet<string> | undefined,
  slotOrEntryId: string,
  armSide?: 'Left' | 'Right',
  armPass?: ArmPassSuffix
): boolean {
  if (!hiddenSet || hiddenSet.size === 0) return false;
  if (hiddenSet.has(slotOrEntryId)) return true;
  if (armSide && armPass) {
    const passId = makeArmPassEntryId(armSide, armPass);
    const parentSlot = armSide === 'Left' ? 'armLeft' : 'armRight';
    if (hiddenSet.has(passId) || hiddenSet.has(parentSlot)) return true;
  }
  if (slotOrEntryId.startsWith('custom:')) {
    if (hiddenSet.has(slotOrEntryId.slice(7))) return true;
  }
  return false;
}

export function headAngleToInternalPrefix(
  ang: HeadAngle
): 'Frt' | 'Aren' | 'Prof' | 'Back34' | 'Back0' {
  if (ang === 'fr') return 'Frt';
  if (ang === 'profile') return 'Prof';
  if (ang === 'back34') return 'Back34';
  if (ang === 'back0') return 'Back0';
  return 'Aren';
}

function getCustomSlotBaseRank(cs: CustomRigSlotDef): number {
  if (cs.zPosition === 'backMost') return 50;
  if (cs.zPosition === 'behindParent') {
    return cs.axisGroup === 'head' ? 560 : 180;
  }
  if (cs.zPosition === 'aboveParent') {
    return cs.axisGroup === 'head' ? 920 : 475;
  }
  return 980; // frontMost
}

function getPsdScopeBucket(sourcePath: string, ang: CharacterView): string | null {
  const norm = sourcePath.toLowerCase().replace(/\\/g, '/');
  if (norm.startsWith('shared/') || norm.includes('/shared/')) return 'shared';
  const viewTokens: Record<CharacterView, string[]> = {
    fr: ['view-front', 'head-front', 'front-view', 'frt/'],
    q3: ['view-3q', 'head-3q', '3q-head', '3-4-head', 'aren/'],
    profile: ['view-side', 'head-side', 'profile', 'prof/'],
    back34: ['view-back-3q', 'head-back-3q', 'back-3q', 'back34/'],
    back0: ['view-back-0', 'head-back-0', 'back-0', 'back0/'],
  };
  if (viewTokens[ang].some((t) => norm.includes(t))) return `view:${ang}`;
  return null;
}

function resolveCustomSlotPsdRank(
  cs: CustomRigSlotDef,
  bundle: RigAssetBundle,
  ang: CharacterView,
  anchorEntries: Array<{ id: string; baseRank: number; zIndex: number; scope: string }>
): number {
  const fallback = getCustomSlotBaseRank(cs);
  const customNodes = cs.sourcePaths
    .map((_, idx) => bundle.nodes[`Custom/${cs.id}/${idx}`])
    .filter((n): n is NonNullable<typeof n> => Boolean(n));
  if (customNodes.length === 0) return fallback;

  // Use average PSD zIndex of the custom slot's leaves and its primary scope
  const primaryScope = getPsdScopeBucket(customNodes[0].sourcePath, ang);
  if (!primaryScope) return fallback;

  const comparableAnchors = anchorEntries.filter((a) => a.scope === primaryScope);
  if (comparableAnchors.length === 0) return fallback;

  const customZ =
    customNodes.reduce((sum, n) => sum + (n.zIndex ?? 0), 0) / customNodes.length;

  let nearest = comparableAnchors[0];
  let bestDist = Math.abs(nearest.zIndex - customZ);
  for (let i = 1; i < comparableAnchors.length; i++) {
    const cand = comparableAnchors[i];
    const dist = Math.abs(cand.zIndex - customZ);
    if (dist < bestDist) {
      nearest = cand;
      bestDist = dist;
    }
  }

  // Place strictly immediately behind or above the nearest comparable rig neighbor
  // without displacing any core rig slot's baseRank.
  if (Math.abs(customZ - nearest.zIndex) < 1e-4) {
    return cs.zPosition === 'behindParent' || cs.zPosition === 'backMost'
      ? nearest.baseRank - 5
      : nearest.baseRank + 5;
  }
  const offset = customZ > nearest.zIndex ? 5 : -5;
  return nearest.baseRank + offset;
}

function getBaseGlobalRanks(ang: CharacterView): Record<string, number> {
  const isQ3 = ang === 'q3';
  const isBack = ang === 'back34' || ang === 'back0';

  if (isBack) {
    return {
      cloak: 100,
      'armLeft:Behind': 200,
      'armRight:Behind': 220,
      legs: 260,
      torso: 320,
      'armRight:Front': 380,
      'armLeft:Front': 400,
      shirtBack: 460,
      neck: 480,
      neckBody: 500,
      farEar: 560,
      headBase: 600,
      backHair: 660,
      frontHair: 700,
      middleLock: 720,
      sideHairRight: 730,
      sideHairLeft: 740,
      nearEar: 760,
      faceHair: 800,
      mole: 810,
      faceGroup: 820,
      blush: 830,
      farEye: 840,
      nearEye: 850,
      farBrow: 860,
      nearBrow: 870,
      nose: 880,
      foreheadShadow: 890,
      sweatDrop: 900,
      angerVein: 910,
    };
  }

  return {
    cloak: 100,
    backHair: 150,
    'armLeft:Behind': 200,
    'armRight:Behind': 220,
    legs: 260,
    torso: 320,
    'armRight:Front': 380,
    'armLeft:Front': 400,
    shirtBack: 460,
    neck: 490,
    neckBody: 520,
    farEar: isQ3 ? 580 : 620,
    headBase: 600,
    nearEar: isQ3 ? 740 : 635,
    frontHair: 660,
    sideHairRight: 675,
    sideHairLeft: 685,
    middleLock: 700,
    faceHair: 780,
    mole: 790,
    faceGroup: 800,
    blush: 815,
    farEye: 830,
    nearEye: 845,
    farBrow: 860,
    nearBrow: 875,
    nose: 890,
    foreheadShadow: 905,
    sweatDrop: 915,
    angerVein: 925,
  };
}

function getLegacyOverrideForEntry(
  entryId: string,
  overrides: Partial<Record<string, number>>
): number {
  const armPass = parseArmPassEntryId(entryId);
  if (armPass) {
    const passVal = overrides[entryId];
    if (passVal !== undefined) return passVal * 120;
    const armSlot = armPass.side === 'Left' ? 'armLeft' : 'armRight';
    return (overrides[armSlot] ?? 0) * 120;
  }
  if (entryId.startsWith('custom:')) {
    const cid = entryId.slice(7);
    return (overrides[cid] ?? 0) * 120;
  }
  const v = overrides[entryId] ?? 0;
  return v * 90;
}

/**
 * Returns metadata for every drawable layer available in `bundle` for the given `ang` view.
 * Clipped shadow masks (torsoShadow, neckShadow) are intentionally excluded as standalone
 * reorderable entries because they are masked inside their parent silhouette.
 */
export function buildAvailableZStackEntries(
  bundle: RigAssetBundle,
  ang: CharacterView
): ZStackEntryInfo[] {
  const pfx = headAngleToInternalPrefix(ang);
  const isQ3 = ang === 'q3';
  const isBack = ang === 'back34' || ang === 'back0';
  const isProfile = ang === 'profile';
  const ranks = getBaseGlobalRanks(ang);
  const headCap = new Set(bundle.capabilities.availableHeadSlots);
  const bodyCap = new Set(bundle.capabilities.availableBodySlots);
  const rxCap = new Set(bundle.capabilities.reactions);
  const hasAnyNode = (paths: string[]) => paths.some((p) => Boolean(bundle.nodes[p]));
  const legacyAren = bundle.rigDefinition?.rigMode === 'aren_legacy';

  const entries: ZStackEntryInfo[] = [];

  const pushEntry = (e: Omit<ZStackEntryInfo, 'baseRank'>) => {
    entries.push({
      ...e,
      baseRank: ranks[e.id] ?? 500,
    });
  };

  if (bodyCap.has('cloak') || bundle.nodes['Secondary/Cloak']) {
    pushEntry({ id: 'cloak', slotId: 'cloak', label: 'Capa / Chaqueta', category: 'Secundario' });
  }
  if (headCap.has('backHair') || bundle.nodes[`${pfx}/Back-Hair`]) {
    pushEntry({ id: 'backHair', slotId: 'backHair', label: 'Cabello Trasero', category: 'Cabello' });
  }
  if (bodyCap.has('armLeft') || bundle.capabilities.armPosesLeft.length > 0) {
    pushEntry({
      id: makeArmPassEntryId('Left', 'Behind'),
      slotId: 'armLeft',
      label: 'Brazo Izq · Detrás',
      category: 'Brazo',
      armSide: 'Left',
      armPass: 'Behind',
    });
    pushEntry({
      id: makeArmPassEntryId('Left', 'Front'),
      slotId: 'armLeft',
      label: 'Brazo Izq · Delante',
      category: 'Brazo',
      armSide: 'Left',
      armPass: 'Front',
    });
  }
  if (bodyCap.has('armRight') || bundle.capabilities.armPosesRight.length > 0) {
    pushEntry({
      id: makeArmPassEntryId('Right', 'Behind'),
      slotId: 'armRight',
      label: 'Brazo Der · Detrás',
      category: 'Brazo',
      armSide: 'Right',
      armPass: 'Behind',
    });
    pushEntry({
      id: makeArmPassEntryId('Right', 'Front'),
      slotId: 'armRight',
      label: 'Brazo Der · Delante',
      category: 'Brazo',
      armSide: 'Right',
      armPass: 'Front',
    });
  }
  if (
    bodyCap.has('legs') ||
    hasAnyNode([
      `${pfx}/Body/Legs-Front`,
      `${pfx}/Body/Legs-3Q`,
      `${pfx}/Body/Legs-Side`,
      `${pfx}/Body/Legs-F`,
      `${pfx}/Body/Legs-S`,
      'Body/Legs-F',
      'Body/Legs-S',
    ])
  ) {
    pushEntry({ id: 'legs', slotId: 'legs', label: 'Piernas', category: 'Cuerpo' });
  }
  if (
    bodyCap.has('torso') ||
    hasAnyNode([`${pfx}/Body/Torso/Base`, 'Body/Torso/Base'])
  ) {
    const hasTorsoShadow = hasAnyNode([`${pfx}/Body/Torso/Shadow`, 'Body/Torso/Shadow']);
    pushEntry({
      id: 'torso',
      slotId: 'torso',
      label: 'Torso',
      category: 'Cuerpo',
      hasClippedShadow: hasTorsoShadow,
    });
  }
  if (
    bodyCap.has('shirtBack') ||
    hasAnyNode([
      `${pfx}/Neck/Shirt-Back`,
      'Shared/Neck/Shirt-Back',
      ...(legacyAren ? ['Aren/Neck/Shirt-Back'] : []),
    ])
  ) {
    pushEntry({
      id: 'shirtBack',
      slotId: 'shirtBack',
      label: 'Cuello Camisa · Trasero',
      category: 'Cuerpo',
    });
  }
  if (
    headCap.has('neck') ||
    hasAnyNode([
      `${pfx}/Neck/Base/Color`,
      'Shared/Neck/Base/Color',
      ...(legacyAren ? ['Aren/Neck/Base/Color'] : []),
    ])
  ) {
    const hasNeckShadow = hasAnyNode([
      `${pfx}/Neck/Base/Shadow`,
      'Shared/Neck/Base/Shadow',
      ...(legacyAren ? ['Aren/Neck/Base/Shadow'] : []),
    ]);
    pushEntry({
      id: 'neck',
      slotId: 'neck',
      label: 'Cuello Base',
      category: 'Cuerpo',
      hasClippedShadow: hasNeckShadow,
    });
  }
  if (
    bodyCap.has('neckBody') ||
    hasAnyNode([
      `${pfx}/Neck/Shirt-Front`,
      'Shared/Neck/Shirt-Front',
      ...(legacyAren ? ['Aren/Neck/Shirt-Front'] : []),
    ])
  ) {
    pushEntry({
      id: 'neckBody',
      slotId: 'neckBody',
      label: 'Cuello Camisa · Frente',
      category: 'Cuerpo',
    });
  }

  if ((headCap.has('farEar') || bundle.nodes[`${pfx}/Right-Ear`]) && !isProfile) {
    pushEntry({
      id: 'farEar',
      slotId: 'farEar',
      label: isQ3 || ang === 'back34' ? 'Oreja Lejana' : 'Oreja Derecha',
      category: 'Cabeza',
    });
  }
  if (headCap.has('headBase') || bundle.nodes[`${pfx}/Head-Base`]) {
    pushEntry({ id: 'headBase', slotId: 'headBase', label: 'Cráneo Base', category: 'Cabeza' });
  }
  if (headCap.has('nearEar') || bundle.nodes[`${pfx}/Left-Ear`]) {
    pushEntry({
      id: 'nearEar',
      slotId: 'nearEar',
      label: isQ3 || ang === 'back34' ? 'Oreja Cercana' : isProfile ? 'Oreja' : 'Oreja Izquierda',
      category: 'Cabeza',
    });
  }
  if (headCap.has('frontHair') || bundle.nodes[`${pfx}/Front-Hair`]) {
    pushEntry({ id: 'frontHair', slotId: 'frontHair', label: 'Cabello Frontal', category: 'Cabello' });
  }
  if (headCap.has('sideHairRight') || bundle.nodes['Secondary/Side-Hair-Right']) {
    pushEntry({
      id: 'sideHairRight',
      slotId: 'sideHairRight',
      label: 'Mechón Lateral Der',
      category: 'Cabello',
    });
  }
  if (headCap.has('sideHairLeft') || bundle.nodes['Secondary/Side-Hair-Left']) {
    pushEntry({
      id: 'sideHairLeft',
      slotId: 'sideHairLeft',
      label: 'Mechón Lateral Izq',
      category: 'Cabello',
    });
  }
  if (headCap.has('middleLock') || bundle.nodes[`${pfx}/Middle-Lock`]) {
    pushEntry({ id: 'middleLock', slotId: 'middleLock', label: 'Mechón Medio', category: 'Cabello' });
  }

  if (!isBack) {
    if (bundle.nodes[`${pfx}/Face/Resting-Mouth/Face-Hair`]) {
      pushEntry({ id: 'faceHair', slotId: 'faceHair', label: 'Vello Facial', category: 'Rostro' });
    }
    if (bundle.nodes[`${pfx}/Mole`]) {
      pushEntry({ id: 'mole', slotId: 'mole', label: 'Lunar', category: 'Rostro' });
    }
    pushEntry({ id: 'faceGroup', slotId: 'faceGroup', label: 'Boca / Mentón', category: 'Rostro' });
    if (rxCap.has('blush') || bundle.nodes['Reactions/Blush']) {
      pushEntry({ id: 'blush', slotId: 'blush', label: 'Rubor', category: 'Reacción' });
    }
    if (!isProfile && headCap.has('farEye')) {
      pushEntry({
        id: 'farEye',
        slotId: 'farEye',
        label: isQ3 ? 'Ojo Lejano' : 'Ojo Derecho',
        category: 'Rostro',
      });
    }
    if (headCap.has('nearEye')) {
      pushEntry({
        id: 'nearEye',
        slotId: 'nearEye',
        label: isQ3 ? 'Ojo Cercano' : isProfile ? 'Ojo' : 'Ojo Izquierdo',
        category: 'Rostro',
      });
    }
    if (!isProfile && headCap.has('farBrow')) {
      pushEntry({
        id: 'farBrow',
        slotId: 'farBrow',
        label: isQ3 ? 'Ceja Lejana' : 'Ceja Derecha',
        category: 'Rostro',
      });
    }
    if (headCap.has('nearBrow')) {
      pushEntry({
        id: 'nearBrow',
        slotId: 'nearBrow',
        label: isQ3 ? 'Ceja Cercana' : isProfile ? 'Ceja' : 'Ceja Izquierda',
        category: 'Rostro',
      });
    }
    if (headCap.has('nose') || bundle.nodes[`${pfx}/Face/Nose`]) {
      pushEntry({ id: 'nose', slotId: 'nose', label: 'Nariz', category: 'Rostro' });
    }
    if (rxCap.has('foreheadShadow') || bundle.nodes['Reactions/Forehead-Shadow']) {
      pushEntry({
        id: 'foreheadShadow',
        slotId: 'foreheadShadow',
        label: 'Sombra Frente',
        category: 'Reacción',
      });
    }
    if (rxCap.has('sweatDrop') || bundle.nodes['Reactions/Sweat-Drop']) {
      pushEntry({ id: 'sweatDrop', slotId: 'sweatDrop', label: 'Gota de Sudor', category: 'Reacción' });
    }
    if (rxCap.has('angerVein') || bundle.nodes['Reactions/Anger-Vein']) {
      pushEntry({ id: 'angerVein', slotId: 'angerVein', label: 'Vena Enojo', category: 'Reacción' });
    }
  }

  // Build comparable PSD zIndex anchor list from core rig slots present in this view
  const anchorNodeLookup: Record<string, string[]> = {
    backHair: [`${pfx}/Back-Hair`],
    farEar: [`${pfx}/Right-Ear`],
    headBase: [`${pfx}/Head-Base`],
    nearEar: [`${pfx}/Left-Ear`],
    frontHair: [`${pfx}/Front-Hair`],
    middleLock: [`${pfx}/Middle-Lock`],
    neck: [`${pfx}/Neck/Base/Color`, `${pfx}/Neck/Base/Line`, 'Shared/Neck/Base/Color'],
    neckBody: [`${pfx}/Neck/Shirt-Front`, 'Shared/Neck/Shirt-Front'],
    shirtBack: [`${pfx}/Neck/Shirt-Back`, 'Shared/Neck/Shirt-Back'],
    torso: [`${pfx}/Body/Torso/Base`, 'Body/Torso/Base'],
    legs: [
      `${pfx}/Body/Legs-F`,
      `${pfx}/Body/Legs-S`,
      `${pfx}/Body/Legs-Side`,
      `${pfx}/Body/Legs-Back-3Q`,
      `${pfx}/Body/Legs-Back-0`,
      'Body/Legs-F',
      'Body/Legs-S',
      'Body/Legs-Side',
      'Body/Legs-Back-3Q',
      'Body/Legs-Back-0',
    ],
    nose: [`${pfx}/Face/Nose`],
    mole: [`${pfx}/Mole`],
    cloak: ['Secondary/Cloak'],
  };
  const anchorEntries: Array<{ id: string; baseRank: number; zIndex: number; scope: string }> = [];
  for (const e of entries) {
    const paths = anchorNodeLookup[e.id];
    if (!paths) continue;
    const node = paths.map((p) => bundle.nodes[p]).find((n) => Boolean(n));
    if (!node) continue;
    const scope = getPsdScopeBucket(node.sourcePath, ang);
    if (!scope) continue;
    anchorEntries.push({ id: e.id, baseRank: e.baseRank, zIndex: node.zIndex ?? 0, scope });
  }

  for (const cs of bundle.capabilities.customSlots) {
    if (cs.views !== 'all' && !cs.views.includes(ang)) continue;
    entries.push({
      id: makeCustomEntryId(cs.id),
      slotId: cs.id,
      label: cs.label,
      category: 'Custom',
      isCustom: true,
      baseRank: resolveCustomSlotPsdRank(cs, bundle, ang, anchorEntries),
    });
  }

  return entries;
}

/**
 * Resolves the authoritative **bottom-to-top** (backmost -> frontmost) global draw order
 * for `ang`.
 *
 * 1) If `profile.zStackOrder?.[ang]` exists, preserves that exact user order and inserts
 *    any newly discovered layers at their natural anatomical position.
 * 2) Otherwise, derives the default anatomical order for `ang`, applying any legacy
 *    `profile.zOverrides?.[ang]` offsets for seamless backward compatibility.
 */
export function resolveGlobalZStackOrder(
  bundle: RigAssetBundle,
  profile: RigPoseProfile,
  ang: CharacterView
): ZStackEntryInfo[] {
  const available = buildAvailableZStackEntries(bundle, ang);
  const byId = new Map(available.map((e) => [e.id, e]));
  const overrides = profile.zOverrides?.[ang] || {};

  // Natural anatomical baseline (incorporating legacy zOverrides when no explicit zStackOrder exists)
  const hasExplicitStack =
    Array.isArray(profile.zStackOrder?.[ang]) && profile.zStackOrder![ang]!.length > 0;

  const naturalSorted = [...available].sort((a, b) => {
    const offA = hasExplicitStack ? 0 : getLegacyOverrideForEntry(a.id, overrides);
    const offB = hasExplicitStack ? 0 : getLegacyOverrideForEntry(b.id, overrides);
    return a.baseRank + offA - (b.baseRank + offB) || a.baseRank - b.baseRank;
  });

  if (!hasExplicitStack) {
    return naturalSorted;
  }

  const savedOrder = profile.zStackOrder![ang]!;
  const placedIds = new Set<string>();
  const result: ZStackEntryInfo[] = [];

  for (const rawId of savedOrder) {
    const entry = byId.get(rawId);
    if (entry && !placedIds.has(rawId)) {
      result.push(entry);
      placedIds.add(rawId);
    }
  }

  // Insert any newly added/missing entries relative to their nearest existing baseRank anchor
  for (const missing of naturalSorted) {
    if (placedIds.has(missing.id)) continue;
    let insertAt = result.length;
    for (let i = 0; i < result.length; i++) {
      if (result[i].baseRank > missing.baseRank) {
        insertAt = i;
        break;
      }
    }
    result.splice(insertAt, 0, missing);
    placedIds.add(missing.id);
  }

  return result;
}

/**
 * Reorders `draggedId` relative to `targetId` using **visual top-to-bottom** coordinates
 * (index 0 in the UI = frontmost = last item drawn on canvas).
 * Returns a new bottom-to-top `string[]` ready to persist in `profile.zStackOrder[ang]`.
 */
export function reorderZStackVisual(
  currentBottomToTop: string[],
  draggedId: string,
  targetId: string,
  position: 'above' | 'below'
): string[] {
  if (draggedId === targetId) return currentBottomToTop;
  const visual = [...currentBottomToTop].reverse();
  const fromIdx = visual.indexOf(draggedId);
  const targetIdx = visual.indexOf(targetId);
  if (fromIdx === -1 || targetIdx === -1) return currentBottomToTop;

  const [moved] = visual.splice(fromIdx, 1);
  const adjustedTarget = visual.indexOf(targetId);
  const insertIdx = position === 'above' ? adjustedTarget : adjustedTarget + 1;
  visual.splice(insertIdx, 0, moved);
  return visual.reverse();
}

export function getDrawableHeadSlotFallbackOrder(
  ang: CharacterView
): Array<'backHair' | 'neck' | 'farEar' | 'headBase' | 'nearEar' | 'frontHair' | 'middleLock' | 'faceBlock'> {
  const ranks = getBaseGlobalRanks(ang);
  const candidates: Array<{
    slot: 'backHair' | 'neck' | 'farEar' | 'headBase' | 'nearEar' | 'frontHair' | 'middleLock' | 'faceBlock';
    rank: number;
  }> = [
    { slot: 'backHair', rank: ranks.backHair ?? 150 },
    { slot: 'neck', rank: ranks.neck ?? 490 },
    { slot: 'farEar', rank: ranks.farEar ?? 580 },
    { slot: 'headBase', rank: ranks.headBase ?? 600 },
    { slot: 'nearEar', rank: ranks.nearEar ?? 635 },
    { slot: 'frontHair', rank: ranks.frontHair ?? 660 },
    { slot: 'middleLock', rank: ranks.middleLock ?? 700 },
    { slot: 'faceBlock', rank: ranks.faceGroup ?? 800 },
  ];
  candidates.sort((a, b) => a.rank - b.rank);
  return candidates.map((c) => c.slot);
}
