import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditStandardArmIntents,
  detectArmPoseIntent,
  getArmPoseIntentLabel,
  resolveArmPoseForIntentWithFallback,
  resolveArmPoseId,
} from '../armResolver';
import {
  clampRelativeTransformToPiece,
  getRigReferenceProportions,
  suggestFullBodyPose,
  suggestFullHeadPose,
  TURN_ROLE_COEFFICIENTS,
} from '../rigSuggestions';
import { buildAiContextPackage } from '../sceneSchema';
import { getOutlinerQuickGroupSlots } from '../studioEditHelpers';
import { createDefaultSceneProject } from '../sceneDirector';
import type {
  DiscoveredArmPose,
  HeadSlotId,
  RigAssetBundle,
  RigCapabilities,
  RigLayerAsset,
} from '../../types/rig';

function makeNode(path: string, x: number, y: number, w: number, h: number): RigLayerAsset {
  return {
    path,
    name: path.split('/').pop() || path,
    sourcePath: path,
    zIndex: 0,
    x,
    y,
    w,
    h,
    image: {} as HTMLImageElement,
  };
}

function makeTestBundle(
  scale = 1,
  headW = 310,
  headH = 254,
  overrides?: {
    armPosesRight?: DiscoveredArmPose[];
    armPosesLeft?: DiscoveredArmPose[];
    armPoseIntents?: RigAssetBundle['rigDefinition']['armPoseIntents'];
    armRigConfig?: RigAssetBundle['rigDefinition']['armRigConfig'];
  }
): RigAssetBundle {
  const cw = 1274 * scale;
  const ch = 1274 * scale;
  const nodes: Record<string, RigLayerAsset> = {
    'Aren/Head-Base': makeNode('Aren/Head-Base', 480 * scale, 220 * scale, headW * scale, headH * scale),
    'Frt/Head-Base': makeNode('Frt/Head-Base', 515 * scale, 220 * scale, headW * 0.77 * scale, headH * scale),
    'Aren/Back-Hair': makeNode('Aren/Back-Hair', 440 * scale, 180 * scale, 371 * scale, 342 * scale),
    'Aren/Front-Hair': makeNode('Aren/Front-Hair', 465 * scale, 190 * scale, 345 * scale, 175 * scale),
    'Aren/Middle-Lock': makeNode('Aren/Middle-Lock', 580 * scale, 210 * scale, 84 * scale, 117 * scale),
    'Aren/Face/Nose': makeNode('Aren/Face/Nose', 610 * scale, 340 * scale, 44 * scale, 36 * scale),
    'Aren/Face/Eyes/Open/Right/Base': makeNode('Aren/Face/Eyes/Open/Right/Base', 540 * scale, 300 * scale, 41 * scale, 44 * scale),
    'Aren/Face/Eyes/Open/Left/Base': makeNode('Aren/Face/Eyes/Open/Left/Base', 660 * scale, 300 * scale, 54 * scale, 44 * scale),
    'Body/Torso/Base': makeNode('Body/Torso/Base', 440 * scale, 520 * scale, 392 * scale, 471 * scale),
  };

  const capabilities: RigCapabilities = {
    hasQ3: true,
    hasFront: true,
    hasProfile: false,
    hasBack34: false,
    hasBack0: false,
    detectedViews: ['q3', 'fr'],
    hasSplitArmsRight: false,
    hasSplitArmsLeft: false,
    handsRight: [],
    handsLeft: [],
    reactions: [],
    hasSideHair: false,
    hasCloak: false,
    hasNose: true,
    hasEars: true,
    hasBrows: true,
    eyeStates: ['Open', 'Closed'],
    closedEyeStates: ['Closed'],
    browStates: ['Neutral'],
    restingMouths: ['Neutral'],
    mouthCharts: ['Neutral'],
    mouthLetters: ['A', 'B', 'C', 'D'],
    armPosesRight: overrides?.armPosesRight ?? [
      { id: 'B.rest', side: 'Right', pass: 'Behind', label: 'Descanso (0°)', layerPaths: ['Body/Right-Arm-Behind/Resting-Down-0°'], isExtra: false },
      { id: 'B.palm', side: 'Right', pass: 'Behind', label: 'Palma arriba (45°)', layerPaths: ['Body/Right-Arm-Behind/Palm-Up-45°'], isExtra: false },
      { id: 'B.point', side: 'Right', pass: 'Behind', label: 'Señalando (75°)', layerPaths: ['Body/Right-Arm-Behind/Pointing-Up-75°'], isExtra: false },
      { id: 'F.waist', side: 'Right', pass: 'Front', label: 'En cintura (75°)', layerPaths: ['Body/Right-Arm-Front/On-Waist-75°'], isExtra: false },
    ],
    armPosesLeft: overrides?.armPosesLeft ?? [
      { id: 'B.rest', side: 'Left', pass: 'Behind', label: 'Descanso (0°)', layerPaths: ['Body/Left-Arm-Behind/Resting-Down-0°'], isExtra: false },
      { id: 'F.rest', side: 'Left', pass: 'Front', label: 'Descanso (0°)', layerPaths: ['Body/Left-Arm-Front/Resting-Down-0°'], isExtra: false },
      { id: 'F.palm', side: 'Left', pass: 'Front', label: 'Palma arriba (45°)', layerPaths: ['Body/Left-Arm-Front/Palm-Up-45°'], isExtra: false },
    ],
    availableHeadSlots: [
      'backHair',
      'farEar',
      'headBase',
      'frontHair',
      'middleLock',
      'nearEar',
      'faceGroup',
      'nose',
      'farEye',
      'nearEye',
      'farBrow',
      'nearBrow',
      'neck',
      'neckShadow',
    ],
    availableBodySlots: ['torso', 'torsoShadow', 'armRight', 'armLeft', 'legs', 'neckBody'],
    customSlots: [],
  };

  return {
    sourceName: 'test.psd',
    isPsd: true,
    canvasWidth: cw,
    canvasHeight: ch,
    centerOffsetX: 0,
    rawLayers: {},
    rawImages: {},
    nodes,
    slotMap: {},
    rigDefinition: {
      id: 'test_rig',
      name: 'Test Rig',
      isSystemDefault: false,
      rigMode: 'flexible_standard',
      viewAnchors: {
        centerOffsetX: 0,
        q3MouthOffsetX: 0,
        q3NearEyeOffsetX: 0,
        q3FarEarOffsetX: 0,
      },
      headPivot: { x: cw / 2, y: ch * 0.34 },
      neckPivot: { x: cw / 2, y: ch * 0.42 },
      bodySquashPivot: { x: cw / 2, y: ch * 0.9 },
      variantFolders: {},
      customSlots: [],
      ...(overrides?.armPoseIntents ? { armPoseIntents: overrides.armPoseIntents } : {}),
      ...(overrides?.armRigConfig ? { armRigConfig: overrides.armRigConfig } : {}),
    },
    capabilities,
  };
}

