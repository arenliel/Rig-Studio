import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultSceneProject } from '../sceneDirector';
import {
  createSceneHistory,
  duplicateAccentInList,
  duplicateGestureBeatInList,
  duplicateViewBeatInList,
  findContiguousBeatAtTime,
  MAX_SCENE_HISTORY_STEPS,
  pushSceneHistory,
  reconcileSceneSelections,
  redoSceneHistory,
  resetSceneHistory,
  undoSceneHistory,
} from '../sceneHistory';

test('scene history enforces 40-step cap, clears redo on new edit, and round-trips undo/redo cleanly', () => {
  let hist = createSceneHistory();
  let cur = createDefaultSceneProject();
  cur.name = 'S0';

  for (let i = 1; i <= MAX_SCENE_HISTORY_STEPS + 5; i++) {
    const next = { ...cur, name: `S${i}` };
    hist = pushSceneHistory(hist, cur, next, { nowMs: i * 1000 });
    cur = next;
  }

  assert.equal(hist.past.length, MAX_SCENE_HISTORY_STEPS);
  assert.equal(hist.past[0].name, 'S5');

  const u1 = undoSceneHistory(hist, cur);
  assert.ok(u1);
  assert.equal(u1.scene.name, 'S44');
  assert.equal(u1.history.future.length, 1);

  const r1 = redoSceneHistory(u1.history, u1.scene);
  assert.ok(r1);
  assert.equal(r1.scene.name, 'S45');
  assert.equal(r1.history.future.length, 0);

  // Branching edit after undo clears redo stack
  const branch = { ...u1.scene, name: 'Branch' };
  const branchedHist = pushSceneHistory(u1.history, u1.scene, branch, { nowMs: 99999 });
  assert.equal(branchedHist.future.length, 0);
  assert.equal(redoSceneHistory(branchedHist, branch), null);

  // Reset wipes both stacks
  const cleared = resetSceneHistory();
  assert.equal(cleared.past.length, 0);
  assert.equal(cleared.future.length, 0);
});

test('scene history coalesces rapid edits sharing a coalesceKey within 450ms', () => {
  let hist = createSceneHistory();
  const s0 = { ...createDefaultSceneProject(), name: 'Start' };
  const s1 = { ...s0, name: 'Drag1' };
  const s2 = { ...s1, name: 'Drag2' };
  const s3 = { ...s2, name: 'LaterDrag' };
  const s4 = { ...s3, name: 'OtherKey' };

  hist = pushSceneHistory(hist, s0, s1, { coalesceKey: 'vb:vb_0', nowMs: 1000 });
  hist = pushSceneHistory(hist, s1, s2, { coalesceKey: 'vb:vb_0', nowMs: 1200 });
  assert.equal(hist.past.length, 1, 'rapid same-key edits must coalesce into one undo step');
  assert.equal(hist.past[0].name, 'Start');

  // After 450ms, same key starts a new step
  hist = pushSceneHistory(hist, s2, s3, { coalesceKey: 'vb:vb_0', nowMs: 1800 });
  assert.equal(hist.past.length, 2);

  // Different key immediately starts a new step
  hist = pushSceneHistory(hist, s3, s4, { coalesceKey: 'bg', nowMs: 1850 });
  assert.equal(hist.past.length, 3);
});

