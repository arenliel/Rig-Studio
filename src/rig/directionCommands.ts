import { resolveBodyPosesForRig } from './armResolver';
import {
  filterSupportedAnimatedGestures,
  getAnimatedGestureDurationSec,
} from './animatedGestures';
import { getVariantCustomNote } from './morphologySemantics';
import type { GestureAction } from './sceneDirector';
import type {
  AnimatedGesturePreset,
  ReactionFlag,
  RigAssetBundle,
} from '../types/rig';

export type DirectionCommandCategory =
  | 'movimiento'
  | 'gesto_taller'
  | 'expresion'
  | 'variante';

export interface DirectionCommandItem {
  /** Human-readable command handle inserted after "@" (lowercase, hyphenated, ASCII slug). */
  slug: string;
  /** Token including leading "@". */
  token: string;
  /** Human-readable Spanish title shown in the picker. */
  label: string;
  /** Quiet one-line secondary description shown after "·". */
  meta: string;
  category: DirectionCommandCategory;
  /** Extra search terms (accent-insensitive). */
  keywords: string[];
  /** Structured directive sent to /api/scene/direct so AI resolves exact IDs/axes. */
  directive: {
    token: string;
    category: DirectionCommandCategory;
    label: string;
    targetType:
      | 'axis'
      | 'accent'
      | 'animated_gesture'
      | 'gesture'
      | 'body_pose'
      | 'mouth_chart'
      | 'rest_mouth'
      | 'eye_state'
      | 'blink_eye_state'
      | 'brow_state'
      | 'pupil'
      | 'tears'
      | 'reaction'
      | 'view';
    targetId: string;
    axisPatch?: Record<string, number>;
    note?: string;
  };
}

export const DIRECTION_COMMAND_CATEGORY_LABELS: Record<
  'all' | DirectionCommandCategory,
  string
> = {
  all: 'Todo',
  movimiento: 'Movimientos',
  gesto_taller: 'Gestos del Taller',
  expresion: 'Expresiones',
  variante: 'Variantes',
};

const REACTION_HUMAN_LABELS: Record<ReactionFlag, { slug: string; label: string; meta: string }> = {
  blush: { slug: 'rubor', label: 'Rubor', meta: 'Reacción facial · Mejillas sonrojadas' },
  foreheadShadow: {
    slug: 'sombra-frente',
    label: 'Sombra en la frente',
    meta: 'Reacción facial · Tensión o incomodidad',
  },
  sweatDrop: {
    slug: 'gota-sudor',
    label: 'Gota de sudor',
    meta: 'Reacción facial · Nervios o vergüenza',
  },
  angerVein: {
    slug: 'vena-enojo',
    label: 'Vena de enojo',
    meta: 'Reacción facial · Irritación o furia',
  },
};

const VIEW_HUMAN_LABELS: Record<string, { slug: string; label: string; meta: string }> = {
  fr: { slug: 'vista-frontal', label: 'Vista frontal', meta: 'Ángulo de cámara · Frente (0)' },
  q3: { slug: 'vista-tres-cuartos', label: 'Vista 3/4', meta: 'Ángulo de cámara · Tres cuartos' },
  profile: { slug: 'vista-perfil', label: 'Vista perfil', meta: 'Ángulo de cámara · Perfil lateral' },
  back34: {
    slug: 'vista-espalda-34',
    label: 'Vista espalda 3/4',
    meta: 'Ángulo de cámara · Trasera tres cuartos',
  },
  back0: { slug: 'vista-espalda', label: 'Vista de espaldas', meta: 'Ángulo de cámara · Trasera' },
};

export function normalizeCommandText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function slugifyCommand(input: string): string {
  return normalizeCommandText(input)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
}

/**
 * Builds the dynamic @-command catalog from the active rig's REAL capabilities,
 * Studio movement axes, base expressions/body poses, and Workshop animated gestures.
 */
