import type {
  AnimationCadenceTable,
  AnimationChannelId,
  AnimationStyle,
  ArmMotionOverride,
  BridgePoseConfig,
  ChannelCadenceConfig,
  DiscoveredArmPose,
  HeadAngle,
  RigCapabilities,
  RigDefinition,
} from '../types/rig';
import { getAvailableAnglesFromCapabilities } from './armResolver';
import type { PhonemeRole, TimedPhoneme } from './elevenLabsParser';
import {
  getVisemePriority,
  isCriticalViseme,
  LIP_SYNC_CONFIG,
} from './lipSyncConfig';

export const BASE_SCENE_FPS = LIP_SYNC_CONFIG.fps;

export const VALID_ANIMATION_STYLES: AnimationStyle[] = [
  'fluida',
  'limitada',
  'personalizada',
];

export const ANIMATION_CHANNEL_IDS: AnimationChannelId[] = [
  'cuerpo',
  'cabeza',
  'cabello',
  'boca',
  'ojos',
  'camara',
];

export const ANIMATION_CHANNEL_LABELS: Record<AnimationChannelId, string> = {
  cuerpo: 'Cuerpo',
  cabeza: 'Cabeza',
  cabello: 'Cabello',
  boca: 'Boca',
  ojos: 'Ojos (pestañeo)',
  camara: 'Cámara (handheld)',
};

export const ANIMATION_STYLE_LABELS: Record<AnimationStyle, string> = {
  limitada: 'Limitada',
  fluida: 'Fluida',
  personalizada: 'Personalizada',
};

export const DEFAULT_LIMITED_CADENCE: AnimationCadenceTable = {
  cuerpo: { cadence: 2, phase: 0 },
  cabeza: { cadence: 2, phase: 0 },
  cabello: { cadence: 3, phase: 2 },
  boca: { cadence: 2, phase: 0 },
  ojos: { cadence: 2, phase: 1 },
  camara: { cadence: 2, phase: 0 },
};

export const DEFAULT_FLUID_CADENCE: AnimationCadenceTable = {
  cuerpo: { cadence: 1, phase: 0 },
  cabeza: { cadence: 1, phase: 0 },
  cabello: { cadence: 1, phase: 0 },
  boca: { cadence: 1, phase: 0 },
  ojos: { cadence: 1, phase: 0 },
  camara: { cadence: 1, phase: 0 },
};

export const ACTION_TIMING_TABLES = {
  blinkFrames: ['Upper-Closed', 'Closed', 'Closed', 'Upper-Closed'] as const,
  smearTurnFrames: {
    minFrames: 5,
    maxFrames: 8,
    anticipation: 1,
    bridgeOrSmear: 2,
    overshoot: 1,
    settle: 2,
  },
  anticipateSquashFrames: {
    anticipation: 2,
    extreme: 1,
    rebound: 2,
    hold: 1,
  },
  softEaseFrames: {
    lead: 1,
    bridge: 2,
    settle: 2,
  },
  armLadderFrames: {
    midSmearFrames: 2,
    settleFrames: 2,
  },
  breathingLevels: [-1, 0, 1] as const,
  breathingHoldFrames: 20,
  hairMinAmplitude: 0.08,
  hairSettleSteps: [1, -0.42, 0.16, 0] as const,
};

/**
 * Scales sub-phase frame weights proportionally to `totalFrames` using largest-remainder
 * rounding while guaranteeing at least 1 frame per sub-phase.
 */
export function resolveScaledTransitionPhases<T extends string>(
  weights: Record<T, number>,
  totalFrames: number
): Record<T, number> {
  const keys = Object.keys(weights) as T[];
  const out = {} as Record<T, number>;
  if (keys.length === 0) return out;

  const targetTotal = Math.max(keys.length, Math.round(totalFrames));
  const weightSum = keys.reduce((acc, k) => acc + Math.max(1, weights[k]), 0);

  // Start with 1 frame minimum per phase, then distribute remaining frames proportionally.
  const remainders: Array<{ key: T; rem: number; idx: number }> = [];
  let assigned = 0;
  keys.forEach((key, idx) => {
    const exact = (Math.max(1, weights[key]) / weightSum) * targetTotal;
    const base = Math.max(1, Math.floor(exact));
    out[key] = base;
    assigned += base;
    remainders.push({ key, rem: exact - Math.floor(exact), idx });
  });

  if (assigned < targetTotal) {
    remainders.sort((a, b) => (b.rem !== a.rem ? b.rem - a.rem : a.idx - b.idx));
    let i = 0;
    while (assigned < targetTotal) {
      const pick = remainders[i % remainders.length];
      out[pick.key] += 1;
      assigned += 1;
      i += 1;
    }
  } else if (assigned > targetTotal) {
    remainders.sort((a, b) => (a.rem !== b.rem ? a.rem - b.rem : b.idx - a.idx));
    let guard = 0;
    while (assigned > targetTotal && guard < keys.length * 4) {
      const pick = remainders[guard % remainders.length];
      if (out[pick.key] > 1) {
        out[pick.key] -= 1;
        assigned -= 1;
      }
      guard += 1;
    }
  }

  return out;
}

export type ResolvedViewTransitionTiming =
  | {
      transition: 'anticipate_squash';
      totalFrames: number;
      phases: { anticipation: number; extreme: number; rebound: number; hold: number };
    }
  | {
      transition: 'smear_turn';
      totalFrames: number;
      phases: { anticipation: number; bridgeOrSmear: number; overshoot: number; settle: number };
    }
  | {
      transition: 'soft_ease';
      totalFrames: number;
      phases: { lead: number; bridge: number; settle: number };
    };

