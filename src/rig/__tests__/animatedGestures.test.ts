import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAnimatedGestureKeyframeFromExpression,
  DEFAULT_ANIMATED_GESTURES,
  evaluateAnimatedGestureFrame,
  filterSupportedAnimatedGestures,
  getAnimatedGestureDurationSec,
  isAnimatedGestureSupportedByRig,
  MAX_ANIMATED_GESTURE_KEYFRAMES,
  validateAndNormalizeAnimatedGesture,
} from '../animatedGestures';
import { DEFAULT_EXPRESSION } from '../defaultProfiles';
import {
  createDefaultSceneProject,
  DEFAULT_GESTURES,
  evaluateSceneFrame,
} from '../sceneDirector';
import { buildAiContextPackage } from '../sceneSchema';
import {
  buildRigBundleFromRaw,
  createFlexibleRigDefinition,
  type RawLayerEntry,
} from '../rigLoader';
import type { DiscoveredArmPose, RigAssetBundle } from '../../types/rig';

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
  intent?: DiscoveredArmPose['intent']
): DiscoveredArmPose {
  return {
    id,
    side,
    pass,
    label,
    layerPaths: [`Shared/Arm-${side}-${pass}/${id}`],
    isExtra: false,
    intent,
  };
}

function makeRigBundle(opts: { separatePupils: boolean; hasArmLadder45?: boolean }): RigAssetBundle {
  const rawPaths = [
    'View-Front/Head-Base',
    'View-3Q/Head-Base',
    'Shared/Torso/Color',
    'Shared/Brow-Left/Neutral',
    'Shared/Brow-Right/Neutral',
    'Shared/Mouth/Resting/Neutral',
    'Shared/Mouth/Resting/Smile',
    'Shared/Mouth/Resting/Wide-Smile',
    'Shared/Mouth/Chart-Neutral/A',
    'Shared/Mouth/Chart-Smirk/A',
    'Shared/Mouth/Chart-Wide-Open/A',
  ];

  if (opts.separatePupils) {
    rawPaths.push(
      'Shared/Eye-Left/Open/Base',
      'Shared/Eye-Left/Open/Eyelids',
      'Shared/Eye-Left/Open/Pupils',
      'Shared/Eye-Right/Open/Base',
      'Shared/Eye-Right/Open/Eyelids',
      'Shared/Eye-Right/Open/Pupils',
      'Shared/Eye-Left/Upper-Closed',
      'Shared/Eye-Right/Upper-Closed',
      'Shared/Eye-Left/Tight-Closed',
      'Shared/Eye-Right/Tight-Closed',
      'Shared/Eye-Left/Lower-Lifted',
      'Shared/Eye-Right/Lower-Lifted',
      'Shared/Eye-Left/Narrowed',
      'Shared/Eye-Right/Narrowed'
    );
  } else {
    rawPaths.push(
      'Shared/Eye-Left/Open',
      'Shared/Eye-Right/Open',
      'Shared/Eye-Left/Upper-Closed',
      'Shared/Eye-Right/Upper-Closed',
      'Shared/Eye-Left/Tight-Closed',
      'Shared/Eye-Right/Tight-Closed',
      'Shared/Eye-Left/Lower-Lifted',
      'Shared/Eye-Right/Lower-Lifted',
      'Shared/Eye-Left/Narrowed',
      'Shared/Eye-Right/Narrowed'
    );
  }

  const rawLayers: Record<string, RawLayerEntry> = {};
  const images: Record<string, HTMLCanvasElement> = {};
  rawPaths.forEach((p, idx) => {
    rawLayers[p] = makeLayer(p, idx + 1);
    images[p] = fakeImage;
  });

  const def = createFlexibleRigDefinition('ag_test', 'AG Test', {
    eyesLeftFolder: 'Shared/Eye-Left',
    eyesRightFolder: 'Shared/Eye-Right',
    browsLeftFolder: 'Shared/Brow-Left',
    browsRightFolder: 'Shared/Brow-Right',
    mouthFolder: 'Shared/Mouth',
  });

  const bundle = buildRigBundleFromRaw(
    'ag_test.psd',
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

  bundle.capabilities.armPosesRight = opts.hasArmLadder45
    ? [
        makeArmPose('B.0deg', '0° Reposo', 'Behind', 'Right', 'rest'),
        makeArmPose('B.45deg', '45° Palma', 'Behind', 'Right', 'palm'),
        makeArmPose('B.75deg', '75° Señalar', 'Behind', 'Right', 'point'),
      ]
    : [makeArmPose('B.0deg', '0° Reposo', 'Behind', 'Right', 'rest')];
  bundle.capabilities.armPosesLeft = [
    makeArmPose('F.0deg', '0° Reposo', 'Front', 'Left', 'rest'),
  ];

  return bundle;
}

test('built-in library includes risa and giro_ojos; strict gate hides giro_ojos when pupils are not separate', () => {
  const withPupils = makeRigBundle({ separatePupils: true, hasArmLadder45: true });
  const withoutPupils = makeRigBundle({ separatePupils: false, hasArmLadder45: false });

  assert.equal(withPupils.capabilities.hasSeparatePupils, true);
  assert.equal(withoutPupils.capabilities.hasSeparatePupils, false);

  const idsWith = filterSupportedAnimatedGestures(
    DEFAULT_ANIMATED_GESTURES,
    withPupils.capabilities,
    withPupils.nodes
  ).map((p) => p.id);
  assert.ok(idsWith.includes('risa'));
  assert.ok(idsWith.includes('giro_ojos'));
  assert.ok(idsWith.includes('alzar_brazo_smear'));

  const idsWithout = filterSupportedAnimatedGestures(
    DEFAULT_ANIMATED_GESTURES,
    withoutPupils.capabilities,
    withoutPupils.nodes
  ).map((p) => p.id);
  assert.ok(idsWithout.includes('risa'), 'risa should stay available without separate pupils');
  assert.equal(idsWithout.includes('giro_ojos'), false, 'giro_ojos MUST be hidden without separate pupils');
  assert.equal(idsWithout.includes('alzar_brazo_smear'), false, 'arm smear MUST be hidden without 0->45->75 ladder');
});

test('SceneDirector evaluates risa through unified evaluator, overrides mouth, and pauses auto-blink', () => {
  const bundle = makeRigBundle({ separatePupils: true, hasArmLadder45: true });
  const risa = DEFAULT_ANIMATED_GESTURES.find((g) => g.id === 'risa')!;
  const scene = createDefaultSceneProject();
  scene.durationSec = 4;
  scene.enableAutoBlink = true;
  scene.viewBeats = [
    {
      id: 'vb1',
      startSec: 0,
      endSec: 4,
      ang: 'q3',
      flipX: false,
      framing: 'bust',
      transition: 'cut',
      transitionFrames: 4,
    },
  ];
  scene.gestureBeats = [
    {
      id: 'gb1',
      startSec: 0,
      endSec: 4,
      gestureId: DEFAULT_GESTURES[0].id,
      entryDynamic: 'smooth',
    },
  ];
  scene.accents = [
    {
      id: 'ac_blink',
      timeSec: 0.12,
      kind: 'blink',
      durationSec: 0.16,
    },
    {
      id: 'ac_risa',
      timeSec: 0.0,
      kind: 'animated_gesture',
      gesturePresetId: 'risa',
      repeatCount: 2,
      durationSec: getAnimatedGestureDurationSec(risa, 2),
    },
  ];

  // During risa (0.14s = frame ~3), eyes should be Tight-Closed (from risa), NOT normal blink Closed
  const frame = evaluateSceneFrame(
    scene,
    0.14,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition,
    DEFAULT_ANIMATED_GESTURES
  );
  assert.equal(frame.expr.eyeR, 'Tight-Closed');
  assert.equal(frame.expr.mouthMode, 'rest');
  assert.ok(frame.transitionNote.includes('Risa'), `expected transitionNote to mention Risa, got "${frame.transitionNote}"`);
});

test('evaluateAnimatedGestureFrame mirrors horizontal deltas on flipX and honors silence_only mouth mode', () => {
  const bundle = makeRigBundle({ separatePupils: true });
  const giro = DEFAULT_ANIMATED_GESTURES.find((g) => g.id === 'giro_ojos')!;

  const normal = evaluateAnimatedGestureFrame({
    preset: giro,
    elapsedSec: 5 / 24,
    baseExpr: { ...DEFAULT_EXPRESSION, ang: 'q3', flipX: false },
    capabilities: bundle.capabilities,
    animationStyle: 'limitada',
    view: 'q3',
    flipX: false,
  });
  const flipped = evaluateAnimatedGestureFrame({
    preset: giro,
    elapsedSec: 5 / 24,
    baseExpr: { ...DEFAULT_EXPRESSION, ang: 'q3', flipX: true },
    capabilities: bundle.capabilities,
    animationStyle: 'limitada',
    view: 'q3',
    flipX: true,
  });
  assert.ok(normal.deltas.gx > 0);
  assert.equal(flipped.deltas.gx, -normal.deltas.gx);
  assert.equal(flipped.deltas.headYaw, -normal.deltas.headYaw);

  const customSilence = {
    ...DEFAULT_ANIMATED_GESTURES[0],
    id: 'test_silence',
    mouthMode: 'silence_only' as const,
  };
  const speakingRes = evaluateAnimatedGestureFrame({
    preset: customSilence,
    elapsedSec: 0.05,
    baseExpr: DEFAULT_EXPRESSION,
    capabilities: bundle.capabilities,
    animationStyle: 'limitada',
    isSpeaking: true,
  });
  const silentRes = evaluateAnimatedGestureFrame({
    preset: customSilence,
    elapsedSec: 0.05,
    baseExpr: DEFAULT_EXPRESSION,
    capabilities: bundle.capabilities,
    animationStyle: 'limitada',
    isSpeaking: false,
  });
  assert.equal(speakingRes.claimedMouth, false);
  assert.equal(silentRes.claimedMouth, true);
});

test('validateAndNormalizeAnimatedGesture strips pupil deltas on flat-eye rigs and caps keyframes at 8', () => {
  const flatBundle = makeRigBundle({ separatePupils: false });
  const payload = {
    name: 'Ojos locos',
    category: 'Reacción',
    description: 'Prueba',
    channels: ['eyes', 'headBody'],
    mouthMode: 'none',
    exitMode: 'return_to_base',
    loopable: false,
    keyframes: Array.from({ length: 10 }, (_, i) => ({
      label: `P${i}`,
      durationFrames: 4,
      transition: 'hold',
      gxDelta: 8,
      headYawDelta: 2, // out of range -> should clamp to 1
    })),
  };

  const res = validateAndNormalizeAnimatedGesture(payload, flatBundle);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.preset.keyframes.length, MAX_ANIMATED_GESTURE_KEYFRAMES);
  assert.equal(res.preset.keyframes[0].headYawDelta, 1);
  assert.equal(res.preset.keyframes[0].gxDelta, undefined);
  assert.ok(res.notices.some((n) => n.toLowerCase().includes('pupila')));
  assert.equal(
    isAnimatedGestureSupportedByRig(res.preset, flatBundle.capabilities, flatBundle.nodes),
    true
  );
});

