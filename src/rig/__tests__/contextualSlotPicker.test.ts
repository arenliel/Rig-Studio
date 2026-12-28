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
  resolveSlotInheritanceInfo,
} from '../contextualSlotPicker';
import { autoDetectVariantFoldersByView, type RawLayerMeta } from '../nomenclature';
import { autoMatchPsdLayers, type PsdLayerSummary } from '../psdImporter';
import { findSharedTargetSlot } from '../psdStandardTools';
import {
  buildRigBundleFromRaw,
  createDefaultArenRigDefinition,
  createFlexibleRigDefinition,
  getCanonicalSlots,
} from '../rigLoader';
import { getNodeTripletInfo, hasNodeTriplet } from '../slotMapping';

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

test('getContextualBaseSlotGroups gives calm Variantes hint for Shared Arm layers (Variantes owns arms/hands)', () => {
  const slots = getCanonicalSlots();
  const res = getContextualBaseSlotGroups(
    'Shared/Arm-Left-Over/Hand-On-Chest',
    slots,
    {},
    false
  );
  assert.equal(res.shownCount, 0);
  assert.equal(res.groups.length, 0);
  assert.ok(res.contextHint && res.contextHint.includes('Variantes'));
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

test('groupSlotsForSummary separates required slots from view- and shared-grouped optional parts (without duplicate shared_arms)', () => {
  const slots = getCanonicalSlots();
  const grouped = groupSlotsForSummary(slots, {
    'Body/Torso/Base': 'Shared/Torso/Color',
    'Shared/Neck/Base/Color': 'Shared/Neck/Color',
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
  assert.equal(groupIds.includes('shared_arms' as never), false);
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

  const sharedBody = grouped.optionalGroups.find((g) => g.id === 'shared_body');
  assert.equal(sharedBody?.targetPsdFolder, 'Shared');
  assert.equal(sharedBody?.isViewGroup, false);
  assert.ok(sharedBody?.slots.some((s) => s.internalPath === 'Shared/Neck/Base/Color'));
  assert.ok(sharedBody?.slots.some((s) => s.internalPath === 'Shared/Face/Nose'));
  assert.ok(sharedBody?.slots.some((s) => s.internalPath === 'Shared/Mole'));

  // Inherited Shared Torso & Neck should not inflate emptyCount in View-3Q or View-Front
  const q3Group = grouped.optionalGroups.find((g) => g.id === 'view_q3');
  assert.ok(q3Group);
  const q3WithNoShared = groupSlotsForSummary(slots, {}).optionalGroups.find((g) => g.id === 'view_q3');
  assert.ok(q3WithNoShared && q3Group.emptyCount < q3WithNoShared.emptyCount);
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

const FAKE_IMG = { naturalWidth: 100, naturalHeight: 100, width: 100, height: 100 } as HTMLImageElement;

test('PSD Shared/Torso + View-3Q/Neck C·S·L regression: never hijacks Torso with Neck leaves, unifies C·S·L, and tracks inheritance', () => {
  const rawPaths = [
    'View-Front/Head-Base',
    'View-Front/Hair-Over',
    'View-3Q/Head-Base',
    'View-3Q/Neck/Color',
    'View-3Q/Neck/Shadow',
    'View-3Q/Neck/Line',
    'View-3Q/Neck/Shirt-Under',
    'View-3Q/Neck/Shirt-Over',
    'Shared/Torso/Color',
    'Shared/Torso/Shadow',
    'Shared/Torso/Line',
    'Shared/Neck/Color',
    'Shared/Neck/Shadow',
    'Shared/Neck/Line',
    'Shared/Neck/Shirt-Under',
    'Shared/Neck/Shirt-Over',
    'Shared/Facial-Features/Mole',
  ];
  const rawLayers: Record<string, PsdLayerSummary> = {};
  const rawImages: Record<string, HTMLImageElement> = {};
  rawPaths.forEach((p, idx) => {
    rawLayers[p] = makeSummary(p, idx + 1);
    rawImages[p] = FAKE_IMG;
  });

  const matched = autoMatchPsdLayers(rawLayers, null, true, 1200);

  // Critical bug check: View-3Q/Neck/* MUST NEVER leak into Aren/Body/Torso/*
  assert.equal(matched.slotMap['Aren/Body/Torso/Base'], undefined);
  assert.equal(matched.slotMap['Frt/Body/Torso/Base'], undefined);
  assert.equal(matched.slotMap['Body/Torso/Base'], 'Shared/Torso/Color');

  // Neck: Shared maps to Shared/Neck/Base/Color, View-3Q maps own Neck, Frontal stays unmapped (inherits Shared)
  assert.equal(matched.slotMap['Shared/Neck/Base/Color'], 'Shared/Neck/Color');
  assert.equal(matched.slotMap['Aren/Neck/Base/Color'], 'View-3Q/Neck/Color');
  assert.equal(matched.slotMap['Frt/Neck/Base/Color'], undefined);
  assert.equal(matched.slotMap['Shared/Mole'], 'Shared/Facial-Features/Mole');

  const bundle = buildRigBundleFromRaw(
    'regression_psd.psd',
    true,
    1200,
    1200,
    rawLayers,
    rawImages,
    matched.slotMap,
    createFlexibleRigDefinition('reg_1', 'Reg Test', {})
  );

  // Torso C·S·L auto-mounted cleanly from unified slot
  assert.equal(bundle.nodes['Body/Torso/Base']?.sourcePath, 'Shared/Torso/Color');
  assert.equal(bundle.nodes['Body/Torso/Shadow']?.sourcePath, 'Shared/Torso/Shadow');
  assert.equal(bundle.nodes['Body/Torso/Line']?.sourcePath, 'Shared/Torso/Line');
  assert.equal(hasNodeTriplet(bundle.nodes, 'Body/Torso/Base'), true);

  // View-3Q Neck C·S·L own + Frontal Neck C·S·L inherited from Shared + Shared Mole inherited
  assert.equal(bundle.nodes['Aren/Neck/Base/Color']?.provenance, 'own');
  assert.equal(bundle.nodes['Aren/Neck/Base/Shadow']?.sourcePath, 'View-3Q/Neck/Shadow');
  assert.equal(bundle.nodes['Aren/Neck/Base/Line']?.sourcePath, 'View-3Q/Neck/Line');
  assert.equal(getNodeTripletInfo(bundle.nodes, 'Aren/Neck/Base/Color').hasTriplet, true);

  assert.equal(bundle.nodes['Frt/Neck/Base/Color']?.provenance, 'shared');
  assert.equal(bundle.nodes['Frt/Neck/Base/Shadow']?.sourcePath, 'Shared/Neck/Shadow');
  assert.equal(bundle.nodes['Frt/Neck/Base/Line']?.sourcePath, 'Shared/Neck/Line');
  assert.equal(bundle.nodes['Frt/Mole']?.provenance, 'shared');
  assert.equal(bundle.nodes['Aren/Mole']?.provenance, 'shared');

  // Inheritance info for UI Montaje
  const q3TorsoInfo = resolveSlotInheritanceInfo(
    { internalPath: 'Aren/Body/Torso/Base' },
    bundle.slotMap,
    bundle.nodes
  );
  assert.equal(q3TorsoInfo.status, 'inherited_shared');
  assert.equal(q3TorsoInfo.effectiveRawPath, 'Shared/Torso/Color');

  const frNeckInfo = resolveSlotInheritanceInfo(
    { internalPath: 'Frt/Neck/Base/Color' },
    bundle.slotMap,
    bundle.nodes
  );
  assert.equal(frNeckInfo.status, 'inherited_shared');
  assert.equal(frNeckInfo.sharedSourceSlot, 'Shared/Neck/Base/Color');

  const q3NeckInfo = resolveSlotInheritanceInfo(
    { internalPath: 'Aren/Neck/Base/Color' },
    bundle.slotMap,
    bundle.nodes
  );
  assert.equal(q3NeckInfo.status, 'own');
  assert.equal(q3NeckInfo.mappedRawPath, 'View-3Q/Neck/Color');

  // View-3Q own Neck without Shadow must NOT borrow Shared/Neck/Shadow
  const noShadowLayers = { ...rawLayers };
  delete noShadowLayers['View-3Q/Neck/Shadow'];
  const bundleNoQ3Shadow = buildRigBundleFromRaw(
    'regression_psd_noshadow.psd',
    true,
    1200,
    1200,
    noShadowLayers,
    rawImages,
    matched.slotMap,
    createFlexibleRigDefinition('reg_2', 'Reg Test 2', {})
  );
  assert.equal(bundleNoQ3Shadow.nodes['Aren/Neck/Base/Color']?.sourcePath, 'View-3Q/Neck/Color');
  assert.equal(bundleNoQ3Shadow.nodes['Aren/Neck/Base/Shadow'], undefined);
  assert.equal(bundleNoQ3Shadow.nodes['Frt/Neck/Base/Shadow']?.sourcePath, 'Shared/Neck/Shadow');
});

test('Folder path selection & aren_legacy Neck/Base + Neck/Line parent-up triplet compatibility', () => {
  const rawLayers: Record<string, PsdLayerSummary> = {
    'Shared/Torso/Color': makeSummary('Shared/Torso/Color', 1),
    'Shared/Torso/Shadow': makeSummary('Shared/Torso/Shadow', 2),
    'Shared/Torso/Line': makeSummary('Shared/Torso/Line', 3),
    'View-Front/Neck/Base/Color': makeSummary('View-Front/Neck/Base/Color', 4),
    'View-Front/Neck/Base/Shadow': makeSummary('View-Front/Neck/Base/Shadow', 5),
    'View-Front/Neck/Line': makeSummary('View-Front/Neck/Line', 6),
  };
  const rawImages: Record<string, HTMLImageElement> = {};
  Object.keys(rawLayers).forEach((k) => {
    rawImages[k] = FAKE_IMG;
  });

  // Assigning component folder directly resolves to full C·S·L triplet
  const folderBundle = buildRigBundleFromRaw(
    'folder_pick.psd',
    true,
    1000,
    1000,
    rawLayers,
    rawImages,
    {
      'Body/Torso/Base': 'Shared/Torso',
      'Frt/Neck/Base/Color': 'View-Front/Neck/Base/Color',
    },
    createDefaultArenRigDefinition(1000)
  );
  assert.equal(folderBundle.nodes['Body/Torso/Base']?.sourcePath, 'Shared/Torso/Color');
  assert.equal(folderBundle.nodes['Body/Torso/Shadow']?.sourcePath, 'Shared/Torso/Shadow');
  assert.equal(folderBundle.nodes['Body/Torso/Line']?.sourcePath, 'Shared/Torso/Line');
  assert.equal(folderBundle.nodes['Frt/Neck/Base/Color']?.sourcePath, 'View-Front/Neck/Base/Color');
  assert.equal(folderBundle.nodes['Frt/Neck/Base/Shadow']?.sourcePath, 'View-Front/Neck/Base/Shadow');
  assert.equal(folderBundle.nodes['Frt/Neck/Base/Line']?.sourcePath, 'View-Front/Neck/Line');

  // findSharedTargetSlot targets canonical Shared slots for Body, Neck, and inheritable Face parts
  assert.equal(findSharedTargetSlot('Frt/Body/Torso/Base'), 'Body/Torso/Base');
  assert.equal(findSharedTargetSlot('Aren/Neck/Base/Color'), 'Shared/Neck/Base/Color');
  assert.equal(findSharedTargetSlot('Frt/Face/Nose'), 'Shared/Face/Nose');
  assert.equal(findSharedTargetSlot('Frt/Mole'), 'Shared/Mole');
});


