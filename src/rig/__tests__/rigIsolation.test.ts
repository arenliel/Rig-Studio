import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractForearmRuleKey,
  filterArmPosesForView,
  getArmPoseRuleKey,
  getSuggestedElbowOrder,
  resolveArmEffectiveRule,
  resolveForearmLinkRule,
} from '../armResolver';
import { DEFAULT_EXPRESSION } from '../defaultProfiles';
import {
  buildRigBundleFromRaw,
  createFlexibleRigDefinition,
  getCanonicalSlots,
  type RawLayerEntry,
} from '../rigLoader';
import { DEFAULT_GESTURES, type SceneProject } from '../sceneDirector';
import {
  buildAiContextPackage,
  normalizeDirectionForRig,
  validateSceneAgainstRig,
} from '../sceneSchema';
import { resolveOutlinerSlotMapping } from '../slotMapping';
import type { ExpressionState, RigAssetBundle, RigDefinition } from '../../types/rig';

const fakeImage = {} as unknown as HTMLCanvasElement;

function makeLayer(path: string, x = 100, y = 100, w = 80, h = 120, zIndex = 1): RawLayerEntry {
  const name = path.split('/').pop() || path;
  return { path, name, x, y, w, h, zIndex };
}

function buildTestBundle(
  extraLayers: string[] = [],
  defOverride?: Partial<RigDefinition>
): RigAssetBundle {
  const rawPaths = [
    'View-Front/Head-Base',
    'View-3Q/Head-Base',
    'Shared/Torso/Color',
    // Eyes & brows in Frontal and 3/4
    'Shared/Eye-Left/Open',
    'Shared/Eye-Right/Open',
    'Shared/Brow-Left/Neutral',
    'Shared/Brow-Right/Neutral',
    // Mouths
    'Shared/Mouth/Resting/Neutral',
    'Shared/Mouth/Chart-Neutral/A',
    // Left arm split (Under & Over)
    'Shared/Arm-Left-Under/Upper-Arm/0°',
    'Shared/Arm-Left-Under/Fore-Arm/Resting-Down-0°',
    'Shared/Arm-Left-Under/Fore-Arm/Palm-Up-45°',
    'Shared/Arm-Left-Over/Upper-Arm/0°',
    'Shared/Arm-Left-Over/Fore-Arm/Resting-Down-0°',
    // Right arm split (Under & Over)
    'Shared/Arm-Right-Under/Upper-Arm/0°',
    'Shared/Arm-Right-Under/Fore-Arm/Resting-Down-0°',
    'Shared/Arm-Right-Over/Upper-Arm/0°',
    'Shared/Arm-Right-Over/Fore-Arm/Palm-Up-45°',
    ...extraLayers,
  ];

  const rawLayers: Record<string, RawLayerEntry> = {};
  const rawImages: Record<string, HTMLImageElement | HTMLCanvasElement> = {};
  rawPaths.forEach((p, idx) => {
    rawLayers[p] = makeLayer(p, 100 + idx * 5, 100, 80, 120, idx + 1);
    rawImages[p] = fakeImage;
  });

  const rigDef = createFlexibleRigDefinition(
    'test_char',
    'Test Character',
    {
      eyesLeftFolder: 'Shared/Eye-Left',
      eyesRightFolder: 'Shared/Eye-Right',
      browsLeftFolder: 'Shared/Brow-Left',
      browsRightFolder: 'Shared/Brow-Right',
      mouthFolder: 'Shared/Mouth',
      armsLeftBehindFolder: 'Shared/Arm-Left-Under',
      armsLeftFrontFolder: 'Shared/Arm-Left-Over',
      armsRightBehindFolder: 'Shared/Arm-Right-Under',
      armsRightFrontFolder: 'Shared/Arm-Right-Over',
    },
    [],
    defOverride
  );

  const slotMap: Record<string, string> = {
    'Frt/Head-Base': 'View-Front/Head-Base',
    'Aren/Head-Base': 'View-3Q/Head-Base',
    'Body/Torso/Base': 'Shared/Torso/Color',
  };

  return buildRigBundleFromRaw(
    'test.psd',
    true,
    1200,
    1200,
    rawLayers,
    rawImages,
    slotMap,
    rigDef
  );
}