export function resolveViewTransitionTiming(
  transition: 'anticipate_squash' | 'smear_turn' | 'soft_ease',
  requestedFrames?: number
): ResolvedViewTransitionTiming {
  if (transition === 'smear_turn') {
    const tbl = ACTION_TIMING_TABLES.smearTurnFrames;
    const totalFrames = Math.max(
      tbl.minFrames,
      Math.min(tbl.maxFrames, Math.round(requestedFrames || 6))
    );
    return {
      transition: 'smear_turn',
      totalFrames,
      phases: resolveScaledTransitionPhases(
        {
          anticipation: tbl.anticipation,
          bridgeOrSmear: tbl.bridgeOrSmear,
          overshoot: tbl.overshoot,
          settle: tbl.settle,
        },
        totalFrames
      ),
    };
  }
  if (transition === 'anticipate_squash') {
    const tbl = ACTION_TIMING_TABLES.anticipateSquashFrames;
    const totalFrames = Math.max(4, Math.min(12, Math.round(requestedFrames || 6)));
    return {
      transition: 'anticipate_squash',
      totalFrames,
      phases: resolveScaledTransitionPhases(
        {
          anticipation: tbl.anticipation,
          extreme: tbl.extreme,
          rebound: tbl.rebound,
          hold: tbl.hold,
        },
        totalFrames
      ),
    };
  }
  const tbl = ACTION_TIMING_TABLES.softEaseFrames;
  const totalFrames = Math.max(3, Math.min(12, Math.round(requestedFrames || 5)));
  return {
    transition: 'soft_ease',
    totalFrames,
    phases: resolveScaledTransitionPhases(
      {
        lead: tbl.lead,
        bridge: tbl.bridge,
        settle: tbl.settle,
      },
      totalFrames
    ),
  };
}

export function sanitizeChannelCadenceEntry(
  raw: Partial<ChannelCadenceConfig> | undefined,
  fallback: ChannelCadenceConfig
): ChannelCadenceConfig {
  const cRaw = typeof raw?.cadence === 'number' && Number.isFinite(raw.cadence)
    ? Math.round(raw.cadence)
    : fallback.cadence;
  const cadence = Math.max(1, Math.min(4, cRaw)) as 1 | 2 | 3 | 4;
  const pRaw = typeof raw?.phase === 'number' && Number.isFinite(raw.phase)
    ? Math.round(raw.phase)
    : fallback.phase;
  const phase = ((pRaw % cadence) + cadence) % cadence;
  return { cadence, phase };
}

export function validateChannelCadenceTable(
  raw: unknown
): { valid: true; table: AnimationCadenceTable } | { valid: false; errors: string[] } {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, errors: ['channelCadence debe ser un objeto válido.'] };
  }
  const obj = raw as Record<string, unknown>;
  const table = {} as AnimationCadenceTable;
  for (const ch of ANIMATION_CHANNEL_IDS) {
    const entry = obj[ch];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`Falta configuración válida para canal "${ch}".`);
      continue;
    }
    const e = entry as Record<string, unknown>;
    if (
      typeof e.cadence !== 'number' ||
      !Number.isInteger(e.cadence) ||
      e.cadence < 1 ||
      e.cadence > 4
    ) {
      errors.push(`Cadencia inválida en "${ch}" (permitido: entero 1..4).`);
      continue;
    }
    const phase = e.phase ?? 0;
    if (
      typeof phase !== 'number' ||
      !Number.isInteger(phase) ||
      phase < 0 ||
      phase >= e.cadence
    ) {
      errors.push(`Fase inválida en "${ch}" (permitido: entero 0..${e.cadence - 1}).`);
      continue;
    }
    table[ch] = { cadence: e.cadence as 1 | 2 | 3 | 4, phase };
  }
  if (errors.length > 0) return { valid: false, errors };
  return { valid: true, table };
}

/** Legacy saved scenes without animationStyle are always treated as 'fluida'. */
export function resolveSceneAnimationStyle(scene: {
  animationStyle?: AnimationStyle;
}): AnimationStyle {
  if (
    scene.animationStyle === 'fluida' ||
    scene.animationStyle === 'limitada' ||
    scene.animationStyle === 'personalizada'
  ) {
    return scene.animationStyle;
  }
  return 'fluida';
}

export function resolveChannelCadenceTable(scene: {
  animationStyle?: AnimationStyle;
  channelCadence?: Partial<Record<AnimationChannelId, Partial<ChannelCadenceConfig>>>;
}): AnimationCadenceTable {
  const style = resolveSceneAnimationStyle(scene);
  if (style === 'fluida') {
    return {
      cuerpo: { ...DEFAULT_FLUID_CADENCE.cuerpo },
      cabeza: { ...DEFAULT_FLUID_CADENCE.cabeza },
      cabello: { ...DEFAULT_FLUID_CADENCE.cabello },
      boca: { ...DEFAULT_FLUID_CADENCE.boca },
      ojos: { ...DEFAULT_FLUID_CADENCE.ojos },
      camara: { ...DEFAULT_FLUID_CADENCE.camara },
    };
  }
  const base = DEFAULT_LIMITED_CADENCE;
  if (style === 'limitada') {
    return {
      cuerpo: { ...base.cuerpo },
      cabeza: { ...base.cabeza },
      cabello: { ...base.cabello },
      boca: { ...base.boca },
      ojos: { ...base.ojos },
      camara: { ...base.camara },
    };
  }
  const custom = scene.channelCadence || {};
  return {
    cuerpo: sanitizeChannelCadenceEntry(custom.cuerpo, base.cuerpo),
    cabeza: sanitizeChannelCadenceEntry(custom.cabeza, base.cabeza),
    cabello: sanitizeChannelCadenceEntry(custom.cabello, base.cabello),
    boca: sanitizeChannelCadenceEntry(custom.boca, base.boca),
    ojos: sanitizeChannelCadenceEntry(custom.ojos, base.ojos),
    camara: sanitizeChannelCadenceEntry(custom.camara, base.camara),
  };
}

/** Quantizes a 24fps frame index with cadence & phase: floor((frame - phase) / cadence) * cadence + phase */
export function quantizeFrame(frameIdx: number, cadence: number, phase = 0): number {
  const c = Math.max(1, Math.round(cadence));
  const p = ((Math.round(phase) % c) + c) % c;
  return Math.floor((frameIdx - p) / c) * c + p;
}

