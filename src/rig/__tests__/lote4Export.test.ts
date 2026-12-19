import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildFfmpegScript,
  escapeShellSingleQuoted,
  sanitizeSafeZipEntryName,
} from '../sceneExport';

test('sanitizeSafeZipEntryName strips directory traversal and unsafe characters', () => {
  assert.equal(sanitizeSafeZipEntryName('../../secret/voz.mp3'), 'voz.mp3');
  assert.equal(sanitizeSafeZipEntryName('C:\\Users\\a\\clip$(id).wav'), 'clip_id_.wav');
  assert.equal(sanitizeSafeZipEntryName('...hidden.ogg'), 'hidden.ogg');
  assert.equal(sanitizeSafeZipEntryName('mi audio.mp3'), 'mi audio.mp3');
});

test('escapeShellSingleQuoted safely quotes characters that could break double-quoted shell strings', () => {
  assert.equal(escapeShellSingleQuoted('a"b$c`d'), `'a"b$c\`d'`);
  assert.equal(escapeShellSingleQuoted(`o'clock.mp3`), `'o'\\''clock.mp3'`);
});

test('buildFfmpegScript never interpolates unescaped audio filenames inside double quotes', () => {
  const script = buildFfmpegScript(24, `../bad"$(whoami)\`test.mp3`, 1280, 720);
  assert.equal(script.includes('..'), false);
  assert.equal(script.includes('$(whoami)'), false);
  assert.equal(script.includes('-i '), true);
  assert.match(script, /-i '[^']*\.mp3'/);
});
