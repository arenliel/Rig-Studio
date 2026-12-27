import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getArmPoseRuleKey,
  resolveArmDepthPolicy,
  resolveArmEffectiveRule,
  resolveArmPoseForView,
} from '../armResolver';
import { createNeutralPoseProfile } from '../defaultProfiles';
import { parseRefAnchorLayer } from '../nomenclature';
import {
  autoComputePivotsForView,
  buildRigBundleFromRaw,
  createDefaultArenRigDefinition,
  createFlexibleRigDefinition,
  resolvePivotsForView,
  type RawLayerEntry,
} from '../rigLoader';
import { resolveGlobalZStackOrder } from '../zStack';
import type {
  CharacterView,
  CustomRigSlotDef,
  RigDefinition,
  VariantGroupAssignments,
} from '../../types/rig';

const fakeImage = {} as unknown as HTMLCanvasElement;

function buildRig(
  layers: Array<{ path: string; x?: number; y?: number; w?: number; h?: number; zIndex?: number }>,
  variantFolders: VariantGroupAssignments = {},
  customSlots: CustomRigSlotDef[] = [],
  overrides?: Partial<RigDefinition>
) {
  const rawLayers: Record<string, RawLayerEntry> = {};
  const rawImages: Record<string, HTMLCanvasElement> = {};
  const slotMap: Record<string, string> = {};

  layers.forEach((l, i) => {
    rawLayers[l.path] = {
      path: l.path,
      name: l.path.split('/').pop() || l.path,
      x: l.x ?? 400,
      y: l.y ?? 200,
      w: l.w ?? 100,
      h: l.h ?? 100,
      zIndex: l.zIndex ?? i + 1,
    };
    rawImages[l.path] = fakeImage;
    slotMap[l.path] = l.path;
  });

  const rigDef = createFlexibleRigDefinition(
    'block2_test',
    'Block 2 Test',
    variantFolders,
    customSlots,
    overrides
  );

  return buildRigBundleFromRaw('block2_test.psd', true, 1000, 1000, rawLayers, rawImages, slotMap, rigDef);
}

test('Block 2 (#7): Frontal respects each pose assetPass (Over -> Front, Under -> Behind) without regex heuristics', () => {
  const rigDef = createFlexibleRigDefinition('b2_arms', 'B2 Arms');

  const restingOver = resolveArmEffectiveRule(
    rigDef,
    'fr',
    'ext:Front:Full/Resting-Down-0°',
    'Shared/Arm-Left-Over/Full/Resting-Down-0°',
    'Front',
    false,
    false,
    undefined,
    'Left',
    'Resting Down'
  );
  assert.equal(restingOver.resolvedUpperPass, 'Front');
  assert.equal(restingOver.resolvedForearmPass, 'Front');

  const waveOver = resolveArmEffectiveRule(
    rigDef,
    'fr',
    'ext:Front:Full/Wave-Up',
    'Shared/Arm-Left-Over/Full/Wave-Up',
    'Front',
    false,
    false,
    undefined,
    'Right',
    'Wave'
  );
  assert.equal(waveOver.resolvedUpperPass, 'Front');
  assert.equal(waveOver.resolvedForearmPass, 'Front');

  const restingUnder = resolveArmEffectiveRule(
    rigDef,
    'fr',
    'ext:Behind:Full/Resting-Down-0°',
    'Shared/Arm-Left-Under/Full/Resting-Down-0°',
    'Behind',
    false,
    true,
    undefined,
    'Left',
    'Resting Down'
  );
  assert.equal(restingUnder.resolvedUpperPass, 'Behind');
  assert.equal(restingUnder.resolvedForearmPass, 'Behind');
});

