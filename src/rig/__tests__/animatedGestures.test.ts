import test from 'node:test';
import assert from 'node:assert/strict';
import {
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
