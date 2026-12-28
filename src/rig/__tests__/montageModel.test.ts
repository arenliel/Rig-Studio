import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCompactInheritanceMatrix,
  buildUnifiedViewSections,
  classifyRawNodeSemantics,
  detectCslChannelsInFolder,
  detectDepthPairInFolder,
  findFolderAssignableBaseSlot,
} from '../montageModel';
import { collectAssignedRawPaths } from '../psdImporter';
import { evaluateStrictOfficialPath } from '../psdStandardTools';
import { buildRigBundleFromRaw, createFlexibleRigDefinition, getCanonicalSlots } from '../rigLoader';
import type { RawLayerMeta } from '../nomenclature';

const fakeImage = { width: 100, height: 100, naturalWidth: 100, naturalHeight: 100 } as HTMLImageElement;

function makeLayer(path: string, zIndex: number): RawLayerMeta {
  const parts = path.split('/');
  return { path, name: parts[parts.length - 1] || path, x: 50, y: 50, w: 64, h: 64, zIndex };
}

function buildTestBundle() {
  const rawPaths = [
    'View-Front/Head-Base/Color',
    'View-Front/Head-Base/Shadow',
    'View-Front/Head-Base/Line',
    'View-3Q/Head-Base/Color',
    'View-3Q/Head-Base/Shadow',
    'View-3Q/Head-Base/Line',
    'Shared/Torso/Color',
    'Shared/Torso/Shadow',
    'Shared/Torso/Line',
    'Shared/Neck/Base/Color',
    'Shared/Neck/Base/Shadow',
    'Shared/Neck/Base/Line',
    'Shared/Neck/Shirt/Under',
    'Shared/Neck/Shirt/Over',
    'Shared/Eye-Left/Open',
    'Shared/Mouth/Resting/Neutral',
    'Shared/Arm-Left-Under/Upper-Arm/0°',
    'Shared/Arm-Left-Over/Upper-Arm/0°',
    'Shared/Reactions/Forehead-Shadow',
    'Extras/Hat',
  ];

  const rawLayers: Record<string, RawLayerMeta> = {};
  const rawImages: Record<string, HTMLImageElement | HTMLCanvasElement> = {};
  rawPaths.forEach((p, idx) => {
    rawLayers[p] = makeLayer(p, idx + 1);
    rawImages[p] = fakeImage;
  });

  const rigDef = createFlexibleRigDefinition(
    'montage_model_test',
    'Montage Test',
    {
      eyesLeftFolder: 'Shared/Eye-Left',
      mouthFolder: 'Shared/Mouth',
      armsLeftBehindFolder: 'Shared/Arm-Left-Under',
      armsLeftFrontFolder: 'Shared/Arm-Left-Over',
    },
    [
      {
        id: 'custom_hat',
        label: 'Sombrero',
        parentSlotId: 'headBase',
        axisGroup: 'head',
        zPosition: 'frontMost',
        views: ['fr', 'q3'],
        defaultPivot9: 'bottom-center',
        sourcePaths: ['Extras/Hat'],
      },
    ]
  );

  const bundle = buildRigBundleFromRaw(
    'montage_test.psd',
    true,
    2048,
    2048,
    rawLayers,
    rawImages,
    {
      'Frt/Head-Base': 'View-Front/Head-Base/Color',
      'Aren/Head-Base': 'View-3Q/Head-Base/Color',
      'Body/Torso/Base': 'Shared/Torso/Color',
      'Shared/Neck/Base/Color': 'Shared/Neck/Base/Color',
      'Shared/Neck/Shirt-Back': 'Shared/Neck/Shirt/Under',
      'Shared/Neck/Shirt-Front': 'Shared/Neck/Shirt/Over',
      'Reactions/Forehead-Shadow': 'Shared/Reactions/Forehead-Shadow',
    },
    rigDef
  );

  return { bundle, assigned: collectAssignedRawPaths(bundle) };
}

