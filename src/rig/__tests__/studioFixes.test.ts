import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeSmartDefaultElbowPivotNorm,
  inferBodyPoseIdFromLegacyArms,
  resolveArmEffectiveRule,
  resolveArmPoseForIntent,
  resolveArmPoseId,
  resolveForearmLinkRule,
} from '../armResolver';
import {
  BODY_PITCH_FOLLOW_HEAD_FACTOR,
  createNeutralPoseProfile,
  DEFAULT_EXPRESSION,
  getBodyPitchKeys,
  resolveEffectiveBodyPitch,
} from '../defaultProfiles';
import {
  buildRigBundleFromRaw,
  createFlexibleRigDefinition,
  headAngleToInternalPrefix,
  type RawLayerEntry,
} from '../rigLoader';
import {
  applyGroupDeltaToProfile,
  CERVICAL_PITCH_LIMITS,
  collectHeadSlotSourceBounds,
  mirrorStudioGroupInProfile,
  resolveStudioGroups,
  updateBodyPitchCervicalAdjustInProfile,
} from '../studioGroups';
import {
  applyMat2DToPoint,
  buildDualAxisMat2D,
  DEFAULT_PARENT_HIERARCHY,
  evaluateHierarchyChain,
  IDENTITY_MAT2D,
} from '../parentHierarchy';
import {
  applyLateralRollToHierarchy,
  getEffectiveHeadZOrder,
  getLateralRollLimitsDeg,
  paintRigStage,
} from '../renderer';
import {
  applyAnimatedGestureToExpression,
  DEFAULT_ANIMATED_GESTURES,
  evaluateAnimatedGestureFrame,
  validateAndNormalizeAnimatedGesture,
} from '../animatedGestures';
import {
  getBodyPitchPerspectiveParams,
  suggestFullBodyPitchPose,
  suggestFullBodyPose,
  suggestFullHeadPose,
  summarizeTurnCoefficientsForAi,
} from '../rigSuggestions';
import { DEFAULT_GESTURES, evaluateSceneFrame, gestureToExpressionPatch } from '../sceneDirector';
import {
  buildAiDirectionJsonSchema,
  normalizeDirectionForRig,
  validateSceneAgainstRig,
} from '../sceneSchema';
import {
  applyAutoRigWithProtection,
  applyRelativeTransformDelta,
  getOutlinerQuickGroupSlots,
  getRiggedAxesForView,
} from '../studioEditHelpers';
import {
  evaluateBodySlotAxes,
  evaluateHeadSlotAxes,
  NEUTRAL_TRANSFORM,
} from '../interpolation';
import {
  detectFrontBackPairs,
  findFrontBackPairForSelection,
  getNodeTripletInfo,
  hasNodeTriplet,
  stripFrontBackToken,
} from '../slotMapping';
import {
  isSlotHiddenInPreview,
  reorderZStackVisual,
  resolveGlobalZStackOrder,
} from '../zStack';
import type { CustomRigSlotDef, HeadKeyMap, RigAssetBundle, RigLayerAsset } from '../../types/rig';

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
    'View-Front/Right-Ear',
    'View-Front/Left-Ear',
    'View-Front/Neck/Base/Color',
    'View-Front/Face/Nose',
    'View-Front/Face/Mole',
    'View-Front/Face/Face-Hair',
    'View-3Q/Head-Base',
    'View-3Q/Front-Hair',
    'View-3Q/Middle-Lock',
    'View-3Q/Back-Hair',
    'View-3Q/Right-Ear',
    'View-3Q/Left-Ear',
    'View-3Q/Neck/Base/Color',
    'View-3Q/Face/Nose',
    'View-3Q/Face/Mole',
    'View-3Q/Face/Face-Hair',
    'Shared/Torso/Color',
    'Shared/Torso/Shadow',
    'Shared/Neck/Color',
    'Shared/Shirt-Back/Color',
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
    'Shared/Arm-Right-Over/Fore-Arm/Resting-Down-0°',
    'Shared/Arm-Right-Over/Fore-Arm/Palm-Up-45°',
  ];

  const rawLayers: Record<string, RawLayerEntry> = {};
  const rawImages: Record<string, HTMLImageElement | HTMLCanvasElement> = {};
  rawPaths.forEach((p, idx) => {
    rawLayers[p] = makeLayer(p, 300, 150, 220, 260, idx + 1);
    rawImages[p] = fakeImage;
  });
  // Intentionally give Front Right-Ear a lower PSD zIndex than Back-Hair to verify anatomical clamping
  rawLayers['View-Front/Back-Hair'] = makeLayer('View-Front/Back-Hair', 300, 150, 220, 260, 50);
  rawLayers['View-Front/Right-Ear'] = makeLayer('View-Front/Right-Ear', 280, 190, 40, 60, 5);
  rawLayers['View-Front/Neck/Base/Color'] = makeLayer('View-Front/Neck/Base/Color', 340, 360, 100, 90, 45);
  rawLayers['View-Front/Head-Base'] = makeLayer('View-Front/Head-Base', 300, 150, 220, 260, 10);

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
    'Frt/Right-Ear': 'View-Front/Right-Ear',
    'Frt/Left-Ear': 'View-Front/Left-Ear',
    'Frt/Neck/Base/Color': 'View-Front/Neck/Base/Color',
    'Frt/Face/Nose': 'View-Front/Face/Nose',
    'Frt/Face/Mole': 'View-Front/Face/Mole',
    'Frt/Face/Face-Hair': 'View-Front/Face/Face-Hair',
    'Aren/Head-Base': 'View-3Q/Head-Base',
    'Aren/Front-Hair': 'View-3Q/Front-Hair',
    'Aren/Middle-Lock': 'View-3Q/Middle-Lock',
    'Aren/Back-Hair': 'View-3Q/Back-Hair',
    'Aren/Right-Ear': 'View-3Q/Right-Ear',
    'Aren/Left-Ear': 'View-3Q/Left-Ear',
    'Aren/Neck/Base/Color': 'View-3Q/Neck/Base/Color',
    'Aren/Face/Nose': 'View-3Q/Face/Nose',
    'Aren/Face/Mole': 'View-3Q/Face/Mole',
    'Aren/Face/Face-Hair': 'View-3Q/Face/Face-Hair',
    'Body/Torso/Base': 'Shared/Torso/Color',
    'Body/Torso/Shadow': 'Shared/Torso/Shadow',
    'Body/Neck/Base': 'Shared/Neck/Color',
    'Body/Shirt-Back': 'Shared/Shirt-Back/Color',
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

test('Auto-rig head keeps zero hair arc rotation, anchors faceHair to headBase with gentle jaw follow, and avoids mole double-displacement', () => {
  const bundle = buildTestBundle();

  assert.equal(DEFAULT_PARENT_HIERARCHY.mole.parentSlotId, 'faceGroup');
  assert.equal(DEFAULT_PARENT_HIERARCHY.faceHair.parentSlotId, 'headBase');

  const yawPlus = suggestFullHeadPose(bundle, 'q3', 'yaw', 'plus1');
  assert.equal(yawPlus.frontHair.rotation, 0, 'frontHair rotation must always be 0°');
  assert.equal(yawPlus.middleLock.rotation, 0, 'middleLock rotation must always be 0°');

  assert.ok(
    yawPlus.faceHair.dx > 0 && yawPlus.faceHair.dx < yawPlus.faceGroup.dx,
    'faceHair adds gentle jawline yaw follow well below faceGroup travel'
  );
  assert.ok(
    yawPlus.faceHair.scaleX < 1 && yawPlus.faceHair.scaleX > yawPlus.faceGroup.scaleX,
    'faceHair scales moderately with jawline curvature'
  );
  assert.equal(
    yawPlus.mole.dx,
    0,
    'mole inherits faceGroup yaw cleanly with zero additive double offset'
  );
  assert.equal(yawPlus.mole.pivot9, 'middle-center', 'mole should scale around middle-center');

  const pitchMinus = suggestFullHeadPose(bundle, 'q3', 'pitch', 'minus1');
  const pitchPlus = suggestFullHeadPose(bundle, 'q3', 'pitch', 'plus1');
  assert.equal(pitchMinus.mole.dy, 0, 'mole inherits faceGroup pitch shift by default (no double shift)');
  assert.equal(pitchPlus.mole.dy, 0, 'mole inherits faceGroup pitch shift by default (no double shift)');
  assert.ok(
    pitchMinus.faceHair.dy < 0 && pitchPlus.faceHair.dy > 0,
    'faceHair follows subtle vertical pitch on jaw plane'
  );
  assert.ok(
    pitchPlus.faceHair.dy < pitchPlus.faceGroup.dy * 0.5,
    'faceHair vertical travel stays far below faceGroup to avoid spilling onto neck'
  );
});

test('Frontal 0° Auto-rig ears compress asymmetrically as mirror opposites on ±1 yaw', () => {
  const bundle = buildTestBundle();
  const frMinus = suggestFullHeadPose(bundle, 'fr', 'yaw', 'minus1');
  const frPlus = suggestFullHeadPose(bundle, 'fr', 'yaw', 'plus1');

  assert.equal(frMinus.farEar.scaleX, 0.78, 'Turning viewer-left (-1) foreshortens screen-left ear behind cheek');
  assert.equal(frMinus.nearEar.scaleX, 1.09, 'Turning viewer-left (-1) opens screen-right ear toward camera');
  assert.equal(frPlus.farEar.scaleX, 1.09, 'Turning viewer-right (+1) opens screen-left ear toward camera');
  assert.equal(frPlus.nearEar.scaleX, 0.78, 'Turning viewer-right (+1) foreshortens screen-right ear behind cheek');
  assert.equal(frMinus.farEar.rotation, 0);
  assert.equal(frMinus.nearEar.rotation, 0);
  assert.equal(frPlus.farEar.rotation, 0);
  assert.equal(frPlus.nearEar.rotation, 0);
  assert.ok(frMinus.farEar.dx > 0 && frMinus.nearEar.dx > 0, 'Turning left shifts both ears viewer-right (tuck left, open right)');
  assert.ok(frPlus.farEar.dx < 0 && frPlus.nearEar.dx < 0, 'Turning right shifts both ears viewer-left (open left, tuck right)');
});

