import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createNeutralPoseProfile,
  getBodyPitchKeys,
  getBodyPoseKeys,
  getFaceClusterDeformer,
  getHeadAxisKeys,
  resolveEffectiveTorsoShadowOffsetX,
  sanitizeStaleMoleOffsetsInProfile,
} from '../defaultProfiles';
import { evaluateBodyPitchNeckRotation, evaluateBodyYawNeckAdjust } from '../studioEditHelpers';
import {
  applyGroupDeltaToProfile,
  buildUnifiedAxisPreviewPatch,
  clampNeckHorizontalToSafeRange,
  computeDynamicNeckSafeRange,
  computeGroupSummary,
  evaluateTurntableTickPatch,
  getEarDepthPlaneSlots,
  getFaceDepthPlaneSlots,
  getVisibleControlsForAxis,
  mirrorStudioGroupInProfile,
  resetStudioGroupInProfile,
  resolveContextualTurntablePlan,
  resolveLiveTurntableExtreme,
  resolveStudioGroups,
  resolveStudioRestingArmsForView,
  snapValueToKeyExtreme,
  updateBodyPitchCervicalAdjustInProfile,
  updateBodyPitchForearmOverlapInProfile,
  updateBodyYawNeckAdjustInProfile,
  filterOutNestedDescendants,
} from '../studioGroups';
import { DEFAULT_PARENT_HIERARCHY } from '../parentHierarchy';
import {
  getBodyPitchPerspectiveParams,
  suggestBodyPitchLayerTransform,
  suggestHeadLayerTransform,
} from '../rigSuggestions';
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
  assert.ok(headFace.frontSlots.includes('middleLock'));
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

  // 3-plane hair parallax: middleLock leads (+10 + 0.65*8 = +15.2), frontHair (+10 + 0.45*8 = +13.6), backHair (+10 - 0.5*8 = +6)
  assert.equal(yawKeys.plus1.middleLock.dx, 15.2);
  assert.equal(yawKeys.plus1.frontHair.dx, 13.6);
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

  const yawSet = getHeadAxisKeys(profile, 'q3', 'yaw');
  const yaw = yawSet.plus1;
  const cluster = getFaceClusterDeformer(yawSet, 'plus1');
  // Live2D orthogonal faceCluster: Escorzo lives strictly on faceCluster without mutating child dx/scale
  assert.equal(cluster.scaleX, 0.9);
  assert.equal(cluster.dx, 0);
  assert.equal(yaw.farEye.scaleX, 1);
  assert.equal(yaw.nearEye.scaleX, 1);
  assert.equal(yaw.nose.scaleX, 1);
  assert.equal(yaw.faceGroup.scaleX, 1);
  // Paralaje operates strictly on child Z planes
  assert.equal(yaw.farEye.dx, -5);
  assert.equal(yaw.nearEye.dx, 0);
  assert.equal(yaw.nose.dx, 5);
  assert.equal(yaw.faceGroup.dx, 2.5);

  // Nested descendant mole (parented to faceGroup) must NOT be double-edited by face group
  assert.equal(yaw.mole.dx, 0);
  assert.equal(yaw.mole.scaleX, 1);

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

test('getFaceDepthPlaneSlots adapts receding eye/brow dynamically in Frontal Yaw and groups both eyes in Pitch', () => {
  assert.deepEqual(getFaceDepthPlaneSlots('fr', 'yaw', 'minus1'), {
    front: ['nose', 'faceGroup'],
    back: ['farEye', 'farBrow'],
  });
  assert.deepEqual(getFaceDepthPlaneSlots('fr', 'yaw', 'plus1'), {
    front: ['nose', 'faceGroup'],
    back: ['nearEye', 'nearBrow'],
  });
  assert.deepEqual(getFaceDepthPlaneSlots('back0', 'yaw', 'plus1'), {
    front: ['nose', 'faceGroup'],
    back: ['nearEye', 'nearBrow'],
  });

  // Asymmetric views always keep farEye/farBrow as receding pair in Yaw
  assert.deepEqual(getFaceDepthPlaneSlots('q3', 'yaw', 'plus1'), {
    front: ['nose', 'faceGroup'],
    back: ['farEye', 'farBrow'],
  });
  assert.deepEqual(getFaceDepthPlaneSlots('q3', 'yaw', 'minus1'), {
    front: ['nose', 'faceGroup'],
    back: ['farEye', 'farBrow'],
  });

  // Pitch pairs nose/faceGroup against BOTH eyes and brows across all views
  for (const view of ['fr', 'q3', 'back0', 'back34', 'profile'] as const) {
    assert.deepEqual(getFaceDepthPlaneSlots(view, 'pitch', 'plus1'), {
      front: ['nose', 'faceGroup'],
      back: ['farEye', 'nearEye', 'farBrow', 'nearBrow'],
    });
  }
});