test('Task 3: resolveArmPoseId respects frontal Under/Behind pass on missing pose fallback', () => {
  const bundle = makeTestBundle(1);
  const resolved = resolveArmPoseId(bundle.capabilities, 'Left', 'missing.pose', 'fr');
  const pose = bundle.capabilities.armPosesLeft.find((p) => p.id === resolved);
  assert.ok(pose, 'resolved pose must exist');
  assert.equal(pose.pass, 'Behind', 'frontal view fallback must prefer Behind/Under pass');
});

test('Task 4: headFull quick group includes head, hair, ears, features, neck and neckShadow', () => {
  const availableHead: HeadSlotId[] = [
    'backHair',
    'farEar',
    'headBase',
    'frontHair',
    'middleLock',
    'nearEar',
    'faceGroup',
    'nose',
    'farEye',
    'nearEye',
    'farBrow',
    'nearBrow',
    'neck',
    'neckShadow',
  ];
  const slots = getOutlinerQuickGroupSlots('headFull', availableHead, 'q3');
  for (const s of ['headBase', 'frontHair', 'backHair', 'farEar', 'nearEar', 'nose', 'neck', 'neckShadow'] as HeadSlotId[]) {
    assert.ok(slots.includes(s), `headFull must include ${s}`);
  }
});

