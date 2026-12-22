/**
 * Single centralized configuration block for automatic lip-sync timing,
 * priority reduction, mixed cadence, lead offset, speech-rate adaptation,
 * and audio-driven mouth emphasis.
 *
 * No UI toggles/sliders expose these values; tune behavior right here.
 */
export const LIP_SYNC_CONFIG = {
  // Base timeline frame rate
  fps: 24,

  // Step 1: Syllable & stressed-vowel weighting for Scribe word-only transcripts
  scribeStressedSyllableBoost: 1.55,
  scribeStressedVowelWeight: 2.0,
  scribeUnstressedVowelWeight: 1.35,
  scribeOnsetConsonantWeight: 0.72,
  scribeCodaConsonantWeight: 0.68,
  scribeBilabialConsonantWeight: 1.05,
  scribeMinBilabialSec: 0.055,

  // Step 2: Visual-importance priority (abierta < W < ancha < ShCh < FV < PBM; closures win)
  criticalVisemes: ['A', 'G'] as readonly string[],
  vowelVisemes: ['B', 'C', 'D', 'E', 'F'] as readonly string[],
  visemePriority: {
    X: 0,
    B: 1, // abierta estrecha / consonante alveolar
    C: 1, // abierta media
    D: 1, // abierta máxima
    F: 2, // W / U redondeada
    E: 3, // ancha / O
    H: 3, // L / consonante débil
    G: 5, // FV / ShCh (cierre labiodental/dental)
    A: 6, // PBM (cierre bilabial — máxima prioridad)
  } as Readonly<Record<string, number>>,
  shortBetweenEqualMaxSec: 0.095, // ~2.3 frames at 24 fps

  // Step 3: Mixed cadence (limitada only)
  minNormalFrames: 2,
  minCriticalFrames: 2,

  // Step 4: Fixed mouth lead ahead of audio (limitada only)
  // Set to 0 to match legacy un-shifted mouth timing exactly.
  limitedLeadFrames: 1,

  // Step 5: Rolling speech-rate adaptation (limitada only)
  rateWindowSec: 0.5,
  fastRateChangesPerSec: 9.0,
  slowRateChangesPerSec: 4.5,
  slowSpeechMinNormalFrames: 3,

  // Step 6: Audio-driven emphasis (both fluida & limitada)
  emphasisMinDynamicRangeRatio: 1.35, // p90/p10 RMS ratio; below => uniform synthetic voice
  emphasisHighThresholdRatio: 1.28,   // word RMS / median >= this
  emphasisLowThresholdRatio: 0.72,    // word RMS / median <= this
  emphasisMinHighSustainedSec: 0.15,  // ~150 ms sustained to mark +1 from RMS
  emphasisMaxFractionPerSide: 0.15,   // cap ~15% of spoken words per side (+1 and -1)
  emphasisExclamationBoost: 0.45,     // fixed boost when word text contains "!" or "¡"
  emphasisExclamationMinScore: 0.40,  // allows "!" / "¡" to mark +1 even on uniform audio
  emphasisMouthScaleDelta: 0.06,      // ±6% centered mouth scale (spoken, non-critical A/G)
} as const;

export function isCriticalViseme(code: string): boolean {
  return code === 'A' || code === 'G';
}

export function getVisemePriority(code: string): number {
  return LIP_SYNC_CONFIG.visemePriority[code] ?? 1;
}