test('Torso Yaw Auto-rig compresses horizontally (<1), uses opposite-side pivot + short turn shift, defaults torsoShadow fixed on chest with optional ambient sweep, and preserves clavicle anchor', () => {
  const bundle = buildTestBundle();
  const views = ['fr', 'q3', 'profile', 'back34', 'back0'] as const;
  const bodySlots = [
    'torso',
    'torsoShadow',
    'armRight',
    'armLeft',
    'neckBody',
    'shirtBack',
    'legs',
    'cloak',
  ] as const;

  for (const ang of views) {
    const minus = suggestFullBodyPose(bundle, 'minus1', ang);
    const plus = suggestFullBodyPose(bundle, 'plus1', ang);

    for (const [extreme, pose] of [
      ['minus1', minus],
      ['plus1', plus],
    ] as const) {
      for (const slot of bodySlots) {
        assert.equal(pose[slot].rotation, 0, `${ang} ${extreme} ${slot} must have 0° Z-rotation`);
        assert.equal(pose[slot].dy, 0, `${ang} ${extreme} ${slot} must not lift vertically (dy === 0)`);
      }
      assert.ok(pose.torso.scaleX < 1, `${ang} ${extreme} torso must always compress horizontally (< 1, got ${pose.torso.scaleX})`);
      assert.equal(
        pose.torso.pivot9,
        extreme === 'plus1' ? 'bottom-left' : 'bottom-right',
        `${ang} ${extreme} torso uses opposite-side waist pivot`
      );
      assert.equal(
        Math.sign(pose.torso.dx),
        extreme === 'plus1' ? 1 : -1,
        `${ang} ${extreme} torso adds short horizontal shift toward turn direction`
      );
      assert.equal(
        pose.legs.scaleX,
        pose.torso.scaleX,
        `${ang} ${extreme} legs must match torso scaleX so legs never protrude past torso silhouette`
      );
      assert.equal(pose.legs.dx, pose.torso.dx, `${ang} ${extreme} legs must match torso dx`);
      assert.ok(
        pose.shirtBack.scaleX <= pose.torso.scaleX,
        `${ang} ${extreme} shirtBack must not compress wider than torso`
      );
    }

    // Plus1 (turn viewer-right): armRight advances (>1), armLeft recedes (<1)
    assert.ok(plus.armRight.scaleX > 1, `${ang} +1 advancing armRight scaleX > 1`);
    assert.ok(plus.armLeft.scaleX < 1, `${ang} +1 receding armLeft scaleX < 1`);
    assert.ok(minus.armLeft.scaleX > 1, `${ang} -1 advancing armLeft scaleX > 1`);
    assert.ok(minus.armRight.scaleX < 1, `${ang} -1 receding armRight scaleX < 1`);

    const expectedSign = ang === 'back34' || ang === 'back0' ? 1 : -1;
    assert.ok(minus.torsoShadow.dx * expectedSign < 0, `${ang}: torsoShadow counter-shifts softly (-1)`);
    assert.ok(plus.torsoShadow.dx * expectedSign > 0, `${ang}: torsoShadow counter-shifts softly (+1)`);
    assert.equal(minus.torsoShadow.pivot9, 'bottom-center');
    assert.equal(plus.torsoShadow.pivot9, 'bottom-center');
  }

  // Test clavicle neck anchoring with hierarchy solver:
  // turning torso shifts clavicle socket subtly without pulling head far away.
  for (const [ang, torsoX, neckX] of [
    ['fr', 380, 460],
    ['q3', 380, 484],
  ] as const) {
    const customBundle = buildTestBundle();
    const pfx = ang === 'fr' ? 'Frt' : 'Aren';
    customBundle.nodes['Body/Torso/Base'] = {
      ...customBundle.nodes['Body/Torso/Base'],
      x: torsoX,
      y: 480,
      w: 240,
      h: 320,
    };
    customBundle.nodes[`${pfx}/Neck/Base/Color`] = {
      ...customBundle.nodes[`${pfx}/Neck/Base/Color`],
      x: neckX,
      y: 390,
      w: 80,
      h: 110,
    };

    for (const extreme of ['minus1', 'plus1'] as const) {
      const bodyPose = suggestFullBodyPose(customBundle, extreme, ang);
      const solved = evaluateHierarchyChain(
        {
          torso: {
            slotId: 'torso',
            bounds: { x: torsoX, y: 480, w: 240, h: 320 },
            localTransform: bodyPose.torso,
          },
          neck: {
            slotId: 'neck',
            bounds: { x: neckX, y: 390, w: 80, h: 110 },
            localTransform: NEUTRAL_TRANSFORM,
          },
          headBase: {
            slotId: 'headBase',
            bounds: { x: neckX - 70, y: 180, w: 220, h: 240 },
            localTransform: NEUTRAL_TRANSFORM,
          },
        },
        DEFAULT_PARENT_HIERARCHY
      );
      assert.ok(
        Math.abs(solved.neck.inheritedDx) <= 15,
        `${ang} ${extreme}: neck must shift only subtly at clavicles (got ${solved.neck.inheritedDx})`
      );
    }
  }
});

test('Universal Z-order places Back-Hair behind Neck and Neck behind Ears & Head-Base', () => {
  const bundle = buildTestBundle();
  const profile = createNeutralPoseProfile('test');

  for (const ang of ['q3', 'fr'] as const) {
    const order = getEffectiveHeadZOrder(bundle, profile, ang);
    const iBackHair = order.indexOf('backHair');
    const iNeck = order.indexOf('neck');
    const iFarEar = order.indexOf('farEar');
    const iHeadBase = order.indexOf('headBase');
    const iNearEar = order.indexOf('nearEar');

    assert.ok(iBackHair >= 0 && iNeck >= 0 && iHeadBase >= 0);
    assert.ok(iBackHair < iNeck, `${ang}: Back-Hair must render behind Neck`);
    assert.ok(iNeck < iFarEar, `${ang}: Neck must render behind farEar`);
    assert.ok(iNeck < iHeadBase, `${ang}: Neck must render behind Head-Base`);
    assert.ok(iNeck < iNearEar, `${ang}: Neck must render behind nearEar`);
  }
});

