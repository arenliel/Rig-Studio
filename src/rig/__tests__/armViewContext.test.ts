import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildDefaultBodyPoses,
  detectArmPoseSemanticTags,
  isTwinnedArmPose,
  pickContextualBodyArmPair,
  resolveArmPoseForIntent,
  resolveArmPoseId,
  resolveBrowForBundle,
  resolveEyeForBundle,
  resolveRestMouthForBundle,
} from '../armResolver';
import { buildLipSyncFrameState, LIP_SYNC_MOODS } from '../lipSync';
import { BASE_SCENE_FPS } from '../limitedAnimation';
import {
  createDefaultSceneProject,
  DEFAULT_GESTURES,
  evaluateSceneFrame,
  resolveAvailableMouthChart,
  type SceneProject,
} from '../sceneDirector';
import type { DiscoveredArmPose, RigCapabilities } from '../../types/rig';

function makeArmPose(
  id: string,
  label: string,
  pass: 'Front' | 'Behind',
  side: 'Right' | 'Left',
  intent?: DiscoveredArmPose['intent']
): DiscoveredArmPose {
  return {
    id,
    side,
    pass,
    label,
    layerPaths: [`Shared/Arm-${side}-${pass}/${id}`],
    isExtra: false,
    intent,
  };
}

function makeDualPassCaps(): RigCapabilities {
  return {
    hasQ3: true,
    hasFront: true,
    hasProfile: false,
    hasBack34: false,
    hasBack0: false,
    detectedViews: ['q3', 'fr'],
    hasSplitArmsRight: false,
    hasSplitArmsLeft: false,
    handsRight: [],
    handsLeft: [],
    reactions: [],
    hasSideHair: false,
    hasCloak: false,
    hasNose: true,
    hasEars: true,
    hasBrows: true,
    eyeStates: ['Open', 'Closed'],
    closedEyeStates: ['Closed'],
    browStates: ['Neutral'],
    restingMouths: ['Neutral'],
    mouthCharts: ['Neutral'],
    mouthLetters: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
    armPosesRight: [
      makeArmPose('B.rest', 'Reposo', 'Behind', 'Right', 'rest'),
      makeArmPose('F.rest', 'Reposo', 'Front', 'Right', 'rest'),
      makeArmPose('B.palm', 'Palma', 'Behind', 'Right', 'palm'),
      makeArmPose('B.point', 'Señalar', 'Behind', 'Right', 'point'),
      makeArmPose('F.point', 'Señalar', 'Front', 'Right', 'point'),
    ],
    armPosesLeft: [
      makeArmPose('B.rest', 'Reposo', 'Behind', 'Left', 'rest'),
      makeArmPose('F.rest', 'Reposo', 'Front', 'Left', 'rest'),
      makeArmPose('B.palm', 'Palma', 'Behind', 'Left', 'palm'),
      makeArmPose('F.palm', 'Palma', 'Front', 'Left', 'palm'),
    ],
    availableHeadSlots: ['headBase', 'nearEye', 'farEye', 'nearBrow', 'farBrow', 'nose'],
    availableBodySlots: ['torso', 'legs', 'armRight', 'armLeft'],
    customSlots: [],
  };
}

test('buildLipSyncFrameState resolves arms respecting view depth (fr=both Behind, q3=Right Behind / Left Front)', () => {
  const caps = makeDualPassCaps();
  const mood = LIP_SYNC_MOODS[0];

  const frFrame = buildLipSyncFrameState({
    tq: 0,
    fps: 24,
    hold: 1,
    ang: 'fr',
    mood,
    set: 'Neutral',
    rest: 'Neutral',
    remap: {},
    segs: [],
    blinks: [],
    bobs: [],
    enableBlink: false,
    enableBob: false,
    capabilities: caps,
  });
  assert.equal(frFrame.expr.armR, 'B.rest');
  assert.equal(frFrame.expr.armL, 'B.rest');

  const q3Frame = buildLipSyncFrameState({
    tq: 0,
    fps: 24,
    hold: 1,
    ang: 'q3',
    mood,
    set: 'Neutral',
    rest: 'Neutral',
    remap: {},
    segs: [],
    blinks: [],
    bobs: [],
    enableBlink: false,
    enableBob: false,
    capabilities: caps,
  });
  assert.equal(q3Frame.expr.armR, 'B.point');
  assert.equal(q3Frame.expr.armL, 'F.palm');
});

