import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyAnimatedGestureToExpression,
  DEFAULT_ANIMATED_GESTURES,
  evaluateAnimatedGestureFrame,
  validateAndNormalizeAnimatedGesture,
} from '../animatedGestures';
import { DEFAULT_EXPRESSION } from '../defaultProfiles';
import {
  buildDirectionCommandCatalog,
  extractActiveMention,
  filterDirectionCommands,
  resolveExplicitDirectives,
} from '../directionCommands';
import { analyzeAudioDynamicsForAi } from '../audioLipSyncProbe';
import type { ParsedTranscript } from '../elevenLabsParser';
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
import { buildAiContextPackage } from '../sceneSchema';
import type { AnimatedGesturePreset, RigAssetBundle } from '../../types/rig';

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

function makeTestBundle(): RigAssetBundle {
  const rawPaths = [
    'View-Front/Head-Base',
    'View-3Q/Head-Base',
    'Shared/Torso/Color',
    'Shared/Eye-Left/Open',
    'Shared/Eye-Left/Open/Pupils',
    'Shared/Eye-Left/Open/Thin-Pupils',
    'Shared/Eye-Left/Open/Star-Pupils',
    'Shared/Eye-Left/Closed',
    'Shared/Eye-Left/Tightly-Closed',
    'Shared/Eye-Left/Softly-Closed',
    'Shared/Eye-Left/Small-Tears',
    'Shared/Eye-Left/Big-Tears',
    'Shared/Eye-Right/Open',
    'Shared/Eye-Right/Open/Pupils',
    'Shared/Eye-Right/Open/Thin-Pupils',
    'Shared/Eye-Right/Open/Star-Pupils',
    'Shared/Eye-Right/Closed',
    'Shared/Eye-Right/Tightly-Closed',
    'Shared/Eye-Right/Softly-Closed',
    'Shared/Eye-Right/Small-Tears',
    'Shared/Eye-Right/Big-Tears',
    'Shared/Brow-Left/Neutral',
    'Shared/Brow-Left/Raised',
    'Shared/Brow-Right/Neutral',
    'Shared/Brow-Right/Raised',
    'Shared/Mouth/Chart-Custom-Grin/A',
    'Shared/Mouth/Chart-Wide-open/A',
    'Shared/Mouth/Chart-Downward/A',
    'Shared/Mouth/Resting/Neutral',
    'Shared/Mouth/Resting/Smile',
    'Shared/Reactions/Blush',
    'Shared/Reactions/SweatDrop',
  ];
  const rawLayers: Record<string, RawLayerEntry> = {};
  const images: Record<string, HTMLCanvasElement> = {};
  rawPaths.forEach((p, i) => {
    rawLayers[p] = makeLayer(p, i + 1);
    images[p] = fakeImage;
  });

  const rigDef = createFlexibleRigDefinition('TestRig', 'TestRig', {
    eyesLeftFolder: 'Shared/Eye-Left',
    eyesRightFolder: 'Shared/Eye-Right',
    browsLeftFolder: 'Shared/Brow-Left',
    browsRightFolder: 'Shared/Brow-Right',
    mouthFolder: 'Shared/Mouth',
  });
  rigDef.variantAiNotes = {
    mouthCharts: {
      'Custom-Grin': 'Mueca irónica especial del personaje',
    },
  };
  const bundle = buildRigBundleFromRaw(
    'TestRig.psd',
    true,
    800,
    1000,
    rawLayers,
    images,
    {
      'Frt/Head-Base': 'View-Front/Head-Base',
      'Aren/Head-Base': 'View-3Q/Head-Base',
      'Body/Torso/Base': 'Shared/Torso/Color',
      'Reactions/Blush': 'Shared/Reactions/Blush',
      'Reactions/Sweat-Drop': 'Shared/Reactions/SweatDrop',
    },
    rigDef
  );
  bundle.capabilities.hasSeparatePupils = true;
  bundle.capabilities.pupilTypes = ['Pupils', 'Thin-Pupils', 'Star-Pupils'];
  bundle.capabilities.hasSmallTears = true;
  bundle.capabilities.hasBigTears = true;
  bundle.capabilities.reactions = ['blush', 'sweatDrop'];
  bundle.capabilities.closedEyeStates = ['Closed', 'Tightly-Closed', 'Softly-Closed'];
  return bundle;
}

