import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPsdTreeFromRawLayers } from '../psdImporter';
import {
  applyAddRawImages,
  applyMergeExternalPsdLayers,
  applyMoveRawNode,
  applyRawPathDelete,
  applyRawPathDuplicate,
  applyRawPathRename,
  applyRawPathsDeleteBatch,
  applyReplaceRawLayerImage,
  computeTrimBoundsFromPixels,
  evaluateStrictOfficialPath,
} from '../psdStandardTools';
import { createEmptyPngRigBundle } from '../rigLoader';
import type { RigAssetBundle } from '../../types/rig';

function fakeImg(id: string): HTMLCanvasElement {
  return { id, width: 64, height: 64 } as unknown as HTMLCanvasElement;
}

function makeFixtureBundle(): RigAssetBundle {
  const empty = createEmptyPngRigBundle('Fixture');
  return {
    ...empty,
    rawLayers: {
      'Shared/Torso/Base': {
        path: 'Shared/Torso/Base',
        name: 'Base',
        x: 100,
        y: 200,
        w: 300,
        h: 400,
        zIndex: 1,
      },
      'Shared/Arm-Left-Over/Wave/Upper': {
        path: 'Shared/Arm-Left-Over/Wave/Upper',
        name: 'Upper',
        x: 10,
        y: 20,
        w: 80,
        h: 120,
        zIndex: 2,
      },
      'Shared/Arm-Left-Over/Wave/Forearm': {
        path: 'Shared/Arm-Left-Over/Wave/Forearm',
        name: 'Forearm',
        x: 30,
        y: 40,
        w: 90,
        h: 110,
        zIndex: 3,
      },
      'Unused/Sketch': {
        path: 'Unused/Sketch',
        name: 'Sketch',
        x: 0,
        y: 0,
        w: 50,
        h: 50,
        zIndex: 4,
      },
      'Unused/Temp': {
        path: 'Unused/Temp',
        name: 'Temp',
        x: 0,
        y: 0,
        w: 50,
        h: 50,
        zIndex: 5,
      },
    },
    rawImages: {
      'Shared/Torso/Base': fakeImg('torso'),
      'Shared/Arm-Left-Over/Wave/Upper': fakeImg('upper'),
      'Shared/Arm-Left-Over/Wave/Forearm': fakeImg('forearm'),
      'Unused/Sketch': fakeImg('sketch'),
      'Unused/Temp': fakeImg('temp'),
    },
    slotMap: {
      'Body/Torso/Base': 'Shared/Torso/Base',
    },
    rigDefinition: {
      ...empty.rigDefinition,
      customArmCombinations: [
        {
          id: 'combo-1',
          label: 'Wave Combo',
          side: 'Left',
          pass: 'Front',
          upperArmPath: 'Shared/Arm-Left-Over/Wave/Upper',
          forearmPath: 'Shared/Arm-Left-Over/Wave/Forearm',
        },
      ],
      viewOverrides: {
        q3: {
          'Body/Torso/Base': { sourceRawPath: 'Shared/Torso/Base' },
          'Frt/Head-Base': { hidden: true, sourceRawPath: 'Unused/Sketch' },
        },
      },
    },
  };
}

test('buildPsdTreeFromRawLayers renders user-created empty extraFolders cleanly', () => {
  const bundle = makeFixtureBundle();
  const tree = buildPsdTreeFromRawLayers(bundle.rawLayers, {}, [
    'Shared/Accessories/EmptyHat',
    '/View-Extra//Nested/',
  ]);

  const shared = tree.find((n) => n.path === 'Shared');
  assert.ok(shared?.type === 'folder');
  const accessories = shared.children?.find((n) => n.path === 'Shared/Accessories');
  assert.ok(accessories?.type === 'folder');
  const emptyHat = accessories.children?.find((n) => n.path === 'Shared/Accessories/EmptyHat');
  assert.ok(emptyHat?.type === 'folder');
  assert.deepEqual(emptyHat.children, []);

  const viewExtra = tree.find((n) => n.path === 'View-Extra');
  assert.ok(viewExtra?.type === 'folder');
  assert.equal(viewExtra.children?.[0]?.path, 'View-Extra/Nested');
});

