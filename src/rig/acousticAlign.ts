import {
  computeFullClipRmsEnvelope,
  downsampleMonoPcm,
  encodeMonoWav,
  type FullClipRmsEnvelope,
} from './audioLipSyncProbe';
import {
  distributeUnitsInSpan,
  segmentTranscriptByPhrases,
  spanishWordToPhonemeUnitsWithRanges,
  type ParsedTranscript,
  type ParsedWord,
  type TimedPhoneme,
  type TranscriptSegment,
} from './elevenLabsParser';
import { isCriticalViseme, LIP_SYNC_CONFIG } from './lipSyncConfig';

export interface SnapWordsToAudioResult {
  transcript: ParsedTranscript;
  adjustedCount: number;
  lowConfidenceCount: number;
  coarseOffsetSec: number;
}

export interface AiTranscriptHealth {
  totalSpoken: number;
  lowConfidenceCount: number;
  silenceFraction: number;
  hasRealSpeechInAudio: boolean;
  exceedsSilenceThreshold: boolean;
}

export interface PlannedAudioChunk {
  index: number;
  chunkStartSec: number;
  chunkEndSec: number;
  coreStartSec: number;
  coreEndSec: number;
  wavBlob: Blob;
  durationSec: number;
}

export interface ChunkedAiTranscriptInput {
  chunkStartSec: number;
  coreStartSec: number;
  coreEndSec: number;
  transcript: ParsedTranscript;
}

const clamp = (v: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, v));

const round3 = (v: number): number => Number(v.toFixed(3));
const round4 = (v: number): number => Number(v.toFixed(4));

function getMaxRmsInWindow(
  env: FullClipRmsEnvelope,
  startSec: number,
  endSec: number
): number {
  const s = clamp(Math.floor(startSec / env.stepSec), 0, env.frameRms.length - 1);
  const e = clamp(Math.ceil(endSec / env.stepSec) - 1, s, env.frameRms.length - 1);
  let maxVal = 0;
  for (let i = s; i <= e; i++) {
    if (env.frameRms[i] > maxVal) maxVal = env.frameRms[i];
  }
  return maxVal;
}

function getMeanRmsInWindow(
  env: FullClipRmsEnvelope,
  startSec: number,
  endSec: number
): number {
  const s = clamp(Math.floor(startSec / env.stepSec), 0, env.frameRms.length - 1);
  const e = clamp(Math.ceil(endSec / env.stepSec) - 1, s, env.frameRms.length - 1);
  let sum = 0;
  let cnt = 0;
  for (let i = s; i <= e; i++) {
    sum += env.frameRms[i];
    cnt++;
  }
  return cnt > 0 ? sum / cnt : 0;
}

/**
 * Estimates global coarse drift (in seconds) between transcript spoken word spans
 * and audio active-speech islands over ±alignMaxGlobalDriftSec.
 * Positive return value means shifting transcript words forward (`t + offset`) aligns with audio.
 */