export interface ChannelTimes {
  frameIdx: number;
  tContinuous: number;
  frameCuerpo: number;
  frameCabeza: number;
  frameCabello: number;
  frameBoca: number;
  frameOjos: number;
  frameCamara: number;
  tCuerpo: number;
  tCabeza: number;
  tCabello: number;
  tBoca: number;
  tOjos: number;
  tCamara: number;
}

export function computeChannelTimes(
  rawTimeSec: number,
  table: AnimationCadenceTable,
  beatCadenceOverride?: 1 | 2 | 3
): ChannelTimes {
  const clamped = Math.max(0, rawTimeSec);
  const frameIdx = Math.floor(clamped * BASE_SCENE_FPS + 1e-6);

  const bodyCadence = beatCadenceOverride ?? table.cuerpo.cadence;
  const headCadence = beatCadenceOverride ?? table.cabeza.cadence;
  const bodyPhase = Math.min(table.cuerpo.phase, Math.max(0, bodyCadence - 1));
  const headPhase = Math.min(table.cabeza.phase, Math.max(0, headCadence - 1));

  const frameCuerpo = Math.max(0, quantizeFrame(frameIdx, bodyCadence, bodyPhase));
  const frameCabeza = Math.max(0, quantizeFrame(frameIdx, headCadence, headPhase));
  const frameCabello = Math.max(0, quantizeFrame(frameIdx, table.cabello.cadence, table.cabello.phase));
  const frameBoca = Math.max(0, quantizeFrame(frameIdx, table.boca.cadence, table.boca.phase));
  const frameOjos = Math.max(0, quantizeFrame(frameIdx, table.ojos.cadence, table.ojos.phase));
  const frameCamara = Math.max(0, quantizeFrame(frameIdx, table.camara.cadence, table.camara.phase));

  return {
    frameIdx,
    tContinuous: clamped,
    frameCuerpo,
    frameCabeza,
    frameCabello,
    frameBoca,
    frameOjos,
    frameCamara,
    tCuerpo: frameCuerpo / BASE_SCENE_FPS,
    tCabeza: frameCabeza / BASE_SCENE_FPS,
    tCabello: frameCabello / BASE_SCENE_FPS,
    tBoca: frameBoca / BASE_SCENE_FPS,
    tOjos: frameOjos / BASE_SCENE_FPS,
    tCamara: frameCamara / BASE_SCENE_FPS,
  };
}

/** 3-level stepped breathing with long hold for limited animation. */
export function evaluateSteppedBreathing(frameCuerpo: number): number {
  const cycle = [0, 1, 0, -1];
  const stepIdx = Math.floor(frameCuerpo / ACTION_TIMING_TABLES.breathingHoldFrames) % cycle.length;
  return cycle[stepIdx];
}

/** Discrete event-driven hair secondary action for limited animation. */
export function evaluateHairSecondaryEvent(
  eventAgeFrames: number,
  impulseYaw: number,
  impulseDy: number
): { hairX: number; hairDy: number } {
  if (Math.abs(impulseYaw) < ACTION_TIMING_TABLES.hairMinAmplitude && Math.abs(impulseDy) < 1.5) {
    return { hairX: 0, hairDy: 0 };
  }
  if (eventAgeFrames < 0) return { hairX: 0, hairDy: 0 };
  // Hair lags behind head by 1 step, settles across 3 quantized steps (on 3s = 0..9 frames)
  const step = Math.floor(eventAgeFrames / 3);
  const weights = ACTION_TIMING_TABLES.hairSettleSteps;
  if (step < 0 || step >= weights.length) return { hairX: 0, hairDy: 0 };
  const w = weights[step];
  const hairX = impulseYaw * w;
  const hairDy = impulseDy * w;
  if (Math.abs(hairX) < ACTION_TIMING_TABLES.hairMinAmplitude && Math.abs(hairDy) < 0.8) {
    return { hairX: 0, hairDy: 0 };
  }
  return { hairX, hairDy };
}

export const MAX_HAIR_IMPULSE_YAW = 0.85;
export const MAX_HAIR_IMPULSE_DY = 14;

export interface HairSecondaryEventInput {
  ageFrames: number;
  impulseYaw: number;
  impulseDy: number;
}

/**
 * Accumulates multiple simultaneous or overlapping hair secondary events in 'limitada' mode
 * and clamps total amplitude so concurrent transitions + accents add naturally without exploding.
 */
export function accumulateHairSecondaryEvents(
  events: HairSecondaryEventInput[],
  maxAbsYaw = MAX_HAIR_IMPULSE_YAW,
  maxAbsDy = MAX_HAIR_IMPULSE_DY
): { hairX: number; hairDy: number } {
  if (events.length === 0) return { hairX: 0, hairDy: 0 };
  let sumX = 0;
  let sumDy = 0;
  for (const ev of events) {
    const contrib = evaluateHairSecondaryEvent(ev.ageFrames, ev.impulseYaw, ev.impulseDy);
    sumX += contrib.hairX;
    sumDy += contrib.hairDy;
  }
  const hairX = Math.max(-maxAbsYaw, Math.min(maxAbsYaw, sumX));
  const hairDy = Math.max(-maxAbsDy, Math.min(maxAbsDy, sumDy));
  if (Math.abs(hairX) < ACTION_TIMING_TABLES.hairMinAmplitude && Math.abs(hairDy) < 0.8) {
    return { hairX: 0, hairDy: 0 };
  }
  return { hairX, hairDy };
}

/** Frame-table blink evaluator (3–4 frames, discrete steps). */
export function evaluateDiscreteBlinkState(
  frameOjos: number,
  startSec: number,
  durationSec: number,
  peakEyeState = 'Closed'
): string | null {
  const startFrame = Math.floor(startSec * BASE_SCENE_FPS);
  const durFrames = Math.max(3, Math.min(4, Math.round(durationSec * BASE_SCENE_FPS)));
  const rel = frameOjos - startFrame;
  if (rel < 0 || rel >= durFrames) return null;
  if (durFrames === 3) {
    return rel === 1 ? peakEyeState : 'Upper-Closed';
  }
  const raw = ACTION_TIMING_TABLES.blinkFrames[rel] ?? 'Upper-Closed';
  return raw === 'Closed' ? peakEyeState : raw;
}