test('applyRawPathRename remaps customArmCombinations and viewOverrides.sourceRawPath', () => {
  const bundle = makeFixtureBundle();
  const afterArmRename = applyRawPathRename(
    bundle,
    'Shared/Arm-Left-Over/Wave',
    'Shared/Arm-Left-Over/Salute',
    true
  );

  assert.equal(
    afterArmRename.rigDefinition.customArmCombinations?.[0].upperArmPath,
    'Shared/Arm-Left-Over/Salute/Upper'
  );
  assert.equal(
    afterArmRename.rigDefinition.customArmCombinations?.[0].forearmPath,
    'Shared/Arm-Left-Over/Salute/Forearm'
  );

  const afterTorsoRename = applyRawPathRename(
    afterArmRename,
    'Shared/Torso/Base',
    'Shared/Torso/CleanBase',
    false
  );
  assert.equal(
    afterTorsoRename.rigDefinition.viewOverrides?.q3?.['Body/Torso/Base']?.sourceRawPath,
    'Shared/Torso/CleanBase'
  );
  assert.equal(afterTorsoRename.slotMap['Body/Torso/Base'], 'Shared/Torso/CleanBase');
});

test('applyRawPathDelete removes single layer or folder and cleans all references', () => {
  const bundle = makeFixtureBundle();

  const afterSingle = applyRawPathDelete(bundle, 'Unused/Sketch', false);
  assert.equal(afterSingle.rawLayers['Unused/Sketch'], undefined);
  assert.equal(afterSingle.rawImages['Unused/Sketch'], undefined);
  // Preserves hidden flag when only sourceRawPath was deleted
  assert.deepEqual(afterSingle.rigDefinition.viewOverrides?.q3?.['Frt/Head-Base'], {
    hidden: true,
  });

  const afterFolder = applyRawPathDelete(afterSingle, 'Shared/Arm-Left-Over/Wave', true);
  assert.equal(afterFolder.rawLayers['Shared/Arm-Left-Over/Wave/Upper'], undefined);
  assert.equal(afterFolder.rawLayers['Shared/Arm-Left-Over/Wave/Forearm'], undefined);
  assert.equal(afterFolder.rigDefinition.customArmCombinations?.length, 0);
});

test('applyRawPathsDeleteBatch removes exact unused paths without touching used layers', () => {
  const bundle = makeFixtureBundle();
  const next = applyRawPathsDeleteBatch(bundle, ['Unused/Sketch', 'Unused/Temp']);
  assert.equal(next.rawLayers['Unused/Sketch'], undefined);
  assert.equal(next.rawLayers['Unused/Temp'], undefined);
  assert.ok(next.rawLayers['Shared/Torso/Base']);
  assert.equal(Object.keys(next.rawLayers).length, 3);
});

test('applyRawPathDuplicate duplicates layer and folder with non-colliding suffix', () => {
  const bundle = makeFixtureBundle();

  const dupLayer1 = applyRawPathDuplicate(bundle, 'Shared/Torso/Base', false);
  assert.equal(dupLayer1.newPath, 'Shared/Torso/Base-copia');
  assert.ok(dupLayer1.bundle.rawLayers['Shared/Torso/Base-copia']);
  assert.ok(dupLayer1.bundle.rawImages['Shared/Torso/Base-copia']);

  const dupLayer2 = applyRawPathDuplicate(dupLayer1.bundle, 'Shared/Torso/Base', false);
  assert.equal(dupLayer2.newPath, 'Shared/Torso/Base-copia-2');

  const dupFolder = applyRawPathDuplicate(bundle, 'Unused', true);
  assert.equal(dupFolder.newPath, 'Unused-copia');
  assert.ok(dupFolder.bundle.rawLayers['Unused-copia/Sketch']);
  assert.ok(dupFolder.bundle.rawLayers['Unused-copia/Temp']);
});

test('applyReplaceRawLayerImage respects adoptBounds true and false', () => {
  const bundle = makeFixtureBundle();
  const newCanvas = fakeImg('replaced');

  const kept = applyReplaceRawLayerImage(bundle, 'Shared/Torso/Base', {
    image: newCanvas,
    x: 999,
    y: 888,
    w: 320,
    h: 420,
    adoptBounds: false,
  });
  assert.equal(kept.rawLayers['Shared/Torso/Base'].x, 100);
  assert.equal(kept.rawLayers['Shared/Torso/Base'].y, 200);
  assert.equal(kept.rawLayers['Shared/Torso/Base'].w, 320);
  assert.equal(kept.rawLayers['Shared/Torso/Base'].h, 420);
  assert.equal(kept.rawImages['Shared/Torso/Base'], newCanvas);

  const adopted = applyReplaceRawLayerImage(bundle, 'Shared/Torso/Base', {
    image: newCanvas,
    x: 999,
    y: 888,
    w: 320,
    h: 420,
    adoptBounds: true,
  });
  assert.equal(adopted.rawLayers['Shared/Torso/Base'].x, 999);
  assert.equal(adopted.rawLayers['Shared/Torso/Base'].y, 888);
});

