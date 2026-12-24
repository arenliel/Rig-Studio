import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertExportFrameLimit,
  MAX_EXPORT_FRAMES,
  resolveSceneFps,
  VALID_EXPORT_FPS,
} from '../sceneExport.ts';

test('VALID_EXPORT_FPS exposes 12, 24, 25, and 30 fps', () => {
  assert.deepEqual([...VALID_EXPORT_FPS], [12, 24, 25, 30]);
});

test('resolveSceneFps accepts 12, 24, 25, and 30 and defaults invalid values to 24', () => {
  assert.equal(resolveSceneFps({ fps: 12 }), 12);
  assert.equal(resolveSceneFps({ fps: 24 }), 24);
  assert.equal(resolveSceneFps({ fps: 25 }), 25);
  assert.equal(resolveSceneFps({ fps: 30 }), 30);
  assert.equal(resolveSceneFps({ fps: 60 }), 24);
  assert.equal(resolveSceneFps({ fps: 0 }), 24);
  assert.equal(resolveSceneFps({}), 24);
  assert.equal(resolveSceneFps(null), 24);
  assert.equal(resolveSceneFps(undefined), 24);
});

test('assertExportFrameLimit reports max duration computed from active fps', () => {
  assert.doesNotThrow(() => assertExportFrameLimit(MAX_EXPORT_FRAMES, 24));
  assert.throws(
    () => assertExportFrameLimit(MAX_EXPORT_FRAMES + 1, 30),
    /a 30 fps/
  );
  assert.throws(
    () => assertExportFrameLimit(MAX_EXPORT_FRAMES + 1, 12),
    /a 12 fps/
  );
});
