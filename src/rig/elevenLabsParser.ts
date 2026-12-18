import type { MouthLetter } from '../types/rig';

export interface TimedPhoneme {
  id: string;
  wordIndex: number;
  v: MouthLetter | 'X';
  txt: string;
  startSec: number;
  endSec: number;
  customOverride?: MouthLetter | 'X';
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
}

export interface TranscriptSegment {
  id: string;
  text: string;
  startSec: number;
  endSec: number;
  speakerName: string;
  wordIndices: number[];
}

export interface ParsedTranscript {
  sourceFormat: 'elevenlabs_scribe' | 'elevenlabs_tts_alignment' | 'plain_text';
  languageCode: string;
  durationSec: number;
  segments: TranscriptSegment[];
  words: ParsedWord[];
  phonemes: TimedPhoneme[];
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

/**
 * Converts a single Spanish word into an ordered sequence of viseme tokens with relative weights.
 */
export function spanishWordToPhonemeUnits(
  rawWord: string
): Array<{ v: MouthLetter; txt: string; weight: number }> {
  if (!rawWord.trim() || isAmbientAnnotation(rawWord)) return [];

  // Track stressed vowels before normalizing accents
  const stressedPositions = new Set<number>();
  const lowerRaw = rawWord.toLowerCase();
  for (let i = 0; i < lowerRaw.length; i++) {
    if ('áéíóú'.includes(lowerRaw[i])) {
      stressedPositions.add(i);
    }
  }

  const normalized = lowerRaw
    .replace(/ñ/g, '#')
    .replace(/ü/g, 'u')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const units: Array<{ v: MouthLetter; txt: string; weight: number }> = [];
  let i = 0;

  const pushUnit = (v: MouthLetter, txt: string, weight: number) => {
    const prev = units[units.length - 1];
    // Merge identical consecutive mouth shapes except distinct bilabial beats or long vowels
    if (prev && prev.v === v && v !== 'A') {
      prev.txt += txt;
      prev.weight = Math.min(2.4, prev.weight + weight * 0.65);
      return;
    }
    units.push({ v, txt, weight });
  };

  while (i < normalized.length) {
    const c = normalized.charAt(i);
    const n = normalized.charAt(i + 1);
    const n2 = normalized.charAt(i + 2);

    if (!/[a-z#]/.test(c)) {
      i++;
      continue;
    }

    // Silent h unless part of ch
    if (c === 'h' && n !== 'h') {
      i++;
      continue;
    }
    if (c === 'c' && n === 'h') {
      pushUnit('B', 'ch', 1.0);
      i += 2;
      continue;
    }
    if (c === 'l' && n === 'l') {
      pushUnit('B', 'll', 1.0);
      i += 2;
      continue;
    }
    if (c === 'r' && n === 'r') {
      pushUnit('B', 'rr', 1.1);
      i += 2;
      continue;
    }
    if (c === 'q' && n === 'u') {
      pushUnit('B', 'qu', 0.9);
      i += 2;
      continue;
    }
    if (c === 'g' && n === 'u' && (n2 === 'e' || n2 === 'i')) {
      pushUnit('B', 'gu', 0.9);
      i += 2;
      continue;
    }
    if (c === '#') {
      pushUnit('B', 'ñ', 1.0);
      i++;
      continue;
    }

    const mapped = PHONEME_MAP[c];
    if (mapped) {
      const isVowel = VOWEL_CHARS.has(c);
      const isStressed = stressedPositions.has(i);
      const weight = isVowel ? (isStressed ? 1.85 : 1.45) : mapped === 'A' ? 1.15 : 0.95;
      pushUnit(mapped, c, weight);
      i++;
      continue;
    }

    if (CONS_B.includes(c)) {
      pushUnit('B', c, 0.95);
      i++;
      continue;
    }

    i++;
  }

  return units;
}

function distributeUnitsInSpan(
  wordIndex: number,
  units: Array<{ v: MouthLetter; txt: string; weight: number }>,
  startSec: number,
  endSec: number
): TimedPhoneme[] {
  const dur = Math.max(0.04, endSec - startSec);
  if (units.length === 0) return [];

  const totalWeight = units.reduce((acc, u) => acc + u.weight, 0) || 1;
  const rawDurs = units.map((u) => (u.weight / totalWeight) * dur);

  // Enforce readable bilabial A hold (~55ms) if word is long enough
  if (dur >= 0.14 && units.length > 1) {
    const minBilabial = 0.055;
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
    });
    cur = next;
  }
  return out;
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
  words?: RawScribeWord[];
}

interface RawTtsAlignment {
  characters?: string[];
  character_start_times_seconds?: number[];
  character_end_times_seconds?: number[];
}

export function parseElevenLabsJson(rawInput: unknown): ParsedTranscript {
  const data = rawInput as Record<string, unknown>;

  // Case 1: ElevenLabs Scribe STT JSON (segments[].words[])
  if (Array.isArray(data?.segments)) {
    const rawSegs = data.segments as RawScribeSegment[];
    const words: ParsedWord[] = [];
    const segments: TranscriptSegment[] = [];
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
        const units = ambient ? [] : spanishWordToPhonemeUnits(txt);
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

      segments.push({
        id: `seg_${sIdx}`,
        text: String(seg.text ?? '').trim(),
        startSec: segStart,
        endSec: segEnd,
        speakerName: seg.speaker?.name || 'Hablante',
        wordIndices,
      });
    });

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
      const units = ambient ? [] : spanishWordToPhonemeUnits(txt);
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
    return {
      sourceFormat: 'elevenlabs_tts_alignment',
      languageCode: 'spa',
      durationSec: Math.max(1, Number((maxEnd + 0.35).toFixed(3))),
      segments: [
        {
          id: 'seg_0',
          text: words.map((w) => w.text).join(' '),
          startSec: words[0]?.startSec ?? 0,
          endSec: maxEnd,
          speakerName: 'Voz TTS',
          wordIndices: words.map((w) => w.index),
        },
      ],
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
): Promise<{ durationSec: number; bars: number[] }> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const channel = decoded.getChannelData(0);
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
