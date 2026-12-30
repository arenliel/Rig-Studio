import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import { createNeutralPoseProfile } from '../defaultProfiles';
import { DEFAULT_ANIMATED_GESTURES } from '../animatedGestures';
import {
  buildCharacterArchiveBytes,
  buildProjectArchiveBytes,
  detectArchiveFormat,
  parseCharacterArchiveInput,
  parseProjectArchiveInput,
  resolveAnimatedGesturesForImportMode,
  resolveLibraryForImportMode,
} from '../projectArchive';
import { classifyEmptyPsdError, collectAssignedRawPaths } from '../psdImporter';
import { buildOfficialPsdTemplateDocument } from '../psdTemplateGenerator';
import {
  buildRigBundleFromRaw,
  createFlexibleRigDefinition,
  type RawLayerEntry,
} from '../rigLoader';
import {
  auditSceneAnimatedGestures,
  createDefaultSceneProject,
  DEFAULT_GESTURES,
  evaluateSceneFrame,
  type GestureAction,
  type SceneProject,
} from '../sceneDirector';
import { buildSceneExportJson } from '../sceneExport';
import { buildAiContextPackage, validateSceneAgainstRig } from '../sceneSchema';
import type { AnimatedGesturePreset } from '../../types/rig';

const fakeImage = {} as unknown as HTMLCanvasElement;

function makeLayer(path: string, x = 100, y = 100, w = 80, h = 120, zIndex = 1): RawLayerEntry {
  const name = path.split('/').pop() || path;
  return { path, name, x, y, w, h, zIndex };
}

test('PSD Importer: collectAssignedRawPaths elimina falsos "Sin asignar" en hermanas, vistas 3Q, cuello compartido y Ref-*', () => {
  const rawPaths = [
    // Triplete Head-Base en View-Front (solo Color está en slotMap; Shadow y Line los monta attachTripletSiblings)
    'View-Front/Head/Color',
    'View-Front/Head/Shadow',
    'View-Front/Head/Line',
    'View-3Q/Head/Color',
    // Eye-Far auto-detectado en View-3Q (fuera de variantFolders compartido)
    'View-3Q/Eye-Far/Open',
    'View-3Q/Brow-Far/Neutral',
    // Shared/Eye-Left y Mouth en variantFolders
    'Shared/Eye-Left/Open',
    'Shared/Brow-Left/Neutral',
    'Shared/Mouth/Resting/Neutral',
    'Shared/Mouth/Chart-Neutral/A',
    // Cuello compartido heredado automáticamente (nueva estructura Neck/Base)
    'Shared/Neck/Base/Color',
    'Shared/Neck/Base/Shadow',
    'Shared/Neck/Base/Line',
    // Locator Ref-* de View-3Q
    'View-3Q/Ref-Mouth',
    // Brazos y combinación personalizada
    'Shared/Arm-Left-Over/Upper-Arm/0°',
    'Shared/Arm-Left-Over/Fore-Arm/Palm-Up-75°',
    // Única capa genuinamente huérfana
    'Extras/Boceto-Sin-Usar',
  ];

  const rawLayers: Record<string, RawLayerEntry> = {};
  const rawImages: Record<string, HTMLImageElement | HTMLCanvasElement> = {};
  rawPaths.forEach((p, i) => {
    rawLayers[p] = makeLayer(p, 100, 100, 64, 64, i + 1);
    rawImages[p] = fakeImage;
  });

  const rigDef = createFlexibleRigDefinition(
    'psd_diag_test',
    'Diag Test',
    {
      eyesLeftFolder: 'Shared/Eye-Left',
      browsLeftFolder: 'Shared/Brow-Left',
      mouthFolder: 'Shared/Mouth',
      armsLeftFrontFolder: 'Shared/Arm-Left-Over',
    },
    []
  );

  const bundle = buildRigBundleFromRaw(
    'diag_test.psd',
    true,
    1200,
    1200,
    rawLayers,
    rawImages,
    {
      'Frt/Head-Base': 'View-Front/Head/Color',
      'Aren/Head-Base': 'View-3Q/Head/Color',
    },
    rigDef
  );

  const assigned = collectAssignedRawPaths(bundle);
  const unassigned = rawPaths.filter((p) => !assigned.has(p));

  assert.equal(assigned.has('View-Front/Head/Shadow'), true, 'Shadow hermana debe estar asignada');
  assert.equal(assigned.has('View-Front/Head/Line'), true, 'Line hermana debe estar asignada');
  assert.equal(assigned.has('View-3Q/Eye-Far/Open'), true, 'Eye-Far de 3Q debe estar asignado');
  assert.equal(assigned.has('View-3Q/Brow-Far/Neutral'), true, 'Brow-Far de 3Q debe estar asignado');
  assert.equal(assigned.has('Shared/Neck/Base/Shadow'), true, 'Cuello Shadow compartido debe estar asignado');
  assert.equal(assigned.has('Shared/Neck/Base/Line'), true, 'Cuello Line compartido debe estar asignado');
  assert.equal(assigned.has('View-3Q/Ref-Mouth'), true, 'Ref-* locator debe considerarse asignado');
  assert.deepEqual(unassigned, ['Extras/Boceto-Sin-Usar']);
});

