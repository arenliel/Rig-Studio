import assert from 'node:assert/strict';
import test from 'node:test';
import type { LayerKeyTransform } from '../../types/rig';
import { NEUTRAL_TRANSFORM } from '../interpolation';
import {
  applyLinkedArmTransform,
  evaluateCervicalAdjust,
  expandMirrorSlots,
  getMirrorPartnerSlot,
  mapAxisPreservingOrientation,
  mirrorKeymapToOpposite,
  mirrorTransformForAxis,
  resetSlotsInKeymap,
} from '../studioEditHelpers';

function tr(partial: Partial<LayerKeyTransform>): LayerKeyTransform {
  return { ...NEUTRAL_TRANSFORM, ...partial };
}

test('getMirrorPartnerSlot swaps Left/Right anatomical pairs on horizontal axes only', () => {
  assert.equal(getMirrorPartnerSlot('armRight', 'body'), 'armLeft');
  assert.equal(getMirrorPartnerSlot('armLeft', 'body'), 'armRight');
  assert.equal(getMirrorPartnerSlot('farEye', 'yaw'), 'nearEye');
  assert.equal(getMirrorPartnerSlot('nearEye', 'yaw'), 'farEye');
  assert.equal(getMirrorPartnerSlot('farBrow', 'yaw'), 'nearBrow');
  assert.equal(getMirrorPartnerSlot('nearBrow', 'yaw'), 'farBrow');
  assert.equal(getMirrorPartnerSlot('farEar', 'yaw'), 'nearEar');
  assert.equal(getMirrorPartnerSlot('nearEar', 'yaw'), 'farEar');
  assert.equal(getMirrorPartnerSlot('sideHairRight', 'yaw'), 'sideHairLeft');
  assert.equal(getMirrorPartnerSlot('sideHairLeft', 'yaw'), 'sideHairRight');
  assert.equal(getMirrorPartnerSlot('torso', 'body'), 'torso');
  assert.equal(getMirrorPartnerSlot('torsoShadow', 'body'), 'torsoShadow');

  // Vertical axes preserve anatomical side
  assert.equal(getMirrorPartnerSlot('armRight', 'bodyPitch'), 'armRight');
  assert.equal(getMirrorPartnerSlot('armLeft', 'bodyPitch'), 'armLeft');
  assert.equal(getMirrorPartnerSlot('farEye', 'pitch'), 'farEye');
  assert.equal(getMirrorPartnerSlot('nearBrow', 'pitch'), 'nearBrow');
});

test('expandMirrorSlots includes separated shadow children when present in availableSlots', () => {
  assert.deepEqual(
    expandMirrorSlots(['torso'], new Set(['torso', 'torsoShadow'])).sort(),
    ['torso', 'torsoShadow']
  );
  assert.deepEqual(
    expandMirrorSlots(['torso'], new Set(['torso'])),
    ['torso']
  );
  assert.deepEqual(
    expandMirrorSlots(['neck', 'headBase'], new Set(['neck', 'neckShadow', 'headBase', 'foreheadShadow'])).sort(),
    ['foreheadShadow', 'headBase', 'neck', 'neckShadow']
  );
});

test('mirrorTransformForAxis avoids -0, flips horizontal pivot on yaw/body, and flips dy on pitch/bodyPitch', () => {
  const horiz = mirrorTransformForAxis(
    tr({ dx: 0, dy: 4, rotation: -6, pivot9: 'top-left', scaleX: 0.91 }),
    'body'
  );
  assert.ok(Object.is(horiz.dx, 0), 'expected +0, not -0');
  assert.equal(horiz.dy, 4);
  assert.equal(horiz.rotation, 6);
  assert.equal(horiz.pivot9, 'top-right');
  assert.equal(horiz.scaleX, 0.91);
  assert.equal(horiz.editedManually, true);

  const vert = mirrorTransformForAxis(
    tr({ dx: 7, dy: 0, rotation: 5, pivot9: 'bottom-left' }),
    'bodyPitch'
  );
  assert.equal(vert.dx, 7);
  assert.ok(Object.is(vert.dy, 0), 'expected +0, not -0');
  assert.equal(vert.rotation, -5);
  assert.equal(vert.pivot9, 'bottom-left');
  assert.equal(vert.editedManually, true);

  const vertNonZero = mirrorTransformForAxis(tr({ dy: -12, rotation: -3 }), 'pitch');
  assert.equal(vertNonZero.dy, 12);
  assert.equal(vertNonZero.rotation, 3);
});

test('mirrorKeymapToOpposite atomically swaps arms, torso, and torsoShadow without clobbering', () => {
  const source: Record<string, LayerKeyTransform> = {
    armRight: tr({ dx: 15, scaleX: 0.91, rotation: -4, pivot9: 'top-right' }),
    armLeft: tr({ dx: -8, scaleX: 1.02, rotation: 2, pivot9: 'top-left' }),
    torso: tr({ dx: 5, scaleX: 0.92 }),
    torsoShadow: tr({ dx: -14 }),
    neckBody: tr({ dx: -2, scaleX: 0.93 }),
  };

  const target = mirrorKeymapToOpposite(
    source,
    {},
    expandMirrorSlots(['armRight', 'armLeft', 'torso', 'neckBody'], new Set(Object.keys(source))),
    'body'
  );

  // Compressed far arm (91%) swaps to Left with dx = -15
  assert.equal(target.armLeft?.dx, -15);
  assert.equal(target.armLeft?.scaleX, 0.91);
  assert.equal(target.armLeft?.rotation, 4);
  assert.equal(target.armLeft?.pivot9, 'top-left');

  // Wider near arm (102%) swaps to Right with dx = +8
  assert.equal(target.armRight?.dx, 8);
  assert.equal(target.armRight?.scaleX, 1.02);
  assert.equal(target.armRight?.rotation, -2);
  assert.equal(target.armRight?.pivot9, 'top-right');

  // Torso and nested torsoShadow both mirror
  assert.equal(target.torso?.dx, -5);
  assert.equal(target.torso?.scaleX, 0.92);
  assert.equal(target.torsoShadow?.dx, 14);
  assert.equal(target.neckBody?.dx, 2);
  assert.equal(target.neckBody?.scaleX, 0.93);

  // Source snapshot remains untouched
  assert.equal(source.armRight.dx, 15);
  assert.equal(source.armLeft.dx, -8);
});

