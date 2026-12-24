import { normalizeToken } from './nomenclature';
import type {
  EyeState,
  MouthChartId,
  PupilChoice,
  RigCapabilities,
  RigDefinition,
  TearLevel,
  VariantNoteCategory,
} from '../types/rig';

export type DramaticContext =
  | 'shout'
  | 'surprise'
  | 'shock'
  | 'angry'
  | 'cold_angry'
  | 'tense'
  | 'effort'
  | 'disgust'
  | 'ok_resigned'
  | 'bored'
  | 'indifferent'
  | 'sad'
  | 'skeptical'
  | 'ironic'
  | 'smirk'
  | 'happy'
  | 'playful'
  | 'curious'
  | 'calm'
  | 'relieved'
  | 'cringe';

export interface MorphologyProfile {
  id: string;
  label: string;
  rx: RegExp;
  contexts: DramaticContext[];
  hint: string;
}

/**
 * Matches a requested variant token against the rig's available variant list
 * ignoring case, hyphens, underscores, spaces, and accents.
 */
export function findMatchingVariantToken<T extends string>(
  available: readonly T[] | undefined,
  requested: string | undefined
): T | undefined {
  if (!available || available.length === 0 || !requested) return undefined;
  const trimmed = requested.trim();
  if (!trimmed) return undefined;
  const exact = available.find((item) => item === trimmed);
  if (exact) return exact;
  const normReq = normalizeToken(trimmed);
  const byNorm = available.find((item) => normalizeToken(item) === normReq);
  if (byNorm) return byNorm;
  const compactReq = normReq.replace(/-/g, '');
  return available.find((item) => normalizeToken(item).replace(/-/g, '') === compactReq);
}

/**
 * Matches an eye variant name against available states, also handling closed-eye
 * morphological equivalents like `Tight-Closed` <-> `Tightly-Closed` and `Soft-Closed` <-> `Softly-Closed`.
 */
export function findMatchingEyeVariant<T extends string>(
  available: readonly T[] | undefined,
  requested: string | undefined
): T | undefined {
  const direct = findMatchingVariantToken(available, requested);
  if (direct || !available || available.length === 0 || !requested) return direct;
  const n = normalizeToken(requested);
  if (n.includes('tight') && n.includes('clos')) {
    return available.find((c) => {
      const nc = normalizeToken(c);
      return nc.includes('tight') && nc.includes('clos');
    });
  }
  if ((n.includes('soft') || n.includes('gentle')) && n.includes('clos')) {
    return available.find((c) => {
      const nc = normalizeToken(c);
      return (nc.includes('soft') || nc.includes('gentle')) && nc.includes('clos');
    });
  }
  if (n === 'closed' || n === 'blink') {
    return available.find((c) => normalizeToken(c) === 'closed');
  }
  return undefined;
}

/**
 * Reads an optional user-authored AI usage note from `rigDef.variantAiNotes`,
 * matching either the exact variant key or its normalized token.
 */
export function getVariantCustomNote(
  rigDef: RigDefinition | undefined,
  category: VariantNoteCategory,
  variantName: string
): string | undefined {
  const bucket = rigDef?.variantAiNotes?.[category];
  if (!bucket) return undefined;
  const direct = bucket[variantName];
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const normTarget = normalizeToken(variantName);
  for (const [k, v] of Object.entries(bucket)) {
    if (typeof v === 'string' && v.trim() && normalizeToken(k) === normTarget) {
      return v.trim();
    }
  }
  return undefined;
}

/**
 * Morphology-first mouth profiles.
 * Describes what the mouth *looks like* and the wide range of dramatic contexts
 * it naturally serves — works for neutral names (Wide-open, Downward, teeth, Smirk, Neutral)
 * as well as classic emotion names (Angry, Happy, Disgust, Clenched).
 */