test('Block 2 (#7): q3 and back34 strictly enforce near=Front and far=Behind via resolveArmDepthPolicy, even on Over artwork', () => {
  const rigDef = createFlexibleRigDefinition('b2_arms_pose', 'B2 Arms Pose');

  // Truth table
  assert.equal(resolveArmDepthPolicy('fr', 'Left', 'Front'), 'Front');
  assert.equal(resolveArmDepthPolicy('fr', 'Right', 'Behind'), 'Behind');
  assert.equal(resolveArmDepthPolicy('q3', 'Left', 'Behind'), 'Front');
  assert.equal(resolveArmDepthPolicy('q3', 'Right', 'Front'), 'Behind');
  assert.equal(resolveArmDepthPolicy('back34', 'Right', 'Behind'), 'Front');
  assert.equal(resolveArmDepthPolicy('back34', 'Left', 'Front'), 'Behind');

  // Even when a Front/Over pose reaches q3 far (Right), it MUST render Behind torso
  const q3FarFromOver = resolveArmEffectiveRule(
    rigDef,
    'q3',
    'ext:Front:Full/Wave-Up',
    'Shared/Arm-Left-Over/Full/Wave-Up',
    'Front',
    false,
    false,
    undefined,
    'Right',
    'Wave'
  );
  assert.equal(q3FarFromOver.resolvedUpperPass, 'Behind');
  assert.equal(q3FarFromOver.resolvedForearmPass, 'Behind');

  // Near arm in q3 (Left) resolves Front even if base asset pass is Behind
  const q3NearFromUnder = resolveArmEffectiveRule(
    rigDef,
    'q3',
    'ext:Behind:Full/Resting-Down-0°',
    'Shared/Arm-Left-Under/Full/Resting-Down-0°',
    'Behind',
    false,
    true,
    undefined,
    'Left'
  );
  assert.equal(q3NearFromUnder.resolvedUpperPass, 'Front');
  assert.equal(q3NearFromUnder.resolvedForearmPass, 'Front');

  // Legacy Aren rig follows the same consistent Frontal rule (Over -> Front)
  const legacyAren = createDefaultArenRigDefinition();
  const legacyFrontal = resolveArmEffectiveRule(
    legacyAren,
    'fr',
    'Resting-Down-0°',
    'Shared/Arm-Left-Over/Full/Resting-Down-0°',
    'Front',
    false,
    false,
    undefined,
    'Left'
  );
  assert.equal(legacyFrontal.resolvedUpperPass, 'Front');
  assert.equal(legacyFrontal.resolvedForearmPass, 'Front');

  // Manual override on q3 far MUST still win over perspective default
  const q3FarOverride = createFlexibleRigDefinition('b2_q3_ov', 'B2 Q3 Ov', {}, [], {
    armRigConfig: {
      byViewAndPose: {
        q3: {
          [getArmPoseRuleKey('Right', 'ext:Front:Full/Wave-Up')]: {
            elbowOrder: 'auto',
            upperPass: 'Front',
            forearmPass: 'Front',
          },
        },
      },
    },
  });
  const overriddenFar = resolveArmEffectiveRule(
    q3FarOverride,
    'q3',
    'ext:Front:Full/Wave-Up',
    'Shared/Arm-Left-Over/Full/Wave-Up',
    'Front',
    false,
    false,
    undefined,
    'Right'
  );
  assert.equal(overriddenFar.resolvedUpperPass, 'Front');
  assert.equal(overriddenFar.resolvedForearmPass, 'Front');
});

