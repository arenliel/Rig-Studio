import assert from 'node:assert/strict';
import test from 'node:test';
import {
  inferBodyPoseIdFromLegacyArms,
  resolveArmPoseForIntent,
  resolveArmPoseId,
} from '../armResolver';
import {
  buildRigBundleFromRaw,
  createFlexibleRigDefinition,
  type RawLayerEntry,
} from '../rigLoader';
import { suggestFullHeadPose } from '../rigSuggestions';
import { DEFAULT_GESTURES, gestureToExpressionPatch } from '../sceneDirector';
import {
  applyAutoRigWithProtection,
  applyRelativeTransformDelta,
  getOutlinerQuickGroupSlots,
} from '../studioEditHelpers';
import { NEUTRAL_TRANSFORM } from '../interpolation';
import type { HeadKeyMap, RigAssetBundle } from '../../types/rig';

const fakeImage = {} as unknown as HTMLCanvasElement;

function makeLayer(path: string, x = 100, y = 100, w = 200, h = 240, zIndex = 1): RawLayerEntry {
  const name = path.split('/').pop() || path;
  return { path, name, x, y, w, h, zIndex };
}

function buildTestBundle(): RigAssetBundle {
  const rawPaths = [
    'View-Front/Head-Base',
    'View-Front/Front-Hair',
    'View-Front/Middle-Lock',
    'View-Front/Back-Hair',
    'View-3Q/Head-Base',
    'View-3Q/Front-Hair',
    'View-3Q/Middle-Lock',
    'View-3Q/Back-Hair',
    'Shared/Torso/Color',
    'Shared/Eye-Left/Open',
    'Shared/Eye-Right/Open',
    'Shared/Brow-Left/Neutral',
    'Shared/Brow-Right/Neutral',
    'Shared/Mouth/Resting/Neutral',
    'Shared/Mouth/Chart-Neutral/A',
    'Shared/Arm-Left-Under/Upper-Arm/0°',
    'Shared/Arm-Left-Under/Fore-Arm/Resting-Down-0°',
    'Shared/Arm-Left-Over/Upper-Arm/0°',
    'Shared/Arm-Left-Over/Fore-Arm/Resting-Down-0°',
    'Shared/Arm-Left-Over/Fore-Arm/Palm-Up-45°',
    'Shared/Arm-Right-Under/Upper-Arm/0°',
    'Shared/Arm-Right-Under/Fore-Arm/Resting-Down-0°',
    'Shared/Arm-Right-Over/Upper-Arm/0°',
    'Shared/Arm-Right-Over/Fore-Arm/Palm-Up-45°',
  ];

  const rawLayers: Record<string, RawLayerEntry> = {};
  const rawImages: Record<string, HTMLImageElement | HTMLCanvasElement> = {};
  rawPaths.forEach((p, idx) => {
    rawLayers[p] = makeLayer(p, 300, 150, 220, 260, idx + 1);
    rawImages[p] = fakeImage;
  });

  const rigDef = createFlexibleRigDefinition('test_fixes', 'Test Fixes', {
    eyesLeftFolder: 'Shared/Eye-Left',
    eyesRightFolder: 'Shared/Eye-Right',
    browsLeftFolder: 'Shared/Brow-Left',
    browsRightFolder: 'Shared/Brow-Right',
    mouthFolder: 'Shared/Mouth',
    armsLeftBehindFolder: 'Shared/Arm-Left-Under',
    armsLeftFrontFolder: 'Shared/Arm-Left-Over',
    armsRightBehindFolder: 'Shared/Arm-Right-Under',
    armsRightFrontFolder: 'Shared/Arm-Right-Over',
  });

  const slotMap: Record<string, string> = {
    'Frt/Head-Base': 'View-Front/Head-Base',
    'Frt/Front-Hair': 'View-Front/Front-Hair',
    'Frt/Middle-Lock': 'View-Front/Middle-Lock',
    'Frt/Back-Hair': 'View-Front/Back-Hair',
    'Aren/Head-Base': 'View-3Q/Head-Base',
    'Aren/Front-Hair': 'View-3Q/Front-Hair',
    'Aren/Middle-Lock': 'View-3Q/Middle-Lock',
    'Aren/Back-Hair': 'View-3Q/Back-Hair',
    'Body/Torso/Base': 'Shared/Torso/Color',
  };

  return buildRigBundleFromRaw(
    'test_fixes.psd',
    true,
    1200,
    1200,
    rawLayers,
    rawImages,
    slotMap,
    rigDef
  );
}

