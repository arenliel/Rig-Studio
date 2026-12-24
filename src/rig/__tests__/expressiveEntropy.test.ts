import assert from 'node:assert/strict';
import test from 'node:test';
import {
  resolveBrowForBundle,
  resolveEyeForBundle,
  resolveRestMouthForBundle,
} from '../armResolver';
import type { ParsedTranscript } from '../elevenLabsParser';
import {
  buildMorphologyGuidanceForAi,
  pickContextualMouthChart,
} from '../morphologySemantics';
import { resolveMouthChartNodePath } from '../renderer';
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
  resolveAvailableMouthChart,
  resolveMatchingRestMouthForChart,
  type SceneProject,
} from '../sceneDirector';
import {
  buildAiContextPackage,
  buildAiDirectionJsonSchema,
  normalizeDirectionForRig,
  validateSceneAgainstRig,
  type AiSceneDirectionResult,
} from '../sceneSchema';
import type { DiscoveredArmPose, RigAssetBundle } from '../../types/rig';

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

function makeArmPose(
  id: string,
  label: string,
  pass: 'Front' | 'Behind',
  side: 'Right' | 'Left'
): DiscoveredArmPose {
  return {
    id,
    side,
    pass,
    label,
    layerPaths: [`Shared/Arm-${side}-${pass}/${id}`],
    isExtra: false,
  };
}

function makeMorphologyBundle(): RigAssetBundle {
  const rawPaths = [
    'View-Front/Head-Base',
    'View-3Q/Head-Base',
    'Shared/Torso/Color',
    'Shared/Eye-Left/Open',
    'Shared/Eye-Left/Open/Pupils',
    'Shared/Eye-Left/Open/Thin-Pupils',
    'Shared/Eye-Left/Wide-Open',
    'Shared/Eye-Left/Thin-Narrowed',
    'Shared/Eye-Left/Closed',
    'Shared/Eye-Left/Tightly-Closed',
    'Shared/Eye-Left/Softly-Closed',
    'Shared/Eye-Left/Small-Tears',
    'Shared/Eye-Left/Big-Tears',
    'Shared/Eye-Right/Open',
    'Shared/Eye-Right/Open/Pupils',
    'Shared/Eye-Right/Open/Thin-Pupils',
    'Shared/Eye-Right/Wide-Open',
    'Shared/Eye-Right/Thin-Narrowed',
    'Shared/Eye-Right/Closed',
    'Shared/Eye-Right/Tightly-Closed',
    'Shared/Eye-Right/Softly-Closed',
    'Shared/Eye-Right/Small-Tears',
    'Shared/Eye-Right/Big-Tears',
    'Shared/Brow-Left/Neutral',
    'Shared/Brow-Left/Raised',
    'Shared/Brow-Left/Downward',
    'Shared/Brow-Left/Furrowed',
    'Shared/Brow-Left/Upward',
    'Shared/Brow-Right/Neutral',
    'Shared/Brow-Right/Raised',
    'Shared/Brow-Right/Downward',
    'Shared/Brow-Right/Furrowed',
    'Shared/Brow-Right/Upward',
    'Shared/Reactions/Blush',
    'Shared/Reactions/Sweat-Drop',
    'Shared/Mouth/Resting/Neutral',
    'Shared/Mouth/Resting/Smirk',
    'Shared/Mouth/Resting/Downturn-Pouting',
    'Shared/Mouth/Resting/Wide-Open-Jaw-Drop',
    'Shared/Mouth/Resting/Smile-Teeth',
    // Standard 5 morphology mouth charts
    'Shared/Mouth/Chart-Smirk/A',
    'Shared/Mouth/Chart-Smirk/D',
    'Shared/Mouth/Chart-Neutral/A',
    'Shared/Mouth/Chart-Neutral/D',
    'Shared/Mouth/Chart-Downward/A',
    'Shared/Mouth/Chart-Downward/D',
    'Shared/Mouth/Chart-Wide-open/A',
    'Shared/Mouth/Chart-Wide-open/D',
    'Shared/Mouth/Chart-teeth/A',
    'Shared/Mouth/Chart-teeth/D',
    'Shared/Arm-Right-Behind/0deg Rest',
    'Shared/Arm-Left-Front/0deg Rest',
  ];

  const rawLayers: Record<string, RawLayerEntry> = {};
  const images: Record<string, HTMLCanvasElement> = {};
  rawPaths.forEach((p, idx) => {
    rawLayers[p] = makeLayer(p, idx + 1);
    images[p] = fakeImage;
  });

  const def = createFlexibleRigDefinition('morph_rig', 'MorphologyRig', {
    eyesLeftFolder: 'Shared/Eye-Left',
    eyesRightFolder: 'Shared/Eye-Right',
    browsLeftFolder: 'Shared/Brow-Left',
    browsRightFolder: 'Shared/Brow-Right',
    mouthFolder: 'Shared/Mouth',
  });
  def.variantAiNotes = {
    mouthCharts: {
      Downward: 'Usar también para ironía seca o gesto de meme Okay',
    },
    eyeStates: {
      'Tightly-Closed': 'Apretar con fuerza al gritar o aguantar risa/enojo',
    },
  };

  const bundle = buildRigBundleFromRaw(
    'morph_rig.psd',
    true,
    1024,
    1024,
    rawLayers,
    images,
    {
      'Frt/Head-Base': 'View-Front/Head-Base',
      'Aren/Head-Base': 'View-3Q/Head-Base',
      'Body/Torso/Base': 'Shared/Torso/Color',
      'Reactions/Blush': 'Shared/Reactions/Blush',
      'Reactions/Sweat-Drop': 'Shared/Reactions/Sweat-Drop',
    },
    def
  );
  bundle.capabilities.armPosesRight = [
    makeArmPose('B.0deg', '0° Reposo', 'Behind', 'Right'),
  ];
  bundle.capabilities.armPosesLeft = [
    makeArmPose('F.0deg', '0° Reposo', 'Front', 'Left'),
  ];
  return bundle;
}