export const MOUTH_MORPHOLOGY_PROFILES: MorphologyProfile[] = [
  {
    id: 'wide_open',
    label: 'Wide-open / Boca muy abierta',
    rx: /wide[-_\s]?open|jaw[-_\s]?drop|gasp|scream|shout|shock|surpris|grit|yell|open[-_\s]?o/i,
    contexts: ['shout', 'surprise', 'shock', 'angry', 'happy'],
    hint: 'Boca muy abierta: sirve para gritos, enojo explosivo, sorpresa, susto, asco fuerte o emoción/risa intensa.',
  },
  {
    id: 'downward',
    label: 'Downward / Comisuras hacia abajo',
    rx: /downward|downturn|frown|pout|disgust|sad|cry|asco|trist|melancol|grimace/i,
    contexts: ['disgust', 'ok_resigned', 'bored', 'indifferent', 'sad', 'skeptical'],
    hint: 'Comisuras hacia abajo: sirve para asco, conformidad ("ok/bueno ya"), aburrimiento, indiferencia, escepticismo o tristeza.',
  },
  {
    id: 'teeth',
    label: 'Teeth / Dientes pegados o apretados',
    rx: /teeth|clench|grit|strain|nervous|apretad|tension|cringe|bared/i,
    contexts: ['tense', 'angry', 'cold_angry', 'effort', 'cringe', 'ironic', 'skeptical'],
    hint: 'Habla con dientes pegados/apretados: sirve para rabia contenida, tensión, incomodidad, esfuerzo físico, sarcasmo o risa apretada.',
  },
  {
    id: 'smirk',
    label: 'Smirk / Sonrisa ladeada',
    rx: /smirk|smile|grin|happy|joy|alegr|sonris|playful|mock|cocky/i,
    contexts: ['smirk', 'happy', 'playful', 'ironic', 'skeptical', 'relieved'],
    hint: 'Sonrisa/media sonrisa: sirve para confianza, ironía, burla ligera, complicidad, picardía o buen humor.',
  },
  {
    id: 'whistle_small',
    label: 'Small O / Silbido / Susurro',
    rx: /whistl|mutter|mumbl|whisper|o[-_\s]?mouth|small[-_\s]?open|oh/i,
    contexts: ['curious', 'surprise', 'playful', 'indifferent'],
    hint: 'Boca pequeña o en "O": sirve para duda, sorpresa leve, murmullo o actitud casual.',
  },
  {
    id: 'angry_classic',
    label: 'Angry / Furia (clásico)',
    rx: /angry|rage|fury|furia|rabia/i,
    contexts: ['angry', 'shout', 'cold_angry', 'tense'],
    hint: 'Boca de furia clásica: ideal para reclamos, gritos y confrontación intensa.',
  },
  {
    id: 'neutral',
    label: 'Neutral / Neutro',
    rx: /neutral|neutro|closed[-_\s]?lower[-_\s]?lip|rest|base|calm/i,
    contexts: ['calm', 'curious', 'indifferent', 'bored', 'ok_resigned', 'relieved'],
    hint: 'Boca neutra: ideal para conversación normal, preguntas serenas, tono muerto (deadpan) o calma.',
  },
];

/**
 * Morphology-first eye profiles.
 * Describes eyelid/pupil geometry rather than locking an eye shape to one emotion.
 */