function estimateCoarseDriftSec(
  words: ParsedWord[],
  env: FullClipRmsEnvelope
): number {
  const n = env.frameRms.length;
  if (n < 10 || words.length === 0) return 0;

  const spoken = words.filter((w) => !w.isAmbientTag && !w.isWhitespace);
  if (spoken.length === 0) return 0;

  // Build smoothed binary audio activity mask
  const audioActive = new Uint8Array(n);
  let activeCount = 0;
  for (let f = 0; f < n; f++) {
    const prev = f > 0 ? env.frameRms[f - 1] : 0;
    const next = f + 1 < n ? env.frameRms[f + 1] : 0;
    if (
      env.frameRms[f] >= env.silenceFloor ||
      (prev >= env.onsetFloor && next >= env.onsetFloor)
    ) {
      audioActive[f] = 1;
      activeCount++;
    }
  }
  if (activeCount < 4) return 0;

  // Build binary word mask
  const wordMask = new Uint8Array(n);
  let wordActiveCount = 0;
  for (const w of spoken) {
    const s = clamp(Math.floor(w.startSec / env.stepSec), 0, n - 1);
    const e = clamp(Math.ceil(w.endSec / env.stepSec) - 1, s, n - 1);
    for (let f = s; f <= e; f++) {
      if (wordMask[f] === 0) {
        wordMask[f] = 1;
        wordActiveCount++;
      }
    }
  }
  if (wordActiveCount < 4) return 0;

  // Guard: if there is a huge mismatch where words sit far inside dead silence while audio
  // speech is far away (>1.5x radius), don't hallucinate global drift on a single silent word
  // unless overall overlap ratio genuinely jumps significantly.
  const maxLagF = Math.round(LIP_SYNC_CONFIG.alignMaxGlobalDriftSec / env.stepSec);
  const stepF = 2; // 20 ms step

  const scoreLag = (lagF: number): number => {
    let overlap = 0;
    let miss = 0;
    for (let f = 0; f < n; f++) {
      const wf = f - lagF;
      const wOn = wf >= 0 && wf < n ? wordMask[wf] : 0;
      const aOn = audioActive[f];
      if (wOn && aOn) overlap++;
      else if (wOn !== aOn) miss++;
    }
    return overlap - 0.3 * miss;
  };

  const zeroScore = scoreLag(0);
  let zeroOverlap = 0;
  for (let f = 0; f < n; f++) {
    if (wordMask[f] && audioActive[f]) zeroOverlap++;
  }

  let bestLagF = 0;
  let bestScore = zeroScore;
  let bestOverlap = zeroOverlap;

  for (let lagF = -maxLagF; lagF <= maxLagF; lagF += stepF) {
    if (lagF === 0) continue;
    let overlap = 0;
    let miss = 0;
    for (let f = 0; f < n; f++) {
      const wf = f - lagF;
      const wOn = wf >= 0 && wf < n ? wordMask[wf] : 0;
      const aOn = audioActive[f];
      if (wOn && aOn) overlap++;
      else if (wOn !== aOn) miss++;
    }
    const sc = overlap - 0.3 * miss;
    if (sc > bestScore) {
      bestScore = sc;
      bestLagF = lagF;
      bestOverlap = overlap;
    }
  }

  const minShiftFrames = Math.round(0.06 / env.stepSec); // >= 60 ms
  if (Math.abs(bestLagF) < minShiftFrames) return 0;

  // Single isolated word should not jump > 250 ms onto an unrelated burst (avoid moving silent words blindly)
  const shiftSec = bestLagF * env.stepSec;
  if (spoken.length === 1 && Math.abs(shiftSec) > 0.25) return 0;

  // Apply coarse shift only when it meaningfully improves word/audio overlap
  const gainRatio = (bestOverlap + 1) / (zeroOverlap + 1);
  if (gainRatio >= 1.2 && bestOverlap >= Math.max(4, wordActiveCount * 0.45)) {
    return round3(shiftSec);
  }
  return 0;
}

/**
 * Anchors bilabial A (M/B/P) phonemes within a word toward the deepest nearby local
 * acoustic energy valley (±45 ms) while keeping neighbor durations positive and bounded.
 */
function anchorBilabialsToValleys(
  phonemes: TimedPhoneme[],
  env: FullClipRmsEnvelope,
  wordStart: number,
  wordEnd: number
): TimedPhoneme[] {
  if (phonemes.length < 2 || wordEnd - wordStart < 0.14) return phonemes;

  const out = phonemes.map((p) => ({ ...p }));
  const wordMaxRms = getMaxRmsInWindow(env, wordStart, wordEnd);
  if (wordMaxRms < env.onsetFloor) return out;

  // Build smoothed (~30 ms) frame array for stable valley search
  const n = env.frameRms.length;
  const smoothRms = (fIdx: number): number => {
    const s = Math.max(0, fIdx - 1);
    const e = Math.min(n - 1, fIdx + 1);
    let acc = 0;
    for (let k = s; k <= e; k++) acc += env.frameRms[k];
    return acc / (e - s + 1);
  };

  const radius = LIP_SYNC_CONFIG.alignBilabialValleyRadiusSec;

  for (let i = 0; i < out.length; i++) {
    const cur = out[i];
    if (cur.v !== 'A') continue;

    const curDur = cur.endSec - cur.startSec;
    const center0 = (cur.startSec + cur.endSec) * 0.5;
    const prev = i > 0 ? out[i - 1] : null;
    const next = i < out.length - 1 ? out[i + 1] : null;

    const minCenter = prev
      ? isCriticalViseme(prev.v)
        ? cur.startSec + curDur * 0.5
        : prev.startSec + 0.025 + curDur * 0.5
      : wordStart + curDur * 0.5;
    const maxCenter = next
      ? isCriticalViseme(next.v)
        ? cur.endSec - curDur * 0.5
        : next.endSec - 0.025 - curDur * 0.5
      : wordEnd - curDur * 0.5;

    if (maxCenter <= minCenter + 0.01) continue;

    const searchFrom = Math.max(minCenter, center0 - radius);
    const searchTo = Math.min(maxCenter, center0 + radius);
    const fFrom = clamp(Math.floor(searchFrom / env.stepSec), 1, n - 2);
    const fTo = clamp(Math.ceil(searchTo / env.stepSec), fFrom, n - 2);

    let bestF = -1;
    let bestVal = Infinity;
    for (let f = fFrom; f <= fTo; f++) {
      const val = smoothRms(f);
      if (val < bestVal) {
        bestVal = val;
        bestF = f;
      }
    }

    if (bestF < 0 || bestVal > wordMaxRms * 0.78) continue;

    const valleyCenter = clamp((bestF + 0.5) * env.stepSec, minCenter, maxCenter);
    const delta = valleyCenter - center0;
    if (Math.abs(delta) < env.stepSec) continue;

    const newStart = round4(clamp(cur.startSec + delta, wordStart, wordEnd - 0.02));
    const newEnd = round4(clamp(newStart + curDur, newStart + 0.02, wordEnd));

    if (prev && newStart < prev.startSec + 0.02) continue;
    if (next && newEnd > next.endSec - 0.02) continue;

    if (prev && !isCriticalViseme(prev.v)) {
      prev.endSec = newStart;
    } else if (prev && newStart < prev.endSec) {
      continue;
    }
    if (next && !isCriticalViseme(next.v)) {
      next.startSec = newEnd;
    } else if (next && newEnd > next.startSec) {
      if (prev) prev.endSec = cur.startSec;
      continue;
    }

    cur.startSec = newStart;
    cur.endSec = newEnd;
  }

  return out;
}