function makeRichTranscript(): ParsedTranscript {
  const specs: Array<[string, number, number]> = [
    ['Hola,', 0.1, 0.45],
    ['qué', 0.46, 0.65],
    ['estás', 0.66, 0.95],
    ['haciendo?!', 0.96, 1.45],
    ['Ugh,', 1.75, 2.05],
    ['qué', 2.06, 2.25],
    ['asco,', 2.26, 2.65],
    ['bueno', 2.66, 2.9],
    ['ya...', 2.91, 3.25],
    ['¡No', 3.55, 3.75],
    ['me', 3.76, 3.92],
    ['grites!', 3.93, 4.45],
    ['Mira', 4.7, 4.95],
    ['esto', 4.96, 5.2],
    ['con', 5.21, 5.4],
    ['calma.', 5.41, 5.8],
  ];
  const words = specs.map(([text, startSec, endSec], index) => ({
    id: `w_${index}`,
    index,
    text,
    cleanText: text.replace(/[^\p{L}\p{N}]/gu, ''),
    isAmbientTag: false,
    isWhitespace: false,
    startSec,
    endSec,
    punctuation: text.match(/[?!.,…]+$/)?.[0] ?? '',
    phonemes: [
      {
        id: `ph_${index}_0`,
        wordIndex: index,
        txt: text,
        v: 'D' as const,
        startSec,
        endSec,
      },
    ],
  }));
  const segments = [
    {
      id: 'seg_0',
      text: 'Hola, qué estás haciendo?!',
      startSec: 0.1,
      endSec: 1.45,
      speakerName: 'Aren',
      wordIndices: [0, 1, 2, 3],
    },
    {
      id: 'seg_1',
      text: 'Ugh, qué asco, bueno ya...',
      startSec: 1.75,
      endSec: 3.25,
      speakerName: 'Aren',
      wordIndices: [4, 5, 6, 7, 8],
    },
    {
      id: 'seg_2',
      text: '¡No me grites!',
      startSec: 3.55,
      endSec: 4.45,
      speakerName: 'Aren',
      wordIndices: [9, 10, 11],
    },
    {
      id: 'seg_3',
      text: 'Mira esto con calma.',
      startSec: 4.7,
      endSec: 5.8,
      speakerName: 'Aren',
      wordIndices: [12, 13, 14, 15],
    },
  ];
  return {
    sourceFormat: 'elevenlabs_scribe',
    languageCode: 'es',
    durationSec: 6.2,
    segments,
    words,
    phonemes: words.flatMap((w) => w.phonemes),
  };
}

