import assert from 'node:assert/strict';
import test from 'node:test';
import {
  autoDetectVariantFoldersByView,
  computeCharacterCenterAxisX,
  inferSideFromAxisX,
} from '../nomenclature';
import { autoMatchPsdLayers, type PsdLayerSummary } from '../psdImporter';
import {
  buildDefaultBodyPoses,
  filterArmPosesForView,
  resolveArmPoseForIntent,
  resolveArmPoseForView,
  resolveArmPoseId,
  resolveSplitArmPoseId,
} from '../armResolver';
import {
  buildRigBundleFromRaw,
  createFlexibleRigDefinition,
  type RawLayerEntry,
} from '../rigLoader';

const fakeImage = {} as unknown as HTMLCanvasElement;

function makeLayer(path: string, x: number, y: number, w: number, h: number, zIndex: number): PsdLayerSummary {
  const parts = path.split('/');
  return {
    path,
    name: parts[parts.length - 1],
    x,
    y,
    w,
    h,
    zIndex,
  };
}

function buildMiniFlexibleRig(
  layers: Array<{ path: string; x: number; y: number; w: number; h: number }>,
  variantFolders: Record<string, string | undefined>,
  options?: {
    canvasW?: number;
    canvasH?: number;
    viewVariantFolders?: Record<string, Record<string, string | undefined>>;
    viewOverrides?: Record<string, Record<string, { hidden?: boolean }>>;
  }
) {
  const cw = options?.canvasW ?? 1000;
  const ch = options?.canvasH ?? 1000;
  const rawLayers: Record<string, RawLayerEntry> = {};
  const rawImages: Record<string, HTMLCanvasElement> = {};
  const slotMap: Record<string, string> = {};

  layers.forEach((l, i) => {
    rawLayers[l.path] = {
      path: l.path,
      name: l.path.split('/').pop() || l.path,
      x: l.x,
      y: l.y,
      w: l.w,
      h: l.h,
      zIndex: i + 1,
    };
    rawImages[l.path] = fakeImage;
    slotMap[l.path] = l.path;
  });

  const rigDef = createFlexibleRigDefinition('sym_test', 'Sym Test', variantFolders, [], {
    ...(options?.viewVariantFolders ? { viewVariantFolders: options.viewVariantFolders } : {}),
    ...(options?.viewOverrides ? { viewOverrides: options.viewOverrides } : {}),
  });

  return buildRigBundleFromRaw('sym_test.psd', true, cw, ch, rawLayers, rawImages, slotMap, rigDef);
}

