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
  boca: { cadence: 1, phase: 0 },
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

  // Step C: Drop non-critical slivers strictly shorter than minNormalSec, EXCEPT never delete
  //         the only vowel separating two critical closures (A/G) so p/b syllables never fuse shut!
  const cleaned: TimedPhoneme[] = [];
  for (let i = 0; i < aligned.length; i++) {
    const cur = aligned[i];
    const dur = cur.endSec - cur.startSec;
    const crit = isCriticalViseme(effectiveVisemeCode(cur));
    const prev = cleaned[cleaned.length - 1] ?? null;
    const next = i + 1 < aligned.length ? aligned[i + 1] : null;
    const prevCrit = Boolean(prev && isCriticalViseme(effectiveVisemeCode(prev)));
    const nextCrit = Boolean(next && isCriticalViseme(effectiveVisemeCode(next)));

    if (!crit && dur < minNormalSec - 1e-4) {
      if (prevCrit && nextCrit && inferPhonemeRole(cur) === 'vowel') {
        const minVowelSep = 1 / BASE_SCENE_FPS;
        let vStart = cur.startSec;
        let vEnd = cur.endSec;
        if (vEnd - vStart < minVowelSep - 1e-4) {
          const prevSpare = prev ? prev.endSec - prev.startSec - minVowelSep : 0;
          const nextSpare = next ? next.endSec - next.startSec - minVowelSep : 0;
          if (prev && prevSpare >= minVowelSep - 1e-4) {
            prev.endSec = Number((prev.endSec - minVowelSep).toFixed(4));
            vStart = prev.endSec;
            vEnd = Number((vStart + minVowelSep).toFixed(4));
          } else if (next && nextSpare >= minVowelSep - 1e-4) {
            next.startSec = Number((next.startSec + minVowelSep).toFixed(4));
            vEnd = next.startSec;
            vStart = Number((vEnd - minVowelSep).toFixed(4));
          }
        }
        if (vEnd - vStart >= minVowelSep - 1e-4) {
          cleaned.push({
            ...cur,
            startSec: Number(vStart.toFixed(4)),
            endSec: Number(vEnd.toFixed(4)),
          });
          continue;
        }
      }
      if (prev && !prevCrit && cur.startSec - prev.endSec < 0.02) {
        prev.endSec = Math.max(prev.endSec, cur.endSec);
      } else if (next && !nextCrit && next.startSec - cur.endSec < 0.02) {
        next.startSec = Math.min(next.startSec, cur.startSec);
      }
      continue;
    }
    if (dur <= 1e-4) continue;
    cleaned.push(cur);
  }

  // Merge contiguous identical non-critical visemes (never collapse two separate bilabial A beats)
  const mergedClean = cleaned.map((p) => ({ ...p }));
  for (let k = mergedClean.length - 2; k >= 0; k--) {
    const a = mergedClean[k];
    const b = mergedClean[k + 1];
    const aCode = effectiveVisemeCode(a);
    const bCode = effectiveVisemeCode(b);
    if (aCode === bCode && aCode !== 'A' && b.startSec - a.endSec < 0.025) {
      a.endSec = Math.max(a.endSec, b.endSec);
      if (a.role !== 'critical' && b.role === 'critical') a.role = 'critical';
      else if (a.role === 'consonant' && b.role === 'vowel') a.role = 'vowel';
      mergedClean.splice(k + 1, 1);
    }
  }

  return mergedClean.map((p) => ({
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
  /** Optional syllable rate (syllables/sec) measured directly from audio PCM energy peaks. */
  audioSpeechRate?: number;
}

/**
 * Pure non-mutating normalizer for 'limitada' mode (Steps 2, 3 & 5):
 * - Reduces by visual importance instead of neighbor similarity.
 * - Always preserves critical closures (A, G), vowels, and customOverrides.
 * - Adapts reduction to local rolling speech rate (~0.5 s window) or measured audio syllable rate:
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
  const audioSpeechRate =
    typeof options?.audioSpeechRate === 'number' &&
    Number.isFinite(options.audioSpeechRate) &&
    options.audioSpeechRate > 0
      ? Number(options.audioSpeechRate.toFixed(2))
      : undefined;
  const cacheKey = `${minFrames}|${cadence ?? 'none'}|${phase}|${applyMixed ? 1 : 0}|${audioSpeechRate ?? 'txt'}`;

  let byKey = limitedPhonemeCache.get(phonemes);
  if (byKey?.has(cacheKey)) return byKey.get(cacheKey)!;

  const baseMinNormalSec = Math.max(1, minFrames) / BASE_SCENE_FPS;
  const slowMinNormalSec =
    Math.max(minFrames, LIP_SYNC_CONFIG.slowSpeechMinNormalFrames) / BASE_SCENE_FPS;
  const minCriticalSec = Math.max(2, LIP_SYNC_CONFIG.minCriticalFrames) / BASE_SCENE_FPS;

  // Measure rolling speech rate on raw input sequence, or derive from audio-measured syllable rate (~2 viseme changes/syllable)
  const audioEquivalentRate = audioSpeechRate !== undefined ? audioSpeechRate * 2.0 : undefined;
  const localRates = phonemes.map((p) => {
    const textRate = computeLocalSpeechRate(
      phonemes,
      (p.startSec + p.endSec) * 0.5,
      LIP_SYNC_CONFIG.rateWindowSec
    );
    return audioEquivalentRate !== undefined
      ? (audioEquivalentRate * 0.7 + textRate * 0.3)
      : textRate;
  });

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

    const prev = i > 0 ? work[i - 1].p : null;
    const next = i < work.length - 1 ? work[i + 1].p : null;
    const prevCode = prev ? effectiveVisemeCode(prev) : '';
    const nextCode = next ? effectiveVisemeCode(next) : '';
    const isOpenShape = (c: string) => c === 'C' || c === 'D' || c === 'E' || c === 'F';
    const combinedOpenSpan =
      prev && next ? Math.max(next.endSec, cur.endSec) - Math.min(prev.startSec, cur.startSec) : 0;
    const wouldFreezeOpenJaw =
      isFast &&
      Boolean(prev && next && prevCode === nextCode && isOpenShape(prevCode)) &&
      (prev!.wordIndex !== next!.wordIndex ||
        combinedOpenSpan > LIP_SYNC_CONFIG.fastSpeechMaxOpenHoldSec);

    const shouldDropWeakConsonant =
      role === 'consonant' && !wouldFreezeOpenJaw && (isFast || dur < targetMinSec - 1e-4);

    if (!shouldDropWeakConsonant) {
      i++;
      continue;
    }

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
    const isFastMid = work[j].rate >= LIP_SYNC_CONFIG.fastRateChangesPerSec;
    const mergedSpan = Math.max(next.endSec, cur.endSec) - Math.min(prev.startSec, cur.startSec);
    const isOpenPlateau =
      isFastMid &&
      (prevCode === 'C' || prevCode === 'D' || prevCode === 'E' || prevCode === 'F') &&
      (prev.wordIndex !== next.wordIndex || mergedSpan > LIP_SYNC_CONFIG.fastSpeechMaxOpenHoldSec);

    if (
      !isCriticalViseme(curCode) &&
      !cur.customOverride &&
      !isOpenPlateau &&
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

  // Pass 4b: Anti-frozen-open-mouth guard in fast speech: if any open shape (C/D/E/F)
  // holds past fastSpeechMaxOpenHoldSec while covering >=2 distinct raw input phonemes or words,
  // re-insert a crisp articulating consonant aligned to the cadence grid when mixed cadence is active.
  const cStep = applyMixed && typeof cadence === 'number' ? Math.max(2, Math.round(cadence)) : 2;
  const splitLongOpenPlateaus = (list: TimedPhoneme[], alignToCadenceGrid: boolean): TimedPhoneme[] => {
    const maxOpenHold = LIP_SYNC_CONFIG.fastSpeechMaxOpenHoldSec;
    const result: TimedPhoneme[] = [];
    for (let idx = 0; idx < list.length; idx++) {
      const cur = list[idx];
      const code = effectiveVisemeCode(cur);
      const dur = cur.endSec - cur.startSec;
      const isOpen = code === 'C' || code === 'D' || code === 'E' || code === 'F';
      const midSec = (cur.startSec + cur.endSec) * 0.5;
      const midTextRate = computeLocalSpeechRate(phonemes, midSec, LIP_SYNC_CONFIG.rateWindowSec);
      const midRate =
        audioEquivalentRate !== undefined
          ? audioEquivalentRate * 0.7 + midTextRate * 0.3
          : midTextRate;
      const isFastSpan = midRate >= LIP_SYNC_CONFIG.fastRateChangesPerSec;
      if (!cur.customOverride && isOpen && isFastSpan && dur > maxOpenHold) {
        const coveredRaw = phonemes.filter(
          (rp) => rp.endSec > cur.startSec + 0.01 && rp.startSec < cur.endSec - 0.01
        );
        const distinctWords = new Set(coveredRaw.map((rp) => rp.wordIndex)).size;
        const hasUnderlyingArticulation = coveredRaw.length >= 3 || distinctWords >= 2;
        if (hasUnderlyingArticulation) {
          const innerCons = coveredRaw.find(
            (rp) =>
              (rp.v === 'B' || rp.v === 'H') &&
              rp.startSec > cur.startSec + 0.045 &&
              rp.endSec < cur.endSec - 0.045
          );
          const bridgeDur = cStep / BASE_SCENE_FPS;
          const minFlankSec = alignToCadenceGrid ? bridgeDur : 0.045;
          if (dur >= bridgeDur + minFlankSec * 2 - 1e-4) {
            const rawTargetCenter = innerCons
              ? (innerCons.startSec + innerCons.endSec) * 0.5
              : midSec;
            let bStart = rawTargetCenter - bridgeDur * 0.5;
            if (alignToCadenceGrid) {
              const rawStartF = Math.round(bStart * BASE_SCENE_FPS);
              const qF = quantizeFrame(rawStartF, cStep, phase);
              bStart = qF / BASE_SCENE_FPS;
            }
            const clampedStart = Number(
              Math.max(cur.startSec + minFlankSec, Math.min(cur.endSec - bridgeDur - minFlankSec, bStart)).toFixed(4)
            );
            const clampedEnd = Number((clampedStart + bridgeDur).toFixed(4));
            if (
              clampedStart - cur.startSec >= minFlankSec - 1e-4 &&
              cur.endSec - clampedEnd >= minFlankSec - 1e-4
            ) {
              result.push({ ...cur, endSec: clampedStart });
              result.push({
                id: `${cur.id}_art`,
                wordIndex: innerCons?.wordIndex ?? cur.wordIndex,
                v: innerCons?.v === 'H' ? 'H' : 'B',
                txt: innerCons?.txt ?? '',
                startSec: clampedStart,
                endSec: clampedEnd,
                role: 'consonant',
              });
              result.push({ ...cur, id: `${cur.id}_tail`, startSec: clampedEnd });
              continue;
            }
          }
        }
      }
      result.push(cur);
    }
    return result;
  };

  out = splitLongOpenPlateaus(out, false);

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
    out = splitLongOpenPlateaus(out, true);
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
  pitch?: number;
  bodyPitch?: number;
  pairKey: string;
  source: 'auto' | 'custom';
}

const HEAD_ANGLE_ANATOMICAL_ORDER: Record<HeadAngle, number> = {
  fr: 0,
  q3: 1,
  profile: 2,
  back34: 3,
  back0: 4,
};

/**
 * Deduces the bridge pose for a view change (e.g. 3/4 unflipped -> fr uses 3/4 at yaw=-1;
 * 3/4 flipped -> fr uses 3/4 at yaw=+1; 3/4 unflipped -> profile uses 3/4 at yaw=+1).
 * Preserves active scene pitch unless explicitly overridden in Studio (`bridgePoses`).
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

  // Anatomical yaw turn direction:
  // Unflipped non-frontal views face screen-left: turning toward Front = -1, away toward Profile/Back = +1.
  // Transitions involving 'fr' always pivot through the non-frontal pose turning toward Front.
  const movingAwayFromFront =
    fromAng !== 'fr' &&
    toAng !== 'fr' &&
    HEAD_ANGLE_ANATOMICAL_ORDER[toAng] > HEAD_ANGLE_ANATOMICAL_ORDER[fromAng];
  const autoYaw: -1 | 1 = movingAwayFromFront
    ? bridgeFlipX
      ? -1
      : 1
    : bridgeFlipX
      ? 1
      : -1;
  const autoBodyTurn: -1 | 1 = autoYaw;

  if (override?.mode === 'custom') {
    const clampTurn = (v: number | undefined, fallback: number) =>
      typeof v === 'number' && Number.isFinite(v)
        ? Math.max(-1, Math.min(1, v))
        : fallback;
    const clampOptPitch = (v: number | undefined) =>
      typeof v === 'number' && Number.isFinite(v)
        ? Math.max(-1, Math.min(1, v))
        : undefined;
    return {
      ang: bridgeAng,
      flipX: bridgeFlipX,
      yaw: clampTurn(override.yaw, autoYaw),
      bodyTurn: clampTurn(override.bodyTurn, autoBodyTurn),
      pitch: clampOptPitch(override.pitch),
      bodyPitch: clampOptPitch(override.bodyPitch),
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
      const isFrontalPair = from === 'fr' || to === 'fr';
      const orderDiff = Math.abs(
        HEAD_ANGLE_ANATOMICAL_ORDER[from] - HEAD_ANGLE_ANATOMICAL_ORDER[to]
      );
      if (!isFrontalPair && orderDiff > 1) continue;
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
  pitchOverride?: number | null;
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
      ...(typeof resolved?.pitch === 'number' ? { pitchOverride: resolved.pitch } : {}),
      mode: override?.mode ?? 'auto',
    };
  });
}

// ---------------------------------------------------------------------------
// Automatic Organic View-Turn Breakdown Planner (Limitada 1-3 keys + Fluida)
// ---------------------------------------------------------------------------

export interface TurnViewState {
  ang: HeadAngle;
  flipX: boolean;
}

export type ViewTurnTransitionType = 'anticipate_squash' | 'smear_turn' | 'soft_ease';

export interface PlannedTurnKeyframe {
  ang: HeadAngle;
  flipX: boolean;
  yaw: number;
  bodyTurn: number;
  pitch?: number;
  bodyPitch?: number;
  organicPitchArc: number;
  hairImpulseYaw: number;
  hairImpulseDy: number;
  headSquashX: number;
  headSquashY: number;
  bodySquashX: number;
  bodySquashY: number;
  bodyDyOffset: number;
  kind: 'anticipation' | 'breakdown' | 'overshoot' | 'settle';
  label: string;
  frames: number;
  uAt: number;
  isAbsolutePose: boolean;
  isBridgeExtreme?: boolean;
}

export interface AutomaticTurnPlan {
  from: TurnViewState;
  to: TurnViewState;
  turnDir: -1 | 1;
  deltaDeg: number;
  totalFrames: number;
  breakdownCount: 1 | 2 | 3;
  intermediates: TurnViewState[];
  keyframes: PlannedTurnKeyframe[];
  markers: Array<{ relFrame: number; label: string; kind: PlannedTurnKeyframe['kind'] }>;
}

export interface AutomaticTurnFrameResult {
  ang: HeadAngle;
  flipX: boolean;
  yaw: number;
  bodyTurn: number;
  pitch: number;
  bodyPitch: number;
  headDyOffset: number;
  bodyDyOffset: number;
  headSquashX: number;
  headSquashY: number;
  bodySquashX: number;
  bodySquashY: number;
  hairImpulseYaw: number;
  hairImpulseDy: number;
  hairLagX: number;
  transitionNote: string;
  breakdownCount: 1 | 2 | 3;
  activeKeyframeIndex: number;
  planMarkers: Array<{ relFrame: number; label: string; kind: PlannedTurnKeyframe['kind'] }>;
  totalFrames: number;
}

const HEAD_ANGLE_MAGNITUDE_DEG: Record<HeadAngle, number> = {
  fr: 0,
  q3: 45,
  profile: 90,
  back34: 135,
  back0: 180,
};

function clampSigned1(v: number): number {
  return Math.max(-1, Math.min(1, v));
}

function clamp01Turn(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerpTurn(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubicTurn(t: number): number {
  const u = clamp01Turn(t);
  return 1 - Math.pow(1 - u, 3);
}

function easeInOutSineTurn(t: number): number {
  const u = clamp01Turn(t);
  return 0.5 - 0.5 * Math.cos(Math.PI * u);
}

function toSignedFacingDeg(ang: HeadAngle, flipX: boolean, backPreferredSign: -1 | 1 = -1): number {
  const mag = HEAD_ANGLE_MAGNITUDE_DEG[ang];
  if (mag === 0) return 0;
  if (mag === 180) return 180 * backPreferredSign;
  return flipX ? mag : -mag;
}

/**
 * Returns the local rig `yaw` sign (-1 or +1) that points the head toward `screenDir`
 * (+1 = toward screen-right / positive degrees, -1 = toward screen-left / negative degrees).
 * Strictly consistent with Studio Pose -1 / 0 / +1 conventions across all views & flipX.
 */
export function getYawSignForScreenDirection(
  ang: HeadAngle,
  flipX: boolean,
  screenDir: -1 | 1
): -1 | 1 {
  if (ang === 'fr' || ang === 'back0') {
    return (flipX ? -screenDir : screenDir) as -1 | 1;
  }
  return (-screenDir) as -1 | 1;
}

function findIntermediateViewsOnArc(
  from: TurnViewState,
  to: TurnViewState,
  capabilities: RigCapabilities | undefined
): { deltaDeg: number; turnDir: -1 | 1; intermediates: TurnViewState[] } {
  const available = getAvailableAnglesFromCapabilities(capabilities);
  const fromPref: -1 | 1 = from.flipX ? 1 : -1;
  const toPref: -1 | 1 = to.flipX ? 1 : -1;
  const fromDegRaw = toSignedFacingDeg(from.ang, from.flipX, to.ang === 'back0' ? fromPref : toPref);
  const toDegRaw = toSignedFacingDeg(to.ang, to.flipX, from.ang === 'back0' ? toPref : fromPref);

  let deltaDeg = toDegRaw - fromDegRaw;
  if (deltaDeg > 180) deltaDeg -= 360;
  if (deltaDeg < -180) deltaDeg += 360;

  if (Math.abs(deltaDeg) < 1e-3 && from.flipX !== to.flipX) {
    // Symmetric views with flipX toggle (e.g. rare fr(false) -> fr(true))
    deltaDeg = to.flipX ? 1 : -1;
  }
  const turnDir: -1 | 1 = deltaDeg >= 0 ? 1 : -1;

  const candidates: Array<{ ang: HeadAngle; flipX: boolean; deg: number }> = [];
  if (available.includes('fr')) {
    candidates.push({ ang: 'fr', flipX: false, deg: 0 });
  }
  for (const ang of ['q3', 'profile', 'back34'] as const) {
    if (!available.includes(ang)) continue;
    candidates.push({ ang, flipX: false, deg: -HEAD_ANGLE_MAGNITUDE_DEG[ang] });
    candidates.push({ ang, flipX: true, deg: HEAD_ANGLE_MAGNITUDE_DEG[ang] });
  }
  if (available.includes('back0')) {
    candidates.push({ ang: 'back0', flipX: false, deg: 180 });
    candidates.push({ ang: 'back0', flipX: false, deg: -180 });
  }

  // Project each candidate along the unwrapped shortest path (fromDegRaw -> fromDegRaw + deltaDeg)
  const intermediates: Array<{ view: TurnViewState; progress: number }> = [];
  const absDelta = Math.abs(deltaDeg);
  if (absDelta > 48) {
    const startDeg = fromDegRaw;
    const endDeg = fromDegRaw + deltaDeg;
    const seenKeys = new Set<string>([
      `${from.ang}_${from.flipX ? 1 : 0}`,
      `${to.ang}_${to.flipX ? 1 : 0}`,
    ]);
    for (const cand of candidates) {
      const key = `${cand.ang}_${cand.flipX ? 1 : 0}`;
      if (seenKeys.has(key)) continue;
      // Unwrap candidate angle near segment midpoint
      for (const offset of [-360, 0, 360]) {
        const d = cand.deg + offset;
        const progress = (d - startDeg) / deltaDeg;
        if (progress > 0.08 && progress < 0.92 && Math.abs(d - startDeg) > 10 && Math.abs(endDeg - d) > 10) {
          seenKeys.add(key);
          intermediates.push({ view: { ang: cand.ang, flipX: cand.flipX }, progress });
          break;
        }
      }
    }
  }

  intermediates.sort((a, b) => a.progress - b.progress);
  // Keep up to 2 well-spaced intermediate views so 180° turns remain snappy & readable
  const picked =
    intermediates.length <= 2
      ? intermediates.map((x) => x.view)
      : [intermediates[0].view, intermediates[intermediates.length - 1].view];

  return { deltaDeg, turnDir, intermediates: picked };
}

export function resolveAutomaticViewTurnTotalFrames(
  transition: ViewTurnTransitionType,
  requestedFrames?: number
): number {
  const fallback = transition === 'soft_ease' ? 5 : 6;
  const raw = typeof requestedFrames === 'number' && Number.isFinite(requestedFrames)
    ? Math.round(requestedFrames)
    : fallback;
  return Math.max(3, Math.min(14, raw));
}

/**
 * Automatically builds the sequence of anticipation, 1/2/3 passing breakdown keyframes,
 * overshoot, and settle for any view change, scaling by transition duration and angular span.
 */
export function planAutomaticViewTurn(params: {
  from: TurnViewState;
  to: TurnViewState;
  transition: ViewTurnTransitionType;
  requestedFrames?: number;
  rigDefinition?: RigDefinition;
  capabilities?: RigCapabilities;
  enableSquashStretch?: boolean;
}): AutomaticTurnPlan {
  const {
    from,
    to,
    transition,
    requestedFrames,
    rigDefinition,
    capabilities,
    enableSquashStretch = true,
  } = params;

  const totalFrames = resolveAutomaticViewTurnTotalFrames(transition, requestedFrames);
  const { deltaDeg, turnDir, intermediates } = findIntermediateViewsOnArc(from, to, capabilities);

  const pairKey = getBridgePosePairKey(from.ang, to.ang);
  const bridgeDisabled = rigDefinition?.bridgePoses?.[pairKey]?.mode === 'off';
  const directBridge = bridgeDisabled
    ? null
    : resolveBridgePoseForTransition(
        from.ang,
        from.flipX,
        to.ang,
        to.flipX,
        rigDefinition,
        capabilities
      );

  // Automatic 1 / 2 / 3 keyframe decision based on timing & angular span
  let breakdownCount: 1 | 2 | 3 = 2;
  if (totalFrames <= 4 && intermediates.length === 0) {
    breakdownCount = 1;
  } else if (totalFrames >= 9 || (intermediates.length >= 1 && totalFrames >= 5)) {
    breakdownCount = 3;
  } else if (totalFrames <= 4 && intermediates.length >= 1) {
    breakdownCount = 2;
  }

  const exitFromYaw = getYawSignForScreenDirection(from.ang, from.flipX, turnDir);
  const entryToYaw = getYawSignForScreenDirection(to.ang, to.flipX, -turnDir as -1 | 1);
  const overshootToYaw = getYawSignForScreenDirection(to.ang, to.flipX, turnDir);

  // Preserve exact historical frame distribution when totalFrames <= 8 on adjacent turns
  let antFrames = 1;
  let k1Frames = 1;
  let k2Frames = 1;
  let k3Frames = 0;
  let settleFrames = 1;

  if (breakdownCount === 1) {
    const scaled = resolveScaledTransitionPhases({ ant: 1, k1: 1, settle: 2 }, totalFrames);
    antFrames = scaled.ant;
    k1Frames = scaled.k1;
    k2Frames = 0;
    k3Frames = 0;
    settleFrames = scaled.settle;
  } else if (breakdownCount === 2) {
    if (transition === 'anticipate_squash') {
      const t = resolveScaledTransitionPhases(
        {
          ant: ACTION_TIMING_TABLES.anticipateSquashFrames.anticipation,
          k1: ACTION_TIMING_TABLES.anticipateSquashFrames.extreme,
          k2: ACTION_TIMING_TABLES.anticipateSquashFrames.rebound,
          settle: ACTION_TIMING_TABLES.anticipateSquashFrames.hold,
        },
        totalFrames
      );
      antFrames = t.ant;
      k1Frames = t.k1;
      k2Frames = t.k2;
      settleFrames = t.settle;
    } else if (transition === 'smear_turn') {
      const t = resolveScaledTransitionPhases(
        {
          ant: ACTION_TIMING_TABLES.smearTurnFrames.anticipation,
          k1: ACTION_TIMING_TABLES.smearTurnFrames.bridgeOrSmear,
          k2: ACTION_TIMING_TABLES.smearTurnFrames.overshoot,
          settle: ACTION_TIMING_TABLES.smearTurnFrames.settle,
        },
        totalFrames
      );
      antFrames = t.ant;
      k1Frames = t.k1;
      k2Frames = t.k2;
      settleFrames = t.settle;
    } else {
      const tbl = ACTION_TIMING_TABLES.softEaseFrames;
      const phases = resolveScaledTransitionPhases(
        {
          lead: tbl.lead,
          bridge: tbl.bridge,
          settle: tbl.settle,
        },
        totalFrames
      );
      const softBridge = phases.bridge;
      antFrames = phases.lead;
      k1Frames = softBridge >= 3 ? softBridge - 1 : softBridge;
      k2Frames = softBridge >= 3 ? 1 : 1;
      settleFrames = softBridge >= 3 ? phases.settle : Math.max(1, phases.settle - 1);
      const sum = antFrames + k1Frames + k2Frames + settleFrames;
      if (sum !== totalFrames) {
        settleFrames = Math.max(1, settleFrames + (totalFrames - sum));
      }
    }
  } else {
    // 3 breakdown keys: scaled cleanly for wide arcs (e.g. Fr->Profile, 3/4 L->3/4 R) or slow 9-14f turns
    const weights =
      transition === 'anticipate_squash'
        ? { ant: 2, k1: 2, k2: 2, k3: 2, settle: 1 }
        : transition === 'soft_ease'
          ? { ant: 1, k1: 2, k2: 3, k3: 2, settle: 2 }
          : { ant: 2, k1: 2, k2: 2, k3: 2, settle: 2 };
    const t = resolveScaledTransitionPhases(weights, Math.max(5, totalFrames));
    antFrames = t.ant;
    k1Frames = t.k1;
    k2Frames = t.k2;
    k3Frames = t.k3;
    settleFrames = t.settle;
  }

  const keyframes: PlannedTurnKeyframe[] = [];

  // 1. Anticipation key
  if (transition === 'anticipate_squash') {
    keyframes.push({
      ang: from.ang,
      flipX: from.flipX,
      yaw: -(from.flipX ? -0.2 : 0.2),
      bodyTurn: 0,
      organicPitchArc: 0,
      hairImpulseYaw: 0,
      hairImpulseDy: 0,
      headSquashX: 1,
      headSquashY: 1,
      bodySquashX: enableSquashStretch ? 1.06 : 1,
      bodySquashY: enableSquashStretch ? 0.94 : 1,
      bodyDyOffset: 5,
      kind: 'anticipation',
      label: 'Anticipación (tabla)',
      frames: antFrames,
      uAt: 0,
      isAbsolutePose: false,
    });
  } else if (transition === 'soft_ease') {
    keyframes.push({
      ang: from.ang,
      flipX: from.flipX,
      yaw: -(from.flipX ? -0.14 : 0.14),
      bodyTurn: -(from.flipX ? -0.08 : 0.08),
      organicPitchArc: 0,
      hairImpulseYaw: 0,
      hairImpulseDy: 0,
      headSquashX: 1,
      headSquashY: 1,
      bodySquashX: 1,
      bodySquashY: 1,
      bodyDyOffset: 0,
      kind: 'anticipation',
      label: 'Inicio suave (lead)',
      frames: antFrames,
      uAt: 0,
      isAbsolutePose: false,
    });
  } else {
    keyframes.push({
      ang: from.ang,
      flipX: from.flipX,
      yaw: -(from.flipX ? -0.22 : 0.22),
      bodyTurn: -(from.flipX ? -0.15 : 0.15),
      organicPitchArc: 0,
      hairImpulseYaw: 0,
      hairImpulseDy: 0,
      headSquashX: 1,
      headSquashY: 1,
      bodySquashX: 1,
      bodySquashY: 1,
      bodyDyOffset: 0,
      kind: 'anticipation',
      label: 'Anticipación giro',
      frames: antFrames,
      uAt: 0,
      isAbsolutePose: false,
    });
  }

  // Helper to construct Key 1 (bridge/exit extreme)
  const buildKey1Bridge = (frames: number, uAt: number): PlannedTurnKeyframe => {
    if (directBridge) {
      const hairSign = directBridge.flipX ? -1 : 1;
      const impYaw =
        transition === 'smear_turn'
          ? 0.5 * hairSign
          : transition === 'anticipate_squash'
            ? 0.35 * hairSign
            : 0.26 * hairSign;
      const impDy = transition === 'smear_turn' ? 4 : transition === 'anticipate_squash' ? 3 : 2;
      const smearSqX = transition === 'smear_turn' && enableSquashStretch ? 1.1 : 1;
      const smearSqY = transition === 'smear_turn' && enableSquashStretch ? 0.92 : 1;
      return {
        ang: directBridge.ang,
        flipX: directBridge.flipX,
        yaw: directBridge.yaw,
        bodyTurn: directBridge.bodyTurn,
        ...(typeof directBridge.pitch === 'number' ? { pitch: directBridge.pitch } : {}),
        ...(typeof directBridge.bodyPitch === 'number' ? { bodyPitch: directBridge.bodyPitch } : {}),
        organicPitchArc: 0.06,
        hairImpulseYaw: impYaw,
        hairImpulseDy: impDy,
        headSquashX: smearSqX,
        headSquashY: smearSqY,
        bodySquashX: 1,
        bodySquashY: 1,
        bodyDyOffset: 0,
        kind: 'breakdown',
        label: `Pose puente (${directBridge.ang} ${directBridge.yaw > 0 ? '+1' : '-1'})`,
        frames,
        uAt,
        isAbsolutePose: true,
        isBridgeExtreme: true,
      };
    }
    if (bridgeDisabled) {
      // Studio intentionally turned bridge off for this pair: stay clean without bridge extreme
      return {
        ang: to.ang,
        flipX: to.flipX,
        yaw: transition === 'smear_turn' ? (to.flipX ? 0.35 : -0.35) : to.ang === 'fr' ? 0.2 : -0.2,
        bodyTurn: to.ang === 'fr' ? 0.12 : -0.12,
        organicPitchArc: 0.05,
        hairImpulseYaw: transition === 'smear_turn' ? (to.flipX ? -0.45 : 0.45) : 0,
        hairImpulseDy: transition === 'smear_turn' ? 3 : 0,
        headSquashX: enableSquashStretch ? (transition === 'smear_turn' ? 1.1 : 1.07) : 1,
        headSquashY: enableSquashStretch ? (transition === 'smear_turn' ? 0.92 : 0.93) : 1,
        bodySquashX: 1,
        bodySquashY: 1,
        bodyDyOffset: transition === 'anticipate_squash' ? 2 : 0,
        kind: 'breakdown',
        label: transition === 'smear_turn' ? 'Smear giro' : transition === 'soft_ease' ? 'Puente suave' : 'Extremo de vista',
        frames,
        uAt,
        isAbsolutePose: false,
      };
    }
    // Generic multi-step exit key when directBridge was skipped (e.g. long span where outgoing should push out first)
    const hairSign = from.flipX ? -1 : 1;
    return {
      ang: from.ang,
      flipX: from.flipX,
      yaw: exitFromYaw * 0.92,
      bodyTurn: exitFromYaw * 0.72,
      organicPitchArc: 0.06,
      hairImpulseYaw: 0.42 * hairSign,
      hairImpulseDy: 3,
      headSquashX: transition === 'smear_turn' && enableSquashStretch ? 1.08 : 1,
      headSquashY: transition === 'smear_turn' && enableSquashStretch ? 0.93 : 1,
      bodySquashX: 1,
      bodySquashY: 1,
      bodyDyOffset: 0,
      kind: 'breakdown',
      label: `Salida (${from.ang} ${exitFromYaw > 0 ? '+1' : '-1'})`,
      frames,
      uAt,
      isAbsolutePose: true,
      isBridgeExtreme: true,
    };
  };

  if (breakdownCount === 1) {
    keyframes.push(buildKey1Bridge(k1Frames, 0.38));
    keyframes.push({
      ang: to.ang,
      flipX: to.flipX,
      yaw: overshootToYaw * 0.1,
      bodyTurn: overshootToYaw * 0.05,
      organicPitchArc: 0,
      hairImpulseYaw: 0,
      hairImpulseDy: 0,
      headSquashX: 1,
      headSquashY: 1,
      bodySquashX: 1,
      bodySquashY: 1,
      bodyDyOffset: 0,
      kind: 'settle',
      label: 'Asentamiento rápido',
      frames: settleFrames,
      uAt: 1.0,
      isAbsolutePose: false,
    });
  } else if (breakdownCount === 2) {
    keyframes.push(buildKey1Bridge(k1Frames, 0.32));

    if (transition === 'anticipate_squash') {
      keyframes.push({
        ang: to.ang,
        flipX: to.flipX,
        yaw: to.ang === 'fr' ? 0.16 : -0.16,
        bodyTurn: 0,
        organicPitchArc: 0.04,
        hairImpulseYaw: (to.flipX ? -0.28 : 0.28),
        hairImpulseDy: 2,
        headSquashX: enableSquashStretch ? 0.95 : 1,
        headSquashY: enableSquashStretch ? 1.06 : 1,
        bodySquashX: 1,
        bodySquashY: 1,
        bodyDyOffset: 0,
        kind: 'overshoot',
        label: 'Rebote de vista',
        frames: k2Frames,
        uAt: 0.7,
        isAbsolutePose: false,
      });
      keyframes.push({
        ang: to.ang,
        flipX: to.flipX,
        yaw: 0,
        bodyTurn: 0,
        organicPitchArc: 0,
        hairImpulseYaw: 0,
        hairImpulseDy: 0,
        headSquashX: 1,
        headSquashY: 1,
        bodySquashX: 1,
        bodySquashY: 1,
        bodyDyOffset: 0,
        kind: 'settle',
        label: 'Hold asentado',
        frames: settleFrames,
        uAt: 1.0,
        isAbsolutePose: false,
      });
    } else if (transition === 'smear_turn') {
      keyframes.push({
        ang: to.ang,
        flipX: to.flipX,
        yaw: to.ang === 'fr' ? -0.24 : 0.24,
        bodyTurn: to.ang === 'fr' ? -0.14 : 0.14,
        organicPitchArc: 0.04,
        hairImpulseYaw: (to.flipX ? -0.32 : 0.32),
        hairImpulseDy: 2,
        headSquashX: enableSquashStretch ? 0.96 : 1,
        headSquashY: enableSquashStretch ? 1.05 : 1,
        bodySquashX: 1,
        bodySquashY: 1,
        bodyDyOffset: 0,
        kind: 'overshoot',
        label: 'Overshoot giro',
        frames: k2Frames,
        uAt: 0.72,
        isAbsolutePose: false,
      });
      keyframes.push({
        ang: to.ang,
        flipX: to.flipX,
        yaw: to.ang === 'fr' ? -0.08 : 0.08,
        bodyTurn: 0,
        organicPitchArc: 0,
        hairImpulseYaw: 0,
        hairImpulseDy: 0,
        headSquashX: 1,
        headSquashY: 1,
        bodySquashX: 1,
        bodySquashY: 1,
        bodyDyOffset: 0,
        kind: 'settle',
        label: 'Asentamiento giro',
        frames: settleFrames,
        uAt: 1.0,
        isAbsolutePose: false,
      });
    } else {
      // soft_ease
      keyframes.push({
        ang: to.ang,
        flipX: to.flipX,
        yaw: entryToYaw * 0.34,
        bodyTurn: entryToYaw * 0.18,
        organicPitchArc: 0.04,
        hairImpulseYaw: (to.flipX ? -0.2 : 0.2),
        hairImpulseDy: 1,
        headSquashX: 1,
        headSquashY: 1,
        bodySquashX: 1,
        bodySquashY: 1,
        bodyDyOffset: 0,
        kind: 'breakdown',
        label: `Entrada (${to.ang})`,
        frames: k2Frames,
        uAt: 0.68,
        isAbsolutePose: false,
      });
      keyframes.push({
        ang: to.ang,
        flipX: to.flipX,
        yaw: entryToYaw * 0.14,
        bodyTurn: entryToYaw * 0.08,
        organicPitchArc: 0,
        hairImpulseYaw: 0,
        hairImpulseDy: 0,
        headSquashX: 1,
        headSquashY: 1,
        bodySquashX: 1,
        bodySquashY: 1,
        bodyDyOffset: 0,
        kind: 'settle',
        label: 'Asentamiento suave',
        frames: settleFrames,
        uAt: 1.0,
        isAbsolutePose: false,
      });
    }
  } else {
    // breakdownCount === 3
    // Key 1: Outgoing extreme (bridge or outgoing exit extreme)
    if (intermediates.length > 0 && directBridge && directBridge.ang !== from.ang) {
      // For wide turns where directBridge picked `to.ang`, push out through `from` first cleanly
      const hairSign = from.flipX ? -1 : 1;
      keyframes.push({
        ang: from.ang,
        flipX: from.flipX,
        yaw: exitFromYaw * 0.9,
        bodyTurn: exitFromYaw * 0.72,
        organicPitchArc: 0.06,
        hairImpulseYaw: 0.42 * hairSign,
        hairImpulseDy: 3,
        headSquashX: transition === 'smear_turn' && enableSquashStretch ? 1.08 : 1,
        headSquashY: transition === 'smear_turn' && enableSquashStretch ? 0.93 : 1,
        bodySquashX: 1,
        bodySquashY: 1,
        bodyDyOffset: 0,
        kind: 'breakdown',
        label: `Pose 1 · Salida (${from.ang})`,
        frames: k1Frames,
        uAt: 0.25,
        isAbsolutePose: true,
        isBridgeExtreme: true,
      });
    } else {
      const k1 = buildKey1Bridge(k1Frames, 0.25);
      keyframes.push({
        ...k1,
        label: directBridge ? k1.label : `Pose 1 · ${k1.label}`,
      });
    }

    // Key 2: Anatomical midpoint (real intermediate drawn view if available, else cross-over entry into destination)
    if (intermediates.length > 0) {
      const midView = intermediates[Math.floor(intermediates.length / 2)];
      const midOutYaw = getYawSignForScreenDirection(midView.ang, midView.flipX, turnDir);
      keyframes.push({
        ang: midView.ang,
        flipX: midView.flipX,
        yaw: midOutYaw * 0.22,
        bodyTurn: midOutYaw * 0.18,
        organicPitchArc: 0.12,
        hairImpulseYaw: (midView.flipX ? -0.45 : 0.45),
        hairImpulseDy: 4,
        headSquashX: transition === 'smear_turn' && enableSquashStretch ? 1.09 : 1,
        headSquashY: transition === 'smear_turn' && enableSquashStretch ? 0.92 : 1,
        bodySquashX: 1,
        bodySquashY: 1,
        bodyDyOffset: 2,
        kind: 'breakdown',
        label: `Pose 2 · Paso (${HEAD_ANGLE_LABEL_SHORT[midView.ang]}${midView.flipX ? ' Inv.' : ''})`,
        frames: k2Frames,
        uAt: 0.52,
        isAbsolutePose: true,
      });
    } else {
      keyframes.push({
        ang: to.ang,
        flipX: to.flipX,
        yaw: entryToYaw * 0.62,
        bodyTurn: entryToYaw * 0.42,
        organicPitchArc: 0.11,
        hairImpulseYaw: (to.flipX ? -0.35 : 0.35),
        hairImpulseDy: 3,
        headSquashX: transition === 'smear_turn' && enableSquashStretch ? 1.06 : 1,
        headSquashY: transition === 'smear_turn' && enableSquashStretch ? 0.95 : 1,
        bodySquashX: 1,
        bodySquashY: 1,
        bodyDyOffset: 1,
        kind: 'breakdown',
        label: `Pose 2 · Cruce (${HEAD_ANGLE_LABEL_SHORT[to.ang]})`,
        frames: k2Frames,
        uAt: 0.52,
        isAbsolutePose: true,
      });
    }

    // Key 3: Entry / Overshoot in destination view
    keyframes.push({
      ang: to.ang,
      flipX: to.flipX,
      yaw: transition === 'soft_ease' ? entryToYaw * 0.25 : overshootToYaw * 0.22,
      bodyTurn: transition === 'soft_ease' ? entryToYaw * 0.14 : overshootToYaw * 0.12,
      organicPitchArc: 0.04,
      hairImpulseYaw: (to.flipX ? -0.25 : 0.25),
      hairImpulseDy: 2,
      headSquashX: enableSquashStretch ? 0.96 : 1,
      headSquashY: enableSquashStretch ? 1.05 : 1,
      bodySquashX: 1,
      bodySquashY: 1,
      bodyDyOffset: 0,
      kind: transition === 'soft_ease' ? 'breakdown' : 'overshoot',
      label: transition === 'soft_ease' ? 'Pose 3 · Entrada suave' : 'Pose 3 · Overshoot',
      frames: k3Frames,
      uAt: 0.78,
      isAbsolutePose: false,
    });

    // Final Settle
    keyframes.push({
      ang: to.ang,
      flipX: to.flipX,
      yaw: overshootToYaw * 0.05,
      bodyTurn: 0,
      organicPitchArc: 0,
      hairImpulseYaw: 0,
      hairImpulseDy: 0,
      headSquashX: 1,
      headSquashY: 1,
      bodySquashX: 1,
      bodySquashY: 1,
      bodyDyOffset: 0,
      kind: 'settle',
      label: 'Asentamiento final',
      frames: settleFrames,
      uAt: 1.0,
      isAbsolutePose: false,
    });
  }

  const markers: AutomaticTurnPlan['markers'] = [];
  let cursor = 0;
  for (const kf of keyframes) {
    markers.push({ relFrame: cursor, label: kf.label, kind: kf.kind });
    cursor += Math.max(1, kf.frames);
  }

  return {
    from,
    to,
    turnDir,
    deltaDeg,
    totalFrames: cursor,
    breakdownCount,
    intermediates,
    keyframes,
    markers,
  };
}

const HEAD_ANGLE_LABEL_SHORT: Record<HeadAngle, string> = {
  fr: 'Frontal',
  q3: '3/4',
  profile: 'Perfil',
  back34: 'Esp. 3/4',
  back0: 'Espalda',
};

/**
 * Evaluates a frame of a view transition in EITHER 'limitada' (1-3 discrete breakdown keys)
 * or 'fluida' (continuous organic anatomical spline across yaw +/-1, intermediate views,
 * chin pitch arc when unpitched, overshoot & hair lag).
 */
export function evaluateAutomaticViewTurnFrame(params: {
  style: 'limitada' | 'fluida';
  from: TurnViewState;
  to: TurnViewState;
  transition: ViewTurnTransitionType;
  elapsedSec: number;
  requestedFrames?: number;
  baseYaw: number;
  baseBodyTurn: number;
  basePitch: number;
  baseBodyPitch: number;
  rigDefinition?: RigDefinition;
  capabilities?: RigCapabilities;
  enableSquashStretch?: boolean;
}): AutomaticTurnFrameResult {
  const {
    style,
    from,
    to,
    transition,
    elapsedSec,
    requestedFrames,
    baseYaw,
    baseBodyTurn,
    basePitch,
    baseBodyPitch,
    rigDefinition,
    capabilities,
    enableSquashStretch = true,
  } = params;

  const plan = planAutomaticViewTurn({
    from,
    to,
    transition,
    requestedFrames,
    rigDefinition,
    capabilities,
    enableSquashStretch,
  });

  const hasExplicitScenePitch = Math.abs(basePitch) >= 0.08;
  const clampedElapsed = Math.max(0, elapsedSec);

  if (style === 'limitada') {
    const relF = Math.max(0, Math.floor(clampedElapsed * BASE_SCENE_FPS + 1e-6));
    let cursor = 0;
    let activeIdx = plan.keyframes.length - 1;
    for (let i = 0; i < plan.keyframes.length; i++) {
      const end = cursor + plan.keyframes[i].frames;
      if (relF < end) {
        activeIdx = i;
        break;
      }
      cursor = end;
    }
    const kf = plan.keyframes[activeIdx];
    const yawOut = clampSigned1(kf.isAbsolutePose ? kf.yaw : baseYaw + kf.yaw);
    const bodyTurnOut = clampSigned1(kf.isAbsolutePose ? kf.bodyTurn : baseBodyTurn + kf.bodyTurn);
    const pitchOut =
      typeof kf.pitch === 'number'
        ? kf.pitch
        : hasExplicitScenePitch
          ? basePitch
          : clampSigned1(basePitch + kf.organicPitchArc);
    const bodyPitchOut =
      typeof kf.bodyPitch === 'number' ? kf.bodyPitch : baseBodyPitch;

    return {
      ang: kf.ang,
      flipX: kf.flipX,
      yaw: yawOut,
      bodyTurn: bodyTurnOut,
      pitch: pitchOut,
      bodyPitch: bodyPitchOut,
      headDyOffset: Math.abs(kf.organicPitchArc) > 0.02 ? 2.5 : 0,
      bodyDyOffset: kf.bodyDyOffset,
      headSquashX: kf.headSquashX,
      headSquashY: kf.headSquashY,
      bodySquashX: kf.bodySquashX,
      bodySquashY: kf.bodySquashY,
      hairImpulseYaw: kf.hairImpulseYaw,
      hairImpulseDy: kf.hairImpulseDy,
      hairLagX: 0,
      transitionNote: kf.label,
      breakdownCount: plan.breakdownCount,
      activeKeyframeIndex: activeIdx,
      planMarkers: plan.markers,
      totalFrames: plan.totalFrames,
    };
  }

  // FLUIDA: Continuous organic spline across the planned anatomical arc
  const vDur = Math.max(0.06, plan.totalFrames / BASE_SCENE_FPS);
  const u = clamp01Turn(clampedElapsed / vDur);

  const pairKey = getBridgePosePairKey(from.ang, to.ang);
  const bridgeDisabled = rigDefinition?.bridgePoses?.[pairKey]?.mode === 'off';
  const directBridge = bridgeDisabled
    ? null
    : resolveBridgePoseForTransition(
        from.ang,
        from.flipX,
        to.ang,
        to.flipX,
        rigDefinition,
        capabilities
      );

  const viewSeq: TurnViewState[] = [from, ...plan.intermediates, to];
  const antEnd =
    transition === 'anticipate_squash' ? 0.22 : transition === 'soft_ease' ? 0 : 0.14;
  const settleStart =
    transition === 'anticipate_squash' ? 0.58 : transition === 'soft_ease' ? 0.55 : 0.72;

  let ang: HeadAngle = to.ang;
  let flipX = to.flipX;
  let yawTurn = 0;
  let bodyTurnOffset = 0;
  let pitchOut = basePitch;
  let bodyPitchOut = baseBodyPitch;
  let headSquashX = 1;
  let headSquashY = 1;
  let bodySquashX = 1;
  let bodySquashY = 1;
  let headDyOffset = 0;
  let bodyDyOffset = 0;
  let hairLagX = 0;
  let transitionNote = 'Arco fluido entre vistas';

  const exitFromYaw = getYawSignForScreenDirection(from.ang, from.flipX, plan.turnDir);
  const overshootToYaw = getYawSignForScreenDirection(to.ang, to.flipX, plan.turnDir);

  // Smooth ease-in when soft_ease between adjacent views: glides straight into destination view with subtle momentum follow-through
  if (transition === 'soft_ease' && plan.intermediates.length === 0) {
    ang = to.ang;
    flipX = to.flipX;
    const b = 1 - easeOutCubicTurn(u);
    yawTurn = overshootToYaw * 0.28 * b;
    bodyTurnOffset = overshootToYaw * 0.15 * b;
    hairLagX = -plan.turnDir * 0.3 * b;
    if (!hasExplicitScenePitch) {
      pitchOut = clampSigned1(basePitch + 0.08 * Math.sin(u * Math.PI));
    }
    transitionNote = `Barrido suave (${HEAD_ANGLE_LABEL_SHORT[to.ang]})`;
  } else if (u < antEnd) {
    ang = from.ang;
    flipX = from.flipX;
    const p = clamp01Turn(u / Math.max(1e-4, antEnd));
    const antWave = Math.sin(p * Math.PI * 0.5);
    const antAmp = transition === 'anticipate_squash' ? 0.24 : 0.22;
    yawTurn = -exitFromYaw * antAmp * antWave;
    bodyTurnOffset = yawTurn * 0.65;
    if (transition === 'anticipate_squash' && enableSquashStretch) {
      bodySquashX = 1 + 0.06 * antWave;
      bodySquashY = 1 - 0.05 * antWave;
      bodyDyOffset = 5 * antWave;
    }
    hairLagX = -plan.turnDir * 0.25 * antWave;
    transitionNote = `Anticipación fluida (${HEAD_ANGLE_LABEL_SHORT[from.ang]})`;
  } else if (u < settleStart) {
    const segU = clamp01Turn((u - antEnd) / Math.max(1e-4, settleStart - antEnd));
    const numViews = viewSeq.length;
    const segFloat = segU * numViews;
    const segIdx = Math.min(numViews - 1, Math.floor(segFloat));
    const localU = easeInOutSineTurn(segFloat - segIdx);
    const curView = viewSeq[segIdx];
    ang = curView.ang;
    flipX = curView.flipX;

    const exitYaw = getYawSignForScreenDirection(curView.ang, curView.flipX, plan.turnDir);
    const entryYaw = getYawSignForScreenDirection(curView.ang, curView.flipX, (-plan.turnDir) as -1 | 1);
    const antAmp = transition === 'anticipate_squash' ? 0.24 : 0.22;

    if (segIdx === 0) {
      // Outgoing view sweeps smoothly from slight counter-yaw toward its +/-1 exit extreme
      const targetOut =
        directBridge && directBridge.ang === curView.ang && directBridge.flipX === curView.flipX
          ? directBridge.yaw
          : exitYaw * 0.96;
      const targetBodyOut =
        directBridge && directBridge.ang === curView.ang && directBridge.flipX === curView.flipX
          ? directBridge.bodyTurn
          : targetOut * 0.78;
      yawTurn = lerpTurn(-exitFromYaw * antAmp, targetOut, localU);
      bodyTurnOffset = lerpTurn(-exitFromYaw * antAmp * 0.65, targetBodyOut, localU);
      if (
        directBridge &&
        directBridge.source === 'custom' &&
        directBridge.ang === curView.ang
      ) {
        const w = Math.sin(localU * Math.PI * 0.5);
        if (typeof directBridge.pitch === 'number') {
          pitchOut = lerpTurn(basePitch, directBridge.pitch, w);
        }
        if (typeof directBridge.bodyPitch === 'number') {
          bodyPitchOut = lerpTurn(baseBodyPitch, directBridge.bodyPitch, w);
        }
      }
      transitionNote = `Giro continuo (${HEAD_ANGLE_LABEL_SHORT[curView.ang]} ${targetOut >= 0 ? '+1' : '-1'})`;
    } else if (segIdx < numViews - 1) {
      // Intermediate drawn view (e.g. 3/4 during Fr->Profile or Frontal during 3/4 L->3/4 R)
      yawTurn = lerpTurn(entryYaw * 0.82, exitYaw * 0.82, localU);
      bodyTurnOffset = yawTurn * 0.72;
      transitionNote = `Paso orgánico (${HEAD_ANGLE_LABEL_SHORT[curView.ang]})`;
    } else {
      // Incoming destination view: arrives from opposite entry side and sweeps through 0 toward slight overshoot
      const startIn =
        directBridge && directBridge.ang === curView.ang && directBridge.flipX === curView.flipX
          ? directBridge.yaw * 0.92
          : entryYaw * 0.78;
      const overAmp = 0.2;
      yawTurn = lerpTurn(startIn, overshootToYaw * overAmp, localU);
      bodyTurnOffset = lerpTurn(startIn * 0.74, overshootToYaw * overAmp * 0.65, localU);
      if (
        directBridge &&
        directBridge.source === 'custom' &&
        directBridge.ang === curView.ang
      ) {
        const w = Math.sin((1 - localU) * Math.PI * 0.5);
        if (typeof directBridge.pitch === 'number') {
          pitchOut = lerpTurn(basePitch, directBridge.pitch, w);
        }
        if (typeof directBridge.bodyPitch === 'number') {
          bodyPitchOut = lerpTurn(baseBodyPitch, directBridge.bodyPitch, w);
        }
      }
      transitionNote = `Entrada orgánica (${HEAD_ANGLE_LABEL_SHORT[curView.ang]})`;
    }

    const crossBell = Math.sin(segU * Math.PI);
    if (!hasExplicitScenePitch && !(directBridge?.source === 'custom' && typeof directBridge.pitch === 'number')) {
      pitchOut = clampSigned1(basePitch + 0.13 * crossBell);
    }
    headDyOffset = 3.5 * crossBell;
    bodyDyOffset = 2 * crossBell;
    if (enableSquashStretch) {
      if (transition === 'smear_turn') {
        const sqAmp = 0.13;
        headSquashX = 1 + sqAmp * crossBell;
        headSquashY = 1 - sqAmp * 0.55 * crossBell;
      } else if (transition === 'anticipate_squash' && segIdx === numViews - 1) {
        const rebound = 1 - localU * 0.4;
        headSquashX = 1 - 0.05 * rebound;
        headSquashY = 1 + 0.06 * rebound;
      }
    }
    hairLagX = -plan.turnDir * 0.48 * crossBell;
  } else {
    // Settle phase (0.55/0.58/0.72 -> 1.0): smoothly ease from overshoot back to 0 onto active gesture
    ang = to.ang;
    flipX = to.flipX;
    const sp = easeOutCubicTurn((u - settleStart) / Math.max(1e-4, 1 - settleStart));
    const overAmp = transition === 'soft_ease' ? 0.1 : 0.2;
    yawTurn = lerpTurn(overshootToYaw * overAmp, 0, sp);
    bodyTurnOffset = yawTurn * 0.65;
    if (transition === 'anticipate_squash' && enableSquashStretch) {
      const rebound = 1 - sp;
      headSquashX = 1 - 0.05 * rebound;
      headSquashY = 1 + 0.06 * rebound;
    }
    hairLagX = overshootToYaw * 0.22 * (1 - sp);
    transitionNote = `Asentamiento fluido (${HEAD_ANGLE_LABEL_SHORT[to.ang]})`;
  }

  // Blend smoothly with baseYaw / baseBodyTurn so transitions from pitched/turned gestures connect seamlessly
  const baseBlend = easeInOutSineTurn(u);
  const yawOut = clampSigned1(baseYaw * (0.25 + 0.75 * baseBlend) + yawTurn);
  const bodyTurnOut = clampSigned1(baseBodyTurn * (0.25 + 0.75 * baseBlend) + bodyTurnOffset);

  // Map continuous u to nearest marker for scrubber highlight in Fluida preview
  let activeIdx = 0;
  for (let i = 0; i < plan.keyframes.length; i++) {
    if (u >= plan.keyframes[i].uAt - 0.05) activeIdx = i;
  }

  return {
    ang,
    flipX,
    yaw: yawOut,
    bodyTurn: bodyTurnOut,
    pitch: pitchOut,
    bodyPitch: bodyPitchOut,
    headDyOffset,
    bodyDyOffset,
    headSquashX,
    headSquashY,
    bodySquashX,
    bodySquashY,
    hairImpulseYaw: 0,
    hairImpulseDy: 0,
    hairLagX,
    transitionNote,
    breakdownCount: plan.breakdownCount,
    activeKeyframeIndex: activeIdx,
    planMarkers: plan.markers,
    totalFrames: plan.totalFrames,
  };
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

function clampUnit(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstepRange(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clampUnit((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export interface AutomaticEyeSaccadeInput {
  style: AnimationStyle;
  timeSec: number;
  eyeClockSec: number;
  beatStartSec: number;
  beatDurationSec: number;
  hasExplicitGazeOverride: boolean;
  pipMode?: string;
  inSilentPause: boolean;
  ang: HeadAngle;
}

export interface AutomaticEyeSaccadeResult {
  active: boolean;
  dx: number;
  dy: number;
}

/**
 * Generates natural periodic ocular micro-saccades for sustained monologues or PiP reaction shots:
 * - PiP active: periodically glances from camera toward center stage content.
 * - Long monologue beat (>= 2.2s): camera anchor <-> lateral explaining <-> thinking upward glance.
 * Keeps short/explicitly locked gaze beats untouched so authored cues never drift unexpectedly.
 */
export function evaluateAutomaticEyeSaccade(
  input: AutomaticEyeSaccadeInput
): AutomaticEyeSaccadeResult {
  const {
    style,
    timeSec,
    eyeClockSec,
    beatStartSec,
    beatDurationSec,
    hasExplicitGazeOverride,
    pipMode,
    inSilentPause,
    ang,
  } = input;

  if (ang === 'back0' || ang === 'back34') {
    return { active: false, dx: 0, dy: 0 };
  }
  if (beatDurationSec < 2.2) {
    return { active: false, dx: 0, dy: 0 };
  }
  if (hasExplicitGazeOverride && beatDurationSec < 3.5) {
    return { active: false, dx: 0, dy: 0 };
  }

  const effT = style === 'fluida' ? timeSec : eyeClockSec;
  const rel = Math.max(0, effT - beatStartSec);
  if (hasExplicitGazeOverride && rel < 1.5) {
    return { active: false, dx: 0, dy: 0 };
  }

  const scale = hasExplicitGazeOverride ? 0.55 : 1;

  if (pipMode && pipMode !== 'none') {
    const period = 2.6;
    const u = ((rel % period) + period) % period / period;
    const pipDirX = pipMode === 'corner_bl' || pipMode === 'corner_tl' ? 5.5 : -5.5;
    const pipDirY = pipMode === 'corner_bl' || pipMode === 'corner_br' ? -2.0 : 2.0;
    let w = 0;
    if (u >= 0.52 && u < 0.9) {
      if (style === 'fluida') {
        const rampIn = smoothstepRange(0.52, 0.56, u);
        const rampOut = 1 - smoothstepRange(0.86, 0.9, u);
        w = rampIn * rampOut;
      } else {
        w = 1;
      }
    }
    return {
      active: w > 0.01,
      dx: pipDirX * w * scale,
      dy: pipDirY * w * scale,
    };
  }

  const period = 2.8;
  const cycleIdx = Math.floor(rel / period);
  const u = (rel % period) / period;
  const side = cycleIdx % 2 === 0 ? 1 : -1;

  const lateralX = inSilentPause ? side * 2.5 : side * 4.2;
  const lateralY = inSilentPause ? -3.0 : 0.4;
  const thinkX = -side * 2.2;
  const thinkY = -2.8;

  let dx = 0;
  let dy = 0;

  if (style === 'fluida') {
    // Ballistic fast eye darts (crisp 0.09s transitions, held between darts)
    const latIn = smoothstepRange(0.46, 0.495, u);
    const latOut = 1 - smoothstepRange(0.65, 0.685, u);
    const latW = latIn * latOut;

    const thinkIn = smoothstepRange(0.8, 0.835, u);
    const thinkOut = 1 - smoothstepRange(0.91, 0.945, u);
    const thinkW = thinkIn * thinkOut;

    dx = (lateralX * latW + thinkX * thinkW) * scale;
    dy = (lateralY * latW + thinkY * thinkW) * scale;
  } else {
    if (u >= 0.46 && u < 0.68) {
      dx = lateralX * scale;
      dy = lateralY * scale;
    } else if (u >= 0.8 && u < 0.93) {
      dx = thinkX * scale;
      dy = thinkY * scale;
    }
  }

  return {
    active: Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01,
    dx,
    dy,
  };
}

export interface IdlePostureSilenceInfo {
  inSilentPause: boolean;
  gapEndSec: number;
  gapDurationSec: number;
  silenceElapsedSec: number;
  spanIndex: number;
  hasTranscript: boolean;
}

export interface IdlePostureFidgetInput {
  style: AnimationStyle;
  rawTimeSec: number;
  frameCuerpo: number;
  frameCabeza: number;
  beatElapsedSec: number;
  inActiveViewTurn: boolean;
  isWalking: boolean;
  hasActiveAnimatedGesture: boolean;
  silenceInfo: IdlePostureSilenceInfo;
}

export interface IdlePostureFidgetResult {
  active: boolean;
  headRollDelta: number;
  yawDelta: number;
  bodyTurnDelta: number;
  bodyPitchDelta: number;
  bodyDyDelta: number;
}

const LIMITED_IDLE_HEAD_ROLL = [0, 0.08, 0.08, 0, -0.08, -0.08, 0, 0.05];
const LIMITED_IDLE_YAW = [0, 0.05, 0.05, 0, -0.05, -0.05, 0, 0];
const LIMITED_IDLE_BODY_TURN = [0, 0.04, 0.04, 0, -0.04, -0.04, 0, 0];
const LIMITED_IDLE_BODY_PITCH = [0, 0.04, 0.04, 0.02, 0, -0.03, 0, 0];
const LIMITED_IDLE_BODY_DY = [0, 0.8, 0.8, 0, -0.8, -0.8, 0, 0.5];

/**
 * Adds gentle living posture, breathing, and head-tilt variations during sustained
 * vocal pauses without disturbing speech delivery or short onset animations.
 */
export function evaluateIdlePostureFidget(
  input: IdlePostureFidgetInput
): IdlePostureFidgetResult {
  const zero: IdlePostureFidgetResult = {
    active: false,
    headRollDelta: 0,
    yawDelta: 0,
    bodyTurnDelta: 0,
    bodyPitchDelta: 0,
    bodyDyDelta: 0,
  };

  const {
    style,
    rawTimeSec,
    frameCuerpo,
    frameCabeza,
    beatElapsedSec,
    inActiveViewTurn,
    isWalking,
    hasActiveAnimatedGesture,
    silenceInfo,
  } = input;

  if (inActiveViewTurn || isWalking || hasActiveAnimatedGesture) return zero;
  if (!silenceInfo.inSilentPause) return zero;
  if (silenceInfo.gapDurationSec < 0.7 || silenceInfo.silenceElapsedSec < 0.45) return zero;
  if (rawTimeSec < 0.85 || beatElapsedSec < 0.5) return zero;

  const fadeIn = smoothstepRange(0.45, 0.85, silenceInfo.silenceElapsedSec);
  const fadeOut = silenceInfo.hasTranscript
    ? smoothstepRange(0, 0.32, Math.max(0, silenceInfo.gapEndSec - rawTimeSec))
    : 1;
  const env = fadeIn * fadeOut;
  if (env <= 0.02) return zero;

  if (style === 'fluida') {
    const phase = silenceInfo.silenceElapsedSec * 1.45 + silenceInfo.spanIndex * 1.7;
    return {
      active: true,
      headRollDelta: Math.sin(phase) * 0.1 * env,
      yawDelta: Math.sin(phase * 0.72 + 0.8) * 0.06 * env,
      bodyTurnDelta: Math.sin(phase * 0.55 + 1.4) * 0.05 * env,
      bodyPitchDelta: Math.cos(phase * 0.65) * 0.05 * env,
      bodyDyDelta: Math.sin(phase * 1.1) * 1.2 * env,
    };
  }

  // Limited animation: stepped posture holds synchronized with cuerpo/cabeza clocks (hair remains quiet!)
  if (fadeOut < 0.5 || fadeIn < 0.5) return zero;
  const bodyIdx = Math.floor(Math.max(0, frameCuerpo) / 10) % LIMITED_IDLE_BODY_TURN.length;
  const headIdx = Math.floor(Math.max(0, frameCabeza) / 8) % LIMITED_IDLE_HEAD_ROLL.length;
  const headRollDelta = LIMITED_IDLE_HEAD_ROLL[headIdx];
  const yawDelta = LIMITED_IDLE_YAW[headIdx];
  const bodyTurnDelta = LIMITED_IDLE_BODY_TURN[bodyIdx];
  const bodyPitchDelta = LIMITED_IDLE_BODY_PITCH[bodyIdx];
  const bodyDyDelta = LIMITED_IDLE_BODY_DY[bodyIdx];

  return {
    active:
      Math.abs(headRollDelta) > 0 ||
      Math.abs(yawDelta) > 0 ||
      Math.abs(bodyTurnDelta) > 0 ||
      Math.abs(bodyPitchDelta) > 0 ||
      Math.abs(bodyDyDelta) > 0,
    headRollDelta,
    yawDelta,
    bodyTurnDelta,
    bodyPitchDelta,
    bodyDyDelta,
  };
}

