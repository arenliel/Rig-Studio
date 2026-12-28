import assert from 'node:assert/strict';
import test from 'node:test';
import { createNeutralPoseProfile, getBodyPitchKeys, getBodyPoseKeys, getHeadAxisKeys } from '../defaultProfiles';
import { evaluateBodyPitchNeckRotation, evaluateBodyYawNeckAdjust } from '../studioEditHelpers';
import {
  applyGroupDeltaToProfile,
  buildUnifiedAxisPreviewPatch,
  clampNeckHorizontalToSafeRange,
  computeDynamicNeckSafeRange,
  computeGroupSummary,
  evaluateTurntableTickPatch,
  getVisibleControlsForAxis,
  mirrorStudioGroupInProfile,
  resolveContextualTurntablePlan,
  resolveLiveTurntableExtreme,
  resolveStudioGroups,
  resolveStudioRestingArmsForView,
  snapValueToKeyExtreme,
  updateBodyPitchCervicalAdjustInProfile,
  updateBodyPitchForearmOverlapInProfile,
  updateBodyYawNeckAdjustInProfile,
} from '../studioGroups';
import type { DiscoveredArmPose, RigAssetBundle, RigCapabilities } from '../../types/rig';

function makeTestCapabilities(): RigCapabilities {
  return {
    availableHeadSlots: [
      'headBase',
      'backHair',
      'frontHair',
      'middleLock',
      'sideHairRight',
      'sideHairLeft',
      'farEar',
      'nearEar',
      'faceGroup',
      'farEye',
      'nearEye',
      'farBrow',
      'nearBrow',
      'nose',
      'mole',
      'faceHair',
      'blush',
      'foreheadShadow',
      'sweatDrop',
      'angerVein',
      'neck',
      'neckShadow',
    ],
    availableBodySlots: [
      'torso',
      'torsoShadow',
      'armRight',
      'armLeft',
      'legs',
      'neckBody',
      'shirtBack',
      'cloak',
    ],
    hasFront: true,
    hasQ3: true,
    hasProfile: false,
    hasBack34: false,
    hasBack0: false,
    hasSplitArmsRight: false,
    hasSplitArmsLeft: false,
    handsRight: [],
    handsLeft: [],
    reactions: [],
    hasSideHair: true,
    hasCloak: true,
    hasNose: true,
    hasEars: true,
    hasBrows: true,
    hasLegsSide: false,
    eyeStates: ['Open'],
    closedEyeStates: [],
    browStates: ['Neutral'],
    mouthLetters: ['A'],
    mouthCharts: ['Neutral'],
    restingMouths: ['Neutral'],
    armPosesRight: [],
    armPosesLeft: [],
    customSlots: [],
  };
}

test('resolveStudioGroups exposes the 4 canonical unified anatomical blocks with parallax classification', () => {
  const groups = resolveStudioGroups(makeTestCapabilities(), 'q3');
  assert.deepEqual(
    groups.map((g) => g.id),
    ['headFace', 'neckCollar', 'bodyLegs', 'arms']
  );

  const headFace = groups.find((g) => g.id === 'headFace')!;
  assert.ok(headFace.hasParallax);
  assert.ok(headFace.slots.includes('headBase'));
  assert.ok(headFace.frontSlots.includes('frontHair'));
  assert.ok(headFace.midSlots.includes('middleLock'));
  assert.ok(headFace.backSlots.includes('backHair'));
  assert.ok(headFace.slots.includes('farEar'));
  assert.ok(headFace.slots.includes('nearEar'));
  assert.ok(headFace.frontSlots.includes('nose'));
  assert.ok(headFace.frontSlots.includes('faceGroup'));
  assert.ok(headFace.midSlots.includes('nearEye'));
  assert.ok(headFace.midSlots.includes('nearBrow'));
  assert.ok(headFace.backSlots.includes('farEye'));
  assert.ok(headFace.backSlots.includes('farBrow'));
  assert.ok(headFace.slots.includes('foreheadShadow'));

  const neckCollar = groups.find((g) => g.id === 'neckCollar')!;
  assert.deepEqual(neckCollar.slots, ['neck', 'neckBody', 'shirtBack', 'neckShadow']);
  assert.equal(neckCollar.hasParallax, true);
  assert.ok(neckCollar.frontSlots.includes('neckBody'));
  assert.ok(neckCollar.backSlots.includes('shirtBack'));

  const bodyLegs = groups.find((g) => g.id === 'bodyLegs')!;
  assert.equal(bodyLegs.slots.includes('neckBody'), false);
  assert.equal(bodyLegs.slots.includes('shirtBack'), false);
  assert.equal(bodyLegs.slots.includes('legs'), true);
  assert.ok(bodyLegs.frontSlots.includes('torso'));
  assert.ok(bodyLegs.backSlots.includes('cloak'));
  assert.ok(bodyLegs.slots.includes('torsoShadow'));

  const arms = groups.find((g) => g.id === 'arms')!;
  assert.deepEqual(arms.slots, ['armRight', 'armLeft']);
});

