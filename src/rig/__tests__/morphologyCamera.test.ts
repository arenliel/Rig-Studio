import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMorphologyGuidanceForAi,
  pickContextualEyeState,
  pickContextualMouthChart,
} from '../morphologySemantics';
import {
  buildRigBundleFromRaw,
  createFlexibleRigDefinition,
  type RawLayerEntry,
} from '../rigLoader';
import {
  autoDirectSceneFromTranscript,
  createDefaultSceneProject,
  DEFAULT_GESTURES,
  evaluateSceneFrame,
} from '../sceneDirector';
import { buildAiContextPackage, normalizeDirectionForRig } from '../sceneSchema';
import type { ParsedTranscript } from '../elevenLabsParser';
import type { RigAssetBundle } from '../../types/rig';

const fakeImage = {} as unknown as HTMLCanvasElement;

function makeLayer(path: string, zIndex = 1): RawLayerEntry {
  return {
    path,
    name: path.split('/').pop() || path,
    x: 300,
    y: 150,
    w: 220,
    h: 260,
    zIndex,
  };
}

function buildNeutralMorphologyBundle(): RigAssetBundle {
  const rawPaths = [
    'View-Front/Head-Base',
    'View-3Q/Head-Base',
    'Shared/Torso/Color',
    'Shared/Eye-Left/Wide Open',
    'Shared/Eye-Left/Lower Lifted',
    'Shared/Eye-Left/Upper Closed',
    'Shared/Eye-Left/Narrowed',
    'Shared/Eye-Left/Thin Narrowed',
    'Shared/Eye-Left/Closed',
    'Shared/Eye-Left/Tight Closed',
    'Shared/Eye-Left/Softly Closed',
    'Shared/Eye-Right/Wide Open',
    'Shared/Eye-Right/Lower Lifted',
    'Shared/Eye-Right/Upper Closed',
    'Shared/Eye-Right/Narrowed',
    'Shared/Eye-Right/Thin Narrowed',
    'Shared/Eye-Right/Closed',
    'Shared/Eye-Right/Tight Closed',
    'Shared/Eye-Right/Softly Closed',
    'Shared/Brow-Left/Neutral',
    'Shared/Brow-Right/Neutral',
    'Shared/Mouth/Resting/Neutral',
    'Shared/Mouth/Resting/Downward',
    'Shared/Mouth/Resting/Smirk',
    'Shared/Mouth/Resting/Wide Open',
    'Shared/Mouth/Chart-Neutral/A',
    'Shared/Mouth/Chart-Smirk/A',
    'Shared/Mouth/Chart-Downward/A',
    'Shared/Mouth/Chart-Wide Open/A',
    'Shared/Mouth/Chart-Teeth/A',
  ];
  const rawLayers: Record<string, RawLayerEntry> = {};
  const rawImages: Record<string, HTMLImageElement | HTMLCanvasElement> = {};
  rawPaths.forEach((p, idx) => {
    rawLayers[p] = makeLayer(p, idx + 1);
    rawImages[p] = fakeImage;
  });
  const rigDef = createFlexibleRigDefinition('morph_test', 'Morph Test', {
    eyesLeftFolder: 'Shared/Eye-Left',
    eyesRightFolder: 'Shared/Eye-Right',
    browsLeftFolder: 'Shared/Brow-Left',
    browsRightFolder: 'Shared/Brow-Right',
    mouthFolder: 'Shared/Mouth',
  });
  return buildRigBundleFromRaw(
    'morph_test.psd',
    true,
    1200,
    1200,
    rawLayers,
    rawImages,
    {
      'Frt/Head-Base': 'View-Front/Head-Base',
      'Aren/Head-Base': 'View-3Q/Head-Base',
      'Body/Torso/Base': 'Shared/Torso/Color',
    },
    rigDef
  );
}