test('Tarea 1: modificar capa/regla del brazo derecho nunca reinicia ni altera la configuración del brazo izquierdo', () => {
  const initialBundle = buildTestBundle([
    'Shared/Arm-Right-Over/Full/Pose-Completa-Over',
  ]);

  const leftUnderRestPose = initialBundle.capabilities.armPosesLeft.find(
    (p) => p.pass === 'Behind' && p.isSplit && p.id.includes('Resting-Down-0°')
  );
  const rightFullOverPose = initialBundle.capabilities.armPosesRight.find(
    (p) => p.pass === 'Front' && !p.isSplit && p.id.includes('Pose-Completa-Over')
  );
  assert.ok(leftUnderRestPose, 'Debe existir pose split Resting Under en brazo izquierdo');
  assert.ok(rightFullOverPose, 'Debe existir pose Full Over en brazo derecho');

  // 1. En vista frontal, el usuario invierte el codo del brazo izquierdo (Under) y añade ajuste fino
  const leftPoseKey = getArmPoseRuleKey('Left', leftUnderRestPose.id);
  const updatedDefWithLeftConfig: RigDefinition = {
    ...initialBundle.rigDefinition,
    armRigConfig: {
      forearmLinks: {
        [leftPoseKey]: {
          upperArmPath: leftUnderRestPose.upperArmPath,
          elbowOrder: 'forearm_over_upper',
        },
      },
      forearmTransformsByView: {
        fr: {
          [leftPoseKey]: {
            offsetX: 14,
            offsetY: -9,
            rotDeg: 18,
          },
        },
      },
    },
  };

  // 2. Compartir Shared/Arm-Right-Under/Upper-Arm/0° como Pieza completa (Over) del derecho y reconstruir el rig
  const rightOverrideKey = rightFullOverPose.layerPaths[0];
  const defAfterRightShare: RigDefinition = {
    ...updatedDefWithLeftConfig,
    viewOverrides: {
      fr: {
        [rightOverrideKey]: {
          sourceRawPath: 'Shared/Arm-Right-Under/Upper-Arm/0°',
          sharedFromView: 'shared',
          isPngSwap: false,
        },
      },
    },
  };

  const rebuilt = buildRigBundleFromRaw(
    initialBundle.sourceName,
    initialBundle.isPsd,
    initialBundle.canvasWidth,
    initialBundle.canvasHeight,
    initialBundle.rawLayers,
    initialBundle.rawImages,
    initialBundle.slotMap,
    defAfterRightShare
  );

  // Verificar que el brazo derecho sí usa la capa compartida en Frt...
  assert.equal(
    rebuilt.nodes[`Frt/${rightOverrideKey}`]?.sourcePath,
    'Shared/Arm-Right-Under/Upper-Arm/0°'
  );

  // ...y que la configuración del brazo izquierdo (Under) permanece intacta
  const resolvedLeftRule = resolveArmEffectiveRule(
    rebuilt.rigDefinition,
    'fr',
    leftUnderRestPose.id,
    leftUnderRestPose.forearmPath,
    leftUnderRestPose.pass,
    false,
    false,
    leftUnderRestPose.upperArmPath,
    'Left',
    leftUnderRestPose.label
  );
  assert.equal(resolvedLeftRule.resolvedElbowOrder, 'forearm_over_upper');
  const resolvedLeftTransform = resolveForearmLinkRule(
    rebuilt.rigDefinition,
    'fr',
    extractForearmRuleKey(leftUnderRestPose.forearmPath, leftUnderRestPose.id),
    leftUnderRestPose.upperArmPath,
    {
      side: 'Left',
      armPoseId: leftUnderRestPose.id,
      forearmPath: leftUnderRestPose.forearmPath,
      label: leftUnderRestPose.label,
    }
  );
  assert.equal(resolvedLeftTransform.offsetX, 14);
  assert.equal(resolvedLeftTransform.offsetY, -9);
  assert.equal(resolvedLeftTransform.rotDeg, 18);
});