test('getVisibleControlsForAxis hides vertical sliders on Yaw -1/+1 and hides horizontal sliders on Pitch -1/+1', () => {
  const yawPlus = getVisibleControlsForAxis('yaw', 'plus1');
  assert.equal(yawPlus.showHorizontal, true);
  assert.equal(yawPlus.showVertical, false);
  assert.equal(yawPlus.showParallaxX, true);
  assert.equal(yawPlus.showParallaxY, false);
  assert.equal(yawPlus.showArmForeshorten, true);

  const pitchMinus = getVisibleControlsForAxis('pitch', 'minus1');
  assert.equal(pitchMinus.showHorizontal, false);
  assert.equal(pitchMinus.showVertical, true);
  assert.equal(pitchMinus.showParallaxX, false);
  assert.equal(pitchMinus.showParallaxY, true);
  assert.equal(pitchMinus.showArmForeshorten, false);
  assert.equal(pitchMinus.showArmFollowRot, true);
});

test('applyGroupDeltaToProfile updates only visible axis without wiping perpendicular data and adjusts Front-Back parallax cleanly', () => {
  const caps = makeTestCapabilities();
  const groups = resolveStudioGroups(caps, 'q3');
  const headFaceGroup = groups.find((g) => g.id === 'headFace')!;

  let profile = createNeutralPoseProfile('unified_test');
  // Seed perpendicular Pitch values that must remain untouched when editing Yaw
  profile.head3qPitch.plus1.frontHair = {
    ...profile.head3qPitch.plus1.frontHair,
    dy: 14,
    scaleY: 0.91,
    pivot9: 'top-center',
  };
  profile.head3qYaw.plus1.frontHair = {
    ...profile.head3qYaw.plus1.frontHair,
    dy: 5,
    scaleY: 0.95,
    pivot9: 'bottom-center',
  };

  profile = applyGroupDeltaToProfile(
    profile,
    headFaceGroup,
    'q3',
    'yaw',
    'plus1',
    { dispDelta: 10, scaleFactor: 0.9, parallaxDelta: 8, targetSubGroup: 'hair' },
    caps
  );

  const yawKeys = getHeadAxisKeys(profile, 'q3', 'yaw');
  const pitchKeys = getHeadAxisKeys(profile, 'q3', 'pitch');

  // Front moves forward (+10 + 4 = +14), Mid moves +10, Back moves (+10 - 4 = +6)
  assert.equal(yawKeys.plus1.frontHair.dx, 14);
  assert.equal(yawKeys.plus1.middleLock.dx, 10);
  assert.equal(yawKeys.plus1.backHair.dx, 6);
  // Perpendicular dy & scaleY & custom pivot9 remain preserved
  assert.equal(yawKeys.plus1.frontHair.dy, 5);
  assert.equal(yawKeys.plus1.frontHair.scaleY, 0.95);
  assert.equal(yawKeys.plus1.frontHair.pivot9, 'bottom-center');
  assert.equal(pitchKeys.plus1.frontHair.dy, 14);
});