// ---------------------------------------------------------------------------
// Phoneme normalization (ONLY applied when evaluating in 'limitada' style)
// Steps 2, 3, 4 & 5: priority reducer, mixed cadence, lead offset, speech rate
// ---------------------------------------------------------------------------

function effectiveVisemeCode(p: TimedPhoneme): string {
  return p.customOverride ?? p.v;
}

function inferPhonemeRole(p: TimedPhoneme): PhonemeRole {
  if (p.role) return p.role;
  const code = effectiveVisemeCode(p);
  if (isCriticalViseme(code)) return 'critical';
  if (code === 'C' || code === 'D' || code === 'E' || code === 'F') return 'vowel';
  if (code === 'H') return 'consonant';
  if (code === 'B') {
    const clean = (p.txt || '').toLowerCase();
    if (/[aeiouáéíóúü]/.test(clean)) return 'vowel';
    return 'consonant';
  }
  return 'consonant';
}

function isProtectedPhoneme(p: TimedPhoneme): boolean {
  if (p.customOverride) return true;
  const code = effectiveVisemeCode(p);
  if (isCriticalViseme(code)) return true;
  return inferPhonemeRole(p) === 'vowel';
}

/**
 * Counts effective viseme transitions per second inside a rolling window centered at `centerSec`.
 */
export function computeLocalSpeechRate(
  phonemes: TimedPhoneme[],
  centerSec: number,
  windowSec: number = LIP_SYNC_CONFIG.rateWindowSec
): number {
  if (phonemes.length <= 1 || windowSec <= 0) return 0;
  const half = windowSec * 0.5;
  const from = centerSec - half;
  const to = centerSec + half;
  let changes = 0;
  let prevCode: string | null = null;
  for (let i = 0; i < phonemes.length; i++) {
    const p = phonemes[i];
    if (p.endSec < from) continue;
    if (p.startSec > to) break;
    const code = effectiveVisemeCode(p);
    if (prevCode !== null && code !== prevCode) {
      changes++;
    }
    prevCode = code;
  }
  return changes / windowSec;
}

function mergeContiguousIdentical(list: TimedPhoneme[]): TimedPhoneme[] {
  const out: TimedPhoneme[] = list.map((p) => ({ ...p }));
  for (let k = out.length - 2; k >= 0; k--) {
    const a = out[k];
    const b = out[k + 1];
    const aCode = effectiveVisemeCode(a);
    const bCode = effectiveVisemeCode(b);
    if (aCode === bCode && b.startSec - a.endSec < 0.025) {
      a.endSec = Math.max(a.endSec, b.endSec);
      if (a.role !== 'critical' && b.role === 'critical') a.role = 'critical';
      else if (a.role === 'consonant' && b.role === 'vowel') a.role = 'vowel';
      out.splice(k + 1, 1);
    }
  }
  return out;
}

/**
 * Ensures every critical closure (A, G) lasts at least `minCriticalDurSec` by borrowing
 * time from adjacent non-critical neighbors without shrinking any other closure below its minimum.
 */
function guaranteeCriticalClosureDuration(
  list: TimedPhoneme[],
  minCriticalDurSec: number
): TimedPhoneme[] {
  const out = list.map((p) => ({ ...p }));
  for (let i = 0; i < out.length; i++) {
    const cur = out[i];
    if (!isCriticalViseme(effectiveVisemeCode(cur))) continue;
    const dur = cur.endSec - cur.startSec;
    if (dur >= minCriticalDurSec - 1e-4) continue;

    let deficit = minCriticalDurSec - dur;
    const next = i + 1 < out.length ? out[i + 1] : null;
    const prev = i > 0 ? out[i - 1] : null;

    // First borrow from trailing neighbor if contiguous & non-critical (or has spare duration)
    if (next && next.startSec - cur.endSec < 0.03) {
      const nextIsCrit = isCriticalViseme(effectiveVisemeCode(next));
      const nextReserve = nextIsCrit ? minCriticalDurSec : 0.02;
      const spare = Math.max(0, next.endSec - next.startSec - nextReserve);
      const take = Math.min(deficit, spare);
      if (take > 0) {
        cur.endSec += take;
        next.startSec += take;
        deficit -= take;
      }
    }

    // Then borrow from leading neighbor if still short
    if (deficit > 1e-4 && prev && cur.startSec - prev.endSec < 0.03) {
      const prevIsCrit = isCriticalViseme(effectiveVisemeCode(prev));
      const prevReserve = prevIsCrit ? minCriticalDurSec : 0.02;
      const spare = Math.max(0, prev.endSec - prev.startSec - prevReserve);
      const take = Math.min(deficit, spare);
      if (take > 0) {
        cur.startSec -= take;
        prev.endSec -= take;
        deficit -= take;
      }
    }

    // If still short (e.g. standalone word edge), extend forward slightly within safe bounds
    if (deficit > 1e-4) {
      const nextBound = next ? next.startSec : cur.endSec + deficit;
      const extend = Math.min(deficit, Math.max(0, nextBound - cur.endSec));
      if (extend > 0) {
        cur.endSec += extend;
        deficit -= extend;
      }
    }
    if (deficit > 1e-4) {
      const prevBound = prev ? prev.endSec : Math.max(0, cur.startSec - deficit);
      const extendBack = Math.min(deficit, Math.max(0, cur.startSec - prevBound));
      if (extendBack > 0) {
        cur.startSec -= extendBack;
      }
    }
  }
  return out;
}

/**
 * Aligns reduced phonemes onto the mixed limited cadence timeline:
 * - Non-critical shapes snap to the `boca` cadence grid with minimum `minNormalFrames` (2f).
 * - Critical closures (A, G) may start on any REAL 24fps frame with minimum `minCriticalFrames` (2f),
 *   so no bilabial/labiodental closure is ever skipped between two cadence samples.
 */
