import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ANIMATED_GESTURE_CHANNEL_LABELS,
  ANIMATED_GESTURE_MOUTH_MODE_LABELS,
  applyAnimatedGestureToExpression,
  DEFAULT_ANIMATED_GESTURES,
  evaluateAnimatedGestureFrame,
  filterSupportedAnimatedGestures,
  getAnimatedGestureCycleFrames,
  getAnimatedGestureDurationSec,
} from '../rig/animatedGestures';
import {
  getAvailableAnglesFromCapabilities,
  getDefaultAngleFromCapabilities,
  resolveArmPoseForIntent,
  resolveEyeForBundle,
  resolveRestMouthForBundle,
} from '../rig/armResolver';
import { DEFAULT_EXPRESSION, HEAD_ANGLE_LABELS } from '../rig/defaultProfiles';
import {
  accumulateHairSecondaryEvents,
  BASE_SCENE_FPS,
  evaluateAutomaticViewTurnFrame,
  planAutomaticViewTurn,
  type AutomaticTurnPlan,
} from '../rig/limitedAnimation';
import { getCameraViewsForBundle, paintRigStage } from '../rig/renderer';
import {
  createEmptyGestureDraft,
  GestureWorkshopCreator,
} from './GestureWorkshopCreator';
import type {
  AnimatedGesturePreset,
  AnimationStyle,
  CameraViewId,
  ExpressionState,
  HeadAngle,
  RigAssetBundle,
  RigCapabilities,
  RigPoseProfile,
} from '../types/rig';

interface AnimationSimViewProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  baseExpr: ExpressionState;
  animatedGestures?: AnimatedGesturePreset[];
  onUpsertAnimatedGesture?: (preset: AnimatedGesturePreset) => void;
  onDeleteAnimatedGesture?: (id: string) => void;
  embedded?: boolean;
}

type DiagnosticId =
  | 'auto_view_turns'
  | 'turnaround'
  | 'inverted34'
  | 'torso_pitch_arc'
  | 'dual_axis_full'
  | 'turnaround_lean'
  | 'roll_3axis_stress'
  | 'roll_nod_demo';
type PreviewBaseMood = 'neutral' | 'smile' | 'speaking';

interface AutoTurnScheduleSegment {
  kind: 'hold' | 'turn';
  startFrame: number;
  durationFrames: number;
  from: { ang: HeadAngle; flipX: boolean };
  to: { ang: HeadAngle; flipX: boolean };
  plan?: AutomaticTurnPlan;
}

function buildAutoViewTurnsSchedule(
  caps: RigCapabilities,
  rigDefinition: RigAssetBundle['rigDefinition'],
  turnFrames: number
): { segments: AutoTurnScheduleSegment[]; totalFrames: number; markers: Array<{ f: number; lbl: string }> } {
  const avail = getAvailableAnglesFromCapabilities(caps);
  const pickAng = (pref: HeadAngle): HeadAngle => (avail.includes(pref) ? pref : avail[0]);
  const q3Ang = pickAng('q3');
  const frAng = pickAng('fr');
  const hasProfile = avail.includes('profile');

  const waypoints: Array<{ ang: HeadAngle; flipX: boolean; hold: number }> = hasProfile
    ? [
        { ang: q3Ang, flipX: false, hold: 8 },
        { ang: frAng, flipX: false, hold: 8 },
        { ang: 'profile', flipX: false, hold: 8 },
        { ang: q3Ang, flipX: true, hold: 8 },
      ]
    : [
        { ang: q3Ang, flipX: false, hold: 9 },
        { ang: frAng, flipX: false, hold: 9 },
        { ang: q3Ang, flipX: true, hold: 9 },
      ];

  const segments: AutoTurnScheduleSegment[] = [];
  const markers: Array<{ f: number; lbl: string }> = [];
  let cursor = 0;

  for (let i = 0; i < waypoints.length; i++) {
    const cur = waypoints[i];
    const next = waypoints[(i + 1) % waypoints.length];

    segments.push({
      kind: 'hold',
      startFrame: cursor,
      durationFrames: cur.hold,
      from: { ang: cur.ang, flipX: cur.flipX },
      to: { ang: cur.ang, flipX: cur.flipX },
    });
    markers.push({
      f: cursor,
      lbl: `${HEAD_ANGLE_LABELS[cur.ang].replace('Vista ', '')}${cur.flipX ? ' Inv.' : ''}`,
    });
    cursor += cur.hold;

    const plan = planAutomaticViewTurn({
      from: { ang: cur.ang, flipX: cur.flipX },
      to: { ang: next.ang, flipX: next.flipX },
      transition: 'smear_turn',
      requestedFrames: turnFrames,
      rigDefinition,
      capabilities: caps,
      enableSquashStretch: true,
    });

    segments.push({
      kind: 'turn',
      startFrame: cursor,
      durationFrames: plan.totalFrames,
      from: { ang: cur.ang, flipX: cur.flipX },
      to: { ang: next.ang, flipX: next.flipX },
      plan,
    });
    for (const mk of plan.markers) {
      if (mk.kind === 'breakdown' || mk.kind === 'overshoot') {
        markers.push({ f: cursor + mk.relFrame, lbl: mk.label });
      }
    }
    cursor += plan.totalFrames;
  }

  return { segments, totalFrames: cursor, markers };
}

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
      return lerp(a.v, b.v, easeInOutCubic((f - a.f) / span));
    }
  }
  return keys[keys.length - 1].v;
}

