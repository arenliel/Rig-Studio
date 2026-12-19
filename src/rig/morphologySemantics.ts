import type { EyeState, MouthChartId, RigCapabilities } from '../types/rig';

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
 * Morphology-first mouth profiles.
 * Describes what the mouth *looks like* and the wide range of dramatic contexts
 * it naturally serves — works for neutral names (Wide Open, Downward, Teeth)
 * as well as classic emotion names (Angry, Happy, Disgust).
 */
export const MOUTH_MORPHOLOGY_PROFILES: MorphologyProfile[] = [
  {
    id: 'wide_open',
    label: 'Wide Open / Boca muy abierta',
    rx: /wide[-_\s]?open|jaw[-_\s]?drop|gasp|scream|shout|shock|surpris|grit/i,
    contexts: ['shout', 'surprise', 'shock', 'angry', 'happy'],
    hint: 'Boca muy abierta: sirve para gritos, enojo explosivo, sorpresa, susto o emoción/risa fuerte.',
  },
  {
    id: 'downward',
    label: 'Downward / Comisuras hacia abajo',
    rx: /downward|downturn|frown|pout|disgust|sad|cry|asco|trist|melancol/i,
    contexts: ['disgust', 'ok_resigned', 'bored', 'indifferent', 'sad', 'skeptical'],
    hint: 'Comisuras hacia abajo: sirve para asco, conformidad ("ok/bueno ya"), aburrimiento, indiferencia, escepticismo o tristeza contenida.',
  },
  {
    id: 'teeth',
    label: 'Teeth / Dientes pegados o apretados',
    rx: /teeth|clench|grit|strain|nervous|apretad|tension|cringe/i,
    contexts: ['tense', 'angry', 'cold_angry', 'effort', 'cringe', 'ironic', 'skeptical'],
    hint: 'Habla con dientes pegados/apretados: sirve para rabia contenida, tensión, incomodidad, esfuerzo, sarcasmo o risa apretada.',
  },
  {
    id: 'smirk',
    label: 'Smirk / Sonrisa ladeada',
    rx: /smirk|smile|grin|happy|joy|alegr|sonris|playful|mock/i,
    contexts: ['smirk', 'happy', 'playful', 'ironic', 'skeptical', 'relieved'],
    hint: 'Sonrisa/media sonrisa: sirve para confianza, ironía, burla ligera, complicidad o buen humor.',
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
    rx: /neutral|neutro|closed[-_\s]?lower[-_\s]?lip|rest|base/i,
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
    label: 'Wide Open / Ojos muy abiertos',
    rx: /wide[-_\s]?open|shock|surpris/i,
    contexts: ['surprise', 'shock', 'shout', 'angry', 'happy'],
    hint: 'Ojos muy abiertos: sorpresa, susto, alerta, furia explosiva o entusiasmo súbito.',
  },
  {
    id: 'thin_narrowed',
    label: 'Thin Narrowed / Pupilas delgadas',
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
    label: 'Lower Lifted / Párpado inferior elevado',
    rx: /lower[-_\s]?lift|happy[-_\s]?lid/i,
    contexts: ['smirk', 'happy', 'playful', 'ironic', 'skeptical', 'disgust'],
    hint: 'Párpado inferior elevado: sonrisa genuina, malicia, complicidad, sarcasmo o desconfianza sutil.',
  },
  {
    id: 'upper_closed',
    label: 'Upper Closed / Párpado superior caído',
    rx: /upper[-_\s]?clos|half[-_\s]?clos|droop|sleepy/i,
    contexts: ['bored', 'indifferent', 'ok_resigned', 'calm', 'ironic', 'smirk'],
    hint: 'Párpado superior caído: aburrimiento, indiferencia, resignación ("ok"), superioridad, calma o cansancio.',
  },
  {
    id: 'tight_closed',
    label: 'Tight Closed / Cerrados con fuerza',
    rx: /tight[-_\s]?clos|squeeze/i,
    contexts: ['shout', 'effort', 'cringe', 'tense', 'happy', 'disgust'],
    hint: 'Ojos apretados: grito, esfuerzo, vergüenza, asco fuerte, incomodidad o risa apretada.',
  },
  {
    id: 'softly_closed',
    label: 'Softly Closed / Cerrados suavemente',
    rx: /soft(ly)?[-_\s]?clos|gentle/i,
    contexts: ['sad', 'relieved', 'calm', 'ok_resigned', 'bored'],
    hint: 'Ojos cerrados suave: alivio, suspiro, tristeza serena, calma o conformidad.',
  },
  {
    id: 'closed',
    label: 'Closed / Cerrados',
    rx: /^closed$|\bclosed\b/i,
    contexts: ['calm', 'sad', 'ok_resigned', 'bored', 'indifferent', 'relieved'],
    hint: 'Ojos cerrados neutros: parpadeo, pausa reflexiva, cansancio o resignación.',
  },
  {
    id: 'open_neutral',
    label: 'Open / Neutral',
    rx: /^open$|^neutral$|\bopen\b|\bneutral\b/i,
    contexts: ['calm', 'curious', 'happy', 'skeptical', 'angry'],
    hint: 'Ojos abiertos naturales: conversación base, escucha activa o curiosidad.',
  },
];

