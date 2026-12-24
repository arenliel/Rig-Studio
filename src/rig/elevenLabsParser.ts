import type { MouthLetter } from '../types/rig';
import { LIP_SYNC_CONFIG } from './lipSyncConfig';

export type PhonemeRole = 'vowel' | 'critical' | 'consonant';

export interface TimedPhoneme {
  id: string;
  wordIndex: number;
  v: MouthLetter | 'X';
  txt: string;
  startSec: number;
  endSec: number;
  customOverride?: MouthLetter | 'X';
  /** Optional phonetic role used by the priority reducer in limited animation. */
  role?: PhonemeRole;
}

export interface ParsedWord {
  id: string;
  index: number;
  text: string;
  cleanText: string;
  isAmbientTag: boolean;
  isWhitespace: boolean;
  startSec: number;
  endSec: number;
  punctuation: string;
  speakerId?: string;
  phonemes: TimedPhoneme[];
  /** Optional audio-driven emphasis computed once on audio load (-1 soft, 0 normal, +1 loud). */
  emphasis?: -1 | 0 | 1;
  /** True when acoustic alignment detected almost no vocal energy inside the word span. */
  lowConfidence?: boolean;
}

export interface TranscriptSegment {
  id: string;
  text: string;
  startSec: number;
  endSec: number;
  speakerName: string;
  wordIndices: number[];
  /** Optional dramatic emotion cue inferred directly from vocal acoustics (AI audio mode). */
  emotionHint?: string;
  /** Optional vocal speed cue ('slow' | 'normal' | 'fast'). */
  paceHint?: 'slow' | 'normal' | 'fast';
}

export interface ParsedTranscript {
  sourceFormat: 'elevenlabs_scribe' | 'elevenlabs_tts_alignment' | 'plain_text';
  languageCode: string;
  durationSec: number;
  segments: TranscriptSegment[];
  words: ParsedWord[];
  phonemes: TimedPhoneme[];
  /** Optional syllable rate (nuclei/sec) measured directly from decoded audio PCM. */
  audioSyllableRatePerSec?: number;
}