test('computeSmartDefaultElbowPivotNorm locates upper-to-forearm overlap cleanly', () => {
  // 0° resting arm hanging down: upper above forearm -> elbow at top of forearm
  const restPivot = computeSmartDefaultElbowPivotNorm(
    { x: 400, y: 300, w: 60, h: 120 },
    { x: 402, y: 408, w: 58, h: 140 },
    'F.rest',
    'Shared/Arm-Left-Over/Fore-Arm/Resting-Down-0°'
  );
  assert.ok(restPivot.y < 0.2, `Expected top elbow pivot for 0° arm, got y=${restPivot.y}`);

  // Raised 45°/75° arm: forearm starts near bottom-left elbow above and to left of forearm top
  const raisedPivot = computeSmartDefaultElbowPivotNorm(
    { x: 320, y: 350, w: 120, h: 90 },
    { x: 250, y: 210, w: 95, h: 185 },
    'F.45deg',
    'Shared/Arm-Left-Over/Fore-Arm/Palm-Up-45°'
  );
  assert.ok(raisedPivot.y > 0.7, `Expected bottom elbow pivot for raised forearm, got y=${raisedPivot.y}`);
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

test('applyRelativeTransformDelta preserves each layer pivot and restricts Rasgos quick group to mole & faceHair', () => {
  const ear = applyRelativeTransformDelta(
    { ...NEUTRAL_TRANSFORM, dx: 4, scaleX: 1.0, scaleY: 1.0, pivot9: 'middle-right' },
    { dx: 2, scaleDelta: 0.02, rotDelta: -1 }
  );
  assert.equal(ear.dx, 6);
  assert.equal(ear.scaleX, 1.02);
  assert.equal(ear.rotation, -1);
  assert.equal(ear.pivot9, 'middle-right');
  assert.equal(ear.editedManually, true);

  const ears = getOutlinerQuickGroupSlots('ears', ['farEar', 'nearEar', 'headBase'], 'profile');
  assert.deepEqual(ears, ['nearEar'], 'Profile view should omit farEar from quick ears group');

  const features = getOutlinerQuickGroupSlots(
    'features',
    ['headBase', 'nose', 'farEye', 'mole', 'faceHair'],
    'q3'
  );
  assert.deepEqual(features, ['mole', 'faceHair'], 'Rasgos quick group must include only mole & faceHair');
});

test('shirtBack and neckBody default to torso parent; native 0° arm pose never transfers to 75° Upper-Arm', () => {
  assert.equal(DEFAULT_PARENT_HIERARCHY.neckBody.parentSlotId, 'torso');
  assert.equal(DEFAULT_PARENT_HIERARCHY.shirtBack.parentSlotId, 'torso');

  const nativePoseId = 'split:Behind:0°|Resting-Down-0°';
  const nativeUpper = 'Body/Right-Arm-Behind/Upper-Arm/0°';
  const strayRigDef = createFlexibleRigDefinition('arm_lock', 'Arm Lock', {}, [], {
    armRigConfig: {
      forearmLinks: {
        [`Right:${nativePoseId}`]: {
          upperArmPath: 'Body/Right-Arm-Behind/Upper-Arm/75°',
          elbowOrder: 'upper_over_forearm',
        },
        ['Right:custom_arm:Right:Behind:combo1']: {
          upperArmPath: 'Body/Right-Arm-Behind/Upper-Arm/75°',
          elbowOrder: 'forearm_over_upper',
        },
      },
    },
  });

  const linkNative = resolveForearmLinkRule(strayRigDef, 'q3', null, nativeUpper, {
    side: 'Right',
    armPoseId: nativePoseId,
  });
  assert.equal(linkNative.upperArmPath, nativeUpper, 'Native PSD 0° pose must stay bound to 0° Upper-Arm');

  const effNative = resolveArmEffectiveRule(
    strayRigDef,
    'q3',
    nativePoseId,
    'Body/Right-Arm-Behind/Fore-Arm/Resting-Down-0°',
    'Behind',
    false,
    true,
    nativeUpper,
    'Right'
  );
  assert.equal(effNative.resolvedUpperArmPath, nativeUpper);

  const linkCustom = resolveForearmLinkRule(strayRigDef, 'q3', null, nativeUpper, {
    side: 'Right',
    armPoseId: 'custom_arm:Right:Behind:combo1',
  });
  assert.equal(
    linkCustom.upperArmPath,
    'Body/Right-Arm-Behind/Upper-Arm/75°',
    'Explicit custom_arm combinations preserve their chosen Upper-Arm'
  );
});

test('getNodeTripletInfo & tripletNodesCount detect C/S/L automatically across Neck, Torso, and synthetic siblings without hardcoding', () => {
  const makeAsset = (assetPath: string): RigLayerAsset => ({
    name: assetPath.split('/').pop() || assetPath,
    path: assetPath,
    sourcePath: assetPath,
    image: fakeImage,
    x: 0,
    y: 0,
    w: 100,
    h: 100,
    zIndex: 1,
    provenance: 'own',
  });

  const nodes: Record<string, RigLayerAsset> = {
    'Aren/Neck/Base/Color': makeAsset('Aren/Neck/Base/Color'),
    'Aren/Neck/Base/Shadow': makeAsset('Aren/Neck/Base/Shadow'),
    'Aren/Neck/Base/Line': makeAsset('Aren/Neck/Base/Line'),
    'Frt/Neck/Base/Line': makeAsset('Frt/Neck/Base/Line'),
    'Frt/Neck/Base/Shadow': makeAsset('Frt/Neck/Base/Shadow'),
    'Body/Torso/Base': makeAsset('Body/Torso/Base'),
    'Body/Torso/Shadow': makeAsset('Body/Torso/Shadow'),
    'Aren/Head-Base': makeAsset('Aren/Head-Base'),
    'Aren/Head-Base__Shadow': makeAsset('Aren/Head-Base__Shadow'),
    'Aren/Head-Base__Line': makeAsset('Aren/Head-Base__Line'),
    'Aren/Face/Eyes/Normal/Left/Base': makeAsset('Aren/Face/Eyes/Normal/Left/Base'),
    'Aren/Face/Eyes/Normal/Left/Sclera': makeAsset('Aren/Face/Eyes/Normal/Left/Sclera'),
    'Aren/Face/Eyes/Normal/Left/Pupils': makeAsset('Aren/Face/Eyes/Normal/Left/Pupils'),
    'Aren/Face/Eyes/Normal/Left/Eyelids': makeAsset('Aren/Face/Eyes/Normal/Left/Eyelids'),
    'Custom/capa/0': makeAsset('Custom/capa/0'),
    'Custom/capa/0__Line': makeAsset('Custom/capa/0__Line'),
  };

  const neckInfo = getNodeTripletInfo(nodes, 'Aren/Neck/Base/Color');
  assert.equal(neckInfo.hasTriplet, true, 'Canonical Neck/Base/{Color,Shadow,Line} must be detected as C/S/L');
  assert.equal(neckInfo.hasColor, true);
  assert.equal(neckInfo.hasShadow, true);
  assert.equal(neckInfo.hasLine, true);

  assert.equal(hasNodeTriplet(nodes, 'Frt/Neck/Base/Line'), true, 'Neck Line+Shadow without Color still detects triplet');
  assert.equal(hasNodeTriplet(nodes, 'Body/Torso/Base'), true, 'Canonical Torso Base+Shadow detects triplet');
  assert.equal(hasNodeTriplet(nodes, 'Aren/Head-Base'), true, 'Synthetic __Shadow/__Line siblings detect triplet');
  assert.equal(hasNodeTriplet(nodes, 'Custom/capa/0'), true, 'Custom layer with __Line detects triplet');

  assert.equal(hasNodeTriplet(nodes, 'Aren/Neck/Base/Shadow'), false, 'Shadow sub-channel must not own C/S/L');
  assert.equal(hasNodeTriplet(nodes, 'Aren/Neck/Base/Line'), false, 'Line sub-channel when Color exists must not duplicate badge');
  assert.equal(hasNodeTriplet(nodes, 'Body/Torso/Shadow'), false, 'Torso Shadow sub-channel must not own C/S/L');
  assert.equal(hasNodeTriplet(nodes, 'Aren/Face/Eyes/Normal/Left/Base'), false, 'Eye folder without Shadow/Line is not C/S/L');

  const rawPaths = [
    'View-3Q/Neck/Base/Color',
    'View-3Q/Neck/Base/Shadow',
    'View-3Q/Neck/Base/Line',
    'View-3Q/Head-Base/Color',
    'View-3Q/Head-Base/Line',
    'Shared/Torso/Base',
    'Shared/Torso/Shadow',
  ];
  const rawLayers: Record<string, RawLayerEntry> = {};
  const rawImages: Record<string, HTMLImageElement | HTMLCanvasElement> = {};
  rawPaths.forEach((p, idx) => {
    rawLayers[p] = makeLayer(p, 100, 120, 120, 140, idx + 1);
    rawImages[p] = fakeImage;
  });
  const def = createFlexibleRigDefinition('triplet_test', 'Triplet Test', {});
  const slotMap: Record<string, string> = {
    'Aren/Neck/Base/Color': 'View-3Q/Neck/Base/Color',
    'Aren/Neck/Base/Shadow': 'View-3Q/Neck/Base/Shadow',
    'Aren/Neck/Base/Line': 'View-3Q/Neck/Base/Line',
    'Aren/Head-Base': 'View-3Q/Head-Base/Color',
    'Body/Torso/Base': 'Shared/Torso/Base',
    'Body/Torso/Shadow': 'Shared/Torso/Shadow',
  };
  const bundle = buildRigBundleFromRaw(
    'triplet_test.psd',
    true,
    1200,
    1200,
    rawLayers,
    rawImages,
    slotMap,
    def
  );
  const detectedTriplets = bundle.capabilities.tripletNodesCount ?? 0;
  assert.ok(
    detectedTriplets >= 2,
    `Expected >=2 detected C/S/L triplet nodes (Neck, Torso, etc.), got ${detectedTriplets}`
  );
  assert.equal(hasNodeTriplet(bundle.nodes, 'Aren/Neck/Base/Color'), true);
  assert.equal(hasNodeTriplet(bundle.nodes, 'Body/Torso/Base'), true);
});

test('stripFrontBackToken, detectFrontBackPairs, and findFrontBackPairForSelection handle Hair, Shirt Collar, and custom PSD pairs', () => {
  assert.deepEqual(stripFrontBackToken('Bufanda Frente'), {
    role: 'front',
    stem: 'bufanda',
    displayStem: 'Bufanda',
  });
  assert.deepEqual(stripFrontBackToken('Bufanda Trasero'), {
    role: 'back',
    stem: 'bufanda',
    displayStem: 'Bufanda',
  });
  assert.deepEqual(stripFrontBackToken('Cape-Front'), {
    role: 'front',
    stem: 'cape',
    displayStem: 'Cape',
  });
  assert.deepEqual(stripFrontBackToken('Cape-Back'), {
    role: 'back',
    stem: 'cape',
    displayStem: 'Cape',
  });

  const customSlots: CustomRigSlotDef[] = [
    {
      id: 'custom_bufanda_frente',
      label: 'Bufanda Frente',
      axisGroup: 'body',
      parentSlotId: 'torso',
      zPosition: 'aboveParent',
      defaultPivot9: 'top-center',
      views: 'all',
      sourcePaths: ['Shared/Bufanda Frente'],
    },
    {
      id: 'custom_bufanda_trasero',
      label: 'Bufanda Trasero',
      axisGroup: 'body',
      parentSlotId: 'torso',
      zPosition: 'behindParent',
      defaultPivot9: 'top-center',
      views: 'all',
      sourcePaths: ['Shared/Bufanda Trasero'],
    },
  ];

  const pairs = detectFrontBackPairs(
    ['headBase', 'frontHair', 'middleLock', 'backHair'],
    ['torso', 'neckBody', 'shirtBack'],
    customSlots
  );

  const hairPair = pairs.find((p) => p.pairId === 'hair');
  assert.ok(hairPair, 'Hair Front+Back pair must be detected');
  assert.equal(hairPair.frontSlot, 'frontHair');
  assert.equal(hairPair.backSlot, 'backHair');
  assert.deepEqual(hairPair.middleSlots, ['middleLock']);
  assert.equal(
    hairPair.shareHorizontalScale,
    false,
    'Hair must preserve independent Back horizontal compression (scaleX)'
  );

  const collarPair = pairs.find((p) => p.pairId === 'shirt_collar');
  assert.ok(collarPair, 'Shirt collar Front+Back pair must be detected');
  assert.equal(collarPair.shareHorizontalScale, true);

  const scarfPair = pairs.find((p) => p.isCustom);
  assert.ok(scarfPair, 'Custom Front+Back pair must be auto-detected from PSD names');
  assert.equal(scarfPair.label, 'Bufanda');
  assert.equal(scarfPair.frontSlot, 'custom_bufanda_frente');
  assert.equal(scarfPair.backSlot, 'custom_bufanda_trasero');
  assert.equal(scarfPair.shareHorizontalScale, false);

  assert.equal(
    findFrontBackPairForSelection(['frontHair', 'middleLock', 'backHair'], pairs)?.pairId,
    'hair'
  );
  assert.equal(
    findFrontBackPairForSelection(['frontHair'], pairs),
    null,
    'Single sublayer selection must edit individually without triggering pair sync'
  );
});

test('getRiggedAxesForView detects all calibrated axes for Full-Rig Continuous Turntable', () => {
  const neutral = createNeutralPoseProfile('turntable_test');
  assert.deepEqual(
    getRiggedAxesForView(neutral, 'q3'),
    ['yaw', 'body'],
    'Neutral uncalibrated profile falls back cleanly to yaw and body'
  );

  const withYawAndBody = createNeutralPoseProfile('turntable_test');
  withYawAndBody.head3qYaw.plus1.frontHair = k_dx(withYawAndBody.head3qYaw.plus1.frontHair, 14);
  withYawAndBody.bodyPose.minus1.torso = k_dx(withYawAndBody.bodyPose.minus1.torso, -8);

  assert.deepEqual(
    getRiggedAxesForView(withYawAndBody, 'q3'),
    ['yaw', 'body'],
    'Full-rig turntable must include every axis with calibrated deltas on that view'
  );

  withYawAndBody.headFrontPitch.plus1.faceGroup = {
    ...NEUTRAL_TRANSFORM,
    dy: 10,
  };
  assert.deepEqual(
    getRiggedAxesForView(withYawAndBody, 'fr'),
    ['pitch', 'body'],
    'View-scoped check includes calibrated pitch on front view and calibrated body turn'
  );
});

function k_dx(t: typeof NEUTRAL_TRANSFORM, dx: number) {
  return { ...t, dx };
}

test('Spherical vertical pitch uses symmetric vertical foreshortening without lateral tilt or horizontal warp', () => {
  const bundle = buildTestBundle();
  const up = suggestFullHeadPose(bundle, 'fr', 'pitch', 'minus1');
  const down = suggestFullHeadPose(bundle, 'fr', 'pitch', 'plus1');

  // Strong visible vertical travel on front features (nose) in frontal view, symmetric between -1 and +1
  assert.ok(up.nose.dy < -30, `Frontal pitch-up nose travel must feel pronounced (got ${up.nose.dy})`);
  assert.ok(down.nose.dy > 30, `Frontal pitch-down nose travel must feel pronounced (got ${down.nose.dy})`);
  assert.equal(up.nose.dy, -down.nose.dy, 'Nose vertical travel is symmetric between pitch -1 and +1');

  // Counter-motion on ears & backHair (drop down when looking up, rise symmetrically when looking down)
  assert.ok(up.farEar.dy > 14 && up.nearEar.dy > 14, 'Ears drop noticeably when looking up');
  assert.ok(down.farEar.dy < -14 && down.nearEar.dy < -14, 'Ears lift noticeably when looking down');
  assert.equal(up.farEar.dy, -down.farEar.dy, 'Ears counter-motion is symmetric');
  assert.ok(up.backHair.dy > 18 && down.backHair.dy < -18, 'Back hair counter-moves sharply');
  assert.equal(up.backHair.dy, -down.backHair.dy, 'Back hair vertical counter-motion is symmetric');

  // Symmetric scaleY foreshortening and zero horizontal/rotational asymmetry across head layers
  for (const slot of ['headBase', 'frontHair', 'backHair', 'nose', 'faceGroup', 'nearEye', 'farEye', 'nearBrow', 'farBrow', 'nearEar', 'farEar'] as const) {
    assert.equal(up[slot].dx, 0, `${slot} pitch-up dx stays strictly centered`);
    assert.equal(down[slot].dx, 0, `${slot} pitch-down dx stays strictly centered`);
    assert.equal(up[slot].scaleX, 1, `${slot} pitch-up scaleX stays 1`);
    assert.equal(down[slot].scaleX, 1, `${slot} pitch-down scaleX stays 1`);
    assert.equal(up[slot].scaleY, down[slot].scaleY, `${slot} scaleY foreshortening is symmetric`);
    if (slot === 'nearEar' || slot === 'farEar') {
      assert.equal(up[slot].rotation, -down[slot].rotation, `${slot} ear pitch tilt is symmetric across -1/+1`);
      assert.ok(Math.abs(up[slot].rotation) > 0 && Math.abs(up[slot].rotation) <= 2, `${slot} ear pitch tilt is subtle`);
    } else {
      assert.equal(up[slot].rotation, 0, `${slot} pitch-up rotation stays 0`);
      assert.equal(down[slot].rotation, 0, `${slot} pitch-down rotation stays 0`);
    }
  }
  assert.equal(up.farEar.rotation, -up.nearEar.rotation, 'frontal ears mirror tilt on pitch-up');
  assert.ok(Math.abs(up.farBrow.dy) > Math.abs(up.farEye.dy), 'Brows travel further than eyes for brow-gap compression');

  // Back-view pitch symmetry
  const backUp = suggestFullHeadPose(bundle, 'back0', 'pitch', 'minus1');
  const backDown = suggestFullHeadPose(bundle, 'back0', 'pitch', 'plus1');
  assert.ok(backUp.backHair.dy > 0, 'Back view hair drops when looking up');
  assert.ok(backDown.backHair.dy < 0, 'Back view hair lifts when looking down');
  assert.equal(backUp.backHair.dy, -backDown.backHair.dy);
  assert.equal(backUp.backHair.scaleY, backDown.backHair.scaleY);
});

test('Unified global Z-stack separates arm passes, exposes face/custom layers, excludes clipped shadows, and supports visual D&D reorder', () => {
  const bundle = buildTestBundle();
  bundle.capabilities.customSlots = [
    {
      id: 'custom_scarf',
      label: 'Bufanda',
      parentSlotId: 'torso',
      axisGroup: 'body',
      zPosition: 'aboveParent',
      views: 'all',
      defaultPivot9: 'top-center',
      sourcePaths: ['Custom/Scarf'],
    },
  ];
  const profile = createNeutralPoseProfile('zstack_test');

  const initial = resolveGlobalZStackOrder(bundle, profile, 'q3');
  const ids = initial.map((e) => e.id);
  assert.ok(ids.includes('armLeft:Behind') && ids.includes('armLeft:Front'), 'Arms split into Behind and Front passes');
  assert.ok(ids.includes('custom:custom_scarf'), 'Custom slots participate directly in global Z-stack');
  assert.ok(ids.includes('frontHair') && ids.includes('nearBrow') && ids.includes('nose'), 'Face items can interleave freely with hair');
  assert.ok(!ids.includes('torsoShadow') && !ids.includes('neckShadow'), 'Clipped shadow masks are not standalone reorderable rows');

  const torsoEntry = initial.find((e) => e.id === 'torso');
  assert.equal(torsoEntry?.hasClippedShadow, true, 'Torso reports its clipped shadow mask metadata');

  // Drag frontHair strictly below nearBrow in visual top-to-bottom list (so nearBrow draws on top of frontHair)
  const reordered = reorderZStackVisual(ids, 'frontHair', 'nearBrow', 'below');
  assert.ok(reordered.indexOf('frontHair') < reordered.indexOf('nearBrow'));

  // Persist explicit order and verify newly added custom slot gets inserted automatically without losing user order
  profile.zStackOrder = { q3: reordered };
  bundle.capabilities.customSlots.push({
    id: 'custom_hat',
    label: 'Sombrero',
    parentSlotId: 'headBase',
    axisGroup: 'head',
    zPosition: 'frontMost',
    views: 'all',
    defaultPivot9: 'bottom-center',
    sourcePaths: ['Custom/Hat'],
  });
  const afterNewSlot = resolveGlobalZStackOrder(bundle, profile, 'q3').map((e) => e.id);
  assert.ok(afterNewSlot.includes('custom:custom_hat'), 'New slot is auto-inserted into saved Z-stack');
  assert.ok(
    afterNewSlot.indexOf('frontHair') < afterNewSlot.indexOf('nearBrow'),
    'User custom order between frontHair and nearBrow is preserved'
  );

  // Preview visibility checks
  const hidden = new Set(['armLeft:Front', 'custom:custom_scarf']);
  assert.equal(isSlotHiddenInPreview(hidden, 'armLeft:Front', 'Left', 'Front'), true);
  assert.equal(isSlotHiddenInPreview(hidden, 'armLeft:Behind', 'Left', 'Behind'), false);
  assert.equal(isSlotHiddenInPreview(hidden, 'custom_scarf'), false);
  assert.equal(isSlotHiddenInPreview(hidden, 'custom:custom_scarf'), true);
  assert.equal(isSlotHiddenInPreview(new Set(['armLeft']), 'armLeft:Behind', 'Left', 'Behind'), true);
});

test('stripFrontBackToken and detectFrontBackPairs support unified Front / Mid / Back and Over / Under conventions', () => {
  assert.deepEqual(stripFrontBackToken('Bufanda Medio'), {
    role: 'mid',
    stem: 'bufanda',
    displayStem: 'Bufanda',
  });
  assert.deepEqual(stripFrontBackToken('Hair-Over'), {
    role: 'front',
    stem: 'hair',
    displayStem: 'Hair',
  });
  assert.deepEqual(stripFrontBackToken('Hair-Under'), {
    role: 'back',
    stem: 'hair',
    displayStem: 'Hair',
  });

  const customSlots: CustomRigSlotDef[] = [
    {
      id: 'bufanda_front',
      label: 'Bufanda Frente',
      parentSlotId: 'torso',
      axisGroup: 'body',
      zPosition: 'aboveParent',
      views: 'all',
      defaultPivot9: 'top-center',
      sourcePaths: ['Custom/Bufanda-Front'],
    },
    {
      id: 'bufanda_mid',
      label: 'Bufanda Medio',
      parentSlotId: 'torso',
      axisGroup: 'body',
      zPosition: 'aboveParent',
      views: 'all',
      defaultPivot9: 'top-center',
      sourcePaths: ['Custom/Bufanda-Mid'],
    },
    {
      id: 'bufanda_back',
      label: 'Bufanda Trasero',
      parentSlotId: 'torso',
      axisGroup: 'body',
      zPosition: 'behindParent',
      views: 'all',
      defaultPivot9: 'top-center',
      sourcePaths: ['Custom/Bufanda-Back'],
    },
  ];
  const pairs = detectFrontBackPairs([], [], customSlots);
  assert.equal(pairs.length, 1);
  assert.deepEqual(pairs[0].middleSlots, ['bufanda_mid']);
  assert.equal(
    findFrontBackPairForSelection(['bufanda_front', 'bufanda_mid', 'bufanda_back'], pairs)?.pairId,
    pairs[0].pairId
  );
});

test('Dual-axis matrix composition has zero discontinuity across |yaw| === |pitch| on headBase', () => {
  const bundle = buildTestBundle();
  const yawKeys = {
    minus1: suggestFullHeadPose(bundle, 'q3', 'yaw', 'minus1'),
    plus1: suggestFullHeadPose(bundle, 'q3', 'yaw', 'plus1'),
  };
  const pitchKeys = {
    minus1: suggestFullHeadPose(bundle, 'q3', 'pitch', 'minus1'),
    plus1: suggestFullHeadPose(bundle, 'q3', 'pitch', 'plus1'),
  };
  const hb = { x: 400, y: 180, w: 320, h: 360 };
  const sampleCorners = [
    { x: hb.x, y: hb.y },
    { x: hb.x + hb.w, y: hb.y },
    { x: hb.x + hb.w, y: hb.y + hb.h },
    { x: hb.x, y: hb.y + hb.h },
  ];

  // Sweep yaw through |yaw| = |pitch| while holding pitch at +1 and -1
  for (const pitch of [-1, 1] as const) {
    let prevPts: Array<{ x: number; y: number }> | null = null;
    for (let i = -100; i <= 100; i++) {
      const yaw = i / 100;
      const axes = evaluateHeadSlotAxes('headBase', yaw, pitch, yawKeys, pitchKeys);
      const mat = buildDualAxisMat2D(hb, axes.yawT, axes.pitchT);
      const pts = sampleCorners.map((pt) => applyMat2DToPoint(mat, pt));
      if (prevPts) {
        for (let c = 0; c < pts.length; c++) {
          const stepDist = Math.hypot(pts[c].x - prevPts[c].x, pts[c].y - prevPts[c].y);
          assert.ok(
            stepDist < 1.5,
            `Discontinuity jump of ${stepDist.toFixed(2)}px at pitch=${pitch}, yaw=${yaw}`
          );
        }
      }
      prevPts = pts;
    }
  }
});

test('Body pitch keeps legs strictly fixed, compresses torso vertically in both +1/-1, retracts torsoShadow on -1, and gives arms follow-through shoulder rotation', () => {
  const bundle = buildTestBundle();
  const views = ['fr', 'q3', 'profile', 'back34', 'back0'] as const;

  for (const ang of views) {
    const back = suggestFullBodyPitchPose(bundle, 'minus1', ang);
    const fwd = suggestFullBodyPitchPose(bundle, 'plus1', ang);
    const params = getBodyPitchPerspectiveParams(ang);

    // Legs NEVER shift, compress, or rotate on vertical body pitch
    for (const pose of [back, fwd]) {
      assert.equal(pose.legs.dx, 0, `${ang}: legs dx must stay 0`);
      assert.equal(pose.legs.dy, 0, `${ang}: legs dy must stay 0`);
      assert.equal(pose.legs.scaleX, 1, `${ang}: legs scaleX must stay 1`);
      assert.equal(pose.legs.scaleY, 1, `${ang}: legs scaleY must stay 1`);
      assert.equal(pose.legs.rotation, 0, `${ang}: legs rotation must stay 0`);
      assert.equal(pose.torso.pivot9, 'bottom-center', `${ang}: torso must pivot bottom-center`);
      assert.equal(pose.torso.dx, 0, `${ang}: torso dx stays 0`);
      assert.equal(pose.torso.scaleX, 1, `${ang}: torso scaleX stays 1 (trapezoid warp widens only shoulders)`);
    }

    // Both forward (+1) and chest-up backward (-1) foreshorten vertically (scaleY < 1)
    assert.ok(fwd.torso.scaleY < 1, `${ang}: forward lean compresses torso height`);
    assert.ok(back.torso.scaleY < 1, `${ang}: backward chest-up lean foreshortens torso height (< 1)`);
    assert.ok(fwd.torso.dy > 0, `${ang}: forward lean settles chest subtly down (dy > 0)`);
    assert.ok(back.torso.dy < 0, `${ang}: backward chest-up lifts upper chest subtly (dy < 0)`);

    // Backward chest-up retracts shadow toward base (bottom-center) as top catches light
    assert.ok(back.torsoShadow.dy > 0, `${ang}: backward torsoShadow settles toward base`);
    assert.ok(back.torsoShadow.scaleY < 1, `${ang}: backward torsoShadow contracts vertically`);
    assert.equal(back.torsoShadow.pivot9, 'bottom-center');

    // Arms inherit torso drop/lift AND apply subtle shoulder follow-through rotation (non-zero)
    assert.ok(fwd.armRight.dy > 0 && fwd.armLeft.dy > 0, `${ang}: arms drop with forward shoulder tilt`);
    assert.ok(fwd.armRight.scaleY < 1 && fwd.armLeft.scaleY < 1, `${ang}: arms foreshorten vertically forward`);
    assert.ok(back.armRight.dy < 0 && back.armLeft.dy < 0, `${ang}: arms lift with backward chest-up tilt`);
    assert.ok(fwd.armRight.rotation !== 0 && fwd.armLeft.rotation !== 0, `${ang}: forward arms apply follow-through rotation`);
    assert.ok(back.armRight.rotation !== 0 && back.armLeft.rotation !== 0, `${ang}: backward arms apply gravity follow-through rotation`);

    // Back collar counter-motion rises on front/3/4/profile forward lean
    if (ang === 'fr' || ang === 'q3' || ang === 'profile') {
      assert.ok(params.topScaleXDelta > 0, `${ang}: forward lean widens shoulders toward camera`);
      assert.ok(fwd.shirtBack.dy < 0, `${ang}: shirtBack must rise in counter-motion behind neck on forward lean`);
      assert.ok(fwd.neckBody.dy > 0, `${ang}: front collar dips down slightly on forward lean`);
    }
  }

  // 3/4 and profile lean toward viewer-left (facingSign === -1) with real spine arc & cervical tilt
  const q3Params = getBodyPitchPerspectiveParams('q3');
  const profParams = getBodyPitchPerspectiveParams('profile');
  const frParams = getBodyPitchPerspectiveParams('fr');
  assert.equal(frParams.facingSign, 0);
  assert.equal(frParams.cervicalRotRad, 0);
  assert.equal(q3Params.facingSign, -1);
  assert.ok(q3Params.spineArcDxFracW > q3Params.topShiftFracW && q3Params.cervicalRotRad > 0);
  assert.ok(profParams.spineArcDxFracW > q3Params.spineArcDxFracW, 'Profile has stronger diagonal spine arc than 3/4');

  // 3/4 near arm (armLeft) foreshortens slightly stronger than far arm (armRight)
  const q3Fwd = suggestFullBodyPitchPose(bundle, 'plus1', 'q3');
  assert.ok(
    q3Fwd.armLeft.scaleY < q3Fwd.armRight.scaleY,
    `Expected near armLeft (${q3Fwd.armLeft.scaleY}) to foreshorten more than far armRight (${q3Fwd.armRight.scaleY}) in 3/4`
  );
  assert.ok(
    q3Fwd.armLeft.dy >= q3Fwd.armRight.dy,
    'Near armLeft shoulder drops at least as far as far armRight in 3/4'
  );
});

test('Body dual-axis matrix composition (bodyTurn x bodyPitch) is continuous across |turn| === |pitch|', () => {
  const bundle = buildTestBundle();
  const bodyKeys = {
    minus1: suggestFullBodyPose(bundle, 'minus1', 'q3'),
    zero: getBodyPitchKeys(createNeutralPoseProfile('t'), 'q3').zero,
    plus1: suggestFullBodyPose(bundle, 'plus1', 'q3'),
  };
  const bodyPitchKeys = {
    minus1: suggestFullBodyPitchPose(bundle, 'minus1', 'q3'),
    zero: getBodyPitchKeys(createNeutralPoseProfile('t'), 'q3').zero,
    plus1: suggestFullBodyPitchPose(bundle, 'plus1', 'q3'),
  };
  const torsoBounds = { x: 360, y: 420, w: 280, h: 360 };
  const sampleCorners = [
    { x: torsoBounds.x, y: torsoBounds.y },
    { x: torsoBounds.x + torsoBounds.w, y: torsoBounds.y },
    { x: torsoBounds.x + torsoBounds.w, y: torsoBounds.y + torsoBounds.h },
    { x: torsoBounds.x, y: torsoBounds.y + torsoBounds.h },
  ];

  for (const bodyPitch of [-1, 1] as const) {
    let prevPts: Array<{ x: number; y: number }> | null = null;
    for (let i = -100; i <= 100; i++) {
      const bodyTurn = i / 100;
      const axes = evaluateBodySlotAxes('torso', bodyTurn, bodyPitch, bodyKeys, bodyPitchKeys);
      const mat = buildDualAxisMat2D(torsoBounds, axes.turnT, axes.pitchT);
      const pts = sampleCorners.map((pt) => applyMat2DToPoint(mat, pt));
      if (prevPts) {
        for (let c = 0; c < pts.length; c++) {
          const stepDist = Math.hypot(pts[c].x - prevPts[c].x, pts[c].y - prevPts[c].y);
          assert.ok(
            stepDist < 1.5,
            `Body discontinuity jump of ${stepDist.toFixed(2)}px at bodyPitch=${bodyPitch}, bodyTurn=${bodyTurn}`
          );
        }
      }
      prevPts = pts;
    }
  }
});

test('bodyPitch backward compatibility, follow-head coupling, and rigged-axis detection work cleanly', () => {
  const legacyProfile = createNeutralPoseProfile('legacy_bp');
  delete (legacyProfile as { bodyPitch?: unknown }).bodyPitch;
  delete (legacyProfile as { bodyPitchByView?: unknown }).bodyPitchByView;

  const fallbackKeys = getBodyPitchKeys(legacyProfile, 'q3');
  assert.equal(fallbackKeys.plus1.torso.dx, 0);
  assert.equal(fallbackKeys.plus1.torso.dy, 0);
  assert.equal(fallbackKeys.plus1.torso.scaleY, 1);
  assert.ok(!getRiggedAxesForView(legacyProfile, 'q3').includes('bodyPitch'));

  // Calibrated bodyPitch appears in rigged axes
  legacyProfile.bodyPitchByView = {
    q3: {
      ...fallbackKeys,
      plus1: {
        ...fallbackKeys.plus1,
        torso: { ...NEUTRAL_TRANSFORM, scaleY: 0.94, pivot9: 'bottom-center' },
      },
    },
  };
  assert.ok(getRiggedAxesForView(legacyProfile, 'q3').includes('bodyPitch'));

  // Follow-head coupling clamps cleanly to [-1, 1]
  assert.equal(
    resolveEffectiveBodyPitch({ ...DEFAULT_EXPRESSION, bodyPitch: 0.25, pitch: 0.5, bodyPitchFollowHead: false }),
    0.25
  );
  const coupled = resolveEffectiveBodyPitch({
    ...DEFAULT_EXPRESSION,
    bodyPitch: 0.2,
    pitch: 0.5,
    bodyPitchFollowHead: true,
  });
  assert.ok(
    Math.abs(coupled - (0.2 + 0.5 * BODY_PITCH_FOLLOW_HEAD_FACTOR)) < 0.001,
    `Expected coupled bodyPitch ≈ ${(0.2 + 0.5 * BODY_PITCH_FOLLOW_HEAD_FACTOR).toFixed(3)}, got ${coupled}`
  );
  assert.equal(
    resolveEffectiveBodyPitch({
      ...DEFAULT_EXPRESSION,
      bodyPitch: 0.9,
      pitch: 1,
      bodyPitchFollowHead: true,
    }),
    1
  );
});

test('animated gestures validate, evaluate, and compose bodyPitchDelta including new torso-lean presets', () => {
  const rawPaths = [
    'Aren/Torso/Base',
    'Aren/Face/Eyes/Open/Right',
    'Aren/Face/Eyes/Open/Left',
    'Aren/Face/Eyes/Closed/Right',
    'Aren/Face/Eyes/Closed/Left',
    'Aren/Face/Brows/Neutral/Right',
    'Aren/Face/Brows/Neutral/Left',
    'Aren/Face/Mouth/Neutral/A',
    'Aren/Face/Mouth/Rest/Neutral',
  ];
  const rawLayers: Record<string, RawLayerEntry> = {};
  const rawImages: Record<string, HTMLImageElement | HTMLCanvasElement> = {};
  const slotMap: Record<string, string> = {};
  rawPaths.forEach((p, idx) => {
    rawLayers[p] = makeLayer(p, 200, 200, 120, 160, idx + 1);
    rawImages[p] = fakeImage;
    slotMap[p] = p;
  });
  const rigDef = createFlexibleRigDefinition('bp_ag_rig', 'BP AG Rig', {});
  const bundle = buildRigBundleFromRaw(
    'bp_ag_rig.psd',
    true,
    600,
    800,
    rawLayers,
    rawImages,
    slotMap,
    rigDef
  );

  // Validation preserves and clamps bodyPitchDelta in [-1, 1]
  const norm = validateAndNormalizeAnimatedGesture(
    {
      name: 'Prueba Inclinación',
      category: 'Cuerpo',
      channels: ['headBody'],
      mouthMode: 'none',
      exitMode: 'return_to_base',
      loopable: false,
      keyframes: [
        { label: 'Adelante', durationFrames: 6, transition: 'hold', bodyPitchDelta: 1.8 },
        { label: 'Atrás', durationFrames: 6, transition: 'hold', bodyPitchDelta: -1.4 },
      ],
    },
    bundle
  );
  assert.ok(norm.ok);
  assert.equal(norm.preset.keyframes[0].bodyPitchDelta, 1);
  assert.equal(norm.preset.keyframes[1].bodyPitchDelta, -1);

  const res = evaluateAnimatedGestureFrame({
    preset: norm.preset,
    elapsedSec: 0.05,
    baseExpr: { ...DEFAULT_EXPRESSION, bodyPitch: -0.2 },
    capabilities: bundle.capabilities,
    animationStyle: 'limitada',
    view: 'q3',
  });
  assert.ok(res.active);
  assert.equal(res.deltas.bodyPitch, 1);
  const applied = applyAnimatedGestureToExpression(
    { ...DEFAULT_EXPRESSION, bodyPitch: -0.2 },
    res,
    0.05
  );
  assert.ok(Math.abs((applied.bodyPitch ?? 0) - 0.8) < 1e-6);

  // Verify all 5 new built-in gestures exist and use bodyPitchDelta
  const newIds = [
    'inclinacion_saludo',
    'suspiro_desanimo',
    'curiosidad_acercarse',
    'sobresalto_atras',
    'carcajada_inclinada',
  ];
  for (const id of newIds) {
    const preset = DEFAULT_ANIMATED_GESTURES.find((p) => p.id === id);
    assert.ok(preset, `Missing built-in gesture ${id}`);
    assert.ok(
      preset.keyframes.some((kf) => typeof kf.bodyPitchDelta === 'number' && Math.abs(kf.bodyPitchDelta) > 0.2),
      `Expected ${id} to animate bodyPitchDelta`
    );
    const sample = evaluateAnimatedGestureFrame({
      preset,
      elapsedSec: 0.45,
      baseExpr: DEFAULT_EXPRESSION,
      capabilities: bundle.capabilities,
      animationStyle: 'fluida',
      view: 'q3',
    });
    assert.ok(sample.active, `Expected ${id} to evaluate cleanly`);
  }

  // Verify AI direction schema and normalizer expose & clamp bodyPitch and related axes
  const schema = buildAiDirectionJsonSchema(
    bundle.capabilities,
    DEFAULT_GESTURES.map((g) => g.id),
    bundle.rigDefinition
  ) as {
    properties: {
      gestureBeats: {
        items: { properties: { overrides: { properties: Record<string, unknown> } } };
      };
    };
  };
  const ovProps = schema.properties.gestureBeats.items.properties.overrides.properties;
  assert.ok(ovProps.bodyPitch);
  assert.ok(ovProps.bodyTurn);
  assert.ok(ovProps.headYaw);
  assert.ok(ovProps.headPitch);
  assert.ok(summarizeTurnCoefficientsForAi().bodyPitchPerspective.waistLocked);

  const normalized = normalizeDirectionForRig(
    {
      viewBeats: [
        {
          id: 'vb1',
          startSec: 0,
          endSec: 2,
          ang: 'q3',
          flipX: false,
          framing: 'full',
          transition: 'cut',
          transitionFrames: 2,
        },
      ],
      gestureBeats: [
        {
          id: 'gb1',
          startSec: 0,
          endSec: 2,
          gestureId: DEFAULT_GESTURES[0].id,
          overrides: { bodyPitch: 1.5, headPitch: -1.8 },
        },
      ],
    },
    bundle,
    DEFAULT_GESTURES,
    2
  );
  assert.equal(normalized.gestureBeats[0].overrides?.bodyPitch, 1);
  assert.equal(normalized.gestureBeats[0].overrides?.headPitch, -1);

  // Verify sceneDirector composes animated gesture bodyPitchDelta onto scene frame
  const richCaps = {
    ...bundle.capabilities,
    eyeStates: ['Open', 'Closed', 'Softly-Closed', 'Upper-Closed', 'Tight-Closed', 'Wide-Open', 'Lower-Lifted'],
    hasBrows: true,
    browStates: ['Neutral', 'Raised', 'Sad'],
    mouthCharts: ['Neutral', 'Wide-Open', 'Smirk'],
    restingMouths: ['Neutral', 'Wide-Smile', 'Smile-Teeth'],
  };
  const sceneFrame = evaluateSceneFrame(
    {
      id: 'sc_bp_test',
      version: '1.0',
      name: 'BP Scene',
      durationSec: 2,
      fps: 24,
      animationStyle: 'fluida',
      audioName: '',
      transcriptName: '',
      transcript: { words: [] },
      enableHairLag: false,
      enableAutoBlink: false,
      updatedAt: 0,
      lipSync: [],
      viewBeats: normalized.viewBeats,
      gestureBeats: [
        {
          id: 'gb1',
          startSec: 0,
          endSec: 2,
          gestureId: DEFAULT_GESTURES[0].id,
          overrides: { bodyPitch: 0.1 },
        },
      ],
      accents: [
        {
          id: 'ac_bow',
          timeSec: 0,
          durationSec: 1.25,
          kind: 'animated_gesture',
          gesturePresetId: 'inclinacion_saludo',
        },
      ],
    } as unknown as Parameters<typeof evaluateSceneFrame>[0],
    0.55,
    DEFAULT_GESTURES,
    richCaps,
    bundle.rigDefinition,
    DEFAULT_ANIMATED_GESTURES
  );
  assert.ok(
    (sceneFrame.expr.bodyPitch ?? 0) > 0.5,
    `Expected bow gesture to lean torso forward in scene, got ${sceneFrame.expr.bodyPitch}`
  );
});

test('Task 6: AI direction schema, validator and normalizer expose and clamp browR/L/y/r and workshop preserves pupR/L & brow deltas', () => {
  const rawPaths = [
    'Aren/Torso/Base',
    'Aren/Face/Eyes/Open/Right',
    'Aren/Face/Eyes/Open/Left',
    'Aren/Face/Brows/Neutral/Right',
    'Aren/Face/Brows/Neutral/Left',
    'Aren/Face/Mouth/Neutral/A',
    'Aren/Face/Mouth/Rest/Neutral',
  ];
  const rawLayers: Record<string, RawLayerEntry> = {};
  const rawImages: Record<string, HTMLImageElement | HTMLCanvasElement> = {};
  const slotMap: Record<string, string> = {};
  rawPaths.forEach((p, idx) => {
    rawLayers[p] = makeLayer(p, 200, 200, 120, 160, idx + 1);
    rawImages[p] = fakeImage;
    slotMap[p] = p;
  });
  const rigDef = createFlexibleRigDefinition('t6_rig', 'T6 Rig', {});
  const bundle = buildRigBundleFromRaw('t6_rig.psd', true, 600, 800, rawLayers, rawImages, slotMap, rigDef);
  bundle.capabilities.hasBrows = true;
  bundle.capabilities.browStates = ['Neutral', 'Raised', 'Downward'];
  bundle.capabilities.hasSeparatePupils = true;

  const schema = buildAiDirectionJsonSchema(
    bundle.capabilities,
    DEFAULT_GESTURES.map((g) => g.id),
    bundle.rigDefinition
  ) as {
    properties: {
      gestureBeats: {
        items: { properties: { overrides: { properties: Record<string, unknown> } } };
      };
    };
  };
  const ovProps = schema.properties.gestureBeats.items.properties.overrides.properties;
  assert.ok(ovProps.browR);
  assert.ok(ovProps.browL);
  assert.ok(ovProps.browRy);
  assert.ok(ovProps.browLy);
  assert.ok(ovProps.browRr);
  assert.ok(ovProps.browLr);

  const report = validateSceneAgainstRig(
    {
      durationSec: 2,
      viewBeats: [
        {
          id: 'vb1',
          startSec: 0,
          endSec: 2,
          ang: 'q3',
          flipX: false,
          framing: 'bust',
          transition: 'cut',
          transitionFrames: 4,
        },
      ],
      gestureBeats: [
        {
          id: 'gb1',
          startSec: 0,
          endSec: 2,
          gestureId: DEFAULT_GESTURES[0].id,
          overrides: {
            browR: 'NoExiste' as never,
            browRy: 40,
            browRr: -60,
          },
        },
      ],
    },
    bundle,
    DEFAULT_GESTURES
  );
  assert.ok(report.warnings.some((w) => w.code === 'unsupported_brow_r'));
  assert.ok(report.warnings.some((w) => w.code === 'brow_override_out_of_range'));

  const normDir = normalizeDirectionForRig(
    {
      viewBeats: [
        {
          id: 'vb1',
          startSec: 0,
          endSec: 2,
          ang: 'q3',
          flipX: false,
          framing: 'bust',
          transition: 'cut',
          transitionFrames: 4,
        },
      ],
      gestureBeats: [
        {
          id: 'gb1',
          startSec: 0,
          endSec: 2,
          gestureId: DEFAULT_GESTURES[0].id,
          overrides: {
            browR: 'Raised',
            browL: 'NoExiste' as never,
            browRy: -30,
            browLy: 25,
            browRr: -45,
            browLr: 45,
          },
        },
      ],
    },
    bundle,
    DEFAULT_GESTURES,
    2
  );
  assert.equal(normDir.gestureBeats[0].overrides?.browR, 'Raised');
  assert.equal(normDir.gestureBeats[0].overrides?.browL, undefined);
  assert.equal(normDir.gestureBeats[0].overrides?.browRy, -16);
  assert.equal(normDir.gestureBeats[0].overrides?.browLy, 16);
  assert.equal(normDir.gestureBeats[0].overrides?.browRr, -28);
  assert.equal(normDir.gestureBeats[0].overrides?.browLr, 28);

  const agNorm = validateAndNormalizeAnimatedGesture(
    {
      name: 'Ceja y pupila',
      category: 'Personalizado',
      channels: ['eyes', 'brows', 'effects'],
      mouthMode: 'none',
      exitMode: 'return_to_base',
      loopable: false,
      keyframes: [
        {
          label: 'Pose',
          durationFrames: 4,
          transition: 'hold',
          pupR: 'Wide-Pupils',
          pupL: 'Narrow-Pupils',
          browRyDelta: -10,
          browRrDelta: 25,
          bodySquashX: 1.08,
          camShake: 4,
        },
      ],
    },
    bundle
  );
  assert.equal(agNorm.ok, true);
  if (!agNorm.ok) return;
  assert.equal(agNorm.preset.keyframes[0].pupR, 'Wide-Pupils');
  assert.equal(agNorm.preset.keyframes[0].pupL, 'Narrow-Pupils');
  assert.equal(agNorm.preset.keyframes[0].browRrDelta, 25);
  assert.equal(agNorm.preset.keyframes[0].bodySquashX, 1.08);
  assert.equal(agNorm.preset.keyframes[0].camShake, 4);
});

test('Task 10: roll (+1 = character right, mirrored with flipX), limits ±14°/±11°, 25/75/-16% splits, fixed legs, AI clamp, and mirrored onionSkinZero', () => {
  const degFromMat = (m: readonly number[]) => (Math.atan2(m[1], m[0]) * 180) / Math.PI;

  // 1. Angle limits: body ±14° (non-profile) / ±11° (profile); head ±22° / ±20°
  assert.deepEqual(getLateralRollLimitsDeg('q3'), { bodyMaxDeg: 14, headMaxDeg: 22 });
  assert.deepEqual(getLateralRollLimitsDeg('fr'), { bodyMaxDeg: 14, headMaxDeg: 22 });
  assert.deepEqual(getLateralRollLimitsDeg('profile'), { bodyMaxDeg: 11, headMaxDeg: 20 });

  // 2. Hierarchy roll splits: legs pinned (0°), torso ±14° (±11° profile), neck 25% of headRoll, skull 75% extra (100% total), backHair -16% gravity counter-roll
  const mkSolved = () =>
    ({
      legs: { slotId: 'legs', worldMatrix: [...IDENTITY_MAT2D], localMatrix: [...IDENTITY_MAT2D], netDx: 0, netDy: 0 },
      torso: { slotId: 'torso', worldMatrix: [...IDENTITY_MAT2D], localMatrix: [...IDENTITY_MAT2D], netDx: 0, netDy: 0 },
      neck: { slotId: 'neck', worldMatrix: [...IDENTITY_MAT2D], localMatrix: [...IDENTITY_MAT2D], netDx: 0, netDy: 0 },
      headBase: { slotId: 'headBase', worldMatrix: [...IDENTITY_MAT2D], localMatrix: [...IDENTITY_MAT2D], netDx: 0, netDy: 0 },
      backHair: { slotId: 'backHair', worldMatrix: [...IDENTITY_MAT2D], localMatrix: [...IDENTITY_MAT2D], netDx: 0, netDy: 0 },
    }) as unknown as Record<string, import('../parentHierarchy').SolvedSlotTransform>;

  // Body roll only in q3 (+1 -> +14°), legs stay 0°
  const bodySolved = mkSolved();
  applyLateralRollToHierarchy({
    solvedHierarchy: bodySolved,
    ang: 'q3',
    bodyRoll: 1.5, // clamped to +1
    headRoll: 0,
    waistPivot: { x: 400, y: 650 },
    neckJointLocal: { x: 400, y: 380 },
  });
  assert.ok(Math.abs(degFromMat(bodySolved.legs.worldMatrix)) < 1e-6, 'legs must NEVER rotate on bodyRoll');
  assert.ok(Math.abs(degFromMat(bodySolved.torso.worldMatrix) - 14) < 1e-4);

  // Body roll in profile (-1 -> -11°)
  const profileBodySolved = mkSolved();
  applyLateralRollToHierarchy({
    solvedHierarchy: profileBodySolved,
    ang: 'profile',
    bodyRoll: -2, // clamped to -1
    headRoll: 0,
    waistPivot: { x: 400, y: 650 },
    neckJointLocal: { x: 400, y: 380 },
  });
  assert.ok(Math.abs(degFromMat(profileBodySolved.legs.worldMatrix)) < 1e-6);
  assert.ok(Math.abs(degFromMat(profileBodySolved.torso.worldMatrix) - -11) < 1e-4);

  // Head roll split (+1 -> 22° total in q3): neck 25% (5.5°), headBase 100% (22°), backHair -16% gravity counter-roll (22 * 0.84 = 18.48°)
  const headSolved = mkSolved();
  applyLateralRollToHierarchy({
    solvedHierarchy: headSolved,
    ang: 'q3',
    bodyRoll: 0,
    headRoll: 1,
    waistPivot: { x: 400, y: 650 },
    neckJointLocal: { x: 400, y: 380 },
    skullJointLocalFromNeck: { x: 400, y: 340 },
    backHairBounds: { x: 320, y: 150, w: 160, h: 240 },
  });
  assert.ok(Math.abs(degFromMat(headSolved.legs.worldMatrix)) < 1e-6);
  assert.ok(Math.abs(degFromMat(headSolved.torso.worldMatrix)) < 1e-6);
  assert.ok(Math.abs(degFromMat(headSolved.neck.worldMatrix) - 5.5) < 1e-4);
  assert.ok(Math.abs(degFromMat(headSolved.headBase.worldMatrix) - 22) < 1e-4);
  assert.ok(Math.abs(degFromMat(headSolved.backHair.worldMatrix) - 22 * (1 - 0.16)) < 1e-4);

  // 3. Gesture roll matches static roll sign (+1 = character right, NOT inverted by flipSign when flipX=true)
  const rawPaths = [
    'Aren/Torso/Base',
    'Aren/Head/Head-Base',
    'Aren/Face/Eyes/Open/Right',
    'Aren/Face/Eyes/Open/Left',
    'Aren/Face/Mouth/Neutral/A',
    'Aren/Face/Mouth/Rest/Neutral',
  ];
  const rawLayers: Record<string, RawLayerEntry> = {};
  const rawImages: Record<string, HTMLImageElement | HTMLCanvasElement> = {};
  const slotMap: Record<string, string> = {};
  rawPaths.forEach((p, idx) => {
    rawLayers[p] = makeLayer(p, 200, 200, 120, 160, idx + 1);
    rawImages[p] = fakeImage;
    slotMap[p] = p;
  });
  const rigDef = createFlexibleRigDefinition('t10_rig', 'T10 Rig', {});
  const bundle = buildRigBundleFromRaw('t10_rig.psd', true, 600, 800, rawLayers, rawImages, slotMap, rigDef);
  const duda = DEFAULT_ANIMATED_GESTURES.find((g) => g.id === 'duda_ladeo')!;
  assert.ok(duda);
  const rollNormal = evaluateAnimatedGestureFrame({
    preset: duda,
    elapsedSec: 5 / 24,
    baseExpr: { ...DEFAULT_EXPRESSION, ang: 'fr', flipX: false },
    capabilities: bundle.capabilities,
    animationStyle: 'limitada',
    view: 'fr',
    flipX: false,
  });
  const rollFlipped = evaluateAnimatedGestureFrame({
    preset: duda,
    elapsedSec: 5 / 24,
    baseExpr: { ...DEFAULT_EXPRESSION, ang: 'fr', flipX: true },
    capabilities: bundle.capabilities,
    animationStyle: 'limitada',
    view: 'fr',
    flipX: true,
  });
  assert.ok(rollNormal.deltas.headRoll > 0);
  assert.ok(rollNormal.deltas.bodyRoll > 0);
  assert.equal(rollFlipped.deltas.headRoll, rollNormal.deltas.headRoll);
  assert.equal(rollFlipped.deltas.bodyRoll, rollNormal.deltas.bodyRoll);

  // 4. AI clamping on headRoll / bodyRoll outside [-1, 1]
  const aiOut = normalizeDirectionForRig(
    {
      viewBeats: [{ id: 'vb1', startSec: 0, endSec: 2, ang: 'fr', flipX: false, framing: 'bust', transition: 'cut', transitionFrames: 4 }],
      gestureBeats: [{ id: 'gb1', startSec: 0, endSec: 2, gestureId: DEFAULT_GESTURES[0].id, overrides: { headRoll: 3.5, bodyRoll: -2.2 } }],
    },
    bundle,
    DEFAULT_GESTURES,
    2
  );
  assert.equal(aiOut.gestureBeats[0].overrides?.headRoll, 1);
  assert.equal(aiOut.gestureBeats[0].overrides?.bodyRoll, -1);

  // 5. onionSkinZero mirrors canvas with scale(-1, 1) when flipX is active
  const scaleCalls: Array<[number, number]> = [];
  const fakeCtx = {
    setTransform: () => {},
    transform: () => {},
    rotate: () => {},
    clearRect: () => {},
    save: () => {},
    restore: () => {},
    translate: () => {},
    scale: (sx: number, sy: number) => {
      scaleCalls.push([sx, sy]);
    },
    drawImage: () => {},
    beginPath: () => {},
    rect: () => {},
    clip: () => {},
    fillRect: () => {},
    globalAlpha: 1,
    filter: 'none',
  };
  const fakeCanvas = {
    clientWidth: 400,
    clientHeight: 400,
    width: 400,
    height: 400,
    getContext: () => fakeCtx,
  } as unknown as HTMLCanvasElement;
  const g = globalThis as unknown as { window?: { devicePixelRatio?: number } };
  const prevWindow = g.window;
  g.window = { devicePixelRatio: 1 };
  try {
    paintRigStage(
      fakeCanvas,
      bundle,
      { ...DEFAULT_EXPRESSION, ang: 'fr', flipX: true, yaw: 0.5 },
      createNeutralPoseProfile('t10'),
      { view: 'full', onionSkinZero: true, showGizmo: false }
    );
  } finally {
    g.window = prevWindow;
  }
  const flipMirrorCount = scaleCalls.filter(([sx, sy]) => sx === -1 && sy === 1).length;
  assert.ok(
    flipMirrorCount >= 2,
    `Expected scale(-1, 1) to be applied to both onionSkinZero ghost and active pose, got ${flipMirrorCount}`
  );

  // 6. Pitch-only pose applies zero lateral rotation (no +2.2°*pitch asymmetry in makeHeadMotion)
  const pitchRotateCalls: number[] = [];
  const pitchCtx = {
    ...fakeCtx,
    rotate: (rad: number) => {
      pitchRotateCalls.push(rad);
    },
  };
  const pitchCanvas = {
    clientWidth: 400,
    clientHeight: 400,
    width: 400,
    height: 400,
    getContext: () => pitchCtx,
  } as unknown as HTMLCanvasElement;
  g.window = { devicePixelRatio: 1 };
  try {
    paintRigStage(
      pitchCanvas,
      bundle,
      { ...DEFAULT_EXPRESSION, ang: 'fr', pitch: 1, neck: 0, headRoll: 0, bodyRoll: 0 },
      createNeutralPoseProfile('t10_pitch'),
      { view: 'full', onionSkinZero: false, showGizmo: false }
    );
  } finally {
    g.window = prevWindow;
  }
  const nonZeroRotations = pitchRotateCalls.filter((r) => Math.abs(r) > 1e-6);
  assert.equal(nonZeroRotations.length, 0, 'Pitch without neck/roll must not inject lateral rotation');
});

test('Frontal body yaw preserves same screen direction as head yaw (-1 left, +1 right) and tucks receding arm cleanly inside torso edge', () => {
  const rawPaths = [
    'Fr/Head/Head-Base',
    'Fr/Face/Nose',
    'Fr/Body/Torso/Base',
    'Fr/Body/Legs/Base',
    'Fr/Neck/Base/Color',
    'Fr/Body/Neck-Collar',
    'Fr/Arms/Left/Over',
    'Fr/Arms/Right/Over',
  ];
  const rawLayers: Record<string, RawLayerEntry> = {};
  const rawImages: Record<string, HTMLImageElement | HTMLCanvasElement> = {};
  const slotMap: Record<string, string> = {};
  const fakeImage = { width: 100, height: 100 } as unknown as HTMLCanvasElement;
  rawPaths.forEach((p, idx) => {
    const bounds = p.includes('Torso')
      ? { x: 230, y: 340, w: 140, h: 180 }
      : p.includes('Arms/Left')
        ? { x: 350, y: 350, w: 40, h: 160 }
        : p.includes('Arms/Right')
          ? { x: 210, y: 350, w: 40, h: 160 }
          : { x: 240, y: 180, w: 120, h: 140 };
    rawLayers[p] = makeLayer(p, bounds.x, bounds.y, bounds.w, bounds.h, idx + 1);
    rawImages[p] = fakeImage;
    slotMap[p] = p;
  });
  const rigDef = createFlexibleRigDefinition('fr_yaw_parity', 'FR Parity', {});
  const bundle = buildRigBundleFromRaw('fr_yaw.psd', true, 600, 800, rawLayers, rawImages, slotMap, rigDef);

  const headLeft = suggestFullHeadPose(bundle, 'fr', 'yaw', 'minus1');
  const headRight = suggestFullHeadPose(bundle, 'fr', 'yaw', 'plus1');
  const bodyLeft = suggestFullBodyPose(bundle, 'minus1', 'fr');
  const bodyRight = suggestFullBodyPose(bundle, 'plus1', 'fr');

  // Same screen sign convention (-1 = left, +1 = right) for torso center & head nose
  assert.ok(headLeft.nose.dx < 0 && bodyLeft.torso.dx < 0, '-1 moves both head features and torso leftward');
  assert.ok(headRight.nose.dx > 0 && bodyRight.torso.dx > 0, '+1 moves both head features and torso rightward');
  assert.equal(bodyLeft.torso.dx, -bodyRight.torso.dx, 'Frontal torso yaw dx is symmetric between -1 and +1');

  // Receding arm tucks inward toward torso center with horizontal foreshortening
  assert.ok(bodyRight.armLeft.dx < 0 && bodyRight.armLeft.scaleX < 1, 'On +1 (turn right), screen-right arm (armLeft) tucks left behind torso');
  assert.ok(bodyLeft.armRight.dx > 0 && bodyLeft.armRight.scaleX < 1, 'On -1 (turn left), screen-left arm (armRight) tucks right behind torso');
  assert.equal(bodyRight.armLeft.dx, -bodyLeft.armRight.dx, 'Receding arm tuck distance is symmetric between +1 and -1');
  assert.equal(bodyRight.armRight.dx, -bodyLeft.armLeft.dx, 'Advancing arm shift is symmetric between +1 and -1');
});

test('collectHeadSlotSourceBounds resolves canonical Frt/Aren prefixes and propagates headBase Pitch foreshortening without live renderedBounds', () => {
  const rawBundle = buildTestBundle();
  const bundle = {
    ...rawBundle,
    rigDefinition: {
      ...rawBundle.rigDefinition,
      hierarchyCompensation: 'socket_deltas_only' as const,
    },
  };

  assert.equal(headAngleToInternalPrefix('fr'), 'Frt');
  assert.equal(headAngleToInternalPrefix('q3'), 'Aren');
  assert.equal(headAngleToInternalPrefix('profile'), 'Prof');
  assert.equal(headAngleToInternalPrefix('back34'), 'Back34');
  assert.equal(headAngleToInternalPrefix('back0'), 'Back0');

  for (const ang of ['fr', 'q3'] as const) {
    const bounds = collectHeadSlotSourceBounds(bundle, ang);
    assert.ok(bounds.headBase, `${ang}: headBase bounds must resolve from bundle.nodes`);
    assert.ok(bounds.frontHair, `${ang}: frontHair bounds must resolve from bundle.nodes`);
    assert.ok(bounds.backHair, `${ang}: backHair bounds must resolve from bundle.nodes`);
    assert.ok(bounds.nose, `${ang}: nose bounds must resolve from bundle.nodes`);

    const groups = resolveStudioGroups(bundle.capabilities, ang);
    const headBaseGroup = groups.find((g) => g.id === 'headFace' || (g.id as string) === 'headBase');
    assert.ok(headBaseGroup);
    const baseProfile = createNeutralPoseProfile(`prefix_${ang}`);
    const scaled = applyGroupDeltaToProfile(
      baseProfile,
      headBaseGroup,
      ang,
      'pitch',
      'plus1',
      { scaleFactor: 0.9, bundle, targetSubGroup: 'headBase' },
      bundle.capabilities
    );
    const pitchKey = ang === 'fr' ? 'headFrontPitch' : 'head3qPitch';
    assert.ok(
      scaled[pitchKey].plus1.frontHair.scaleY < 1,
      `${ang}: unrendered frontHair must inherit headBase Pitch scaleY foreshortening`
    );
    assert.ok(
      scaled[pitchKey].plus1.nose.scaleY < 1,
      `${ang}: unrendered nose must inherit headBase Pitch scaleY foreshortening`
    );
  }
});

test('cervical pitch adjustments and mirror clamp strictly to CERVICAL_PITCH_LIMITS ([0.70, 1.20], [-60, 60])', () => {
  const bundle = buildTestBundle();
  const neckGroup = resolveStudioGroups(bundle.capabilities, 'q3').find(
    (g) => g.id === 'neckCollar' || (g.id as string) === 'neck'
  );
  assert.ok(neckGroup);

  let prof = createNeutralPoseProfile('cervical_clamp');
  prof = updateBodyPitchCervicalAdjustInProfile(prof, 'q3', 'plus1', {
    dx: 999,
    dy: -999,
    scaleY: 0.5,
  });
  const plus1 = getBodyPitchKeys(prof, 'q3').cervicalAdjust?.plus1;
  assert.equal(plus1?.dx, CERVICAL_PITCH_LIMITS.dxMax);
  assert.equal(plus1?.dy, CERVICAL_PITCH_LIMITS.dyMin);
  assert.equal(plus1?.scaleY, CERVICAL_PITCH_LIMITS.scaleYMin);

  const mirrored = mirrorStudioGroupInProfile(
    prof,
    neckGroup,
    'q3',
    'pitch',
    'plus1',
    bundle.capabilities
  );
  const minus1 = getBodyPitchKeys(mirrored, 'q3').cervicalAdjust?.minus1;
  assert.equal(
    minus1?.scaleY,
    CERVICAL_PITCH_LIMITS.scaleYMax,
    'Mirroring 0.70 around 1.0 must clamp to 1.20 instead of overflowing to 1.30'
  );
  assert.equal(minus1?.dy, 60);
});

test('Task 3: Yaw brows share symmetric 0.8 damping factor and nose uses top-center pivot with scaleX 1', () => {
  const bundle = buildTestBundle();
  const round2 = (n: number) => Math.round(n * 100) / 100;

  for (const ang of ['fr', 'q3'] as const) {
    for (const extreme of ['minus1', 'plus1'] as const) {
      const pose = suggestFullHeadPose(bundle, ang, 'yaw', extreme);
      assert.ok(pose.farEye && pose.farBrow && pose.nearEye && pose.nearBrow && pose.nose);

      assert.equal(
        pose.farBrow.scaleX,
        round2(1 + (pose.farEye.scaleX - 1) * 0.8),
        `${ang} yaw ${extreme}: farBrow must damp farEye scaleX delta by 0.8`
      );
      assert.equal(
        pose.nearBrow.scaleX,
        round2(1 + (pose.nearEye.scaleX - 1) * 0.8),
        `${ang} yaw ${extreme}: nearBrow must damp nearEye scaleX delta by 0.8`
      );
      assert.equal(
        pose.nose.scaleX,
        1,
        `${ang} yaw ${extreme}: nose must not widen or compress horizontally (scaleX === 1)`
      );
      assert.equal(
        pose.nose.pivot9,
        'top-center',
        `${ang} yaw ${extreme}: nose must anchor at top-center`
      );
    }
  }
});

test('Task 4 (measure only): print Pitch vertical displacements for headBase, ears, eyes, and brows', () => {
  const bundle = buildTestBundle();
  const slots = ['headBase', 'farEar', 'nearEar', 'farEye', 'nearEye', 'farBrow', 'nearBrow'] as const;

  for (const ang of ['fr', 'q3'] as const) {
    for (const extreme of ['minus1', 'zero', 'plus1'] as const) {
      const pose = suggestFullHeadPose(bundle, ang, 'pitch', extreme);
      const hbDy = pose.headBase.dy;
      const fEarDy = pose.farEar.dy;
      const nEarDy = pose.nearEar.dy;
      const fEyeDy = pose.farEye.dy;
      const nEyeDy = pose.nearEye.dy;
      const fBrowDy = pose.farBrow.dy;
      const nBrowDy = pose.nearBrow.dy;

      for (const s of slots) {
        assert.ok(Number.isFinite(pose[s].dy), `${ang} pitch ${extreme} ${s}.dy must be finite`);
        if (extreme === 'zero') {
          assert.equal(pose[s].dy, 0, `${ang} pitch zero ${s}.dy must be 0`);
        }
      }

      console.log(
        `[PITCH_MEASURE] ${ang} ${extreme}: ` +
          `headBase=${hbDy} | ` +
          `farEar=${fEarDy} (rel=${Math.round((fEarDy - hbDy) * 100) / 100}) | ` +
          `nearEar=${nEarDy} (rel=${Math.round((nEarDy - hbDy) * 100) / 100}) | ` +
          `farEye=${fEyeDy} (rel=${Math.round((fEyeDy - hbDy) * 100) / 100}) | ` +
          `farBrow=${fBrowDy} (rel=${Math.round((fBrowDy - hbDy) * 100) / 100}, brow-eye=${Math.round((fBrowDy - fEyeDy) * 100) / 100}) | ` +
          `nearEye=${nEyeDy} (rel=${Math.round((nEyeDy - hbDy) * 100) / 100}) | ` +
          `nearBrow=${nBrowDy} (rel=${Math.round((nBrowDy - hbDy) * 100) / 100}, brow-eye=${Math.round((nBrowDy - nEyeDy) * 100) / 100})`
      );
    }
  }
});

test('Anatomical anchor slots keep identical pivot9 across zero, Yaw, and Pitch in fr and q3', () => {
  const bundle = buildTestBundle();
  const expectedPivots = {
    nose: 'top-center',
    farEar: 'middle-right',
    nearEar: 'middle-left',
    neck: 'bottom-center',
    neckShadow: 'top-center',
    foreheadShadow: 'top-center',
  } as const;

  for (const ang of ['fr', 'q3'] as const) {
    for (const axis of ['yaw', 'pitch'] as const) {
      for (const extreme of ['minus1', 'zero', 'plus1'] as const) {
        const pose = suggestFullHeadPose(bundle, ang, axis, extreme);
        for (const [slot, expected] of Object.entries(expectedPivots) as Array<
          [keyof typeof expectedPivots, string]
        >) {
          assert.equal(
            pose[slot].pivot9,
            expected,
            `${ang} ${axis} ${extreme}: ${slot}.pivot9 must remain ${expected}`
          );
        }
      }
    }
  }
});

