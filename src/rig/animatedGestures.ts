import type {
  AnimatedGestureCategory,
  AnimatedGestureChannel,
  AnimatedGestureExitMode,
  AnimatedGestureKeyframe,
  AnimatedGestureMouthMode,
  AnimatedGesturePreset,
  AnimatedGestureTransition,
  AnimationStyle,
  ArmMotionOverride,
  BrowState,
  ExpressionState,
  EyeState,
  HeadAngle,
  MouthChartId,
  ReactionFlag,
  RigAssetBundle,
  RigCapabilities,
  RigDefinition,
  RigLayerAsset,
  StandardArmIntent,
  TearLevel,
} from '../types/rig';
import {
  detectArmPoseIntent,
  getArmPoseRuleKey,
  inferArmIntentFromCode,
  resolveArmPoseForIntent,
  resolveBrowForBundle,
  resolveEyeForBundle,
  resolveRestMouthForBundle,
} from './armResolver';
import { findMatchingEyeVariant, findMatchingVariantToken } from './morphologySemantics';
import {
  BASE_SCENE_FPS,
  buildArmAngleLadderSummary,
  computeArmSmearOverride,
  findIntermediateArmPose,
  quantizeFrame,
} from './limitedAnimation';

export const ANIMATED_GESTURES_STORAGE_KEY = 'aren_animated_gestures_v1';
export const MAX_ANIMATED_GESTURE_KEYFRAMES = 8;

export const ANIMATED_GESTURE_CHANNEL_LABELS: Record<AnimatedGestureChannel, string> = {
  headBody: 'Cabeza / Cuerpo',
  eyes: 'Ojos / Mirada',
  brows: 'Cejas',
  mouth: 'Boca',
  arms: 'Brazos',
  effects: 'Efectos (squash/impacto)',
};

export const ANIMATED_GESTURE_MOUTH_MODE_LABELS: Record<AnimatedGestureMouthMode, string> = {
  none: 'No controlar (lip-sync manda)',
  silence_only: 'Solo en silencio / pausas',
  override: 'Prioridad total (pisa lip-sync)',
};

export const ANIMATED_GESTURE_TRANSITION_LABELS: Record<AnimatedGestureTransition, string> = {
  hold: 'Hold (mantener)',
  cut: 'Corte directo',
  smear: 'Smear / rápida',
  bounce: 'Con rebote',
};

export const ANIMATED_GESTURE_EXIT_LABELS: Record<AnimatedGestureExitMode, string> = {
  return_to_base: 'Volver a la pose base',
  hold: 'Mantener pose final',
};

export const ANIMATED_GESTURE_CATEGORIES: AnimatedGestureCategory[] = [
  'Reacción',
  'Cuerpo',
  'Muletilla',
  'Ciclo',
  'Expresión',
  'Personalizado',
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  const u = clamp01(t);
  return 1 - Math.pow(1 - u, 3);
}

function easeOutBackSubtle(t: number): number {
  const u = clamp01(t);
  const c1 = 1.25;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
}

// ---------------------------------------------------------------------------
// Strict Rig Capability Filtering (Hard rule: if a rig lacks it, hide it)
// ---------------------------------------------------------------------------

export function hasSeparatePupils(
  capabilities: RigCapabilities | undefined,
  nodes?: Record<string, RigLayerAsset>
): boolean {
  if (typeof capabilities?.hasSeparatePupils === 'boolean') {
    return capabilities.hasSeparatePupils;
  }
  if (!nodes) return false;
  return Object.keys(nodes).some((nodeKey) =>
    /\/Face\/Eyes\/[^/]+\/(?:Right|Left)\/(?:Pupils?|Narrow-Pupils|Wide-Pupils)$/.test(nodeKey)
  );
}

export function getRigArmLadderAvailability(capabilities: RigCapabilities | undefined): boolean {
  const ladder = buildArmAngleLadderSummary(capabilities);
  return (
    ladder.Right.some((s) => s.hasMid45Smear) || ladder.Left.some((s) => s.hasMid45Smear)
  );
}

function matchesToken(candidate: string, list: string[]): boolean {
  const norm = candidate.toLowerCase().replace(/[-_\s]+/g, '');
  return list.some((item) => item.toLowerCase().replace(/[-_\s]+/g, '') === norm);
}

export function getAnimatedGestureUnsupportedReason(
  preset: AnimatedGesturePreset,
  capabilities: RigCapabilities | undefined,
  nodes?: Record<string, RigLayerAsset>
): string | null {
  if (!capabilities) return 'Rig no disponible.';
  const req = preset.requires;

  if (req?.requireSeparatePupils && !hasSeparatePupils(capabilities, nodes)) {
    return 'Este personaje no tiene la pupila separada de la esclerótica.';
  }
  if (req?.requireEyes && capabilities.eyeStates.length === 0) {
    return 'Este personaje no tiene capas de ojos.';
  }
  if (req?.requireBrows && (!capabilities.hasBrows || capabilities.browStates.length === 0)) {
    return 'Este personaje no tiene cejas configuradas.';
  }
  if (
    req?.requireMouth &&
    capabilities.restingMouths.length === 0 &&
    capabilities.mouthCharts.length === 0
  ) {
    return 'Este personaje no tiene capas de boca.';
  }
  if (
    req?.requireArms &&
    capabilities.armPosesRight.length === 0 &&
    capabilities.armPosesLeft.length === 0
  ) {
    return 'Este personaje no tiene brazos articulables.';
  }
  if (req?.requireArmSmear45 && !getRigArmLadderAvailability(capabilities)) {
    return 'Este personaje no cuenta con la escalera 0° → 45° → 75° en un mismo pase.';
  }
  if (req?.requiredEyeStates?.length) {
    for (const st of req.requiredEyeStates) {
      if (!matchesToken(st, capabilities.eyeStates)) {
        return `Falta el estado de ojo "${st}".`;
      }
    }
  }
  if (req?.requiredMouthCharts?.length) {
    for (const ch of req.requiredMouthCharts) {
      if (!matchesToken(ch, capabilities.mouthCharts)) {
        return `Falta el juego de bocas "${ch}".`;
      }
    }
  }
  if (req?.requiredRestMouths?.length) {
    for (const rm of req.requiredRestMouths) {
      if (!matchesToken(rm, capabilities.restingMouths)) {
        return `Falta la boca en reposo "${rm}".`;
      }
    }
  }

  // Also enforce implicit channel requirements for custom presets
  const hasAnyPupilDelta = preset.keyframes.some(
    (kf) => Math.abs(kf.gxDelta ?? 0) > 0.5 || Math.abs(kf.gyDelta ?? 0) > 0.5
  );
  if (
    hasAnyPupilDelta &&
    preset.channels.includes('eyes') &&
    !hasSeparatePupils(capabilities, nodes)
  ) {
    return 'Este gesto mueve la pupila, pero el personaje no tiene pupila separada de la esclerótica.';
  }
  if (preset.channels.includes('eyes') && capabilities.eyeStates.length === 0) {
    return 'Este personaje no tiene capas de ojos.';
  }
  if (preset.channels.includes('brows') && (!capabilities.hasBrows || capabilities.browStates.length === 0)) {
    return 'Este personaje no tiene cejas.';
  }
  if (
    preset.channels.includes('arms') &&
    capabilities.armPosesRight.length === 0 &&
    capabilities.armPosesLeft.length === 0
  ) {
    return 'Este personaje no tiene brazos configurados.';
  }
  return null;
}

export function isAnimatedGestureSupportedByRig(
  preset: AnimatedGesturePreset,
  capabilities: RigCapabilities | undefined,
  nodes?: Record<string, RigLayerAsset>
): boolean {
  return getAnimatedGestureUnsupportedReason(preset, capabilities, nodes) === null;
}

export function filterSupportedAnimatedGestures(
  presets: AnimatedGesturePreset[],
  capabilities: RigCapabilities | undefined,
  nodes?: Record<string, RigLayerAsset>
): AnimatedGesturePreset[] {
  return presets.filter((p) => isAnimatedGestureSupportedByRig(p, capabilities, nodes));
}

// ---------------------------------------------------------------------------
// Built-in Animated Gesture Presets (data-driven, migrated from simulations)
// ---------------------------------------------------------------------------