test('AI scene context exposes only supported animatedGesturesCatalog entries', () => {
  const noPupilBundle = makeRigBundle({ separatePupils: false });
  const scene = createDefaultSceneProject();
  const ctx = buildAiContextPackage(scene, noPupilBundle, DEFAULT_GESTURES, true, DEFAULT_ANIMATED_GESTURES);
  const catalogIds = ctx.animatedGesturesCatalog.map((c) => c.id);
  assert.ok(catalogIds.includes('risa'));
  assert.equal(catalogIds.includes('giro_ojos'), false);
});

test('Task 4: evaluateAnimatedGestureFrame respects configured channel cadence and scene personalizada cadence', () => {
  const bundle = makeRigBundle({ separatePupils: true });
  const risa = DEFAULT_ANIMATED_GESTURES.find((g) => g.id === 'risa')!;

  // Keyframe 0 lasts 2f, Keyframe 1 lasts 4f. At frame 2 (2/24s):
  // - with cadence 2, evalFrame = 2 -> kfIndex 1
  // - with cadence 3, quantizeFrame(2, 3, 0) = 0 -> kfIndex 0
  const atCad2 = evaluateAnimatedGestureFrame({
    preset: risa,
    elapsedSec: 2 / 24,
    baseExpr: DEFAULT_EXPRESSION,
    capabilities: bundle.capabilities,
    animationStyle: 'limitada',
    cadenceConfig: { cadence: 2, phase: 0 },
  });
  const atCad3 = evaluateAnimatedGestureFrame({
    preset: risa,
    elapsedSec: 2 / 24,
    baseExpr: DEFAULT_EXPRESSION,
    capabilities: bundle.capabilities,
    animationStyle: 'limitada',
    cadenceConfig: { cadence: 3, phase: 0 },
  });
  assert.equal(atCad2.keyframeIndex, 1);
  assert.equal(atCad3.keyframeIndex, 0);

  // At frame 3 (3/24s) inside SceneDirector personalizada with cabeza cadence 3:
  // tCabeza = 3/24 -> dt = 3/24 -> must NOT be forced back to frame 2!
  const scene = createDefaultSceneProject();
  scene.animationStyle = 'personalizada';
  scene.channelCadence = {
    ...scene.channelCadence,
    cabeza: { cadence: 3, phase: 0 },
  };
  scene.viewBeats = [
    {
      id: 'vb1',
      startSec: 0,
      endSec: 4,
      ang: 'q3',
      flipX: false,
      framing: 'bust',
      transition: 'cut',
      transitionFrames: 4,
    },
  ];
  scene.gestureBeats = [
    {
      id: 'gb1',
      startSec: 0,
      endSec: 4,
      gestureId: DEFAULT_GESTURES[0].id,
      entryDynamic: 'smooth',
    },
  ];
  scene.accents = [
    {
      id: 'ac_risa',
      timeSec: 0,
      kind: 'animated_gesture',
      gesturePresetId: 'risa',
      repeatCount: 1,
      durationSec: getAnimatedGestureDurationSec(risa, 1),
    },
  ];
  const atFrame2 = evaluateSceneFrame(scene, 2 / 24, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition, DEFAULT_ANIMATED_GESTURES);
  const atFrame3 = evaluateSceneFrame(scene, 3 / 24, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition, DEFAULT_ANIMATED_GESTURES);
  // In personalizada 3s phase 0: frame 2 holds frame 0 (kf[0]), frame 3 steps to kf[1] (Tight-Closed)
  assert.notEqual(atFrame2.expr.eyeR, 'Tight-Closed');
  assert.equal(atFrame3.expr.eyeR, 'Tight-Closed');
});