test('Workshop gesture normalization accepts dynamic pupilTypes, tears, reactions, and closed-eye equivalents', () => {
  const bundle = makeTestBundle();
  const res = validateAndNormalizeAnimatedGesture(
    {
      name: 'Llanto brillante',
      category: 'Expresión',
      description: 'Se emociona con estrellas y lágrimas.',
      channels: ['eyes', 'effects', 'headBody'],
      mouthMode: 'none',
      exitMode: 'return_to_base',
      loopable: false,
      keyframes: [
        {
          label: 'Impacto',
          durationFrames: 6,
          transition: 'hold',
          eyeR: 'Tight-Closed',
          eyeL: 'Tight-Closed',
          pupR: 'Star-Pupils',
          pupL: 'Star-Pupils',
          tears: 'big',
          reactions: { blush: true, angerVein: true },
          headRollDelta: 0.2,
        },
      ],
    },
    bundle
  );

  assert.equal(res.ok, true);
  if (!res.ok) return;
  const kf = res.preset.keyframes[0];
  assert.equal(kf.eyeR, 'Tightly-Closed');
  assert.equal(kf.eyeL, 'Tightly-Closed');
  assert.equal(kf.pupR, 'Star-Pupils');
  assert.equal(kf.pupL, 'Star-Pupils');
  assert.equal(kf.tears, 'big');
  assert.deepEqual(kf.reactions, { blush: true });
});

test('Workshop gesture evaluation applies tears and reactions end-to-end', () => {
  const bundle = makeTestBundle();
  const preset: AnimatedGesturePreset = {
    id: 'ag_test_tears',
    name: 'Sonrojo lloroso',
    category: 'Expresión',
    description: 'Prueba lágrimas y rubor',
    isBuiltIn: false,
    channels: ['eyes', 'effects'],
    mouthMode: 'none',
    exitMode: 'return_to_base',
    loopable: false,
    keyframes: [
      {
        id: 'kf1',
        label: 'Pico',
        durationFrames: 8,
        transition: 'hold',
        tears: 'small',
        reactions: { blush: true },
      },
    ],
  };

  const evalRes = evaluateAnimatedGestureFrame({
    preset,
    elapsedSec: 0.05,
    baseExpr: DEFAULT_EXPRESSION,
    capabilities: bundle.capabilities,
    animationStyle: 'fluida',
    isSpeaking: false,
  });

  assert.equal(evalRes.active, true);
  assert.equal(evalRes.exprPatch.tears, 'small');
  assert.deepEqual(evalRes.exprPatch.reactions, { blush: true });

  const applied = applyAnimatedGestureToExpression(DEFAULT_EXPRESSION, evalRes, 0.05);
  assert.equal(applied.tears, 'small');
  assert.equal(applied.reactions?.blush, true);
});

test('buildAiContextPackage uses generic morphology rules and dynamic pupilTypes enum', () => {
  const bundle = makeTestBundle();
  const scene = createDefaultSceneProject();
  scene.durationSec = 6;
  const pkg = buildAiContextPackage(scene, bundle, DEFAULT_GESTURES, false, DEFAULT_ANIMATED_GESTURES);
  const rulesText = pkg.rules.join('\n');

  assert.equal(rulesText.includes('Wide-open para'), false);
  assert.equal(rulesText.includes('Downward para'), false);
  assert.equal(rulesText.includes('quedar pegado en Smirk'), false);
  assert.equal(rulesText.includes('Lower Lifted'), false);
  assert.equal(rulesText.includes('Softly-Closed, Tight-Closed'), false);

  const schema = pkg.outputJsonSchema as {
    properties: {
      gestureBeats: {
        items: {
          properties: {
            overrides: {
              properties: {
                pupR?: { enum?: string[] };
              };
            };
          };
        };
      };
    };
  };
  const pupEnum = schema.properties.gestureBeats.items.properties.overrides.properties.pupR?.enum || [];
  assert.ok(pupEnum.includes('Star-Pupils'));
  assert.ok(pupEnum.includes('auto'));
});