test('applyMergeExternalPsdLayers supports original path, targetFolder, and overwriteExisting', () => {
  const bundle = makeFixtureBundle();
  const source = {
    rawLayers: {
      'Ext/Props/Hat': { path: 'Ext/Props/Hat', name: 'Hat', x: 12, y: 34, w: 70, h: 40, zIndex: 1 },
      'Shared/Torso/Base': {
        path: 'Shared/Torso/Base',
        name: 'Base',
        x: 55,
        y: 66,
        w: 310,
        h: 410,
        zIndex: 2,
      },
    },
    rawImages: {
      'Ext/Props/Hat': fakeImg('hat'),
      'Shared/Torso/Base': fakeImg('new-torso'),
    },
  };

  // Original path, no overwrite -> non-colliding copy
  const noOverwrite = applyMergeExternalPsdLayers(bundle, source, ['Ext/Props/Hat', 'Shared/Torso/Base'], {
    overwriteExisting: false,
  });
  assert.ok(noOverwrite.bundle.rawLayers['Ext/Props/Hat']);
  assert.ok(noOverwrite.bundle.rawLayers['Shared/Torso/Base-2']);
  assert.equal(noOverwrite.bundle.rawLayers['Shared/Torso/Base'].x, 100);

  // Target folder + overwrite
  const intoFolder = applyMergeExternalPsdLayers(bundle, source, ['Ext/Props/Hat'], {
    targetFolder: 'Shared/Accessories',
    overwriteExisting: true,
  });
  assert.deepEqual(intoFolder.importedPaths, ['Shared/Accessories/Hat']);
  assert.ok(intoFolder.bundle.rawLayers['Shared/Accessories/Hat']);

  // Original path + overwrite preserves previous zIndex
  const prevZ = bundle.rawLayers['Shared/Torso/Base'].zIndex;
  const overwritten = applyMergeExternalPsdLayers(bundle, source, ['Shared/Torso/Base'], {
    overwriteExisting: true,
  });
  assert.equal(overwritten.bundle.rawLayers['Shared/Torso/Base'].x, 55);
  assert.equal(overwritten.bundle.rawLayers['Shared/Torso/Base'].zIndex, prevZ);

  // Multi-layer view folder preserves nested structure and avoids View-Side/View-Side double nesting
  const sideSource = {
    rawLayers: {
      'Lateral/Head-Base': { path: 'Lateral/Head-Base', name: 'Head-Base', x: 1, y: 2, w: 50, h: 50, zIndex: 1 },
      'Lateral/Neck/Color': { path: 'Lateral/Neck/Color', name: 'Color', x: 3, y: 4, w: 30, h: 30, zIndex: 2 },
    },
    rawImages: {
      'Lateral/Head-Base': fakeImg('side-head'),
      'Lateral/Neck/Color': fakeImg('side-neck'),
    },
  };
  const sideImport = applyMergeExternalPsdLayers(
    bundle,
    sideSource,
    ['Lateral/Head-Base', 'Lateral/Neck/Color'],
    { targetFolder: 'View-Side', overwriteExisting: true }
  );
  assert.deepEqual(sideImport.importedPaths, ['View-Side/Head-Base', 'View-Side/Neck/Color']);
  assert.ok(sideImport.bundle.rawLayers['View-Side/Head-Base']);
  assert.ok(sideImport.bundle.rawLayers['View-Side/Neck/Color']);

  const alreadyPrefixedSource = {
    rawLayers: {
      'View-Side/Head-Base': { path: 'View-Side/Head-Base', name: 'Head-Base', x: 5, y: 6, w: 50, h: 50, zIndex: 1 },
      'View-Side/Neck/Color': { path: 'View-Side/Neck/Color', name: 'Color', x: 7, y: 8, w: 30, h: 30, zIndex: 2 },
    },
    rawImages: {
      'View-Side/Head-Base': fakeImg('side-head-2'),
      'View-Side/Neck/Color': fakeImg('side-neck-2'),
    },
  };
  const noDoublePrefix = applyMergeExternalPsdLayers(
    bundle,
    alreadyPrefixedSource,
    ['View-Side/Head-Base', 'View-Side/Neck/Color'],
    { targetFolder: 'View-Side', overwriteExisting: true }
  );
  assert.deepEqual(noDoublePrefix.importedPaths, ['View-Side/Head-Base', 'View-Side/Neck/Color']);
  assert.equal(noDoublePrefix.bundle.rawLayers['View-Side/View-Side/Head-Base'], undefined);
});