test('mapAxisPreservingOrientation keeps vertical/horizontal axes aligned when switching head ↔ body', () => {
  assert.equal(mapAxisPreservingOrientation('pitch', 'body'), 'bodyPitch');
  assert.equal(mapAxisPreservingOrientation('bodyPitch', 'head'), 'pitch');
  assert.equal(mapAxisPreservingOrientation('bodyPitch', 'body'), 'bodyPitch');
  assert.equal(mapAxisPreservingOrientation('pitch', 'head'), 'pitch');
  assert.equal(mapAxisPreservingOrientation('yaw', 'body'), 'body');
  assert.equal(mapAxisPreservingOrientation('body', 'head'), 'yaw');
});

test('applyLinkedArmTransform copies/mirrors exact absolute values without compounding old values', () => {
  const src = tr({ dx: 50, dy: -6, scaleX: 0.92, scaleY: 1.04, rotation: -8, pivot9: 'top-right' });

  const mirrored = applyLinkedArmTransform(src, true, true);
  assert.equal(mirrored.dx, -50);
  assert.equal(mirrored.dy, -6);
  assert.equal(mirrored.scaleX, 0.92);
  assert.equal(mirrored.scaleY, 1.04);
  assert.equal(mirrored.rotation, 8);
  assert.equal(mirrored.pivot9, 'top-left');
  assert.equal(mirrored.editedManually, true);

  const sameDir = applyLinkedArmTransform(tr({ dx: 0, rotation: 0, pivot9: 'middle-left' }), true, true);
  assert.ok(Object.is(sameDir.dx, 0), 'expected +0, not -0');
  assert.ok(Object.is(sameDir.rotation, 0), 'expected +0, not -0');
  assert.equal(sameDir.pivot9, 'middle-right');

  const copied = applyLinkedArmTransform(src, false, true);
  assert.equal(copied.dx, 50);
  assert.equal(copied.rotation, -8);
  assert.equal(copied.pivot9, 'top-right');
});

test('resetSlotsInKeymap resets selected slots and expanded shadow children without touching others', () => {
  const current: Record<string, LayerKeyTransform> = {
    torso: tr({ dx: 12, scaleX: 0.9, editedManually: true }),
    torsoShadow: tr({ dx: -18, editedManually: true }),
    armRight: tr({ dx: 25, editedManually: true }),
    legs: tr({ dx: 7, scaleX: 0.94, editedManually: true }),
  };
  const slots = expandMirrorSlots(['torso', 'armRight'], new Set(Object.keys(current)));
  const next = resetSlotsInKeymap(current, slots);

  assert.equal(next.torso?.dx, 0);
  assert.equal(next.torso?.scaleX, 1);
  assert.equal(next.torso?.editedManually, false);
  assert.equal(next.torsoShadow?.dx, 0);
  assert.equal(next.torsoShadow?.editedManually, false);
  assert.equal(next.armRight?.dx, 0);
  assert.equal(next.armRight?.editedManually, false);

  // Unselected slot remains untouched
  assert.equal(next.legs?.dx, 7);
  assert.equal(next.legs?.scaleX, 0.94);
  assert.equal(next.legs?.editedManually, true);
});

test('evaluateCervicalAdjust returns neutral at Pose 0/unset and linearly interpolates bodyPitch −1/+1', () => {
  assert.deepEqual(evaluateCervicalAdjust(undefined, 1), { dx: 0, dy: 0, scaleY: 1 });
  const keys = {
    cervicalAdjust: {
      plus1: { dx: 6, dy: 14, scaleY: 0.9 },
      minus1: { dx: -4, dy: -8, scaleY: 1.08 },
    },
  };
  assert.deepEqual(evaluateCervicalAdjust(keys, 0), { dx: 0, dy: 0, scaleY: 1 });
  assert.deepEqual(evaluateCervicalAdjust(keys, 1), { dx: 6, dy: 14, scaleY: 0.9 });
  assert.deepEqual(evaluateCervicalAdjust(keys, 0.5), { dx: 3, dy: 7, scaleY: 0.95 });
  assert.deepEqual(evaluateCervicalAdjust(keys, -1), { dx: -4, dy: -8, scaleY: 1.08 });
  assert.deepEqual(evaluateCervicalAdjust(keys, -0.5), { dx: -2, dy: -4, scaleY: 1.04 });

  const clamped = evaluateCervicalAdjust({ cervicalAdjust: { plus1: { scaleY: 0.2 } } }, 1);
  assert.equal(clamped.scaleY, 0.65);
});

