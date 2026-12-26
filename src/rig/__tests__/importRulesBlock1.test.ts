import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getAvailableAnglesFromCapabilities,
  getDefaultAngleFromCapabilities,
} from '../armResolver';
import {
  buildRigBundleFromRaw,
  createFlexibleRigDefinition,
  type RawLayerEntry,
} from '../rigLoader';
import type { CharacterView, VariantGroupAssignments, ViewSlotOverride } from '../../types/rig';

const fakeImage = {} as unknown as HTMLCanvasElement;

function buildRig(
  layers: Array<{ path: string; x?: number; y?: number; w?: number; h?: number }>,
  variantFolders: VariantGroupAssignments = {},
  options?: {
    viewVariantFolders?: Partial<Record<CharacterView, VariantGroupAssignments>>;
    viewOverrides?: Partial<Record<CharacterView, Record<string, ViewSlotOverride>>>;
    disableFrontalAutoMirror?: boolean;
  }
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
      zIndex: i + 1,
    };
    rawImages[l.path] = fakeImage;
    slotMap[l.path] = l.path;
  });

  const rigDef = createFlexibleRigDefinition('block1_test', 'Block 1 Test', variantFolders, [], {
    ...(options?.viewVariantFolders ? { viewVariantFolders: options.viewVariantFolders } : {}),
    ...(options?.viewOverrides ? { viewOverrides: options.viewOverrides } : {}),
    ...(options?.disableFrontalAutoMirror !== undefined
      ? { disableFrontalAutoMirror: options.disableFrontalAutoMirror }
      : {}),
  });

  return buildRigBundleFromRaw('block1_test.psd', true, 1000, 1000, rawLayers, rawImages, slotMap, rigDef);
}

test('Block 1 (#1): 3/4 far eye/brow never leaks Shared/Eye-Right and warns when falling back to Eye-Near', () => {
  const bundle = buildRig(
    [
      { path: 'Aren/Head-Base', x: 380, y: 120, w: 240, h: 200 },
      { path: 'Shared/Eye-Left/Open/Base', x: 520, y: 200, w: 40, h: 30 },
      { path: 'Shared/Eye-Right/Open/Base', x: 420, y: 200, w: 40, h: 30 },
      { path: 'Shared/Brow-Left/Neutral', x: 520, y: 175, w: 45, h: 12 },
      { path: 'Shared/Brow-Right/Neutral', x: 420, y: 175, w: 45, h: 12 },
    ],
    {
      eyesLeftFolder: 'Shared/Eye-Left',
      eyesRightFolder: 'Shared/Eye-Right',
      browsLeftFolder: 'Shared/Brow-Left',
      browsRightFolder: 'Shared/Brow-Right',
    }
  );

  assert.equal(bundle.nodes['Aren/Face/Eyes/Open/Right/Base']?.sourcePath, 'Shared/Eye-Left/Open/Base');
  assert.equal(bundle.nodes['Aren/Face/Eyebrows/Neutral/Right']?.sourcePath, 'Shared/Brow-Left/Neutral');

  const codes = (bundle.capabilities.importWarnings || []).map((w) => w.code);
  assert.ok(codes.includes('q3_missing_far_eye'));
  assert.ok(codes.includes('q3_missing_far_brow'));
});

test('Block 1 (#1): 3/4 uses own Eye-Far/Brow-Far without warnings when provided', () => {
  const bundle = buildRig(
    [
      { path: 'Aren/Head-Base', x: 380, y: 120, w: 240, h: 200 },
      { path: 'Shared/Eye-Left/Open/Base', x: 520, y: 200, w: 40, h: 30 },
      { path: 'View-3Q/Eye-Far/Open/Base', x: 430, y: 200, w: 30, h: 28 },
      { path: 'Shared/Brow-Left/Neutral', x: 520, y: 175, w: 45, h: 12 },
      { path: 'View-3Q/Brow-Far/Neutral', x: 430, y: 175, w: 32, h: 10 },
    ],
    {
      eyesLeftFolder: 'Shared/Eye-Left',
      browsLeftFolder: 'Shared/Brow-Left',
    },
    {
      viewVariantFolders: {
        q3: {
          eyesRightFolder: 'View-3Q/Eye-Far',
          browsRightFolder: 'View-3Q/Brow-Far',
        },
      },
    }
  );

  assert.equal(bundle.nodes['Aren/Face/Eyes/Open/Right/Base']?.sourcePath, 'View-3Q/Eye-Far/Open/Base');
  assert.equal(bundle.nodes['Aren/Face/Eyebrows/Neutral/Right']?.sourcePath, 'View-3Q/Brow-Far/Neutral');
  const codes = (bundle.capabilities.importWarnings || []).map((w) => w.code);
  assert.equal(codes.includes('q3_missing_far_eye'), false);
  assert.equal(codes.includes('q3_missing_far_brow'), false);
});

