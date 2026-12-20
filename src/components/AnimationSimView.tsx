import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  getAvailableAnglesFromCapabilities,
  resolveArmPoseForIntent,
  resolveBrowForBundle,
  resolveEyeForBundle,
  resolveRestMouthForBundle,
  resolveSplitArmPoseId,
} from '../rig/armResolver';
import { DEFAULT_EXPRESSION } from '../rig/defaultProfiles';
import { getCameraViewsForBundle, paintRigStage } from '../rig/renderer';
import { computeArmSmearOverride } from '../rig/limitedAnimation';
import type {
  ArmPoseCode,
  CameraViewId,
  ExpressionState,
  HeadAngle,
  RigAssetBundle,
  RigCapabilities,
  RigPoseProfile,
} from '../types/rig';

export type SimId =
  | 'nod'
  | 'shake'
  | 'turnaround'
  | 'inverted34'
  | 'armSmear'
  | 'breathing'
  | 'impactPop';

interface AnimationSimViewProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  baseExpr: ExpressionState;
}

interface SimMeta {
  id: SimId;
  title: string;
  subtitle: string;
  totalFrames: number;
  defaultView: CameraViewId;
  principle: string;
}

const FPS = 24;

const SIMULATIONS: SimMeta[] = [
  {
    id: 'armSmear',
    title: 'Alzar Brazo con Smear Frame (0° → 45° → 75°)',
    subtitle: 'Smear direccional en pose intermedia + estela fantasma + overshoot en hombro',
    totalFrames: 36,
    defaultView: 'full',
    principle:
      'Economía anime: con solo 3 dibujos de brazo (0°, 45°, 75°), la pose intermedia de 45° se estira (+9% Y, −9% X) y rota desde el hombro dejando estela fantasma de la pose previa antes de rebasar (+5°) y asentar en 75°.',
  },
  {
    id: 'impactPop',
    title: 'Acento Explosivo + Impact Frame (Trigger)',
    subtitle: 'Anticipación en squash, salto de pose con 2 cuadros de impacto, vibración y resorte',
    totalFrames: 40,
    defaultView: 'bust',
    principle:
      'Estilo Studio Trigger / animación limitada de alto contraste: compresión previa (squash conservando volumen), disparo a pose clave con 2 cuadros de alto contraste en blanco/negro + sacudida de cámara y amortiguación elástica en el cabello.',
  },
  {
    id: 'breathing',
    title: 'Respiración Orgánica y Espera Viva (Bind)',
    subtitle: 'Micro-movimientos humanos en pausas: pecho, hombros, parpadeo y lag de cabello',
    totalFrames: 72,
    defaultView: 'bust',
    principle:
      'Para evitar el efecto "muñeco congelado" en animación limitada (en 2s/3s), el torso expande suavemente en Y/X, la cabeza baja 1–2 frames después por inercia cervical y el cabello sigue con un resorte amortiguado continuo.',
  },
  {
    id: 'nod',
    title: 'Asentir con la Cabeza ("Sí")',
    subtitle: 'Anticipación arriba + caída firme a +1 Pitch + retraso de cabello',
    totalFrames: 36,
    defaultView: 'bust',
    principle:
      'Sube brevemente en anticipación (f0–f6), cae firme al extremo +1 de Pitch con ligera inclinación del torso (f7–f15), rebota por inercia (f16–f23) y asienta en 0 mientras el pelo llega 3 cuadros después.',
  },
  {
    id: 'shake',
    title: 'Negar con la Cabeza ("No")',
    subtitle: 'Oscilación amortiguada en Yaw + arco del cuello y lag horizontal',
    totalFrames: 42,
    defaultView: 'bust',
    principle:
      'Giro alternado en Yaw (+0.92 → −0.88 → +0.45 → −0.16 → 0) con ligera caída vertical al cruzar el centro y arrastre elástico contrario en el cabello.',
  },
  {
    id: 'turnaround',
    title: 'Giro de Cabeza y Cuerpo (3/4 ↔ Frontal)',
    subtitle: 'Transición entre vistas discretas oculta con parpadeo (o 360° si PSD lo incluye)',
    totalFrames: 48,
    defaultView: 'full',
    principle:
      'Usa tu pose clave +1 de 3/4 para acercarse al centro, dispara un parpadeo estratégico justo sobre el cambio de dibujo base (ocultando el salto) y asienta con apoyo de torso, sombra y piernas.',
  },
  {
    id: 'inverted34',
    title: 'Pose 3/4 Invertido (Lunar Preservado)',
    subtitle: 'Giro 3/4 Izq → Frontal 0 → 3/4 Der manteniendo el lunar en su mejilla izquierda',
    totalFrames: 48,
    defaultView: 'bust',
    principle:
      'Reutiliza las capas de 3/4 volteadas para mirar hacia su derecha, pero desacopla el lunar anatómico para fijarlo en su mejilla izquierda real (ahora la mejilla lejana bajo el ojo lejano).',
  },
];

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeInOutCubic(t: number): number {
  const u = clamp01(t);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const u = clamp01(t);
  return 1 - Math.pow(1 - u, 3);
}

function keySpline(f: number, keys: Array<{ f: number; v: number }>): number {
  if (f <= keys[0].f) return keys[0].v;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (f >= a.f && f <= b.f) {
      const span = Math.max(1e-5, b.f - a.f);
      const t = easeInOutCubic((f - a.f) / span);
      return lerp(a.v, b.v, t);
    }
  }
  return keys[keys.length - 1].v;
}

interface SimEvalOptions {
  includeBodyTurn: boolean;
  useFull360IfAvailable: boolean;
  preserveMoleSide: boolean;
  smearArmSide: 'Right' | 'Left';
  enableSmear: boolean;
  enableGhostTrail: boolean;
  enableSquashStretch: boolean;
  enableImpactFrame: boolean;
  shadowFollow: boolean;
  enableBreathing: boolean;
  has360Views: boolean;
  hasSplitArm: boolean;
  capabilities: RigCapabilities;
}

interface SimFrameResult {
  expr: ExpressionState;
  phaseLabel: string;
  phaseTip: string;
}

