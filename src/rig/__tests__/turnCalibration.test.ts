import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRigBundleFromRaw,
  createFlexibleRigDefinition,
  type RawLayerEntry,
} from '../rigLoader';
import {
  buildTurnCalibrationReport,
  DEFAULT_TURN_CALIBRATION_PROFILE,
  getSlotTurnGroup,
  resolveTurnCalibrationProfile,
  sanitizeTurnCalibrationProfile,
  suggestFullHeadPose,
  suggestFullHeadPoseWithValidation,
  suggestHeadLayerTransform,
  TURN_CALIBRATION_BOUNDS,
  validateTurnPose0Invariants,
} from '../rigSuggestions';
import type { HeadSlotId, RigAssetBundle, TurnCalibrationProfile } from '../../types/rig';

const fakeImage = {} as unknown as HTMLCanvasElement;

interface SyntheticSpec {
  id: string;
  canvasW: number;
  canvasH: number;
  headW: number;
  headH: number;
  scale?: number;
  includeAllPieces?: boolean;
  turnCalibrationProfile?: TurnCalibrationProfile;
}

function buildSyntheticBoxRig(spec: SyntheticSpec): RigAssetBundle {
  const s = spec.scale ?? 1;
  const cw = spec.canvasW * s;
  const ch = spec.canvasH * s;
  const hw = spec.headW * s;
  const hh = spec.headH * s;
  const hx = (cw - hw) * 0.5;
  const hy = ch * 0.14;
  const cx = cw * 0.5;
  const cy = hy + hh * 0.5;

  const rawLayers: Record<string, RawLayerEntry> = {};
  const rawImages: Record<string, HTMLCanvasElement> = {};
  const slotMap: Record<string, string> = {};

  let z = 1;
  const add = (canonicalPath: string, x: number, y: number, w: number, h: number) => {
    rawLayers[canonicalPath] = {
      path: canonicalPath,
      name: canonicalPath.split('/').pop() || canonicalPath,
      x,
      y,
      w,
      h,
      zIndex: z++,
    };
    rawImages[canonicalPath] = fakeImage;
    slotMap[canonicalPath] = canonicalPath;
  };

  add('Shared/Eye-Right/Open', cx - hw * 0.24 - hw * 0.065, cy - hh * 0.06, hw * 0.13, hh * 0.16);
  add('Shared/Eye-Left/Open', cx + hw * 0.24 - hw * 0.085, cy - hh * 0.06, hw * 0.17, hh * 0.16);

  for (const pfx of ['Aren', 'Frt']) {
    add(`${pfx}/Head-Base`, hx, hy, hw, hh);

    if (spec.includeAllPieces !== false) {
      add(`${pfx}/Back-Hair`, hx - hw * 0.1, hy - hh * 0.08, hw * 1.2, hh * 1.35);
      add(`${pfx}/Front-Hair`, hx - hw * 0.055, hy - hh * 0.12, hw * 1.11, hh * 0.69);
      add(`${pfx}/Middle-Lock`, cx - hw * 0.135, hy, hw * 0.27, hh * 0.46);
      add(`${pfx}/Face/Nose`, cx - hw * 0.07, cy + hh * 0.06, hw * 0.14, hh * 0.14);
      add(`${pfx}/Right-Ear`, hx - hw * 0.12, cy - hh * 0.08, hw * 0.14, hh * 0.26);
      add(`${pfx}/Left-Ear`, hx + hw - hw * 0.02, cy - hh * 0.08, hw * 0.14, hh * 0.26);
      add(`${pfx}/Neck/Base/Color`, cx - hw * 0.21, hy + hh * 0.9, hw * 0.42, hh * 0.35);
      add(`${pfx}/Body/Torso/Base`, cx - hw * 0.7, hy + hh * 1.18, hw * 1.4, hh * 1.65);
    }
  }

  const rigDef = createFlexibleRigDefinition(
    spec.id,
    spec.id,
    {
      eyesRightFolder: 'Shared/Eye-Right',
      eyesLeftFolder: 'Shared/Eye-Left',
    },
    [],
    {
      viewVariantFolders: {
        q3: {
          eyesRightFolder: 'Shared/Eye-Right',
          eyesLeftFolder: 'Shared/Eye-Left',
        },
        fr: {
          eyesRightFolder: 'Shared/Eye-Right',
          eyesLeftFolder: 'Shared/Eye-Left',
        },
      },
      ...(spec.turnCalibrationProfile ? { turnCalibrationProfile: spec.turnCalibrationProfile } : {}),
    }
  );

  return buildRigBundleFromRaw(`${spec.id}.psd`, true, cw, ch, rawLayers, rawImages, slotMap, rigDef);
}