test('resolveAvailableMouthChart semantically maps legacy emotions without collapsing to Smirk', () => {
  const bundle = makeMorphologyBundle();
  const caps = bundle.capabilities;

  assert.deepEqual(
    caps.mouthCharts.slice().sort(),
    ['Downward', 'Neutral', 'Smirk', 'Wide-open', 'teeth'].sort()
  );

  assert.equal(resolveAvailableMouthChart('Wide-Open', caps), 'Wide-open');
  assert.equal(resolveAvailableMouthChart('Teeth', caps), 'teeth');
  assert.equal(resolveAvailableMouthChart('Angry', caps), 'Wide-open');
  assert.equal(resolveAvailableMouthChart('Clenched', caps), 'teeth');
  assert.equal(resolveAvailableMouthChart('Disgust', caps), 'Downward');
  assert.equal(resolveAvailableMouthChart('Happy', caps), 'Smirk');
  assert.equal(resolveAvailableMouthChart('Neutral', caps), 'Neutral');
  assert.notEqual(resolveAvailableMouthChart('Angry', caps), 'Smirk');
});

test('Normalized variant resolvers match casing/hyphen differences across eyes, brows, and mouths', () => {
  const bundle = makeMorphologyBundle();
  const caps = bundle.capabilities;

  assert.equal(resolveEyeForBundle(caps, 'Tight-Closed'), 'Tightly-Closed');
  assert.equal(resolveEyeForBundle(caps, 'wide open'), 'Wide-Open');
  assert.equal(resolveBrowForBundle(caps, 'furrowed'), 'Furrowed');
  assert.equal(resolveRestMouthForBundle(caps, 'wide_open_jaw_drop'), 'Wide-Open-Jaw-Drop');
});

test('Rig capabilities and AI morphology guidance include pupils, tears, closed eyes, and custom Studio notes', () => {
  const bundle = makeMorphologyBundle();
  const caps = bundle.capabilities;

  assert.equal(caps.hasSmallTears, true);
  assert.equal(caps.hasBigTears, true);
  assert.ok(caps.pupilTypes?.includes('Pupils'));
  assert.ok(caps.pupilTypes?.includes('Thin-Pupils'));
  assert.ok(caps.closedEyeStates.includes('Tightly-Closed'));
  assert.ok(caps.closedEyeStates.includes('Softly-Closed'));

  const guidance = buildMorphologyGuidanceForAi(caps, bundle.rigDefinition);
  const downwardDesc = guidance.mouthCharts.find((m) => m.id === 'Downward');
  const tightEyeDesc = guidance.eyeStates.find((e) => e.id === 'Tightly-Closed');
  assert.ok(downwardDesc?.hint.includes('Usar también para ironía seca o gesto de meme Okay'));
  assert.ok(tightEyeDesc?.hint.includes('Apretar con fuerza al gritar o aguantar risa/enojo'));
  assert.ok(guidance.pupilTypes.length >= 2);
  assert.ok(guidance.tears.available.includes('small'));
  assert.ok(guidance.tears.available.includes('big'));
  assert.ok(guidance.closedEyeBlinkNuances.available.includes('Tightly-Closed'));

  const scene = createDefaultSceneProject();
  scene.transcript = makeRichTranscript();
  scene.durationSec = scene.transcript.durationSec;

  const ctx = buildAiContextPackage(scene, bundle, DEFAULT_GESTURES, false);
  assert.equal(ctx.rigCapabilities.hasSmallTears, true);
  assert.equal(ctx.rigCapabilities.hasBigTears, true);
  assert.ok((ctx.rigCapabilities.pupilTypes ?? []).length >= 2);
  // Pre-resolved gesture catalog charts should never contain unmapped phantom 'Angry'
  const usedCharts = new Set(ctx.gestureCatalog.map((g) => g.defaultMouthChart));
  assert.equal(usedCharts.has('Angry'), false);
  assert.ok(usedCharts.size >= 3);

  const schema = buildAiDirectionJsonSchema(
    bundle.capabilities,
    DEFAULT_GESTURES.map((g) => g.id),
    bundle.rigDefinition,
    []
  ) as {
    properties: {
      gestureBeats: {
        items: {
          properties: {
            overrides: { properties: Record<string, unknown> };
          };
        };
      };
      accents: {
        items: { properties: Record<string, unknown> };
      };
    };
  };
  const ovProps = schema.properties.gestureBeats.items.properties.overrides.properties;
  assert.ok('gx' in ovProps);
  assert.ok('gy' in ovProps);
  assert.ok('pupR' in ovProps);
  assert.ok('pupL' in ovProps);
  assert.ok('tears' in ovProps);
  assert.ok('reactions' in ovProps);
  assert.ok('blinkEyeState' in schema.properties.accents.items.properties);
});