test('Dual Additive Neck Channel preserves head neck keyframes and mirrors both channels on Cuello', () => {
  const caps = makeTestCapabilities();
  const neckGroup = resolveStudioGroups(caps, 'q3').find((g) => g.id === 'neckCollar')!;

  let profile = createNeutralPoseProfile('neck_dual_test');
  profile.head3qYaw.plus1.neck = {
    ...profile.head3qYaw.plus1.neck,
    dx: 7,
    scaleX: 0.94,
    editedManually: true,
  };
  profile = updateBodyYawNeckAdjustInProfile(profile, 'q3', 'plus1', {
    dx: 4,
    scaleX: 0.96,
    rotation: 2,
  });
  profile = updateBodyPitchCervicalAdjustInProfile(profile, 'q3', 'plus1', {
    dy: 11,
    scaleY: 0.9,
    rotation: 3,
  });

  // Head and Body channels remain completely independent
  assert.equal(getHeadAxisKeys(profile, 'q3', 'yaw').plus1.neck.dx, 7);
  assert.deepEqual(evaluateBodyYawNeckAdjust(getBodyPoseKeys(profile, 'q3'), 1), {
    dx: 4,
    scaleX: 0.96,
    rotation: 2,
  });
  assert.equal(evaluateBodyPitchNeckRotation(getBodyPitchKeys(profile, 'q3'), 1), 3);

  // Mirroring neck group in Yaw flips both Head neck & Body clavicle neck to -1 cleanly
  profile = mirrorStudioGroupInProfile(profile, neckGroup, 'q3', 'yaw', 'plus1', caps);
  assert.equal(getHeadAxisKeys(profile, 'q3', 'yaw').minus1.neck.dx, -7);
  assert.deepEqual(evaluateBodyYawNeckAdjust(getBodyPoseKeys(profile, 'q3'), -1), {
    dx: -4,
    scaleX: 0.96,
    rotation: -2,
  });
});

test('buildUnifiedAxisPreviewPatch isolates head or body while keeping yaw & bodyTurn strictly independent', () => {
  assert.deepEqual(buildUnifiedAxisPreviewPatch('yaw', 1, 'both', true), {
    yaw: 1,
    bodyTurn: 1,
    pitch: 0,
    bodyPitch: 0,
  });
  assert.deepEqual(buildUnifiedAxisPreviewPatch('yaw', -1, 'head', true), {
    yaw: -1,
    bodyTurn: 0,
    pitch: 0,
    bodyPitch: 0,
  });
  assert.deepEqual(buildUnifiedAxisPreviewPatch('pitch', 1, 'body', true), {
    pitch: 0,
    bodyPitch: 1,
    yaw: 0,
    bodyTurn: 0,
  });
});

