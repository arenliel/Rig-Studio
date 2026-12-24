import { LIP_SYNC_CONFIG } from './lipSyncConfig';
import type { WordEmphasis } from './audioEmphasis';

export interface AnalyzedAudioEnvelope {
  durationSec: number;
  sampleRate: number;
  fps: number;
  /** Per-frame RMS values (length = ceil(durationSec * fps)). */
  frameRms: Float32Array;
  /** Per-frame normalized energy in [0, 1] scaled against audio p95. */
  frameNorm: Float32Array;
  /** Per-frame emphasis (-1 soft, 0 normal, +1 loud). */
  frameEmphasis: WordEmphasis[];
  /** Downsampled waveform bars in [0, 1] for compact UI display. */
  waveformBars: number[];
  medianRms: number;
  p10: number;
  p90: number;
  hasDynamicRange: boolean;
}

export interface DemoAudioClip {
  blob: Blob;
  url: string;
  pcm: Float32Array;
  sampleRate: number;
  durationSec: number;
  name: string;
  suggestedPhrase: string;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/**
 * Computes per-frame RMS energy, normalized loudness [0..1], relative emphasis
 * (-1 / 0 / +1), and compact waveform peaks from mono PCM samples.
 */
export function analyzeAudioRmsEnvelope(
  pcm: ArrayLike<number>,
  sampleRate: number,
  fps = LIP_SYNC_CONFIG.fps,
  barCount = 96
): AnalyzedAudioEnvelope {
  const safeRate = Math.max(1, sampleRate);
  const len = pcm.length;
  const durationSec = len / safeRate;
  const frameCount = Math.max(1, Math.ceil(durationSec * fps));
  const frameRms = new Float32Array(frameCount);

  for (let f = 0; f < frameCount; f++) {
    const start = Math.floor((f / fps) * safeRate);
    const end = Math.min(len, Math.ceil(((f + 1) / fps) * safeRate));
    if (end <= start) continue;
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const v = pcm[i] || 0;
      sumSq += v * v;
    }
    frameRms[f] = Math.sqrt(sumSq / (end - start));
  }

  // Positive (non-silent) RMS distribution
  const nonZero: number[] = [];
  for (let i = 0; i < frameRms.length; i++) {
    if (frameRms[i] > 0.004) nonZero.push(frameRms[i]);
  }
  nonZero.sort((a, b) => a - b);

  const p10 = quantile(nonZero, 0.1);
  const medianRms = quantile(nonZero, 0.5);
  const p90 = quantile(nonZero, 0.9);
  const p98 = Math.max(0.015, quantile(nonZero, 0.98));
  const silenceFloor = Math.max(0.008, p10 * 0.45);
  const hasDynamicRange =
    medianRms > 1e-5 &&
    p10 > 1e-5 &&
    p90 / p10 >= LIP_SYNC_CONFIG.emphasisMinDynamicRangeRatio;

  const frameNorm = new Float32Array(frameCount);
  const frameEmphasis: WordEmphasis[] = new Array(frameCount).fill(0);
  const highThresh = medianRms * LIP_SYNC_CONFIG.emphasisHighThresholdRatio;
  const lowThresh = medianRms * LIP_SYNC_CONFIG.emphasisLowThresholdRatio;

  for (let f = 0; f < frameCount; f++) {
    const rms = frameRms[f];
    if (rms <= silenceFloor) {
      frameNorm[f] = 0;
      frameEmphasis[f] = 0;
      continue;
    }
    frameNorm[f] = Math.max(0, Math.min(1, (rms - silenceFloor) / Math.max(1e-4, p98 - silenceFloor)));
    if (hasDynamicRange) {
      if (rms >= highThresh) frameEmphasis[f] = 1;
      else if (rms <= lowThresh) frameEmphasis[f] = -1;
    } else if (frameNorm[f] >= 0.85) {
      frameEmphasis[f] = 1;
    } else if (frameNorm[f] <= 0.25) {
      frameEmphasis[f] = -1;
    }
  }

  // Smooth emphasis minimally to avoid single-frame flicker
  const smoothedEmphasis: WordEmphasis[] = [...frameEmphasis];
  for (let f = 1; f < frameCount - 1; f++) {
    if (
      frameEmphasis[f] !== frameEmphasis[f - 1] &&
      frameEmphasis[f - 1] === frameEmphasis[f + 1]
    ) {
      smoothedEmphasis[f] = frameEmphasis[f - 1];
    }
  }