test('buildDefaultBodyPoses assigns view-aware fallback arms for split expressive pose', () => {
  const caps = makeDualPassCaps();
  caps.hasSplitArmsRight = true;
  caps.hasSplitArmsLeft = true;

  const poses = buildDefaultBodyPoses(caps);
  const split = poses.find((p) => p.id === 'pose_split_expressive');
  assert.ok(split, 'expected pose_split_expressive to exist');
  assert.equal(split.name, 'Brazo articulado (codo)');
  // Without actual split poses, q3 fallback keeps Right=Behind and Left=Front
  assert.equal(split.armR, 'B.palm');
  assert.equal(split.armL, 'F.rest');
});

test('buildDefaultBodyPoses excludes phantom body poses missing from the PSD', () => {
  const caps = makeDualPassCaps();
  // makeDualPassCaps has rest, palm, point — NO waist, crossed, or behind-back layers
  const poses = buildDefaultBodyPoses(caps);
  const ids = poses.map((p) => p.id);
  assert.ok(ids.includes('pose_idle_neutral'));
  assert.ok(ids.includes('pose_palm_up_present'));
  assert.ok(ids.includes('pose_point_assertive'));
  assert.equal(ids.includes('pose_waist_confident'), false);
  assert.equal(ids.includes('pose_crossed_defensive'), false);
  assert.equal(ids.includes('pose_behind_back'), false);
  assert.equal(ids.includes('pose_split_expressive'), false);
});

test('bilingual ES/EN semantic tags detect PSD arm names and prevent mirrored twinning', () => {
  const tagsWave = detectArmPoseSemanticTags({ id: 'ext:saludo_1', label: 'Brazo Saludando', layerPaths: [] });
  assert.ok(tagsWave.includes('wave'));
  const tagsThink = detectArmPoseSemanticTags({ id: 'ext:barbilla', label: 'Mano en mentón', layerPaths: [] });
  assert.ok(tagsThink.includes('think'));
  const tagsPocket = detectArmPoseSemanticTags({ id: 'ext:pocket', label: 'Bolsillo casual', layerPaths: [] });
  assert.ok(tagsPocket.includes('pocket'));
  const tagsShrug = detectArmPoseSemanticTags({ id: 'ext:encoger', label: 'Encoger hombros', layerPaths: [] });
  assert.ok(tagsShrug.includes('shrug'));

  const caps = makeDualPassCaps();
  // Adding Left point creates a potential twinned pair (B.point / F.point)
  caps.armPosesLeft.push(makeArmPose('F.point', 'Point', 'Front', 'Left', 'point'));
  assert.equal(isTwinnedArmPose(caps, 'B.point', 'F.point'), true);
  assert.equal(isTwinnedArmPose(caps, 'B.rest', 'F.rest'), false);

  const pair = pickContextualBodyArmPair({
    caps,
    view: 'q3',
    preferredTags: ['point'],
    preferAsymmetry: true,
  });
  assert.equal(isTwinnedArmPose(caps, pair.armR, pair.armL), false);
});

test('fluida mode applies arm overlap stagger so head/eyes lead before arms settle', () => {
  const caps = makeDualPassCaps();
  const scene: SceneProject = {
    ...createDefaultSceneProject(),
    name: 'Overlap',
    durationSec: 3,
    animationStyle: 'fluida',
    viewBeats: [{ id: 'vb1', startSec: 0, endSec: 3, ang: 'q3', flipX: false, framing: 'bust', transition: 'cut', transitionFrames: 4 }],
    gestureBeats: [
      { id: 'gb1', startSec: 0, endSec: 1, gestureId: DEFAULT_GESTURES[0].id, overrides: { armR: 'B.rest', armL: 'F.rest' } },
      { id: 'gb2', startSec: 1, endSec: 3, gestureId: 'reclamo_senalando', overrides: { armR: 'B.point', armL: 'F.rest' } },
    ],
    accents: [],
    enableHairLag: false,
    enableSquashStretch: false,
  };

  const fEarly = evaluateSceneFrame(scene, 1 + 1 / BASE_SCENE_FPS, DEFAULT_GESTURES, caps);
  const fSettled = evaluateSceneFrame(scene, 1 + 4 / BASE_SCENE_FPS, DEFAULT_GESTURES, caps);
  assert.equal(fEarly.expr.armR, 'B.rest', 'arms should trail ~2.5 frames behind beat start in fluida');
  assert.equal(fSettled.expr.armR, 'B.point', 'arms should land on target pose after overlap');
});