test('validateSceneAgainstRig and normalizeDirectionForRig normalize casing/gaze/tears/blinkEyeState cleanly', () => {
  const bundle = makeMorphologyBundle();
  const gestureId = DEFAULT_GESTURES[0].id;
  const dir: AiSceneDirectionResult = {
    schemaVersion: '2.0.0',
    summary: 'Normalized check',
    viewBeats: [
      {
        id: 'vb_1',
        startSec: 0,
        endSec: 4,
        ang: 'q3',
        flipX: false,
        framing: 'bust',
        transition: 'cut',
        transitionFrames: 0,
      },
    ],
    gestureBeats: [
      {
        id: 'gb_1',
        startSec: 0,
        endSec: 4,
        gestureId,
        entryDynamic: 'smooth',
        overrides: {
          mouthChart: 'Wide-Open',
          eyeR: 'Tight-Closed',
          eyeL: 'softly closed',
          browR: 'furrowed',
          gx: 25,
          gy: -20,
          tears: 'small',
          reactions: { blush: true },
        },
      },
    ],
    accents: [
      {
        id: 'ac_1',
        timeSec: 1.5,
        kind: 'blink',
        durationSec: 0.16,
        blinkEyeState: 'Tight-Closed',
      },
    ],
    suggestions: [],
  };

  const validation = validateSceneAgainstRig(dir, bundle, DEFAULT_GESTURES, 4);
  assert.equal(
    validation.valid,
    true,
    `Expected valid, got: ${validation.errors.map((i) => i.message).join('; ')}`
  );

  const normalized = normalizeDirectionForRig(dir, bundle, DEFAULT_GESTURES, 4);
  const ov = normalized.gestureBeats[0]?.overrides;
  assert.equal(ov?.mouthChart, 'Wide-open');
  assert.equal(ov?.eyeR, 'Tightly-Closed');
  assert.equal(ov?.eyeL, 'Softly-Closed');
  assert.equal(ov?.browR, 'Furrowed');
  assert.equal(ov?.gx, 14);
  assert.equal(ov?.gy, -10);
  assert.equal(ov?.tears, 'small');
  assert.equal(normalized.accents?.[0]?.blinkEyeState, 'Tightly-Closed');
});