test('Task 7: updateAnimatedGestureAccent updates timeSec and repeatCount (recomputing duration) while leaving non-animated markers untouched', async () => {
  const { updateAnimatedGestureAccent } = await import('../sceneDirector');
  const risa = DEFAULT_ANIMATED_GESTURES.find((g) => g.id === 'risa')!;
  const singleSec = getAnimatedGestureDurationSec(risa, 1);

  const initialAccents = [
    {
      id: 'ac_blink',
      timeSec: 0.5,
      kind: 'blink' as const,
      durationSec: 0.16,
    },
    {
      id: 'ac_risa',
      timeSec: 1.0,
      kind: 'animated_gesture' as const,
      gesturePresetId: 'risa',
      repeatCount: 1,
      durationSec: singleSec,
    },
  ];

  // Update timeSec & repeatCount on ac_risa (clamped to maxDurationSec=4)
  const updated = updateAnimatedGestureAccent(
    initialAccents,
    'ac_risa',
    { timeSec: 2.25, repeatCount: 3 },
    4,
    DEFAULT_ANIMATED_GESTURES
  );
  const editedRisa = updated.find((a) => a.id === 'ac_risa')!;
  assert.equal(editedRisa.timeSec, 2.25);
  assert.equal(editedRisa.repeatCount, 3);
  assert.equal(editedRisa.durationSec, getAnimatedGestureDurationSec(risa, 3));

  // Clamp out-of-range values
  const clamped = updateAnimatedGestureAccent(
    updated,
    'ac_risa',
    { timeSec: 99, repeatCount: 12 },
    4,
    DEFAULT_ANIMATED_GESTURES
  );
  const clampedRisa = clamped.find((a) => a.id === 'ac_risa')!;
  assert.equal(clampedRisa.timeSec, 4);
  assert.equal(clampedRisa.repeatCount, 6);
  assert.equal(clampedRisa.durationSec, getAnimatedGestureDurationSec(risa, 6));

  // Non-animated_gesture markers must remain unchanged even if targeted
  const untouched = updateAnimatedGestureAccent(
    clamped,
    'ac_blink',
    { timeSec: 3.0, repeatCount: 4 },
    4,
    DEFAULT_ANIMATED_GESTURES
  );
  assert.deepEqual(untouched.find((a) => a.id === 'ac_blink'), initialAccents[0]);
});

