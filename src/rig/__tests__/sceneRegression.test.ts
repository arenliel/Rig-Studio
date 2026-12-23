import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BASE_SCENE_FPS,
  evaluateDiscreteBlinkState,
  evaluateSteppedBreathing,
} from '../limitedAnimation';
import {
  buildRigBundleFromRaw,
  createFlexibleRigDefinition,
  type RawLayerEntry,
} from '../rigLoader';
import {
  createDefaultSceneProject,
  DEFAULT_GESTURES,
  evaluateSceneFrame,
  type SceneProject,
} from '../sceneDirector';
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

function makeRegressionBundle(): RigAssetBundle {
  const rawPaths = [
    'View-Front/Head-Base',
    'View-3Q/Head-Base',
    'Shared/Torso/Color',
    'Shared/Eye-Left/Open',
    'Shared/Eye-Left/Upper-Closed',
    'Shared/Eye-Left/Closed',
    'Shared/Eye-Right/Open',
    'Shared/Eye-Right/Upper-Closed',
    'Shared/Eye-Right/Closed',
    'Shared/Brow-Left/Neutral',
    'Shared/Brow-Left/Raised',
    'Shared/Brow-Left/Downward',
    'Shared/Brow-Right/Neutral',
    'Shared/Brow-Right/Raised',
    'Shared/Brow-Right/Downward',
    'Shared/Mouth/Resting/Neutral',
    'Shared/Mouth/Chart-Neutral/A',
    'Shared/Mouth/Chart-Neutral/B',
    'Shared/Mouth/Chart-Neutral/C',
    'Shared/Arm-Right-Behind/0deg Rest',
    'Shared/Arm-Left-Front/0deg Rest',
  ];
  const rawLayers: Record<string, RawLayerEntry> = {};
  const images: Record<string, HTMLCanvasElement> = {};
  rawPaths.forEach((p, idx) => {
    rawLayers[p] = makeLayer(p, idx + 1);
    images[p] = fakeImage;
  });

  const def = createFlexibleRigDefinition('reg_rig', 'RegressionRig', {
    eyesLeftFolder: 'Shared/Eye-Left',
    eyesRightFolder: 'Shared/Eye-Right',
    browsLeftFolder: 'Shared/Brow-Left',
    browsRightFolder: 'Shared/Brow-Right',
    mouthFolder: 'Shared/Mouth',
  });
  const bundle = buildRigBundleFromRaw(
    'reg_rig.psd',
    true,
    1024,
    1024,
    rawLayers,
    images,
    {
      'Frt/Head-Base': 'View-Front/Head-Base',
      'Aren/Head-Base': 'View-3Q/Head-Base',
      'Body/Torso/Base': 'Shared/Torso/Color',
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

function makeScene(overrides?: Partial<SceneProject>): SceneProject {
  const base = createDefaultSceneProject();
  return {
    ...base,
    durationSec: 4,
    enableAutoBlink: false,
    enableHeadBob: false,
    enableHairLag: true,
    enableSquashStretch: true,
    viewBeats: [
      {
        id: 'vb1',
        startSec: 0,
        endSec: 4,
        ang: 'q3',
        flipX: false,
        framing: 'bust',
        zoomMode: 'none',
        cameraMotion: 'static',
        transition: 'cut',
        transitionFrames: 6,
      },
    ],
    gestureBeats: [
      {
        id: 'gb1',
        startSec: 0,
        endSec: 4,
        gestureId: DEFAULT_GESTURES[0].id,
        entryDynamic: 'smooth',
        overrides: {
          armR: 'B.0deg',
          armL: 'F.0deg',
        },
      },
    ],
    accents: [],
    ...overrides,
  };
}

test('Regresión fluida: transiciones de vista (cut, anticipate_squash, smear_turn, soft_ease)', () => {
  const bundle = makeRegressionBundle();

  const makeViewTransitionScene = (transition: 'cut' | 'anticipate_squash' | 'smear_turn' | 'soft_ease') =>
    makeScene({
      animationStyle: 'fluida',
      viewBeats: [
        {
          id: 'vb1',
          startSec: 0,
          endSec: 1,
          ang: 'q3',
          flipX: false,
          framing: 'bust',
          zoomMode: 'none',
          cameraMotion: 'static',
          transition: 'cut',
          transitionFrames: 6,
        },
        {
          id: 'vb2',
          startSec: 1,
          endSec: 4,
          ang: 'fr',
          flipX: false,
          framing: 'bust',
          zoomMode: 'none',
          cameraMotion: 'static',
          transition,
          transitionFrames: 6,
        },
      ],
    });

  // cut: cambia de inmediato en t = 1.0s
  const cutScene = makeViewTransitionScene('cut');
  const cutEv = evaluateSceneFrame(cutScene, 1.0, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  assert.equal(cutEv.expr.ang, 'fr');
  assert.equal(cutEv.expr.bodySquashX, 1);

  // anticipate_squash: u < 0.35 anticipa en vista previa + bodySquashX > 1; u > 0.35 entra a nueva vista con rebound
  const antScene = makeViewTransitionScene('anticipate_squash');
  const antEarly = evaluateSceneFrame(antScene, 1 + 1 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  const antLate = evaluateSceneFrame(antScene, 1 + 4 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  assert.equal(antEarly.expr.ang, 'q3');
  assert.ok((antEarly.expr.bodySquashX ?? 1) > 1.01);
  assert.ok((antEarly.expr.bodyDy ?? 0) > 1.5);
  assert.equal(antLate.expr.ang, 'fr');
  assert.ok((antLate.expr.headSquashY ?? 1) > 1.005);

  // smear_turn: curva continua en u < 0.4 mantiene vista previa con smear X > 1 y hairX negativo
  const smearScene = makeViewTransitionScene('smear_turn');
  const smearEarly = evaluateSceneFrame(smearScene, 1 + 1.5 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  const smearLate = evaluateSceneFrame(smearScene, 1 + 4 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  assert.equal(smearEarly.expr.ang, 'q3');
  assert.ok((smearEarly.expr.headSquashX ?? 1) > 1.05);
  assert.ok(smearEarly.expr.hairX < -0.1);
  assert.equal(smearLate.expr.ang, 'fr');
  assert.notEqual(smearEarly.expr.yaw, smearLate.expr.yaw);

  // soft_ease: entra inmediatamente a nueva vista con easeOutCubic de yaw y hairX
  const softScene = makeViewTransitionScene('soft_ease');
  const softEarly = evaluateSceneFrame(softScene, 1 + 1 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  const softSettled = evaluateSceneFrame(softScene, 1 + 7 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  assert.equal(softEarly.expr.ang, 'fr');
  assert.ok(softEarly.expr.yaw > 0.05);
  assert.ok(Math.abs(softSettled.expr.hairX) < 0.25);
});

test('Regresión limitada: transiciones de vista discretas y pose puente', () => {
  const bundle = makeRegressionBundle();
  const makeLimViewScene = (transition: 'cut' | 'anticipate_squash' | 'smear_turn' | 'soft_ease') =>
    makeScene({
      animationStyle: 'limitada',
      viewBeats: [
        {
          id: 'vb1',
          startSec: 0,
          endSec: 1,
          ang: 'q3',
          flipX: false,
          framing: 'bust',
          zoomMode: 'none',
          cameraMotion: 'static',
          transition: 'cut',
          transitionFrames: 6,
        },
        {
          id: 'vb2',
          startSec: 1,
          endSec: 4,
          ang: 'fr',
          flipX: false,
          framing: 'bust',
          zoomMode: 'none',
          cameraMotion: 'static',
          transition,
          transitionFrames: 6,
        },
      ],
    });

  // cut
  const cutLim = evaluateSceneFrame(
    makeLimViewScene('cut'),
    1.0,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );
  assert.equal(cutLim.expr.ang, 'fr');

  // anticipate_squash: f24..f25 anticipa, f26..f27 puente q3 -1
  const antScene = makeLimViewScene('anticipate_squash');
  const antF0 = evaluateSceneFrame(antScene, 24 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  const antF2 = evaluateSceneFrame(antScene, 26 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  assert.equal(antF0.expr.ang, 'q3');
  assert.equal(antF0.expr.bodySquashX, 1.06);
  assert.equal(antF2.expr.ang, 'q3');
  assert.equal(antF2.expr.yaw, -1);

  // smear_turn: f24 anticipa en vista previa, f26 usa pose puente q3 yaw -1 con squash 1.1
  const smearScene = makeLimViewScene('smear_turn');
  const smF0 = evaluateSceneFrame(smearScene, 24 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  const smF2 = evaluateSceneFrame(smearScene, 26 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  assert.equal(smF0.expr.ang, 'q3');
  assert.equal(smF2.expr.ang, 'q3');
  assert.equal(smF2.expr.yaw, -1);
  assert.equal(smF2.expr.headSquashX, 1.1);

  // soft_ease (6f -> [lead:1, bridge:3, settle:2]): f24 lead en vista previa, f25 pose puente, f28 asienta en vista destino
  const softScene = makeLimViewScene('soft_ease');
  const sfF0 = evaluateSceneFrame(softScene, 24 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  const sfF1 = evaluateSceneFrame(softScene, 25 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  const sfF4 = evaluateSceneFrame(softScene, 28 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  assert.equal(sfF0.expr.ang, 'q3');
  assert.equal(sfF0.transitionNote, 'Inicio suave (lead)');
  assert.equal(sfF1.expr.ang, 'q3');
  assert.equal(sfF1.expr.yaw, -1);
  assert.equal(sfF4.expr.ang, 'fr');
});

test('Regresión dinámicas de entrada de gesto: snap_squash, nod_accent, tilt_curious, impact_shake', () => {
  const bundle = makeRegressionBundle();

  for (const style of ['fluida', 'limitada'] as const) {
    const makeDynScene = (entryDynamic: 'smooth' | 'snap_squash' | 'nod_accent' | 'tilt_curious' | 'impact_shake') =>
      makeScene({
        animationStyle: style,
        gestureBeats: [
          {
            id: 'gb1',
            startSec: 0,
            endSec: 1,
            gestureId: DEFAULT_GESTURES[0].id,
            entryDynamic: 'smooth',
            overrides: { armR: 'B.0deg', armL: 'F.0deg' },
          },
          {
            id: 'gb2',
            startSec: 1,
            endSec: 4,
            gestureId: DEFAULT_GESTURES[0].id,
            entryDynamic,
            overrides: { armR: 'B.0deg', armL: 'F.0deg' },
          },
        ],
      });

    // t = 26 frames (gElapsed = 2/24s < entryDur)
    const tEval = 26 / BASE_SCENE_FPS;

    const snapEv = evaluateSceneFrame(makeDynScene('snap_squash'), tEval, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
    assert.ok((snapEv.expr.headSquashX ?? 1) > 1.02, `${style} snap headSquashX`);
    assert.ok((snapEv.expr.headDy ?? 0) < -1, `${style} snap headDy`);

    const nodEv = evaluateSceneFrame(makeDynScene('nod_accent'), tEval, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
    assert.ok(nodEv.expr.pitch > 0.08, `${style} nod pitch`);
    assert.ok((nodEv.expr.headDy ?? 0) > 1.5, `${style} nod headDy`);

    const smoothEv = evaluateSceneFrame(makeDynScene('smooth'), tEval, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
    const tiltEv = evaluateSceneFrame(makeDynScene('tilt_curious'), tEval, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
    assert.ok((tiltEv.expr.headRoll ?? 0) > 0.1, `${style} tilt headRoll`);
    assert.equal(tiltEv.expr.yaw, smoothEv.expr.yaw, `${style} tilt yaw unchanged vs smooth`);

    const impEv = evaluateSceneFrame(makeDynScene('impact_shake'), tEval, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
    assert.ok((impEv.expr.headSquashX ?? 1) > 1.02, `${style} impact headSquashX`);
    assert.ok(
      Math.abs(impEv.expr.camShakeX ?? 0) > 0 || Math.abs(impEv.expr.camShakeY ?? 0) > 0,
      `${style} impact camShake`
    );
  }
});

test('Regresión cabello y respiración: fluida continua vs limitada escalonada y silenciosa en reposo', () => {
  const bundle = makeRegressionBundle();
  const fluidScene = makeScene({ animationStyle: 'fluida' });
  const limScene = makeScene({ animationStyle: 'limitada' });

  // Fluida: respiración continua y cabello activo incluso sin cambios de gesto
  const f1 = evaluateSceneFrame(fluidScene, 5 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  const f2 = evaluateSceneFrame(fluidScene, 6 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  assert.notEqual(f1.expr.bodyDy, f2.expr.bodyDy);
  assert.notEqual(f1.expr.hairX, 0);
  assert.notEqual(f1.expr.hairY, 0);

  // Limitada: cabello quieto (0) en reposo absoluto cuando no hay evento, respiración escalonada en tCuerpo
  const l0 = evaluateSceneFrame(limScene, 0 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  const l1 = evaluateSceneFrame(limScene, 1 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  const l10 = evaluateSceneFrame(limScene, 10 / BASE_SCENE_FPS, DEFAULT_GESTURES, bundle.capabilities, bundle.rigDefinition);
  assert.equal(l0.expr.hairX, 0);
  assert.equal(l0.expr.hairDy, 0);
  assert.equal(l0.expr.bodyDy, l1.expr.bodyDy);
  assert.equal(l0.expr.bodyDy, evaluateSteppedBreathing(0) * 1.8);
  assert.equal(l10.expr.bodyDy, evaluateSteppedBreathing(10) * 1.8);
});

test('Regresión parpadeo, lip-sync y cejas en fluida vs limitada', () => {
  const bundle = makeRegressionBundle();

  // Parpadeo discreto en limitada vs continuo en fluida
  assert.equal(evaluateDiscreteBlinkState(24, 1.0, 0.16), 'Upper-Closed');
  assert.equal(evaluateDiscreteBlinkState(25, 1.0, 0.16), 'Closed');
  assert.equal(evaluateDiscreteBlinkState(27, 1.0, 0.16), 'Upper-Closed');
  assert.equal(evaluateDiscreteBlinkState(28, 1.0, 0.16), null);

  const blinkSceneBase = {
    enableAutoBlink: true,
    accents: [{ id: 'blk_1', timeSec: 1.0, kind: 'blink' as const, durationSec: 0.16 }],
  };
  const limBlinkMid = evaluateSceneFrame(
    makeScene({ ...blinkSceneBase, animationStyle: 'limitada' }),
    25 / BASE_SCENE_FPS,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );
  assert.equal(limBlinkMid.expr.eyeR, 'Closed');
  assert.equal(limBlinkMid.expr.eyeL, 'Closed');

  const fluidBlinkStart = evaluateSceneFrame(
    makeScene({ ...blinkSceneBase, animationStyle: 'fluida' }),
    1.01,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );
  assert.equal(fluidBlinkStart.expr.eyeR, 'Upper-Closed');

  // Lip-sync: fonema ultra corto (< 2f) se fusiona en limitada pero se conserva en fluida
  const lipSceneBase: Partial<SceneProject> = {
    transcript: {
      sourceFormat: 'elevenlabs_scribe',
      languageCode: 'es',
      durationSec: 2,
      segments: [],
      words: [
        {
          id: 'w0',
          index: 0,
          text: 'pa',
          cleanText: 'pa',
          isAmbientTag: false,
          isWhitespace: false,
          startSec: 0.5,
          endSec: 0.9,
          punctuation: '',
          phonemes: [],
        },
      ],
      phonemes: [
        { id: 'p0', wordIndex: 0, txt: 'p', v: 'B', startSec: 0.5, endSec: 0.53 }, // < 2 frames (0.03s)
        { id: 'p1', wordIndex: 0, txt: 'a', v: 'A', startSec: 0.53, endSec: 0.8 },
      ],
    },
  };
  const fluidShortLip = evaluateSceneFrame(
    makeScene({ ...lipSceneBase, animationStyle: 'fluida' }),
    0.51,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );
  const limShortLip = evaluateSceneFrame(
    makeScene({ ...lipSceneBase, animationStyle: 'limitada' }),
    0.51,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );
  assert.equal(fluidShortLip.expr.mouthMode, 'Neutral');
  assert.equal(fluidShortLip.expr.letter, 'B');
  // En limitada con lip-sync desacoplado a 1s, la boca conserva máxima expresividad y no omite el fonema corto 'B'
  assert.equal(limShortLip.expr.mouthMode, 'Neutral');
  assert.equal(limShortLip.expr.letter, 'B');

  // En personalizada con cadencia forzada a 2s en boca, el fonema corto de 0.03s se reduce hacia 'A'
  const custom2sLip = evaluateSceneFrame(
    makeScene({
      ...lipSceneBase,
      animationStyle: 'personalizada',
      channelCadence: {
        boca: { cadence: 2, phase: 0 },
      },
    }),
    0.51,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );
  assert.equal(custom2sLip.expr.mouthMode, 'Neutral');
  assert.equal(custom2sLip.expr.letter, 'A');

  // Cejas: overrides y delta numérico en gestureBeats
  const browScene = makeScene({
    animationStyle: 'fluida',
    gestureBeats: [
      {
        id: 'gb_brows',
        startSec: 0,
        endSec: 4,
        gestureId: DEFAULT_GESTURES[0].id,
        overrides: {
          armR: 'B.0deg',
          armL: 'F.0deg',
          browR: 'Raised',
          browL: 'Downward',
          browRy: -4,
          browLy: 3,
          browRr: -6,
          browLr: 7,
        },
      },
    ],
  });
  const browEv = evaluateSceneFrame(
    browScene,
    0.5,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );
  assert.equal(browEv.expr.browR, 'Raised');
  assert.equal(browEv.expr.browL, 'Downward');
  assert.equal(browEv.expr.browRy, -4);
  assert.equal(browEv.expr.browLy, 3);
  assert.equal(browEv.expr.browRr, -6);
  assert.equal(browEv.expr.browLr, 7);
});