test('resolveContextualTurntablePlan and evaluateTurntableTickPatch adapt cleanly to studioAxis, previewScope, and inspectorMode', () => {
  // Unified Groups · Yaw + Ambos tests full-rig horizontal turn (yaw + bodyTurn)
  const yawBothPlan = resolveContextualTurntablePlan({
    mode: 'active_axis',
    studioAxis: 'yaw',
    previewScope: 'both',
    inspectorMode: 'groups',
    editAxis: 'yaw',
    riggedAxes: ['yaw', 'pitch', 'body', 'bodyPitch'],
  });
  assert.deepEqual(yawBothPlan.primaryAxes, ['yaw', 'body']);

  // Unified Groups · Pitch + Ambos tests full-rig vertical pitch (pitch + bodyPitch)
  const pitchBothPlan = resolveContextualTurntablePlan({
    mode: 'active_axis',
    studioAxis: 'pitch',
    previewScope: 'both',
    inspectorMode: 'groups',
    editAxis: 'yaw',
    riggedAxes: ['yaw', 'pitch', 'body', 'bodyPitch'],
  });
  assert.deepEqual(pitchBothPlan.primaryAxes, ['pitch', 'bodyPitch']);

  // Scoped to Cabeza isolates yaw/pitch; scoped to Cuerpo isolates body/bodyPitch
  assert.deepEqual(
    resolveContextualTurntablePlan({
      mode: 'active_axis',
      studioAxis: 'pitch',
      previewScope: 'head',
      inspectorMode: 'groups',
      editAxis: 'pitch',
      riggedAxes: ['yaw', 'pitch', 'body', 'bodyPitch'],
    }).primaryAxes,
    ['pitch']
  );
  assert.deepEqual(
    resolveContextualTurntablePlan({
      mode: 'active_axis',
      studioAxis: 'yaw',
      previewScope: 'body',
      inspectorMode: 'groups',
      editAxis: 'yaw',
      riggedAxes: ['yaw', 'pitch', 'body', 'bodyPitch'],
    }).primaryAxes,
    ['body']
  );

  // Piece mode probes only the selected piece axis
  assert.deepEqual(
    resolveContextualTurntablePlan({
      mode: 'active_axis',
      studioAxis: 'yaw',
      previewScope: 'both',
      inspectorMode: 'piece',
      editAxis: 'body',
      riggedAxes: ['yaw', 'pitch', 'body', 'bodyPitch'],
    }).primaryAxes,
    ['body']
  );

  // Tick evaluation resets orthogonal channels when isolateAxisPreview is enabled and animates both channels on Pitch+Ambos
  const pitchTick = evaluateTurntableTickPatch({
    mode: 'active_axis',
    elapsedSec: 1.0,
    studioAxis: 'pitch',
    previewScope: 'both',
    inspectorMode: 'groups',
    editAxis: 'pitch',
    riggedAxes: ['yaw', 'pitch', 'body', 'bodyPitch'],
    prev: {
      yaw: 0.7,
      pitch: 0,
      bodyTurn: -0.4,
      bodyPitch: 0,
      bodyPitchFollowHead: false,
      headRoll: 0,
      bodyRoll: 0,
    },
    isolateAxisPreview: true,
  });
  assert.equal(pitchTick.yaw, 0);
  assert.equal(pitchTick.bodyTurn, 0);
  assert.ok(Math.abs((pitchTick.pitch ?? 0) - 0.993) < 0.01);
  assert.equal(pitchTick.bodyPitch, pitchTick.pitch);

  // Orbit 3D scoped to Cabeza zeroes body channels instead of moving body
  const headOrbitTick = evaluateTurntableTickPatch({
    mode: 'orbit_3d',
    elapsedSec: 1.0,
    studioAxis: 'yaw',
    previewScope: 'head',
    inspectorMode: 'groups',
    editAxis: 'yaw',
    riggedAxes: ['yaw', 'pitch', 'body', 'bodyPitch'],
    prev: {
      yaw: 0,
      pitch: 0,
      bodyTurn: 0.5,
      bodyPitch: 0.4,
      bodyPitchFollowHead: false,
      headRoll: 0,
      bodyRoll: 0,
    },
  });
  assert.ok(Math.abs(headOrbitTick.yaw ?? 0) > 0.5);
  assert.equal(headOrbitTick.bodyTurn, 0);
  assert.equal(headOrbitTick.bodyPitch, 0);
});