export const EYE_MORPHOLOGY_PROFILES: MorphologyProfile[] = [
  {
    id: 'wide_open',
    label: 'Wide-Open / Ojos muy abiertos',
    rx: /wide[-_\s]?open|shock|surpris/i,
    contexts: ['surprise', 'shock', 'shout', 'angry', 'happy'],
    hint: 'Ojos muy abiertos: sorpresa, susto, alerta, furia explosiva o entusiasmo súbito.',
  },
  {
    id: 'thin_narrowed',
    label: 'Thin-Narrowed / Pupilas delgadas',
    rx: /thin[-_\s]?narrow/i,
    contexts: ['shock', 'cold_angry', 'tense', 'disgust', 'cringe'],
    hint: 'Ojos entrecerrados con pupila delgada: shock helado, rabia fría, tensión máxima o rechazo intenso.',
  },
  {
    id: 'narrowed',
    label: 'Narrowed / Entrecerrados',
    rx: /narrow|squint|glare/i,
    contexts: ['skeptical', 'angry', 'cold_angry', 'tense', 'disgust', 'ironic'],
    hint: 'Ojos entrecerrados: sospecha, escepticismo, enojo enfocado, ironía o desagrado.',
  },
  {
    id: 'lower_lifted',
    label: 'Lower-Lifted / Párpado inferior elevado',
    rx: /lower[-_\s]?lift|happy[-_\s]?lid/i,
    contexts: ['smirk', 'happy', 'playful', 'ironic', 'skeptical', 'disgust'],
    hint: 'Párpado inferior elevado: sonrisa genuina, malicia, complicidad, sarcasmo o desconfianza sutil.',
  },
  {
    id: 'upper_closed',
    label: 'Upper-Closed / Párpado superior caído',
    rx: /upper[-_\s]?clos|half[-_\s]?clos|semi[-_\s]?clos|droop|sleepy/i,
    contexts: ['bored', 'indifferent', 'ok_resigned', 'calm', 'ironic', 'smirk'],
    hint: 'Párpado superior caído: aburrimiento, indiferencia, resignación ("ok"), superioridad, calma o cansancio.',
  },
  {
    id: 'tight_closed',
    label: 'Tightly-Closed / Cerrados con fuerza',
    rx: /tight(ly)?[-_\s]?clos|squeeze|wince/i,
    contexts: ['shout', 'effort', 'cringe', 'tense', 'happy', 'disgust'],
    hint: 'Ojos apretados: grito, esfuerzo, vergüenza, asco fuerte, incomodidad o risa intensa.',
  },
  {
    id: 'softly_closed',
    label: 'Softly-Closed / Cerrados suavemente',
    rx: /soft(ly)?[-_\s]?clos|gentle/i,
    contexts: ['sad', 'relieved', 'calm', 'ok_resigned', 'bored'],
    hint: 'Ojos cerrados suave: alivio, suspiro, tristeza serena, calma o conformidad.',
  },
  {
    id: 'closed',
    label: 'Closed / Cerrados',
    rx: /^closed$|\bclosed\b|cerrad/i,
    contexts: ['calm', 'sad', 'ok_resigned', 'bored', 'indifferent', 'relieved'],
    hint: 'Ojos cerrados neutros: parpadeo estándar, pausa reflexiva, cansancio o resignación.',
  },
  {
    id: 'open_neutral',
    label: 'Open / Neutral',
    rx: /^open$|^neutral$|\bopen\b|\bneutral\b/i,
    contexts: ['calm', 'curious', 'happy', 'skeptical', 'angry'],
    hint: 'Ojos abiertos naturales: conversación base, escucha activa o curiosidad.',
  },
];

/**
 * Morphology-first brow profiles.
 */
export const BROW_MORPHOLOGY_PROFILES: MorphologyProfile[] = [
  {
    id: 'furrowed_frown',
    label: 'Furrowed-Frown / Fruncida intensa',
    rx: /furrow.*frown|intense[-_\s]?angry|deep[-_\s]?furrow/i,
    contexts: ['angry', 'shout', 'cold_angry', 'tense', 'disgust'],
    hint: 'Ceja muy fruncida hacia abajo: furia, reclamo intenso, asco marcado o esfuerzo extremo.',
  },
  {
    id: 'furrowed',
    label: 'Furrowed / Fruncida',
    rx: /furrow|knit|frown|scowl/i,
    contexts: ['angry', 'skeptical', 'tense', 'cringe', 'effort'],
    hint: 'Ceja fruncida: enojo contenido, concentración, sospecha o molestia.',
  },
  {
    id: 'downward',
    label: 'Downward / Inclinación triste o preocupada',
    rx: /downward|sad|worry|worried|droop|pity/i,
    contexts: ['sad', 'ok_resigned', 'relieved', 'cringe', 'indifferent'],
    hint: 'Ceja inclinada hacia afuera/abajo: tristeza, preocupación, súplica, culpa o resignación.',
  },
  {
    id: 'upward',
    label: 'Upward / Arqueada / Elevada en pico',
    rx: /upward|arch|cock|skeptic/i,
    contexts: ['curious', 'skeptical', 'smirk', 'ironic', 'playful'],
    hint: 'Ceja arqueada: duda, ironía, coqueteo, reto o curiosidad puntual.',
  },
  {
    id: 'raised',
    label: 'Raised / Alzada por sorpresa',
    rx: /rais|high|surpris|shock/i,
    contexts: ['surprise', 'shock', 'happy', 'curious', 'playful'],
    hint: 'Ceja muy alzada: sorpresa, asombro, entusiasmo o incredulidad abierta.',
  },
  {
    id: 'neutral',
    label: 'Neutral / Relajada',
    rx: /^neutral$|^normal$|^base$|^calm$/i,
    contexts: ['calm', 'indifferent', 'bored', 'relieved'],
    hint: 'Ceja neutra relajada: conversación normal, escucha o calma.',
  },
];

