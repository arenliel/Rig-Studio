import {
  resolveArmPoseForIntent,
  resolveBrowForBundle,
  resolveEyeForBundle,
  resolveRestMouthForBundle,
} from './armResolver';
import { DEFAULT_EXPRESSION } from './defaultProfiles';
import type { BrowState, ExpressionState, EyeState, HeadAngle, MouthChartId, RigCapabilities } from '../types/rig';

export interface PhonemeSegment {
  v: string; // 'A'..'H' | 'X'
  txt: string;
  start: number;
  dur: number;
  word: number;
  pause: boolean;
}

export interface LipSyncMood {
  id: string;
  name: string;
  set: MouthChartId;
  rest: string;
  eye: [EyeState, EyeState];
  brow: [BrowState, BrowState];
  browY: number;
  remap: Record<string, string>;
  hint: string;
}

const PHONEME_MAP: Record<string, string> = {
  m: 'A',
  b: 'A',
  p: 'A',
  v: 'A',
  f: 'G',
  l: 'H',
  a: 'D',
  e: 'C',
  i: 'B',
  o: 'E',
  u: 'F',
  w: 'F',
};

const CONS_B = 'dtszckgnrjyqx';

export const IDENT_REMAP: Record<string, string> = {
  A: 'A',
  B: 'B',
  C: 'C',
  D: 'D',
  E: 'E',
  F: 'F',
  G: 'G',
  H: 'H',
};

export const LIP_SYNC_MOODS: LipSyncMood[] = [
  {
    id: 'neutro',
    name: 'Neutro',
    set: 'Neutral',
    rest: 'Neutral',
    eye: ['Open', 'Open'],
    brow: ['Neutral', 'Neutral'],
    browY: 0,
    remap: { ...IDENT_REMAP },
    hint: 'Reposo cerrado y juego Neutral, con todas las formas.',
  },
  {
    id: 'smirk',
    name: 'Smirk',
    set: 'Smirk',
    rest: 'Smirk',
    eye: ['Open', 'Neutral'],
    brow: ['Raised', 'Neutral'],
    browY: 0,
    remap: { ...IDENT_REMAP },
    hint: 'Reposo con media sonrisa y juego Smirk.',
  },
  {
    id: 'sonrisa',
    name: 'Sonrisa',
    set: 'Smirk',
    rest: 'Smile-Teeth',
    eye: ['Neutral', 'Neutral'],
    brow: ['Neutral', 'Neutral'],
    browY: -4,
    remap: { A: 'B', B: 'B', C: 'C', D: 'D', E: 'E', F: 'E', G: 'G', H: 'H' },
    hint: 'Con dientes de reposo, los labios nunca se cierran del todo: A se reemplaza por B.',
  },
  {
    id: 'abierta',
    name: 'Boca abierta',
    set: 'Neutral',
    rest: 'Open-Jaw-Drop',
    eye: ['Open', 'Open'],
    brow: ['Raised', 'Raised'],
    browY: 0,
    remap: { A: 'B', B: 'C', C: 'C', D: 'D', E: 'E', F: 'E', G: 'G', H: 'H' },
    hint: 'Mandíbula abierta: las formas pequeñas se sustituyen por bocas más abiertas del juego Neutral.',
  },
  {
    id: 'muy',
    name: 'Muy abierta',
    set: 'Neutral',
    rest: 'Wide-Open-Jaw-Drop',
    eye: ['Wide-Open', 'Wide-Open'],
    brow: ['Raised', 'Raised'],
    browY: 0,
    remap: { A: 'C', B: 'C', C: 'C', D: 'D', E: 'E', F: 'E', G: 'C', H: 'H' },
    hint: 'Grito o asombro: solo se usan bocas medianas y grandes.',
  },
];