function applySecondaryLife(
  state: ExpressionState,
  f: number,
  opts: SimEvalOptions
): ExpressionState {
  if (!opts.enableBreathing) return state;
  const phase = (f / FPS) * Math.PI * 1.1; // ~1.8s breathing cycle
  const breath = Math.sin(phase);
  const breathLag = Math.sin(phase - 0.55);
  return {
    ...state,
    bodyDy: (state.bodyDy || 0) - breath * 1.4,
    headDy: (state.headDy || 0) - breathLag * 1.2,
    hairY: (state.hairY || 0) + breathLag * 0.22,
    cloakY: (state.cloakY || 0) + breathLag * 0.35,
    bodySquashX: (state.bodySquashX ?? 1) * (1 - breath * 0.005),
    bodySquashY: (state.bodySquashY ?? 1) * (1 + breath * 0.007),
  };
}

function evaluateSimFrame(
  simId: SimId,
  f: number,
  base: ExpressionState,
  opts: SimEvalOptions
): SimFrameResult {
  const caps = opts.capabilities;
  const availableAngles = getAvailableAnglesFromCapabilities(caps);
  const pickAng = (preferred: HeadAngle): HeadAngle =>
    availableAngles.includes(preferred) ? preferred : availableAngles[0];
  const pickedAng = pickAng(base.ang);
  const rArm = (
    intent: 'rest' | 'palm' | 'point' | 'waist' | 'split',
    view: HeadAngle = pickedAng
  ): ArmPoseCode => resolveArmPoseForIntent(caps, 'Right', intent, undefined, view);
  const lArm = (
    intent: 'rest' | 'palm' | 'point' | 'waist' | 'split',
    view: HeadAngle = pickedAng
  ): ArmPoseCode => resolveArmPoseForIntent(caps, 'Left', intent, undefined, view);
  const eye = (st: string) => resolveEyeForBundle(caps, st);
  const brow = (st: string) => resolveBrowForBundle(caps, st);
  const restM = (st: string) => resolveRestMouthForBundle(caps, st);

  const cleanBase: ExpressionState = {
    ...DEFAULT_EXPRESSION,
    ...base,
    ang: pickedAng,
    armR: resolveArmPoseForIntent(caps, 'Right', 'rest', base.armR, pickedAng),
    armL: resolveArmPoseForIntent(caps, 'Left', 'rest', base.armL, pickedAng),
    yaw: 0,
    pitch: 0,
    bodyTurn: 0,
    neck: 0,
    hairX: 0,
    hairY: 0,
    headDx: 0,
    headDy: 0,
    bodyDy: 0,
    hairDy: 0,
    cloakX: 0,
    cloakY: 0,
    bodySquashX: 1,
    bodySquashY: 1,
    headSquashX: 1,
    headSquashY: 1,
    impactInvert: false,
    impactFlash: 0,
    camShakeX: 0,
    camShakeY: 0,
    flipX: false,
    preserveMoleSide: opts.preserveMoleSide,
    shadowFollow: opts.shadowFollow,
    armOverrideR: undefined,
    armOverrideL: undefined,
  };

  if (simId === 'breathing') {
    const t = (f / 72) * Math.PI * 2;
    const b = Math.sin(t);
    const b2 = Math.sin(t - 0.6);
    const hairSway = Math.sin(t - 0.9);
    let eyeR = cleanBase.eyeR;
    let eyeL = cleanBase.eyeL;
    if (f === 44 || f === 48) {
      eyeR = eye('Upper-Closed');
      eyeL = eye('Upper-Closed');
    } else if (f >= 45 && f <= 47) {
      eyeR = eye('Closed');
      eyeL = eye('Closed');
    }

    const phaseLabel =
      b > 0.2
        ? 'Inhalación (expansión suave de torso)'
        : f >= 44 && f <= 48
          ? 'Parpadeo orgánico intermedio'
          : 'Exhalación (asentamiento + lag de cabello)';

    return {
      expr: {
        ...cleanBase,
        pitch: -b2 * 0.08,
        bodyDy: -b * 2.2,
        headDy: -b2 * 2.0,
        bodySquashY: 1 + b * 0.011,
        bodySquashX: 1 - b * 0.008,
        hairY: hairSway * 0.45,
        hairX: Math.cos(t * 0.5) * 0.16,
        cloakY: hairSway * 0.55,
        eyeR,
        eyeL,
        armOverrideR: { rotDeg: b2 * 1.4 },
        armOverrideL: { rotDeg: -b2 * 1.4 },
      },
      phaseLabel,
      phaseTip: `Respiración ${(b * 100).toFixed(0)}% · Lag pelo ${hairSway.toFixed(2)}`,
    };
  }

  if (simId === 'impactPop') {
    // Anticipación (0..8) -> Pop explosivo + Impact Frame (9..14) -> Rebote (15..28) -> Hold (29..40)
    const isImpact = opts.enableImpactFrame && (f === 9 || f === 10);
    let pitch = 0;
    let yaw = 0;
    let bodyDy = 0;
    let headDy = 0;
    let bodySquashX = 1;
    let bodySquashY = 1;
    let headSquashX = 1;
    let headSquashY = 1;
    let hairY = 0;
    let hairX = 0;
    let armR: ArmPoseCode = rArm('rest');
    let armL: ArmPoseCode = lArm('rest');
    let rotR = 0;
    let ghostPose: ArmPoseCode | undefined;
    let ghostAlpha = 0;
    let eyeR = cleanBase.eyeR;
    let eyeL = cleanBase.eyeL;
    let browR = cleanBase.browR;
    let browL = cleanBase.browL;
    let mouthMode = cleanBase.mouthMode;
    let rest = cleanBase.rest;
    let shakeX = 0;
    let shakeY = 0;
    let phaseLabel = '';

    if (f < 9) {
      const t = easeInOutCubic(f / 8);
      pitch = lerp(0, 0.72, t);
      yaw = lerp(0, -0.32, t);
      bodyDy = 6 * t;
      headDy = 5 * t;
      if (opts.enableSquashStretch) {
        bodySquashY = lerp(1, 0.94, t);
        bodySquashX = lerp(1, 1.06, t);
        headSquashY = lerp(1, 0.95, t);
        headSquashX = lerp(1, 1.05, t);
      }
      armR = rArm('rest');
      rotR = -7 * t;
      hairY = -0.35 * t;
      eyeR = eye('Tight-Closed');
      eyeL = eye('Tight-Closed');
      browR = brow('Downward');
      browL = brow('Downward');
      phaseLabel = opts.enableSquashStretch
        ? 'Anticipación comprimida (Squash conservando volumen)'
        : 'Anticipación hacia pose de salida';
    } else if (f < 15) {
      const t = (f - 9) / 6;
      pitch = lerp(0.4, -0.55, easeOutCubic(t));
      yaw = lerp(-0.2, 0.55, easeOutCubic(t));
      bodyDy = lerp(3, -5, easeOutCubic(t));
      headDy = lerp(2, -4, easeOutCubic(t));
      if (opts.enableSquashStretch) {
        const stretch = f <= 11 ? 1.06 : lerp(1.05, 1.0, (f - 11) / 3);
        bodySquashY = stretch;
        bodySquashX = 1 / stretch;
        headSquashY = stretch;
        headSquashX = 1 / stretch;
      }
      armR = f < 11 ? rArm('palm') : rArm('point');
      armL = lArm('waist');
      rotR = f < 11 ? -14 : 6;
      ghostPose = f < 11 ? rArm('rest') : rArm('palm');
      ghostAlpha = opts.enableGhostTrail ? 0.34 : 0;
      hairY = 1.0;
      hairX = -0.85;
      eyeR = eye('Wide-Open');
      eyeL = eye('Wide-Open');
      browR = brow('Raised');
      browL = brow('Raised');
      rest = restM('Open-Jaw-Drop');
      mouthMode = 'rest';
      if (opts.enableImpactFrame && f <= 12) {
        shakeX = (f % 2 === 0 ? 1 : -1) * (13 - f) * 3.5;
        shakeY = (f % 2 === 0 ? -1 : 1) * (13 - f) * 2.5;
      }
      phaseLabel = isImpact
        ? `Impact Frame (alto contraste B/N${opts.enableGhostTrail ? ' + estela' : ''})`
        : 'Estallido a pose heroica';
    } else if (f < 28) {
      const t = (f - 15) / 13;
      const damp = Math.cos(t * Math.PI * 1.5) * (1 - t);
      pitch = -0.2 * (1 - t);
      yaw = 0.25 + 0.12 * damp;
      bodyDy = -2 * (1 - t) + Math.abs(damp) * 2;
      hairY = damp * 0.9;
      hairX = -damp * 0.8;
      armR = rArm('point');
      armL = lArm('waist');
      rotR = damp * 5;
      eyeR = eye('Open');
      eyeL = eye('Open');
      browR = brow('Raised');
      browL = brow('Raised');
      rest = restM('Smirk');
      phaseLabel = 'Overshoot y amortiguación de cabello en resorte';
    } else {
      yaw = 0.2;
      pitch = -0.1;
      armR = rArm('point');
      armL = lArm('waist');
      browR = brow('Raised');
      rest = restM('Smirk');
      phaseLabel = 'Lectura limpia de pose heroica';
    }

    return {
      expr: applySecondaryLife(
        {
          ...cleanBase,
          yaw,
          pitch,
          bodyDy,
          headDy,
          bodySquashX,
          bodySquashY,
          headSquashX,
          headSquashY,
          hairX,
          hairY,
          cloakX: hairX * 1.3,
          cloakY: hairY * 1.2,
          armR,
          armL,
          armOverrideR: {
            rotDeg: rotR,
            scaleY: f >= 9 && f <= 11 && opts.enableSmear ? 1.09 : 1,
            scaleX: f >= 9 && f <= 11 && opts.enableSmear ? 0.92 : 1,
            ghostPose,
            ghostAlpha,
          },
          eyeR,
          eyeL,
          browR,
          browL,
          mouthMode,
          rest,
          impactInvert: isImpact,
          impactFlash: opts.enableImpactFrame && f === 11 ? 0.35 : 0,
          camShakeX: shakeX,
          camShakeY: shakeY,
        },
        f,
        opts
      ),
      phaseLabel,
      phaseTip: `Squash ${(bodySquashY * 100).toFixed(0)}% · Sacudida (${shakeX.toFixed(0)}, ${shakeY.toFixed(0)})`,
    };
  }

  if (simId === 'nod') {
    const pitchKeys = [
      { f: 0, v: 0 },
      { f: 5, v: -0.26 },
      { f: 12, v: 1.0 },
      { f: 19, v: -0.2 },
      { f: 26, v: 0.34 },
      { f: 34, v: 0 },
      { f: 36, v: 0 },
    ];
    const pitch = keySpline(f, pitchKeys);
    const hairPitchLag = keySpline(Math.max(0, f - 3), pitchKeys);
    const bodyLag = keySpline(Math.max(0, f - 1.5), pitchKeys);

    let eyeR = cleanBase.eyeR;
    let eyeL = cleanBase.eyeL;
    if (f >= 9 && f <= 12) {
      eyeR = 'Narrowed';
      eyeL = 'Narrowed';
    }

    const headSqY = opts.enableSquashStretch ? 1 - Math.max(0, pitch) * 0.025 : 1;
    const phaseLabel =
      f < 6
        ? 'Anticipación (sube ligeramente)'
        : f < 13
          ? 'Acción principal (caída a +1 Pitch)'
          : f < 21
            ? 'Follow-through (rebote elástico)'
            : 'Asentamiento + pelo retrasado 3f';

    return {
      expr: applySecondaryLife(
        {
          ...cleanBase,
          pitch,
          headDy: pitch * 6,
          headSquashY: headSqY,
          headSquashX: 1 / headSqY,
          hairY: hairPitchLag * 1.15,
          hairDy: (hairPitchLag - pitch) * 7,
          cloakY: hairPitchLag * 0.9,
          bodyDy: Math.max(0, bodyLag) * 3.5,
          eyeR,
          eyeL,
        },
        f,
        opts
      ),
      phaseLabel,
      phaseTip: `Pitch ${pitch >= 0 ? '+' : ''}${pitch.toFixed(2)} · Pelo lag ${(hairPitchLag - pitch).toFixed(2)}`,
    };
  }

  if (simId === 'shake') {
    const yawKeys = [
      { f: 0, v: 0 },
      { f: 4, v: -0.18 },
      { f: 11, v: 0.92 },
      { f: 19, v: -0.88 },
      { f: 27, v: 0.45 },
      { f: 34, v: -0.16 },
      { f: 40, v: 0 },
      { f: 42, v: 0 },
    ];
    const yaw = keySpline(f, yawKeys);
    const hairLagYaw = keySpline(Math.max(0, f - 2.8), yawKeys);
    const speedFactor = Math.abs(yaw - keySpline(Math.max(0, f - 1), yawKeys));
    const arcDrop = Math.min(3.5, speedFactor * 9);

    const phaseLabel =
      f < 5
        ? 'Anticipación lateral'
        : f < 21
          ? 'Oscilación amplia (+0.92 ↔ −0.88)'
          : f < 35
            ? 'Amortiguación y arcos'
            : 'Asentamiento en 0';

    return {
      expr: applySecondaryLife(
        {
          ...cleanBase,
          yaw,
          neck: yaw * 0.25,
          headDy: arcDrop,
          hairX: (hairLagYaw - yaw) * 1.4,
          cloakX: (hairLagYaw - yaw) * 1.1,
          browR: brow('Downward'),
          browL: brow('Downward'),
          mouthMode: 'rest',
          rest: restM('Neutral'),
        },
        f,
        opts
      ),
      phaseLabel,
      phaseTip: `Yaw ${yaw >= 0 ? '+' : ''}${yaw.toFixed(2)} · Arrastre pelo ${(hairLagYaw - yaw).toFixed(2)}`,
    };
  }

  if (simId === 'turnaround') {
    if (opts.has360Views && opts.useFull360IfAvailable) {
      // Full 360 turnaround: fr -> q3 -> profile -> back34 -> back0 -> q3 (flipped) -> fr
      const seg = Math.floor((f / 48) * 5);
      const angles: HeadAngle[] = ['fr', 'q3', 'profile', 'back34', 'back0'];
      const ang = angles[Math.min(4, seg)];
      const localT = ((f / 48) * 5) % 1;
      const yaw = lerp(-0.4, 0.4, easeInOutCubic(localT));
      return {
        expr: applySecondaryLife(
          {
            ...cleanBase,
            ang,
            yaw,
            bodyTurn: opts.includeBodyTurn ? yaw * 0.8 : 0,
            legsMode: ang === 'fr' || ang === 'back0' ? 'front' : 'side',
          },
          f,
          opts
        ),
        phaseLabel: `Turnaround 360° · Vista ${ang}`,
        phaseTip: `Paso ${seg + 1}/5 · Yaw ${yaw.toFixed(2)}`,
      };
    }

    const isFront = f >= 23;
    let yaw = 0;
    let bodyTurn = 0;
    let eyeR = cleanBase.eyeR;
    let eyeL = cleanBase.eyeL;
    let hairX = 0;

    if (!isFront) {
      yaw = keySpline(f, [
        { f: 0, v: 0 },
        { f: 6, v: -0.24 },
        { f: 22, v: 1.0 },
      ]);
      const hairLag = keySpline(Math.max(0, f - 2), [
        { f: 0, v: 0 },
        { f: 6, v: -0.24 },
        { f: 22, v: 1.0 },
      ]);
      hairX = (hairLag - yaw) * 1.25;
      bodyTurn = opts.includeBodyTurn ? clamp01((f - 6) / 16) * 0.85 : 0;
    } else {
      yaw = keySpline(f, [
        { f: 23, v: -0.62 },
        { f: 34, v: 0.14 },
        { f: 42, v: 0 },
        { f: 48, v: 0 },
      ]);
      const hairLag = keySpline(Math.max(23, f - 2.5), [
        { f: 23, v: -0.62 },
        { f: 34, v: 0.14 },
        { f: 42, v: 0 },
        { f: 48, v: 0 },
      ]);
      hairX = (hairLag - yaw) * 1.2;
      bodyTurn = opts.includeBodyTurn
        ? keySpline(f, [
            { f: 23, v: -0.5 },
            { f: 36, v: 0.08 },
            { f: 44, v: 0 },
          ])
        : 0;
    }

    const crossBell = Math.exp(-Math.pow((f - 23) / 4.5, 2));
    if (f === 21 || f === 25) {
      eyeR = 'Upper-Closed';
      eyeL = 'Upper-Closed';
    } else if (f >= 22 && f <= 24) {
      eyeR = 'Closed';
      eyeL = 'Closed';
    }

    const phaseLabel =
      f < 7
        ? 'Anticipación en 3/4'
        : f < 21
          ? 'Empuje cilíndrico a pose +1'
          : f <= 25
            ? 'Parpadeo de cruce (cambia a Frontal 0)'
            : f < 36
              ? 'Entrada en Frontal 0 + overshoot'
              : 'Asentamiento frontal completo';

    const tsh = opts.includeBodyTurn
      ? isFront
        ? lerp(10, 0, easeOutCubic((f - 23) / 14))
        : lerp(2, 16, easeInOutCubic(Math.max(0, f - 4) / 18))
      : null;

    return {
      expr: applySecondaryLife(
        {
          ...cleanBase,
          ang: pickAng(isFront ? 'fr' : 'q3'),
          yaw,
          bodyTurn,
          headDy: crossBell * 4.5,
          bodyDy: opts.includeBodyTurn ? crossBell * 3 : 0,
          hairX,
          cloakX: hairX * 0.9,
          eyeR: eye(eyeR),
          eyeL: eye(eyeL),
          legsMode: opts.includeBodyTurn ? (isFront ? 'front' : 'side') : cleanBase.legsMode,
          armR: opts.includeBodyTurn
            ? isFront
              ? rArm('rest', pickAng('fr'))
              : rArm('point', pickAng('q3'))
            : cleanBase.armR,
          armL: opts.includeBodyTurn
            ? isFront
              ? lArm('rest', pickAng('fr'))
              : lArm('palm', pickAng('q3'))
            : cleanBase.armL,
          tsh,
        },
        f,
        opts
      ),
      phaseLabel,
      phaseTip: `${isFront ? 'Vista: Frontal 0' : 'Vista: 3/4'} · Yaw ${yaw >= 0 ? '+' : ''}${yaw.toFixed(2)}`,
    };
  }

  if (simId === 'inverted34') {
    let ang: HeadAngle = 'q3';
    let flipX = false;
    let yaw = 0;
    let bodyTurn = 0;
    let eyeR = cleanBase.eyeR;
    let eyeL = cleanBase.eyeL;

    if (f < 15) {
      ang = 'q3';
      flipX = false;
      yaw = keySpline(f, [
        { f: 0, v: 0 },
        { f: 14, v: 1.0 },
      ]);
      bodyTurn = lerp(0, 0.75, easeInOutCubic(f / 14));
    } else if (f < 30) {
      ang = 'fr';
      flipX = false;
      yaw = keySpline(f, [
        { f: 15, v: -0.6 },
        { f: 22, v: 0 },
        { f: 29, v: 0.65 },
      ]);
      bodyTurn = lerp(-0.4, 0.45, (f - 15) / 14);
    } else {
      ang = 'q3';
      flipX = true;
      yaw = keySpline(f, [
        { f: 30, v: 0.78 },
        { f: 40, v: -0.1 },
        { f: 48, v: 0 },
      ]);
      bodyTurn = keySpline(f, [
        { f: 30, v: 0.6 },
        { f: 41, v: 0 },
        { f: 48, v: 0 },
      ]);
    }

    if (f === 14 || f === 16 || f === 29 || f === 31) {
      eyeR = eye('Upper-Closed');
      eyeL = eye('Upper-Closed');
    } else if (f === 15 || f === 30) {
      eyeR = eye('Closed');
      eyeL = eye('Closed');
    }

    const phaseLabel =
      f < 15
        ? '3/4 Izquierda (pose original)'
        : f < 30
          ? 'Paso por Frontal 0 (lunar en mejilla izq)'
          : '3/4 Invertido (mirando der · lunar conservado en izq)';

    return {
      expr: applySecondaryLife(
        {
          ...cleanBase,
          ang: pickAng(ang),
          flipX,
          preserveMoleSide: opts.preserveMoleSide,
          yaw,
          bodyTurn,
          eyeR,
          eyeL,
          legsMode: ang === 'fr' ? 'front' : 'side',
          armR: ang === 'fr' ? rArm('rest', pickAng('fr')) : rArm('palm', pickAng(ang)),
          armL: ang === 'fr' ? lArm('rest', pickAng('fr')) : lArm('rest', pickAng(ang)),
        },
        f,
        opts
      ),
      phaseLabel,
      phaseTip: flipX
        ? opts.preserveMoleSide
          ? 'Espejado anatómico: lunar en mejilla izquierda real'
          : 'Espejado plano: lunar volteado por error a mejilla derecha'
        : `Vista ${ang === 'fr' ? 'Frontal 0' : '3/4 Original'}`,
    };
  }

  // 'armSmear' — Supports both 3-pose limited-2D smears AND split elbow/forearm smears when present in PSD!
  const isRight = opts.smearArmSide === 'Right';
  const sideKey = isRight ? 'Right' : 'Left';
  const splitPoseId = opts.hasSplitArm ? resolveSplitArmPoseId(caps, sideKey) : null;
  const restPose: ArmPoseCode = splitPoseId
    ? splitPoseId
    : isRight
      ? rArm('rest')
      : lArm('rest');
  const midPose: ArmPoseCode = splitPoseId
    ? splitPoseId
    : isRight
      ? rArm('palm')
      : lArm('palm');
  const targetPose: ArmPoseCode = splitPoseId
    ? splitPoseId
    : isRight
      ? rArm('point')
      : lArm('waist');
  const dir = isRight ? 1 : -1;

  let activePose: ArmPoseCode = restPose;
  let rotDeg = 0;
  let forearmRotDeg = 0;
  let scaleX = 1;
  let scaleY = 1;
  let ghostPose: ArmPoseCode | undefined;
  let ghostAlpha = 0;
  let bodyDy = 0;
  let headDy = 0;
  let pitch = 0;
  let phaseLabel = '';
  let impactFlash = 0;

  if (f < 8) {
    const t = easeInOutCubic(f / 7);
    activePose = restPose;
    rotDeg = -5 * dir * Math.sin(t * Math.PI * 0.7);
    forearmRotDeg = opts.hasSplitArm ? -12 * dir * t : 0;
    bodyDy = 2 * t;
    headDy = 2.5 * t;
    pitch = 0.12 * t;
    phaseLabel = 'Anticipación (el brazo carga −5° hacia atrás)';
  } else if (f < 13) {
    const t = (f - 8) / 5;
    if (opts.enableSmear) {
      activePose = midPose;
      const smearOv = computeArmSmearOverride({
        dir,
        progress: t,
        isSplit: opts.hasSplitArm,
        enableSmear: true,
        enableGhostTrail: opts.enableGhostTrail,
        ghostPose: restPose,
      });
      rotDeg = smearOv.rotDeg ?? 0;
      forearmRotDeg = smearOv.forearmRotDeg ?? 0;
      scaleY = smearOv.scaleY ?? 1.09;
      scaleX = smearOv.scaleX ?? 0.91;
      ghostPose = smearOv.ghostPose;
      ghostAlpha = smearOv.ghostAlpha ?? 0;
      phaseLabel = opts.enableGhostTrail
        ? 'Smear Frame (pose 45° estirada + estela de 0°)'
        : 'Smear Frame limpio (pose 45° estirada, sin estela)';
    } else {
      activePose = t < 0.5 ? restPose : midPose;
      rotDeg = t < 0.5 ? lerp(0, 22 * dir, t * 2) : lerp(-20 * dir, 0, (t - 0.5) * 2);
      forearmRotDeg = opts.hasSplitArm ? lerp(0, -18 * dir, t) : 0;
      ghostPose = opts.enableGhostTrail ? restPose : undefined;
      ghostAlpha = opts.enableGhostTrail ? 0.28 * (1 - t * 0.4) : 0;
      phaseLabel = opts.enableGhostTrail
        ? 'Pivote directo en hombro + estela fantasma'
        : 'Pivote directo en hombro (sin smear ni estela)';
    }
    bodyDy = lerp(2, -2, t);
    headDy = lerp(2.5, -2.5, t);
    pitch = lerp(0.12, -0.1, t);
  } else if (f < 17) {
    const t = (f - 13) / 4;
    if (opts.enableSmear) {
      activePose = targetPose;
      rotDeg = opts.hasSplitArm ? lerp(38 * dir, 64 * dir, t) : lerp(-14 * dir, 6.5 * dir, t);
      forearmRotDeg = opts.hasSplitArm ? lerp(-32 * dir, -52 * dir, t) : 0;
      scaleY = lerp(1.06, 0.98, t);
      scaleX = lerp(0.94, 1.02, t);
      ghostPose = opts.enableGhostTrail ? midPose : undefined;
      ghostAlpha = opts.enableGhostTrail ? 0.28 * (1 - t) : 0;
      if (opts.enableImpactFrame && f === 16) impactFlash = 0.22;
      phaseLabel = opts.enableGhostTrail
        ? 'Cruce rápido a 75° (estela de 45° + rebote)'
        : 'Cruce rápido a 75° (smear limpio)';
    } else {
      activePose = targetPose;
      rotDeg = lerp(-18 * dir, 4 * dir, t);
      ghostPose = opts.enableGhostTrail ? midPose : undefined;
      ghostAlpha = opts.enableGhostTrail ? 0.24 * (1 - t) : 0;
      if (opts.enableImpactFrame && f === 16) impactFlash = 0.22;
      phaseLabel = 'Entrada a pose clave 75°';
    }
    bodyDy = lerp(-2, -1.5, t);
    headDy = lerp(-2.5, -1, t);
    pitch = -0.08;
  } else if (f < 25) {
    const t = (f - 17) / 8;
    activePose = targetPose;
    const damp = Math.sin(t * Math.PI * 1.3) * (1 - t);
    rotDeg = (opts.hasSplitArm ? 60 * dir : 0) + 5 * dir * damp;
    forearmRotDeg = opts.hasSplitArm ? -45 * dir + 8 * dir * damp : 0;
    bodyDy = -1.5 * (1 - t);
    headDy = -1 * (1 - t);
    pitch = -0.08 * (1 - t);
    phaseLabel = 'Overshoot (+5°) y asentamiento en 75°';
  } else {
    activePose = targetPose;
    rotDeg = opts.hasSplitArm ? 60 * dir : 0;
    forearmRotDeg = opts.hasSplitArm ? -45 * dir : 0;
    phaseLabel = 'Lectura limpia de pose clave (75°)';
  }

  const override = {
    rotDeg,
    forearmRotDeg,
    scaleX,
    scaleY,
    forearmScaleX: scaleX,
    forearmScaleY: scaleY,
    ghostPose,
    ghostAlpha,
  };

  return {
    expr: applySecondaryLife(
      {
        ...cleanBase,
        armR: isRight ? activePose : rArm('rest'),
        armL: !isRight ? activePose : lArm('rest'),
        armOverrideR: isRight ? override : undefined,
        armOverrideL: !isRight ? override : undefined,
        bodyDy,
        headDy,
        pitch,
        yaw: isRight ? 0.14 : -0.14,
        impactFlash,
      },
      f,
      opts
    ),
    phaseLabel,
    phaseTip: `Pose: ${activePose} · Hombro ${rotDeg >= 0 ? '+' : ''}${rotDeg.toFixed(1)}° · Escala ${(scaleY * 100).toFixed(0)}%`,
  };
}