test('applyGroupDeltaToProfile applies Frontal Yaw +1 receding eye compression & parallax to nearEye/nearBrow', () => {
  const caps = makeTestCapabilities();
  const profile = createNeutralPoseProfile('test');
  const groups = resolveStudioGroups(caps, 'fr');
  const headFace = groups.find((g) => g.id === 'headFace')!;

  const updated = applyGroupDeltaToProfile(
    profile,
    headFace,
    'fr',
    'yaw',
    'plus1',
    { targetSubGroup: 'face', scaleFactor: 0.9, parallaxDelta: 10 },
    caps
  );

  const yawSet = getHeadAxisKeys(updated, 'fr', 'yaw');
  const keys = yawSet.plus1;
  const cluster = getFaceClusterDeformer(yawSet, 'plus1');
  // Escorzo lives strictly on orthogonal faceCluster without mutating child scale/dx
  assert.equal(cluster.scaleX, 0.9);
  assert.equal(cluster.dx, 0);
  assert.equal(keys.nearEye.scaleX, 1);
  assert.equal(keys.farEye.scaleX, 1);
  // Paralaje moves receding nearEye (-5), keeps farEye neutral (0), advances nose (+5) & faceGroup (+2.5)
  assert.equal(keys.nearEye.dx, -5);
  assert.equal(keys.farEye.dx, 0);
  assert.equal(keys.nose.dx, 5);
  assert.equal(keys.faceGroup.dx, 2.5);
});

test('ears subgroup supports dynamic Yaw parallax and parallel Pitch vertical shift + rotation', () => {
  assert.deepEqual(getEarDepthPlaneSlots('fr', 'yaw', 'minus1'), {
    front: ['nearEar'],
    back: ['farEar'],
  });
  assert.deepEqual(getEarDepthPlaneSlots('fr', 'yaw', 'plus1'), {
    front: ['farEar'],
    back: ['nearEar'],
  });
  assert.deepEqual(getEarDepthPlaneSlots('q3', 'yaw', 'plus1'), {
    front: ['nearEar'],
    back: ['farEar'],
  });
  assert.deepEqual(getEarDepthPlaneSlots('fr', 'pitch', 'plus1'), {
    front: [],
    back: [],
  });

  const caps = makeTestCapabilities();
  const profile = createNeutralPoseProfile('test');
  const headFace = resolveStudioGroups(caps, 'fr').find((g) => g.id === 'headFace')!;

  const afterFrYaw = applyGroupDeltaToProfile(
    profile,
    headFace,
    'fr',
    'yaw',
    'plus1',
    { targetSubGroup: 'ears', parallaxDelta: 8, dispDelta: 3 },
    caps
  );
  const frYawKeys = getHeadAxisKeys(afterFrYaw, 'fr', 'yaw').plus1;
  // In fr Yaw +1 (turn right, turnDir = -1), both ears translate left (-4) so right ear tucks behind cheek and left ear opens outward
  assert.equal(frYawKeys.farEar.dx, -1); // +3 common -4 turnDir
  assert.equal(frYawKeys.nearEar.dx, -1); // +3 common -4 turnDir

  const afterPitch = applyGroupDeltaToProfile(
    profile,
    headFace,
    'q3',
    'pitch',
    'plus1',
    { targetSubGroup: 'ears', dispDelta: 6, rotDelta: -4 },
    caps
  );
  const pitchKeys = getHeadAxisKeys(afterPitch, 'q3', 'pitch').plus1;
  assert.equal(pitchKeys.farEar.dy, 6);
  assert.equal(pitchKeys.nearEar.dy, 6);
  assert.equal(pitchKeys.farEar.rotation, -4);
  assert.equal(pitchKeys.nearEar.rotation, -4);
});