test('Block 1 (#2): disableFrontalAutoMirror skips all Frontal mirroring and is preserved on rigDefinition', () => {
  const bundle = buildRig(
    [
      { path: 'Frt/Head-Base', x: 380, y: 120, w: 240, h: 200 },
      { path: 'Frt/Body/Torso/Base', x: 350, y: 340, w: 300, h: 320 },
      { path: 'Frt/Left-Ear', x: 610, y: 190, w: 30, h: 55 },
      { path: 'Shared/Eye-Left/Open/Base', x: 530, y: 200, w: 40, h: 30 },
      { path: 'Shared/Brow-Left/Neutral', x: 525, y: 175, w: 50, h: 12 },
      { path: 'Shared/Arm-Left-Over/Full/Resting-Down-0°', x: 630, y: 350, w: 60, h: 210 },
      { path: 'Shared/Arm-Left-Over/Hands/Open', x: 645, y: 530, w: 40, h: 45 },
    ],
    {
      eyesLeftFolder: 'Shared/Eye-Left',
      browsLeftFolder: 'Shared/Brow-Left',
      armsLeftFrontFolder: 'Shared/Arm-Left-Over',
      handsLeftFolder: 'Shared/Arm-Left-Over/Hands',
    },
    { disableFrontalAutoMirror: true }
  );

  assert.equal(bundle.rigDefinition.disableFrontalAutoMirror, true);
  assert.equal(bundle.nodes['Frt/Right-Ear'], undefined);
  assert.equal(bundle.nodes['Frt/Face/Eyes/Open/Right/Base'], undefined);
  assert.equal(bundle.nodes['Frt/Face/Eyebrows/Neutral/Right'], undefined);
  assert.equal(bundle.nodes['Frt/Body/Right-Arm-Front/Full/Resting-Down-0°'], undefined);
  assert.equal(bundle.nodes['Frt/Body/Right-Hand/Open'], undefined);
});

test('Block 1 (#2): unified Frontal override guards block hidden/replaced slots and ignore empty overrides', () => {
  const bundle = buildRig(
    [
      { path: 'Frt/Head-Base', x: 380, y: 120, w: 240, h: 200 },
      { path: 'Frt/Body/Torso/Base', x: 350, y: 340, w: 300, h: 320 },
      { path: 'Shared/Eye-Left/Open/Base', x: 530, y: 200, w: 40, h: 30 },
      { path: 'Shared/Brow-Left/Neutral', x: 525, y: 175, w: 50, h: 12 },
      { path: 'Frt/Left-Ear', x: 610, y: 190, w: 30, h: 55 },
      { path: 'Custom/Patch', x: 420, y: 200, w: 40, h: 30 },
    ],
    {
      eyesLeftFolder: 'Shared/Eye-Left',
      browsLeftFolder: 'Shared/Brow-Left',
    },
    {
      viewOverrides: {
        fr: {
          // Hidden blocks brow mirroring (previously had no frOv check)
          'Frt/Right-Brow': { hidden: true },
          // Empty metadata override must NOT block eye mirroring
          'Frt/Right-Eye': {},
          // Explicit sourceRawPath blocks ear mirroring
          'Frt/Right-Ear': { sourceRawPath: 'Custom/Patch' },
        },
      },
    }
  );

  assert.equal(bundle.nodes['Frt/Face/Eyebrows/Neutral/Right'], undefined);
  assert.ok(bundle.nodes['Frt/Face/Eyes/Open/Right/Base']);
  assert.equal(bundle.nodes['Frt/Right-Ear']?.sourcePath, 'Custom/Patch');
});