test('Tarea 1 (multi-parte): cambiar capa de ojo, ceja o boca en una parte no altera el lado opuesto ni otras poses', () => {
  const bundle = buildTestBundle([
    'Shared/Eye-Left/Wide-Open',
    'Shared/Brow-Left/Raised',
    'Shared/Mouth/Resting/Smile',
  ]);

  const defWithSwaps: RigDefinition = {
    ...bundle.rigDefinition,
    viewOverrides: {
      fr: {
        'Frt/Face/Eyes/Open/Left': {
          sourceRawPath: 'Shared/Eye-Left/Wide-Open',
          sharedFromView: 'shared',
          isPngSwap: false,
        },
        'Frt/Face/Eyebrows/Neutral/Left': {
          sourceRawPath: 'Shared/Brow-Left/Raised',
          sharedFromView: 'shared',
          isPngSwap: false,
        },
        'Frt/Face/Resting-Mouth/Neutral': {
          sourceRawPath: 'Shared/Mouth/Resting/Smile',
          sharedFromView: 'shared',
          isPngSwap: false,
        },
      },
    },
  };

  const rebuilt = buildRigBundleFromRaw(
    bundle.sourceName,
    bundle.isPsd,
    bundle.canvasWidth,
    bundle.canvasHeight,
    bundle.rawLayers,
    bundle.rawImages,
    bundle.slotMap,
    defWithSwaps
  );

  // Lado izquierdo / Neutral cambiado
  assert.equal(rebuilt.nodes['Frt/Face/Eyes/Open/Left']?.sourcePath, 'Shared/Eye-Left/Wide-Open');
  assert.equal(rebuilt.nodes['Frt/Face/Eyebrows/Neutral/Left']?.sourcePath, 'Shared/Brow-Left/Raised');
  assert.equal(rebuilt.nodes['Frt/Face/Resting-Mouth/Neutral']?.sourcePath, 'Shared/Mouth/Resting/Smile');

  // Lado derecho / otras poses/vistas permanecen intactos
  assert.equal(rebuilt.nodes['Frt/Face/Eyes/Open/Right']?.sourcePath, 'Shared/Eye-Right/Open');
  assert.equal(rebuilt.nodes['Aren/Face/Eyes/Open/Left']?.sourcePath, 'Shared/Eye-Left/Open');
  assert.equal(rebuilt.nodes['Frt/Face/Eyebrows/Neutral/Right']?.sourcePath, 'Shared/Brow-Right/Neutral');
  assert.equal(rebuilt.nodes['Aren/Face/Eyebrows/Neutral/Left']?.sourcePath, 'Shared/Brow-Left/Neutral');
  assert.equal(rebuilt.nodes['Frt/Face/Mouth-Neutral/A']?.sourcePath, 'Shared/Mouth/Chart-Neutral/A');
  assert.equal(rebuilt.nodes['Aren/Face/Resting-Mouth/Neutral']?.sourcePath, 'Shared/Mouth/Resting/Neutral');
});

test('Tarea 2: resolveOutlinerSlotMapping apunta a la pose seleccionada sin saltar silenciosamente a list[0]', () => {
  const bundle = buildTestBundle();
  const expr: ExpressionState = {
    ...DEFAULT_EXPRESSION,
    ang: 'q3',
    eyeL: 'Wide-Open' as ExpressionState['eyeL'],
    eyeR: 'Closed' as ExpressionState['eyeR'],
    browL: 'Furrowed' as ExpressionState['browL'],
    browR: 'Raised' as ExpressionState['browR'],
    mouthMode: 'rest',
    rest: 'Angry-Rest',
    armR: 'pose-inexistente',
    armL: 'pose-inexistente-izq',
  };

  const nearEye = resolveOutlinerSlotMapping('nearEye', bundle, expr, false);
  assert.equal(nearEye.overrideKey, 'Aren/Face/Eyes/Wide-Open/Left');
  assert.equal(bundle.nodes[nearEye.activeNodeKey], undefined);
  assert.match(nearEye.targetLabel, /Wide-Open/);

  const farEye = resolveOutlinerSlotMapping('farEye', bundle, expr, false);
  assert.equal(farEye.overrideKey, 'Aren/Face/Eyes/Closed/Right');
  assert.equal(bundle.nodes[farEye.activeNodeKey], undefined);

  const nearBrow = resolveOutlinerSlotMapping('nearBrow', bundle, expr, false);
  assert.equal(nearBrow.overrideKey, 'Aren/Face/Eyebrows/Furrowed/Left');
  assert.equal(bundle.nodes[nearBrow.activeNodeKey], undefined);

  const farBrow = resolveOutlinerSlotMapping('farBrow', bundle, expr, false);
  assert.equal(farBrow.overrideKey, 'Aren/Face/Eyebrows/Raised/Right');
  assert.equal(bundle.nodes[farBrow.activeNodeKey], undefined);

  const mouth = resolveOutlinerSlotMapping('faceGroup', bundle, expr, false);
  assert.equal(mouth.overrideKey, 'Aren/Face/Resting-Mouth/Angry-Rest');
  assert.equal(bundle.nodes[mouth.activeNodeKey], undefined);

  const armR = resolveOutlinerSlotMapping('armRight', bundle, expr, false);
  assert.equal(armR.overrideKey, 'Body/Right-Arm-Pose/pose-inexistente');
  assert.equal(bundle.nodes[armR.activeNodeKey], undefined);
});