test('missing eyes, brows, resting mouth, mouth chart, and arms always fall back to neutral/resting', () => {
  const caps = makeDualPassCaps();
  // Put extreme variants FIRST to prove fallback does not pick index 0
  caps.eyeStates = ['Wide-Open', 'Angry', 'Ojo_Neutro', 'Closed'];
  caps.closedEyeStates = ['Closed'];
  caps.browStates = ['Downward', 'Cejas_Relajadas'];
  caps.restingMouths = ['Wide-Open-Jaw-Drop', 'Boca_Reposo'];
  caps.mouthCharts = ['Angry', 'Boca_Neutra'];
  caps.armPosesRight = [
    makeArmPose('B.point', 'Point', 'Behind', 'Right', 'point'),
    makeArmPose('B.rest', 'Rest', 'Behind', 'Right', 'rest'),
  ];
  caps.armPosesLeft = [
    makeArmPose('F.palm', 'Palm', 'Front', 'Left', 'palm'),
    makeArmPose('F.rest', 'Rest', 'Front', 'Left', 'rest'),
  ];

  assert.equal(resolveEyeForBundle(caps, 'Inexistente'), 'Ojo_Neutro');
  assert.equal(resolveBrowForBundle(caps, 'Inexistente'), 'Cejas_Relajadas');
  assert.equal(resolveRestMouthForBundle(caps, 'Inexistente'), 'Boca_Reposo');
  assert.equal(resolveAvailableMouthChart('Inexistente', caps), 'Boca_Neutra');
  assert.equal(resolveArmPoseId(caps, 'Right', 'ext:missing_arm', 'fr'), 'B.rest');
  assert.equal(resolveArmPoseForIntent(caps, 'Left', 'point', undefined, 'q3'), 'F.rest');
});

test('all resolveArmPoseForIntent / resolveArmPoseForIntentWithFallback calls pass an explicit view argument', () => {
  const roots = ['src/rig', 'src/components', 'src/App.tsx'];
  const files: string[] = [];

  const walk = (p: string) => {
    const stat = fs.statSync(p);
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(p)) {
        if (entry === '__tests__') continue;
        walk(path.join(p, entry));
      }
    } else if (/\.(ts|tsx)$/.test(p)) {
      files.push(p);
    }
  };
  for (const r of roots) walk(r);

  const missingView: string[] = [];
  const callRe = /\b(resolveArmPoseForIntent|resolveArmPoseForIntentWithFallback)\s*\(/g;

  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    let match: RegExpExecArray | null;
    while ((match = callRe.exec(src)) !== null) {
      const fnName = match[1];
      const before = src.slice(Math.max(0, match.index - 20), match.index);
      if (/function\s+$/.test(before)) continue;

      let depth = 1;
      let i = match.index + match[0].length;
      let args = '';
      while (i < src.length && depth > 0) {
        const ch = src[i];
        if (ch === '(') depth++;
        else if (ch === ')') {
          depth--;
          if (depth === 0) break;
        }
        args += ch;
        i++;
      }

      let topLevelCommas = 0;
      let d = 0;
      for (let k = 0; k < args.length; k++) {
        const ch = args[k];
        if (ch === '(' || ch === '{' || ch === '[') d++;
        else if (ch === ')' || ch === '}' || ch === ']') d--;
        else if (ch === ',' && d === 0) topLevelCommas++;
      }

      const expectedMinCommas = fnName === 'resolveArmPoseForIntent' ? 4 : 3;
      if (topLevelCommas < expectedMinCommas) {
        const line = src.slice(0, match.index).split('\n').length;
        missingView.push(`${file}:${line} (${fnName})`);
      }
    }
  }

  assert.deepEqual(missingView, [], `Found arm intent calls missing view: ${missingView.join(', ')}`);
});