test('applyGroupDeltaToProfile exposes rotDelta on torso/collar and dispDelta on collar/arms', () => {
  const caps = makeTestCapabilities();
  const profile = createNeutralPoseProfile('test');
  const groups = resolveStudioGroups(caps, 'q3');
  const bodyLegs = groups.find((g) => g.id === 'bodyLegs')!;
  const neckCollar = groups.find((g) => g.id === 'neckCollar')!;
  const arms = groups.find((g) => g.id === 'arms')!;

  const withTorso = applyGroupDeltaToProfile(
    profile,
    bodyLegs,
    'q3',
    'pitch',
    'plus1',
    { targetSubGroup: 'torso', rotDelta: 7 },
    caps
  );
  assert.equal(getBodyPitchKeys(withTorso, 'q3').plus1.torso.rotation, 7);

  const withCollar = applyGroupDeltaToProfile(
    withTorso,
    neckCollar,
    'q3',
    'pitch',
    'plus1',
    { targetSubGroup: 'collar', dispDelta: -5, scaleFactor: 0.9, rotDelta: 3 },
    caps
  );
  const collarPlus = getBodyPitchKeys(withCollar, 'q3').plus1;
  assert.equal(collarPlus.neckBody.dy, -5);
  assert.equal(collarPlus.neckBody.scaleY, 0.9);
  assert.equal(collarPlus.neckBody.rotation, 3);
  assert.equal(collarPlus.shirtBack.dy, -5);
  assert.equal(collarPlus.shirtBack.scaleY, 0.9);
  assert.equal(collarPlus.shirtBack.rotation, 3);

  const withArms = applyGroupDeltaToProfile(
    withCollar,
    arms,
    'q3',
    'yaw',
    'plus1',
    { targetSubGroup: 'arms', dispDelta: 4, armDepthSpreadDelta: 6 },
    caps
  );
  const armsPlus = getBodyPoseKeys(withArms, 'q3').plus1;
  assert.equal(armsPlus.armRight.dx, 7); // +4 common +3 spread
  assert.equal(armsPlus.armLeft.dx, 1); // +4 common -3 spread
});