function evaluateDiagnosticFrame(
  diagId: DiagnosticId,
  f: number,
  base: ExpressionState,
  caps: RigCapabilities,
  opts: { preserveMoleSide: boolean; includeBodyTurn: boolean }
): { expr: ExpressionState; phaseLabel: string; phaseTip: string } {
  const availableAngles = getAvailableAnglesFromCapabilities(caps);
  const pickAng = (pref: HeadAngle): HeadAngle =>
    availableAngles.includes(pref) ? pref : availableAngles[0];
  const rArm = (intent: 'rest' | 'palm' | 'point' | 'waist', v: HeadAngle) =>
    resolveArmPoseForIntent(caps, 'Right', intent, undefined, v);
  const lArm = (intent: 'rest' | 'palm' | 'point' | 'waist', v: HeadAngle) =>
    resolveArmPoseForIntent(caps, 'Left', intent, undefined, v);
  const eye = (st: string) => resolveEyeForBundle(caps, st);

  const cleanBase: ExpressionState = {
    ...DEFAULT_EXPRESSION,
    ...base,
    yaw: 0,
    pitch: 0,
    headRoll: 0,
    bodyTurn: 0,
    bodyPitch: 0,
    bodyRoll: 0,
    hairX: 0,
    hairY: 0,
    headDy: 0,
    bodyDy: 0,
    headSquashX: 1,
    headSquashY: 1,
    bodySquashX: 1,
    bodySquashY: 1,
    impactInvert: false,
    camShakeX: 0,
    camShakeY: 0,
    preserveMoleSide: opts.preserveMoleSide,
  };

  if (diagId === 'torso_pitch_arc') {
    let ang: HeadAngle = pickAng('fr');
    let localF = f;
    let viewLabel = 'Frontal';
    if (f >= 24 && f < 48) {
      ang = pickAng('q3');
      localF = f - 24;
      viewLabel = '3/4';
    } else if (f >= 48) {
      ang = availableAngles.includes('profile') ? 'profile' : pickAng('q3');
      localF = f - 48;
      viewLabel = availableAngles.includes('profile') ? 'Perfil' : '3/4 Inv.';
    }
    const flipX = f >= 48 && !availableAngles.includes('profile');
    const bodyPitch = keySpline(localF, [
      { f: 0, v: 0 },
      { f: 6, v: 1 },
      { f: 12, v: 0 },
      { f: 18, v: -1 },
      { f: 23, v: 0 },
    ]);
    const headPitch = bodyPitch * 0.42;
    return {
      expr: {
        ...cleanBase,
        ang,
        flipX,
        bodyPitch,
        pitch: headPitch,
        armR: rArm('rest', ang),
        armL: lArm('rest', ang),
      },
      phaseLabel: `Arco de inclinación · ${viewLabel}`,
      phaseTip: `Inclinación ${bodyPitch >= 0 ? '+' : ''}${bodyPitch.toFixed(2)} · Pitch cabeza ${headPitch >= 0 ? '+' : ''}${headPitch.toFixed(2)}`,
    };
  }

  if (diagId === 'dual_axis_full') {
    const ang: HeadAngle = pickAng('q3');
    let bodyPitch = 0;
    let sweep = 0;
    let label = 'Centro neutro';
    if (f < 24) {
      bodyPitch = 1;
      sweep = keySpline(f, [
        { f: 0, v: -1 },
        { f: 12, v: 1 },
        { f: 23, v: -1 },
      ]);
      label = 'Estrés adelante (+1) + giro';
    } else if (f < 36) {
      bodyPitch = keySpline(f, [
        { f: 24, v: 1 },
        { f: 35, v: -1 },
      ]);
      sweep = 0.65;
      label = 'Barrido vertical + giro cruzado';
    } else if (f < 60) {
      bodyPitch = -1;
      sweep = keySpline(f, [
        { f: 36, v: -1 },
        { f: 48, v: 1 },
        { f: 59, v: -1 },
      ]);
      label = 'Estrés atrás (-1) + giro';
    } else {
      bodyPitch = keySpline(f, [
        { f: 60, v: -1 },
        { f: 71, v: 0 },
      ]);
      sweep = keySpline(f, [
        { f: 60, v: -1 },
        { f: 71, v: 0 },
      ]);
      label = 'Asentamiento a neutro';
    }
    return {
      expr: {
        ...cleanBase,
        ang,
        yaw: sweep,
        bodyTurn: sweep,
        pitch: bodyPitch * 0.55,
        bodyPitch,
        armR: rArm('rest', ang),
        armL: lArm('palm', ang),
      },
      phaseLabel: label,
      phaseTip: `Incl. ${bodyPitch >= 0 ? '+' : ''}${bodyPitch.toFixed(2)} · Giro ${sweep >= 0 ? '+' : ''}${sweep.toFixed(2)} · Pitch ${(bodyPitch * 0.55).toFixed(2)}`,
    };
  }

  if (diagId === 'turnaround_lean') {
    const isFront = f >= 23;
    const targetAng: HeadAngle = isFront ? pickAng('fr') : pickAng('q3');
    const yaw = isFront
      ? keySpline(f, [
          { f: 23, v: -0.75 },
          { f: 34, v: 0.45 },
          { f: 47, v: 0 },
        ])
      : keySpline(f, [
          { f: 0, v: 0 },
          { f: 11, v: 0.65 },
          { f: 22, v: 1 },
        ]);
    const bodyPitch = keySpline(f, [
      { f: 0, v: 0 },
      { f: 14, v: 0.72 },
      { f: 26, v: 0.25 },
      { f: 38, v: -0.48 },
      { f: 47, v: 0 },
    ]);
    const blink = f >= 21 && f <= 25;
    const eyeR = blink ? eye('Closed') : cleanBase.eyeR;
    const eyeL = blink ? eye('Closed') : cleanBase.eyeL;
    return {
      expr: {
        ...cleanBase,
        ang: targetAng,
        yaw,
        bodyTurn: yaw * 0.85,
        bodyPitch,
        pitch: bodyPitch * 0.45,
        eyeR,
        eyeL,
        legsMode: isFront ? 'front' : 'side',
        armR: rArm('rest', targetAng),
        armL: lArm(isFront ? 'rest' : 'palm', targetAng),
      },
      phaseLabel:
        f < 21
          ? '3/4 inclinando adelante'
          : f <= 25
            ? 'Cruce 3/4 → Frontal (parpadeo)'
            : f < 40
              ? 'Frontal echando torso atrás'
              : 'Regreso a neutro',
      phaseTip: `${HEAD_ANGLE_LABELS[targetAng]} · Incl. ${bodyPitch >= 0 ? '+' : ''}${bodyPitch.toFixed(2)}`,
    };
  }

  if (diagId === 'roll_3axis_stress') {
    const q3 = pickAng('q3');
    const fr = pickAng('fr');
    const isFront = f >= 36;
    const targetAng = isFront ? fr : q3;
    const lf = f % 36;
    const yaw = keySpline(lf, [
      { f: 0, v: 0 },
      { f: 9, v: 0.9 },
      { f: 18, v: -0.9 },
      { f: 27, v: 0.5 },
      { f: 35, v: 0 },
    ]);
    const pitch = keySpline(lf, [
      { f: 0, v: 0 },
      { f: 12, v: 0.7 },
      { f: 24, v: -0.6 },
      { f: 35, v: 0 },
    ]);
    const bodyTurn = keySpline(lf, [
      { f: 0, v: 0 },
      { f: 10, v: 0.65 },
      { f: 22, v: -0.65 },
      { f: 35, v: 0 },
    ]);
    const bodyPitch = keySpline(lf, [
      { f: 0, v: 0 },
      { f: 14, v: 0.55 },
      { f: 26, v: -0.45 },
      { f: 35, v: 0 },
    ]);
    const headRoll = keySpline(lf, [
      { f: 0, v: -0.85 },
      { f: 18, v: 0.85 },
      { f: 35, v: -0.85 },
    ]);
    const bodyRoll = keySpline(lf, [
      { f: 0, v: 0.6 },
      { f: 18, v: -0.6 },
      { f: 35, v: 0.6 },
    ]);
    const blink = f === 35 || f === 36;
    return {
      expr: {
        ...cleanBase,
        ang: targetAng,
        yaw,
        pitch,
        headRoll,
        bodyTurn,
        bodyPitch,
        bodyRoll,
        eyeR: blink ? eye('Closed') : cleanBase.eyeR,
        eyeL: blink ? eye('Closed') : cleanBase.eyeL,
        legsMode: isFront ? 'front' : 'side',
        armR: rArm('rest', targetAng),
        armL: lArm('rest', targetAng),
      },
      phaseLabel: isFront
        ? 'Frontal · 3 ejes (giro + incl. + ladeo)'
        : '3/4 · 3 ejes (giro + incl. + ladeo)',
      phaseTip: `Ladeo C:${headRoll.toFixed(2)} T:${bodyRoll.toFixed(2)} · Giro:${yaw.toFixed(2)} · Piernas fijas`,
    };
  }

  if (diagId === 'roll_nod_demo') {
    const q3 = pickAng('q3');
    const fr = pickAng('fr');
    const isFront = f >= 24;
    const targetAng = isFront ? fr : q3;
    const lf = f % 24;
    const headRoll = isFront
      ? keySpline(lf, [
          { f: 0, v: 0 },
          { f: 6, v: 0.78 },
          { f: 14, v: 0.72 },
          { f: 23, v: 0 },
        ])
      : keySpline(lf, [
          { f: 0, v: -0.22 },
          { f: 6, v: 0.45 },
          { f: 12, v: -0.15 },
          { f: 18, v: 0.32 },
          { f: 23, v: 0 },
        ]);
    const bodyRoll = isFront
      ? headRoll * 0.38
      : keySpline(lf, [
          { f: 0, v: -0.08 },
          { f: 6, v: 0.2 },
          { f: 12, v: -0.06 },
          { f: 18, v: 0.14 },
          { f: 23, v: 0 },
        ]);
    const pitch = isFront
      ? -0.06 * Math.abs(headRoll)
      : keySpline(lf, [
          { f: 0, v: -0.12 },
          { f: 6, v: 0.32 },
          { f: 12, v: -0.08 },
          { f: 18, v: 0.22 },
          { f: 23, v: 0 },
        ]);
    return {
      expr: {
        ...cleanBase,
        ang: targetAng,
        headRoll,
        bodyRoll,
        pitch,
        legsMode: isFront ? 'front' : 'side',
        armR: rArm('rest', targetAng),
        armL: lArm('rest', targetAng),
      },
      phaseLabel: isFront ? 'Frontal · Ladeo de duda (?)' : '3/4 · Asentir con ladeo (sí)',
      phaseTip: `Ladeo C:${headRoll.toFixed(2)} T:${bodyRoll.toFixed(2)} · Pitch:${pitch.toFixed(2)}`,
    };
  }

  if (diagId === 'inverted34') {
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
    const targetAng = pickAng(ang);
    return {
      expr: {
        ...cleanBase,
        ang: targetAng,
        flipX,
        yaw,
        bodyTurn,
        eyeR,
        eyeL,
        legsMode: ang === 'fr' ? 'front' : 'side',
        armR: ang === 'fr' ? rArm('rest', targetAng) : rArm('palm', targetAng),
        armL: lArm('rest', targetAng),
      },
      phaseLabel:
        f < 15
          ? '3/4 Izquierda (original)'
          : f < 30
            ? 'Paso por Frontal 0'
            : '3/4 Invertido (lunar preservado)',
      phaseTip: flipX
        ? opts.preserveMoleSide
          ? 'Lunar fijado en mejilla izquierda real'
          : 'Espejado plano (lunar invertido)'
        : HEAD_ANGLE_LABELS[targetAng],
    };
  }

  // turnaround
  const isFront = f >= 23;
  let yaw = 0;
  let bodyTurn = 0;
  let hairX = 0;
  let eyeR = cleanBase.eyeR;
  let eyeL = cleanBase.eyeL;

  if (!isFront) {
    yaw = keySpline(f, [
      { f: 0, v: 0 },
      { f: 6, v: -0.24 },
      { f: 22, v: 1.0 },
    ]);
    hairX =
      (keySpline(Math.max(0, f - 2), [
        { f: 0, v: 0 },
        { f: 6, v: -0.24 },
        { f: 22, v: 1.0 },
      ]) -
        yaw) *
      1.25;
    bodyTurn = opts.includeBodyTurn ? clamp01((f - 6) / 16) * 0.85 : 0;
  } else {
    yaw = keySpline(f, [
      { f: 23, v: -0.62 },
      { f: 34, v: 0.14 },
      { f: 42, v: 0 },
      { f: 48, v: 0 },
    ]);
    hairX =
      (keySpline(Math.max(23, f - 2.5), [
        { f: 23, v: -0.62 },
        { f: 34, v: 0.14 },
        { f: 42, v: 0 },
        { f: 48, v: 0 },
      ]) -
        yaw) *
      1.2;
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
    eyeR = eye('Upper-Closed');
    eyeL = eye('Upper-Closed');
  } else if (f >= 22 && f <= 24) {
    eyeR = eye('Closed');
    eyeL = eye('Closed');
  }
  const targetAng = pickAng(isFront ? 'fr' : 'q3');
  const tsh = opts.includeBodyTurn
    ? isFront
      ? lerp(10, 0, easeOutCubic((f - 23) / 14))
      : lerp(2, 16, easeInOutCubic(Math.max(0, f - 4) / 18))
    : null;

  return {
    expr: {
      ...cleanBase,
      ang: targetAng,
      yaw,
      bodyTurn,
      headDy: crossBell * 4.5,
      bodyDy: opts.includeBodyTurn ? crossBell * 3 : 0,
      hairX,
      cloakX: hairX * 0.9,
      eyeR,
      eyeL,
      legsMode: opts.includeBodyTurn ? (isFront ? 'front' : 'side') : cleanBase.legsMode,
      armR: opts.includeBodyTurn
        ? isFront
          ? rArm('rest', targetAng)
          : rArm('point', targetAng)
        : cleanBase.armR,
      armL: opts.includeBodyTurn
        ? isFront
          ? lArm('rest', targetAng)
          : lArm('palm', targetAng)
        : cleanBase.armL,
      tsh,
    },
    phaseLabel:
      f < 7
        ? 'Anticipación en 3/4'
        : f < 21
          ? 'Empuje a pose +1'
          : f <= 25
            ? 'Parpadeo de cruce (Frontal 0)'
            : f < 36
              ? 'Overshoot en Frontal'
              : 'Asentamiento frontal',
    phaseTip: `${HEAD_ANGLE_LABELS[targetAng]} · Yaw ${yaw >= 0 ? '+' : ''}${yaw.toFixed(2)}`,
  };
}