test('PSD Importer: classifyEmptyPsdError distingue la plantilla oficial vacía de otros PSD sin píxeles', () => {
  const officialTemplate = buildOfficialPsdTemplateDocument();
  const templateMsg = classifyEmptyPsdError(officialTemplate.children);
  assert.match(templateMsg, /plantilla oficial/i);
  assert.match(templateMsg, /0 píxeles dibujados/i);

  const genericEmptyMsg = classifyEmptyPsdError([
    { name: 'FondoVector' },
    { name: 'ObjetoInteligente' },
  ]);
  assert.match(genericEmptyMsg, /2 capas o carpetas/i);
  assert.match(genericEmptyMsg, /Maximizar compatibilidad/i);

  const completelyEmptyMsg = classifyEmptyPsdError([]);
  assert.match(completelyEmptyMsg, /vacío/i);
});

test('Proyecto portátil (.rigproj.zip): exporta e importa personaje, escena, transcripción, biblioteca y medios sin pérdida', async () => {
  const fakePngA = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
  const fakePngB = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 4, 5, 6]);
  const fakeBg = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 7, 8, 9]);
  const fakeAudio = new Uint8Array([73, 68, 51, 3, 0, 0, 0, 0, 10, 20]);

  const rawLayers: Record<string, RawLayerEntry> = {
    'View-Front/Head-Base': makeLayer('View-Front/Head-Base', 100, 80, 200, 220, 1),
    'Shared/Torso/Color': makeLayer('Shared/Torso/Color', 90, 300, 220, 300, 2),
  };

  const rigDef = createFlexibleRigDefinition('char_orig', 'Aren Test', {}, []);
  const profile = createNeutralPoseProfile('Aren Test');

  const customExpr: GestureAction = {
    ...DEFAULT_GESTURES[0],
    id: 'custom_furious_1',
    name: 'Furia Escena',
    isBuiltIn: false,
    patch: {
      ...DEFAULT_GESTURES[0].patch,
      headYaw: -0.35,
      mouthChart: 'Smirk',
      restMouth: 'Smirk',
    },
  };

  const scene: SceneProject = {
    ...createDefaultSceneProject(),
    name: 'Escena Pilot 01',
    durationSec: 8.5,
    audioName: 'linea_voz.mp3',
    transcriptName: 'linea_voz.json',
    transcript: {
      sourceFormat: 'plain_text',
      languageCode: 'es',
      durationSec: 8.5,
      segments: [
        {
          id: 'seg_0',
          text: 'Hola mundo',
          startSec: 0.2,
          endSec: 1.2,
          speakerName: 'Aren',
          wordIndices: [0, 1],
        },
      ],
      words: [
        {
          id: 'w_0',
          index: 0,
          text: 'Hola',
          cleanText: 'hola',
          isAmbientTag: false,
          isWhitespace: false,
          startSec: 0.2,
          endSec: 0.6,
          punctuation: '',
          phonemes: [
            { id: 'ph_0', wordIndex: 0, v: 'C', txt: 'o', startSec: 0.2, endSec: 0.4 },
            { id: 'ph_1', wordIndex: 0, v: 'A', txt: 'a', startSec: 0.4, endSec: 0.6 },
          ],
        },
        {
          id: 'w_1',
          index: 1,
          text: 'mundo',
          cleanText: 'mundo',
          isAmbientTag: false,
          isWhitespace: false,
          startSec: 0.65,
          endSec: 1.2,
          punctuation: '',
          phonemes: [],
        },
      ],
      phonemes: [
        { id: 'ph_0', wordIndex: 0, v: 'C', txt: 'o', startSec: 0.2, endSec: 0.4 },
        { id: 'ph_1', wordIndex: 0, v: 'A', txt: 'a', startSec: 0.4, endSec: 0.6 },
      ],
    },
    gestureBeats: [
      { id: 'gb_0', startSec: 0, endSec: 8.5, gestureId: 'custom_furious_1' },
    ],
    pinnedCastIds: ['custom_furious_1'],
  };

  const built = await buildProjectArchiveBytes({
    characters: [
      {
        id: 'char_orig',
        name: 'Aren Test',
        sourceName: 'aren.psd',
        updatedAt: '2026-12-19T10:00:00.000Z',
        canvasWidth: 1274,
        canvasHeight: 1274,
        rawLayers,
        layerBlobs: {
          'View-Front/Head-Base': fakePngA,
          'Shared/Torso/Color': fakePngB,
        },
        slotMap: {
          'Frt/Head-Base': 'View-Front/Head-Base',
          'Body/Torso/Base': 'Shared/Torso/Color',
        },
        rigDefinition: rigDef,
        profile,
      },
      {
        id: 'char_second',
        name: 'Luna Coestrella',
        sourceName: 'luna.psd',
        updatedAt: '2026-12-19T11:00:00.000Z',
        canvasWidth: 1000,
        canvasHeight: 1400,
        rawLayers: {
          'View-Front/Head-Base': makeLayer('View-Front/Head-Base'),
        },
        layerBlobs: {
          'View-Front/Head-Base': fakePngB,
        },
        slotMap: {
          'Frt/Head-Base': 'View-Front/Head-Base',
        },
        rigDefinition: createFlexibleRigDefinition('char_second', 'Luna Coestrella'),
        profile: createNeutralPoseProfile('Luna Coestrella'),
      },
    ],
    activeCharacterId: 'char_orig',
    scene,
    expressionLibrary: [...DEFAULT_GESTURES, customExpr],
    backgroundImage: { data: fakeBg, mimeType: 'image/png' },
    audio: { data: fakeAudio, mimeType: 'audio/mpeg' },
  });

  assert.match(built.filename, /^Aren_Test_Escena_Pilot_01_.*\.rigproj\.zip$/);
  assert.equal(built.characterCount, 2);
  assert.equal(built.spriteCount, 3);
  assert.equal(built.includesBackground, true);
  assert.equal(built.includesAudio, true);

  assert.equal(await detectArchiveFormat(built.bytes), 'project');
  const parsed = await parseProjectArchiveInput(built.bytes);
  assert.equal(parsed.summary.characterCount, 2);
  assert.deepEqual(parsed.summary.characterNames, ['Aren Test', 'Luna Coestrella']);
  assert.equal(parsed.summary.characterName, 'Aren Test');
  assert.equal(parsed.summary.spriteCount, 3);
  assert.equal(parsed.summary.sceneName, 'Escena Pilot 01');
  assert.equal(parsed.summary.hasTranscript, true);
  assert.equal(parsed.summary.transcriptWordCount, 2);
  assert.equal(parsed.summary.customExpressionCount, 1);
  assert.equal(parsed.summary.hasBackgroundImage, true);
  assert.equal(parsed.summary.hasAudio, true);
  assert.deepEqual(parsed.characterSpritesById['char_orig']['View-Front/Head-Base'], fakePngA);
  assert.deepEqual(parsed.characterSpritesById['char_orig']['Shared/Torso/Color'], fakePngB);
  assert.deepEqual(parsed.characterSpritesById['char_second']['View-Front/Head-Base'], fakePngB);
  assert.deepEqual(parsed.backgroundImageData, fakeBg);
  assert.deepEqual(parsed.audioData, fakeAudio);
  assert.equal(parsed.manifest.scene.transcript?.words.length, 2);

  // Conflicto: Crear copia nueva fusiona expresiones personalizadas y remapea IDs si colisionan
  const existingCustomCollision: GestureAction = {
    ...customExpr,
    name: 'Versión local previa',
    patch: { ...customExpr.patch, headYaw: 0.4 },
  };
  const copyResolution = resolveLibraryForImportMode(
    'create_copy',
    [...DEFAULT_GESTURES, existingCustomCollision],
    parsed.manifest.expressionLibrary,
    parsed.manifest.scene
  );
  const preservedLocal = copyResolution.nextLibrary.find((g) => g.id === 'custom_furious_1');
  const importedVariant = copyResolution.nextLibrary.find((g) => g.id === 'custom_furious_1_imp');
  assert.equal(preservedLocal?.name, 'Versión local previa');
  assert.ok(importedVariant, 'Debe crear una variante importada sin sobrescribir la existente');
  assert.equal(copyResolution.nextScene.gestureBeats[0]?.gestureId, 'custom_furious_1_imp');
  assert.deepEqual(copyResolution.nextScene.pinnedCastIds, ['custom_furious_1_imp']);

  // Conflicto: Actualizar actual reemplaza la biblioteca con la importada
  const overwriteResolution = resolveLibraryForImportMode(
    'update_current',
    [...DEFAULT_GESTURES, existingCustomCollision],
    parsed.manifest.expressionLibrary,
    parsed.manifest.scene
  );
  assert.equal(
    overwriteResolution.nextLibrary.find((g) => g.id === 'custom_furious_1')?.name,
    'Furia Escena'
  );
});