test('split PSD arm paths (Upper-Arm / Fore-Arm) classify accurately and never false-positive twinning against Resting-Down-0°', () => {
  const splitCaps: RigCapabilities = {
    ...makeDualPassCaps(),
    hasSplitArmsRight: true,
    hasSplitArmsLeft: true,
    armPosesRight: [
      {
        id: 'split:Behind:75°|Pointing-Up-75°',
        side: 'Right',
        pass: 'Behind',
        label: '75° + Pointing-Up-75°',
        layerPaths: ['Body/Right-Arm-Behind/Upper-Arm/75°', 'Body/Right-Arm-Behind/Fore-Arm/Pointing-Up-75°'],
        isExtra: false,
      },
      {
        id: 'split:Behind:45°|Palm-Up-45°',
        side: 'Right',
        pass: 'Behind',
        label: '45° + Palm-Up-45°',
        layerPaths: ['Body/Right-Arm-Behind/Upper-Arm/45°', 'Body/Right-Arm-Behind/Fore-Arm/Palm-Up-45°'],
        isExtra: false,
      },
      {
        id: 'split:Front:45°|Palm-Up-45°',
        side: 'Right',
        pass: 'Front',
        label: '45° + Palm-Up-45°',
        layerPaths: ['Body/Right-Arm-Front/Upper-Arm/45°', 'Body/Right-Arm-Front/Fore-Arm/Palm-Up-45°'],
        isExtra: false,
      },
      {
        id: 'split:Front:0°|Resting-Down-0°',
        side: 'Right',
        pass: 'Front',
        label: '0° + Resting-Down-0°',
        layerPaths: ['Body/Right-Arm-Front/Upper-Arm/0°', 'Body/Right-Arm-Front/Fore-Arm/Resting-Down-0°'],
        isExtra: false,
      },
    ],
    armPosesLeft: [
      {
        id: 'split:Front:0°|Resting-Down-0°',
        side: 'Left',
        pass: 'Front',
        label: '0° + Resting-Down-0°',
        layerPaths: ['Body/Left-Arm-Front/Upper-Arm/0°', 'Body/Left-Arm-Front/Fore-Arm/Resting-Down-0°'],
        isExtra: false,
      },
      {
        id: 'split:Behind:45°|Palm-Up-45°',
        side: 'Left',
        pass: 'Behind',
        label: '45° + Palm-Up-45°',
        layerPaths: ['Body/Left-Arm-Behind/Upper-Arm/45°', 'Body/Left-Arm-Behind/Fore-Arm/Palm-Up-45°'],
        isExtra: false,
      },
    ],
  };

  assert.equal(detectArmPoseSemanticTags(splitCaps.armPosesLeft[0])[0], 'rest');
  assert.equal(detectArmPoseSemanticTags(splitCaps.armPosesRight[1])[0], 'palm');
  assert.equal(detectArmPoseSemanticTags(splitCaps.armPosesRight[0])[0], 'point');

  // Expressive right + resting left => NOT twinned
  assert.equal(
    isTwinnedArmPose(splitCaps, 'split:Behind:75°|Pointing-Up-75°', 'split:Front:0°|Resting-Down-0°'),
    false
  );
  assert.equal(
    isTwinnedArmPose(splitCaps, 'split:Front:45°|Palm-Up-45°', 'split:Front:0°|Resting-Down-0°'),
    false
  );
  // Both resting => NOT twinned
  assert.equal(
    isTwinnedArmPose(splitCaps, 'split:Front:0°|Resting-Down-0°', 'split:Front:0°|Resting-Down-0°'),
    false
  );
  // Both expressive Palm-Up => IS twinned
  assert.equal(
    isTwinnedArmPose(splitCaps, 'split:Behind:45°|Palm-Up-45°', 'split:Behind:45°|Palm-Up-45°'),
    true
  );
});

