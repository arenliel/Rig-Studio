import {
  auditStandardArmIntents,
  describeArmRuleShort,
  detectArmPoseIntent,
  detectArmPoseSemanticTags,
  getAvailableAnglesFromCapabilities,
  getArmPoseIntentLabel,
  isTwinnedArmPose,
  resolveArmEffectiveRule,
  resolveBodyPosesForRig,
} from './armResolver';
import type { AudioDynamicsForAi } from './audioLipSyncProbe';
import { HEAD_ANGLE_LABELS } from './defaultProfiles';
import {
  buildMorphologyGuidanceForAi,
  findMatchingEyeVariant,
  findMatchingVariantToken,
} from './morphologySemantics';
import {
  getRigReferenceProportions,
  summarizeTurnCoefficientsForAi,
  type RigReferenceProportions,
} from './rigSuggestions';
import {
  resolveAvailableMouthChart,
  resolveEffectiveAnimatedGestures,
  resolveMatchingRestMouthForChart,
  resolveSceneBackground,
  type CameraMotionMode,
  type CameraZoomMode,
  type GestureAction,
  type GestureBeat,
  type GestureEntryDynamic,
  type SceneAccentMarker,
  type SceneProject,
  type ViewBeat,
  type ViewTransitionDynamic,
} from './sceneDirector';
import type { Scene360Config } from './scene360';
import {
  ACTION_TIMING_TABLES,
  buildArmAngleLadderSummary,
  buildBridgePosesSummaryForAi,
  resolveChannelCadenceTable,
  resolveSceneAnimationStyle,
  validateChannelCadenceTable,
  VALID_ANIMATION_STYLES,
} from './limitedAnimation';
import {
  DEFAULT_ANIMATED_GESTURES,
  filterSupportedAnimatedGestures,
  getAnimatedGestureDurationSec,
  isAnimatedGestureSupportedByRig,
} from './animatedGestures';
import type {
  AnimatedGesturePreset,
  AnimationCadenceTable,
  AnimationStyle,
  BrowState,
  CameraViewId,
  EyeState,
  HeadAngle,
  MouthChartId,
  PupilChoice,
  ReactionFlag,
  RigAssetBundle,
  RigCapabilities,
  RigDefinition,
  TearLevel,
} from '../types/rig';

export const SCENE_SCHEMA_VERSION = '2.0.0';

export const VALID_VIEW_TRANSITIONS: ViewTransitionDynamic[] = [
  'cut',
  'anticipate_squash',
  'smear_turn',
  'soft_ease',
];

export const VALID_GESTURE_DYNAMICS: GestureEntryDynamic[] = [
  'smooth',
  'snap_squash',
  'nod_accent',
  'tilt_curious',
  'impact_shake',
  'lean_in',
];

export const VALID_CAM_FRAMINGS: CameraViewId[] = ['full', 'bust', 'face', 'head'];
export const VALID_CAM_MOTIONS: CameraMotionMode[] = ['static', 'handheld', 'handheld_intense'];
export const VALID_CAM_ZOOMS: CameraZoomMode[] = ['none', 'slow_zoom_in', 'punch_in', 'slow_zoom_out'];

export const VALID_STAGE_POSITIONS = [
  'center',
  'left',
  'right',
  'corner_bl',
  'corner_br',
  'peek_left',
  'peek_right',
  'offscreen_l',
  'offscreen_r',
  'offscreen_t',
  'offscreen_b',
  'close_center',
] as const;
export const VALID_STAGE_MOVE_STYLES = ['static', 'slide', 'walk', 'hop', 'drop', 'pop'] as const;
export const VALID_PIP_MODES = ['none', 'corner_bl', 'corner_br', 'corner_tl', 'corner_tr'] as const;
export const VALID_PIP_SHAPES = ['rounded', 'circle'] as const;

export const VALID_ACCENT_KINDS: SceneAccentMarker['kind'][] = [
  'blink',
  'head_bob',
  'squash_pop',
  'impact_bw',
  'cam_shake',
  'cam_shake_heavy',
  'jump_pop',
  'cam_zoom_pop',
  'animated_gesture',
];

export interface AiRigSuggestion {
  kind: 'view' | 'gesture' | 'mouthChart' | 'arm' | 'hand' | 'reaction' | 'other';
  title: string;
  reason: string;
  timeSec?: number;
}

export interface AiSceneDirectionResult {
  schemaVersion: string;
  summary: string;
  viewBeats: ViewBeat[];
  gestureBeats: GestureBeat[];
  accents: SceneAccentMarker[];
  suggestions: AiRigSuggestion[];
}

export interface SceneValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  path: string;
  message: string;
  suggestion?: string;
}

export interface SceneValidationReport {
  valid: boolean;
  errors: SceneValidationIssue[];
  warnings: SceneValidationIssue[];
}

export function getAvailableViewsFromCapabilities(caps: RigCapabilities): HeadAngle[] {
  return getAvailableAnglesFromCapabilities(caps);
}

/**
 * Single source-of-truth JSON Schema used by:
 * 1. Gemini Structured Outputs (`response_format.schema`) on the server
 * 2. The unified AI Context Package exported/copied for external AIs
 */