export interface MorphologyDescriptor {
  id: string;
  contexts: DramaticContext[];
  hint: string;
  customNote?: string;
}

export function describeMouthMorphology(name: string, customNote?: string): MorphologyDescriptor {
  const note = customNote?.trim() || undefined;
  for (const p of MOUTH_MORPHOLOGY_PROFILES) {
    if (p.rx.test(name)) {
      return {
        id: name,
        contexts: p.contexts,
        hint: note ? `${note} (${p.hint})` : p.hint,
        ...(note ? { customNote: note } : {}),
      };
    }
  }
  return {
    id: name,
    contexts: ['calm'],
    hint:
      note ||
      `Boca personalizada "${name}": úsala cuando su forma visual coincida con la intención del diálogo.`,
    ...(note ? { customNote: note } : {}),
  };
}

export function describeEyeMorphology(name: string, customNote?: string): MorphologyDescriptor {
  const note = customNote?.trim() || undefined;
  for (const p of EYE_MORPHOLOGY_PROFILES) {
    if (p.rx.test(name)) {
      return {
        id: name,
        contexts: p.contexts,
        hint: note ? `${note} (${p.hint})` : p.hint,
        ...(note ? { customNote: note } : {}),
      };
    }
  }
  return {
    id: name,
    contexts: ['calm'],
    hint:
      note ||
      `Ojo personalizado "${name}": úsalo cuando su apertura/párpado coincida con la intención del beat.`,
    ...(note ? { customNote: note } : {}),
  };
}

export function describeBrowMorphology(name: string, customNote?: string): MorphologyDescriptor {
  const note = customNote?.trim() || undefined;
  for (const p of BROW_MORPHOLOGY_PROFILES) {
    if (p.rx.test(name)) {
      return {
        id: name,
        contexts: p.contexts,
        hint: note ? `${note} (${p.hint})` : p.hint,
        ...(note ? { customNote: note } : {}),
      };
    }
  }
  return {
    id: name,
    contexts: ['calm'],
    hint:
      note ||
      `Ceja personalizada "${name}": úsala cuando su inclinación refuerce el subtexto del beat.`,
    ...(note ? { customNote: note } : {}),
  };
}