export function alignLimitedPhonemesToMixedCadence(
  phonemes: TimedPhoneme[],
  cadence: number,
  phase = 0,
  minNormalFrames: number = LIP_SYNC_CONFIG.minNormalFrames,
  minCriticalFrames: number = LIP_SYNC_CONFIG.minCriticalFrames
): TimedPhoneme[] {
  if (phonemes.length === 0) return [];
  const c = Math.max(1, Math.round(cadence));
  const effMinNormal = Math.max(minNormalFrames, c);
  const effMinCritical = Math.max(2, Math.round(minCriticalFrames));
  const minNormalSec = effMinNormal / BASE_SCENE_FPS;
  const minCritSec = effMinCritical / BASE_SCENE_FPS;

  // Step A: Build frame-aligned intervals honoring mixed cadence
  const aligned: TimedPhoneme[] = phonemes.map((p) => ({ ...p }));
  for (let i = 0; i < aligned.length; i++) {
    const cur = aligned[i];
    const crit = isCriticalViseme(effectiveVisemeCode(cur));
    if (crit) {
      // Critical closure starts on its real 24fps frame and holds >= minCriticalFrames
      const startF = Math.max(0, Math.floor(cur.startSec * BASE_SCENE_FPS + 1e-6));
      const rawEndF = Math.ceil(cur.endSec * BASE_SCENE_FPS - 1e-6);
      const endF = Math.max(startF + effMinCritical, rawEndF);
      cur.startSec = Number((startF / BASE_SCENE_FPS).toFixed(4));
      cur.endSec = Number((endF / BASE_SCENE_FPS).toFixed(4));
    } else {
      // Normal shape snaps start to cadence grid and holds >= effMinNormal frames
      const rawStartF = Math.max(0, Math.floor(cur.startSec * BASE_SCENE_FPS + 1e-6));
      const rawEndF = Math.ceil(cur.endSec * BASE_SCENE_FPS - 1e-6);
      const qStartF = Math.max(0, quantizeFrame(rawStartF, c, phase));
      const qEndF = Math.max(qStartF + effMinNormal, quantizeFrame(rawEndF + c - 1, c, phase));
      cur.startSec = Number((qStartF / BASE_SCENE_FPS).toFixed(4));
      cur.endSec = Number((qEndF / BASE_SCENE_FPS).toFixed(4));
    }
  }

  // Step B: Resolve overlaps so critical closures win over non-critical neighbors
  for (let i = 0; i < aligned.length - 1; i++) {
    const a = aligned[i];
    const b = aligned[i + 1];
    if (a.endSec <= b.startSec + 1e-6) continue;

    const aCrit = isCriticalViseme(effectiveVisemeCode(a));
    const bCrit = isCriticalViseme(effectiveVisemeCode(b));
    if (aCrit && !bCrit) {
      // Keep closure `a` intact; push `b` start forward
      b.startSec = a.endSec;
    } else if (!aCrit && bCrit) {
      // Keep closure `b` intact; trim `a` end back
      a.endSec = b.startSec;
    } else if (aCrit && bCrit) {
      // Two closures touching: keep both at least minCritSec where possible, split remainder
      const mid = (a.endSec + b.startSec) * 0.5;
      const aMinEnd = a.startSec + minCritSec;
      const bMaxStart = b.endSec - minCritSec;
      const split = Math.max(aMinEnd, Math.min(bMaxStart, mid));
      const snappedSplit = Math.round(split * BASE_SCENE_FPS) / BASE_SCENE_FPS;
      a.endSec = Math.max(a.startSec + 1 / BASE_SCENE_FPS, snappedSplit);
      b.startSec = a.endSec;
    } else {
      // Both normal: clamp shared boundary to `b`'s cadence start
      a.endSec = b.startSec;
    }
  }

  // Step C: Drop non-critical slivers strictly shorter than minNormalSec (never drop criticals!)
  const cleaned: TimedPhoneme[] = [];
  for (let i = 0; i < aligned.length; i++) {
    const cur = aligned[i];
    const dur = cur.endSec - cur.startSec;
    const crit = isCriticalViseme(effectiveVisemeCode(cur));
    if (!crit && dur < minNormalSec - 1e-4) {
      const prev = cleaned[cleaned.length - 1] ?? null;
      const next = i + 1 < aligned.length ? aligned[i + 1] : null;
      if (prev && !isCriticalViseme(effectiveVisemeCode(prev)) && cur.startSec - prev.endSec < 0.02) {
        prev.endSec = Math.max(prev.endSec, cur.endSec);
      } else if (next && !isCriticalViseme(effectiveVisemeCode(next)) && next.startSec - cur.endSec < 0.02) {
        next.startSec = Math.min(next.startSec, cur.startSec);
      }
      continue;
    }
    if (dur <= 1e-4) continue;
    cleaned.push(cur);
  }

  return mergeContiguousIdentical(cleaned).map((p) => ({
    ...p,
    startSec: Number(p.startSec.toFixed(4)),
    endSec: Number(p.endSec.toFixed(4)),
  }));
}

/**
 * Computes the mouth evaluation timestamp.
 * In `limitada` style, advances by `leadFrames` (default 1 frame from LIP_SYNC_CONFIG)
 * so mouth shapes anticipate the audio slightly. Setting `leadFrames = 0` matches legacy timing.
 */
export function computeMouthEvaluationTimeSec(
  rawTimeSec: number,
  isLimited: boolean,
  leadFrames: number = LIP_SYNC_CONFIG.limitedLeadFrames
): number {
  const clamped = Math.max(0, rawTimeSec);
  if (!isLimited || leadFrames === 0) return clamped;
  return Math.max(0, clamped + leadFrames / BASE_SCENE_FPS);
}

const limitedPhonemeCache = new WeakMap<TimedPhoneme[], Map<string, TimedPhoneme[]>>();