test('Frontal bidirectional mirroring Left → Right mirrors eyes, brows, ears, arms (Over/Under), and hands independently', () => {
  const bundle = buildMiniFlexibleRig(
    [
      // Head centered at x=500 (380..620)
      { path: 'Frt/Head-Base', x: 380, y: 120, w: 240, h: 200 },
      // Torso centered at x=500 (350..650)
      { path: 'Frt/Body/Torso/Base', x: 350, y: 340, w: 300, h: 320 },
      // Left ear (viewer's right, x=610..640)
      { path: 'Frt/Left-Ear', x: 610, y: 190, w: 30, h: 55 },
      // Left eye & brow (viewer's right)
      { path: 'Shared/Eye-Left/Open/Base', x: 530, y: 200, w: 40, h: 30 },
      { path: 'Shared/Brow-Left/Neutral', x: 525, y: 175, w: 50, h: 12 },
      // Left arm Over & Under + hand (viewer's right)
      { path: 'Shared/Arm-Left-Over/Full/Resting-Down-0°', x: 630, y: 350, w: 60, h: 210 },
      { path: 'Shared/Arm-Left-Under/Full/45°', x: 640, y: 360, w: 70, h: 180 },
      { path: 'Shared/Arm-Left-Over/Hands/Open', x: 645, y: 530, w: 40, h: 45 },
      // Include a 3/4 head so we verify mirrored Frontal arms do NOT leak into 3/4
      { path: 'Aren/Head-Base', x: 390, y: 120, w: 230, h: 200 },
    ],
    {
      eyesLeftFolder: 'Shared/Eye-Left',
      browsLeftFolder: 'Shared/Brow-Left',
      armsLeftFrontFolder: 'Shared/Arm-Left-Over',
      armsLeftBehindFolder: 'Shared/Arm-Left-Under',
      handsLeftFolder: 'Shared/Arm-Left-Over/Hands',
    }
  );

  // Ear mirrored Left → Right across x=500: 2*500 - (610+30) = 360
  assert.ok(bundle.nodes['Frt/Right-Ear']);
  assert.equal(bundle.nodes['Frt/Right-Ear'].x, 360);
  assert.equal(bundle.nodes['Frt/Right-Ear'].provenance, 'mirrored');
  assert.equal(bundle.nodes['Frt/Right-Ear'].isMirroredX, true);
  assert.notEqual(bundle.nodes['Frt/Right-Ear'], bundle.nodes['Frt/Left-Ear']);

  // Eye & Brow mirrored Left → Right in Frontal
  assert.ok(bundle.nodes['Frt/Face/Eyes/Open/Right/Base']);
  assert.equal(bundle.nodes['Frt/Face/Eyes/Open/Right/Base'].x, 2 * 500 - (530 + 40));
  assert.equal(bundle.nodes['Frt/Face/Eyes/Open/Right/Base'].provenance, 'mirrored');
  assert.ok(bundle.nodes['Frt/Face/Eyebrows/Neutral/Right']);
  assert.equal(bundle.nodes['Frt/Face/Eyebrows/Neutral/Right'].x, 2 * 500 - (525 + 50));

  // Arms & Hands mirrored ONLY into Frt/Body/ (never into shared Body/!)
  assert.ok(bundle.nodes['Frt/Body/Right-Arm-Front/Full/Resting-Down-0°']);
  assert.equal(bundle.nodes['Frt/Body/Right-Arm-Front/Full/Resting-Down-0°'].x, 2 * 500 - (630 + 60));
  assert.equal(bundle.nodes['Frt/Body/Right-Arm-Front/Full/Resting-Down-0°'].provenance, 'mirrored');
  assert.equal(bundle.nodes['Body/Right-Arm-Front/Full/Resting-Down-0°'], undefined);

  assert.ok(bundle.nodes['Frt/Body/Right-Arm-Behind/Full/45°']);
  assert.equal(bundle.nodes['Frt/Body/Right-Arm-Behind/Full/45°'].x, 2 * 500 - (640 + 70));
  assert.equal(bundle.nodes['Body/Right-Arm-Behind/Full/45°'], undefined);

  assert.ok(bundle.nodes['Frt/Body/Right-Hand/Open']);
  assert.equal(bundle.nodes['Frt/Body/Right-Hand/Open'].x, 2 * 500 - (645 + 40));
  assert.equal(bundle.nodes['Body/Right-Hand/Open'], undefined);

  // Mirrored Right arm poses are strictly scoped to Frontal ('fr') in capabilities
  const mirroredRightPose = bundle.capabilities.armPosesRight.find((p) => p.pass === 'Front');
  assert.ok(mirroredRightPose);
  assert.deepEqual(mirroredRightPose.availableViews, ['fr']);

  // Original shared Left arm pose remains available everywhere (undefined availableViews)
  const sharedLeftPose = bundle.capabilities.armPosesLeft.find((p) => p.pass === 'Front');
  assert.ok(sharedLeftPose);
  assert.equal(sharedLeftPose.availableViews, undefined);
});