test('body group deltas exclude legs so Piernas stay independent on Yaw and Pitch', () => {
  const caps = makeTestCapabilities();
  const bodyGroup = resolveStudioGroups(caps, 'fr').find((g) => g.id === 'bodyLegs')!;
  let profile = createNeutralPoseProfile('legs_isolated_test');

  profile = applyGroupDeltaToProfile(
    profile,
    bodyGroup,
    'fr',
    'yaw',
    'plus1',
    { dispDelta: 12, scaleFactor: 0.9 },
    caps
  );

  const bodyYaw = getBodyPoseKeys(profile, 'fr').plus1;
  assert.equal(bodyYaw.torso.dx, 12);
  assert.equal(bodyYaw.legs.dx, 0);
  assert.equal(bodyYaw.legs.scaleX, 1);

  profile = applyGroupDeltaToProfile(
    profile,
    bodyGroup,
    'fr',
    'pitch',
    'plus1',
    { dispDelta: 8, scaleFactor: 0.92 },
    caps
  );
  const bodyPitch = getBodyPitchKeys(profile, 'fr').plus1;
  assert.equal(bodyPitch.torso.dy, 8);
  assert.equal(bodyPitch.legs.dy, 0);
  assert.equal(bodyPitch.legs.scaleY, 1);
});

test('armForeshortenDelta scales Right and Left symmetrically on Yaw and is ignored on Pitch', () => {
  const caps = makeTestCapabilities();
  const armsGroup = resolveStudioGroups(caps, 'fr').find((g) => g.id === 'arms')!;
  let profile = createNeutralPoseProfile('arm_foreshorten_test');

  profile = applyGroupDeltaToProfile(
    profile,
    armsGroup,
    'fr',
    'yaw',
    'plus1',
    { armForeshortenDelta: 0.2 },
    caps
  );
  const yawArms = getBodyPoseKeys(profile, 'fr').plus1;
  assert.ok(Math.abs(yawArms.armRight.scaleX - 1.1) < 1e-4);
  assert.ok(Math.abs(yawArms.armLeft.scaleX - 0.9) < 1e-4);

  const summary = computeGroupSummary(armsGroup, profile, 'fr', 'yaw', 'plus1', caps);
  assert.ok(Math.abs(summary.armForeshorten - 0.2) < 1e-4);

  // Pitch must ignore armForeshortenDelta
  profile = applyGroupDeltaToProfile(
    profile,
    armsGroup,
    'fr',
    'pitch',
    'plus1',
    { armForeshortenDelta: 0.3 },
    caps
  );
  const pitchArms = getBodyPitchKeys(profile, 'fr').plus1;
  assert.equal(pitchArms.armRight.scaleX, 1);
  assert.equal(pitchArms.armLeft.scaleX, 1);
});

test('updateBodyPitchForearmOverlapInProfile persists clamped overlap values per side and extreme', () => {
  let profile = createNeutralPoseProfile('forearm_overlap_test');
  profile = updateBodyPitchForearmOverlapInProfile(profile, 'fr', 'plus1', 'both', -14);
  profile = updateBodyPitchForearmOverlapInProfile(profile, 'fr', 'minus1', 'right', -99);

  const bp = getBodyPitchKeys(profile, 'fr');
  assert.equal(bp.forearmPitchOverlap?.plus1?.right, -14);
  assert.equal(bp.forearmPitchOverlap?.plus1?.left, -14);
  assert.equal(bp.forearmPitchOverlap?.minus1?.right, -45);
});

test('snapValueToKeyExtreme and resolveLiveTurntableExtreme highlight and snap turntable toggles accurately', () => {
  assert.equal(snapValueToKeyExtreme(-0.8), 'minus1');
  assert.equal(snapValueToKeyExtreme(0.1), 'zero');
  assert.equal(snapValueToKeyExtreme(0.5), 'plus1');

  assert.deepEqual(
    resolveLiveTurntableExtreme({
      mode: 'active_axis',
      studioAxis: 'yaw',
      previewScope: 'both',
      expr: { yaw: -0.7, pitch: 0.9, bodyTurn: -0.6, bodyPitch: 0 },
    }),
    { extreme: 'minus1', targetAxis: 'yaw' }
  );

  assert.deepEqual(
    resolveLiveTurntableExtreme({
      mode: 'pitch_sweep',
      studioAxis: 'yaw',
      previewScope: 'body',
      expr: { yaw: -0.9, pitch: 0.1, bodyTurn: 0, bodyPitch: 0.85 },
    }),
    { extreme: 'plus1', targetAxis: 'pitch' }
  );

  assert.deepEqual(
    resolveLiveTurntableExtreme({
      mode: 'full_rig',
      studioAxis: 'yaw',
      previewScope: 'both',
      expr: { yaw: 0.15, pitch: -0.82, bodyTurn: 0.1, bodyPitch: -0.75 },
    }),
    { extreme: 'minus1', targetAxis: 'pitch' }
  );
});