/**
 * Pure forced-alignment post-processor for word-timed transcripts (Gemini IA / Scribe / plain text).
 * - Preserves `elevenlabs_tts_alignment` verbatim (exact character timestamps).
 * - Computes a 10 ms full-clip RMS envelope and adaptive silence/onset thresholds.
 * - Applies coarse phrase drift recovery when clearly beneficial, then snaps each word's
 *   start/end within ±120 ms of clear vocal onsets/offsets.
 * - Marks words sitting on true silence as `lowConfidence: true` without moving them blindly.
 * - Regenerates word phonemes cleanly (anchoring bilabials M/B/P to nearby energy valleys)
 *   while preserving any manual `customOverride`.
 */
export function snapWordsToAudio(
  transcript: ParsedTranscript,
  pcm: ArrayLike<number>,
  sampleRate: number
): SnapWordsToAudioResult {
  if (
    transcript.sourceFormat === 'elevenlabs_tts_alignment' ||
    transcript.words.length === 0 ||
    pcm.length === 0 ||
    sampleRate <= 0
  ) {
    return {
      transcript,
      adjustedCount: 0,
      lowConfidenceCount: 0,
      coarseOffsetSec: 0,
    };
  }

  const env = computeFullClipRmsEnvelope(pcm, sampleRate, LIP_SYNC_CONFIG.alignStepSec);
  const clipDuration = Math.max(transcript.durationSec, env.durationSec);
  const radius = LIP_SYNC_CONFIG.alignSearchRadiusSec;
  const minDur = LIP_SYNC_CONFIG.alignMinWordDurSec;

  // Clip has essentially no audible audio anywhere
  if (env.p95 < 0.005) {
    const words = transcript.words.map((w) =>
      w.isAmbientTag || w.isWhitespace ? w : { ...w, lowConfidence: true }
    );
    return {
      transcript: { ...transcript, words },
      adjustedCount: 0,
      lowConfidenceCount: words.filter((w) => w.lowConfidence).length,
      coarseOffsetSec: 0,
    };
  }

  const coarseOffsetSec = estimateCoarseDriftSec(transcript.words, env);

  const findOnsetNear = (targetSec: number, minSec: number, maxSec: number): number | null => {
    const s = clamp(Math.floor(Math.max(minSec, targetSec - radius) / env.stepSec), 0, env.frameRms.length - 1);
    const e = clamp(Math.ceil(Math.min(maxSec, targetSec + radius) / env.stepSec), s, env.frameRms.length - 1);

    // Search for a rising edge from silence/dip into active voice closest to targetSec
    let bestF = -1;
    let bestDist = Infinity;
    for (let f = s; f <= e; f++) {
      const cur = env.frameRms[f];
      const next = f + 1 < env.frameRms.length ? env.frameRms[f + 1] : cur;
      const prev1 = f > 0 ? env.frameRms[f - 1] : 0;
      const prev2 = f > 1 ? env.frameRms[f - 2] : 0;
      const wasQuietOrDip =
        (prev1 < env.silenceFloor && prev2 < env.silenceFloor * 1.2) ||
        prev1 < cur * 0.45;
      const isActive = cur >= env.onsetFloor && (next >= env.silenceFloor || cur >= env.onsetFloor * 1.2);
      if (wasQuietOrDip && isActive) {
        const t = f * env.stepSec;
        const dist = Math.abs(t - targetSec);
        if (dist < bestDist) {
          bestDist = dist;
          bestF = f;
        }
      }
    }
    return bestF >= 0 ? bestF * env.stepSec : null;
  };

  const findOffsetNear = (targetSec: number, minSec: number, maxSec: number): number | null => {
    const s = clamp(Math.floor(Math.max(minSec, targetSec - radius) / env.stepSec), 0, env.frameRms.length - 1);
    const e = clamp(Math.ceil(Math.min(maxSec, targetSec + radius) / env.stepSec), s, env.frameRms.length - 1);

    let bestF = -1;
    let bestDist = Infinity;
    for (let f = s; f <= e; f++) {
      const prev = f > 0 ? env.frameRms[f - 1] : 0;
      const cur = env.frameRms[f];
      const next = f + 1 < env.frameRms.length ? env.frameRms[f + 1] : 0;
      const dropsToSilence =
        prev >= env.onsetFloor * 0.85 &&
        cur < env.silenceFloor &&
        next < env.silenceFloor * 1.2;
      if (dropsToSilence) {
        const t = f * env.stepSec;
        const dist = Math.abs(t - targetSec);
        if (dist < bestDist) {
          bestDist = dist;
          bestF = f;
        }
      }
    }
    return bestF >= 0 ? bestF * env.stepSec : null;
  };

  const newWords: ParsedWord[] = [];
  const allPhonemes: TimedPhoneme[] = [];
  let adjustedCount = 0;
  let lowConfidenceCount = 0;
  let prevEndSec = 0;

  for (let wi = 0; wi < transcript.words.length; wi++) {
    const orig = transcript.words[wi];
    if (orig.isAmbientTag || orig.isWhitespace) {
      const cloned: ParsedWord = {
        ...orig,
        phonemes: orig.phonemes.map((p) => ({ ...p })),
      };
      newWords.push(cloned);
      allPhonemes.push(...cloned.phonemes);
      prevEndSec = Math.max(prevEndSec, cloned.endSec);
      continue;
    }

    const shiftedStart = clamp(orig.startSec + coarseOffsetSec, prevEndSec, clipDuration - minDur);
    const shiftedEnd = clamp(
      Math.max(shiftedStart + minDur, orig.endSec + coarseOffsetSec),
      shiftedStart + minDur,
      clipDuration
    );

    const maxInsideWord = getMaxRmsInWindow(env, shiftedStart, shiftedEnd);
    const meanInsideWord = getMeanRmsInWindow(env, shiftedStart, shiftedEnd);
    const maxNearWord = getMaxRmsInWindow(
      env,
      Math.max(prevEndSec, shiftedStart - radius),
      Math.min(clipDuration, shiftedEnd + radius)
    );

    // Word has almost zero energy inside its span AND nothing nearby -> mark lowConfidence & don't move blindly
    const isSilentWord =
      maxInsideWord < env.silenceFloor &&
      meanInsideWord < env.silenceFloor * 0.7 &&
      maxNearWord < env.onsetFloor;

    if (isSilentWord) {
      lowConfidenceCount++;
      const safeStart = round3(Math.max(prevEndSec, orig.startSec));
      const safeEnd = round3(Math.max(safeStart + minDur, orig.endSec));
      const clonedPhonemes = orig.phonemes.map((p) => ({ ...p }));
      newWords.push({
        ...orig,
        startSec: safeStart,
        endSec: safeEnd,
        lowConfidence: true,
        phonemes: clonedPhonemes,
      });
      allPhonemes.push(...clonedPhonemes);
      prevEndSec = safeEnd;
      continue;
    }

    // If word itself fell in silence (e.g. a single word off by <=120ms) while nearby has energy,
    // use local search centered on shifted bounds without jumping across prevEndSec.
    let nextStart = shiftedStart;
    let nextEnd = shiftedEnd;

    const snappedOnset = findOnsetNear(shiftedStart, prevEndSec, Math.max(prevEndSec, shiftedEnd - minDur));
    if (snappedOnset !== null) {
      nextStart = clamp(snappedOnset, prevEndSec, Math.max(prevEndSec, shiftedEnd - minDur));
    }

    const nextWordOrig = transcript.words[wi + 1];
    const nextMaxBound = nextWordOrig
      ? Math.min(clipDuration, Math.max(nextStart + minDur, nextWordOrig.startSec + coarseOffsetSec + radius * 0.5))
      : clipDuration;

    const snappedOffset = findOffsetNear(shiftedEnd, nextStart + minDur, nextMaxBound);
    if (snappedOffset !== null) {
      nextEnd = clamp(snappedOffset, nextStart + minDur, nextMaxBound);
    } else if (nextEnd < nextStart + minDur) {
      nextEnd = Math.min(clipDuration, nextStart + minDur);
    }

    // If onset moved forward past shiftedEnd, preserve original duration clamped to clip/next word
    if (nextEnd - nextStart < minDur) {
      nextEnd = Math.min(clipDuration, nextStart + Math.max(minDur, orig.endSec - orig.startSec));
    }

    nextStart = round3(Math.max(prevEndSec, nextStart));
    nextEnd = round3(Math.max(nextStart + minDur, nextEnd));

    const didMove =
      Math.abs(nextStart - orig.startSec) >= 0.015 ||
      Math.abs(nextEnd - orig.endSec) >= 0.015;
    if (didMove) adjustedCount++;

    // Regenerate word phonemes along updated span & anchor bilabials A to energy valleys
    const units = spanishWordToPhonemeUnitsWithRanges(orig.text, transcript.languageCode);
    let rebuiltPhonemes =
      units.length > 0
        ? distributeUnitsInSpan(orig.index, units, nextStart, nextEnd)
        : orig.phonemes.map((p) => ({ ...p }));

    rebuiltPhonemes = anchorBilabialsToValleys(rebuiltPhonemes, env, nextStart, nextEnd);

    // Preserve user's manual customOverride edits if present
    if (orig.phonemes.some((p) => p.customOverride)) {
      rebuiltPhonemes = rebuiltPhonemes.map((ph, idx) => {
        const match = orig.phonemes[idx]?.v === ph.v ? orig.phonemes[idx] : orig.phonemes.find((op) => op.customOverride && op.v === ph.v);
        return match?.customOverride ? { ...ph, customOverride: match.customOverride } : ph;
      });
    }

    newWords.push({
      ...orig,
      startSec: nextStart,
      endSec: nextEnd,
      lowConfidence: false,
      phonemes: rebuiltPhonemes,
    });
    allPhonemes.push(...rebuiltPhonemes);
    prevEndSec = nextEnd;
  }

  // Update segment spans cleanly to match adjusted words, then auto-segment monolithic spans
  const wordMap = new Map(newWords.map((w) => [w.index, w]));
  const updatedSegments: TranscriptSegment[] = transcript.segments.map((seg) => {
    const segWords = seg.wordIndices
      .map((idx) => wordMap.get(idx))
      .filter((w): w is ParsedWord => Boolean(w));
    if (segWords.length === 0) return { ...seg };
    return {
      ...seg,
      startSec: segWords[0].startSec,
      endSec: segWords[segWords.length - 1].endSec,
    };
  });
  const newSegments = segmentTranscriptByPhrases(newWords, updatedSegments);

  return {
    transcript: {
      ...transcript,
      durationSec: Math.max(transcript.durationSec, prevEndSec),
      segments: newSegments,
      words: newWords,
      phonemes: allPhonemes,
    },
    adjustedCount,
    lowConfidenceCount,
    coarseOffsetSec,
  };
}