test('Proyecto portátil: rechaza archivos ZIP sin project.json con error legible', async () => {
  const invalidZip = new JSZip();
  invalidZip.file('otra_cosa.txt', 'hola');
  const bytes = await invalidZip.generateAsync({ type: 'uint8array' });

  await assert.rejects(
    () => parseProjectArchiveInput(bytes),
    /no contiene "project\.json"/i
  );
});

test('Gestos animados propios: persistencia en .rigproj.zip, .scene.json, paquete IA y avisos cuando faltan', async () => {
  const rigDef = createFlexibleRigDefinition('char_ag_test', 'Aren Anim');
  const profile = createNeutralPoseProfile('Aren Anim');
  const rawLayers: Record<string, RawLayerEntry> = {
    'View-Front/Head/Color': makeLayer('View-Front/Head/Color'),
    'Shared/Torso/Color': makeLayer('Shared/Torso/Color'),
  };
  const bundle = buildRigBundleFromRaw(
    'aren_anim.psd',
    true,
    1274,
    1274,
    rawLayers,
    {
      'View-Front/Head/Color': fakeImage,
      'Shared/Torso/Color': fakeImage,
    },
    {
      'Frt/Head-Base': 'View-Front/Head/Color',
      'Body/Torso/Base': 'Shared/Torso/Color',
    },
    rigDef
  );

  const customAg: AnimatedGesturePreset = {
    id: 'ag_propio_salto',
    name: 'Salto Propio',
    category: 'Personalizado',
    description: 'Acción animada creada por el usuario',
    isBuiltIn: false,
    channels: ['headBody'],
    mouthMode: 'none',
    exitMode: 'return_to_base',
    loopable: false,
    defaultRepeats: 1,
    keyframes: [
      { id: 'kf_1', label: 'Impulso', durationFrames: 4, transition: 'smear', bodyDy: -10, headDy: -12 },
      { id: 'kf_2', label: 'Cierre', durationFrames: 4, transition: 'cut', bodyDy: 0, headDy: 0 },
    ],
  };

  const scene: SceneProject = {
    ...createDefaultSceneProject(),
    name: 'Escena Con Acción Propia',
    durationSec: 4,
    accents: [
      {
        id: 'ac_custom_1',
        timeSec: 0.5,
        kind: 'animated_gesture',
        gesturePresetId: 'ag_propio_salto',
        repeatCount: 1,
        durationSec: 0.35,
      },
    ],
  };

  // 1. Round-trip .rigproj.zip con customAnimatedGestures + remapeo en colisión create_copy
  const built = await buildProjectArchiveBytes({
    characters: [],
    scene,
    expressionLibrary: DEFAULT_GESTURES,
    customAnimatedGestures: [customAg],
  });
  const parsed = await parseProjectArchiveInput(built.bytes);
  assert.equal(parsed.summary.customAnimatedGestureCount, 1);
  assert.equal(parsed.manifest.customAnimatedGestures?.[0]?.id, 'ag_propio_salto');

  const conflictingLocal: AnimatedGesturePreset = {
    ...customAg,
    name: 'Salto Local Distinto',
    keyframes: [{ id: 'kf_local', label: 'Local', durationFrames: 6, transition: 'hold', headDy: 5 }],
  };
  const copyRes = resolveAnimatedGesturesForImportMode(
    'create_copy',
    [...DEFAULT_ANIMATED_GESTURES, conflictingLocal],
    parsed.manifest.customAnimatedGestures,
    parsed.manifest.scene
  );
  assert.ok(copyRes.nextAnimatedLibrary.some((g) => g.id === 'ag_propio_salto_imp'));
  assert.equal(copyRes.nextScene.accents[0]?.gesturePresetId, 'ag_propio_salto_imp');

  // 2. .scene.json y paquete IA incluyen el gesto propio
  const allAnimated = [...DEFAULT_ANIMATED_GESTURES, customAg];
  const exportedJson = buildSceneExportJson(scene, bundle, DEFAULT_GESTURES, allAnimated);
  assert.equal(exportedJson.animatedGestureLibrary.length, 1);
  assert.equal(exportedJson.animatedGestureLibrary[0]?.id, 'ag_propio_salto');

  const aiPkg = buildAiContextPackage(scene, bundle, DEFAULT_GESTURES, true, allAnimated);
  assert.ok(aiPkg.animatedGesturesCatalog.some((a) => a.id === 'ag_propio_salto'));

  // 3. Si el gesto propio NO existe en otro navegador, NO falla en silencio: avisa explícitamente
  const evalMissing = evaluateSceneFrame(
    scene,
    0.58,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition,
    DEFAULT_ANIMATED_GESTURES
  );
  assert.deepEqual(evalMissing.missingAnimatedGestureIds, ['ag_propio_salto']);
  assert.match(evalMissing.transitionNote, /Acción no encontrada: ag_propio_salto/);

  const audit = auditSceneAnimatedGestures(scene, bundle.capabilities, DEFAULT_ANIMATED_GESTURES);
  assert.equal(audit.length, 1);
  assert.equal(audit[0]?.reason, 'missing');

  const reportMissing = validateSceneAgainstRig(
    scene,
    bundle,
    DEFAULT_GESTURES,
    scene.durationSec,
    DEFAULT_ANIMATED_GESTURES
  );
  assert.ok(reportMissing.warnings.some((w) => w.code === 'missing_animated_gesture'));

  // Y si sí se pasa (por ej. restaurado o en sceneAnimatedGestures), no hay error ni advertencia
  const reportOk = validateSceneAgainstRig(
    scene,
    bundle,
    DEFAULT_GESTURES,
    scene.durationSec,
    allAnimated
  );
  assert.equal(reportOk.warnings.some((w) => w.code === 'missing_animated_gesture'), false);
  void profile;
});