test('face uniform compression scales toward shared anchor, isolates reactions, and body supports torso-cloak parallax', () => {
  const caps = makeTestCapabilities();
  const q3Groups = resolveStudioGroups(caps, 'q3');
  const headFaceGroup = q3Groups.find((g) => g.id === 'headFace')!;
  const bodyGroup = q3Groups.find((g) => g.id === 'bodyLegs')!;

  assert.equal(bodyGroup.hasParallax, true);
  assert.ok(bodyGroup.frontSlots.includes('torso'));
  assert.ok(bodyGroup.backSlots.includes('cloak'));

  // Uniform compression on face with explicit bounds (anchor X = (420 + 580)/2 = 500)
  const slotSourceBounds = {
    farEye: { x: 420, y: 180, w: 40, h: 30 }, // center X = 440
    nearEye: { x: 540, y: 180, w: 40, h: 30 }, // center X = 560
    nose: { x: 490, y: 210, w: 20, h: 25 }, // center X = 500
    faceGroup: { x: 470, y: 245, w: 60, h: 20 }, // center X = 500
  };

  let profile = createNeutralPoseProfile('uniform_face_test');
  profile = applyGroupDeltaToProfile(
    profile,
    headFaceGroup,
    'q3',
    'yaw',
    'plus1',
    { scaleFactor: 0.9, parallaxDelta: 10, slotSourceBounds, targetSubGroup: 'face' },
    caps
  );

  const yaw = getHeadAxisKeys(profile, 'q3', 'yaw').plus1;
  // Shared positional contraction toward anchor X = 500 (+6 / -6), plus parallax (-5 on farEye, 0 on nearEye)
  // Silhouette protection: farEye compresses more (0.875), nearEye standard (0.9), nose (0.975) & faceGroup (0.965) protected
  assert.equal(yaw.farEye.scaleX, 0.875);
  assert.equal(yaw.nearEye.scaleX, 0.9);
  assert.equal(yaw.nose.scaleX, 0.975);
  assert.equal(yaw.faceGroup.scaleX, 0.965);
  assert.equal(yaw.farEye.dx, 1); // +6 (compression) - 5 (back parallax)
  assert.equal(yaw.nearEye.dx, -6); // -6 (compression) + 0 (mid)
  assert.equal(yaw.nose.dx, 5); // 0 (on anchor) + 5 (front parallax)
  assert.equal(yaw.faceGroup.dx, 5); // 0 (on anchor) + 5 (front parallax)

  // Reaction overlays stay completely untouched
  assert.equal(yaw.blush.scaleX, 1);
  assert.equal(yaw.blush.dx, 0);
  assert.equal(yaw.sweatDrop.scaleX, 1);
  assert.equal(yaw.angerVein.scaleX, 1);

  // Ears are NOT touched by face group edits
  assert.equal(yaw.farEar.scaleX, 1);
  assert.equal(yaw.nearEar.scaleX, 1);

  // Neutral anatomical pivots established by default
  const neutralYaw = getHeadAxisKeys(createNeutralPoseProfile('pivots'), 'q3', 'yaw').zero;
  assert.ok(neutralYaw);
  assert.equal(neutralYaw.headBase.pivot9, 'bottom-center');
  assert.equal(neutralYaw.neck.pivot9, 'bottom-center');
  assert.equal(neutralYaw.neckShadow.pivot9, 'top-center');
  assert.equal(neutralYaw.backHair.pivot9, 'bottom-center');
  assert.equal(neutralYaw.frontHair.pivot9, 'top-center');
  assert.equal(neutralYaw.nose.pivot9, 'top-center');
  assert.equal(neutralYaw.farEar.pivot9, 'middle-right');
  assert.equal(neutralYaw.nearEar.pivot9, 'middle-left');
  assert.equal(neutralYaw.foreheadShadow.pivot9, 'top-center');
  const neutralBodyZero = getBodyPoseKeys(createNeutralPoseProfile('pivots'), 'q3').zero;
  assert.ok(neutralBodyZero);
  assert.equal(neutralBodyZero.torsoShadow.pivot9, 'bottom-center');

  // Torso vs cloak parallax
  profile = applyGroupDeltaToProfile(
    profile,
    bodyGroup,
    'q3',
    'yaw',
    'plus1',
    { parallaxDelta: 12 },
    caps
  );
  const bodyYaw = getBodyPoseKeys(profile, 'q3').plus1;
  assert.equal(bodyYaw.torso.dx, 6);
  assert.equal(bodyYaw.cloak.dx, -6);
});