test('Tarea 3: elimina piezas fijas predefinidas y Pieza completa solo existe si viene en el PSD, igual en frontal y 3/4', () => {
  const canonical = getCanonicalSlots();
  const internalPaths = canonical.map((s) => s.internalPath);
  for (const forbidden of ['90°-Out', '135°-Raised', 'Crossed-Arms']) {
    assert.equal(
      internalPaths.some((p) => p.includes(forbidden)),
      false,
      `No debe existir slot fijo ${forbidden}`
    );
  }

  // Sin Full/* en el PSD -> ninguna pose Pieza completa aparece en Frontal ni 3/4
  const bundleWithoutFull = buildTestBundle();
  assert.equal(
    filterArmPosesForView(bundleWithoutFull.capabilities, 'Left', 'fr').some((p) => !p.isSplit),
    false
  );
  assert.equal(
    filterArmPosesForView(bundleWithoutFull.capabilities, 'Left', 'q3').some((p) => !p.isSplit),
    false
  );

  // Con Full/* en Shared (o en ambas vistas) -> aparece tanto en Frontal como en 3/4
  const bundleWithFullBoth = buildRigBundleFromRaw(
    'full_both.psd',
    true,
    1200,
    1200,
    {
      'View-Front/Head-Base': makeLayer('View-Front/Head-Base'),
      'View-3Q/Head-Base': makeLayer('View-3Q/Head-Base'),
      'Shared/Torso/Color': makeLayer('Shared/Torso/Color'),
      'View-Front/Arm-Left-Over/Full/Saludo-Especial': makeLayer('View-Front/Arm-Left-Over/Full/Saludo-Especial'),
      'View-3Q/Arm-Left-Over/Full/Saludo-Especial': makeLayer('View-3Q/Arm-Left-Over/Full/Saludo-Especial'),
    },
    {
      'View-Front/Head-Base': fakeImage,
      'View-3Q/Head-Base': fakeImage,
      'Shared/Torso/Color': fakeImage,
      'View-Front/Arm-Left-Over/Full/Saludo-Especial': fakeImage,
      'View-3Q/Arm-Left-Over/Full/Saludo-Especial': fakeImage,
    },
    {
      'Frt/Head-Base': 'View-Front/Head-Base',
      'Aren/Head-Base': 'View-3Q/Head-Base',
      'Body/Torso/Base': 'Shared/Torso/Color',
    },
    createFlexibleRigDefinition(
      'full_both',
      'Full Both',
      {},
      [],
      {
        viewVariantFolders: {
          fr: { armsLeftFrontFolder: 'View-Front/Arm-Left-Over' },
          q3: { armsLeftFrontFolder: 'View-3Q/Arm-Left-Over' },
        },
      }
    )
  );

  const frLeft = filterArmPosesForView(bundleWithFullBoth.capabilities, 'Left', 'fr');
  const q3Left = filterArmPosesForView(bundleWithFullBoth.capabilities, 'Left', 'q3');
  assert.equal(frLeft.some((p) => p.id === 'ext:Front:Full/Saludo-Especial'), true);
  assert.equal(q3Left.some((p) => p.id === 'ext:Front:Full/Saludo-Especial'), true);
});