test('evaluateSceneFrame tilt_curious drives headRoll instead of yaw', () => {
  const bundle = makeTestBundle();
  const scene = createDefaultSceneProject();
  scene.durationSec = 4;
  const neutralGesture = DEFAULT_GESTURES[0];
  scene.viewBeats = [
    {
      id: 'vb_0',
      startSec: 0,
      endSec: 4,
      ang: 'fr',
      flipX: false,
      framing: 'bust',
      transition: 'cut',
      transitionFrames: 4,
    },
  ];
  scene.gestureBeats = [
    {
      id: 'gb_0',
      startSec: 0,
      endSec: 4,
      gestureId: neutralGesture.id,
      entryDynamic: 'tilt_curious',
      overrides: { headYaw: 0, headRoll: 0 },
    },
  ];

  const frame = evaluateSceneFrame(
    scene,
    0.16,
    [neutralGesture],
    bundle.capabilities,
    bundle.rigDefinition,
    DEFAULT_ANIMATED_GESTURES
  );
  assert.ok((frame.expr.headRoll ?? 0) > 0.1, `expected positive headRoll, got ${frame.expr.headRoll}`);
  assert.equal(frame.expr.yaw, 0);
});

test('autoDirectSceneFromTranscript emits contextual headRoll/bodyPitch/bodyRoll and non-overlapping Workshop gestures', () => {
  const bundle = makeTestBundle();
  const wordSpecs: Array<[string, number, number, string]> = [
    ['Hola', 0.1, 0.4, ''],
    ['amigos', 0.45, 0.9, ''],
    ['¿En', 1.4, 1.65, ''],
    ['serio', 1.7, 2.1, ''],
    ['eso', 2.15, 2.4, ''],
    ['pasó?', 2.45, 2.9, '?'],
    ['No', 3.6, 3.85, ''],
    ['puede', 3.9, 4.3, ''],
    ['ser!', 4.35, 4.8, '!'],
    ['Bueno', 5.5, 5.9, ''],
    ['ya', 5.95, 6.2, ''],
    ['está', 6.25, 6.6, ''],
    ['bien.', 6.65, 7.2, '.'],
  ];
  const words = wordSpecs.map(([text, startSec, endSec, punctuation], index) => ({
    id: `w_${index}`,
    index,
    text,
    cleanText: text.replace(/[^\p{L}\p{N}]/gu, ''),
    isAmbientTag: false,
    isWhitespace: false,
    startSec,
    endSec,
    punctuation,
    phonemes: [],
  }));
  const transcript: ParsedTranscript = {
    sourceFormat: 'elevenlabs_scribe',
    languageCode: 'es',
    durationSec: 8,
    words,
    segments: [
      { id: 's0', text: 'Hola amigos', startSec: 0.1, endSec: 0.9, speakerName: 'Aren', wordIndices: [0, 1] },
      { id: 's1', text: '¿En serio eso pasó?', startSec: 1.4, endSec: 2.9, speakerName: 'Aren', wordIndices: [2, 3, 4, 5] },
      { id: 's2', text: 'No puede ser!', startSec: 3.6, endSec: 4.8, speakerName: 'Aren', wordIndices: [6, 7, 8] },
      { id: 's3', text: 'Bueno ya está bien.', startSec: 5.5, endSec: 7.2, speakerName: 'Aren', wordIndices: [9, 10, 11, 12] },
    ],
    phonemes: [],
  };

  const directed = autoDirectSceneFromTranscript(
    transcript,
    bundle.capabilities,
    DEFAULT_GESTURES,
    DEFAULT_ANIMATED_GESTURES
  );

  const hasBodyMotionOverride = directed.gestureBeats.some(
    (gb) =>
      gb.overrides?.headRoll !== undefined ||
      gb.overrides?.bodyRoll !== undefined ||
      gb.overrides?.bodyPitch !== undefined
  );
  assert.equal(hasBodyMotionOverride, true);

  const agAccents = directed.accents
    .filter((a) => a.kind === 'animated_gesture')
    .sort((a, b) => a.timeSec - b.timeSec);
  assert.ok(agAccents.length >= 1, 'expected at least one Workshop gesture accent');
  for (let i = 1; i < agAccents.length; i++) {
    assert.ok(
      agAccents[i].timeSec >= agAccents[i - 1].timeSec + agAccents[i - 1].durationSec - 1e-6,
      'animated_gesture accents must not overlap'
    );
  }
});