test('montageModel: separa C·S·L, U/O, variantes y sombra superpuesta sin colapsar Neck/', () => {
  const { bundle, assigned } = buildTestBundle();

  assert.equal(detectCslChannelsInFolder('Shared/Neck/Base', bundle.rawLayers).isCsl, true);
  assert.equal(detectDepthPairInFolder('Shared/Neck/Shirt', bundle.rawLayers).isDepthPair, true);
  assert.equal(detectCslChannelsInFolder('Shared/Neck', bundle.rawLayers).isCsl, false);
  assert.equal(detectDepthPairInFolder('Shared/Neck', bundle.rawLayers).isDepthPair, false);

  const neckBase = classifyRawNodeSemantics('Shared/Neck/Base', true, bundle, assigned);
  assert.equal(neckBase.pieceKind, 'csl');
  assert.equal(neckBase.scope, 'shared');
  assert.ok(neckBase.tags.includes('csl'));

  const neckShadow = classifyRawNodeSemantics('Shared/Neck/Base/Shadow', false, bundle, assigned);
  assert.equal(neckShadow.isCslSubchannel, true);
  assert.equal(neckShadow.cslChannel, 'shadow');
  assert.equal(neckShadow.parentPiece?.folderPath, 'Shared/Neck/Base');
  assert.equal(neckShadow.isOverlayShadow, false);

  const neckShirt = classifyRawNodeSemantics('Shared/Neck/Shirt', true, bundle, assigned);
  assert.equal(neckShirt.pieceKind, 'uo');
  assert.ok(neckShirt.tags.includes('uo'));

  const foreheadShadow = classifyRawNodeSemantics(
    'Shared/Reactions/Forehead-Shadow',
    false,
    bundle,
    assigned
  );
  assert.equal(foreheadShadow.isOverlayShadow, true);
  assert.equal(foreheadShadow.isCslSubchannel, false);
  assert.ok(foreheadShadow.tags.includes('shadow'));

  const eyeFolder = classifyRawNodeSemantics('Shared/Eye-Left', true, bundle, assigned);
  assert.equal(eyeFolder.pieceKind, 'variant');
  assert.ok(eyeFolder.tags.includes('variant'));
});

test('montageModel: findFolderAssignableBaseSlot resuelve carpetas de componente C·S·L', () => {
  const { bundle } = buildTestBundle();
  const slots = getCanonicalSlots(bundle.rigDefinition.viewAnchors.centerOffsetX);

  assert.equal(findFolderAssignableBaseSlot('Shared/Torso', slots)?.internalPath, 'Body/Torso/Base');
  assert.equal(
    findFolderAssignableBaseSlot('Shared/Neck/Base', slots)?.internalPath,
    'Shared/Neck/Base/Color'
  );
  assert.equal(
    findFolderAssignableBaseSlot('View-3Q/Head-Base', slots)?.internalPath,
    'Aren/Head-Base'
  );
});

test('montageModel: buildUnifiedViewSections y buildCompactInheritanceMatrix reflejan herencia Shared real', () => {
  const { bundle } = buildTestBundle();
  const slots = getCanonicalSlots(bundle.rigDefinition.viewAnchors.centerOffsetX);
  const sections = buildUnifiedViewSections(bundle, slots);

  const q3 = sections.find((s) => s.id === 'q3');
  assert.ok(q3, 'Debe existir sección q3');
  assert.ok(
    q3.rows.some((r) => r.kind === 'variant' && r.state.field === 'eyesLeftFolder' && r.state.status === 'inherited_shared'),
    'Vista 3/4 debe incluir Ojo Cercano heredando de Shared'
  );
  assert.ok(
    q3.rows.some((r) => r.kind === 'variant_pair' && r.id === 'varpair:q3:arm-left' && r.status === 'inherited_shared'),
    'Vista 3/4 debe incluir Brazo Izquierdo [U/O] heredando de Shared'
  );
  assert.ok(
    q3.rows.some((r) => r.kind === 'depth_group' && r.id === 'depth:q3:shirt' && r.status === 'inherited_shared'),
    'Vista 3/4 debe incluir Cuello de Camisa [U/O] heredando de Shared'
  );
  assert.ok(
    q3.rows.some((r) => r.kind === 'custom' && r.customSlot.id === 'custom_hat'),
    'Vista 3/4 debe mostrar accesorios Custom visibles en esa vista'
  );

  const matrix = buildCompactInheritanceMatrix(sections);
  const frRow = matrix.find((r) => r.angle === 'fr');
  assert.ok(frRow);
  assert.equal(frRow.cells.find((c) => c.key === 'eyes')?.status, 'inherited_shared');
  assert.equal(frRow.cells.find((c) => c.key === 'mouth')?.status, 'inherited_shared');
  assert.equal(frRow.cells.find((c) => c.key === 'torso')?.status, 'inherited_shared');
  assert.equal(frRow.cells.find((c) => c.key === 'neck')?.status, 'inherited_shared');
});

test('psdStandardTools: evaluateStrictOfficialPath detecta rutas planas obsoletas de Neck/ y sugiere ruta oficial', () => {
  const flatColor = evaluateStrictOfficialPath('Shared/Neck/Color', false);
  assert.equal(flatColor.ok, false);
  assert.equal(flatColor.suggestedPath, 'Shared/Neck/Base/Color');

  const flatShirt = evaluateStrictOfficialPath('Shared/Neck/Shirt-Under', false);
  assert.equal(flatShirt.ok, false);
  assert.equal(flatShirt.suggestedPath, 'Shared/Neck/Shirt/Under');

  assert.equal(evaluateStrictOfficialPath('Shared/Neck/Base/Color', false).ok, true);
  assert.equal(evaluateStrictOfficialPath('Shared/Neck/Shirt/Under', false).ok, true);
});