test('Block 2 (#7): resolveArmPoseForView translates Over/Under variants cleanly when switching fr -> q3', () => {
  const caps = {
    availableViews: ['fr', 'q3'],
    hasSplitArmsRight: false,
    hasSplitArmsLeft: false,
    armPosesRight: [
      {
        id: 'ext:Front:Full/Wave-Up',
        side: 'Right' as const,
        pass: 'Front' as const,
        label: 'Wave Up (completo)',
        layerPaths: ['Body/Right-Arm-Front/Full/Wave-Up'],
        isExtra: true,
        availableViews: ['fr' as const],
      },
      {
        id: 'ext:Behind:Full/Wave-Up',
        side: 'Right' as const,
        pass: 'Behind' as const,
        label: 'Wave Up (completo)',
        layerPaths: ['Body/Right-Arm-Behind/Full/Wave-Up'],
        isExtra: true,
        availableViews: ['fr' as const, 'q3' as const],
      },
      {
        id: 'ext:Behind:Full/Resting-Down-0°',
        side: 'Right' as const,
        pass: 'Behind' as const,
        label: 'Resting Down (completo)',
        layerPaths: ['Body/Right-Arm-Behind/Full/Resting-Down-0°'],
        isExtra: true,
      },
    ],
    armPosesLeft: [],
    handsRight: [],
    handsLeft: [],
    mouthCharts: [],
    restingMouths: [],
    mouthLetters: [],
    eyeStates: [],
    closedEyeStates: [],
    browStates: [],
    pupilTypes: [],
    hasSecondaryBlush: false,
    hasSecondaryForeheadShadow: false,
    hasSecondarySweatDrop: false,
    hasSecondaryAngerVein: false,
    hasNeckShadow: false,
    hasTorsoShadow: false,
    hasTears: false,
    hasReactions: false,
    availableHeadSlots: [],
    availableBodySlots: [],
  } as unknown as Parameters<typeof resolveArmPoseForView>[0];

  assert.equal(
    resolveArmPoseForView(caps, 'Right', 'ext:Front:Full/Wave-Up', 'fr'),
    'ext:Front:Full/Wave-Up'
  );
  assert.equal(
    resolveArmPoseForView(caps, 'Right', 'ext:Front:Full/Wave-Up', 'q3'),
    'ext:Behind:Full/Wave-Up'
  );
});

test('Block 2 (#7): Explicit upperPass/forearmPass overrides in armRigConfig take precedence over Frontal default', () => {
  const rigDef = createFlexibleRigDefinition('b2_arms_ov', 'B2 Arms Ov', {}, [], {
    armRigConfig: {
      defaultByView: {
        fr: {
          elbowOrder: 'auto',
          upperPass: 'Behind',
          forearmPass: 'Front',
        },
      },
      byViewAndPose: {
        fr: {
          [getArmPoseRuleKey('Left', 'Resting-Down-0°')]: {
            elbowOrder: 'auto',
            upperPass: 'Front',
          },
        },
      },
    },
  });

  const leftResting = resolveArmEffectiveRule(
    rigDef,
    'fr',
    'Resting-Down-0°',
    'Shared/Arm-Left-Over/Full/Resting-Down-0°',
    'Front',
    false,
    false,
    undefined,
    'Left'
  );
  assert.equal(leftResting.resolvedUpperPass, 'Front');
  assert.equal(leftResting.resolvedForearmPass, 'Front');

  const rightResting = resolveArmEffectiveRule(
    rigDef,
    'fr',
    'Resting-Down-0°',
    'Shared/Arm-Right-Over/Full/Resting-Down-0°',
    'Front',
    false,
    false,
    undefined,
    'Right'
  );
  assert.equal(rightResting.resolvedUpperPass, 'Behind');
  assert.equal(rightResting.resolvedForearmPass, 'Front');
});