export function buildAiDirectionJsonSchema(
  caps: RigCapabilities,
  gestureIds: string[],
  rigDefinition?: RigDefinition,
  animatedGestureIds: string[] = [],
  scene360?: Scene360Config
): Record<string, unknown> {
  const waypointIds = (scene360?.waypoints || []).map((w) => w.id);
  const availableViews = getAvailableViewsFromCapabilities(caps);
  const mouthCharts = caps.mouthCharts.length > 0 ? caps.mouthCharts : ['Neutral'];
  const restingMouths = caps.restingMouths;
  const armRIds = caps.armPosesRight.map((a) => a.id);
  const armLIds = caps.armPosesLeft.map((a) => a.id);
  const safeGestureIds = gestureIds.length > 0 ? gestureIds : ['escucha_neutro'];
  const bodyPoseIds = resolveBodyPosesForRig(rigDefinition, caps).map((p) => p.id);

  const overridesProps: Record<string, unknown> = {
    mouthChart: {
      type: 'string',
      enum: mouthCharts,
      description:
        'Single speaking mouth-chart for this entire beat (always keep ONE chart per beat and match restMouth to its mood).',
    },
  };
  if (restingMouths.length > 0) {
    overridesProps.restMouth = {
      type: 'string',
      enum: restingMouths,
      description:
        'Single resting mouth (mood) used in pauses during this beat; MUST stay emotionally coherent with mouthChart.',
    };
  }
  if (caps.eyeStates.length > 0) {
    overridesProps.eyeR = {
      type: 'string',
      enum: caps.eyeStates,
      description:
        'Optional right-eye shape override from rigCapabilities.eyeStates; interpret neutral eyelid/pupil geometry using morphologyGuidance.eyeStates and closedEyeBlinkNuances.',
    };
    overridesProps.eyeL = {
      type: 'string',
      enum: caps.eyeStates,
      description:
        'Optional left-eye shape override from rigCapabilities.eyeStates; interpret using morphologyGuidance.eyeStates.',
    };
  }
  if (caps.browStates.length > 0) {
    overridesProps.browR = {
      type: 'string',
      enum: caps.browStates,
      description: 'Optional right eyebrow shape override from rigCapabilities.browStates.',
    };
    overridesProps.browL = {
      type: 'string',
      enum: caps.browStates,
      description: 'Optional left eyebrow shape override from rigCapabilities.browStates (can differ from browR for skepticism or raised single brow).',
    };
  }
  overridesProps.browRy = {
    type: 'number',
    description: 'Optional right eyebrow vertical offset in px (-16 raise .. +16 lower).',
  };
  overridesProps.browLy = {
    type: 'number',
    description: 'Optional left eyebrow vertical offset in px (-16 raise .. +16 lower).',
  };
  overridesProps.browRr = {
    type: 'number',
    description: 'Optional right eyebrow tilt angle in degrees (-28 .. +28).',
  };
  overridesProps.browLr = {
    type: 'number',
    description: 'Optional left eyebrow tilt angle in degrees (-28 .. +28).',
  };
  if (armRIds.length > 0) {
    overridesProps.armR = {
      type: 'string',
      enum: armRIds,
      description:
        'Pre-resolved arm pose/combination ID from rigCapabilities.armPosesRight (respect view and armDepthRulesSummary). NEVER choose upper-arm angles independently, alter elbowOrder, swap Over/Under, or move forearms.',
    };
  }
  if (armLIds.length > 0) {
    overridesProps.armL = {
      type: 'string',
      enum: armLIds,
      description:
        'Pre-resolved arm pose/combination ID from rigCapabilities.armPosesLeft (respect view and armDepthRulesSummary). NEVER choose upper-arm angles independently, alter elbowOrder, swap Over/Under, or move forearms.',
    };
  }
  if (caps.handsRight.length > 0) overridesProps.handR = { type: 'string', enum: caps.handsRight };
  if (caps.handsLeft.length > 0) overridesProps.handL = { type: 'string', enum: caps.handsLeft };
  overridesProps.headYaw = {
    type: 'number',
    description: 'Optional head horizontal turn offset (-1..1).',
  };
  overridesProps.headPitch = {
    type: 'number',
    description: 'Optional head vertical tilt offset (-1 up .. +1 down).',
  };
  overridesProps.bodyTurn = {
    type: 'number',
    description: 'Optional torso horizontal turn offset (-1..1).',
  };
  overridesProps.bodyPitch = {
    type: 'number',
    description:
      'Optional torso vertical perspective lean (-1 lean back .. 0 neutral .. +1 lean forward/bow). Waist stays pinned to legs; arms and neck follow automatically.',
  };
  overridesProps.headRoll = {
    type: 'number',
    description:
      'Optional rigid lateral head tilt / Z-rotation (-1 character left .. 0 neutral .. +1 character right, mirrored with flipX). Ideal for curious tilts in Frontal and natural nods in 3/4. Zero conflict with yaw/pitch.',
  };
  overridesProps.bodyRoll = {
    type: 'number',
    description:
      'Optional rigid lateral torso tilt / Z-rotation around the waist (-1 character left .. 0 neutral .. +1 character right, mirrored with flipX). Legs stay strictly planted on the ground.',
  };
  overridesProps.gx = {
    type: 'number',
    description:
      'Optional horizontal pupil gaze offset in px (-14 look viewer-left/char-right .. 0 direct eye contact with camera .. +14 look viewer-right/char-left). Set 0 on punchlines or direct camera contact.',
  };
  overridesProps.gy = {
    type: 'number',
    description:
      'Optional vertical pupil gaze offset in px (-10 look up/thinking .. 0 straight ahead .. +10 look down).',
  };
  const pupilOptions = Array.from(
    new Set([
      'auto',
      ...(caps.pupilTypes && caps.pupilTypes.length > 0
        ? caps.pupilTypes
        : ['Pupils', 'Narrow-Pupils', 'Wide-Pupils']),
    ])
  );
  if (caps.hasSeparatePupils || (caps.pupilTypes && caps.pupilTypes.length > 0)) {
    overridesProps.pupR = {
      type: 'string',
      enum: pupilOptions,
      description: 'Optional right pupil shape override from rigCapabilities.pupilTypes (or auto).',
    };
    overridesProps.pupL = {
      type: 'string',
      enum: pupilOptions,
      description: 'Optional left pupil shape override from rigCapabilities.pupilTypes (or auto).',
    };
  }
  const tearOptions: TearLevel[] = [
    'none',
    ...(caps.hasSmallTears ? (['small'] as const) : []),
    ...(caps.hasBigTears ? (['big'] as const) : []),
  ];
  if (tearOptions.length > 1) {
    overridesProps.tears = {
      type: 'string',
      enum: tearOptions,
      description: 'Optional tear intensity ("none", "small" for restrained emotion, "big" for crying/drama).',
    };
  }
  if (caps.reactions.length > 0) {
    const reactionProps: Record<string, unknown> = {};
    for (const flag of caps.reactions) {
      reactionProps[flag] = { type: 'boolean' };
    }
    overridesProps.reactions = {
      type: 'object',
      properties: reactionProps,
      description: 'Optional anime/comic reaction layers available on this rig (blush, foreheadShadow, sweatDrop, angerVein).',
    };
  }

  return {
    type: 'object',
    properties: {
      schemaVersion: {
        type: 'string',
        description: `Always "${SCENE_SCHEMA_VERSION}".`,
      },
      summary: {
        type: 'string',
        description: 'Brief Spanish explanation of the acting and camera plan.',
      },
      viewBeats: {
        type: 'array',
        description: 'Contiguous non-overlapping view blocks covering 0..durationSec.',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            startSec: { type: 'number' },
            endSec: { type: 'number' },
            ang: { type: 'string', enum: availableViews },
            flipX: { type: 'boolean' },
            framing: { type: 'string', enum: VALID_CAM_FRAMINGS },
            transition: {
              type: 'string',
              enum: VALID_VIEW_TRANSITIONS,
              description:
                'Use "cut" ONLY for beat 0 or hard camera/framing jumps. Whenever changing ang or flipX in continuous acting, use "smear_turn", "anticipate_squash", or "soft_ease" so the rig builds automatic turn breakdown keys.',
            },
            transitionFrames: {
              type: 'integer',
              description:
                '24fps frames for the automatic turn breakdown (typically 5–7 frames, default 6; use 6–10 up to 12 for wide 90°/180° turns).',
            },
            cameraMotion: {
              type: 'string',
              enum: VALID_CAM_MOTIONS,
              description:
                'Documentary/reality-show handheld oscillation: static (calm), handheld (subtle shoulder-rig drift), handheld_intense (shouts/shock/chaos).',
            },
            zoomMode: {
              type: 'string',
              enum: VALID_CAM_ZOOMS,
              description:
                'Optional smooth camera zoom push/pull across the shot (use occasional zoom-ins for emphasis or comedic/dramatic beats).',
            },
            zoomAmount: {
              type: 'number',
              description: 'Peak zoom multiplier when zoomMode != none (1.04 to 1.35, default ~1.14).',
            },
            stageFrom: {
              type: 'string',
              enum: [...VALID_STAGE_POSITIONS],
              description:
                'Optional starting stage position for vlog/scene blocking (e.g. offscreen_t for sky drops, offscreen_l/r/b for entrances or staying hidden offscreen, peek_left/peek_right for edge peeks, corner_bl/br for corner framing).',
            },
            stageTo: {
              type: 'string',
              enum: [...VALID_STAGE_POSITIONS],
              description:
                'Optional destination stage position in the frame (center, left, right, corner_bl, corner_br, peek_left, peek_right, close_center, or offscreen_l/r/t/b to exit or stay hidden outside the frame).',
            },
            stageMoveStyle: {
              type: 'string',
              enum: [...VALID_STAGE_MOVE_STYLES],
              description:
                'How the character moves from stageFrom to stageTo: static (fixed), slide (smooth glide), walk (travels with automatic upper-body walk cycle), hop (parabolic jump with squash/stretch), drop (gravity-accelerated fall with landing squash/rebound, ideal for offscreen_t -> center or falling offscreen_b), or pop (sudden cartoon pop-in appearance or pop-out disappearance).',
            },
            stageMoveDurationSec: {
              type: 'number',
              description: 'Optional movement duration in seconds (0.18..6.0).',
            },
            bgParallax: {
              type: 'number',
              description:
                'Optional per-shot background counter-parallax strength (0..1, e.g. 0.35 for subtle depth during handheld/walk shots).',
            },
            pipMode: {
              type: 'string',
              enum: [...VALID_PIP_MODES],
              description:
                'Optional Picture-in-Picture corner reaction frame (none = full frame, or corner_bl / corner_br / corner_tl / corner_tr over the main background).',
            },
            pipShape: {
              type: 'string',
              enum: [...VALID_PIP_SHAPES],
              description: 'Optional PiP frame shape: rounded (card) or circle (webcam bubble).',
            },
            bg360: {
              type: 'object',
              description:
                'Used ONLY when scene360 is present: defines safe floor waypoint navigation and 360° camera framing.',
              properties: {
                waypointFromId: {
                  type: 'string',
                  ...(waypointIds.length > 0 ? { enum: waypointIds } : {}),
                  description: 'Starting floor waypoint ID from scene360.waypoints.',
                },
                waypointToId: {
                  type: 'string',
                  ...(waypointIds.length > 0 ? { enum: waypointIds } : {}),
                  description: 'Target floor waypoint ID from scene360.waypoints (character walks there automatically if different from waypointFromId).',
                },
                cameraMode: {
                  type: 'string',
                  enum: ['follow', 'manual'],
                  description: 'follow = smooth camera tracking onto character; manual = fixed camYawDeg/camPitchDeg angle.',
                },
                facingMode: {
                  type: 'string',
                  enum: ['camera', 'walk_dir', 'custom'],
                  description: 'Character orientation on floor: walk_dir while walking, camera when addressing viewer, or custom.',
                },
                camYawDeg: { type: 'number', description: 'Manual 360° horizontal yaw (-180..180).' },
                camPitchDeg: { type: 'number', description: 'Manual 360° vertical pitch (-65..65).' },
                fovDeg: { type: 'number', description: 'Vertical field of view (35..100).' },
                followYawOffsetDeg: { type: 'number', description: 'Framing offset in follow mode (-35..35).' },
              },
            },
          },
          required: [
            'id',
            'startSec',
            'endSec',
            'ang',
            'flipX',
            'framing',
            'transition',
            'transitionFrames',
          ],
        },
      },
      gestureBeats: {
        type: 'array',
        description:
          'Contiguous view-agnostic acting blocks covering 0..durationSec. Only use gestureId from catalog (and optional bodyPoseId from bodyPosesCatalog).',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            startSec: { type: 'number' },
            endSec: { type: 'number' },
            gestureId: { type: 'string', enum: safeGestureIds },
            ...(bodyPoseIds.length > 0
              ? {
                  bodyPoseId: {
                    type: 'string',
                    enum: bodyPoseIds,
                    description:
                      'Optional base body stance preset (arms + posture) decoupled from facial expression.',
                  },
                }
              : {}),
            entryDynamic: {
              type: 'string',
              enum: VALID_GESTURE_DYNAMICS,
              description:
                'Entry acting impulse: smooth, snap_squash, nod_accent, tilt_curious, impact_shake, or lean_in (leans torso/head toward camera with direct gaze for intimate punchlines or key explanations).',
            },
            note: { type: 'string' },
            overrides: {
              type: 'object',
              properties: overridesProps,
            },
          },
          required: ['id', 'startSec', 'endSec', 'gestureId'],
        },
      },
      accents: {
        type: 'array',
        description:
          'Optional timed accent markers (blinks, head bobs, squash pops, impact B/W, cam_shake, cam_shake_heavy, jump_pop, cam_zoom_pop, or animated_gesture cycles from animatedGesturesCatalog such as caminar_ciclo).',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            timeSec: { type: 'number' },
            kind: { type: 'string', enum: VALID_ACCENT_KINDS },
            durationSec: { type: 'number' },
            ...(caps.closedEyeStates.length > 0
              ? {
                  blinkEyeState: {
                    type: 'string',
                    enum: caps.closedEyeStates,
                    description:
                      'Optional expressive closed-eye variant from rigCapabilities.closedEyeStates when kind is "blink" (follow morphologyGuidance.closedEyeBlinkNuances).',
                  },
                }
              : {}),
            gesturePresetId: {
              type: 'string',
              ...(animatedGestureIds.length > 0 ? { enum: animatedGestureIds } : {}),
              description:
                'Required when kind is "animated_gesture". Must match an exact id from animatedGesturesCatalog (e.g. caminar_ciclo, risa, asentir).',
            },
            repeatCount: {
              type: 'integer',
              description:
                'Optional loop count (1..6) for "animated_gesture" presets such as caminar_ciclo or respiracion_viva.',
            },
          },
          required: ['id', 'timeSec', 'kind', 'durationSec'],
        },
      },
      suggestions: {
        type: 'array',
        description:
          'Capabilities or drawings missing from this rig that would elevate the scene (do NOT put unsupported IDs in viewBeats or gestureBeats).',
        items: {
          type: 'object',
          properties: {
            kind: {
              type: 'string',
              enum: ['view', 'gesture', 'mouthChart', 'arm', 'hand', 'reaction', 'other'],
            },
            title: { type: 'string' },
            reason: { type: 'string' },
            timeSec: { type: 'number' },
          },
          required: ['kind', 'title', 'reason'],
        },
      },
    },
    required: ['schemaVersion', 'summary', 'viewBeats', 'gestureBeats', 'accents', 'suggestions'],
  };
}