test('Block 1 (#3): Profile inherits Shared/ mouth, eye, and brow with warnings when no profile folders exist', () => {
  const bundle = buildRig(
    [
      { path: 'Prof/Head-Base', x: 380, y: 120, w: 240, h: 200 },
      { path: 'Shared/Mouth/Resting/Neutral', x: 470, y: 260, w: 50, h: 20 },
      { path: 'Shared/Eye-Left/Open/Base', x: 530, y: 200, w: 40, h: 30 },
      { path: 'Shared/Brow-Left/Neutral', x: 525, y: 175, w: 50, h: 12 },
    ],
    {
      mouthFolder: 'Shared/Mouth',
      eyesLeftFolder: 'Shared/Eye-Left',
      browsLeftFolder: 'Shared/Brow-Left',
    }
  );

  assert.equal(bundle.nodes['Prof/Face/Resting-Mouth/Neutral']?.sourcePath, 'Shared/Mouth/Resting/Neutral');
  assert.equal(bundle.nodes['Prof/Face/Eyes/Open/Left/Base']?.sourcePath, 'Shared/Eye-Left/Open/Base');
  assert.equal(bundle.nodes['Prof/Face/Eyebrows/Neutral/Left']?.sourcePath, 'Shared/Brow-Left/Neutral');

  const codes = (bundle.capabilities.importWarnings || []).map((w) => w.code);
  assert.ok(codes.includes('profile_inherited_shared_mouth'));
  assert.ok(codes.includes('profile_inherited_shared_eye'));
  assert.ok(codes.includes('profile_inherited_shared_brow'));
});

test('Block 1 (#3): Frontal-only character does NOT populate Prof/Face or emit profile/q3 warnings', () => {
  const bundle = buildRig(
    [
      { path: 'Frt/Head-Base', x: 380, y: 120, w: 240, h: 200 },
      { path: 'Shared/Mouth/Resting/Neutral', x: 470, y: 260, w: 50, h: 20 },
      { path: 'Shared/Eye-Left/Open/Base', x: 530, y: 200, w: 40, h: 30 },
      { path: 'Shared/Brow-Left/Neutral', x: 525, y: 175, w: 50, h: 12 },
    ],
    {
      mouthFolder: 'Shared/Mouth',
      eyesLeftFolder: 'Shared/Eye-Left',
      browsLeftFolder: 'Shared/Brow-Left',
    }
  );

  assert.equal(bundle.nodes['Prof/Face/Resting-Mouth/Neutral'], undefined);
  assert.equal(bundle.nodes['Prof/Face/Eyes/Open/Left/Base'], undefined);
  assert.equal(bundle.capabilities.importWarnings, undefined);
});

test('Block 1 (#4): default initial view picks the most complete detected view with q3 -> fr -> profile -> back34 -> back0 tiebreaker', () => {
  // Frontal has hair, ears, neck, nose, torso; 3/4 only has Head-Base
  const frontMoreComplete = buildRig(
    [
      { path: 'Aren/Head-Base' },
      { path: 'Frt/Head-Base' },
      { path: 'Frt/Front-Hair' },
      { path: 'Frt/Back-Hair' },
      { path: 'Frt/Left-Ear' },
      { path: 'Frt/Face/Nose' },
      { path: 'Frt/Neck/Base/Color' },
    ],
    {}
  );
  assert.equal(getDefaultAngleFromCapabilities(frontMoreComplete.capabilities), 'fr');
  assert.ok(
    (frontMoreComplete.capabilities.viewCompleteness?.fr ?? 0) >
      (frontMoreComplete.capabilities.viewCompleteness?.q3 ?? 0)
  );
  // getAvailableAnglesFromCapabilities keeps stable canonical priority order
  assert.deepEqual(getAvailableAnglesFromCapabilities(frontMoreComplete.capabilities), ['q3', 'fr']);

  // Tie between q3 and fr -> q3 wins tiebreaker
  const tied = buildRig(
    [
      { path: 'Aren/Head-Base' },
      { path: 'Frt/Head-Base' },
    ],
    {}
  );
  assert.equal(tied.capabilities.viewCompleteness?.q3, tied.capabilities.viewCompleteness?.fr);
  assert.equal(getDefaultAngleFromCapabilities(tied.capabilities), 'q3');

  // Back-only rig: back0 more complete than back34 -> back0 wins
  const backOnly = buildRig(
    [
      { path: 'Back34/Head-Base' },
      { path: 'Back0/Head-Base' },
      { path: 'Back0/Back-Hair' },
    ],
    {}
  );
  assert.equal(getDefaultAngleFromCapabilities(backOnly.capabilities), 'back0');
});