test('morphology-first mouth charts support wide neutral contexts (Wide Open, Downward, Teeth, Smirk, Neutral)', () => {
  const charts = ['Neutral', 'Smirk', 'Downward', 'Wide Open', 'Teeth'];

  assert.equal(pickContextualMouthChart(charts, 'shout', 'Neutral'), 'Wide Open');
  assert.equal(pickContextualMouthChart(charts, 'surprise', 'Neutral'), 'Wide Open');
  assert.equal(pickContextualMouthChart(charts, 'disgust', 'Neutral'), 'Downward');
  assert.equal(pickContextualMouthChart(charts, 'ok_resigned', 'Neutral'), 'Downward');
  assert.equal(pickContextualMouthChart(charts, 'bored', 'Neutral'), 'Downward');
  assert.equal(pickContextualMouthChart(charts, 'tense', 'Neutral'), 'Teeth');
  assert.equal(pickContextualMouthChart(charts, 'cold_angry', 'Neutral'), 'Teeth');
  assert.equal(pickContextualMouthChart(charts, 'smirk', 'Neutral'), 'Smirk');
});

test('morphology-first eye states match anatomical eyelid/pupil descriptions', () => {
  const eyes = [
    'Wide Open',
    'Lower Lifted',
    'Upper Closed',
    'Narrowed',
    'Thin Narrowed',
    'Closed',
    'Tight Closed',
    'Softly Closed',
  ];

  assert.equal(pickContextualEyeState(eyes, 'surprise'), 'Wide Open');
  assert.equal(pickContextualEyeState(eyes, 'happy'), 'Lower Lifted');
  assert.equal(pickContextualEyeState(eyes, 'bored'), 'Upper Closed');
  assert.equal(pickContextualEyeState(eyes, 'shock'), 'Thin Narrowed');
  assert.equal(pickContextualEyeState(eyes, 'effort'), 'Tight Closed');
  assert.equal(pickContextualEyeState(eyes, 'sad'), 'Softly Closed');
  assert.equal(pickContextualEyeState(eyes, 'skeptical'), 'Narrowed');
});

test('local director selects neutral mouths/eyes plus occasional close-ups, zoom-ins, and handheld camera', () => {
  const bundle = buildNeutralMorphologyBundle();
  const mkWord = (
    index: number,
    text: string,
    startSec: number,
    endSec: number,
    punctuation = ''
  ) => ({
    id: `w_${index}`,
    index,
    text,
    cleanText: text.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase(),
    isAmbientTag: false,
    isWhitespace: false,
    startSec,
    endSec,
    punctuation,
    speakerId: 'A',
    phonemes: [],
  });
  const transcript: ParsedTranscript = {
    sourceFormat: 'elevenlabs_scribe',
    languageCode: 'es',
    durationSec: 12,
    words: [
      mkWord(0, 'Hola', 0, 0.4),
      mkWord(1, 'amigo.', 0.4, 0.9, '.'),
      mkWord(2, 'Qué', 1.5, 1.8),
      mkWord(3, 'pereza', 1.8, 2.4),
      mkWord(4, 'esto.', 2.4, 2.9, '.'),
      mkWord(5, 'Está', 4.0, 4.4),
      mkWord(6, 'bien,', 4.4, 4.8, ','),
      mkWord(7, 'ni', 4.8, 5.0),
      mkWord(8, 'modo.', 5.0, 5.6, '.'),
      mkWord(9, '¡No', 7.5, 7.9, '!'),
      mkWord(10, 'puede', 7.9, 8.3),
      mkWord(11, 'ser!', 8.3, 9.0, '!'),
    ],
    segments: [
      { id: 's0', speakerName: 'A', text: 'Hola amigo.', startSec: 0, endSec: 0.9, wordIndices: [0, 1] },
      { id: 's1', speakerName: 'A', text: 'Qué pereza esto.', startSec: 1.5, endSec: 2.9, wordIndices: [2, 3, 4] },
      { id: 's2', speakerName: 'A', text: 'Está bien, ni modo.', startSec: 4.0, endSec: 5.6, wordIndices: [5, 6, 7, 8] },
      { id: 's3', speakerName: 'A', text: '¡No puede ser!', startSec: 7.5, endSec: 9.0, wordIndices: [9, 10, 11] },
    ],
    phonemes: [],
  };

  const directed = autoDirectSceneFromTranscript(transcript, bundle.capabilities, DEFAULT_GESTURES);
  assert.ok(directed.gestureBeats.some((gb) => /downward/i.test(gb.overrides?.mouthChart ?? '')));
  assert.ok(directed.gestureBeats.some((gb) => gb.overrides?.eyeR === 'Upper Closed'));
  assert.ok(directed.viewBeats.some((vb) => vb.cameraMotion && vb.cameraMotion !== 'static'));
  assert.ok(directed.viewBeats.some((vb) => vb.zoomMode && vb.zoomMode !== 'none'));
});

