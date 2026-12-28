import { findMatchingVariantToken } from './morphologySemantics';
import { isClosedEyeStateName, normalizeToken } from './nomenclature';
import { headAngleToInternalPrefix } from './zStack';
import type {
  ArmElbowOrder,
  ArmForearmLinkRule,
  ArmPoseSegmentRule,
  BodyPoseCategory,
  BodyPosePreset,
  BodyPoseViewOverride,
  CharacterView,
  DiscoveredArmPose,
  ExpressionState,
  HeadAngle,
  RigAssetBundle,
  RigCapabilities,
  RigDefinition,
  StandardArmIntent,
} from '../types/rig';

export type ArmSemanticIntent = StandardArmIntent | 'split';

export const STANDARD_ARM_INTENTS: readonly StandardArmIntent[] = [
  'rest',
  'palm',
  'point',
  'waist',
] as const;

export const ARM_INTENT_LABELS: Record<StandardArmIntent, string> = {
  rest: 'Reposo',
  palm: 'Palma arriba',
  point: 'Señalar',
  waist: 'Mano en cintura',
};

export const ARM_INTENT_FALLBACK_CHAIN: Record<StandardArmIntent, StandardArmIntent[]> = {
  rest: ['palm', 'point', 'waist'],
  palm: ['rest', 'point', 'waist'],
  point: ['rest', 'palm', 'waist'],
  waist: ['rest', 'palm', 'point'],
};

const INTENT_LEGACY_ID: Record<'Right' | 'Left', Record<Exclude<ArmSemanticIntent, 'split'>, string>> = {
  Right: {
    rest: 'B.rest',
    palm: 'B.palm',
    point: 'B.point',
    waist: 'F.waist',
  },
  Left: {
    rest: 'F.rest',
    palm: 'F.palm',
    point: 'B.point',
    waist: 'F.waist',
  },
};

const INTENT_KEYWORDS: Record<Exclude<ArmSemanticIntent, 'split'>, RegExp> = {
  rest: /(rest|reposo|descanso|\bdown\b|0°|0deg|\b0\b|neutral|relaxed|relax|idle)/i,
  palm: /(palm|palma|\bopen\b|45°|45deg|bent-45|present|wave)/i,
  point: /(point|señal|seña|raise|75°|75deg|135°|135deg|90°|90deg)/i,
  waist: /(waist|cintura|hip|cadera|on-waist|chest|pecho|crossed|cruz)/i,
};

const EXPLICIT_POINT_KEYWORD_RX =
  /(point|señal|seña|finger|dedo|index|índice|indice|raise|arriba|75°|75deg|90°|90deg|135°|135deg|enfas|énfas|acus)/i;

function getArmList(caps: RigCapabilities | undefined, side: 'Right' | 'Left'): DiscoveredArmPose[] {
  if (!caps) return [];
  return side === 'Right' ? caps.armPosesRight : caps.armPosesLeft;
}

/**
 * Extracts only the meaningful pose name/leaf tokens, ignoring structural PSD
 * scaffolding such as `Upper-Arm`, `Fore-Arm`, `Shared/Arm-Left-Over`, etc.
 */
function buildArmPoseSemanticText(
  pose: Pick<DiscoveredArmPose, 'id' | 'label' | 'layerPaths'>
): string {
  const parts: string[] = [];
  if (pose.id.startsWith('split:') && pose.id.includes('|')) {
    const forearmPart = pose.id.split('|').slice(1).join(' ').trim();
    if (forearmPart) parts.push(forearmPart);
  } else {
    parts.push(pose.id);
  }

  const cleanLabel = pose.label
    .replace(/^\s*\d{1,3}°\s*\+\s*/i, '')
    .trim();
  if (cleanLabel) parts.push(cleanLabel);

  for (const rawPath of pose.layerPaths || []) {
    const leaf = rawPath.split('/').pop() || rawPath;
    // Skip pure upper-arm elevation leaf tokens like "0°" or "45°" when Fore-Arm path already describes the pose
    if (/upper[-_\s]?arm/i.test(rawPath) && /^\d{1,3}(?:°|deg)?$/i.test(leaf.trim())) {
      continue;
    }
    parts.push(leaf);
  }

  return parts
    .join(' ')
    .replace(/\b(upper[-_\s]?arm|fore[-_\s]?arm|arm[-_\s]?(right|left)|behind|front|over|under|shared|body|group)\b/gi, ' ');
}

/**
 * Infers the standard semantic arm intent ('rest' | 'palm' | 'point' | 'waist')
 * for a discovered arm pose, honoring explicit user assignment first.
 */
export function detectArmPoseIntent(
  pose: Pick<DiscoveredArmPose, 'id' | 'label' | 'layerPaths' | 'intent'>
): StandardArmIntent | undefined {
  if (pose.intent && STANDARD_ARM_INTENTS.includes(pose.intent)) {
    return pose.intent;
  }
  const idLower = pose.id.toLowerCase();
  if (idLower === 'b.rest' || idLower === 'f.rest') return 'rest';
  if (idLower === 'b.palm' || idLower === 'f.palm') return 'palm';
  if (idLower === 'b.point' || idLower === 'f.point') return 'point';
  if (idLower === 'f.waist' || idLower === 'b.waist') return 'waist';

  const haystack = buildArmPoseSemanticText(pose);
  if (INTENT_KEYWORDS.waist.test(haystack)) return 'waist';
  if (
    INTENT_KEYWORDS.palm.test(haystack) &&
    !/(point|señal|seña|finger|dedo|index|índice|indice)/i.test(haystack)
  ) {
    return 'palm';
  }
  if (INTENT_KEYWORDS.point.test(haystack) || /\bup\b/i.test(haystack)) return 'point';
  if (INTENT_KEYWORDS.rest.test(haystack)) return 'rest';
  return undefined;
}

/**
 * Returns the editable display label for a pose's intent, falling back to ARM_INTENT_LABELS.
 */
export function getArmPoseIntentLabel(
  pose: Pick<DiscoveredArmPose, 'id' | 'side' | 'label' | 'layerPaths' | 'intent' | 'intentLabel'>,
  _rigDef?: RigDefinition
): string | undefined {
  if (pose.intentLabel?.trim()) return pose.intentLabel.trim();
  const intent = detectArmPoseIntent(pose);
  return intent ? ARM_INTENT_LABELS[intent] : undefined;
}

/**
 * Infers a StandardArmIntent from a legacy code like 'B.rest', 'F.palm', 'B.point', 'F.waist'.
 */
export function inferArmIntentFromCode(code: string | undefined): StandardArmIntent | undefined {
  if (!code) return undefined;
  const lower = code.toLowerCase();
  if (lower.endsWith('.waist') || lower.includes('waist')) return 'waist';
  if (lower.endsWith('.point') || lower.includes('point')) return 'point';
  if (lower.endsWith('.palm') || lower.includes('palm')) return 'palm';
  if (lower.endsWith('.rest') || lower.includes('rest')) return 'rest';
  return undefined;
}

export interface StandardArmIntentAudit {
  side: 'Right' | 'Left';
  present: StandardArmIntent[];
  missing: StandardArmIntent[];
  byIntent: Record<StandardArmIntent, string[]>;
}

/**
 * Non-blocking audit of which recommended standard arm intents exist on each side.
 */
export function auditStandardArmIntents(
  caps: RigCapabilities | undefined
): StandardArmIntentAudit[] {
  return (['Right', 'Left'] as const).map((side) => {
    const list = getArmList(caps, side);
    const byIntent: Record<StandardArmIntent, string[]> = {
      rest: [],
      palm: [],
      point: [],
      waist: [],
    };
    for (const pose of list) {
      const intent = detectArmPoseIntent(pose);
      if (intent) byIntent[intent].push(pose.id);
    }
    const present = STANDARD_ARM_INTENTS.filter((i) => byIntent[i].length > 0);
    const missing = STANDARD_ARM_INTENTS.filter((i) => byIntent[i].length === 0);
    return { side, present, missing, byIntent };
  });
}

export interface ResolvedArmIntentResult {
  poseId: string;
  requestedIntent: StandardArmIntent;
  resolvedIntent: StandardArmIntent | null;
  usedFallback: boolean;
  warning?: string;
}

/**
 * Resolves a standard arm intent with explicit fallback chain (e.g., waist -> rest)
 * and a human-readable warning when the requested intent is missing on the character.
 */