/**
 * Evaluates what fraction of spoken words sit on silence / low acoustic confidence
 * and whether the audio actually contains audible vocal activity.
 */
export function assessAiTranscriptHealth(
  transcript: ParsedTranscript,
  pcm: ArrayLike<number>,
  sampleRate: number
): AiTranscriptHealth {
  const spoken = transcript.words.filter((w) => !w.isAmbientTag && !w.isWhitespace);
  if (pcm.length === 0 || sampleRate <= 0) {
    return {
      totalSpoken: spoken.length,
      lowConfidenceCount: 0,
      silenceFraction: 0,
      hasRealSpeechInAudio: false,
      exceedsSilenceThreshold: false,
    };
  }

  const env = computeFullClipRmsEnvelope(pcm, sampleRate, LIP_SYNC_CONFIG.alignStepSec);
  let activeFrames = 0;
  for (let f = 0; f < env.frameRms.length; f++) {
    if (env.frameRms[f] >= env.onsetFloor) activeFrames++;
  }
  const hasRealSpeechInAudio = activeFrames * env.stepSec >= 0.12 && env.p95 >= 0.01;

  if (spoken.length === 0) {
    return {
      totalSpoken: 0,
      lowConfidenceCount: 0,
      silenceFraction: 1,
      hasRealSpeechInAudio,
      exceedsSilenceThreshold: hasRealSpeechInAudio,
    };
  }

  let lowCount = 0;
  for (const w of spoken) {
    if (w.lowConfidence) {
      lowCount++;
      continue;
    }
    const maxRms = getMaxRmsInWindow(env, w.startSec, w.endSec);
    if (maxRms < env.silenceFloor) lowCount++;
  }

  const silenceFraction = lowCount / spoken.length;
  return {
    totalSpoken: spoken.length,
    lowConfidenceCount: lowCount,
    silenceFraction,
    hasRealSpeechInAudio,
    exceedsSilenceThreshold: silenceFraction > LIP_SYNC_CONFIG.aiSilenceValidationMaxFraction,
  };
}