export interface LimitedPhonemeOptions {
  minFrames?: number;
  cadence?: number;
  phase?: number;
  /** When true (default when `cadence` is passed), snaps to mixed cadence timeline. */
  applyMixedCadence?: boolean;
}

/**
 * Pure non-mutating normalizer for 'limitada' mode (Steps 2, 3 & 5):
 * - Reduces by visual importance instead of neighbor similarity.
 * - Always preserves critical closures (A, G), vowels, and customOverrides.
 * - Adapts reduction to local rolling speech rate (~0.5 s window):
 *   fast speech drops weak consonants aggressively; slow speech allows longer holds.
 * - Optionally aligns intervals to mixed cadence (normal shapes on boca grid >=2f,
 *   critical closures starting on real 24fps frames >=2f).
 */
export function normalizePhonemesForLimited(
  phonemes: TimedPhoneme[],
  minFrames: number = LIP_SYNC_CONFIG.minNormalFrames,
  options?: LimitedPhonemeOptions
): TimedPhoneme[] {
  if (phonemes.length === 0) return phonemes;
  const cadence = options?.cadence;
  const phase = options?.phase ?? 0;
  const applyMixed = options?.applyMixedCadence ?? typeof cadence === 'number';
  const cacheKey = `${minFrames}|${cadence ?? 'none'}|${phase}|${applyMixed ? 1 : 0}`;

  let byKey = limitedPhonemeCache.get(phonemes);
  if (byKey?.has(cacheKey)) return byKey.get(cacheKey)!;

  const baseMinNormalSec = Math.max(1, minFrames) / BASE_SCENE_FPS;
  const slowMinNormalSec =
    Math.max(minFrames, LIP_SYNC_CONFIG.slowSpeechMinNormalFrames) / BASE_SCENE_FPS;
  const minCriticalSec = Math.max(2, LIP_SYNC_CONFIG.minCriticalFrames) / BASE_SCENE_FPS;

  // Measure rolling speech rate on raw input sequence
  const localRates = phonemes.map((p) =>
    computeLocalSpeechRate(phonemes, (p.startSec + p.endSec) * 0.5, LIP_SYNC_CONFIG.rateWindowSec)
  );

  // Build working copy with attached rate metadata (never mutating input)
  let work: Array<{ p: TimedPhoneme; rate: number }> = phonemes.map((p, idx) => ({
    p: { ...p },
    rate: localRates[idx] ?? 0,
  }));

  // Pass 1: In fast speech windows, reduce all weak consonants (not vowels, not A/G, not override)
  //         In normal/slow windows, reduce weak consonants shorter than their local target hold.
  let i = 0;
  while (i < work.length && work.length > 1) {
    const { p: cur, rate } = work[i];
    const code = effectiveVisemeCode(cur);
    const crit = isCriticalViseme(code);
    const role = inferPhonemeRole(cur);
    const dur = cur.endSec - cur.startSec;

    if (crit || cur.customOverride) {
      i++;
      continue;
    }

    const isFast = rate >= LIP_SYNC_CONFIG.fastRateChangesPerSec;
    const isSlow = rate <= LIP_SYNC_CONFIG.slowRateChangesPerSec;
    const targetMinSec = isSlow ? slowMinNormalSec : baseMinNormalSec;

    const shouldDropWeakConsonant =
      role === 'consonant' && (isFast || dur < targetMinSec - 1e-4);

    if (!shouldDropWeakConsonant) {
      i++;
      continue;
    }

    const prev = i > 0 ? work[i - 1].p : null;
    const next = i < work.length - 1 ? work[i + 1].p : null;
    if (!prev && !next) break;

    const nextIsVowel = next ? inferPhonemeRole(next) === 'vowel' : false;
    const prevIsVowel = prev ? inferPhonemeRole(prev) === 'vowel' : false;

    let absorbIntoNext = false;
    if (next && prev) {
      if (nextIsVowel && !prevIsVowel) {
        absorbIntoNext = true; // weak consonant takes following vowel shape
      } else if (!nextIsVowel && prevIsVowel) {
        absorbIntoNext = false;
      } else if (nextIsVowel && prevIsVowel) {
        absorbIntoNext = true; // prefer anticipating the vowel that follows
      } else {
        const prevPrio = getVisemePriority(effectiveVisemeCode(prev));
        const nextPrio = getVisemePriority(effectiveVisemeCode(next));
        absorbIntoNext = nextPrio > prevPrio;
      }
    } else if (next) {
      absorbIntoNext = true;
    }

    if (absorbIntoNext && next) {
      next.startSec = Math.min(next.startSec, cur.startSec);
      work.splice(i, 1);
    } else if (prev) {
      prev.endSec = Math.max(prev.endSec, cur.endSec);
      work.splice(i, 1);
    } else {
      i++;
    }
  }

  // Pass 2: Absorb ultra-short non-critical, non-override shape trapped between two equal codes
  let j = 1;
  while (j < work.length - 1) {
    const prev = work[j - 1].p;
    const cur = work[j].p;
    const next = work[j + 1].p;
    const prevCode = effectiveVisemeCode(prev);
    const curCode = effectiveVisemeCode(cur);
    const nextCode = effectiveVisemeCode(next);
    const dur = cur.endSec - cur.startSec;

    if (
      !isCriticalViseme(curCode) &&
      !cur.customOverride &&
      !(isCriticalViseme(prevCode) && inferPhonemeRole(cur) === 'vowel') &&
      prevCode === nextCode &&
      dur < LIP_SYNC_CONFIG.shortBetweenEqualMaxSec &&
      cur.startSec - prev.endSec < 0.03 &&
      next.startSec - cur.endSec < 0.03
    ) {
      prev.endSec = Math.max(prev.endSec, next.endSec);
      work.splice(j, 2);
      continue;
    }
    j++;
  }

  // Pass 3: Merge any non-critical vowel shorter than local min ONLY into higher-or-equal priority
  //         neighbor (never drop a critical closure; never drop vowels in fast speech if avoidable)
  let m = 0;
  while (m < work.length && work.length > 1) {
    const { p: cur, rate } = work[m];
    const dur = cur.endSec - cur.startSec;
    const isSlow = rate <= LIP_SYNC_CONFIG.slowRateChangesPerSec;
    const targetMinSec = isSlow ? slowMinNormalSec : baseMinNormalSec;

    if (isProtectedPhoneme(cur) || dur >= targetMinSec - 1e-4) {
      m++;
      continue;
    }

    const prev = m > 0 ? work[m - 1].p : null;
    const next = m < work.length - 1 ? work[m + 1].p : null;
    if (!prev && !next) break;
    const prevPrio = prev ? getVisemePriority(effectiveVisemeCode(prev)) : -1;
    const nextPrio = next ? getVisemePriority(effectiveVisemeCode(next)) : -1;
    if (next && nextPrio >= prevPrio) {
      next.startSec = Math.min(next.startSec, cur.startSec);
      work.splice(m, 1);
    } else if (prev) {
      prev.endSec = Math.max(prev.endSec, cur.endSec);
      work.splice(m, 1);
    } else {
      m++;
    }
  }

  // Pass 4: Merge contiguous identical visemes
  let out = mergeContiguousIdentical(work.map((w) => w.p));

  // Pass 5: Guarantee every critical closure (A, G) survives with >= minCriticalFrames
  out = guaranteeCriticalClosureDuration(out, minCriticalSec);

  // Pass 6 (Step 3): Mixed cadence alignment when cadence config is provided
  if (applyMixed && typeof cadence === 'number') {
    out = alignLimitedPhonemesToMixedCadence(
      out,
      cadence,
      phase,
      minFrames,
      LIP_SYNC_CONFIG.minCriticalFrames
    );
  }

  if (!byKey) {
    byKey = new Map();
    limitedPhonemeCache.set(phonemes, byKey);
  }
  byKey.set(cacheKey, out);
  return out;
}