export interface MorphologyDescriptor {
  id: string;
  contexts: DramaticContext[];
  hint: string;
}

export function describeMouthMorphology(name: string): MorphologyDescriptor {
  for (const p of MOUTH_MORPHOLOGY_PROFILES) {
    if (p.rx.test(name)) {
      return { id: name, contexts: p.contexts, hint: p.hint };
    }
  }
  return {
    id: name,
    contexts: ['calm'],
    hint: `Boca personalizada "${name}": úsala cuando su forma visual coincida con la intención del diálogo.`,
  };
}

export function describeEyeMorphology(name: string): MorphologyDescriptor {
  for (const p of EYE_MORPHOLOGY_PROFILES) {
    if (p.rx.test(name)) {
      return { id: name, contexts: p.contexts, hint: p.hint };
    }
  }
  return {
    id: name,
    contexts: ['calm'],
    hint: `Ojo personalizado "${name}": úsalo cuando su apertura/párpado coincida con la intención del beat.`,
  };
}

const CONTEXT_MOUTH_PRIORITY: Record<DramaticContext, RegExp[]> = {
  shout: [/wide[-_\s]?open|jaw[-_\s]?drop|angry|rage|fury|shout/i, /teeth|clench/i],
  surprise: [/wide[-_\s]?open|jaw[-_\s]?drop|shock|surpris/i, /neutral|neutro/i],
  shock: [/wide[-_\s]?open|jaw[-_\s]?drop|shock/i, /teeth|clench/i],
  angry: [/angry|rage|fury/i, /teeth|clench/i, /wide[-_\s]?open/i, /downward|downturn|frown/i],
  cold_angry: [/teeth|clench/i, /downward|downturn|frown/i, /angry/i],
  tense: [/teeth|clench|nervous/i, /downward|downturn/i, /wide[-_\s]?open/i],
  effort: [/teeth|clench|strain/i, /wide[-_\s]?open/i],
  cringe: [/teeth|clench/i, /downward|downturn|disgust/i],
  disgust: [/downward|downturn|disgust|frown/i, /teeth|clench/i],
  ok_resigned: [/downward|downturn|pout/i, /neutral|neutro/i, /smirk/i],
  bored: [/downward|downturn|pout/i, /neutral|neutro/i],
  indifferent: [/neutral|neutro/i, /downward|downturn|pout/i],
  sad: [/downward|downturn|sad|frown|pout/i, /neutral|neutro/i],
  skeptical: [/downward|downturn/i, /smirk/i, /teeth|clench/i, /neutral|neutro/i],
  ironic: [/smirk/i, /teeth|clench/i, /downward|downturn/i],
  smirk: [/smirk|smile|grin/i, /neutral|neutro/i],
  happy: [/smirk|smile|happy|joy/i, /wide[-_\s]?open/i, /neutral|neutro/i],
  playful: [/smirk|smile|grin/i, /teeth/i, /neutral|neutro/i],
  curious: [/neutral|neutro/i, /smirk/i, /downward|downturn/i],
  calm: [/neutral|neutro/i, /smirk/i],
  relieved: [/neutral|neutro/i, /smirk|smile/i],
};

