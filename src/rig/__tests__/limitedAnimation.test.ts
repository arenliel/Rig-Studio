import test from 'node:test';
import assert from 'node:assert/strict';
import {
  accumulateHairSecondaryEvents,
  BASE_SCENE_FPS,
  computeArmSmearOverride,
  computeChannelTimes,
  DEFAULT_LIMITED_CADENCE,
  findIntermediateArmPose,
  listBridgePosePairsForCapabilities,
  MAX_HAIR_IMPULSE_DY,
  MAX_HAIR_IMPULSE_YAW,
  normalizePhonemesForLimited,
  resolveBridgePoseForTransition,
  resolveChannelCadenceTable,
  resolveSceneAnimationStyle,
  resolveViewTransitionTiming,
} from '../limitedAnimation';
import {
  createDefaultSceneProject,
  DEFAULT_GESTURES,
  evaluateSceneFrame,
  type SceneProject,
} from '../sceneDirector';
import { buildAiContextPackage, validateSceneAgainstRig } from '../sceneSchema';
import {
  buildRigBundleFromRaw,
  createFlexibleRigDefinition,
  type RawLayerEntry,
} from '../rigLoader';
import type { DiscoveredArmPose, RigAssetBundle, RigDefinition } from '../../types/rig';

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