test('Proyecto portátil (.rigproj.zip): conserva guías personalizadas, poses de ficha, notas IA y audio', async () => {
  const rigDef = createFlexibleRigDefinition('char_guides_test', 'Aren Guías', {}, []);
  rigDef.bodyPoses = [
    {
      id: 'bp_custom_hero',
      name: 'Postura Heroica',
      category: 'open',
      armR: '01_Down',
      armL: '02_Hip',
      allowedViews: ['fr', 'q3'],
      aiUsageHint: 'Postura confiada para escena',
    },
  ];
  rigDef.variantAiNotes = {
    mouthCharts: {
      Smirk: 'Solo para ironía leve.',
    },
  };
  const profile = createNeutralPoseProfile('Aren Guías');
  const fakePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
  const fakeWav = new Uint8Array([82, 73, 70, 70, 36, 0, 0, 0, 87, 65, 86, 69]);
  const scene: SceneProject = {
    ...createDefaultSceneProject(),
    name: 'Escena Completa',
    durationSec: 6,
    audioName: 'dialogo_largo.wav',
  };

  const built = await buildProjectArchiveBytes({
    characters: [
      {
        id: 'char_guides_test',
        name: 'Aren Guías',
        sourceName: 'aren_guias.psd',
        updatedAt: '2026-12-24T10:00:00.000Z',
        canvasWidth: 1200,
        canvasHeight: 1600,
        rawLayers: {
          'View-Front/Head-Base': makeLayer('View-Front/Head-Base', 100, 80, 200, 220, 1),
        },
        layerBlobs: {
          'View-Front/Head-Base': fakePng,
        },
        slotMap: {
          'Frt/Head-Base': 'View-Front/Head-Base',
        },
        rigDefinition: rigDef,
        profile,
      },
    ],
    activeCharacterId: 'char_guides_test',
    scene,
    expressionLibrary: DEFAULT_GESTURES,
    customAnimatedGestures: [],
    studioGuides: {
      visible: true,
      overridesByView: {
        q3: { crown: 112.5, eyes: 245, chin: 390 },
        fr: { crown: 110 },
      },
    },
    audio: { data: fakeWav, mimeType: 'audio/wav' },
  });

  assert.equal(built.includesAudio, true);
  assert.equal(built.includesCustomGuides, true);

  const parsed = await parseProjectArchiveInput(built.bytes);
  assert.equal(parsed.summary.hasAudio, true);
  assert.equal(parsed.summary.hasCustomGuides, true);
  assert.equal(parsed.manifest.studioGuides?.visible, true);
  assert.deepEqual(parsed.manifest.studioGuides?.overridesByView, {
    q3: { crown: 112.5, eyes: 245, chin: 390 },
    fr: { crown: 110 },
  });
  assert.equal(parsed.manifest.characters[0]?.rigDefinition.bodyPoses?.[0]?.id, 'bp_custom_hero');
  assert.equal(
    parsed.manifest.characters[0]?.rigDefinition.variantAiNotes?.mouthCharts?.Smirk,
    'Solo para ironía leve.'
  );
  assert.deepEqual(parsed.audioData, fakeWav);
  assert.equal(parsed.manifest.media?.audioName, 'dialogo_largo.wav');
});