test('Task 11.1: default turn calibration preserves exact baseline Aren transforms and round-trips in bundle', () => {
  const customProfile: TurnCalibrationProfile = {
    version: 1,
    globalIntensity: 1.15,
    groups: { hair: 1.25, ears: 0.9, faceFeatures: 1.1, eyes: 0.95 },
    rationale: 'Cabeza estilizada',
  };
  const baseBundle = buildSyntheticBoxRig({
    id: 'aren_baseline',
    canvasW: 1000,
    canvasH: 1000,
    headW: 240,
    headH: 200,
  });
  const savedBundle = buildSyntheticBoxRig({
    id: 'aren_custom_saved',
    canvasW: 1000,
    canvasH: 1000,
    headW: 240,
    headH: 200,
    turnCalibrationProfile: customProfile,
  });

  // Round-trip persistence on RigDefinition
  assert.deepEqual(savedBundle.rigDefinition.turnCalibrationProfile, customProfile);
  assert.deepEqual(resolveTurnCalibrationProfile(savedBundle.rigDefinition), customProfile);
  assert.deepEqual(resolveTurnCalibrationProfile(baseBundle.rigDefinition), DEFAULT_TURN_CALIBRATION_PROFILE);

  // Byte-identical default output across views, axes, and extremes
  for (const ang of ['q3', 'fr'] as const) {
    for (const axis of ['yaw', 'pitch'] as const) {
      for (const extreme of ['minus1', 'zero', 'plus1'] as const) {
        const implicit = suggestFullHeadPose(baseBundle, ang, axis, extreme);
        const explicitDefault = suggestFullHeadPose(
          baseBundle,
          ang,
          axis,
          extreme,
          DEFAULT_TURN_CALIBRATION_PROFILE
        );
        assert.deepEqual(implicit, explicitDefault, `Mismatch on ${ang}/${axis}/${extreme}`);
      }
    }
  }
});

test('Task 11.2: load-time turn calibration report distinguishes measured pieces from fallbacks', () => {
  const fullRig = buildSyntheticBoxRig({
    id: 'full_rig',
    canvasW: 1000,
    canvasH: 1000,
    headW: 240,
    headH: 200,
    includeAllPieces: true,
  });
  const fullReport = buildTurnCalibrationReport(fullRig, 'q3');
  assert.equal(fullReport.usesFallbacks, false);
  assert.equal(fullReport.fallbackCount, 0);
  assert.equal(fullReport.measuredCount, 11);

  const partialRig = buildSyntheticBoxRig({
    id: 'partial_rig',
    canvasW: 1000,
    canvasH: 1000,
    headW: 240,
    headH: 200,
    includeAllPieces: false,
  });
  const partialReport = buildTurnCalibrationReport(partialRig, 'q3');
  assert.equal(partialReport.usesFallbacks, true);
  assert.equal(partialReport.measuredCount, 3); // headBase + farEye + nearEye
  assert.equal(partialReport.fallbackCount, 8);
  assert.ok(partialReport.pieces.some((p) => p.key === 'backHair' && p.source === 'fallback'));
  assert.ok(partialReport.pieces.some((p) => p.key === 'torso' && p.source === 'fallback'));
});

