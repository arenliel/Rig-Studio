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
  type SceneProject,
} from '../sceneDirector';
import { buildAiContextPackage, normalizeDirectionForRig } from '../sceneSchema';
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

test('caminar_ciclo provides a symmetric 8-pose loopable upper-body walk cycle compatible with lip-sync', () => {
  const walk = DEFAULT_ANIMATED_GESTURES.find((g) => g.id === 'caminar_ciclo');
  assert.ok(walk, 'caminar_ciclo preset must exist');
  assert.equal(walk.category, 'Ciclo');
  assert.equal(walk.loopable, true);
  assert.equal(walk.mouthMode, 'none');
  assert.deepEqual(walk.channels, ['headBody']);
  assert.equal(walk.keyframes.length, 8);

  // Symmetric Left/Right contact, down, passing, and high poses
  const downL = walk.keyframes[1];
  const upL = walk.keyframes[3];
  const downR = walk.keyframes[5];
  const upR = walk.keyframes[7];
  assert.equal(downL.bodyDy, downR.bodyDy);
  assert.equal(upL.bodyDy, upR.bodyDy);
  assert.ok((downL.bodyDy ?? 0) > 0 && (upL.bodyDy ?? 0) < 0);
  assert.equal(walk.keyframes[0].bodyTurnDelta, -(walk.keyframes[4].bodyTurnDelta ?? 0));
  assert.equal(downL.bodyRollDelta, -(downR.bodyRollDelta ?? 0));

  // Total 2-step cycle duration is 28 frames (~1.17s at 24fps)
  const totalSec = getAnimatedGestureDurationSec(walk, 1);
  assert.ok(totalSec > 1.0 && totalSec < 1.35);

  // Supported even on minimal rigs without separate pupils
  const minimalBundle = makeRigBundle({ separatePupils: false, hasArmLadder45: false });
  assert.equal(isAnimatedGestureSupportedByRig(walk, minimalBundle.capabilities), true);
  const ctx = buildAiContextPackage(
    createDefaultSceneProject(),
    minimalBundle,
    DEFAULT_GESTURES,
    true,
    DEFAULT_ANIMATED_GESTURES
  );
  assert.ok(ctx.animatedGesturesCatalog.some((g) => g.id === 'caminar_ciclo'));

  // AI JSON schema allows animated_gesture accents with caminar_ciclo presetId
  const accentsProp = (
    ctx.outputJsonSchema.properties as Record<
      string,
      { items?: { properties?: Record<string, { enum?: string[] }> } }
    >
  ).accents;
  assert.ok(accentsProp?.items?.properties?.kind?.enum?.includes('animated_gesture'));
  assert.ok(accentsProp?.items?.properties?.gesturePresetId?.enum?.includes('caminar_ciclo'));

  // normalizeDirectionForRig preserves valid animated_gesture accents and drops empty ones
  const normalized = normalizeDirectionForRig(
    {
      schemaVersion: '1.0',
      summary: 'Caminata',
      viewBeats: [],
      gestureBeats: [],
      accents: [
        {
          id: 'ac_walk',
          timeSec: 0.2,
          kind: 'animated_gesture',
          gesturePresetId: 'caminar_ciclo',
          repeatCount: 8,
          durationSec: 3.5,
        },
        {
          id: 'ac_broken',
          timeSec: 1.0,
          kind: 'animated_gesture',
          durationSec: 1.0,
        },
      ],
      suggestions: [],
    },
    minimalBundle,
    DEFAULT_GESTURES,
    5
  );
  assert.equal(normalized.accents.length, 1);
  assert.equal(normalized.accents[0].gesturePresetId, 'caminar_ciclo');
  assert.equal(normalized.accents[0].repeatCount, 6);

  // Runtime evaluation yields opposing shoulder sway and vertical bob across steps
  const downLeft = evaluateAnimatedGestureFrame({
    preset: walk,
    elapsedSec: 5 / 24,
    baseExpr: DEFAULT_EXPRESSION,
    capabilities: minimalBundle.capabilities,
    animationStyle: 'limitada',
    isSpeaking: false,
  });
  const upLeft = evaluateAnimatedGestureFrame({
    preset: walk,
    elapsedSec: 12 / 24,
    baseExpr: DEFAULT_EXPRESSION,
    capabilities: minimalBundle.capabilities,
    animationStyle: 'limitada',
    isSpeaking: false,
  });
  const downRight = evaluateAnimatedGestureFrame({
    preset: walk,
    elapsedSec: 19 / 24,
    baseExpr: DEFAULT_EXPRESSION,
    capabilities: minimalBundle.capabilities,
    animationStyle: 'limitada',
    isSpeaking: false,
  });
  assert.ok(downLeft.deltas.bodyDy > 0, 'Down pose should lower torso');
  assert.ok(upLeft.deltas.bodyDy < 0, 'High pose should lift torso');
  assert.ok(downLeft.deltas.bodyTurn * downRight.deltas.bodyTurn < 0, 'Shoulders counter-rotate per step');
  assert.ok(downLeft.deltas.bodyRoll * downRight.deltas.bodyRoll < 0, 'Shoulders tilt oppositely per step');
});