const PHONEME_MAP: Record<string, MouthLetter> = {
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
const VOWEL_CHARS = new Set(['a', 'e', 'i', 'o', 'u']);

function isAmbientAnnotation(raw: string): boolean {
  const trimmed = raw.trim();
  return (
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    (trimmed.startsWith('(') && trimmed.endsWith(')'))
  );
}

export interface PhonemeUnitWithRange {
  v: MouthLetter;
  txt: string;
  weight: number;
  startIdx: number;
  endIdx: number;
  role: PhonemeRole;
  isStressedVowel?: boolean;
  syllableIndex?: number;
}

const STRONG_VOWELS = new Set(['a', 'e', 'o']);
const WEAK_VOWELS = new Set(['i', 'u', 'y']);
const INSEPARABLE_ONSETS = new Set([
  'br', 'bl', 'cr', 'cl', 'dr', 'fr', 'fl', 'gr', 'gl', 'pr', 'pl', 'tr', 'tl',
  'ch', 'll', 'rr', 'qu', 'gu',
]);

function normalizeCharKeepLen(rawWord: string): {
  lowerRaw: string;
  normalized: string;
  stressedPositions: Set<number>;
} {
  const lowerRaw = rawWord.toLowerCase();
  const stressedPositions = new Set<number>();
  const normChars: string[] = [];

  // Map 1-to-1 by index so character alignment timestamps stay exact
  for (let i = 0; i < lowerRaw.length; i++) {
    const ch = lowerRaw[i];
    if ('áéíóú'.includes(ch)) {
      stressedPositions.add(i);
    }
    if (ch === 'ñ') {
      normChars.push('#');
    } else if (ch === 'ü') {
      normChars.push('u');
    } else {
      const stripped = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      normChars.push(stripped.charAt(0) || ch);
    }
  }

  return {
    lowerRaw,
    normalized: normChars.join(''),
    stressedPositions,
  };
}

function isVowelCharNorm(c: string): boolean {
  return VOWEL_CHARS.has(c);
}

/**
 * Splits a normalized lowercase Spanish word (letters only, '#' for ñ) into approximate
 * syllable spans `[start, end)` in character index space and detects the tonic syllable.
 */
function findSpanishSyllablesAndStress(
  normalized: string,
  stressedPositions: Set<number>
): { syllableByChar: Map<number, number>; stressedSyllableIdx: number; syllableCount: number } {
  const letterIndices: number[] = [];
  for (let i = 0; i < normalized.length; i++) {
    if (/[a-z#]/.test(normalized[i])) letterIndices.push(i);
  }
  const syllableByChar = new Map<number, number>();
  if (letterIndices.length === 0) {
    return { syllableByChar, stressedSyllableIdx: 0, syllableCount: 0 };
  }

  // Group vowel nuclei indices (indices into letterIndices array)
  const nuclei: Array<{ start: number; end: number }> = [];
  let k = 0;
  while (k < letterIndices.length) {
    const ch = normalized[letterIndices[k]];
    const isYAsVowel =
      ch === 'y' &&
      (k === letterIndices.length - 1 || !isVowelCharNorm(normalized[letterIndices[k + 1]]));
    if (isVowelCharNorm(ch) || isYAsVowel) {
      const start = k;
      let end = k;
      while (end + 1 < letterIndices.length) {
        const curC = normalized[letterIndices[end]];
        const nxtC = normalized[letterIndices[end + 1]];
        const curStressedWeak =
          WEAK_VOWELS.has(curC) && stressedPositions.has(letterIndices[end]);
        const nxtStressedWeak =
          WEAK_VOWELS.has(nxtC) && stressedPositions.has(letterIndices[end + 1]);
        const bothStrong = STRONG_VOWELS.has(curC) && STRONG_VOWELS.has(nxtC);
        if (isVowelCharNorm(nxtC) && !bothStrong && !curStressedWeak && !nxtStressedWeak) {
          end++;
        } else {
          break;
        }
      }
      nuclei.push({ start, end });
      k = end + 1;
    } else {
      k++;
    }
  }

  if (nuclei.length === 0) {
    for (const idx of letterIndices) syllableByChar.set(idx, 0);
    return { syllableByChar, stressedSyllableIdx: 0, syllableCount: 1 };
  }

  // Compute syllable split boundaries inside letterIndices array
  const boundaries: number[] = [0];
  for (let s = 0; s < nuclei.length - 1; s++) {
    const gapStart = nuclei[s].end + 1;
    const gapEnd = nuclei[s + 1].start; // exclusive
    const gapLen = gapEnd - gapStart;
    let split = gapStart;
    if (gapLen <= 0) {
      split = gapEnd; // hiatus
    } else if (gapLen === 1) {
      split = gapStart; // V-CV
    } else if (gapLen === 2) {
      const pair =
        normalized[letterIndices[gapStart]] + normalized[letterIndices[gapStart + 1]];
      split = INSEPARABLE_ONSETS.has(pair) ? gapStart : gapStart + 1;
    } else {
      const lastPair =
        normalized[letterIndices[gapEnd - 2]] + normalized[letterIndices[gapEnd - 1]];
      split = INSEPARABLE_ONSETS.has(lastPair) ? gapEnd - 2 : gapEnd - 1;
    }
    boundaries.push(split);
  }
  boundaries.push(letterIndices.length);

  let stressedSyllableIdx = -1;
  for (let s = 0; s < nuclei.length; s++) {
    const from = boundaries[s];
    const to = boundaries[s + 1];
    for (let pos = from; pos < to; pos++) {
      const origIdx = letterIndices[pos];
      syllableByChar.set(origIdx, s);
      if (stressedPositions.has(origIdx)) {
        stressedSyllableIdx = s;
      }
    }
  }

  if (stressedSyllableIdx < 0) {
    const lastChar = normalized[letterIndices[letterIndices.length - 1]];
    if (nuclei.length === 1) {
      stressedSyllableIdx = 0;
    } else if (isVowelCharNorm(lastChar) || lastChar === 'n' || lastChar === 's') {
      stressedSyllableIdx = nuclei.length - 2; // llana
    } else {
      stressedSyllableIdx = nuclei.length - 1; // aguda
    }
  }

  return {
    syllableByChar,
    stressedSyllableIdx,
    syllableCount: nuclei.length,
  };
}

/**
 * Converts a single Spanish word into an ordered sequence of viseme units carrying
 * exact 1-based character index spans `[startIdx, endIdx]` inside `rawWord`,
 * phonetic role (`vowel` | `critical` | `consonant`), and syllable stress metadata.
 */
export function spanishWordToPhonemeUnitsWithRanges(
  rawWord: string,
  languageCode: string = 'spa'
): PhonemeUnitWithRange[] {
  if (!rawWord.trim() || isAmbientAnnotation(rawWord)) return [];

  const isEnglish = /^en(g)?\b/i.test(languageCode.trim());
  const { normalized, stressedPositions } = normalizeCharKeepLen(rawWord);
  const { syllableByChar, stressedSyllableIdx } = findSpanishSyllablesAndStress(
    normalized,
    stressedPositions
  );

  const units: PhonemeUnitWithRange[] = [];
  let i = 0;

  const pushUnit = (
    v: MouthLetter,
    txt: string,
    weight: number,
    startIdx: number,
    endIdx: number,
    role: PhonemeRole,
    isStressedVowel = false
  ) => {
    const sylIdx = syllableByChar.get(startIdx) ?? 0;
    const prev = units[units.length - 1];
    // Merge identical consecutive mouth shapes except distinct bilabial beats (A)
    if (prev && prev.v === v && v !== 'A') {
      prev.txt += txt;
      prev.endIdx = Math.max(prev.endIdx, endIdx);
      prev.weight = Math.min(2.8, prev.weight + weight * 0.65);
      if (role === 'critical') prev.role = 'critical';
      else if (role === 'vowel' && prev.role !== 'critical') prev.role = 'vowel';
      prev.isStressedVowel = Boolean(prev.isStressedVowel || isStressedVowel);
      return;
    }
    units.push({
      v,
      txt,
      weight,
      startIdx,
      endIdx,
      role,
      isStressedVowel,
      syllableIndex: sylIdx,
    });
  };

  while (i < normalized.length) {
    const c = normalized.charAt(i);
    const n = normalized.charAt(i + 1);
    const n2 = normalized.charAt(i + 2);

    if (!/[a-z#]/.test(c)) {
      i++;
      continue;
    }

    const sylIdx = syllableByChar.get(i) ?? 0;
    const inStressedSyl = sylIdx === stressedSyllableIdx;
    const sylMult = inStressedSyl ? LIP_SYNC_CONFIG.scribeStressedSyllableBoost : 1.0;

    // English-specific consonant digraphs & silent final -e
    if (isEnglish) {
      if (c === 'p' && n === 'h') {
        pushUnit('G', 'ph', 0.92 * sylMult, i, i + 1, 'critical');
        i += 2;
        continue;
      }
      if (c === 's' && n === 'h') {
        pushUnit('G', 'sh', 0.92 * sylMult, i, i + 1, 'critical');
        i += 2;
        continue;
      }
      if (c === 't' && n === 'h') {
        pushUnit('B', 'th', LIP_SYNC_CONFIG.scribeOnsetConsonantWeight * sylMult, i, i + 1, 'consonant');
        i += 2;
        continue;
      }
      if (c === 'c' && n === 'h') {
        pushUnit('G', 'ch', 0.92 * sylMult, i, i + 1, 'critical');
        i += 2;
        continue;
      }
      if ((c === 'k' && n === 'n') || (c === 'w' && n === 'r')) {
        pushUnit('B', c + n, LIP_SYNC_CONFIG.scribeOnsetConsonantWeight * sylMult, i, i + 1, 'consonant');
        i += 2;
        continue;
      }
      if (c === 'w' && n === 'h') {
        pushUnit('F', 'wh', LIP_SYNC_CONFIG.scribeOnsetConsonantWeight * sylMult, i, i + 1, 'consonant');
        i += 2;
        continue;
      }
      if (c === 'o' && n === 'o') {
        pushUnit('F', 'oo', LIP_SYNC_CONFIG.scribeStressedVowelWeight * sylMult, i, i + 1, 'vowel', inStressedSyl);
        i += 2;
        continue;
      }
      if (c === 'e' && (n === 'e' || n === 'a')) {
        pushUnit('B', c + n, LIP_SYNC_CONFIG.scribeStressedVowelWeight * sylMult, i, i + 1, 'vowel', inStressedSyl);
        i += 2;
        continue;
      }
      if (c === 'v') {
        pushUnit('G', 'v', 0.92 * sylMult, i, i, 'critical');
        i++;
        continue;
      }
      // Silent trailing 'e' in multi-letter English words with prior vowel (e.g. make, time, like)
      const hasMoreLetters = /[a-z]/.test(normalized.slice(i + 1));
      if (c === 'e' && !hasMoreLetters && i > 1 && /[aeiou]/.test(normalized.slice(0, i))) {
        i++;
        continue;
      }
      // Aspirated initial English 'h' (hello, hi, home) opens slightly to following vowel
      if (c === 'h' && n && VOWEL_CHARS.has(n)) {
        i++;
        continue;
      }
    }

    // Silent h unless part of ch (Spanish)
    if (c === 'h' && n !== 'h') {
      i++;
      continue;
    }
    if (c === 'c' && n === 'h') {
      pushUnit('B', 'ch', LIP_SYNC_CONFIG.scribeOnsetConsonantWeight * sylMult, i, i + 1, 'consonant');
      i += 2;
      continue;
    }
    if (c === 'l' && n === 'l') {
      pushUnit('B', 'll', LIP_SYNC_CONFIG.scribeOnsetConsonantWeight * sylMult, i, i + 1, 'consonant');
      i += 2;
      continue;
    }
    if (c === 'r' && n === 'r') {
      pushUnit('B', 'rr', LIP_SYNC_CONFIG.scribeOnsetConsonantWeight * sylMult * 1.1, i, i + 1, 'consonant');
      i += 2;
      continue;
    }
    if (c === 'q' && n === 'u') {
      pushUnit('B', 'qu', LIP_SYNC_CONFIG.scribeOnsetConsonantWeight * sylMult, i, i + 1, 'consonant');
      i += 2;
      continue;
    }
    if (c === 'g' && n === 'u' && (n2 === 'e' || n2 === 'i')) {
      pushUnit('B', 'gu', LIP_SYNC_CONFIG.scribeOnsetConsonantWeight * sylMult, i, i + 1, 'consonant');
      i += 2;
      continue;
    }
    if (c === '#') {
      pushUnit('B', 'ñ', LIP_SYNC_CONFIG.scribeOnsetConsonantWeight * sylMult, i, i, 'consonant');
      i++;
      continue;
    }

    const mapped = PHONEME_MAP[c];
    if (mapped) {
      const isVowel = VOWEL_CHARS.has(c);
      const isCritical = mapped === 'A' || mapped === 'G';
      const hasAccent = stressedPositions.has(i);
      const isStressedVowel = isVowel && (hasAccent || inStressedSyl);
      const role: PhonemeRole = isVowel ? 'vowel' : isCritical ? 'critical' : 'consonant';
      const baseWeight = isVowel
        ? isStressedVowel
          ? LIP_SYNC_CONFIG.scribeStressedVowelWeight
          : LIP_SYNC_CONFIG.scribeUnstressedVowelWeight
        : mapped === 'A'
          ? LIP_SYNC_CONFIG.scribeBilabialConsonantWeight
          : mapped === 'G'
            ? 0.92
            : LIP_SYNC_CONFIG.scribeCodaConsonantWeight;
      pushUnit(mapped, c, baseWeight * (isVowel && hasAccent ? 1.15 : sylMult), i, i, role, isStressedVowel);
      i++;
      continue;
    }

    if (CONS_B.includes(c)) {
      const nextIsLetter = i + 1 < normalized.length && /[a-z#]/.test(n);
      const consBase = nextIsLetter
        ? LIP_SYNC_CONFIG.scribeOnsetConsonantWeight
        : LIP_SYNC_CONFIG.scribeCodaConsonantWeight;
      pushUnit('B', c, consBase * sylMult, i, i, 'consonant');
      i++;
      continue;
    }

    i++;
  }

  return units;
}

/**
 * Converts a single Spanish word into an ordered sequence of viseme tokens with relative weights.
 */
export function spanishWordToPhonemeUnits(
  rawWord: string
): Array<{ v: MouthLetter; txt: string; weight: number }> {
  return spanishWordToPhonemeUnitsWithRanges(rawWord).map(({ v, txt, weight }) => ({
    v,
    txt,
    weight,
  }));
}

export function distributeUnitsInSpan(
  wordIndex: number,
  units: PhonemeUnitWithRange[],
  startSec: number,
  endSec: number
): TimedPhoneme[] {
  const dur = Math.max(0.04, endSec - startSec);
  if (units.length === 0) return [];

  const totalWeight = units.reduce((acc, u) => acc + u.weight, 0) || 1;
  const rawDurs = units.map((u) => (u.weight / totalWeight) * dur);

  // Enforce readable bilabial A hold if word is long enough
  if (dur >= 0.14 && units.length > 1) {
    const minBilabial = LIP_SYNC_CONFIG.scribeMinBilabialSec;
    for (let i = 0; i < units.length; i++) {
      if (units[i].v === 'A' && rawDurs[i] < minBilabial) {
        rawDurs[i] = minBilabial;
      }
    }
    const sumD = rawDurs.reduce((a, b) => a + b, 0);
    if (sumD > 0) {
      const scale = dur / sumD;
      for (let i = 0; i < rawDurs.length; i++) rawDurs[i] *= scale;
    }
  }

  // In dense fast words (>=4 viseme units and tight per-unit budget), protect separating
  // consonants between vowels (especially identical open vowels like a-d-a, e-t-e)
  // so consonants are not compressed below 24fps visibility and jaw never locks open.
  const isDenseFastWord = units.length >= 4 && dur / units.length < 0.055;
  if (isDenseFastWord && dur >= 0.12) {
    const consFloor = Math.min(LIP_SYNC_CONFIG.fastSpeechConsonantFloorSec, dur * 0.16);
    let adjusted = false;
    for (let i = 1; i < units.length - 1; i++) {
      const prevV = units[i - 1].v;
      const cur = units[i];
      const nextV = units[i + 1].v;
      const separatesVowels = units[i - 1].role === 'vowel' && units[i + 1].role === 'vowel';
      if (
        (cur.role === 'consonant' || cur.role === 'critical') &&
        (separatesVowels || prevV === nextV) &&
        rawDurs[i] < consFloor
      ) {
        rawDurs[i] = consFloor;
        adjusted = true;
      }
    }
    if (adjusted) {
      const sumD = rawDurs.reduce((a, b) => a + b, 0);
      if (sumD > 0) {
        const scale = dur / sumD;
        for (let i = 0; i < rawDurs.length; i++) rawDurs[i] *= scale;
      }
    }
  }

  const out: TimedPhoneme[] = [];
  let cur = startSec;
  for (let i = 0; i < units.length; i++) {
    const next = i === units.length - 1 ? endSec : cur + rawDurs[i];
    out.push({
      id: `ph_${wordIndex}_${i}`,
      wordIndex,
      v: units[i].v,
      txt: units[i].txt,
      startSec: Number(cur.toFixed(4)),
      endSec: Number(next.toFixed(4)),
      role: units[i].role,
    });
    cur = next;
  }
  return out;
}

function buildPhonemesFromCharAlignment(
  wordIndex: number,
  units: PhonemeUnitWithRange[],
  charStarts: number[],
  charEnds: number[]
): TimedPhoneme[] {
  if (units.length === 0) return [];
  const lastIdx = Math.max(0, charStarts.length - 1);
  return units.map((u, i) => {
    const sIdx = Math.max(0, Math.min(lastIdx, u.startIdx));
    const eIdx = Math.max(sIdx, Math.min(lastIdx, u.endIdx));
    const startSec = charStarts[sIdx] ?? 0;
    const rawEnd = charEnds[eIdx] ?? startSec;
    const endSec = Math.max(startSec, rawEnd);
    return {
      id: `ph_${wordIndex}_${i}`,
      wordIndex,
      v: u.v,
      txt: u.txt,
      startSec: Number(startSec.toFixed(4)),
      endSec: Number(endSec.toFixed(4)),
      role: u.role,
    };
  });
}

interface RawScribeWord {
  text?: string;
  start_time?: number;
  end_time?: number;
}

interface RawScribeSegment {
  text?: string;
  start_time?: number;
  end_time?: number;
  speaker?: { id?: string; name?: string };
  emotion_hint?: string;
  pace_hint?: string;
  words?: RawScribeWord[];
}

interface RawTtsAlignment {
  characters?: string[];
  character_start_times_seconds?: number[];
  character_end_times_seconds?: number[];
}

function normalizePaceHint(raw: unknown): 'slow' | 'normal' | 'fast' | undefined {
  if (typeof raw !== 'string') return undefined;
  const v = raw.trim().toLowerCase();
  if (v === 'slow' || v === 'normal' || v === 'fast') return v;
  return undefined;
}

function normalizeEmotionHint(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const v = raw.trim().toLowerCase();
  return v || undefined;
}

/**
 * Estimates whether a moment `tSec` sits inside a rapid-speech burst from local phoneme
 * transition density, word phoneme packing, or segment pace metadata.
 */
export function detectFastSpeechAtTime(
  phonemes: TimedPhoneme[],
  words: ParsedWord[],
  tSec: number,
  segments?: TranscriptSegment[]
): { isFast: boolean; localChangesPerSec: number; wordPhonemesPerSec: number } {
  if (phonemes.length === 0) {
    return { isFast: false, localChangesPerSec: 0, wordPhonemesPerSec: 0 };
  }
  const half = LIP_SYNC_CONFIG.rateWindowSec * 0.5;
  const winStart = Math.max(0, tSec - half);
  const winEnd = tSec + half;
  const winSpan = Math.max(0.15, winEnd - winStart);

  let changes = 0;
  let prevCode = '';
  for (let i = 0; i < phonemes.length; i++) {
    const p = phonemes[i];
    if (p.endSec < winStart) continue;
    if (p.startSec > winEnd) break;
    const code = p.customOverride ?? p.v;
    if (code !== prevCode) {
      changes++;
      prevCode = code;
    }
  }
  const localChangesPerSec = changes / winSpan;

  const activeWord = words.find((w) => tSec >= w.startSec - 0.02 && tSec <= w.endSec + 0.02);
  let wordPhonemesPerSec = 0;
  if (activeWord && !activeWord.isAmbientTag && activeWord.phonemes.length >= 3) {
    const wDur = Math.max(0.06, activeWord.endSec - activeWord.startSec);
    wordPhonemesPerSec = activeWord.phonemes.length / wDur;
  }

  const activeSeg = segments?.find((s) => tSec >= s.startSec && tSec <= s.endSec);
  const segPaceFast = activeSeg?.paceHint === 'fast';

  const isFast =
    segPaceFast ||
    localChangesPerSec >= LIP_SYNC_CONFIG.fastSpeechWindowChangesPerSec ||
    wordPhonemesPerSec >= 12.5;

  return { isFast, localChangesPerSec, wordPhonemesPerSec };
}

function splitWordRangeIntoPhraseSegments(
  words: ParsedWord[],
  indices: number[],
  speakerName: string,
  parentEmotionHint?: string,
  parentPaceHint?: 'slow' | 'normal' | 'fast',
  idPrefix = 'seg'
): TranscriptSegment[] {
  if (indices.length === 0) return [];

  const nonAmbientCount = indices.filter((idx) => words[idx] && !words[idx].isAmbientTag).length;
  const firstW = words[indices[0]];
  const lastW = words[indices[indices.length - 1]];
  const totalSpan = Math.max(0, (lastW?.endSec ?? 0) - (firstW?.startSec ?? 0));

  // Keep already-concise segments untouched so existing tests & deliberate short segments stay 1:1
  if (nonAmbientCount < 8 && totalSpan <= LIP_SYNC_CONFIG.autoSegmentMaxSpanSec) {
    const phCount = indices.reduce((acc, idx) => acc + (words[idx]?.phonemes.length ?? 0), 0);
    const derivedPace: 'slow' | 'normal' | 'fast' | undefined =
      parentPaceHint ??
      (totalSpan >= 0.4 && nonAmbientCount >= 3 && phCount / Math.max(0.2, totalSpan) >= 10.5
        ? 'fast'
        : undefined);
    return [
      {
        id: `${idPrefix}_0`,
        text: indices.map((idx) => words[idx].text).join(' ').trim(),
        startSec: firstW.startSec,
        endSec: Math.max(firstW.startSec, lastW.endSec),
        speakerName,
        wordIndices: [...indices],
        ...(parentEmotionHint ? { emotionHint: parentEmotionHint } : {}),
        ...(derivedPace ? { paceHint: derivedPace } : {}),
      },
    ];
  }

  const chunks: number[][] = [];
  let cur: number[] = [];

  const flush = () => {
    if (cur.length > 0) {
      chunks.push(cur);
      cur = [];
    }
  };

  for (let i = 0; i < indices.length; i++) {
    const wi = indices[i];
    const w = words[wi];
    if (!w) continue;

    if (cur.length > 0) {
      const prevW = words[cur[cur.length - 1]];
      const pause = prevW ? w.startSec - prevW.endSec : 0;
      const curStart = words[cur[0]].startSec;
      const curSpan = prevW ? prevW.endSec - curStart : 0;

      // Split before a standalone vocal ambient tag ([risa], [suspiro], etc.)
      if (w.isAmbientTag) {
        flush();
        cur.push(wi);
        flush();
        continue;
      }

      // Split at natural pause >= 0.34 s when current clause already has >= 2 words
      if (pause >= LIP_SYNC_CONFIG.autoSegmentPauseSec && cur.length >= 2) {
        flush();
      } else if (curSpan >= 3.8 && cur.length >= 6 && pause >= 0.12) {
        flush();
      } else if (cur.length >= 10 && curSpan >= 4.2) {
        flush();
      }
    } else if (w.isAmbientTag) {
      cur.push(wi);
      flush();
      continue;
    }

    cur.push(wi);

    const curStart = words[cur[0]].startSec;
    const curSpan = w.endSec - curStart;
    const hasTerminalPunct = /[.!?…]$/.test(w.text.trim()) || /[!?…]/.test(w.punctuation);
    const hasClausePunct = /[,;:]$/.test(w.text.trim()) || /[,;:]/.test(w.punctuation);

    if (hasTerminalPunct && (cur.length >= 2 || curSpan >= 0.8)) {
      flush();
    } else if (hasClausePunct && (cur.length >= 5 || curSpan >= 2.3)) {
      flush();
    }
  }
  flush();

  // Merge tiny non-ambient 1-word trailing/orphan shards when they have no punctuation and no pause
  const compacted: number[][] = [];
  for (const ch of chunks) {
    const isAmb = ch.length === 1 && words[ch[0]]?.isAmbientTag;
    const prev = compacted[compacted.length - 1];
    const prevIsAmb = prev && prev.length === 1 && words[prev[0]]?.isAmbientTag;
    if (
      !isAmb &&
      prev &&
      !prevIsAmb &&
      ch.length === 1 &&
      !/[.!?…]/.test(words[ch[0]].text) &&
      words[ch[0]].startSec - words[prev[prev.length - 1]].endSec < 0.2 &&
      prev.length <= 7
    ) {
      prev.push(...ch);
    } else {
      compacted.push([...ch]);
    }
  }

  return compacted.map((wordIndices, sIdx) => {
    const sW = words[wordIndices[0]];
    const eW = words[wordIndices[wordIndices.length - 1]];
    const span = Math.max(0.05, eW.endSec - sW.startSec);
    const phCount = wordIndices.reduce((acc, idx) => acc + (words[idx]?.phonemes.length ?? 0), 0);
    const spokenInSeg = wordIndices.filter((idx) => !words[idx]?.isAmbientTag).length;
    const derivedPace: 'slow' | 'normal' | 'fast' | undefined =
      parentPaceHint ??
      (span >= 0.35 && spokenInSeg >= 3 && phCount / span >= 10.5 ? 'fast' : undefined);
    return {
      id: `${idPrefix}_${sIdx}`,
      text: wordIndices.map((idx) => words[idx].text).join(' ').trim(),
      startSec: sW.startSec,
      endSec: Math.max(sW.startSec, eW.endSec),
      speakerName,
      wordIndices,
      ...(parentEmotionHint ? { emotionHint: parentEmotionHint } : {}),
      ...(derivedPace ? { paceHint: derivedPace } : {}),
    };
  });
}

/**
 * Splits any monolithic or overlong transcript segments into natural expressive phrase beats
 * at pauses (>= 0.34 s), sentence punctuation (. ! ? ...), and vocal ambient tags,
 * while preserving acoustic `emotionHint` and `paceHint` metadata.
 */
export function segmentTranscriptByPhrases(
  words: ParsedWord[],
  existingSegments?: TranscriptSegment[]
): TranscriptSegment[] {
  if (words.length === 0) return [];
  const validWords = words.filter((w) => !w.isWhitespace);
  if (validWords.length === 0) return [];

  if (!existingSegments || existingSegments.length === 0) {
    return splitWordRangeIntoPhraseSegments(
      words,
      validWords.map((w) => w.index),
      'Hablante',
      undefined,
      undefined,
      'seg'
    );
  }

  const out: TranscriptSegment[] = [];
  for (let s = 0; s < existingSegments.length; s++) {
    const seg = existingSegments[s];
    const indices = seg.wordIndices.filter((wi) => Boolean(words[wi]) && !words[wi].isWhitespace);
    if (indices.length === 0) continue;
    const splitSegs = splitWordRangeIntoPhraseSegments(
      words,
      indices,
      seg.speakerName || 'Hablante',
      seg.emotionHint,
      seg.paceHint,
      `seg_${s}`
    );
    for (const part of splitSegs) {
      out.push({
        ...part,
        id: `seg_${out.length}`,
      });
    }
  }

  if (out.length === 0) {
    return splitWordRangeIntoPhraseSegments(
      words,
      validWords.map((w) => w.index),
      existingSegments[0]?.speakerName || 'Hablante',
      existingSegments[0]?.emotionHint,
      existingSegments[0]?.paceHint,
      'seg'
    );
  }
  return out;
}

export function ensureRichPhraseSegments(transcript: ParsedTranscript): ParsedTranscript {
  const segmented = segmentTranscriptByPhrases(transcript.words, transcript.segments);
  return {
    ...transcript,
    segments: segmented,
  };
}

export function parseElevenLabsJson(rawInput: unknown): ParsedTranscript {
  const data = rawInput as Record<string, unknown>;

  // Case 1: ElevenLabs Scribe STT JSON or AI /api/audio/lipsync JSON (segments[].words[])
  if (Array.isArray(data?.segments)) {
    const langCode = String(data.language_code ?? 'spa');
    const rawSegs = data.segments as RawScribeSegment[];
    const words: ParsedWord[] = [];
    const rawSegments: TranscriptSegment[] = [];
    const phonemes: TimedPhoneme[] = [];
    let maxEnd = 0;

    rawSegs.forEach((seg, sIdx) => {
      const segStart = Number(seg.start_time ?? 0);
      const segEnd = Number(seg.end_time ?? segStart);
      if (segEnd > maxEnd) maxEnd = segEnd;

      const wordIndices: number[] = [];
      const rawWords = Array.isArray(seg.words) ? seg.words : [];

      for (const rw of rawWords) {
        const txt = String(rw.text ?? '');
        const wStart = Number(rw.start_time ?? segStart);
        const wEnd = Math.max(wStart, Number(rw.end_time ?? wStart));
        if (wEnd > maxEnd) maxEnd = wEnd;

        const isSpace = txt.trim().length === 0;
        if (isSpace) continue;

        const ambient = isAmbientAnnotation(txt);
        const cleanText = txt.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
        const punctMatch = txt.match(/[¿¡?!.,;:…]+/g);
        const punctuation = punctMatch ? punctMatch.join('') : '';

        const wIndex = words.length;
        const units = ambient ? [] : spanishWordToPhonemeUnitsWithRanges(txt, langCode);
        const wordPhonemes = distributeUnitsInSpan(wIndex, units, wStart, wEnd);
        phonemes.push(...wordPhonemes);

        words.push({
          id: `w_${wIndex}`,
          index: wIndex,
          text: txt,
          cleanText: cleanText || txt,
          isAmbientTag: ambient,
          isWhitespace: false,
          startSec: wStart,
          endSec: wEnd,
          punctuation,
          speakerId: seg.speaker?.id,
          phonemes: wordPhonemes,
        });
        wordIndices.push(wIndex);
      }

      const emotionHint = normalizeEmotionHint(seg.emotion_hint);
      const paceHint = normalizePaceHint(seg.pace_hint);
      rawSegments.push({
        id: `seg_${sIdx}`,
        text: String(seg.text ?? '').trim(),
        startSec: segStart,
        endSec: segEnd,
        speakerName: seg.speaker?.name || 'Hablante',
        wordIndices,
        ...(emotionHint ? { emotionHint } : {}),
        ...(paceHint ? { paceHint } : {}),
      });
    });

    const segments = segmentTranscriptByPhrases(words, rawSegments);

    return {
      sourceFormat: 'elevenlabs_scribe',
      languageCode: String(data.language_code ?? 'spa'),
      durationSec: Math.max(1, Number((maxEnd + 0.35).toFixed(3))),
      segments,
      words,
      phonemes,
    };
  }

  // Case 2: ElevenLabs TTS /with-timestamps JSON (alignment or normalized_alignment)
  const align = (data?.alignment || data?.normalized_alignment) as RawTtsAlignment | undefined;
  if (
    align &&
    Array.isArray(align.characters) &&
    Array.isArray(align.character_start_times_seconds) &&
    Array.isArray(align.character_end_times_seconds)
  ) {
    const langCode = String(data.language_code ?? 'spa');
    const chars = align.characters;
    const starts = align.character_start_times_seconds;
    const ends = align.character_end_times_seconds;

    const words: ParsedWord[] = [];
    const phonemes: TimedPhoneme[] = [];

    let bufChars: string[] = [];
    let bufStarts: number[] = [];
    let bufEnds: number[] = [];

    const flushWord = () => {
      if (bufChars.length === 0) return;
      const txt = bufChars.join('');
      const wStart = bufStarts[0];
      const wEnd = Math.max(wStart + 0.04, bufEnds[bufEnds.length - 1]);
      const ambient = isAmbientAnnotation(txt);
      const cleanText = txt.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      const punctMatch = txt.match(/[¿¡?!.,;:…]+/g);
      const punctuation = punctMatch ? punctMatch.join('') : '';

      const wIndex = words.length;
      const units = ambient ? [] : spanishWordToPhonemeUnitsWithRanges(txt, langCode);
      const wordPhonemes = buildPhonemesFromCharAlignment(wIndex, units, bufStarts, bufEnds);
      phonemes.push(...wordPhonemes);

      words.push({
        id: `w_${wIndex}`,
        index: wIndex,
        text: txt,
        cleanText: cleanText || txt,
        isAmbientTag: ambient,
        isWhitespace: false,
        startSec: wStart,
        endSec: wEnd,
        punctuation,
        phonemes: wordPhonemes,
      });

      bufChars = [];
      bufStarts = [];
      bufEnds = [];
    };

    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i] ?? '';
      const st = Number(starts[i] ?? 0);
      const en = Number(ends[i] ?? st);
      if (/\s/.test(ch)) {
        flushWord();
      } else {
        bufChars.push(ch);
        bufStarts.push(st);
        bufEnds.push(en);
      }
    }
    flushWord();

    const maxEnd = ends.length > 0 ? Math.max(...ends.map(Number)) : 1;
    const baseTtsSegs: TranscriptSegment[] = [
      {
        id: 'seg_0',
        text: words.map((w) => w.text).join(' '),
        startSec: words[0]?.startSec ?? 0,
        endSec: maxEnd,
        speakerName: 'Voz TTS',
        wordIndices: words.map((w) => w.index),
      },
    ];
    return {
      sourceFormat: 'elevenlabs_tts_alignment',
      languageCode: langCode,
      durationSec: Math.max(1, Number((maxEnd + 0.35).toFixed(3))),
      segments: segmentTranscriptByPhrases(words, baseTtsSegs),
      words,
      phonemes,
    };
  }

  throw new Error(
    'Formato JSON no reconocido. Usa un JSON de ElevenLabs Scribe (segments[].words[]) o ElevenLabs TTS with-timestamps (alignment.characters).'
  );
}

export async function decodeAudioWaveform(
  arrayBuffer: ArrayBuffer,
  barsCount = 180
): Promise<{ durationSec: number; bars: number[]; pcm: Float32Array; sampleRate: number }> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const channel = decoded.getChannelData(0);
    const pcm = new Float32Array(channel);
    const step = Math.max(1, Math.floor(channel.length / barsCount));
    const bars: number[] = [];
    let maxVal = 0.001;
    for (let i = 0; i < barsCount; i++) {
      const start = i * step;
      const end = Math.min(channel.length, start + step);
      let sum = 0;
      for (let j = start; j < end; j++) {
        sum += Math.abs(channel[j]);
      }
      const avg = sum / Math.max(1, end - start);
      if (avg > maxVal) maxVal = avg;
      bars.push(avg);
    }
    return {
      durationSec: decoded.duration,
      bars: bars.map((v) => Math.min(1, v / maxVal)),
      pcm,
      sampleRate: decoded.sampleRate,
    };
  } finally {
    await ctx.close().catch(() => {});
  }
}

export function buildSpeechEnvelopeBars(
  words: ParsedWord[],
  durationSec: number,
  barsCount = 180
): number[] {
  const bars = new Array<number>(barsCount).fill(0.06);
  const dur = Math.max(0.5, durationSec);
  for (let i = 0; i < barsCount; i++) {
    const t = ((i + 0.5) / barsCount) * dur;
    const hit = words.find((w) => !w.isAmbientTag && t >= w.startSec && t <= w.endSec);
    if (hit) {
      const local = (t - hit.startSec) / Math.max(0.04, hit.endSec - hit.startSec);
      const env = Math.sin(local * Math.PI);
      const accent = hit.punctuation.includes('!') ? 0.98 : hit.punctuation.includes('?') ? 0.85 : 0.72;
      bars[i] = Math.max(0.18, env * accent);
    }
  }
  return bars;
}