export function AnimationSimView({ bundle, profile, baseExpr }: AnimationSimViewProps) {
  const [simId, setSimId] = useState<SimId>('armSmear');
  const [view, setView] = useState<CameraViewId>('full');
  const [playing, setPlaying] = useState(true);
  const [loop, setLoop] = useState(true);
  const [hold, setHold] = useState<1 | 2 | 3>(1);
  const [frameFloat, setFrameFloat] = useState(0);

  // Simulation-specific & Studio Bind / Trigger switches
  const [includeBodyTurn, setIncludeBodyTurn] = useState(true);
  const [useFull360IfAvailable, setUseFull360IfAvailable] = useState(true);
  const [preserveMoleSide, setPreserveMoleSide] = useState(true);
  const [smearArmSide, setSmearArmSide] = useState<'Right' | 'Left'>('Right');
  const [enableSmear, setEnableSmear] = useState(true);
  const [enableGhostTrail, setEnableGhostTrail] = useState(true);
  const [enableSquashStretch, setEnableSquashStretch] = useState(true);
  const [enableImpactFrame, setEnableImpactFrame] = useState(true);
  const [shadowFollow, setShadowFollow] = useState(true);
  const [enableBreathing, setEnableBreathing] = useState(true);

  const stageCvRef = useRef<HTMLCanvasElement | null>(null);
  const lastRafRef = useRef<number>(0);

  const has360Views =
    bundle.capabilities.hasProfile &&
    bundle.capabilities.hasBack34 &&
    bundle.capabilities.hasBack0;

  const hasSplitArm =
    smearArmSide === 'Right'
      ? bundle.capabilities.hasSplitArmsRight
      : bundle.capabilities.hasSplitArmsLeft;

  const activeSim = useMemo(
    () => SIMULATIONS.find((s) => s.id === simId) || SIMULATIONS[0],
    [simId]
  );

  const handleSelectSim = (nextId: SimId) => {
    const meta = SIMULATIONS.find((s) => s.id === nextId) || SIMULATIONS[0];
    setSimId(nextId);
    setView(meta.defaultView);
    setFrameFloat(0);
    setPlaying(true);
  };

  useEffect(() => {
    if (!playing) return;
    lastRafRef.current = performance.now();
    let rafId = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastRafRef.current) / 1000);
      lastRafRef.current = now;
      setFrameFloat((prev) => {
        const next = prev + dt * FPS;
        if (next >= activeSim.totalFrames) {
          if (loop) return next % activeSim.totalFrames;
          setPlaying(false);
          return activeSim.totalFrames;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, loop, activeSim.totalFrames]);

  const rawFrame = Math.min(activeSim.totalFrames, Math.floor(frameFloat));
  const quantizedFrame = Math.floor(rawFrame / hold) * hold;

  const evaluated = useMemo(
    () =>
      evaluateSimFrame(simId, quantizedFrame, baseExpr, {
        includeBodyTurn,
        useFull360IfAvailable,
        preserveMoleSide,
        smearArmSide,
        enableSmear,
        enableGhostTrail,
        enableSquashStretch,
        enableImpactFrame,
        shadowFollow,
        enableBreathing,
        has360Views,
        hasSplitArm,
        capabilities: bundle.capabilities,
      }),
    [
      simId,
      quantizedFrame,
      baseExpr,
      includeBodyTurn,
      useFull360IfAvailable,
      preserveMoleSide,
      smearArmSide,
      enableSmear,
      enableGhostTrail,
      enableSquashStretch,
      enableImpactFrame,
      shadowFollow,
      enableBreathing,
      has360Views,
      hasSplitArm,
      bundle.capabilities,
    ]
  );

  useEffect(() => {
    const cv = stageCvRef.current;
    if (!cv) return;
    paintRigStage(cv, bundle, evaluated.expr, profile, {
      view,
      onionSkinZero: false,
      showGizmo: false,
    });
  }, [bundle, profile, evaluated.expr, view]);

  const paintArgsRef = useRef({ bundle, expr: evaluated.expr, profile, view });
  paintArgsRef.current = { bundle, expr: evaluated.expr, profile, view };

  useEffect(() => {
    const cv = stageCvRef.current;
    if (!cv || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => {
      const latest = paintArgsRef.current;
      paintRigStage(cv, latest.bundle, latest.expr, latest.profile, {
        view: latest.view,
        onionSkinZero: false,
        showGizmo: false,
      });
    });
    obs.observe(cv);
    return () => obs.disconnect();
  }, []);

  const quickMarkers = useMemo(() => {
    if (simId === 'breathing') {
      return [
        { f: 0, lbl: 'Reposo' },
        { f: 18, lbl: 'Inhala' },
        { f: 46, lbl: 'Parpadeo' },
        { f: 54, lbl: 'Exhala' },
      ];
    }
    if (simId === 'impactPop') {
      return [
        { f: 0, lbl: 'Inicio' },
        { f: 7, lbl: 'Squash' },
        { f: 9, lbl: 'Impact B/N' },
        { f: 12, lbl: 'Stretch' },
        { f: 28, lbl: 'Pose Final' },
      ];
    }
    if (simId === 'nod') {
      return [
        { f: 0, lbl: 'Inicio 0' },
        { f: 5, lbl: 'Antic −0.26' },
        { f: 12, lbl: 'Golpe +1' },
        { f: 19, lbl: 'Rebote' },
        { f: 34, lbl: 'Asienta' },
      ];
    }
    if (simId === 'shake') {
      return [
        { f: 0, lbl: 'Centro 0' },
        { f: 11, lbl: 'Giro +0.92' },
        { f: 19, lbl: 'Giro −0.88' },
        { f: 27, lbl: 'Rebote' },
        { f: 40, lbl: 'Asienta' },
      ];
    }
    if (simId === 'turnaround') {
      return [
        { f: 0, lbl: 'Inicio' },
        { f: 6, lbl: 'Antic' },
        { f: 22, lbl: 'Parpadeo' },
        { f: 34, lbl: 'Overshoot' },
        { f: 44, lbl: 'Asienta' },
      ];
    }
    if (simId === 'inverted34') {
      return [
        { f: 0, lbl: '3/4 Izq' },
        { f: 15, lbl: 'Cruce' },
        { f: 22, lbl: 'Frontal 0' },
        { f: 38, lbl: '3/4 Invertido' },
      ];
    }
    return [
      { f: 0, lbl: '0° Reposo' },
      { f: 5, lbl: 'Antic −5°' },
      { f: 10, lbl: 'Smear 45°' },
      { f: 15, lbl: 'Estela 75°' },
      { f: 28, lbl: '75° Arriba' },
    ];
  }, [simId]);

  return (
    <div className="max-w-[1360px] mx-auto px-6 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">
            Simulaciones de Animación Limitada 2D
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Técnicas reales de Studio Bind y Studio Trigger sobre tus poses clave (−1 / 0 / +1), smears, squash &amp; stretch, impact frames y respiración viva.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#141C2B] border border-slate-800 rounded-md">
          {(['head', 'bust', 'full'] as const).map((vId) => (
            <button
              key={vId}
              type="button"
              onClick={() => setView(vId)}
              className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer transition-colors ${
                view === vId
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {getCameraViewsForBundle(bundle)[vId].label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Sidebar */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-[#141C2B] border border-slate-800 rounded-lg p-3 space-y-1.5">
            <div className="px-2 pb-1 text-xs font-medium text-slate-300">
              Escenas de Animación
            </div>
            {SIMULATIONS.map((sim) => {
              const active = sim.id === simId;
              return (
                <button
                  key={sim.id}
                  type="button"
                  onClick={() => handleSelectSim(sim.id)}
                  className={`w-full text-left px-3 py-2 rounded-md border transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-600/15 border-blue-500/60 text-white'
                      : 'bg-[#0F172A]/60 border-slate-800/80 text-slate-300 hover:bg-slate-800/70'
                  }`}
                >
                  <div className="text-xs font-semibold">{sim.title}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                    {sim.subtitle}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="bg-[#141C2B] border border-slate-800 rounded-lg p-4 space-y-3">
            <div className="text-xs font-medium text-slate-200">
              Técnicas Studio Bind / Trigger y Cadencia
            </div>

            {simId !== 'breathing' && (
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableBreathing}
                  onChange={(e) => setEnableBreathing(e.target.checked)}
                  className="rounded border-slate-700 bg-[#0F172A] text-blue-500"
                />
                Respiración orgánica + inercia de pelo continua
              </label>
            )}

            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={enableSquashStretch}
                onChange={(e) => setEnableSquashStretch(e.target.checked)}
                className="rounded border-slate-700 bg-[#0F172A] text-blue-500"
              />
              Squash &amp; Stretch (compresión y volumen)
            </label>

            <div className="pt-2 border-t border-slate-800 space-y-2">
              <div className="text-[11px] font-medium text-slate-400">
                Efectos de Smear e Impacto (Independientes)
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableSmear}
                  onChange={(e) => setEnableSmear(e.target.checked)}
                  className="rounded border-slate-700 bg-[#0F172A] text-blue-500"
                />
                Smear Frame (estiramiento direccional)
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableGhostTrail}
                  onChange={(e) => setEnableGhostTrail(e.target.checked)}
                  className="rounded border-slate-700 bg-[#0F172A] text-blue-500"
                />
                Estela fantasma (rastro de pose previa)
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableImpactFrame}
                  onChange={(e) => setEnableImpactFrame(e.target.checked)}
                  className="rounded border-slate-700 bg-[#0F172A] text-blue-500"
                />
                Impact Frame (flash B/N y sacudida de cámara)
              </label>
            </div>

            {simId === 'shake' && (
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={shadowFollow}
                  onChange={(e) => setShadowFollow(e.target.checked)}
                  className="rounded border-slate-700 bg-[#0F172A] text-blue-500"
                />
                Sombra dinámica del cuello siguiendo barbilla
              </label>
            )}

            {simId === 'turnaround' && (
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeBodyTurn}
                    onChange={(e) => setIncludeBodyTurn(e.target.checked)}
                    className="rounded border-slate-700 bg-[#0F172A] text-blue-500"
                  />
                  Coordinar cuerpo completo (torso, sombra, piernas y brazos)
                </label>
                {has360Views && (
                  <label className="flex items-center gap-2 text-xs text-blue-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useFull360IfAvailable}
                      onChange={(e) => setUseFull360IfAvailable(e.target.checked)}
                      className="rounded border-slate-700 bg-[#0F172A] text-blue-500"
                    />
                    Activar Turnaround 360° (Perfil y Espalda detectados en PSD)
                  </label>
                )}
              </div>
            )}

            {simId === 'inverted34' && (
              <div className="space-y-2">
                <label className="flex items-start gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preserveMoleSide}
                    onChange={(e) => setPreserveMoleSide(e.target.checked)}
                    className="mt-0.5 rounded border-slate-700 bg-[#0F172A] text-blue-500"
                  />
                  <span>
                    Preservar lunar en lado izquierdo real del personaje (mejilla lejana al girar)
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setFrameFloat(38);
                  }}
                  className="w-full px-3 py-1.5 text-xs rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 cursor-pointer"
                >
                  Congelar en pose 3/4 Invertido
                </button>
              </div>
            )}

            {simId === 'armSmear' && (
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <span className="text-[11px] text-slate-400">Brazo a animar</span>
                <div className="grid grid-cols-2 gap-1 p-0.5 bg-[#0F172A] border border-slate-800 rounded">
                  <button
                    type="button"
                    onClick={() => setSmearArmSide('Right')}
                    className={`py-1.5 text-xs rounded cursor-pointer ${
                      smearArmSide === 'Right'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400'
                    }`}
                  >
                    Derecho (0° → 75° Up)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSmearArmSide('Left')}
                    className={`py-1.5 text-xs rounded cursor-pointer ${
                      smearArmSide === 'Left'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400'
                    }`}
                  >
                    Izquierdo (0° → 75° Cintura)
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-1 pt-2 border-t border-slate-800">
              <span className="text-[11px] text-slate-400">Cadencia de dibujo (24fps)</span>
              <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#0F172A] border border-slate-800 rounded">
                {([1, 2, 3] as const).map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setHold(h)}
                    className={`py-1 text-xs rounded cursor-pointer ${
                      hold === h ? 'bg-blue-600 text-white' : 'text-slate-400'
                    }`}
                  >
                    En {h}s
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={loop}
                onChange={(e) => setLoop(e.target.checked)}
                className="rounded border-slate-700 bg-[#0F172A] text-blue-500"
              />
              Reproducir en bucle
            </label>
          </div>

          <div className="bg-[#141C2B] border border-slate-800 rounded-lg p-4 space-y-2">
            <div className="text-xs font-semibold text-blue-300">
              Criterio de Animador 2D
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{activeSim.principle}</p>
          </div>
        </div>

        {/* Right Stage & Scrubber */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-[#141C2B] border border-slate-800 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-100">{evaluated.phaseLabel}</span>
              <span className="font-mono tabular-nums text-[11px] text-slate-400">
                {evaluated.phaseTip}
              </span>
            </div>
            <div className="stage-checker h-[480px] w-full flex items-center justify-center relative">
              <canvas ref={stageCvRef} className="w-full h-full block" />
            </div>
          </div>

          <div className="bg-[#141C2B] border border-slate-800 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (!playing && frameFloat >= activeSim.totalFrames) setFrameFloat(0);
                    setPlaying((p) => !p);
                  }}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
                >
                  {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {playing ? 'Pausar' : 'Reproducir'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setFrameFloat((p) => Math.max(0, Math.floor(p) - 1));
                  }}
                  title="Retroceder 1 cuadro"
                  className="p-2 rounded-md border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setFrameFloat((p) =>
                      Math.min(activeSim.totalFrames, Math.floor(p) + 1)
                    );
                  }}
                  title="Avanzar 1 cuadro"
                  className="p-2 rounded-md border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setFrameFloat(0);
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs rounded-md border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reiniciar
                </button>
              </div>

              <div className="font-mono tabular-nums text-xs text-slate-300">
                Frame <strong className="text-white">{quantizedFrame}</strong> /{' '}
                {activeSim.totalFrames} ({FPS} fps · En {hold}s)
              </div>
            </div>

            <input
              type="range"
              min={0}
              max={activeSim.totalFrames}
              step={1}
              value={rawFrame}
              onChange={(e) => {
                setPlaying(false);
                setFrameFloat(parseInt(e.target.value, 10));
              }}
              className="studio-slider"
            />

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] text-slate-400 mr-1">Puntos clave:</span>
              {quickMarkers.map((mk) => (
                <button
                  key={mk.f}
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setFrameFloat(mk.f);
                  }}
                  className={`px-2.5 py-1 text-[11px] font-mono rounded border cursor-pointer transition-colors ${
                    Math.abs(quantizedFrame - mk.f) <= 1
                      ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                      : 'border-slate-800 bg-[#0F172A] text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  f{mk.f} · {mk.lbl}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