test('Task 7: standard arm intents audit, fallback chain (waist -> rest), ignores legacy armPoseIntents overrides, and legacy compatibility', () => {
  const bundle = makeTestBundle(1, 310, 254, {
    armPoseIntents: {
      'Right:B.palm': { intent: 'waist', label: 'Saludo abierto' },
    },
  });
  const audits = auditStandardArmIntents(bundle.capabilities);
  const rightAudit = audits.find((a) => a.side === 'Right')!;
  const leftAudit = audits.find((a) => a.side === 'Left')!;

  assert.equal(rightAudit.present.length, 4, 'Right arm has all 4 standard intents');
  assert.equal(rightAudit.missing.length, 0);
  assert.deepEqual(leftAudit.missing, ['point', 'waist'], 'Left arm reports missing point and waist non-blockingly');

  // Legacy armPoseIntents override is ignored; automatic detection drives label & intent
  const palmPose = bundle.capabilities.armPosesRight.find((p) => p.id === 'B.palm')!;
  assert.equal(detectArmPoseIntent(palmPose), 'palm');
  assert.equal(getArmPoseIntentLabel(palmPose, bundle.rigDefinition), 'Palma arriba');

  // Fallback chain: waist -> rest with clear warning
  const fb = resolveArmPoseForIntentWithFallback(bundle.capabilities, 'Left', 'waist', 'fr');
  assert.equal(fb.usedFallback, true);
  assert.equal(fb.resolvedIntent, 'rest');
  assert.equal(fb.poseId, 'B.rest');
  assert.ok(fb.warning && fb.warning.includes('Mano en cintura') && fb.warning.includes('Reposo'));

  // Legacy code compatibility
  assert.equal(resolveArmPoseId(bundle.capabilities, 'Right', 'B.rest', 'q3'), 'B.rest');
  assert.equal(resolveArmPoseId(bundle.capabilities, 'Left', 'F.palm', 'q3'), 'F.palm');
});

test('Task 8: relative turn coefficients are scale-invariant at 2x character size', () => {
  const b1 = makeTestBundle(1);
  const b2 = makeTestBundle(2);

  const p1 = getRigReferenceProportions(b1, 'q3');
  const p2 = getRigReferenceProportions(b2, 'q3');

  const yaw1 = suggestFullHeadPose(b1, 'q3', 'yaw', 'plus1');
  const yaw2 = suggestFullHeadPose(b2, 'q3', 'yaw', 'plus1');
  for (const slot of ['backHair', 'farEar', 'headBase', 'frontHair', 'middleLock', 'nearEar', 'faceGroup', 'nose', 'farEye', 'nearEye', 'neck'] as HeadSlotId[]) {
    const rel1 = yaw1[slot].dx / p1.headW;
    const rel2 = yaw2[slot].dx / p2.headW;
    assert.ok(
      Math.abs(rel1 - rel2) < 0.001,
      `yaw ${slot} dx/headW must be scale-invariant (${rel1} vs ${rel2})`
    );
    assert.equal(yaw1[slot].scaleX, yaw2[slot].scaleX, `yaw ${slot} scaleX must match at 2x`);
    assert.equal(yaw1[slot].rotation, yaw2[slot].rotation, `yaw ${slot} rotation must match at 2x`);
  }

  const pitch1 = suggestFullHeadPose(b1, 'q3', 'pitch', 'plus1');
  const pitch2 = suggestFullHeadPose(b2, 'q3', 'pitch', 'plus1');
  for (const slot of ['backHair', 'headBase', 'frontHair', 'nose', 'faceGroup', 'nearEye', 'neck'] as HeadSlotId[]) {
    const rel1 = pitch1[slot].dy / p1.headH;
    const rel2 = pitch2[slot].dy / p2.headH;
    assert.ok(
      Math.abs(rel1 - rel2) < 0.001,
      `pitch ${slot} dy/headH must be scale-invariant (${rel1} vs ${rel2})`
    );
  }

  const body1 = suggestFullBodyPose(b1, 'plus1', 'q3');
  const body2 = suggestFullBodyPose(b2, 'plus1', 'q3');
  for (const slot of ['torso', 'armRight', 'armLeft', 'legs', 'neckBody', 'shirtBack', 'cloak'] as const) {
    const relX1 = body1[slot].dx / p1.torsoW;
    const relX2 = body2[slot].dx / p2.torsoW;
    const relY1 = body1[slot].dy / p1.torsoH;
    const relY2 = body2[slot].dy / p2.torsoH;
    assert.ok(Math.abs(relX1 - relX2) < 0.001, `body ${slot} dx/torsoW must be scale-invariant`);
    assert.ok(Math.abs(relY1 - relY2) < 0.001, `body ${slot} dy/torsoH must be scale-invariant`);
  }
});