const CONTEXT_MOUTH_PRIORITY: Record<DramaticContext, RegExp[]> = {
  shout: [/wide[-_\s]?open|jaw[-_\s]?drop|angry|rage|fury|shout/i, /teeth|clench/i],
  surprise: [/wide[-_\s]?open|jaw[-_\s]?drop|shock|surpris/i, /neutral|neutro/i],
  shock: [/wide[-_\s]?open|jaw[-_\s]?drop|shock/i, /teeth|clench/i],
  angry: [/angry|rage|fury/i, /wide[-_\s]?open/i, /teeth|clench/i, /downward|downturn|frown/i],
  cold_angry: [/teeth|clench/i, /downward|downturn|frown/i, /angry/i],
  tense: [/teeth|clench|nervous/i, /downward|downturn/i, /wide[-_\s]?open/i],
  effort: [/teeth|clench|strain/i, /wide[-_\s]?open/i],
  cringe: [/teeth|clench/i, /downward|downturn|disgust/i],
  disgust: [/downward|downturn|disgust|frown/i, /teeth|clench/i, /wide[-_\s]?open/i],
  ok_resigned: [/downward|downturn|pout/i, /neutral|neutro/i],
  bored: [/downward|downturn|pout/i, /neutral|neutro/i],
  indifferent: [/neutral|neutro/i, /downward|downturn|pout/i],
  sad: [/downward|downturn|sad|frown|pout/i, /neutral|neutro/i],
  skeptical: [/downward|downturn/i, /neutral|neutro/i, /smirk/i],
  ironic: [/smirk/i, /downward|downturn/i, /neutral|neutro/i],
  smirk: [/smirk|smile|grin/i, /neutral|neutro/i],
  happy: [/smirk|smile|happy|joy/i, /wide[-_\s]?open/i, /neutral|neutro/i],
  playful: [/smirk|smile|grin/i, /wide[-_\s]?open/i, /neutral|neutro/i],
  curious: [/neutral|neutro/i, /downward|downturn/i],
  calm: [/neutral|neutro/i],
  relieved: [/neutral|neutro/i, /smirk|smile/i],
};

const CONTEXT_EYE_PRIORITY: Record<DramaticContext, RegExp[]> = {
  shout: [/wide[-_\s]?open/i, /tight(ly)?[-_\s]?clos/i, /narrow/i],
  surprise: [/wide[-_\s]?open/i, /open|neutral/i],
  shock: [/thin[-_\s]?narrow/i, /wide[-_\s]?open/i],
  angry: [/narrow(?!.*thin)|squint/i, /wide[-_\s]?open/i, /thin[-_\s]?narrow/i],
  cold_angry: [/thin[-_\s]?narrow/i, /narrow/i, /upper[-_\s]?clos/i],
  tense: [/thin[-_\s]?narrow/i, /narrow/i, /wide[-_\s]?open/i],
  effort: [/tight(ly)?[-_\s]?clos/i, /narrow/i],
  cringe: [/tight(ly)?[-_\s]?clos/i, /thin[-_\s]?narrow/i, /narrow/i],
  disgust: [/narrow/i, /upper[-_\s]?clos/i, /lower[-_\s]?lift/i, /tight(ly)?[-_\s]?clos/i],
  ok_resigned: [/upper[-_\s]?clos/i, /soft(ly)?[-_\s]?clos/i, /closed/i, /lower[-_\s]?lift/i],
  bored: [/upper[-_\s]?clos/i, /half[-_\s]?clos/i, /closed/i],
  indifferent: [/upper[-_\s]?clos/i, /half[-_\s]?clos/i, /open|neutral/i],
  sad: [/soft(ly)?[-_\s]?clos/i, /upper[-_\s]?clos/i, /closed/i, /open|neutral/i],
  skeptical: [/narrow/i, /lower[-_\s]?lift/i, /upper[-_\s]?clos/i],
  ironic: [/lower[-_\s]?lift/i, /upper[-_\s]?clos/i, /narrow/i],
  smirk: [/lower[-_\s]?lift/i, /upper[-_\s]?clos/i, /narrow/i],
  happy: [/lower[-_\s]?lift/i, /open|neutral/i, /tight(ly)?[-_\s]?clos/i],
  playful: [/lower[-_\s]?lift/i, /open|neutral/i],
  curious: [/open|neutral/i, /wide[-_\s]?open/i, /lower[-_\s]?lift/i],
  calm: [/open|neutral/i, /soft(ly)?[-_\s]?clos/i],
  relieved: [/soft(ly)?[-_\s]?clos/i, /lower[-_\s]?lift/i, /open|neutral/i],
};

/**
 * Picks a mouth chart from the character's REAL available list using
 * morphology-first priority with balanced anti-repeat variation across beats.
 */