test('Task 11.3 & 11.5: wide, tall, and round synthetic heads maintain 2x uniform scale invariance', () => {
  const proportions = [
    { id: 'wide', canvasW: 1000, canvasH: 1000, headW: 320, headH: 200 },
    { id: 'tall', canvasW: 1000, canvasH: 1000, headW: 180, headH: 320 },
    { id: 'round', canvasW: 1000, canvasH: 1000, headW: 240, headH: 240 },
  ];
  const checkedSlots: HeadSlotId[] = [
    'backHair',
    'headBase',
    'frontHair',
    'middleLock',
    'farEar',
    'nearEar',
    'nose',
    'farEye',
    'nearEye',
    'farBrow',
    'nearBrow',
    'neck',
  ];

  for (const prop of proportions) {
    const rig1x = buildSyntheticBoxRig({ ...prop, scale: 1 });
    const rig2x = buildSyntheticBoxRig({ ...prop, scale: 2 });

    for (const axis of ['yaw', 'pitch'] as const) {
      for (const extreme of ['minus1', 'plus1'] as const) {
        const pose1 = suggestFullHeadPose(rig1x, 'q3', axis, extreme);
        const pose2 = suggestFullHeadPose(rig2x, 'q3', axis, extreme);

        for (const slot of checkedSlots) {
          const a = pose1[slot];
          const b = pose2[slot];
          const dxFrac1 = a.dx / prop.headW;
          const dxFrac2 = b.dx / (prop.headW * 2);
          const dyFrac1 = a.dy / prop.headH;
          const dyFrac2 = b.dy / (prop.headH * 2);

          assert.ok(
            Math.abs(dxFrac1 - dxFrac2) < 1e-2,
            `${prop.id} ${axis}/${extreme}/${slot} dx ratio mismatch: ${dxFrac1} vs ${dxFrac2}`
          );
          assert.ok(
            Math.abs(dyFrac1 - dyFrac2) < 1e-2,
            `${prop.id} ${axis}/${extreme}/${slot} dy ratio mismatch: ${dyFrac1} vs ${dyFrac2}`
          );
          assert.equal(a.scaleX, b.scaleX, `${prop.id} ${axis}/${extreme}/${slot} scaleX mismatch`);
          assert.equal(a.scaleY, b.scaleY, `${prop.id} ${axis}/${extreme}/${slot} scaleY mismatch`);
          assert.equal(a.rotation, b.rotation, `${prop.id} ${axis}/${extreme}/${slot} rotation mismatch`);
        }
      }
    }
  }
});

test('Task 11.4: group multipliers stay isolated, brows never double-multiply, and sanitize clamps bounds', () => {
  const sanitized = sanitizeTurnCalibrationProfile({
    globalIntensity: 9.5,
    groups: { hair: -2, ears: 0.9, faceFeatures: Number.NaN, eyes: 2.2 },
    rationale: 'Prueba',
  });
  assert.equal(sanitized.globalIntensity, TURN_CALIBRATION_BOUNDS.max);
  assert.equal(sanitized.groups.hair, TURN_CALIBRATION_BOUNDS.min);
  assert.equal(sanitized.groups.ears, 0.9);
  assert.equal(sanitized.groups.faceFeatures, 1);
  assert.equal(sanitized.groups.eyes, TURN_CALIBRATION_BOUNDS.max);

  const rig = buildSyntheticBoxRig({
    id: 'mult_rig',
    canvasW: 1000,
    canvasH: 1000,
    headW: 260,
    headH: 220,
  });

  // Group mapping
  assert.equal(getSlotTurnGroup('frontHair'), 'hair');
  assert.equal(getSlotTurnGroup('farEar'), 'ears');
  assert.equal(getSlotTurnGroup('nose'), 'faceFeatures');
  assert.equal(getSlotTurnGroup('farBrow'), 'eyes');
  assert.equal(getSlotTurnGroup('headBase'), null);

  // Hair-only multiplier must NOT move eyes or headBase
  const basePose = suggestFullHeadPose(rig, 'q3', 'yaw', 'plus1');
  const hairPose = suggestFullHeadPose(rig, 'q3', 'yaw', 'plus1', {
    version: 1,
    globalIntensity: 1,
    groups: { hair: 1.4, ears: 1, faceFeatures: 1, eyes: 1 },
  });
  assert.ok(Math.abs(hairPose.frontHair.dx) > Math.abs(basePose.frontHair.dx));
  assert.deepEqual(hairPose.headBase, basePose.headBase);
  assert.deepEqual(hairPose.farEye, basePose.farEye);
  assert.deepEqual(hairPose.nose, basePose.nose);

  // Eyes multiplier must scale farBrow once (NOT 1.25 * 1.25 = 1.5625)
  const eyeMult = 1.25;
  const eyePose = suggestFullHeadPose(rig, 'q3', 'yaw', 'plus1', {
    version: 1,
    globalIntensity: 1,
    groups: { hair: 1, ears: 1, faceFeatures: 1, eyes: eyeMult },
  });
  const ratioFarEye = eyePose.farEye.dx / basePose.farEye.dx;
  const ratioFarBrow = eyePose.farBrow.dx / basePose.farBrow.dx;
  assert.ok(Math.abs(ratioFarEye - eyeMult) < 0.02, `Expected farEye ratio ~${eyeMult}, got ${ratioFarEye}`);
  assert.ok(Math.abs(ratioFarBrow - eyeMult) < 0.02, `Expected farBrow ratio ~${eyeMult} (no double multiply), got ${ratioFarBrow}`);
  assert.equal(
    suggestHeadLayerTransform(rig, 'q3', 'yaw', 'plus1', 'farBrow', {
      version: 1,
      globalIntensity: 1,
      groups: { hair: 1, ears: 1, faceFeatures: 1, eyes: eyeMult },
    }).dx,
    eyePose.farBrow.dx
  );
});