test('evaluateSceneFrame applies camera zoom and documentary handheld oscillation, and static stays still', () => {
  const bundle = buildNeutralMorphologyBundle();
  const scene = createDefaultSceneProject();
  scene.viewBeats = [
    {
      id: 'vb_doc',
      startSec: 0,
      endSec: 6,
      ang: 'fr',
      flipX: false,
      framing: 'bust',
      transition: 'cut',
      transitionFrames: 4,
      cameraMotion: 'handheld',
      zoomMode: 'slow_zoom_in',
      zoomAmount: 1.2,
    },
  ];

  const evalMid = evaluateSceneFrame(scene, 3.0, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  assert.ok((evalMid.expr.camZoom ?? 1) > 1.1, 'slow_zoom_in must push camera zoom forward');
  assert.ok(
    Math.abs(evalMid.expr.camRollDeg ?? 0) > 0.001 || Math.abs(evalMid.expr.camShakeX ?? 0) > 0.01,
    'handheld mode must introduce organic drift/roll'
  );

  scene.viewBeats[0].cameraMotion = 'static';
  scene.viewBeats[0].zoomMode = 'none';
  const evalStatic = evaluateSceneFrame(scene, 3.0, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  assert.equal(evalStatic.expr.camZoom, 1);
  assert.equal(evalStatic.expr.camRollDeg, 0);
});

test('AI context package embeds morphologyGuidance and normalizeDirectionForRig preserves valid camera & eye fields', () => {
  const bundle = buildNeutralMorphologyBundle();
  const scene = createDefaultSceneProject();
  const guidance = buildMorphologyGuidanceForAi(bundle.capabilities);
  assert.ok(guidance.mouthCharts.some((m) => /downward/i.test(m.id) && m.contexts.includes('ok_resigned')));
  assert.ok(guidance.eyeStates.some((e) => e.id === 'Upper Closed' && e.contexts.includes('bored')));

  const pkg = buildAiContextPackage(scene, bundle, DEFAULT_GESTURES, false);
  assert.ok(pkg.morphologyGuidance, 'AI context package must include morphologyGuidance');

  const validMouthChart = bundle.capabilities.mouthCharts.find((m) => /downward/i.test(m)) ?? bundle.capabilities.mouthCharts[0];
  const normalized = normalizeDirectionForRig(
    {
      schemaVersion: '2.0.0',
      summary: 'test',
      viewBeats: [
        {
          id: 'vb_1',
          startSec: 0,
          endSec: 6,
          ang: 'fr',
          flipX: false,
          framing: 'face',
          transition: 'cut',
          transitionFrames: 4,
          cameraMotion: 'handheld',
          zoomMode: 'punch_in',
          zoomAmount: 1.18,
        },
      ],
      gestureBeats: [
        {
          id: 'gb_1',
          startSec: 0,
          endSec: 6,
          gestureId: 'escucha_neutro',
          overrides: {
            mouthChart: validMouthChart,
            eyeR: 'Upper Closed',
            eyeL: 'NonExistentEye' as never,
          },
        },
      ],
      accents: [],
    },
    bundle,
    DEFAULT_GESTURES,
    6
  );

  assert.equal(normalized.viewBeats[0].cameraMotion, 'handheld');
  assert.equal(normalized.viewBeats[0].zoomMode, 'punch_in');
  assert.equal(normalized.viewBeats[0].zoomAmount, 1.18);
  assert.equal(normalized.gestureBeats[0].overrides?.eyeR, 'Upper Closed');
  assert.equal(normalized.gestureBeats[0].overrides?.eyeL, undefined);
});