test('Task 9: buildAnimatedGestureKeyframeFromExpression captures eyes, brows, mouth, arms, turns, and duration/transition options', () => {
  const bundle = makeRigBundle({ separatePupils: true, hasArmLadder45: true });
  const studioExpr = {
    ...DEFAULT_EXPRESSION,
    ang: 'q3' as const,
    flipX: true,
    yaw: -0.6,
    pitch: 0.25,
    headRoll: 0.5,
    bodyTurn: -0.4,
    bodyRoll: -0.3,
    eyeR: 'Lower-Lifted' as const,
    eyeL: 'Narrowed' as const,
    pupR: 'Thin-Pupils' as const,
    gx: -3,
    gy: 1.5,
    browR: 'Up' as const,
    browL: 'Up' as const,
    browRy: -6,
    mouthMode: 'rest' as const,
    rest: 'Smile',
    armR: 'B.75deg' as const,
    armL: 'F.0deg' as const,
  };

  const cap = buildAnimatedGestureKeyframeFromExpression(
    studioExpr,
    bundle.capabilities,
    bundle.nodes,
    {
      label: 'Reacción capturada',
      durationFrames: 8,
      transition: 'bounce',
      rigDefinition: bundle.rigDefinition,
    }
  );

  assert.equal(cap.previewAng, 'q3');
  assert.equal(cap.previewFlipX, true);
  assert.equal(cap.keyframe.label, 'Reacción capturada');
  assert.equal(cap.keyframe.durationFrames, 8);
  assert.equal(cap.keyframe.transition, 'bounce');
  // flipX=true normalizes yaw/bodyTurn/gx signs relative to base orientation
  assert.equal(cap.keyframe.headYawDelta, 0.6);
  assert.equal(cap.keyframe.headPitchDelta, 0.25);
  assert.equal(cap.keyframe.bodyTurnDelta, 0.4);
  // roll preserves character-right sign
  assert.equal(cap.keyframe.headRollDelta, 0.5);
  assert.equal(cap.keyframe.bodyRollDelta, -0.3);
  assert.equal(cap.keyframe.eyeR, 'Lower-Lifted');
  assert.equal(cap.keyframe.eyeL, 'Narrowed');
  assert.equal(cap.keyframe.pupR, 'Thin-Pupils');
  assert.equal(cap.keyframe.gxDelta, 3);
  assert.equal(cap.keyframe.gyDelta, 1.5);
  assert.equal(cap.keyframe.browRyDelta, -6);
  assert.equal(cap.keyframe.restMouth, 'Smile');
  assert.equal(cap.keyframe.armIntentR, 'point');
  assert.equal(cap.keyframe.armIntentL, 'rest');
  assert.ok(cap.suggestedChannels.includes('headBody'));
  assert.ok(cap.suggestedChannels.includes('eyes'));
  assert.ok(cap.suggestedChannels.includes('brows'));
  assert.ok(cap.suggestedChannels.includes('mouth'));
  assert.ok(cap.suggestedChannels.includes('arms'));
});