test('view-aware arm resolution: legacy F.rest in frontal resolves to Under/Behind, not Over', () => {
  const bundle = buildTestBundle();
  const caps = bundle.capabilities;

  const frontLeftRest = resolveArmPoseId(caps, 'Left', 'F.rest', 'fr');
  const poseFrontLeft = caps.armPosesLeft.find((p) => p.id === frontLeftRest);
  assert.ok(poseFrontLeft, 'Expected a resolved arm pose for Left F.rest in frontal');
  assert.equal(poseFrontLeft.pass, 'Behind', 'Frontal resting arm must default to Behind/Under');

  const q3LeftRest = resolveArmPoseId(caps, 'Left', 'F.rest', 'q3');
  const poseQ3Left = caps.armPosesLeft.find((p) => p.id === q3LeftRest);
  assert.ok(poseQ3Left, 'Expected a resolved arm pose for Left F.rest in 3/4');
  assert.equal(poseQ3Left.pass, 'Front', '3/4 near (Left) resting arm keeps Front/Over');

  const frontRightRest = resolveArmPoseForIntent(caps, 'Right', 'rest', 'fr');
  const poseFrontRight = caps.armPosesRight.find((p) => p.id === frontRightRest);
  assert.equal(poseFrontRight?.pass, 'Behind');
});

test('built-in legacy gestures infer named bodyPoseId and respect frontal view rules', () => {
  assert.equal(inferBodyPoseIdFromLegacyArms('B.rest', 'F.palm'), 'pose_palm_up_present');
  assert.equal(inferBodyPoseIdFromLegacyArms('B.rest', 'F.waist'), 'pose_waist_confident');
  assert.equal(inferBodyPoseIdFromLegacyArms('B.rest', 'B.rest'), 'pose_idle_neutral');

  const bundle = buildTestBundle();
  const neutralGesture = DEFAULT_GESTURES.find(
    (g) => g.patch.armR === 'B.rest' && g.patch.armL === 'F.rest'
  );
  assert.ok(neutralGesture, 'Expected a built-in gesture with B.rest / F.rest');

  const frontPatch = gestureToExpressionPatch(
    neutralGesture,
    bundle.capabilities,
    'fr',
    bundle.rigDefinition
  );
  const resolvedLeft = bundle.capabilities.armPosesLeft.find((p) => p.id === frontPatch.armL);
  assert.equal(
    resolvedLeft?.pass,
    'Behind',
    'Built-in F.rest gesture applied in frontal view must not force Over arm'
  );
});

test('Auto-rig head pose has zero hair arc rotation by default and enables it only when requested', () => {
  const bundle = buildTestBundle();

  const defaultPose = suggestFullHeadPose(bundle, 'q3', 'yaw', 'plus1');
  assert.equal(defaultPose.frontHair.rotation, 0, 'frontHair rotation must default to 0°');
  assert.equal(defaultPose.middleLock.rotation, 0, 'middleLock rotation must default to 0°');

  const arcPose = suggestFullHeadPose(bundle, 'q3', 'yaw', 'plus1', {
    includeHairArcRotation: true,
  });
  assert.notEqual(arcPose.frontHair.rotation, 0, 'frontHair rotates when arc option is enabled');
  assert.notEqual(arcPose.middleLock.rotation, 0, 'middleLock rotates when arc option is enabled');
});

test('applyAutoRigWithProtection skips editedManually layers and honors multi-select scope', () => {
  const existing = {
    headBase: { ...NEUTRAL_TRANSFORM, dx: 12, editedManually: true },
    frontHair: { ...NEUTRAL_TRANSFORM, dx: 2, editedManually: false },
    backHair: { ...NEUTRAL_TRANSFORM, dx: 3, editedManually: false },
  } as unknown as HeadKeyMap;

  const suggested = {
    headBase: { ...NEUTRAL_TRANSFORM, dx: 99 },
    frontHair: { ...NEUTRAL_TRANSFORM, dx: 20 },
    backHair: { ...NEUTRAL_TRANSFORM, dx: -15 },
  } as unknown as HeadKeyMap;

  const scoped = applyAutoRigWithProtection(existing, suggested, ['headBase', 'frontHair']);
  assert.equal(scoped.appliedCount, 1);
  assert.equal(scoped.skippedCount, 1);
  assert.equal(scoped.next.headBase.dx, 12, 'Manually edited layer must be preserved');
  assert.equal(scoped.next.frontHair.dx, 20, 'Selected non-manual layer must be updated');
  assert.equal(scoped.next.backHair.dx, 3, 'Unselected layer must remain untouched');
});

test('applyRelativeTransformDelta preserves each layer pivot and marks editedManually', () => {
  const ear = applyRelativeTransformDelta(
    { ...NEUTRAL_TRANSFORM, dx: 4, scaleX: 1.0, scaleY: 1.0, pivot9: 'middle-right' },
    { dx: 2, scaleDelta: 0.02, rotDelta: -1 }
  );
  assert.equal(ear.dx, 6);
  assert.equal(ear.scaleX, 1.02);
  assert.equal(ear.rotation, -1);
  assert.equal(ear.pivot9, 'middle-right');
  assert.equal(ear.editedManually, true);

  const hair = getOutlinerQuickGroupSlots('ears', ['farEar', 'nearEar', 'headBase'], 'profile');
  assert.deepEqual(hair, ['nearEar'], 'Profile view should omit farEar from quick ears group');
});
