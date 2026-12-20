import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildDefaultBodyPoses } from '../armResolver';
import { buildLipSyncFrameState, LIP_SYNC_MOODS } from '../lipSync';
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
  // Without actual split poses, q3 fallback keeps Right=Behind and Left=Front
  assert.equal(split.armR, 'B.palm');
  assert.equal(split.armL, 'F.rest');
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
