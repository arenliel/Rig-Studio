import type { ParsedTranscript, ParsedWord } from './elevenLabsParser';
import { isCriticalViseme, LIP_SYNC_CONFIG } from './lipSyncConfig';

export type WordEmphasis = -1 | 0 | 1;

function computeRmsSlice(samples: ArrayLike<number>, start: number, end: number): number {
  const s = Math.max(0, start);
  const e = Math.min(samples.length, end);
  if (e <= s) return 0;
  let sumSq = 0;
  for (let i = s; i < e; i++) {
    const v = samples[i] || 0;
    sumSq += v * v;
  }
  return Math.sqrt(sumSq / (e - s));
}

function computeQuantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  const next = sorted[Math.min(sorted.length - 1, base + 1)];
  return sorted[base] + rest * (next - sorted[base]);
}

function computeLongestSustainedAbove(
  samples: ArrayLike<number>,
  start: number,
  end: number,
  sampleRate: number,
  thresholdRms: number
): number {
  if (end <= start || sampleRate <= 0) return 0;
  const winLen = Math.max(1, Math.round(sampleRate * 0.025)); // 25 ms sub-windows
  let curLen = 0;
  let maxLen = 0;
  for (let i = start; i < end; i += winLen) {
    const rms = computeRmsSlice(samples, i, Math.min(end, i + winLen));
    if (rms >= thresholdRms) {
      curLen += Math.min(end, i + winLen) - i;
      if (curLen > maxLen) maxLen = curLen;
    } else {
      curLen = 0;
    }
  }
  return maxLen / sampleRate;
}

/**
 * Pure detector computing relative per-word vocal emphasis (-1 soft, 0 normal, +1 loud).
 *
 * Rules:
 * - Relative to the audio's own spoken-word RMS median (never absolute thresholds).
 * - If dynamic range (p90 / p10) is small (typical uniform synthetic voice), RMS marks nothing.
 * - Loud (+1) from audio requires sustained energy above threshold (~150 ms).
 * - "!" or "¡" adds a fixed boost to the positive score, helping even on uniform audio.
 * - Capped at ~15% of spoken words per side (+1 and -1).
 */
export function computeWordEmphasis(
  words: ParsedWord[],
  pcmSamples: ArrayLike<number>,
  sampleRate: number
): WordEmphasis[] {
  const result: WordEmphasis[] = new Array(words.length).fill(0);
  if (words.length === 0 || pcmSamples.length === 0 || sampleRate <= 0) {
    return result;
  }

  const spokenEntries: Array<{
    idx: number;
    word: ParsedWord;
    startIdx: number;
    endIdx: number;
    rms: number;
    hasExclamation: boolean;
  }> = [];

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w.isAmbientTag || w.isWhitespace) continue;
    const startIdx = Math.max(0, Math.floor(w.startSec * sampleRate));
    const endIdx = Math.min(pcmSamples.length, Math.ceil(w.endSec * sampleRate));
    if (endIdx <= startIdx) continue;
    const rms = computeRmsSlice(pcmSamples, startIdx, endIdx);
    const hasExclamation = w.text.includes('!') || w.text.includes('¡') || w.punctuation.includes('!');
    spokenEntries.push({ idx: i, word: w, startIdx, endIdx, rms, hasExclamation });
  }

  if (spokenEntries.length === 0) return result;

  const positiveRms = spokenEntries
    .map((e) => e.rms)
    .filter((r) => r > 1e-6)
    .sort((a, b) => a - b);

  const median = computeQuantile(positiveRms, 0.5);
  const p10 = computeQuantile(positiveRms, 0.1);
  const p90 = computeQuantile(positiveRms, 0.9);
  const hasDynamicRange =
    median > 1e-6 &&
    p10 > 1e-6 &&
    p90 / p10 >= LIP_SYNC_CONFIG.emphasisMinDynamicRangeRatio;

  const highThresholdRms = median * LIP_SYNC_CONFIG.emphasisHighThresholdRatio;
  const maxPerSide = Math.max(
    1,
    Math.floor(spokenEntries.length * LIP_SYNC_CONFIG.emphasisMaxFractionPerSide)
  );

  const highCandidates: Array<{ idx: number; score: number }> = [];
  const lowCandidates: Array<{ idx: number; score: number }> = [];

  for (const e of spokenEntries) {
    const ratio = median > 1e-6 ? e.rms / median : 1;
    let highScore = 0;

    if (hasDynamicRange && ratio >= LIP_SYNC_CONFIG.emphasisHighThresholdRatio) {
      const sustainedSec = computeLongestSustainedAbove(
        pcmSamples,
        e.startIdx,
        e.endIdx,
        sampleRate,
        highThresholdRms
      );
      if (sustainedSec >= LIP_SYNC_CONFIG.emphasisMinHighSustainedSec) {
        highScore += ratio - LIP_SYNC_CONFIG.emphasisHighThresholdRatio + 0.25;
      }
    }

    if (e.hasExclamation) {
      highScore += LIP_SYNC_CONFIG.emphasisExclamationBoost;
    }

    if (highScore >= LIP_SYNC_CONFIG.emphasisExclamationMinScore) {
      highCandidates.push({ idx: e.idx, score: highScore });
    } else if (
      !e.hasExclamation &&
      hasDynamicRange &&
      ratio <= LIP_SYNC_CONFIG.emphasisLowThresholdRatio
    ) {
      lowCandidates.push({
        idx: e.idx,
        score: LIP_SYNC_CONFIG.emphasisLowThresholdRatio - ratio,
      });
    }
  }

  highCandidates.sort((a, b) => b.score - a.score || a.idx - b.idx);
  lowCandidates.sort((a, b) => b.score - a.score || a.idx - b.idx);

  for (const c of highCandidates.slice(0, maxPerSide)) {
    result[c.idx] = 1;
  }
  for (const c of lowCandidates.slice(0, maxPerSide)) {
    if (result[c.idx] === 0) {
      result[c.idx] = -1;
    }
  }

  return result;
}