/**
 * When AI returned real spoken words whose timestamps completely drifted into silence,
 * preserves the written dialogue and punctuation by remapping words proportionally across
 * the real acoustic speech bursts detected by offline extraction before running fine snap.
 */
export function recoverAiWordsOntoAcousticBursts(
  aiTranscript: ParsedTranscript,
  offlineTranscript: ParsedTranscript,
  pcm: ArrayLike<number>,
  sampleRate: number
): ParsedTranscript {
  const aiWords = aiTranscript.words.filter((w) => !w.isAmbientTag && !w.isWhitespace);
  const bursts = offlineTranscript.words;
  if (aiWords.length === 0 || bursts.length === 0) return offlineTranscript;

  const remappedWords: ParsedWord[] = [];
  const remappedPhonemes: TimedPhoneme[] = [];

  // Map word groups proportionally onto acoustic burst spans (preserves long pauses between bursts)
  const totalBurstDur = bursts.reduce((s, b) => s + Math.max(0.05, b.endSec - b.startSec), 0) || 1;
  const totalChars = aiWords.reduce((s, w) => s + Math.max(1, w.cleanText.length), 0) || 1;

  // Build piecewise linear timeline over active acoustic bursts
  const burstStarts: number[] = [];
  let accBurst = 0;
  for (const b of bursts) {
    burstStarts.push(accBurst);
    accBurst += Math.max(0.05, b.endSec - b.startSec);
  }

  const mapProgressToAudioSec = (u01: number): { tSec: number; burstIdx: number } => {
    const targetDur = clamp(u01, 0, 1) * totalBurstDur;
    for (let i = 0; i < bursts.length; i++) {
      const b = bursts[i];
      const bDur = Math.max(0.05, b.endSec - b.startSec);
      if (targetDur <= burstStarts[i] + bDur + 1e-6 || i === bursts.length - 1) {
        const local = clamp((targetDur - burstStarts[i]) / bDur, 0, 1);
        return { tSec: b.startSec + local * bDur, burstIdx: i };
      }
    }
    const lastIdx = bursts.length - 1;
    return { tSec: bursts[lastIdx].endSec, burstIdx: lastIdx };
  };

  let charAcc = 0;
  for (let i = 0; i < aiWords.length; i++) {
    const w = aiWords[i];
    let sSec: number;
    let eSec: number;
    if (aiWords.length === bursts.length) {
      sSec = bursts[i].startSec;
      eSec = bursts[i].endSec;
    } else {
      const wWeight = Math.max(1, w.cleanText.length);
      const startMap = mapProgressToAudioSec(charAcc / totalChars);
      charAcc += wWeight;
      const endMap = mapProgressToAudioSec(charAcc / totalChars);
      sSec = startMap.tSec;
      eSec = endMap.tSec;
      // Avoid spanning a single word's start from the tail of burst[k] across silence into burst[k+1]
      if (endMap.burstIdx > startMap.burstIdx) {
        const prevB = bursts[startMap.burstIdx];
        const nextB = bursts[endMap.burstIdx];
        if (prevB.endSec - sSec < 0.04) {
          sSec = nextB.startSec;
        }
      }
    }
    sSec = round3(sSec);
    eSec = round3(Math.max(sSec + LIP_SYNC_CONFIG.alignMinWordDurSec, eSec));
    const units = spanishWordToPhonemeUnitsWithRanges(w.text, aiTranscript.languageCode);
    const phs = distributeUnitsInSpan(i, units, sSec, eSec);
    remappedPhonemes.push(...phs);
    remappedWords.push({
      ...w,
      id: `w_${i}`,
      index: i,
      startSec: sSec,
      endSec: eSec,
      lowConfidence: false,
      phonemes: phs,
    });
  }

  const rawSegments: TranscriptSegment[] = [
    {
      id: 'seg_0',
      text: remappedWords.map((w) => w.text).join(' '),
      startSec: remappedWords[0].startSec,
      endSec: remappedWords[remappedWords.length - 1].endSec,
      speakerName: aiTranscript.segments[0]?.speakerName || 'Hablante',
      wordIndices: remappedWords.map((w) => w.index),
      ...(aiTranscript.segments[0]?.emotionHint
        ? { emotionHint: aiTranscript.segments[0].emotionHint }
        : {}),
      ...(aiTranscript.segments[0]?.paceHint
        ? { paceHint: aiTranscript.segments[0].paceHint }
        : {}),
    },
  ];
  const recovered: ParsedTranscript = {
    ...aiTranscript,
    durationSec: Math.max(aiTranscript.durationSec, offlineTranscript.durationSec),
    segments: segmentTranscriptByPhrases(remappedWords, rawSegments),
    words: remappedWords,
    phonemes: remappedPhonemes,
  };

  return snapWordsToAudio(recovered, pcm, sampleRate).transcript;
}