test('Tarea 4: vínculo y orden del codo se guardan una sola vez por pose; ajustes finos por vista y sugerencia por nombre', () => {
  assert.equal(
    getSuggestedElbowOrder('split:Behind:0°|Resting-Down-0°', 'Body/Left-Arm-Behind/Fore-Arm/Resting-Down-0°'),
    'upper_over_forearm'
  );
  assert.equal(
    getSuggestedElbowOrder('split:Front:0°|Palm-Up-45°', 'Body/Left-Arm-Front/Fore-Arm/Palm-Up-45°'),
    'forearm_over_upper'
  );

  const poseId = 'split:Front:0°|Palm-Up-45°';
  const poseRuleKey = getArmPoseRuleKey('Right', poseId);
  const rigDef = createFlexibleRigDefinition('t4', 'T4', {}, [], {
    armRigConfig: {
      forearmLinks: {
        [poseRuleKey]: {
          upperArmPath: 'Body/Right-Arm-Front/Upper-Arm/0°',
          elbowOrder: 'upper_over_forearm',
        },
      },
      forearmTransformsByView: {
        fr: {
          [poseRuleKey]: { offsetX: 12, offsetY: -4, rotDeg: 25 },
        },
        q3: {
          [poseRuleKey]: { offsetX: -6, offsetY: 8, rotDeg: -10 },
        },
      },
    },
  });

  const frRule = resolveForearmLinkRule(rigDef, 'fr', null, undefined, {
    side: 'Right',
    armPoseId: poseId,
  });
  const q3Rule = resolveForearmLinkRule(rigDef, 'q3', null, undefined, {
    side: 'Right',
    armPoseId: poseId,
  });

  // Vínculo y codo compartidos entre Frontal y 3/4 (1 vez por pose)
  assert.equal(frRule.upperArmPath, 'Body/Right-Arm-Front/Upper-Arm/0°');
  assert.equal(q3Rule.upperArmPath, 'Body/Right-Arm-Front/Upper-Arm/0°');
  assert.equal(frRule.elbowOrder, 'upper_over_forearm');
  assert.equal(q3Rule.elbowOrder, 'upper_over_forearm');

  // Ajustes finos independientes por vista
  assert.deepEqual(
    { offsetX: frRule.offsetX, offsetY: frRule.offsetY, rotDeg: frRule.rotDeg },
    { offsetX: 12, offsetY: -4, rotDeg: 25 }
  );
  assert.deepEqual(
    { offsetX: q3Rule.offsetX, offsetY: q3Rule.offsetY, rotDeg: q3Rule.rotDeg },
    { offsetX: -6, offsetY: 8, rotDeg: -10 }
  );
});

test('Tarea 5: combinaciones personalizadas de Upper-Arm + Forearm conservan reglas existentes', () => {
  const initial = buildTestBundle([
    'Shared/Arm-Left-Over/Fore-Arm/Palm-Up-75°',
  ]);
  const comboId = 'custom_arm:Left:Front:combo1';
  const existingLeftUnderKey = getArmPoseRuleKey('Left', 'split:Behind:0°|Resting-Down-0°');
  const comboKey = getArmPoseRuleKey('Left', comboId);

  const nextDef: RigDefinition = {
    ...initial.rigDefinition,
    customArmCombinations: [
      {
        id: comboId,
        side: 'Left',
        pass: 'Front',
        label: '0° + Palm-Up-75°',
        upperArmPath: 'Body/Left-Arm-Front/Upper-Arm/0°',
        forearmPath: 'Body/Left-Arm-Front/Fore-Arm/Palm-Up-75°',
        isPngCustom: false,
      },
    ],
    armRigConfig: {
      forearmLinks: {
        [existingLeftUnderKey]: {
          upperArmPath: 'Body/Left-Arm-Behind/Upper-Arm/0°',
          elbowOrder: 'forearm_over_upper',
        },
        [comboKey]: {
          upperArmPath: 'Body/Left-Arm-Front/Upper-Arm/0°',
          elbowOrder: 'upper_over_forearm',
        },
      },
      forearmTransformsByView: {
        fr: {
          [existingLeftUnderKey]: { offsetX: 9, offsetY: 3, rotDeg: 11 },
        },
      },
    },
  };

  const rebuilt = buildRigBundleFromRaw(
    initial.sourceName,
    initial.isPsd,
    initial.canvasWidth,
    initial.canvasHeight,
    initial.rawLayers,
    initial.rawImages,
    initial.slotMap,
    nextDef
  );

  const comboPose = rebuilt.capabilities.armPosesLeft.find((p) => p.id === comboId);
  assert.ok(comboPose, 'La combinación personalizada debe registrarse en armPosesLeft');
  assert.equal(comboPose.isSplit, true);
  assert.equal(comboPose.upperArmPath, 'Body/Left-Arm-Front/Upper-Arm/0°');
  assert.equal(comboPose.forearmPath, 'Body/Left-Arm-Front/Fore-Arm/Palm-Up-75°');

  const resolvedCombo = resolveForearmLinkRule(rebuilt.rigDefinition, 'q3', null, undefined, {
    side: 'Left',
    armPoseId: comboId,
  });
  assert.equal(resolvedCombo.elbowOrder, 'upper_over_forearm');

  const preservedExisting = resolveForearmLinkRule(rebuilt.rigDefinition, 'fr', null, undefined, {
    side: 'Left',
    armPoseId: 'split:Behind:0°|Resting-Down-0°',
  });
  assert.equal(preservedExisting.elbowOrder, 'forearm_over_upper');
  assert.equal(preservedExisting.offsetX, 9);
});

