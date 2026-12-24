import assert from 'node:assert/strict';
import test from 'node:test';
import type { Layer } from 'ag-psd';
import { RIG_CONSTANTS, formatMouthLabel } from '../defaultProfiles';
import {
  buildOfficialPsdTemplateDocument,
  OFFICIAL_MOUTH_CHARTS,
  OFFICIAL_MOUTH_LETTERS,
  OFFICIAL_PSD_CANVAS_SIZE,
} from '../psdTemplateGenerator';
import {
  applyRawPathRename,
  evaluatePsdStandardAudit,
  evaluateStrictOfficialPath,
  findMirrorPairSlot,
  findSharedTargetSlot,
} from '../psdStandardTools';
import { createEmptyPngRigBundle } from '../rigLoader';

function findChild(parent: Layer, name: string): Layer | undefined {
  return parent.children?.find((c) => c.name === name);
}

test('Pilar 1: plantilla oficial PSD es 2048x2048 con paridad A-H total y View-Side completo', () => {
  const doc = buildOfficialPsdTemplateDocument();
  assert.equal(doc.width, OFFICIAL_PSD_CANVAS_SIZE);
  assert.equal(doc.height, 2048);

  const shared = findChild(doc, 'Shared');
  assert.ok(shared, 'Debe existir carpeta Shared');
  const mouth = findChild(shared, 'Mouth');
  assert.ok(mouth, 'Debe existir Shared/Mouth');

  for (const chart of OFFICIAL_MOUTH_CHARTS) {
    const chFolder = findChild(mouth, chart);
    assert.ok(chFolder, `Debe existir chart ${chart}`);
    const names = (chFolder.children || []).map((c) => c.name);
    assert.deepEqual(
      names,
      [...OFFICIAL_MOUTH_LETTERS],
      `El chart ${chart} debe contener A-H completos`
    );
  }

  const viewSide = findChild(doc, 'View-Side');
  assert.ok(viewSide, 'Debe existir View-Side');
  const eyeSide = findChild(viewSide, 'Eye-Side');
  assert.ok(eyeSide?.children && eyeSide.children.length >= 4, 'Eye-Side debe tener carpetas de estado');
  const browSide = findChild(viewSide, 'Brow-Side');
  assert.ok(browSide?.children && browSide.children.length >= 4, 'Brow-Side debe tener estados');
  const mouthSide = findChild(viewSide, 'Mouth-Side');
  assert.ok(mouthSide, 'Mouth-Side debe ser carpeta');
  const neutralSide = findChild(mouthSide, 'Neutral');
  assert.deepEqual(
    (neutralSide?.children || []).map((c) => c.name),
    [...OFFICIAL_MOUTH_LETTERS],
    'Mouth-Side/Neutral debe tener paridad A-H'
  );
});

test('Pilar 1: sin restos heredados de Aren en defaults estándar', () => {
  assert.equal(
    (RIG_CONSTANTS.restingMouths as readonly string[]).includes('Paint Layer 25'),
    false
  );
  assert.equal(formatMouthLabel('Paint Layer 25'), 'Paint Layer 25');
  assert.equal(
    RIG_CONSTANTS.pupilOptions.some(([id]) => id.includes('Thin-Pupils')),
    false
  );
  assert.equal(RIG_CONSTANTS.headPivot.x, 1024);
  assert.equal(RIG_CONSTANTS.neckPivot.x, 1024);
});

test('Pilar 1: validador estricto, sugerencias y renombrado de rutas PSD', () => {
  assert.equal(evaluateStrictOfficialPath('Shared/Torso/Color').ok, true);
  assert.equal(evaluateStrictOfficialPath('View-Front/Head-Base/Line').ok, true);

  const legacy = evaluateStrictOfficialPath('Front-View/Mouth/Neutral/A');
  assert.equal(legacy.ok, false);
  assert.equal(legacy.suggestedPath, 'Shared/Mouth/Neutral/A');

  const thinPupil = evaluateStrictOfficialPath('Shared/Eye-Left/Open/Thin-Pupils-2');
  assert.equal(thinPupil.ok, false);
  assert.equal(thinPupil.suggestedPath, 'Shared/Eye-Left/Open/Narrow-Pupils');

  const empty = createEmptyPngRigBundle('Prueba');
  assert.equal(empty.canvasWidth, 2048);
  assert.equal(empty.canvasHeight, 2048);

  const customBundle = {
    ...empty,
    rawLayers: {
      'OldFolder/Face': { path: 'OldFolder/Face', name: 'Face', x: 0, y: 0, w: 100, h: 100, zIndex: 0 },
      'Shared/Mouth/Smirk/A': { path: 'Shared/Mouth/Smirk/A', name: 'A', x: 0, y: 0, w: 40, h: 20, zIndex: 1 },
    },
    slotMap: { 'Frt/Head-Base': 'OldFolder/Face' },
    rigDefinition: {
      ...empty.rigDefinition,
      customSlots: [
        {
          id: 'c1',
          label: 'Accesorio',
          parentSlotId: 'headBase' as const,
          axisGroup: 'head' as const,
          zPosition: 'aboveParent' as const,
          views: 'all' as const,
          defaultPivot9: 'middle-center' as const,
          sourcePaths: ['OldFolder/Face'],
        },
      ],
    },
  };

  const renamed = applyRawPathRename(customBundle, 'OldFolder', 'View-Front', true);
  assert.ok(renamed.rawLayers['View-Front/Face']);
  assert.equal(renamed.slotMap['Frt/Head-Base'], 'View-Front/Face');
  assert.deepEqual(renamed.rigDefinition.customSlots[0].sourcePaths, ['View-Front/Face']);

  const audit = evaluatePsdStandardAudit(renamed);
  assert.equal(audit.isStandardCanvas, true);
  assert.equal(audit.nonStandardCount, 0);
  const smirk = audit.mouthChartParity.find((m) => m.chart === 'Smirk');
  assert.ok(smirk && smirk.isComplete === false && smirk.missingLetters.length === 7);

  assert.equal(findMirrorPairSlot('Frt/Left-Ear'), 'Frt/Right-Ear');
  assert.equal(findSharedTargetSlot('Frt/Body/Torso/Base'), 'Body/Torso/Base');
});