export function tokenizePhrase(text: string): { segs: PhonemeSegment[]; total: number } {
  const cleaned = text.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ');
  const s = cleaned
    .toLowerCase()
    .replace(/ñ/g, '#')
    .replace(/ü/g, 'u')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const segs: PhonemeSegment[] = [];
  let t = 0;
  let word = 0;
  let i = 0;
  let last: PhonemeSegment | null = null;

  const add = (v: string, txt: string, dur: number) => {
    if (last && last.v === v && last.word === word && !last.pause) {
      last.txt += txt;
      last.dur = Math.min(last.dur + dur, 0.26);
      t = last.start + last.dur;
      return;
    }
    last = { v, txt, start: t, dur, word, pause: false };
    segs.push(last);
    t += dur;
  };

  while (i < s.length) {
    const c = s.charAt(i);
    const n = s.charAt(i + 1);
    const n2 = s.charAt(i + 2);
    if (/\s/.test(c)) {
      word++;
      last = null;
      i++;
      continue;
    }
    if (c === ',' || c === ';' || c === ':') {
      last = { v: 'X', txt: c, start: t, dur: 0.26, word, pause: true };
      segs.push(last);
      t += 0.26;
      last = null;
      i++;
      continue;
    }
    if (c === '.' || c === '?' || c === '!') {
      last = { v: 'X', txt: c, start: t, dur: 0.38, word, pause: true };
      segs.push(last);
      t += 0.38;
      last = null;
      i++;
      continue;
    }
    if (c === 'h' && n !== 'h') {
      i++;
      continue;
    }
    if (c === 'c' && n === 'h') {
      add('B', 'ch', 0.09);
      i += 2;
      continue;
    }
    if (c === 'l' && n === 'l') {
      add('B', 'll', 0.09);
      i += 2;
      continue;
    }
    if (c === 'r' && n === 'r') {
      add('B', 'rr', 0.09);
      i += 2;
      continue;
    }
    if (c === 'q' && n === 'u') {
      add('B', 'qu', 0.09);
      i += 2;
      continue;
    }
    if (c === 'g' && n === 'u' && (n2 === 'e' || n2 === 'i')) {
      add('B', 'gu', 0.09);
      i += 2;
      continue;
    }
    if (c === '#') {
      add('B', 'ñ', 0.09);
      i++;
      continue;
    }
    if (PHONEME_MAP[c]) {
      add(PHONEME_MAP[c], c, /[aeiou]/.test(c) ? 0.12 : 0.085);
      i++;
      continue;
    }
    if (CONS_B.indexOf(c) >= 0) {
      add('B', c, 0.085);
      i++;
      continue;
    }
    i++;
  }

  return { segs, total: Math.max(0.6, t + 0.45) };
}