export function resolveArmPoseForIntentWithFallback(
  caps: RigCapabilities | undefined,
  side: 'Right' | 'Left',
  intent: StandardArmIntent,
  view?: CharacterView
): ResolvedArmIntentResult {
  const list = getArmList(caps, side);
  const legacyDefault = INTENT_LEGACY_ID[side][intent];
  if (list.length === 0) {
    return {
      poseId: legacyDefault,
      requestedIntent: intent,
      resolvedIntent: null,
      usedFallback: true,
      warning: `Sin poses de brazo ${side === 'Right' ? 'derecho' : 'izquierdo'} para «${ARM_INTENT_LABELS[intent]}».`,
    };
  }

  const preferredPass = getPreferredPassForView(side, legacyDefault, view);
  const viewPool = view ? filterArmPosesForView(caps, side, view) : list;

  const findForIntent = (target: StandardArmIntent): DiscoveredArmPose | undefined => {
    const rx = INTENT_KEYWORDS[target];
    const matchesPool = (pool: DiscoveredArmPose[]) =>
      pool.find((p) => p.pass === preferredPass && detectArmPoseIntent(p) === target) ||
      pool.find((p) => detectArmPoseIntent(p) === target) ||
      pool.find((p) => p.pass === preferredPass && rx.test(`${p.id} ${p.label}`)) ||
      pool.find((p) => rx.test(`${p.id} ${p.label}`));
    return matchesPool(viewPool) || matchesPool(list);
  };

  const direct = findForIntent(intent);
  if (direct) {
    return {
      poseId: direct.id,
      requestedIntent: intent,
      resolvedIntent: intent,
      usedFallback: false,
    };
  }

  for (const fbIntent of ARM_INTENT_FALLBACK_CHAIN[intent]) {
    const fb = findForIntent(fbIntent);
    if (fb) {
      return {
        poseId: fb.id,
        requestedIntent: intent,
        resolvedIntent: fbIntent,
        usedFallback: true,
        warning: `Falta la intención «${ARM_INTENT_LABELS[intent]}» en brazo ${side === 'Right' ? 'derecho' : 'izquierdo'}; usando respaldo «${ARM_INTENT_LABELS[fbIntent]}».`,
      };
    }
  }

  const anyPose =
    viewPool.find((p) => p.pass === preferredPass) ||
    viewPool[0] ||
    list[0];
  return {
    poseId: anyPose.id,
    requestedIntent: intent,
    resolvedIntent: detectArmPoseIntent(anyPose) ?? null,
    usedFallback: true,
    warning: `Falta la intención «${ARM_INTENT_LABELS[intent]}» en brazo ${side === 'Right' ? 'derecho' : 'izquierdo'}; usando pose disponible «${formatArmPoseLabelClean(anyPose)}».`,
  };
}

export function isSplitArmPose(
  caps: RigCapabilities | undefined,
  side: 'Right' | 'Left',
  code: string | undefined
): boolean {
  if (!code) return false;
  if (code.startsWith('split:')) return true;
  return Boolean(getArmList(caps, side).find((p) => p.id === code)?.isSplit);
}

/**
 * Returns the best articulated (split) arm pose ID available on the rig,
 * preferring the currently selected pose if it is already articulated,
 * or matching the requested pass ('Front' | 'Behind').
 */
export function resolveSplitArmPoseId(
  caps: RigCapabilities | undefined,
  side: 'Right' | 'Left',
  currentCode?: string,
  preferredPass: 'Front' | 'Behind' = 'Front',
  view?: CharacterView
): string | null {
  const isStrictQ3Far = view === 'q3' && side === 'Right';
  const baseList = view ? filterArmPosesForView(caps, side, view) : getArmList(caps, side);
  if (currentCode) {
    const cur = baseList.find((p) => p.id === currentCode);
    if (cur?.isSplit) return cur.id;
  }
  const splitPoses = baseList.filter((p) => Boolean(p.isSplit));
  if (splitPoses.length === 0) return null;
  if (isStrictQ3Far) {
    return splitPoses.find((p) => p.pass === 'Behind')?.id || null;
  }
  return (
    splitPoses.find((p) => p.pass === preferredPass)?.id ||
    splitPoses[0].id
  );
}

function getPreferredPassForView(
  side: 'Right' | 'Left',
  legacyCanonicalId: string,
  view?: CharacterView
): 'Behind' | 'Front' {
  if (view) {
    const role = getArmPerspectiveRole(view, side);
    if (role.passFilter) return role.passFilter;
    // In Frontal, default/neutral arm poses prefer Behind (Under) when available;
    // explicit Over selections still render in Front via resolveArmDepthPolicy.
    if (view === 'fr') return 'Behind';
  }
  return legacyCanonicalId.startsWith('B.') ? 'Behind' : 'Front';
}

/**
 * Infers the canonical Studio BodyPosePreset ID from legacy gesture arm codes
 * so Estudio -> Guía -> IA stays the single source of truth for arm behavior per view.
 */
export function inferBodyPoseIdFromLegacyArms(
  armR?: string,
  armL?: string
): string {
  const r = (armR || '').toLowerCase();
  const l = (armL || '').toLowerCase();
  if (r.includes('point') || l.includes('point')) return 'pose_point_assertive';
  if (r.includes('waist') || l.includes('waist')) return 'pose_waist_confident';
  if (r.includes('palm') || l.includes('palm')) return 'pose_palm_up_present';
  return 'pose_idle_neutral';
}

/**
 * Resolves a semantic arm intent ('rest' | 'palm' | 'point' | 'waist' | 'split')
 * against the active rig's real discovered poses (canonical, ext:*, or split:*),
 * respecting view depth conventions when `view` is provided.
 */
export function resolveArmPoseForIntent(
  caps: RigCapabilities | undefined,
  side: 'Right' | 'Left',
  intent: ArmSemanticIntent,
  fallbackId?: string,
  view?: CharacterView
): string {
  const list = getArmList(caps, side);
  const legacyDefault =
    intent === 'split' ? 'split:Front' : INTENT_LEGACY_ID[side][intent];

  if (list.length === 0) {
    return fallbackId || legacyDefault;
  }

  const canonicalId = INTENT_LEGACY_ID[side][intent === 'split' ? 'rest' : intent];
  const preferredPass = getPreferredPassForView(side, canonicalId, view);

  const isStrictQ3Far = view === 'q3' && side === 'Right';
  if (intent === 'split') {
    return (
      resolveSplitArmPoseId(caps, side, fallbackId, preferredPass, view) ||
      (isStrictQ3Far ? '' : list[0].id)
    );
  }

  // 1. Explicit semantic intent tag assigned by user or loader (respecting view preferred pass)
  const viewPool = view ? filterArmPosesForView(caps, side, view) : list;
  const byExplicitPass = viewPool.find((p) => p.pass === preferredPass && p.intent === intent);
  if (byExplicitPass) return byExplicitPass.id;
  const byExplicit = viewPool.find((p) => p.intent === intent);
  if (byExplicit) return byExplicit.id;

  // 2. Exact canonical legacy ID only when no view conflict forces Under/Over
  if (!view && list.some((p) => p.id === canonicalId)) {
    return canonicalId;
  }
  if (view) {
    const exact = viewPool.find((p) => p.id === canonicalId);
    if (exact && exact.pass === preferredPass) return exact.id;
  }

  // 3. Semantic match across unified Full/ext/split pose IDs & labels
  const rx = INTENT_KEYWORDS[intent];

  const byPassAndKeyword = viewPool.find(
    (p) => p.pass === preferredPass && rx.test(`${p.id} ${p.label}`)
  );
  if (byPassAndKeyword) return byPassAndKeyword.id;

  const byKeyword = viewPool.find((p) => rx.test(`${p.id} ${p.label}`));
  if (byKeyword) return byKeyword.id;

  // 4. Fallback chain (e.g., waist -> rest) before falling back to arbitrary pose
  for (const fbIntent of ARM_INTENT_FALLBACK_CHAIN[intent]) {
    const fbRx = INTENT_KEYWORDS[fbIntent];
    const fbMatch =
      viewPool.find((p) => p.pass === preferredPass && (p.intent === fbIntent || fbRx.test(`${p.id} ${p.label}`))) ||
      viewPool.find((p) => p.intent === fbIntent || fbRx.test(`${p.id} ${p.label}`));
    if (fbMatch) return fbMatch.id;
  }

  // 5. Fallback to any pose on the preferred pass, then first available pose in view
  const byPass = viewPool.find((p) => p.pass === preferredPass);
  if (byPass) return byPass.id;

  return viewPool[0]?.id || (isStrictQ3Far ? '' : list[0].id);
}

/**
 * Resolves any requested arm pose ID (exact or legacy B.rest/F.palm/B.point/F.waist/split:Front)
 * to a pose ID that actually exists in the rig's capabilities.
 * When `view` is supplied, legacy codes respect view depth rules (e.g. Frontal defaults to Under/Behind).
 */
