import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectVariantScopeFromPath,
  findAncestorVariantAssignments,
  getContextualBaseSlotGroups,
  getContextualVariantFolderGroups,
  getVariantAssignmentsForFolder,
  groupSlotsForSummary,
  inferDefaultCustomParent,
  isOfficialRootFolder,
  listViewVariantAssignmentsForField,
  mergeTouchedVariantFolders,
} from '../contextualSlotPicker';
import { autoDetectVariantFoldersByView, type RawLayerMeta } from '../nomenclature';
import { autoMatchPsdLayers, type PsdLayerSummary } from '../psdImporter';
import { createFlexibleRigDefinition, getCanonicalSlots } from '../rigLoader';

test('isOfficialRootFolder identifies top-level view and Shared containers only', () => {
  assert.equal(isOfficialRootFolder('Shared'), true);
  assert.equal(isOfficialRootFolder('View-Front'), true);
  assert.equal(isOfficialRootFolder('View-3Q'), true);
  assert.equal(isOfficialRootFolder('Shared/Mouth'), false);
  assert.equal(isOfficialRootFolder('View-Front/Hair-Over'), false);
});

test('getContextualBaseSlotGroups scopes View-Front layers to Frontal slots only and groups matched first', () => {
  const slots = getCanonicalSlots();
  const res = getContextualBaseSlotGroups('View-Front/Hair-Over', slots, {}, false);
  assert.equal(res.isFiltered, true);
  assert.ok(res.shownCount < res.totalCount);
  assert.equal(res.groups[0].id, 'matched');
  assert.ok(res.groups[0].items.some((i) => i.slot.internalPath === 'Frt/Front-Hair'));
  // Must not leak 3Q or Back0 slots in contextual mode
  const allPaths = res.groups.flatMap((g) => g.items.map((i) => i.slot.internalPath));
  assert.ok(allPaths.every((p) => p.startsWith('Frt/')));
  assert.ok(!allPaths.some((p) => p.startsWith('Aren/') || p.startsWith('Back0/')));
});

test('getContextualBaseSlotGroups scopes Shared Arm-Left-Over to matching side/pass arms and hands', () => {
  const slots = getCanonicalSlots();
  const res = getContextualBaseSlotGroups(
    'Shared/Arm-Left-Over/Hand-On-Chest',
    slots,
    { 'Body/Left-Arm-Front/Hand-On-Chest': 'Shared/Arm-Left-Over/Hand-On-Chest' },
    false
  );
  const allPaths = res.groups.flatMap((g) => g.items.map((i) => i.slot.internalPath));
  assert.ok(allPaths.length > 0 && allPaths.length < 15);
  assert.ok(allPaths.every((p) => p.includes('Left')));
  assert.ok(!allPaths.some((p) => p.includes('Behind') || p.includes('Right')));
});

test('getContextualBaseSlotGroups gives calm hint for Shared eye/brow/mouth layers instead of dumping body slots', () => {
  const slots = getCanonicalSlots();
  const res = getContextualBaseSlotGroups('Shared/Eye-Left/Open/Base', slots, {}, false);
  assert.equal(res.shownCount, 0);
  assert.equal(res.groups.length, 0);
  assert.ok(res.contextHint && res.contextHint.includes('Variantes'));

  // Toggling showAll still exposes grouped slots
  const allRes = getContextualBaseSlotGroups('Shared/Eye-Left/Open/Base', slots, {}, true);
  assert.equal(allRes.isFiltered, false);
  assert.equal(allRes.shownCount, slots.length);
  assert.ok(allRes.groups.length >= 4);
});

test('getContextualVariantFolderGroups blocks root containers and narrows known folders', () => {
  const root = getContextualVariantFolderGroups('Shared', false);
  assert.equal(root.isRootContainer, true);
  assert.equal(root.groups.length, 0);

  const mouth = getContextualVariantFolderGroups('Shared/Mouth', false);
  assert.equal(mouth.isRootContainer, false);
  assert.equal(mouth.shownCount, 1);
  assert.deepEqual(mouth.groups[0].fields, ['mouthFolder']);

  const armLeftOver = getContextualVariantFolderGroups('Shared/Arm-Left-Over', false);
  assert.deepEqual(armLeftOver.groups[0].fields, ['armsLeftFrontFolder']);

  const eyes = getContextualVariantFolderGroups('View-3Q/Eye-Far', false);
  assert.deepEqual(eyes.groups[0].fields, ['eyesRightFolder']);
});