export interface AiSceneContextPackage {
  schemaVersion: string;
  rigSource: string;
  sceneName: string;
  durationSec: number;
  fps: 12 | 24 | 25 | 30;
  animationStyle: AnimationStyle;
  channelCadence: AnimationCadenceTable;
  bridgePoses: ReturnType<typeof buildBridgePosesSummaryForAi>;
  armAngleLadder: ReturnType<typeof buildArmAngleLadderSummary>;
  actionTimingTables: typeof ACTION_TIMING_TABLES;
  animatedGesturesCatalog: Array<{
    id: string;
    name: string;
    category: string;
    durationSec: number;
    channels: string[];
    mouthMode: string;
    loopable: boolean;
  }>;
  rules: string[];
  morphologyGuidance: ReturnType<typeof buildMorphologyGuidanceForAi>;
  rigDimensions: RigReferenceProportions;
  standardArmIntents: ReturnType<typeof auditStandardArmIntents>;
  turnCoefficientsSummary: ReturnType<typeof summarizeTurnCoefficientsForAi>;
  rigCapabilities: {
    rigMode: 'aren_legacy' | 'flexible_standard';
    availableViews: Array<{ id: HeadAngle; label: string }>;
    detectedViews: HeadAngle[];
    eyeStates: string[];
    closedEyeStates: string[];
    browStates: string[];
    restingMouths: string[];
    mouthCharts: MouthChartId[];
    mouthLetters: string[];
    pupilTypes: string[];
    hasSeparatePupils: boolean;
    hasSmallTears: boolean;
    hasBigTears: boolean;
    armPosesRight: Array<{
      id: string;
      label: string;
      pass: 'Behind' | 'Front';
      isSplit: boolean;
      isExtra: boolean;
      isCustomCombination?: boolean;
      matchAngle?: string;
      availableViews?: HeadAngle[];
      intent?: string;
      intentLabel?: string;
      semanticTags?: string[];
    }>;
    armPosesLeft: Array<{
      id: string;
      label: string;
      pass: 'Behind' | 'Front';
      isSplit: boolean;
      isExtra: boolean;
      isCustomCombination?: boolean;
      matchAngle?: string;
      availableViews?: HeadAngle[];
      intent?: string;
      intentLabel?: string;
      semanticTags?: string[];
    }>;
    hasSplitArmsRight: boolean;
    hasSplitArmsLeft: boolean;
    handsRight: string[];
    handsLeft: string[];
    reactions: ReactionFlag[];
    hasBrows: boolean;
    hasNose: boolean;
    hasEars: boolean;
    hasSideHair: boolean;
    hasCloak: boolean;
    hasLegsFront: boolean;
    hasLegsQ3: boolean;
    hasLegsSide: boolean;
    customSlots: Array<{ id: string; label: string; axisGroup: 'head' | 'body'; views: HeadAngle[] | 'all' }>;
  };
  gestureCatalog: Array<{
    id: string;
    name: string;
    category: string;
    defaultMouthChart: MouthChartId;
    defaultRestMouth: string;
    entryDynamic: GestureEntryDynamic;
    description: string;
  }>;
  bodyPosesCatalog: Array<{
    id: string;
    name: string;
    category: string;
    allowedViews: HeadAngle[];
    aiUsageHint: string;
  }>;
  armDepthRulesSummary: Array<{
    scope: string;
    target: string;
    rule: string;
  }>;
  transcript: Array<{
    text: string;
    startSec: number;
    endSec: number;
    isAmbientTag?: boolean;
    emphasis?: 'loud' | 'soft';
  }>;
  audioDynamics?: AudioDynamicsForAi;
  scene360?: {
    format: 'equirectangular' | 'cubemap';
    floorHeightM: number;
    waypoints: Array<{ id: string; label: string; x: number; z: number }>;
  };
  currentScene?: {
    viewBeats: ViewBeat[];
    gestureBeats: GestureBeat[];
    accents: SceneAccentMarker[];
  };
  outputJsonSchema: Record<string, unknown>;
}