export function resolveArmPoseId(
  caps: RigCapabilities | undefined,
  side: 'Right' | 'Left',
  requestedId: string | undefined,
  view?: CharacterView
): string {
  const list = getArmList(caps, side);
  const isStrictQ3Far = view === 'q3' && side === 'Right';
  if (!requestedId) {
    if (view) return resolveArmPoseForIntent(caps, side, 'rest', undefined, view);
    return list[0]?.id || (side === 'Right' ? 'B.rest' : 'F.rest');
  }
  if (list.length === 0) return isStrictQ3Far ? '' : requestedId;
  const viewPool = isStrictQ3Far ? filterArmPosesForView(caps, side, view) : list;
  if (viewPool.some((p) => p.id === requestedId)) return requestedId;

  if (requestedId === 'split:Front' || requestedId.startsWith('split:')) {
    const legacyPass = requestedId.startsWith('split:Behind') ? 'Behind' : 'Front';
    const preferredPass = view
      ? getPreferredPassForView(side, legacyPass === 'Behind' ? 'B.rest' : 'F.rest', view)
      : legacyPass;
    return (
      resolveSplitArmPoseId(caps, side, undefined, preferredPass, view) ||
      (isStrictQ3Far ? '' : list[0].id)
    );
  }

  const lower = requestedId.toLowerCase();
  if (lower.endsWith('.rest') || lower.includes('rest')) {
    return resolveArmPoseForIntent(caps, side, 'rest', requestedId, view);
  }
  if (lower.endsWith('.palm') || lower.includes('palm')) {
    return resolveArmPoseForIntent(caps, side, 'palm', requestedId, view);
  }
  if (lower.endsWith('.point') || lower.includes('point')) {
    return resolveArmPoseForIntent(caps, side, 'point', requestedId, view);
  }
  if (lower.endsWith('.waist') || lower.includes('waist')) {
    return resolveArmPoseForIntent(caps, side, 'waist', requestedId, view);
  }

  // Unknown/missing arm ID -> always fall back to the view-aware resting pose instead of list[0]
  return resolveArmPoseForIntent(caps, side, 'rest', undefined, view);
}

export function resolveEyeForBundle(
  caps: RigCapabilities | undefined,
  requested: string | undefined
): string {
  if (!caps || caps.eyeStates.length === 0) return requested || 'Open';
  const matched = findMatchingVariantToken(caps.eyeStates, requested);
  if (matched) return matched;
  const normReq = requested ? normalizeToken(requested) : '';
  const closedSet = new Set([
    'closed',
    'softly-closed',
    'soft-closed',
    'tight-closed',
    'tightly-closed',
    'blink',
    ...caps.closedEyeStates.map((s) => normalizeToken(s)),
  ]);
  if (
    requested &&
    (isClosedEyeStateName(requested) || closedSet.has(normReq)) &&
    caps.closedEyeStates.length > 0
  ) {
    if (/tight(ly)?[-_\s]?clos|squeeze/i.test(requested)) {
      const tight = caps.closedEyeStates.find((s) => /tight(ly)?[-_\s]?clos|squeeze/i.test(s));
      if (tight) return tight;
    }
    if (/soft(ly)?[-_\s]?clos|gentle/i.test(requested)) {
      const soft = caps.closedEyeStates.find((s) => /soft(ly)?[-_\s]?clos|gentle/i.test(s));
      if (soft) return soft;
    }
    return caps.closedEyeStates[0];
  }
  const nonClosed = caps.eyeStates.filter((st) => !caps.closedEyeStates.includes(st));
  const openPool = nonClosed.length > 0 ? nonClosed : caps.eyeStates;
  return (
    openPool.find((st) => st === 'Open' || st === 'Neutral') ||
    openPool.find((st) =>
      /(neutral|neutr[ao]|open|abiert|normal|default|relax|relaj)/i.test(st) &&
      !/(wide|narrow|angry|sad|shock|surpris|thin|lower|half|semi)/i.test(st)
    ) ||
    openPool.find((st) => /(neutral|neutr[ao]|open|abiert|normal)/i.test(st)) ||
    openPool[0] ||
    caps.eyeStates[0]
  );
}

export function resolveBrowForBundle(
  caps: RigCapabilities | undefined,
  requested: string | undefined
): string {
  if (!caps || caps.browStates.length === 0) return requested || 'Neutral';
  const matched = findMatchingVariantToken(caps.browStates, requested);
  if (matched) return matched;
  return (
    caps.browStates.find((st) => st === 'Neutral') ||
    caps.browStates.find((st) => /(neutral|neutr[ao]|normal|relax|relaj|rest|reposo|default)/i.test(st)) ||
    caps.browStates[0]
  );
}

export function resolveRestMouthForBundle(
  caps: RigCapabilities | undefined,
  requested: string | undefined
): string {
  if (!caps || caps.restingMouths.length === 0) return requested || 'Neutral';
  const matched = findMatchingVariantToken(caps.restingMouths, requested);
  if (matched) return matched;
  return (
    caps.restingMouths.find((st) => st === 'Neutral') ||
    caps.restingMouths.find((st) =>
      /(neutral|neutr[ao]|normal|rest|reposo|closed[-_\s]?mouth|cerrad)/i.test(st)
    ) ||
    caps.restingMouths[0]
  );
}

export const VIEW_PRIORITY_ORDER: readonly HeadAngle[] = [
  'q3',
  'fr',
  'profile',
  'back34',
  'back0',
];

export function getAvailableAnglesFromCapabilities(
  caps: RigCapabilities | undefined
): HeadAngle[] {
  if (!caps) return ['q3', 'fr'];
  const present: Record<HeadAngle, boolean> = {
    q3: caps.hasQ3,
    fr: caps.hasFront,
    profile: caps.hasProfile,
    back34: caps.hasBack34,
    back0: caps.hasBack0,
  };
  const views = VIEW_PRIORITY_ORDER.filter((ang) => present[ang]);
  return views.length > 0 ? views : ['fr'];
}

/**
 * Selects the default/initial view for a rig:
 * prefers the highest `viewCompleteness` score among available views,
 * breaking ties with VIEW_PRIORITY_ORDER (`q3 -> fr -> profile -> back34 -> back0`).
 */
