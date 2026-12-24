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

  // Step 7: Acoustic word snapping, bilabial valley anchoring, validation & long-audio chunking
  alignStepSec: 0.01,                 // 10 ms RMS step for precise acoustic alignment
  alignSearchRadiusSec: 0.12,         // ±120 ms local onset/offset search window
  alignMaxGlobalDriftSec: 0.60,       // ±600 ms coarse island drift correction before local snap
  alignMinWordDurSec: 0.045,          // minimum preserved word span
  alignBilabialValleyRadiusSec: 0.045,// local valley anchor radius for bilabial A (M/B/P)
  aiSilenceValidationMaxFraction: 0.45,// >45% words in silence triggers recovery/fallback
  aiChunkThresholdSec: 40,            // chunk clips > 40 s for AI alignment
  aiChunkTargetSec: 30,               // nominal chunk length (~30 s)
  aiChunkOverlapSec: 1.5,             // overlap around silence cut boundary
  aiChunkSampleRate: 16000,           // 16 kHz mono WAV upload for chunked AI requests

  // Step 8: 10 ms offline acoustic lip-sync & fricative energy gate
  offlineStepSec: 0.01,               // 10 ms analysis step (captures 55 ms M/B/P closures)
  offlineFricativeMinRmsRatio: 0.22,  // minimum RMS / speech median to emit G (avoids breath hiss)
  offlineFricativeMinRmsAbs: 0.012,   // absolute floor for G when speech is active

  // Step 9: Fast-speech articulation (never stuck open mouth) & automatic phrase segmentation
  fastSpeechConsonantFloorSec: 0.032,  // minimum separating consonant share in dense fast words
  fastSpeechMaxOpenHoldSec: 0.175,     // max open-vowel hold during fast multi-phoneme speech
  fastSpeechWindowChangesPerSec: 8.5,  // rolling phoneme-change density threshold for fast speech
  autoSegmentPauseSec: 0.34,           // inter-word pause threshold to split monolithic segments
  autoSegmentMaxSpanSec: 4.5,          // max segment span before splitting at clause boundaries
} as const;

export function isCriticalViseme(code: string): boolean {
  return code === 'A' || code === 'G';
}

export function getVisemePriority(code: string): number {
  return LIP_SYNC_CONFIG.visemePriority[code] ?? 1;
}