const CONTEXT_EYE_PRIORITY: Record<DramaticContext, RegExp[]> = {
  shout: [/wide[-_\s]?open/i, /tight[-_\s]?clos/i, /narrow/i],
  surprise: [/wide[-_\s]?open/i, /open|neutral/i],
  shock: [/thin[-_\s]?narrow/i, /wide[-_\s]?open/i],
  angry: [/narrow(?!.*thin)|squint/i, /wide[-_\s]?open/i, /thin[-_\s]?narrow/i],
  cold_angry: [/thin[-_\s]?narrow/i, /narrow/i, /upper[-_\s]?clos/i],
  tense: [/thin[-_\s]?narrow/i, /narrow/i, /wide[-_\s]?open/i],
  effort: [/tight[-_\s]?clos/i, /narrow/i],
  cringe: [/tight[-_\s]?clos/i, /thin[-_\s]?narrow/i, /narrow/i],
  disgust: [/narrow/i, /upper[-_\s]?clos/i, /lower[-_\s]?lift/i, /tight[-_\s]?clos/i],
  ok_resigned: [/upper[-_\s]?clos/i, /soft(ly)?[-_\s]?clos/i, /closed/i, /lower[-_\s]?lift/i],
  bored: [/upper[-_\s]?clos/i, /half[-_\s]?clos/i, /closed/i],
  indifferent: [/upper[-_\s]?clos/i, /half[-_\s]?clos/i, /open|neutral/i],
  sad: [/soft(ly)?[-_\s]?clos/i, /upper[-_\s]?clos/i, /closed/i, /open|neutral/i],
  skeptical: [/narrow/i, /lower[-_\s]?lift/i, /upper[-_\s]?clos/i],
  ironic: [/lower[-_\s]?lift/i, /upper[-_\s]?clos/i, /narrow/i],
  smirk: [/lower[-_\s]?lift/i, /upper[-_\s]?clos/i, /narrow/i],
  happy: [/lower[-_\s]?lift/i, /open|neutral/i, /tight[-_\s]?clos/i],
  playful: [/lower[-_\s]?lift/i, /open|neutral/i],
  curious: [/open|neutral/i, /wide[-_\s]?open/i, /lower[-_\s]?lift/i],
  calm: [/open|neutral/i, /soft(ly)?[-_\s]?clos/i],
  relieved: [/soft(ly)?[-_\s]?clos/i, /lower[-_\s]?lift/i, /open|neutral/i],
};

/**
 * Picks a mouth chart from the character's REAL available list using
 * morphology-first priority, allowing variety across beats (e.g. alternating
 * Wide Open / Teeth / Downward when multiple shapes fit the scene).
 */
export function pickContextualMouthChart(
  availableCharts: MouthChartId[],
  context: DramaticContext,
  fallbackChart: MouthChartId,
  usedCharts?: Set<MouthChartId>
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
  if (candidates.length === 0) return fallbackChart;
  if (usedCharts) {
    const unused = candidates.find((c) => !usedCharts.has(c));
    if (unused) return unused;
  }
  return candidates[0];
}

/**
 * Picks an eye state from the character's REAL available eyeStates list using
 * eyelid/pupil morphology (e.g. Lower Lifted, Upper Closed, Thin Narrowed,
 * Tight Closed, Softly Closed, Wide Open). Returns undefined when no special
 * match is needed so the base gesture eye stays intact.
 */
export function pickContextualEyeState(
  availableEyes: EyeState[],
  context: DramaticContext
): EyeState | undefined {
  if (!availableEyes || availableEyes.length === 0) return undefined;
  const prefs = CONTEXT_EYE_PRIORITY[context] || CONTEXT_EYE_PRIORITY.calm;
  for (const rx of prefs) {
    const match = availableEyes.find((e) => rx.test(e));
    if (match) return match;
  }
  return undefined;
}

/**
 * Builds compact, rig-specific morphological guidance for the AI context package
 * so Gemini (or any external AI) understands neutral names like "Wide Open",
 * "Downward", "Teeth", "Lower Lifted", "Upper Closed", "Thin Narrowed", etc.
 */
export function buildMorphologyGuidanceForAi(caps: RigCapabilities): {
  mouthCharts: MorphologyDescriptor[];
  restingMouths: MorphologyDescriptor[];
  eyeStates: MorphologyDescriptor[];
} {
  return {
    mouthCharts: (caps.mouthCharts || []).map(describeMouthMorphology),
    restingMouths: (caps.restingMouths || []).map(describeMouthMorphology),
    eyeStates: (caps.eyeStates || []).map(describeEyeMorphology),
  };
}