/**
 * Splits long decoded PCM audio (> aiChunkThresholdSec) into ~40 s 16 kHz mono WAV chunks,
 * selecting each cut at the quietest 100 ms silence pocket near the target cut so words
 * are not sliced mid-syllable, with ±1.5 s overlap for clean boundary stitching.
 */
export function planAudioChunksForLipSync(
  pcm: Float32Array,
  sampleRate: number
): PlannedAudioChunk[] {
  const safeRate = Math.max(1, sampleRate);
  const totalDur = pcm.length / safeRate;
  const targetSec = LIP_SYNC_CONFIG.aiChunkTargetSec;
  const overlapSec = LIP_SYNC_CONFIG.aiChunkOverlapSec;

  if (totalDur <= LIP_SYNC_CONFIG.aiChunkThresholdSec) {
    const resampled = downsampleMonoPcm(pcm, safeRate, LIP_SYNC_CONFIG.aiChunkSampleRate);
    return [
      {
        index: 0,
        chunkStartSec: 0,
        chunkEndSec: round3(totalDur),
        coreStartSec: 0,
        coreEndSec: round3(totalDur),
        wavBlob: encodeMonoWav(resampled, LIP_SYNC_CONFIG.aiChunkSampleRate),
        durationSec: round3(totalDur),
      },
    ];
  }

  // Find quietest cut boundaries around targetSec intervals (guaranteeing >= 2 chunks when totalDur > threshold)
  const env = computeFullClipRmsEnvelope(pcm, safeRate, 0.02); // 20 ms windows
  const cutBoundaries: number[] = [0];
  let cursor = totalDur <= targetSec * 1.65 ? totalDur * 0.5 : targetSec;
  while (totalDur - cursor >= 10) {
    const searchStart = Math.max(cutBoundaries[cutBoundaries.length - 1] + 8, cursor - Math.min(12, targetSec * 0.4));
    const searchEnd = Math.min(totalDur - 6, cursor + Math.min(12, targetSec * 0.4));
    if (searchEnd <= searchStart) {
      cutBoundaries.push(round3(cursor));
      cursor += targetSec;
      continue;
    }
    const fStart = clamp(Math.floor(searchStart / env.stepSec), 0, env.frameRms.length - 1);
    const fEnd = clamp(Math.ceil(searchEnd / env.stepSec), fStart, env.frameRms.length - 1);

    // Find quietest 100 ms (5-frame) window
    let bestF = Math.round(cursor / env.stepSec);
    let bestEnergy = Infinity;
    for (let f = fStart; f <= fEnd; f++) {
      let sum = 0;
      let cnt = 0;
      for (let k = Math.max(0, f - 2); k <= Math.min(env.frameRms.length - 1, f + 2); k++) {
        sum += env.frameRms[k];
        cnt++;
      }
      const avg = sum / Math.max(1, cnt);
      if (avg < bestEnergy) {
        bestEnergy = avg;
        bestF = f;
      }
    }
    const cutSec = round3(clamp(bestF * env.stepSec, searchStart, searchEnd));
    cutBoundaries.push(cutSec);
    cursor = cutSec + targetSec;
  }
  cutBoundaries.push(round3(totalDur));

  const chunks: PlannedAudioChunk[] = [];
  for (let i = 0; i < cutBoundaries.length - 1; i++) {
    const coreStartSec = cutBoundaries[i];
    const coreEndSec = cutBoundaries[i + 1];
    const chunkStartSec = round3(Math.max(0, coreStartSec - (i === 0 ? 0 : overlapSec)));
    const chunkEndSec = round3(
      Math.min(totalDur, coreEndSec + (i === cutBoundaries.length - 2 ? 0 : overlapSec))
    );
    const sIdx = clamp(Math.floor(chunkStartSec * safeRate), 0, pcm.length);
    const eIdx = clamp(Math.ceil(chunkEndSec * safeRate), sIdx + 1, pcm.length);
    const slice = pcm.subarray(sIdx, eIdx);
    const down = downsampleMonoPcm(slice, safeRate, LIP_SYNC_CONFIG.aiChunkSampleRate);
    const wavBlob = encodeMonoWav(down, LIP_SYNC_CONFIG.aiChunkSampleRate);
    chunks.push({
      index: i,
      chunkStartSec,
      chunkEndSec,
      coreStartSec,
      coreEndSec,
      wavBlob,
      durationSec: round3(chunkEndSec - chunkStartSec),
    });
  }

  return chunks;
}