  const waveformBars: number[] = new Array(barCount).fill(0);
  for (let b = 0; b < barCount; b++) {
    const s = Math.floor((b / barCount) * len);
    const e = Math.min(len, Math.max(s + 1, Math.floor(((b + 1) / barCount) * len)));
    let peak = 0;
    const step = Math.max(1, Math.floor((e - s) / 120));
    for (let i = s; i < e; i += step) {
      const a = Math.abs(pcm[i] || 0);
      if (a > peak) peak = a;
    }
    waveformBars[b] = Math.max(0, Math.min(1, peak / Math.max(0.05, p98 * 1.4)));
  }

  return {
    durationSec,
    sampleRate: safeRate,
    fps,
    frameRms,
    frameNorm,
    frameEmphasis: smoothedEmphasis,
    waveformBars,
    medianRms,
    p10,
    p90,
    hasDynamicRange,
  };
}

export interface FullClipRmsEnvelope {
  stepSec: number;
  durationSec: number;
  frameRms: Float32Array;
  p05: number;
  p10: number;
  p25: number;
  p50: number;
  p90: number;
  p95: number;
  silenceFloor: number;
  onsetFloor: number;
  syllableRatePerSec: number;
  syllablePeakTimesSec: number[];
}

/**
 * Computes a fine (default 10 ms) RMS envelope across the ENTIRE clip (including true silence),
 * robust onset/silence floors, and smoothed vocal syllable peaks per second.
 */
export function computeFullClipRmsEnvelope(
  pcm: ArrayLike<number>,
  sampleRate: number,
  stepSec: number = LIP_SYNC_CONFIG.alignStepSec
): FullClipRmsEnvelope {
  const safeRate = Math.max(1, sampleRate);
  const safeStep = Math.max(0.004, stepSec);
  const len = pcm.length;
  const durationSec = len / safeRate;
  const frameCount = Math.max(1, Math.ceil(durationSec / safeStep));
  const frameRms = new Float32Array(frameCount);

  if (len === 0) {
    return {
      stepSec: safeStep,
      durationSec: 0,
      frameRms,
      p05: 0,
      p10: 0,
      p25: 0,
      p50: 0,
      p90: 0,
      p95: 0,
      silenceFloor: 0.01,
      onsetFloor: 0.015,
      syllableRatePerSec: 0,
      syllablePeakTimesSec: [],
    };
  }

  for (let f = 0; f < frameCount; f++) {
    const start = Math.floor(f * safeStep * safeRate);
    const end = Math.min(len, Math.max(start + 1, Math.ceil((f + 1) * safeStep * safeRate)));
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const v = pcm[i] || 0;
      sumSq += v * v;
    }
    frameRms[f] = Math.sqrt(sumSq / (end - start));
  }

  const allSorted = Array.from(frameRms).sort((a, b) => a - b);
  const p05 = quantile(allSorted, 0.05);
  const p10 = quantile(allSorted, 0.1);
  const p25 = quantile(allSorted, 0.25);
  const p50 = quantile(allSorted, 0.5);
  const p90 = quantile(allSorted, 0.9);
  const p95 = quantile(allSorted, 0.95);

  const nonZero = allSorted.filter((v) => v > 0.004);
  const speechP50 = quantile(nonZero, 0.5);
  const speechP90 = quantile(nonZero, 0.9);

  // Adaptive silence floor that works whether the clip is mostly silent or mostly continuous speech:
  // If p10 is near noise floor (p95 / max(p10, 1e-5) >= 4), anchor above p10 noise;
  // otherwise (dense speech with few gaps), anchor well below median speech so soft consonants aren't clipped.
  const hasRealSilencePockets = p95 / Math.max(p10, 1e-5) >= 4;
  const silenceFloor = hasRealSilencePockets
    ? Math.max(0.006, Math.min(speechP50 * 0.28, p10 * 2.1 + 0.003))
    : Math.max(0.006, Math.min(p05 * 1.4 + 0.003, speechP50 * 0.18));
  const onsetFloor = Math.max(silenceFloor * 1.35, Math.min(speechP90 * 0.22, silenceFloor + 0.015));

  // Smooth over ~30 ms window for vocal syllable peak counting (prevents micro-ripples / fricative jitter)
  const smoothHalf = Math.max(1, Math.round(0.015 / safeStep));
  const smoothed = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    let acc = 0;
    let cnt = 0;
    const s = Math.max(0, f - smoothHalf);
    const e = Math.min(frameCount - 1, f + smoothHalf);
    for (let k = s; k <= e; k++) {
      acc += frameRms[k];
      cnt++;
    }
    smoothed[f] = acc / Math.max(1, cnt);
  }

  const minPeakGapFrames = Math.max(1, Math.round(0.085 / safeStep)); // >= 85 ms between syllable nuclei
  const minPeakHeight = Math.max(onsetFloor, speechP50 * 0.25);
  const syllablePeakTimesSec: number[] = [];
  let lastPeakF = -minPeakGapFrames * 2;
  let activeSpeechFrames = 0;
  for (let f = 0; f < frameCount; f++) {
    if (smoothed[f] >= silenceFloor) activeSpeechFrames++;
    if (f <= 0 || f >= frameCount - 1) continue;
    if (
      smoothed[f] >= minPeakHeight &&
      smoothed[f] >= smoothed[f - 1] &&
      smoothed[f] > smoothed[f + 1]
    ) {
      if (f - lastPeakF >= minPeakGapFrames) {
        syllablePeakTimesSec.push(Number(((f + 0.5) * safeStep).toFixed(3)));
        lastPeakF = f;
      } else if (
        syllablePeakTimesSec.length > 0 &&
        smoothed[f] > smoothed[lastPeakF]
      ) {
        syllablePeakTimesSec[syllablePeakTimesSec.length - 1] = Number(
          ((f + 0.5) * safeStep).toFixed(3)
        );
        lastPeakF = f;
      }
    }
  }

  const activeSpeechSec = activeSpeechFrames * safeStep;
  const syllableRatePerSec =
    activeSpeechSec >= 0.15 ? syllablePeakTimesSec.length / activeSpeechSec : 0;

  return {
    stepSec: safeStep,
    durationSec,
    frameRms,
    p05,
    p10,
    p25,
    p50,
    p90,
    p95,
    silenceFloor,
    onsetFloor,
    syllableRatePerSec,
    syllablePeakTimesSec,
  };
}