export function pickContextualMouthChart(
  availableCharts: MouthChartId[],
  context: DramaticContext,
  fallbackChart: MouthChartId,
  usedCharts?: Set<MouthChartId>,
  recentChart?: MouthChartId
): MouthChartId {
  if (availableCharts.length === 0) return fallbackChart;
  const prefs = CONTEXT_MOUTH_PRIORITY[context] || CONTEXT_MOUTH_PRIORITY.calm;
  const candidates: MouthChartId[] = [];
  for (const rx of prefs) {
    for (const ch of availableCharts) {
      if (rx.test(ch) && !candidates.includes(ch)) {
        candidates.push(ch);
      }
    }
  }
  if (candidates.length === 0) {
    const fallbackMatched = findMatchingVariantToken(availableCharts, fallbackChart);
    if (fallbackMatched) return fallbackMatched;
    return availableCharts[0];
  }
  // Keep calm/curious/indifferent/relieved grounded in their primary Neutral mouth
  // rather than artificially jumping into Smirk/Downward just to avoid repeating Neutral.
  const preservePrimaryNeutral =
    (context === 'calm' || context === 'curious' || context === 'indifferent' || context === 'relieved') &&
    /neutral|neutro/i.test(candidates[0]);
  if (!preservePrimaryNeutral) {
    if (usedCharts) {
      const unused = candidates.find((c) => !usedCharts.has(c) && c !== recentChart);
      if (unused) return unused;
      const anyUnused = candidates.find((c) => !usedCharts.has(c));
      if (anyUnused) return anyUnused;
    }
    if (recentChart && candidates[0] === recentChart && candidates.length > 1) {
      return candidates[1];
    }
  }
  return candidates[0];
}

/**
 * Picks an eye state from the character's REAL available eyeStates list using
 * eyelid/pupil morphology and optional anti-repeat variation.
 */
export function pickContextualEyeState(
  availableEyes: EyeState[],
  context: DramaticContext,
  usedEyes?: Set<EyeState>,
  recentEye?: EyeState
): EyeState | undefined {
  if (!availableEyes || availableEyes.length === 0) return undefined;
  const prefs = CONTEXT_EYE_PRIORITY[context] || CONTEXT_EYE_PRIORITY.calm;
  const candidates: EyeState[] = [];
  for (const rx of prefs) {
    for (const e of availableEyes) {
      if (rx.test(e) && !candidates.includes(e)) {
        candidates.push(e);
      }
    }
  }
  if (candidates.length === 0) return undefined;
  if (usedEyes) {
    const unused = candidates.find((c) => !usedEyes.has(c) && c !== recentEye);
    if (unused) return unused;
  }
  if (recentEye && candidates[0] === recentEye && candidates.length > 1) {
    return candidates[1];
  }
  return candidates[0];
}

/**
 * Selects the expressive closed-eye variant (Tight/Tightly-Closed, Softly-Closed, or Closed)
 * that fits the emotional context during a blink or pause accent.
 */
export function pickContextualClosedEyeForBlink(
  availableClosedEyes: readonly EyeState[],
  context: DramaticContext
): EyeState | undefined {
  if (!availableClosedEyes || availableClosedEyes.length === 0) return undefined;
  const findByRx = (rx: RegExp) => availableClosedEyes.find((e) => rx.test(e));

  if (
    context === 'shout' ||
    context === 'angry' ||
    context === 'effort' ||
    context === 'cringe' ||
    context === 'tense' ||
    context === 'disgust' ||
    context === 'shock'
  ) {
    return (
      findByRx(/tight(ly)?[-_\s]?clos|squeeze/i) ||
      findByRx(/^closed$|\bclosed\b/i) ||
      availableClosedEyes[0]
    );
  }

  if (
    context === 'sad' ||
    context === 'relieved' ||
    context === 'ok_resigned' ||
    context === 'bored' ||
    context === 'calm'
  ) {
    return (
      findByRx(/soft(ly)?[-_\s]?clos|gentle/i) ||
      findByRx(/^closed$|\bclosed\b/i) ||
      availableClosedEyes[0]
    );
  }

  return (
    findByRx(/^closed$|\bclosed\b/i) ||
    findByRx(/soft(ly)?[-_\s]?clos/i) ||
    availableClosedEyes[0]
  );
}