test('autoDirectSceneFromTranscript rotates mouth charts, varies gaze + camera contact, and chooses contextual blinkEyeState', () => {
  const bundle = makeMorphologyBundle();
  const directed = autoDirectSceneFromTranscript(
    makeRichTranscript(),
    bundle.capabilities,
    DEFAULT_GESTURES
  );

  assert.ok(directed.gestureBeats.length >= 3);
  const charts = directed.gestureBeats.map(
    (gb) => gb.overrides?.mouthChart ?? 'Neutral'
  );
  // Must use multiple drawn mouth charts rather than locking on Smirk
  assert.ok(new Set(charts).size >= 2, `Expected varied mouth charts, got: ${charts.join(', ')}`);

  const hasDynamicGaze = directed.gestureBeats.some(
    (gb) => (gb.overrides?.gx ?? 0) !== 0 || (gb.overrides?.gy ?? 0) !== 0
  );
  const hasCameraContact = directed.gestureBeats.some(
    (gb) => gb.overrides?.gx === 0 && gb.overrides?.gy === 0
  );
  assert.ok(hasDynamicGaze || hasCameraContact);

  const blinks = directed.accents.filter((a) => a.kind === 'blink');
  assert.ok(blinks.length >= 1);
  assert.ok(
    blinks.every(
      (b) => !b.blinkEyeState || bundle.capabilities.closedEyeStates.includes(b.blinkEyeState)
    )
  );
});

test('evaluateSceneFrame interpolates gaze, applies blinkEyeState, and keeps Wide-open mouthMode during speech', () => {
  const bundle = makeMorphologyBundle();
  const base = createDefaultSceneProject();
  const gestureId = DEFAULT_GESTURES[0].id;
  const scene: SceneProject = {
    ...base,
    durationSec: 4,
    animationStyle: 'fluida',
    enableAutoBlink: true,
    enableHeadBob: false,
    enableHairLag: false,
    enableSquashStretch: false,
    transcript: makeRichTranscript(),
    viewBeats: [
      {
        id: 'vb_1',
        startSec: 0,
        endSec: 4,
        ang: 'q3',
        flipX: false,
        framing: 'bust',
        transition: 'cut',
        transitionFrames: 0,
      },
    ],
    gestureBeats: [
      {
        id: 'gb_1',
        startSec: 0,
        endSec: 2,
        gestureId,
        entryDynamic: 'smooth',
        overrides: {
          mouthChart: 'Wide-open',
          gx: 0,
          gy: 0,
        },
      },
      {
        id: 'gb_2',
        startSec: 2,
        endSec: 4,
        gestureId,
        entryDynamic: 'smooth',
        overrides: {
          mouthChart: 'Downward',
          gx: 10,
          gy: -4,
        },
      },
    ],
    accents: [
      {
        id: 'ac_blink',
        timeSec: 1.5,
        kind: 'blink',
        durationSec: 0.16,
        blinkEyeState: 'Tightly-Closed',
      },
    ],
  };

  // Speech window during gb_1 (0.96..1.45s) should use 'Wide-open'
  const speakingFrame = evaluateSceneFrame(
    scene,
    1.1,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );
  assert.equal(speakingFrame.expr.mouthMode, 'Wide-open');
  assert.equal(speakingFrame.expr.gx, 0);

  // Midpoint of blink accent (1.50..1.66 -> 1.58s) should pick Tightly-Closed in fluida style
  const blinkFrame = evaluateSceneFrame(
    scene,
    1.58,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );
  assert.equal(blinkFrame.expr.eyeR, 'Tightly-Closed');
  assert.equal(blinkFrame.expr.eyeL, 'Tightly-Closed');

  // Later in gb_2, gaze reaches gx = 10, gy = -4
  const afterTransitionFrame = evaluateSceneFrame(
    scene,
    2.8,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );
  assert.equal(afterTransitionFrame.expr.gx, 10);
  assert.equal(afterTransitionFrame.expr.gy, -4);

  // Check limited animation discrete blink honors blinkEyeState too
  const limitedScene: SceneProject = {
    ...scene,
    animationStyle: 'limitada',
    channelCadence: { ...scene.channelCadence, ojos: { cadence: 2, phase: 0 } },
  };
  const limitedBlink = evaluateSceneFrame(
    limitedScene,
    1.58,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );
  assert.equal(limitedBlink.expr.eyeR, 'Tightly-Closed');
});