test('vlog stage blocking transitions interpolate corner peeks and layer caminar_ciclo when walking', () => {
  const bundle = makeRigBundle({ separatePupils: false, hasArmLadder45: false });
  const scene = createDefaultSceneProject();
  scene.durationSec = 4;
  scene.enableAutoBlink = false;
  scene.viewBeats = [
    {
      id: 'vb_walk',
      startSec: 0,
      endSec: 4,
      ang: 'q3',
      flipX: false,
      framing: 'bust',
      transition: 'cut',
      transitionFrames: 4,
      stageFrom: 'corner_bl',
      stageTo: 'center',
      stageMoveStyle: 'walk',
      stageMoveDurationSec: 2,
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
  scene.accents = [];

  const start = evaluateSceneFrame(scene, 0.0, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition, DEFAULT_ANIMATED_GESTURES);
  const mid = evaluateSceneFrame(scene, 0.5, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition, DEFAULT_ANIMATED_GESTURES);
  const settled = evaluateSceneFrame(scene, 2.5, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition, DEFAULT_ANIMATED_GESTURES);

  // Corner bottom-left starts left/down (normalized viewport fractions) and scaled smaller than center
  assert.ok((start.expr.stageOffsetX ?? 0) < -0.25, `expected corner_bl X < -0.25, got ${start.expr.stageOffsetX}`);
  assert.ok((start.expr.stageOffsetY ?? 0) > 0.15, `expected corner_bl Y > 0.15, got ${start.expr.stageOffsetY}`);
  assert.ok((start.expr.stageScale ?? 1) < 0.95, `expected corner_bl scale < 0.95, got ${start.expr.stageScale}`);

  // Mid-walk interpolates toward center AND layers upper-body walk motion
  assert.ok((mid.expr.stageOffsetX ?? 0) > (start.expr.stageOffsetX ?? 0));
  assert.ok((mid.expr.stageOffsetY ?? 0) < (start.expr.stageOffsetY ?? 0));
  assert.ok(
    Math.abs(mid.expr.bodyDy ?? 0) > 0 ||
      Math.abs(mid.expr.bodyTurn ?? 0) > 0 ||
      Math.abs(mid.expr.bodyRoll ?? 0) > 0,
    'Walking stage move should layer caminar_ciclo torso motion'
  );

  // Settled at center after stageMoveDurationSec
  assert.ok(Math.abs(settled.expr.stageOffsetX ?? 0) < 0.01);
  assert.ok(Math.abs(settled.expr.stageOffsetY ?? 0) < 0.01);
  assert.ok(Math.abs((settled.expr.stageScale ?? 1) - 1) < 0.01);
});

test('vlog accents evaluate cam_shake, cam_shake_heavy, jump_pop, and cam_zoom_pop cleanly', () => {
  const bundle = makeRigBundle({ separatePupils: false, hasArmLadder45: false });
  const baseScene = createDefaultSceneProject();
  baseScene.durationSec = 4;
  baseScene.enableAutoBlink = false;
  baseScene.viewBeats = [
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
  baseScene.gestureBeats = [
    {
      id: 'gb1',
      startSec: 0,
      endSec: 4,
      gestureId: DEFAULT_GESTURES[0].id,
      entryDynamic: 'smooth',
    },
  ];

  // Heavy shake produces impactFlash near start and shakes camera
  const heavyScene = {
    ...baseScene,
    accents: [{ id: 'a1', timeSec: 1.0, kind: 'cam_shake_heavy' as const, durationSec: 0.55 }],
  };
  const heavyHit = evaluateSceneFrame(heavyScene, 1.02, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition, DEFAULT_ANIMATED_GESTURES);
  assert.ok((heavyHit.expr.impactFlash ?? 0) > 0, 'cam_shake_heavy should trigger brief impactFlash');
  assert.ok(Math.abs(heavyHit.expr.camShakeX ?? 0) > 0 || Math.abs(heavyHit.expr.camShakeY ?? 0) > 0 || Math.abs(heavyHit.expr.camRollDeg ?? 0) > 0);

  // Light shake shakes without white flash, and fires immediately even in limitada mode on non-aligned timeSec
  const lightScene = {
    ...baseScene,
    animationStyle: 'limitada' as const,
    accents: [{ id: 'a2', timeSec: 1.01, kind: 'cam_shake' as const, durationSec: 0.36 }],
  };
  const lightHit = evaluateSceneFrame(lightScene, 1.01, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition, DEFAULT_ANIMATED_GESTURES);
  assert.equal(lightHit.expr.impactFlash ?? 0, 0);
  assert.ok(Math.abs(lightHit.expr.camShakeX ?? 0) > 15, `expected strong immediate shakeX in limitada, got ${lightHit.expr.camShakeX}`);
  assert.ok(Math.abs(lightHit.expr.camRollDeg ?? 0) > 0.5);

  // Jump pop raises character (negative stageOffsetY) at mid-arc
  const jumpScene = {
    ...baseScene,
    accents: [{ id: 'a3', timeSec: 1.0, kind: 'jump_pop' as const, durationSec: 0.62 }],
  };
  const jumpApex = evaluateSceneFrame(jumpScene, 1.31, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition, DEFAULT_ANIMATED_GESTURES);
  assert.ok((jumpApex.expr.stageOffsetY ?? 0) < -0.15, `expected normalized stageOffsetY < -0.15 at jump apex, got ${jumpApex.expr.stageOffsetY}`);

  // Camera zoom pop punches zoom in briefly
  const zoomScene = {
    ...baseScene,
    accents: [{ id: 'a4', timeSec: 1.0, kind: 'cam_zoom_pop' as const, durationSec: 0.38 }],
  };
  const zoomHit = evaluateSceneFrame(zoomScene, 1.08, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition, DEFAULT_ANIMATED_GESTURES);
  assert.ok((zoomHit.expr.camZoom ?? 1) > 1.05, `expected camZoom > 1.05 during cam_zoom_pop, got ${zoomHit.expr.camZoom}`);
});

test('AI schema exposes and normalizes vlog stage blocking and dynamic camera/jump accents', () => {
  const bundle = makeRigBundle({ separatePupils: false, hasArmLadder45: false });
  const ctx = buildAiContextPackage(
    createDefaultSceneProject(),
    bundle,
    DEFAULT_GESTURES,
    true,
    DEFAULT_ANIMATED_GESTURES
  );
  const props = ctx.outputJsonSchema.properties as Record<
    string,
    { items?: { properties?: Record<string, { enum?: string[] }> } }
  >;
  assert.ok(props.viewBeats?.items?.properties?.stageFrom?.enum?.includes('corner_bl'));
  assert.ok(props.viewBeats?.items?.properties?.stageTo?.enum?.includes('close_center'));
  assert.ok(props.viewBeats?.items?.properties?.stageMoveStyle?.enum?.includes('walk'));
  assert.ok(props.accents?.items?.properties?.kind?.enum?.includes('cam_shake_heavy'));
  assert.ok(props.accents?.items?.properties?.kind?.enum?.includes('jump_pop'));

  const normalized = normalizeDirectionForRig(
    {
      schemaVersion: '1.0',
      summary: 'Intro vlog',
      viewBeats: [
        {
          id: 'vb_vlog',
          startSec: 0,
          endSec: 4,
          ang: 'q3',
          flipX: false,
          framing: 'bust',
          transition: 'cut',
          transitionFrames: 4,
          stageFrom: 'offscreen_l',
          stageTo: 'center',
          stageMoveStyle: 'hop',
          stageMoveDurationSec: 99,
        },
        {
          id: 'vb_bad',
          startSec: 4,
          endSec: 6,
          ang: 'q3',
          flipX: false,
          framing: 'bust',
          transition: 'cut',
          transitionFrames: 4,
          stageFrom: 'invalid_spot' as never,
          stageMoveStyle: 'teleport' as never,
          stageMoveDurationSec: 0.01,
        },
      ],
      gestureBeats: [],
      accents: [
        { id: 'ac_hit', timeSec: 1.0, kind: 'cam_shake_heavy', durationSec: 1.5 },
        { id: 'ac_jump', timeSec: 2.0, kind: 'jump_pop', durationSec: 1.8 },
      ],
      suggestions: [],
    },
    bundle,
    DEFAULT_GESTURES,
    6
  );

  assert.equal(normalized.viewBeats[0].stageFrom, 'offscreen_l');
  assert.equal(normalized.viewBeats[0].stageTo, 'center');
  assert.equal(normalized.viewBeats[0].stageMoveStyle, 'hop');
  assert.equal(normalized.viewBeats[0].stageMoveDurationSec, 6);

  assert.equal(normalized.viewBeats[1].stageFrom, undefined);
  assert.equal(normalized.viewBeats[1].stageMoveStyle, undefined);
  assert.equal(normalized.viewBeats[1].stageMoveDurationSec, 0.18);

  assert.equal(normalized.accents[0].kind, 'cam_shake_heavy');
  assert.equal(normalized.accents[0].durationSec, 1.5);
  assert.equal(normalized.accents[1].kind, 'jump_pop');
  assert.equal(normalized.accents[1].durationSec, 1.8);
});

test('background parallax counter-shifts with overscan and PiP reaction frame fields propagate to runtime and AI schema', async () => {
  const { computeBackgroundParallaxTransform } = await import('../renderer');

  // Parallax shifts opposite camera shake and stage offset and adds overscan >= 1
  const none = computeBackgroundParallaxTransform({
    camShakeX: 15,
    camShakeY: -10,
    camZoom: 1.2,
    camRollDeg: 2,
    stageOffsetX: 0.4,
    stageOffsetY: 0.1,
    bgParallax: 0,
  });
  assert.equal(none.offsetXNorm, 0);
  assert.equal(none.offsetYNorm, 0);
  assert.equal(none.scaleMult, 1);

  const para = computeBackgroundParallaxTransform({
    camShakeX: 15,
    camShakeY: -10,
    camZoom: 1.2,
    camRollDeg: 2,
    stageOffsetX: 0.4,
    stageOffsetY: 0.1,
    bgParallax: 0.5,
  });
  assert.ok(para.offsetXNorm < 0, 'Parallax X must counter positive shake/stage shift');
  assert.ok(para.scaleMult > 1.05, 'Parallax must apply overscan to avoid border gaps');
  assert.ok(para.rollDeg < 0, 'Parallax roll must counter camera roll');

  // Even when bgParallax=0, camera shake/roll/zoom MUST still move the background with protective overscan
  const { computeBackgroundCompositionTransform } = await import('../renderer');
  const camBg = computeBackgroundCompositionTransform({
    camShakeX: 28,
    camShakeY: -16,
    camZoom: 1.0,
    camRollDeg: 2.2,
    stageOffsetX: 0,
    stageOffsetY: 0,
    bgParallax: 0,
  });
  assert.ok(camBg.offsetXNorm > 0.04, 'Background must shake in same camera direction when bgParallax=0');
  assert.ok(camBg.offsetYNorm < -0.02);
  assert.ok(camBg.rollDeg > 2);
  assert.ok(camBg.scaleMult > 1.08, 'Background must overscan during shake to prevent blank edges');

  // Scene evaluation carries ViewBeat pipMode, pipShape, and bgParallax override
  const bundle = makeRigBundle({ separatePupils: false, hasArmLadder45: false });
  const scene = createDefaultSceneProject();
  scene.background = {
    mode: 'color',
    color: '#0F172A',
    imageName: null,
    imageFit: 'cover',
    imageOpacity: 1,
    imageBlurPx: 0,
    imageScale: 1,
    imageOffsetX: 0,
    imageOffsetY: 0,
    parallaxStrength: 0.2,
  };
  scene.viewBeats = [
    {
      id: 'vb_pip',
      startSec: 0,
      endSec: 4,
      ang: 'q3',
      flipX: false,
      framing: 'bust',
      transition: 'cut',
      transitionFrames: 4,
      bgParallax: 0.65,
      pipMode: 'corner_br',
      pipShape: 'circle',
    },
    {
      id: 'vb_full',
      startSec: 4,
      endSec: 6,
      ang: 'q3',
      flipX: false,
      framing: 'bust',
      transition: 'cut',
      transitionFrames: 4,
    },
  ];
  scene.gestureBeats = [
    { id: 'gb1', startSec: 0, endSec: 6, gestureId: DEFAULT_GESTURES[0].id, entryDynamic: 'smooth' },
  ];

  const pipFrame = evaluateSceneFrame(scene, 1.0, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition, DEFAULT_ANIMATED_GESTURES);
  assert.equal(pipFrame.expr.pipMode, 'corner_br');
  assert.equal(pipFrame.expr.pipShape, 'circle');
  assert.equal(pipFrame.expr.bgParallax, 0.65);

  const fallbackFrame = evaluateSceneFrame(scene, 4.5, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition, DEFAULT_ANIMATED_GESTURES);
  assert.equal(fallbackFrame.expr.pipMode, 'none');
  assert.equal(fallbackFrame.expr.bgParallax, 0.2);

  // AI schema & normalization expose and clamp bgParallax, pipMode, and pipShape
  const ctx = buildAiContextPackage(scene, bundle, DEFAULT_GESTURES, true, DEFAULT_ANIMATED_GESTURES);
  const props = ctx.outputJsonSchema.properties as Record<
    string,
    { items?: { properties?: Record<string, { enum?: string[]; type?: string }> } }
  >;
  assert.equal(props.viewBeats?.items?.properties?.bgParallax?.type, 'number');
  assert.ok(props.viewBeats?.items?.properties?.pipMode?.enum?.includes('corner_br'));
  assert.ok(props.viewBeats?.items?.properties?.pipShape?.enum?.includes('circle'));

  const normalized = normalizeDirectionForRig(
    {
      schemaVersion: '1.0',
      summary: 'Reacción PiP',
      viewBeats: [
        {
          id: 'vb_ai_pip',
          startSec: 0,
          endSec: 4,
          ang: 'q3',
          flipX: false,
          framing: 'bust',
          transition: 'cut',
          transitionFrames: 4,
          bgParallax: 1.8,
          pipMode: 'corner_tl',
          pipShape: 'circle',
        },
        {
          id: 'vb_ai_bad',
          startSec: 4,
          endSec: 6,
          ang: 'q3',
          flipX: false,
          framing: 'bust',
          transition: 'cut',
          transitionFrames: 4,
          bgParallax: -0.5,
          pipMode: 'floating_middle' as never,
          pipShape: 'hexagon' as never,
        },
      ],
      gestureBeats: [],
      accents: [],
      suggestions: [],
    },
    bundle,
    DEFAULT_GESTURES,
    6
  );

  assert.equal(normalized.viewBeats[0].bgParallax, 1);
  assert.equal(normalized.viewBeats[0].pipMode, 'corner_tl');
  assert.equal(normalized.viewBeats[0].pipShape, 'circle');
  assert.equal(normalized.viewBeats[1].bgParallax, 0);
  assert.equal(normalized.viewBeats[1].pipMode, undefined);
  assert.equal(normalized.viewBeats[1].pipShape, undefined);
});

test('offscreen_t, drop gravity fall, and sudden pop appear/vanish work across free stage blocking', () => {
  const bundle = makeRigBundle({ separatePupils: false, hasArmLadder45: false });
  const ctx = buildAiContextPackage(
    createDefaultSceneProject(),
    bundle,
    DEFAULT_GESTURES,
    true,
    DEFAULT_ANIMATED_GESTURES
  );
  const props = ctx.outputJsonSchema.properties as Record<
    string,
    { items?: { properties?: Record<string, { enum?: string[] }> } }
  >;
  assert.ok(props.viewBeats?.items?.properties?.stageFrom?.enum?.includes('offscreen_t'));
  assert.ok(props.viewBeats?.items?.properties?.stageMoveStyle?.enum?.includes('drop'));
  assert.ok(props.viewBeats?.items?.properties?.stageMoveStyle?.enum?.includes('pop'));

  const scene: SceneProject = {
    ...createDefaultSceneProject(),
    name: 'Sky Drop & Pop',
    durationSec: 4,
    animationStyle: 'fluida',
    viewBeats: [
      {
        id: 'vb_hidden',
        startSec: 0,
        endSec: 1.0,
        ang: 'q3',
        flipX: false,
        framing: 'full',
        transition: 'cut',
        transitionFrames: 4,
        stageFrom: 'offscreen_t',
        stageTo: 'offscreen_t',
        stageMoveStyle: 'static',
      },
      {
        id: 'vb_drop',
        startSec: 1.0,
        endSec: 2.5,
        ang: 'q3',
        flipX: false,
        framing: 'full',
        transition: 'cut',
        transitionFrames: 4,
        stageFrom: 'offscreen_t',
        stageTo: 'center',
        stageMoveStyle: 'drop',
        stageMoveDurationSec: 0.6,
      },
      {
        id: 'vb_pop_vanish',
        startSec: 2.5,
        endSec: 4.0,
        ang: 'q3',
        flipX: false,
        framing: 'full',
        transition: 'cut',
        transitionFrames: 4,
        stageFrom: 'center',
        stageTo: 'offscreen_r',
        stageMoveStyle: 'pop',
        stageMoveDurationSec: 0.3,
      },
    ],
    gestureBeats: [
      { id: 'gb1', startSec: 0, endSec: 4, gestureId: DEFAULT_GESTURES[0].id },
    ],
    accents: [],
    enableHairLag: false,
    enableSquashStretch: true,
  };

  // Beat 1: completely offscreen above
  const fHidden = evaluateSceneFrame(scene, 0.4, DEFAULT_GESTURES, bundle.capabilities);
  assert.ok((fHidden.expr.stageOffsetY ?? 0) <= -2.4);

  // Beat 2: mid-drop descending and landing squash
  const fMidDrop = evaluateSceneFrame(scene, 1.25, DEFAULT_GESTURES, bundle.capabilities);
  assert.ok((fMidDrop.expr.stageOffsetY ?? 0) < -0.2 && (fMidDrop.expr.stageOffsetY ?? 0) > -2.6);
  const fLand = evaluateSceneFrame(scene, 1.5, DEFAULT_GESTURES, bundle.capabilities);
  assert.ok((fLand.expr.bodySquashX ?? 1) > 1.02, 'expected horizontal landing squash on drop impact');
  const fSettled = evaluateSceneFrame(scene, 2.0, DEFAULT_GESTURES, bundle.capabilities);
  assert.equal(fSettled.expr.stageOffsetY, 0);

  // Beat 3: pop vanish shrinks stageScale cleanly down to 0
  const fVanished = evaluateSceneFrame(scene, 2.9, DEFAULT_GESTURES, bundle.capabilities);
  assert.equal(fVanished.expr.stageScale, 0);
});