/**
 * Picks dynamic pupil gaze offsets (px, canvas coordinates) and camera contact moments.
 * `(0, 0)` locks direct eye contact with the camera on punchlines, accusations, or confessions.
 */
export function pickContextualGazeForBeat(
  context: DramaticContext,
  beatIndex: number,
  options?: { isPunchline?: boolean; isQuestion?: boolean; isListening?: boolean }
): { gx: number; gy: number; isCameraContact: boolean } {
  if (options?.isPunchline || context === 'angry' || context === 'cold_angry' || context === 'shout') {
    return { gx: 0, gy: 0, isCameraContact: true };
  }
  if (context === 'curious' || options?.isQuestion) {
    return beatIndex % 2 === 0
      ? { gx: 4, gy: -2, isCameraContact: false }
      : { gx: 0, gy: 0, isCameraContact: true };
  }
  if (context === 'sad' || context === 'ok_resigned' || context === 'cringe') {
    return { gx: beatIndex % 2 === 0 ? -5 : 4, gy: 4, isCameraContact: false };
  }
  if (context === 'skeptical' || context === 'ironic' || context === 'smirk') {
    return { gx: beatIndex % 2 === 0 ? -6 : 5, gy: -1, isCameraContact: false };
  }
  if (context === 'bored' || context === 'indifferent') {
    return { gx: 6, gy: -2, isCameraContact: false };
  }
  if (options?.isListening) {
    return { gx: 3, gy: -1, isCameraContact: false };
  }
  return { gx: 0, gy: 0, isCameraContact: true };
}

/**
 * Contextually chooses tear level (`none` | `small` | `big`) based on available rig layers and beat context.
 */
export function pickContextualTearsForBeat(
  caps: Pick<RigCapabilities, 'hasSmallTears' | 'hasBigTears'> | undefined,
  context: DramaticContext,
  intensity = 0.6
): TearLevel {
  const hasSmall = Boolean(caps?.hasSmallTears);
  const hasBig = Boolean(caps?.hasBigTears);
  if (!hasSmall && !hasBig) return 'none';

  if (context === 'sad' || context === 'cringe') {
    if (intensity >= 0.78 && hasBig) return 'big';
    if (hasSmall) return 'small';
    if (hasBig) return 'big';
  }
  if (context === 'shout' || context === 'shock') {
    if (intensity >= 0.88 && hasSmall) return 'small';
  }
  return 'none';
}

/**
 * Picks an expressive pupil style from rigCapabilities.pupilTypes (e.g., Narrow-Pupils for shock/cold_angry/tense,
 * Wide-Pupils for surprise/shout, standard Pupils otherwise).
 */
export function pickContextualPupilForBeat(
  availablePupils: readonly PupilChoice[] | undefined,
  context: DramaticContext
): PupilChoice | undefined {
  if (!availablePupils || availablePupils.length <= 1) return undefined;
  const findByRx = (rx: RegExp) => availablePupils.find((p) => rx.test(normalizeToken(p)));
  if (context === 'shock' || context === 'cold_angry') {
    return (
      findByRx(/narrow-pupil|pinpoint/) ||
      findByRx(/^pupils?$/)
    );
  }
  if (context === 'surprise' || context === 'shout') {
    return findByRx(/wide-pupil/) || findByRx(/narrow-pupil/) || findByRx(/^pupils?$/);
  }
  if (context === 'tense' || context === 'cringe') {
    return findByRx(/narrow-pupil/) || findByRx(/^pupils?$/);
  }
  return findByRx(/^pupils?$/) || availablePupils[0];
}

/**
 * Picks a contextual brow shape from rigCapabilities.browStates matching the dramatic subtext.
 */