export const DEFAULT_ANIMATED_GESTURES: AnimatedGesturePreset[] = [
  {
    id: 'risa',
    name: 'Risa (ciclo)',
    category: 'Ciclo',
    description:
      'Carcajada con bote de cabeza y hombros, ojos apretados y alternancia de sonrisa. Ideal para repetir 2–3 veces.',
    isBuiltIn: true,
    channels: ['headBody', 'eyes', 'mouth', 'effects'],
    mouthMode: 'override',
    exitMode: 'return_to_base',
    loopable: true,
    defaultRepeats: 2,
    defaultFraming: 'bust',
    requires: { requireEyes: true, requireMouth: true },
    keyframes: [
      {
        id: 'risa_antic',
        label: 'Anticipación',
        durationFrames: 2,
        transition: 'cut',
        headPitchDelta: -0.18,
        headDy: -4,
        bodyPitchDelta: -0.22,
        bodyDy: -2,
        eyeR: 'Lower-Lifted',
        eyeL: 'Lower-Lifted',
        mouthChart: 'Smirk',
        restMouth: 'Smile',
        headSquashX: 0.96,
        headSquashY: 1.05,
        bodySquashX: 0.98,
        bodySquashY: 1.03,
      },
      {
        id: 'risa_ha1',
        label: '¡Ja! (arriba)',
        durationFrames: 3,
        transition: 'bounce',
        headPitchDelta: 0.34,
        headDy: 8,
        bodyPitchDelta: 0.36,
        bodyDy: 6,
        eyeR: 'Tight-Closed',
        eyeL: 'Tight-Closed',
        mouthChart: 'Wide-Open',
        restMouth: 'Wide-Smile',
        headSquashX: 1.06,
        headSquashY: 0.94,
        bodySquashX: 1.04,
        bodySquashY: 0.96,
      },
      {
        id: 'risa_in',
        label: 'Respiro',
        durationFrames: 2,
        transition: 'hold',
        headPitchDelta: -0.12,
        headDy: -5,
        bodyPitchDelta: -0.18,
        bodyDy: -3,
        eyeR: 'Tight-Closed',
        eyeL: 'Tight-Closed',
        mouthChart: 'Smirk',
        restMouth: 'Smile-Teeth',
        headSquashX: 0.97,
        headSquashY: 1.04,
        bodySquashX: 0.98,
        bodySquashY: 1.02,
      },
      {
        id: 'risa_ha2',
        label: '¡Ja! (fuerte)',
        durationFrames: 3,
        transition: 'bounce',
        headPitchDelta: 0.42,
        headDy: 10,
        bodyPitchDelta: 0.44,
        bodyDy: 7,
        eyeR: 'Tight-Closed',
        eyeL: 'Tight-Closed',
        mouthChart: 'Wide-Open',
        restMouth: 'Wide-Smile',
        headSquashX: 1.07,
        headSquashY: 0.93,
        bodySquashX: 1.05,
        bodySquashY: 0.95,
      },
    ],
  },
  {
    id: 'giro_ojos',
    name: 'Giro de ojos',
    category: 'Reacción',
    description:
      'Recorre la pupila arriba, al lado y abajo con párpado pesado y leve inclinación. Se oculta si el personaje no tiene pupila separada.',
    isBuiltIn: true,
    channels: ['eyes', 'headBody'],
    mouthMode: 'none',
    exitMode: 'return_to_base',
    loopable: false,
    defaultRepeats: 1,
    defaultFraming: 'bust',
    requires: { requireEyes: true, requireSeparatePupils: true },
    keyframes: [
      {
        id: 'go_up',
        label: 'Mirada arriba',
        durationFrames: 4,
        transition: 'smear',
        eyeR: 'Upper-Closed',
        eyeL: 'Upper-Closed',
        gxDelta: 0,
        gyDelta: -8,
        headPitchDelta: -0.14,
        headDy: -2,
      },
      {
        id: 'go_side',
        label: 'Barrido lateral',
        durationFrames: 4,
        transition: 'hold',
        eyeR: 'Upper-Closed',
        eyeL: 'Upper-Closed',
        gxDelta: 9,
        gyDelta: -5,
        headYawDelta: 0.14,
        headPitchDelta: -0.1,
      },
      {
        id: 'go_hold',
        label: 'Remate molesto',
        durationFrames: 6,
        transition: 'hold',
        eyeR: 'Upper-Closed',
        eyeL: 'Upper-Closed',
        gxDelta: 8,
        gyDelta: 2,
        headYawDelta: 0.1,
        headPitchDelta: 0.08,
      },
      {
        id: 'go_back',
        label: 'Regreso',
        durationFrames: 3,
        transition: 'cut',
        gxDelta: 0,
        gyDelta: 0,
        headYawDelta: 0,
        headPitchDelta: 0,
      },
    ],
  },
  {
    id: 'asentir',
    name: 'Asentir ("Sí")',
    category: 'Muletilla',
    description:
      'Anticipación arriba, caída firme a Pitch +, rebote sutil y asentamiento. Migrado del simulador clásico.',
    isBuiltIn: true,
    channels: ['headBody'],
    mouthMode: 'none',
    exitMode: 'return_to_base',
    loopable: false,
    defaultRepeats: 1,
    defaultFraming: 'bust',
    keyframes: [
      {
        id: 'nod_up',
        label: 'Anticipación',
        durationFrames: 4,
        transition: 'bounce',
        headPitchDelta: -0.2,
        headRollDelta: -0.08,
        headDy: -5,
        bodyDy: -1.5,
      },
      {
        id: 'nod_down',
        label: 'Caída firme',
        durationFrames: 5,
        transition: 'smear',
        headPitchDelta: 0.62,
        headRollDelta: 0.14,
        headDy: 10,
        bodyDy: 3,
      },
      {
        id: 'nod_rebound',
        label: 'Rebote',
        durationFrames: 4,
        transition: 'bounce',
        headPitchDelta: -0.1,
        headRollDelta: -0.06,
        headDy: -2,
        bodyDy: 0,
      },
      {
        id: 'nod_settle',
        label: 'Asentado',
        durationFrames: 4,
        transition: 'hold',
        headPitchDelta: 0,
        headRollDelta: 0,
        headDy: 0,
        bodyDy: 0,
      },
    ],
  },
  {
    id: 'negar',
    name: 'Negar ("No")',
    category: 'Muletilla',
    description:
      'Oscilación amortiguada en Yaw con ligera caída al cruzar el centro.',
    isBuiltIn: true,
    channels: ['headBody'],
    mouthMode: 'none',
    exitMode: 'return_to_base',
    loopable: false,
    defaultRepeats: 1,
    defaultFraming: 'bust',
    keyframes: [
      {
        id: 'sh_1',
        label: 'Derecha',
        durationFrames: 4,
        transition: 'smear',
        headYawDelta: 0.72,
        headDy: 1.5,
        bodyTurnDelta: 0.14,
      },
      {
        id: 'sh_2',
        label: 'Izquierda',
        durationFrames: 4,
        transition: 'smear',
        headYawDelta: -0.68,
        headDy: 2,
        bodyTurnDelta: -0.14,
      },
      {
        id: 'sh_3',
        label: 'Rebote Der',
        durationFrames: 3,
        transition: 'bounce',
        headYawDelta: 0.34,
        headDy: 0.5,
        bodyTurnDelta: 0.06,
      },
      {
        id: 'sh_4',
        label: 'Centro',
        durationFrames: 4,
        transition: 'hold',
        headYawDelta: 0,
        headDy: 0,
        bodyTurnDelta: 0,
      },
    ],
  },
  {
    id: 'alzar_brazo_smear',
    name: 'Alzar brazo con smear',
    category: 'Cuerpo',
    description:
      'Usa la escalera 0° → 45° → 75° con estiramiento limpio en 45° (sin estela fantasma) preservando el pase Over/Under.',
    isBuiltIn: true,
    channels: ['arms', 'headBody'],
    mouthMode: 'none',
    exitMode: 'hold',
    loopable: false,
    defaultRepeats: 1,
    defaultFraming: 'full',
    requires: { requireArms: true, requireArmSmear45: true },
    keyframes: [
      {
        id: 'arm_rest',
        label: '0° Reposo',
        durationFrames: 4,
        transition: 'hold',
        armIntentR: 'rest',
        bodyDy: 2,
        bodyTurnDelta: -0.06,
      },
      {
        id: 'arm_mid',
        label: '45° Smear limpio',
        durationFrames: 2,
        transition: 'smear',
        armIntentR: 'palm',
        bodyDy: -2,
        bodyTurnDelta: 0.08,
      },
      {
        id: 'arm_hi',
        label: '75° Señalar / Arriba',
        durationFrames: 8,
        transition: 'bounce',
        armIntentR: 'point',
        bodyDy: 0,
        bodyTurnDelta: 0.12,
      },
    ],
  },
  {
    id: 'impacto_pop',
    name: 'Acento explosivo (Impacto)',
    category: 'Reacción',
    description:
      'Compresión previa, golpe de alto contraste en B/N con sacudida y rebote elástico.',
    isBuiltIn: true,
    channels: ['headBody', 'effects'],
    mouthMode: 'none',
    exitMode: 'return_to_base',
    loopable: false,
    defaultRepeats: 1,
    defaultFraming: 'bust',
    keyframes: [
      {
        id: 'imp_antic',
        label: 'Squash previo',
        durationFrames: 3,
        transition: 'hold',
        headDy: 8,
        bodyDy: 5,
        headSquashX: 1.09,
        headSquashY: 0.91,
        bodySquashX: 1.06,
        bodySquashY: 0.94,
      },
      {
        id: 'imp_flash',
        label: 'Impacto B/N',
        durationFrames: 2,
        transition: 'cut',
        headDy: -10,
        bodyDy: -6,
        headSquashX: 0.93,
        headSquashY: 1.1,
        bodySquashX: 0.95,
        bodySquashY: 1.06,
        impactInvert: true,
        camShake: 6,
      },
      {
        id: 'imp_rebound',
        label: 'Rebote',
        durationFrames: 4,
        transition: 'bounce',
        headDy: 2,
        bodyDy: 1,
        headSquashX: 1.04,
        headSquashY: 0.96,
        bodySquashX: 1.02,
        bodySquashY: 0.98,
        camShake: 2,
      },
      {
        id: 'imp_settle',
        label: 'Asentado',
        durationFrames: 4,
        transition: 'hold',
        headDy: 0,
        bodyDy: 0,
        headSquashX: 1,
        headSquashY: 1,
        bodySquashX: 1,
        bodySquashY: 1,
      },
    ],
  },
  {
    id: 'respiracion_viva',
    name: 'Respiración viva (ciclo)',
    category: 'Ciclo',
    description:
      'Respiración discreta escalonada para sostener pausas largas sin efecto muñeco congelado.',
    isBuiltIn: true,
    channels: ['headBody'],
    mouthMode: 'none',
    exitMode: 'return_to_base',
    loopable: true,
    defaultRepeats: 1,
    defaultFraming: 'bust',
    keyframes: [
      {
        id: 'br_in',
        label: 'Inhalar',
        durationFrames: 12,
        transition: 'hold',
        bodyPitchDelta: -0.12,
        bodyDy: -3,
        headDy: -2,
        bodySquashX: 0.99,
        bodySquashY: 1.015,
      },
      {
        id: 'br_hold',
        label: 'Pausa',
        durationFrames: 6,
        transition: 'hold',
        bodyPitchDelta: -0.12,
        bodyDy: -3,
        headDy: -1.5,
        bodySquashX: 0.99,
        bodySquashY: 1.015,
      },
      {
        id: 'br_out',
        label: 'Exhalar',
        durationFrames: 14,
        transition: 'hold',
        bodyPitchDelta: 0.08,
        bodyDy: 2,
        headDy: 1.5,
        bodySquashX: 1.008,
        bodySquashY: 0.992,
      },
    ],
  },
  {
    id: 'muletilla_pensar',
    name: 'Muletilla: Pensando',
    category: 'Muletilla',
    description:
      'Inclinación ligera de cabeza con ceja alzada y mirada concentrada. Ideal en pausas del guion.',
    isBuiltIn: true,
    channels: ['headBody', 'brows', 'eyes'],
    mouthMode: 'silence_only',
    exitMode: 'return_to_base',
    loopable: false,
    defaultRepeats: 1,
    defaultFraming: 'bust',
    requires: { requireBrows: true, requireEyes: true },
    keyframes: [
      {
        id: 'pen_in',
        label: 'Ladea cabeza',
        durationFrames: 6,
        transition: 'bounce',
        headYawDelta: -0.22,
        headPitchDelta: -0.18,
        browR: 'Raised',
        browRyDelta: -5,
        eyeR: 'Narrowed',
        eyeL: 'Narrowed',
      },
      {
        id: 'pen_hold',
        label: 'Pausa pensando',
        durationFrames: 14,
        transition: 'hold',
        headYawDelta: -0.25,
        headPitchDelta: -0.2,
        bodyPitchDelta: -0.14,
        browR: 'Raised',
        browRyDelta: -6,
        eyeR: 'Narrowed',
        eyeL: 'Narrowed',
      },
    ],
  },
  {
    id: 'inclinacion_saludo',
    name: 'Reverencia / Saludo',
    category: 'Cuerpo',
    description:
      'Inclinación respetuosa del torso hacia adelante con cintura fija, arco cervical y recuperación suave.',
    isBuiltIn: true,
    channels: ['headBody', 'eyes'],
    mouthMode: 'none',
    exitMode: 'return_to_base',
    loopable: false,
    defaultRepeats: 1,
    defaultFraming: 'full',
    requires: { requireEyes: true },
    keyframes: [
      {
        id: 'bow_antic',
        label: 'Preparar',
        durationFrames: 4,
        transition: 'bounce',
        bodyPitchDelta: -0.18,
        headPitchDelta: -0.12,
        eyeR: 'Open',
        eyeL: 'Open',
      },
      {
        id: 'bow_down',
        label: 'Inclinación',
        durationFrames: 10,
        transition: 'smear',
        bodyPitchDelta: 0.85,
        headPitchDelta: 0.42,
        bodyDy: 2,
        headDy: 3,
        eyeR: 'Softly-Closed',
        eyeL: 'Softly-Closed',
      },
      {
        id: 'bow_hold',
        label: 'Sostener',
        durationFrames: 8,
        transition: 'hold',
        bodyPitchDelta: 0.82,
        headPitchDelta: 0.38,
        bodyDy: 2,
        headDy: 3,
        eyeR: 'Softly-Closed',
        eyeL: 'Softly-Closed',
      },
      {
        id: 'bow_rise',
        label: 'Incorporarse',
        durationFrames: 8,
        transition: 'bounce',
        bodyPitchDelta: -0.08,
        headPitchDelta: -0.05,
        eyeR: 'Open',
        eyeL: 'Open',
      },
    ],
  },
  {
    id: 'suspiro_desanimo',
    name: 'Suspiro / Desánimo',
    category: 'Reacción',
    description:
      'Toma aire alzando el pecho y luego deja caer torso, hombros y cabeza con expresión resignada.',
    isBuiltIn: true,
    channels: ['headBody', 'eyes', 'brows'],
    mouthMode: 'none',
    exitMode: 'return_to_base',
    loopable: false,
    defaultRepeats: 1,
    defaultFraming: 'bust',
    requires: { requireEyes: true, requireBrows: true },
    keyframes: [
      {
        id: 'sig_in',
        label: 'Inhalar',
        durationFrames: 8,
        transition: 'smear',
        bodyPitchDelta: -0.34,
        headPitchDelta: -0.26,
        bodyDy: -3,
        headDy: -3,
        eyeR: 'Softly-Closed',
        eyeL: 'Softly-Closed',
        browR: 'Neutral',
        browL: 'Neutral',
      },
      {
        id: 'sig_hold',
        label: 'Pausa',
        durationFrames: 4,
        transition: 'hold',
        bodyPitchDelta: -0.32,
        headPitchDelta: -0.24,
        bodyDy: -3,
        headDy: -2,
        eyeR: 'Softly-Closed',
        eyeL: 'Softly-Closed',
        browR: 'Sad',
        browL: 'Sad',
      },
      {
        id: 'sig_drop',
        label: 'Dejar caer',
        durationFrames: 12,
        transition: 'bounce',
        bodyPitchDelta: 0.68,
        headPitchDelta: 0.52,
        bodyDy: 3,
        headDy: 5,
        eyeR: 'Upper-Closed',
        eyeL: 'Upper-Closed',
        browR: 'Sad',
        browL: 'Sad',
      },
      {
        id: 'sig_rest',
        label: 'Soltar aire',
        durationFrames: 10,
        transition: 'hold',
        bodyPitchDelta: 0.58,
        headPitchDelta: 0.44,
        bodyDy: 2,
        headDy: 4,
        eyeR: 'Upper-Closed',
        eyeL: 'Upper-Closed',
        browR: 'Sad',
        browL: 'Sad',
      },
    ],
  },
  {
    id: 'curiosidad_acercarse',
    name: 'Acercarse curioso',
    category: 'Reacción',
    description:
      'Inclina el torso hacia adelante y gira ligeramente el cuerpo con mirada atenta hacia quien habla.',
    isBuiltIn: true,
    channels: ['headBody', 'eyes', 'brows'],
    mouthMode: 'none',
    exitMode: 'return_to_base',
    loopable: false,
    defaultRepeats: 1,
    defaultFraming: 'bust',
    requires: { requireEyes: true, requireBrows: true },
    keyframes: [
      {
        id: 'cur_in',
        label: 'Asomarse',
        durationFrames: 7,
        transition: 'bounce',
        bodyPitchDelta: 0.58,
        bodyTurnDelta: 0.16,
        headYawDelta: 0.24,
        headPitchDelta: -0.2,
        eyeR: 'Wide-Open',
        eyeL: 'Wide-Open',
        browR: 'Raised',
        browRyDelta: -5,
      },
      {
        id: 'cur_hold',
        label: 'Escuchar atento',
        durationFrames: 14,
        transition: 'hold',
        bodyPitchDelta: 0.54,
        bodyTurnDelta: 0.16,
        headYawDelta: 0.22,
        headPitchDelta: -0.18,
        eyeR: 'Wide-Open',
        eyeL: 'Wide-Open',
        browR: 'Raised',
        browRyDelta: -4,
      },
      {
        id: 'cur_back',
        label: 'Volver',
        durationFrames: 7,
        transition: 'bounce',
        bodyPitchDelta: 0,
        bodyTurnDelta: 0,
        headYawDelta: 0,
        headPitchDelta: 0,
        eyeR: 'Open',
        eyeL: 'Open',
        browR: 'Neutral',
      },
    ],
  },
  {
    id: 'sobresalto_atras',
    name: 'Sobresalto atrás',
    category: 'Reacción',
    description:
      'Rechazo rápido echando el torso y la cabeza hacia atrás con sacudida breve y recuperación.',
    isBuiltIn: true,
    channels: ['headBody', 'eyes', 'effects'],
    mouthMode: 'none',
    exitMode: 'return_to_base',
    loopable: false,
    defaultRepeats: 1,
    defaultFraming: 'bust',
    requires: { requireEyes: true },
    keyframes: [
      {
        id: 'sob_antic',
        label: 'Micro-tensión',
        durationFrames: 2,
        transition: 'cut',
        bodyPitchDelta: 0.14,
        headPitchDelta: 0.12,
        bodySquashX: 1.03,
        bodySquashY: 0.97,
      },
      {
        id: 'sob_back',
        label: '¡Susto!',
        durationFrames: 5,
        transition: 'smear',
        bodyPitchDelta: -0.78,
        headPitchDelta: -0.38,
        bodyDy: -3,
        headDy: -5,
        eyeR: 'Wide-Open',
        eyeL: 'Wide-Open',
        bodySquashX: 0.96,
        bodySquashY: 1.05,
        camShake: 4.5,
      },
      {
        id: 'sob_hold',
        label: 'Alerta',
        durationFrames: 9,
        transition: 'bounce',
        bodyPitchDelta: -0.45,
        headPitchDelta: -0.18,
        eyeR: 'Wide-Open',
        eyeL: 'Wide-Open',
      },
      {
        id: 'sob_settle',
        label: 'Calmarse',
        durationFrames: 8,
        transition: 'bounce',
        bodyPitchDelta: 0,
        headPitchDelta: 0,
        eyeR: 'Open',
        eyeL: 'Open',
      },
    ],
  },
  {
    id: 'carcajada_inclinada',
    name: 'Carcajada inclinada (ciclo)',
    category: 'Ciclo',
    description:
      'Oscilación amplia del torso entre atrás y adelante usando todo el rango de inclinación y arco cervical.',
    isBuiltIn: true,
    channels: ['headBody', 'eyes', 'mouth', 'effects'],
    mouthMode: 'override',
    exitMode: 'return_to_base',
    loopable: true,
    defaultRepeats: 2,
    defaultFraming: 'full',
    requires: { requireEyes: true, requireMouth: true },
    keyframes: [
      {
        id: 'car_back',
        label: 'Echarse atrás',
        durationFrames: 5,
        transition: 'bounce',
        bodyPitchDelta: -0.72,
        headPitchDelta: -0.42,
        bodyTurnDelta: -0.12,
        headDy: -4,
        bodyDy: -2,
        eyeR: 'Tight-Closed',
        eyeL: 'Tight-Closed',
        mouthChart: 'Wide-Open',
        restMouth: 'Wide-Smile',
        headSquashX: 0.96,
        headSquashY: 1.04,
      },
      {
        id: 'car_fwd',
        label: 'Doblarse adelante',
        durationFrames: 5,
        transition: 'bounce',
        bodyPitchDelta: 0.78,
        headPitchDelta: 0.45,
        bodyTurnDelta: 0.12,
        headDy: 7,
        bodyDy: 4,
        eyeR: 'Tight-Closed',
        eyeL: 'Tight-Closed',
        mouthChart: 'Wide-Open',
        restMouth: 'Wide-Smile',
        bodySquashX: 1.03,
        bodySquashY: 0.97,
      },
      {
        id: 'car_recoil',
        label: 'Rebote',
        durationFrames: 4,
        transition: 'bounce',
        bodyPitchDelta: -0.42,
        headPitchDelta: -0.22,
        eyeR: 'Lower-Lifted',
        eyeL: 'Lower-Lifted',
        mouthChart: 'Smirk',
        restMouth: 'Smile-Teeth',
      },
    ],
  },
  {
    id: 'duda_ladeo',
    name: 'Ladeo de duda',
    category: 'Muletilla',
    description:
      'Ladeo curioso de cabeza y ligero acompañamiento del torso con piernas fijas, ideal en Frontal o 3/4.',
    isBuiltIn: true,
    channels: ['headBody', 'brows'],
    mouthMode: 'none',
    exitMode: 'return_to_base',
    loopable: false,
    defaultRepeats: 1,
    defaultFraming: 'bust',
    keyframes: [
      {
        id: 'duda_antic',
        label: 'Toma ligera',
        durationFrames: 4,
        transition: 'bounce',
        headRollDelta: -0.14,
        bodyRollDelta: -0.05,
        browRyDelta: 1,
        browLyDelta: -1,
      },
      {
        id: 'duda_tilt',
        label: 'Ladeo de pregunta',
        durationFrames: 10,
        transition: 'smear',
        headRollDelta: 0.68,
        bodyRollDelta: 0.24,
        headPitchDelta: -0.06,
        headDy: -2,
        browRyDelta: -4,
        browLyDelta: 2,
        browRrDelta: -6,
        browLrDelta: 5,
      },
      {
        id: 'duda_hold',
        label: 'Sostiene duda',
        durationFrames: 8,
        transition: 'hold',
        headRollDelta: 0.64,
        bodyRollDelta: 0.22,
        headPitchDelta: -0.05,
        headDy: -2,
        browRyDelta: -4,
        browLyDelta: 2,
        browRrDelta: -6,
        browLrDelta: 5,
      },
      {
        id: 'duda_settle',
        label: 'Regreso',
        durationFrames: 6,
        transition: 'bounce',
        headRollDelta: 0,
        bodyRollDelta: 0,
        headPitchDelta: 0,
        headDy: 0,
        browRyDelta: 0,
        browLyDelta: 0,
        browRrDelta: 0,
        browLrDelta: 0,
      },
    ],
  },
  {
    id: 'asentir_34',
    name: 'Asentir 3/4 (ladeo + sí)',
    category: 'Muletilla',
    description:
      'Asentimiento pensado para vistas 3/4: combina rotación lateral con inclinación suave de cuello y torso para una lectura clara.',
    isBuiltIn: true,
    channels: ['headBody'],
    mouthMode: 'none',
    exitMode: 'return_to_base',
    loopable: false,
    defaultRepeats: 1,
    defaultFraming: 'bust',
    keyframes: [
      {
        id: 'n34_up',
        label: 'Sube y abre',
        durationFrames: 4,
        transition: 'bounce',
        headRollDelta: -0.22,
        headPitchDelta: -0.14,
        bodyRollDelta: -0.08,
        headDy: -3,
      },
      {
        id: 'n34_yes1',
        label: 'Primer sí',
        durationFrames: 5,
        transition: 'smear',
        headRollDelta: 0.42,
        headPitchDelta: 0.34,
        bodyRollDelta: 0.14,
        bodyPitchDelta: 0.16,
        headDy: 5,
        bodyDy: 2,
      },
      {
        id: 'n34_up2',
        label: 'Vuelve arriba',
        durationFrames: 4,
        transition: 'bounce',
        headRollDelta: -0.14,
        headPitchDelta: -0.08,
        bodyRollDelta: -0.04,
        bodyPitchDelta: 0,
        headDy: -1,
      },
      {
        id: 'n34_yes2',
        label: 'Confirmación',
        durationFrames: 5,
        transition: 'smear',
        headRollDelta: 0.3,
        headPitchDelta: 0.24,
        bodyRollDelta: 0.1,
        bodyPitchDelta: 0.1,
        headDy: 3,
      },
      {
        id: 'n34_settle',
        label: 'Asentado',
        durationFrames: 5,
        transition: 'hold',
        headRollDelta: 0,
        headPitchDelta: 0,
        bodyRollDelta: 0,
        bodyPitchDelta: 0,
        headDy: 0,
        bodyDy: 0,
      },
    ],
  },
  {
    id: 'balanceo_alegre',
    name: 'Balanceo alegre',
    category: 'Expresión',
    description:
      'Vaivén lateral simpático de torso y cabeza con las piernas firmes en el suelo. Repetible en bucle.',
    isBuiltIn: true,
    channels: ['headBody'],
    mouthMode: 'none',
    exitMode: 'return_to_base',
    loopable: true,
    defaultRepeats: 2,
    defaultFraming: 'full',
    keyframes: [
      {
        id: 'bal_l',
        label: 'Lado izquierdo',
        durationFrames: 7,
        transition: 'bounce',
        bodyRollDelta: -0.52,
        headRollDelta: -0.34,
        bodyDy: 1.5,
        headDy: -1,
      },
      {
        id: 'bal_mid1',
        label: 'Centro alto',
        durationFrames: 4,
        transition: 'smear',
        bodyRollDelta: 0,
        headRollDelta: 0,
        bodyDy: -2.5,
        headDy: -2,
      },
      {
        id: 'bal_r',
        label: 'Lado derecho',
        durationFrames: 7,
        transition: 'bounce',
        bodyRollDelta: 0.52,
        headRollDelta: 0.34,
        bodyDy: 1.5,
        headDy: -1,
      },
      {
        id: 'bal_mid2',
        label: 'Centro alto',
        durationFrames: 4,
        transition: 'smear',
        bodyRollDelta: 0,
        headRollDelta: 0,
        bodyDy: -2.5,
        headDy: -2,
      },
    ],
  },
  {
    id: 'caminar_ciclo',
    name: 'Caminar (ciclo)',
    category: 'Ciclo',
    description:
      'Ciclo de caminata visto desde el tren superior (sin pies): vaivén de hombros, sube y baja clásico (Contacto · Caída · Paso · Alto) y ligero retraso de cabeza para conservar peso real.',
    isBuiltIn: true,
    channels: ['headBody'],
    mouthMode: 'none',
    exitMode: 'return_to_base',
    loopable: true,
    defaultRepeats: 2,
    defaultFraming: 'bust',
    keyframes: [
      {
        id: 'walk_l_contact',
        label: 'Contacto izq.',
        durationFrames: 3,
        transition: 'smear',
        bodyTurnDelta: 0.14,
        bodyRollDelta: -0.06,
        bodyDy: 1,
        headYawDelta: -0.08,
        headRollDelta: 0.04,
      },
      {
        id: 'walk_l_down',
        label: 'Caída izq.',
        durationFrames: 4,
        transition: 'bounce',
        bodyTurnDelta: 0.1,
        bodyRollDelta: -0.14,
        bodyPitchDelta: 0.1,
        bodyDy: 6.5,
        bodySquashX: 1.015,
        bodySquashY: 0.985,
        headDy: 2.5,
        headYawDelta: -0.06,
        headRollDelta: 0.06,
      },
      {
        id: 'walk_l_pass',
        label: 'Paso izq.',
        durationFrames: 3,
        transition: 'smear',
        bodyTurnDelta: 0.03,
        bodyRollDelta: -0.04,
        bodyDy: -1.5,
        headDy: 2,
        headPitchDelta: 0.04,
      },
      {
        id: 'walk_l_up',
        label: 'Alto izq.',
        durationFrames: 4,
        transition: 'hold',
        bodyTurnDelta: -0.06,
        bodyRollDelta: 0.1,
        bodyPitchDelta: -0.06,
        bodyDy: -6.5,
        bodySquashX: 0.99,
        bodySquashY: 1.012,
        headDy: -2,
        headRollDelta: -0.04,
      },
      {
        id: 'walk_r_contact',
        label: 'Contacto der.',
        durationFrames: 3,
        transition: 'smear',
        bodyTurnDelta: -0.14,
        bodyRollDelta: 0.06,
        bodyDy: 1,
        headYawDelta: 0.08,
        headRollDelta: -0.04,
      },
      {
        id: 'walk_r_down',
        label: 'Caída der.',
        durationFrames: 4,
        transition: 'bounce',
        bodyTurnDelta: -0.1,
        bodyRollDelta: 0.14,
        bodyPitchDelta: 0.1,
        bodyDy: 6.5,
        bodySquashX: 1.015,
        bodySquashY: 0.985,
        headDy: 2.5,
        headYawDelta: 0.06,
        headRollDelta: -0.06,
      },
      {
        id: 'walk_r_pass',
        label: 'Paso der.',
        durationFrames: 3,
        transition: 'smear',
        bodyTurnDelta: -0.03,
        bodyRollDelta: 0.04,
        bodyDy: -1.5,
        headDy: 2,
        headPitchDelta: 0.04,
      },
      {
        id: 'walk_r_up',
        label: 'Alto der.',
        durationFrames: 4,
        transition: 'hold',
        bodyTurnDelta: 0.06,
        bodyRollDelta: -0.1,
        bodyPitchDelta: -0.06,
        bodyDy: -6.5,
        bodySquashX: 0.99,
        bodySquashY: 1.012,
        headDy: -2,
        headRollDelta: 0.04,
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Duration Helpers
// ---------------------------------------------------------------------------

export function getAnimatedGestureCycleFrames(preset: AnimatedGesturePreset): number {
  return Math.max(
    1,
    preset.keyframes.reduce((sum, kf) => sum + Math.max(1, Math.round(kf.durationFrames)), 0)
  );
}

export function getAnimatedGestureDurationSec(
  preset: AnimatedGesturePreset,
  repeatCount?: number
): number {
  const reps = Math.max(1, Math.round(repeatCount ?? preset.defaultRepeats ?? 1));
  return (getAnimatedGestureCycleFrames(preset) * reps) / BASE_SCENE_FPS;
}

// ---------------------------------------------------------------------------
// Unified Evaluator (used by BOTH Taller de gestos & Director de Escenas)
// ---------------------------------------------------------------------------

export interface AnimatedGestureEvalResult {
  active: boolean;
  keyframeIndex: number;
  keyframeLabel: string;
  phaseNote: string;
  suppressAutoBlink: boolean;
  claimedMouth: boolean;
  exprPatch: Partial<ExpressionState>;
  // Raw deltas for additive composition inside evaluateSceneFrame
  deltas: {
    headYaw: number;
    headPitch: number;
    headRoll: number;
    headDy: number;
    bodyTurn: number;
    bodyPitch: number;
    bodyRoll: number;
    bodyDy: number;
    gx: number;
    gy: number;
    browRy: number;
    browLy: number;
    browRr: number;
    browLr: number;
    headSquashX: number;
    headSquashY: number;
    bodySquashX: number;
    bodySquashY: number;
    impactInvert: boolean;
    camShake: number;
    hairImpulseYaw: number;
    hairImpulseDy: number;
  };
  armOverrideR?: ArmMotionOverride;
  armOverrideL?: ArmMotionOverride;
}

export interface EvaluateAnimatedGestureOptions {
  preset: AnimatedGesturePreset;
  elapsedSec: number;
  baseExpr: ExpressionState;
  capabilities: RigCapabilities | undefined;
  nodes?: Record<string, RigLayerAsset>;
  animationStyle: AnimationStyle;
  isSpeaking?: boolean;
  repeatCount?: number;
  loop?: boolean;
  view?: HeadAngle;
  flipX?: boolean;
  /** Cadence/phase applied when animationStyle !== 'fluida' and clockPreQuantized is false. */
  cadenceConfig?: { cadence: number; phase: number };
  /** True when caller already computed elapsedSec from a channel-quantized clock (e.g. SceneDirector tCabeza). */
  clockPreQuantized?: boolean;
}

function readNum(v: number | undefined, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function evaluateAnimatedGestureFrame(
  opts: EvaluateAnimatedGestureOptions
): AnimatedGestureEvalResult {
  const {
    preset,
    elapsedSec,
    baseExpr,
    capabilities,
    animationStyle,
    isSpeaking = false,
    loop = false,
  } = opts;
  const view = opts.view ?? baseExpr.ang;
  const flipSign = (opts.flipX ?? baseExpr.flipX) ? -1 : 1;
  const kfs = preset.keyframes;

  const empty: AnimatedGestureEvalResult = {
    active: false,
    keyframeIndex: -1,
    keyframeLabel: '',
    phaseNote: '',
    suppressAutoBlink: false,
    claimedMouth: false,
    exprPatch: {},
    deltas: {
      headYaw: 0,
      headPitch: 0,
      headRoll: 0,
      headDy: 0,
      bodyTurn: 0,
      bodyPitch: 0,
      bodyRoll: 0,
      bodyDy: 0,
      gx: 0,
      gy: 0,
      browRy: 0,
      browLy: 0,
      browRr: 0,
      browLr: 0,
      headSquashX: 1,
      headSquashY: 1,
      bodySquashX: 1,
      bodySquashY: 1,
      impactInvert: false,
      camShake: 0,
      hairImpulseYaw: 0,
      hairImpulseDy: 0,
    },
  };

  if (kfs.length === 0 || elapsedSec < 0) return empty;

  const cycleFrames = getAnimatedGestureCycleFrames(preset);
  const reps = Math.max(1, Math.round(opts.repeatCount ?? preset.defaultRepeats ?? 1));
  const totalFrames = cycleFrames * reps;
  const isLimited = animationStyle !== 'fluida';
  const rawFrame = elapsedSec * BASE_SCENE_FPS;
  const cadence = Math.max(1, Math.round(opts.cadenceConfig?.cadence ?? 2));
  const phase = opts.cadenceConfig?.phase ?? 0;
  const evalFrame = !isLimited
    ? rawFrame
    : opts.clockPreQuantized
      ? Math.max(0, Math.floor(rawFrame + 1e-6))
      : cadence <= 1
        ? Math.max(0, Math.floor(rawFrame + 1e-6))
        : Math.max(0, quantizeFrame(Math.floor(rawFrame + 1e-6), cadence, phase));

  if (!loop && evalFrame >= totalFrames) {
    if (preset.exitMode === 'hold') {
      // Hold final keyframe state
      return evaluateAtKeyframeFrame(kfs[kfs.length - 1], kfs[kfs.length - 1], 1, kfs.length - 1);
    }
    return empty;
  }

  const cyclePos = ((evalFrame % cycleFrames) + cycleFrames) % cycleFrames;

  let cursor = 0;
  let idx = 0;
  for (let i = 0; i < kfs.length; i++) {
    const dur = Math.max(1, Math.round(kfs[i].durationFrames));
    if (cyclePos < cursor + dur || i === kfs.length - 1) {
      idx = i;
      break;
    }
    cursor += dur;
  }

  const cur = kfs[idx];
  const prev = idx > 0 ? kfs[idx - 1] : preset.loopable ? kfs[kfs.length - 1] : undefined;
  const dur = Math.max(1, Math.round(cur.durationFrames));
  const localU = clamp01((cyclePos - cursor) / Math.max(1, dur));

  return evaluateAtKeyframeFrame(cur, prev, localU, idx);

  function evaluateAtKeyframeFrame(
    kf: AnimatedGestureKeyframe,
    prevKf: AnimatedGestureKeyframe | undefined,
    u: number,
    kfIndex: number
  ): AnimatedGestureEvalResult {
    const hasHeadBody = preset.channels.includes('headBody');
    const hasEyes = preset.channels.includes('eyes');
    const hasBrows = preset.channels.includes('brows');
    const hasArms = preset.channels.includes('arms');
    const hasEffects = preset.channels.includes('effects');
    const mouthAllowed =
      preset.channels.includes('mouth') &&
      (preset.mouthMode === 'override' || (preset.mouthMode === 'silence_only' && !isSpeaking));

    let blend = 1;
    let extraSquashX = 1;
    let extraSquashY = 1;
    if (kf.transition === 'cut' || kf.transition === 'hold' || !prevKf) {
      blend = 1;
    } else if (kf.transition === 'smear') {
      blend = isLimited ? (u < 0.35 ? 0.55 : 1) : easeOutCubic(Math.min(1, u * 1.4));
      if (hasEffects || hasHeadBody) {
        const stretch = isLimited ? (u < 0.5 ? 1 : 0) : Math.sin(clamp01(u) * Math.PI);
        extraSquashX = 1 - 0.05 * stretch;
        extraSquashY = 1 + 0.06 * stretch;
      }
    } else if (kf.transition === 'bounce') {
      blend = isLimited
        ? u < 0.2
          ? -0.18
          : u < 0.55
            ? 1.12
            : 1
        : easeOutBackSubtle(Math.min(1, u * 1.25));
    }

    const numBlend = (key: keyof AnimatedGestureKeyframe, zeroDefault = 0) => {
      const target = readNum(kf[key] as number | undefined, zeroDefault);
      if (!prevKf || kf.transition === 'cut' || kf.transition === 'hold') return target;
      const start = readNum(prevKf[key] as number | undefined, zeroDefault);
      return lerp(start, target, blend);
    };

    const headYaw = hasHeadBody ? numBlend('headYawDelta') * flipSign : 0;
    const headPitch = hasHeadBody ? numBlend('headPitchDelta') : 0;
    const headRoll = hasHeadBody ? numBlend('headRollDelta') : 0;
    const headDy = hasHeadBody ? numBlend('headDy') : 0;
    const bodyTurn = hasHeadBody ? numBlend('bodyTurnDelta') * flipSign : 0;
    const bodyPitch = hasHeadBody ? numBlend('bodyPitchDelta') : 0;
    const bodyRoll = hasHeadBody ? numBlend('bodyRollDelta') : 0;
    const bodyDy = hasHeadBody ? numBlend('bodyDy') : 0;

    const gx = hasEyes ? numBlend('gxDelta') * flipSign : 0;
    const gy = hasEyes ? numBlend('gyDelta') : 0;

    const browRy = hasBrows ? numBlend('browRyDelta') : 0;
    const browLy = hasBrows ? numBlend('browLyDelta') : 0;
    const browRr = hasBrows ? numBlend('browRrDelta') * flipSign : 0;
    const browLr = hasBrows ? numBlend('browLrDelta') * flipSign : 0;

    const headSquashX = (hasEffects || hasHeadBody ? numBlend('headSquashX', 1) : 1) * extraSquashX;
    const headSquashY = (hasEffects || hasHeadBody ? numBlend('headSquashY', 1) : 1) * extraSquashY;
    const bodySquashX = hasEffects || hasHeadBody ? numBlend('bodySquashX', 1) : 1;
    const bodySquashY = hasEffects || hasHeadBody ? numBlend('bodySquashY', 1) : 1;

    const impactInvert = Boolean(hasEffects && kf.impactInvert && u < 0.75);
    const camShake = hasEffects ? readNum(kf.camShake, 0) * (1 - u * 0.5) : 0;

    const exprPatch: Partial<ExpressionState> = {};

    if (hasEyes) {
      if (kf.eyeR) exprPatch.eyeR = resolveEyeForBundle(capabilities, kf.eyeR) as EyeState;
      if (kf.eyeL) exprPatch.eyeL = resolveEyeForBundle(capabilities, kf.eyeL) as EyeState;
      if (kf.pupR) exprPatch.pupR = kf.pupR;
      if (kf.pupL) exprPatch.pupL = kf.pupL;
      if (kf.tears) {
        if (
          kf.tears === 'none' ||
          (kf.tears === 'small' && capabilities?.hasSmallTears !== false) ||
          (kf.tears === 'big' && capabilities?.hasBigTears !== false)
        ) {
          exprPatch.tears = kf.tears;
        }
      }
    }

    if (hasEffects && kf.reactions && typeof kf.reactions === 'object') {
      const allowedReactions = new Set<string>(capabilities?.reactions || []);
      const filtered: Partial<Record<ReactionFlag, boolean>> = {};
      for (const [rk, rv] of Object.entries(kf.reactions)) {
        if (typeof rv === 'boolean' && (allowedReactions.size === 0 || allowedReactions.has(rk))) {
          filtered[rk as ReactionFlag] = rv;
        }
      }
      if (Object.keys(filtered).length > 0) {
        exprPatch.reactions = filtered;
      }
    }

    if (hasBrows) {
      if (kf.browR) exprPatch.browR = resolveBrowForBundle(capabilities, kf.browR) as BrowState;
      if (kf.browL) exprPatch.browL = resolveBrowForBundle(capabilities, kf.browL) as BrowState;
    }

    if (mouthAllowed) {
      if (kf.mouthChart && capabilities?.mouthCharts.length) {
        const hit = capabilities.mouthCharts.find(
          (c) => c.toLowerCase().replace(/[-_\s]+/g, '') === kf.mouthChart!.toLowerCase().replace(/[-_\s]+/g, '')
        );
        if (hit) exprPatch.mouthMode = hit as MouthChartId;
      }
      if (kf.restMouth) {
        exprPatch.rest = resolveRestMouthForBundle(capabilities, kf.restMouth);
        exprPatch.mouthMode = 'rest';
      }
    }

    let armOverrideR: ArmMotionOverride | undefined;
    let armOverrideL: ArmMotionOverride | undefined;

    if (hasArms && capabilities) {
      if (kf.armIntentR) {
        const targetR = resolveArmPoseForIntent(capabilities, 'Right', kf.armIntentR, undefined, view);
        const prevR = prevKf?.armIntentR
          ? resolveArmPoseForIntent(capabilities, 'Right', prevKf.armIntentR, undefined, view)
          : baseExpr.armR;
        if (kf.transition === 'smear' && u < 0.65) {
          const midR = findIntermediateArmPose(capabilities, 'Right', prevR, targetR);
          if (midR) {
            exprPatch.armR = midR.id;
            armOverrideR = computeArmSmearOverride({
              dir: flipSign,
              progress: u,
              isSplit: midR.id.startsWith('split:') || Boolean(midR.forearmPath),
              enableSmear: true,
              enableGhostTrail: false,
              isDrawnIntermediate: true,
            });
          } else {
            exprPatch.armR = targetR;
            armOverrideR = computeArmSmearOverride({
              dir: flipSign,
              progress: u,
              isSplit: targetR.startsWith('split:'),
              enableSmear: true,
              enableGhostTrail: false,
            });
          }
        } else {
          exprPatch.armR = targetR;
        }
      }
      if (kf.armIntentL) {
        const targetL = resolveArmPoseForIntent(capabilities, 'Left', kf.armIntentL, undefined, view);
        const prevL = prevKf?.armIntentL
          ? resolveArmPoseForIntent(capabilities, 'Left', prevKf.armIntentL, undefined, view)
          : baseExpr.armL;
        if (kf.transition === 'smear' && u < 0.65) {
          const midL = findIntermediateArmPose(capabilities, 'Left', prevL, targetL);
          if (midL) {
            exprPatch.armL = midL.id;
            armOverrideL = computeArmSmearOverride({
              dir: -flipSign,
              progress: u,
              isSplit: midL.id.startsWith('split:') || Boolean(midL.forearmPath),
              enableSmear: true,
              enableGhostTrail: false,
              isDrawnIntermediate: true,
            });
          } else {
            exprPatch.armL = targetL;
            armOverrideL = computeArmSmearOverride({
              dir: -flipSign,
              progress: u,
              isSplit: targetL.startsWith('split:'),
              enableSmear: true,
              enableGhostTrail: false,
            });
          }
        } else {
          exprPatch.armL = targetL;
        }
      }
    }

    const hairImpulseYaw =
      hasHeadBody && prevKf ? -(headYaw - readNum(prevKf.headYawDelta) * flipSign) * 0.45 : 0;
    const hairImpulseDy = hasHeadBody && prevKf ? (headDy - readNum(prevKf.headDy)) * 0.55 : 0;

    return {
      active: true,
      keyframeIndex: kfIndex,
      keyframeLabel: kf.label,
      phaseNote: `${preset.name} · ${kf.label} (${ANIMATED_GESTURE_TRANSITION_LABELS[kf.transition].split(' ')[0]})`,
      suppressAutoBlink: hasEyes,
      claimedMouth: mouthAllowed && Boolean(kf.restMouth || kf.mouthChart),
      exprPatch,
      deltas: {
        headYaw,
        headPitch,
        headRoll,
        headDy,
        bodyTurn,
        bodyPitch,
        bodyRoll,
        bodyDy,
        gx,
        gy,
        browRy,
        browLy,
        browRr,
        browLr,
        headSquashX,
        headSquashY,
        bodySquashX,
        bodySquashY,
        impactInvert,
        camShake,
        hairImpulseYaw,
        hairImpulseDy,
      },
      armOverrideR,
      armOverrideL,
    };
  }
}

/** Applies an AnimatedGestureEvalResult onto a base ExpressionState (used by Taller de gestos preview). */
export function applyAnimatedGestureToExpression(
  base: ExpressionState,
  res: AnimatedGestureEvalResult,
  tSec = 0
): ExpressionState {
  if (!res.active) return base;
  const shakeX = res.deltas.camShake > 0 ? Math.sin(tSec * 90) * res.deltas.camShake : 0;
  const shakeY = res.deltas.camShake > 0 ? Math.cos(tSec * 105) * res.deltas.camShake * 0.65 : 0;
  return {
    ...base,
    ...res.exprPatch,
    ...(res.exprPatch.reactions
      ? { reactions: { ...(base.reactions || {}), ...res.exprPatch.reactions } }
      : {}),
    yaw: clamp(base.yaw + res.deltas.headYaw, -1, 1),
    pitch: clamp(base.pitch + res.deltas.headPitch, -1, 1),
    headRoll: clamp((base.headRoll ?? 0) + res.deltas.headRoll, -1, 1),
    headDy: (base.headDy || 0) + res.deltas.headDy,
    bodyTurn: clamp(base.bodyTurn + res.deltas.bodyTurn, -1, 1),
    bodyPitch: clamp((base.bodyPitch ?? 0) + res.deltas.bodyPitch, -1, 1),
    bodyRoll: clamp((base.bodyRoll ?? 0) + res.deltas.bodyRoll, -1, 1),
    bodyDy: (base.bodyDy || 0) + res.deltas.bodyDy,
    gx: clamp(base.gx + res.deltas.gx, -14, 14),
    gy: clamp(base.gy + res.deltas.gy, -14, 14),
    browRy: (base.browRy || 0) + res.deltas.browRy,
    browLy: (base.browLy || 0) + res.deltas.browLy,
    browRr: (base.browRr || 0) + res.deltas.browRr,
    browLr: (base.browLr || 0) + res.deltas.browLr,
    headSquashX: (base.headSquashX ?? 1) * res.deltas.headSquashX,
    headSquashY: (base.headSquashY ?? 1) * res.deltas.headSquashY,
    bodySquashX: (base.bodySquashX ?? 1) * res.deltas.bodySquashX,
    bodySquashY: (base.bodySquashY ?? 1) * res.deltas.bodySquashY,
    hairX: (base.hairX || 0) + res.deltas.hairImpulseYaw,
    hairDy: (base.hairDy || 0) + res.deltas.hairImpulseDy,
    impactInvert: res.deltas.impactInvert || base.impactInvert,
    camShakeX: (base.camShakeX || 0) + shakeX,
    camShakeY: (base.camShakeY || 0) + shakeY,
    armOverrideR: res.armOverrideR ?? base.armOverrideR,
    armOverrideL: res.armOverrideL ?? base.armOverrideL,
  };
}

// ---------------------------------------------------------------------------
// Validation & Normalization (for AI-created and imported gestures)
// ---------------------------------------------------------------------------

const VALID_CHANNELS = new Set<AnimatedGestureChannel>([
  'headBody',
  'eyes',
  'brows',
  'mouth',
  'arms',
  'effects',
]);
const VALID_MOUTH_MODES = new Set<AnimatedGestureMouthMode>(['none', 'silence_only', 'override']);
const VALID_TRANSITIONS = new Set<AnimatedGestureTransition>(['hold', 'cut', 'smear', 'bounce']);
const VALID_EXIT_MODES = new Set<AnimatedGestureExitMode>(['return_to_base', 'hold']);
const VALID_ARM_INTENTS = new Set<StandardArmIntent>(['rest', 'palm', 'point', 'waist']);

export interface CaptureExpressionToKeyframeOptions {
  id?: string;
  label?: string;
  durationFrames?: number;
  transition?: AnimatedGestureTransition;
  rigDefinition?: RigDefinition;
}

export interface CaptureExpressionToKeyframeResult {
  keyframe: AnimatedGestureKeyframe;
  suggestedChannels: AnimatedGestureChannel[];
  previewAng: HeadAngle;
  previewFlipX: boolean;
}

export function buildAnimatedGestureKeyframeFromExpression(
  expr: ExpressionState,
  capabilities: RigCapabilities | undefined,
  nodes?: Record<string, RigLayerAsset>,
  opts?: CaptureExpressionToKeyframeOptions
): CaptureExpressionToKeyframeResult {
  const durationFrames = clamp(
    typeof opts?.durationFrames === 'number' && Number.isFinite(opts.durationFrames)
      ? Math.round(opts.durationFrames)
      : 6,
    1,
    48
  );
  const transition: AnimatedGestureTransition = VALID_TRANSITIONS.has(
    opts?.transition as AnimatedGestureTransition
  )
    ? (opts!.transition as AnimatedGestureTransition)
    : 'smear';

  const flipSign = expr.flipX ? -1 : 1;
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const round1 = (n: number) => Math.round(n * 10) / 10;

  const keyframe: AnimatedGestureKeyframe = {
    id: opts?.id || `kf_${Date.now()}_cap`,
    label: (opts?.label || 'Pose capturada').trim().slice(0, 32) || 'Pose capturada',
    durationFrames,
    transition,
  };

  const headYawDelta = round2(clamp(expr.yaw * flipSign, -1, 1));
  const headPitchDelta = round2(clamp(expr.pitch, -1, 1));
  const headRollDelta = round2(clamp(expr.headRoll ?? 0, -1, 1));
  const headDy = round1(clamp(expr.headDy ?? 0, -40, 40));
  const bodyTurnDelta = round2(clamp(expr.bodyTurn * flipSign, -1, 1));
  const bodyPitchDelta = round2(clamp(expr.bodyPitch ?? 0, -1, 1));
  const bodyRollDelta = round2(clamp(expr.bodyRoll ?? 0, -1, 1));
  const bodyDy = round1(clamp(expr.bodyDy ?? 0, -40, 40));

  if (Math.abs(headYawDelta) > 1e-4) keyframe.headYawDelta = headYawDelta;
  if (Math.abs(headPitchDelta) > 1e-4) keyframe.headPitchDelta = headPitchDelta;
  if (Math.abs(headRollDelta) > 1e-4) keyframe.headRollDelta = headRollDelta;
  if (Math.abs(headDy) > 1e-4) keyframe.headDy = headDy;
  if (Math.abs(bodyTurnDelta) > 1e-4) keyframe.bodyTurnDelta = bodyTurnDelta;
  if (Math.abs(bodyPitchDelta) > 1e-4) keyframe.bodyPitchDelta = bodyPitchDelta;
  if (Math.abs(bodyRollDelta) > 1e-4) keyframe.bodyRollDelta = bodyRollDelta;
  if (Math.abs(bodyDy) > 1e-4) keyframe.bodyDy = bodyDy;

  const hasHeadBodyMotion =
    keyframe.headYawDelta !== undefined ||
    keyframe.headPitchDelta !== undefined ||
    keyframe.headRollDelta !== undefined ||
    keyframe.headDy !== undefined ||
    keyframe.bodyTurnDelta !== undefined ||
    keyframe.bodyPitchDelta !== undefined ||
    keyframe.bodyRollDelta !== undefined ||
    keyframe.bodyDy !== undefined;

  const pupilsOk = hasSeparatePupils(capabilities, nodes);
  const hasEyes = Boolean(capabilities?.eyeStates.length);
  let hasEyeDelta = false;
  if (hasEyes) {
    if (expr.eyeR) keyframe.eyeR = expr.eyeR;
    if (expr.eyeL) keyframe.eyeL = expr.eyeL;
    if (expr.eyeR !== 'Open' || expr.eyeL !== 'Open') hasEyeDelta = true;
    if (pupilsOk) {
      if (expr.pupR && expr.pupR !== 'auto') {
        keyframe.pupR = expr.pupR;
        hasEyeDelta = true;
      }
      if (expr.pupL && expr.pupL !== 'auto') {
        keyframe.pupL = expr.pupL;
        hasEyeDelta = true;
      }
      const gxDelta = round2(clamp(expr.gx * flipSign, -8, 8));
      const gyDelta = round2(clamp(expr.gy, -8, 8));
      if (Math.abs(gxDelta) > 1e-4) {
        keyframe.gxDelta = gxDelta;
        hasEyeDelta = true;
      }
      if (Math.abs(gyDelta) > 1e-4) {
        keyframe.gyDelta = gyDelta;
        hasEyeDelta = true;
      }
    }
  }

  const hasBrows = Boolean(capabilities?.hasBrows && capabilities.browStates.length > 0);
  let hasBrowDelta = false;
  if (hasBrows) {
    if (expr.browR) keyframe.browR = expr.browR;
    if (expr.browL) keyframe.browL = expr.browL;
    if (expr.browR !== 'Neutral' || expr.browL !== 'Neutral') hasBrowDelta = true;
    const browRyDelta = round1(clamp(expr.browRy ?? 0, -16, 16));
    const browLyDelta = round1(clamp(expr.browLy ?? 0, -16, 16));
    const browRrDelta = round1(clamp((expr.browRr ?? 0) * flipSign, -28, 28));
    const browLrDelta = round1(clamp((expr.browLr ?? 0) * flipSign, -28, 28));
    if (Math.abs(browRyDelta) > 1e-4) {
      keyframe.browRyDelta = browRyDelta;
      hasBrowDelta = true;
    }
    if (Math.abs(browLyDelta) > 1e-4) {
      keyframe.browLyDelta = browLyDelta;
      hasBrowDelta = true;
    }
    if (Math.abs(browRrDelta) > 1e-4) {
      keyframe.browRrDelta = browRrDelta;
      hasBrowDelta = true;
    }
    if (Math.abs(browLrDelta) > 1e-4) {
      keyframe.browLrDelta = browLrDelta;
      hasBrowDelta = true;
    }
  }

  const hasMouth = Boolean(capabilities?.restingMouths.length || capabilities?.mouthCharts.length);
  let hasMouthDelta = false;
  if (hasMouth) {
    if (expr.mouthMode === 'rest' && expr.rest) {
      keyframe.restMouth = expr.rest;
      if (expr.rest !== 'Neutral') hasMouthDelta = true;
    } else if (expr.mouthMode) {
      keyframe.mouthChart = expr.mouthMode;
      hasMouthDelta = true;
    }
  }

  const hasArms = Boolean(capabilities?.armPosesRight.length || capabilities?.armPosesLeft.length);
  let hasArmDelta = false;
  if (hasArms && capabilities) {
    const resolveSideIntent = (side: 'Right' | 'Left', poseId: string): StandardArmIntent | undefined => {
      const list = side === 'Right' ? capabilities.armPosesRight : capabilities.armPosesLeft;
      const found = list.find((p) => p.id === poseId);
      const override = opts?.rigDefinition?.armPoseIntents?.[getArmPoseRuleKey(side, poseId)]?.intent;
      return (
        override ??
        (found ? detectArmPoseIntent(found) : undefined) ??
        inferArmIntentFromCode(poseId)
      );
    };
    const rIntent = resolveSideIntent('Right', expr.armR);
    const lIntent = resolveSideIntent('Left', expr.armL);
    if (rIntent) {
      keyframe.armIntentR = rIntent;
      if (rIntent !== 'rest') hasArmDelta = true;
    }
    if (lIntent) {
      keyframe.armIntentL = lIntent;
      if (lIntent !== 'rest') hasArmDelta = true;
    }
  }

  const headSquashX = round2(clamp(expr.headSquashX ?? 1, 0.65, 1.35));
  const headSquashY = round2(clamp(expr.headSquashY ?? 1, 0.65, 1.35));
  const bodySquashX = round2(clamp(expr.bodySquashX ?? 1, 0.65, 1.35));
  const bodySquashY = round2(clamp(expr.bodySquashY ?? 1, 0.65, 1.35));
  let hasEffectsDelta = false;
  if (Math.abs(headSquashX - 1) > 1e-3) {
    keyframe.headSquashX = headSquashX;
    hasEffectsDelta = true;
  }
  if (Math.abs(headSquashY - 1) > 1e-3) {
    keyframe.headSquashY = headSquashY;
    hasEffectsDelta = true;
  }
  if (Math.abs(bodySquashX - 1) > 1e-3) {
    keyframe.bodySquashX = bodySquashX;
    hasEffectsDelta = true;
  }
  if (Math.abs(bodySquashY - 1) > 1e-3) {
    keyframe.bodySquashY = bodySquashY;
    hasEffectsDelta = true;
  }
  if (expr.impactInvert) {
    keyframe.impactInvert = true;
    hasEffectsDelta = true;
  }

  const suggestedChannels: AnimatedGestureChannel[] = [];
  if (hasHeadBodyMotion) suggestedChannels.push('headBody');
  if (hasEyeDelta) suggestedChannels.push('eyes');
  if (hasBrowDelta) suggestedChannels.push('brows');
  if (hasMouthDelta) suggestedChannels.push('mouth');
  if (hasArmDelta) suggestedChannels.push('arms');
  if (hasEffectsDelta) suggestedChannels.push('effects');
  if (suggestedChannels.length === 0) suggestedChannels.push('headBody');

  return {
    keyframe,
    suggestedChannels,
    previewAng: expr.ang,
    previewFlipX: Boolean(expr.flipX),
  };
}

export function validateAndNormalizeAnimatedGesture(
  raw: unknown,
  bundle: RigAssetBundle
): { ok: true; preset: AnimatedGesturePreset; notices: string[] } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'El gesto debe ser un objeto JSON válido.' };
  }
  const obj = raw as Record<string, unknown>;
  const caps = bundle.capabilities;
  const notices: string[] = [];

  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 48) : '';
  if (!name) return { ok: false, error: 'El gesto necesita un nombre válido.' };

  const category = ANIMATED_GESTURE_CATEGORIES.includes(obj.category as AnimatedGestureCategory)
    ? (obj.category as AnimatedGestureCategory)
    : 'Personalizado';
  const description =
    typeof obj.description === 'string' ? obj.description.trim().slice(0, 220) : '';

  const rawChannels = Array.isArray(obj.channels) ? obj.channels : ['headBody'];
  let channels = Array.from(
    new Set(rawChannels.filter((c): c is AnimatedGestureChannel => VALID_CHANNELS.has(c as AnimatedGestureChannel)))
  );
  if (channels.length === 0) channels = ['headBody'];

  const pupilsOk = hasSeparatePupils(caps, bundle.nodes);
  if (channels.includes('eyes') && caps.eyeStates.length === 0) {
    channels = channels.filter((c) => c !== 'eyes');
    notices.push('Se quitó el canal Ojos porque el personaje no tiene ojos.');
  }
  if (channels.includes('brows') && (!caps.hasBrows || caps.browStates.length === 0)) {
    channels = channels.filter((c) => c !== 'brows');
    notices.push('Se quitó el canal Cejas porque el personaje no tiene cejas.');
  }
  if (channels.includes('arms') && caps.armPosesRight.length === 0 && caps.armPosesLeft.length === 0) {
    channels = channels.filter((c) => c !== 'arms');
    notices.push('Se quitó el canal Brazos porque el personaje no tiene brazos.');
  }
  if (channels.length === 0) channels = ['headBody'];

  const mouthMode: AnimatedGestureMouthMode = VALID_MOUTH_MODES.has(
    obj.mouthMode as AnimatedGestureMouthMode
  )
    ? (obj.mouthMode as AnimatedGestureMouthMode)
    : channels.includes('mouth')
      ? 'silence_only'
      : 'none';
  const exitMode: AnimatedGestureExitMode = VALID_EXIT_MODES.has(
    obj.exitMode as AnimatedGestureExitMode
  )
    ? (obj.exitMode as AnimatedGestureExitMode)
    : 'return_to_base';
  const loopable = Boolean(obj.loopable);
  const defaultRepeats = clamp(
    typeof obj.defaultRepeats === 'number' && Number.isFinite(obj.defaultRepeats)
      ? Math.round(obj.defaultRepeats)
      : 1,
    1,
    6
  );

  const rawKfs = Array.isArray(obj.keyframes) ? obj.keyframes : [];
  if (rawKfs.length === 0) {
    return { ok: false, error: 'El gesto debe incluir al menos 1 pose clave.' };
  }
  if (rawKfs.length > MAX_ANIMATED_GESTURE_KEYFRAMES) {
    notices.push(`Se limitaron las poses clave a ${MAX_ANIMATED_GESTURE_KEYFRAMES}.`);
  }

  let usesPupils = false;
  const keyframes: AnimatedGestureKeyframe[] = rawKfs
    .slice(0, MAX_ANIMATED_GESTURE_KEYFRAMES)
    .map((entry, idx) => {
      const k = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
      const transition: AnimatedGestureTransition = VALID_TRANSITIONS.has(
        k.transition as AnimatedGestureTransition
      )
        ? (k.transition as AnimatedGestureTransition)
        : 'hold';
      const durationFrames = clamp(
        typeof k.durationFrames === 'number' && Number.isFinite(k.durationFrames)
          ? Math.round(k.durationFrames)
          : 4,
        1,
        48
      );
      const out: AnimatedGestureKeyframe = {
        id: `kf_${Date.now()}_${idx}`,
        label:
          typeof k.label === 'string' && k.label.trim()
            ? k.label.trim().slice(0, 32)
            : `Pose ${idx + 1}`,
        durationFrames,
        transition,
      };
      const optNum = (key: string, min: number, max: number) => {
        const val = k[key];
        if (typeof val === 'number' && Number.isFinite(val)) {
          return Number(clamp(val, min, max).toFixed(3));
        }
        return undefined;
      };
      const assignIfDef = <K extends keyof AnimatedGestureKeyframe>(
        key: K,
        val: AnimatedGestureKeyframe[K] | undefined
      ) => {
        if (val !== undefined) out[key] = val;
      };

      assignIfDef('headYawDelta', optNum('headYawDelta', -1, 1));
      assignIfDef('headPitchDelta', optNum('headPitchDelta', -1, 1));
      assignIfDef('headRollDelta', optNum('headRollDelta', -1, 1));
      assignIfDef('headDy', optNum('headDy', -28, 28));
      assignIfDef('bodyTurnDelta', optNum('bodyTurnDelta', -1, 1));
      assignIfDef('bodyPitchDelta', optNum('bodyPitchDelta', -1, 1));
      assignIfDef('bodyRollDelta', optNum('bodyRollDelta', -1, 1));
      assignIfDef('bodyDy', optNum('bodyDy', -22, 22));
      assignIfDef('browRyDelta', optNum('browRyDelta', -16, 16));
      assignIfDef('browLyDelta', optNum('browLyDelta', -16, 16));
      assignIfDef('browRrDelta', optNum('browRrDelta', -28, 28));
      assignIfDef('browLrDelta', optNum('browLrDelta', -28, 28));

      const gx = optNum('gxDelta', -12, 12);
      const gy = optNum('gyDelta', -12, 12);
      const dynamicPupils = Array.from(
        new Set(['auto', ...(caps.pupilTypes || []), 'Pupils', 'Narrow-Pupils', 'Wide-Pupils'])
      );
      if (pupilsOk) {
        if (gx !== undefined && Math.abs(gx) > 0.1) usesPupils = true;
        if (gy !== undefined && Math.abs(gy) > 0.1) usesPupils = true;
        assignIfDef('gxDelta', gx);
        assignIfDef('gyDelta', gy);
        if (typeof k.pupR === 'string') {
          const matchedPupR = findMatchingVariantToken(dynamicPupils, k.pupR);
          if (matchedPupR) {
            out.pupR = matchedPupR;
            if (matchedPupR !== 'auto') usesPupils = true;
          }
        }
        if (typeof k.pupL === 'string') {
          const matchedPupL = findMatchingVariantToken(dynamicPupils, k.pupL);
          if (matchedPupL) {
            out.pupL = matchedPupL;
            if (matchedPupL !== 'auto') usesPupils = true;
          }
        }
      } else if ((gx !== undefined && Math.abs(gx) > 0.1) || (gy !== undefined && Math.abs(gy) > 0.1)) {
        notices.push('Se omitió el movimiento de pupila porque este personaje no tiene pupilas separadas.');
      }

      if (typeof k.tears === 'string') {
        if (
          k.tears === 'none' ||
          (k.tears === 'small' && caps.hasSmallTears !== false) ||
          (k.tears === 'big' && caps.hasBigTears !== false)
        ) {
          out.tears = k.tears as TearLevel;
        } else if (k.tears === 'big' && caps.hasSmallTears) {
          out.tears = 'small';
          notices.push('Lágrimas "big" sustituidas por "small" según las capas del rig.');
        } else if (k.tears === 'small' && caps.hasBigTears) {
          out.tears = 'big';
          notices.push('Lágrimas "small" sustituidas por "big" según las capas del rig.');
        }
      }

      if (k.reactions && typeof k.reactions === 'object' && !Array.isArray(k.reactions)) {
        const reactionSet = new Set<string>(caps.reactions || []);
        const cleanReactions: Partial<Record<ReactionFlag, boolean>> = {};
        for (const [rk, rv] of Object.entries(k.reactions as Record<string, unknown>)) {
          if (reactionSet.has(rk) && typeof rv === 'boolean') {
            cleanReactions[rk as ReactionFlag] = rv;
          }
        }
        if (Object.keys(cleanReactions).length > 0) {
          out.reactions = cleanReactions;
        }
      }

      assignIfDef('headSquashX', optNum('headSquashX', 0.82, 1.18));
      assignIfDef('headSquashY', optNum('headSquashY', 0.82, 1.18));
      assignIfDef('bodySquashX', optNum('bodySquashX', 0.85, 1.15));
      assignIfDef('bodySquashY', optNum('bodySquashY', 0.85, 1.15));
      if (k.impactInvert === true) out.impactInvert = true;
      assignIfDef('camShake', optNum('camShake', 0, 12));

      if (typeof k.eyeR === 'string' && k.eyeR.trim() && caps.eyeStates.length) {
        const res =
          findMatchingEyeVariant(caps.eyeStates, k.eyeR.trim()) ??
          resolveEyeForBundle(caps, k.eyeR.trim());
        if (!findMatchingEyeVariant(caps.eyeStates, k.eyeR.trim())) {
          notices.push(`Ojo "${k.eyeR}" sustituido por "${res}".`);
        }
        out.eyeR = res as EyeState;
      }
      if (typeof k.eyeL === 'string' && k.eyeL.trim() && caps.eyeStates.length) {
        const res =
          findMatchingEyeVariant(caps.eyeStates, k.eyeL.trim()) ??
          resolveEyeForBundle(caps, k.eyeL.trim());
        out.eyeL = res as EyeState;
      }
      if (typeof k.browR === 'string' && k.browR.trim() && caps.browStates.length) {
        out.browR = resolveBrowForBundle(caps, k.browR.trim()) as BrowState;
      }
      if (typeof k.browL === 'string' && k.browL.trim() && caps.browStates.length) {
        out.browL = resolveBrowForBundle(caps, k.browL.trim()) as BrowState;
      }
      if (typeof k.mouthChart === 'string' && k.mouthChart.trim() && caps.mouthCharts.length) {
        const matched = caps.mouthCharts.find((c) => matchesToken(k.mouthChart as string, [c]));
        if (matched) out.mouthChart = matched as MouthChartId;
      }
      if (typeof k.restMouth === 'string' && k.restMouth.trim() && caps.restingMouths.length) {
        out.restMouth = resolveRestMouthForBundle(caps, k.restMouth.trim());
      }
      if (VALID_ARM_INTENTS.has(k.armIntentR as StandardArmIntent)) {
        out.armIntentR = k.armIntentR as StandardArmIntent;
      }
      if (VALID_ARM_INTENTS.has(k.armIntentL as StandardArmIntent)) {
        out.armIntentL = k.armIntentL as StandardArmIntent;
      }
      return out;
    });

  const slug = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 28);

  const preset: AnimatedGesturePreset = {
    id: `ag_${slug || 'gesto'}_${Date.now().toString(36)}`,
    name,
    category,
    description,
    isBuiltIn: false,
    channels,
    mouthMode,
    exitMode,
    loopable,
    defaultRepeats,
    requires: {
      ...(usesPupils ? { requireSeparatePupils: true, requireEyes: true } : {}),
      ...(channels.includes('eyes') ? { requireEyes: true } : {}),
      ...(channels.includes('brows') ? { requireBrows: true } : {}),
      ...(channels.includes('mouth') ? { requireMouth: true } : {}),
      ...(channels.includes('arms') ? { requireArms: true } : {}),
    },
    keyframes,
  };

  return { ok: true, preset, notices: Array.from(new Set(notices)) };
}