/**
 * Returns a new transcript with computed `words[].emphasis` without mutating the input.
 */
export function applyWordEmphasisToTranscript(
  transcript: ParsedTranscript,
  pcmSamples: ArrayLike<number>,
  sampleRate: number
): ParsedTranscript {
  const levels = computeWordEmphasis(transcript.words, pcmSamples, sampleRate);
  return {
    ...transcript,
    words: transcript.words.map((w, i) => ({
      ...w,
      emphasis: levels[i] ?? 0,
    })),
  };
}

/**
 * Strips audio-derived `emphasis` flags from a transcript when audio is removed.
 */
export function clearWordEmphasisFromTranscript(
  transcript: ParsedTranscript
): ParsedTranscript {
  return {
    ...transcript,
    words: transcript.words.map((w) => {
      if (w.emphasis === undefined) return w;
      const copy = { ...w };
      delete copy.emphasis;
      return copy;
    }),
  };
}

/**
 * Applies optional audio emphasis to the active spoken mouth shape:
 * - Only shifts aperture inside B <-> C <-> D (+1 opens B->C->D, -1 closes D->C->B).
 * - Leaves E, F, H, and critical closures A and G untouched.
 * - Never overrides explicit `customOverride` on a phoneme.
 * - Returns subtle centered `mouthScale` (1 ± 0.06) only for active non-critical spoken shapes.
 */
export function applyMouthEmphasis(
  letter: string,
  emphasis: WordEmphasis | undefined,
  hasCustomOverride: boolean,
  isSpeakingNow: boolean
): { letter: string; mouthScale: number } {
  if (!isSpeakingNow || letter === 'X' || !emphasis) {
    return { letter, mouthScale: 1 };
  }
  if (hasCustomOverride || isCriticalViseme(letter)) {
    return { letter, mouthScale: 1 };
  }

  let nextLetter = letter;
  if (emphasis === 1) {
    if (letter === 'B') nextLetter = 'C';
    else if (letter === 'C') nextLetter = 'D';
    // D stays D; E/F/H keep their own shape
    return {
      letter: nextLetter,
      mouthScale: 1 + LIP_SYNC_CONFIG.emphasisMouthScaleDelta,
    };
  }

  if (emphasis === -1) {
    if (letter === 'D') nextLetter = 'C';
    else if (letter === 'C') nextLetter = 'B';
    // B stays B; E/F/H keep their own shape
    return {
      letter: nextLetter,
      mouthScale: 1 - LIP_SYNC_CONFIG.emphasisMouthScaleDelta,
    };
  }

  return { letter, mouthScale: 1 };
}