test('Frontal bidirectional mirroring Right → Left works symmetrically and respects hidden overrides', () => {
  const bundle = buildMiniFlexibleRig(
    [
      { path: 'Frt/Head-Base', x: 380, y: 120, w: 240, h: 200 },
      { path: 'Frt/Body/Torso/Base', x: 350, y: 340, w: 300, h: 320 },
      // Only Right side drawn (viewer's left, x < 500)
      { path: 'Frt/Right-Ear', x: 360, y: 190, w: 30, h: 55 },
      { path: 'Shared/Eye-Right/Open/Base', x: 430, y: 200, w: 40, h: 30 },
      { path: 'Shared/Brow-Right/Neutral', x: 425, y: 175, w: 50, h: 12 },
      { path: 'Shared/Arm-Right-Over/Full/Resting-Down-0°', x: 310, y: 350, w: 60, h: 210 },
      { path: 'Shared/Arm-Right-Over/Hands/Fist', x: 315, y: 530, w: 40, h: 45 },
    ],
    {
      eyesRightFolder: 'Shared/Eye-Right',
      browsRightFolder: 'Shared/Brow-Right',
      armsRightFrontFolder: 'Shared/Arm-Right-Over',
      handsRightFolder: 'Shared/Arm-Right-Over/Hands',
    },
    {
      viewOverrides: {
        fr: {
          'Frt/Left-Ear': { hidden: true },
        },
      },
    }
  );

  // Hidden override blocks Left-Ear mirroring
  assert.equal(bundle.nodes['Frt/Left-Ear'], undefined);

  // Eye, Brow, Arm, and Hand mirror Right → Left across x=500
  assert.ok(bundle.nodes['Frt/Face/Eyes/Open/Left/Base']);
  assert.equal(bundle.nodes['Frt/Face/Eyes/Open/Left/Base'].x, 2 * 500 - (430 + 40));
  assert.equal(bundle.nodes['Frt/Face/Eyes/Open/Left/Base'].provenance, 'mirrored');

  assert.ok(bundle.nodes['Frt/Face/Eyebrows/Neutral/Left']);
  assert.equal(bundle.nodes['Frt/Face/Eyebrows/Neutral/Left'].x, 2 * 500 - (425 + 50));

  assert.ok(bundle.nodes['Frt/Body/Left-Arm-Front/Full/Resting-Down-0°']);
  assert.equal(bundle.nodes['Frt/Body/Left-Arm-Front/Full/Resting-Down-0°'].x, 2 * 500 - (310 + 60));
  assert.equal(bundle.nodes['Body/Left-Arm-Front/Full/Resting-Down-0°'], undefined);

  assert.ok(bundle.nodes['Frt/Body/Left-Hand/Fist']);
  assert.equal(bundle.nodes['Frt/Body/Left-Hand/Fist'].x, 2 * 500 - (315 + 40));
});

test('Side-less nomenclature fallback infers character side from horizontal axis in Frontal/Shared and skips 3/4', () => {
  const rawLayers: Record<string, PsdLayerSummary> = {
    'View-Front/Head-Base': makeLayer('View-Front/Head-Base', 380, 120, 240, 200, 1),
    // Side-less Ear drawn on viewer's LEFT (x=360..390, cx=375 < 500) → character's RIGHT
    'View-Front/Ear': makeLayer('View-Front/Ear', 360, 190, 30, 55, 2),
    // Side-less Eye drawn on viewer's RIGHT (cx=550 > 500) → character's LEFT
    'Shared/Eye/Open/Base': makeLayer('Shared/Eye/Open/Base', 530, 200, 40, 30, 3),
    // Side-less Brow drawn on viewer's LEFT (cx=450 < 500) → character's RIGHT
    'Shared/Brow/Neutral': makeLayer('Shared/Brow/Neutral', 425, 175, 50, 12, 4),
    // Side-less Arm-Over drawn on viewer's LEFT (cx=340 < 500) → character's RIGHT
    'Shared/Arm-Over/Full/Resting-Down-0°': makeLayer('Shared/Arm-Over/Full/Resting-Down-0°', 310, 350, 60, 210, 5),
    // Side-less 3/4 eye MUST NOT be auto-inferred as a mirrored pair
    'View-3Q/Head-Base': makeLayer('View-3Q/Head-Base', 390, 120, 230, 200, 6),
    'View-3Q/Eye/Open/Base': makeLayer('View-3Q/Eye/Open/Base', 430, 200, 40, 30, 7),
    // Legs stay a single piece
    'View-Front/Legs-Front': makeLayer('View-Front/Legs-Front', 410, 650, 180, 300, 8),
  };

  const axisX = computeCharacterCenterAxisX(rawLayers, 1000);
  assert.equal(axisX, 500);
  assert.equal(inferSideFromAxisX({ x: 360, w: 30 }, axisX), 'right');
  assert.equal(inferSideFromAxisX({ x: 530, w: 40 }, axisX), 'left');
  assert.equal(inferSideFromAxisX({ x: 485, w: 30 }, axisX), null);

  const detected = autoDetectVariantFoldersByView(rawLayers, { rawLayers, canvasWidth: 1000 });
  assert.equal(detected.shared.eyesLeftFolder, 'Shared/Eye');
  assert.equal(detected.shared.eyesRightFolder, undefined);
  assert.equal(detected.shared.browsRightFolder, 'Shared/Brow');
  assert.equal(detected.shared.browsLeftFolder, undefined);
  assert.equal(detected.shared.armsRightFrontFolder, 'Shared/Arm-Over');
  assert.equal(detected.shared.armsLeftFrontFolder, undefined);
  assert.ok(detected.inferredSideNotes.length >= 3);
  // 3/4 scope must NOT run side-less fallback
  assert.equal(detected.byView.q3?.eyesLeftFolder, undefined);
  assert.equal(detected.byView.q3?.eyesRightFolder, undefined);

  // autoMatchPsdLayers assigns side-less Frontal Ear strictly to Right-Ear (NOT both sides)
  const matched = autoMatchPsdLayers(rawLayers, null, true, 1000);
  assert.equal(matched.slotMap['Frt/Right-Ear'], 'View-Front/Ear');
  assert.equal(matched.slotMap['Frt/Left-Ear'], undefined);

  // Legs remain single-piece canonical slot
  assert.equal(matched.slotMap['Frt/Body/Legs-F'], 'View-Front/Legs-Front');
  assert.equal(matched.slotMap['Frt/Body/Legs-Left'], undefined);
  assert.equal(matched.slotMap['Frt/Body/Legs-Right'], undefined);
});