test('mirrorStudioGroupInProfile swaps partners only on Frontal/Back-0 Yaw and flips signs in place on 3/4 & Pitch', () => {
  const caps = makeTestCapabilities();
  const base = createNeutralPoseProfile('test');
  const headFaceFr = resolveStudioGroups(caps, 'fr').find((g) => g.id === 'headFace')!;
  const armsFr = resolveStudioGroups(caps, 'fr').find((g) => g.id === 'arms')!;
  const headFaceQ3 = resolveStudioGroups(caps, 'q3').find((g) => g.id === 'headFace')!;
  const armsQ3 = resolveStudioGroups(caps, 'q3').find((g) => g.id === 'arms')!;

  // 1) Frontal Yaw: swaps farEye <-> nearEye and armRight <-> armLeft, flips dx/rotation/pivot9
  const frSeed = structuredClone(base);
  frSeed.headFrontYaw.plus1.farEye = { ...frSeed.headFrontYaw.plus1.farEye, dx: 12, rotation: 5, pivot9: 'middle-left' };
  frSeed.headFrontYaw.plus1.nearEye = { ...frSeed.headFrontYaw.plus1.nearEye, dx: -4, rotation: -2, pivot9: 'middle-right' };
  const frBody = getBodyPoseKeys(frSeed, 'fr');
  frSeed.bodyPoseByView = {
    ...(frSeed.bodyPoseByView || {}),
    fr: {
      ...frBody,
      plus1: {
        ...frBody.plus1,
        armRight: { ...frBody.plus1.armRight, dx: 10, rotation: 4, pivot9: 'top-left' },
        armLeft: { ...frBody.plus1.armLeft, dx: -6, rotation: -3, pivot9: 'top-right' },
      },
    },
  };

  let frMirrored = mirrorStudioGroupInProfile(frSeed, headFaceFr, 'fr', 'yaw', 'plus1', caps);
  frMirrored = mirrorStudioGroupInProfile(frMirrored, armsFr, 'fr', 'yaw', 'plus1', caps);
  assert.equal(getHeadAxisKeys(frMirrored, 'fr', 'yaw').minus1.nearEye.dx, -12);
  assert.equal(getHeadAxisKeys(frMirrored, 'fr', 'yaw').minus1.nearEye.rotation, -5);
  assert.equal(getHeadAxisKeys(frMirrored, 'fr', 'yaw').minus1.nearEye.pivot9, 'middle-right');
  assert.equal(getHeadAxisKeys(frMirrored, 'fr', 'yaw').minus1.farEye.dx, 4);
  assert.equal(getHeadAxisKeys(frMirrored, 'fr', 'yaw').minus1.farEye.rotation, 2);
  assert.equal(getHeadAxisKeys(frMirrored, 'fr', 'yaw').minus1.farEye.pivot9, 'middle-left');
  assert.equal(getBodyPoseKeys(frMirrored, 'fr').minus1.armLeft.dx, -10);
  assert.equal(getBodyPoseKeys(frMirrored, 'fr').minus1.armLeft.pivot9, 'top-right');
  assert.equal(getBodyPoseKeys(frMirrored, 'fr').minus1.armRight.dx, 6);
  assert.equal(getBodyPoseKeys(frMirrored, 'fr').minus1.armRight.pivot9, 'top-left');

  // 2) 3/4 Yaw: flips dx and rotation in place without swapping partners or pivot9
  const q3Seed = structuredClone(base);
  q3Seed.head3qYaw.plus1.farEye = { ...q3Seed.head3qYaw.plus1.farEye, dx: 9, rotation: 6, pivot9: 'middle-left' };
  q3Seed.head3qYaw.plus1.nearEye = { ...q3Seed.head3qYaw.plus1.nearEye, dx: 2, rotation: -1, pivot9: 'middle-left' };
  const q3Body = getBodyPoseKeys(q3Seed, 'q3');
  q3Seed.bodyPoseByView = {
    ...(q3Seed.bodyPoseByView || {}),
    q3: {
      ...q3Body,
      plus1: {
        ...q3Body.plus1,
        armRight: { ...q3Body.plus1.armRight, dx: 8, rotation: 3, pivot9: 'top-left' },
      },
    },
  };

  let q3Mirrored = mirrorStudioGroupInProfile(q3Seed, headFaceQ3, 'q3', 'yaw', 'plus1', caps);
  q3Mirrored = mirrorStudioGroupInProfile(q3Mirrored, armsQ3, 'q3', 'yaw', 'plus1', caps);
  assert.equal(getHeadAxisKeys(q3Mirrored, 'q3', 'yaw').minus1.farEye.dx, -9);
  assert.equal(getHeadAxisKeys(q3Mirrored, 'q3', 'yaw').minus1.farEye.rotation, -6);
  assert.equal(getHeadAxisKeys(q3Mirrored, 'q3', 'yaw').minus1.farEye.pivot9, 'middle-left');
  assert.equal(getHeadAxisKeys(q3Mirrored, 'q3', 'yaw').minus1.nearEye.dx, -2);
  assert.equal(getHeadAxisKeys(q3Mirrored, 'q3', 'yaw').minus1.nearEye.rotation, 1);
  assert.equal(getBodyPoseKeys(q3Mirrored, 'q3').minus1.armRight.dx, -8);
  assert.equal(getBodyPoseKeys(q3Mirrored, 'q3').minus1.armRight.rotation, -3);
  assert.equal(getBodyPoseKeys(q3Mirrored, 'q3').minus1.armRight.pivot9, 'top-left');

  // 3) 3/4 Pitch: flips dy AND rotation in place without swapping partners
  const pitchSeed = structuredClone(base);
  pitchSeed.head3qPitch.plus1.farEye = { ...pitchSeed.head3qPitch.plus1.farEye, dy: 7, rotation: 5 };
  pitchSeed.head3qPitch.plus1.nearEye = { ...pitchSeed.head3qPitch.plus1.nearEye, dy: 3, rotation: -2 };
  const pitchMirrored = mirrorStudioGroupInProfile(pitchSeed, headFaceQ3, 'q3', 'pitch', 'plus1', caps);
  assert.equal(getHeadAxisKeys(pitchMirrored, 'q3', 'pitch').minus1.farEye.dy, -7);
  assert.equal(getHeadAxisKeys(pitchMirrored, 'q3', 'pitch').minus1.farEye.rotation, -5);
  assert.equal(getHeadAxisKeys(pitchMirrored, 'q3', 'pitch').minus1.nearEye.dy, -3);
  assert.equal(getHeadAxisKeys(pitchMirrored, 'q3', 'pitch').minus1.nearEye.rotation, 2);
});

test('resolveEffectiveTorsoShadowOffsetX isolates per-view offsets while keeping legacy fallback', () => {
  const def = {
    shadowRigRules: {
      torsoShadowOffsetX: 12,
      torsoShadowOffsetXByView: { fr: -18, q3: 24 },
    },
  };
  assert.equal(resolveEffectiveTorsoShadowOffsetX(def, { tsh: null }, 'fr'), -18);
  assert.equal(resolveEffectiveTorsoShadowOffsetX(def, { tsh: null }, 'q3'), 24);
  // View without explicit per-view entry falls back to legacy global value
  assert.equal(resolveEffectiveTorsoShadowOffsetX(def, { tsh: null }, 'profile'), 12);
  // Additive animation override still sums cleanly
  assert.equal(resolveEffectiveTorsoShadowOffsetX(def, { tsh: 5 }, 'q3'), 29);
});