test('inferDefaultCustomParent chooses sensible head/body parent from layer path', () => {
  assert.deepEqual(inferDefaultCustomParent('View-Front/Nose'), {
    parent: 'faceGroup',
    axis: 'head',
  });
  assert.deepEqual(inferDefaultCustomParent('View-3Q/Hair-Over'), {
    parent: 'frontHair',
    axis: 'head',
  });
  assert.deepEqual(inferDefaultCustomParent('Shared/Arm-Right-Over/Bracelet'), {
    parent: 'armRight',
    axis: 'body',
  });
  assert.deepEqual(inferDefaultCustomParent('Shared/Torso/Badge'), {
    parent: 'torso',
    axis: 'body',
  });
});

test('groupSlotsForSummary separates required slots from view- and shared-grouped optional parts', () => {
  const slots = getCanonicalSlots();
  const grouped = groupSlotsForSummary(slots, {
    'Body/Torso/Base': 'Shared/Torso/Color',
  });
  assert.ok(grouped.required.some((s) => s.internalPath === 'Body/Torso/Base'));
  assert.ok(grouped.required.some((s) => s.internalPath === 'Frt/Head-Base'));

  const groupIds = grouped.optionalGroups.map((g) => g.id);
  assert.ok(groupIds.includes('view_q3'));
  assert.ok(groupIds.includes('view_fr'));
  assert.ok(groupIds.includes('view_profile'));
  assert.ok(groupIds.includes('view_back34'));
  assert.ok(groupIds.includes('view_back0'));
  assert.ok(groupIds.includes('shared_body'));
  assert.ok(groupIds.includes('shared_arms'));
  assert.ok(groupIds.includes('shared_extras'));

  const sideGroup = grouped.optionalGroups.find((g) => g.id === 'view_profile');
  assert.equal(sideGroup?.targetPsdFolder, 'View-Side');
  assert.equal(sideGroup?.isViewGroup, true);
  assert.ok(sideGroup?.slots.every((s) => s.internalPath.startsWith('Prof/')));

  const back3Q = grouped.optionalGroups.find((g) => g.id === 'view_back34');
  assert.equal(back3Q?.targetPsdFolder, 'View-Back-3Q');
  assert.equal(back3Q?.isViewGroup, true);

  const back0 = grouped.optionalGroups.find((g) => g.id === 'view_back0');
  assert.equal(back0?.targetPsdFolder, 'View-Back-0');
  assert.equal(back0?.isViewGroup, true);

  const sharedArms = grouped.optionalGroups.find((g) => g.id === 'shared_arms');
  assert.equal(sharedArms?.targetPsdFolder, 'Shared');
  assert.equal(sharedArms?.isViewGroup, false);
});

function makeSummary(path: string, zIndex = 1): PsdLayerSummary {
  return {
    path,
    name: path.split('/').pop() || path,
    x: 400,
    y: 400,
    w: 200,
    h: 200,
    zIndex,
  };
}

test('autoMatchPsdLayers strictly isolates View-* layers from Shared slots and avoids cross-view leaks', () => {
  const rawLayers: Record<string, PsdLayerSummary> = {
    'View-Front/Head-Base': makeSummary('View-Front/Head-Base', 1),
    'View-Front/Legs-Front': makeSummary('View-Front/Legs-Front', 2),
    'View-Front/Nose': makeSummary('View-Front/Nose', 3),
    'View-3Q/Head-Base': makeSummary('View-3Q/Head-Base', 4),
    'View-3Q/Legs-3Q': makeSummary('View-3Q/Legs-3Q', 5),
    'Shared/Torso/Color': makeSummary('Shared/Torso/Color', 6),
    'Shared/Legs-Side': makeSummary('Shared/Legs-Side', 7),
    'View-Side/Head-Base': makeSummary('View-Side/Head-Base', 8),
  };

  const matched = autoMatchPsdLayers(rawLayers, null, true, 1000);

  // View-specific legs map ONLY to their own view slots, never Shared Body/Legs-*
  assert.equal(matched.slotMap['Frt/Body/Legs-F'], 'View-Front/Legs-Front');
  assert.equal(matched.slotMap['Body/Legs-F'], undefined);

  assert.equal(matched.slotMap['Aren/Body/Legs-S'], 'View-3Q/Legs-3Q');
  assert.equal(matched.slotMap['Body/Legs-S'], undefined);

  // Shared torso and shared profile legs map ONLY to Body/*, never leaked into view overrides
  assert.equal(matched.slotMap['Body/Torso/Base'], 'Shared/Torso/Color');
  assert.equal(matched.slotMap['Frt/Body/Torso/Base'], undefined);
  assert.equal(matched.slotMap['Aren/Body/Torso/Base'], undefined);

  assert.equal(matched.slotMap['Body/Legs-Side'], 'Shared/Legs-Side');
  assert.equal(matched.slotMap['Prof/Body/Legs-Side'], undefined);

  // View-Front/Nose must NEVER leak into View-3Q's Aren/Face/Nose
  assert.equal(matched.slotMap['Frt/Face/Nose'], 'View-Front/Nose');
  assert.equal(matched.slotMap['Aren/Face/Nose'], undefined);
});

