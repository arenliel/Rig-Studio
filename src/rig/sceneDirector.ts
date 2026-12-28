import {
  bodyPoseToExpressionPatch,
  clampForearmRotation,
  getAvailableAnglesFromCapabilities,
  inferArmBasePass,
  inferBodyPoseIdFromLegacyArms,
  pickContextualBodyArmPair,
  resolveArmEffectiveRule,
  resolveArmPoseForIntentWithFallback,
  resolveArmPoseForView,
  resolveArmPoseId,
  resolveBodyPosesForRig,
  resolveBrowForBundle,
  resolveEyeForBundle,
  resolveRestMouthForBundle,
  type ArmSemanticTag,
} from './armResolver';
import { DEFAULT_EXPRESSION } from './defaultProfiles';
import { applyMouthEmphasis } from './audioEmphasis';
import { applyEasing, type EasingPreset, type SceneTrackLocks } from './sceneLocksAndEasing';
import type { SecondaryAudioConfig } from './sceneAudioMix';
import {
  detectFastSpeechAtTime,
  ensureRichPhraseSegments,
  type ParsedTranscript,
  type ParsedWord,
  type TimedPhoneme,
} from './elevenLabsParser';
import {
  findMatchingVariantToken,
  pickContextualBrowForBeat,
  pickContextualClosedEyeForBlink,
  pickContextualEyeState,
  pickContextualGazeForBeat,
  pickContextualMouthChart,
  pickContextualPupilForBeat,
  pickContextualTearsForBeat,
  type DramaticContext,
} from './morphologySemantics';
import {
  accumulateHairSecondaryEvents,
  BASE_SCENE_FPS,
  computeArmSmearOverride,
  computeChannelTimes,
  computeMouthEvaluationTimeSec,
  evaluateAutomaticEyeSaccade,
  evaluateAutomaticViewTurnFrame,
  evaluateDiscreteBlinkState,
  evaluateIdlePostureFidget,
  evaluateSteppedBreathing,
  findIntermediateArmPose,
  normalizePhonemesForLimited,
  resolveAutomaticViewTurnTotalFrames,
  resolveChannelCadenceTable,
  resolveSceneAnimationStyle,
  type HairSecondaryEventInput,
  type IdlePostureSilenceInfo,
} from './limitedAnimation';
import { LIP_SYNC_CONFIG } from './lipSyncConfig';
import {
  DEFAULT_ANIMATED_GESTURES,
  evaluateAnimatedGestureFrame,
  getAnimatedGestureDurationSec,
  isAnimatedGestureSupportedByRig,
} from './animatedGestures';
import {
  DEFAULT_SCENE_360_CONFIG,
  evaluate360TrajectoryAtTime,
  resolveAutoCharacterView360,
  resolveScene360Config,
  type Beat360Config,
  type Scene360Config,
} from './scene360';
import type {
  AnimatedGesturePreset,
  AnimationChannelId,
  AnimationStyle,
  ArmMotionOverride,
  ArmPoseCode,
  BrowState,
  CameraViewId,
  ChannelCadenceConfig,
  ExpressionState,
  EyeState,
  HeadAngle,
  MouthChartId,
  PupilChoice,
  ReactionFlag,
  RigCapabilities,
  RigDefinition,
  StandardArmIntent,
  TearLevel,
} from '../types/rig';

export type GestureCategory =
  | 'Escucha'
  | 'Alegria'
  | 'Saludo'
  | 'Enojo'
  | 'Reclamo'
  | 'Tension'
  | 'Pregunta'
  | 'Pensar'
  | 'Tristeza'
  | 'Sorpresa'
  | 'Enfasis'
  | 'Personalizado';

export const GESTURE_CATEGORIES: Array<{ id: GestureCategory; label: string }> = [
  { id: 'Escucha', label: 'Escucha / Neutro' },
  { id: 'Alegria', label: 'Alegría / Smirk' },
  { id: 'Saludo', label: 'Saludo' },
  { id: 'Enojo', label: 'Enojo' },
  { id: 'Reclamo', label: 'Reclamo' },
  { id: 'Tension', label: 'Tensión / Rabia' },
  { id: 'Pregunta', label: 'Pregunta / Duda' },
  { id: 'Pensar', label: 'Pensar / Sospecha' },
  { id: 'Tristeza', label: 'Tristeza / Llanto' },
  { id: 'Sorpresa', label: 'Sorpresa' },
  { id: 'Enfasis', label: 'Énfasis / Grito' },
  { id: 'Personalizado', label: 'Personalizado' },
];

export const GESTURE_CATEGORY_LABEL: Record<GestureCategory, string> = Object.fromEntries(
  GESTURE_CATEGORIES.map((c) => [c.id, c.label])
) as Record<GestureCategory, string>;

export type GestureEntryDynamic =
  | 'smooth'
  | 'snap_squash'
  | 'nod_accent'
  | 'tilt_curious'
  | 'impact_shake'
  | 'lean_in';

export type ViewTransitionDynamic =
  | 'cut'
  | 'anticipate_squash'
  | 'smear_turn'
  | 'soft_ease';

export interface GestureRigPatch {
  eyeR: EyeState;
  eyeL: EyeState;
  pupR: PupilChoice;
  pupL: PupilChoice;
  gx: number;
  gy: number;
  browR: BrowState;
  browL: BrowState;
  browRy: number;
  browLy: number;
  browRr: number;
  browLr: number;
  mouthChart: MouthChartId;
  restMouth: string;
  tears: TearLevel;
  armR: ArmPoseCode;
  armL: ArmPoseCode;
  /** Optional standard semantic intents ('rest' | 'palm' | 'point' | 'waist'); legacy armR/armL stay supported. */
  armIntentR?: StandardArmIntent;
  armIntentL?: StandardArmIntent;
  handR?: string;
  handL?: string;
  forearmRotR?: number;
  forearmRotL?: number;
  reactions?: Partial<Record<ReactionFlag, boolean>>;
  headYaw: number;
  headPitch: number;
  headDx: number;
  headDy: number;
  bodyTurn: number;
  bodyPitch?: number;
  headRoll?: number;
  bodyRoll?: number;
}

/**
 * Reusable view-agnostic character performance preset ("Actuación").
 * Never forces a specific character view (3/4, Frontal, Profile); views live on their own track.
 */
export interface GestureAction {
  id: string;
  name: string;
  category: GestureCategory;
  description: string;
  isBuiltIn: boolean;
  entryDynamic: GestureEntryDynamic;
  entryFrames: number;
  /** Optional named BodyPosePreset defined in Estudio (single source of truth for arms per view). */
  bodyPoseId?: string;
  patch: GestureRigPatch;
}

export type CameraMotionMode = 'static' | 'handheld' | 'handheld_intense';
export type CameraZoomMode = 'none' | 'slow_zoom_in' | 'punch_in' | 'slow_zoom_out';

export const CAMERA_MOTION_LABELS: Record<CameraMotionMode, string> = {
  static: 'Estática',
  handheld: 'Inquieta (doc.)',
  handheld_intense: 'Inquieta intensa',
};

export const CAMERA_ZOOM_LABELS: Record<CameraZoomMode, string> = {
  none: 'Sin zoom',
  slow_zoom_in: 'Acercar lento',
  punch_in: 'Punch-in',
  slow_zoom_out: 'Alejar lento',
};

export type StagePositionPreset =
  | 'center'
  | 'left'
  | 'right'
  | 'corner_bl'
  | 'corner_br'
  | 'peek_left'
  | 'peek_right'
  | 'offscreen_l'
  | 'offscreen_r'
  | 'offscreen_t'
  | 'offscreen_b'
  | 'close_center';

export type StageMoveStyle = 'static' | 'slide' | 'walk' | 'hop' | 'drop' | 'pop';

export const STAGE_POSITION_COORDS: Record<
  StagePositionPreset,
  { x: number; y: number; scale: number }
> = {
  center: { x: 0, y: 0, scale: 1 },
  left: { x: -0.38, y: 0, scale: 1 },
  right: { x: 0.38, y: 0, scale: 1 },
  corner_bl: { x: -0.58, y: 0.24, scale: 0.86 },
  corner_br: { x: 0.58, y: 0.24, scale: 0.86 },
  peek_left: { x: -0.78, y: 0.08, scale: 0.94 },
  peek_right: { x: 0.78, y: 0.08, scale: 0.94 },
  offscreen_l: { x: -2.6, y: 0, scale: 1 },
  offscreen_r: { x: 2.6, y: 0, scale: 1 },
  offscreen_t: { x: 0, y: -2.6, scale: 1 },
  offscreen_b: { x: 0, y: 2.6, scale: 1 },
  close_center: { x: 0, y: 0.08, scale: 1.16 },
};

export const STAGE_POSITION_LABELS: Record<StagePositionPreset, string> = {
  center: 'Centro',
  left: 'Izquierda',
  right: 'Derecha',
  corner_bl: 'Esquina inf. izq.',
  corner_br: 'Esquina inf. der.',
  peek_left: 'Asomarse izq.',
  peek_right: 'Asomarse der.',
  offscreen_l: 'Fuera izq.',
  offscreen_r: 'Fuera der.',
  offscreen_t: 'Fuera arriba',
  offscreen_b: 'Fuera abajo',
  close_center: 'Primer plano',
};

export const STAGE_MOVE_STYLE_LABELS: Record<StageMoveStyle, string> = {
  static: 'Estático',
  slide: 'Deslizar',
  walk: 'Caminar',
  hop: 'Saltar',
  drop: 'Caída',
  pop: 'Aparición',
};

export type PipMode = 'none' | 'corner_bl' | 'corner_br' | 'corner_tl' | 'corner_tr';
export type PipShape = 'rounded' | 'circle';

export const PIP_MODE_LABELS: Record<PipMode, string> = {
  none: 'Desactivado',
  corner_bl: 'Inf. izq.',
  corner_br: 'Inf. der.',
  corner_tl: 'Sup. izq.',
  corner_tr: 'Sup. der.',
};

export const PIP_SHAPE_LABELS: Record<PipShape, string> = {
  rounded: 'Tarjeta',
  circle: 'Círculo',
};

/**
 * Exclusive timeline block for Character View / Framing & entry transition dynamics.
 */
export interface ViewBeat {
  id: string;
  startSec: number;
  endSec: number;
  ang: HeadAngle;
  flipX: boolean;
  framing: CameraViewId;
  transition: ViewTransitionDynamic;
  transitionFrames: number;
  /** Optional documentary/reality-show handheld oscillation. */
  cameraMotion?: CameraMotionMode;
  /** Optional smooth zoom push/pull across the shot. */
  zoomMode?: CameraZoomMode;
  /** Peak zoom multiplier when zoomMode !== 'none' (1.04..1.35). */
  zoomAmount?: number;
  /** Optional YouTuber/vlog stage blocking start position. */
  stageFrom?: StagePositionPreset;
  /** Optional YouTuber/vlog stage blocking target position. */
  stageTo?: StagePositionPreset;
  /** Optional movement style between stageFrom and stageTo. */
  stageMoveStyle?: StageMoveStyle;
  /** Optional duration in seconds for the move (clamped to beat duration). */
  stageMoveDurationSec?: number;
  /** Optional per-shot background parallax strength override (0..1). */
  bgParallax?: number;
  /** Optional Picture-in-Picture corner reaction frame mode. */
  pipMode?: PipMode;
  /** Optional Picture-in-Picture frame shape (rounded card or circular webcam bubble). */
  pipShape?: PipShape;
  /** Optional 360° floor target and camera framing configuration when background.mode === 'bg360'. */
  bg360?: Beat360Config;
  /** Optional visual easing curve for camera/zoom/stage transitions in this shot. */
  easing?: EasingPreset;
  /** When true, AI Director and local rules cannot overwrite or delete this shot. */
  locked?: boolean;
}

/**
 * Timeline block applying a reusable view-agnostic GestureAction over the active ViewBeat.
 */
export interface GestureBeat {
  id: string;
  startSec: number;
  endSec: number;
  gestureId: string;
  bodyPoseId?: string;
  entryDynamic?: GestureEntryDynamic;
  /** Optional visual easing curve for gesture blend entry. */
  easing?: EasingPreset;
  /** Optional per-beat cadence override (3=reposo, 2=gesto, 1=golpe) in limitada/personalizada modes. */
  cadence?: 1 | 2 | 3;
  overrides?: Partial<GestureRigPatch>;
  note?: string;
  /** When true, AI Director and local rules cannot overwrite or delete this beat. */
  locked?: boolean;
}

export interface SceneAccentMarker {
  id: string;
  timeSec: number;
  kind:
    | 'blink'
    | 'head_bob'
    | 'squash_pop'
    | 'impact_bw'
    | 'cam_shake'
    | 'cam_shake_heavy'
    | 'jump_pop'
    | 'cam_zoom_pop'
    | 'animated_gesture';
  durationSec: number;
  /** Optional closed-eye variant when kind === 'blink' (e.g. Softly-Closed, Tight-Closed, Closed). */
  blinkEyeState?: EyeState;
  /** Used when kind === 'animated_gesture' (references Taller de gestos preset id). */
  gesturePresetId?: string;
  repeatCount?: number;
  /** When true, AI Director and local rules cannot overwrite or delete this accent. */
  locked?: boolean;
}

export type SceneOutputPresetId = '16:9' | '9:16' | '1:1' | '4:5' | 'custom';

export interface SceneOutputPreset {
  id: SceneOutputPresetId;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
  hint: string;
}

export const SCENE_OUTPUT_PRESETS: SceneOutputPreset[] = [
  {
    id: '16:9',
    label: 'Horizontal 16:9',
    shortLabel: '16:9',
    width: 1920,
    height: 1080,
    hint: 'YouTube · Escritorio',
  },
  {
    id: '9:16',
    label: 'Vertical 9:16',
    shortLabel: '9:16',
    width: 1080,
    height: 1920,
    hint: 'TikTok · Reels · Shorts',
  },
  {
    id: '1:1',
    label: 'Cuadrado 1:1',
    shortLabel: '1:1',
    width: 1080,
    height: 1080,
    hint: 'Instagram · Post',
  },
  {
    id: '4:5',
    label: 'Vertical 4:5',
    shortLabel: '4:5',
    width: 1080,
    height: 1350,
    hint: 'Feed Instagram',
  },
  {
    id: 'custom',
    label: 'Personalizado',
    shortLabel: 'Libre',
    width: 1920,
    height: 1080,
    hint: 'Ancho × Alto libre',
  },
];

export interface SceneOutputConfig {
  preset: SceneOutputPresetId;
  width: number;
  height: number;
  /** Preview-only Action/Title safe guides (and social UI overlay on 9:16). */
  showSafeGuides: boolean;
  /** Character zoom multiplier inside the output composition frame (1 = fit framing). */
  charScale: number;
  /** Horizontal offset as fraction of output width (-1..1). */
  charOffsetX: number;
  /** Vertical offset as fraction of output height (-1..1). */
  charOffsetY: number;
  /** Background color used when exporting MP4 (H.264 has no alpha) while background.mode is transparent. */
  mp4FallbackColor: string;
}

export type SceneBackgroundMode = 'transparent' | 'color' | 'image' | 'bg360';

export interface SceneBackgroundConfig {
  mode: SceneBackgroundMode;
  color: string;
  imageName: string | null;
  imageFit: 'cover' | 'contain';
  imageOpacity: number;
  imageBlurPx: number;
  imageScale: number;
  imageOffsetX: number;
  imageOffsetY: number;
  /** Subtle counter-parallax strength relative to camera/stage motion (0..1). */
  parallaxStrength?: number;
  /** 360° panoramic environment configuration when mode === 'bg360'. */
  bg360?: Scene360Config;
}

export const DEFAULT_SCENE_OUTPUT: SceneOutputConfig = {
  preset: '16:9',
  width: 1920,
  height: 1080,
  showSafeGuides: true,
  charScale: 1,
  charOffsetX: 0,
  charOffsetY: 0,
  mp4FallbackColor: '#0F172A',
};

export const DEFAULT_SCENE_BACKGROUND: SceneBackgroundConfig = {
  mode: 'transparent',
  color: '#0F172A',
  imageName: null,
  imageFit: 'cover',
  imageOpacity: 1,
  imageBlurPx: 0,
  imageScale: 1,
  imageOffsetX: 0,
  imageOffsetY: 0,
  parallaxStrength: 0,
};

export function clampEvenDimension(value: number, fallback: number): number {
  const n = Number.isFinite(value) ? Math.round(value) : fallback;
  const clamped = Math.max(256, Math.min(3840, n));
  return clamped % 2 === 0 ? clamped : clamped - 1;
}

export function resolveSceneOutput(scene: Pick<SceneProject, 'output'>): SceneOutputConfig {
  const raw = scene.output;
  if (!raw) return { ...DEFAULT_SCENE_OUTPUT };
  return {
    preset: raw.preset ?? DEFAULT_SCENE_OUTPUT.preset,
    width: clampEvenDimension(raw.width, DEFAULT_SCENE_OUTPUT.width),
    height: clampEvenDimension(raw.height, DEFAULT_SCENE_OUTPUT.height),
    showSafeGuides:
      typeof raw.showSafeGuides === 'boolean'
        ? raw.showSafeGuides
        : DEFAULT_SCENE_OUTPUT.showSafeGuides,
    charScale:
      typeof raw.charScale === 'number' && Number.isFinite(raw.charScale)
        ? Math.max(0.35, Math.min(2.6, raw.charScale))
        : 1,
    charOffsetX:
      typeof raw.charOffsetX === 'number' && Number.isFinite(raw.charOffsetX)
        ? Math.max(-1, Math.min(1, raw.charOffsetX))
        : 0,
    charOffsetY:
      typeof raw.charOffsetY === 'number' && Number.isFinite(raw.charOffsetY)
        ? Math.max(-1, Math.min(1, raw.charOffsetY))
        : 0,
    mp4FallbackColor:
      typeof raw.mp4FallbackColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.mp4FallbackColor)
        ? raw.mp4FallbackColor
        : DEFAULT_SCENE_OUTPUT.mp4FallbackColor,
  };
}

export function resolveSceneBackground(
  scene: Pick<SceneProject, 'background'>
): SceneBackgroundConfig {
  const raw = scene.background;
  if (!raw) return { ...DEFAULT_SCENE_BACKGROUND };
  const mode: SceneBackgroundMode =
    raw.mode === 'color' || raw.mode === 'image' || raw.mode === 'transparent' || raw.mode === 'bg360'
      ? raw.mode
      : 'transparent';
  return {
    mode,
    color:
      typeof raw.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.color)
        ? raw.color
        : DEFAULT_SCENE_BACKGROUND.color,
    imageName: typeof raw.imageName === 'string' ? raw.imageName : null,
    imageFit: raw.imageFit === 'contain' ? 'contain' : 'cover',
    imageOpacity:
      typeof raw.imageOpacity === 'number' && Number.isFinite(raw.imageOpacity)
        ? Math.max(0.05, Math.min(1, raw.imageOpacity))
        : 1,
    imageBlurPx:
      typeof raw.imageBlurPx === 'number' && Number.isFinite(raw.imageBlurPx)
        ? Math.max(0, Math.min(28, raw.imageBlurPx))
        : 0,
    imageScale:
      typeof raw.imageScale === 'number' && Number.isFinite(raw.imageScale)
        ? Math.max(0.5, Math.min(2.5, raw.imageScale))
        : 1,
    imageOffsetX:
      typeof raw.imageOffsetX === 'number' && Number.isFinite(raw.imageOffsetX)
        ? Math.max(-1, Math.min(1, raw.imageOffsetX))
        : 0,
    imageOffsetY:
      typeof raw.imageOffsetY === 'number' && Number.isFinite(raw.imageOffsetY)
        ? Math.max(-1, Math.min(1, raw.imageOffsetY))
        : 0,
    parallaxStrength:
      typeof raw.parallaxStrength === 'number' && Number.isFinite(raw.parallaxStrength)
        ? Math.max(0, Math.min(1, raw.parallaxStrength))
        : 0,
    ...(mode === 'bg360' || raw.bg360
      ? { bg360: resolveScene360Config(raw.bg360 ?? DEFAULT_SCENE_360_CONFIG) }
      : {}),
  };
}

export interface SceneProject {
  version: '1.0.0';
  name: string;
  /** Export and playback frame rate (default 24 fps). */
  fps: 12 | 24 | 25 | 30;
  /** Animation style for playback/export. Legacy saved scenes without this field resolve as 'fluida'. */
  animationStyle?: AnimationStyle;
  /** Optional per-channel cadence & phase overrides used when animationStyle === 'personalizada'. */
  channelCadence?: Partial<Record<AnimationChannelId, Partial<ChannelCadenceConfig>>>;
  durationSec: number;
  audioName: string | null;
  transcriptName: string | null;
  transcript: ParsedTranscript | null;
  viewBeats: ViewBeat[];
  gestureBeats: GestureBeat[];
  accents: SceneAccentMarker[];
  /** Scene-only gestures or local overrides of Master Library expressions (isolated to this scene). */
  sceneGestures?: GestureAction[];
  /** Animated gestures specific to this scene (e.g. imported from .scene.json). */
  sceneAnimatedGestures?: AnimatedGesturePreset[];
  /** Master Library expression IDs explicitly added to this scene's active cast. */
  pinnedCastIds?: string[];
  output?: SceneOutputConfig;
  background?: SceneBackgroundConfig;
  /** Optional track-level locks preventing AI or local rules from overwriting a track. */
  trackLocks?: SceneTrackLocks;
  /** Optional secondary BGM/SFX audio track settings (audio blob stored in IndexedDB). */
  secondaryAudio?: SecondaryAudioConfig;
  enableAutoBlink: boolean;
  enableHeadBob: boolean;
  enableHairLag: boolean;
  enableSquashStretch: boolean;
  /**
   * Optional dynamic mouth scaling when audio peaks or volume emphasis are detected.
   * Disabled (false) by default so mouth charts and rest mouth maintain constant natural 1:1 scale.
   */
  enableAudioPeakMouthScale?: boolean;
}

export const SCENE_STORAGE_KEY = 'aren-rig-studio-scene-v1';

export function createDefaultSceneProject(): SceneProject {
  return {
    version: '1.0.0',
    name: 'Escena 01',
    fps: 24,
    animationStyle: 'limitada',
    durationSec: 12,
    audioName: null,
    transcriptName: null,
    transcript: null,
    viewBeats: [
      {
        id: 'vb_0',
        startSec: 0,
        endSec: 12,
        ang: 'q3',
        flipX: false,
        framing: 'bust',
        transition: 'cut',
        transitionFrames: 6,
      },
    ],
    gestureBeats: [
      {
        id: 'gb_0',
        startSec: 0,
        endSec: 12,
        gestureId: 'escucha_neutro',
      },
    ],
    accents: [
      { id: 'ac_init_blk', timeSec: 2.2, kind: 'blink', durationSec: 0.16 },
    ],
    enableAutoBlink: true,
    enableHeadBob: true,
    enableHairLag: true,
    enableSquashStretch: true,
    enableAudioPeakMouthScale: false,
    output: { ...DEFAULT_SCENE_OUTPUT },
    background: { ...DEFAULT_SCENE_BACKGROUND },
  };
}

export function loadStoredSceneProject(): SceneProject {
  try {
    const raw = localStorage.getItem(SCENE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SceneProject;
      if (parsed && Array.isArray(parsed.viewBeats) && Array.isArray(parsed.gestureBeats)) {
        return parsed;
      }
    }
  } catch {
    // ignore corrupted localStorage
  }
  return createDefaultSceneProject();
}

export function saveStoredSceneProject(scene: SceneProject): void {
  try {
    localStorage.setItem(SCENE_STORAGE_KEY, JSON.stringify(scene));
  } catch {
    // ignore storage quota
  }
}

export const GESTURE_LIBRARY_STORAGE_KEY = 'aren-rig-studio-gestures-v1';

export const VIEW_TRANSITION_LABELS: Record<ViewTransitionDynamic, string> = {
  cut: 'Corte directo (1f)',
  anticipate_squash: 'Anticipación + Squash/Stretch',
  smear_turn: 'Giro rápido con Smear',
  soft_ease: 'Barrido suave + Hair Lag',
};

export const GESTURE_DYNAMIC_LABELS: Record<GestureEntryDynamic, string> = {
  smooth: 'Suave',
  snap_squash: 'Golpe Squash + Hair Lag',
  nod_accent: 'Asentimiento de énfasis',
  tilt_curious: 'Inclinación de duda',
  impact_shake: 'Impacto + Sacudida',
  lean_in: 'Acercarse a cámara (Lean-in)',
};

