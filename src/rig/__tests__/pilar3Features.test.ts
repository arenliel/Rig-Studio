import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyEasing,
  computeSceneProposalDiff,
  EASING_PRESETS,
  mergeProposalWithLocks,
} from '../sceneLocksAndEasing.ts';
import {
  computeSecondaryAudioGainAtTime,
  resolveSecondaryAudioConfig,
} from '../sceneAudioMix.ts';
import {
  addSceneToSequence,
  createInitialSequenceStore,
  deleteSceneFromSequence,
  duplicateSceneInSequence,
  getTotalSequenceDurationSec,
  moveSceneInSequence,
  renameSceneInSequence,
} from '../sceneSequencer.ts';
import { createDefaultSceneProject } from '../sceneDirector.ts';

test('EASING_PRESETS cover all curves and applyEasing hits endpoints', () => {
  assert.equal(EASING_PRESETS.length, 6);
  for (const preset of EASING_PRESETS) {
    assert.equal(Math.round(applyEasing(0, preset.id) * 1000) / 1000, 0);
    assert.equal(Math.round(applyEasing(1, preset.id) * 1000) / 1000, 1);
  }
  assert.equal(applyEasing(0.5, 'linear'), 0.5);
  assert.equal(applyEasing(0.5, 'hold'), 0);
  assert.ok(applyEasing(0.65, 'overshoot') > 1 || applyEasing(0.75, 'overshoot') > 1);
});

test('mergeProposalWithLocks protects locked tracks and individual locked beats', () => {
  const current = {
    viewBeats: [
      {
        id: 'vb_locked',
        startSec: 0,
        endSec: 4,
        ang: 'fr' as const,
        flipX: false,
        framing: 'bust' as const,
        transition: 'cut' as const,
        transitionFrames: 4,
        locked: true,
      },
      {
        id: 'vb_open',
        startSec: 4,
        endSec: 8,
        ang: 'q3' as const,
        flipX: false,
        framing: 'bust' as const,
        transition: 'cut' as const,
        transitionFrames: 4,
      },
    ],
    gestureBeats: [
      { id: 'gb_0', startSec: 0, endSec: 8, gestureId: 'escucha_neutro' },
    ],
    accents: [
      { id: 'ac_0', timeSec: 1.5, kind: 'blink' as const, durationSec: 0.16, locked: true },
    ],
  };

  const proposed = {
    viewBeats: [
      {
        id: 'vb_new_overlap',
        startSec: 0,
        endSec: 4,
        ang: 'profile' as const,
        flipX: true,
        framing: 'face' as const,
        transition: 'smear_turn' as const,
        transitionFrames: 6,
      },
      {
        id: 'vb_new_2',
        startSec: 4,
        endSec: 8,
        ang: 'q3' as const,
        flipX: true,
        framing: 'full' as const,
        transition: 'cut' as const,
        transitionFrames: 4,
      },
    ],
    gestureBeats: [
      { id: 'gb_new', startSec: 0, endSec: 8, gestureId: 'alegre_sonrisa' },
    ],
    accents: [
      { id: 'ac_new', timeSec: 5.0, kind: 'head_bob' as const, durationSec: 0.3 },
    ],
  };

  const diff = computeSceneProposalDiff(current, proposed, { gestures: true });
  assert.equal(diff.counts.viewsLocked, 1);
  assert.equal(diff.counts.gesturesLocked, 1);
  assert.equal(diff.counts.accentsLocked, 1);
  assert.equal(diff.counts.viewsAdded, 1);
  assert.equal(diff.counts.accentsAdded, 1);

  const merged = mergeProposalWithLocks(current, proposed, { gestures: true });
  // Locked view preserved, overlapping AI view skipped, non-overlapping applied
  assert.equal(merged.viewBeats.length, 2);
  assert.equal(merged.viewBeats[0].id, 'vb_locked');
  assert.equal(merged.viewBeats[1].id, 'vb_new_2');
  // Locked track preserved completely
  assert.equal(merged.gestureBeats[0].gestureId, 'escucha_neutro');
  // Locked accent kept + new accent added
  assert.equal(merged.accents.length, 2);
  assert.ok(merged.accents.some((a) => a.id === 'ac_0'));
  assert.ok(merged.accents.some((a) => a.id === 'ac_new'));

  // Selective exclusion skips excluded new view while keeping locked
  const selective = mergeProposalWithLocks(
    current,
    proposed,
    {},
    { acceptAccents: false, excludedViewIds: ['vb_new_2'] }
  );
  assert.equal(selective.viewBeats.length, 1);
  assert.equal(selective.viewBeats[0].id, 'vb_locked');
  assert.equal(selective.accents.length, 1);
  assert.equal(selective.accents[0].id, 'ac_0');
});

test('secondary audio gain envelope respects offset, fadeIn, fadeOut, volume, and mute', () => {
  const cfg = resolveSecondaryAudioConfig({
    name: 'bgm.mp3',
    volume: 0.5,
    fadeInSec: 2,
    fadeOutSec: 2,
    offsetSec: 1,
    muted: false,
    loop: true,
  });
  assert.equal(computeSecondaryAudioGainAtTime(0.5, 10, cfg), 0);
  assert.equal(computeSecondaryAudioGainAtTime(2, 10, cfg), 0.25);
  assert.equal(computeSecondaryAudioGainAtTime(5, 10, cfg), 0.5);
  assert.equal(computeSecondaryAudioGainAtTime(9, 10, cfg), 0.25);
  assert.equal(computeSecondaryAudioGainAtTime(5, 10, { ...cfg, muted: true }), 0);
});

test('multi-scene sequencer manages complete scenes with industry semantics', () => {
  const s1 = createDefaultSceneProject();
  s1.name = 'Escena 01 - Estudio';
  s1.durationSec = 10;

  let store = createInitialSequenceStore(s1);
  assert.equal(store.entries.length, 1);

  const s2 = createDefaultSceneProject();
  s2.name = 'Escena 02 - Exterior';
  s2.durationSec = 15;
  store = addSceneToSequence(store, s2);
  assert.equal(store.entries.length, 2);
  assert.equal(getTotalSequenceDurationSec(store.entries), 25);

  store = duplicateSceneInSequence(store, store.entries[0].id);
  assert.equal(store.entries.length, 3);

  store = renameSceneInSequence(store, store.entries[1].id, 'Escena 01B - Reacción');
  assert.equal(store.entries[1].scene.name, 'Escena 01B - Reacción');

  const movedId = store.entries[2].id;
  store = moveSceneInSequence(store, movedId, -1);
  assert.equal(store.entries[1].id, movedId);

  store = deleteSceneFromSequence(store, movedId);
  assert.equal(store.entries.length, 2);

  // Never delete the last remaining scene
  const onlyId = deleteSceneFromSequence(store, store.entries[0].id).entries[0].id;
  const keepLast = deleteSceneFromSequence(
    deleteSceneFromSequence(store, store.entries[0].id),
    onlyId
  );
  assert.equal(keepLast.entries.length, 1);
});