test('Variant assignment helpers resolve per-view folders, nested children, and touched auto-sync', () => {
  const rigDef = createFlexibleRigDefinition(
    'vtest',
    'VTest',
    {
      eyesLeftFolder: 'Shared/Eye-Left',
      armsLeftFrontFolder: 'Shared/Arm-Left-Over',
      handsLeftFolder: 'Shared/Arm-Left-Over/Hands',
    },
    [],
    {
      viewVariantFolders: {
        q3: { eyesRightFolder: 'View-3Q/Eye-Far' },
        profile: { mouthFolder: 'View-Side/Mouth-Side' },
      },
    }
  );

  assert.equal(detectVariantScopeFromPath('View-3Q/Eye-Far'), 'q3');
  assert.equal(detectVariantScopeFromPath('Shared/Eye-Left'), 'shared');

  const q3EyeFolder = getVariantAssignmentsForFolder(
    'View-3Q/Eye-Far',
    rigDef.variantFolders,
    rigDef.viewVariantFolders
  );
  assert.deepEqual(q3EyeFolder, [
    { field: 'eyesRightFolder', folderPath: 'View-3Q/Eye-Far', scope: 'q3' },
  ]);

  // Nested child inside hands prefers most-specific folder first
  const handChild = findAncestorVariantAssignments(
    'Shared/Arm-Left-Over/Hands/Fist',
    rigDef.variantFolders,
    rigDef.viewVariantFolders
  );
  assert.equal(handChild[0].field, 'handsLeftFolder');
  assert.equal(handChild[1].field, 'armsLeftFrontFolder');

  // Nested layer inside per-view Eye-Far resolves its view-scoped parent variant folder
  const farChild = findAncestorVariantAssignments(
    'View-3Q/Eye-Far/Open/Base',
    rigDef.variantFolders,
    rigDef.viewVariantFolders
  );
  assert.deepEqual(farChild, [
    { field: 'eyesRightFolder', folderPath: 'View-3Q/Eye-Far', scope: 'q3' },
  ]);

  const viewEyeOverrides = listViewVariantAssignmentsForField(
    'eyesRightFolder',
    rigDef.viewVariantFolders
  );
  assert.equal(viewEyeOverrides.length, 1);
  assert.equal(viewEyeOverrides[0].angle, 'q3');

  // Auto-detect profile variants & merge touched paths without overwriting existing
  const rawLayers: Record<string, RawLayerMeta> = {
    'Shared/Eye-Left/Open/Base': makeSummary('Shared/Eye-Left/Open/Base', 1),
    'View-Side/Mouth-Side/Neutral/A': makeSummary('View-Side/Mouth-Side/Neutral/A', 2),
    'View-Side/Eye-Side/Open/Base': makeSummary('View-Side/Eye-Side/Open/Base', 3),
    'View-Side/Brow-Side/Neutral': makeSummary('View-Side/Brow-Side/Neutral', 4),
    'Shared/Mouth/Neutral/A': makeSummary('Shared/Mouth/Neutral/A', 5),
  };

  const detected = autoDetectVariantFoldersByView(rawLayers, { rawLayers, canvasWidth: 1000 });
  assert.equal(detected.byView.profile?.mouthFolder, 'View-Side/Mouth-Side');
  assert.equal(detected.byView.profile?.eyesLeftFolder, 'View-Side/Eye-Side');
  assert.equal(detected.byView.profile?.browsLeftFolder, 'View-Side/Brow-Side');

  const merged = mergeTouchedVariantFolders(
    rigDef,
    rawLayers,
    ['View-Side/Eye-Side/Open/Base'],
    1000
  );
  assert.ok(merged);
  // Newly touched Profile eye folder was auto-assigned
  assert.equal(merged.viewVariantFolders?.profile?.eyesLeftFolder, 'View-Side/Eye-Side');
  // Untouched Shared/Mouth remains unassigned
  assert.equal(merged.variantFolders.mouthFolder, undefined);
});