// ---------------------------------------------------------------------------
// Storage (built-ins merged with user-created presets)
// ---------------------------------------------------------------------------

export function loadAnimatedGestureLibrary(): AnimatedGesturePreset[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [...DEFAULT_ANIMATED_GESTURES];
  }
  try {
    const raw = window.localStorage.getItem(ANIMATED_GESTURES_STORAGE_KEY);
    if (!raw) return [...DEFAULT_ANIMATED_GESTURES];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_ANIMATED_GESTURES];
    const builtInIds = new Set(DEFAULT_ANIMATED_GESTURES.map((g) => g.id));
    const customOnly = parsed.filter(
      (g): g is AnimatedGesturePreset =>
        Boolean(g && typeof g === 'object' && typeof g.id === 'string' && !builtInIds.has(g.id) && Array.isArray(g.keyframes) && g.keyframes.length > 0)
    );
    return [...DEFAULT_ANIMATED_GESTURES, ...customOnly];
  } catch {
    return [...DEFAULT_ANIMATED_GESTURES];
  }
}

export function saveAnimatedGestureLibrary(presets: AnimatedGesturePreset[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const customOnly = presets.filter((p) => !p.isBuiltIn);
    window.localStorage.setItem(ANIMATED_GESTURES_STORAGE_KEY, JSON.stringify(customOnly));
  } catch {
    // ignore quota errors
  }
}