export function buildAiContextPackage(
  scene: SceneProject,
  bundle: RigAssetBundle,
  gestures: GestureAction[],
  includeCurrentScene = true,
  animatedGestures: AnimatedGesturePreset[] = DEFAULT_ANIMATED_GESTURES,
  audioDynamics?: AudioDynamicsForAi | null
): AiSceneContextPackage {
  const caps = bundle.capabilities;
  const availableViews = getAvailableViewsFromCapabilities(caps).map((id) => ({
    id,
    label: HEAD_ANGLE_LABELS[id],
  }));
  const gestureIds = gestures.map((g) => g.id);
  const bodyPoses = resolveBodyPosesForRig(bundle.rigDefinition, caps);
  const armCfg = bundle.rigDefinition.armRigConfig;
  const armDepthRulesSummary: AiSceneContextPackage['armDepthRulesSummary'] = [];

  if (armCfg?.defaultByView) {
    for (const [v, r] of Object.entries(armCfg.defaultByView)) {
      if (!r) continue;
      armDepthRulesSummary.push({
        scope: `vista:${v}`,
        target: 'default',
        rule: describeArmRuleShort(
          resolveArmEffectiveRule(bundle.rigDefinition, v as HeadAngle, '', undefined, 'Front')
        ),
      });
    }
  }
  if (armCfg?.forearmLinksByView) {
    for (const [v, map] of Object.entries(armCfg.forearmLinksByView)) {
      if (!map) continue;
      for (const [key, link] of Object.entries(map)) {
        if (!link) continue;
        const upLabel =
          link.upperArmPath === 'none'
            ? 'sin upper-arm'
            : link.upperArmPath
              ? link.upperArmPath.split('/').pop() || link.upperArmPath
              : 'auto';
        const orderLabel =
          link.elbowOrder === 'upper_over_forearm'
            ? 'Upper > Forearm'
            : 'Forearm > Upper';
        const xform =
          (link.offsetX || link.offsetY || link.rotDeg || (link.scaleX && link.scaleX !== 1) || (link.scaleY && link.scaleY !== 1))
            ? ` · Δ(${link.offsetX ?? 0},${link.offsetY ?? 0}) ${link.rotDeg ?? 0}° esc(${Math.round((link.scaleX ?? 1) * 100)}%,${Math.round((link.scaleY ?? 1) * 100)}%)`
            : '';
        armDepthRulesSummary.push({
          scope: `vista:${v}:link`,
          target: key,
          rule: `Upper=${upLabel} · ${orderLabel}${xform}`,
        });
      }
    }
  }
  if (armCfg?.forearmLinks) {
    for (const [key, link] of Object.entries(armCfg.forearmLinks)) {
      if (!link) continue;
      const upLabel =
        link.upperArmPath === 'none'
          ? 'sin upper-arm'
          : link.upperArmPath
            ? link.upperArmPath.split('/').pop() || link.upperArmPath
            : 'auto';
      const orderLabel =
        link.elbowOrder === 'upper_over_forearm'
          ? 'Upper > Forearm'
          : 'Forearm > Upper';
      armDepthRulesSummary.push({
        scope: 'global:link',
        target: key,
        rule: `Upper=${upLabel} · ${orderLabel}`,
      });
    }
  }
  if (armCfg?.byPoseOrForearm) {
    for (const [key] of Object.entries(armCfg.byPoseOrForearm)) {
      armDepthRulesSummary.push({
        scope: 'pose/forearm',
        target: key,
        rule: describeArmRuleShort(
          resolveArmEffectiveRule(
            bundle.rigDefinition,
            availableViews[0]?.id || 'q3',
            key,
            key,
            'Front'
          )
        ),
      });
    }
  }

  if (armCfg?.forearmTransformsByView) {
    for (const [v, map] of Object.entries(armCfg.forearmTransformsByView)) {
      if (!map) continue;
      for (const [key, link] of Object.entries(map)) {
        if (!link) continue;
        const xform =
          link.offsetX || link.offsetY || link.rotDeg || (link.scaleX && link.scaleX !== 1) || (link.scaleY && link.scaleY !== 1)
            ? `Δ(${link.offsetX ?? 0},${link.offsetY ?? 0}) ${link.rotDeg ?? 0}° esc(${Math.round((link.scaleX ?? 1) * 100)}%,${Math.round((link.scaleY ?? 1) * 100)}%)`
            : 'neutro';
        armDepthRulesSummary.push({
          scope: `vista:${v}:transform`,
          target: key,
          rule: `Ajuste hijo Forearm (${xform})`,
        });
      }
    }
  }

  const refView = availableViews[0]?.id || 'q3';
  const rigDimensions = getRigReferenceProportions(bundle, refView);
  const standardArmIntents = auditStandardArmIntents(caps);
  const turnCoefficientsSummary = summarizeTurnCoefficientsForAi();

  const sanitizeArmPose = (a: RigCapabilities['armPosesRight'][number]) => {
    const intent = detectArmPoseIntent(a);
    const intentLabel = getArmPoseIntentLabel(a, bundle.rigDefinition);
    const semanticTags = detectArmPoseSemanticTags(a);
    return {
      id: a.id,
      label: a.label,
      pass: a.pass,
      isSplit: Boolean(a.isSplit),
      isExtra: Boolean(a.isExtra),
      ...(a.id.startsWith('custom_arm:') ? { isCustomCombination: true } : {}),
      ...(a.matchAngle ? { matchAngle: a.matchAngle } : {}),
      ...(a.availableViews ? { availableViews: a.availableViews } : {}),
      ...(intent ? { intent } : {}),
      ...(intentLabel ? { intentLabel } : {}),
      ...(semanticTags.length > 0 ? { semanticTags } : {}),
    };
  };

  const effectiveAnimated = resolveEffectiveAnimatedGestures(animatedGestures, scene);
  const supportedAnimated = filterSupportedAnimatedGestures(
    effectiveAnimated,
    caps,
    bundle.nodes
  );
  const supportedAnimatedIds = supportedAnimated.map((ag) => ag.id);
  const resolvedBg = resolveSceneBackground(scene);
  const active360 = resolvedBg.mode === 'bg360' && resolvedBg.bg360 ? resolvedBg.bg360 : undefined;
  return {
    schemaVersion: SCENE_SCHEMA_VERSION,
    rigSource: bundle.sourceName,
    sceneName: scene.name,
    durationSec: Number(scene.durationSec.toFixed(3)),
    fps: 24,
    animationStyle: resolveSceneAnimationStyle(scene),
    channelCadence: resolveChannelCadenceTable(scene),
    bridgePoses: buildBridgePosesSummaryForAi(bundle.rigDefinition, caps),
    armAngleLadder: buildArmAngleLadderSummary(caps),
    actionTimingTables: ACTION_TIMING_TABLES,
    animatedGesturesCatalog: supportedAnimated.map((ag) => ({
      id: ag.id,
      name: ag.name,
      category: ag.category,
      durationSec: Number(getAnimatedGestureDurationSec(ag).toFixed(2)),
      channels: ag.channels,
      mouthMode: ag.mouthMode,
      loopable: ag.loopable,
    })),
    rules: [
      'Responde ÚNICAMENTE con un objeto JSON válido que cumpla outputJsonSchema.',
      'Mantén separadas las pistas: viewBeats solo controla vista (ang), espejo (flipX), encuadre (framing) y transición; gestureBeats controla actuación reutilizable independiente de la vista.',
      'Giros orgánicos entre vistas (viewBeats): reserva transition: "cut" ÚNICAMENTE para el primer bloque (i=0) o cortes duros de cámara/encuadre. Siempre que cambies el ángulo (ang) o el espejo (flipX) en actuación continua, usa "smear_turn", "anticipate_squash" o "soft_ease" con transitionFrames entre 5 y 8 (por defecto 6; hasta 12 en giros amplios de 90°/180°) para que el motor genere automáticamente las poses clave intermedias y el arco anatómico de cabeza/torso.',
      'Usa ÚNICAMENTE los IDs exactos de rigCapabilities (availableViews, mouthCharts, restingMouths, armPosesRight, armPosesLeft, handsRight, handsLeft), gestureCatalog y opcionalmente bodyPoseId de bodyPosesCatalog.',
      'Animación limitada: elige presets y cadencias opcionales por beat (gestureBeats[].cadence: 1=golpe, 2=gesto, 3=reposo) sin inventar fórmulas matemáticas ni curvas. Respeta animationStyle, channelCadence, bridgePoses y armAngleLadder (solo 45° cuando hasMid45Smear=true).',
      'Coherencia y versatilidad morfológica de bocas, ojos y cejas: usa UN SOLO mouthChart y UN SOLO mood/restMouth coherente por cada gesto o beat. Interpreta cada variante (incluidas variantes nuevas o personalizadas) según morphologyGuidance y prioriza cualquier customNote del artista. Puedes usar overrides.{ eyeR, eyeL } con rigCapabilities.eyeStates y overrides.{ browR, browL, browRy, browLy, browRr, browLr } (-16..16 px altura, -28..28° inclinación, incluso asimétricas para duda o sarcasmo).',
      'Lenguaje de cámara cinematográfico: además de framing (bust, face, head, full), alterna ocasionalmente planos cerrados (face), zoom-ins sutiles o punch-ins (zoomMode: slow_zoom_in | punch_in | slow_zoom_out, zoomAmount: 1.04..1.35) y cámara inquieta estilo documental/reality show (cameraMotion: static | handheld | handheld_intense) según la energía del diálogo. No abuses: los planos cerrados y zooms destacan mejor cuando se dosifican.',
      'Límites estrictos sobre brazos (armRigConfig): recibes en rigCapabilities.armPosesRight y rigCapabilities.armPosesLeft todas las combinaciones ya resueltas por el usuario (incluidas combinaciones personalizadas custom_arm:*). Elige únicamente entre esas combinaciones pre-resueltas (o bodyPoseId) según la vista actual (availableViews) y armDepthRulesSummary. NUNCA elijas el ángulo del brazo superior (Upper-Arm) por tu cuenta, NUNCA cambies el orden del codo (elbowOrder), NUNCA intercambies Over/Under respecto al torso (pass Front vs Behind) ni muevas, rotes o escales el antebrazo (Forearm).',
      'Reglas deterministas de Estudio (solo lectura): (1) Over (Front) siempre dibuja delante del torso y Under (Behind) detrás; (2) cada Forearm hereda su vínculo 1:1 con Upper-Arm y orden de codo configurados en armRigConfig (armDepthRulesSummary); (3) en 3/4 (q3) el brazo cercano (Left) es Over y el lejano (Right) es estrictamente Under (JAMÁS uses poses Over/Front en el brazo Right/far en 3/4, aunque existan en Frontal); en back34 se invierte Near/Far; en Frontal 0 (fr) la postura neutra inicia con ambos brazos Under.',
      'Cuando combines expresión facial (gestureId) con una postura corporal base del personaje (bodyPoseId), respeta las allowedViews indicadas en bodyPosesCatalog. El motor aplica automáticamente las reglas de profundidad de brazos y ajustes hijos Forearm configurados en Estudio. Evita poses gemelas simétricas (twinning) en gestos expresivos: combina brazo expresivo + brazo en reposo salvo en posturas intencionalmente simétricas (reposo, cruzados, espalda, encoger hombros). Mantén continuidad corporal entre frases del mismo tono sin cambiar brazos en cada beat.',
      'Respeta la convención Over/Under (profundidad respecto al torso) frente a Near/Far (perspectiva respecto a cámara). Solo usa handR/handL como override cuando existan manos en handsRight/handsLeft (si están vacíos, asume manos pegadas al Forearm).',
      'El rig hereda capas desde Shared/ y soporta tripletes dinámicos [Color, Shadow, Line] (C/S/L) y overrides por vista (View-*). No pidas duplicar capas en otras vistas si ya están en Shared/.',
      'Nunca inventes IDs no soportados dentro de viewBeats o gestureBeats. Si una vista, gesto o recurso faltante mejoraría la escena, repórtalo dentro del array suggestions.',
      'Respeta las proporciones reales (rigDimensions), los límites relativos de giro (turnCoefficientsSummary) y las intenciones estándar de brazo (standardArmIntents). Si falta una intención estándar de brazo en algún lado, no inventes IDs: elige una pose existente o repórtalo en suggestions.',
      'En vistas traseras (back34, back0) evita emociones que dependan de ojos/cejas/boca visibles.',
      'Movimiento expresivo de torso y cabeza (overrides en gestureBeats y entryDynamic): aprovecha activamente entryDynamic ("lean_in" acerca torso y cabeza hacia cámara con contacto visual directo en remates o confidencias, además de smooth, snap_squash, nod_accent, tilt_curious, impact_shake) y overrides.{ headYaw (-1..1), headPitch (-1 arriba..+1 abajo), headRoll (-1..+1), bodyTurn (-1..1), bodyPitch (-1..+1), bodyRoll (-1..+1) }. Las piernas permanecen firmes y el motor aplica perspectiva, hombros, brazos, solapas de cuello y arco cervical.',
      'Gestos animados y ciclos del Taller: usa activamente accents con kind: "animated_gesture", gesturePresetId EXACTO de animatedGesturesCatalog, repeatCount (1..6) y durationSec acorde a durationSec * repeatCount cuando el contexto dramático o la instrucción lo pidan (asentir, negar, duda, suspiro, sobresalto, risa, caminar, etc.). Si el ciclo tiene mouthMode: "none", el lip-sync seguirá activo sin interrupciones.',
      'Puesta en escena y movimiento libre por el plano (sin deformar el rig): en viewBeats puedes posicionar, ocultar fuera de plano y desplazar al personaje con stageFrom, stageTo (center, left, right, corner_bl, corner_br, peek_left y peek_right para asomarse parcialmente desde los bordes laterales de pantalla, close_center, y offscreen_l/offscreen_r/offscreen_t/offscreen_b para salir o quedar oculto fuera del plano) y stageMoveStyle (static, slide, walk con ciclo de caminata automático, hop con salto parabólico, drop para caída con gravedad y rebote —ej. stageFrom: "offscreen_t", stageTo: "center", stageMoveStyle: "drop" para caer del cielo—, o pop para aparecer o desaparecer de repente). IMPORTANTE: cuando la escena requiera que el personaje desaparezca del plano, caiga desde arriba, se asome desde un borde o cruce libremente por la escena, mantén un solo encuadre estable (framing: "full" recomendado, o "bust") en esos viewBeats para que pueda desplazarse libremente sin cortes de encuadre. También puedes dar profundidad al fondo con bgParallax (0..1, ej. 0.35 durante cámara inquieta o caminata) y activar modo reacción Picture-in-Picture con pipMode (none, corner_bl, corner_br, corner_tl, corner_tr) y pipShape (rounded o circle) dejando la imagen de fondo completa al centro. Para remates e impactos (como aterrizar de una caída) usa accents: cam_shake (sacudida breve), cam_shake_heavy (sacudida fuerte con flash), jump_pop (salto en el sitio con squash/stretch) y cam_zoom_pop (golpe rápido de zoom).',
      'Entropía y variación equilibrada de variantes dibujadas: NUNCA repitas mecánicamente el mismo mouthChart en beats seguidos cuando cambia el subtexto. Declara explícitamente overrides.mouthChart y overrides.restMouth en cada beat usando TODAS las variantes reales en rigCapabilities.mouthCharts según morphologyGuidance. Si alguna variante incluye customNote en morphologyGuidance, prioriza esa indicación del artista.',
      'Mirada dinámica, pupilas, ojos cerrados expresivos y lágrimas: dirige la mirada con overrides.gx (-14..14 px) y overrides.gy (-10..10 px), alternando desvíos pensativos/laterales con contacto visual directo a cámara (gx: 0, gy: 0) en remates y líneas clave. Usa overrides.{ pupR, pupL } usando únicamente rigCapabilities.pupilTypes (o "auto"), aprovecha las distintas variantes de rigCapabilities.closedEyeStates según morphologyGuidance.closedEyeBlinkNuances tanto en overrides.{ eyeR, eyeL } como en accents[].blinkEyeState, y activa overrides.tears ("small" | "big" | "none") u overrides.reactions cuando existan en rigCapabilities.',
      'Sincronía acústica con picos de volumen (audioDynamics y transcript[].emphasis): cuando exista audioDynamics en el paquete, usa audioDynamics.peaks para colocar eventos exactamente sobre los picos reales del audio (incluso si ocurren sin palabras, como golpes, caídas o explosiones). En picos tipo "impact_spike" de intensidad "extreme" o "high", dispara accents en peakSec (cam_shake_heavy para golpes/explosiones fuertes con flash, cam_shake para sacudidas breves, impact_bw, cam_zoom_pop o jump_pop); en "loud_burst" o palabras con emphasis: "loud", acompaña con cadence: 1, gestos enfáticos o handheld_intense; en audioDynamics.quietSpans aprovecha silencios reales para pausas dramáticas, cadence: 3, parpadeos o salidas/entradas de plano.',
      ...(active360
        ? [
            'Escenario 360° activo (scene360): usa EXCLUSIVAMENTE los IDs reales de scene360.waypoints en viewBeats[].bg360.{ waypointFromId, waypointToId } para mover o situar al personaje sobre zonas despejadas del suelo (NUNCA inventes coordenadas fuera de esos puntos). Para acercarlo a cámara, camina desde un punto lejano (mayor distancia radial hypot(x,z)) a uno cercano (menor distancia); para alejarlo hacia el fondo, camina de cercano a lejano con facingMode: "walk_dir" (mostrará espalda back0/back34 y escalará en perspectiva). Elige cameraMode: "follow" para seguimiento suave o "manual" (camYawDeg, camPitchDeg, fovDeg) para encuadres fijos.',
          ]
        : []),
      'Cubre el rango temporal completo de 0 a durationSec sin huecos grandes ni solapamientos en viewBeats y gestureBeats.',
    ],
    morphologyGuidance: buildMorphologyGuidanceForAi(caps, bundle.rigDefinition),
    rigDimensions,
    standardArmIntents,
    turnCoefficientsSummary,
    rigCapabilities: {
      rigMode: bundle.rigDefinition.rigMode,
      availableViews,
      detectedViews: caps.detectedViews ?? availableViews.map((v) => v.id),
      eyeStates: caps.eyeStates,
      closedEyeStates: caps.closedEyeStates,
      browStates: caps.browStates,
      restingMouths: caps.restingMouths,
      mouthCharts: caps.mouthCharts,
      mouthLetters: caps.mouthLetters,
      pupilTypes: caps.pupilTypes || [],
      hasSeparatePupils: Boolean(caps.hasSeparatePupils),
      hasSmallTears: Boolean(caps.hasSmallTears),
      hasBigTears: Boolean(caps.hasBigTears),
      armPosesRight: caps.armPosesRight.map(sanitizeArmPose),
      armPosesLeft: caps.armPosesLeft.map(sanitizeArmPose),
      hasSplitArmsRight: caps.hasSplitArmsRight,
      hasSplitArmsLeft: caps.hasSplitArmsLeft,
      handsRight: caps.handsRight,
      handsLeft: caps.handsLeft,
      reactions: caps.reactions,
      hasBrows: caps.hasBrows,
      hasNose: caps.hasNose,
      hasEars: caps.hasEars,
      hasSideHair: caps.hasSideHair,
      hasCloak: caps.hasCloak,
      hasLegsFront: Boolean(caps.hasLegsFront),
      hasLegsQ3: Boolean(caps.hasLegsQ3),
      hasLegsSide: Boolean(caps.hasLegsSide),
      customSlots: caps.customSlots.map((cs) => ({
        id: cs.id,
        label: cs.label,
        axisGroup: cs.axisGroup,
        views: cs.views,
      })),
    },
    gestureCatalog: gestures.map((g) => {
      const resolvedChart = resolveAvailableMouthChart(g.patch.mouthChart, caps);
      const resolvedRest = resolveMatchingRestMouthForChart(
        resolvedChart,
        caps,
        g.patch.restMouth
      );
      return {
        id: g.id,
        name: g.name,
        category: g.category,
        defaultMouthChart: resolvedChart,
        defaultRestMouth: resolvedRest,
        entryDynamic: g.entryDynamic,
        description: g.description,
      };
    }),
    bodyPosesCatalog: bodyPoses.map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category,
      allowedViews: p.allowedViews,
      aiUsageHint: p.aiUsageHint,
    })),
    armDepthRulesSummary,
    transcript: (scene.transcript?.words || []).map((w) => ({
      text: w.text,
      startSec: Number(w.startSec.toFixed(3)),
      endSec: Number(w.endSec.toFixed(3)),
      ...(w.isAmbientTag ? { isAmbientTag: true } : {}),
      ...(w.emphasis === 1
        ? { emphasis: 'loud' as const }
        : w.emphasis === -1
          ? { emphasis: 'soft' as const }
          : {}),
    })),
    ...((scene.transcript?.segments?.length ?? 0) > 0
      ? {
          transcriptSegments: (scene.transcript?.segments || []).map((s) => ({
            id: s.id,
            text: s.text,
            startSec: Number(s.startSec.toFixed(3)),
            endSec: Number(s.endSec.toFixed(3)),
            ...(s.emotionHint ? { emotionHint: s.emotionHint } : {}),
            ...(s.paceHint ? { paceHint: s.paceHint } : {}),
          })),
        }
      : {}),
    ...(audioDynamics && (audioDynamics.peaks.length > 0 || audioDynamics.quietSpans.length > 0)
      ? { audioDynamics }
      : {}),
    ...(active360
      ? {
          scene360: {
            format: active360.format,
            floorHeightM: active360.floorHeightM,
            waypoints: active360.waypoints.map((w) => ({
              id: w.id,
              label: w.label,
              x: w.x,
              z: w.z,
            })),
          },
        }
      : {}),
    ...(includeCurrentScene
      ? {
          currentScene: {
            viewBeats: scene.viewBeats,
            gestureBeats: scene.gestureBeats,
            accents: scene.accents,
          },
        }
      : {}),
    outputJsonSchema: buildAiDirectionJsonSchema(
      caps,
      gestureIds,
      bundle.rigDefinition,
      supportedAnimatedIds,
      active360
    ),
  };
}

