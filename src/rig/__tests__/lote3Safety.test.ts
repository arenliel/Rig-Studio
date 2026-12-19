import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import {
  parseProjectArchiveInput,
  PROJECT_ARCHIVE_FORMAT,
  PROJECT_ARCHIVE_VERSION,
} from '../projectArchive';
import { importPsdFile, MAX_PSD_FILE_BYTES } from '../psdImporter';

function makeBaseManifest(overrides: Record<string, unknown> = {}) {
  return {
    format: PROJECT_ARCHIVE_FORMAT,
    version: PROJECT_ARCHIVE_VERSION,
    exportedAt: new Date().toISOString(),
    character: {
      id: 'char_1',
      name: 'Test',
      sourceName: 'test.psd',
      updatedAt: new Date().toISOString(),
      canvasWidth: 500,
      canvasHeight: 500,
      rawLayers: {},
      spriteFiles: {},
      slotMap: {},
      rigDefinition: {},
      profile: {},
    },
    scene: {
      name: 'Test Scene',
      durationSec: 2,
      viewBeats: [],
      gestureBeats: [],
      accents: [],
    },
    expressionLibrary: [],
    ...overrides,
  };
}

test('parseProjectArchiveInput rejects sprite path traversal outside sprites/', async () => {
  const zip = new JSZip();
  zip.file('sprites/ok.png', new Uint8Array([1, 2, 3]));
  zip.file(
    'project.json',
    JSON.stringify(
      makeBaseManifest({
        character: {
          id: 'char_1',
          name: 'Test',
          sourceName: 'test.psd',
          updatedAt: new Date().toISOString(),
          canvasWidth: 500,
          canvasHeight: 500,
          rawLayers: {},
          spriteFiles: { 'View-Front/Head': 'sprites/../secret.png' },
          slotMap: {},
          rigDefinition: {},
          profile: {},
        },
      })
    )
  );
  const buf = await zip.generateAsync({ type: 'uint8array' });
  await assert.rejects(() => parseProjectArchiveInput(buf), /rutas de sprite no válidas/i);
});

test('parseProjectArchiveInput rejects manifest containing __proto__ keys', async () => {
  const zip = new JSZip();
  const rawJson =
    '{"format":"rig-studio-2d-project","version":"1.0.0","exportedAt":"2026-01-01T00:00:00Z","character":{"__proto__":{"polluted":true},"id":"c","name":"t","sourceName":"t","updatedAt":"2026","canvasWidth":100,"canvasHeight":100,"rawLayers":{},"spriteFiles":{},"slotMap":{},"rigDefinition":{},"profile":{}},"scene":{"viewBeats":[],"gestureBeats":[]},"expressionLibrary":[]}';
  zip.file('project.json', rawJson);
  const buf = await zip.generateAsync({ type: 'uint8array' });
  await assert.rejects(() => parseProjectArchiveInput(buf), /claves no permitidas/i);
});

test('parseProjectArchiveInput rejects malformed character section', async () => {
  const zip = new JSZip();
  zip.file(
    'project.json',
    JSON.stringify(makeBaseManifest({ character: { id: 'c1', rawLayers: 'bad' } }))
  );
  const buf = await zip.generateAsync({ type: 'uint8array' });
  await assert.rejects(() => parseProjectArchiveInput(buf), /datos del personaje.*inválidos/i);
});

test('importPsdFile rejects files exceeding MAX_PSD_FILE_BYTES before reading buffer', async () => {
  const oversized = {
    name: 'huge.psd',
    size: MAX_PSD_FILE_BYTES + 1024,
    arrayBuffer: async () => {
      throw new Error('should_not_read_oversized_file');
    },
  } as unknown as File;
  await assert.rejects(
    () => importPsdFile(oversized, { mode: 'new_character' }),
    /demasiado grande/i
  );
});