test('Pitch pivots anchor headBase at bottom-center and expose cross-axis W% on headBase, collar, and torso', () => {
  const caps = makeTestCapabilities();
  const base = createNeutralPoseProfile('test');
  const groups = resolveStudioGroups(caps, 'q3');
  const headFace = groups.find((g) => g.id === 'headFace')!;
  const neckCollar = groups.find((g) => g.id === 'neckCollar')!;
  const bodyLegs = groups.find((g) => g.id === 'bodyLegs')!;

  const afterHead = applyGroupDeltaToProfile(
    base,
    headFace,
    'q3',
    'pitch',
    'minus1',
    { targetSubGroup: 'headBase', scaleFactor: 0.92, scaleAxis: 'y' },
    caps
  );
  const headAfterY = getHeadAxisKeys(afterHead, 'q3', 'pitch').minus1.headBase;
  assert.equal(headAfterY.pivot9, 'bottom-center');
  assert.equal(headAfterY.scaleY, 0.92);

  const afterHeadW = applyGroupDeltaToProfile(
    afterHead,
    headFace,
    'q3',
    'pitch',
    'minus1',
    { targetSubGroup: 'headBase', scaleFactor: 1.05, scaleAxis: 'x' },
    caps
  );
  const headAfterXY = getHeadAxisKeys(afterHeadW, 'q3', 'pitch').minus1.headBase;
  assert.equal(headAfterXY.scaleY, 0.92);
  assert.equal(headAfterXY.scaleX, 1.05);

  const afterCollar = applyGroupDeltaToProfile(
    afterHeadW,
    neckCollar,
    'fr',
    'pitch',
    'plus1',
    { targetSubGroup: 'collar', scaleFactor: 0.94, scaleAxis: 'x' },
    caps
  );
  assert.equal(getBodyPitchKeys(afterCollar, 'fr').plus1.neckBody.scaleX, 0.94);
  assert.equal(getBodyPitchKeys(afterCollar, 'fr').plus1.neckBody.scaleY, 1);

  const afterTorso = applyGroupDeltaToProfile(
    afterCollar,
    bodyLegs,
    'q3',
    'pitch',
    'plus1',
    { targetSubGroup: 'torso', scaleFactor: 1.06, scaleAxis: 'x' },
    caps
  );
  assert.equal(getBodyPitchKeys(afterTorso, 'q3').plus1.torso.scaleX, 1.06);
  assert.equal(getBodyPitchKeys(afterTorso, 'q3').plus1.torso.scaleY, 1);
});

test('Pitch facial parallax differentiates nose, mouth, and eyes/brows depth tiers', () => {
  const caps = makeTestCapabilities();
  const base = createNeutralPoseProfile('test');
  const headFace = resolveStudioGroups(caps, 'q3').find((g) => g.id === 'headFace')!;

  const next = applyGroupDeltaToProfile(
    base,
    headFace,
    'q3',
    'pitch',
    'plus1',
    { targetSubGroup: 'face', parallaxDelta: 12 },
    caps
  );
  const keys = getHeadAxisKeys(next, 'q3', 'pitch').plus1;
  assert.equal(keys.nose.dy, 6); // +0.5
  assert.equal(keys.faceGroup.dy, 3); // +0.25 (intermediate plane)
  assert.equal(keys.farEye.dy, -6); // -0.5
  assert.equal(keys.nearEye.dy, -6); // -0.5
});

