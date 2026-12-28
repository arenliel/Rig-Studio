import test from 'node:test';
import assert from 'node:assert/strict';
import {
  accumulateHairSecondaryEvents,
  BASE_SCENE_FPS,
  computeArmSmearOverride,
  computeChannelTimes,
  DEFAULT_LIMITED_CADENCE,
  evaluateAutomaticEyeSaccade,
  evaluateAutomaticViewTurnFrame,
  evaluateIdlePostureFidget,
  findIntermediateArmPose,
  listBridgePosePairsForCapabilities,
  MAX_HAIR_IMPULSE_DY,
  MAX_HAIR_IMPULSE_YAW,
  normalizePhonemesForLimited,
  planAutomaticViewTurn,
  resolveBridgePoseForTransition,
  resolveChannelCadenceTable,
  resolveSceneAnimationStyle,
  resolveViewTransitionTiming,
} from '../limitedAnimation';
import {
  autoDirectSceneFromTranscript,
  createDefaultSceneProject,
  DEFAULT_GESTURES,
  evaluateSceneFrame,
  type SceneProject,
} from '../sceneDirector';
import {
  buildAiContextPackage,
  normalizeDirectionForRig,
  validateSceneAgainstRig,
} from '../sceneSchema';
import {
  buildRigBundleFromRaw,
  createFlexibleRigDefinition,
  type RawLayerEntry,
} from '../rigLoader';
import type { DiscoveredArmPose, RigAssetBundle, RigDefinition } from '../../types/rig';
import {
  computeTimelineFollowScrollLeft,
  computeTimelineRulerTicks,
  MIN_BEAT_DURATION_SEC,
  moveAccentMarkerTime,
  resizeAccentMarkerDuration,
  resizeAdjacentBeatBoundary,
  resolvePlaybackLoopBounds,
} from '../sceneHistory';
import {
  computeRefTickFraction,
  formatComparisonDelta,
  formatComparisonValue,
  isSlotPresentInView,
} from '../referenceComparison';
import { createNeutralPoseProfile } from '../defaultProfiles';
import { applyGroupDeltaToProfile, resolveStudioGroups } from '../studioGroups';

const fakeImage = {} as unknown as HTMLCanvasElement;

function makeLayer(path: string, zIndex = 1): RawLayerEntry {
  return {
    path,
    name: path.split('/').pop() || path,
    x: 300,
    y: 150,
    w: 220,
    h: 260,
    zIndex,
  };
}

function makeArmPose(
  id: string,
  label: string,
  pass: 'Front' | 'Behind',
  side: 'Right' | 'Left',
  opts?: { intent?: DiscoveredArmPose['intent']; upperArmPath?: string; forearmPath?: string }
): DiscoveredArmPose {
  return {
    id,
    side,
    pass,
    label,
    layerPaths: [`Shared/Arm-${side}-${pass}/${id}`],
    isExtra: false,
    intent: opts?.intent,
    upperArmPath: opts?.upperArmPath,
    forearmPath: opts?.forearmPath,
  };
}

function makeTestBundle(rigOverrides?: Partial<RigDefinition>): RigAssetBundle {
  const rawPaths = [
    'View-Front/Head-Base',
    'View-3Q/Head-Base',
    'Shared/Torso/Color',
    'Shared/Eye-Left/Open',
    'Shared/Eye-Left/Upper-Closed',
    'Shared/Eye-Left/Closed',
    'Shared/Eye-Right/Open',
    'Shared/Eye-Right/Upper-Closed',
    'Shared/Eye-Right/Closed',
    'Shared/Brow-Left/Neutral',
    'Shared/Brow-Right/Neutral',
    'Shared/Mouth/Resting/Neutral',
    'Shared/Mouth/Chart-Neutral/A',
    'Shared/Mouth/Chart-Neutral/B',
    'Shared/Mouth/Chart-Neutral/C',
    'Shared/Arm-Right-Behind/0deg Rest',
    'Shared/Arm-Right-Behind/45deg Palm',
    'Shared/Arm-Right-Behind/75deg Point',
    'Shared/Arm-Right-Front/0deg Rest',
    'Shared/Arm-Right-Front/75deg Point',
    'Shared/Arm-Left-Front/0deg Rest',
    'Shared/Arm-Left-Front/45deg Palm',
    'Shared/Arm-Left-Front/75deg Point',
    'Shared/Arm-Left-Behind/0deg Rest',
  ];
  const rawLayers: Record<string, RawLayerEntry> = {};
  const images: Record<string, HTMLCanvasElement> = {};
  rawPaths.forEach((p, idx) => {
    rawLayers[p] = makeLayer(p, idx + 1);
    images[p] = fakeImage;
  });

  const def = {
    ...createFlexibleRigDefinition('test_rig', 'TestRig', {
      eyesLeftFolder: 'Shared/Eye-Left',
      eyesRightFolder: 'Shared/Eye-Right',
      browsLeftFolder: 'Shared/Brow-Left',
      browsRightFolder: 'Shared/Brow-Right',
      mouthFolder: 'Shared/Mouth',
    }),
    ...rigOverrides,
  };
  const bundle = buildRigBundleFromRaw(
    'test_rig.psd',
    true,
    1024,
    1024,
    rawLayers,
    images,
    {
      'Frt/Head-Base': 'View-Front/Head-Base',
      'Aren/Head-Base': 'View-3Q/Head-Base',
      'Body/Torso/Base': 'Shared/Torso/Color',
    },
    def
  );
  bundle.capabilities.armPosesRight = [
    makeArmPose('B.0deg', '0° Reposo', 'Behind', 'Right', { intent: 'rest' }),
    makeArmPose('B.45deg', '45° Palma', 'Behind', 'Right', { intent: 'palm' }),
    makeArmPose('B.75deg', '75° Señalar', 'Behind', 'Right', { intent: 'point' }),
    makeArmPose('F.0deg', '0° Reposo', 'Front', 'Right', { intent: 'rest' }),
    makeArmPose('F.75deg', '75° Señalar', 'Front', 'Right', { intent: 'point' }),
  ];
  bundle.capabilities.armPosesLeft = [
    makeArmPose('F.0deg', '0° Reposo', 'Front', 'Left', { intent: 'rest' }),
    makeArmPose('F.45deg', '45° Palma', 'Front', 'Left', { intent: 'palm' }),
    makeArmPose('F.75deg', '75° Señalar', 'Front', 'Left', { intent: 'point' }),
    makeArmPose('B.0deg', '0° Reposo', 'Behind', 'Left', { intent: 'rest' }),
  ];
  return bundle;
}

function makeBaseScene(overrides?: Partial<SceneProject>): SceneProject {
  const base = createDefaultSceneProject();
  return {
    ...base,
    durationSec: 4,
    enableAutoBlink: false,
    enableHeadBob: false,
    enableHairLag: true,
    enableSquashStretch: true,
    viewBeats: [
      {
        id: 'vb1',
        startSec: 0,
        endSec: 4,
        ang: 'q3',
        flipX: false,
        framing: 'bust',
        zoomMode: 'none',
        cameraMotion: 'static',
        transition: 'cut',
        transitionFrames: 6,
      },
    ],
    gestureBeats: [
      {
        id: 'gb1',
        startSec: 0,
        endSec: 4,
        gestureId: DEFAULT_GESTURES[0].id,
        entryDynamic: 'smooth',
        overrides: {
          armR: 'B.0deg',
          armL: 'F.0deg',
        },
      },
    ],
    accents: [],
    ...overrides,
  };
}