export function buildDirectionCommandCatalog(
  bundle: RigAssetBundle,
  gestures: GestureAction[],
  animatedGestures: AnimatedGesturePreset[]
): DirectionCommandItem[] {
  const caps = bundle.capabilities;
  const rigDef = bundle.rigDefinition;
  const items: DirectionCommandItem[] = [];
  const usedSlugs = new Set<string>();

  const pushUnique = (item: Omit<DirectionCommandItem, 'slug' | 'token' | 'directive'> & {
    preferredSlug: string;
    directive: Omit<DirectionCommandItem['directive'], 'token'>;
  }) => {
    const base = slugifyCommand(item.preferredSlug) || 'comando';
    let slug = base;
    let suffix = 2;
    while (usedSlugs.has(slug)) {
      slug = `${base}-${suffix++}`;
    }
    usedSlugs.add(slug);
    const token = `@${slug}`;
    items.push({
      slug,
      token,
      label: item.label,
      meta: item.meta,
      category: item.category,
      keywords: item.keywords,
      directive: {
        ...item.directive,
        token,
      },
    });
  };

  // 1. Studio movements (human-friendly Spanish labels grounded in real rig axes)
  const movementDefs: Array<{
    slug: string;
    label: string;
    meta: string;
    keywords: string[];
    targetType: DirectionCommandItem['directive']['targetType'];
    targetId: string;
    axisPatch?: Record<string, number>;
    note?: string;
    enabled?: boolean;
  }> = [
    {
      slug: 'inclinacion-adelante',
      label: 'Inclinación adelante',
      meta: 'Torso · Inclinar cuerpo hacia adelante (bodyPitch +)',
      keywords: ['pitch', 'torso', 'cuerpo', 'reverencia', 'enfasis', 'adelante', 'lean'],
      targetType: 'axis',
      targetId: 'bodyPitch',
      axisPatch: { bodyPitch: 0.45 },
    },
    {
      slug: 'inclinacion-atras',
      label: 'Inclinación atrás',
      meta: 'Torso · Recargar cuerpo hacia atrás (bodyPitch −)',
      keywords: ['pitch', 'torso', 'cuerpo', 'atras', 'sorpresa', 'sobresalto', 'lean back'],
      targetType: 'axis',
      targetId: 'bodyPitch',
      axisPatch: { bodyPitch: -0.45 },
    },
    {
      slug: 'ladeo-cabeza',
      label: 'Ladeo de cabeza',
      meta: 'Cabeza · Inclinación lateral derecha (headRoll +)',
      keywords: ['roll', 'ladear', 'duda', 'curiosidad', 'inclinacion lateral', 'tilt'],
      targetType: 'axis',
      targetId: 'headRoll',
      axisPatch: { headRoll: 0.45 },
    },
    {
      slug: 'ladeo-cabeza-izq',
      label: 'Ladeo de cabeza izquierda',
      meta: 'Cabeza · Inclinación lateral izquierda (headRoll −)',
      keywords: ['roll', 'ladear', 'izquierda', 'duda', 'tilt'],
      targetType: 'axis',
      targetId: 'headRoll',
      axisPatch: { headRoll: -0.45 },
    },
    {
      slug: 'ladeo-torso',
      label: 'Ladeo de torso',
      meta: 'Torso · Balanceo lateral desde cintura (bodyRoll)',
      keywords: ['roll', 'cintura', 'cadera', 'balanceo', 'ladear torso', 'sway'],
      targetType: 'axis',
      targetId: 'bodyRoll',
      axisPatch: { bodyRoll: 0.3 },
    },
    {
      slug: 'giro-cabeza-der',
      label: 'Giro de cabeza derecha',
      meta: 'Cabeza · Giro horizontal derecha (headYaw +)',
      keywords: ['yaw', 'girar', 'cabeza', 'derecha', 'voltear'],
      targetType: 'axis',
      targetId: 'headYaw',
      axisPatch: { headYaw: 0.45 },
    },
    {
      slug: 'giro-cabeza-izq',
      label: 'Giro de cabeza izquierda',
      meta: 'Cabeza · Giro horizontal izquierda (headYaw −)',
      keywords: ['yaw', 'girar', 'cabeza', 'izquierda', 'voltear'],
      targetType: 'axis',
      targetId: 'headYaw',
      axisPatch: { headYaw: -0.45 },
    },
    {
      slug: 'giro-torso-der',
      label: 'Giro de torso derecha',
      meta: 'Torso · Giro horizontal derecha (bodyTurn +)',
      keywords: ['yaw', 'torso', 'cuerpo', 'girar', 'derecha'],
      targetType: 'axis',
      targetId: 'bodyTurn',
      axisPatch: { bodyTurn: 0.4 },
    },
    {
      slug: 'giro-torso-izq',
      label: 'Giro de torso izquierda',
      meta: 'Torso · Giro horizontal izquierda (bodyTurn −)',
      keywords: ['yaw', 'torso', 'cuerpo', 'girar', 'izquierda'],
      targetType: 'axis',
      targetId: 'bodyTurn',
      axisPatch: { bodyTurn: -0.4 },
    },
    {
      slug: 'cabeza-arriba',
      label: 'Cabeza arriba',
      meta: 'Cabeza · Mirar/levantar mentón arriba (headPitch −)',
      keywords: ['pitch', 'arriba', 'levantar cabeza', 'orgullo'],
      targetType: 'axis',
      targetId: 'headPitch',
      axisPatch: { headPitch: -0.4 },
    },
    {
      slug: 'cabeza-abajo',
      label: 'Cabeza abajo',
      meta: 'Cabeza · Bajar mentón (headPitch +)',
      keywords: ['pitch', 'abajo', 'bajar cabeza', 'tristeza', 'desanimo'],
      targetType: 'axis',
      targetId: 'headPitch',
      axisPatch: { headPitch: 0.4 },
    },
    {
      slug: 'mirada-camara',
      label: 'Mirada a cámara',
      meta: 'Pupilas · Contacto visual directo (gx: 0, gy: 0)',
      keywords: ['ojos', 'pupilas', 'camara', 'contacto visual', 'remate'],
      targetType: 'axis',
      targetId: 'gaze',
      axisPatch: { gx: 0, gy: 0 },
      enabled: caps.hasSeparatePupils || (caps.pupilTypes && caps.pupilTypes.length > 0),
    },
    {
      slug: 'mirada-arriba',
      label: 'Mirada arriba',
      meta: 'Pupilas · Pensando o recordando (gy −)',
      keywords: ['ojos', 'pupilas', 'arriba', 'pensar'],
      targetType: 'axis',
      targetId: 'gaze',
      axisPatch: { gx: 3, gy: -6 },
      enabled: caps.hasSeparatePupils || (caps.pupilTypes && caps.pupilTypes.length > 0),
    },
    {
      slug: 'mirada-lado',
      label: 'Mirada de lado',
      meta: 'Pupilas · Desvío lateral escéptico (gx)',
      keywords: ['ojos', 'pupilas', 'lado', 'sospecha', 'evadir'],
      targetType: 'axis',
      targetId: 'gaze',
      axisPatch: { gx: 7, gy: 0 },
      enabled: caps.hasSeparatePupils || (caps.pupilTypes && caps.pupilTypes.length > 0),
    },
    {
      slug: 'sacudida-camara',
      label: 'Sacudida de cámara',
      meta: 'Acento · Sacudida breve de impacto (cam_shake)',
      keywords: ['camara', 'shake', 'temblor', 'sacudir', 'golpe', 'acento'],
      targetType: 'accent',
      targetId: 'cam_shake',
      note: 'Dispara un acento cam_shake en el instante o pico indicado.',
    },
    {
      slug: 'golpe-fuerte',
      label: 'Golpe fuerte / Explosión',
      meta: 'Acento · Sacudida intensa + destello (cam_shake_heavy)',
      keywords: ['explosion', 'impacto', 'golpe', 'sacudida', 'fuerte', 'shake', 'boom'],
      targetType: 'accent',
      targetId: 'cam_shake_heavy',
      note: 'Dispara un acento cam_shake_heavy para golpes fuertes, caídas o explosiones.',
    },
    {
      slug: 'impacto-bn',
      label: 'Impacto B/N',
      meta: 'Acento · Flash invertido de impacto (impact_bw)',
      keywords: ['impacto', 'flash', 'blanco y negro', 'comic', 'golpe'],
      targetType: 'accent',
      targetId: 'impact_bw',
    },
    {
      slug: 'zoom-golpe',
      label: 'Zoom de golpe',
      meta: 'Acento · Empujón rápido de zoom (cam_zoom_pop)',
      keywords: ['zoom', 'camara', 'golpe', 'remate', 'punch'],
      targetType: 'accent',
      targetId: 'cam_zoom_pop',
    },
    {
      slug: 'salto',
      label: 'Salto',
      meta: 'Acento · Salto en el sitio con squash/stretch (jump_pop)',
      keywords: ['saltar', 'salto', 'brinco', 'jump', 'squash'],
      targetType: 'accent',
      targetId: 'jump_pop',
    },
  ];

  for (const m of movementDefs) {
    if (m.enabled === false) continue;
    pushUnique({
      preferredSlug: m.slug,
      label: m.label,
      meta: m.meta,
      category: 'movimiento',
      keywords: m.keywords,
      directive: {
        category: 'movimiento',
        label: m.label,
        targetType: m.targetType,
        targetId: m.targetId,
        ...(m.axisPatch ? { axisPatch: m.axisPatch } : {}),
        ...(m.note ? { note: m.note } : {}),
      },
    });
  }

  for (const v of caps.detectedViews || ['fr', 'q3']) {
    const info = VIEW_HUMAN_LABELS[v];
    if (!info) continue;
    pushUnique({
      preferredSlug: info.slug,
      label: info.label,
      meta: info.meta,
      category: 'movimiento',
      keywords: ['vista', 'angulo', 'camara', v, info.label],
      directive: {
        category: 'movimiento',
        label: info.label,
        targetType: 'view',
        targetId: v,
      },
    });
  }

  // 2. Workshop animated gestures (built-in + custom supported by this rig)
  const supportedAnimated = filterSupportedAnimatedGestures(animatedGestures, caps, bundle.nodes);
  for (const ag of supportedAnimated) {
    const dur = getAnimatedGestureDurationSec(ag).toFixed(1);
    const mouthInfo =
      ag.mouthMode === 'none'
        ? 'Sin interrumpir voz'
        : ag.mouthMode === 'silence_only'
          ? 'Boca en pausas'
          : 'Reemplaza boca';
    pushUnique({
      preferredSlug: ag.name,
      label: ag.name,
      meta: `${ag.category} · ${dur}s · ${mouthInfo}`,
      category: 'gesto_taller',
      keywords: [ag.id, ag.category, ag.description, 'taller', 'ciclo', 'animado'],
      directive: {
        category: 'gesto_taller',
        label: ag.name,
        targetType: 'animated_gesture',
        targetId: ag.id,
        note: ag.description,
      },
    });
  }

  // 3. Base expressions & body poses
  for (const g of gestures) {
    pushUnique({
      preferredSlug: `exp-${g.name}`,
      label: g.name,
      meta: `Expresión · ${g.category}`,
      category: 'expresion',
      keywords: [g.id, g.name, g.category, g.description],
      directive: {
        category: 'expresion',
        label: g.name,
        targetType: 'gesture',
        targetId: g.id,
        note: g.description,
      },
    });
  }

  const bodyPoses = resolveBodyPosesForRig(rigDef, caps);
  for (const bp of bodyPoses) {
    pushUnique({
      preferredSlug: `pose-${bp.name}`,
      label: bp.name,
      meta: `Postura corporal · ${bp.category}`,
      category: 'expresion',
      keywords: [bp.id, bp.name, bp.category, bp.aiUsageHint],
      directive: {
        category: 'expresion',
        label: bp.name,
        targetType: 'body_pose',
        targetId: bp.id,
        note: bp.aiUsageHint,
      },
    });
  }

  // 4. Drawn rig variants (mouth charts, resting mouths, eyes, closed eyes, brows, pupils, tears, reactions)
  for (const mc of caps.mouthCharts || []) {
    const customNote = getVariantCustomNote(rigDef, 'mouthCharts', mc);
    pushUnique({
      preferredSlug: `boca-${mc}`,
      label: `Boca: ${mc}`,
      meta: customNote ? `Mouth chart · ${customNote}` : 'Mouth chart de habla',
      category: 'variante',
      keywords: ['boca', 'mouth', 'chart', mc, customNote || ''],
      directive: {
        category: 'variante',
        label: `Boca: ${mc}`,
        targetType: 'mouth_chart',
        targetId: mc,
        ...(customNote ? { note: customNote } : {}),
      },
    });
  }

  for (const rm of caps.restingMouths || []) {
    const customNote = getVariantCustomNote(rigDef, 'restingMouths', rm);
    pushUnique({
      preferredSlug: `reposo-${rm}`,
      label: `Reposo: ${rm}`,
      meta: customNote ? `Boca en reposo · ${customNote}` : 'Boca en reposo',
      category: 'variante',
      keywords: ['boca', 'reposo', 'rest', rm, customNote || ''],
      directive: {
        category: 'variante',
        label: `Reposo: ${rm}`,
        targetType: 'rest_mouth',
        targetId: rm,
        ...(customNote ? { note: customNote } : {}),
      },
    });
  }

  for (const es of caps.eyeStates || []) {
    const isClosed = (caps.closedEyeStates || []).includes(es);
    const customNote = getVariantCustomNote(rigDef, 'eyeStates', es);
    pushUnique({
      preferredSlug: isClosed ? `parpadeo-${es}` : `ojos-${es}`,
      label: isClosed ? `Parpadeo / Ojos: ${es}` : `Ojos: ${es}`,
      meta: customNote
        ? `${isClosed ? 'Ojo cerrado' : 'Forma de ojo'} · ${customNote}`
        : isClosed
          ? 'Ojo cerrado / variante de parpadeo'
          : 'Forma de ojo',
      category: 'variante',
      keywords: ['ojos', 'eye', isClosed ? 'parpadeo' : '', es, customNote || ''].filter(Boolean),
      directive: {
        category: 'variante',
        label: `Ojos: ${es}`,
        targetType: isClosed ? 'blink_eye_state' : 'eye_state',
        targetId: es,
        ...(customNote ? { note: customNote } : {}),
      },
    });
  }

  for (const bs of caps.browStates || []) {
    const customNote = getVariantCustomNote(rigDef, 'browStates', bs);
    pushUnique({
      preferredSlug: `cejas-${bs}`,
      label: `Cejas: ${bs}`,
      meta: customNote ? `Ceja · ${customNote}` : 'Forma de ceja',
      category: 'variante',
      keywords: ['cejas', 'brow', bs, customNote || ''],
      directive: {
        category: 'variante',
        label: `Cejas: ${bs}`,
        targetType: 'brow_state',
        targetId: bs,
        ...(customNote ? { note: customNote } : {}),
      },
    });
  }

  for (const pt of caps.pupilTypes || []) {
    pushUnique({
      preferredSlug: `pupila-${pt}`,
      label: `Pupila: ${pt}`,
      meta: 'Tipo de pupila',
      category: 'variante',
      keywords: ['pupila', 'pupil', 'ojos', pt],
      directive: {
        category: 'variante',
        label: `Pupila: ${pt}`,
        targetType: 'pupil',
        targetId: pt,
      },
    });
  }

  if (caps.hasSmallTears) {
    pushUnique({
      preferredSlug: 'lagrimas-pequenas',
      label: 'Lágrimas pequeñas',
      meta: 'Ojos · Emoción contenida',
      category: 'variante',
      keywords: ['lagrimas', 'tears', 'llorar', 'small'],
      directive: {
        category: 'variante',
        label: 'Lágrimas pequeñas',
        targetType: 'tears',
        targetId: 'small',
      },
    });
  }
  if (caps.hasBigTears) {
    pushUnique({
      preferredSlug: 'lagrimas-grandes',
      label: 'Lágrimas grandes',
      meta: 'Ojos · Llanto abierto',
      category: 'variante',
      keywords: ['lagrimas', 'tears', 'llorar', 'big'],
      directive: {
        category: 'variante',
        label: 'Lágrimas grandes',
        targetType: 'tears',
        targetId: 'big',
      },
    });
  }

  for (const rx of caps.reactions || []) {
    const info = REACTION_HUMAN_LABELS[rx];
    if (!info) continue;
    pushUnique({
      preferredSlug: info.slug,
      label: info.label,
      meta: info.meta,
      category: 'variante',
      keywords: ['reaccion', 'efecto', rx, info.label],
      directive: {
        category: 'variante',
        label: info.label,
        targetType: 'reaction',
        targetId: rx,
      },
    });
  }

  return items;
}