export function AnimationSimView({
  bundle,
  profile,
  baseExpr,
  animatedGestures,
  onUpsertAnimatedGesture,
  onDeleteAnimatedGesture,
  embedded = false,
}: AnimationSimViewProps) {
  const [tab, setTab] = useState<'library' | 'create'>('library');
  const [showRigTests, setShowRigTests] = useState(false);
  const [activeDiag, setActiveDiag] = useState<DiagnosticId | null>(null);
  const [preserveMoleSide, setPreserveMoleSide] = useState(true);
  const [autoTurnFrames, setAutoTurnFrames] = useState<4 | 6 | 10>(6);
  const [autoTurnHoldPitch, setAutoTurnHoldPitch] = useState(false);

  const [animationStyle, setAnimationStyle] = useState<AnimationStyle>('limitada');
  const [limitedCadence, setLimitedCadence] = useState<1 | 2 | 3>(2);
  const [previewMood, setPreviewMood] = useState<PreviewBaseMood>('neutral');
  const [view, setView] = useState<CameraViewId>('bust');
  const [previewAng, setPreviewAng] = useState<HeadAngle>(() =>
    getDefaultAngleFromCapabilities(bundle.capabilities)
  );
  const [previewFlipX, setPreviewFlipX] = useState(false);

  const [playing, setPlaying] = useState(true);
  const [loop, setLoop] = useState(true);
  const [frameFloat, setFrameFloat] = useState(0);
  const [draft, setDraft] = useState<AnimatedGesturePreset>(() => createEmptyGestureDraft());
  const [creatorSubModeSignal, setCreatorSubModeSignal] = useState<{ mode: 'ai' | 'manual'; seq: number }>({
    mode: 'ai',
    seq: 0,
  });
  const [notice, setNotice] = useState<string | null>(null);

  const allPresets = animatedGestures ?? DEFAULT_ANIMATED_GESTURES;
  const supportedPresets = useMemo(
    () => filterSupportedAnimatedGestures(allPresets, bundle.capabilities, bundle.nodes),
    [allPresets, bundle.capabilities, bundle.nodes]
  );

  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    () => supportedPresets[0]?.id ?? ''
  );

  useEffect(() => {
    if (!supportedPresets.some((p) => p.id === selectedPresetId)) {
      setSelectedPresetId(supportedPresets[0]?.id ?? '');
    }
  }, [supportedPresets, selectedPresetId]);

  const activePreset = useMemo(() => {
    if (tab === 'create') return draft;
    return supportedPresets.find((p) => p.id === selectedPresetId) ?? supportedPresets[0] ?? null;
  }, [tab, draft, supportedPresets, selectedPresetId]);

  const autoTurnsSchedule = useMemo(
    () => buildAutoViewTurnsSchedule(bundle.capabilities, bundle.rigDefinition, autoTurnFrames),
    [bundle.capabilities, bundle.rigDefinition, autoTurnFrames]
  );

  const totalFrames = useMemo(() => {
    if (tab === 'library' && activeDiag) {
      if (activeDiag === 'auto_view_turns') return autoTurnsSchedule.totalFrames;
      return activeDiag === 'torso_pitch_arc' ||
        activeDiag === 'dual_axis_full' ||
        activeDiag === 'roll_3axis_stress'
        ? 72
        : 48;
    }
    if (!activePreset) return 24;
    const reps = activePreset.defaultRepeats ?? 1;
    return Math.max(1, getAnimatedGestureCycleFrames(activePreset) * reps);
  }, [tab, activeDiag, activePreset, autoTurnsSchedule.totalFrames]);

  const stageCvRef = useRef<HTMLCanvasElement | null>(null);
  const lastRafRef = useRef<number>(0);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    if (!playing) return;
    lastRafRef.current = performance.now();
    let rafId = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastRafRef.current) / 1000);
      lastRafRef.current = now;
      setFrameFloat((prev) => {
        const next = prev + dt * BASE_SCENE_FPS;
        if (next >= totalFrames) {
          if (loop) return next % totalFrames;
          setPlaying(false);
          return totalFrames - 1;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, loop, totalFrames]);

  const currentFrame = Math.min(totalFrames - 1, Math.max(0, Math.floor(frameFloat)));
  const currentTimeSec =
    animationStyle === 'fluida' && playing
      ? frameFloat / BASE_SCENE_FPS
      : currentFrame / BASE_SCENE_FPS;

  // Build simulated base expression (Neutral / Smile / Speaking lip-sync)
  const effectiveBaseExpr = useMemo<ExpressionState>(() => {
    const caps = bundle.capabilities;
    const availAngs = getAvailableAnglesFromCapabilities(caps);
    const safeAng = availAngs.includes(previewAng) ? previewAng : availAngs[0];
    const base: ExpressionState = {
      ...DEFAULT_EXPRESSION,
      ...baseExpr,
      ang: safeAng,
      flipX: previewFlipX,
      yaw: 0,
      pitch: 0,
      headRoll: 0,
      bodyTurn: 0,
      bodyPitch: 0,
      bodyRoll: 0,
      headDy: 0,
      bodyDy: 0,
      gx: 0,
      gy: 0,
      armR: resolveArmPoseForIntent(caps, 'Right', 'rest', undefined, safeAng),
      armL: resolveArmPoseForIntent(caps, 'Left', 'rest', undefined, safeAng),
      eyeR: resolveEyeForBundle(caps, 'Open'),
      eyeL: resolveEyeForBundle(caps, 'Open'),
      rest: resolveRestMouthForBundle(caps, 'Neutral'),
      mouthMode: 'rest',
      headSquashX: 1,
      headSquashY: 1,
      bodySquashX: 1,
      bodySquashY: 1,
      impactInvert: false,
      camShakeX: 0,
      camShakeY: 0,
      armOverrideR: undefined,
      armOverrideL: undefined,
    };

    if (previewMood === 'smile') {
      base.rest = resolveRestMouthForBundle(caps, 'Smile');
      base.eyeR = resolveEyeForBundle(caps, 'Lower-Lifted');
      base.eyeL = resolveEyeForBundle(caps, 'Lower-Lifted');
    } else if (previewMood === 'speaking') {
      const letters = caps.mouthLetters.length ? caps.mouthLetters : ['A', 'B', 'C', 'D'];
      const speakingIdx = Math.floor(currentFrame / 3) % (letters.length + 2);
      if (speakingIdx < letters.length) {
        const chart = caps.mouthCharts[0] || 'Neutral';
        base.mouthMode = chart;
        base.letter = letters[speakingIdx];
      } else {
        base.mouthMode = 'rest';
      }
    }
    return base;
  }, [bundle.capabilities, baseExpr, previewAng, previewFlipX, previewMood, currentFrame]);

  const evaluated = useMemo(() => {
    if (tab === 'library' && activeDiag === 'auto_view_turns') {
      const fClamped = Math.max(0, Math.min(autoTurnsSchedule.totalFrames - 1, currentFrame));
      const fCont = animationStyle === 'fluida'
        ? Math.max(0, Math.min(autoTurnsSchedule.totalFrames - 0.001, playing ? frameFloat : currentFrame))
        : fClamped;
      const seg =
        autoTurnsSchedule.segments.find(
          (s) => fCont >= s.startFrame && fCont < s.startFrame + s.durationFrames
        ) ?? autoTurnsSchedule.segments[autoTurnsSchedule.segments.length - 1];

      const basePitchVal = autoTurnHoldPitch ? -0.45 : 0;
      const baseBodyPitchVal = autoTurnHoldPitch ? -0.15 : 0;
      const baseOut: ExpressionState = {
        ...DEFAULT_EXPRESSION,
        ...effectiveBaseExpr,
        yaw: 0,
        bodyTurn: 0,
        pitch: basePitchVal,
        bodyPitch: baseBodyPitchVal,
        headRoll: 0,
        bodyRoll: 0,
        hairX: 0,
        hairY: 0,
        hairDy: 0,
        headDy: 0,
        bodyDy: 0,
        headSquashX: 1,
        headSquashY: 1,
        bodySquashX: 1,
        bodySquashY: 1,
        preserveMoleSide,
      };

      if (seg.kind === 'hold') {
        const ang = seg.from.ang;
        const flipX = seg.from.flipX;
        const mkIdx = autoTurnsSchedule.markers.findIndex((m) => m.f === seg.startFrame);
        return {
          expr: {
            ...baseOut,
            ang,
            flipX,
            legsMode: (ang === 'fr' ? 'front' : 'side') as ExpressionState['legsMode'],
            armR: resolveArmPoseForIntent(bundle.capabilities, 'Right', 'rest', undefined, ang),
            armL: resolveArmPoseForIntent(bundle.capabilities, 'Left', 'rest', undefined, ang),
          },
          phaseLabel: `${animationStyle === 'fluida' ? 'Fluida' : 'Limitada'} · Sostén en ${HEAD_ANGLE_LABELS[ang]}${flipX ? ' Inv.' : ''}`,
          phaseTip: `${HEAD_ANGLE_LABELS[ang]}${flipX ? ' Inv.' : ''} · Yaw 0.00 · Pitch ${basePitchVal.toFixed(2)}`,
          kfIndex: mkIdx,
        };
      }

      const localElapsedSec = Math.max(0, (fCont - seg.startFrame) / BASE_SCENE_FPS);
      const turnRes = evaluateAutomaticViewTurnFrame({
        style: animationStyle === 'fluida' ? 'fluida' : 'limitada',
        from: seg.from,
        to: seg.to,
        transition: 'smear_turn',
        elapsedSec: localElapsedSec,
        requestedFrames: autoTurnFrames,
        baseYaw: 0,
        baseBodyTurn: 0,
        basePitch: basePitchVal,
        baseBodyPitch: baseBodyPitchVal,
        rigDefinition: bundle.rigDefinition,
        capabilities: bundle.capabilities,
        enableSquashStretch: true,
      });

      let hairXVal = turnRes.hairLagX;
      let hairDyVal = 0;
      if (animationStyle !== 'fluida' && seg.plan) {
        const hairEvents: Array<{ ageFrames: number; impulseYaw: number; impulseDy: number }> = [];
        let cursor = 0;
        for (const kf of seg.plan.keyframes) {
          if (Math.abs(kf.hairImpulseYaw) > 0 || Math.abs(kf.hairImpulseDy) > 0) {
            const ageFrames = Math.floor(fClamped - (seg.startFrame + cursor));
            if (ageFrames >= 0) {
              hairEvents.push({
                ageFrames,
                impulseYaw: kf.hairImpulseYaw,
                impulseDy: kf.hairImpulseDy,
              });
            }
          }
          cursor += Math.max(1, kf.frames);
        }
        const ev = accumulateHairSecondaryEvents(hairEvents);
        hairXVal = ev.hairX;
        hairDyVal = ev.hairDy;
      }

      const activeMkFrame = seg.startFrame + (turnRes.planMarkers[turnRes.activeKeyframeIndex]?.relFrame ?? 0);
      const mkIdx = autoTurnsSchedule.markers.findIndex((m) => m.f === activeMkFrame);
      const keysSummary = `${turnRes.breakdownCount} ${turnRes.breakdownCount === 1 ? 'pose clave' : 'poses clave'}`;

      return {
        expr: {
          ...baseOut,
          ang: turnRes.ang,
          flipX: turnRes.flipX,
          yaw: turnRes.yaw,
          bodyTurn: turnRes.bodyTurn,
          pitch: turnRes.pitch,
          bodyPitch: turnRes.bodyPitch,
          headDy: turnRes.headDyOffset,
          bodyDy: turnRes.bodyDyOffset,
          headSquashX: turnRes.headSquashX,
          headSquashY: turnRes.headSquashY,
          bodySquashX: turnRes.bodySquashX,
          bodySquashY: turnRes.bodySquashY,
          hairX: hairXVal,
          hairDy: hairDyVal,
          legsMode: (turnRes.ang === 'fr' ? 'front' : 'side') as ExpressionState['legsMode'],
          armR: resolveArmPoseForIntent(bundle.capabilities, 'Right', 'rest', undefined, turnRes.ang),
          armL: resolveArmPoseForIntent(bundle.capabilities, 'Left', 'rest', undefined, turnRes.ang),
        },
        phaseLabel:
          animationStyle === 'fluida'
            ? `Fluida · ${turnRes.transitionNote}`
            : `Limitada (${keysSummary}) · ${turnRes.transitionNote}`,
        phaseTip: `${HEAD_ANGLE_LABELS[turnRes.ang]}${turnRes.flipX ? ' Inv.' : ''} · Yaw ${turnRes.yaw >= 0 ? '+' : ''}${turnRes.yaw.toFixed(2)} · Cuerpo ${turnRes.bodyTurn >= 0 ? '+' : ''}${turnRes.bodyTurn.toFixed(2)} · Pitch ${turnRes.pitch.toFixed(2)}`,
        kfIndex: mkIdx,
      };
    }
    if (tab === 'library' && activeDiag) {
      return {
        ...evaluateDiagnosticFrame(activeDiag, currentFrame, effectiveBaseExpr, bundle.capabilities, {
          preserveMoleSide,
          includeBodyTurn: true,
        }),
        kfIndex: -1,
      };
    }
    if (!activePreset) {
      return {
        expr: effectiveBaseExpr,
        phaseLabel: 'Sin gestos disponibles para este personaje',
        phaseTip: '',
        kfIndex: -1,
      };
    }
    const res = evaluateAnimatedGestureFrame({
      preset: activePreset,
      elapsedSec: currentTimeSec,
      baseExpr: effectiveBaseExpr,
      capabilities: bundle.capabilities,
      nodes: bundle.nodes,
      animationStyle,
      isSpeaking: previewMood === 'speaking' && effectiveBaseExpr.mouthMode !== 'rest',
      repeatCount: activePreset.defaultRepeats ?? 1,
      loop,
      view: effectiveBaseExpr.ang,
      flipX: previewFlipX,
      cadenceConfig: { cadence: limitedCadence, phase: 0 },
    });
    const exprOut = applyAnimatedGestureToExpression(effectiveBaseExpr, res, currentTimeSec);
    return {
      expr: exprOut,
      phaseLabel: res.active ? res.phaseNote : `${activePreset.name} · Pose base`,
      phaseTip: res.suppressAutoBlink
        ? 'Parpadeo auto en pausa · ' + (res.claimedMouth ? 'Boca controlada' : 'Lip-sync libre')
        : res.claimedMouth
          ? 'Boca controlada por el gesto'
          : 'Lip-sync y parpadeo libres',
      kfIndex: res.keyframeIndex,
    };
  }, [
    tab,
    activeDiag,
    activePreset,
    currentFrame,
    frameFloat,
    playing,
    currentTimeSec,
    effectiveBaseExpr,
    bundle.capabilities,
    bundle.rigDefinition,
    bundle.nodes,
    animationStyle,
    limitedCadence,
    previewMood,
    loop,
    previewFlipX,
    preserveMoleSide,
    autoTurnsSchedule,
    autoTurnFrames,
    autoTurnHoldPitch,
  ]);

  // Paint stage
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

  const keyframeMarkers = useMemo(() => {
    if (tab === 'library' && activeDiag) {
      if (activeDiag === 'auto_view_turns') {
        return autoTurnsSchedule.markers;
      }
      return activeDiag === 'inverted34'
        ? [
            { f: 0, lbl: '3/4 Izq' },
            { f: 15, lbl: 'Cruce' },
            { f: 22, lbl: 'Frontal' },
            { f: 38, lbl: '3/4 Inv.' },
          ]
        : [
            { f: 0, lbl: 'Inicio' },
            { f: 6, lbl: 'Antic' },
            { f: 22, lbl: 'Parpadeo' },
            { f: 34, lbl: 'Overshoot' },
          ];
    }
    if (!activePreset) return [];
    const list: Array<{ f: number; lbl: string }> = [];
    let cursor = 0;
    for (const kf of activePreset.keyframes) {
      list.push({ f: cursor, lbl: kf.label });
      cursor += Math.max(1, Math.round(kf.durationFrames));
    }
    return list;
  }, [tab, activeDiag, activePreset, autoTurnsSchedule.markers]);

  const jumpToKeyframeIndex = (idx: number) => {
    const targetPreset = tab === 'create' ? draft : activePreset;
    if (!targetPreset) return;
    let cursor = 0;
    for (let i = 0; i < Math.min(idx, targetPreset.keyframes.length); i++) {
      cursor += Math.max(1, Math.round(targetPreset.keyframes[i].durationFrames));
    }
    setPlaying(false);
    setFrameFloat(cursor);
  };

  const handleSelectPreset = (preset: AnimatedGesturePreset) => {
    setActiveDiag(null);
    setSelectedPresetId(preset.id);
    if (preset.defaultFraming) setView(preset.defaultFraming);
    setFrameFloat(0);
    setPlaying(true);
  };

  const handleEditCopy = (preset: AnimatedGesturePreset) => {
    setDraft({
      ...preset,
      id: `ag_copy_${Date.now().toString(36)}`,
      name: `${preset.name} (copia)`,
      isBuiltIn: false,
      keyframes: preset.keyframes.map((kf, i) => ({
        ...kf,
        id: `kf_${Date.now()}_${i}`,
      })),
    });
    setCreatorSubModeSignal((s) => ({ mode: 'manual', seq: s.seq + 1 }));
    setTab('create');
    setFrameFloat(0);
    setPlaying(true);
  };

  const handleEditExisting = (preset: AnimatedGesturePreset) => {
    if (preset.isBuiltIn) {
      handleEditCopy(preset);
      return;
    }
    setDraft({
      ...preset,
      keyframes: preset.keyframes.map((kf) => ({ ...kf })),
    });
    setCreatorSubModeSignal((s) => ({ mode: 'manual', seq: s.seq + 1 }));
    setTab('create');
    setFrameFloat(0);
    setPlaying(true);
  };

  const handleSavePreset = (preset: AnimatedGesturePreset) => {
    onUpsertAnimatedGesture?.(preset);
    setSelectedPresetId(preset.id);
    setActiveDiag(null);
    setTab('library');
    setNotice(`"${preset.name}" guardado en Biblioteca y disponible en Escenas.`);
  };

  const availableAngles = getAvailableAnglesFromCapabilities(bundle.capabilities);
  const canRunDiag = availableAngles.includes('q3') && availableAngles.includes('fr');
  const hiddenCount = Math.max(0, allPresets.length - supportedPresets.length);

  return (
    <div className={embedded ? 'space-y-4' : 'max-w-[1380px] mx-auto px-4 lg:px-6 py-5 space-y-5'}>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-md-outline-variant pb-3">
        {embedded ? (
          <p className="text-xs text-md-on-surface-variant">
            Acciones animadas reutilizables en Escenas · filtro automático según las capas del personaje.
          </p>
        ) : (
          <div>
            <h1 className="text-xl font-semibold text-md-on-surface">Taller de gestos</h1>
            <p className="text-xs text-md-on-surface-variant mt-1">
              Acciones animadas reutilizables en Escenas (con filtro estricto según lo que tiene tu personaje).
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 p-1 bg-md-surface-container border border-md-outline-variant rounded-lg">
            <button
              type="button"
              onClick={() => setTab('library')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors whitespace-nowrap tabular-nums ${
                tab === 'library'
                  ? 'bg-md-secondary-container text-md-on-secondary-container'
                  : 'text-md-on-surface-variant hover:text-md-on-surface'
              }`}
            >
              Biblioteca ({supportedPresets.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveDiag(null);
                setTab('create');
                setFrameFloat(0);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                tab === 'create'
                  ? 'bg-md-secondary-container text-md-on-secondary-container'
                  : 'text-md-on-surface-variant hover:text-md-on-surface'
              }`}
            >
              Crear
            </button>
          </div>

          <div className="flex items-center gap-0.5 p-1 bg-md-surface-container border border-md-outline-variant rounded-lg">
            {(['head', 'bust', 'full'] as const).map((vId) => (
              <button
                key={vId}
                type="button"
                onClick={() => setView(vId)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                  view === vId
                    ? 'bg-md-secondary-container text-md-on-secondary-container'
                    : 'text-md-on-surface-variant hover:text-md-on-surface'
                }`}
              >
                {getCameraViewsForBundle(bundle)[vId].label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {notice && (
        <div className="px-3 py-2 text-xs rounded-lg border border-emerald-600/35 dark:border-emerald-500/40 bg-emerald-500/15 text-emerald-900 dark:text-emerald-100">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: Library OR Creator */}
        <div className="lg:col-span-4 space-y-4">
          {tab === 'library' ? (
            <>
              <div className="bg-md-surface-container border border-md-outline-variant rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-medium text-md-on-surface">
                    Gestos compatibles
                  </span>
                  {hiddenCount > 0 && (
                    <span
                      className="text-[10px] text-md-on-surface-variant"
                      title="Se ocultan automáticamente los gestos que requieren capas que este personaje no tiene."
                    >
                      {hiddenCount} ocultos
                    </span>
                  )}
                </div>

                {supportedPresets.length === 0 ? (
                  <p className="text-xs text-md-on-surface-variant px-1 py-3">
                    No hay gestos compatibles con este personaje todavía. Crea uno en la pestaña «Crear».
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-[420px] overflow-y-auto studio-scroll pr-0.5">
                    {supportedPresets.map((preset) => {
                      const active = !activeDiag && preset.id === selectedPresetId;
                      return (
                        <div
                          key={preset.id}
                          onClick={() => handleSelectPreset(preset)}
                          className={`p-2.5 rounded-lg border cursor-pointer transition-colors ${
                            active
                              ? 'bg-md-secondary-container border-md-primary/50 text-md-on-secondary-container'
                              : 'bg-md-surface-lowest border-md-outline-variant text-md-on-surface hover:bg-md-surface-high'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-medium truncate">
                                {preset.name}
                              </div>
                              <div className="text-[10px] text-md-on-surface-variant mt-0.5">
                                {preset.category} · {getAnimatedGestureDurationSec(preset).toFixed(2)}s
                                {preset.loopable ? ' · Ciclo' : ''}
                              </div>
                            </div>
                            <div className="flex items-center gap-0.5 shrink-0">
                              {!preset.isBuiltIn && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleEditExisting(preset);
                                  }}
                                  title="Editar gesto manteniendo su ID"
                                  className="p-1 text-md-on-surface-variant hover:text-amber-700 dark:hover:text-amber-300 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleEditCopy(preset);
                                }}
                                title="Duplicar y editar en Crear"
                                className="p-1 text-md-on-surface-variant hover:text-md-primary cursor-pointer"
                              >
                                <Copy className="w-3 h-3" />
                              </button>
                              {!preset.isBuiltIn && onDeleteAnimatedGesture && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteAnimatedGesture(preset.id);
                                  }}
                                  title="Eliminar gesto personalizado"
                                  className="p-1 text-md-on-surface-variant hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                          {active && preset.description && (
                            <p className="text-[11px] opacity-90 mt-1.5 leading-snug">
                              {preset.description}
                            </p>
                          )}
                          {active && (
                            <div className="mt-2 pt-1.5 border-t border-md-outline-variant/60 text-[10px] text-md-on-surface-variant">
                              Canales:{' '}
                              <span className="text-md-on-secondary-container font-medium">
                                {preset.channels
                                  .map((c) => ANIMATED_GESTURE_CHANNEL_LABELS[c])
                                  .join(', ')}
                              </span>
                              {preset.channels.includes('mouth') && (
                                <>
                                  {' · '}Boca:{' '}
                                  <span className="text-md-on-secondary-container font-medium">
                                    {ANIMATED_GESTURE_MOUTH_MODE_LABELS[preset.mouthMode]}
                                  </span>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Collapsible diagnostic rig tests */}
              {canRunDiag && (
                <div className="bg-md-surface-container border border-md-outline-variant rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowRigTests((v) => !v)}
                    className="w-full px-3 py-2.5 flex items-center justify-between text-xs font-medium text-md-on-surface hover:bg-md-surface-high cursor-pointer"
                  >
                    <span>Pruebas de rig</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${showRigTests ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {showRigTests && (
                    <div className="px-3 pb-3 space-y-2 border-t border-md-outline-variant pt-2">
                      <p className="text-[10px] text-md-on-surface-variant leading-snug">
                        Pruebas técnicas para revisar el rig (no se añaden a escenas).
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDiag('auto_view_turns');
                          setView('bust');
                          setFrameFloat(0);
                          setPlaying(true);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs cursor-pointer ${
                          activeDiag === 'auto_view_turns'
                            ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                            : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-high'
                        }`}
                      >
                        Giros automáticos entre vistas (1–3 poses / Fluida)
                      </button>
                      {activeDiag === 'auto_view_turns' && (
                        <div className="px-1.5 py-1.5 rounded-lg bg-md-surface-lowest border border-md-outline-variant/80 space-y-2">
                          <div className="flex items-center justify-between gap-1 text-[10px] text-md-on-surface-variant">
                            <span>Velocidad del giro</span>
                            <span className="font-mono tabular-nums">
                              {animationStyle === 'fluida'
                                ? `${autoTurnFrames}f continuo`
                                : `${autoTurnFrames === 4 ? '1 pose' : autoTurnFrames === 6 ? '2 poses' : '3 poses'} (mín.)`}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-1">
                            {(
                              [
                                [4, 'Rápido · 4f'],
                                [6, 'Medio · 6f'],
                                [10, 'Amplio · 10f'],
                              ] as Array<[4 | 6 | 10, string]>
                            ).map(([frCount, lbl]) => (
                              <button
                                key={frCount}
                                type="button"
                                onClick={() => {
                                  setAutoTurnFrames(frCount);
                                  setFrameFloat(0);
                                }}
                                className={`px-1.5 py-1 text-[10px] rounded border cursor-pointer tabular-nums ${
                                  autoTurnFrames === frCount
                                    ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                                    : 'border-md-outline-variant text-md-on-surface-variant hover:text-md-on-surface'
                                }`}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                          <label className="flex items-center gap-2 text-[11px] text-md-on-surface cursor-pointer">
                            <input
                              type="checkbox"
                              checked={autoTurnHoldPitch}
                              onChange={(e) => setAutoTurnHoldPitch(e.target.checked)}
                              className="accent-md-primary"
                            />
                            Probar con pitch arriba (−0.45)
                          </label>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDiag('turnaround');
                          setView('full');
                          setFrameFloat(0);
                          setPlaying(true);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs cursor-pointer ${
                          activeDiag === 'turnaround'
                            ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                            : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-high'
                        }`}
                      >
                        Giro 3/4 ↔ Frontal (parpadeo en cruce)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDiag('inverted34');
                          setView('bust');
                          setFrameFloat(0);
                          setPlaying(true);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs cursor-pointer ${
                          activeDiag === 'inverted34'
                            ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                            : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-high'
                        }`}
                      >
                        3/4 Invertido (lunar en mejilla real)
                      </button>
                      {activeDiag === 'inverted34' && (
                        <label className="flex items-center gap-2 text-[11px] text-md-on-surface px-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={preserveMoleSide}
                            onChange={(e) => setPreserveMoleSide(e.target.checked)}
                            className="accent-md-primary"
                          />
                          Mantener lunar en mejilla izquierda
                        </label>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDiag('torso_pitch_arc');
                          setView('full');
                          setFrameFloat(0);
                          setPlaying(true);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs cursor-pointer ${
                          activeDiag === 'torso_pitch_arc'
                            ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                            : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-high'
                        }`}
                      >
                        Arco de inclinación corporal y cuello
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDiag('dual_axis_full');
                          setView('full');
                          setFrameFloat(0);
                          setPlaying(true);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs cursor-pointer ${
                          activeDiag === 'dual_axis_full'
                            ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                            : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-high'
                        }`}
                      >
                        Estrés doble eje (giro + inclinación)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDiag('turnaround_lean');
                          setView('full');
                          setFrameFloat(0);
                          setPlaying(true);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs cursor-pointer ${
                          activeDiag === 'turnaround_lean'
                            ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                            : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-high'
                        }`}
                      >
                        Giro 3/4 ↔ Frontal con inclinación
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDiag('roll_nod_demo');
                          setView('full');
                          setFrameFloat(0);
                          setPlaying(true);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs cursor-pointer ${
                          activeDiag === 'roll_nod_demo'
                            ? 'border-cyan-600 dark:border-cyan-500 bg-cyan-500/15 text-cyan-900 dark:text-cyan-100 font-medium'
                            : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-high'
                        }`}
                      >
                        Ladeo de duda (Frontal) y asentir (3/4)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDiag('roll_3axis_stress');
                          setView('full');
                          setFrameFloat(0);
                          setPlaying(true);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs cursor-pointer ${
                          activeDiag === 'roll_3axis_stress'
                            ? 'border-cyan-600 dark:border-cyan-500 bg-cyan-500/15 text-cyan-900 dark:text-cyan-100 font-medium'
                            : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-high'
                        }`}
                      >
                        Estrés 3 ejes (giro + incl. + ladeo)
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <GestureWorkshopCreator
              bundle={bundle}
              draft={draft}
              onChangeDraft={setDraft}
              isEditingExisting={!draft.isBuiltIn && allPresets.some((p) => p.id === draft.id)}
              onStartNewDraft={() => {
                setDraft(createEmptyGestureDraft());
                setFrameFloat(0);
              }}
              subModeSignal={creatorSubModeSignal}
              currentStudioExpr={baseExpr}
              previewAng={previewAng}
              previewFlipX={previewFlipX}
              onChangePreviewAng={setPreviewAng}
              onTogglePreviewFlipX={() => setPreviewFlipX((f) => !f)}
              activeKeyframeIndex={evaluated.kfIndex}
              onJumpToKeyframe={jumpToKeyframeIndex}
              onSavePreset={handleSavePreset}
            />
          )}
        </div>

        {/* Right Stage & Unified Controls */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-md-surface-container border border-md-outline-variant rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-md-outline-variant flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-md-on-surface truncate">{evaluated.phaseLabel}</span>
              <span className="font-mono tabular-nums text-[11px] text-md-on-surface-variant">
                {evaluated.phaseTip}
              </span>
            </div>
            <div className="stage-checker h-[460px] w-full flex items-center justify-center relative">
              <canvas ref={stageCvRef} className="w-full h-full block" />
            </div>
          </div>

          <div className="bg-md-surface-container border border-md-outline-variant rounded-xl p-4 space-y-3">
            {/* Test bench row: style + base mood + preview view */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-md-outline-variant">
              <div className="flex items-center gap-2 text-xs">
                <span className="text-md-on-surface-variant">Estilo:</span>
                <div className="flex items-center gap-0.5 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded-lg">
                  {(['limitada', 'fluida'] as AnimationStyle[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setAnimationStyle(st)}
                      className={`px-2.5 py-1 text-[11px] rounded-md cursor-pointer ${
                        animationStyle === st
                          ? 'bg-md-secondary-container text-md-on-secondary-container font-medium'
                          : 'text-md-on-surface-variant hover:text-md-on-surface'
                      }`}
                    >
                      {st === 'limitada' ? 'Limitada' : 'Fluida'}
                    </button>
                  ))}
                </div>
                {animationStyle !== 'fluida' && (
                  <div className="flex items-center gap-0.5 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded-lg">
                    {([1, 2, 3] as const).map((cad) => (
                      <button
                        key={cad}
                        type="button"
                        onClick={() => setLimitedCadence(cad)}
                        className={`px-2 py-1 text-[11px] font-mono tabular-nums rounded-md cursor-pointer ${
                          limitedCadence === cad
                            ? 'bg-md-secondary-container text-md-on-secondary-container font-medium'
                            : 'text-md-on-surface-variant hover:text-md-on-surface'
                        }`}
                        title={`Cadencia On ${cad}s`}
                      >
                        {cad}s
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-md-on-surface-variant">Probar sobre:</span>
                <div className="flex items-center gap-0.5 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded-lg">
                  {(
                    [
                      ['neutral', 'Neutra'],
                      ['smile', 'Sonriendo'],
                      ['speaking', 'Hablando'],
                    ] as Array<[PreviewBaseMood, string]>
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPreviewMood(m)}
                      className={`px-2 py-1 text-[11px] rounded-md cursor-pointer ${
                        previewMood === m
                          ? 'bg-md-secondary-container text-md-on-secondary-container font-medium'
                          : 'text-md-on-surface-variant hover:text-md-on-surface'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Playback bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (!playing && frameFloat >= totalFrames - 1) setFrameFloat(0);
                    setPlaying((p) => !p);
                  }}
                  className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded-lg bg-md-primary hover:brightness-110 text-md-on-primary cursor-pointer"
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
                  className="p-1.5 rounded-lg border border-md-outline-variant text-md-on-surface hover:bg-md-surface-high cursor-pointer"
                  title="Cuadro anterior"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setFrameFloat((p) => Math.min(totalFrames - 1, Math.floor(p) + 1));
                  }}
                  className="p-1.5 rounded-lg border border-md-outline-variant text-md-on-surface hover:bg-md-surface-high cursor-pointer"
                  title="Cuadro siguiente"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setFrameFloat(0);
                  }}
                  className="p-1.5 rounded-lg border border-md-outline-variant text-md-on-surface hover:bg-md-surface-high cursor-pointer"
                  title="Reiniciar"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <label className="flex items-center gap-1.5 text-xs text-md-on-surface ml-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={loop}
                    onChange={(e) => setLoop(e.target.checked)}
                    className="accent-md-primary"
                  />
                  Bucle
                </label>
              </div>

              <div className="font-mono tabular-nums text-xs text-md-on-surface-variant">
                Frame <strong className="text-md-on-surface">{currentFrame}</strong> / {totalFrames} (
                {BASE_SCENE_FPS} fps)
              </div>
            </div>

            <input
              type="range"
              min={0}
              max={Math.max(1, totalFrames - 1)}
              step={1}
              value={currentFrame}
              onChange={(e) => {
                setPlaying(false);
                setFrameFloat(parseInt(e.target.value, 10));
              }}
              className="studio-slider"
            />

            {keyframeMarkers.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] text-md-on-surface-variant mr-1">Poses clave:</span>
                {keyframeMarkers.map((mk, idx) => (
                  <button
                    key={`${mk.f}_${idx}`}
                    type="button"
                    onClick={() => {
                      setPlaying(false);
                      setFrameFloat(mk.f);
                    }}
                    className={`px-2 py-0.5 text-[11px] font-mono rounded-md border cursor-pointer transition-colors ${
                      evaluated.kfIndex === idx || Math.abs(currentFrame - mk.f) <= 1
                        ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                        : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-high'
                    }`}
                  >
                    f{mk.f} · {mk.lbl}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