test('Symmetric paired anatomy (ears, sideHair, optional separateLegs) supports relative W% and mirrored rotation', () => {
  const baseCaps = makeTestCapabilities();
  const splitLegCaps: RigCapabilities = {
    ...baseCaps,
    availableBodySlots: [
      ...baseCaps.availableBodySlots.filter((s) => s !== 'legs'),
      'legRight',
      'legLeft',
    ],
  };
  const base = createNeutralPoseProfile('test');
  const headFr = resolveStudioGroups(splitLegCaps, 'fr').find((g) => g.id === 'headFace')!;
  const bodyFr = resolveStudioGroups(splitLegCaps, 'fr').find((g) => g.id === 'bodyLegs')!;

  // Ears: Yaw relative W% + Frontal Pitch mirrored rotation anchored at skull edge
  let p = applyGroupDeltaToProfile(
    base,
    headFr,
    'fr',
    'yaw',
    'plus1',
    { targetSubGroup: 'ears', earForeshortenDelta: 0.1 },
    splitLegCaps
  );
  assert.equal(getHeadAxisKeys(p, 'fr', 'yaw').plus1.farEar.scaleX, 1.05);
  assert.equal(getHeadAxisKeys(p, 'fr', 'yaw').plus1.nearEar.scaleX, 0.95);

  p = applyGroupDeltaToProfile(
    p,
    headFr,
    'fr',
    'pitch',
    'plus1',
    { targetSubGroup: 'ears', rotDelta: 6 },
    splitLegCaps
  );
  assert.equal(getHeadAxisKeys(p, 'fr', 'pitch').plus1.farEar.rotation, -6);
  assert.equal(getHeadAxisKeys(p, 'fr', 'pitch').plus1.nearEar.rotation, 6);

  // Side hair: Yaw relative W% + Frontal Pitch mirrored rotation
  p = applyGroupDeltaToProfile(
    p,
    headFr,
    'fr',
    'yaw',
    'plus1',
    { targetSubGroup: 'sideHair', sideHairForeshortenDelta: 0.12 },
    splitLegCaps
  );
  assert.equal(getHeadAxisKeys(p, 'fr', 'yaw').plus1.sideHairRight.scaleX, 1.06);
  assert.equal(getHeadAxisKeys(p, 'fr', 'yaw').plus1.sideHairLeft.scaleX, 0.94);

  p = applyGroupDeltaToProfile(
    p,
    headFr,
    'fr',
    'pitch',
    'plus1',
    { targetSubGroup: 'sideHair', rotDelta: 5 },
    splitLegCaps
  );
  assert.equal(getHeadAxisKeys(p, 'fr', 'pitch').plus1.sideHairRight.rotation, -5);
  assert.equal(getHeadAxisKeys(p, 'fr', 'pitch').plus1.sideHairLeft.rotation, 5);

  // Optional separateLegs: Yaw relative W% + parallax
  p = applyGroupDeltaToProfile(
    p,
    bodyFr,
    'fr',
    'yaw',
    'plus1',
    { targetSubGroup: 'separateLegs', legForeshortenDelta: 0.08, parallaxDelta: 10 },
    splitLegCaps
  );
  const legKeys = getBodyPoseKeys(p, 'fr').plus1;
  assert.equal(legKeys.legRight.scaleX, 1.04);
  assert.equal(legKeys.legLeft.scaleX, 0.96);
  assert.equal(legKeys.legRight.dx, 5);
  assert.equal(legKeys.legLeft.dx, -5);
});

test('filterOutNestedDescendants prevents double-transforms on hair/face and respects custom parent overrides', () => {
  const caps = makeTestCapabilities();
  const q3Groups = resolveStudioGroups(caps, 'q3');
  const headFaceGroup = q3Groups.find((g) => g.id === 'headFace')!;

  // Default hierarchy excludes mole (parent: faceGroup) and sideHair* (parent: frontHair)
  assert.deepEqual(
    filterOutNestedDescendants(
      ['faceGroup', 'mole', 'nose', 'farEye'],
      DEFAULT_PARENT_HIERARCHY
    ),
    ['faceGroup', 'nose', 'farEye']
  );
  assert.deepEqual(
    filterOutNestedDescendants(
      ['frontHair', 'middleLock', 'sideHairRight', 'sideHairLeft', 'backHair'],
      DEFAULT_PARENT_HIERARCHY
    ),
    ['frontHair', 'middleLock', 'backHair']
  );

  // Editing Cabello moves/parallaxes frontHair & backHair without double-editing sideHair children
  let p = createNeutralPoseProfile('nested_hair_test');
  p = applyGroupDeltaToProfile(
    p,
    headFaceGroup,
    'q3',
    'yaw',
    'plus1',
    { targetSubGroup: 'hair', dispDelta: 10, parallaxDelta: 8, scaleFactor: 0.9 },
    caps
  );
  const hairYaw = getHeadAxisKeys(p, 'q3', 'yaw').plus1;
  assert.equal(hairYaw.middleLock.dx, 15.2);
  assert.equal(hairYaw.frontHair.dx, 13.6);
  assert.equal(hairYaw.frontHair.scaleX, 0.9);
  assert.equal(hairYaw.sideHairRight.dx, 0);
  assert.equal(hairYaw.sideHairLeft.dx, 0);
  assert.equal(hairYaw.sideHairRight.scaleX, 1);
  assert.equal(hairYaw.sideHairLeft.scaleX, 1);

  // Standalone Mechones laterales edit still applies cleanly (frontHair is not in the list)
  p = applyGroupDeltaToProfile(
    p,
    headFaceGroup,
    'q3',
    'yaw',
    'plus1',
    { targetSubGroup: 'sideHair', dispDelta: 6 },
    caps
  );
  assert.equal(getHeadAxisKeys(p, 'q3', 'yaw').plus1.sideHairRight.dx, 6);
  assert.equal(getHeadAxisKeys(p, 'q3', 'yaw').plus1.sideHairLeft.dx, 6);

  // Custom parent override: reparenting mole to headBase makes mole directly editable in face
  const reparentedMap = {
    ...DEFAULT_PARENT_HIERARCHY,
    mole: {
      parentSlotId: 'headBase' as const,
      inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
    },
  };
  assert.deepEqual(
    filterOutNestedDescendants(['faceGroup', 'mole', 'nose'], reparentedMap),
    ['faceGroup', 'mole', 'nose']
  );
});