export function getDefaultAngleFromCapabilities(
  caps: RigCapabilities | undefined
): HeadAngle {
  const available = getAvailableAnglesFromCapabilities(caps);
  const scores = caps?.viewCompleteness;
  if (!scores) return available[0];
  let best = available[0];
  let bestScore = scores[best] ?? -1;
  for (let i = 1; i < available.length; i++) {
    const candidate = available[i];
    const score = scores[candidate] ?? -1;
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Stable pose-level rule key scoped by side + poseId (independent of mutable layer file paths).
 */
export function getArmPoseRuleKey(
  side: 'Right' | 'Left',
  armPoseId: string
): string {
  return `${side}:${armPoseId}`;
}

/**
 * Sugiere orden del codo por nombre de la pose/antebrazo (editable siempre por el usuario):
 * - Resting / Reposo / Descanso -> Brazo superior encima (`upper_over_forearm`)
 * - Resto -> Antebrazo encima (`forearm_over_upper`)
 */
export function getSuggestedElbowOrder(
  poseId?: string,
  forearmPath?: string,
  label?: string
): Exclude<ArmElbowOrder, 'auto'> {
  const haystack = `${poseId || ''} ${forearmPath || ''} ${label || ''}`;
  if (/(resting|reposo|descanso)/i.test(haystack)) {
    return 'upper_over_forearm';
  }
  return 'forearm_over_upper';
}

/**
 * Extracts a legacy forearm rule key scoped by side and pass (Over/Under)
 * for backwards compatibility with older saved characters.
 */
export function extractForearmRuleKey(
  forearmPath?: string,
  armPoseId?: string
): string | null {
  if (forearmPath) {
    const normalized = forearmPath
      .replace(/\\/g, '/')
      .replace(/^(?:Q3|FR|Front|Profile|Back34|Back0|Shared|Body-Shared)\//i, '')
      .trim();
    if (normalized) return normalized;
  }
  if (armPoseId && armPoseId.startsWith('split:') && armPoseId.includes('|')) {
    const [prefix, forePart] = armPoseId.split('|');
    const passMatch = prefix.match(/^split:(Front|Behind)/i);
    const passToken = passMatch ? passMatch[1] : 'Front';
    const cleanFore = forePart?.trim();
    if (cleanFore) return `split:${passToken}|${cleanFore}`;
  }
  return null;
}

export interface ArmPerspectiveRole {
  role: 'near' | 'far' | 'neutral';
  label: string;
  /** En 3/4 y back34 restringe de forma determinista a Over (Front) o Under (Behind). Null en Frontal 0. */
  passFilter: 'Behind' | 'Front' | null;
  hint: string;
}

/**
 * Regla determinista #3: en 3/4 (y back34) los brazos se organizan por cercanía a cámara,
 * no por izquierda/derecha.
 */
export function getArmPerspectiveRole(
  view: CharacterView,
  side: 'Right' | 'Left'
): ArmPerspectiveRole {
  if (view === 'q3') {
    return side === 'Left'
      ? {
          role: 'near',
          label: 'Brazo Cercano',
          passFilter: 'Front',
          hint: 'Delante del torso (Over)',
        }
      : {
          role: 'far',
          label: 'Brazo Lejano',
          passFilter: 'Behind',
          hint: 'Detrás del torso (Under)',
        };
  }
  if (view === 'back34') {
    return side === 'Right'
      ? {
          role: 'near',
          label: 'Brazo Cercano',
          passFilter: 'Front',
          hint: 'Delante del torso (Over)',
        }
      : {
          role: 'far',
          label: 'Brazo Lejano',
          passFilter: 'Behind',
          hint: 'Detrás del torso (Under)',
        };
  }
  return {
    role: 'neutral',
    label: side === 'Right' ? 'Brazo Derecho (personaje)' : 'Brazo Izquierdo (personaje)',
    passFilter: null,
    hint: 'Under (detrás) o Over (apoyo delante)',
  };
}

/** Limpia prefijos duplicados heredados tipo "Delante · Delante · ..." */
export function formatArmPoseLabelClean(pose: Pick<DiscoveredArmPose, 'pass' | 'label'>): string {
  const cleaned = pose.label
    .replace(/^(?:(?:Detrás|Delante|Over|Under)\s*·\s*)+/i, '')
    .trim();
  return cleaned || pose.label;
}

/**
 * Single source of truth for deterministic arm Z-depth pass (`Front` over torso vs `Behind` under torso)
 * given the active view, character side, and the pose's asset variant (`baseAssetPass`).
 *
 * Contract:
 * - `q3` / `back34`: perspective role strictly governs depth (`near` -> `Front`, `far` -> `Behind`),
 *   even when falling back to an `Over`/`Front` artwork on the `far` arm or `Under`/`Behind` on `near`.
 * - `fr`: respects the pose's actual artwork pass (`Over` -> `Front`, `Under` -> `Behind`).
 * - `back0`: arms stay behind/in front consistently relative to the back torso.
 * - Explicit manual overrides in `armRigConfig` (`upperPass`/`forearmPass`) always take precedence.
 */
export function resolveArmDepthPolicy(
  view: CharacterView,
  side: 'Right' | 'Left' | undefined,
  baseAssetPass: 'Behind' | 'Front',
  hasOwnBehindPass = false
): 'Behind' | 'Front' {
  if (view === 'q3' || view === 'back34') {
    if (side) {
      const role = getArmPerspectiveRole(view, side);
      if (role.passFilter) return role.passFilter;
    }
    if (view === 'back34') {
      return hasOwnBehindPass
        ? baseAssetPass
        : baseAssetPass === 'Front'
          ? 'Behind'
          : 'Front';
    }
    return baseAssetPass;
  }
  if (view === 'back0') {
    return hasOwnBehindPass
      ? baseAssetPass
      : baseAssetPass === 'Front'
        ? 'Behind'
        : 'Front';
  }
  return baseAssetPass;
}

/**
 * Single source of truth for inferring a pose's base artwork pass (`Behind` | `Front`)
 * when pose metadata is missing (e.g. legacy or deleted pose IDs).
 */
export function inferArmBasePass(
  poseId: string | undefined,
  posePass?: 'Behind' | 'Front'
): 'Behind' | 'Front' {
  if (posePass) return posePass;
  if (!poseId) return 'Front';
  if (poseId.startsWith('B.') || /^ext:Behind:|^split:Behind/i.test(poseId)) {
    return 'Behind';
  }
  return 'Front';
}

/**
 * Single source of truth for checking whether a view has its own (`provenance === 'own'`)
 * Behind artwork for the given arm pose paths.
 */
export function hasOwnBehindArmAsset(
  bundle: Pick<RigAssetBundle, 'nodes'>,
  view: CharacterView,
  posePass: 'Behind' | 'Front',
  layerPaths?: string[]
): boolean {
  if (posePass !== 'Behind' || !layerPaths || layerPaths.length === 0) return false;
  const pfx = headAngleToInternalPrefix(view);
  return layerPaths.some((p) => bundle.nodes[`${pfx}/${p}`]?.provenance === 'own');
}

/** Filtra las poses disponibles de un brazo según las reglas deterministas de la vista y existencia real en esa vista */
export function filterArmPosesForView(
  caps: RigCapabilities | undefined,
  side: 'Right' | 'Left',
  view: CharacterView
): DiscoveredArmPose[] {
  const all = getArmList(caps, side);
  const byView = all.filter(
    (p) => !p.availableViews || p.availableViews.length === 0 || p.availableViews.includes(view)
  );
  const { passFilter } = getArmPerspectiveRole(view, side);
  if (!passFilter) return byView;
  const filtered = byView.filter((p) => p.pass === passFilter);
  if (view === 'q3' && side === 'Right') return filtered;
  return filtered.length > 0 ? filtered : byView;
}

function getArmPoseMatchKey(pose: Pick<DiscoveredArmPose, 'id' | 'label'>): string {
  if (pose.id.startsWith('ext:')) {
    return `ext:${pose.id.replace(/^ext:(?:Front|Behind):/i, '').toLowerCase()}`;
  }
  if (pose.id.startsWith('split:')) {
    return `split:${pose.id.replace(/^split:(?:Front|Behind):/i, '').toLowerCase()}`;
  }
  if (/^[BF]\./.test(pose.id)) {
    return `canon:${pose.id.slice(2).toLowerCase()}`;
  }
  return `label:${normalizeToken(formatArmPoseLabelClean({ pass: 'Front', label: pose.label }))}`;
}

/**
 * Ensures an arm pose ID is valid for the target view, translating `Over`/`Under`
 * artwork variants seamlessly when switching views (e.g. `fr` -> `q3` keeps the same pose
 * on the `far` arm using its `Behind` variant instead of carrying over a stale `Front` ID).
 */
export function resolveArmPoseForView(
  caps: RigCapabilities | undefined,
  side: 'Right' | 'Left',
  requestedId: string | undefined,
  view: CharacterView
): string {
  const all = getArmList(caps, side);
  if (all.length === 0) return resolveArmPoseId(caps, side, requestedId, view);

  const allowed = filterArmPosesForView(caps, side, view);
  if (requestedId && allowed.some((p) => p.id === requestedId)) {
    return requestedId;
  }

  if (allowed.length === 0) {
    return view === 'q3' && side === 'Right'
      ? ''
      : resolveArmPoseId(caps, side, requestedId, view);
  }

  const findEquivalentAllowed = (sourcePose: DiscoveredArmPose | undefined): string | null => {
    if (!sourcePose) return null;
    const sourceKey = getArmPoseMatchKey(sourcePose);
    const samePoseVariant = allowed.find((p) => getArmPoseMatchKey(p) === sourceKey);
    if (samePoseVariant) return samePoseVariant.id;

    const cleanLabel = normalizeToken(formatArmPoseLabelClean(sourcePose));
    if (cleanLabel) {
      const sameLabel = allowed.find(
        (p) => normalizeToken(formatArmPoseLabelClean(p)) === cleanLabel
      );
      if (sameLabel) return sameLabel.id;
    }

    if (sourcePose.intent) {
      const sameIntent = allowed.find((p) => p.intent === sourcePose.intent);
      if (sameIntent) return sameIntent.id;
    }
    return null;
  };

  if (requestedId) {
    const matchedRequested = findEquivalentAllowed(all.find((p) => p.id === requestedId));
    if (matchedRequested) return matchedRequested;
  }

  const resolvedId = resolveArmPoseId(caps, side, requestedId, view);
  if (allowed.some((p) => p.id === resolvedId)) {
    return resolvedId;
  }

  const matchedResolved = findEquivalentAllowed(all.find((p) => p.id === resolvedId));
  if (matchedResolved) return matchedResolved;

  const restCandidate = resolveArmPoseForIntent(caps, side, 'rest', undefined, view);
  if (allowed.some((p) => p.id === restCandidate)) return restCandidate;
  return allowed[0].id;
}

export interface ResolvedArmEffectiveRule extends ArmPoseSegmentRule {
  resolvedUpperPass: 'Behind' | 'Front';
  resolvedForearmPass: 'Behind' | 'Front';
  resolvedElbowOrder: Exclude<ArmElbowOrder, 'auto'>;
  resolvedUpperArmPath?: string;
  hasViewLinkOverride?: boolean;
  ruleSource: 'pose_link' | 'view_link' | 'view+pose' | 'forearm' | 'pose' | 'view_default' | 'engine_default';
}

/**
 * Computes a geometry-aware normalized [0..1] elbow pivot inside `foreBounds` by locating
 * the overlap/contact region with `upperBounds` in bind coordinates (or pose angle tokens
 * if no upper-arm node exists). Fixes raised 45°/75° forearms defaulting to the fingertips.
 */
export function computeSmartDefaultElbowPivotNorm(
  upperBounds: { x: number; y: number; w: number; h: number } | null | undefined,
  foreBounds: { x: number; y: number; w: number; h: number } | null | undefined,
  armPoseId?: string,
  forearmPath?: string
): { x: number; y: number } {
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  if (foreBounds && foreBounds.w > 0 && foreBounds.h > 0 && upperBounds && upperBounds.w > 0 && upperBounds.h > 0) {
    const ox1 = Math.max(upperBounds.x, foreBounds.x);
    const oy1 = Math.max(upperBounds.y, foreBounds.y);
    const ox2 = Math.min(upperBounds.x + upperBounds.w, foreBounds.x + foreBounds.w);
    const oy2 = Math.min(upperBounds.y + upperBounds.h, foreBounds.y + foreBounds.h);
    const ow = ox2 - ox1;
    const oh = oy2 - oy1;

    let px: number;
    let py: number;
    if (ow >= 4 && oh >= 4 && oh <= foreBounds.h * 0.65) {
      px = (ox1 + ox2) * 0.5;
      py = (oy1 + oy2) * 0.5;
    } else {
      const upperDistalX = upperBounds.x + upperBounds.w * 0.5;
      const upperDistalY = upperBounds.y + upperBounds.h * 0.86;
      px = Math.max(foreBounds.x, Math.min(foreBounds.x + foreBounds.w, upperDistalX));
      py = Math.max(foreBounds.y, Math.min(foreBounds.y + foreBounds.h, upperDistalY));
    }
    return {
      x: Math.round(clamp01((px - foreBounds.x) / foreBounds.w) * 1000) / 1000,
      y: Math.round(clamp01((py - foreBounds.y) / foreBounds.h) * 1000) / 1000,
    };
  }

  const token = `${armPoseId || ''} ${forearmPath || ''}`.toLowerCase();
  if (/45|75|palm|point|waist|up|wave|raised/.test(token)) {
    return { x: 0.5, y: 0.85 };
  }
  return { x: 0.5, y: 0.12 };
}

export interface ForearmLinkLookupContext {
  side?: 'Right' | 'Left';
  armPoseId?: string;
  forearmPath?: string;
  label?: string;
}

export function resolveForearmLinkRule(
  rigDef: RigDefinition | undefined,
  view: CharacterView,
  forearmKey: string | null | undefined,
  defaultUpperArmPath?: string,
  ctx?: ForearmLinkLookupContext
): {
  upperArmPath?: string;
  elbowOrder: Exclude<ArmElbowOrder, 'auto'>;
  suggestedElbowOrder: Exclude<ArmElbowOrder, 'auto'>;
  forearmRotMinDeg?: number;
  forearmRotMaxDeg?: number;
  shoulderPivotNorm?: { x: number; y: number };
  elbowPivotNorm?: { x: number; y: number };
  offsetX: number;
  offsetY: number;
  rotDeg: number;
  scaleX: number;
  scaleY: number;
  hasPoseOverride: boolean;
  hasViewOverride: boolean;
} {
  const cfg = rigDef?.armRigConfig;
  const poseRuleKey =
    ctx?.side && ctx?.armPoseId ? getArmPoseRuleKey(ctx.side, ctx.armPoseId) : undefined;

  const poseLink: ArmForearmLinkRule | undefined =
    (poseRuleKey ? cfg?.forearmLinks?.[poseRuleKey] : undefined) ||
    (forearmKey ? cfg?.forearmLinks?.[forearmKey] : undefined);

  const viewTransform: ArmForearmLinkRule | undefined =
    (poseRuleKey ? cfg?.forearmTransformsByView?.[view]?.[poseRuleKey] : undefined) ||
    (forearmKey ? cfg?.forearmTransformsByView?.[view]?.[forearmKey] : undefined);

  const legacyViewLink: ArmForearmLinkRule | undefined =
    (poseRuleKey ? cfg?.forearmLinksByView?.[view]?.[poseRuleKey] : undefined) ||
    (forearmKey ? cfg?.forearmLinksByView?.[view]?.[forearmKey] : undefined);

  const suggestedElbowOrder = getSuggestedElbowOrder(
    ctx?.armPoseId,
    ctx?.forearmPath || forearmKey || undefined,
    ctx?.label
  );

  // Vínculo Upper-Arm y orden del codo se resuelven UNA VEZ POR POSE (forearmLinks),
  // usando legacyViewLink solo si no existe aún entrada a nivel pose.
  // Las poses nativas del PSD con Upper-Arm propio conservan su ángulo original (no se transfieren a otro ángulo);
  // nuevas combinaciones se crean como custom_arm:* desde "+ Añadir".
  const isCustomArmCombo = Boolean(ctx?.armPoseId?.startsWith('custom_arm:'));
  const overrideUpper =
    poseLink?.upperArmPath !== undefined
      ? poseLink.upperArmPath
      : legacyViewLink?.upperArmPath;
  const upperArmPath =
    !isCustomArmCombo && defaultUpperArmPath
      ? overrideUpper === 'none'
        ? 'none'
        : defaultUpperArmPath
      : overrideUpper !== undefined
        ? overrideUpper
        : defaultUpperArmPath;

  const elbowOrder =
    poseLink?.elbowOrder ||
    legacyViewLink?.elbowOrder ||
    suggestedElbowOrder;

  const hasFineFields = (r?: ArmForearmLinkRule): boolean =>
    Boolean(
      r &&
        (r.shoulderPivotNorm !== undefined ||
          r.elbowPivotNorm !== undefined ||
          r.offsetX !== undefined ||
          r.offsetY !== undefined ||
          r.rotDeg !== undefined ||
          r.scaleX !== undefined ||
          r.scaleY !== undefined)
    );

  return {
    upperArmPath,
    elbowOrder,
    suggestedElbowOrder,
    forearmRotMinDeg: poseLink?.forearmRotMinDeg ?? legacyViewLink?.forearmRotMinDeg,
    forearmRotMaxDeg: poseLink?.forearmRotMaxDeg ?? legacyViewLink?.forearmRotMaxDeg,
    shoulderPivotNorm:
      viewTransform?.shoulderPivotNorm ??
      legacyViewLink?.shoulderPivotNorm ??
      poseLink?.shoulderPivotNorm,
    elbowPivotNorm:
      viewTransform?.elbowPivotNorm ??
      legacyViewLink?.elbowPivotNorm ??
      poseLink?.elbowPivotNorm,
    offsetX:
      viewTransform?.offsetX ?? legacyViewLink?.offsetX ?? poseLink?.offsetX ?? 0,
    offsetY:
      viewTransform?.offsetY ?? legacyViewLink?.offsetY ?? poseLink?.offsetY ?? 0,
    rotDeg:
      viewTransform?.rotDeg ?? legacyViewLink?.rotDeg ?? poseLink?.rotDeg ?? 0,
    scaleX:
      viewTransform?.scaleX ?? legacyViewLink?.scaleX ?? poseLink?.scaleX ?? 1,
    scaleY:
      viewTransform?.scaleY ?? legacyViewLink?.scaleY ?? poseLink?.scaleY ?? 1,
    hasPoseOverride: Boolean(
      poseLink &&
        (poseLink.upperArmPath !== undefined ||
          poseLink.elbowOrder !== undefined ||
          poseLink.forearmRotMinDeg !== undefined ||
          poseLink.forearmRotMaxDeg !== undefined)
    ),
    hasViewOverride: Boolean(hasFineFields(viewTransform) || legacyViewLink),
  };
}

export function resolveArmEffectiveRule(
  rigDef: RigDefinition | undefined,
  view: CharacterView,
  armPoseId: string,
  forearmPath: string | undefined,
  baseAssetPass: 'Behind' | 'Front',
  isBackView = false,
  hasOwnBehindPass = false,
  defaultUpperArmPath?: string,
  side?: 'Right' | 'Left',
  poseLabel?: string
): ResolvedArmEffectiveRule {
  const cfg = rigDef?.armRigConfig;
  const poseRuleKey = side && armPoseId ? getArmPoseRuleKey(side, armPoseId) : undefined;
  const forearmKey = extractForearmRuleKey(forearmPath, armPoseId);

  const poseLink =
    (poseRuleKey ? cfg?.forearmLinks?.[poseRuleKey] : undefined) ||
    (forearmKey ? cfg?.forearmLinks?.[forearmKey] : undefined);
  const viewTransform =
    (poseRuleKey ? cfg?.forearmTransformsByView?.[view]?.[poseRuleKey] : undefined) ||
    (forearmKey ? cfg?.forearmTransformsByView?.[view]?.[forearmKey] : undefined);
  const legacyViewLink =
    (poseRuleKey ? cfg?.forearmLinksByView?.[view]?.[poseRuleKey] : undefined) ||
    (forearmKey ? cfg?.forearmLinksByView?.[view]?.[forearmKey] : undefined);

  const viewAndPose =
    (poseRuleKey ? cfg?.byViewAndPose?.[view]?.[poseRuleKey] : undefined) ||
    (forearmKey ? cfg?.byViewAndPose?.[view]?.[forearmKey] : undefined) ||
    cfg?.byViewAndPose?.[view]?.[armPoseId];
  const byForearm =
    (poseRuleKey ? cfg?.byPoseOrForearm?.[poseRuleKey] : undefined) ||
    (forearmKey ? cfg?.byPoseOrForearm?.[forearmKey] : undefined);
  const byPose = cfg?.byPoseOrForearm?.[armPoseId];
  const byViewDefault = cfg?.defaultByView?.[view];

  const ruleSource: ResolvedArmEffectiveRule['ruleSource'] = poseLink
    ? 'pose_link'
    : viewTransform || legacyViewLink
      ? 'view_link'
      : viewAndPose
        ? 'view+pose'
        : byForearm
          ? 'forearm'
          : byPose
            ? 'pose'
            : byViewDefault
              ? 'view_default'
              : 'engine_default';

  const activeFine = viewTransform || legacyViewLink;
  const activePoseRule = poseLink || legacyViewLink;

  const merged: ArmPoseSegmentRule = {
    elbowOrder: 'auto',
    upperPass: 'auto_view',
    forearmPass: 'auto_view',
    ...(byViewDefault || {}),
    ...(byPose || {}),
    ...(byForearm || {}),
    ...(viewAndPose || {}),
    ...(activePoseRule
      ? {
          ...(activePoseRule.elbowOrder ? { elbowOrder: activePoseRule.elbowOrder } : {}),
          ...(activePoseRule.forearmRotMinDeg !== undefined
            ? { forearmRotMinDeg: activePoseRule.forearmRotMinDeg }
            : {}),
          ...(activePoseRule.forearmRotMaxDeg !== undefined
            ? { forearmRotMaxDeg: activePoseRule.forearmRotMaxDeg }
            : {}),
        }
      : {}),
    ...(activeFine
      ? {
          ...(activeFine.shoulderPivotNorm ? { shoulderPivotNorm: activeFine.shoulderPivotNorm } : {}),
          ...(activeFine.elbowPivotNorm ? { elbowPivotNorm: activeFine.elbowPivotNorm } : {}),
        }
      : {}),
  };

  // Fuente única de verdad de profundidad por vista y rol (ver resolveArmDepthPolicy).
  // Los overrides explícitos upperPass/forearmPass ('Behind' | 'Front') en armRigConfig siempre ganan.
  const deterministicPass = resolveArmDepthPolicy(
    view,
    side,
    baseAssetPass,
    hasOwnBehindPass || (isBackView && baseAssetPass === 'Behind')
  );

  const resolvedUpperPass: 'Behind' | 'Front' =
    merged.upperPass && merged.upperPass !== 'auto_view'
      ? merged.upperPass
      : deterministicPass;
  const resolvedForearmPass: 'Behind' | 'Front' =
    merged.forearmPass && merged.forearmPass !== 'auto_view'
      ? merged.forearmPass
      : deterministicPass;

  const resolvedElbowOrder: Exclude<ArmElbowOrder, 'auto'> =
    merged.elbowOrder && merged.elbowOrder !== 'auto'
      ? merged.elbowOrder
      : getSuggestedElbowOrder(armPoseId, forearmPath, poseLabel);

  const isCustomArmCombo = armPoseId.startsWith('custom_arm:');
  const overrideUpper =
    poseLink?.upperArmPath !== undefined
      ? poseLink.upperArmPath
      : legacyViewLink?.upperArmPath;
  const resolvedUpperArmPath =
    !isCustomArmCombo && defaultUpperArmPath
      ? overrideUpper === 'none'
        ? 'none'
        : defaultUpperArmPath
      : overrideUpper !== undefined
        ? overrideUpper
        : defaultUpperArmPath;

  return {
    ...merged,
    resolvedUpperPass,
    resolvedForearmPass,
    resolvedElbowOrder,
    resolvedUpperArmPath,
    hasViewLinkOverride: Boolean(viewTransform || legacyViewLink),
    ruleSource,
  };
}

export function clampForearmRotation(
  deg: number | undefined,
  rule: Pick<ArmPoseSegmentRule, 'forearmRotMinDeg' | 'forearmRotMaxDeg'> | undefined
): number {
  const val = Number.isFinite(deg) ? (deg as number) : 0;
  const min = rule?.forearmRotMinDeg ?? -90;
  const max = rule?.forearmRotMaxDeg ?? 90;
  return Math.max(min, Math.min(max, val));
}

export function describeArmRuleShort(rule: ResolvedArmEffectiveRule): string {
  const elbow =
    rule.resolvedElbowOrder === 'upper_over_forearm'
      ? 'Upper > Forearm'
      : 'Forearm > Upper';
  const passText =
    rule.resolvedUpperPass === 'Behind' ? 'Detrás torso' : 'Delante torso';
  return `${elbow} · ${passText}`;
}

export const BODY_POSE_CATEGORY_LABEL: Record<BodyPoseCategory, string> = {
  neutral: 'Reposo / Neutro',
  open: 'Abierto / Presentar',
  assertive: 'Asertivo / Señalar',
  defensive: 'Defensivo / Proteger',
  confident: 'Confiado / Cintura',
  closed: 'Cerrado / Espalda',
};

export function buildDefaultBodyPoses(caps?: RigCapabilities): BodyPosePreset[] {
  const allViews = getAvailableAnglesFromCapabilities(caps);
  const frontViews = allViews.filter((v) => v !== 'back34' && v !== 'back0');
  const safeViews: CharacterView[] = frontViews.length > 0 ? frontViews : allViews;

  const findHand = (side: 'Right' | 'Left', rx: RegExp): string | undefined => {
    const list = side === 'Right' ? caps?.handsRight || [] : caps?.handsLeft || [];
    return list.find((h) => rx.test(h)) || list[0];
  };

  const findUnderPose = (side: 'Right' | 'Left', rx: RegExp): string => {
    const list = getArmList(caps, side).filter((p) => p.pass === 'Behind');
    return (
      list.find((p) => rx.test(`${p.id} ${p.label}`))?.id ||
      list[0]?.id ||
      (side === 'Right'
        ? ''
        : resolveArmPoseForIntent(caps, side, 'rest', undefined, 'fr'))
    );
  };
  const findOverPose = (side: 'Right' | 'Left', rx: RegExp): string => {
    const list = getArmList(caps, side).filter((p) => p.pass === 'Front');
    return (
      list.find((p) => rx.test(`${p.id} ${p.label}`))?.id ||
      list[0]?.id ||
      resolveArmPoseForIntent(caps, side, 'rest', undefined, side === 'Right' ? 'back34' : 'q3')
    );
  };

  const findRealArmPose = (
    side: 'Right' | 'Left',
    rx: RegExp,
    preferredPass?: 'Front' | 'Behind',
    intentMatch?: StandardArmIntent,
    strictPass = false
  ): DiscoveredArmPose | undefined => {
    const list = getArmList(caps, side);
    const matches = list.filter((p) => {
      if (intentMatch && detectArmPoseIntent(p) === intentMatch) return true;
      return rx.test(`${p.id} ${p.label} ${(p.layerPaths || []).join(' ')}`);
    });
    if (matches.length === 0) return undefined;
    if (preferredPass) {
      const exact = matches.find((p) => p.pass === preferredPass);
      return strictPass ? exact : exact || matches[0];
    }
    return matches[0];
  };

  const STRICT_PALM_RX = /(palm|palma|open|45°|45deg|bent-45|present|wave)/i;
  const STRICT_WAIST_RX = /(waist|cintura|hip|cadera|on-waist)/i;
  const STRICT_POINT_RX = /(point|señal|seña|raise|up|75°|75deg|135°|135deg|90°)/i;
  const STRICT_CROSSED_RX = /(cross|chest|pecho|cruz)/i;
  const STRICT_BEHIND_RX = /(behind-back|behind_back|behindback|espalda|atras|atrás)/i;

  const hasAnyArmLayer =
    getArmList(caps, 'Right').length > 0 || getArmList(caps, 'Left').length > 0;

  const presets: BodyPosePreset[] = [
    {
      id: 'pose_idle_neutral',
      name: 'Reposo Neutro',
      category: 'neutral',
      isBuiltIn: true,
      armR: findUnderPose('Right', INTENT_KEYWORDS.rest),
      armL: findOverPose('Left', INTENT_KEYWORDS.rest),
      handR: findHand('Right', /(relax|rest|open|neutral)/i),
      handL: findHand('Left', /(relax|rest|open|neutral)/i),
      forearmRotR: 0,
      forearmRotL: 0,
      bodyTurn: 0,
      byView: {
        // En Frontal 0 ambos brazos parten detrás del torso (Under)
        fr: {
          armR: findUnderPose('Right', INTENT_KEYWORDS.rest),
          armL: findUnderPose('Left', INTENT_KEYWORDS.rest),
          forearmRotR: 0,
          forearmRotL: 0,
          bodyTurn: 0,
        },
        // En 3/4: brazo lejano (R) Under, brazo cercano (L) Over
        q3: {
          armR: findUnderPose('Right', INTENT_KEYWORDS.rest),
          armL: findOverPose('Left', INTENT_KEYWORDS.rest),
          forearmRotR: 0,
          forearmRotL: 0,
          bodyTurn: 0,
        },
      },
      allowedViews: allViews,
      aiUsageHint: 'Postura base relajada para escucha, transición o diálogo neutro.',
    },
  ];

  // Solo incluir posturas predefinidas respaldadas por capas reales de brazo en el .PSD.
  if (hasAnyArmLayer) {
    const palmR = findRealArmPose('Right', STRICT_PALM_RX, 'Behind', 'palm', true);
    const palmL = findRealArmPose('Left', STRICT_PALM_RX, 'Front', 'palm');
    const palmRUnder = findRealArmPose('Right', STRICT_PALM_RX, 'Behind', 'palm', true);
    const palmLUnder = findRealArmPose('Left', STRICT_PALM_RX, 'Behind', 'palm');
    const palmLOver = findRealArmPose('Left', STRICT_PALM_RX, 'Front', 'palm');
    if (palmR || palmL) {
      presets.push({
        id: 'pose_palm_up_present',
        name: 'Palma Abierta / Explicar',
        category: 'open',
        isBuiltIn: true,
        armR: palmR?.id || resolveArmPoseForIntent(caps, 'Right', 'rest', undefined, 'q3'),
        armL: palmL?.id || resolveArmPoseForIntent(caps, 'Left', 'rest', undefined, 'q3'),
        handR: findHand('Right', /(open|palm|present)/i),
        handL: findHand('Left', /(open|palm|present)/i),
        forearmRotR: -8,
        forearmRotL: 8,
        bodyTurn: 0.15,
        byView: {
          fr: {
            armR: palmRUnder?.id || findUnderPose('Right', INTENT_KEYWORDS.rest),
            armL: palmLUnder?.id || findUnderPose('Left', INTENT_KEYWORDS.rest),
            forearmRotR: -8,
            forearmRotL: 8,
            bodyTurn: 0,
          },
          q3: {
            armR: palmRUnder?.id || findUnderPose('Right', INTENT_KEYWORDS.rest),
            armL: palmLOver?.id || findOverPose('Left', INTENT_KEYWORDS.rest),
            forearmRotR: -8,
            forearmRotL: 8,
            bodyTurn: 0.15,
          },
        },
        allowedViews: safeViews,
        aiUsageHint: 'Explicar una idea, ofrecer un argumento o responder con apertura.',
      });
    }

    const waistR = findRealArmPose('Right', STRICT_WAIST_RX, 'Behind', undefined, true);
    const waistL = findRealArmPose('Left', STRICT_WAIST_RX, 'Front');
    if (waistR || waistL) {
      const useRight = Boolean(waistR);
      presets.push({
        id: 'pose_waist_confident',
        name: 'Mano en Cintura',
        category: 'confident',
        isBuiltIn: true,
        armR: useRight
          ? waistR!.id
          : resolveArmPoseForIntent(caps, 'Right', 'rest', undefined, 'q3'),
        armL: useRight
          ? resolveArmPoseForIntent(caps, 'Left', 'rest', undefined, 'q3')
          : waistL!.id,
        handR: findHand('Right', /(fist|hip|waist|closed)/i),
        forearmRotR: 0,
        forearmRotL: 0,
        bodyTurn: 0.25,
        byView: {
          fr: {
            armR: useRight
              ? findRealArmPose('Right', STRICT_WAIST_RX, 'Behind', undefined, true)?.id || waistR!.id
              : findUnderPose('Right', INTENT_KEYWORDS.rest),
            armL: useRight
              ? findUnderPose('Left', INTENT_KEYWORDS.rest)
              : findRealArmPose('Left', STRICT_WAIST_RX, 'Behind')?.id || waistL!.id,
            forearmRotR: 0,
            forearmRotL: 0,
            bodyTurn: 0,
          },
          q3: {
            armR: useRight
              ? findRealArmPose('Right', STRICT_WAIST_RX, 'Behind', undefined, true)?.id || waistR!.id
              : findUnderPose('Right', INTENT_KEYWORDS.rest),
            armL: useRight
              ? findOverPose('Left', INTENT_KEYWORDS.rest)
              : findRealArmPose('Left', STRICT_WAIST_RX, 'Front')?.id || waistL!.id,
            forearmRotR: 0,
            forearmRotL: 0,
            bodyTurn: 0.25,
          },
        },
        allowedViews: safeViews,
        aiUsageHint: 'Actitud segura, desafío elegante, orgullo o pausa con carácter.',
      });
    }

    const pointR = findRealArmPose('Right', STRICT_POINT_RX, 'Behind', 'point', true);
    const pointL = findRealArmPose('Left', STRICT_POINT_RX, 'Front', 'point');
    if (pointR || pointL) {
      const useRight = Boolean(pointR);
      presets.push({
        id: 'pose_point_assertive',
        name: 'Señalar / Énfasis',
        category: 'assertive',
        isBuiltIn: true,
        armR: useRight
          ? pointR!.id
          : resolveArmPoseForIntent(caps, 'Right', 'palm', undefined, 'q3'),
        armL: useRight
          ? resolveArmPoseForIntent(caps, 'Left', 'palm', undefined, 'q3')
          : pointL!.id,
        handR: findHand('Right', /(point|index|finger)/i),
        forearmRotR: -12,
        forearmRotL: 0,
        bodyTurn: 0.35,
        byView: {
          fr: {
            armR: useRight
              ? findRealArmPose('Right', STRICT_POINT_RX, 'Behind', 'point')?.id || pointR!.id
              : findUnderPose('Right', INTENT_KEYWORDS.rest),
            armL: useRight
              ? findUnderPose('Left', INTENT_KEYWORDS.rest)
              : findRealArmPose('Left', STRICT_POINT_RX, 'Behind', 'point')?.id || pointL!.id,
            forearmRotR: -12,
            forearmRotL: 0,
            bodyTurn: 0,
          },
          q3: {
            armR: useRight
              ? findRealArmPose('Right', STRICT_POINT_RX, 'Behind', 'point', true)?.id || pointR!.id
              : findUnderPose('Right', INTENT_KEYWORDS.palm),
            armL: useRight
              ? findOverPose('Left', INTENT_KEYWORDS.palm)
              : findRealArmPose('Left', STRICT_POINT_RX, 'Front', 'point')?.id || pointL!.id,
            forearmRotR: -12,
            forearmRotL: 0,
            bodyTurn: 0.35,
          },
        },
        allowedViews: safeViews,
        aiUsageHint: 'Remarcar una acusación, dato clave o clímax verbal.',
      });
    }

    const crossR = findRealArmPose('Right', STRICT_CROSSED_RX);
    const crossL = findRealArmPose('Left', STRICT_CROSSED_RX);
    if (crossR && crossL) {
      presets.push({
        id: 'pose_crossed_defensive',
        name: 'Brazos Cruzados / Pecho',
        category: 'defensive',
        isBuiltIn: true,
        armR: crossR.id,
        armL: crossL.id,
        bodyTurn: -0.15,
        allowedViews: safeViews.filter((v) => v !== 'profile'),
        aiUsageHint: 'Desacuerdo, sospecha, cierre emocional o sarcasmo contenido.',
      });
    }

    const behindR = findRealArmPose('Right', STRICT_BEHIND_RX, 'Behind');
    const behindL = findRealArmPose('Left', STRICT_BEHIND_RX, 'Behind');
    if (behindR && behindL) {
      presets.push({
        id: 'pose_behind_back',
        name: 'Manos a la Espalda',
        category: 'closed',
        isBuiltIn: true,
        armR: behindR.id,
        armL: behindL.id,
        bodyTurn: 0,
        allowedViews: allViews,
        aiUsageHint: 'Calma formal, caminata tranquila, ocultamiento o escucha atenta.',
      });
    }
  }

  // Solo si el rig tiene brazos divididos (brazo + antebrazo), ofrecer postura con codo articulado.
  if (caps?.hasSplitArmsRight || caps?.hasSplitArmsLeft) {
    presets.push({
      id: 'pose_split_expressive',
      name: 'Brazo articulado (codo)',
      category: 'open',
      isBuiltIn: true,
      armR:
        resolveSplitArmPoseId(caps, 'Right', undefined, 'Behind', 'q3') ||
        resolveArmPoseForIntent(caps, 'Right', 'palm', undefined, 'q3'),
      armL:
        resolveSplitArmPoseId(caps, 'Left', undefined, 'Front', 'q3') ||
        resolveArmPoseForIntent(caps, 'Left', 'rest', undefined, 'q3'),
      handR: findHand('Right', /(open|palm)/i),
      handL: findHand('Left', /(relax|open)/i),
      forearmRotR: -14,
      forearmRotL: 6,
      bodyTurn: 0.2,
      allowedViews: safeViews,
      aiUsageHint: 'Usa capas separadas de brazo y antebrazo para rotar el codo libremente.',
    });
  }

  return presets;
}

export function resolveBodyPosesForRig(
  rigDef: RigDefinition | undefined,
  caps: RigCapabilities | undefined
): BodyPosePreset[] {
  const defaults = buildDefaultBodyPoses(caps);
  const custom = rigDef?.bodyPoses || [];
  if (custom.length === 0) return defaults;
  const byId = new Map<string, BodyPosePreset>();
  for (const d of defaults) byId.set(d.id, d);
  for (const c of custom) byId.set(c.id, c);
  return Array.from(byId.values());
}

export function resolveBodyPoseForView(
  pose: BodyPosePreset,
  view: CharacterView
): BodyPoseViewOverride & { armR: string; armL: string } {
  const ov = pose.byView?.[view];
  return {
    armR: ov?.armR ?? pose.armR,
    armL: ov?.armL ?? pose.armL,
    forearmRotR: ov?.forearmRotR ?? pose.forearmRotR ?? 0,
    forearmRotL: ov?.forearmRotL ?? pose.forearmRotL ?? 0,
    handR: ov?.handR !== undefined ? ov.handR : pose.handR,
    handL: ov?.handL !== undefined ? ov.handL : pose.handL,
    bodyTurn: ov?.bodyTurn ?? pose.bodyTurn,
    bodyDy: ov?.bodyDy ?? pose.bodyDy,
    bodySquashX: ov?.bodySquashX ?? pose.bodySquashX,
    bodySquashY: ov?.bodySquashY ?? pose.bodySquashY,
    legsMode: ov?.legsMode ?? pose.legsMode,
  };
}

export function bodyPoseToExpressionPatch(
  pose: BodyPosePreset,
  caps: RigCapabilities | undefined,
  rigDef?: RigDefinition,
  view: CharacterView = 'q3'
): Partial<ExpressionState> {
  const resolved = resolveBodyPoseForView(pose, view);
  const armR = resolveArmPoseForView(caps, 'Right', resolved.armR, view);
  const armL = resolveArmPoseForView(caps, 'Left', resolved.armL, view);

  const armRInfo = caps?.armPosesRight.find((a) => a.id === armR);
  const armLInfo = caps?.armPosesLeft.find((a) => a.id === armL);

  const ruleR = resolveArmEffectiveRule(
    rigDef,
    view,
    armR,
    armRInfo?.forearmPath,
    inferArmBasePass(armR, armRInfo?.pass),
    view === 'back34' || view === 'back0',
    false,
    armRInfo?.upperArmPath,
    'Right',
    armRInfo?.label
  );
  const ruleL = resolveArmEffectiveRule(
    rigDef,
    view,
    armL,
    armLInfo?.forearmPath,
    inferArmBasePass(armL, armLInfo?.pass),
    view === 'back34' || view === 'back0',
    false,
    armLInfo?.upperArmPath,
    'Left',
    armLInfo?.label
  );

  return {
    armR,
    armL,
    forearmRotR: clampForearmRotation(resolved.forearmRotR ?? 0, ruleR),
    forearmRotL: clampForearmRotation(resolved.forearmRotL ?? 0, ruleL),
    ...(resolved.handR !== undefined && (caps?.handsRight.length ?? 0) > 0
      ? { handR: resolved.handR }
      : {}),
    ...(resolved.handL !== undefined && (caps?.handsLeft.length ?? 0) > 0
      ? { handL: resolved.handL }
      : {}),
    ...(typeof resolved.bodyTurn === 'number' ? { bodyTurn: resolved.bodyTurn } : {}),
    ...(typeof resolved.bodyDy === 'number' ? { bodyDy: resolved.bodyDy } : {}),
    ...(typeof resolved.bodySquashX === 'number' ? { bodySquashX: resolved.bodySquashX } : {}),
    ...(typeof resolved.bodySquashY === 'number' ? { bodySquashY: resolved.bodySquashY } : {}),
    ...(resolved.legsMode ? { legsMode: resolved.legsMode } : {}),
  };
}

export type ArmSemanticTag =
  | 'rest'
  | 'palm'
  | 'point'
  | 'waist'
  | 'crossed'
  | 'behind'
  | 'wave'
  | 'think'
  | 'pocket'
  | 'shrug';

export const ARM_SEMANTIC_KEYWORDS: Record<ArmSemanticTag, RegExp> = {
  rest: /(rest|reposo|descanso|\bdown\b|0°|0deg|\b0\b|neutral|relax|relajad|idle|suelto|bajo)/i,
  palm: /(palm|palma|\bopen\b|abiert|45°|45deg|bent-45|present|explic|explain|ofrec|offer)/i,
  point: EXPLICIT_POINT_KEYWORD_RX,
  waist: /(waist|cintura|hip|cadera|on-waist|jarra|jarras)/i,
  crossed: /(cross|cruz|chest|pecho|folded|defensiv|cerrad)/i,
  behind: /(behind-back|behind_back|behindback|espalda|atras|atrás|ocult)/i,
  wave: /(wave|salud|hola|\bhi\b|hello|bye|adiós|adios|desped)/i,
  think: /(think|pensar|pensat|chin|barbilla|ment[oó]n|duda|hmm|razon)/i,
  pocket: /(pocket|bolsillo|casual)/i,
  shrug: /(shrug|encog|idk|ni\s?idea|hombros)/i,
};

const EXPRESSIVE_SEMANTIC_ORDER: readonly ArmSemanticTag[] = [
  'wave',
  'think',
  'waist',
  'crossed',
  'behind',
  'shrug',
  'pocket',
  'palm',
  'point',
  'rest',
];

/**
 * Extracts bilingual (ES/EN) semantic tags directly from a real discovered PSD arm pose's
 * id, label, and leaf layer names without structural parent-folder pollution.
 */
export function detectArmPoseSemanticTags(
  pose: Pick<DiscoveredArmPose, 'id' | 'label' | 'layerPaths' | 'intent'>
): ArmSemanticTag[] {
  const tags = new Set<ArmSemanticTag>();
  if (pose.intent && STANDARD_ARM_INTENTS.includes(pose.intent)) {
    tags.add(pose.intent);
  }
  const haystack = buildArmPoseSemanticText(pose);
  for (const tag of EXPRESSIVE_SEMANTIC_ORDER) {
    if (tag === 'point' && tags.has('palm') && !/(point|señal|seña|finger|dedo|index|índice|indice)/i.test(haystack)) {
      continue;
    }
    if (ARM_SEMANTIC_KEYWORDS[tag].test(haystack)) {
      tags.add(tag);
    }
  }
  if (!tags.has('point') && !tags.has('palm') && /\bup\b/i.test(haystack)) {
    tags.add('point');
  }
  return Array.from(tags);
}

/**
 * Detects mirrored non-neutral arm symmetry ("twinning") such as both arms pointing
 * or both hands presenting identically, which reads mechanically in 2D cutout animation.
 * Resting, crossed, behind-back, and shrug poses are excluded because symmetry is intentional there,
 * and if either arm's primary posture is neutral/resting it is never considered twinned.
 */
export function isTwinnedArmPose(
  caps: RigCapabilities | undefined,
  armRId: string | undefined,
  armLId: string | undefined
): boolean {
  if (!caps || !armRId || !armLId) return false;
  const poseR = caps.armPosesRight.find((p) => p.id === armRId);
  const poseL = caps.armPosesLeft.find((p) => p.id === armLId);
  if (!poseR || !poseL) return false;

  const tagsR = detectArmPoseSemanticTags(poseR);
  const tagsL = detectArmPoseSemanticTags(poseL);
  if (tagsR.length === 0 || tagsL.length === 0) return false;

  const symmetricAllowed = new Set<ArmSemanticTag>(['rest', 'crossed', 'behind', 'shrug']);
  const primaryR = tagsR[0];
  const primaryL = tagsL[0];
  if (!primaryR || !primaryL) return false;
  if (symmetricAllowed.has(primaryR) || symmetricAllowed.has(primaryL)) {
    return false;
  }

  return primaryR === primaryL;
}

/**
 * Selects a real, view-valid arm pair directly from the PSD's discovered layers using
 * bilingual ES/EN semantic preferences, breaking mirrored twinning when an off-hand
 * resting or contrasting pose exists.
 */
export function pickContextualBodyArmPair(opts: {
  caps: RigCapabilities | undefined;
  view: CharacterView;
  preferredTags: readonly ArmSemanticTag[];
  prevArmR?: string;
  prevArmL?: string;
  preferAsymmetry?: boolean;
}): { armR?: string; armL?: string } {
  const { caps, view, preferredTags, preferAsymmetry = true } = opts;
  if (!caps) return {};

  const poolR = filterArmPosesForView(caps, 'Right', view);
  const poolL = filterArmPosesForView(caps, 'Left', view);
  const listR = poolR.length > 0 || view === 'q3' ? poolR : caps.armPosesRight;
  const listL = poolL.length > 0 ? poolL : caps.armPosesLeft;

  const pickByTags = (
    list: DiscoveredArmPose[],
    tags: readonly ArmSemanticTag[]
  ): DiscoveredArmPose | undefined => {
    for (const tag of tags) {
      const hit = list.find((p) => detectArmPoseSemanticTags(p).includes(tag));
      if (hit) return hit;
    }
    return undefined;
  };

  const restR = pickByTags(listR, ['rest', 'pocket', 'behind']);
  const restL = pickByTags(listL, ['rest', 'pocket', 'behind']);
  const primaryR = pickByTags(listR, preferredTags);
  const primaryL = pickByTags(listL, preferredTags);

  // Symmetric intentional poses (rest, crossed, behind, shrug)
  const leadTag = preferredTags[0];
  const allowSymmetric =
    leadTag === 'rest' ||
    leadTag === 'crossed' ||
    leadTag === 'behind' ||
    leadTag === 'shrug';

  if (allowSymmetric) {
    const r = primaryR || restR || listR[0];
    const l = primaryL || restL || listL[0];
    return { armR: r?.id, armL: l?.id };
  }

  let chosenR = primaryR || restR || listR[0];
  let chosenL = primaryL || restL || listL[0];

  // Break mirrored twinning on expressive beats when a resting/contrasting off-hand exists
  if (preferAsymmetry && chosenR && chosenL && isTwinnedArmPose(caps, chosenR.id, chosenL.id)) {
    const altOffhand =
      restL && restL.id !== chosenL.id
        ? 'Left'
        : restR && restR.id !== chosenR.id
          ? 'Right'
          : null;
    if (altOffhand === 'Left' && restL) {
      chosenL = restL;
    } else if (altOffhand === 'Right' && restR) {
      chosenR = restR;
    } else if (view === 'q3' && restR) {
      // In 3/4 keep foreground (Left) expressive and calm background (Right)
      chosenR = restR;
    } else if (restL) {
      chosenL = restL;
    }
  }

  return { armR: chosenR?.id, armL: chosenL?.id };
}