// ---------------------------------------------------------------------------
// Bridge poses between views (pose puente)
// ---------------------------------------------------------------------------

export function getBridgePosePairKey(fromAng: HeadAngle, toAng: HeadAngle): string {
  return `${fromAng}->${toAng}`;
}

export interface ResolvedBridgePose {
  ang: HeadAngle;
  flipX: boolean;
  yaw: number;
  bodyTurn: number;
  pairKey: string;
  source: 'auto' | 'custom';
}

/**
 * Deduces the bridge pose for a view change (e.g. 3/4 unflipped -> fr uses 3/4 at yaw=-1;
 * 3/4 flipped -> fr uses 3/4 at yaw=+1; inverse on return). Respects Studio overrides (`bridgePoses`).
 */
export function resolveBridgePoseForTransition(
  fromAng: HeadAngle,
  fromFlipX: boolean,
  toAng: HeadAngle,
  toFlipX: boolean,
  rigDefinition: RigDefinition | undefined,
  capabilities: RigCapabilities | undefined
): ResolvedBridgePose | null {
  if (fromAng === toAng && fromFlipX === toFlipX) return null;

  const pairKey = getBridgePosePairKey(fromAng, toAng);
  const override: BridgePoseConfig | undefined = rigDefinition?.bridgePoses?.[pairKey];
  if (override?.mode === 'off') return null;

  const available = getAvailableAnglesFromCapabilities(capabilities);
  const useOutgoing =
    fromAng !== 'fr' && toAng === 'fr'
      ? true
      : fromAng === 'fr' && toAng !== 'fr'
        ? false
        : true;

  const bridgeAng: HeadAngle = useOutgoing ? fromAng : toAng;
  const bridgeFlipX = useOutgoing ? fromFlipX : toFlipX;
  if (!available.includes(bridgeAng)) return null;

  // Base extreme direction: q3 unflipped faces character-left (+1), so turning toward frontal goes to -1.
  // When flipped, the screen direction inverts (+1).
  const autoYaw: -1 | 1 = bridgeFlipX ? 1 : -1;
  const autoBodyTurn: -1 | 1 = bridgeFlipX ? 1 : -1;

  if (override?.mode === 'custom') {
    const clampTurn = (v: number | undefined, fallback: number) =>
      typeof v === 'number' && Number.isFinite(v)
        ? Math.max(-1, Math.min(1, v))
        : fallback;
    return {
      ang: bridgeAng,
      flipX: bridgeFlipX,
      yaw: clampTurn(override.yaw, autoYaw),
      bodyTurn: clampTurn(override.bodyTurn, autoBodyTurn),
      pairKey,
      source: 'custom',
    };
  }

  return {
    ang: bridgeAng,
    flipX: bridgeFlipX,
    yaw: autoYaw,
    bodyTurn: autoBodyTurn,
    pairKey,
    source: 'auto',
  };
}

export function listBridgePosePairsForCapabilities(
  capabilities: RigCapabilities | undefined
): Array<{ from: HeadAngle; to: HeadAngle; pairKey: string }> {
  const views = getAvailableAnglesFromCapabilities(capabilities);
  const pairs: Array<{ from: HeadAngle; to: HeadAngle; pairKey: string }> = [];
  for (const from of views) {
    for (const to of views) {
      if (from === to) continue;
      if (from !== 'fr' && to !== 'fr') continue;
      pairs.push({
        from,
        to,
        pairKey: getBridgePosePairKey(from, to),
      });
    }
  }
  return pairs;
}

export function buildBridgePosesSummaryForAi(
  rigDefinition: RigDefinition | undefined,
  capabilities: RigCapabilities | undefined
): Array<{
  from: HeadAngle;
  to: HeadAngle;
  pairKey: string;
  enabled: boolean;
  bridgeAng: HeadAngle | null;
  extremeYaw: number | null;
  mode: 'auto' | 'custom' | 'off';
}> {
  const pairs = listBridgePosePairsForCapabilities(capabilities);
  return pairs.map(({ from, to, pairKey }) => {
    const override = rigDefinition?.bridgePoses?.[pairKey];
    const resolved = resolveBridgePoseForTransition(
      from,
      false,
      to,
      false,
      rigDefinition,
      capabilities
    );
    return {
      from,
      to,
      pairKey,
      enabled: Boolean(resolved),
      bridgeAng: resolved?.ang ?? null,
      extremeYaw: resolved?.yaw ?? null,
      mode: override?.mode ?? 'auto',
    };
  });
}