/**
 * Stitches chunked AI transcripts cleanly by shifting each chunk by `chunkStartSec`
 * and splitting strictly at each `coreEndSec` midpoint so repeated real words ("no, no")
 * are never dropped while overlap duplicates are discarded cleanly.
 */
export function mergeChunkedAiTranscripts(
  chunks: ChunkedAiTranscriptInput[],
  totalDurationSec?: number
): ParsedTranscript {
  if (chunks.length === 0) {
    return {
      sourceFormat: 'elevenlabs_scribe',
      languageCode: 'spa',
      durationSec: Math.max(1, totalDurationSec ?? 1),
      segments: [],
      words: [],
      phonemes: [],
    };
  }

  const languageCode = chunks[0].transcript.languageCode || 'spa';
  const mergedWords: ParsedWord[] = [];
  const mergedPhonemes: TimedPhoneme[] = [];
  const wordMeta: Array<{
    speakerName: string;
    emotionHint?: string;
    paceHint?: 'slow' | 'normal' | 'fast';
    srcSegKey: string;
  }> = [];

  for (let c = 0; c < chunks.length; c++) {
    const ch = chunks[c];
    const isFirst = c === 0;
    const isLast = c === chunks.length - 1;
    const leftBound = isFirst ? -Infinity : ch.coreStartSec;
    const rightBound = isLast ? Infinity : ch.coreEndSec;

    // Build lookup from local word index -> local source segment metadata
    const segByWordIdx = new Map<number, { seg: TranscriptSegment; segPos: number }>();
    ch.transcript.segments.forEach((seg, segPos) => {
      for (const wi of seg.wordIndices) {
        segByWordIdx.set(wi, { seg, segPos });
      }
    });

    for (const w of ch.transcript.words) {
      if (w.isWhitespace) continue;
      const gStart = round3(w.startSec + ch.chunkStartSec);
      const gEnd = round3(Math.max(gStart + 0.02, w.endSec + ch.chunkStartSec));
      const mid = (gStart + gEnd) * 0.5;

      // Ownership rule: a word belongs to chunk `c` iff its midpoint lies inside [coreStart, coreEnd]
      if (mid < leftBound || mid > rightBound) continue;

      const prev = mergedWords[mergedWords.length - 1];
      let finalStart = gStart;
      let finalEnd = gEnd;
      if (prev && finalStart < prev.endSec) {
        const trimPrev = Math.max(prev.startSec + 0.04, finalStart);
        if (trimPrev < prev.endSec) {
          prev.endSec = round3(trimPrev);
          // Trim trailing phonemes of prev if needed
          for (const p of prev.phonemes) {
            if (p.endSec > prev.endSec) p.endSec = round4(Math.max(p.startSec + 0.01, prev.endSec));
          }
        }
        finalStart = Math.max(finalStart, prev.endSec);
        finalEnd = Math.max(finalStart + 0.02, finalEnd);
      }

      const newWordIdx = mergedWords.length;
      const durRatio =
        w.endSec > w.startSec
          ? (finalEnd - finalStart) / (w.endSec - w.startSec)
          : 1;
      const shiftedPhonemes: TimedPhoneme[] = w.phonemes.map((p, pi) => {
        const relStart = p.startSec - w.startSec;
        const relEnd = p.endSec - w.startSec;
        const ps = round4(finalStart + relStart * durRatio);
        const pe = round4(Math.max(ps + 0.01, finalStart + relEnd * durRatio));
        return {
          ...p,
          id: `ph_${newWordIdx}_${pi}`,
          wordIndex: newWordIdx,
          startSec: ps,
          endSec: pe,
        };
      });

      const clonedWord: ParsedWord = {
        ...w,
        id: `w_${newWordIdx}`,
        index: newWordIdx,
        startSec: round3(finalStart),
        endSec: round3(finalEnd),
        phonemes: shiftedPhonemes,
      };
      mergedWords.push(clonedWord);
      mergedPhonemes.push(...shiftedPhonemes);

      const segInfo = segByWordIdx.get(w.index);
      const srcSeg = segInfo?.seg ?? ch.transcript.segments[0];
      wordMeta.push({
        speakerName: srcSeg?.speakerName || 'Hablante',
        emotionHint: srcSeg?.emotionHint,
        paceHint: srcSeg?.paceHint,
        srcSegKey: `${c}:${segInfo?.segPos ?? 0}`,
      });
    }
  }

  const maxEnd =
    mergedWords.length > 0
      ? Math.max(...mergedWords.map((w) => w.endSec))
      : 0;
  const durationSec = Math.max(
    1,
    round3(Math.max(totalDurationSec ?? 0, maxEnd + 0.25))
  );

  const groupedSegments: TranscriptSegment[] = [];
  for (let i = 0; i < mergedWords.length; i++) {
    const m = wordMeta[i];
    const w = mergedWords[i];
    const prevSeg = groupedSegments[groupedSegments.length - 1];
    const prevMeta = i > 0 ? wordMeta[i - 1] : null;
    const sameGroup =
      prevSeg &&
      prevMeta &&
      prevMeta.srcSegKey === m.srcSegKey &&
      prevMeta.emotionHint === m.emotionHint &&
      prevMeta.paceHint === m.paceHint &&
      w.startSec - prevSeg.endSec < LIP_SYNC_CONFIG.autoSegmentPauseSec;
    if (sameGroup) {
      prevSeg.wordIndices.push(w.index);
      prevSeg.endSec = w.endSec;
      prevSeg.text = `${prevSeg.text} ${w.text}`.trim();
    } else {
      groupedSegments.push({
        id: `seg_${groupedSegments.length}`,
        text: w.text,
        startSec: w.startSec,
        endSec: w.endSec,
        speakerName: m.speakerName,
        wordIndices: [w.index],
        ...(m.emotionHint ? { emotionHint: m.emotionHint } : {}),
        ...(m.paceHint ? { paceHint: m.paceHint } : {}),
      });
    }
  }

  const segments = segmentTranscriptByPhrases(mergedWords, groupedSegments);

  return {
    sourceFormat: chunks[0].transcript.sourceFormat,
    languageCode,
    durationSec,
    segments,
    words: mergedWords,
    phonemes: mergedPhonemes,
  };
}