test('Task 1: headBase group scaling preserves calibrated pivot9 and does not shift headBase dx/dy', () => {
  const caps = makeTestCapabilities();
  const q3Groups = resolveStudioGroups(caps, 'q3');
  const headFaceGroup = q3Groups.find((g) => g.id === 'headFace')!;

  let profile = createNeutralPoseProfile('preserve_head_pivot');
  // Simulate a rig already calibrated with non-bottom-center pivots from auto-rig or rigger
  profile.head3qYaw.plus1.headBase = {
    ...profile.head3qYaw.plus1.headBase,
    pivot9: 'middle-right',
    dx: 4,
    dy: 0,
    scaleX: 1,
  };
  profile.head3qPitch.plus1.headBase = {
    ...profile.head3qPitch.plus1.headBase,
    pivot9: 'middle-center',
    dx: 0,
    dy: 6,
    scaleY: 1,
  };

  profile = applyGroupDeltaToProfile(
    profile,
    headFaceGroup,
    'q3',
    'yaw',
    'plus1',
    { scaleFactor: 0.92, targetSubGroup: 'headBase' },
    caps
  );
  profile = applyGroupDeltaToProfile(
    profile,
    headFaceGroup,
    'q3',
    'pitch',
    'plus1',
    { scaleFactor: 0.9, targetSubGroup: 'headBase' },
    caps
  );

  const yawHead = getHeadAxisKeys(profile, 'q3', 'yaw').plus1.headBase;
  assert.equal(yawHead.pivot9, 'middle-right', 'Yaw group scaling must not overwrite existing pivot9');
  assert.equal(yawHead.dx, 4, 'Yaw headBase dx must not shift due to pivot change');
  assert.equal(yawHead.scaleX, 0.92);

  const pitchHead = getHeadAxisKeys(profile, 'q3', 'pitch').plus1.headBase;
  assert.equal(pitchHead.pivot9, 'middle-center', 'Pitch group scaling must not overwrite existing pivot9');
  assert.equal(pitchHead.dy, 6, 'Pitch headBase dy must not shift due to pivot change');
  assert.equal(pitchHead.scaleY, 0.9);
});