test('Explicit Left/Right folders always take precedence over side-less fallback', () => {
  const rawLayers: Record<string, PsdLayerSummary> = {
    'View-Front/Head-Base': makeLayer('View-Front/Head-Base', 380, 120, 240, 200, 1),
    'Shared/Eye-Left/Open/Base': makeLayer('Shared/Eye-Left/Open/Base', 530, 200, 40, 30, 2),
    'Shared/Eye/Open/Base': makeLayer('Shared/Eye/Open/Base', 430, 200, 40, 30, 3),
  };
  const detected = autoDetectVariantFoldersByView(rawLayers, { rawLayers, canvasWidth: 1000 });
  assert.equal(detected.shared.eyesLeftFolder, 'Shared/Eye-Left');
  assert.equal(detected.shared.eyesRightFolder, undefined);
});

test('Side-less Arm-Under and Arm-Over couple to one side and 3/4 far side mirrors ONLY Arm-Under behind torso', () => {
  const rawLayers: Record<string, PsdLayerSummary> = {
    'View-Front/Head-Base': makeLayer('View-Front/Head-Base', 380, 120, 240, 200, 1),
    'View-3Q/Head-Base': makeLayer('View-3Q/Head-Base', 380, 120, 240, 200, 2),
    'View-3Q/Body/Torso/Base': makeLayer('View-3Q/Body/Torso/Base', 400, 320, 200, 260, 3),
    // Slightly offset on opposite sides of x=500 — MUST STILL couple to the SAME side!
    'Shared/Arm-Under/Full/Resting-Down-0°': makeLayer('Shared/Arm-Under/Full/Resting-Down-0°', 560, 340, 60, 210, 4),
    'Shared/Arm-Over/Full/Resting-Down-0°': makeLayer('Shared/Arm-Over/Full/Resting-Down-0°', 410, 340, 60, 210, 5),
    'Shared/Arm-Over/Full/On-Waist-75°': makeLayer('Shared/Arm-Over/Full/On-Waist-75°', 570, 340, 60, 210, 6),
    'Shared/Arm-Over/Hands/Fist': makeLayer('Shared/Arm-Over/Hands/Fist', 575, 510, 36, 40, 7),
  };

  const detected = autoDetectVariantFoldersByView(rawLayers, { rawLayers, canvasWidth: 1000 });
  // Combined bounds favor Left (character's left = viewer's right)
  assert.equal(detected.shared.armsLeftBehindFolder, 'Shared/Arm-Under');
  assert.equal(detected.shared.armsLeftFrontFolder, 'Shared/Arm-Over');
  assert.equal(detected.shared.armsRightBehindFolder, undefined);
  assert.equal(detected.shared.armsRightFrontFolder, undefined);
  assert.equal(detected.shared.handsLeftFolder, 'Shared/Arm-Over/Hands');
  assert.ok(detected.inferredSideNotes.some((n) => n.includes('mismo brazo')));

  const bundle = buildMiniFlexibleRig(
    [
      { path: 'Frt/Head-Base', x: 380, y: 120, w: 240, h: 200 },
      { path: 'Aren/Head-Base', x: 380, y: 120, w: 240, h: 200 },
      { path: 'Aren/Body/Torso/Base', x: 400, y: 320, w: 200, h: 260 },
      { path: 'Shared/Arm-Under/Full/Resting-Down-0°', x: 560, y: 340, w: 60, h: 210 },
      { path: 'Shared/Arm-Over/Full/Resting-Down-0°', x: 410, y: 340, w: 60, h: 210 },
      { path: 'Shared/Arm-Over/Full/On-Waist-75°', x: 570, y: 340, w: 60, h: 210 },
      { path: 'Shared/Arm-Over/Hands/Fist', x: 575, y: 510, w: 36, h: 40 },
    ],
    detected.shared as Record<string, string | undefined>
  );

  // In 3/4 (Aren/), Right is the FAR side -> ONLY Arm-Under poses mirror into Right-Arm-Behind
  assert.ok(bundle.nodes['Aren/Body/Right-Arm-Behind/Full/Resting-Down-0°']);
  assert.equal(bundle.nodes['Aren/Body/Right-Arm-Behind/Full/Resting-Down-0°'].provenance, 'mirrored');
  assert.equal(bundle.nodes['Aren/Body/Right-Arm-Behind/Full/Resting-Down-0°'].x, 2 * 500 - (560 + 60));
  // Front-only Arm-Over pose On-Waist-75° MUST NEVER be inherited onto q3 far
  assert.equal(bundle.nodes['Aren/Body/Right-Arm-Behind/Full/On-Waist-75°'], undefined);
  assert.equal(bundle.nodes['Aren/Body/Right-Arm-Front/Full/On-Waist-75°'], undefined);
  assert.equal(bundle.nodes['Aren/Body/Right-Arm-Front/Full/Resting-Down-0°'], undefined);
  // Hand mirrored as well
  assert.ok(bundle.nodes['Aren/Body/Right-Hand/Fist']);
  // Never leaks into shared Body/
  assert.equal(bundle.nodes['Body/Right-Arm-Behind/Full/Resting-Down-0°'], undefined);
  assert.equal(bundle.nodes['Body/Right-Arm-Front/Full/On-Waist-75°'], undefined);
  // Capabilities expose both Right and Left arms; q3 Right strictly has Behind poses and no On-Waist-75°
  assert.ok(bundle.capabilities.armPosesLeft.length > 0);
  const q3RightPoses = filterArmPosesForView(bundle.capabilities, 'Right', 'q3');
  assert.ok(q3RightPoses.length > 0);
  assert.ok(q3RightPoses.every((p) => p.pass === 'Behind'));
  assert.ok(q3RightPoses.every((p) => !p.label.includes('On-Waist-75°') && !p.id.includes('On-Waist-75°')));

  // When only Front/Over poses exist on Right, NO resolver helper may return an Over pose for q3 Right
  const frontOnlyCaps = {
    ...bundle.capabilities,
    armPosesRight: bundle.capabilities.armPosesRight.filter((p) => p.pass === 'Front'),
  };
  assert.ok(frontOnlyCaps.armPosesRight.length > 0);
  const frontPoseId = frontOnlyCaps.armPosesRight[0].id;
  assert.deepEqual(filterArmPosesForView(frontOnlyCaps, 'Right', 'q3'), []);
  assert.equal(resolveArmPoseId(frontOnlyCaps, 'Right', frontPoseId, 'q3'), '');
  assert.equal(resolveArmPoseId(frontOnlyCaps, 'Right', undefined, 'q3'), '');
  assert.equal(resolveArmPoseForIntent(frontOnlyCaps, 'Right', 'waist', undefined, 'q3'), '');
  assert.equal(resolveArmPoseForView(frontOnlyCaps, 'Right', frontPoseId, 'q3'), '');
  assert.equal(resolveSplitArmPoseId(frontOnlyCaps, 'Right', frontPoseId, 'Behind', 'q3'), null);
  const builtPoses = buildDefaultBodyPoses(frontOnlyCaps);
  for (const bp of builtPoses) {
    assert.notEqual(bp.byView?.q3?.armR, frontPoseId);
  }
});
