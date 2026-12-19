import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCinematicScenePlacement,
  getCameraViewsForBundle,
  scaleCameraShakeToView,
} from '../renderer';
import { autoComputePivotsFromNodes } from '../rigLoader';
import type { RigAssetBundle, RigLayerAsset } from '../../types/rig';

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

function makeFlexBundle(nodes: Record<string, RigLayerAsset>, width: number, height: number): RigAssetBundle {
  return {
    sourceName: 'test.psd',
    isPsd: true,
    canvasWidth: width,
    canvasHeight: height,
    centerOffsetX: 0,
    nodes,
    rawLayers: {},
    rawImages: {},
    slotMap: {},
    rigDefinition: {
      id: 'test_flex',
      name: 'Test Flex',
      isSystemDefault: false,
      rigMode: 'flexible_standard',
      viewAnchors: {
        centerOffsetX: 0,
        q3MouthOffsetX: 0,
        q3NearEyeOffsetX: 0,
        q3FarEarOffsetX: 0,
      },
      headPivot: { x: width / 2, y: height * 0.2 },
      neckPivot: { x: width / 2, y: height * 0.25 },
      bodySquashPivot: { x: width / 2, y: height * 0.95 },
      variantFolders: {},
      customSlots: [],
    },
    capabilities: {} as RigAssetBundle['capabilities'],
  };
}

test('getCameraViewsForBundle preserves full width on wide rigs without clipping', () => {
  const wideBundle = makeFlexBundle(
    {
      'Frt/Head-Base': makeNode('Frt/Head-Base', 900, 200, 200, 220),
      'Body/Torso/Base': makeNode('Body/Torso/Base', 800, 420, 400, 400),
      'Secondary/Cloak': makeNode('Secondary/Cloak', 100, 380, 1800, 500),
    },
    2000,
    1080
  );
  const views = getCameraViewsForBundle(wideBundle);
  assert.ok(views.full.x <= 100, 'full view must include left edge of wide cloak');
  assert.ok(views.full.x + views.full.w >= 1900, 'full view must include right edge of wide cloak');
});

test('getCameraViewsForBundle frames fullbody bust chest-up instead of cutting at knees', () => {
  const fullbody = makeFlexBundle(
    {
      'Frt/Head-Base': makeNode('Frt/Head-Base', 400, 100, 220, 260),
      'Body/Torso/Base': makeNode('Body/Torso/Base', 360, 360, 300, 560),
      'Body/Legs-F': makeNode('Body/Legs-F', 370, 920, 280, 1000),
    },
    1024,
    2048
  );
  const views = getCameraViewsForBundle(fullbody);
  const bodyH = 1920 - 100;
  assert.ok(
    views.bust.h < bodyH * 0.5,
    `fullbody bust height (${views.bust.h}) should frame chest-up (<50% of total height ${bodyH})`
  );
});

test('computeCinematicScenePlacement applies headroom bias on portrait 1080x1920 scenes regardless of rig scale', () => {
  const smallRigView = { x: 0, y: 0, w: 400, h: 400 };
  const hugeRigView = { x: 0, y: 0, w: 4000, h: 4000 };
  const pSmall = computeCinematicScenePlacement(1080, 1920, smallRigView, 'bust', 1);
  const pHuge = computeCinematicScenePlacement(1080, 1920, hugeRigView, 'bust', 1);

  assert.equal(pSmall.scale * smallRigView.w, pHuge.scale * hugeRigView.w);
  assert.equal(pSmall.offsetY, pHuge.offsetY);

  const fullPortrait = computeCinematicScenePlacement(1080, 1920, hugeRigView, 'full', 1);
  assert.ok(pHuge.offsetY < fullPortrait.offsetY, 'portrait bust should sit higher than full center for headroom/captions');
});

test('scaleCameraShakeToView scales shake proportionally to active shot size', () => {
  const small = makeFlexBundle(
    { 'Frt/Head-Base': makeNode('Frt/Head-Base', 100, 100, 200, 200) },
    400,
    400
  );
  const large = makeFlexBundle(
    { 'Frt/Head-Base': makeNode('Frt/Head-Base', 1000, 1000, 2000, 2000) },
    4000,
    4000
  );
  const sSmall = scaleCameraShakeToView(small, 'full', 10, 0);
  const sLarge = scaleCameraShakeToView(large, 'full', 10, 0);
  assert.ok(sLarge.x > sSmall.x * 5, 'larger rig must receive proportionally larger pixel shake');
});

test('autoComputePivotsFromNodes scales neck fallback proportionally to head size', () => {
  const smallPiv = autoComputePivotsFromNodes(
    { 'Frt/Head-Base': makeNode('Frt/Head-Base', 0, 0, 100, 100) },
    400,
    400
  );
  const largePiv = autoComputePivotsFromNodes(
    { 'Frt/Head-Base': makeNode('Frt/Head-Base', 0, 0, 1000, 1000) },
    4000,
    4000
  );
  assert.ok(largePiv.neckPivot.y - largePiv.headPivot.y > (smallPiv.neckPivot.y - smallPiv.headPivot.y) * 5);
});