test('directionCommands builds human-friendly catalog, filters without accents, extracts mentions, and resolves directives', () => {
  const bundle = makeTestBundle();
  const catalog = buildDirectionCommandCatalog(bundle, DEFAULT_GESTURES, DEFAULT_ANIMATED_GESTURES);

  const incl = filterDirectionCommands(catalog, 'inclinacion', 'movimiento');
  assert.ok(incl.some((item) => item.token === '@inclinacion-adelante'));
  assert.ok(incl.some((item) => item.token === '@inclinacion-atras'));

  const ladeo = filterDirectionCommands(catalog, 'ladeo', 'movimiento');
  assert.ok(ladeo.some((item) => item.token === '@ladeo-cabeza'));
  assert.ok(ladeo.some((item) => item.token === '@ladeo-torso'));

  const customMouth = filterDirectionCommands(catalog, 'custom grin', 'variante');
  assert.ok(customMouth.some((item) => item.directive.targetType === 'mouth_chart' && item.directive.targetId === 'Custom-Grin'));
  assert.ok(customMouth.some((item) => item.meta.includes('Mueca irónica especial')));

  const active = extractActiveMention('Usa @incli', 10);
  assert.deepEqual(active, { start: 4, end: 10, query: 'incli' });
  assert.equal(extractActiveMention('Sin arroba aquí', 15), null);

  const resolved = resolveExplicitDirectives(
    'Empieza con @inclinacion-adelante, haz @asentir-si y usa @lagrimas-pequenas',
    catalog
  );
  assert.ok(resolved.some((d) => d.targetType === 'axis' && d.targetId === 'bodyPitch'));
  assert.ok(resolved.some((d) => d.targetType === 'animated_gesture' && d.targetId === 'asentir'));
  assert.ok(resolved.some((d) => d.targetType === 'tears' && d.targetId === 'small'));

  const shakeResolved = resolveExplicitDirectives(
    'Pon @sacudida-camara y luego @golpe-fuerte en la explosión',
    catalog
  );
  assert.ok(shakeResolved.some((d) => d.targetType === 'accent' && d.targetId === 'cam_shake'));
  assert.ok(shakeResolved.some((d) => d.targetType === 'accent' && d.targetId === 'cam_shake_heavy'));
});

test('buildAiContextPackage includes audioDynamics peaks and word emphasis when audio is loaded', () => {
  const bundle = makeTestBundle();
  const sr = 8000;
  const pcm = new Float32Array(sr * 2);
  // 0.0-1.0s quiet speech, 1.1-1.3s loud explosion peak
  for (let i = 0; i < sr; i++) {
    pcm[i] = Math.sin((2 * Math.PI * 200 * i) / sr) * 0.2;
  }
  for (let i = Math.floor(1.1 * sr); i < Math.floor(1.3 * sr); i++) {
    pcm[i] = Math.sin((2 * Math.PI * 120 * i) / sr) * 0.95;
  }

  const scene = createDefaultSceneProject();
  scene.durationSec = 2.0;
  const transcript: ParsedTranscript = {
    sourceFormat: 'elevenlabs_scribe',
    languageCode: 'es',
    durationSec: 2.0,
    words: [
      { id: 'w0', index: 0, text: 'calma', cleanText: 'calma', startSec: 0.1, endSec: 0.9, punctuation: '', isWhitespace: false, isAmbientTag: false, phonemes: [], emphasis: -1 },
      { id: 'w1', index: 1, text: '¡BOOM!', cleanText: 'boom', startSec: 1.1, endSec: 1.35, punctuation: '!', isWhitespace: false, isAmbientTag: false, phonemes: [], emphasis: 1 },
    ],
    phonemes: [],
    segments: [],
  };
  scene.transcript = transcript;

  const dyn = analyzeAudioDynamicsForAi(pcm, sr, transcript.words);
  const pkg = buildAiContextPackage(scene, bundle, DEFAULT_GESTURES, false, DEFAULT_ANIMATED_GESTURES, dyn);

  assert.equal(pkg.transcript[0].emphasis, 'soft');
  assert.equal(pkg.transcript[1].emphasis, 'loud');
  assert.ok(pkg.audioDynamics, 'audioDynamics should be attached to AiSceneContextPackage');
  assert.ok(pkg.audioDynamics.peaks.length >= 1);
  assert.equal(pkg.audioDynamics.peaks[0].nearestWord, '¡BOOM!');
});

