import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectImageMime,
  generateImportedCharacterId,
  resolveImportedCopyName,
} from '../projectArchive';
import {
  computeDefaultSocketAnchor,
  evaluateHierarchyChain,
} from '../parentHierarchy';
import { assertExportFrameLimit, MAX_EXPORT_FRAMES } from '../sceneExport';
import type { EvaluatedTransform } from '../interpolation';

const NEUTRAL: EvaluatedTransform = {
  dx: 0,
  dy: 0,
  scaleX: 1,
  scaleY: 1,
  rotation: 0,
  pivot9: 'middle-center',
};

test('resolveImportedCopyName numbers successive copies incrementally', () => {
  assert.equal(resolveImportedCopyName('Aren', ['Otro']), 'Aren');
  assert.equal(resolveImportedCopyName('Aren', ['Aren']), 'Aren (Copia)');
  assert.equal(
    resolveImportedCopyName('Aren', ['Aren', 'Aren (Copia)']),
    'Aren (Copia 2)'
  );
  assert.equal(
    resolveImportedCopyName('Aren', ['Aren', 'Aren (Copia)', 'Aren (Copia 2)']),
    'Aren (Copia 3)'
  );
});

test('generateImportedCharacterId generates unique char_ identifiers', () => {
  const a = generateImportedCharacterId();
  const b = generateImportedCharacterId();
  assert.match(a, /^char_\d+_[a-z0-9-]+$/i);
  assert.match(b, /^char_\d+_[a-z0-9-]+$/i);
  assert.notEqual(a, b);
});

test('detectImageMime identifies PNG, JPEG, WebP magic bytes and falls back by extension', () => {
  assert.equal(
    detectImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    'image/png'
  );
  assert.equal(
    detectImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])),
    'image/jpeg'
  );
  assert.equal(
    detectImageMime(
      new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])
    ),
    'image/webp'
  );
  assert.equal(detectImageMime(new Uint8Array([1, 2, 3]), 'sprite.jpg'), 'image/jpeg');
});

test('computeDefaultSocketAnchor clamps distant children inside parent bounds', () => {
  const parent = { x: 100, y: 200, w: 80, h: 100 };
  const distantChild = { x: 500, y: 600, w: 40, h: 40 };
  const anchor = computeDefaultSocketAnchor(distantChild, parent);
  assert.equal(anchor.x, 180);
  assert.equal(anchor.y, 300);
});

test('evaluateHierarchyChain preserves negative scale reflection from parent', () => {
  const solved = evaluateHierarchyChain(
    {
      torso: {
        slotId: 'torso',
        bounds: { x: 100, y: 100, w: 100, h: 100 },
        localTransform: { ...NEUTRAL, scaleX: -1, scaleY: 1, rotation: 0 },
      },
      headBase: {
        slotId: 'headBase',
        bounds: { x: 120, y: 40, w: 60, h: 60 },
        localTransform: { ...NEUTRAL },
      },
    },
    {
      torso: {
        parentSlotId: 'root',
        inheritance: { inheritPosition: false, inheritRotation: false, inheritScale: false },
      },
      headBase: {
        parentSlotId: 'torso',
        inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: true },
        socket: { mode: 'auto' },
      },
    }
  );
  assert.equal(Math.sign(solved.headBase.inheritedScaleX), -1);
  assert.equal(Math.abs(solved.headBase.inheritedScaleX), 1);
  assert.equal(solved.headBase.inheritedScaleY, 1);
  assert.equal(Math.abs(solved.headBase.inheritedRotDeg), 0);
});

test('assertExportFrameLimit accepts up to MAX_EXPORT_FRAMES and rejects above', () => {
  assert.doesNotThrow(() => assertExportFrameLimit(MAX_EXPORT_FRAMES, 24));
  assert.throws(() => assertExportFrameLimit(MAX_EXPORT_FRAMES + 1, 24));
});