test('applyAddRawImages adds files with stripped extensions and non-colliding names', () => {
  const bundle = makeFixtureBundle();
  const res = applyAddRawImages(bundle, [
    { folderPath: 'Shared/Torso', name: 'Base.png', image: fakeImg('b1'), w: 120, h: 120 },
    { folderPath: 'Shared/Torso', name: 'Base.webp', image: fakeImg('b2'), w: 140, h: 140 },
    { folderPath: '', name: 'Standalone.png', image: fakeImg('s1'), w: 60, h: 60 },
  ]);

  assert.deepEqual(res.addedPaths, ['Shared/Torso/Base-2', 'Shared/Torso/Base-3', 'Standalone']);
  assert.ok(res.bundle.rawLayers['Shared/Torso/Base-2']);
  assert.ok(res.bundle.rawLayers['Shared/Torso/Base-3']);
  assert.ok(res.bundle.rawLayers['Standalone']);
});

test('evaluateStrictOfficialPath handles official and legacy root folders without Shared/Shared bug', () => {
  assert.equal(evaluateStrictOfficialPath('Shared', true).ok, true);
  assert.equal(evaluateStrictOfficialPath('Shared', false).ok, true);
  assert.equal(evaluateStrictOfficialPath('View-Front', true).ok, true);
  assert.equal(evaluateStrictOfficialPath('View-3Q', true).ok, true);

  const legacyFolder = evaluateStrictOfficialPath('Head-Front', true);
  assert.equal(legacyFolder.ok, false);
  assert.equal(legacyFolder.suggestedPath, 'View-Front');

  const unknownRootFolder = evaluateStrictOfficialPath('Extras', true);
  assert.equal(unknownRootFolder.ok, false);
  assert.equal(unknownRootFolder.suggestedPath, undefined);
});

test('computeTrimBoundsFromPixels trims transparent margins accurately', () => {
  // 4x4 RGBA image with opaque pixels at (1,1), (2,1), (1,2)
  const data = new Uint8ClampedArray(4 * 4 * 4);
  const setAlpha = (x: number, y: number, a: number) => {
    data[(y * 4 + x) * 4 + 3] = a;
  };
  setAlpha(1, 1, 255);
  setAlpha(2, 1, 200);
  setAlpha(1, 2, 100);
  setAlpha(0, 0, 4); // below threshold 8

  const trimmed = computeTrimBoundsFromPixels(data, 4, 4, 8);
  assert.deepEqual(trimmed, { x: 1, y: 1, w: 2, h: 2, trimmed: true, isEmpty: false });

  const empty = computeTrimBoundsFromPixels(new Uint8ClampedArray(4 * 4 * 4), 4, 4, 8);
  assert.equal(empty.isEmpty, true);
  assert.equal(empty.trimmed, false);

  const full = new Uint8ClampedArray(2 * 2 * 4);
  for (let i = 3; i < full.length; i += 4) full[i] = 255;
  assert.deepEqual(computeTrimBoundsFromPixels(full, 2, 2, 8), {
    x: 0,
    y: 0,
    w: 2,
    h: 2,
    trimmed: false,
    isEmpty: false,
  });
});

test('applyMoveRawNode moves layers and folders safely and blocks cycles or collisions', () => {
  const bundle = makeFixtureBundle();

  // Move single layer into folder
  const movedLayer = applyMoveRawNode(bundle, 'Unused/Sketch', 'Shared/Torso', false);
  assert.equal(movedLayer.error, undefined);
  assert.equal(movedLayer.movedPath, 'Shared/Torso/Sketch');
  assert.ok(movedLayer.bundle.rawLayers['Shared/Torso/Sketch']);
  assert.equal(movedLayer.bundle.rawLayers['Unused/Sketch'], undefined);

  // Move layer to root
  const toRoot = applyMoveRawNode(movedLayer.bundle, 'Shared/Torso/Sketch', '', false);
  assert.equal(toRoot.movedPath, 'Sketch');
  assert.ok(toRoot.bundle.rawLayers['Sketch']);

  // Move folder into another folder and preserve customArmCombinations
  const movedFolder = applyMoveRawNode(
    bundle,
    'Shared/Arm-Left-Over/Wave',
    'Unused',
    true
  );
  assert.equal(movedFolder.error, undefined);
  assert.equal(movedFolder.movedPath, 'Unused/Wave');
  assert.equal(
    movedFolder.bundle.rigDefinition.customArmCombinations?.[0].upperArmPath,
    'Unused/Wave/Upper'
  );

  // Cycle prevention
  const cycle = applyMoveRawNode(bundle, 'Shared', 'Shared/Torso', true);
  assert.equal(cycle.movedPath, null);
  assert.ok(cycle.error);

  // Collision prevention
  const collision = applyMoveRawNode(
    bundle,
    'Shared/Arm-Left-Over/Wave/Upper',
    'Shared/Arm-Left-Over/Wave',
    false
  );
  assert.equal(collision.movedPath, null); // no-op same parent
});