test('Block 2 (#5): autoComputePivotsForView uses stable base layers only, ignores hair/hats, and falls back when Head-Base is absent', () => {
  const bundle = buildRig([
    { path: 'Frt/Head-Base', x: 400, y: 100, w: 200, h: 200 },
    { path: 'Frt/Front-Hair', x: 50, y: 0, w: 900, h: 600 },
    { path: 'Frt/Neck/Base/Color', x: 470, y: 290, w: 60, h: 80 },
    { path: 'Frt/Body/Torso/Base', x: 410, y: 360, w: 180, h: 240 },
    { path: 'Frt/Body/Legs-F', x: 420, y: 600, w: 160, h: 300 },
    // Offset profile view (aligned head differs from frontal by > 100px)
    { path: 'Prof/Head-Base', x: 600, y: 120, w: 180, h: 200 },
    { path: 'Prof/Neck/Base/Color', x: 660, y: 310, w: 50, h: 80 },
    { path: 'Prof/Body/Torso/Base', x: 610, y: 380, w: 140, h: 240 },
  ]);

  const frPivots = resolvePivotsForView(bundle.rigDefinition, 'fr');
  const profPivots = resolvePivotsForView(bundle.rigDefinition, 'profile');
  assert.deepEqual(frPivots.headPivot, { x: 500, y: 276 }); // 400+100, 100+176 (ignores Front-Hair)
  assert.deepEqual(frPivots.neckPivot, { x: 500, y: 358 }); // 470+30, 290+68
  assert.deepEqual(frPivots.bodySquashPivot, { x: 500, y: 900 }); // legs bottom

  assert.deepEqual(profPivots.headPivot, { x: 690, y: 296 }); // 600+90, 120+176
  assert.deepEqual(profPivots.neckPivot, { x: 685, y: 378 }); // 660+25, 310+68
  assert.deepEqual(profPivots.bodySquashPivot, { x: 680, y: 620 }); // torso bottom (no legs)

  // Missing view falls back cleanly to global pivots
  const missingQ3 = autoComputePivotsForView(bundle.nodes, 'q3', 'Aren', 1000, 1000, frPivots);
  assert.equal(missingQ3, null);
  const resolvedQ3 = resolvePivotsForView(bundle.rigDefinition, 'q3');
  assert.deepEqual(resolvedQ3.headPivot, bundle.rigDefinition.headPivot);

  // Misalignment warning emitted because Prof head center (690) diverges from Frt (500) by 190 > max(40, 50)
  const warn = (bundle.capabilities.importWarnings || []).find(
    (w) => w.code === 'view_pivot_misaligned'
  );
  assert.ok(warn);
  assert.equal(warn.view, 'profile');
});

test('Block 2 (#5): Aligned views emit no misalignment warning and Ref-Pivot-* overrides work on back views too', () => {
  assert.deepEqual(parseRefAnchorLayer('Back0/Ref-Pivot-Head'), {
    view: 'back0',
    target: 'pivotHead',
  });
  assert.deepEqual(parseRefAnchorLayer('View-Back-3Q/Ref-Torso-Pivot'), {
    view: 'back34',
    target: 'pivotBody',
  });
  assert.equal(parseRefAnchorLayer('Back0/Ref-Eye-Left'), null);

  const bundle = buildRig([
    { path: 'Frt/Head-Base', x: 400, y: 100, w: 200, h: 200 },
    { path: 'Aren/Head-Base', x: 405, y: 100, w: 200, h: 200 },
    { path: 'Back0/Head-Base', x: 402, y: 102, w: 200, h: 200 },
    { path: 'Back0/Ref-Pivot-Head', x: 480, y: 240, w: 20, h: 20 },
    { path: 'Back0/Ref-Pivot-Neck', x: 485, y: 310, w: 10, h: 10 },
    { path: 'Back0/Ref-Pivot-Body', x: 490, y: 800, w: 20, h: 40 },
  ]);

  const misaligned = (bundle.capabilities.importWarnings || []).filter(
    (w) => w.code === 'view_pivot_misaligned'
  );
  assert.equal(misaligned.length, 0);

  const back0Pivots = resolvePivotsForView(bundle.rigDefinition, 'back0');
  assert.deepEqual(back0Pivots.headPivot, { x: 490, y: 250 });
  assert.deepEqual(back0Pivots.neckPivot, { x: 490, y: 315 });
  assert.deepEqual(back0Pivots.bodySquashPivot, { x: 500, y: 820 });
});