test('Auto-Rig adds subtle gravity-aligned torso tilt in angled Pitch views and soft sideHair tilt in Pitch', () => {
  const caps = makeTestCapabilities();
  const dummyBundle: RigAssetBundle = {
    manifest: { id: 'test', name: 'Test', rootFolder: '', canvasWidth: 1024, canvasHeight: 1024 },
    canvasWidth: 1024,
    canvasHeight: 1024,
    nodes: {},
    capabilities: caps,
  } as unknown as RigAssetBundle;

  // Angled Pitch views (q3/profile/back34): subtle forward bow (-2.2°) and lean back (+1.6°)
  for (const ang of ['q3', 'profile', 'back34'] as const) {
    assert.equal(suggestBodyPitchLayerTransform(dummyBundle, 'plus1', 'torso', ang).rotation, -2.2);
    assert.equal(suggestBodyPitchLayerTransform(dummyBundle, 'minus1', 'torso', ang).rotation, 1.6);
  }
  // Symmetric views stay strictly upright (0°)
  for (const ang of ['fr', 'back0'] as const) {
    assert.equal(suggestBodyPitchLayerTransform(dummyBundle, 'plus1', 'torso', ang).rotation, 0);
    assert.equal(suggestBodyPitchLayerTransform(dummyBundle, 'minus1', 'torso', ang).rotation, 0);
  }

  // Soft sideHair rotation in Pitch (mirrored in fr, directional in q3)
  const frR = suggestHeadLayerTransform(dummyBundle, 'fr', 'pitch', 'plus1', 'sideHairRight').rotation;
  const frL = suggestHeadLayerTransform(dummyBundle, 'fr', 'pitch', 'plus1', 'sideHairLeft').rotation;
  assert.equal(frR, 1.4);
  assert.equal(frL, -1.4);
  assert.equal(suggestHeadLayerTransform(dummyBundle, 'q3', 'pitch', 'plus1', 'sideHairRight').rotation, 1.1);
  assert.equal(suggestHeadLayerTransform(dummyBundle, 'q3', 'pitch', 'minus1', 'sideHairRight').rotation, -1.1);
});

test('Unified single neck height removes hidden bodyPitch double-stretch and mirrors cervicalAdjust.rotation', () => {
  const caps = makeTestCapabilities();
  const dummyBundle: RigAssetBundle = {
    manifest: { id: 'test', name: 'Test', rootFolder: '', canvasWidth: 1024, canvasHeight: 1024 },
    canvasWidth: 1024,
    canvasHeight: 1024,
    nodes: {},
    capabilities: caps,
  } as unknown as RigAssetBundle;

  for (const ang of ['fr', 'q3', 'profile', 'back34', 'back0'] as const) {
    const bp = getBodyPitchPerspectiveParams(ang) as unknown as Record<string, unknown>;
    assert.equal('cervicalDropFracH' in bp, false, `${ang} must not retain dead cervicalDropFracH`);
    assert.equal('cervicalScaleYDelta' in bp, false, `${ang} must not retain dead cervicalScaleYDelta`);

    const up = suggestHeadLayerTransform(dummyBundle, ang, 'pitch', 'minus1', 'neck');
    const down = suggestHeadLayerTransform(dummyBundle, ang, 'pitch', 'plus1', 'neck');
    assert.equal(up.dy, 0);
    assert.equal(up.scaleY, 1);
    assert.equal(down.dy, 0);
    assert.equal(down.scaleY, 0.94);
  }

  let prof = createNeutralPoseProfile('cerv_mirror_test');
  prof = updateBodyPitchCervicalAdjustInProfile(prof, 'q3', 'plus1', { rotation: 6.5 });
  const neckGroup = resolveStudioGroups(caps, 'q3').find((g) => g.id === 'neckCollar')!;
  prof = mirrorStudioGroupInProfile(prof, neckGroup, 'q3', 'pitch', 'plus1', caps);
  assert.equal(getBodyPitchKeys(prof, 'q3').minus1 && getBodyPitchKeys(prof, 'q3').cervicalAdjust?.minus1?.rotation, -6.5);
});