test('duplicateViewBeatInList and duplicateGestureBeatInList preserve contiguous coverage without gaps', () => {
  const viewBeats = [
    {
      id: 'vb_a',
      startSec: 0,
      endSec: 2,
      ang: 'q3' as const,
      flipX: true,
      framing: 'bust' as const,
      transition: 'cut' as const,
      transitionFrames: 4,
      pipMode: 'corner_br' as const,
      pipShape: 'circle' as const,
    },
    {
      id: 'vb_b',
      startSec: 2,
      endSec: 6,
      ang: 'fr' as const,
      flipX: false,
      framing: 'face' as const,
      transition: 'soft_ease' as const,
      transitionFrames: 4,
    },
  ];

  // Strategy 1: borrows 2s from vb_b
  const donated = duplicateViewBeatInList(viewBeats, 'vb_a', 'vb_copy');
  assert.ok(donated);
  assert.equal(donated.viewBeats.length, 3);
  assert.equal(donated.viewBeats[1].id, 'vb_copy');
  assert.equal(donated.viewBeats[1].startSec, 2);
  assert.equal(donated.viewBeats[1].endSec, 4);
  assert.equal(donated.viewBeats[1].pipMode, 'corner_br');
  assert.equal(donated.viewBeats[1].flipX, true);
  assert.equal(donated.viewBeats[2].startSec, 4);
  assert.equal(donated.viewBeats[2].endSec, 6);

  // Strategy 2: bisects last beat cleanly
  const gestureBeats = [
    {
      id: 'gb_last',
      startSec: 0,
      endSec: 4,
      gestureId: 'escucha_neutro',
      bodyPoseId: 'pose_1',
      entryDynamic: 'smooth' as const,
    },
  ];
  const bisected = duplicateGestureBeatInList(gestureBeats, 'gb_last', 'gb_copy');
  assert.ok(bisected);
  assert.equal(bisected.gestureBeats.length, 2);
  assert.equal(bisected.gestureBeats[0].endSec, 2);
  assert.equal(bisected.gestureBeats[1].startSec, 2);
  assert.equal(bisected.gestureBeats[1].endSec, 4);
  assert.equal(bisected.gestureBeats[1].bodyPoseId, 'pose_1');

  // Rejects beats too short to split safely
  const tiny = duplicateGestureBeatInList(
    [{ id: 'gb_tiny', startSec: 0, endSec: 0.2, gestureId: 'escucha_neutro' }],
    'gb_tiny',
    'gb_none'
  );
  assert.equal(tiny, null);
});

test('duplicateAccentInList clamps inside duration and reconcileSceneSelections recovers missing IDs', () => {
  const accents = [
    { id: 'ac_1', timeSec: 1.0, kind: 'cam_shake' as const, durationSec: 0.4 },
    { id: 'ac_end', timeSec: 4.8, kind: 'jump_pop' as const, durationSec: 0.6 },
  ];

  const dupMid = duplicateAccentInList(accents, 'ac_1', 5, 'ac_1_dup');
  assert.ok(dupMid);
  assert.equal(dupMid.accents[2].id, 'ac_1_dup');
  assert.ok(dupMid.accents[2].timeSec > 1.0 && dupMid.accents[2].timeSec <= 4.95);

  const dupEnd = duplicateAccentInList(accents, 'ac_end', 5, 'ac_end_dup');
  assert.ok(dupEnd);
  assert.ok(dupEnd.accents[2].timeSec < 4.8 && dupEnd.accents[2].timeSec >= 0);

  const scene = createDefaultSceneProject();
  const rec = reconcileSceneSelections(scene, 'deleted_vb', 'deleted_gb', 'deleted_ac');
  assert.equal(rec.viewBeatId, scene.viewBeats[0].id);
  assert.equal(rec.gestureBeatId, scene.gestureBeats[0].id);
  assert.equal(rec.accentId, null);

  const timelineBeats = [
    { id: 'gb_0', startSec: 0, endSec: 2.5 },
    { id: 'gb_1', startSec: 2.5, endSec: 5.0 },
    { id: 'gb_2', startSec: 5.0, endSec: 8.0 },
  ];
  assert.equal(findContiguousBeatAtTime(timelineBeats, 0)?.id, 'gb_0');
  assert.equal(findContiguousBeatAtTime(timelineBeats, 1.4)?.id, 'gb_0');
  assert.equal(findContiguousBeatAtTime(timelineBeats, 2.5)?.id, 'gb_1');
  assert.equal(findContiguousBeatAtTime(timelineBeats, 6.2)?.id, 'gb_2');
  assert.equal(findContiguousBeatAtTime(timelineBeats, 8.0)?.id, 'gb_2');
});