export function pickContextualBrowForBeat(
  availableBrows: readonly string[] | undefined,
  context: DramaticContext
): string | undefined {
  if (!availableBrows || availableBrows.length === 0) return undefined;
  const findByRx = (rx: RegExp) => availableBrows.find((b) => rx.test(normalizeToken(b)));
  if (context === 'angry' || context === 'shout' || context === 'cold_angry' || context === 'disgust') {
    return findByRx(/furrow.*frown/) || findByRx(/furrow|knit|scowl/) || findByRx(/downward/);
  }
  if (context === 'tense' || context === 'effort' || context === 'cringe') {
    return findByRx(/furrow/) || findByRx(/downward/);
  }
  if (context === 'surprise' || context === 'shock') {
    return findByRx(/rais|high|surpris|shock/) || findByRx(/upward/);
  }
  if (context === 'curious' || context === 'skeptical' || context === 'ironic' || context === 'smirk') {
    return findByRx(/upward|arch/) || findByRx(/rais/);
  }
  if (context === 'sad' || context === 'ok_resigned') {
    return findByRx(/downward|sad|worry/) || findByRx(/neutral/);
  }
  return findByRx(/^neutral$|^normal$/) || availableBrows[0];
}

export interface PupilGuidanceItem {
  id: PupilChoice;
  hint: string;
}

export function buildMorphologyGuidanceForAi(
  caps: RigCapabilities,
  rigDef?: RigDefinition
): {
  mouthCharts: MorphologyDescriptor[];
  restingMouths: MorphologyDescriptor[];
  eyeStates: MorphologyDescriptor[];
  browStates: MorphologyDescriptor[];
  pupilTypes: PupilGuidanceItem[];
  tears: { available: TearLevel[]; hint: string };
  closedEyeBlinkNuances: { available: EyeState[]; hint: string };
} {
  const pupilTypes: PupilGuidanceItem[] = (caps.pupilTypes || []).map((p) => {
    const n = normalizeToken(p);
    let hint = `Pupila "${p}": forma alternativa disponible en el ojo.`;
    if (n === 'pupils') {
      hint = 'Pupila estándar: expresión cotidiana, conversación y mirada firme.';
    } else if (n === 'thin-pupils') {
      hint = 'Pupila fina/chica: sorpresa aguda, susto, alerta o impacto súbito.';
    } else if (n === 'thin-pupils-2') {
      hint = 'Pupila muy reducida/afilada: shock helado, rabia fría o tensión extrema.';
    }
    return { id: p, hint };
  });

  const tearLevels: TearLevel[] = ['none'];
  if (caps.hasSmallTears) tearLevels.push('small');
  if (caps.hasBigTears) tearLevels.push('big');

  return {
    mouthCharts: (caps.mouthCharts || []).map((id) =>
      describeMouthMorphology(id, getVariantCustomNote(rigDef, 'mouthCharts', id))
    ),
    restingMouths: (caps.restingMouths || []).map((id) =>
      describeMouthMorphology(id, getVariantCustomNote(rigDef, 'restingMouths', id))
    ),
    eyeStates: (caps.eyeStates || []).map((id) =>
      describeEyeMorphology(id, getVariantCustomNote(rigDef, 'eyeStates', id))
    ),
    browStates: (caps.browStates || []).map((id) =>
      describeBrowMorphology(id, getVariantCustomNote(rigDef, 'browStates', id))
    ),
    pupilTypes,
    tears: {
      available: tearLevels,
      hint:
        tearLevels.length > 1
          ? 'Lágrimas disponibles: "small" para tristeza contenida, emoción al límite o risa intensa; "big" para llanto o drama abierto; "none" en estado seco.'
          : 'Sin capas de lágrimas detectadas en este rig.',
    },
    closedEyeBlinkNuances: {
      available: caps.closedEyeStates || [],
      hint:
        (caps.closedEyeStates || []).length > 1
          ? 'Variantes de ojos cerrados para beats y `accents[].blinkEyeState`: usa Softly-Closed en suspiro/alivio/tristeza suave, Tight-Closed/Tightly-Closed en esfuerzo/grito/asco/vergüenza, y Closed en parpadeos neutros.'
          : 'Usa el estado cerrado disponible tanto en beats expresivos como en parpadeos.',
    },
  };
}