test('computeDynamicNeckSafeRange computes geometric bounds without hardcoding, respects wide lapels, and clamps dx', () => {
  // Test bundle with known neck and shirt layers in nodes map
  const syntheticBundle = {
    nodes: {
      'Aren/Neck/Base/Color': {
        id: 'node_neck',
        name: 'Color',
        path: 'Aren/Head/Neck/Base/Color',
        width: 100,
        height: 120,
        bounds: { x: 450, y: 300, w: 100, h: 120 },
      },
      'Body/Neck/Shirt-Front': {
        id: 'node_collar_f',
        name: 'Shirt-Front',
        path: 'Aren/Body/Neck/Shirt-Front',
        width: 140,
        height: 80,
        bounds: { x: 430, y: 320, w: 140, h: 80 },
      },
    },
  } as unknown as RigAssetBundle;

  const range = computeDynamicNeckSafeRange(syntheticBundle, 'q3');
  assert.equal(range.hasCollarBounds, true);
  assert.equal(range.collarW, 140);
  assert.equal(range.neckW, 100);
  // Collar slack = Math.max(0, 450 - 430) = 20, maxGap = 570 - 550 = 20
  assert.equal(range.maxDx, 20);
  assert.equal(range.minDx, -20);

  // Clamping checks
  assert.equal(clampNeckHorizontalToSafeRange(15, range), 15);
  assert.equal(clampNeckHorizontalToSafeRange(25, range), 20);
  assert.equal(clampNeckHorizontalToSafeRange(-50, range), -20);

  // When collar is absent, proportional anatomical fallback is used
  const noCollarBundle = {
    nodes: {
      'Aren/Neck/Base/Color': {
        id: 'node_neck_only',
        name: 'Color',
        path: 'Aren/Head/Neck/Base/Color',
        width: 100,
        height: 120,
        bounds: { x: 450, y: 300, w: 100, h: 120 },
      },
    },
  } as unknown as RigAssetBundle;
  const noCollarRange = computeDynamicNeckSafeRange(noCollarBundle, 'q3');
  assert.equal(noCollarRange.hasCollarBounds, false);
  assert.equal(noCollarRange.maxDx, 18); // 100 * 0.18
  assert.equal(noCollarRange.minDx, -18);
  // Shared neck/collar nodes fallback is also recognized accurately
  const sharedBundle = {
    nodes: {
      'Shared/Neck/Base/Line': {
        id: 'node_neck_shared',
        name: 'Line',
        path: 'Shared/Neck/Base/Line',
        width: 80,
        height: 100,
        bounds: { x: 460, y: 300, w: 80, h: 100 },
      },
      'Shared/Neck/Shirt-Front': {
        id: 'node_collar_shared_f',
        name: 'Shirt-Front',
        path: 'Shared/Neck/Shirt-Front',
        width: 110,
        height: 60,
        bounds: { x: 445, y: 320, w: 110, h: 60 },
      },
    },
  } as unknown as RigAssetBundle;
  const sharedRange = computeDynamicNeckSafeRange(sharedBundle, 'fr');
  assert.equal(sharedRange.hasCollarBounds, true);
  assert.equal(sharedRange.neckW, 80);
  assert.equal(sharedRange.collarW, 110);
  assert.equal(sharedRange.maxDx, 15);
  assert.equal(sharedRange.minDx, -15);
});

test('resolveStudioRestingArmsForView resolves view-appropriate resting poses without mutating scene state', () => {
  const caps: RigCapabilities = {
    ...makeTestCapabilities(),
    armPosesRight: [
      { id: 'rest_behind', side: 'Right', pass: 'Behind', label: 'Rest', layerPaths: [], isExtra: false },
      { id: 'akimbo', side: 'Right', pass: 'Front', label: 'Akimbo', layerPaths: [], isExtra: false },
    ],
    armPosesLeft: [
      { id: 'rest_behind', side: 'Left', pass: 'Behind', label: 'Rest', layerPaths: [], isExtra: false },
      { id: 'rest_front', side: 'Left', pass: 'Front', label: 'Rest Front', layerPaths: [], isExtra: false },
    ],
  };

  const frArms = resolveStudioRestingArmsForView(caps, 'fr');
  assert.equal(frArms.armR, 'rest_behind');
  assert.equal(frArms.armL, 'rest_behind');

  const q3Arms = resolveStudioRestingArmsForView(caps, 'q3');
  assert.equal(q3Arms.armR, 'rest_behind');
  assert.equal(q3Arms.armL, 'rest_front');
});