test('Block 2 (#5): pivotsByView supplied on rigDef is preserved through buildRigBundleFromRaw', () => {
  const customViewPivots = {
    q3: {
      headPivot: { x: 512, y: 300 },
      neckPivot: { x: 510, y: 390 },
      bodySquashPivot: { x: 510, y: 920 },
    },
  };
  const bundle = buildRig(
    [{ path: 'Aren/Head-Base', x: 400, y: 100, w: 200, h: 200 }],
    {},
    [],
    { pivotsByView: customViewPivots }
  );

  assert.deepEqual(bundle.rigDefinition.pivotsByView?.q3, customViewPivots.q3);
  assert.deepEqual(resolvePivotsForView(bundle.rigDefinition, 'q3'), customViewPivots.q3);
});

test('Block 2 (#6): customSlot aligns to nearest comparable PSD rig neighbor in same scope, falls back on scope mismatch, and respects explicit zStackOrder', () => {
  const scarfSlot: CustomRigSlotDef = {
    id: 'custom_scarf',
    label: 'Bufanda',
    parentSlotId: 'torso',
    axisGroup: 'body',
    zPosition: 'frontMost', // fallback would put it above nose/hair
    views: 'all',
    defaultPivot9: 'top-center',
    sourcePaths: ['Frt/Scarf'],
  };

  // Same scope ('view:fr'): Scarf zIndex=12 sits strictly between Torso (z=10) and Neck (z=20)
  const sameScopeBundle = buildRig(
    [
      { path: 'Frt/Body/Torso/Base', zIndex: 10 },
      { path: 'Frt/Scarf', zIndex: 12 },
      { path: 'Frt/Neck/Base/Color', zIndex: 20 },
      { path: 'Frt/Head-Base', zIndex: 30 },
      { path: 'Frt/Front-Hair', zIndex: 40 },
    ],
    {},
    [scarfSlot]
  );

  const profile = createNeutralPoseProfile('b2_zstack');
  const frOrder = resolveGlobalZStackOrder(sameScopeBundle, profile, 'fr').map((e) => e.id);
  assert.ok(
    frOrder.indexOf('torso') < frOrder.indexOf('custom:custom_scarf'),
    'Scarf stays above torso'
  );
  assert.ok(
    frOrder.indexOf('custom:custom_scarf') < frOrder.indexOf('neck'),
    'Scarf stays behind neck based on PSD zIndex'
  );
  assert.ok(
    frOrder.indexOf('custom:custom_scarf') < frOrder.indexOf('headBase'),
    'Scarf is NOT pushed to frontMost when comparable PSD anchor exists'
  );

  // Different scope ('view:fr' scarf vs 'shared' / 'view:q3' anchors): falls back to zPosition ('frontMost')
  const mismatchedScopeBundle = buildRig(
    [
      { path: 'Aren/Body/Torso/Base', zIndex: 10 },
      { path: 'Aren/Head-Base', zIndex: 30 },
      { path: 'Frt/Scarf', zIndex: 12 },
    ],
    {},
    [scarfSlot]
  );
  const q3Order = resolveGlobalZStackOrder(mismatchedScopeBundle, profile, 'q3').map((e) => e.id);
  assert.ok(
    q3Order.indexOf('custom:custom_scarf') > q3Order.indexOf('headBase'),
    'Mismatched scope falls back to customSlot zPosition (frontMost)'
  );

  // Explicit user zStackOrder always wins over PSD zIndex
  const explicitOrder = frOrder.filter((id) => id !== 'custom:custom_scarf');
  explicitOrder.push('custom:custom_scarf');
  profile.zStackOrder = { fr: explicitOrder as Array<string> };
  const resolvedExplicit = resolveGlobalZStackOrder(sameScopeBundle, profile, 'fr').map((e) => e.id);
  assert.equal(resolvedExplicit[resolvedExplicit.length - 1], 'custom:custom_scarf');

  // Verify view typing sanity
  const views: CharacterView[] = ['fr', 'q3'];
  assert.equal(views.length, 2);
});
