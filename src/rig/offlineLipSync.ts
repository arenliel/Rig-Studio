import type { MouthLetter } from '../types/rig';
import type { ParsedTranscript, ParsedWord, TimedPhoneme, TranscriptSegment } from './elevenLabsParser';
import { LIP_SYNC_CONFIG } from './lipSyncConfig';

export interface OfflineLipSyncOptions {
  fps?: number;
  /** Silence threshold override in PCM amplitude [0..1] */
  silenceThreshold?: number;
}

interface FrameAcousticMetrics {
  rms: number;
  zcr: number;
  highRatio: number;
  lowRatio: number;
}

/**
 * Computes zero-crossing rate of a PCM window.
 */
function computeZcr(pcm: Float32Array, start: number, end: number): number {
  if (end <= start + 1) return 0;
  let crossings = 0;
  for (let i = start + 1; i < end; i++) {
    if ((pcm[i] >= 0 && pcm[i - 1] < 0) || (pcm[i] < 0 && pcm[i - 1] >= 0)) {
      crossings++;
    }
  }
  return crossings / (end - start);
}

/**
 * Computes RMS energy and high/low spectral balance via first-order difference and averaging filters.
 */
function computeSpectralBalance(
  pcm: Float32Array,
  start: number,
  end: number
): { rms: number; highRatio: number; lowRatio: number } {
  const len = end - start;
  if (len <= 1) return { rms: 0, highRatio: 0, lowRatio: 0 };

  let sumSq = 0;
  let diffSq = 0;
  let lowSum = 0;

  for (let i = start; i < end; i++) {
    const val = pcm[i] || 0;
    sumSq += val * val;
    if (i > start) {
      const prev = pcm[i - 1] || 0;
      const diff = val - prev;
      diffSq += diff * diff;
      const smooth = (val + prev) * 0.5;
      lowSum += smooth * smooth;
    }
  }

  const rms = Math.sqrt(sumSq / len);
  const diffRms = Math.sqrt(diffSq / Math.max(1, len - 1));
  const lowRms = Math.sqrt(lowSum / Math.max(1, len - 1));

  const highRatio = rms > 1e-4 ? diffRms / rms : 0;
  const lowRatio = rms > 1e-4 ? lowRms / rms : 0;

  return { rms, highRatio, lowRatio };
}

/**
 * Assigns an appropriate wordIndex to a timestamp midpoint against sorted word spans.
 */