// ---------------------------------------------------------------------------
// Shared Arm Smear Ladder (0° -> 45° -> 75°), reused by AnimationSimView & Scene
// ---------------------------------------------------------------------------

export function detectArmAngleBucket(
  pose: Pick<DiscoveredArmPose, 'id' | 'label' | 'layerPaths'> | undefined
): 0 | 45 | 75 | null {
  if (!pose) return null;
  const hay = `${pose.id} ${pose.label} ${(pose.layerPaths || []).join(' ')}`;
  if (/(^|[^0-9])45\s*(°|deg)?|palm|palma/i.test(hay)) return 45;
  if (/(^|[^0-9])75\s*(°|deg)?|point|señal|waist|cintura/i.test(hay)) return 75;
  if (/(^|[^0-9])0\s*(°|deg)?|rest|reposo|descanso/i.test(hay)) return 0;
  return null;
}

/**
 * Checks whether an arm pose is usable as an intermediate smear drawing:
 * for split arms, it MUST have its own drawn forearmPath for that angle.
 */
function hasMatchingForearmForPose(pose: DiscoveredArmPose): boolean {
  if (pose.id.startsWith('split:') || pose.upperArmPath || pose.forearmPath) {
    return Boolean(pose.forearmPath && pose.forearmPath.trim().length > 0);
  }
  return true;
}

export function findIntermediateArmPose(
  caps: RigCapabilities | undefined,
  side: 'Right' | 'Left',
  fromPoseId: string,
  toPoseId: string
): DiscoveredArmPose | null {
  if (!caps || fromPoseId === toPoseId) return null;
  const list = side === 'Right' ? caps.armPosesRight : caps.armPosesLeft;
  const fromPose = list.find((p) => p.id === fromPoseId);
  const toPose = list.find((p) => p.id === toPoseId);
  if (!fromPose || !toPose) return null;

  const fromAngle = detectArmAngleBucket(fromPose);
  const toAngle = detectArmAngleBucket(toPose);
  if (fromAngle === null || toAngle === null) return null;
  if (!((fromAngle === 0 && toAngle === 75) || (fromAngle === 75 && toAngle === 0))) {
    return null;
  }

  // Must preserve the same Over/Under pass as the destination pose
  const targetPass = toPose.pass;
  const candidate = list.find(
    (p) =>
      p.pass === targetPass &&
      detectArmAngleBucket(p) === 45 &&
      hasMatchingForearmForPose(p)
  );
  return candidate ?? null;
}

export function buildArmAngleLadderSummary(
  caps: RigCapabilities | undefined
): {
  Right: Array<{ pass: 'Front' | 'Behind'; angles: number[]; hasMid45Smear: boolean }>;
  Left: Array<{ pass: 'Front' | 'Behind'; angles: number[]; hasMid45Smear: boolean }>;
} {
  const summarizeSide = (list: DiscoveredArmPose[]) => {
    const out: Array<{ pass: 'Front' | 'Behind'; angles: number[]; hasMid45Smear: boolean }> = [];
    for (const pass of ['Behind', 'Front'] as const) {
      const subset = list.filter((p) => p.pass === pass && hasMatchingForearmForPose(p));
      const angleSet = new Set<number>();
      for (const p of subset) {
        const a = detectArmAngleBucket(p);
        if (a !== null) angleSet.add(a);
      }
      if (angleSet.size > 0) {
        const angles = Array.from(angleSet).sort((x, y) => x - y);
        out.push({
          pass,
          angles,
          hasMid45Smear: angles.includes(0) && angles.includes(45) && angles.includes(75),
        });
      }
    }
    return out;
  };
  return {
    Right: summarizeSide(caps?.armPosesRight || []),
    Left: summarizeSide(caps?.armPosesLeft || []),
  };
}

/**
 * Shared arm smear transform helper reused by both AnimationSimView and evaluateSceneFrame.
 * Produces clean stretched smear (scaleY 1.09, scaleX 0.91) with NO ghost trail when enableGhostTrail is false.
 */
export function computeArmSmearOverride(opts: {
  dir: number;
  progress: number;
  isSplit: boolean;
  enableSmear: boolean;
  enableGhostTrail?: boolean;
  ghostPose?: string;
  isDrawnIntermediate?: boolean;
}): ArmMotionOverride {
  const t = Math.max(0, Math.min(1, opts.progress));
  const { dir, isSplit, enableSmear, enableGhostTrail, ghostPose, isDrawnIntermediate } = opts;
  if (enableSmear) {
    if (isDrawnIntermediate) {
      // Drawn 45° poses already depict the intermediate elbow bend; stretch cleanly along the arm without rotating or double-scaling the forearm.
      return {
        rotDeg: 4 * dir * (1 - t),
        forearmRotDeg: 0,
        scaleY: 1.09,
        scaleX: 0.91,
        ...(enableGhostTrail && ghostPose
          ? { ghostPose, ghostAlpha: 0.34 * (1 - t * 0.4) }
          : {}),
      };
    }
    return {
      rotDeg: isSplit ? 5 * dir + 18 * dir * t : -12 * dir + 18 * dir * t,
      forearmRotDeg: isSplit ? 12 * dir * (1 - t) : 0,
      scaleY: 1.09,
      scaleX: 0.91,
      ...(enableGhostTrail && ghostPose
        ? { ghostPose, ghostAlpha: 0.34 * (1 - t * 0.4) }
        : {}),
    };
  }
  return {
    rotDeg: -10 * dir + 10 * dir * t,
    forearmRotDeg: isSplit ? -18 * dir * t : 0,
    scaleX: 1,
    scaleY: 1,
  };
}
