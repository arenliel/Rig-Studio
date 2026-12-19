import assert from 'node:assert/strict';
import test from 'node:test';
import { scanEyeFolder } from '../nomenclature';
import {
  buildRigBundleFromRaw,
  createFlexibleRigDefinition,
  type RawLayerEntry,
} from '../rigLoader';

const fakeImage = {} as unknown as HTMLCanvasElement;

function makeLayer(path: string, zIndex: number): RawLayerEntry {
  const parts = path.split('/');
  return {
    path,
    name: parts[parts.length - 1],
    x: 100,
    y: 100,
    w: 80,
    h: 50,
    zIndex,
  };
}

test('scanEyeFolder marks custom variants inside Closed/ as closed and keeps flat open eyes open', () => {
  const paths = [
    'Shared/Eye-Left/Open',
    'Shared/Eye-Left/Wide-Open',
    'Shared/Eye-Left/Narrowed',
    'Shared/Eye-Left/Upper-Closed',
    'Shared/Eye-Left/Upper-Closed/Eyelids',
    'Shared/Eye-Left/Closed/Softly-Closed',
    'Shared/Eye-Left/Closed/Tight-Closed',
    'Shared/Eye-Left/Closed/Happy-Arc',
  ];
  const rawLayers: Record<string, RawLayerEntry> = {};
  paths.forEach((p, idx) => {
    rawLayers[p] = makeLayer(p, idx + 1);
  });

  const variants = scanEyeFolder(rawLayers, 'Shared/Eye-Left');
  const byName = new Map(variants.map((v) => [v.stateName, v]));

  assert.equal(byName.get('Open')?.isClosed, false);
  assert.equal(byName.get('Wide-Open')?.isClosed, false);
  assert.equal(byName.get('Narrowed')?.isClosed, false);
  assert.equal(byName.get('Upper-Closed')?.isClosed, false);
  assert.equal(byName.get('Softly-Closed')?.isClosed, true);
  assert.equal(byName.get('Tight-Closed')?.isClosed, true);
  assert.equal(byName.get('Happy-Arc')?.isClosed, true);
});

test('buildRigBundleFromRaw does not include flat open eyes in closedEyeStates', () => {
  const paths = [
    'View-Front/Head-Base',
    'Shared/Eye-Left/Open',
    'Shared/Eye-Left/Wide-Open',
    'Shared/Eye-Left/Narrowed',
    'Shared/Eye-Left/Closed/Softly-Closed',
    'Shared/Eye-Left/Closed/Calm-Line',
  ];
  const rawLayers: Record<string, RawLayerEntry> = {};
  const rawImages: Record<string, HTMLImageElement | HTMLCanvasElement> = {};
  paths.forEach((p, idx) => {
    rawLayers[p] = makeLayer(p, idx + 1);
    rawImages[p] = fakeImage;
  });

  const rigDef = createFlexibleRigDefinition('test_closed_eyes', 'Closed Eyes Test', {
    eyesLeftFolder: 'Shared/Eye-Left',
  });
  const bundle = buildRigBundleFromRaw(
    'test.psd',
    true,
    1000,
    1000,
    rawLayers,
    rawImages,
    { 'Frt/Head-Base': 'View-Front/Head-Base' },
    rigDef
  );

  assert.deepEqual(bundle.capabilities.closedEyeStates, ['Softly-Closed', 'Calm-Line']);
  assert.equal(bundle.capabilities.closedEyeStates.includes('Open'), false);
  assert.equal(bundle.capabilities.closedEyeStates.includes('Wide-Open'), false);
  assert.equal(bundle.capabilities.closedEyeStates.includes('Narrowed'), false);
});