/**
 * Downsamples mono Float32 PCM to `targetRate` (e.g. 16 kHz) via linear interpolation.
 */
export function downsampleMonoPcm(
  pcm: ArrayLike<number>,
  srcRate: number,
  targetRate = LIP_SYNC_CONFIG.aiChunkSampleRate
): Float32Array {
  const safeSrc = Math.max(1, srcRate);
  const safeDst = Math.max(4000, targetRate);
  if (pcm.length === 0) return new Float32Array(0);
  if (safeSrc === safeDst) {
    const out = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i++) out[i] = pcm[i] || 0;
    return out;
  }
  const ratio = safeSrc / safeDst;
  const outLen = Math.max(1, Math.round(pcm.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = pcm[idx] || 0;
    const b = pcm[Math.min(pcm.length - 1, idx + 1)] ?? a;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

/**
 * Pure energy-to-viseme mapper for testing mouth openness directly from audio volume.
 */
export function mapEnergyToMouthLetter(
  normEnergy: number,
  availableLetters: readonly string[]
): string {
  const has = (l: string) => availableLetters.length === 0 || availableLetters.includes(l);
  const pick = (order: string[]): string => order.find(has) || availableLetters[0] || 'D';

  if (normEnergy < 0.08) return 'X';
  if (normEnergy < 0.24) return pick(['B', 'A', 'G', 'C']);
  if (normEnergy < 0.48) return pick(['C', 'B', 'H', 'D']);
  if (normEnergy < 0.72) return pick(['E', 'D', 'C', 'F']);
  return pick(['D', 'E', 'C', 'F']);
}

export interface AudioPeakEventForAi {
  timeSec: number;
  peakSec: number;
  endSec: number;
  durationSec: number;
  peakNorm: number;
  ratioToMedian: number;
  intensity: 'medium' | 'high' | 'extreme';
  kind: 'impact_spike' | 'loud_burst';
  nearestWord?: string;
}

export interface AudioQuietSpanForAi {
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface AudioDynamicsForAi {
  durationSec: number;
  hasDynamicRange: boolean;
  dynamicRangeRatio: number;
  peakCount: number;
  peaks: AudioPeakEventForAi[];
  quietSpans: AudioQuietSpanForAi[];
}

export interface AudioWordHint {
  text: string;
  startSec: number;
  endSec: number;
  isWhitespace?: boolean;
}

const round3 = (n: number): number => Math.round(n * 1000) / 1000;
const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Extracts acoustic volume peaks (loud speech bursts AND non-verbal transient
 * spikes such as hits, falls, or explosions) plus quiet spans so the AI
 * Scene Director can synchronize camera shakes, accents, and dramatic beats
 * directly to real audio energy.
 */
export function analyzeAudioDynamicsForAi(
  pcm: ArrayLike<number>,
  sampleRate: number,
  words: AudioWordHint[] = [],
  fps = LIP_SYNC_CONFIG.fps
): AudioDynamicsForAi {
  const env = analyzeAudioRmsEnvelope(pcm, sampleRate, fps, 96);
  const safeRate = Math.max(1, sampleRate);
  const len = pcm.length;
  const frameCount = env.frameRms.length;
  const frameMaxAbs = new Float32Array(frameCount);

  for (let f = 0; f < frameCount; f++) {
    const start = Math.floor((f / fps) * safeRate);
    const end = Math.min(len, Math.ceil(((f + 1) / fps) * safeRate));
    let maxA = 0;
    for (let i = start; i < end; i++) {
      const a = Math.abs(pcm[i] || 0);
      if (a > maxA) maxA = a;
    }
    frameMaxAbs[f] = maxA;
  }

  const nonZeroAbs: number[] = [];
  for (let f = 0; f < frameCount; f++) {
    if (frameMaxAbs[f] > 0.01) nonZeroAbs.push(frameMaxAbs[f]);
  }
  nonZeroAbs.sort((a, b) => a - b);
  const p98Abs = Math.max(0.05, quantile(nonZeroAbs, 0.98));
  const medianAbs = Math.max(0.01, quantile(nonZeroAbs, 0.5));
  const dynamicRangeRatio =
    env.p10 > 1e-5 ? round2(env.p90 / env.p10) : env.hasDynamicRange ? 2 : 1;

  const isPeakFrame = new Uint8Array(frameCount);
  const mergeGapFrames = Math.max(1, Math.round(0.14 * fps));

  for (let f = 0; f < frameCount; f++) {
    const rms = env.frameRms[f];
    const norm = env.frameNorm[f];
    const absPeak = frameMaxAbs[f];
    const ratio = env.medianRms > 1e-5 ? rms / env.medianRms : norm * 2;
    const prevRms = f > 0 ? env.frameRms[f - 1] : 0;
    const sharpTransient =
      absPeak >= Math.max(0.18, p98Abs * 0.72) &&
      absPeak >= medianAbs * 1.6 &&
      (prevRms <= 1e-5 || rms / Math.max(1e-4, prevRms) >= 1.75);

    const sustainedLoud =
      norm >= 0.6 && (env.hasDynamicRange ? ratio >= 1.3 : norm >= 0.84);

    if (sharpTransient || sustainedLoud) {
      isPeakFrame[f] = 1;
    }
  }

  // Bridge brief micro-dips inside the same burst/explosion
  let lastOn = -1;
  for (let f = 0; f < frameCount; f++) {
    if (isPeakFrame[f]) {
      if (lastOn >= 0 && f - lastOn <= mergeGapFrames + 1) {
        for (let k = lastOn + 1; k < f; k++) isPeakFrame[k] = 1;
      }
      lastOn = f;
    }
  }

  const findNearestWord = (tSec: number): string | undefined => {
    let bestText: string | undefined;
    let bestDist = 0.28;
    for (const w of words) {
      if (w.isWhitespace || !w.text.trim()) continue;
      if (tSec >= w.startSec && tSec <= w.endSec) {
        return w.text.trim();
      }
      const dist = Math.min(Math.abs(tSec - w.startSec), Math.abs(tSec - w.endSec));
      if (dist < bestDist) {
        bestDist = dist;
        bestText = w.text.trim();
      }
    }
    return bestText;
  };

  const rawPeaks: AudioPeakEventForAi[] = [];
  let f = 0;
  while (f < frameCount) {
    if (!isPeakFrame[f]) {
      f++;
      continue;
    }
    const startF = f;
    let endF = f;
    let bestF = f;
    let maxNorm = env.frameNorm[f];
    let maxRms = env.frameRms[f];
    let maxAbs = frameMaxAbs[f];

    while (endF + 1 < frameCount && isPeakFrame[endF + 1]) {
      endF++;
      const n = env.frameNorm[endF];
      const r = env.frameRms[endF];
      const a = frameMaxAbs[endF];
      if (n > maxNorm || (Math.abs(n - maxNorm) < 0.02 && a > maxAbs)) {
        maxNorm = n;
        bestF = endF;
      }
      if (r > maxRms) maxRms = r;
      if (a > maxAbs) maxAbs = a;
    }

    const timeSec = round3(startF / fps);
    const endSec = round3((endF + 1) / fps);
    const durationSec = round3(Math.max(1 / fps, endSec - timeSec));
    const peakSec = round3(
      Math.max(timeSec, Math.min(endSec, (bestF + 0.5) / fps))
    );
    const ratioToMedian = round2(
      env.medianRms > 1e-5 ? maxRms / env.medianRms : maxNorm * 2.5
    );
    const riseFrames = bestF - startF;
    const prevAbs = startF > 0 ? frameMaxAbs[startF - 1] : 0;
    const hasSharpAttack =
      durationSec <= 0.45 ||
      (durationSec <= 0.68 &&
        riseFrames <= 2 &&
        maxAbs / Math.max(0.015, prevAbs) >= 1.8);

    const kind: AudioPeakEventForAi['kind'] = hasSharpAttack
      ? 'impact_spike'
      : 'loud_burst';
    const intensity: AudioPeakEventForAi['intensity'] =
      maxNorm >= 0.86 || ratioToMedian >= 1.85
        ? 'extreme'
        : maxNorm >= 0.68 || ratioToMedian >= 1.45
          ? 'high'
          : 'medium';

    const nearestWord = findNearestWord(peakSec);
    rawPeaks.push({
      timeSec,
      peakSec,
      endSec,
      durationSec,
      peakNorm: round2(maxNorm),
      ratioToMedian,
      intensity,
      kind,
      ...(nearestWord ? { nearestWord } : {}),
    });

    f = endF + 1;
  }

  // Keep up to 32 most salient peaks, ordered chronologically
  const peaks =
    rawPeaks.length <= 32
      ? rawPeaks
      : [...rawPeaks]
          .sort(
            (a, b) =>
              b.peakNorm * (b.kind === 'impact_spike' ? 1.1 : 1) -
              a.peakNorm * (a.kind === 'impact_spike' ? 1.1 : 1)
          )
          .slice(0, 32)
          .sort((a, b) => a.timeSec - b.timeSec);

  // Quiet / silence valleys >= 0.40s
  const quietMinFrames = Math.max(2, Math.ceil(0.4 * fps));
  const rawQuiet: AudioQuietSpanForAi[] = [];
  let q = 0;
  while (q < frameCount) {
    if (env.frameNorm[q] > 0.08) {
      q++;
      continue;
    }
    const qStart = q;
    let qEnd = q;
    while (qEnd + 1 < frameCount && env.frameNorm[qEnd + 1] <= 0.08) {
      qEnd++;
    }
    const qLen = qEnd - qStart + 1;
    if (qLen >= quietMinFrames) {
      const startSec = round3(qStart / fps);
      const endSec = round3((qEnd + 1) / fps);
      rawQuiet.push({
        startSec,
        endSec,
        durationSec: round3(endSec - startSec),
      });
    }
    q = qEnd + 1;
  }

  const quietSpans =
    rawQuiet.length <= 20
      ? rawQuiet
      : [...rawQuiet]
          .sort((a, b) => b.durationSec - a.durationSec)
          .slice(0, 20)
          .sort((a, b) => a.startSec - b.startSec);

  return {
    durationSec: round3(env.durationSec),
    hasDynamicRange: env.hasDynamicRange,
    dynamicRangeRatio,
    peakCount: peaks.length,
    peaks,
    quietSpans,
  };
}

/**
 * Encodes mono Float32 PCM [-1, 1] into a 16-bit PCM WAV Blob.
 */
export function encodeMonoWav(pcm: Float32Array, sampleRate: number): Blob {
  const dataLen = pcm.length * 2;
  const buffer = new ArrayBuffer(44 + dataLen);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataLen, true);

  let offset = 44;
  for (let i = 0; i < pcm.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

interface DemoSyllable {
  start: number;
  dur: number;
  amp: number; // 0..1
  f0: number; // pitch Hz
  f1: number; // formant 1 Hz
  f2: number; // formant 2 Hz
}

/**
 * Synthesizes an in-memory WAV demo clip with clear soft, normal, pause, and
 * loud syllable bursts so volume-driven lip-sync can be tested with one click.
 */
export function synthesizeDemoSpeechWav(): DemoAudioClip {
  const sampleRate = 22050;
  const durationSec = 4.6;
  const totalSamples = Math.floor(sampleRate * durationSec);
  const pcm = new Float32Array(totalSamples);

  const syllables: DemoSyllable[] = [
    // Soft greeting ("Ho-la...")
    { start: 0.14, dur: 0.19, amp: 0.28, f0: 145, f1: 500, f2: 1000 },
    { start: 0.36, dur: 0.24, amp: 0.34, f0: 152, f1: 720, f2: 1300 },
    // Short pause
    // Normal phrase ("es-toy pro-ban-do el vo-lu-men")
    { start: 0.88, dur: 0.15, amp: 0.52, f0: 160, f1: 420, f2: 1900 },
    { start: 1.06, dur: 0.19, amp: 0.58, f0: 168, f1: 520, f2: 1100 },
    { start: 1.32, dur: 0.14, amp: 0.48, f0: 162, f1: 480, f2: 1050 },
    { start: 1.49, dur: 0.22, amp: 0.62, f0: 175, f1: 740, f2: 1280 },
    { start: 1.74, dur: 0.15, amp: 0.52, f0: 166, f1: 500, f2: 1020 },
    { start: 1.98, dur: 0.14, amp: 0.46, f0: 158, f1: 400, f2: 2000 },
    { start: 2.15, dur: 0.18, amp: 0.54, f0: 164, f1: 350, f2: 850 },
    { start: 2.36, dur: 0.22, amp: 0.50, f0: 155, f1: 450, f2: 1750 },
    // Pause before loud burst
    // Loud emphatic phrase ("¡A-HO-RA FUEER-TE!")
    { start: 2.95, dur: 0.20, amp: 0.86, f0: 205, f1: 760, f2: 1320 },
    { start: 3.18, dur: 0.26, amp: 0.96, f0: 235, f1: 560, f2: 1050 },
    { start: 3.47, dur: 0.17, amp: 0.82, f0: 215, f1: 750, f2: 1300 },
    { start: 3.74, dur: 0.29, amp: 0.98, f0: 242, f1: 510, f2: 1820 },
    // Soft quiet close ("lis-to.")
    { start: 4.18, dur: 0.14, amp: 0.24, f0: 138, f1: 310, f2: 2100 },
    { start: 4.35, dur: 0.16, amp: 0.20, f0: 126, f1: 500, f2: 980 },
  ];

  for (const sy of syllables) {
    const startIdx = Math.floor(sy.start * sampleRate);
    const len = Math.floor(sy.dur * sampleRate);
    let phase0 = 0;
    let phase1 = 0;
    let phase2 = 0;
    for (let i = 0; i < len && startIdx + i < totalSamples; i++) {
      const u = i / Math.max(1, len - 1);
      // Smooth attack/decay syllable envelope
      const attack = Math.min(1, u / 0.14);
      const release = Math.min(1, (1 - u) / 0.22);
      const env = Math.sin(attack * (Math.PI / 2)) * Math.sin(release * (Math.PI / 2));
      const f0 = sy.f0 * (1 + 0.06 * Math.sin(u * Math.PI));
      phase0 += (2 * Math.PI * f0) / sampleRate;
      phase1 += (2 * Math.PI * sy.f1) / sampleRate;
      phase2 += (2 * Math.PI * sy.f2) / sampleRate;

      const carrier = Math.sin(phase0) * 0.45 + Math.sin(phase0 * 2) * 0.22;
      const formants = Math.sin(phase1) * 0.22 + Math.sin(phase2) * 0.11;
      const breath = (Math.sin(i * 1.37) * Math.sin(i * 0.71)) * 0.03;
      pcm[startIdx + i] += (carrier + formants + breath) * env * sy.amp * 0.85;
    }
  }

  // Clamp safely
  for (let i = 0; i < totalSamples; i++) {
    pcm[i] = Math.max(-0.98, Math.min(0.98, pcm[i]));
  }

  const blob = encodeMonoWav(pcm, sampleRate);
  const url = URL.createObjectURL(blob);

  return {
    blob,
    url,
    pcm,
    sampleRate,
    durationSec,
    name: 'audio_prueba_volumenes.wav',
    suggestedPhrase: 'Hola... estoy probando el volumen. ¡AHORA FUERTE! listo.',
  };
}