test('Personaje independiente (.rigchar.zip): round-trip sin escena ni audio y autodetección de formato', async () => {
  const rigDef = createFlexibleRigDefinition('char_solo', 'Aren Solo');
  const profile = createNeutralPoseProfile('Aren Solo');
  const fakePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 7, 8, 9]);

  const built = await buildCharacterArchiveBytes({
    character: {
      id: 'char_solo',
      name: 'Aren Solo',
      sourceName: 'aren_solo.psd',
      updatedAt: '2026-12-29T18:00:00.000Z',
      canvasWidth: 1080,
      canvasHeight: 1440,
      rawLayers: {
        'View-Front/Head-Base': makeLayer('View-Front/Head-Base', 100, 80, 200, 220, 1),
      },
      layerBlobs: {
        'View-Front/Head-Base': fakePng,
      },
      slotMap: {
        'Frt/Head-Base': 'View-Front/Head-Base',
      },
      rigDefinition: rigDef,
      profile,
    },
    studioGuides: {
      visible: true,
      overridesByView: {
        fr: { crown: 98, chin: 360 },
      },
    },
  });

  assert.match(built.filename, /^Aren_Solo_.*\.rigchar\.zip$/);
  assert.equal(built.spriteCount, 1);
  assert.equal(built.includesCustomGuides, true);
  assert.equal(await detectArchiveFormat(built.bytes), 'character');

  const parsed = await parseCharacterArchiveInput(built.bytes);
  assert.equal(parsed.summary.characterName, 'Aren Solo');
  assert.equal(parsed.summary.canvasWidth, 1080);
  assert.equal(parsed.summary.canvasHeight, 1440);
  assert.equal(parsed.summary.spriteCount, 1);
  assert.equal(parsed.summary.hasCustomGuides, true);
  assert.deepEqual(parsed.spriteData['View-Front/Head-Base'], fakePng);
  assert.deepEqual(parsed.manifest.studioGuides?.overridesByView, {
    fr: { crown: 98, chin: 360 },
  });
});