test('faceCluster deformer supports strict orthogonality, mirroring, and reset', () => {
  const caps = makeTestCapabilities();
  const headFace = resolveStudioGroups(caps, 'q3').find((g) => g.id === 'headFace')!;
  let p = createNeutralPoseProfile('cluster_test');

  p = applyGroupDeltaToProfile(p, headFace, 'q3', 'yaw', 'plus1', { targetSubGroup: 'face', dispDelta: 8 }, caps);
  p = applyGroupDeltaToProfile(p, headFace, 'q3', 'yaw', 'plus1', { targetSubGroup: 'face', scaleFactor: 0.85 }, caps);
  p = applyGroupDeltaToProfile(p, headFace, 'q3', 'yaw', 'plus1', { targetSubGroup: 'face', parallaxDelta: 10 }, caps);

  const yawSet = getHeadAxisKeys(p, 'q3', 'yaw');
  assert.deepEqual(getFaceClusterDeformer(yawSet, 'plus1'), { dx: 8, dy: 0, scaleX: 0.85, scaleY: 1 });
  assert.equal(yawSet.plus1.nose.dx, 5);
  assert.equal(yawSet.plus1.nose.scaleX, 1);

  p = mirrorStudioGroupInProfile(p, headFace, 'q3', 'yaw', 'plus1', caps);
  assert.deepEqual(getFaceClusterDeformer(getHeadAxisKeys(p, 'q3', 'yaw'), 'minus1'), {
    dx: -8,
    dy: 0,
    scaleX: 0.85,
    scaleY: 1,
  });

  p = resetStudioGroupInProfile(p, headFace, 'q3', 'yaw', 'plus1', caps);
  assert.deepEqual(getFaceClusterDeformer(getHeadAxisKeys(p, 'q3', 'yaw'), 'plus1'), {
    dx: 0,
    dy: 0,
    scaleX: 1,
    scaleY: 1,
  });
});

test('mole disables inheritScale and sanitizeStaleMoleOffsetsInProfile cleans legacy double-offsets safely', () => {
  assert.equal(DEFAULT_PARENT_HIERARCHY.mole.inheritance.inheritScale, false);

  const clean = createNeutralPoseProfile('clean');
  assert.equal(sanitizeStaleMoleOffsetsInProfile(clean), clean, 'already clean profile keeps same ref');

  const legacy = createNeutralPoseProfile('legacy');
  // Case 1: unflagged old Auto-Rig mole offset -> cleaned
  legacy.head3qPitch.plus1.mole = { ...legacy.head3qPitch.plus1.mole, dx: 0, dy: 14, scaleY: 0.9 };
  // Case 2: legacy group-duplicated manual mole offset matching faceGroup -> cleaned
  legacy.head3qYaw.plus1.faceGroup = { ...legacy.head3qYaw.plus1.faceGroup, dx: 10, scaleX: 0.9 };
  legacy.head3qYaw.plus1.mole = { ...legacy.head3qYaw.plus1.mole, dx: 9.5, scaleX: 0.91, editedManually: true };
  // Case 3: intentional single-piece manual tweak (opposite/distinct from faceGroup) -> preserved
  legacy.headFrontPitch.minus1.faceGroup = { ...legacy.headFrontPitch.minus1.faceGroup, dy: 18 };
  legacy.headFrontPitch.minus1.mole = { ...legacy.headFrontPitch.minus1.mole, dx: -3, dy: -2, editedManually: true };

  const sanitized = sanitizeStaleMoleOffsetsInProfile(legacy);
  assert.equal(sanitized.head3qPitch.plus1.mole.dy, 0);
  assert.equal(sanitized.head3qPitch.plus1.mole.scaleY, 1);
  assert.equal(sanitized.head3qYaw.plus1.mole.dx, 0);
  assert.equal(sanitized.head3qYaw.plus1.mole.scaleX, 1);
  assert.equal(sanitized.headFrontPitch.minus1.mole.dx, -3);
  assert.equal(sanitized.headFrontPitch.minus1.mole.dy, -2);
});