/**
 * Generated dynamically from the live AiSceneContextPackage so the prompt/recipe
 * can never drift out of sync with SceneProject or the active rig.
 */
export function buildDynamicAiPromptText(
  pkg: AiSceneContextPackage,
  userInstruction?: string
): string {
  const cleanInst = (userInstruction || '').trim();
  const instructionBlock = cleanInst
    ? `## Instrucción de dirección\n${cleanInst}\n\n`
    : `## Instrucción de dirección\n(Escribe aquí cómo quieres dirigir o mejorar la escena.)\n\n`;

  return `# Paquete de Dirección de Escena — Aren Rig Studio (schema v${pkg.schemaVersion})

${instructionBlock}## Reglas obligatorias
${pkg.rules.map((r) => `- ${r}`).join('\n')}

## Contexto y esquema real (JSON)
\`\`\`json
${JSON.stringify(pkg, null, 2)}
\`\`\`
`;
}

/**
 * Validates any scene or AI direction payload against the active rig's real capabilities.
 */
export function validateSceneAgainstRig(
  candidate: {
    durationSec?: number;
    animationStyle?: unknown;
    channelCadence?: unknown;
    viewBeats?: unknown;
    gestureBeats?: unknown;
    accents?: unknown;
    sceneAnimatedGestures?: unknown;
  },
  bundle: RigAssetBundle,
  gestures: GestureAction[],
  expectedDurationSec?: number,
  animatedGestures: AnimatedGesturePreset[] = DEFAULT_ANIMATED_GESTURES
): SceneValidationReport {
  const errors: SceneValidationIssue[] = [];
  const warnings: SceneValidationIssue[] = [];

  if (
    candidate.animationStyle !== undefined &&
    !VALID_ANIMATION_STYLES.includes(candidate.animationStyle as AnimationStyle)
  ) {
    errors.push({
      severity: 'error',
      code: 'invalid_animation_style',
      path: 'animationStyle',
      message: `Estilo de animación inválido ("${String(candidate.animationStyle)}"). Permitidos: ${VALID_ANIMATION_STYLES.join(', ')}.`,
    });
  }

  if (candidate.channelCadence !== undefined) {
    const check = validateChannelCadenceTable(candidate.channelCadence);
    if (!check.valid) {
      for (const msg of check.errors) {
        errors.push({
          severity: 'error',
          code: 'invalid_channel_cadence',
          path: 'channelCadence',
          message: msg,
        });
      }
    }
  }
  const caps = bundle.capabilities;
  const availableViews = new Set<string>(getAvailableViewsFromCapabilities(caps));
  const gestureSet = new Set(gestures.map((g) => g.id));
  const bodyPoseSet = new Set(
    resolveBodyPosesForRig(bundle.rigDefinition, caps).map((p) => p.id)
  );
  const armRSet = new Set(caps.armPosesRight.map((a) => a.id));
  const armLSet = new Set(caps.armPosesLeft.map((a) => a.id));
  const handRSet = new Set(caps.handsRight);
  const handLSet = new Set(caps.handsLeft);
  const reactionSet = new Set<string>(caps.reactions);
  const pupilOptions = ['auto', 'Pupils', 'Narrow-Pupils', 'Wide-Pupils', ...(caps.pupilTypes || [])];
  const dur =
    typeof expectedDurationSec === 'number' && expectedDurationSec > 0
      ? expectedDurationSec
      : typeof candidate.durationSec === 'number' && candidate.durationSec > 0
        ? candidate.durationSec
        : 0;

  if (!Array.isArray(candidate.viewBeats) || candidate.viewBeats.length === 0) {
    errors.push({
      severity: 'error',
      code: 'missing_view_beats',
      path: 'viewBeats',
      message: 'Falta el arreglo viewBeats o está vacío.',
    });
  } else {
    candidate.viewBeats.forEach((vbRaw, i) => {
      const vb = vbRaw as Partial<ViewBeat>;
      const path = `viewBeats[${i}]`;
      if (typeof vb.startSec !== 'number' || typeof vb.endSec !== 'number' || vb.endSec <= vb.startSec) {
        errors.push({
          severity: 'error',
          code: 'invalid_time_range',
          path,
          message: `Rango de tiempo inválido (${vb.startSec}–${vb.endSec}).`,
        });
      } else if (dur > 0 && vb.endSec > dur + 0.5) {
        warnings.push({
          severity: 'warning',
          code: 'exceeds_duration',
          path,
          message: `Termina en ${vb.endSec.toFixed(2)}s, más allá de la duración (${dur.toFixed(2)}s).`,
          suggestion: `Recortar a ${dur.toFixed(2)}s.`,
        });
      }

      if (!vb.ang || !availableViews.has(vb.ang)) {
        warnings.push({
          severity: 'warning',
          code: 'unsupported_view',
          path: `${path}.ang`,
          message: `La vista "${vb.ang ?? ''}" no existe en el rig activo (${Array.from(availableViews).join(', ')}).`,
          suggestion: 'Reemplazar por "q3" (3/4).',
        });
      }

      if (vb.framing && !VALID_CAM_FRAMINGS.includes(vb.framing)) {
        warnings.push({
          severity: 'warning',
          code: 'invalid_framing',
          path: `${path}.framing`,
          message: `Encuadre "${vb.framing}" desconocido.`,
          suggestion: 'Usar "bust".',
        });
      }

      if (vb.transition && !VALID_VIEW_TRANSITIONS.includes(vb.transition)) {
        warnings.push({
          severity: 'warning',
          code: 'invalid_transition',
          path: `${path}.transition`,
          message: `Transición "${vb.transition}" desconocida.`,
          suggestion: 'Usar "cut".',
        });
      }

      if (vb.cameraMotion && !VALID_CAM_MOTIONS.includes(vb.cameraMotion)) {
        warnings.push({
          severity: 'warning',
          code: 'invalid_camera_motion',
          path: `${path}.cameraMotion`,
          message: `Movimiento de cámara "${vb.cameraMotion}" desconocido.`,
          suggestion: 'Usar "static", "handheld" o "handheld_intense".',
        });
      }

      if (vb.zoomMode && !VALID_CAM_ZOOMS.includes(vb.zoomMode)) {
        warnings.push({
          severity: 'warning',
          code: 'invalid_zoom_mode',
          path: `${path}.zoomMode`,
          message: `Modo de zoom "${vb.zoomMode}" desconocido.`,
          suggestion: 'Usar "none", "slow_zoom_in", "punch_in" o "slow_zoom_out".',
        });
      }

      if (vb.bg360 && typeof vb.bg360 === 'object') {
        if (
          vb.bg360.cameraMode &&
          vb.bg360.cameraMode !== 'follow' &&
          vb.bg360.cameraMode !== 'manual'
        ) {
          warnings.push({
            severity: 'warning',
            code: 'invalid_bg360_camera_mode',
            path: `${path}.bg360.cameraMode`,
            message: `Modo de cámara 360° "${vb.bg360.cameraMode}" desconocido.`,
            suggestion: 'Usar "follow" o "manual".',
          });
        }
      }
    });
  }

  if (!Array.isArray(candidate.gestureBeats) || candidate.gestureBeats.length === 0) {
    errors.push({
      severity: 'error',
      code: 'missing_gesture_beats',
      path: 'gestureBeats',
      message: 'Falta el arreglo gestureBeats o está vacío.',
    });
  } else {
    candidate.gestureBeats.forEach((gbRaw, i) => {
      const gb = gbRaw as Partial<GestureBeat>;
      const path = `gestureBeats[${i}]`;
      if (typeof gb.startSec !== 'number' || typeof gb.endSec !== 'number' || gb.endSec <= gb.startSec) {
        errors.push({
          severity: 'error',
          code: 'invalid_time_range',
          path,
          message: `Rango de tiempo inválido (${gb.startSec}–${gb.endSec}).`,
        });
      } else if (dur > 0 && gb.endSec > dur + 0.5) {
        warnings.push({
          severity: 'warning',
          code: 'exceeds_duration',
          path,
          message: `Termina en ${gb.endSec.toFixed(2)}s, más allá de la duración (${dur.toFixed(2)}s).`,
          suggestion: `Recortar a ${dur.toFixed(2)}s.`,
        });
      }

      if (!gb.gestureId || !gestureSet.has(gb.gestureId)) {
        warnings.push({
          severity: 'warning',
          code: 'unknown_gesture',
          path: `${path}.gestureId`,
          message: `El gesto "${gb.gestureId ?? ''}" no existe en el catálogo actual.`,
          suggestion: `Usar "${gestures[0]?.id ?? 'escucha_neutro'}".`,
        });
      }

      if (gb.bodyPoseId && !bodyPoseSet.has(gb.bodyPoseId)) {
        warnings.push({
          severity: 'warning',
          code: 'unknown_body_pose',
          path: `${path}.bodyPoseId`,
          message: `La pose corporal "${gb.bodyPoseId}" no existe en Actuación y Ficha actual.`,
          suggestion: 'Omitir bodyPoseId o elegir una del catálogo.',
        });
      }

      if (gb.entryDynamic && !VALID_GESTURE_DYNAMICS.includes(gb.entryDynamic)) {
        warnings.push({
          severity: 'warning',
          code: 'invalid_dynamic',
          path: `${path}.entryDynamic`,
          message: `Dinámica "${gb.entryDynamic}" desconocida.`,
          suggestion: 'Usar "smooth".',
        });
      }

      if (
        gb.cadence !== undefined &&
        (typeof gb.cadence !== 'number' || !Number.isInteger(gb.cadence) || gb.cadence < 1 || gb.cadence > 3)
      ) {
        errors.push({
          severity: 'error',
          code: 'invalid_beat_cadence',
          path: `${path}.cadence`,
          message: `Cadencia de beat inválida ("${String(gb.cadence)}"). Permitidos: 1, 2 o 3.`,
        });
      }

      const ov = gb.overrides;
      if (ov) {
        if (ov.mouthChart && caps.mouthCharts.length > 0 && !findMatchingVariantToken(caps.mouthCharts, ov.mouthChart)) {
          warnings.push({
            severity: 'warning',
            code: 'unsupported_mouth_chart',
            path: `${path}.overrides.mouthChart`,
            message: `Mouth chart "${ov.mouthChart}" no existe en este rig.`,
            suggestion: `Usar "${caps.mouthCharts[0] ?? 'Neutral'}".`,
          });
        }
        if (ov.restMouth && caps.restingMouths.length > 0 && !findMatchingVariantToken(caps.restingMouths, ov.restMouth)) {
          warnings.push({
            severity: 'warning',
            code: 'unsupported_rest_mouth',
            path: `${path}.overrides.restMouth`,
            message: `Boca de reposo "${ov.restMouth}" no existe en este rig.`,
            suggestion: `Usar "${caps.restingMouths[0] ?? 'Neutral'}".`,
          });
        }
        if (ov.eyeR && caps.eyeStates.length > 0 && !findMatchingEyeVariant(caps.eyeStates, ov.eyeR)) {
          warnings.push({
            severity: 'warning',
            code: 'unsupported_eye_r',
            path: `${path}.overrides.eyeR`,
            message: `Ojo derecho "${ov.eyeR}" no existe en este rig.`,
            suggestion: `Usar "${caps.eyeStates[0] ?? 'Open'}".`,
          });
        }
        if (ov.eyeL && caps.eyeStates.length > 0 && !findMatchingEyeVariant(caps.eyeStates, ov.eyeL)) {
          warnings.push({
            severity: 'warning',
            code: 'unsupported_eye_l',
            path: `${path}.overrides.eyeL`,
            message: `Ojo izquierdo "${ov.eyeL}" no existe en este rig.`,
            suggestion: `Usar "${caps.eyeStates[0] ?? 'Open'}".`,
          });
        }
        if (ov.browR && caps.browStates.length > 0 && !findMatchingVariantToken(caps.browStates, ov.browR)) {
          warnings.push({
            severity: 'warning',
            code: 'unsupported_brow_r',
            path: `${path}.overrides.browR`,
            message: `Ceja derecha "${ov.browR}" no existe en este rig.`,
            suggestion: `Usar "${caps.browStates[0] ?? 'Neutral'}".`,
          });
        }
        if (ov.browL && caps.browStates.length > 0 && !findMatchingVariantToken(caps.browStates, ov.browL)) {
          warnings.push({
            severity: 'warning',
            code: 'unsupported_brow_l',
            path: `${path}.overrides.browL`,
            message: `Ceja izquierda "${ov.browL}" no existe en este rig.`,
            suggestion: `Usar "${caps.browStates[0] ?? 'Neutral'}".`,
          });
        }
        if (ov.pupR && !findMatchingVariantToken(pupilOptions, ov.pupR)) {
          warnings.push({
            severity: 'warning',
            code: 'unsupported_pupil_r',
            path: `${path}.overrides.pupR`,
            message: `Pupila derecha "${ov.pupR}" no existe en este rig.`,
            suggestion: 'Usar "auto" o "Pupils".',
          });
        }
        if (ov.pupL && !findMatchingVariantToken(pupilOptions, ov.pupL)) {
          warnings.push({
            severity: 'warning',
            code: 'unsupported_pupil_l',
            path: `${path}.overrides.pupL`,
            message: `Pupila izquierda "${ov.pupL}" no existe en este rig.`,
            suggestion: 'Usar "auto" o "Pupils".',
          });
        }
        if (ov.gx !== undefined && (typeof ov.gx !== 'number' || !Number.isFinite(ov.gx) || ov.gx < -14 || ov.gx > 14)) {
          warnings.push({
            severity: 'warning',
            code: 'gaze_override_out_of_range',
            path: `${path}.overrides.gx`,
            message: `El valor de mirada horizontal gx (${String(ov.gx)}) debe estar entre -14 y 14 px; se ajustará.`,
            suggestion: 'Usar un número entre -14 y 14.',
          });
        }
        if (ov.gy !== undefined && (typeof ov.gy !== 'number' || !Number.isFinite(ov.gy) || ov.gy < -10 || ov.gy > 10)) {
          warnings.push({
            severity: 'warning',
            code: 'gaze_override_out_of_range',
            path: `${path}.overrides.gy`,
            message: `El valor de mirada vertical gy (${String(ov.gy)}) debe estar entre -10 y 10 px; se ajustará.`,
            suggestion: 'Usar un número entre -10 y 10.',
          });
        }
        if (
          ov.tears &&
          ((ov.tears === 'small' && caps.hasSmallTears === false) ||
            (ov.tears === 'big' && caps.hasBigTears === false))
        ) {
          warnings.push({
            severity: 'warning',
            code: 'unsupported_tears',
            path: `${path}.overrides.tears`,
            message: `El nivel de lágrimas "${ov.tears}" no está disponible en este rig.`,
            suggestion: 'Usar "none" o el tamaño disponible.',
          });
        }
        if (ov.reactions && typeof ov.reactions === 'object') {
          for (const rk of Object.keys(ov.reactions)) {
            if (!reactionSet.has(rk)) {
              warnings.push({
                severity: 'warning',
                code: 'unsupported_reaction',
                path: `${path}.overrides.reactions.${rk}`,
                message: `La reacción "${rk}" no existe en este rig.`,
              });
            }
          }
        }
        for (const [k, min, max] of [
          ['browRy', -16, 16],
          ['browLy', -16, 16],
          ['browRr', -28, 28],
          ['browLr', -28, 28],
        ] as const) {
          const val = ov[k];
          if (val !== undefined && (typeof val !== 'number' || !Number.isFinite(val) || val < min || val > max)) {
            warnings.push({
              severity: 'warning',
              code: 'brow_override_out_of_range',
              path: `${path}.overrides.${k}`,
              message: `El valor de ${k} (${String(val)}) debe estar entre ${min} y ${max}; se ajustará automáticamente.`,
              suggestion: `Usar un número entre ${min} y ${max}.`,
            });
          }
        }
        if (ov.armR && armRSet.size > 0 && !armRSet.has(ov.armR)) {
          warnings.push({
            severity: 'warning',
            code: 'unsupported_arm_r',
            path: `${path}.overrides.armR`,
            message: `Brazo derecho "${ov.armR}" no existe en este rig.`,
            suggestion: 'Omitir override.',
          });
        }
        if (ov.armL && armLSet.size > 0 && !armLSet.has(ov.armL)) {
          warnings.push({
            severity: 'warning',
            code: 'unsupported_arm_l',
            path: `${path}.overrides.armL`,
            message: `Brazo izquierdo "${ov.armL}" no existe en este rig.`,
            suggestion: 'Omitir override.',
          });
        }
        if (ov.armR && ov.armL && isTwinnedArmPose(caps, ov.armR, ov.armL)) {
          warnings.push({
            severity: 'warning',
            code: 'twinned_arm_pose',
            path: `${path}.overrides`,
            message: `Poses simétricas idénticas (${ov.armR} / ${ov.armL}) pueden leerse rígidas ("twinning").`,
            suggestion: 'Mantener el brazo secundario en reposo o usar una postura asimétrica.',
          });
        }
        if (ov.handR && handRSet.size > 0 && !handRSet.has(ov.handR)) {
          warnings.push({
            severity: 'warning',
            code: 'unsupported_hand_r',
            path: `${path}.overrides.handR`,
            message: `Mano derecha "${ov.handR}" no existe en este rig.`,
            suggestion: 'Omitir override.',
          });
        }
        if (ov.handL && handLSet.size > 0 && !handLSet.has(ov.handL)) {
          warnings.push({
            severity: 'warning',
            code: 'unsupported_hand_l',
            path: `${path}.overrides.handL`,
            message: `Mano izquierda "${ov.handL}" no existe en este rig.`,
            suggestion: 'Omitir override.',
          });
        }
        if (ov.forearmRotR !== undefined || ov.forearmRotL !== undefined) {
          warnings.push({
            severity: 'warning',
            code: 'forbidden_forearm_transform',
            path: `${path}.overrides`,
            message:
              'La IA no debe mover ni rotar el antebrazo (forearmRotR/L); se ignorará para respetar las reglas de armRigConfig.',
            suggestion: 'Eliminar forearmRotR y forearmRotL de overrides.',
          });
        }
        for (const axisKey of ['headYaw', 'headPitch', 'headRoll', 'bodyTurn', 'bodyPitch', 'bodyRoll'] as const) {
          const v = ov[axisKey];
          if (v !== undefined && (typeof v !== 'number' || !Number.isFinite(v) || v < -1 || v > 1)) {
            warnings.push({
              severity: 'warning',
              code: 'axis_override_out_of_range',
              path: `${path}.overrides.${axisKey}`,
              message: `El valor de ${axisKey} (${String(v)}) debe estar entre -1 y 1; se ajustará automáticamente.`,
              suggestion: 'Usar un número entre -1 y 1.',
            });
          }
        }
      }
    });
  }

  const candidateSceneAnimated = Array.isArray(candidate.sceneAnimatedGestures)
    ? (candidate.sceneAnimatedGestures as AnimatedGesturePreset[])
    : [];
  const effectiveAnimatedMap = new Map(
    resolveEffectiveAnimatedGestures(animatedGestures, {
      sceneAnimatedGestures: candidateSceneAnimated,
    }).map((ag) => [ag.id, ag])
  );

  if (Array.isArray(candidate.accents)) {
    candidate.accents.forEach((acRaw, i) => {
      const ac = acRaw as Partial<SceneAccentMarker>;
      if (!ac.kind || !VALID_ACCENT_KINDS.includes(ac.kind)) {
        warnings.push({
          severity: 'warning',
          code: 'invalid_accent',
          path: `accents[${i}].kind`,
          message: `Acento "${ac.kind ?? ''}" desconocido.`,
        });
      }
      if (typeof ac.timeSec !== 'number' || ac.timeSec < 0 || (dur > 0 && ac.timeSec > dur + 0.2)) {
        warnings.push({
          severity: 'warning',
          code: 'accent_out_of_bounds',
          path: `accents[${i}].timeSec`,
          message: `Acento fuera de rango (${ac.timeSec}s).`,
        });
      }
      if (
        ac.kind === 'blink' &&
        ac.blinkEyeState &&
        caps.closedEyeStates.length > 0 &&
        !findMatchingEyeVariant(caps.closedEyeStates, ac.blinkEyeState)
      ) {
        warnings.push({
          severity: 'warning',
          code: 'unsupported_blink_eye_state',
          path: `accents[${i}].blinkEyeState`,
          message: `El tipo de parpadeo "${ac.blinkEyeState}" no está entre los ojos cerrados del rig (${caps.closedEyeStates.join(', ')}).`,
        });
      }
      if (ac.kind === 'animated_gesture') {
        if (!ac.gesturePresetId) {
          warnings.push({
            severity: 'warning',
            code: 'missing_animated_gesture',
            path: `accents[${i}].gesturePresetId`,
            message: 'Acento de acción animada sin gesturePresetId.',
          });
        } else {
          const preset = effectiveAnimatedMap.get(ac.gesturePresetId);
          if (!preset) {
            warnings.push({
              severity: 'warning',
              code: 'missing_animated_gesture',
              path: `accents[${i}].gesturePresetId`,
              message: `La acción animada "${ac.gesturePresetId}" no existe en el catálogo actual (puede faltar un gesto propio del proyecto).`,
              suggestion: 'Importar el gesto propio en el taller o quitar el acento.',
            });
          } else if (!isAnimatedGestureSupportedByRig(preset, caps, bundle.nodes)) {
            warnings.push({
              severity: 'warning',
              code: 'unsupported_animated_gesture',
              path: `accents[${i}].gesturePresetId`,
              message: `La acción animada "${preset.name}" requiere canales o piezas no disponibles en el rig activo.`,
              suggestion: 'Reemplazar por una acción compatible o adaptar el rig.',
            });
          }
        }
      }
    });
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Safely clamps/replaces unsupported fields with the active rig's valid fallbacks
 * while leaving valid tracks untouched.
 */
export function normalizeDirectionForRig(
  raw: Partial<AiSceneDirectionResult>,
  bundle: RigAssetBundle,
  gestures: GestureAction[],
  durationSec: number
): AiSceneDirectionResult {
  const caps = bundle.capabilities;
  const availableViewsList = getAvailableViewsFromCapabilities(caps);
  const availableViews = new Set<HeadAngle>(availableViewsList);
  const fallbackView: HeadAngle = availableViews.has('q3')
    ? 'q3'
    : (availableViewsList[0] ?? 'q3');
  const gestureSet = new Set(gestures.map((g) => g.id));
  const bodyPoseSet = new Set(
    resolveBodyPosesForRig(bundle.rigDefinition, caps).map((p) => p.id)
  );
  const fallbackGestureId = gestures[0]?.id ?? 'escucha_neutro';
  const armRSet = new Set(caps.armPosesRight.map((a) => a.id));
  const armLSet = new Set(caps.armPosesLeft.map((a) => a.id));
  const handRSet = new Set(caps.handsRight);
  const handLSet = new Set(caps.handsLeft);
  const reactionSet = new Set<string>(caps.reactions);
  const pupilOptions = ['auto', 'Pupils', 'Narrow-Pupils', 'Wide-Pupils', ...(caps.pupilTypes || [])];
  const maxDur = Math.max(0.5, durationSec);
  const safeViewBeats: ViewBeat[] = Array.isArray(raw.viewBeats)
    ? raw.viewBeats
        .filter((v) => v && typeof v.startSec === 'number' && typeof v.endSec === 'number')
        .map((v, i, arr) => {
          const start = Math.max(0, Math.min(maxDur - 0.05, Number(v.startSec.toFixed(3))));
          const end = Math.max(start + 0.05, Math.min(maxDur, Number(v.endSec.toFixed(3))));
          const cameraMotion =
            v.cameraMotion && VALID_CAM_MOTIONS.includes(v.cameraMotion)
              ? v.cameraMotion
              : undefined;
          const zoomMode =
            v.zoomMode && VALID_CAM_ZOOMS.includes(v.zoomMode) ? v.zoomMode : undefined;
          const zoomAmount =
            typeof v.zoomAmount === 'number' && Number.isFinite(v.zoomAmount)
              ? Math.max(1.04, Math.min(1.35, Number(v.zoomAmount.toFixed(2))))
              : undefined;
          const stageFrom =
            v.stageFrom && (VALID_STAGE_POSITIONS as readonly string[]).includes(v.stageFrom)
              ? v.stageFrom
              : undefined;
          const stageTo =
            v.stageTo && (VALID_STAGE_POSITIONS as readonly string[]).includes(v.stageTo)
              ? v.stageTo
              : undefined;
          const stageMoveStyle =
            v.stageMoveStyle && (VALID_STAGE_MOVE_STYLES as readonly string[]).includes(v.stageMoveStyle)
              ? v.stageMoveStyle
              : undefined;
          const stageMoveDurationSec =
            typeof v.stageMoveDurationSec === 'number' && Number.isFinite(v.stageMoveDurationSec)
              ? Math.max(0.18, Math.min(6, Number(v.stageMoveDurationSec.toFixed(2))))
              : undefined;
          const bgParallax =
            typeof v.bgParallax === 'number' && Number.isFinite(v.bgParallax)
              ? Math.max(0, Math.min(1, Number(v.bgParallax.toFixed(2))))
              : undefined;
          const pipMode =
            v.pipMode && (VALID_PIP_MODES as readonly string[]).includes(v.pipMode)
              ? v.pipMode
              : undefined;
          const pipShape =
            v.pipShape && (VALID_PIP_SHAPES as readonly string[]).includes(v.pipShape)
              ? v.pipShape
              : undefined;
          const raw360 = v.bg360 && typeof v.bg360 === 'object' ? v.bg360 : undefined;
          const clean360 = raw360
            ? {
                ...(typeof raw360.waypointFromId === 'string' && raw360.waypointFromId.trim()
                  ? { waypointFromId: raw360.waypointFromId.trim() }
                  : {}),
                ...(typeof raw360.waypointToId === 'string' && raw360.waypointToId.trim()
                  ? { waypointToId: raw360.waypointToId.trim() }
                  : {}),
                cameraMode: raw360.cameraMode === 'manual' ? ('manual' as const) : ('follow' as const),
                ...(raw360.facingMode === 'camera' ||
                raw360.facingMode === 'walk_dir' ||
                raw360.facingMode === 'custom'
                  ? { facingMode: raw360.facingMode }
                  : {}),
                ...(typeof raw360.camYawDeg === 'number' && Number.isFinite(raw360.camYawDeg)
                  ? { camYawDeg: Math.max(-180, Math.min(180, Number(raw360.camYawDeg.toFixed(1)))) }
                  : {}),
                ...(typeof raw360.camPitchDeg === 'number' && Number.isFinite(raw360.camPitchDeg)
                  ? { camPitchDeg: Math.max(-65, Math.min(65, Number(raw360.camPitchDeg.toFixed(1)))) }
                  : {}),
                ...(typeof raw360.fovDeg === 'number' && Number.isFinite(raw360.fovDeg)
                  ? { fovDeg: Math.max(35, Math.min(100, Number(raw360.fovDeg.toFixed(1)))) }
                  : {}),
                ...(typeof raw360.followYawOffsetDeg === 'number' && Number.isFinite(raw360.followYawOffsetDeg)
                  ? { followYawOffsetDeg: Math.max(-35, Math.min(35, Number(raw360.followYawOffsetDeg.toFixed(1)))) }
                  : {}),
                ...(typeof raw360.facingYawDeg === 'number' && Number.isFinite(raw360.facingYawDeg)
                  ? { facingYawDeg: Math.max(-180, Math.min(180, Number(raw360.facingYawDeg.toFixed(1)))) }
                  : {}),
              }
            : undefined;
          const resolvedAng = availableViews.has(v.ang) ? v.ang : fallbackView;
          const resolvedFlipX = Boolean(v.flipX);
          const resolvedFraming = VALID_CAM_FRAMINGS.includes(v.framing) ? v.framing : 'bust';
          const prevBeat = i > 0 ? arr[i - 1] : undefined;
          const prevAng = prevBeat && availableViews.has(prevBeat.ang) ? prevBeat.ang : fallbackView;
          const prevFlipX = prevBeat ? Boolean(prevBeat.flipX) : resolvedFlipX;
          const prevFraming =
            prevBeat && VALID_CAM_FRAMINGS.includes(prevBeat.framing) ? prevBeat.framing : resolvedFraming;
          const angleOrFlipChanged = i > 0 && (resolvedAng !== prevAng || resolvedFlipX !== prevFlipX);
          const framingChanged = i > 0 && resolvedFraming !== prevFraming;
          const fallbackTransition: ViewTransitionDynamic =
            i > 0 && angleOrFlipChanged && !framingChanged
              ? 'smear_turn'
              : 'cut';
          const resolvedTransition: ViewTransitionDynamic = VALID_VIEW_TRANSITIONS.includes(v.transition)
            ? v.transition
            : fallbackTransition;
          return {
            id: typeof v.id === 'string' && v.id ? v.id : `vb_ai_${i}`,
            startSec: start,
            endSec: end,
            ang: resolvedAng,
            flipX: resolvedFlipX,
            framing: resolvedFraming,
            transition: resolvedTransition,
            transitionFrames: Math.max(
              1,
              Math.min(12, Math.round(typeof v.transitionFrames === 'number' ? v.transitionFrames : 6))
            ),
            ...(cameraMotion ? { cameraMotion } : {}),
            ...(zoomMode ? { zoomMode } : {}),
            ...(zoomMode && zoomMode !== 'none' && zoomAmount !== undefined ? { zoomAmount } : {}),
            ...(stageFrom ? { stageFrom } : {}),
            ...(stageTo ? { stageTo } : {}),
            ...(stageMoveStyle ? { stageMoveStyle } : {}),
            ...(stageMoveDurationSec !== undefined ? { stageMoveDurationSec } : {}),
            ...(bgParallax !== undefined ? { bgParallax } : {}),
            ...(pipMode ? { pipMode } : {}),
            ...(pipMode && pipMode !== 'none' && pipShape ? { pipShape } : {}),
            ...(clean360 ? { bg360: clean360 } : {}),
          };
        })
    : [];

  if (safeViewBeats.length === 0) {
    safeViewBeats.push({
      id: 'vb_ai_0',
      startSec: 0,
      endSec: maxDur,
      ang: fallbackView,
      flipX: false,
      framing: 'bust',
      transition: 'cut',
      transitionFrames: 6,
    });
  }

  const safeGestureBeats: GestureBeat[] = Array.isArray(raw.gestureBeats)
    ? raw.gestureBeats
        .filter((g) => g && typeof g.startSec === 'number' && typeof g.endSec === 'number')
        .map((g, i) => {
          const start = Math.max(0, Math.min(maxDur - 0.05, Number(g.startSec.toFixed(3))));
          const end = Math.max(start + 0.05, Math.min(maxDur, Number(g.endSec.toFixed(3))));
          const ov = g.overrides ? { ...g.overrides } : undefined;
          const resolvedGestureId = gestureSet.has(g.gestureId) ? g.gestureId : fallbackGestureId;
          const baseGesture = gestures.find((item) => item.id === resolvedGestureId);
          if (ov) {
            if (ov.mouthChart && caps.mouthCharts.length > 0) {
              const matchedChart = findMatchingVariantToken(caps.mouthCharts, ov.mouthChart);
              if (matchedChart) {
                ov.mouthChart = matchedChart;
              } else {
                delete ov.mouthChart;
              }
            }
            if (ov.restMouth && caps.restingMouths.length > 0) {
              const matchedRest = findMatchingVariantToken(caps.restingMouths, ov.restMouth);
              if (matchedRest) {
                ov.restMouth = matchedRest;
              } else {
                delete ov.restMouth;
              }
            }
            if (
              ov.mouthChart &&
              !ov.restMouth &&
              baseGesture &&
              ov.mouthChart !== baseGesture.patch.mouthChart
            ) {
              ov.restMouth = resolveMatchingRestMouthForChart(
                ov.mouthChart,
                caps,
                baseGesture.patch.restMouth
              );
            }
            if (ov.armR && armRSet.size > 0 && !armRSet.has(ov.armR)) {
              delete ov.armR;
            }
            if (ov.armL && armLSet.size > 0 && !armLSet.has(ov.armL)) {
              delete ov.armL;
            }
            if (ov.handR && handRSet.size > 0 && !handRSet.has(ov.handR)) {
              delete ov.handR;
            }
            if (ov.handL && handLSet.size > 0 && !handLSet.has(ov.handL)) {
              delete ov.handL;
            }
            if (ov.eyeR && caps.eyeStates.length > 0) {
              const matchedEyeR = findMatchingEyeVariant(caps.eyeStates, ov.eyeR);
              if (matchedEyeR) {
                ov.eyeR = matchedEyeR as EyeState;
              } else {
                delete ov.eyeR;
              }
            } else if (ov.eyeR) {
              ov.eyeR = ov.eyeR as EyeState;
            }
            if (ov.eyeL && caps.eyeStates.length > 0) {
              const matchedEyeL = findMatchingEyeVariant(caps.eyeStates, ov.eyeL);
              if (matchedEyeL) {
                ov.eyeL = matchedEyeL as EyeState;
              } else {
                delete ov.eyeL;
              }
            } else if (ov.eyeL) {
              ov.eyeL = ov.eyeL as EyeState;
            }
            if (ov.browR && caps.browStates.length > 0) {
              const matchedBrowR = findMatchingVariantToken(caps.browStates, ov.browR);
              if (matchedBrowR) {
                ov.browR = matchedBrowR as BrowState;
              } else {
                delete ov.browR;
              }
            } else if (ov.browR) {
              ov.browR = ov.browR as BrowState;
            }
            if (ov.browL && caps.browStates.length > 0) {
              const matchedBrowL = findMatchingVariantToken(caps.browStates, ov.browL);
              if (matchedBrowL) {
                ov.browL = matchedBrowL as BrowState;
              } else {
                delete ov.browL;
              }
            } else if (ov.browL) {
              ov.browL = ov.browL as BrowState;
            }
            if (ov.pupR) {
              const matchedPupR = findMatchingVariantToken(pupilOptions, ov.pupR);
              if (matchedPupR) {
                ov.pupR = matchedPupR as PupilChoice;
              } else {
                delete ov.pupR;
              }
            }
            if (ov.pupL) {
              const matchedPupL = findMatchingVariantToken(pupilOptions, ov.pupL);
              if (matchedPupL) {
                ov.pupL = matchedPupL as PupilChoice;
              } else {
                delete ov.pupL;
              }
            }
            for (const [gKey, min, max] of [
              ['gx', -14, 14],
              ['gy', -10, 10],
            ] as const) {
              const val = ov[gKey];
              if (val !== undefined) {
                if (typeof val === 'number' && Number.isFinite(val)) {
                  ov[gKey] = Number(Math.max(min, Math.min(max, val)).toFixed(1));
                } else {
                  delete ov[gKey];
                }
              }
            }
            if (ov.tears) {
              if (
                ov.tears === 'none' ||
                (ov.tears === 'small' && caps.hasSmallTears !== false) ||
                (ov.tears === 'big' && caps.hasBigTears !== false)
              ) {
                ov.tears = ov.tears as TearLevel;
              } else if (ov.tears === 'big' && caps.hasSmallTears) {
                ov.tears = 'small';
              } else if (ov.tears === 'small' && caps.hasBigTears) {
                ov.tears = 'big';
              } else {
                delete ov.tears;
              }
            }
            if (ov.reactions && typeof ov.reactions === 'object') {
              const cleanReactions: Partial<Record<ReactionFlag, boolean>> = {};
              for (const [rk, rv] of Object.entries(ov.reactions)) {
                if (reactionSet.has(rk) && typeof rv === 'boolean') {
                  cleanReactions[rk as ReactionFlag] = rv;
                }
              }
              if (Object.keys(cleanReactions).length > 0) {
                ov.reactions = cleanReactions;
              } else {
                delete ov.reactions;
              }
            }
            for (const [bKey, min, max] of [
              ['browRy', -16, 16],
              ['browLy', -16, 16],
              ['browRr', -28, 28],
              ['browLr', -28, 28],
            ] as const) {
              const val = ov[bKey];
              if (val !== undefined) {
                if (typeof val === 'number' && Number.isFinite(val)) {
                  ov[bKey] = Number(Math.max(min, Math.min(max, val)).toFixed(2));
                } else {
                  delete ov[bKey];
                }
              }
            }
            // Task 7: La IA nunca mueve ni rota el antebrazo por su cuenta
            delete ov.forearmRotR;
            delete ov.forearmRotL;
            for (const axisKey of ['headYaw', 'headPitch', 'headRoll', 'bodyTurn', 'bodyPitch', 'bodyRoll'] as const) {
              const val = ov[axisKey];
              if (val !== undefined) {
                if (typeof val === 'number' && Number.isFinite(val)) {
                  ov[axisKey] = Number(Math.max(-1, Math.min(1, val)).toFixed(3));
                } else {
                  delete ov[axisKey];
                }
              }
            }
          }
          const cleanOv = ov && Object.keys(ov).length > 0 ? ov : undefined;
          return {
            id: typeof g.id === 'string' && g.id ? g.id : `gb_ai_${i}`,
            startSec: start,
            endSec: end,
            gestureId: resolvedGestureId,
            ...(g.bodyPoseId && bodyPoseSet.has(g.bodyPoseId)
              ? { bodyPoseId: g.bodyPoseId }
              : {}),
            ...(g.entryDynamic && VALID_GESTURE_DYNAMICS.includes(g.entryDynamic)
              ? { entryDynamic: g.entryDynamic }
              : {}),
            ...(g.cadence === 1 || g.cadence === 2 || g.cadence === 3
              ? { cadence: g.cadence }
              : {}),
            ...(g.note ? { note: String(g.note) } : {}),
            ...(cleanOv ? { overrides: cleanOv } : {}),
          };
        })
    : [];

  if (safeGestureBeats.length === 0) {
    safeGestureBeats.push({
      id: 'gb_ai_0',
      startSec: 0,
      endSec: maxDur,
      gestureId: fallbackGestureId,
    });
  }

  const safeAccents: SceneAccentMarker[] = Array.isArray(raw.accents)
    ? raw.accents
        .filter((a) => {
          if (!a || typeof a.timeSec !== 'number' || !VALID_ACCENT_KINDS.includes(a.kind)) {
            return false;
          }
          if (a.kind === 'animated_gesture') {
            return typeof a.gesturePresetId === 'string' && a.gesturePresetId.trim().length > 0;
          }
          return true;
        })
        .map((a, i) => {
          const isAnim = a.kind === 'animated_gesture';
          const isDynamic =
            a.kind === 'cam_shake' ||
            a.kind === 'cam_shake_heavy' ||
            a.kind === 'jump_pop' ||
            a.kind === 'cam_zoom_pop';
          const maxAccentDur = isAnim ? 15 : isDynamic ? 1.8 : 0.6;
          const matchedBlink =
            a.kind === 'blink' && a.blinkEyeState
              ? findMatchingEyeVariant(caps.closedEyeStates, a.blinkEyeState)
              : undefined;
          return {
            id: typeof a.id === 'string' && a.id ? a.id : `ac_ai_${i}`,
            timeSec: Math.max(0, Math.min(maxDur, Number(a.timeSec.toFixed(3)))),
            kind: a.kind,
            durationSec: Math.max(
              0.08,
              Math.min(maxAccentDur, typeof a.durationSec === 'number' ? a.durationSec : 0.16)
            ),
            ...(matchedBlink ? { blinkEyeState: matchedBlink as EyeState } : {}),
            ...(isAnim && typeof a.gesturePresetId === 'string' && a.gesturePresetId
              ? { gesturePresetId: a.gesturePresetId }
              : {}),
            ...(isAnim && typeof a.repeatCount === 'number' && Number.isFinite(a.repeatCount)
              ? { repeatCount: Math.max(1, Math.min(6, Math.round(a.repeatCount))) }
              : {}),
          };
        })
    : [];

  const safeSuggestions: AiRigSuggestion[] = Array.isArray(raw.suggestions)
    ? raw.suggestions
        .filter((s) => s && typeof s.title === 'string' && typeof s.reason === 'string')
        .map((s) => ({
          kind: s.kind || 'other',
          title: s.title,
          reason: s.reason,
          ...(typeof s.timeSec === 'number' ? { timeSec: Number(s.timeSec.toFixed(2)) } : {}),
        }))
    : [];

  return {
    schemaVersion: SCENE_SCHEMA_VERSION,
    summary:
      typeof raw.summary === 'string' && raw.summary.trim()
        ? raw.summary.trim()
        : 'Propuesta de dirección validada contra el rig.',
    viewBeats: safeViewBeats,
    gestureBeats: safeGestureBeats,
    accents: safeAccents,
    suggestions: safeSuggestions,
  };
}

/**
 * Extracts an AI direction payload from raw pasted text (strips optional markdown fences)
 * and accepts either a direct AiSceneDirectionResult OR a full exported scene.json.
 */
export function parseExternalAiDirectionJson(rawText: string): Partial<AiSceneDirectionResult> {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const parsed = JSON.parse(cleaned) as Record<string, unknown>;
  if (parsed.scene && typeof parsed.scene === 'object') {
    const sc = parsed.scene as Record<string, unknown>;
    return {
      schemaVersion: String(parsed.schemaVersion || SCENE_SCHEMA_VERSION),
      summary: String(parsed.summary || `Escena importada: ${String(sc.name || 'Sin nombre')}`),
      viewBeats: sc.viewBeats as ViewBeat[],
      gestureBeats: sc.gestureBeats as GestureBeat[],
      accents: sc.accents as SceneAccentMarker[],
      suggestions: (parsed.suggestions as AiRigSuggestion[]) || [],
    };
  }
  return parsed as Partial<AiSceneDirectionResult>;
}