export const DEFAULT_GESTURES: GestureAction[] = [
  {
    id: 'escucha_neutro',
    name: 'Escucha / Espera',
    category: 'Escucha',
    description: 'Postura relajada de atención o pausa ambiental antes de hablar.',
    isBuiltIn: true,
    entryDynamic: 'smooth',
    entryFrames: 5,
    patch: {
      eyeR: 'Open',
      eyeL: 'Open',
      pupR: 'auto',
      pupL: 'auto',
      gx: 0,
      gy: 0,
      browR: 'Neutral',
      browL: 'Neutral',
      browRy: 0,
      browLy: 0,
      browRr: 0,
      browLr: 0,
      mouthChart: 'Neutral',
      restMouth: 'Neutral',
      tears: 'none',
      armR: 'B.rest',
      armL: 'B.rest',
      headYaw: 0,
      headPitch: 0,
      headDx: 0,
      headDy: 0,
      bodyTurn: 0,
    },
  },
  {
    id: 'saludar',
    name: 'Saludar',
    category: 'Saludo',
    description: 'Sonrisa abierta, cejas elevadas y brazo en gesto amigable.',
    isBuiltIn: true,
    entryDynamic: 'snap_squash',
    entryFrames: 4,
    patch: {
      eyeR: 'Neutral',
      eyeL: 'Neutral',
      pupR: 'auto',
      pupL: 'auto',
      gx: 0,
      gy: 0,
      browR: 'Raised',
      browL: 'Raised',
      browRy: -3,
      browLy: -3,
      browRr: 0,
      browLr: 0,
      mouthChart: 'Smirk',
      restMouth: 'Smirk',
      tears: 'none',
      armR: 'B.palm',
      armL: 'F.palm',
      handL: 'Open',
      headYaw: 0.1,
      headPitch: -0.15,
      headDx: 0,
      headDy: -2,
      bodyTurn: 0.1,
    },
  },
  {
    id: 'reclamo_senalando',
    name: 'Reclamo / Señalar',
    category: 'Reclamo',
    description: 'Ceño fruncido, brazo acusador señalando y boca tensa o enojada.',
    isBuiltIn: true,
    entryDynamic: 'snap_squash',
    entryFrames: 3,
    patch: {
      eyeR: 'Narrowed',
      eyeL: 'Narrowed',
      pupR: 'auto',
      pupL: 'auto',
      gx: 0,
      gy: 0,
      browR: 'Downward',
      browL: 'Downward',
      browRy: 2,
      browLy: 2,
      browRr: 4,
      browLr: 4,
      mouthChart: 'Angry',
      restMouth: 'Downturn-Pouting',
      tears: 'none',
      armR: 'B.point',
      armL: 'F.waist',
      handR: 'Point',
      headYaw: -0.12,
      headPitch: 0.12,
      headDx: 0,
      headDy: 2,
      bodyTurn: -0.15,
      reactions: { angerVein: true },
    },
  },
  {
    id: 'pregunta_duda',
    name: 'Pregunta / Duda',
    category: 'Pregunta',
    description: 'Ceja asimétrica alzada, ligera inclinación de cabeza y palma arriba.',
    isBuiltIn: true,
    entryDynamic: 'tilt_curious',
    entryFrames: 5,
    patch: {
      eyeR: 'Open',
      eyeL: 'Lower-Lifted',
      pupR: 'auto',
      pupL: 'auto',
      gx: 3,
      gy: -1,
      browR: 'Raised',
      browL: 'Furrowed',
      browRy: -3,
      browLy: 1,
      browRr: -2,
      browLr: 2,
      mouthChart: 'Neutral',
      restMouth: 'Smirk',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.palm',
      handL: 'Open',
      headYaw: 0.2,
      headPitch: -0.1,
      headDx: 2,
      headDy: -2,
      bodyTurn: 0.08,
    },
  },
  {
    id: 'pensar',
    name: 'Pensar / Sospecha',
    category: 'Pensar',
    description: 'Mirada lateral, ceño pensativo y postura de brazos recogida.',
    isBuiltIn: true,
    entryDynamic: 'smooth',
    entryFrames: 6,
    patch: {
      eyeR: 'Thin-Narrowed',
      eyeL: 'Thin-Narrowed',
      pupR: 'auto',
      pupL: 'auto',
      gx: 5,
      gy: -2,
      browR: 'Furrowed',
      browL: 'Furrowed',
      browRy: 0,
      browLy: -2,
      browRr: 0,
      browLr: 0,
      mouthChart: 'Disgust',
      restMouth: 'Closed-Lower-Lip',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.waist',
      headYaw: 0.35,
      headPitch: -0.2,
      headDx: 0,
      headDy: 0,
      bodyTurn: 0.15,
    },
  },
  {
    id: 'rabia_contenida',
    name: 'Rabia Contenida / Asco',
    category: 'Tension',
    description: 'Ojos entrecerrados, dientes apretados o comisuras hacia abajo.',
    isBuiltIn: true,
    entryDynamic: 'nod_accent',
    entryFrames: 4,
    patch: {
      eyeR: 'Lower-Lifted',
      eyeL: 'Narrowed',
      pupR: 'Narrow-Pupils',
      pupL: 'Narrow-Pupils',
      gx: 0,
      gy: 0,
      browR: 'Furrowed-Frown',
      browL: 'Furrowed-Frown',
      browRy: 3,
      browLy: 3,
      browRr: 6,
      browLr: 6,
      mouthChart: 'Clenched',
      restMouth: 'Nervous-Lips',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.waist',
      handR: 'Fist',
      handL: 'Fist',
      headYaw: -0.05,
      headPitch: 0.25,
      headDx: 0,
      headDy: 3,
      bodyTurn: -0.08,
      reactions: { foreheadShadow: true },
    },
  },
  {
    id: 'grito_enfasis',
    name: 'Grito / Énfasis Máximo',
    category: 'Enfasis',
    description: 'Ojos bien abiertos, boca amplia y golpe de squash & stretch.',
    isBuiltIn: true,
    entryDynamic: 'impact_shake',
    entryFrames: 3,
    patch: {
      eyeR: 'Wide-Open',
      eyeL: 'Wide-Open',
      pupR: 'Wide-Pupils',
      pupL: 'Wide-Pupils',
      gx: 0,
      gy: 0,
      browR: 'Downward',
      browL: 'Downward',
      browRy: -3,
      browLy: -3,
      browRr: 8,
      browLr: 8,
      mouthChart: 'Angry',
      restMouth: 'Wide-Open-Jaw-Drop',
      tears: 'none',
      armR: 'B.point',
      armL: 'F.palm',
      handR: 'Open',
      handL: 'Open',
      headYaw: 0,
      headPitch: -0.25,
      headDx: 0,
      headDy: -4,
      bodyTurn: 0,
      reactions: { angerVein: true },
    },
  },
  {
    id: 'enojo_directo',
    name: 'Enojo Directo',
    category: 'Enojo',
    description: 'Mirada fija entrecerrada, cejas hacia abajo y puchero tenso.',
    isBuiltIn: true,
    entryDynamic: 'snap_squash',
    entryFrames: 4,
    patch: {
      eyeR: 'Narrowed',
      eyeL: 'Narrowed',
      pupR: 'auto',
      pupL: 'auto',
      gx: 0,
      gy: 0,
      browR: 'Downward',
      browL: 'Downward',
      browRy: 2,
      browLy: 2,
      browRr: 5,
      browLr: 5,
      mouthChart: 'Angry',
      restMouth: 'Downturn-Pouting',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.waist',
      headYaw: 0,
      headPitch: 0.1,
      headDx: 0,
      headDy: 1,
      bodyTurn: 0,
    },
  },
  {
    id: 'fastidio_frio',
    name: 'Fastidio Frío',
    category: 'Enojo',
    description: 'Párpado inferior alzado, ceño fruncido asimétrico y labio apretado.',
    isBuiltIn: true,
    entryDynamic: 'smooth',
    entryFrames: 5,
    patch: {
      eyeR: 'Open',
      eyeL: 'Lower-Lifted',
      pupR: 'auto',
      pupL: 'auto',
      gx: 2,
      gy: 0,
      browR: 'Neutral',
      browL: 'Furrowed',
      browRy: 0,
      browLy: 2,
      browRr: 0,
      browLr: 3,
      mouthChart: 'Clenched',
      restMouth: 'Closed-Lower-Lip',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.waist',
      headYaw: 0.1,
      headPitch: 0.05,
      headDx: 0,
      headDy: 0,
      bodyTurn: 0,
    },
  },
  {
    id: 'smirk_confiado',
    name: 'Smirk Confiado',
    category: 'Alegria',
    description: 'Sonrisa ladeada con ceja derecha alzada y actitud segura.',
    isBuiltIn: true,
    entryDynamic: 'nod_accent',
    entryFrames: 4,
    patch: {
      eyeR: 'Open',
      eyeL: 'Neutral',
      pupR: 'auto',
      pupL: 'auto',
      gx: 0,
      gy: 0,
      browR: 'Raised',
      browL: 'Neutral',
      browRy: -3,
      browLy: 0,
      browRr: -2,
      browLr: 0,
      mouthChart: 'Smirk',
      restMouth: 'Smirk',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.waist',
      headYaw: 0.08,
      headPitch: -0.05,
      headDx: 0,
      headDy: 0,
      bodyTurn: 0.05,
    },
  },
  {
    id: 'sonrisa_abierta',
    name: 'Sonrisa Abierta',
    category: 'Alegria',
    description: 'Expresión cálida y amigable con sonrisa enseñando dientes.',
    isBuiltIn: true,
    entryDynamic: 'smooth',
    entryFrames: 5,
    patch: {
      eyeR: 'Neutral',
      eyeL: 'Neutral',
      pupR: 'auto',
      pupL: 'auto',
      gx: 0,
      gy: 0,
      browR: 'Neutral',
      browL: 'Neutral',
      browRy: -4,
      browLy: -4,
      browRr: 0,
      browLr: 0,
      mouthChart: 'Smirk',
      restMouth: 'Smile-Teeth',
      tears: 'none',
      armR: 'B.palm',
      armL: 'F.palm',
      headYaw: 0,
      headPitch: -0.05,
      headDx: 0,
      headDy: -1,
      bodyTurn: 0,
    },
  },
  {
    id: 'burla_lengua',
    name: 'Burla / Pícaro',
    category: 'Alegria',
    description: 'Guiño juguetón con ceja levantada y lengua afuera en reposo.',
    isBuiltIn: true,
    entryDynamic: 'tilt_curious',
    entryFrames: 4,
    patch: {
      eyeR: 'Neutral',
      eyeL: 'Neutral',
      pupR: 'auto',
      pupL: 'auto',
      gx: 3,
      gy: -1,
      browR: 'Raised',
      browL: 'Neutral',
      browRy: -4,
      browLy: 0,
      browRr: -3,
      browLr: 0,
      mouthChart: 'Smirk',
      restMouth: 'Tongue-Out',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.waist',
      headYaw: 0.15,
      headPitch: -0.1,
      headDx: 0,
      headDy: -1,
      bodyTurn: 0.08,
    },
  },
  {
    id: 'sorpresa_impacto',
    name: 'Sorpresa / Asombro',
    category: 'Sorpresa',
    description: 'Ojos bien abiertos, cejas altas y boca abierta de sorpresa.',
    isBuiltIn: true,
    entryDynamic: 'snap_squash',
    entryFrames: 3,
    patch: {
      eyeR: 'Wide-Open',
      eyeL: 'Wide-Open',
      pupR: 'Wide-Pupils',
      pupL: 'Wide-Pupils',
      gx: 0,
      gy: 0,
      browR: 'Raised',
      browL: 'Raised',
      browRy: -6,
      browLy: -6,
      browRr: 0,
      browLr: 0,
      mouthChart: 'Neutral',
      restMouth: 'Open-Jaw-Drop',
      tears: 'none',
      armR: 'B.palm',
      armL: 'F.palm',
      headYaw: 0,
      headPitch: -0.15,
      headDx: 0,
      headDy: -3,
      bodyTurn: 0,
    },
  },
  {
    id: 'llanto_tristeza',
    name: 'Llanto / Tristeza',
    category: 'Tristeza',
    description: 'Ojos suavemente cerrados, cejas caídas hacia arriba y lágrimas.',
    isBuiltIn: true,
    entryDynamic: 'smooth',
    entryFrames: 6,
    patch: {
      eyeR: 'Softly-Closed',
      eyeL: 'Softly-Closed',
      pupR: 'auto',
      pupL: 'auto',
      gx: 0,
      gy: 2,
      browR: 'Upward',
      browL: 'Upward',
      browRy: -2,
      browLy: -2,
      browRr: -5,
      browLr: -5,
      mouthChart: 'Disgust',
      restMouth: 'Downturned-Lips',
      tears: 'big',
      armR: 'B.rest',
      armL: 'B.rest',
      headYaw: -0.05,
      headPitch: 0.2,
      headDx: 0,
      headDy: 3,
      bodyTurn: -0.05,
    },
  },
  // --- Escucha (4 adicionales => 5 total) ---
  {
    id: 'escucha_calma_atenta',
    name: 'Escucha Atenta',
    category: 'Escucha',
    description: 'Mirada centrada, cejas relajadas y leve inclinación interesada.',
    isBuiltIn: true,
    entryDynamic: 'smooth',
    entryFrames: 5,
    patch: {
      eyeR: 'Open',
      eyeL: 'Open',
      pupR: 'auto',
      pupL: 'auto',
      gx: 1,
      gy: 0,
      browR: 'Neutral',
      browL: 'Neutral',
      browRy: -1,
      browLy: -1,
      browRr: 0,
      browLr: 0,
      mouthChart: 'Neutral',
      restMouth: 'Neutral',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.rest',
      headYaw: 0.08,
      headPitch: -0.05,
      headDx: 0,
      headDy: 0,
      bodyTurn: 0.04,
    },
  },
  {
    id: 'escucha_amable',
    name: 'Escucha Amable',
    category: 'Escucha',
    description: 'Ojos neutros suaves con sonrisa ligera de cortesía.',
    isBuiltIn: true,
    entryDynamic: 'smooth',
    entryFrames: 5,
    patch: {
      eyeR: 'Neutral',
      eyeL: 'Neutral',
      pupR: 'auto',
      pupL: 'auto',
      gx: 0,
      gy: 0,
      browR: 'Neutral',
      browL: 'Neutral',
      browRy: -2,
      browLy: -2,
      browRr: 0,
      browLr: 0,
      mouthChart: 'Smirk',
      restMouth: 'Smirk',
      tears: 'none',
      armR: 'B.rest',
      armL: 'B.rest',
      headYaw: 0.05,
      headPitch: -0.04,
      headDx: 0,
      headDy: 0,
      bodyTurn: 0,
    },
  },
  {
    id: 'escucha_distraida',
    name: 'Escucha Distraída',
    category: 'Escucha',
    description: 'Párpado superior relajado, mirada lateral y postura indiferente.',
    isBuiltIn: true,
    entryDynamic: 'smooth',
    entryFrames: 6,
    patch: {
      eyeR: 'Upper-Closed',
      eyeL: 'Upper-Closed',
      pupR: 'auto',
      pupL: 'auto',
      gx: -6,
      gy: 1,
      browR: 'Neutral',
      browL: 'Neutral',
      browRy: 2,
      browLy: 2,
      browRr: 0,
      browLr: 0,
      mouthChart: 'Neutral',
      restMouth: 'Closed-Lower-Lip',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.waist',
      headYaw: -0.15,
      headPitch: 0.05,
      headDx: 0,
      headDy: 0,
      bodyTurn: -0.08,
    },
  },
  {
    id: 'escucha_cintura',
    name: 'Espera en Cintura',
    category: 'Escucha',
    description: 'Brazo en cintura escuchando con calma y firmeza.',
    isBuiltIn: true,
    entryDynamic: 'nod_accent',
    entryFrames: 4,
    patch: {
      eyeR: 'Neutral',
      eyeL: 'Open',
      pupR: 'auto',
      pupL: 'auto',
      gx: 0,
      gy: 0,
      browR: 'Neutral',
      browL: 'Neutral',
      browRy: 0,
      browLy: 0,
      browRr: 0,
      browLr: 0,
      mouthChart: 'Neutral',
      restMouth: 'Neutral',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.waist',
      headYaw: 0,
      headPitch: 0,
      headDx: 0,
      headDy: 0,
      bodyTurn: 0.05,
    },
  },
  // --- Alegría (2 adicionales => 5 total) ---
  {
    id: 'alegria_radiante',
    name: 'Alegría Radiante',
    category: 'Alegria',
    description: 'Ojos cerrados sonrientes, sonrisa amplia con dientes y palmas abiertas.',
    isBuiltIn: true,
    entryDynamic: 'snap_squash',
    entryFrames: 4,
    patch: {
      eyeR: 'Softly-Closed',
      eyeL: 'Softly-Closed',
      pupR: 'auto',
      pupL: 'auto',
      gx: 0,
      gy: 0,
      browR: 'Raised',
      browL: 'Raised',
      browRy: -5,
      browLy: -5,
      browRr: 0,
      browLr: 0,
      mouthChart: 'Smirk',
      restMouth: 'Smile-Teeth',
      tears: 'none',
      armR: 'B.palm',
      armL: 'F.palm',
      headYaw: 0,
      headPitch: -0.15,
      headDx: 0,
      headDy: -3,
      bodyTurn: 0,
      reactions: { blush: true },
    },
  },
  {
    id: 'alegria_complice',
    name: 'Sonrisa Cómplice',
    category: 'Alegria',
    description: 'Guiño ligero de lado, cejas arqueadas y mano en cintura.',
    isBuiltIn: true,
    entryDynamic: 'tilt_curious',
    entryFrames: 4,
    patch: {
      eyeR: 'Closed',
      eyeL: 'Open',
      pupR: 'auto',
      pupL: 'auto',
      gx: 4,
      gy: 0,
      browR: 'Raised',
      browL: 'Raised',
      browRy: -3,
      browLy: -4,
      browRr: -2,
      browLr: 0,
      mouthChart: 'Smirk',
      restMouth: 'Smirk',
      tears: 'none',
      armR: 'B.point',
      armL: 'F.waist',
      headYaw: 0.16,
      headPitch: -0.08,
      headDx: 0,
      headDy: 0,
      bodyTurn: 0.1,
    },
  },
  // --- Saludo (4 adicionales => 5 total) ---
  {
    id: 'saludo_casual',
    name: 'Saludo Casual',
    category: 'Saludo',
    description: 'Saludo relajado con palma frontal y media sonrisa.',
    isBuiltIn: true,
    entryDynamic: 'smooth',
    entryFrames: 5,
    patch: {
      eyeR: 'Open',
      eyeL: 'Open',
      pupR: 'auto',
      pupL: 'auto',
      gx: 0,
      gy: 0,
      browR: 'Raised',
      browL: 'Neutral',
      browRy: -2,
      browLy: -1,
      browRr: 0,
      browLr: 0,
      mouthChart: 'Smirk',
      restMouth: 'Smirk',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.palm',
      headYaw: 0.08,
      headPitch: -0.06,
      headDx: 0,
      headDy: 0,
      bodyTurn: 0.06,
    },
  },
  {
    id: 'saludo_energetico',
    name: 'Saludo Energético',
    category: 'Saludo',
    description: 'Saludo entusiasta con cejas muy altas y brazos expresivos.',
    isBuiltIn: true,
    entryDynamic: 'snap_squash',
    entryFrames: 3,
    patch: {
      eyeR: 'Wide-Open',
      eyeL: 'Wide-Open',
      pupR: 'auto',
      pupL: 'auto',
      gx: 0,
      gy: -1,
      browR: 'Raised',
      browL: 'Raised',
      browRy: -5,
      browLy: -5,
      browRr: 0,
      browLr: 0,
      mouthChart: 'Smirk',
      restMouth: 'Smile-Teeth',
      tears: 'none',
      armR: 'B.palm',
      armL: 'F.palm',
      headYaw: 0,
      headPitch: -0.18,
      headDx: 0,
      headDy: -3,
      bodyTurn: 0.12,
    },
  },
  {
    id: 'saludo_asentir',
    name: 'Saludo Corto / Asentir',
    category: 'Saludo',
    description: 'Inclinación cortés de cabeza con ojos entrecerrados amables.',
    isBuiltIn: true,
    entryDynamic: 'nod_accent',
    entryFrames: 4,
    patch: {
      eyeR: 'Softly-Closed',
      eyeL: 'Softly-Closed',
      pupR: 'auto',
      pupL: 'auto',
      gx: 0,
      gy: 0,
      browR: 'Neutral',
      browL: 'Neutral',
      browRy: -2,
      browLy: -2,
      browRr: 0,
      browLr: 0,
      mouthChart: 'Smirk',
      restMouth: 'Smirk',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.waist',
      headYaw: 0,
      headPitch: 0.22,
      headDx: 0,
      headDy: 2,
      bodyTurn: 0,
    },
  },
  {
    id: 'saludo_picaro',
    name: 'Saludo Pícaro',
    category: 'Saludo',
    description: 'Saludo confiado señalando ligeramente con smirk.',
    isBuiltIn: true,
    entryDynamic: 'tilt_curious',
    entryFrames: 4,
    patch: {
      eyeR: 'Neutral',
      eyeL: 'Lower-Lifted',
      pupR: 'auto',
      pupL: 'auto',
      gx: 3,
      gy: 0,
      browR: 'Raised',
      browL: 'Neutral',
      browRy: -3,
      browLy: 0,
      browRr: -2,
      browLr: 0,
      mouthChart: 'Smirk',
      restMouth: 'Smirk',
      tears: 'none',
      armR: 'B.point',
      armL: 'F.rest',
      headYaw: 0.14,
      headPitch: -0.1,
      headDx: 0,
      headDy: 0,
      bodyTurn: 0.1,
    },
  },
  // --- Enojo (4 adicionales => 6 total) ---
  {
    id: 'enojo_furioso_ojos_alterados',
    name: 'Furia / Ojos Alterados',
    category: 'Enojo',
    description: 'Pupilas contraídas de ira intensa, ceño hundido y boca furiosa.',
    isBuiltIn: true,
    entryDynamic: 'impact_shake',
    entryFrames: 3,
    patch: {
      eyeR: 'Wide-Open',
      eyeL: 'Wide-Open',
      pupR: 'Wide-Pupils',
      pupL: 'Wide-Pupils',
      gx: 0,
      gy: 0,
      browR: 'Furrowed-Frown',
      browL: 'Furrowed-Frown',
      browRy: 4,
      browLy: 4,
      browRr: 9,
      browLr: 9,
      mouthChart: 'Angry',
      restMouth: 'Open-Jaw-Drop',
      tears: 'none',
      armR: 'B.point',
      armL: 'F.waist',
      headYaw: -0.08,
      headPitch: 0.16,
      headDx: 0,
      headDy: 2,
      bodyTurn: -0.12,
      reactions: { angerVein: true, foreheadShadow: true },
    },
  },
  {
    id: 'enojo_rabia_fija',
    name: 'Enojo Intenso / Ceño Profundo',
    category: 'Enojo',
    description: 'Ojos entrecerrados con pupilas finas y postura rígida de ataque.',
    isBuiltIn: true,
    entryDynamic: 'snap_squash',
    entryFrames: 3,
    patch: {
      eyeR: 'Thin-Narrowed',
      eyeL: 'Thin-Narrowed',
      pupR: 'Narrow-Pupils',
      pupL: 'Narrow-Pupils',
      gx: 0,
      gy: 0,
      browR: 'Furrowed-Frown',
      browL: 'Furrowed-Frown',
      browRy: 4,
      browLy: 4,
      browRr: 8,
      browLr: 8,
      mouthChart: 'Angry',
      restMouth: 'Downturn-Pouting',
      tears: 'none',
      armR: 'B.point',
      armL: 'F.waist',
      headYaw: -0.1,
      headPitch: 0.18,
      headDx: 0,
      headDy: 2,
      bodyTurn: -0.1,
      reactions: { angerVein: true },
    },
  },
  {
    id: 'enojo_sarcasmo_furioso',
    name: 'Sarcasmo Furioso',
    category: 'Enojo',
    description: 'Mirada torcida con odio contenido y sonrisa cínica tensa.',
    isBuiltIn: true,
    entryDynamic: 'nod_accent',
    entryFrames: 4,
    patch: {
      eyeR: 'Narrowed',
      eyeL: 'Lower-Lifted',
      pupR: 'Narrow-Pupils',
      pupL: 'Narrow-Pupils',
      gx: 4,
      gy: 0,
      browR: 'Furrowed',
      browL: 'Downward',
      browRy: 2,
      browLy: 4,
      browRr: 4,
      browLr: 7,
      mouthChart: 'Angry',
      restMouth: 'Downward-Smile',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.palm',
      headYaw: 0.18,
      headPitch: 0.08,
      headDx: 0,
      headDy: 1,
      bodyTurn: 0.12,
      reactions: { angerVein: true },
    },
  },
  {
    id: 'enojo_amenaza_fria',
    name: 'Amenaza Fría',
    category: 'Enojo',
    description: 'Sombra en la frente, ojos entreabiertos y boca tensa amenazante.',
    isBuiltIn: true,
    entryDynamic: 'smooth',
    entryFrames: 4,
    patch: {
      eyeR: 'Upper-Closed',
      eyeL: 'Upper-Closed',
      pupR: 'Narrow-Pupils',
      pupL: 'Narrow-Pupils',
      gx: 0,
      gy: 2,
      browR: 'Furrowed-Frown',
      browL: 'Furrowed-Frown',
      browRy: 5,
      browLy: 5,
      browRr: 7,
      browLr: 7,
      mouthChart: 'Clenched',
      restMouth: 'Downturned-Lips',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.rest',
      headYaw: 0,
      headPitch: 0.28,
      headDx: 0,
      headDy: 3,
      bodyTurn: 0,
      reactions: { foreheadShadow: true },
    },
  },
  // --- Reclamo (4 adicionales => 5 total) ---
  {
    id: 'reclamo_brazos_abiertos',
    name: 'Reclamo / Palmas Abiertas',
    category: 'Reclamo',
    description: 'Exige explicaciones con ambas palmas levantadas y ojos alterados.',
    isBuiltIn: true,
    entryDynamic: 'snap_squash',
    entryFrames: 3,
    patch: {
      eyeR: 'Wide-Open',
      eyeL: 'Narrowed',
      pupR: 'Wide-Pupils',
      pupL: 'Wide-Pupils',
      gx: 0,
      gy: 0,
      browR: 'Downward',
      browL: 'Furrowed-Frown',
      browRy: 1,
      browLy: 3,
      browRr: 6,
      browLr: 7,
      mouthChart: 'Angry',
      restMouth: 'Open-Jaw-Drop',
      tears: 'none',
      armR: 'B.palm',
      armL: 'F.palm',
      headYaw: 0.08,
      headPitch: -0.08,
      headDx: 0,
      headDy: -2,
      bodyTurn: 0.1,
      reactions: { angerVein: true },
    },
  },
  {
    id: 'reclamo_exigencia',
    name: 'Exigencia Firme',
    category: 'Reclamo',
    description: 'Brazo acusador al frente con mirada severa sin parpadear.',
    isBuiltIn: true,
    entryDynamic: 'nod_accent',
    entryFrames: 3,
    patch: {
      eyeR: 'Lower-Lifted',
      eyeL: 'Lower-Lifted',
      pupR: 'Narrow-Pupils',
      pupL: 'Narrow-Pupils',
      gx: 0,
      gy: 0,
      browR: 'Downward',
      browL: 'Downward',
      browRy: 3,
      browLy: 3,
      browRr: 6,
      browLr: 6,
      mouthChart: 'Angry',
      restMouth: 'Pouting',
      tears: 'none',
      armR: 'B.point',
      armL: 'F.rest',
      headYaw: -0.14,
      headPitch: 0.12,
      headDx: 0,
      headDy: 1,
      bodyTurn: -0.12,
    },
  },
  {
    id: 'reclamo_indignado',
    name: 'Indignación Total',
    category: 'Reclamo',
    description: 'Ojos entrecerrados con rabia, ceño apretado y reclamo corporal.',
    isBuiltIn: true,
    entryDynamic: 'impact_shake',
    entryFrames: 3,
    patch: {
      eyeR: 'Tight-Closed',
      eyeL: 'Narrowed',
      pupR: 'Narrow-Pupils',
      pupL: 'Narrow-Pupils',
      gx: 0,
      gy: 0,
      browR: 'Furrowed-Frown',
      browL: 'Furrowed-Frown',
      browRy: 4,
      browLy: 4,
      browRr: 8,
      browLr: 8,
      mouthChart: 'Angry',
      restMouth: 'Wide-Open-Jaw-Drop',
      tears: 'none',
      armR: 'B.point',
      armL: 'F.palm',
      headYaw: 0.12,
      headPitch: -0.12,
      headDx: 0,
      headDy: -2,
      bodyTurn: 0.15,
      reactions: { angerVein: true },
    },
  },
  {
    id: 'reclamo_amenaza_final',
    name: 'Advertencia Directa',
    category: 'Reclamo',
    description: 'Señalando directamente mientras contiene la furia con dientes tensos.',
    isBuiltIn: true,
    entryDynamic: 'snap_squash',
    entryFrames: 4,
    patch: {
      eyeR: 'Thin-Narrowed',
      eyeL: 'Thin-Narrowed',
      pupR: 'Narrow-Pupils',
      pupL: 'Narrow-Pupils',
      gx: 0,
      gy: 1,
      browR: 'Furrowed-Frown',
      browL: 'Furrowed-Frown',
      browRy: 4,
      browLy: 4,
      browRr: 7,
      browLr: 7,
      mouthChart: 'Clenched',
      restMouth: 'Downturn-Pouting',
      tears: 'none',
      armR: 'B.point',
      armL: 'F.waist',
      headYaw: -0.05,
      headPitch: 0.22,
      headDx: 0,
      headDy: 2,
      bodyTurn: -0.08,
      reactions: { foreheadShadow: true, angerVein: true },
    },
  },
  // --- Tensión (4 adicionales => 5 total) ---
  {
    id: 'tension_dientes_apretados',
    name: 'Dientes Apretados / Furia',
    category: 'Tension',
    description: 'Habla entre dientes con ojos entrecerrados y sombra de tensión.',
    isBuiltIn: true,
    entryDynamic: 'nod_accent',
    entryFrames: 4,
    patch: {
      eyeR: 'Thin-Narrowed',
      eyeL: 'Thin-Narrowed',
      pupR: 'Narrow-Pupils',
      pupL: 'Narrow-Pupils',
      gx: 0,
      gy: 0,
      browR: 'Furrowed-Frown',
      browL: 'Furrowed-Frown',
      browRy: 4,
      browLy: 4,
      browRr: 7,
      browLr: 7,
      mouthChart: 'Clenched',
      restMouth: 'Nervous-Lips',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.waist',
      headYaw: 0.08,
      headPitch: 0.18,
      headDx: 0,
      headDy: 2,
      bodyTurn: 0.05,
      reactions: { foreheadShadow: true, angerVein: true },
    },
  },
  {
    id: 'tension_asco_rechazo',
    name: 'Asco / Rechazo',
    category: 'Tension',
    description: 'Comisuras hacia abajo, mirada desviada y expresión de repulsión.',
    isBuiltIn: true,
    entryDynamic: 'smooth',
    entryFrames: 4,
    patch: {
      eyeR: 'Lower-Lifted',
      eyeL: 'Upper-Closed',
      pupR: 'Narrow-Pupils',
      pupL: 'Narrow-Pupils',
      gx: -4,
      gy: 1,
      browR: 'Furrowed',
      browL: 'Downward',
      browRy: 3,
      browLy: 4,
      browRr: 4,
      browLr: 6,
      mouthChart: 'Disgust',
      restMouth: 'Downturned-Lips',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.palm',
      headYaw: -0.22,
      headPitch: 0.1,
      headDx: -2,
      headDy: 1,
      bodyTurn: -0.14,
    },
  },
  {
    id: 'tension_nervioso_sudor',
    name: 'Tensión Nerviosa / Sudor',
    category: 'Tension',
    description: 'Labios nerviosos, gota de sudor y ojos alterados tensos.',
    isBuiltIn: true,
    entryDynamic: 'tilt_curious',
    entryFrames: 4,
    patch: {
      eyeR: 'Wide-Open',
      eyeL: 'Wide-Open',
      pupR: 'Wide-Pupils',
      pupL: 'Wide-Pupils',
      gx: 5,
      gy: 1,
      browR: 'Upward',
      browL: 'Upward',
      browRy: -3,
      browLy: -3,
      browRr: -4,
      browLr: -4,
      mouthChart: 'Clenched',
      restMouth: 'Nervous-Lips',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.rest',
      headYaw: 0.12,
      headPitch: 0.05,
      headDx: 0,
      headDy: 1,
      bodyTurn: 0.05,
      reactions: { sweatDrop: true },
    },
  },
  {
    id: 'tension_colera_muda',
    name: 'Cólera Muda / Oscura',
    category: 'Tension',
    description: 'Frente oscurecida, cabeza inclinada y mirada letal desde abajo.',
    isBuiltIn: true,
    entryDynamic: 'smooth',
    entryFrames: 5,
    patch: {
      eyeR: 'Narrowed',
      eyeL: 'Narrowed',
      pupR: 'Wide-Pupils',
      pupL: 'Wide-Pupils',
      gx: 0,
      gy: -2,
      browR: 'Furrowed-Frown',
      browL: 'Furrowed-Frown',
      browRy: 6,
      browLy: 6,
      browRr: 8,
      browLr: 8,
      mouthChart: 'Clenched',
      restMouth: 'Closed-Lower-Lip',
      tears: 'none',
      armR: 'B.rest',
      armL: 'B.rest',
      headYaw: 0,
      headPitch: 0.34,
      headDx: 0,
      headDy: 4,
      bodyTurn: 0,
      reactions: { foreheadShadow: true },
    },
  },
  // --- Pregunta (4 adicionales => 5 total) ---
  {
    id: 'pregunta_incredula',
    name: '¿Qué? / Incredulidad',
    category: 'Pregunta',
    description: 'Cejas muy dispares, ojos abiertos y brazo levantado cuestionando.',
    isBuiltIn: true,
    entryDynamic: 'snap_squash',
    entryFrames: 4,
    patch: {
      eyeR: 'Wide-Open',
      eyeL: 'Lower-Lifted',
      pupR: 'auto',
      pupL: 'auto',
      gx: 2,
      gy: 0,
      browR: 'Raised',
      browL: 'Furrowed',
      browRy: -5,
      browLy: 2,
      browRr: -3,
      browLr: 4,
      mouthChart: 'Neutral',
      restMouth: 'Open-Jaw-Drop',
      tears: 'none',
      armR: 'B.palm',
      armL: 'F.palm',
      headYaw: 0.22,
      headPitch: -0.14,
      headDx: 2,
      headDy: -2,
      bodyTurn: 0.12,
    },
  },
  {
    id: 'pregunta_sarcastica',
    name: 'Pregunta Sarcástica',
    category: 'Pregunta',
    description: 'Cuestionamiento irónico con ceño fruncido y palma extendida.',
    isBuiltIn: true,
    entryDynamic: 'tilt_curious',
    entryFrames: 4,
    patch: {
      eyeR: 'Thin-Narrowed',
      eyeL: 'Open',
      pupR: 'Narrow-Pupils',
      pupL: 'Narrow-Pupils',
      gx: 3,
      gy: 0,
      browR: 'Furrowed',
      browL: 'Raised',
      browRy: 2,
      browLy: -4,
      browRr: 3,
      browLr: -2,
      mouthChart: 'Smirk',
      restMouth: 'Smirk',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.palm',
      headYaw: -0.16,
      headPitch: -0.06,
      headDx: 0,
      headDy: 0,
      bodyTurn: -0.08,
    },
  },
  {
    id: 'pregunta_curiosa',
    name: 'Curiosidad Abierta',
    category: 'Pregunta',
    description: 'Ojos grandes atentos y cabeza ladeada buscando respuesta.',
    isBuiltIn: true,
    entryDynamic: 'tilt_curious',
    entryFrames: 5,
    patch: {
      eyeR: 'Open',
      eyeL: 'Open',
      pupR: 'auto',
      pupL: 'auto',
      gx: 2,
      gy: -2,
      browR: 'Raised',
      browL: 'Raised',
      browRy: -4,
      browLy: -4,
      browRr: 0,
      browLr: 0,
      mouthChart: 'Neutral',
      restMouth: 'Pouting',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.rest',
      headYaw: 0.25,
      headPitch: -0.12,
      headDx: 1,
      headDy: -1,
      bodyTurn: 0.1,
    },
  },
  {
    id: 'pregunta_confrontacion',
    name: '¿En Serio? / Confrontación',
    category: 'Pregunta',
    description: 'Pregunta agresiva con ojos alterados y postura tensa.',
    isBuiltIn: true,
    entryDynamic: 'nod_accent',
    entryFrames: 3,
    patch: {
      eyeR: 'Lower-Lifted',
      eyeL: 'Wide-Open',
      pupR: 'Narrow-Pupils',
      pupL: 'Narrow-Pupils',
      gx: 0,
      gy: 0,
      browR: 'Furrowed-Frown',
      browL: 'Raised',
      browRy: 3,
      browLy: -3,
      browRr: 6,
      browLr: 2,
      mouthChart: 'Angry',
      restMouth: 'Downturn-Pouting',
      tears: 'none',
      armR: 'B.point',
      armL: 'F.waist',
      headYaw: -0.1,
      headPitch: 0.1,
      headDx: 0,
      headDy: 1,
      bodyTurn: -0.1,
      reactions: { angerVein: true },
    },
  },
  // --- Pensar (4 adicionales => 5 total) ---
  {
    id: 'pensar_profundo',
    name: 'Reflexión / Ojos Cerrados',
    category: 'Pensar',
    description: 'Ojos suavemente cerrados y ceño concentrado analizando la situación.',
    isBuiltIn: true,
    entryDynamic: 'smooth',
    entryFrames: 6,
    patch: {
      eyeR: 'Softly-Closed',
      eyeL: 'Softly-Closed',
      pupR: 'auto',
      pupL: 'auto',
      gx: 0,
      gy: 0,
      browR: 'Furrowed',
      browL: 'Furrowed',
      browRy: 1,
      browLy: 1,
      browRr: 2,
      browLr: 2,
      mouthChart: 'Neutral',
      restMouth: 'Closed-Lower-Lip',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.waist',
      headYaw: 0.18,
      headPitch: 0.12,
      headDx: 0,
      headDy: 1,
      bodyTurn: 0.08,
    },
  },
  {
    id: 'pensar_calculador',
    name: 'Calculador / Frío',
    category: 'Pensar',
    description: 'Mirada baja afilada evaluando fríamente su siguiente movimiento.',
    isBuiltIn: true,
    entryDynamic: 'smooth',
    entryFrames: 5,
    patch: {
      eyeR: 'Upper-Closed',
      eyeL: 'Thin-Narrowed',
      pupR: 'Narrow-Pupils',
      pupL: 'Narrow-Pupils',
      gx: -5,
      gy: 3,
      browR: 'Downward',
      browL: 'Furrowed',
      browRy: 2,
      browLy: 1,
      browRr: 3,
      browLr: 2,
      mouthChart: 'Clenched',
      restMouth: 'Closed-Lower-Lip',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.rest',
      headYaw: -0.25,
      headPitch: 0.15,
      headDx: 0,
      headDy: 1,
      bodyTurn: -0.1,
    },
  },
  {
    id: 'pensar_indeciso',
    name: 'Indeciso / Puchero',
    category: 'Pensar',
    description: 'Duda ligera con puchero y mirada hacia un lado.',
    isBuiltIn: true,
    entryDynamic: 'tilt_curious',
    entryFrames: 5,
    patch: {
      eyeR: 'Neutral',
      eyeL: 'Neutral',
      pupR: 'auto',
      pupL: 'auto',
      gx: 6,
      gy: -2,
      browR: 'Upward',
      browL: 'Raised',
      browRy: -1,
      browLy: -3,
      browRr: -2,
      browLr: 0,
      mouthChart: 'Neutral',
      restMouth: 'Pouting',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.waist',
      headYaw: 0.28,
      headPitch: -0.12,
      headDx: 0,
      headDy: 0,
      bodyTurn: 0.1,
    },
  },
  {
    id: 'pensar_recuerdo',
    name: 'Recordando / Mirada Arriba',
    category: 'Pensar',
    description: 'Pupilas arriba reconstruyendo un detalle con gesto de brazo.',
    isBuiltIn: true,
    entryDynamic: 'smooth',
    entryFrames: 5,
    patch: {
      eyeR: 'Open',
      eyeL: 'Upper-Closed',
      pupR: 'auto',
      pupL: 'auto',
      gx: 4,
      gy: -5,
      browR: 'Raised',
      browL: 'Furrowed',
      browRy: -3,
      browLy: 0,
      browRr: 0,
      browLr: 1,
      mouthChart: 'Neutral',
      restMouth: 'Closed-Lower-Lip',
      tears: 'none',
      armR: 'B.palm',
      armL: 'F.rest',
      headYaw: 0.3,
      headPitch: -0.24,
      headDx: 0,
      headDy: -2,
      bodyTurn: 0.12,
    },
  },
  // --- Tristeza (4 adicionales => 5 total) ---
  {
    id: 'tristeza_melancolia',
    name: 'Melancolía / Mirada Baja',
    category: 'Tristeza',
    description: 'Párpados pesados, cejas caídas y mirada abatida sin lágrimas.',
    isBuiltIn: true,
    entryDynamic: 'smooth',
    entryFrames: 6,
    patch: {
      eyeR: 'Upper-Closed',
      eyeL: 'Upper-Closed',
      pupR: 'auto',
      pupL: 'auto',
      gx: -2,
      gy: 4,
      browR: 'Upward',
      browL: 'Upward',
      browRy: -1,
      browLy: -1,
      browRr: -4,
      browLr: -4,
      mouthChart: 'Disgust',
      restMouth: 'Downward-Smile',
      tears: 'none',
      armR: 'B.rest',
      armL: 'B.rest',
      headYaw: -0.1,
      headPitch: 0.25,
      headDx: 0,
      headDy: 3,
      bodyTurn: -0.06,
    },
  },
  {
    id: 'tristeza_lagrimas_cont',
    name: 'Lágrimas Contenidas',
    category: 'Tristeza',
    description: 'Ojos abiertos con pequeñas lágrimas conteniendo la emoción.',
    isBuiltIn: true,
    entryDynamic: 'smooth',
    entryFrames: 5,
    patch: {
      eyeR: 'Lower-Lifted',
      eyeL: 'Lower-Lifted',
      pupR: 'auto',
      pupL: 'auto',
      gx: 0,
      gy: 2,
      browR: 'Upward',
      browL: 'Upward',
      browRy: -2,
      browLy: -2,
      browRr: -5,
      browLr: -5,
      mouthChart: 'Clenched',
      restMouth: 'Nervous-Lips',
      tears: 'small',
      armR: 'B.rest',
      armL: 'F.rest',
      headYaw: 0,
      headPitch: 0.14,
      headDx: 0,
      headDy: 2,
      bodyTurn: 0,
    },
  },
  {
    id: 'tristeza_decepcion',
    name: 'Decepción / Desánimo',
    category: 'Tristeza',
    description: 'Cejas caídas, labios hacia abajo y postura encogida.',
    isBuiltIn: true,
    entryDynamic: 'nod_accent',
    entryFrames: 6,
    patch: {
      eyeR: 'Neutral',
      eyeL: 'Upper-Closed',
      pupR: 'auto',
      pupL: 'auto',
      gx: 0,
      gy: 3,
      browR: 'Upward',
      browL: 'Upward',
      browRy: 1,
      browLy: 1,
      browRr: -4,
      browLr: -4,
      mouthChart: 'Disgust',
      restMouth: 'Downturned-Lips',
      tears: 'none',
      armR: 'B.rest',
      armL: 'B.rest',
      headYaw: -0.08,
      headPitch: 0.22,
      headDx: 0,
      headDy: 3,
      bodyTurn: -0.08,
    },
  },
  {
    id: 'tristeza_sollozo',
    name: 'Sollozo Intenso',
    category: 'Tristeza',
    description: 'Ojos apretados, lágrimas abundantes y boca abierta sufriendo.',
    isBuiltIn: true,
    entryDynamic: 'snap_squash',
    entryFrames: 4,
    patch: {
      eyeR: 'Tight-Closed',
      eyeL: 'Tight-Closed',
      pupR: 'auto',
      pupL: 'auto',
      gx: 0,
      gy: 0,
      browR: 'Upward',
      browL: 'Upward',
      browRy: -3,
      browLy: -3,
      browRr: -7,
      browLr: -7,
      mouthChart: 'Disgust',
      restMouth: 'Open-Jaw-Drop',
      tears: 'big',
      armR: 'B.rest',
      armL: 'F.waist',
      headYaw: 0,
      headPitch: -0.08,
      headDx: 0,
      headDy: 2,
      bodyTurn: 0,
    },
  },
  // --- Sorpresa (4 adicionales => 5 total) ---
  {
    id: 'sorpresa_shock_mudo',
    name: 'Shock / Ojos Alterados',
    category: 'Sorpresa',
    description: 'Pupilas contraídas en shock absoluto con labio apretado.',
    isBuiltIn: true,
    entryDynamic: 'impact_shake',
    entryFrames: 2,
    patch: {
      eyeR: 'Wide-Open',
      eyeL: 'Wide-Open',
      pupR: 'Wide-Pupils',
      pupL: 'Wide-Pupils',
      gx: 0,
      gy: 0,
      browR: 'Raised',
      browL: 'Raised',
      browRy: -7,
      browLy: -7,
      browRr: 0,
      browLr: 0,
      mouthChart: 'Clenched',
      restMouth: 'Nervous-Lips',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.rest',
      headYaw: 0,
      headPitch: -0.18,
      headDx: 0,
      headDy: -4,
      bodyTurn: 0,
      reactions: { sweatDrop: true },
    },
  },
  {
    id: 'sorpresa_feliz',
    name: 'Asombro Alegre',
    category: 'Sorpresa',
    description: 'Ojos bien abiertos felices y sonrisa amplia con dientes.',
    isBuiltIn: true,
    entryDynamic: 'snap_squash',
    entryFrames: 3,
    patch: {
      eyeR: 'Wide-Open',
      eyeL: 'Wide-Open',
      pupR: 'auto',
      pupL: 'auto',
      gx: 0,
      gy: -1,
      browR: 'Raised',
      browL: 'Raised',
      browRy: -6,
      browLy: -6,
      browRr: 0,
      browLr: 0,
      mouthChart: 'Smirk',
      restMouth: 'Smile-Teeth',
      tears: 'none',
      armR: 'B.palm',
      armL: 'F.palm',
      headYaw: 0.08,
      headPitch: -0.16,
      headDx: 0,
      headDy: -3,
      bodyTurn: 0.08,
      reactions: { blush: true },
    },
  },
  {
    id: 'sorpresa_susto',
    name: 'Susto / Tensión Súbita',
    category: 'Sorpresa',
    description: 'Retroceso rápido con gota de sudor y boca muy abierta.',
    isBuiltIn: true,
    entryDynamic: 'impact_shake',
    entryFrames: 2,
    patch: {
      eyeR: 'Wide-Open',
      eyeL: 'Wide-Open',
      pupR: 'Wide-Pupils',
      pupL: 'Wide-Pupils',
      gx: -3,
      gy: -1,
      browR: 'Upward',
      browL: 'Upward',
      browRy: -6,
      browLy: -6,
      browRr: -5,
      browLr: -5,
      mouthChart: 'Neutral',
      restMouth: 'Wide-Open-Jaw-Drop',
      tears: 'none',
      armR: 'B.palm',
      armL: 'F.rest',
      headYaw: -0.14,
      headPitch: -0.2,
      headDx: -3,
      headDy: -4,
      bodyTurn: -0.1,
      reactions: { sweatDrop: true },
    },
  },
  {
    id: 'sorpresa_incredulo',
    name: 'Atónito / Boca Abierta',
    category: 'Sorpresa',
    description: 'Asombro silencioso mirando fijo sin poder creerlo.',
    isBuiltIn: true,
    entryDynamic: 'snap_squash',
    entryFrames: 4,
    patch: {
      eyeR: 'Open',
      eyeL: 'Wide-Open',
      pupR: 'Narrow-Pupils',
      pupL: 'Narrow-Pupils',
      gx: 2,
      gy: 0,
      browR: 'Raised',
      browL: 'Raised',
      browRy: -5,
      browLy: -5,
      browRr: 0,
      browLr: 0,
      mouthChart: 'Neutral',
      restMouth: 'Open-Jaw-Drop',
      tears: 'none',
      armR: 'B.rest',
      armL: 'F.palm',
      headYaw: 0.1,
      headPitch: -0.1,
      headDx: 0,
      headDy: -2,
      bodyTurn: 0.05,
    },
  },
  // --- Énfasis (4 adicionales => 5 total) ---
  {
    id: 'enfasis_furioso_closeup',
    name: 'Estallido Furioso / Vena',
    category: 'Enfasis',
    description: 'Ojos alterados con furia desatada, vena de enojo y golpe de cámara.',
    isBuiltIn: true,
    entryDynamic: 'impact_shake',
    entryFrames: 2,
    patch: {
      eyeR: 'Wide-Open',
      eyeL: 'Wide-Open',
      pupR: 'Wide-Pupils',
      pupL: 'Wide-Pupils',
      gx: 0,
      gy: 0,
      browR: 'Furrowed-Frown',
      browL: 'Furrowed-Frown',
      browRy: 3,
      browLy: 3,
      browRr: 9,
      browLr: 9,
      mouthChart: 'Angry',
      restMouth: 'Wide-Open-Jaw-Drop',
      tears: 'none',
      armR: 'B.point',
      armL: 'F.palm',
      headYaw: 0,
      headPitch: -0.14,
      headDx: 0,
      headDy: -3,
      bodyTurn: 0,
      reactions: { angerVein: true, foreheadShadow: true },
    },
  },
  {
    id: 'enfasis_declaracion',
    name: 'Declaración Firme',
    category: 'Enfasis',
    description: 'Acento corporal firme apuntando al frente con determinación.',
    isBuiltIn: true,
    entryDynamic: 'nod_accent',
    entryFrames: 3,
    patch: {
      eyeR: 'Open',
      eyeL: 'Open',
      pupR: 'auto',
      pupL: 'auto',
      gx: 0,
      gy: 0,
      browR: 'Downward',
      browL: 'Downward',
      browRy: 0,
      browLy: 0,
      browRr: 4,
      browLr: 4,
      mouthChart: 'Angry',
      restMouth: 'Open-Jaw-Drop',
      tears: 'none',
      armR: 'B.point',
      armL: 'F.waist',
      headYaw: 0,
      headPitch: 0.14,
      headDx: 0,
      headDy: 2,
      bodyTurn: 0,
    },
  },
  {
    id: 'enfasis_alerta',
    name: '¡Oye! / Llamado Directo',
    category: 'Enfasis',
    description: 'Llamado brusco de atención levantando brazo y ceño serio.',
    isBuiltIn: true,
    entryDynamic: 'snap_squash',
    entryFrames: 3,
    patch: {
      eyeR: 'Lower-Lifted',
      eyeL: 'Open',
      pupR: 'Narrow-Pupils',
      pupL: 'Narrow-Pupils',
      gx: 0,
      gy: 0,
      browR: 'Downward',
      browL: 'Furrowed',
      browRy: 2,
      browLy: 1,
      browRr: 5,
      browLr: 3,
      mouthChart: 'Angry',
      restMouth: 'Open-Jaw-Drop',
      tears: 'none',
      armR: 'B.point',
      armL: 'F.rest',
      headYaw: -0.06,
      headPitch: -0.08,
      headDx: 0,
      headDy: -2,
      bodyTurn: -0.05,
    },
  },
  {
    id: 'enfasis_exasperado',
    name: 'Exasperación Máxima',
    category: 'Enfasis',
    description: 'Ojos cerrados con fuerza gritando en total desesperación.',
    isBuiltIn: true,
    entryDynamic: 'impact_shake',
    entryFrames: 3,
    patch: {
      eyeR: 'Tight-Closed',
      eyeL: 'Tight-Closed',
      pupR: 'auto',
      pupL: 'auto',
      gx: 0,
      gy: 0,
      browR: 'Furrowed-Frown',
      browL: 'Furrowed-Frown',
      browRy: 2,
      browLy: 2,
      browRr: 7,
      browLr: 7,
      mouthChart: 'Angry',
      restMouth: 'Wide-Open-Jaw-Drop',
      tears: 'none',
      armR: 'B.palm',
      armL: 'F.palm',
      headYaw: 0.12,
      headPitch: -0.22,
      headDx: 0,
      headDy: -3,
      bodyTurn: 0.12,
      reactions: { angerVein: true },
    },
  },
];

