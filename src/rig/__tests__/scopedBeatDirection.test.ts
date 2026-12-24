import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultSceneProject } from '../sceneDirector.ts';
import {
  applyScopedBeatProposal,
  buildScopedAiInstruction,
  buildScopedPreviewSnapshot,
  createClearedPairedScene,
  extractTranscriptExcerpt,
  isAiGeneratedTranscript,
} from '../scopedBeatDirection.ts';

test('applyScopedBeatProposal updates only the target line/shot keeping exact window and neighbors intact', () => {
  const scene = createDefaultSceneProject();
  scene.durationSec = 10;
  scene.viewBeats = [
    {
      id: 'vb_0',
      startSec: 0,
      endSec: 4,
      ang: 'q3',
      flipX: false,
      framing: 'bust',
      transition: 'cut',
      transitionFrames: 4,
    },
    {
      id: 'vb_1',
      startSec: 4,
      endSec: 10,
      ang: 'fr',
      flipX: false,
      framing: 'face',
      transition: 'cut',
      transitionFrames: 4,
    },
  ];
  scene.gestureBeats = [
    { id: 'gb_0', startSec: 0, endSec: 5, gestureId: 'escucha_neutro' },
    { id: 'gb_1', startSec: 5, endSec: 10, gestureId: 'alegre_sonrisa' },
  ];

  // Try to replace vb_0 with a proposed view that has shifted timings
  const viewRes = applyScopedBeatProposal(
    scene,
    { kind: 'view', beatId: 'vb_0' },
    {
      viewBeats: [
        {
          id: 'vb_ai',
          startSec: 0.2,
          endSec: 4.9,
          ang: 'profile',
          flipX: true,
          framing: 'full',
          transition: 'smear_turn',
          transitionFrames: 6,
        },
      ],
      gestureBeats: [{ id: 'gb_ai', startSec: 0, endSec: 10, gestureId: 'furia' }],
      accents: [],
    }
  );
  assert.equal(viewRes.applied, true);
  assert.equal(viewRes.scene.viewBeats[0].id, 'vb_0');
  assert.equal(viewRes.scene.viewBeats[0].startSec, 0);
  assert.equal(viewRes.scene.viewBeats[0].endSec, 4);
  assert.equal(viewRes.scene.viewBeats[0].ang, 'profile');
  assert.equal(viewRes.scene.viewBeats[1].ang, 'fr');
  // Gesture track MUST remain completely untouched
  assert.equal(viewRes.scene.gestureBeats[0].gestureId, 'escucha_neutro');

  // Locked beat cannot be overwritten
  const lockedScene = {
    ...scene,
    gestureBeats: [{ ...scene.gestureBeats[0], locked: true }, scene.gestureBeats[1]],
  };
  const lockedRes = applyScopedBeatProposal(
    lockedScene,
    { kind: 'gesture', beatId: 'gb_0' },
    {
      viewBeats: [],
      gestureBeats: [{ id: 'gb_0', startSec: 0, endSec: 5, gestureId: 'furia' }],
      accents: [],
    }
  );
  assert.equal(lockedRes.applied, false);
  assert.equal(lockedRes.reason, 'locked');
  assert.equal(lockedRes.scene.gestureBeats[0].gestureId, 'escucha_neutro');

  // Scoped preview snapshot shows only target beat changed
  const preview = buildScopedPreviewSnapshot(
    scene,
    { kind: 'gesture', beatId: 'gb_1' },
    {
      viewBeats: [],
      gestureBeats: [{ id: 'gb_x', startSec: 5, endSec: 10, gestureId: 'sorpresa' }],
      accents: [],
    }
  );
  assert.equal(preview.gestureBeats[0].gestureId, 'escucha_neutro');
  assert.equal(preview.gestureBeats[1].gestureId, 'sorpresa');
  assert.equal(preview.gestureBeats[1].startSec, 5);
  assert.equal(preview.gestureBeats[1].endSec, 10);
});

test('isAiGeneratedTranscript distinguishes ElevenLabs JSON from IA/Offline generated JSON', () => {
  const baseTranscript = {
    sourceFormat: 'elevenlabs_tts_alignment' as const,
    languageCode: 'es',
    durationSec: 5,
    words: [],
    segments: [],
    phonemes: [],
  };
  assert.equal(isAiGeneratedTranscript(baseTranscript, 'guion.json'), false);
  assert.equal(
    isAiGeneratedTranscript(
      { ...baseTranscript, sourceFormat: 'elevenlabs_scribe' },
      'ElevenLabs_scribe.json'
    ),
    false
  );
  assert.equal(
    isAiGeneratedTranscript(
      { ...baseTranscript, sourceFormat: 'elevenlabs_scribe' },
      'IA: audio.mp3'
    ),
    true
  );
  assert.equal(
    isAiGeneratedTranscript(
      { ...baseTranscript, sourceFormat: 'elevenlabs_scribe' },
      'Offline: audio.mp3'
    ),
    true
  );
  assert.equal(isAiGeneratedTranscript(null, null), false);
});

test('createClearedPairedScene clears audio, JSON, and timeline while preserving scene preferences', () => {
  const scene = createDefaultSceneProject();
  scene.name = 'Escena Cargada';
  scene.audioName = 'voz.mp3';
  scene.transcriptName = 'IA: voz.mp3';
  scene.fps = 30;
  scene.transcript = {
    sourceFormat: 'elevenlabs_scribe',
    languageCode: 'es',
    durationSec: 10,
    words: [],
    segments: [],
    phonemes: [],
  };
  const cleared = createClearedPairedScene(scene, 12);
  assert.equal(cleared.audioName, null);
  assert.equal(cleared.transcriptName, null);
  assert.equal(cleared.transcript, null);
  assert.equal(cleared.viewBeats.length, 1);
  assert.equal(cleared.gestureBeats.length, 1);
  assert.equal(cleared.accents.length, 0);
  assert.equal(cleared.fps, 30);
});

test('buildScopedAiInstruction embeds window, neighbors, excerpt, and director note', () => {
  const scene = createDefaultSceneProject();
  const makeWord = (index: number, text: string, startSec: number, endSec: number) => ({
    id: `w_${index}`,
    index,
    text,
    cleanText: text.toLowerCase(),
    startSec,
    endSec,
    isAmbientTag: false,
    isWhitespace: false,
    punctuation: '',
    segmentIndex: 0,
    phonemes: [],
  });
  scene.transcript = {
    sourceFormat: 'elevenlabs_tts_alignment',
    languageCode: 'es',
    durationSec: 10,
    words: [
      makeWord(0, 'Hola', 0.2, 0.6),
      makeWord(1, 'mundo', 1.0, 1.5),
      makeWord(2, 'adiós', 6.0, 6.5),
    ],
    segments: [],
    phonemes: [],
  };
  scene.gestureBeats = [
    { id: 'gb_0', startSec: 0, endSec: 4, gestureId: 'escucha_neutro' },
    { id: 'gb_1', startSec: 4, endSec: 10, gestureId: 'alegre_sonrisa' },
  ];
  assert.equal(extractTranscriptExcerpt(scene.transcript, 0, 4), 'Hola mundo');
  const prompt = buildScopedAiInstruction(
    scene,
    { kind: 'gesture', beatId: 'gb_0' },
    'hazlo más entusiasta'
  );
  assert.match(prompt, /0\.00s – 4\.00s/);
  assert.match(prompt, /Hola mundo/);
  assert.match(prompt, /alegre_sonrisa/);
  assert.match(prompt, /hazlo más entusiasta/);
});