/**
 * Filters commands by optional category and accent-insensitive search query.
 */
export function filterDirectionCommands(
  catalog: DirectionCommandItem[],
  query: string,
  category: 'all' | DirectionCommandCategory = 'all'
): DirectionCommandItem[] {
  const normQ = normalizeCommandText(query).replace(/[-_:/]+/g, ' ').replace(/\s+/g, ' ').trim();
  return catalog.filter((item) => {
    if (category !== 'all' && item.category !== category) return false;
    if (!normQ) return true;
    const haystack = normalizeCommandText(
      `${item.slug} ${item.label} ${item.meta} ${item.keywords.join(' ')}`
    )
      .replace(/[-_:/]+/g, ' ')
      .replace(/\s+/g, ' ');
    return haystack.includes(normQ);
  });
}

/**
 * Finds the active "@query" token immediately preceding the cursor position.
 */
export function extractActiveMention(
  text: string,
  cursorPos: number
): { start: number; end: number; query: string } | null {
  const safeCursor = Math.max(0, Math.min(text.length, cursorPos));
  const before = text.slice(0, safeCursor);
  const match = before.match(/(?:^|\s)@([^\s@]*)$/);
  if (!match) return null;
  const query = match[1] ?? '';
  const start = safeCursor - query.length - 1;
  return { start, end: safeCursor, query };
}

/**
 * Resolves all valid @commands written inside an instruction string into structured directives.
 */
export function resolveExplicitDirectives(
  instruction: string,
  catalog: DirectionCommandItem[]
): DirectionCommandItem['directive'][] {
  const matches = instruction.match(/@[a-zA-Z0-9_-]+/g);
  if (!matches || matches.length === 0) return [];
  const byToken = new Map(catalog.map((item) => [item.token.toLowerCase(), item.directive]));
  const seen = new Set<string>();
  const resolved: DirectionCommandItem['directive'][] = [];
  for (const rawTok of matches) {
    const key = rawTok.toLowerCase();
    if (seen.has(key)) continue;
    const hit = byToken.get(key);
    if (hit) {
      seen.add(key);
      resolved.push(hit);
    }
  }
  return resolved;
}