test('Tarea 7: la IA recibe combinaciones resueltas y no puede alterar antebrazos ni reglas de codo', () => {
  const initial = buildTestBundle(['Shared/Arm-Left-Over/Fore-Arm/Palm-Up-75°']);
  const comboId = 'custom_arm:Left:Front:combo_ia';
  const comboKey = getArmPoseRuleKey('Left', comboId);
  const nextDef: RigDefinition = {
    ...initial.rigDefinition,
    customArmCombinations: [
      {
        id: comboId,
        side: 'Left',
        pass: 'Front',
        label: '0° + Palm-Up-75°',
        upperArmPath: 'Body/Left-Arm-Front/Upper-Arm/0°',
        forearmPath: 'Body/Left-Arm-Front/Fore-Arm/Palm-Up-75°',
        isPngCustom: false,
      },
    ],
    armRigConfig: {
      forearmLinks: {
        [comboKey]: {
          upperArmPath: 'Body/Left-Arm-Front/Upper-Arm/0°',
          elbowOrder: 'upper_over_forearm',
        },
      },
    },
  };
  const bundle = buildRigBundleFromRaw(
    initial.sourceName,
    initial.isPsd,
    initial.canvasWidth,
    initial.canvasHeight,
    initial.rawLayers,
    initial.rawImages,
    initial.slotMap,
    nextDef
  );

  const mockScene: SceneProject = {
    version: '1.0.0',
    name: 'Test IA',
    fps: 24,
    durationSec: 4,
    audioName: null,
    transcriptName: null,
    transcript: null,
    viewBeats: [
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
    ],
    gestureBeats: [
      {
        id: 'gb_0',
        startSec: 0,
        endSec: 4,
        gestureId: DEFAULT_GESTURES[0].id,
      },
    ],
    accents: [],
    enableAutoBlink: true,
    enableHeadBob: true,
    enableHairLag: true,
    enableSquashStretch: true,
  };

  const pkg = buildAiContextPackage(mockScene, bundle, DEFAULT_GESTURES, true);
  const exposedCombo = pkg.rigCapabilities.armPosesLeft.find((p) => p.id === comboId);
  assert.ok(exposedCombo, 'La combinación personalizada debe entregarse a la IA como pose resuelta');
  assert.equal(exposedCombo.isCustomCombination, true);
  assert.ok(
    pkg.rules.some((r) => r.includes('NUNCA elijas el ángulo del brazo superior')),
    'Las reglas deben prohibir explícitamente modificar codo, Over/Under o antebrazo'
  );
  assert.ok(
    pkg.armDepthRulesSummary.some((r) => r.target === comboKey && r.rule.includes('Upper > Forearm')),
    'armDepthRulesSummary debe reflejar el vínculo fijo de Estudio'
  );

  const candidateWithForearmMove = {
    durationSec: 4,
    viewBeats: mockScene.viewBeats,
    gestureBeats: [
      {
        id: 'gb_ai_0',
        startSec: 0,
        endSec: 4,
        gestureId: DEFAULT_GESTURES[0].id,
        overrides: {
          armL: comboId,
          forearmRotL: 42,
        },
      },
    ],
    accents: [],
  };

  const validation = validateSceneAgainstRig(
    candidateWithForearmMove,
    bundle,
    DEFAULT_GESTURES,
    4
  );
  assert.ok(
    validation.warnings.some((w) => w.code === 'forbidden_forearm_transform'),
    'validateSceneAgainstRig debe advertir si una IA intenta rotar el antebrazo'
  );

  const normalized = normalizeDirectionForRig(
    candidateWithForearmMove,
    bundle,
    DEFAULT_GESTURES,
    4
  );
  assert.equal(normalized.gestureBeats[0]?.overrides?.armL, comboId);
  assert.equal(
    normalized.gestureBeats[0]?.overrides?.forearmRotL,
    undefined,
    'normalizeDirectionForRig debe eliminar forearmRotL de overrides de IA'
  );
});

