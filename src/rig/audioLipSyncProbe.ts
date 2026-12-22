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

/**
 * Encodes mono Float32 PCM [-1, 1] into a 16-bit PCM WAV Blob.
 */
function encodeMonoWav(pcm: Float32Array, sampleRate: number): Blob {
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