test('Task 8: different head proportions yield coherent proportional shifts and clampRelativeTransformToPiece enforces bounds', () => {
  const narrowHead = makeTestBundle(1, 200, 320);
  const wideHead = makeTestBundle(1, 400, 220);

  const yawNarrow = suggestFullHeadPose(narrowHead, 'q3', 'yaw', 'plus1');
  const yawWide = suggestFullHeadPose(wideHead, 'q3', 'yaw', 'plus1');
  assert.ok(
    Math.abs(yawWide.headBase.dx) > Math.abs(yawNarrow.headBase.dx) * 1.8,
    'wider head must produce proportionally larger horizontal head turn shift'
  );

  const pitchNarrow = suggestFullHeadPose(narrowHead, 'q3', 'pitch', 'plus1');
  const pitchWide = suggestFullHeadPose(wideHead, 'q3', 'pitch', 'plus1');
  assert.ok(
    Math.abs(pitchNarrow.nose.dy) > Math.abs(pitchWide.nose.dy) * 1.3,
    'taller head must produce proportionally larger vertical pitch shift'
  );

  const ref = getRigReferenceProportions(wideHead, 'q3');
  const clamped = clampRelativeTransformToPiece(
    { dx: 999, dy: -999, scaleX: 2.5, scaleY: 0.2, rotation: 45 },
    { w: 120, h: 100 },
    ref
  );
  assert.equal(clamped.clampedFields.length, 5);
  assert.equal(clamped.transform.dx, Math.round(ref.headW * TURN_ROLE_COEFFICIENTS.aiClampBounds.maxDxFracHeadW * 100) / 100);
  assert.equal(clamped.transform.scaleX, TURN_ROLE_COEFFICIENTS.aiClampBounds.maxScale);
  assert.equal(clamped.transform.rotation, TURN_ROLE_COEFFICIENTS.aiClampBounds.maxRotationDeg);
});

test('Task 8: buildAiContextPackage stays synced with rig dimensions, standard intents, and forearmTransformsByView', () => {
  const bundle = makeTestBundle(1.5, 310, 254, {
    armRigConfig: {
      forearmTransformsByView: {
        q3: {
          'Left:F.palm': { offsetX: 5, offsetY: -3, rotDeg: 10, scaleX: 1, scaleY: 1 },
        },
      },
    },
  });
  const scene = createDefaultSceneProject();
  const pkg = buildAiContextPackage(scene, bundle, []);

  assert.equal(pkg.rigDimensions.canvasWidth, 1274 * 1.5);
  assert.equal(pkg.rigDimensions.headW, 310 * 1.5);
  assert.equal(pkg.standardArmIntents.length, 2);
  assert.ok(pkg.turnCoefficientsSummary.yawShiftZByRole.nose > pkg.turnCoefficientsSummary.yawShiftZByRole.headBase);
  assert.ok(
    pkg.armDepthRulesSummary.some((r) => r.scope === 'vista:q3:transform' && r.target === 'Left:F.palm'),
    'AI context must include live forearmTransformsByView rules'
  );
});