function findClosestWordIndex(words: ParsedWord[], midSec: number): number {
  if (words.length === 0) return 0;
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (midSec >= w.startSec - 1e-4 && midSec <= w.endSec + 1e-4) {
      return i;
    }
    const dist =
      midSec < w.startSec ? w.startSec - midSec : midSec - w.endSec;
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Pure 100% offline acoustic-spectral lip-sync engine (Web Audio API compatible).
 * Analyzes audio PCM waveforms directly in the browser without server calls:
 * - Detects silence & speech pauses ('X').
 * - High-frequency friction & ZCR for fricatives/sibilants ('G': F, V, S, SH, CH).
 * - Voiced plosive bursts & inter-syllabic dips for bilabials ('A': P, B, M).
 * - Alveolar/liquid transitions ('H': L, R).
 * - Formant balance (open jaw vs spread smile vs rounded lips) for vowels (D, C, B, E, F).
 */
export function extractOfflineLipSync(
  pcm: Float32Array,
  sampleRate: number,
  opts?: OfflineLipSyncOptions
): ParsedTranscript {
  const analysisRateHz = Math.max(
    Math.round(1 / LIP_SYNC_CONFIG.offlineStepSec),
    opts?.fps ? Math.round(opts.fps) : 100
  );
  const safeRate = Math.max(1, sampleRate);
  const totalSamples = pcm.length;
  const durationSec = totalSamples / safeRate;

  if (totalSamples === 0 || durationSec <= 0) {
    return {
      sourceFormat: 'plain_text',
      languageCode: 'auto',
      durationSec: 1,
      segments: [],
      words: [],
      phonemes: [],
    };
  }

  const totalSteps = Math.max(1, Math.ceil(durationSec * analysisRateHz));

  // Pass 1: Compute per-step (10 ms) acoustic metrics
  const frameMetrics: FrameAcousticMetrics[] = new Array(totalSteps);
  const nonZeroRms: number[] = [];

  for (let f = 0; f < totalSteps; f++) {
    const s = Math.floor((f / analysisRateHz) * safeRate);
    const e = Math.min(totalSamples, Math.max(s + 1, Math.ceil(((f + 1) / analysisRateHz) * safeRate)));
    const { rms, highRatio, lowRatio } = computeSpectralBalance(pcm, s, e);
    const zcr = computeZcr(pcm, s, e);
    frameMetrics[f] = { rms, zcr, highRatio, lowRatio };
    if (rms > 0.005) nonZeroRms.push(rms);
  }

  nonZeroRms.sort((a, b) => a - b);
  const p10 = nonZeroRms[Math.floor(nonZeroRms.length * 0.1)] || 0.008;
  const p50 = nonZeroRms[Math.floor(nonZeroRms.length * 0.5)] || 0.04;
  const p95 = nonZeroRms[Math.floor(nonZeroRms.length * 0.95)] || 0.15;
  const silenceFloor = Math.max(0.006, opts?.silenceThreshold ?? p10 * 0.55);

  // Energy gate for fricative 'G' prevents faint breaths with high ZCR from triggering G,
  // while capping below p95 ensures uniform high-frequency test clips still trigger G cleanly.
  const fricativeFloor = Math.min(
    p95 * 0.65,
    Math.max(
      LIP_SYNC_CONFIG.offlineFricativeMinRmsAbs,
      silenceFloor * 1.9,
      p50 * LIP_SYNC_CONFIG.offlineFricativeMinRmsRatio
    )
  );

  // Neighbor window ~40 ms so bilabial dips (55 ms) are detected regardless of 10 ms step size
  const dipLookSteps = Math.max(1, Math.round(0.04 * analysisRateHz));

  const maxNeighborRms = (center: number, dir: -1 | 1): number => {
    let best = 0;
    for (let d = 1; d <= dipLookSteps; d++) {
      const idx = center + dir * d;
      if (idx >= 0 && idx < totalSteps && frameMetrics[idx].rms > best) {
        best = frameMetrics[idx].rms;
      }
    }
    return best;
  };

  // Pass 2: Assign raw viseme per 10 ms step
  const rawVisemes: Array<MouthLetter | 'X'> = new Array(totalSteps);

  for (let f = 0; f < totalSteps; f++) {
    const { rms, zcr, highRatio, lowRatio } = frameMetrics[f];
    const prevRms = f > 0 ? frameMetrics[f - 1].rms : 0;
    const nextRms = f < totalSteps - 1 ? frameMetrics[f + 1].rms : 0;
    const maxPrevWin = maxNeighborRms(f, -1);
    const maxNextWin = maxNeighborRms(f, 1);

    if (rms < silenceFloor) {
      rawVisemes[f] = 'X';
      continue;
    }

    const normLoudness = Math.max(
      0,
      Math.min(1, (rms - silenceFloor) / Math.max(1e-4, p95 - silenceFloor))
    );

    // 1. Bilabial closure ('A': P, B, M):
    //    Checked early when clearly inside an inter-syllabic energy dip between voiced neighbors
    //    or sharp low-frequency plosive release after silence; fricatives require higher ZCR + energy gate.
    const isClosureDip =
      rms < p50 * 0.45 &&
      maxPrevWin > p50 * 0.68 &&
      maxNextWin > p50 * 0.68 &&
      zcr < 0.22;
    const isSharpPlosiveOnset =
      prevRms < silenceFloor * 1.35 &&
      rms >= silenceFloor * 2.4 &&
      maxNextWin >= rms * 0.85 &&
      lowRatio >= 0.78 &&
      highRatio < 1.05;

    if (isClosureDip || isSharpPlosiveOnset) {
      rawVisemes[f] = 'A';
      continue;
    }

    // 2. High-frequency friction / sibilance (F, V, S, SH, CH) with breath-noise energy gate
    if (
      rms >= fricativeFloor &&
      (zcr >= 0.18 || (highRatio > 1.35 && zcr >= 0.12))
    ) {
      rawVisemes[f] = 'G';
      continue;
    }

    // 3. Resonance discrimination for vowels and liquids
    if (normLoudness > 0.65 && lowRatio >= 0.85) {
      rawVisemes[f] = 'D'; // Wide open jaw ('a')
    } else if (highRatio > 1.05 && lowRatio < 0.75) {
      rawVisemes[f] = normLoudness > 0.4 ? 'C' : 'B'; // Spread / narrow ('e', 'i')
    } else if (lowRatio >= 0.88 && highRatio < 0.72) {
      rawVisemes[f] = normLoudness > 0.35 ? 'E' : 'F'; // Rounded ('o', 'u')
    } else if (
      normLoudness >= 0.25 &&
      normLoudness <= 0.45 &&
      lowRatio >= 0.78 &&
      zcr < 0.08 &&
      maxPrevWin > rms &&
      maxNextWin > rms
    ) {
      rawVisemes[f] = 'H'; // Brief alveolar/liquid dip ('l', 'r')
    } else if (normLoudness > 0.28) {
      rawVisemes[f] = 'C';
    } else {
      rawVisemes[f] = 'B';
    }
  }

  // Pass 3: Smooth brief silence gaps (<= 20 ms) between active steps
  const smoothGapSteps = Math.max(1, Math.round(0.02 / LIP_SYNC_CONFIG.offlineStepSec));
  for (let f = 1; f < totalSteps - 1; f++) {
    if (rawVisemes[f] === 'X' && rawVisemes[f - 1] !== 'X') {
      let gapEnd = f;
      while (gapEnd + 1 < totalSteps && rawVisemes[gapEnd + 1] === 'X' && gapEnd - f + 1 <= smoothGapSteps) {
        gapEnd++;
      }
      if (gapEnd + 1 < totalSteps && rawVisemes[gapEnd + 1] !== 'X' && gapEnd - f + 1 <= smoothGapSteps) {
        for (let k = f; k <= gapEnd; k++) rawVisemes[k] = rawVisemes[f - 1];
      }
    }
  }

  // Pass 4: Build contiguous active speech bursts (words) and strip micro-glitches (< 80 ms)
  const minWordSteps = Math.max(2, Math.round(0.08 * analysisRateHz));
  const words: ParsedWord[] = [];

  let burstStart: number | null = null;
  for (let f = 0; f <= totalSteps; f++) {
    const isSpeech = f < totalSteps && rawVisemes[f] !== 'X';
    if (isSpeech && burstStart === null) {
      burstStart = f;
    } else if (!isSpeech && burstStart !== null) {
      const lenSteps = f - burstStart;
      if (lenSteps >= minWordSteps) {
        const startSec = Number((burstStart / analysisRateHz).toFixed(3));
        const endSec = Number((f / analysisRateHz).toFixed(3));
        const wIdx = words.length;
        const label = `[Voz ${wIdx + 1}]`;
        words.push({
          id: `off_w_${wIdx}`,
          index: wIdx,
          text: label,
          cleanText: label,
          isAmbientTag: false,
          isWhitespace: false,
          startSec,
          endSec,
          punctuation: '',
          phonemes: [],
        });
      } else {
        for (let m = burstStart; m < f; m++) {
          rawVisemes[m] = 'X';
        }
      }
      burstStart = null;
    }
  }

  // Pass 5: Consolidate viseme runs (at full 10 ms continuous precision) and attach to words
  const phonemes: TimedPhoneme[] = [];
  if (words.length > 0) {
    let runViseme: MouthLetter | 'X' = rawVisemes[0];
    let runStartF = 0;

    for (let f = 1; f <= totalSteps; f++) {
      const nextV: MouthLetter | 'X' = f < totalSteps ? rawVisemes[f] : 'X';
      if (f === totalSteps || nextV !== runViseme) {
        if (runViseme !== 'X') {
          const startSec = Number((runStartF / analysisRateHz).toFixed(3));
          const endSec = Number((f / analysisRateHz).toFixed(3));
          if (endSec > startSec) {
            const midSec = (startSec + endSec) * 0.5;
            const wordIndex = findClosestWordIndex(words, midSec);
            const ph: TimedPhoneme = {
              id: `off_p_${phonemes.length}`,
              wordIndex,
              v: runViseme,
              txt: runViseme,
              startSec,
              endSec,
              role: runViseme === 'A' || runViseme === 'G' ? 'critical' : 'vowel',
            };
            phonemes.push(ph);
            words[wordIndex].phonemes.push(ph);
          }
        }
        runViseme = nextV;
        runStartF = f;
      }
    }
  }

  const segments: TranscriptSegment[] =
    words.length > 0
      ? [
          {
            id: 'seg_offline_0',
            text: words.map((w) => w.text).join(' '),
            startSec: words[0].startSec,
            endSec: words[words.length - 1].endSec,
            speakerName: 'Pista de Audio',
            wordIndices: words.map((w) => w.index),
          },
        ]
      : [];

  return {
    sourceFormat: 'plain_text',
    languageCode: 'auto',
    durationSec: Number(Math.max(0.5, durationSec).toFixed(3)),
    segments,
    words,
    phonemes,
  };
}

/**
 * Merges an offline acoustic-spectral lip-sync with an external ElevenLabs / script JSON.
 * Preserves the written spoken words and punctuation from the external transcript
 * (vital for placing expressions, gestures, and reading dialogue on the timeline)
 * and cleanly remaps phoneme wordIndex associations so emphasis and word highlighting stay accurate.
 */
export function mergeOfflineLipSyncWithTranscript(
  offline: ParsedTranscript,
  external: ParsedTranscript,
  options?: { preferAcousticPhonemes?: boolean }
): ParsedTranscript {
  const preferAcoustic = options?.preferAcousticPhonemes ?? false;
  const targetWords: ParsedWord[] =
    external.words.length > 0
      ? external.words.map((w) => ({ ...w, phonemes: [] }))
      : offline.words.map((w) => ({ ...w, phonemes: [] }));

  const sourcePhonemes =
    preferAcoustic && offline.phonemes.length > 0
      ? offline.phonemes
      : external.phonemes.length > 0
        ? external.phonemes
        : offline.phonemes;

  // Remap wordIndex and rebuild each word's phonemes list so emphasis & highlights always align
  const remappedPhonemes: TimedPhoneme[] = sourcePhonemes.map((p) => {
    const midSec = (p.startSec + p.endSec) * 0.5;
    const wordIndex =
      targetWords.length > 0 ? findClosestWordIndex(targetWords, midSec) : 0;
    const cloned: TimedPhoneme = { ...p, wordIndex };
    if (targetWords[wordIndex]) {
      targetWords[wordIndex].phonemes.push(cloned);
    }
    return cloned;
  });

  return {
    sourceFormat: external.sourceFormat,
    languageCode: external.languageCode || offline.languageCode,
    durationSec: Math.max(offline.durationSec, external.durationSec),
    segments: external.segments.length > 0 ? external.segments : offline.segments,
    words: targetWords,
    phonemes: remappedPhonemes,
  };
}