function deterministicRng(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function computeLipSyncTracks(segs: PhonemeSegment[], total: number) {
  const blinks: number[] = [];
  let t = 1.1;
  let k = 0;
  while (t < total) {
    blinks.push(t);
    t += 2 + 3 * deterministicRng(++k + 7);
  }

  const bobs: number[] = [];
  let seenWord = -1;
  for (const sg of segs) {
    if (!sg.pause && sg.word !== seenWord) {
      seenWord = sg.word;
      if (sg.word === 0 || deterministicRng(sg.word + 3) < 0.45) {
        bobs.push(sg.start);
      }
    }
  }
  return { blinks, bobs };
}

function bobCurve(tau: number): number {
  if (tau < 0 || tau > 14) return 0;
  return tau < 2 ? tau / 2 : Math.exp(-(tau - 2) * 0.38);
}

export function buildLipSyncFrameState(params: {
  tq: number;
  fps: number;
  hold: number;
  ang: HeadAngle;
  mood: LipSyncMood;
  set: MouthChartId;
  rest: string;
  remap: Record<string, string>;
  segs: PhonemeSegment[];
  blinks: number[];
  bobs: number[];
  enableBlink: boolean;
  enableBob: boolean;
  capabilities?: RigCapabilities;
  eyeOverride?: [EyeState, EyeState];
  browOverride?: [BrowState, BrowState];
  browYOverride?: number;
  mouthScaleOverride?: number;
  mouthLetterOverride?: string;
  forceRestMouth?: boolean;
}): {
  expr: ExpressionState;
  activeSegIndex: number;
  phoneme: string;
  mouthLetter: string;
  segText: string;
} {
  const {
    tq,
    fps,
    hold,
    ang,
    mood,
    set,
    rest,
    remap,
    segs,
    blinks,
    bobs,
    enableBlink,
    enableBob,
    capabilities,
    eyeOverride,
    browOverride,
    browYOverride,
    mouthScaleOverride,
    mouthLetterOverride,
    forceRestMouth,
  } = params;

  const resolvedRest = capabilities
    ? resolveRestMouthForBundle(capabilities, rest)
    : rest;
  const resolvedSet: MouthChartId =
    capabilities && capabilities.mouthCharts.length > 0 && !capabilities.mouthCharts.includes(set)
      ? capabilities.mouthCharts[0]
      : set;

  const targetEyeR = eyeOverride?.[0] ?? mood.eye[0];
  const targetEyeL = eyeOverride?.[1] ?? mood.eye[1];
  const targetBrowR = browOverride?.[0] ?? mood.brow[0];
  const targetBrowL = browOverride?.[1] ?? mood.brow[1];
  const targetBrowY = browYOverride ?? mood.browY;

  const expr: ExpressionState = {
    ...DEFAULT_EXPRESSION,
    ang,
    armR: resolveArmPoseForIntent(capabilities, 'Right', ang === 'fr' ? 'rest' : 'point', undefined, ang),
    armL: resolveArmPoseForIntent(capabilities, 'Left', ang === 'fr' ? 'rest' : 'palm', undefined, ang),
    eyeR: capabilities ? resolveEyeForBundle(capabilities, targetEyeR) : targetEyeR,
    eyeL: capabilities ? resolveEyeForBundle(capabilities, targetEyeL) : targetEyeL,
    browR: capabilities ? resolveBrowForBundle(capabilities, targetBrowR) : targetBrowR,
    browL: capabilities ? resolveBrowForBundle(capabilities, targetBrowL) : targetBrowL,
    browRy: targetBrowY,
    browLy: targetBrowY,
    rest: resolvedRest,
  };

  let activeSegIndex = -1;
  let seg: PhonemeSegment | null = null;
  for (let i = 0; i < segs.length; i++) {
    if (tq >= segs[i].start && tq < segs[i].start + segs[i].dur) {
      seg = segs[i];
      activeSegIndex = i;
      break;
    }
  }

  let phoneme = seg ? seg.v : 'X';
  let mouthLetter = 'X';
  if (forceRestMouth) {
    phoneme = 'X';
    expr.mouthMode = 'rest';
  } else if (mouthLetterOverride) {
    phoneme = mouthLetterOverride;
    if (mouthLetterOverride === 'X') {
      expr.mouthMode = 'rest';
    } else {
      mouthLetter = mouthLetterOverride;
      expr.mouthMode = resolvedSet;
      expr.letter = mouthLetter;
    }
  } else if (phoneme === 'X') {
    expr.mouthMode = 'rest';
  } else {
    mouthLetter = remap[phoneme] || phoneme;
    expr.mouthMode = resolvedSet;
    expr.letter = mouthLetter;
  }

  if (mouthScaleOverride && mouthScaleOverride !== 1 && expr.mouthMode !== 'rest') {
    expr.mouthScale = mouthScaleOverride;
  }

  if (enableBlink) {
    const closedEye = capabilities
      ? capabilities.closedEyeStates[0] || resolveEyeForBundle(capabilities, 'Closed')
      : 'Closed';
    const upperClosedEye = capabilities
      ? capabilities.eyeStates.includes('Upper-Closed')
        ? 'Upper-Closed'
        : closedEye
      : 'Upper-Closed';
    const seq: EyeState[] = [upperClosedEye, closedEye, upperClosedEye];
    for (const bt of blinks) {
      const f = (tq - bt) * fps;
      if (f >= 0 && f < seq.length * hold) {
        const st = seq[Math.floor(f / hold)];
        expr.eyeR = st;
        expr.eyeL = st;
      }
    }
  }

  if (enableBob) {
    let h = 0;
    let hair = 0;
    for (const bt of bobs) {
      const tau = (tq - bt) * fps;
      h += bobCurve(tau);
      hair += bobCurve(tau - 3) * 1.5;
    }
    expr.headDy = -5 * h;
    expr.bodyDy = -3 * h;
    expr.hairDy = -5 * hair;
  }

  return {
    expr,
    activeSegIndex,
    phoneme,
    mouthLetter,
    segText: seg ? seg.txt : '–',
  };
}