test('Task 11.3: Pose-0 invariant validator warns and auto-clamps automated turns while respecting editedManually', () => {
  const rig = buildSyntheticBoxRig({
    id: 'inv_rig',
    canvasW: 1000,
    canvasH: 1000,
    headW: 240,
    headH: 200,
  });

  const brokenAuto = suggestFullHeadPose(rig, 'q3', 'yaw', 'plus1');
  // Force farEye far outside contour and invert nearEye/farEye order, plus push farEar across farEye
  brokenAuto.farEye = { ...brokenAuto.farEye, dx: 200, scaleX: 1.9 };
  brokenAuto.nearEye = { ...brokenAuto.nearEye, dx: -150 };
  brokenAuto.farEar = { ...brokenAuto.farEar, dx: 120 };

  const checkedAuto = validateTurnPose0Invariants(rig, 'q3', 'yaw', 'plus1', brokenAuto);
  assert.ok(checkedAuto.warnings.length > 0);
  assert.ok(checkedAuto.clampedSlots.includes('farEye'));
  assert.ok(checkedAuto.clampedSlots.includes('nearEye'));
  assert.ok(checkedAuto.warnings.some((w) => w.code === 'excessive_relative_delta' && w.clamped));
  assert.ok(checkedAuto.sanitizedMap.farEye.scaleX <= 1.35);
  assert.ok(checkedAuto.sanitizedMap.farEye.dx <= 240 * 0.35 + 0.01);

  // Trigger contour-crossing & ear-eye inversion within aiClampBounds so geometric clamps run directly
  const geomAuto = suggestFullHeadPose(rig, 'q3', 'yaw', 'plus1');
  geomAuto.farEye = { ...geomAuto.farEye, dx: -70 }; // pushes eye past left head contour
  geomAuto.farEar = { ...geomAuto.farEar, dx: 80 }; // crosses past farEye inside face
  const checkedGeom = validateTurnPose0Invariants(rig, 'q3', 'yaw', 'plus1', geomAuto);
  assert.ok(checkedGeom.warnings.some((w) => w.code === 'eye_outside_head_contour' && w.clamped));
  assert.ok(checkedGeom.warnings.some((w) => w.code === 'ear_eye_inverted' && w.clamped));

  // Trigger eye-to-eye inversion directly inside contour & aiClampBounds
  const crossAuto = suggestFullHeadPose(rig, 'q3', 'yaw', 'plus1');
  crossAuto.farEye = { ...crossAuto.farEye, dx: 70 };
  crossAuto.nearEye = { ...crossAuto.nearEye, dx: -70 };
  const checkedCross = validateTurnPose0Invariants(rig, 'q3', 'yaw', 'plus1', crossAuto);
  assert.ok(checkedCross.warnings.some((w) => w.code === 'eye_order_inverted' && w.clamped));

  // Now mark farEye & nearEye as editedManually -> MUST remain strictly untouched
  const brokenManual = suggestFullHeadPose(rig, 'q3', 'yaw', 'plus1');
  brokenManual.farEye = { ...brokenManual.farEye, dx: 200, scaleX: 1.9, editedManually: true };
  brokenManual.nearEye = { ...brokenManual.nearEye, dx: -150, editedManually: true };
  brokenManual.farEar = { ...brokenManual.farEar, dx: 120, editedManually: true };

  const checkedManual = validateTurnPose0Invariants(rig, 'q3', 'yaw', 'plus1', brokenManual);
  assert.equal(checkedManual.sanitizedMap.farEye.dx, 200);
  assert.equal(checkedManual.sanitizedMap.farEye.scaleX, 1.9);
  assert.equal(checkedManual.sanitizedMap.nearEye.dx, -150);
  assert.equal(checkedManual.sanitizedMap.farEar.dx, 120);
  assert.ok(checkedManual.warnings.some((w) => w.respectedManual && !w.clamped));

  // suggestFullHeadPoseWithValidation preserves manual overrides from existingMap
  const withExisting = suggestFullHeadPoseWithValidation(
    rig,
    'q3',
    'yaw',
    'plus1',
    {
      farEye: brokenManual.farEye,
    }
  );
  assert.equal(withExisting.pose.farEye.dx, 200);
  assert.equal(withExisting.pose.farEye.editedManually, true);
});