test('Smirk audit: calm/curious stay Neutral, Smirk never cross-rotates into Teeth, and 4-letter Smirk stays inside Smirk', () => {
  const bundle = makeMorphologyBundle();
  const caps = bundle.capabilities;
  const charts = caps.mouthCharts;
  const used = new Set<string>(['Smirk', 'Neutral']);

  // Consecutive calm/curious beats stay on Neutral without flipping to Smirk
  assert.equal(pickContextualMouthChart(charts, 'calm', 'Neutral', used, 'Neutral'), 'Neutral');
  assert.equal(pickContextualMouthChart(charts, 'curious', 'Neutral', used, 'Neutral'), 'Neutral');
  // Playful/ironic never jump into Teeth
  assert.notEqual(pickContextualMouthChart(charts, 'playful', 'Neutral', used, 'Smirk'), 'teeth');
  assert.notEqual(pickContextualMouthChart(charts, 'ironic', 'Neutral', used, 'Smirk'), 'teeth');

  // Rest-mouth pairing keeps Smirk on Smirk and never pairs teeth with Smile-Teeth
  assert.equal(resolveMatchingRestMouthForChart('Smirk', caps, 'Smile-Teeth'), 'Smirk');
  assert.notEqual(resolveMatchingRestMouthForChart('teeth', caps, 'Smile-Teeth'), 'Smile-Teeth');

  // 4-letter Smirk chart (only A/D in bundle) resolves E/F/G/H within Mouth-Smirk instead of dropping to Neutral
  assert.equal(resolveMouthChartNodePath(bundle, 'Aren', 'Smirk', 'E'), 'Aren/Face/Mouth-Smirk/D');
  assert.equal(resolveMouthChartNodePath(bundle, 'Aren', 'Smirk', 'G'), 'Aren/Face/Mouth-Smirk/A');

  // Calm monologue starting at idx=0 must not force Beat 0 into Smirk
  const calmWords = [
    { id: 'w0', index: 0, text: 'Ayer', cleanText: 'ayer', isAmbientTag: false, isWhitespace: false, startSec: 0.1, endSec: 0.4, punctuation: '', phonemes: [] },
    { id: 'w1', index: 1, text: 'salí', cleanText: 'salí', isAmbientTag: false, isWhitespace: false, startSec: 0.4, endSec: 0.8, punctuation: '', phonemes: [] },
    { id: 'w2', index: 2, text: 'temprano.', cleanText: 'temprano', isAmbientTag: false, isWhitespace: false, startSec: 0.8, endSec: 1.3, punctuation: '.', phonemes: [] },
    { id: 'w3', index: 3, text: 'Luego', cleanText: 'luego', isAmbientTag: false, isWhitespace: false, startSec: 2.0, endSec: 2.4, punctuation: '', phonemes: [] },
    { id: 'w4', index: 4, text: 'volví.', cleanText: 'volví', isAmbientTag: false, isWhitespace: false, startSec: 2.4, endSec: 2.9, punctuation: '.', phonemes: [] },
  ];
  const calmTranscript: ParsedTranscript = {
    sourceFormat: 'elevenlabs_scribe',
    languageCode: 'es',
    durationSec: 3.2,
    words: calmWords,
    segments: [
      { id: 's0', speakerName: 'A', text: 'Ayer salí temprano.', startSec: 0.1, endSec: 1.3, wordIndices: [0, 1, 2] },
      { id: 's1', speakerName: 'A', text: 'Luego volví.', startSec: 2.0, endSec: 2.9, wordIndices: [3, 4] },
    ],
    phonemes: [],
  };
  const directedCalm = autoDirectSceneFromTranscript(calmTranscript, caps, DEFAULT_GESTURES);
  assert.ok(
    directedCalm.gestureBeats.every((gb) => (gb.overrides?.mouthChart ?? 'Neutral') !== 'Smirk'),
    `Expected calm monologue not to inject Smirk, got: ${directedCalm.gestureBeats.map((b) => b.overrides?.mouthChart).join(', ')}`
  );
});