test('(a) default new scene is limitada; legacy scene without animationStyle resolves to fluida', () => {
  const fresh = createDefaultSceneProject();
  assert.equal(fresh.animationStyle, 'limitada');
  assert.equal(resolveSceneAnimationStyle(fresh), 'limitada');

  const legacy = { ...fresh } as SceneProject;
  delete legacy.animationStyle;
  assert.equal(resolveSceneAnimationStyle(legacy), 'fluida');
  const legacyTable = resolveChannelCadenceTable(legacy);
  assert.equal(legacyTable.cuerpo.cadence, 1);
  assert.equal(legacyTable.cabello.cadence, 1);

  const bundle = makeTestBundle();
  const fluidScene = makeBaseScene({ animationStyle: 'fluida' });
  const limitedScene = makeBaseScene({ animationStyle: 'limitada' });

  // Sample consecutive 24fps frames (frame 0 vs frame 1): fluida moves continuously, limitada holds cuerpo on 2s
  const f0Fluid = evaluateSceneFrame(fluidScene, 0 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  const f1Fluid = evaluateSceneFrame(fluidScene, 1 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  const f0Lim = evaluateSceneFrame(limitedScene, 0 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  const f1Lim = evaluateSceneFrame(limitedScene, 1 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);

  assert.notEqual(f0Fluid.expr.bodyDy, f1Fluid.expr.bodyDy, 'fluida should update continuously on 1s');
  assert.equal(f0Lim.expr.bodyDy, f1Lim.expr.bodyDy, 'limitada should hold cuerpo across frames 0 and 1 (on 2s)');
});

test('(b) per-channel cadences and phase keep channels updating on different frames, and beat cadence overrides cuerpo/cabeza', () => {
  const table = DEFAULT_LIMITED_CADENCE;
  // cuerpo is on 2s phase 0 (updates at 0, 2, 4, 6...)
  // cabello is on 3s phase 2 (updates at 2, 5, 8...)
  const chAt = (f: number) => computeChannelTimes(f / BASE_SCENE_FPS, table);

  assert.equal(chAt(0).frameCuerpo, chAt(1).frameCuerpo);
  assert.notEqual(chAt(1).frameCuerpo, chAt(2).frameCuerpo);
  assert.equal(chAt(2).frameCabello, chAt(4).frameCabello);
  assert.notEqual(chAt(4).frameCabello, chAt(5).frameCabello);

  const cChangedAt4 = chAt(4).frameCuerpo !== chAt(3).frameCuerpo;
  const hChangedAt4 = chAt(4).frameCabello !== chAt(3).frameCabello;
  assert.equal(cChangedAt4, true);
  assert.equal(hChangedAt4, false);

  const cChangedAt5 = chAt(5).frameCuerpo !== chAt(4).frameCuerpo;
  const hChangedAt5 = chAt(5).frameCabello !== chAt(4).frameCabello;
  assert.equal(cChangedAt5, false);
  assert.equal(hChangedAt5, true);

  // Beat cadence override (1s vs 3s)
  const beatFast = computeChannelTimes(1 / BASE_SCENE_FPS, table, 1);
  assert.equal(beatFast.frameCuerpo, 1);
  assert.equal(beatFast.frameCabeza, 1);

  const beatSlow = computeChannelTimes(2 / BASE_SCENE_FPS, table, 3);
  assert.equal(beatSlow.frameCuerpo, 0);
  assert.equal(beatSlow.frameCabeza, 0);
});

test('(c) bridge pose between 3/4 and frontal uses extreme -1 unflipped, +1 flipped, and honors Studio off override', () => {
  const bundle = makeTestBundle();

  const q3ToFr = resolveBridgePoseForTransition('q3', false, 'fr', false, bundle.rigDefinition, bundle.capabilities);
  assert.ok(q3ToFr);
  assert.equal(q3ToFr.ang, 'q3');
  assert.equal(q3ToFr.yaw, -1);

  const q3FlipToFr = resolveBridgePoseForTransition('q3', true, 'fr', false, bundle.rigDefinition, bundle.capabilities);
  assert.ok(q3FlipToFr);
  assert.equal(q3FlipToFr.ang, 'q3');
  assert.equal(q3FlipToFr.yaw, 1);

  const frToQ3 = resolveBridgePoseForTransition('fr', false, 'q3', false, bundle.rigDefinition, bundle.capabilities);
  assert.ok(frToQ3);
  assert.equal(frToQ3.ang, 'q3');
  assert.equal(frToQ3.yaw, -1);

  const frToQ3Flip = resolveBridgePoseForTransition('fr', false, 'q3', true, bundle.rigDefinition, bundle.capabilities);
  assert.ok(frToQ3Flip);
  assert.equal(frToQ3Flip.ang, 'q3');
  assert.equal(frToQ3Flip.yaw, 1);

  // Disabled via Studio override
  const disabledBundle = makeTestBundle({
    bridgePoses: { 'q3->fr': { mode: 'off' } },
  });
  assert.equal(
    resolveBridgePoseForTransition('q3', false, 'fr', false, disabledBundle.rigDefinition, disabledBundle.capabilities),
    null
  );

  // Verify evaluateSceneFrame in limitada enters the bridge pose during smear_turn (relF in [1, 2])
  const turnScene = makeBaseScene({
    animationStyle: 'limitada',
    viewBeats: [
      {
        id: 'vb1',
        startSec: 0,
        endSec: 1,
        ang: 'q3',
        flipX: false,
        framing: 'bust',
        zoomMode: 'none',
        cameraMotion: 'static',
        transition: 'cut',
        transitionFrames: 6,
      },
      {
        id: 'vb2',
        startSec: 1,
        endSec: 4,
        ang: 'fr',
        flipX: false,
        framing: 'bust',
        zoomMode: 'none',
        cameraMotion: 'static',
        transition: 'smear_turn',
        transitionFrames: 6,
      },
    ],
  });
  const bridgeFrame = evaluateSceneFrame(
    turnScene,
    (24 + 2) / BASE_SCENE_FPS,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );
  assert.equal(bridgeFrame.expr.ang, 'q3');
  assert.equal(bridgeFrame.expr.yaw, -1);
});

test('(d) arm 0°->75° passes through clean stretched 45° smear (no ghost trail) only on matching Over/Under pass with drawn forearm', () => {
  const bundle = makeTestBundle();

  // Behind pass has 0°, 45°, 75° -> finds B.45deg
  const found = findIntermediateArmPose(bundle.capabilities, 'Right', 'B.0deg', 'B.75deg');
  assert.ok(found);
  assert.equal(found.id, 'B.45deg');

  // Front pass on Right lacks 45° -> returns null (cuts directly)
  const missing = findIntermediateArmPose(bundle.capabilities, 'Right', 'F.0deg', 'F.75deg');
  assert.equal(missing, null);

  // Split arm whose 45° lacks forearmPath must NOT be chosen
  const splitBundle = makeTestBundle();
  splitBundle.capabilities.armPosesRight = [
    makeArmPose('split:B.0deg', '0° Reposo', 'Behind', 'Right', { upperArmPath: 'u0', forearmPath: 'f0' }),
    makeArmPose('split:B.45deg', '45° Palma', 'Behind', 'Right', { upperArmPath: 'u45', forearmPath: '' }),
    makeArmPose('split:B.75deg', '75° Señalar', 'Behind', 'Right', { upperArmPath: 'u75', forearmPath: 'f75' }),
  ];
  assert.equal(
    findIntermediateArmPose(splitBundle.capabilities, 'Right', 'split:B.0deg', 'split:B.75deg'),
    null
  );

  // Clean smear override has stretch and NO ghost trail when enableGhostTrail is false
  const cleanSmear = computeArmSmearOverride({
    dir: 1,
    progress: 0.5,
    isSplit: false,
    enableSmear: true,
    enableGhostTrail: false,
    ghostPose: 'B.0deg',
  });
  assert.equal(cleanSmear.scaleY, 1.09);
  assert.equal(cleanSmear.scaleX, 0.91);
  assert.equal(cleanSmear.ghostPose, undefined);

  // Drawn 45° intermediate split-arm smear must keep forearm aligned with upper-arm (no detachment)
  const drawnSplitSmear = computeArmSmearOverride({
    dir: 1,
    progress: 0.5,
    isSplit: true,
    isDrawnIntermediate: true,
    enableSmear: true,
    enableGhostTrail: false,
  });
  assert.equal(drawnSplitSmear.forearmRotDeg, 0);
  assert.equal(drawnSplitSmear.forearmScaleX, undefined);
  assert.equal(drawnSplitSmear.forearmScaleY, undefined);
  assert.equal(drawnSplitSmear.scaleY, 1.09);

  // Verify SceneDirector limitada mode uses clean intermediate 45° smear on arm transition
  const armScene = makeBaseScene({
    animationStyle: 'limitada',
    gestureBeats: [
      {
        id: 'gb1',
        startSec: 0,
        endSec: 1,
        gestureId: DEFAULT_GESTURES[0].id,
        entryDynamic: 'smooth',
        overrides: { armR: 'B.0deg', armL: 'F.0deg' },
      },
      {
        id: 'gb2',
        startSec: 1,
        endSec: 4,
        gestureId: DEFAULT_GESTURES[0].id,
        entryDynamic: 'snap_squash',
        overrides: { armR: 'B.75deg', armL: 'F.0deg' },
      },
    ],
  });
  const smearFrame = evaluateSceneFrame(
    armScene,
    24 / BASE_SCENE_FPS,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );
  assert.equal(smearFrame.expr.armR, 'B.45deg');
  assert.equal(smearFrame.expr.armOverrideR?.scaleY, 1.09);
  assert.equal(smearFrame.expr.armOverrideR?.ghostPose, undefined);
});

test('(e) normalizePhonemesForLimited enforces min 2 frames without mutating original array', () => {
  const original = [
    { id: 'p0', wordIndex: 0, txt: 'a', startSec: 0.0, endSec: 0.16, v: 'A' as const },
    { id: 'p1', wordIndex: 0, txt: 'p', startSec: 0.16, endSec: 0.19, v: 'B' as const }, // < 2 frames
    { id: 'p2', wordIndex: 0, txt: 'e', startSec: 0.19, endSec: 0.35, v: 'C' as const },
  ];
  const snapshot = JSON.stringify(original);

  const normalized = normalizePhonemesForLimited(original, 2);
  assert.equal(JSON.stringify(original), snapshot, 'original phonemes must never be mutated');
  assert.ok(normalized.length < original.length, 'ultra-short phoneme should merge into neighbor');
  const minDur = 2 / BASE_SCENE_FPS;
  for (const p of normalized) {
    assert.ok(p.endSec - p.startSec >= minDur - 1e-4, `phoneme duration too short: ${p.endSec - p.startSec}`);
  }
});

test('(f) AI context exposes limited animation metadata and validator rejects invalid style/cadence values', () => {
  const bundle = makeTestBundle();
  const scene = makeBaseScene({ animationStyle: 'limitada' });

  const ctx = buildAiContextPackage(scene, bundle, DEFAULT_GESTURES);
  assert.equal(ctx.animationStyle, 'limitada');
  assert.ok(ctx.channelCadence);
  assert.ok(ctx.bridgePoses.length > 0);
  assert.ok(ctx.armAngleLadder.Right.length > 0);
  assert.ok(ctx.actionTimingTables);

  const badStyle = validateSceneAgainstRig(
    { animationStyle: 'turbo', durationSec: 4, viewBeats: scene.viewBeats, gestureBeats: scene.gestureBeats },
    bundle,
    DEFAULT_GESTURES
  );
  assert.ok(badStyle.errors.some((e) => e.code === 'invalid_animation_style'));

  const badCadenceTable = validateSceneAgainstRig(
    {
      animationStyle: 'personalizada',
      channelCadence: {
        cuerpo: { cadence: 5, phase: 0 },
        cabeza: { cadence: 2, phase: 2 },
      },
      durationSec: 4,
      viewBeats: scene.viewBeats,
      gestureBeats: scene.gestureBeats,
    },
    bundle,
    DEFAULT_GESTURES
  );
  assert.ok(badCadenceTable.errors.some((e) => e.code === 'invalid_channel_cadence'));

  const badBeatCadence = validateSceneAgainstRig(
    {
      animationStyle: 'limitada',
      durationSec: 4,
      viewBeats: scene.viewBeats,
      gestureBeats: [{ ...scene.gestureBeats[0], cadence: 4 }],
    },
    bundle,
    DEFAULT_GESTURES
  );
  assert.ok(badBeatCadence.errors.some((e) => e.code === 'invalid_beat_cadence'));
});

test('(g) Task 3: ACTION_TIMING_TABLES scale with transitionFrames and 1f sub-phases never vanish on odd frames', () => {
  const sm8 = resolveViewTransitionTiming('smear_turn', 8);
  assert.equal(sm8.totalFrames, 8);
  assert.deepEqual(sm8.phases, { anticipation: 1, bridgeOrSmear: 3, overshoot: 1, settle: 3 });

  const soft5 = resolveViewTransitionTiming('soft_ease', 5);
  assert.deepEqual(soft5.phases, { lead: 1, bridge: 2, settle: 2 });

  const bundle = makeTestBundle();
  // Start smear_turn on an ODD frame (25/24) -> relF 0..5 must execute all 4 phases on 1s
  const startSec = 25 / BASE_SCENE_FPS;
  const oddScene = makeBaseScene({
    animationStyle: 'limitada',
    viewBeats: [
      {
        id: 'vb1',
        startSec: 0,
        endSec: startSec,
        ang: 'q3',
        flipX: false,
        framing: 'bust',
        zoomMode: 'none',
        cameraMotion: 'static',
        transition: 'cut',
        transitionFrames: 6,
      },
      {
        id: 'vb2',
        startSec,
        endSec: 4,
        ang: 'fr',
        flipX: false,
        framing: 'bust',
        zoomMode: 'none',
        cameraMotion: 'static',
        transition: 'smear_turn',
        transitionFrames: 6,
      },
    ],
  });

  const f0 = evaluateSceneFrame(oddScene, 25 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  const f1 = evaluateSceneFrame(oddScene, 26 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  const f3 = evaluateSceneFrame(oddScene, 28 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  const f4 = evaluateSceneFrame(oddScene, 29 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);

  assert.equal(f0.transitionNote, 'Anticipación giro');
  assert.equal(f0.expr.ang, 'q3');
  assert.ok(f1.transitionNote.includes('Pose puente'));
  assert.equal(f1.expr.yaw, -1);
  assert.equal(f3.transitionNote, 'Overshoot giro');
  assert.equal(f3.expr.ang, 'fr');
  assert.equal(f4.transitionNote, 'Asentamiento giro');
});

test('(h) Task 5: simultaneous hair impulses accumulate in limitada and clamp to max amplitude', () => {
  const sum = accumulateHairSecondaryEvents([
    { ageFrames: 0, impulseYaw: 0.35, impulseDy: 5 },
    { ageFrames: 0, impulseYaw: 0.3, impulseDy: 4 },
  ]);
  assert.ok(Math.abs(sum.hairX - 0.65) < 1e-6);
  assert.ok(Math.abs(sum.hairDy - 9) < 1e-6);

  // Over-threshold impulses clamp to safe bounds
  const capped = accumulateHairSecondaryEvents([
    { ageFrames: 0, impulseYaw: 0.7, impulseDy: 10 },
    { ageFrames: 0, impulseYaw: 0.7, impulseDy: 10 },
  ]);
  assert.equal(capped.hairX, MAX_HAIR_IMPULSE_YAW);
  assert.equal(capped.hairDy, MAX_HAIR_IMPULSE_DY);

  // SceneDirector integration: impact_shake + smear_turn colliding at f26 (tCabello = f26)
  const bundle = makeTestBundle();
  const comboScene = makeBaseScene({
    animationStyle: 'limitada',
    viewBeats: [
      {
        id: 'vb1',
        startSec: 0,
        endSec: 1,
        ang: 'q3',
        flipX: false,
        framing: 'bust',
        zoomMode: 'none',
        cameraMotion: 'static',
        transition: 'cut',
        transitionFrames: 6,
      },
      {
        id: 'vb2',
        startSec: 1,
        endSec: 4,
        ang: 'fr',
        flipX: false,
        framing: 'bust',
        zoomMode: 'none',
        cameraMotion: 'static',
        transition: 'smear_turn',
        transitionFrames: 6,
      },
    ],
    gestureBeats: [
      {
        id: 'gb1',
        startSec: 0,
        endSec: 1,
        gestureId: DEFAULT_GESTURES[0].id,
        entryDynamic: 'smooth',
        overrides: { armR: 'B.0deg', armL: 'F.0deg' },
      },
      {
        id: 'gb2',
        startSec: 1,
        endSec: 4,
        gestureId: DEFAULT_GESTURES[0].id,
        entryDynamic: 'impact_shake',
        overrides: { armR: 'B.0deg', armL: 'F.0deg' },
      },
    ],
  });

  // At frame 26: tHair is quantized at frame 26 (on 3s phase 2: 26 = 3*8 + 2!), so vHairElapsed = gElapsedHair = 2/24 (ageF=2, step=0 -> weight=1).
  // Both impact_shake (+0.24, +9) and smear_turn bridge (+0.5, +4) combine cleanly -> hairX = 0.74, hairDy = 13.
  const ev = evaluateSceneFrame(comboScene, 26 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  assert.ok(Math.abs(ev.expr.hairX - 0.74) < 1e-6, `Expected accumulated hairX ~0.74, got ${ev.expr.hairX}`);
  assert.ok(Math.abs((ev.expr.hairDy ?? 0) - 13) < 1e-6, `Expected accumulated hairDy ~13, got ${ev.expr.hairDy}`);
});

test('(i) Task 8: custom bridgePoses override yaw/bodyTurn (clamped to [-1,1]) in resolveBridgePoseForTransition and evaluateSceneFrame', () => {
  const customBundle = makeTestBundle({
    bridgePoses: {
      'q3->fr': { mode: 'custom', yaw: 0.75, bodyTurn: -2.4 },
    },
  });

  const pairs = listBridgePosePairsForCapabilities(customBundle.capabilities);
  assert.ok(pairs.some((p) => p.pairKey === 'q3->fr'));
  assert.ok(pairs.some((p) => p.pairKey === 'fr->q3'));

  const resolved = resolveBridgePoseForTransition(
    'q3',
    false,
    'fr',
    false,
    customBundle.rigDefinition,
    customBundle.capabilities
  );
  assert.ok(resolved);
  assert.equal(resolved.source, 'custom');
  assert.equal(resolved.yaw, 0.75);
  assert.equal(resolved.bodyTurn, -1);

  const turnScene = makeBaseScene({
    animationStyle: 'limitada',
    viewBeats: [
      {
        id: 'vb1',
        startSec: 0,
        endSec: 1,
        ang: 'q3',
        flipX: false,
        framing: 'bust',
        zoomMode: 'none',
        cameraMotion: 'static',
        transition: 'cut',
        transitionFrames: 6,
      },
      {
        id: 'vb2',
        startSec: 1,
        endSec: 4,
        ang: 'fr',
        flipX: false,
        framing: 'bust',
        zoomMode: 'none',
        cameraMotion: 'static',
        transition: 'smear_turn',
        transitionFrames: 6,
      },
    ],
  });

  const frame = evaluateSceneFrame(
    turnScene,
    (24 + 2) / BASE_SCENE_FPS,
    DEFAULT_GESTURES,
    customBundle.capabilities,
    customBundle.rigDefinition
  );
  assert.equal(frame.expr.ang, 'q3');
  assert.equal(frame.expr.yaw, 0.75);
  assert.equal(frame.expr.bodyTurn, -1);
});

test('(j) bridge poses support adjacent non-frontal views (q3<->profile), preserve active Pitch, and honor custom pitch', () => {
  const bundle = makeTestBundle();
  const capsWithProfile = { ...bundle.capabilities, hasProfile: true };
  const pairs = listBridgePosePairsForCapabilities(capsWithProfile);
  assert.ok(pairs.some((p) => p.pairKey === 'q3->profile'));
  assert.ok(pairs.some((p) => p.pairKey === 'profile->q3'));

  // Turning away from Front (q3 -> profile): +1 unflipped, -1 flipped
  const q3ToProf = resolveBridgePoseForTransition(
    'q3',
    false,
    'profile',
    false,
    bundle.rigDefinition,
    capsWithProfile
  );
  assert.ok(q3ToProf);
  assert.equal(q3ToProf.ang, 'q3');
  assert.equal(q3ToProf.yaw, 1);

  const q3FlipToProf = resolveBridgePoseForTransition(
    'q3',
    true,
    'profile',
    true,
    bundle.rigDefinition,
    capsWithProfile
  );
  assert.ok(q3FlipToProf);
  assert.equal(q3FlipToProf.yaw, -1);

  // Active scene headPitch (-0.65 looking up) stays preserved across an auto bridge frame
  const pitchedAutoScene = makeBaseScene({
    animationStyle: 'limitada',
    viewBeats: [
      {
        id: 'vb1',
        startSec: 0,
        endSec: 1,
        ang: 'q3',
        flipX: false,
        framing: 'bust',
        zoomMode: 'none',
        cameraMotion: 'static',
        transition: 'cut',
        transitionFrames: 6,
      },
      {
        id: 'vb2',
        startSec: 1,
        endSec: 4,
        ang: 'fr',
        flipX: false,
        framing: 'bust',
        zoomMode: 'none',
        cameraMotion: 'static',
        transition: 'smear_turn',
        transitionFrames: 6,
      },
    ],
    gestureBeats: [
      {
        id: 'gb1',
        startSec: 0,
        endSec: 4,
        gestureId: DEFAULT_GESTURES[0].id,
        overrides: { headPitch: -0.65 },
      },
    ],
  });

  const autoBridgeFrame = evaluateSceneFrame(
    pitchedAutoScene,
    (24 + 2) / BASE_SCENE_FPS,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );
  assert.equal(autoBridgeFrame.expr.ang, 'q3');
  assert.equal(autoBridgeFrame.expr.yaw, -1);
  assert.ok(Math.abs(autoBridgeFrame.expr.pitch - -0.65) < 0.05);

  // Custom bridge pose pitch overrides pitch strictly on the bridge frames
  const customPitchBundle = makeTestBundle({
    bridgePoses: {
      'q3->fr': { mode: 'custom', yaw: -1, bodyTurn: -1, pitch: 0.45 },
    },
  });
  const customPitchFrame = evaluateSceneFrame(
    pitchedAutoScene,
    (24 + 2) / BASE_SCENE_FPS,
    DEFAULT_GESTURES,
    customPitchBundle.capabilities,
    customPitchBundle.rigDefinition
  );
  assert.ok(Math.abs(customPitchFrame.expr.pitch - 0.45) < 1e-6);
});

test('(k) automatic turn breakdown chooses 1, 2, or 3 keys by duration and traverses drawn intermediate views', () => {
  const bundle = makeTestBundle();
  const capsWithProfile = { ...bundle.capabilities, hasProfile: true };

  // 4f adjacent -> 1 passing breakdown key
  const fast4f = planAutomaticViewTurn({
    from: { ang: 'q3', flipX: false },
    to: { ang: 'fr', flipX: false },
    transition: 'smear_turn',
    requestedFrames: 4,
    rigDefinition: bundle.rigDefinition,
    capabilities: capsWithProfile,
  });
  assert.equal(fast4f.breakdownCount, 1);
  assert.equal(fast4f.totalFrames, 4);

  // 6f adjacent -> 2 passing breakdown keys
  const med6f = planAutomaticViewTurn({
    from: { ang: 'q3', flipX: false },
    to: { ang: 'fr', flipX: false },
    transition: 'smear_turn',
    requestedFrames: 6,
    rigDefinition: bundle.rigDefinition,
    capabilities: capsWithProfile,
  });
  assert.equal(med6f.breakdownCount, 2);
  assert.equal(med6f.totalFrames, 6);

  // 10f adjacent -> 3 passing breakdown keys
  const slow10f = planAutomaticViewTurn({
    from: { ang: 'q3', flipX: false },
    to: { ang: 'fr', flipX: false },
    transition: 'smear_turn',
    requestedFrames: 10,
    rigDefinition: bundle.rigDefinition,
    capabilities: capsWithProfile,
  });
  assert.equal(slow10f.breakdownCount, 3);
  assert.equal(slow10f.totalFrames, 10);

  // Wide 90° turn (fr -> profile) picks 3 keys and steps cleanly through drawn q3 intermediate view
  const wideFrProf = planAutomaticViewTurn({
    from: { ang: 'fr', flipX: false },
    to: { ang: 'profile', flipX: false },
    transition: 'smear_turn',
    requestedFrames: 6,
    rigDefinition: bundle.rigDefinition,
    capabilities: capsWithProfile,
  });
  assert.equal(wideFrProf.breakdownCount, 3);
  assert.ok(wideFrProf.intermediates.some((v) => v.ang === 'q3' && v.flipX === false));
  assert.ok(wideFrProf.keyframes.some((k) => k.ang === 'q3'));

  // 90° flip (q3 Left -> q3 Right) passes automatically through Frontal
  const flipQ3 = planAutomaticViewTurn({
    from: { ang: 'q3', flipX: false },
    to: { ang: 'q3', flipX: true },
    transition: 'smear_turn',
    requestedFrames: 8,
    rigDefinition: bundle.rigDefinition,
    capabilities: capsWithProfile,
  });
  assert.equal(flipQ3.breakdownCount, 3);
  assert.ok(flipQ3.intermediates.some((v) => v.ang === 'fr'));
  assert.ok(flipQ3.keyframes.some((k) => k.ang === 'fr'));

  // SceneDirector in limitada steps through q3 midway during fr -> profile
  const wideLimScene = makeBaseScene({
    animationStyle: 'limitada',
    viewBeats: [
      {
        id: 'vb1',
        startSec: 0,
        endSec: 1,
        ang: 'fr',
        flipX: false,
        framing: 'bust',
        zoomMode: 'none',
        cameraMotion: 'static',
        transition: 'cut',
        transitionFrames: 6,
      },
      {
        id: 'vb2',
        startSec: 1,
        endSec: 4,
        ang: 'profile',
        flipX: false,
        framing: 'bust',
        zoomMode: 'none',
        cameraMotion: 'static',
        transition: 'smear_turn',
        transitionFrames: 8,
      },
    ],
  });
  const visitedViews = new Set<string>();
  for (let df = 0; df < 8; df++) {
    const ev = evaluateSceneFrame(
      wideLimScene,
      (24 + df) / BASE_SCENE_FPS,
      DEFAULT_GESTURES,
      capsWithProfile,
      bundle.rigDefinition
    );
    visitedViews.add(ev.expr.ang);
  }
  assert.ok(visitedViews.has('fr'));
  assert.ok(visitedViews.has('q3'), 'Frontal->Perfil must pass through drawn 3/4 pose');
  assert.ok(visitedViews.has('profile'));
});

test('(l) automatic Fluida turn sweeps continuous yaw/bodyTurn across views, adds subtle chin pitch arc when neutral, and preserves explicit pitch', () => {
  const bundle = makeTestBundle();
  const capsWithProfile = { ...bundle.capabilities, hasProfile: true };

  // Continuous sweep q3 Left -> q3 Right traverses Frontal mid-arc and moves yaw/bodyTurn organically
  const samples = [0.05, 0.22, 0.5, 0.78, 0.96].map((u) =>
    evaluateAutomaticViewTurnFrame({
      style: 'fluida',
      from: { ang: 'q3', flipX: false },
      to: { ang: 'q3', flipX: true },
      transition: 'smear_turn',
      elapsedSec: u * (8 / BASE_SCENE_FPS),
      requestedFrames: 8,
      baseYaw: 0,
      baseBodyTurn: 0,
      basePitch: 0,
      baseBodyPitch: 0,
      rigDefinition: bundle.rigDefinition,
      capabilities: capsWithProfile,
    })
  );

  assert.equal(samples[0].ang, 'q3');
  assert.equal(samples[0].flipX, false);
  assert.equal(samples[2].ang, 'fr');
  assert.equal(samples[4].ang, 'q3');
  assert.equal(samples[4].flipX, true);
  // Subtle organic downward chin arc mid-turn when scene pitch is neutral
  assert.ok(samples[2].pitch > 0.05);
  assert.ok(Math.abs(samples[4].pitch) < 0.04);

  // When character has explicit scene pitch (-0.65 looking up), Fluida keeps it intact across the turn
  const pitchedMid = evaluateAutomaticViewTurnFrame({
    style: 'fluida',
    from: { ang: 'q3', flipX: false },
    to: { ang: 'fr', flipX: false },
    transition: 'smear_turn',
    elapsedSec: 0.5 * (8 / BASE_SCENE_FPS),
    requestedFrames: 8,
    baseYaw: 0,
    baseBodyTurn: 0,
    basePitch: -0.65,
    baseBodyPitch: -0.2,
    rigDefinition: bundle.rigDefinition,
    capabilities: capsWithProfile,
  });
  assert.ok(Math.abs(pitchedMid.pitch - -0.65) < 1e-6);
  assert.ok(Math.abs(pitchedMid.bodyPitch - -0.2) < 1e-6);
});

test('(m) AI normalizer & autoDirectSceneFromTranscript default continuous view-turns to organic non-cut 6f+ transitions', () => {
  const bundle = makeTestBundle();

  const normalized = normalizeDirectionForRig(
    {
      schemaVersion: '2.0.0',
      summary: 'Giros automáticos',
      viewBeats: [
        { id: 'v0', startSec: 0, endSec: 2, ang: 'q3', flipX: false, framing: 'bust' },
        // Missing transition on continuous view change should become smear_turn + 6f
        { id: 'v1', startSec: 2, endSec: 4, ang: 'fr', flipX: false, framing: 'bust' },
        // Hard framing jump can still keep cut when omitted
        { id: 'v2', startSec: 4, endSec: 6, ang: 'fr', flipX: false, framing: 'face' },
      ] as unknown as SceneProject['viewBeats'],
      gestureBeats: [
        { id: 'g0', startSec: 0, endSec: 6, gestureId: DEFAULT_GESTURES[0].id, entryDynamic: 'lean_in' },
      ],
      accents: [],
      suggestions: [],
    },
    bundle,
    DEFAULT_GESTURES,
    6
  );

  assert.equal(normalized.viewBeats[0].transition, 'cut');
  assert.equal(normalized.viewBeats[0].transitionFrames, 6);
  assert.equal(normalized.viewBeats[1].transition, 'smear_turn');
  assert.equal(normalized.viewBeats[1].transitionFrames, 6);
  assert.equal(normalized.viewBeats[2].transition, 'cut');
  assert.equal(normalized.gestureBeats[0].entryDynamic, 'lean_in');

  const transcript = {
    sourceFormat: 'elevenlabs_scribe' as const,
    languageCode: 'es',
    durationSec: 6.5,
    segments: [
      { id: 's0', speakerName: 'Narrador', text: 'Hola amigos, escúchame la verdad.', startSec: 0.2, endSec: 2.3, wordIndices: [0, 1] },
      { id: 's1', speakerName: 'Narrador', text: 'Increíble momento!', startSec: 2.6, endSec: 4.4, wordIndices: [2, 3] },
      { id: 's2', speakerName: 'Narrador', text: 'Bueno tranquilo.', startSec: 4.7, endSec: 6.2, wordIndices: [4, 5] },
    ],
    words: [
      { id: 'w0', index: 0, text: 'Hola', cleanText: 'hola', isAmbientTag: false, isWhitespace: false, startSec: 0.2, endSec: 1.0, punctuation: '', phonemes: [] },
      { id: 'w1', index: 1, text: 'escúchame', cleanText: 'escúchame', isAmbientTag: false, isWhitespace: false, startSec: 1.1, endSec: 2.3, punctuation: '.', phonemes: [] },
      { id: 'w2', index: 2, text: 'Increíble', cleanText: 'increíble', isAmbientTag: false, isWhitespace: false, startSec: 2.6, endSec: 3.4, punctuation: '', phonemes: [] },
      { id: 'w3', index: 3, text: 'momento!', cleanText: 'momento', isAmbientTag: false, isWhitespace: false, startSec: 3.5, endSec: 4.4, punctuation: '!', phonemes: [] },
      { id: 'w4', index: 4, text: 'Bueno', cleanText: 'bueno', isAmbientTag: false, isWhitespace: false, startSec: 4.7, endSec: 5.3, punctuation: '', phonemes: [] },
      { id: 'w5', index: 5, text: 'tranquilo.', cleanText: 'tranquilo', isAmbientTag: false, isWhitespace: false, startSec: 5.4, endSec: 6.2, punctuation: '.', phonemes: [] },
    ],
    phonemes: [],
  };

  const directed = autoDirectSceneFromTranscript(transcript, bundle.capabilities, DEFAULT_GESTURES);
  assert.ok(directed.viewBeats.length >= 2);
  assert.ok(directed.viewBeats.slice(1).every((vb) => vb.transition !== 'cut' && vb.transitionFrames >= 6));
});

test('(n) organic monologue life: automatic eye saccades, PiP glance, silent idle fidgets, lean_in, and peek_left/peek_right', () => {
  const bundle = makeTestBundle();

  // 1. Long monologue eye saccades + PiP glance + back-view/short-beat guard
  const sacCam = evaluateAutomaticEyeSaccade({
    style: 'limitada',
    timeSec: 0.4,
    eyeClockSec: 0.4,
    beatStartSec: 0,
    beatDurationSec: 5.0,
    hasExplicitGazeOverride: false,
    inSilentPause: false,
    ang: 'q3',
  });
  assert.equal(sacCam.active, false);

  const sacLat = evaluateAutomaticEyeSaccade({
    style: 'limitada',
    timeSec: 1.55,
    eyeClockSec: 1.55,
    beatStartSec: 0,
    beatDurationSec: 5.0,
    hasExplicitGazeOverride: false,
    inSilentPause: false,
    ang: 'q3',
  });
  assert.equal(sacLat.active, true);
  assert.ok(Math.abs(sacLat.dx) > 2);

  const sacPipLeft = evaluateAutomaticEyeSaccade({
    style: 'limitada',
    timeSec: 1.8,
    eyeClockSec: 1.8,
    beatStartSec: 0,
    beatDurationSec: 4.0,
    hasExplicitGazeOverride: false,
    pipMode: 'corner_bl',
    inSilentPause: false,
    ang: 'q3',
  });
  assert.equal(sacPipLeft.active, true);
  assert.ok(sacPipLeft.dx > 3, 'PiP in bottom-left should glance right toward center stage');

  const sacShortExplicit = evaluateAutomaticEyeSaccade({
    style: 'fluida',
    timeSec: 0.8,
    eyeClockSec: 0.8,
    beatStartSec: 0,
    beatDurationSec: 2.0,
    hasExplicitGazeOverride: true,
    inSilentPause: false,
    ang: 'q3',
  });
  assert.equal(sacShortExplicit.active, false);

  // 2. Idle posture fidgets activate only on sustained silences >= 0.70s after 0.45s
  const fidgetSpeaking = evaluateIdlePostureFidget({
    style: 'fluida',
    rawTimeSec: 2.0,
    frameCuerpo: 48,
    frameCabeza: 48,
    beatElapsedSec: 1.5,
    inActiveViewTurn: false,
    isWalking: false,
    hasActiveAnimatedGesture: false,
    silenceInfo: {
      inSilentPause: false,
      gapEndSec: 2.5,
      gapDurationSec: 0,
      silenceElapsedSec: 0,
      spanIndex: 0,
      hasTranscript: true,
    },
  });
  assert.equal(fidgetSpeaking.active, false);

  const fidgetFluidIdle = evaluateIdlePostureFidget({
    style: 'fluida',
    rawTimeSec: 2.2,
    frameCuerpo: 52,
    frameCabeza: 52,
    beatElapsedSec: 1.8,
    inActiveViewTurn: false,
    isWalking: false,
    hasActiveAnimatedGesture: false,
    silenceInfo: {
      inSilentPause: true,
      gapEndSec: 4.0,
      gapDurationSec: 2.4,
      silenceElapsedSec: 1.1,
      spanIndex: 0,
      hasTranscript: true,
    },
  });
  assert.equal(fidgetFluidIdle.active, true);
  assert.ok(Math.abs(fidgetFluidIdle.headRollDelta) > 0.01);

  // 3. End-to-end lean_in + peek_left + limited idle fidget keeps hairX = 0
  const baseScene = makeBaseScene({
    durationSec: 6,
    animationStyle: 'limitada',
    viewBeats: [
      {
        id: 'vb_peek',
        startSec: 0,
        endSec: 6,
        ang: 'q3',
        flipX: false,
        framing: 'bust',
        transition: 'cut',
        transitionFrames: 6,
        stageFrom: 'peek_left',
        stageTo: 'peek_left',
        stageMoveStyle: 'static',
      },
    ],
    gestureBeats: [
      {
        id: 'gb_idle',
        startSec: 0,
        endSec: 3,
        gestureId: DEFAULT_GESTURES[0].id,
        entryDynamic: 'smooth',
      },
      {
        id: 'gb_lean',
        startSec: 3,
        endSec: 6,
        gestureId: DEFAULT_GESTURES[0].id,
        entryDynamic: 'lean_in',
      },
    ],
  });

  const idleFrame = evaluateSceneFrame(
    baseScene,
    2.0,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );
  assert.equal(idleFrame.expr.stageOffsetX, -0.78);
  assert.ok((idleFrame.expr.bodyRoll ?? 0) > 0.12, 'peek_left leans body inward toward stage center');
  assert.equal(idleFrame.expr.hairX, 0, 'limited idle fidget must keep hair stationary');

  const leanFrame = evaluateSceneFrame(
    baseScene,
    3.6,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );
  assert.ok((leanFrame.expr.bodyPitch ?? 0) > 0.25, `lean_in leans torso forward (${leanFrame.expr.bodyPitch})`);
  assert.ok(leanFrame.expr.pitch < -0.05, `lean_in lifts chin toward viewer (${leanFrame.expr.pitch})`);
  assert.ok((leanFrame.expr.camZoom ?? 1) > 1.03, `lean_in boosts camera zoom (${leanFrame.expr.camZoom})`);
});

test('(o) timeline helpers snap beat boundaries, enforce min durations, drag/resize accents, and adapt ruler ticks to zoom', () => {
  const beats = [
    { id: 'b0', startSec: 0, endSec: 3.0 },
    { id: 'b1', startSec: 3.0, endSec: 6.0 },
  ];

  // Resize shared boundary smoothly and snap to 24fps grid
  const moved = resizeAdjacentBeatBoundary(beats, 'b0', 2.51, MIN_BEAT_DURATION_SEC, 24);
  assert.equal(moved[0].endSec, moved[1].startSec);
  assert.ok(Math.abs(moved[0].endSec - 2.5) < 0.05, `expected ~2.5s, got ${moved[0].endSec}`);

  // Enforce MIN_BEAT_DURATION_SEC against left and right bounds
  const clampedMin = resizeAdjacentBeatBoundary(beats, 'b0', 0.01, MIN_BEAT_DURATION_SEC, 24);
  assert.ok(clampedMin[0].endSec >= MIN_BEAT_DURATION_SEC - 1e-4);
  assert.equal(clampedMin[0].endSec, clampedMin[1].startSec);

  const clampedMax = resizeAdjacentBeatBoundary(beats, 'b0', 5.99, MIN_BEAT_DURATION_SEC, 24);
  assert.ok(clampedMax[1].endSec - clampedMax[1].startSec >= MIN_BEAT_DURATION_SEC - 1e-4);

  // Move & resize accent marker cleanly within scene bounds
  const accents = [{ id: 'ac0', timeSec: 1.0, kind: 'cam_shake' as const, durationSec: 0.36 }];
  const movedAcc = moveAccentMarkerTime(accents, 'ac0', 12.0, 6.0, 24);
  assert.ok(movedAcc[0].timeSec <= 5.96 && movedAcc[0].timeSec >= 5.9, `got ${movedAcc[0].timeSec}`);
  const resizedAcc = resizeAccentMarkerDuration(accents, 'ac0', 0.02, 0.08, 2.0, 24);
  assert.ok(resizedAcc[0].durationSec >= 0.08, `clamps min accent duration (${resizedAcc[0].durationSec})`);

  // Ruler density increases smoothly when zooming in
  const ruler1x = computeTimelineRulerTicks(20, 1);
  const ruler6x = computeTimelineRulerTicks(20, 6);
  assert.ok(ruler6x.majorStepSec < ruler1x.majorStepSec, '6x zoom produces finer ruler steps than 1x');
  assert.ok(ruler6x.ticks.length > ruler1x.ticks.length);
});

test('(p) playback loop bounds and zoomed timeline auto-follow behave cleanly', () => {
  const offBounds = resolvePlaybackLoopBounds('off', 12, { startSec: 2, endSec: 5 });
  assert.deepEqual(offBounds, { startSec: 0, endSec: 12, isLooped: false });

  const sceneBounds = resolvePlaybackLoopBounds('scene', 12, { startSec: 2, endSec: 5 });
  assert.deepEqual(sceneBounds, { startSec: 0, endSec: 12, isLooped: true });

  const beatBounds = resolvePlaybackLoopBounds('beat', 12, { startSec: 2.5, endSec: 5.25 });
  assert.deepEqual(beatBounds, { startSec: 2.5, endSec: 5.25, isLooped: true });

  // No scroll needed when playhead sits comfortably inside viewport
  assert.equal(computeTimelineFollowScrollLeft(0.25, 2000, 1000, 100), null);
  // Scrolls forward when playhead moves past right safe margin
  const followRight = computeTimelineFollowScrollLeft(0.5, 2000, 1000, 0);
  assert.equal(followRight, 750);
  // Clamps cleanly to 0 when scrolling back near the start
  const followLeft = computeTimelineFollowScrollLeft(0.05, 2000, 1000, 800);
  assert.equal(followLeft, 0);
});

test('(q) reference comparison helpers format values/deltas, compute tick fractions, and detect missing face slots on back views', () => {
  assert.equal(formatComparisonValue(14, 'px', 1), '+14.0 px');
  assert.equal(formatComparisonValue(-3.5, '°', 1), '-3.5°');
  assert.equal(formatComparisonValue(92.4, '%', 1), '92.4%');
  assert.equal(formatComparisonDelta(14, 14, 'px', 1), 'Igual');
  assert.equal(formatComparisonDelta(11, 14, 'px', 1), 'Δ -3.0 px');
  assert.equal(formatComparisonDelta(102, 98, '%', 0), 'Δ +4%');

  assert.equal(computeRefTickFraction(0, -60, 60), 0.5);
  assert.equal(computeRefTickFraction(90, -60, 60), 1);
  assert.equal(computeRefTickFraction(null, -60, 60), null);

  const sampleBundle = makeTestBundle();
  assert.equal(isSlotPresentInView('eye', 'back34', sampleBundle.capabilities, sampleBundle), false);
  assert.equal(isSlotPresentInView('eye', 'fr', sampleBundle.capabilities, sampleBundle), true);
  assert.equal(isSlotPresentInView('headBase', 'back0', sampleBundle.capabilities, sampleBundle), true);
});

test('(r) native headBase pitch foreshortening writes directly to headBase.scaleY (bottom-center neck pivot) and propagates coherently to head children', () => {
  const rawBundle = makeTestBundle();
  const sampleBundle = {
    ...rawBundle,
    rigDefinition: {
      ...rawBundle.rigDefinition,
      hierarchyCompensation: 'socket_deltas_only' as const,
    },
  };
  const baseProfile = createNeutralPoseProfile();
  // Give frontHair an individual foreshortening override beforehand
  baseProfile.head3qPitch.plus1.frontHair = {
    ...baseProfile.head3qPitch.plus1.frontHair,
    scaleY: 0.9,
  };
  const headBaseGroup = resolveStudioGroups(sampleBundle.capabilities, 'q3').find(
    (g) => g.id === 'headFace' || (g.id as string) === 'headBase'
  );
  assert.ok(headBaseGroup);

  const slotSourceBounds = {
    headBase: { x: 400, y: 100, w: 200, h: 200 }, // bottom-center neck pivot Y = 300
    frontHair: { x: 390, y: 80, w: 220, h: 120 }, // center Y = 140
    faceGroup: { x: 430, y: 180, w: 140, h: 100 }, // center Y = 230
    farEar: { x: 380, y: 170, w: 40, h: 60 }, // center Y = 200
  };

  const updated = applyGroupDeltaToProfile(
    baseProfile,
    headBaseGroup,
    'q3',
    'pitch',
    'plus1',
    { scaleFactor: 0.85, bundle: sampleBundle, slotSourceBounds, targetSubGroup: 'headBase' },
    sampleBundle.capabilities
  );
  assert.equal(updated.head3qPitch.plus1.headBase.scaleY, 0.85);
  assert.equal(updated.head3qPitch.plus1.headBase.pivot9, 'bottom-center');
  assert.equal(updated.head3qPitch.plus1.headBase.editedManually, true);

  // Children scale proportionally around neckPivotY=300 without losing individual overrides
  assert.equal(updated.head3qPitch.plus1.frontHair.scaleY, 0.765); // 0.9 * 0.85
  assert.equal(updated.head3qPitch.plus1.frontHair.dy, 33); // pivot top-center (y=80): (300 + (80-300)*0.85) - 80 = +33
  assert.equal(updated.head3qPitch.plus1.faceGroup.scaleY, 0.85);
  assert.equal(updated.head3qPitch.plus1.faceGroup.dy, 10.5); // (300 + (230-300)*0.85) - 230 = +10.5
  assert.equal(updated.head3qPitch.plus1.farEar.scaleY, 0.85);
  assert.equal(updated.head3qPitch.plus1.farEar.dy, 15); // (300 + (200-300)*0.85) - 200 = +15

  // Reversing back to 100% restores headBase and children cleanly
  const reverted = applyGroupDeltaToProfile(
    updated,
    headBaseGroup,
    'q3',
    'pitch',
    'plus1',
    { scaleFactor: 1 / 0.85, bundle: sampleBundle, slotSourceBounds, targetSubGroup: 'headBase' },
    sampleBundle.capabilities
  );
  assert.equal(reverted.head3qPitch.plus1.headBase.scaleY, 1);
  assert.equal(reverted.head3qPitch.plus1.frontHair.scaleY, 0.9);
  assert.equal(reverted.head3qPitch.plus1.frontHair.dy, 0);
  assert.equal(reverted.head3qPitch.plus1.faceGroup.dy, 0);

  // Yaw also propagates headBase foreshortening to children around skull center X
  const yawBounds = {
    headBase: { x: 400, y: 100, w: 200, h: 200 }, // center X = 500
    frontHair: { x: 390, y: 80, w: 220, h: 120 }, // center X = 500 -> dx = 0
    faceGroup: { x: 450, y: 180, w: 120, h: 100 }, // center X = 510
    farEar: { x: 380, y: 170, w: 40, h: 60 }, // pivot middle-right X = 420
  };
  const yawUpdated = applyGroupDeltaToProfile(
    baseProfile,
    headBaseGroup,
    'q3',
    'yaw',
    'plus1',
    { scaleFactor: 0.9, bundle: sampleBundle, slotSourceBounds: yawBounds, targetSubGroup: 'headBase' },
    sampleBundle.capabilities
  );
  assert.equal(yawUpdated.head3qYaw.plus1.headBase.scaleX, 0.9);
  assert.equal(yawUpdated.head3qYaw.plus1.headBase.pivot9, 'bottom-center');
  assert.equal(yawUpdated.head3qYaw.plus1.farEar.scaleX, 0.9);
  assert.equal(yawUpdated.head3qYaw.plus1.farEar.dx, 8); // pivot middle-right (x=420): (500 + (420-500)*0.9) - 420 = +8
  assert.equal(yawUpdated.head3qYaw.plus1.faceGroup.scaleX, 0.9);
  assert.equal(yawUpdated.head3qYaw.plus1.faceGroup.dx, -1); // (500 + (510-500)*0.9) - 510 = -1

  // additive_from_bind rigs must NOT double-scale children (renderer inherits headBase live)
  const additiveBundle = {
    ...sampleBundle,
    rigDefinition: {
      ...sampleBundle.rigDefinition,
      hierarchyCompensation: 'additive_from_bind' as const,
    },
  };
  const additiveUpdated = applyGroupDeltaToProfile(
    baseProfile,
    headBaseGroup,
    'q3',
    'pitch',
    'plus1',
    { scaleFactor: 0.85, bundle: additiveBundle, slotSourceBounds, targetSubGroup: 'headBase' },
    additiveBundle.capabilities
  );
  assert.equal(additiveUpdated.head3qPitch.plus1.headBase.scaleY, 0.85);
  assert.equal(additiveUpdated.head3qPitch.plus1.frontHair.scaleY, 0.9);
  assert.equal(additiveUpdated.head3qPitch.plus1.faceGroup.scaleY, 1);

  // Perpendicular axis, opposite extreme, neck, torso, and legs stay completely untouched
  assert.equal(updated.head3qPitch.minus1.headBase.scaleY, 1);
  assert.equal(updated.head3qPitch.plus1.neck.scaleY, 1);
  assert.equal(updated.head3qYaw.plus1.headBase.scaleX, 1);
  assert.equal(updated.bodyPitch?.plus1.torso.scaleY ?? 1, 1);
  assert.equal(updated.bodyPitch?.plus1.legs.scaleY ?? 1, 1);
});