export function loadGestureLibrary(): GestureAction[] {
  try {
    const raw = localStorage.getItem(GESTURE_LIBRARY_STORAGE_KEY);
    if (!raw) return DEFAULT_GESTURES;
    const parsed = JSON.parse(raw) as GestureAction[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      // Ensure newly introduced built-ins are available alongside user's existing library
      const existingIds = new Set(parsed.map((g) => g.id));
      const missingBuiltIns = DEFAULT_GESTURES.filter((d) => !existingIds.has(d.id));
      return missingBuiltIns.length > 0 ? [...parsed, ...missingBuiltIns] : parsed;
    }
  } catch {
    // ignore storage parse failure
  }
  return DEFAULT_GESTURES;
}

export function saveGestureLibrary(list: GestureAction[]): void {
  try {
    localStorage.setItem(GESTURE_LIBRARY_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

function resolveAvailableEye(requested: string | undefined, caps?: RigCapabilities): string | undefined {
  return requested ? resolveEyeForBundle(caps, requested) : requested;
}

function resolveAvailableBrow(requested: string | undefined, caps?: RigCapabilities): string | undefined {
  return requested ? resolveBrowForBundle(caps, requested) : requested;
}

function resolveAvailableRestMouth(requested: string | undefined, caps?: RigCapabilities): string | undefined {
  return requested ? resolveRestMouthForBundle(caps, requested) : requested;
}

export function gestureToExpressionPatch(
  gesture: GestureAction,
  caps?: RigCapabilities,
  view?: HeadAngle,
  rigDef?: RigDefinition
): Partial<ExpressionState> {
  const p = gesture.patch;
  const effectiveBodyPoseId =
    gesture.bodyPoseId ||
    (gesture.isBuiltIn ? inferBodyPoseIdFromLegacyArms(p.armR, p.armL) : undefined);
  const bodyPoses = effectiveBodyPoseId
    ? resolveBodyPosesForRig(rigDef, caps)
    : [];
  const matchedBodyPose = effectiveBodyPoseId
    ? bodyPoses.find((bp) => bp.id === effectiveBodyPoseId)
    : undefined;
  const bpPatch = matchedBodyPose
    ? bodyPoseToExpressionPatch(matchedBodyPose, caps, rigDef, view || 'q3')
    : undefined;

  return {
    eyeR: resolveAvailableEye(p.eyeR, caps),
    eyeL: resolveAvailableEye(p.eyeL, caps),
    pupR: p.pupR,
    pupL: p.pupL,
    gx: p.gx,
    gy: p.gy,
    browR: resolveAvailableBrow(p.browR, caps),
    browL: resolveAvailableBrow(p.browL, caps),
    browRy: p.browRy,
    browLy: p.browLy,
    browRr: p.browRr,
    browLr: p.browLr,
    mouthMode: 'rest',
    rest: resolveAvailableRestMouth(p.restMouth, caps),
    tears: p.tears,
    armR:
      bpPatch?.armR ??
      (p.armIntentR
        ? resolveArmPoseForIntentWithFallback(caps, 'Right', p.armIntentR, view).poseId
        : resolveAvailableArm(p.armR, caps, 'Right', view)),
    armL:
      bpPatch?.armL ??
      (p.armIntentL
        ? resolveArmPoseForIntentWithFallback(caps, 'Left', p.armIntentL, view).poseId
        : resolveAvailableArm(p.armL, caps, 'Left', view)),
    handR: p.handR ?? bpPatch?.handR,
    handL: p.handL ?? bpPatch?.handL,
    forearmRotR: p.forearmRotR ?? bpPatch?.forearmRotR,
    forearmRotL: p.forearmRotL ?? bpPatch?.forearmRotL,
    reactions: p.reactions ? { ...p.reactions } : {},
    yaw: p.headYaw,
    pitch: p.headPitch,
    headDx: p.headDx,
    headDy: p.headDy,
    bodyTurn: p.bodyTurn,
    bodyPitch: p.bodyPitch ?? 0,
    headRoll: p.headRoll ?? 0,
    bodyRoll: p.bodyRoll ?? 0,
  };
}

export function resolveEffectiveSceneGestures(
  masterLibrary: GestureAction[],
  scene: SceneProject
): GestureAction[] {
  const sceneMap = new Map<string, GestureAction>();
  for (const g of scene.sceneGestures || []) {
    sceneMap.set(g.id, g);
  }
  const merged = masterLibrary.map((g) => sceneMap.get(g.id) ?? g);
  const masterIds = new Set(masterLibrary.map((g) => g.id));
  for (const g of scene.sceneGestures || []) {
    if (!masterIds.has(g.id)) merged.push(g);
  }
  return merged;
}

export function resolveEffectiveAnimatedGestures(
  masterLibrary: AnimatedGesturePreset[] = DEFAULT_ANIMATED_GESTURES,
  scene?: Pick<SceneProject, 'sceneAnimatedGestures'> | null
): AnimatedGesturePreset[] {
  const baseList =
    masterLibrary.length > 0 ? masterLibrary : [...DEFAULT_ANIMATED_GESTURES];
  const sceneMap = new Map<string, AnimatedGesturePreset>();
  for (const ag of scene?.sceneAnimatedGestures || []) {
    sceneMap.set(ag.id, ag);
  }
  const merged = baseList.map((ag) => sceneMap.get(ag.id) ?? ag);
  const baseIds = new Set(baseList.map((ag) => ag.id));
  for (const ag of scene?.sceneAnimatedGestures || []) {
    if (!baseIds.has(ag.id)) merged.push(ag);
  }
  return merged;
}

export function updateAnimatedGestureAccent(
  accents: SceneAccentMarker[],
  accentId: string,
  patch: { timeSec?: number; repeatCount?: number },
  maxDurationSec: number,
  effectivePresets: AnimatedGesturePreset[] = DEFAULT_ANIMATED_GESTURES
): SceneAccentMarker[] {
  return accents.map((ac) => {
    if (ac.id !== accentId || ac.kind !== 'animated_gesture') return ac;
    const nextTime =
      typeof patch.timeSec === 'number' && Number.isFinite(patch.timeSec)
        ? Number(Math.max(0, Math.min(maxDurationSec, patch.timeSec)).toFixed(3))
        : ac.timeSec;
    const nextReps =
      typeof patch.repeatCount === 'number' && Number.isFinite(patch.repeatCount)
        ? Math.max(1, Math.min(6, Math.round(patch.repeatCount)))
        : ac.repeatCount ?? 1;
    const preset = effectivePresets.find((p) => p.id === ac.gesturePresetId);
    const nextDur =
      preset && typeof patch.repeatCount === 'number'
        ? Number(getAnimatedGestureDurationSec(preset, nextReps).toFixed(3))
        : ac.durationSec;
    return {
      ...ac,
      timeSec: nextTime,
      repeatCount: nextReps,
      durationSec: nextDur,
    };
  });
}

export interface AnimatedGestureSceneIssue {
  accentId: string;
  gesturePresetId: string;
  reason: 'missing' | 'unsupported';
  presetName?: string;
  timeSec: number;
}

export function auditSceneAnimatedGestures(
  scene: SceneProject,
  capabilities: RigCapabilities | undefined,
  animatedGestures: AnimatedGesturePreset[] = DEFAULT_ANIMATED_GESTURES
): AnimatedGestureSceneIssue[] {
  const effective = resolveEffectiveAnimatedGestures(animatedGestures, scene);
  const byId = new Map(effective.map((p) => [p.id, p]));
  const issues: AnimatedGestureSceneIssue[] = [];
  for (const ac of scene.accents || []) {
    if (ac.kind !== 'animated_gesture' || !ac.gesturePresetId) continue;
    const preset = byId.get(ac.gesturePresetId);
    if (!preset) {
      issues.push({
        accentId: ac.id,
        gesturePresetId: ac.gesturePresetId,
        reason: 'missing',
        timeSec: ac.timeSec,
      });
    } else if (!isAnimatedGestureSupportedByRig(preset, capabilities)) {
      issues.push({
        accentId: ac.id,
        gesturePresetId: ac.gesturePresetId,
        reason: 'unsupported',
        presetName: preset.name,
        timeSec: ac.timeSec,
      });
    }
  }
  return issues;
}

export interface SceneCastEntry {
  gesture: GestureAction;
  isSceneOverride: boolean;
  isSceneOnly: boolean;
  beatCount: number;
}

export function getSceneCastEntries(
  masterLibrary: GestureAction[],
  scene: SceneProject
): SceneCastEntry[] {
  const masterMap = new Map(masterLibrary.map((g) => [g.id, g]));
  const sceneMap = new Map((scene.sceneGestures || []).map((g) => [g.id, g]));

  const beatCounts = new Map<string, number>();
  for (const gb of scene.gestureBeats) {
    beatCounts.set(gb.gestureId, (beatCounts.get(gb.gestureId) ?? 0) + 1);
  }

  const orderedIds: string[] = [];
  const pushId = (id: string) => {
    if (!orderedIds.includes(id)) orderedIds.push(id);
  };

  for (const gb of scene.gestureBeats) pushId(gb.gestureId);
  for (const id of scene.pinnedCastIds || []) pushId(id);
  for (const sg of scene.sceneGestures || []) pushId(sg.id);

  const entries: SceneCastEntry[] = [];
  for (const id of orderedIds) {
    const localG = sceneMap.get(id);
    const masterG = masterMap.get(id);
    const gesture = localG ?? masterG;
    if (!gesture) continue;
    entries.push({
      gesture,
      isSceneOverride: Boolean(localG && masterG),
      isSceneOnly: Boolean(localG && !masterG),
      beatCount: beatCounts.get(id) ?? 0,
    });
  }
  return entries;
}

export function inferMouthChartForCategory(category: GestureCategory): MouthChartId {
  if (category === 'Enojo' || category === 'Reclamo' || category === 'Enfasis') return 'Angry';
  if (category === 'Tension') return 'Clenched';
  if (category === 'Tristeza' || category === 'Pensar') return 'Disgust';
  if (category === 'Alegria' || category === 'Saludo') return 'Smirk';
  return 'Neutral';
}

export function captureExpressionAsGesture(
  expr: ExpressionState,
  name: string,
  category: GestureCategory = 'Personalizado',
  options?: {
    id?: string;
    isBuiltIn?: boolean;
    description?: string;
    entryDynamic?: GestureEntryDynamic;
    entryFrames?: number;
    mouthChart?: MouthChartId;
  }
): GestureAction {
  const chosenMouthChart =
    options?.mouthChart ??
    (expr.mouthMode !== 'rest' ? expr.mouthMode : inferMouthChartForCategory(category));
  return {
    id: options?.id ?? `custom_${Date.now()}`,
    name: name.trim() || 'Expresión Personalizada',
    category,
    description:
      options?.description?.trim() || 'Creada desde el Estudio (independiente de la vista).',
    isBuiltIn: options?.isBuiltIn ?? false,
    entryDynamic: options?.entryDynamic ?? 'smooth',
    entryFrames: options?.entryFrames ?? 4,
    patch: {
      eyeR: expr.eyeR,
      eyeL: expr.eyeL,
      pupR: expr.pupR,
      pupL: expr.pupL,
      gx: expr.gx,
      gy: expr.gy,
      browR: expr.browR,
      browL: expr.browL,
      browRy: expr.browRy,
      browLy: expr.browLy,
      browRr: expr.browRr,
      browLr: expr.browLr,
      mouthChart: chosenMouthChart,
      restMouth: expr.rest,
      tears: expr.tears,
      armR: expr.armR,
      armL: expr.armL,
      handR: expr.handR,
      handL: expr.handL,
      forearmRotR: expr.forearmRotR,
      forearmRotL: expr.forearmRotL,
      reactions: expr.reactions ? { ...expr.reactions } : undefined,
      headYaw: expr.yaw,
      headPitch: expr.pitch,
      headDx: expr.headDx,
      headDy: expr.headDy,
      bodyTurn: expr.bodyTurn,
      ...(typeof expr.bodyPitch === 'number' && Math.abs(expr.bodyPitch) > 1e-3
        ? { bodyPitch: expr.bodyPitch }
        : {}),
      ...(typeof expr.headRoll === 'number' && Math.abs(expr.headRoll) > 1e-3
        ? { headRoll: expr.headRoll }
        : {}),
      ...(typeof expr.bodyRoll === 'number' && Math.abs(expr.bodyRoll) > 1e-3
        ? { bodyRoll: expr.bodyRoll }
        : {}),
    },
  };
}

function resolveAvailableArm(
  preferred: string,
  caps: RigCapabilities | undefined,
  side: 'Right' | 'Left',
  view?: HeadAngle
): string {
  return view
    ? resolveArmPoseForView(caps, side, preferred, view)
    : resolveArmPoseId(caps, side, preferred, view);
}

export function resolveAvailableMouthChart(
  preferred: MouthChartId,
  caps: RigCapabilities | undefined
): MouthChartId {
  if (!caps || caps.mouthCharts.length === 0) return preferred;
  const matched = findMatchingVariantToken(caps.mouthCharts, preferred);
  if (matched) return matched;
  const neutralChart =
    caps.mouthCharts.find((c) => c === 'Neutral') ||
    caps.mouthCharts.find((c) => /(neutral|neutr[ao]|normal|default|calm|base)/i.test(c)) ||
    caps.mouthCharts[0] ||
    'Neutral';
  const p = preferred.trim().toLowerCase();
  if (p === 'angry' || p.includes('fury') || p.includes('rage')) {
    return pickContextualMouthChart(caps.mouthCharts, 'angry', neutralChart);
  }
  if (p === 'clenched' || p.includes('tense') || p.includes('grit')) {
    return pickContextualMouthChart(caps.mouthCharts, 'tense', neutralChart);
  }
  if (p === 'disgust') {
    return pickContextualMouthChart(caps.mouthCharts, 'disgust', neutralChart);
  }
  if (p === 'sad' || p.includes('frown') || p.includes('pout')) {
    return pickContextualMouthChart(caps.mouthCharts, 'sad', neutralChart);
  }
  if (p === 'happy' || p.includes('smile') || p.includes('joy')) {
    return pickContextualMouthChart(caps.mouthCharts, 'happy', neutralChart);
  }
  if (p === 'shock' || p.includes('surpris') || p.includes('shout') || p.includes('scream')) {
    return pickContextualMouthChart(caps.mouthCharts, 'shout', neutralChart);
  }
  if (p === 'smirk') {
    return pickContextualMouthChart(caps.mouthCharts, 'smirk', neutralChart);
  }
  if (p === 'neutral') {
    return pickContextualMouthChart(caps.mouthCharts, 'calm', neutralChart);
  }
  return neutralChart;
}

const CHART_REST_PREFERENCES: Array<{ rx: RegExp; candidates: string[] }> = [
  {
    rx: /angry|rage|fury|enojo|furia|shout|yell|growl/i,
    candidates: [
      'Downturn-Pouting',
      'Open-Jaw-Drop',
      'Wide-Open-Jaw-Drop',
      'Downturned-Lips',
      'Pouting',
      'Nervous-Lips',
      'Closed-Lower-Lip',
      'Neutral',
    ],
  },
  {
    rx: /clench|tense|grit|apretad|tension|teeth|dientes|strain/i,
    candidates: [
      'Nervous-Lips',
      'Closed-Lower-Lip',
      'Downturn-Pouting',
      'Pouting',
      'Downturned-Lips',
      'Neutral',
    ],
  },
  {
    rx: /downward|downturn|disgust|sad|trist|asco|down|frown|cry|melancol|grief/i,
    candidates: [
      'Downward',
      'Downturned-Lips',
      'Downturn-Pouting',
      'Downward-Smile',
      'Closed-Lower-Lip',
      'Pouting',
      'Nervous-Lips',
      'Neutral',
    ],
  },
  {
    rx: /smirk|smile|happy|alegr|sonris|grin|joy|playful|mock/i,
    candidates: [
      'Smirk',
      'Smile-Teeth',
      'Tongue-Out',
      'Downward-Smile',
      'Neutral',
    ],
  },
  {
    rx: /wide[-_\s]?open|open|shock|surpris|asombr|gasp/i,
    candidates: [
      'Wide-Open',
      'Wide Open',
      'Open-Jaw-Drop',
      'Wide-Open-Jaw-Drop',
      'Neutral',
    ],
  },
];

/**
 * Picks ONE single coherent resting mouth (mood) matching a chosen mouthChart
 * so speaking frames (A-H) and pause frames (X) never mix contradictory moods.
 */
export function resolveMatchingRestMouthForChart(
  mouthChart: MouthChartId,
  caps: RigCapabilities | undefined,
  fallbackRest?: string
): string {
  const available = caps?.restingMouths || [];
  if (available.length === 0) {
    return fallbackRest || 'Neutral';
  }
  const findCaseInsensitive = (cand: string) =>
    available.find((r) => r.toLowerCase() === cand.toLowerCase());

  const chartIsTense = /angry|clench|disgust|sad|rage|frown|downward|downturn|teeth/i.test(mouthChart);
  const chartIsHappy = /smirk|smile|happy|joy/i.test(mouthChart);
  const isMoodCompatible = (restName: string): boolean => {
    const restIsHappy = /smirk|smile|tongue|paint layer 25/i.test(restName);
    const restIsAngry = /downturn|pout|nervous|downward/i.test(restName);
    if (chartIsTense && restIsHappy) return false;
    if (chartIsHappy && restIsAngry) return false;
    return true;
  };

  // 1. Direct token match between custom chart name and resting mouth name (mood-compatible only)
  const chartTokens = mouthChart
    .toLowerCase()
    .split(/[-_\s]+/)
    .filter((t) => t.length >= 3 && t !== 'chart');
  if (chartTokens.length > 0 && mouthChart !== 'Neutral') {
    const exactOrCompatible =
      available.find(
        (r) => r.toLowerCase() === mouthChart.toLowerCase() && isMoodCompatible(r)
      ) ||
      available.find((r) => {
        if (!isMoodCompatible(r)) return false;
        const rl = r.toLowerCase();
        return chartTokens.some((tok) => rl.includes(tok));
      });
    if (exactOrCompatible) return exactOrCompatible;
  }

  // 2. Semantic mood table
  for (const group of CHART_REST_PREFERENCES) {
    if (group.rx.test(mouthChart)) {
      for (const cand of group.candidates) {
        const hit = findCaseInsensitive(cand);
        if (hit && isMoodCompatible(hit)) return hit;
      }
    }
  }

  // 3. Neutral default or fallback
  if (fallbackRest && available.includes(fallbackRest) && isMoodCompatible(fallbackRest)) {
    return fallbackRest;
  }

  return (
    findCaseInsensitive('Neutral') ||
    available.find((r) =>
      /(neutral|neutr[ao]|normal|rest|reposo|closed[-_\s]?mouth|cerrad)/i.test(r)
    ) ||
    findCaseInsensitive('Closed-Lower-Lip') ||
    available[0]
  );
}

function selectContextualMouthPairForBeat(
  caps: RigCapabilities | undefined,
  context: DramaticContext,
  baseGesture: GestureAction,
  usedCharts: Set<MouthChartId>,
  recentChart?: MouthChartId
): { mouthChart: MouthChartId; restMouth: string } | null {
  const availableCharts = caps?.mouthCharts || [];
  if (availableCharts.length === 0) return null;

  const baseChart = resolveAvailableMouthChart(baseGesture.patch.mouthChart, caps);
  const chosenChart = pickContextualMouthChart(
    availableCharts,
    context,
    baseChart,
    usedCharts,
    recentChart
  );
  if (!chosenChart) return null;

  const matchedRest = resolveMatchingRestMouthForChart(
    chosenChart,
    caps,
    baseGesture.patch.restMouth
  );
  usedCharts.add(chosenChart);
  return {
    mouthChart: chosenChart,
    restMouth: matchedRest,
  };
}

/**
 * Local Rule-Based Scene Director:
 * Converts ElevenLabs transcript segments, punctuation, ambient tags and pauses
 * into View Beats (separate track) + View-Agnostic Gesture Beats + Accent Markers.
 * Keeps ONE cohesive mouthChart + matching restMouth per beat aligned with context.
 */
function pickContextualBodyMotion(
  context: DramaticContext,
  beatIndex: number
): { headRoll: number; bodyRoll: number; bodyPitch: number } {
  const dir = beatIndex % 2 === 0 ? 1 : -1;
  switch (context) {
    case 'curious':
      return { headRoll: 0.34 * dir, bodyRoll: 0.08 * dir, bodyPitch: 0.14 };
    case 'skeptical':
      return { headRoll: -0.26 * dir, bodyRoll: -0.1 * dir, bodyPitch: -0.12 };
    case 'ironic':
    case 'smirk':
      return { headRoll: 0.22 * dir, bodyRoll: 0.12 * dir, bodyPitch: -0.06 };
    case 'playful':
    case 'happy':
      return { headRoll: 0.18 * dir, bodyRoll: 0.14 * dir, bodyPitch: 0.08 };
    case 'shout':
    case 'angry':
      return { headRoll: -0.12 * dir, bodyRoll: 0, bodyPitch: 0.26 };
    case 'cold_angry':
    case 'tense':
      return { headRoll: 0.14 * dir, bodyRoll: 0, bodyPitch: 0.16 };
    case 'shock':
    case 'surprise':
      return { headRoll: 0, bodyRoll: -0.08 * dir, bodyPitch: -0.28 };
    case 'disgust':
    case 'cringe':
      return { headRoll: -0.2 * dir, bodyRoll: -0.12 * dir, bodyPitch: -0.2 };
    case 'sad':
    case 'ok_resigned':
      return { headRoll: 0.22 * dir, bodyRoll: -0.08 * dir, bodyPitch: 0.2 };
    case 'bored':
    case 'indifferent':
      return { headRoll: -0.16 * dir, bodyRoll: -0.1 * dir, bodyPitch: -0.1 };
    case 'relieved':
      return { headRoll: 0.16 * dir, bodyRoll: 0.06 * dir, bodyPitch: -0.12 };
    case 'effort':
      return { headRoll: -0.14 * dir, bodyRoll: 0, bodyPitch: 0.28 };
    default:
      return { headRoll: 0.08 * dir, bodyRoll: 0, bodyPitch: 0 };
  }
}

function pickContextualAnimatedGesturePresetId(
  context: DramaticContext,
  beatIndex: number,
  isOpening: boolean,
  hasQuestion: boolean,
  candidates: AnimatedGesturePreset[],
  capabilities: RigCapabilities | undefined
): AnimatedGesturePreset | undefined {
  const usable = candidates.filter(
    (p) =>
      p.mouthMode !== 'override' &&
      isAnimatedGestureSupportedByRig(p, capabilities)
  );
  if (usable.length === 0) return undefined;
  const byId = (id: string) => usable.find((p) => p.id === id);

  let order: string[] = [];
  if (isOpening && context === 'happy') {
    order = ['inclinacion_saludo', 'asentir_34', 'asentir'];
  } else if (context === 'curious') {
    order = beatIndex % 2 === 0 ? ['duda_ladeo', 'curiosidad_acercarse'] : ['curiosidad_acercarse', 'duda_ladeo'];
  } else if (context === 'skeptical' || context === 'ironic' || context === 'smirk') {
    order = ['duda_ladeo', 'giro_ojos'];
  } else if (context === 'shock') {
    order = ['sobresalto_atras', 'impacto_pop'];
  } else if (context === 'surprise') {
    order = ['sobresalto_atras', 'curiosidad_acercarse'];
  } else if (context === 'shout' || context === 'angry') {
    order = beatIndex % 2 === 0 ? ['impacto_pop', 'alzar_brazo_smear', 'asentir'] : ['negar', 'impacto_pop'];
  } else if (context === 'tense' || context === 'effort' || context === 'cringe') {
    order = ['negar', 'duda_ladeo'];
  } else if (context === 'sad' || context === 'ok_resigned' || context === 'bored' || context === 'relieved') {
    order = ['suspiro_desanimo', 'asentir'];
  } else if (context === 'disgust' || context === 'cold_angry') {
    order = ['negar', 'duda_ladeo'];
  } else if (context === 'playful') {
    order = ['risa', 'balanceo_alegre', 'asentir_34'];
  } else if (context === 'happy') {
    order = ['balanceo_alegre', 'asentir_34'];
  } else if (hasQuestion) {
    order = ['duda_ladeo', 'asentir_34'];
  } else if (context === 'calm' && beatIndex % 3 === 1) {
    order = ['asentir_34', 'asentir'];
  }
  for (const id of order) {
    const hit = byId(id);
    if (hit) return hit;
  }
  return undefined;
}

const KNOWN_DRAMATIC_CONTEXTS = new Set<DramaticContext>([
  'shout', 'surprise', 'shock', 'angry', 'cold_angry', 'tense', 'effort',
  'disgust', 'ok_resigned', 'bored', 'indifferent', 'sad', 'skeptical',
  'ironic', 'smirk', 'happy', 'playful', 'curious', 'calm', 'relieved', 'cringe',
]);

function resolveSegmentEmotionHint(raw?: string): DramaticContext | undefined {
  if (!raw) return undefined;
  const norm = raw.trim().toLowerCase() as DramaticContext;
  return KNOWN_DRAMATIC_CONTEXTS.has(norm) ? norm : undefined;
}

function classifyAmbientVocalTag(text: string): {
  context: DramaticContext;
  gestureId: string;
  presetId?: string;
} | null {
  const lower = text.toLowerCase();
  if (/(risa|carcajada|laugh|chuckle|haha|jaja)/i.test(lower)) {
    return { context: 'playful', gestureId: 'sonrisa_abierta', presetId: 'risa' };
  }
  if (/(suspiro|sigh|resopl)/i.test(lower)) {
    return { context: 'relieved', gestureId: 'tristeza_decepcion', presetId: 'suspiro_desanimo' };
  }
  if (/(jadeo|gasp|ahogo)/i.test(lower)) {
    return { context: 'shock', gestureId: 'grito_enfasis', presetId: 'sobresalto_atras' };
  }
  if (/(llanto|sollozo|cry|sob)/i.test(lower)) {
    return { context: 'sad', gestureId: 'tristeza_decepcion', presetId: 'suspiro_desanimo' };
  }
  if (/(grito|scream|gruñ|growl|groan)/i.test(lower)) {
    return { context: 'angry', gestureId: 'rabia_contenida', presetId: 'impacto_pop' };
  }
  return null;
}

export function autoDirectSceneFromTranscript(
  rawTranscript: ParsedTranscript,
  capabilities: RigCapabilities | undefined,
  gestures: GestureAction[],
  animatedGestures: AnimatedGesturePreset[] = DEFAULT_ANIMATED_GESTURES
): {
  viewBeats: ViewBeat[];
  gestureBeats: GestureBeat[];
  accents: SceneAccentMarker[];
} {
  const transcript = ensureRichPhraseSegments(rawTranscript);
  const duration = Math.max(1, transcript.durationSec);
  const words = transcript.words;
  const segments = transcript.segments;

  const hasGesture = (id: string) => gestures.some((g) => g.id === id);
  const findGestureObj = (id: string) =>
    gestures.find((g) => g.id === id) ?? gestures[0] ?? DEFAULT_GESTURES[0];
  const pickGesture = (id: string, fallback: string) =>
    hasGesture(id) ? id : hasGesture(fallback) ? fallback : gestures[0]?.id || 'escucha_neutro';

  // 1. Build Gesture Beats per segment / phrase intent
  const gestureBeats: GestureBeat[] = [];
  const viewBeats: ViewBeat[] = [];
  const accents: SceneAccentMarker[] = [];
  const usedCharts = new Set<MouthChartId>();
  const usedEyes = new Set<EyeState>();
  const beatContexts: Array<{ startSec: number; endSec: number; context: DramaticContext }> = [];
  let recentChart: MouthChartId | undefined;
  let recentEye: EyeState | undefined;
  let lastAnimatedGestureEnd = -2;
  let lastAnimatedGestureId: string | undefined;

  if (segments.length === 0) {
    return {
      viewBeats: [
        {
          id: 'vb_0',
          startSec: 0,
          endSec: duration,
          ang: 'q3',
          flipX: false,
          framing: 'bust',
          transition: 'cut',
          transitionFrames: 6,
        },
      ],
      gestureBeats: [
        {
          id: 'gb_0',
          startSec: 0,
          endSec: duration,
          gestureId: pickGesture('escucha_neutro', 'escucha_neutro'),
        },
      ],
      accents: [],
    };
  }

  // Handle initial ambient block (e.g. [sonido de pájaros recurrente])
  const firstWord = words[0];
  let cursorSec = 0;

  if (firstWord?.isAmbientTag && firstWord.endSec > 0.4) {
    const idleId = pickGesture('escucha_neutro', 'escucha_neutro');
    usedCharts.add(resolveAvailableMouthChart(findGestureObj(idleId).patch.mouthChart, capabilities));
    gestureBeats.push({
      id: `gb_amb`,
      startSec: 0,
      endSec: Number(firstWord.endSec.toFixed(3)),
      gestureId: idleId,
      note: `Silencio / ambiente: ${firstWord.text}`,
    });
    cursorSec = firstWord.endSec;
  }

  // Group remaining segments into cohesive acting beats (~2.5s–6s) and expressive camera cuts
  let currentViewAng: HeadAngle = 'q3';
  let currentFlipX = false;
  let currentFraming: CameraViewId = 'bust';
  let currentCamMotion: CameraMotionMode = 'static';
  let currentZoomMode: CameraZoomMode = 'none';
  let currentZoomAmount = 1.14;
  let currentTransition: ViewTransitionDynamic = 'cut';
  let currentTransitionFrames = 6;
  let viewStart = 0;
  let lastCloseUpIdx = -3;
  // Track arm continuity (stickiness) so arms hold calmly across same-energy phrases
  let currentArmEnergy: 'low' | 'mid' | 'high' | null = null;
  let lastArmChangeSec = -10;
  let currentArmPair: { armR?: string; armL?: string } = {};

  for (let idx = 0; idx < segments.length; idx++) {
    const seg = segments[idx];
    const segWords = seg.wordIndices.map((wi) => words[wi]).filter(Boolean);
    const spokenWords = segWords.filter((w) => !w.isAmbientTag);
    const ambientTags = segWords.filter((w) => w.isAmbientTag);
    const firstAmbient = ambientTags[0];
    const ambientCue = firstAmbient ? classifyAmbientVocalTag(firstAmbient.text) : null;

    if (spokenWords.length === 0 && !ambientCue) continue;

    const activeWords = spokenWords.length > 0 ? spokenWords : ambientTags;
    const start = Math.max(cursorSec, activeWords[0].startSec);
    const end =
      idx === segments.length - 1
        ? duration
        : Math.max(start + 0.25, activeWords[activeWords.length - 1].endSec);

    const lower = seg.text.toLowerCase();
    const hasExclamation = seg.text.includes('!');
    const hasQuestion = seg.text.includes('?');
    const loudWordCount = spokenWords.filter((w) => w.emphasis === 1).length;
    const softWordCount = spokenWords.filter((w) => w.emphasis === -1).length;
    const segSpan = Math.max(0.15, end - start);
    const segPhonemeCount = spokenWords.reduce((acc, w) => acc + w.phonemes.length, 0);
    const isFastSeg =
      seg.paceHint === 'fast' ||
      (spokenWords.length >= 3 && segPhonemeCount / segSpan >= 10.5) ||
      (transcript.audioSyllableRatePerSec ?? 0) >= 4.8;
    const aiEmotionHint = resolveSegmentEmotionHint(seg.emotionHint);

    const surpriseKeywords = /(no puede ser|qué\?|que\?|en serio\?|dios mío|dios mio|increíble|increible|wtf|espera qué|imposible|oh por dios)/i.test(
      lower
    );
    const angryKeywords = /(malparid|hijueput|perra|careverga|robaste|bloqueaste|mondá|verga|odio|idiota|imbécil|imbecil|calla|muere|basta ya|harto|furios)/i.test(
      lower
    );
    const disgustKeywords = /(asco|guácala|guacala|repugnant|qué horror|que horror|horrible|qué asco|puaj|fúchila|\bugh\b)/i.test(
      lower
    );
    const boredKeywords = /(aburr|qué pereza|que pereza|flojera|qué fastidio|que fastidio|meh|bah\b|da igual|me da igual|lo mismo)/i.test(
      lower
    );
    const okResignedKeywords = /(^ok\b|\bokay\b|está bien|esta bien|bueno ya|ni modo|qué más da|que mas da|supongo|allá tú|alla tu|vale pues|como quieras)/i.test(
      lower
    );
    const ironicKeywords = /(claro que sí|claro que si|ajá|aja\b|seguro|ya veo|no me digas|genial\.\.\.|buen trabajo)/i.test(
      lower
    );
    const tenseKeywords = /(cuidado|basta|espera|mentira|acaso|juro|tengo que|nunca|por qué|escúchame|escuchame|dientes)/i.test(
      lower
    );
    const sadKeywords = /(triste|llor|perdón|perdon|perdona|lamento|duele|solo|culpa|extraño)/i.test(
      lower
    );
    const happyKeywords = /(hola|gracias|genial|excelente|bueno|bien|jaja|haha|feliz|amigo|alegro|perfecto)/i.test(
      lower
    );

    const leanInKeywords = /(escúchame|escuchame|te digo|la verdad|en serio|secreto|sabes qué|sabes que|o sea|atención|atencion)/i.test(
      lower
    );

    let gId = pickGesture('escucha_neutro', 'escucha_neutro');
    let entryDynamic: GestureEntryDynamic | undefined;
    let beatContext: DramaticContext = 'calm';

    const mapContextToGesture = (ctx: DramaticContext): { gId: string; dyn?: GestureEntryDynamic } => {
      switch (ctx) {
        case 'shock':
          return { gId: pickGesture('grito_enfasis', 'pregunta_confrontacion'), dyn: 'impact_shake' };
        case 'shout':
          return { gId: pickGesture('grito_enfasis', 'reclamo_senalando'), dyn: 'impact_shake' };
        case 'surprise':
          return { gId: pickGesture('grito_enfasis', 'pregunta_duda'), dyn: 'impact_shake' };
        case 'angry':
          return { gId: pickGesture('reclamo_senalando', 'rabia_contenida'), dyn: 'snap_squash' };
        case 'cold_angry':
          return { gId: pickGesture('rabia_contenida', 'reclamo_senalando'), dyn: 'snap_squash' };
        case 'disgust':
        case 'cringe':
          return { gId: pickGesture('rabia_contenida', 'tristeza_decepcion'), dyn: 'snap_squash' };
        case 'bored':
        case 'indifferent':
          return { gId: pickGesture('escucha_neutro', 'pensar'), dyn: 'smooth' };
        case 'ok_resigned':
        case 'relieved':
          return { gId: pickGesture('escucha_neutro', 'pensar'), dyn: 'nod_accent' };
        case 'ironic':
        case 'smirk':
          return { gId: pickGesture('smirk_confiado', 'pregunta_duda'), dyn: idx % 2 === 1 ? 'lean_in' : 'tilt_curious' };
        case 'skeptical':
          return { gId: pickGesture('pregunta_confrontacion', 'pregunta_duda'), dyn: 'tilt_curious' };
        case 'curious':
          return { gId: pickGesture('pregunta_duda', 'pensar'), dyn: leanInKeywords ? 'lean_in' : 'tilt_curious' };
        case 'sad':
          return { gId: pickGesture('tristeza_decepcion', 'pensar'), dyn: 'smooth' };
        case 'tense':
        case 'effort':
          return { gId: pickGesture('rabia_contenida', 'pensar'), dyn: leanInKeywords ? 'lean_in' : 'nod_accent' };
        case 'playful':
        case 'happy':
          return { gId: pickGesture('sonrisa_abierta', 'smirk_confiado'), dyn: leanInKeywords ? 'lean_in' : 'smooth' };
        default:
          return { gId: pickGesture('pensar', 'escucha_neutro'), dyn: leanInKeywords ? 'lean_in' : undefined };
      }
    };

    if (spokenWords.length === 0 && ambientCue) {
      gId = pickGesture(ambientCue.gestureId, 'escucha_neutro');
      beatContext = ambientCue.context;
      entryDynamic = beatContext === 'shock' ? 'impact_shake' : beatContext === 'playful' ? 'nod_accent' : 'smooth';
    } else if (surpriseKeywords && (hasExclamation || hasQuestion)) {
      gId = pickGesture('grito_enfasis', 'pregunta_confrontacion');
      entryDynamic = 'impact_shake';
      beatContext = 'shock';
      accents.push({
        id: `ac_pop_${idx}`,
        timeSec: Number(start.toFixed(3)),
        kind: 'squash_pop',
        durationSec: 0.22,
      });
    } else if (hasExclamation) {
      const hintShoutOrAngry = aiEmotionHint === 'angry' || aiEmotionHint === 'shout' || aiEmotionHint === 'cold_angry';
      gId = angryKeywords || hintShoutOrAngry
        ? pickGesture('grito_enfasis', 'reclamo_senalando')
        : happyKeywords || aiEmotionHint === 'happy' || aiEmotionHint === 'playful'
          ? pickGesture('sonrisa_abierta', 'grito_enfasis')
          : pickGesture('grito_enfasis', 'reclamo_senalando');
      entryDynamic = 'impact_shake';
      beatContext = angryKeywords || hintShoutOrAngry
        ? 'shout'
        : happyKeywords || aiEmotionHint === 'happy'
          ? 'happy'
          : aiEmotionHint === 'shock'
            ? 'shock'
            : 'surprise';
      accents.push({
        id: `ac_pop_${idx}`,
        timeSec: Number(start.toFixed(3)),
        kind: 'squash_pop',
        durationSec: 0.22,
      });
    } else if (disgustKeywords) {
      gId = pickGesture('rabia_contenida', 'tristeza_decepcion');
      entryDynamic = 'snap_squash';
      beatContext = 'disgust';
    } else if (boredKeywords) {
      gId = pickGesture('escucha_neutro', 'pensar');
      entryDynamic = 'smooth';
      beatContext = 'bored';
    } else if (okResignedKeywords) {
      gId = pickGesture('escucha_neutro', 'pensar');
      entryDynamic = 'nod_accent';
      beatContext = 'ok_resigned';
    } else if (ironicKeywords) {
      gId = pickGesture('smirk_confiado', 'pregunta_duda');
      entryDynamic = idx % 2 === 1 ? 'lean_in' : 'tilt_curious';
      beatContext = 'ironic';
    } else if (angryKeywords) {
      gId =
        idx % 2 === 0
          ? pickGesture('reclamo_senalando', 'rabia_contenida')
          : pickGesture('rabia_contenida', 'reclamo_senalando');
      entryDynamic = 'snap_squash';
      beatContext = loudWordCount > 0 ? 'shout' : idx % 2 === 0 ? 'angry' : 'cold_angry';
    } else if (sadKeywords) {
      gId = pickGesture('tristeza_decepcion', 'pensar');
      entryDynamic = 'smooth';
      beatContext = 'sad';
    } else if (aiEmotionHint && aiEmotionHint !== 'calm') {
      // Genuine vocal tone from AI audio analysis overrides generic text heuristics
      beatContext = aiEmotionHint;
      const mapped = mapContextToGesture(beatContext);
      gId = mapped.gId;
      entryDynamic = mapped.dyn;
      if (beatContext === 'shock' || beatContext === 'shout') {
        accents.push({
          id: `ac_pop_${idx}`,
          timeSec: Number(start.toFixed(3)),
          kind: 'squash_pop',
          durationSec: 0.22,
        });
      }
    } else if (hasQuestion) {
      gId = angryKeywords || tenseKeywords
        ? pickGesture('pregunta_confrontacion', 'pregunta_duda')
        : pickGesture('pregunta_duda', 'pensar');
      entryDynamic = leanInKeywords ? 'lean_in' : 'tilt_curious';
      beatContext = angryKeywords ? 'skeptical' : 'curious';
    } else if (tenseKeywords) {
      gId = pickGesture('rabia_contenida', 'pensar');
      entryDynamic = leanInKeywords ? 'lean_in' : 'nod_accent';
      beatContext = 'tense';
    } else if (ambientCue) {
      beatContext = ambientCue.context;
      const mapped = mapContextToGesture(beatContext);
      gId = mapped.gId;
      entryDynamic = mapped.dyn;
    } else if (happyKeywords) {
      gId = idx === 0
        ? pickGesture('saludar', 'smirk_confiado')
        : pickGesture('sonrisa_abierta', 'smirk_confiado');
      entryDynamic = idx === 0 ? 'nod_accent' : leanInKeywords ? 'lean_in' : 'smooth';
      beatContext = 'happy';
    } else if (loudWordCount > 0) {
      // Audio energy peak on otherwise neutral wording adds genuine intensity
      beatContext = loudWordCount >= 2 ? 'angry' : 'tense';
      const mapped = mapContextToGesture(beatContext);
      gId = mapped.gId;
      entryDynamic = mapped.dyn;
    } else if (softWordCount >= 2 && spokenWords.length >= 3) {
      beatContext = 'relieved';
      const mapped = mapContextToGesture(beatContext);
      gId = mapped.gId;
      entryDynamic = 'lean_in';
    } else {
      gId = pickGesture('pensar', 'escucha_neutro');
      if (leanInKeywords) entryDynamic = 'lean_in';
      beatContext = 'calm';
    }

    const baseGesture = findGestureObj(gId);
    // Avoid parking long rapid-chatter sentences on Wide-Open unless truly shouting/shocked
    const chartContext: DramaticContext =
      isFastSeg && beatContext === 'surprise' && loudWordCount === 0 && !hasExclamation
        ? 'tense'
        : beatContext;
    const pair = selectContextualMouthPairForBeat(
      capabilities,
      chartContext,
      baseGesture,
      usedCharts,
      recentChart
    );
    if (pair) {
      recentChart = pair.mouthChart;
    }
    const chosenEye = capabilities?.eyeStates?.length
      ? pickContextualEyeState(capabilities.eyeStates, beatContext, usedEyes, recentEye)
      : undefined;
    if (chosenEye) {
      usedEyes.add(chosenEye);
      recentEye = chosenEye;
    }
    const chosenPupil = pickContextualPupilForBeat(capabilities?.pupilTypes, beatContext);
    const chosenBrow = pickContextualBrowForBeat(capabilities?.browStates, beatContext);
    const gazeDecision = pickContextualGazeForBeat(beatContext, idx, {
      isPunchline:
        hasExclamation ||
        loudWordCount > 0 ||
        beatContext === 'angry' ||
        beatContext === 'shout' ||
        beatContext === 'shock',
      isQuestion: hasQuestion,
    });
    const tearDecision = pickContextualTearsForBeat(
      capabilities,
      beatContext,
      hasExclamation || loudWordCount > 0 ? 0.85 : 0.65
    );
    const bodyMotion = pickContextualBodyMotion(beatContext, idx);

    const beatOverrides: Partial<GestureRigPatch> = {};
    if (
      pair &&
      (pair.mouthChart !== baseGesture.patch.mouthChart ||
        pair.restMouth !== baseGesture.patch.restMouth)
    ) {
      beatOverrides.mouthChart = pair.mouthChart;
      beatOverrides.restMouth = pair.restMouth;
    }
    if (chosenEye && (chosenEye !== baseGesture.patch.eyeR || chosenEye !== baseGesture.patch.eyeL)) {
      beatOverrides.eyeR = chosenEye;
      beatOverrides.eyeL = chosenEye;
    }
    if (chosenPupil && (chosenPupil !== baseGesture.patch.pupR || chosenPupil !== baseGesture.patch.pupL)) {
      beatOverrides.pupR = chosenPupil;
      beatOverrides.pupL = chosenPupil;
    }
    if (chosenBrow && (chosenBrow !== baseGesture.patch.browR || chosenBrow !== baseGesture.patch.browL)) {
      beatOverrides.browR = chosenBrow as BrowState;
      beatOverrides.browL = chosenBrow as BrowState;
    }
    if (gazeDecision.gx !== baseGesture.patch.gx || gazeDecision.gy !== baseGesture.patch.gy) {
      beatOverrides.gx = gazeDecision.gx;
      beatOverrides.gy = gazeDecision.gy;
    }
    if (tearDecision !== 'none' && tearDecision !== baseGesture.patch.tears) {
      beatOverrides.tears = tearDecision;
    }
    if (Math.abs(bodyMotion.headRoll) > 0.01) {
      beatOverrides.headRoll = Number(bodyMotion.headRoll.toFixed(2));
    }
    if (Math.abs(bodyMotion.bodyRoll) > 0.01) {
      beatOverrides.bodyRoll = Number(bodyMotion.bodyRoll.toFixed(2));
    }
    if (Math.abs(bodyMotion.bodyPitch) > 0.01) {
      beatOverrides.bodyPitch = Number(bodyMotion.bodyPitch.toFixed(2));
    }

    // Real-PSD ES/EN semantic arm selection with body-pose stickiness & anti-twinning
    const wantsFrontForArms = hasQuestion || hasExclamation || beatContext === 'shout' || beatContext === 'shock' || beatContext === 'surprise' || beatContext === 'cold_angry';
    const armEnergy: 'low' | 'mid' | 'high' =
      beatContext === 'shout' || beatContext === 'shock' || beatContext === 'surprise' || beatContext === 'angry'
        ? 'high'
        : beatContext === 'calm' || beatContext === 'bored' || beatContext === 'sad' || beatContext === 'ok_resigned'
          ? 'low'
          : 'mid';
    const shouldShiftArms =
      !currentArmPair.armR && !currentArmPair.armL
        ? true
        : armEnergy !== currentArmEnergy ||
          start - lastArmChangeSec >= 2.4 ||
          beatContext === 'shout' ||
          beatContext === 'shock';

    if (shouldShiftArms && capabilities && (capabilities.armPosesRight.length > 0 || capabilities.armPosesLeft.length > 0)) {
      const preferredArmTags: ArmSemanticTag[] =
        idx === 0 && beatContext === 'happy'
          ? ['wave', 'palm', 'rest']
          : beatContext === 'angry' || beatContext === 'shout'
            ? ['point', 'palm', 'waist', 'rest']
            : beatContext === 'cold_angry' || beatContext === 'disgust'
              ? ['crossed', 'waist', 'behind', 'rest']
              : beatContext === 'shock' || beatContext === 'surprise'
                ? ['palm', 'wave', 'point', 'rest']
                : beatContext === 'curious' || beatContext === 'skeptical'
                  ? ['think', 'palm', 'waist', 'rest']
                  : beatContext === 'ironic' || beatContext === 'ok_resigned'
                    ? ['shrug', 'palm', 'pocket', 'rest']
                    : beatContext === 'tense'
                      ? ['crossed', 'think', 'waist', 'rest']
                      : beatContext === 'sad' || beatContext === 'bored'
                        ? ['behind', 'pocket', 'rest']
                        : beatContext === 'happy' || beatContext === 'playful'
                          ? ['palm', 'wave', 'rest']
                          : ['rest', 'pocket', 'behind'];
      currentArmPair = pickContextualBodyArmPair({
        caps: capabilities,
        view: wantsFrontForArms ? 'fr' : 'q3',
        preferredTags: preferredArmTags,
        prevArmR: currentArmPair.armR,
        prevArmL: currentArmPair.armL,
        preferAsymmetry: true,
      });
      currentArmEnergy = armEnergy;
      lastArmChangeSec = start;
    }
    if (currentArmPair.armR) beatOverrides.armR = currentArmPair.armR;
    if (currentArmPair.armL) beatOverrides.armL = currentArmPair.armL;

    const hasOverrides = Object.keys(beatOverrides).length > 0;

    // Trigger non-overlapping Workshop animated gestures on meaningful beats & ambient vocal tags
    const explicitAmbientPreset = ambientCue?.presetId
      ? animatedGestures.find(
          (p) =>
            p.id === ambientCue.presetId &&
            (spokenWords.length === 0 || p.mouthMode !== 'override') &&
            isAnimatedGestureSupportedByRig(p, capabilities)
        )
      : undefined;
    const minAgGap = explicitAmbientPreset ? 0.0 : 1.2;
    if (start >= lastAnimatedGestureEnd + minAgGap && end - start >= 0.45) {
      const chosenAg =
        explicitAmbientPreset ??
        pickContextualAnimatedGesturePresetId(
          beatContext,
          idx,
          idx === 0,
          hasQuestion,
          animatedGestures,
          capabilities
        );
      if (chosenAg && (explicitAmbientPreset || chosenAg.id !== lastAnimatedGestureId)) {
        const agDur = Math.min(Math.max(0.35, end - start), getAnimatedGestureDurationSec(chosenAg));
        accents.push({
          id: `ac_ag_${idx}`,
          timeSec: Number(start.toFixed(3)),
          kind: 'animated_gesture',
          gesturePresetId: chosenAg.id,
          repeatCount: 1,
          durationSec: Number(Math.max(0.32, agDur).toFixed(3)),
        });
        lastAnimatedGestureEnd = start + agDur;
        lastAnimatedGestureId = chosenAg.id;
      }
    }

    // Merge consecutive beats ONLY if gestureId, mouth chart, eye choice, and gaze all match
    const prevGb = gestureBeats[gestureBeats.length - 1];
    const sameMouthOverride =
      (prevGb?.overrides?.mouthChart ?? findGestureObj(prevGb?.gestureId).patch.mouthChart) ===
      (beatOverrides.mouthChart ?? baseGesture.patch.mouthChart);
    const sameEyeOverride =
      (prevGb?.overrides?.eyeR ?? findGestureObj(prevGb?.gestureId).patch.eyeR) ===
      (beatOverrides.eyeR ?? baseGesture.patch.eyeR);
    const sameGazeOverride =
      (prevGb?.overrides?.gx ?? findGestureObj(prevGb?.gestureId).patch.gx) ===
      (beatOverrides.gx ?? baseGesture.patch.gx);
    if (
      prevGb &&
      prevGb.gestureId === gId &&
      sameMouthOverride &&
      sameEyeOverride &&
      sameGazeOverride &&
      !hasExclamation &&
      !hasQuestion &&
      !ambientCue &&
      loudWordCount === 0
    ) {
      prevGb.endSec = end;
      if (beatContexts.length > 0) {
        beatContexts[beatContexts.length - 1].endSec = end;
      }
    } else {
      if (prevGb && prevGb.endSec < start) {
        prevGb.endSec = start;
      }
      const beatStart = prevGb ? prevGb.endSec : 0;
      gestureBeats.push({
        id: `gb_${idx}`,
        startSec: beatStart,
        endSec: end,
        gestureId: gId,
        entryDynamic,
        ...(hasOverrides ? { overrides: beatOverrides } : {}),
        note: seg.text.slice(0, 48),
      });
      beatContexts.push({ startSec: beatStart, endSec: end, context: beatContext });
    }
    cursorSec = end;

    // Expressive View Cuts, Occasional Zoom-Ins & Documentary Handheld Camera
    const isPeakBeat =
      beatContext === 'shout' ||
      beatContext === 'shock' ||
      beatContext === 'surprise' ||
      beatContext === 'cold_angry' ||
      loudWordCount >= 2;
    const isIntimateBeat = beatContext === 'sad' || beatContext === 'cringe' || entryDynamic === 'lean_in';
    const isSubtleZoomBeat =
      beatContext === 'skeptical' ||
      beatContext === 'ironic' ||
      beatContext === 'tense' ||
      beatContext === 'disgust' ||
      beatContext === 'relieved';

    const wantsFront = hasQuestion || hasExclamation || isPeakBeat;
    const targetAng: HeadAngle = wantsFront ? 'fr' : 'q3';
    const targetFlipX: boolean =
      !wantsFront && idx > 1 && idx % 4 === 0 ? !currentFlipX : wantsFront ? false : currentFlipX;

    // Occasional face close-ups on dramatic or intimate beats (spaced out so it feels cinematic)
    const allowCloseUp = idx - lastCloseUpIdx >= 2;
    const targetFraming: CameraViewId = (isPeakBeat || isIntimateBeat) && allowCloseUp ? 'face' : 'bust';
    const targetZoomMode: CameraZoomMode = isPeakBeat
      ? 'punch_in'
      : (isSubtleZoomBeat || isIntimateBeat) && idx % 2 === 1
        ? 'slow_zoom_in'
        : 'none';
    const targetZoomAmount = targetZoomMode === 'punch_in' ? 1.16 : 1.12;
    const targetCamMotion: CameraMotionMode =
      beatContext === 'shout' || beatContext === 'shock'
        ? 'handheld_intense'
        : isSubtleZoomBeat || beatContext === 'angry' || beatContext === 'surprise' || idx % 3 === 2
          ? 'handheld'
          : 'static';

    if ((beatContext === 'shock' || (beatContext === 'shout' && hasExclamation)) && loudWordCount > 0) {
      accents.push({
        id: `ac_zpop_${idx}`,
        timeSec: Number(start.toFixed(3)),
        kind: 'cam_zoom_pop',
        durationSec: 0.28,
      });
    }

    const changed =
      targetAng !== currentViewAng ||
      targetFlipX !== currentFlipX ||
      targetFraming !== currentFraming ||
      targetCamMotion !== currentCamMotion ||
      targetZoomMode !== currentZoomMode;

    const minViewHoldSec = isPeakBeat || hasExclamation ? 1.5 : 1.9;
    if (changed && start - viewStart >= minViewHoldSec) {
      viewBeats.push({
        id: `vb_${viewBeats.length}`,
        startSec: Number(viewStart.toFixed(3)),
        endSec: Number(start.toFixed(3)),
        ang: currentViewAng,
        flipX: currentFlipX,
        framing: currentFraming,
        transition: viewBeats.length === 0 ? 'cut' : currentTransition,
        transitionFrames: currentTransitionFrames,
        cameraMotion: currentCamMotion,
        zoomMode: currentZoomMode,
        ...(currentZoomMode !== 'none' ? { zoomAmount: currentZoomAmount } : {}),
      });
      if (targetFraming === 'face') lastCloseUpIdx = idx;
      const angleOrFlipChanged = targetAng !== currentViewAng || targetFlipX !== currentFlipX;
      const framingChanged = targetFraming !== currentFraming;
      currentTransition = angleOrFlipChanged
        ? targetFlipX !== currentFlipX
          ? 'smear_turn'
          : targetAng === 'fr'
            ? 'anticipate_squash'
            : 'soft_ease'
        : framingChanged
          ? 'cut'
          : 'soft_ease';
      currentTransitionFrames = targetFlipX !== currentFlipX ? 7 : 6;
      viewStart = start;
      currentViewAng = targetAng;
      currentFlipX = targetFlipX;
      currentFraming = targetFraming;
      currentCamMotion = targetCamMotion;
      currentZoomMode = targetZoomMode;
      currentZoomAmount = targetZoomAmount;
    }
  }

  // Close last gesture & view beat to duration
  if (gestureBeats.length > 0) {
    gestureBeats[0].startSec = 0;
    gestureBeats[gestureBeats.length - 1].endSec = duration;
  }

  viewBeats.push({
    id: `vb_${viewBeats.length}`,
    startSec: Number(viewStart.toFixed(3)),
    endSec: duration,
    ang: currentViewAng,
    flipX: currentFlipX,
    framing: currentFraming,
    transition: viewBeats.length === 0 ? 'cut' : currentTransition,
    transitionFrames: currentTransitionFrames,
    cameraMotion: currentCamMotion,
    zoomMode: currentZoomMode,
    ...(currentZoomMode !== 'none' ? { zoomAmount: currentZoomAmount } : {}),
  });

  // Add subtle natural blinks on pauses > 0.28s or every ~3.2s (using expressive closed-eye variant)
  const resolveBlinkVariantAt = (timeSec: number): EyeState | undefined => {
    if (!capabilities?.closedEyeStates?.length) return undefined;
    const hit = beatContexts.find((bc) => timeSec >= bc.startSec && timeSec <= bc.endSec);
    return pickContextualClosedEyeForBlink(
      capabilities.closedEyeStates,
      hit?.context ?? 'calm'
    );
  };
  let lastBlink = -1;
  for (let i = 0; i < words.length - 1; i++) {
    const curW = words[i];
    const nextW = words[i + 1];
    const gap = nextW.startSec - curW.endSec;
    if (gap >= 0.26 && curW.endSec - lastBlink >= 1.8) {
      const blinkSec = Number((curW.endSec + 0.04).toFixed(3));
      const blinkEyeState = resolveBlinkVariantAt(blinkSec);
      accents.push({
        id: `ac_blk_${i}`,
        timeSec: blinkSec,
        kind: 'blink',
        durationSec: 0.16,
        ...(blinkEyeState ? { blinkEyeState } : {}),
      });
      lastBlink = curW.endSec;
    }
  }
  for (let t = 1.6; t < duration - 0.3; t += 3.4) {
    if (!accents.some((a) => a.kind === 'blink' && Math.abs(a.timeSec - t) < 1.3)) {
      const blinkSec = Number(t.toFixed(3));
      const blinkEyeState = resolveBlinkVariantAt(blinkSec);
      accents.push({
        id: `ac_blk_t_${t.toFixed(1)}`,
        timeSec: blinkSec,
        kind: 'blink',
        durationSec: 0.16,
        ...(blinkEyeState ? { blinkEyeState } : {}),
      });
    }
  }

  // Head bob accents on start of stressed/exclamation/loud-emphasis words
  let lastBob = -1;
  words.forEach((w: ParsedWord, i: number) => {
    if (w.isAmbientTag) return;
    const isStrong =
      w.emphasis === 1 ||
      w.punctuation.includes('!') ||
      w.punctuation.includes('?') ||
      w.text.length >= 7;
    const minSpacing = w.emphasis === 1 ? 0.55 : 0.85;
    if (isStrong && w.startSec - lastBob >= minSpacing) {
      accents.push({
        id: `ac_bob_${i}`,
        timeSec: Number(w.startSec.toFixed(3)),
        kind: 'head_bob',
        durationSec: 0.32,
      });
      lastBob = w.startSec;
    }
  });

  // Validate view angles against capabilities
  const allowedViews = getAvailableAnglesFromCapabilities(capabilities);
  viewBeats.forEach((vb) => {
    if (!allowedViews.includes(vb.ang)) {
      if (vb.ang === 'back0' && allowedViews.includes('fr')) vb.ang = 'fr';
      else if (allowedViews.includes('q3')) vb.ang = 'q3';
      else vb.ang = allowedViews[0];
    }
  });

  return { viewBeats, gestureBeats, accents };
}

/**
 * Custom AI-style Furious Choreography for the "Oye Andrea" demo script:
 * - Starts strictly Frontal (0) and Neutral during the birds ambient opening
 * - Escalates into contained & explosive fury with varied arms, altered pupils, furrowed brows, and dynamic view cuts
 */
export function directOyeAndreaFuriousScene(
  transcript: ParsedTranscript,
  capabilities: RigCapabilities | undefined,
  gestures: GestureAction[]
): {
  viewBeats: ViewBeat[];
  gestureBeats: GestureBeat[];
  accents: SceneAccentMarker[];
} {
  const dur = Math.max(36.54, transcript.durationSec);
  const has = (id: string) => gestures.some((g) => g.id === id);
  const pick = (id: string, fallback: string) =>
    has(id) ? id : has(fallback) ? fallback : gestures[0]?.id || 'escucha_neutro';

  const viewBeats: ViewBeat[] = [
    {
      id: 'vb_oye_0',
      startSec: 0,
      endSec: 2.7,
      ang: 'fr',
      flipX: false,
      framing: 'bust',
      transition: 'cut',
      transitionFrames: 4,
    },
    {
      id: 'vb_oye_1',
      startSec: 2.7,
      endSec: 7.9,
      ang: 'q3',
      flipX: false,
      framing: 'bust',
      transition: 'anticipate_squash',
      transitionFrames: 4,
    },
    {
      id: 'vb_oye_2',
      startSec: 7.9,
      endSec: 13.32,
      ang: 'q3',
      flipX: true,
      framing: 'bust',
      transition: 'smear_turn',
      transitionFrames: 4,
    },
    {
      id: 'vb_oye_3',
      startSec: 13.32,
      endSec: 18.25,
      ang: 'fr',
      flipX: false,
      framing: 'bust',
      transition: 'anticipate_squash',
      transitionFrames: 4,
    },
    {
      id: 'vb_oye_4',
      startSec: 18.25,
      endSec: 23.08,
      ang: 'q3',
      flipX: false,
      framing: 'bust',
      transition: 'soft_ease',
      transitionFrames: 4,
    },
    {
      id: 'vb_oye_5',
      startSec: 23.08,
      endSec: 28.36,
      ang: 'q3',
      flipX: true,
      framing: 'bust',
      transition: 'smear_turn',
      transitionFrames: 4,
    },
    {
      id: 'vb_oye_6',
      startSec: 28.36,
      endSec: 31.62,
      ang: 'fr',
      flipX: false,
      framing: 'face',
      transition: 'anticipate_squash',
      transitionFrames: 3,
    },
    {
      id: 'vb_oye_7',
      startSec: 31.62,
      endSec: dur,
      ang: 'q3',
      flipX: false,
      framing: 'bust',
      transition: 'soft_ease',
      transitionFrames: 5,
    },
  ];

  const gestureBeats: GestureBeat[] = [
    {
      id: 'gb_oye_0',
      startSec: 0,
      endSec: 2.7,
      gestureId: pick('escucha_neutro', 'escucha_neutro'),
      entryDynamic: 'smooth',
      note: 'Inicio frontal y neutral (ambiente + Oye,)',
    },
    {
      id: 'gb_oye_1',
      startSec: 2.7,
      endSec: 5.1,
      gestureId: pick('enojo_furioso_ojos_alterados', 'enojo_directo'),
      entryDynamic: 'snap_squash',
      note: 'Andrea, perra malparida, ya me dijeron que…',
    },
    {
      id: 'gb_oye_2',
      startSec: 5.1,
      endSec: 7.9,
      gestureId: pick('reclamo_senalando', 'enojo_directo'),
      entryDynamic: 'nod_accent',
      note: 'estás en el hijueputa Cartagena, careverga.',
    },
    {
      id: 'gb_oye_3',
      startSec: 7.9,
      endSec: 10.8,
      gestureId: pick('enojo_sarcasmo_furioso', 'rabia_contenida'),
      entryDynamic: 'snap_squash',
      note: 'Claro, ¿cómo no vas a estar en Cartagena…',
    },
    {
      id: 'gb_oye_4',
      startSec: 10.8,
      endSec: 13.32,
      gestureId: pick('tension_dientes_apretados', 'rabia_contenida'),
      entryDynamic: 'nod_accent',
      note: '…si te robaste el hijueputa vestido de baño mío?',
    },
    {
      id: 'gb_oye_5',
      startSec: 13.32,
      endSec: 15.96,
      gestureId: pick('reclamo_brazos_abiertos', 'reclamo_senalando'),
      entryDynamic: 'snap_squash',
      note: 'Malparida, hijueputa, ¿qué pensaste?',
    },
    {
      id: 'gb_oye_6',
      startSec: 15.96,
      endSec: 19.98,
      gestureId: pick('enojo_rabia_fija', 'rabia_contenida'),
      entryDynamic: 'nod_accent',
      note: '…que me habías robado… Careverga…',
    },
    {
      id: 'gb_oye_7',
      startSec: 19.98,
      endSec: 23.08,
      gestureId: pick('fastidio_frio', 'tension_colera_muda'),
      entryDynamic: 'tilt_curious',
      note: 'Santa Marta, toda verga, robándote las mondás ¿verdad?',
    },
    {
      id: 'gb_oye_8',
      startSec: 23.08,
      endSec: 26.1,
      gestureId: pick('reclamo_exigencia', 'reclamo_senalando'),
      entryDynamic: 'snap_squash',
      note: 'Por eso es que me bloqueaste en Facebook…',
    },
    {
      id: 'gb_oye_9',
      startSec: 26.1,
      endSec: 28.36,
      gestureId: pick('grito_enfasis', 'reclamo_senalando'),
      entryDynamic: 'impact_shake',
      note: '¡La mondá si lo quieres tú, perra hijueputa!',
    },
    {
      id: 'gb_oye_10',
      startSec: 28.36,
      endSec: 31.62,
      gestureId: pick('enfasis_furioso_closeup', 'grito_enfasis'),
      entryDynamic: 'impact_shake',
      note: '¡Andrea! Ven, ven acá…',
    },
    {
      id: 'gb_oye_11',
      startSec: 31.62,
      endSec: dur,
      gestureId: pick('reclamo_amenaza_final', 'rabia_contenida'),
      entryDynamic: 'nod_accent',
      note: 'Barranquilla / Cartagena allá te voy a esperar, malparida.',
    },
  ];

  const accents: SceneAccentMarker[] = [
    { id: 'ac_oye_blk0', timeSec: 1.4, kind: 'blink', durationSec: 0.16 },
    { id: 'ac_oye_pop1', timeSec: 2.72, kind: 'squash_pop', durationSec: 0.22 },
    { id: 'ac_oye_bob1', timeSec: 3.66, kind: 'head_bob', durationSec: 0.3 },
    { id: 'ac_oye_bob2', timeSec: 5.68, kind: 'head_bob', durationSec: 0.3 },
    { id: 'ac_oye_blk1', timeSec: 7.05, kind: 'blink', durationSec: 0.14 },
    { id: 'ac_oye_pop2', timeSec: 7.9, kind: 'squash_pop', durationSec: 0.22 },
    { id: 'ac_oye_bob3', timeSec: 10.82, kind: 'head_bob', durationSec: 0.32 },
    { id: 'ac_oye_pop3', timeSec: 13.34, kind: 'squash_pop', durationSec: 0.22 },
    { id: 'ac_oye_blk2', timeSec: 18.0, kind: 'blink', durationSec: 0.14 },
    { id: 'ac_oye_bob4', timeSec: 23.1, kind: 'head_bob', durationSec: 0.3 },
    { id: 'ac_oye_imp1', timeSec: 26.12, kind: 'impact_bw', durationSec: 0.24 },
    { id: 'ac_oye_imp2', timeSec: 28.38, kind: 'impact_bw', durationSec: 0.24 },
    { id: 'ac_oye_pop4', timeSec: 28.4, kind: 'squash_pop', durationSec: 0.24 },
    { id: 'ac_oye_bob5', timeSec: 31.64, kind: 'head_bob', durationSec: 0.32 },
    { id: 'ac_oye_pop5', timeSec: 35.32, kind: 'squash_pop', durationSec: 0.24 },
  ];

  // Ensure views match current rig capabilities
  const allowedViews = getAvailableAnglesFromCapabilities(capabilities);
  viewBeats.forEach((vb) => {
    if (!allowedViews.includes(vb.ang)) {
      if (vb.ang === 'back0' && allowedViews.includes('fr')) vb.ang = 'fr';
      else if (allowedViews.includes('q3')) vb.ang = 'q3';
      else vb.ang = allowedViews[0];
    }
  });

  return { viewBeats, gestureBeats, accents };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export interface EvaluatedSceneFrame {
  expr: ExpressionState;
  activeViewBeat: ViewBeat | null;
  activeGestureBeat: GestureBeat | null;
  activeGesture: GestureAction | null;
  activeWord: ParsedWord | null;
  activePhoneme: TimedPhoneme | null;
  transitionNote: string;
  missingAnimatedGestureIds: string[];
  unsupportedAnimatedGestureIds: string[];
}

function easeOutBackSubtle(t: number): number {
  const x = clamp01(t);
  const c1 = 0.9;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

export function evaluateSceneFrame(
  scene: SceneProject,
  rawTimeSec: number,
  gestures: GestureAction[],
  capabilities: RigCapabilities | undefined,
  rigDefinition?: RigDefinition,
  animatedGestures: AnimatedGesturePreset[] = DEFAULT_ANIMATED_GESTURES
): EvaluatedSceneFrame {
  const animStyle = resolveSceneAnimationStyle(scene);
  const isLimited = animStyle !== 'fluida';
  const cadenceTable = resolveChannelCadenceTable(scene);

  const clampedRaw = Math.max(0, rawTimeSec);
  const tRef = isLimited
    ? computeChannelTimes(clampedRaw, cadenceTable).tCuerpo
    : clampedRaw;

  // 1. Find Active View Beat & previous View Beat for entry transition dynamics
  // Keep continuous framing inside active non-cut transition windows so 1-frame phases (overshoot/lead/extreme) are never skipped on odd frames or 2s.
  const vIdxQuant = scene.viewBeats.findIndex((v) => tRef >= v.startSec && tRef < v.endSec);
  const vIdxCont = scene.viewBeats.findIndex((v) => clampedRaw >= v.startSec && clampedRaw < v.endSec);
  let vIdx = vIdxQuant;
  if (isLimited && vIdxCont > 0 && vIdxCont !== vIdxQuant) {
    const candidateVb = scene.viewBeats[vIdxCont];
    if (candidateVb && candidateVb.transition !== 'cut') {
      const candidateFrames = resolveAutomaticViewTurnTotalFrames(
        candidateVb.transition,
        candidateVb.transitionFrames
      );
      const candidateDur = Math.max(0.06, candidateFrames / BASE_SCENE_FPS);
      const elCont = clampedRaw - candidateVb.startSec;
      if (elCont >= 0 && elCont < candidateDur) {
        vIdx = vIdxCont;
      }
    }
  }
  const activeViewBeat =
    (vIdx >= 0 ? scene.viewBeats[vIdx] : scene.viewBeats[scene.viewBeats.length - 1]) ?? null;
  const prevViewBeat = vIdx > 0 ? scene.viewBeats[vIdx - 1] : null;

  // 2. Find Active Gesture Beat & previous Gesture Beat
  const gIdx = scene.gestureBeats.findIndex((g) => tRef >= g.startSec && tRef < g.endSec);
  const activeGestureBeat =
    (gIdx >= 0
      ? scene.gestureBeats[gIdx]
      : scene.gestureBeats[scene.gestureBeats.length - 1]) ?? null;
  const prevGestureBeat = gIdx > 0 ? scene.gestureBeats[gIdx - 1] : null;

  // Compute independent per-channel clocks (honoring optional per-beat cadence in limitada/personalizada)
  const channels = computeChannelTimes(
    clampedRaw,
    cadenceTable,
    isLimited ? activeGestureBeat?.cadence : undefined
  );
  const effectiveHeadCadence = isLimited
    ? {
        cadence: activeGestureBeat?.cadence ?? cadenceTable.cabeza.cadence,
        phase: Math.min(
          cadenceTable.cabeza.phase,
          Math.max(0, (activeGestureBeat?.cadence ?? cadenceTable.cabeza.cadence) - 1)
        ),
      }
    : { cadence: 1, phase: 0 };
  const t = isLimited ? channels.tCabeza : clampedRaw;
  const tBody = isLimited ? channels.tCuerpo : clampedRaw;
  const tHair = isLimited ? channels.tCabello : clampedRaw;
  const isMouthLimited = isLimited && cadenceTable.boca.cadence > 1;
  const tMouth = computeMouthEvaluationTimeSec(clampedRaw, isMouthLimited);
  const tEyes = isLimited ? channels.tOjos : clampedRaw;
  const tCam = isLimited ? channels.tCamara : clampedRaw;
  const tOptic = channels.tContinuous;

  const findGesture = (id?: string) =>
    gestures.find((g) => g.id === id) ?? gestures[0] ?? DEFAULT_GESTURES[0];

  const activeGesture = findGesture(activeGestureBeat?.gestureId);
  const prevGesture = prevGestureBeat ? findGesture(prevGestureBeat.gestureId) : activeGesture;
  const bodyPoses = resolveBodyPosesForRig(rigDefinition, capabilities);

  const mergePatch = (
    g: GestureAction,
    beat?: GestureBeat | null
  ): GestureRigPatch => {
    const activeView = activeViewBeat?.ang ?? 'q3';
    // Decouple built-in facial gestures from phantom legacy bodyPoseId fallbacks:
    // only apply a BodyPosePreset when explicitly referenced on the beat or gesture.
    const effectiveBodyPoseId = beat?.bodyPoseId || g.bodyPoseId;
    const bp = effectiveBodyPoseId
      ? bodyPoses.find((p) => p.id === effectiveBodyPoseId)
      : undefined;
    const bpPatch = bp
      ? bodyPoseToExpressionPatch(bp, capabilities, rigDefinition, activeView)
      : undefined;
    const rawPatch: GestureRigPatch & { armIntentR?: StandardArmIntent; armIntentL?: StandardArmIntent } = {
      ...g.patch,
      ...(bpPatch
        ? {
            armR: bpPatch.armR ?? g.patch.armR,
            armL: bpPatch.armL ?? g.patch.armL,
            ...(bpPatch.handR !== undefined ? { handR: bpPatch.handR } : {}),
            ...(bpPatch.handL !== undefined ? { handL: bpPatch.handL } : {}),
            ...(bpPatch.forearmRotR !== undefined ? { forearmRotR: bpPatch.forearmRotR } : {}),
            ...(bpPatch.forearmRotL !== undefined ? { forearmRotL: bpPatch.forearmRotL } : {}),
            ...(typeof bpPatch.bodyTurn === 'number' ? { bodyTurn: bpPatch.bodyTurn } : {}),
          }
        : {}),
      ...(beat?.overrides || {}),
    };
    if (!beat?.overrides?.armR && !bpPatch?.armR && g.patch.armIntentR) {
      rawPatch.armR = resolveArmPoseForIntentWithFallback(
        capabilities,
        'Right',
        g.patch.armIntentR,
        activeView
      ).poseId;
    }
    if (!beat?.overrides?.armL && !bpPatch?.armL && g.patch.armIntentL) {
      rawPatch.armL = resolveArmPoseForIntentWithFallback(
        capabilities,
        'Left',
        g.patch.armIntentL,
        activeView
      ).poseId;
    }
    return rawPatch;
  };

  const curPatch = mergePatch(activeGesture, activeGestureBeat);
  const oldPatch = mergePatch(prevGesture, prevGestureBeat);

  // Gesture blend progress (head clock vs body clock; enhanced gentle overshoot in 'fluida')
  const gElapsedHead = activeGestureBeat ? Math.max(0, t - activeGestureBeat.startSec) : 1;
  const gElapsedBody = activeGestureBeat ? Math.max(0, tBody - activeGestureBeat.startSec) : 1;
  const gElapsedHair = activeGestureBeat ? Math.max(0, tHair - activeGestureBeat.startSec) : 1;
  const rawEntryFrames = Number.isFinite(activeGesture.entryFrames)
    ? Math.max(0, activeGesture.entryFrames)
    : 4;
  const gEntryDur = rawEntryFrames / BASE_SCENE_FPS;
  const gProgressHead = gEntryDur <= 0 ? 1 : clamp01(gElapsedHead / gEntryDur);
  const gProgressBody = gEntryDur <= 0 ? 1 : clamp01(gElapsedBody / gEntryDur);
  const gEaseHead = activeGestureBeat?.easing
    ? applyEasing(gProgressHead, activeGestureBeat.easing)
    : isLimited
      ? easeOutCubic(gProgressHead)
      : easeOutBackSubtle(gProgressHead);
  const gEaseBody = activeGestureBeat?.easing
    ? applyEasing(gProgressBody, activeGestureBeat.easing)
    : isLimited
      ? easeOutCubic(gProgressBody)
      : easeOutBackSubtle(gProgressBody);
  const gDynamic = activeGestureBeat?.entryDynamic ?? activeGesture.entryDynamic;

  // Interpolate continuous rig values from previous gesture into current gesture
  let yaw = lerp(oldPatch.headYaw, curPatch.headYaw, gEaseHead);
  let pitch = lerp(oldPatch.headPitch, curPatch.headPitch, gEaseHead);
  let headDx = lerp(oldPatch.headDx, curPatch.headDx, gEaseHead);
  let headDy = lerp(oldPatch.headDy, curPatch.headDy, gEaseHead);
  let bodyTurn = lerp(oldPatch.bodyTurn, curPatch.bodyTurn, gEaseBody);
  let bodyPitch = lerp(oldPatch.bodyPitch ?? 0, curPatch.bodyPitch ?? 0, gEaseBody);
  let headRoll = lerp(oldPatch.headRoll ?? 0, curPatch.headRoll ?? 0, gEaseHead);
  let bodyRoll = lerp(oldPatch.bodyRoll ?? 0, curPatch.bodyRoll ?? 0, gEaseBody);
  let browRy = lerp(oldPatch.browRy, curPatch.browRy, gEaseHead);
  let browLy = lerp(oldPatch.browLy, curPatch.browLy, gEaseHead);
  let browRr = lerp(oldPatch.browRr, curPatch.browRr, gEaseHead);
  let browLr = lerp(oldPatch.browLr, curPatch.browLr, gEaseHead);
  let gx = lerp(oldPatch.gx, curPatch.gx, gEaseHead);
  let gy = lerp(oldPatch.gy, curPatch.gy, gEaseHead);

  let headSquashX = 1;
  let headSquashY = 1;
  let bodySquashX = 1;
  let bodySquashY = 1;
  let hairX = 0;
  let hairY = 0;
  let hairDy = 0;
  let bodyDy = 0;
  let camShakeX = 0;
  let camShakeY = 0;
  let transitionNote = '';

  // Track hair event impulses for 'limitada' mode (secondary action only on real events, accumulated with amplitude clamp)
  const hairEvents: HairSecondaryEventInput[] = [];
  const pushHairEvent = (ageSec: number, impYaw: number, impDy: number) => {
    const ageF = Math.floor(ageSec * BASE_SCENE_FPS);
    if (ageF >= 0) {
      hairEvents.push({ ageFrames: ageF, impulseYaw: impYaw, impulseDy: impDy });
    }
  };

  let leanZoomBoost = 1;
  let leanEyeCenterPull = 0;

  // Apply Gesture Entry Dynamics
  if (gDynamic === 'lean_in') {
    const leanDur = Math.max(0.16, gEntryDur);
    if (gElapsedHead < 0.08) {
      const antic = Math.sin(clamp01(gElapsedHead / 0.08) * Math.PI);
      bodyPitch -= 0.08 * antic;
    }
    const inK = easeOutCubic(clamp01((gElapsedHead - 0.04) / leanDur));
    const outK = activeGestureBeat ? clamp01((activeGestureBeat.endSec - t) / 0.22) : 1;
    const leanEnv = inK * (0.25 + 0.75 * outK);
    bodyPitch += 0.36 * leanEnv;
    pitch -= 0.16 * leanEnv;
    headDy += -4 * leanEnv;
    leanZoomBoost = 1 + 0.055 * leanEnv;
    leanEyeCenterPull = 0.6 * leanEnv;
    if (gElapsedHead < gEntryDur + 0.14) {
      const k = Math.sin(clamp01(gElapsedHead / (gEntryDur + 0.08)) * Math.PI);
      if (scene.enableSquashStretch) {
        headSquashX *= 1 + 0.04 * k;
        headSquashY *= 1 - 0.03 * k;
      }
      if (isLimited) pushHairEvent(gElapsedHair, 0, -4);
      else hairDy += -4 * k;
    }
    transitionNote = 'Acercamiento (Lean-in)';
  } else if (gElapsedHead < gEntryDur + 0.14) {
    if (gDynamic === 'snap_squash' && scene.enableSquashStretch) {
      const k = Math.sin(clamp01(gElapsedHead / (gEntryDur + 0.08)) * Math.PI);
      headSquashX = 1 + 0.07 * k;
      headSquashY = 1 - 0.06 * k;
      bodySquashX = 1 + 0.04 * k;
      bodySquashY = 1 - 0.04 * k;
      headDy += -6 * k;
      if (isLimited) pushHairEvent(gElapsedHair, 0, 8);
      else hairDy += 8 * k;
      transitionNote = 'Snap + Squash';
    } else if (gDynamic === 'nod_accent') {
      const k = Math.sin(clamp01(gElapsedHead / (gEntryDur + 0.1)) * Math.PI);
      pitch += 0.28 * k;
      headDy += 7 * k;
      if (isLimited) pushHairEvent(gElapsedHair, 0, -6);
      else hairDy += -6 * k;
      transitionNote = 'Asentimiento';
    } else if (gDynamic === 'tilt_curious') {
      const k = easeOutCubic(clamp01(gElapsedHead / gEntryDur));
      headRoll += 0.28 * k;
      if (isLimited) pushHairEvent(gElapsedHair, -0.18, 2);
      else hairX -= 0.14 * k;
      transitionNote = 'Inclinación curiosa';
    } else if (gDynamic === 'impact_shake') {
      const k = Math.max(0, 1 - gElapsedHead / 0.22);
      if (scene.enableSquashStretch) {
        headSquashX = 1 + 0.09 * k;
        headSquashY = 1 - 0.08 * k;
        bodySquashX = 1 + 0.05 * k;
        bodySquashY = 1 - 0.05 * k;
      }
      camShakeX = Math.sin(tCam * 95) * 6 * k;
      camShakeY = Math.cos(tCam * 110) * 4 * k;
      if (isLimited) pushHairEvent(gElapsedHair, 0.24, 9);
      else hairDy += 9 * k;
      transitionNote = 'Impacto';
    }
  }

  // Trigger hair impulse in limitada when the gesture itself turns the head meaningfully
  if (isLimited && prevGestureBeat && activeGestureBeat && prevGestureBeat.id !== activeGestureBeat.id) {
    const deltaYaw = curPatch.headYaw - oldPatch.headYaw;
    const deltaPitch = curPatch.headPitch - oldPatch.headPitch;
    if (Math.abs(deltaYaw) >= 0.18 || Math.abs(deltaPitch) >= 0.18) {
      pushHairEvent(gElapsedHair, -deltaYaw * 0.45, deltaPitch * 6);
    }
  }

  // 3. Apply View Beat & View Transition Dynamics (frame-table + bridge pose in limitada)
  let ang: HeadAngle = activeViewBeat?.ang ?? 'q3';
  let flipX = activeViewBeat?.flipX ?? false;
  const framing: CameraViewId = activeViewBeat?.framing ?? 'bust';
  let inActiveViewTurn = false;

  if (
    activeViewBeat &&
    prevViewBeat &&
    activeViewBeat.transition !== 'cut' &&
    (prevViewBeat.ang !== activeViewBeat.ang || prevViewBeat.flipX !== activeViewBeat.flipX)
  ) {
    const vFrames = resolveAutomaticViewTurnTotalFrames(
      activeViewBeat.transition,
      activeViewBeat.transitionFrames
    );
    const vDur = Math.max(0.06, vFrames / BASE_SCENE_FPS);
    const vElapsedRaw = Math.max(0, (isLimited ? clampedRaw : t) - activeViewBeat.startSec);

    if (vElapsedRaw < vDur) {
      inActiveViewTurn = true;
      const turnRes = evaluateAutomaticViewTurnFrame({
        style: isLimited ? 'limitada' : 'fluida',
        from: { ang: prevViewBeat.ang, flipX: prevViewBeat.flipX },
        to: { ang: activeViewBeat.ang, flipX: activeViewBeat.flipX },
        transition: activeViewBeat.transition,
        elapsedSec: vElapsedRaw,
        requestedFrames: activeViewBeat.transitionFrames,
        baseYaw: yaw,
        baseBodyTurn: bodyTurn,
        basePitch: pitch,
        baseBodyPitch: bodyPitch,
        rigDefinition,
        capabilities,
        enableSquashStretch: scene.enableSquashStretch,
      });

      ang = turnRes.ang;
      flipX = turnRes.flipX;
      yaw = turnRes.yaw;
      bodyTurn = turnRes.bodyTurn;
      pitch = turnRes.pitch;
      bodyPitch = turnRes.bodyPitch;
      headDy += turnRes.headDyOffset;
      bodyDy += turnRes.bodyDyOffset;
      headSquashX *= turnRes.headSquashX;
      headSquashY *= turnRes.headSquashY;
      bodySquashX *= turnRes.bodySquashX;
      bodySquashY *= turnRes.bodySquashY;
      transitionNote = turnRes.transitionNote;

      if (isLimited) {
        if (Math.abs(turnRes.hairImpulseYaw) > 0 || Math.abs(turnRes.hairImpulseDy) > 0) {
          const vHairElapsed = Math.max(0, tHair - activeViewBeat.startSec);
          pushHairEvent(vHairElapsed, turnRes.hairImpulseYaw, turnRes.hairImpulseDy);
        }
      } else if (scene.enableHairLag) {
        hairX += turnRes.hairLagX;
      }
    }
  }

  // Breathing & secondary hair motion
  if (isLimited) {
    // 3-level stepped breathing with long hold on body clock
    const breathLevel = evaluateSteppedBreathing(channels.frameCuerpo);
    bodyDy += breathLevel * 1.8;
    // Hair ONLY moves on real events with lag, settling in 2-3 discrete steps (hold otherwise)
    if (scene.enableHairLag) {
      const ev = accumulateHairSecondaryEvents(hairEvents);
      hairX += ev.hairX;
      hairDy += ev.hairDy;
    }
  } else {
    // Enhanced 'fluida': two-plane organic breathing + lively continuous sway + velocity hair lag
    const breathTorso = Math.sin(tBody * 2.1);
    const breathHead = Math.sin(tBody * 2.1 - 0.45);
    const liveSway = Math.sin(t * 1.05);
    bodyDy += breathTorso * 1.9;
    headDy += breathHead * 0.9;
    yaw += liveSway * 0.03;
    if (scene.enableHairLag) {
      hairY += Math.sin(tHair * 2.1 - 0.65) * 0.16;
      hairX += Math.sin(tHair * 1.05 - 0.55) * 0.08 - (curPatch.headYaw - oldPatch.headYaw) * (1 - gProgressHead) * 0.25;
      hairDy += breathHead * 1.2;
    }
  }

  // Dynamic Camera Zoom (always continuous on tOptic) & Handheld (on tCam clock in limitada)
  let camZoom = 1;
  let camRollDeg = 0;
  let impactFlash = 0;
  let stageOffsetX = 0;
  let stageOffsetY = 0;
  let stageScale = 1;
  let stageWalkActive = false;
  let stageWalkElapsed = 0;
  if (activeViewBeat) {
    const vbDur = Math.max(0.1, activeViewBeat.endSec - activeViewBeat.startSec);
    const vbU = clamp01((tOptic - activeViewBeat.startSec) / vbDur);
    const zTarget = Math.max(1.04, Math.min(1.35, activeViewBeat.zoomAmount ?? 1.14));
    const zm = activeViewBeat.zoomMode ?? 'none';
    const easeShot = (u: number) =>
      activeViewBeat.easing ? applyEasing(u, activeViewBeat.easing) : easeOutCubic(u);
    if (zm === 'slow_zoom_in') {
      camZoom = 1 + (zTarget - 1) * easeShot(vbU);
    } else if (zm === 'punch_in') {
      const punchU = clamp01((tOptic - activeViewBeat.startSec) / 0.28);
      camZoom = 1 + (zTarget - 1) * easeShot(punchU);
    } else if (zm === 'slow_zoom_out') {
      camZoom = zTarget - (zTarget - 1) * easeShot(vbU);
    }

    const cm = activeViewBeat.cameraMotion ?? 'static';
    if (cm === 'handheld' || cm === 'handheld_intense') {
      const amp = cm === 'handheld_intense' ? 1.85 : 1.0;
      camShakeX += (Math.sin(tCam * 1.37) * 3.8 + Math.sin(tCam * 2.91 + 0.7) * 1.9 + Math.sin(tCam * 5.2) * 0.65) * amp;
      camShakeY += (Math.cos(tCam * 1.13 + 0.4) * 3.0 + Math.sin(tCam * 2.43) * 1.5 + Math.cos(tCam * 4.7) * 0.5) * amp;
      camRollDeg += (Math.sin(tCam * 0.93 + 0.3) * 0.28 + Math.sin(tCam * 2.11) * 0.14) * amp;
      camZoom *= 1 + Math.sin(tCam * 1.65) * 0.008 * amp;
    }

    // YouTuber / Vlog Stage Blocking (moves character across camera plane without warping rig)
    const stToKey = activeViewBeat.stageTo ?? activeViewBeat.stageFrom ?? 'center';
    const stFromKey = activeViewBeat.stageFrom ?? stToKey;
    const stStyle: StageMoveStyle = activeViewBeat.stageMoveStyle ?? 'static';
    const fromCoord = STAGE_POSITION_COORDS[stFromKey] ?? STAGE_POSITION_COORDS.center;
    const toCoord = STAGE_POSITION_COORDS[stToKey] ?? STAGE_POSITION_COORDS.center;
    const isMoving =
      stStyle !== 'static' &&
      (stFromKey !== stToKey || stStyle === 'walk' || stStyle === 'hop' || stStyle === 'pop');

    if (!isMoving) {
      stageOffsetX = toCoord.x;
      stageOffsetY = toCoord.y;
      stageScale = toCoord.scale;
    } else {
      const defaultMoveDur =
        stStyle === 'walk'
          ? Math.min(vbDur, 2.2)
          : stStyle === 'hop'
            ? Math.min(vbDur, 0.75)
            : stStyle === 'drop'
              ? Math.min(vbDur, 0.55)
              : stStyle === 'pop'
                ? Math.min(vbDur, 0.26)
                : Math.min(vbDur, 0.65);
      const moveDur = Math.max(
        0.18,
        Math.min(vbDur, activeViewBeat.stageMoveDurationSec ?? defaultMoveDur)
      );
      const elapsedInBeat = Math.max(0, tOptic - activeViewBeat.startSec);
      const moveU = clamp01(elapsedInBeat / moveDur);

      if (stStyle === 'drop') {
        const exitingOffscreen =
          stToKey.startsWith('offscreen_') && !stFromKey.startsWith('offscreen_');
        if (exitingOffscreen) {
          const grav = moveU * moveU;
          stageOffsetX = lerp(fromCoord.x, toCoord.x, moveU);
          stageOffsetY = lerp(fromCoord.y, toCoord.y, grav);
          stageScale = lerp(fromCoord.scale, toCoord.scale, moveU);
          bodySquashX *= 1 - 0.05 * moveU;
          bodySquashY *= 1 + 0.08 * moveU;
        } else if (moveU < 0.78) {
          const fallU = moveU / 0.78;
          const grav = fallU * fallU;
          stageOffsetX = lerp(fromCoord.x, toCoord.x, fallU);
          stageOffsetY = lerp(fromCoord.y, toCoord.y, grav);
          stageScale = lerp(fromCoord.scale, toCoord.scale, grav);
          bodySquashX *= 1 - 0.05 * fallU;
          bodySquashY *= 1 + 0.08 * fallU;
        } else if (moveU < 1) {
          const landU = (moveU - 0.78) / 0.22;
          const sq = Math.sin(landU * Math.PI);
          const bounceY =
            landU < 0.55 ? 0 : Math.sin(((landU - 0.55) / 0.45) * Math.PI) * -0.045;
          stageOffsetX = toCoord.x;
          stageOffsetY = toCoord.y + bounceY + sq * 0.025;
          stageScale = toCoord.scale;
          bodySquashX *= 1 + 0.14 * sq;
          bodySquashY *= 1 - 0.12 * sq;
        } else {
          stageOffsetX = toCoord.x;
          stageOffsetY = toCoord.y;
          stageScale = toCoord.scale;
        }
      } else if (stStyle === 'pop') {
        const exitingOffscreen =
          stToKey.startsWith('offscreen_') && !stFromKey.startsWith('offscreen_');
        if (exitingOffscreen) {
          if (moveU < 0.85) {
            const shrinkU = moveU / 0.85;
            const shrinkScale =
              shrinkU < 0.25
                ? 1 + 0.14 * Math.sin((shrinkU / 0.25) * Math.PI)
                : 1 - easeOutCubic((shrinkU - 0.25) / 0.75);
            stageOffsetX = fromCoord.x;
            stageOffsetY = fromCoord.y;
            stageScale = Math.max(0, fromCoord.scale * shrinkScale);
          } else {
            stageOffsetX = toCoord.x;
            stageOffsetY = toCoord.y;
            stageScale = 0;
          }
        } else {
          stageOffsetX = toCoord.x;
          stageOffsetY = toCoord.y;
          if (moveU < 1) {
            const popMult =
              moveU < 0.62
                ? easeOutCubic(moveU / 0.62) * 1.12
                : 1.12 - 0.12 * easeOutCubic((moveU - 0.62) / 0.38);
            stageScale = Math.max(0.05, toCoord.scale * popMult);
            const k = Math.sin(moveU * Math.PI);
            bodySquashX *= 1 - 0.05 * k;
            bodySquashY *= 1 + 0.06 * k;
          } else {
            stageScale = toCoord.scale;
          }
        }
      } else {
        const eased = stStyle === 'walk' ? moveU : easeOutCubic(moveU);
        stageOffsetX = lerp(fromCoord.x, toCoord.x, eased);
        stageOffsetY = lerp(fromCoord.y, toCoord.y, eased);
        stageScale = lerp(fromCoord.scale, toCoord.scale, eased);

        if (stStyle === 'walk' && moveU < 1) {
          stageWalkActive = true;
          stageWalkElapsed = elapsedInBeat;
        } else if (stStyle === 'hop' && moveU < 1) {
          const arc = Math.sin(moveU * Math.PI);
          stageOffsetY -= arc * 0.24;
          if (moveU < 0.14) {
            bodySquashX *= 1.07;
            bodySquashY *= 0.93;
          } else if (moveU > 0.84) {
            const landK = Math.sin(((moveU - 0.84) / 0.16) * Math.PI);
            bodySquashX *= 1 + 0.08 * landK;
            bodySquashY *= 1 - 0.07 * landK;
          } else {
            bodySquashX *= 1 - 0.03 * arc;
            bodySquashY *= 1 + 0.045 * arc;
          }
        }
      }
    }

    // Edge peek inward lean & glance toward screen center
    const fromPeekDir = stFromKey === 'peek_left' ? 1 : stFromKey === 'peek_right' ? -1 : 0;
    const toPeekDir = stToKey === 'peek_left' ? 1 : stToKey === 'peek_right' ? -1 : 0;
    let peekBlend = toPeekDir;
    if (isMoving) {
      const pDur = Math.max(0.18, Math.min(vbDur, activeViewBeat.stageMoveDurationSec ?? 0.65));
      const pU = easeOutCubic(clamp01((tOptic - activeViewBeat.startSec) / pDur));
      peekBlend = lerp(fromPeekDir, toPeekDir, pU);
    }
    if (Math.abs(peekBlend) > 0.01) {
      bodyRoll += 0.2 * peekBlend;
      headRoll += 0.15 * peekBlend;
      gx += 3.0 * peekBlend;
    }
  }

  if (leanZoomBoost > 1) {
    camZoom *= leanZoomBoost;
    stageScale *= 1 + (leanZoomBoost - 1) * 1.1;
  }

  // 4. Active Word & Phoneme Lip-Sync (on mouth clock; unreduced on 1s cadence for decoupled expressive lip-sync)
  const words = scene.transcript?.words ?? [];
  const spokenWordsForSilence = words.filter((w) => !w.isAmbientTag);
  const silenceInfo: IdlePostureSilenceInfo = (() => {
    if (spokenWordsForSilence.length === 0) {
      return {
        inSilentPause: true,
        gapEndSec: Math.max(scene.durationSec, clampedRaw + 2),
        gapDurationSec: Math.max(scene.durationSec, 2),
        silenceElapsedSec: clampedRaw,
        spanIndex: 0,
        hasTranscript: false,
      };
    }
    for (let wi = 0; wi <= spokenWordsForSilence.length; wi++) {
      const gapStart = wi === 0 ? 0 : spokenWordsForSilence[wi - 1].endSec;
      const gapEnd =
        wi === spokenWordsForSilence.length
          ? Math.max(scene.durationSec, gapStart)
          : spokenWordsForSilence[wi].startSec;
      if (tRef >= gapStart && tRef < gapEnd) {
        return {
          inSilentPause: true,
          gapEndSec: gapEnd,
          gapDurationSec: Math.max(0, gapEnd - gapStart),
          silenceElapsedSec: Math.max(0, tRef - gapStart),
          spanIndex: wi,
          hasTranscript: true,
        };
      }
      if (tRef < gapEnd) {
        return {
          inSilentPause: false,
          gapEndSec: gapEnd,
          gapDurationSec: 0,
          silenceElapsedSec: 0,
          spanIndex: wi,
          hasTranscript: true,
        };
      }
    }
    return {
      inSilentPause: false,
      gapEndSec: scene.durationSec,
      gapDurationSec: 0,
      silenceElapsedSec: 0,
      spanIndex: spokenWordsForSilence.length,
      hasTranscript: true,
    };
  })();
  const rawPhonemes = scene.transcript?.phonemes ?? [];
  const useLimitedPhonemeReduction = isLimited && cadenceTable.boca.cadence > 1;
  const phonemes = useLimitedPhonemeReduction
    ? normalizePhonemesForLimited(
        rawPhonemes,
        Math.max(LIP_SYNC_CONFIG.minNormalFrames, cadenceTable.boca.cadence),
        {
          cadence: cadenceTable.boca.cadence,
          phase: cadenceTable.boca.phase,
          applyMixedCadence: true,
          audioSpeechRate: scene.transcript?.audioSyllableRatePerSec,
        }
      )
    : rawPhonemes;
  const activeWord = words.find((w) => tMouth >= w.startSec && tMouth < w.endSec) ?? null;
  const activePhoneme = phonemes.find((p) => tMouth >= p.startSec && tMouth < p.endSec) ?? null;

  const mouthChart = resolveAvailableMouthChart(curPatch.mouthChart, capabilities);

  // Fast-speech universal anti-stuck-open-mouth articulator (applies cleanly to BOTH fluida & limitada across ALL mouth charts):
  // Rescues sub-frame critical closures (A/G) and breaks consecutive identical open-vowel plateaus
  // when multiple letters/phonemes are being spoken rapidly.
  const isOpenMouthShape = (code: string) => code === 'C' || code === 'D' || code === 'E' || code === 'F';
  const stepDownOpenShape = (code: string): string => {
    if (code === 'D') return 'C';
    if (code === 'C') return 'B';
    if (code === 'E') return 'B';
    if (code === 'F') return 'C';
    return code;
  };
  let rawChosenLetter: string = activePhoneme
    ? activePhoneme.customOverride ?? activePhoneme.v
    : 'X';
  let fastSpeechScale = 1;

  if (activePhoneme && !activePhoneme.customOverride) {
    const fastCheck = detectFastSpeechAtTime(
      rawPhonemes,
      words,
      tMouth,
      scene.transcript?.segments
    );
    if (fastCheck.isFast) {
      const frameIdx = Math.max(0, Math.floor(tMouth * BASE_SCENE_FPS + 1e-6));
      const frameStart = frameIdx / BASE_SCENE_FPS;
      const frameEnd = (frameIdx + 1) / BASE_SCENE_FPS;
      const prevSampleT = Math.max(0, tMouth - 1 / BASE_SCENE_FPS);
      const prevPh = phonemes.find((p) => prevSampleT >= p.startSec && prevSampleT < p.endSec) ?? null;
      const prevCode = prevPh ? prevPh.customOverride ?? prevPh.v : 'X';

      // 1. Never step over a sub-frame critical closure (A or G) at 24 fps
      if (rawChosenLetter !== 'A' && rawChosenLetter !== 'G') {
        const subFrameCrit = phonemes.find(
          (p) =>
            !p.customOverride &&
            (p.v === 'A' || p.v === 'G') &&
            p.endSec > frameStart + 1e-4 &&
            p.startSec < frameEnd - 1e-4 &&
            p.v !== prevCode
        );
        if (subFrameCrit) {
          rawChosenLetter = subFrameCrit.v;
        }
      }

      // 2. If still on the same open vowel across consecutive frames during fast speech, articulate!
      if (isOpenMouthShape(rawChosenLetter) && prevCode === rawChosenLetter) {
        const subFrameCons = phonemes.find(
          (p) =>
            !p.customOverride &&
            (p.v === 'B' || p.v === 'H' || p.v === 'A' || p.v === 'G') &&
            p.endSec > Math.max(0, frameStart - 0.012) &&
            p.startSec < frameEnd - 1e-4 &&
            p.id !== prevPh?.id
        );
        if (subFrameCons) {
          rawChosenLetter = subFrameCons.v;
          fastSpeechScale = 0.94;
        } else {
          // Check raw phonemes underlying this fast stretch for multi-letter speech activity
          const overlappingRaw = rawPhonemes.filter(
            (rp) =>
              rp.endSec > Math.max(0, frameStart - 1 / BASE_SCENE_FPS) &&
              rp.startSec < frameEnd + 0.02
          );
          const wordIsDense = Boolean(activeWord && activeWord.phonemes.length >= 3);
          const openSpanDur = activePhoneme.endSec - activePhoneme.startSec;
          if ((overlappingRaw.length >= 2 || wordIsDense || openSpanDur >= 0.09) && frameIdx % 2 === 1) {
            rawChosenLetter = stepDownOpenShape(rawChosenLetter);
            fastSpeechScale = 0.94;
          }
        }
      }
    }
  }

  const emphasisWord =
    (activePhoneme && words[activePhoneme.wordIndex]) || activeWord;
  const emphasisApplied = applyMouthEmphasis(
    rawChosenLetter,
    emphasisWord?.emphasis,
    Boolean(activePhoneme?.customOverride),
    rawChosenLetter !== 'X'
  );
  const chosenLetter = emphasisApplied.letter;
  const allowAudioPeakScale = Boolean(scene.enableAudioPeakMouthScale);
  const effectiveMouthScale = allowAudioPeakScale
    ? (rawChosenLetter === 'X' || rawChosenLetter === 'A' || rawChosenLetter === 'G'
        ? emphasisApplied.mouthScale
        : Number((emphasisApplied.mouthScale * fastSpeechScale).toFixed(3)))
    : 1;
  const mouthOverrideChangedChart =
    Boolean(activeGestureBeat?.overrides?.mouthChart) &&
    !activeGestureBeat?.overrides?.restMouth &&
    activeGestureBeat?.overrides?.mouthChart !== activeGesture.patch.mouthChart;
  const effectiveRestRequest = mouthOverrideChangedChart
    ? resolveMatchingRestMouthForChart(mouthChart, capabilities, curPatch.restMouth)
    : curPatch.restMouth;

  // 5. Scene Accent Markers & Animated Gestures (unified evaluator, pauses auto-blink when gesture owns eyes)
  let eyeR: EyeState = curPatch.eyeR;
  let eyeL: EyeState = curPatch.eyeL;
  let pupR: PupilChoice = curPatch.pupR;
  let pupL: PupilChoice = curPatch.pupL;
  let browR: BrowState = curPatch.browR;
  let browL: BrowState = curPatch.browL;
  let effectiveTears: TearLevel = curPatch.tears;
  let effectiveReactions: Partial<Record<ReactionFlag, boolean>> | undefined = curPatch.reactions;
  let impactInvert = false;
  let suppressAutoBlink = false;
  let effectiveMouthMode: 'rest' | MouthChartId = chosenLetter === 'X' ? 'rest' : mouthChart;
  let effectiveRestName: string = effectiveRestRequest;
  let animArmR: ArmPoseCode | undefined;
  let animArmL: ArmPoseCode | undefined;
  let animArmOverrideR: ArmMotionOverride | undefined;
  let animArmOverrideL: ArmMotionOverride | undefined;
  const isSpeakingNow = chosenLetter !== 'X';

  const missingAnimatedGestureIds: string[] = [];
  const unsupportedAnimatedGestureIds: string[] = [];
  const effectiveAnimatedGestures = resolveEffectiveAnimatedGestures(animatedGestures, scene);
  let hasActiveAnimatedGesture = false;
  let hasActiveAnimatedGaze = false;

  // Pass 5a: evaluate animated_gesture markers first so we know if eyes/mouth are claimed
  for (const ac of scene.accents) {
    if (ac.kind !== 'animated_gesture' || !ac.gesturePresetId) continue;
    const dt = t - ac.timeSec;
    if (dt < 0 || dt > ac.durationSec + 0.05) continue;
    const preset = effectiveAnimatedGestures.find((p) => p.id === ac.gesturePresetId);
    if (!preset) {
      if (!missingAnimatedGestureIds.includes(ac.gesturePresetId)) {
        missingAnimatedGestureIds.push(ac.gesturePresetId);
      }
      transitionNote =
        transitionNote || `⚠ Acción no encontrada: ${ac.gesturePresetId}`;
      continue;
    }
    if (!isAnimatedGestureSupportedByRig(preset, capabilities)) {
      if (!unsupportedAnimatedGestureIds.includes(ac.gesturePresetId)) {
        unsupportedAnimatedGestureIds.push(ac.gesturePresetId);
      }
      transitionNote =
        transitionNote || `⚠ "${preset.name}" incompatible con este rig`;
      continue;
    }

    const agRes = evaluateAnimatedGestureFrame({
      preset,
      elapsedSec: dt,
      baseExpr: {
        ...DEFAULT_EXPRESSION,
        ang,
        flipX,
        yaw,
        pitch,
        headRoll,
        bodyTurn,
        bodyPitch,
        bodyRoll,
        eyeR,
        eyeL,
        browR,
        browL,
        armR: curPatch.armR,
        armL: curPatch.armL,
      },
      capabilities,
      animationStyle: animStyle,
      isSpeaking: isSpeakingNow,
      repeatCount: ac.repeatCount ?? preset.defaultRepeats ?? 1,
      view: ang,
      flipX,
      cadenceConfig: effectiveHeadCadence,
      clockPreQuantized: isLimited,
    });
    if (!agRes.active) continue;
    hasActiveAnimatedGesture = true;
    if (Math.abs(agRes.deltas.gx) > 0.01 || Math.abs(agRes.deltas.gy) > 0.01) {
      hasActiveAnimatedGaze = true;
    }

    if (agRes.suppressAutoBlink) suppressAutoBlink = true;
    yaw += agRes.deltas.headYaw;
    pitch += agRes.deltas.headPitch;
    headRoll += agRes.deltas.headRoll;
    headDy += agRes.deltas.headDy;
    bodyTurn += agRes.deltas.bodyTurn;
    bodyPitch += agRes.deltas.bodyPitch;
    bodyRoll += agRes.deltas.bodyRoll;
    bodyDy += agRes.deltas.bodyDy;
    gx += agRes.deltas.gx;
    gy += agRes.deltas.gy;
    browRy += agRes.deltas.browRy;
    browLy += agRes.deltas.browLy;
    browRr += agRes.deltas.browRr;
    browLr += agRes.deltas.browLr;
    headSquashX *= agRes.deltas.headSquashX;
    headSquashY *= agRes.deltas.headSquashY;
    bodySquashX *= agRes.deltas.bodySquashX;
    bodySquashY *= agRes.deltas.bodySquashY;
    if (agRes.deltas.impactInvert) impactInvert = true;
    if (agRes.deltas.camShake > 0) {
      camShakeX += Math.sin(tCam * 90) * agRes.deltas.camShake;
      camShakeY += Math.cos(tCam * 105) * agRes.deltas.camShake * 0.65;
    }
    if (agRes.deltas.hairImpulseYaw || agRes.deltas.hairImpulseDy) {
      if (isLimited) pushHairEvent(tHair - ac.timeSec, agRes.deltas.hairImpulseYaw, agRes.deltas.hairImpulseDy);
      else if (scene.enableHairLag) {
        hairX += agRes.deltas.hairImpulseYaw * 0.5;
        hairDy += agRes.deltas.hairImpulseDy * 0.5;
      }
    }
    if (agRes.exprPatch.eyeR) eyeR = agRes.exprPatch.eyeR;
    if (agRes.exprPatch.eyeL) eyeL = agRes.exprPatch.eyeL;
    if (agRes.exprPatch.pupR) pupR = agRes.exprPatch.pupR;
    if (agRes.exprPatch.pupL) pupL = agRes.exprPatch.pupL;
    if (agRes.exprPatch.tears) effectiveTears = agRes.exprPatch.tears;
    if (agRes.exprPatch.reactions) {
      effectiveReactions = { ...(effectiveReactions || {}), ...agRes.exprPatch.reactions };
    }
    if (agRes.exprPatch.browR) browR = agRes.exprPatch.browR;
    if (agRes.exprPatch.browL) browL = agRes.exprPatch.browL;
    if (agRes.claimedMouth) {
      if (agRes.exprPatch.mouthMode) effectiveMouthMode = agRes.exprPatch.mouthMode;
      if (agRes.exprPatch.rest) effectiveRestName = agRes.exprPatch.rest;
    }
    if (agRes.exprPatch.armR) animArmR = agRes.exprPatch.armR;
    if (agRes.exprPatch.armL) animArmL = agRes.exprPatch.armL;
    if (agRes.armOverrideR) animArmOverrideR = agRes.armOverrideR;
    if (agRes.armOverrideL) animArmOverrideL = agRes.armOverrideL;
    transitionNote = transitionNote || agRes.phaseNote;
  }

  // Pass 5b: classic accent markers (blinks skipped if an animated gesture owns eyes)
  const inferPeakBlinkEye = (explicitBlinkState?: EyeState): EyeState => {
    if (explicitBlinkState) return explicitBlinkState;
    const closedList = capabilities?.closedEyeStates || [];
    if (closedList.length === 0) return 'Closed';
    const cue = `${activeGesture.id} ${curPatch.mouthChart} ${activeGestureBeat?.note || ''}`.toLowerCase();
    let ctx: DramaticContext = 'calm';
    if (/(grito|enojo|rabia|reclamo|fury|angry|teeth|clench|wide|cringe|tension|asust|shock)/.test(cue)) {
      ctx = 'tense';
    } else if (curPatch.tears !== 'none' || /(trist|llor|decep|sad|suave|alivio|pensar|downward)/.test(cue)) {
      ctx = 'sad';
    }
    return pickContextualClosedEyeForBlink(closedList, ctx) || 'Closed';
  };

  for (const ac of scene.accents) {
    if (ac.kind === 'animated_gesture') continue;
    if (ac.kind === 'blink' && scene.enableAutoBlink) {
      if (suppressAutoBlink) continue;
      const peakBlinkState = inferPeakBlinkEye(ac.blinkEyeState);
      if (isLimited) {
        const blinkState = evaluateDiscreteBlinkState(
          channels.frameOjos,
          ac.timeSec,
          ac.durationSec,
          peakBlinkState
        );
        if (blinkState) {
          const st: EyeState = resolveEyeForBundle(capabilities, blinkState);
          eyeR = st;
          eyeL = st;
        }
      } else {
        const dt = tEyes - ac.timeSec;
        if (dt >= 0 && dt <= ac.durationSec) {
          const u = dt / Math.max(0.02, ac.durationSec);
          const st: EyeState = resolveEyeForBundle(
            capabilities,
            u < 0.3 || u > 0.7 ? 'Upper-Closed' : peakBlinkState
          );
          eyeR = st;
          eyeL = st;
        }
      }
      continue;
    }

    const dt =
      ac.kind === 'cam_zoom_pop' ||
      ac.kind === 'cam_shake' ||
      ac.kind === 'cam_shake_heavy' ||
      ac.kind === 'impact_bw'
        ? tOptic - ac.timeSec
        : t - ac.timeSec;
    if (dt < 0 || dt > ac.durationSec) continue;
    const u = dt / Math.max(0.02, ac.durationSec);
    if (ac.kind === 'head_bob' && scene.enableHeadBob) {
      const k = Math.sin(u * Math.PI);
      headDy += -5 * k;
      bodyDy += -2.5 * k;
      if (isLimited) pushHairEvent(tHair - ac.timeSec, 0, -5.5);
      else if (scene.enableHairLag) hairDy += -5.5 * k;
    } else if (ac.kind === 'squash_pop' && scene.enableSquashStretch) {
      const k = Math.sin(u * Math.PI);
      headSquashX = 1 + 0.06 * k;
      headSquashY = 1 - 0.05 * k;
    } else if (ac.kind === 'impact_bw') {
      if (u < 0.25) impactInvert = true;
    } else if (ac.kind === 'cam_shake') {
      const env = Math.pow(Math.max(0, 1 - u), 1.35);
      camShakeX += (Math.cos(dt * 56) * 24 + Math.sin(dt * 34) * 8) * env;
      camShakeY += (Math.sin(dt * 47 + 0.7) * 16 + Math.cos(dt * 29) * 5) * env;
      camRollDeg += Math.cos(dt * 43 + 0.4) * 1.6 * env;
    } else if (ac.kind === 'cam_shake_heavy') {
      const env = Math.pow(Math.max(0, 1 - u), 1.25);
      camShakeX += (Math.cos(dt * 60) * 44 + Math.sin(dt * 35) * 14) * env;
      camShakeY += (Math.sin(dt * 51 + 0.6) * 30 + Math.cos(dt * 31) * 10) * env;
      camRollDeg += Math.cos(dt * 46 + 0.3) * 3.0 * env;
      if (u < 0.2) impactFlash = Math.max(impactFlash, (1 - u / 0.2) * 0.42);
    } else if (ac.kind === 'jump_pop') {
      if (u < 0.16) {
        const k = Math.sin((u / 0.16) * Math.PI);
        bodySquashX *= 1 + 0.08 * k;
        bodySquashY *= 1 - 0.07 * k;
        stageOffsetY += 0.025 * k;
      } else if (u < 0.84) {
        const airU = (u - 0.16) / 0.68;
        const arc = Math.sin(airU * Math.PI);
        stageOffsetY -= arc * 0.24;
        bodySquashX *= 1 - 0.03 * arc;
        bodySquashY *= 1 + 0.045 * arc;
      } else {
        const landK = Math.sin(((u - 0.84) / 0.16) * Math.PI);
        bodySquashX *= 1 + 0.09 * landK;
        bodySquashY *= 1 - 0.08 * landK;
        stageOffsetY += 0.02 * landK;
      }
    } else if (ac.kind === 'cam_zoom_pop') {
      const punch = u < 0.22 ? easeOutCubic(u / 0.22) : 1 - easeOutCubic((u - 0.22) / 0.78);
      camZoom *= 1 + 0.18 * punch;
      camRollDeg += Math.sin(u * Math.PI) * 0.6;
    }
  }

  // Pass 5c: Idle posture fidgets in sustained vocal silences + automatic ocular micro-saccades
  const idleFidget = evaluateIdlePostureFidget({
    style: animStyle,
    rawTimeSec: clampedRaw,
    frameCuerpo: channels.frameCuerpo,
    frameCabeza: channels.frameCabeza,
    beatElapsedSec: gElapsedHead,
    inActiveViewTurn,
    isWalking: stageWalkActive,
    hasActiveAnimatedGesture,
    silenceInfo,
  });
  if (idleFidget.active) {
    headRoll += idleFidget.headRollDelta;
    yaw += idleFidget.yawDelta;
    bodyTurn += idleFidget.bodyTurnDelta;
    bodyPitch += idleFidget.bodyPitchDelta;
    bodyDy += idleFidget.bodyDyDelta;
  }

  if (leanEyeCenterPull > 0) {
    gx *= 1 - leanEyeCenterPull;
    gy *= 1 - leanEyeCenterPull;
  }

  const resolvedEyeRNow = resolveEyeForBundle(capabilities, eyeR);
  const resolvedEyeLNow = resolveEyeForBundle(capabilities, eyeL);
  const eyesClosedNow = /closed/i.test(String(resolvedEyeRNow)) && /closed/i.test(String(resolvedEyeLNow));
  if (!eyesClosedNow && !hasActiveAnimatedGaze && leanEyeCenterPull < 0.25) {
    const gBeatDur = activeGestureBeat
      ? Math.max(0, activeGestureBeat.endSec - activeGestureBeat.startSec)
      : Math.max(0, scene.durationSec);
    const saccade = evaluateAutomaticEyeSaccade({
      style: animStyle,
      timeSec: clampedRaw,
      eyeClockSec: tEyes,
      beatStartSec: activeGestureBeat?.startSec ?? 0,
      beatDurationSec: gBeatDur,
      hasExplicitGazeOverride:
        activeGestureBeat?.overrides?.gx !== undefined ||
        activeGestureBeat?.overrides?.gy !== undefined,
      pipMode: activeViewBeat?.pipMode,
      inSilentPause: silenceInfo.inSilentPause && silenceInfo.gapDurationSec >= 0.45,
      ang,
    });
    if (saccade.active) {
      gx += saccade.dx;
      gy += saccade.dy;
    }
  }

  // Evaluate 360° scenario trajectory & auto-view / walk cycle when background.mode === 'bg360'
  const resolvedBg = resolveSceneBackground(scene);
  const resolvedOut = resolveSceneOutput(scene);
  const is360Scene = resolvedBg.mode === 'bg360';
  let bg360Eval: ExpressionState['bg360'];

  if (is360Scene && resolvedBg.bg360) {
    const traj = evaluate360TrajectoryAtTime({
      beats: scene.viewBeats,
      tSec: clampedRaw,
      cfg: resolvedBg.bg360,
      charScale: resolvedOut.charScale,
      camZoom,
      camRollDeg,
      outWidth: resolvedOut.width,
      outHeight: resolvedOut.height,
    });

    if (traj.isWalking && !stageWalkActive) {
      stageWalkActive = true;
      stageWalkElapsed = activeViewBeat ? Math.max(0, tOptic - activeViewBeat.startSec) : clampedRaw;
    }

    const shouldAutoResolveView =
      traj.isWalking || activeViewBeat?.bg360?.facingMode === 'custom';
    if (shouldAutoResolveView) {
      const autoView = resolveAutoCharacterView360({
        charX: traj.charX,
        charZ: traj.charZ,
        charFacingDeg: traj.charFacingDeg,
        availableViews: getAvailableAnglesFromCapabilities(capabilities),
      });
      ang = autoView.ang;
      flipX = autoView.flipX;
    }

    // Keep 2D stage offsets neutral in 360° mode so character stays anchored to floor Y = 0
    const jumpLiftM = Math.max(0, -stageOffsetY * 1.35);
    stageOffsetX = 0;
    stageOffsetY = 0;
    stageScale = 1;

    const fovShakeRatio = Math.max(0.22, Math.min(1.4, traj.fovDeg / 62));
    bg360Eval = {
      active: true,
      floorHeightM: traj.floorHeightM,
      charX: traj.charX,
      charZ: traj.charZ,
      charFacingDeg: traj.charFacingDeg,
      isWalking: traj.isWalking,
      camYawDeg: traj.camYawDeg + camShakeX * 0.08 * fovShakeRatio,
      camPitchDeg: traj.camPitchDeg - camShakeY * 0.08 * fovShakeRatio,
      camRollDeg,
      fovDeg: traj.fovDeg,
      ...(jumpLiftM > 0.005 ? { jumpOffsetM: jumpLiftM } : {}),
    };
  }

  // Layer automatic upper-body walk cycle while ViewBeat stageMoveStyle === 'walk' (or 360° walk)
  if (stageWalkActive) {
    const walkPreset = effectiveAnimatedGestures.find((p) => p.id === 'caminar_ciclo');
    if (walkPreset) {
      const walkEval = evaluateAnimatedGestureFrame({
        preset: walkPreset,
        elapsedSec: stageWalkElapsed,
        baseExpr: {
          ...DEFAULT_EXPRESSION,
          ang,
          flipX,
          yaw,
          pitch,
          headRoll,
          bodyTurn,
          bodyPitch,
          bodyRoll,
        },
        capabilities,
        animationStyle: animStyle,
        isSpeaking: isSpeakingNow,
      });
      yaw += walkEval.deltas.headYaw;
      pitch += walkEval.deltas.headPitch;
      headRoll += walkEval.deltas.headRoll;
      headDy += walkEval.deltas.headDy;
      bodyTurn += walkEval.deltas.bodyTurn;
      bodyPitch += walkEval.deltas.bodyPitch;
      bodyRoll += walkEval.deltas.bodyRoll;
      bodyDy += walkEval.deltas.bodyDy;
      bodySquashX *= walkEval.deltas.bodySquashX;
      bodySquashY *= walkEval.deltas.bodySquashY;
    }
  }

  const allowedFrameViews = getAvailableAnglesFromCapabilities(capabilities);
  const safeAng: HeadAngle = allowedFrameViews.includes(ang) ? ang : allowedFrameViews[0];

  // Organic animation overlap in 'fluida': head/eyes/brows lead a beat transition and arms land ~2.5 frames later.
  const ARM_OVERLAP_SEC = 2.5 / BASE_SCENE_FPS;
  const holdPrevArmsForOverlap =
    !isLimited &&
    !animArmR &&
    !animArmL &&
    Boolean(prevGestureBeat && activeGestureBeat && prevGestureBeat.id !== activeGestureBeat.id) &&
    activeGestureBeat!.startSec > 0 &&
    gElapsedBody < ARM_OVERLAP_SEC;

  let resolvedArmR =
    animArmR ??
    resolveAvailableArm(
      holdPrevArmsForOverlap ? oldPatch.armR : curPatch.armR,
      capabilities,
      'Right',
      safeAng
    );
  let resolvedArmL =
    animArmL ??
    resolveAvailableArm(
      holdPrevArmsForOverlap ? oldPatch.armL : curPatch.armL,
      capabilities,
      'Left',
      safeAng
    );
  let armOverrideR: ArmMotionOverride | undefined = animArmOverrideR;
  let armOverrideL: ArmMotionOverride | undefined = animArmOverrideL;

  // Shared Arm Smear Ladder (0° -> 45° -> 75°) in limitada/personalizada:
  // Clean stretched intermediate pose (no ghost trail), ONLY if 45° exists with matching forearm & Over/Under pass.
  if (isLimited && prevGestureBeat && activeGestureBeat && prevGestureBeat.id !== activeGestureBeat.id) {
    const bodyRelF = Math.floor(Math.max(0, tBody - activeGestureBeat.startSec) * BASE_SCENE_FPS + 1e-6);
    if (bodyRelF >= 0 && bodyRelF < 2) {
      const prevArmR = resolveAvailableArm(oldPatch.armR, capabilities, 'Right', safeAng);
      const prevArmL = resolveAvailableArm(oldPatch.armL, capabilities, 'Left', safeAng);
      const midR = findIntermediateArmPose(capabilities, 'Right', prevArmR, resolvedArmR);
      if (midR) {
        resolvedArmR = midR.id;
        armOverrideR = computeArmSmearOverride({
          dir: 1,
          progress: (bodyRelF + 0.5) / 2,
          isSplit: midR.id.startsWith('split:') || Boolean(midR.forearmPath),
          enableSmear: true,
          enableGhostTrail: false,
          isDrawnIntermediate: true,
        });
        transitionNote = transitionNote || 'Smear brazo 45°';
      }
      const midL = findIntermediateArmPose(capabilities, 'Left', prevArmL, resolvedArmL);
      if (midL) {
        resolvedArmL = midL.id;
        armOverrideL = computeArmSmearOverride({
          dir: -1,
          progress: (bodyRelF + 0.5) / 2,
          isSplit: midL.id.startsWith('split:') || Boolean(midL.forearmPath),
          enableSmear: true,
          enableGhostTrail: false,
          isDrawnIntermediate: true,
        });
        transitionNote = transitionNote || 'Smear brazo 45°';
      }
    }
  }

  const armInfoR = capabilities?.armPosesRight.find((a) => a.id === resolvedArmR);
  const armInfoL = capabilities?.armPosesLeft.find((a) => a.id === resolvedArmL);
  const safeRuleR = resolveArmEffectiveRule(
    rigDefinition,
    safeAng,
    resolvedArmR,
    armInfoR?.forearmPath,
    inferArmBasePass(resolvedArmR, armInfoR?.pass),
    safeAng === 'back34' || safeAng === 'back0',
    false,
    armInfoR?.upperArmPath,
    'Right',
    armInfoR?.label
  );
  const safeRuleL = resolveArmEffectiveRule(
    rigDefinition,
    safeAng,
    resolvedArmL,
    armInfoL?.forearmPath,
    inferArmBasePass(resolvedArmL, armInfoL?.pass),
    safeAng === 'back34' || safeAng === 'back0',
    false,
    armInfoL?.upperArmPath,
    'Left',
    armInfoL?.label
  );

  const expr: ExpressionState = {
    ...DEFAULT_EXPRESSION,
    ang: safeAng,
    view: framing,
    flipX,
    preserveMoleSide: true,
    yaw: Math.max(-1, Math.min(1, yaw)),
    pitch: Math.max(-1, Math.min(1, pitch)),
    headRoll: Math.max(-1, Math.min(1, headRoll)),
    bodyTurn: Math.max(-1, Math.min(1, bodyTurn)),
    bodyPitch: Math.max(-1, Math.min(1, bodyPitch)),
    bodyRoll: Math.max(-1, Math.min(1, bodyRoll)),
    hairX: scene.enableHairLag ? Math.max(-1, Math.min(1, hairX)) : 0,
    hairY: scene.enableHairLag ? Math.max(-1, Math.min(1, hairY)) : 0,
    hairDy: scene.enableHairLag ? hairDy : 0,
    headDx,
    headDy,
    bodyDy,
    eyeR: resolveEyeForBundle(capabilities, eyeR),
    eyeL: resolveEyeForBundle(capabilities, eyeL),
    pupR,
    pupL,
    gx: Number(Math.max(-14, Math.min(14, gx)).toFixed(2)),
    gy: Number(Math.max(-10, Math.min(10, gy)).toFixed(2)),
    browR: resolveBrowForBundle(capabilities, browR),
    browL: resolveBrowForBundle(capabilities, browL),
    browRy,
    browLy,
    browRr,
    browLr,
    mouthMode: effectiveMouthMode,
    rest: resolveRestMouthForBundle(capabilities, effectiveRestName),
    letter: chosenLetter === 'X' ? 'A' : chosenLetter,
    ...(effectiveMouthMode !== 'rest' && Math.abs(effectiveMouthScale - 1) > 1e-4
      ? { mouthScale: effectiveMouthScale }
      : {}),
    tears: effectiveTears,
    armR: resolvedArmR,
    armL: resolvedArmL,
    armOverrideR,
    armOverrideL,
    handR: curPatch.handR,
    handL: curPatch.handL,
    forearmRotR:
      curPatch.forearmRotR !== undefined
        ? clampForearmRotation(curPatch.forearmRotR, safeRuleR)
        : undefined,
    forearmRotL:
      curPatch.forearmRotL !== undefined
        ? clampForearmRotation(curPatch.forearmRotL, safeRuleL)
        : undefined,
    reactions: effectiveReactions,
    headSquashX,
    headSquashY,
    bodySquashX,
    bodySquashY,
    impactInvert,
    impactFlash,
    camShakeX,
    camShakeY,
    camZoom,
    camRollDeg,
    stageOffsetX,
    stageOffsetY,
    stageScale,
    bgParallax:
      typeof activeViewBeat?.bgParallax === 'number' && Number.isFinite(activeViewBeat.bgParallax)
        ? Math.max(0, Math.min(1, activeViewBeat.bgParallax))
        : Math.max(0, Math.min(1, scene.background?.parallaxStrength ?? 0)),
    pipMode: activeViewBeat?.pipMode && activeViewBeat.pipMode !== 'none' ? activeViewBeat.pipMode : 'none',
    pipShape: activeViewBeat?.pipShape === 'circle' ? 'circle' : 'rounded',
    ...(bg360Eval ? { bg360: bg360Eval } : {}),
  };

  return {
    expr,
    activeViewBeat,
    activeGestureBeat,
    activeGesture,
    activeWord,
    activePhoneme,
    transitionNote,
    missingAnimatedGestureIds,
    unsupportedAnimatedGestureIds,
  };
}
