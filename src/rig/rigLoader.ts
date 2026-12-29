import {
  ARM_INTENT_LABELS,
  detectArmPoseIntent,
  getArmPoseRuleKey,
} from './armResolver';
import { HEAD_ANGLE_LABELS, RIG_CONSTANTS } from './defaultProfiles';
import {
  detectViewsFromRawLayers,
  extractArmAngleToken,
  isClosedEyeStateName,
  normalizeToken,
  parseLayerNomenclature,
  parseRefAnchorLayer,
  scanEyeFolder,
  scanMouthFolder,
  scanSimpleFolder,
} from './nomenclature';
import { hasNodeTriplet } from './slotMapping';
import type {
  BodySlotId,
  CharacterView,
  CustomArmCombination,
  CustomRigSlotDef,
  CustomSlotParent,
  DiscoveredArmPose,
  DiscoveredUpperArm,
  HeadAngle,
  HeadSlotId,
  MouthChartId,
  RawManifestNode,
  ReactionFlag,
  RigAssetBundle,
  RigCapabilities,
  RigDefinition,
  RigImportWarning,
  RigLayerAsset,
  RigViewPivots,
  SlotProvenanceKind,
  VariantGroupAssignments,
} from '../types/rig';

export type RigSlotCategory =
  | 'Vista 3/4'
  | 'Vista Frontal (0)'
  | 'Vista Perfil 90° (Opcional)'
  | 'Vista Espalda 3/4 (Opcional)'
  | 'Vista Espalda 0 (Opcional)'
  | 'Cuerpo Compartido (Shared)'
  | 'Brazos, Manos y Reacciones';

export interface RemapSlotSpec {
  internalPath: string;
  defaultRawPath: string;
  label: string;
  category: RigSlotCategory;
  dx: number;
  dy: number;
  optional?: boolean;
  isMinimumViable?: boolean;
}

export interface RawLayerEntry {
  path: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
}

export const SH = -82;

const CANONICAL_ARM_LEAVES = new Set([
  'Resting-Down-0°',
  '0°',
  '45°',
  'Palm-Up-45°',
  '75°',
  'Pointing-Up-75°',
  'On-Waist-75°',
]);

const PRO_ARM_LABELS: Record<string, string> = {
  'Hand-On-Chest': 'Mano en el Pecho',
  'Behind-Back': 'Detrás de la Espalda',
};

export function createDefaultArenRigDefinition(
  canvasWidth = 2048,
  overrides?: Partial<RigDefinition>
): RigDefinition {
  const cx = Math.round(canvasWidth / 2);
  return {
    id: overrides?.id || 'character-base',
    name: overrides?.name || 'Personaje (Base)',
    isSystemDefault: overrides?.isSystemDefault ?? true,
    rigMode: 'aren_legacy',
    viewAnchors: {
      centerOffsetX: 0,
      q3MouthOffsetX: Math.round(-canvasWidth * 0.04),
      q3NearEyeOffsetX: Math.round(-canvasWidth * 0.042),
      q3FarEarOffsetX: Math.round(-canvasWidth * 0.004),
      ...(overrides?.viewAnchors || {}),
    },
    headPivot: overrides?.headPivot || { x: cx, y: Math.round(canvasWidth * 0.34) },
    neckPivot: overrides?.neckPivot || { x: cx, y: Math.round(canvasWidth * 0.42) },
    bodySquashPivot: overrides?.bodySquashPivot || { x: cx, y: Math.round(canvasWidth * 0.9) },
    variantFolders: {
      mouthFolder: 'Front-View/Mouth',
      eyesLeftFolder: 'Front-View/Left-Side/Eye',
      eyesRightFolder: 'Front-View/Far-Eye/Eyes',
      browsLeftFolder: 'Front-View/Left-Side/Eyebrow',
      browsRightFolder: 'Front-View/Far-Eye/Eyebrows',
      armsLeftBehindFolder: 'Front-View/Left-Arm-Behind',
      armsLeftFrontFolder: 'Front-View/Left-Arm-Front',
      armsRightBehindFolder: 'Front-View/Right-Arm-Behind',
      armsRightFrontFolder: 'Front-View/Right-Arm-Front',
      handsLeftFolder: 'Front-View/Left-Arm-Split/Hands',
      handsRightFolder: 'Front-View/Right-Arm-Split/Hands',
      ...(overrides?.variantFolders || {}),
    },
    customSlots: overrides?.customSlots || [],
    ...(overrides?.viewVariantFolders ? { viewVariantFolders: overrides.viewVariantFolders } : {}),
    ...(overrides?.viewOverrides ? { viewOverrides: overrides.viewOverrides } : {}),
    ...(overrides?.detectedViews ? { detectedViews: overrides.detectedViews } : {}),
    ...(overrides?.parentHierarchy ? { parentHierarchy: overrides.parentHierarchy } : {}),
    ...(overrides?.parentHierarchyByView ? { parentHierarchyByView: overrides.parentHierarchyByView } : {}),
    hierarchyCompensation: overrides?.hierarchyCompensation ?? 'additive_from_bind',
    ...(overrides?.armRigConfig ? { armRigConfig: overrides.armRigConfig } : {}),
    ...(overrides?.customArmCombinations ? { customArmCombinations: overrides.customArmCombinations } : {}),
    ...(overrides?.bodyPoses ? { bodyPoses: overrides.bodyPoses } : {}),
    ...(overrides?.bridgePoses ? { bridgePoses: overrides.bridgePoses } : {}),
    ...(overrides?.turnCalibrationProfile ? { turnCalibrationProfile: overrides.turnCalibrationProfile } : {}),
    ...(overrides?.clipToHeadBase ? { clipToHeadBase: overrides.clipToHeadBase } : {}),
    ...(overrides?.facialRigRules ? { facialRigRules: overrides.facialRigRules } : {}),
    ...(overrides?.shadowRigRules ? { shadowRigRules: overrides.shadowRigRules } : {}),
    ...(overrides?.pivotsByView ? { pivotsByView: overrides.pivotsByView } : {}),
    ...(overrides?.disableFrontalAutoMirror !== undefined
      ? { disableFrontalAutoMirror: overrides.disableFrontalAutoMirror }
      : {}),
    ...(overrides?.variantAiNotes ? { variantAiNotes: overrides.variantAiNotes } : {}),
  };
}

export function createFlexibleRigDefinition(
  id: string,
  name: string,
  variantFolders: VariantGroupAssignments = {},
  customSlots: CustomRigSlotDef[] = [],
  overrides?: Partial<RigDefinition>
): RigDefinition {
  return {
    id,
    name,
    isSystemDefault: false,
    rigMode: 'flexible_standard',
    viewAnchors: {
      centerOffsetX: 0,
      q3MouthOffsetX: 0,
      q3NearEyeOffsetX: 0,
      q3FarEarOffsetX: 0,
      ...(overrides?.viewAnchors || {}),
    },
    headPivot: overrides?.headPivot || { x: 1024, y: 696 },
    neckPivot: overrides?.neckPivot || { x: 1024, y: 860 },
    bodySquashPivot: overrides?.bodySquashPivot || { x: 1024, y: 1843 },
    variantFolders,
    customSlots,
    ...(overrides?.viewVariantFolders ? { viewVariantFolders: overrides.viewVariantFolders } : {}),
    ...(overrides?.viewOverrides ? { viewOverrides: overrides.viewOverrides } : {}),
    ...(overrides?.detectedViews ? { detectedViews: overrides.detectedViews } : {}),
    ...(overrides?.parentHierarchy ? { parentHierarchy: overrides.parentHierarchy } : {}),
    ...(overrides?.parentHierarchyByView ? { parentHierarchyByView: overrides.parentHierarchyByView } : {}),
    hierarchyCompensation: overrides?.hierarchyCompensation ?? 'additive_from_bind',
    ...(overrides?.armRigConfig ? { armRigConfig: overrides.armRigConfig } : {}),
    ...(overrides?.customArmCombinations ? { customArmCombinations: overrides.customArmCombinations } : {}),
    ...(overrides?.bodyPoses ? { bodyPoses: overrides.bodyPoses } : {}),
    ...(overrides?.bridgePoses ? { bridgePoses: overrides.bridgePoses } : {}),
    ...(overrides?.turnCalibrationProfile ? { turnCalibrationProfile: overrides.turnCalibrationProfile } : {}),
    ...(overrides?.clipToHeadBase ? { clipToHeadBase: overrides.clipToHeadBase } : {}),
    ...(overrides?.facialRigRules ? { facialRigRules: overrides.facialRigRules } : {}),
    ...(overrides?.shadowRigRules ? { shadowRigRules: overrides.shadowRigRules } : {}),
    ...(overrides?.pivotsByView ? { pivotsByView: overrides.pivotsByView } : {}),
    ...(overrides?.disableFrontalAutoMirror !== undefined
      ? { disableFrontalAutoMirror: overrides.disableFrontalAutoMirror }
      : {}),
    ...(overrides?.variantAiNotes ? { variantAiNotes: overrides.variantAiNotes } : {}),
  };
}

/**
 * Generates all canonical internal rig paths and their default source paths.
 */
export function getCanonicalSlots(centerOffsetX = SH, q3FarEarOffsetX?: number): RemapSlotSpec[] {
  const slots: RemapSlotSpec[] = [];
  const farEarDx = q3FarEarOffsetX ?? (centerOffsetX === 0 ? 0 : centerOffsetX - 8);

  const addViewSlots = (
    prefix: 'Aren' | 'Frt' | 'Prof' | 'Back34' | 'Back0',
    cat: RigSlotCategory,
    viewFolder: string,
    dx: number,
    optional = false,
    allowMvp = false,
    isBack = false,
    legsKey: 'Legs-F' | 'Legs-S' | 'Legs-Side' | 'Legs-Back-3Q' | 'Legs-Back-0' = 'Legs-S'
  ) => {
    slots.push(
      { internalPath: `${prefix}/Back-Hair`, defaultRawPath: `${viewFolder}/Hair-Under`, label: `${cat} · Cabello Trasero (Hair-Under)`, category: cat, dx, dy: 0, optional: optional || true },
      { internalPath: `${prefix}/Head-Base`, defaultRawPath: `${viewFolder}/Head-Base`, label: `${cat} · Cráneo Base (Head-Base)`, category: cat, dx, dy: 0, optional, isMinimumViable: allowMvp },
      { internalPath: `${prefix}/Front-Hair`, defaultRawPath: `${viewFolder}/Hair-Over`, label: `${cat} · Cabello Delantero (Hair-Over)`, category: cat, dx, dy: 0, optional: true },
      { internalPath: `${prefix}/Middle-Lock`, defaultRawPath: `${viewFolder}/Middle-Lock`, label: `${cat} · Mechón Central (Middle-Lock)`, category: cat, dx, dy: 0, optional: true },
      {
        internalPath: `${prefix}/Left-Ear`,
        defaultRawPath: `${viewFolder}/${
          prefix === 'Prof'
            ? 'Ear-Side'
            : prefix === 'Aren' || prefix === 'Back34'
              ? 'Ear-Near'
              : 'Ear-Left'
        }`,
        label:
          prefix === 'Prof'
            ? `${cat} · Oreja (Ear-Side)`
            : prefix === 'Aren' || prefix === 'Back34'
              ? `${cat} · Oreja Cercana (Ear-Near)`
              : `${cat} · Oreja Izquierda (Ear-Left)`,
        category: cat,
        dx,
        dy: 0,
        optional: true,
      },
      { internalPath: `${prefix}/Neck/Shirt-Back`, defaultRawPath: `${viewFolder}/Neck/Shirt/Under`, label: `${cat} · Cuello Camisa · Under`, category: cat, dx, dy: 0, optional: true },
      { internalPath: `${prefix}/Neck/Base/Color`, defaultRawPath: `${viewFolder}/Neck/Base/Color`, label: `${cat} · Cuello Base [C·S·L]`, category: cat, dx, dy: 0, optional: true },
      { internalPath: `${prefix}/Neck/Shirt-Front`, defaultRawPath: `${viewFolder}/Neck/Shirt/Over`, label: `${cat} · Cuello Camisa · Over`, category: cat, dx, dy: 0, optional: true },
      { internalPath: `${prefix}/Body/Torso/Base`, defaultRawPath: `${viewFolder}/Torso/Color`, label: `${cat} · Torso Propio [C·S·L] (Opcional vs Shared)`, category: cat, dx, dy: 0, optional: true },
      { internalPath: `${prefix}/Body/${legsKey}`, defaultRawPath: `${viewFolder}/Legs`, label: `${cat} · Piernas Propias (Opcional vs Shared)`, category: cat, dx, dy: 0, optional: true }
    );
    if (!isBack) {
      slots.push(
        { internalPath: `${prefix}/Face/Resting-Mouth/Face-Hair`, defaultRawPath: `${viewFolder}/Facial-Features/Face-Hair`, label: `${cat} · Vello Facial (Face-Hair)`, category: cat, dx, dy: 0, optional: true },
        { internalPath: `${prefix}/Mole`, defaultRawPath: `${viewFolder}/Facial-Features/Mole`, label: `${cat} · Lunar / Marca (Mole)`, category: cat, dx, dy: 0, optional: true },
        { internalPath: `${prefix}/Face/Nose`, defaultRawPath: `${viewFolder}/${prefix === 'Prof' ? 'Nose-Side' : 'Nose'}`, label: `${cat} · Nariz (Nose)`, category: cat, dx, dy: 0, optional: true }
      );
    }
  };

  // Vista Frontal 0 (Simétrica Left / Right)
  addViewSlots('Frt', 'Vista Frontal (0)', 'View-Front', centerOffsetX, true, true, false, 'Legs-F');
  slots.push({
    internalPath: 'Frt/Right-Ear',
    defaultRawPath: 'View-Front/Ear-Right',
    label: 'Vista Frontal (0) · Oreja Derecha (Ear-Right)',
    category: 'Vista Frontal (0)',
    dx: centerOffsetX,
    dy: 0,
    optional: true,
  });

  // Vista 3/4 (Perspectiva relativa: Near / Far; mapeo interno Left=Near, Right=Far)
  addViewSlots('Aren', 'Vista 3/4', 'View-3Q', centerOffsetX, true, false, false, 'Legs-S');
  slots.push({
    internalPath: 'Aren/Right-Ear',
    defaultRawPath: 'View-3Q/Ear-Far',
    label: 'Vista 3/4 · Oreja Lejana (Ear-Far)',
    category: 'Vista 3/4',
    dx: farEarDx,
    dy: 0,
    optional: true,
  });

  // Cuerpo y Rasgos Compartidos (Shared Base)
  slots.push(
    { internalPath: 'Body/Torso/Base', defaultRawPath: 'Shared/Torso/Color', label: 'Shared · Torso Base [C·S·L]', category: 'Cuerpo Compartido (Shared)', dx: centerOffsetX, dy: 0, isMinimumViable: true },
    { internalPath: 'Shared/Neck/Base/Color', defaultRawPath: 'Shared/Neck/Base/Color', label: 'Shared · Cuello Base [C·S·L]', category: 'Cuerpo Compartido (Shared)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Shared/Neck/Shirt-Back', defaultRawPath: 'Shared/Neck/Shirt/Under', label: 'Shared · Cuello Camisa · Under', category: 'Cuerpo Compartido (Shared)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Shared/Neck/Shirt-Front', defaultRawPath: 'Shared/Neck/Shirt/Over', label: 'Shared · Cuello Camisa · Over', category: 'Cuerpo Compartido (Shared)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Body/Legs-F', defaultRawPath: 'Shared/Legs-Front', label: 'Shared · Piernas Frontal (Legs-Front)', category: 'Cuerpo Compartido (Shared)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Body/Legs-S', defaultRawPath: 'Shared/Legs-3Q', label: 'Shared · Piernas 3/4 (Legs-3Q)', category: 'Cuerpo Compartido (Shared)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Body/Legs-Side', defaultRawPath: 'Shared/Legs-Side', label: 'Shared · Piernas Perfil 90° (Legs-Side)', category: 'Cuerpo Compartido (Shared)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Body/Legs-Back-3Q', defaultRawPath: 'Shared/Legs-Back-3Q', label: 'Shared · Piernas Espalda 3/4 (Opcional)', category: 'Cuerpo Compartido (Shared)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Body/Legs-Back-0', defaultRawPath: 'Shared/Legs-Back-0', label: 'Shared · Piernas Espalda 0 (Opcional)', category: 'Cuerpo Compartido (Shared)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Shared/Face/Nose', defaultRawPath: 'Shared/Nose', label: 'Shared · Nariz Compartida (Nose)', category: 'Cuerpo Compartido (Shared)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Shared/Mole', defaultRawPath: 'Shared/Facial-Features/Mole', label: 'Shared · Lunar / Marca (Mole)', category: 'Cuerpo Compartido (Shared)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Shared/Face/Resting-Mouth/Face-Hair', defaultRawPath: 'Shared/Facial-Features/Face-Hair', label: 'Shared · Vello Facial (Face-Hair)', category: 'Cuerpo Compartido (Shared)', dx: centerOffsetX, dy: 0, optional: true }
  );

  // Vista Perfil 90° (1 Ojo, 1 Ceja, 1 Oreja, 1 Nariz, 1 Boca)
  addViewSlots('Prof', 'Vista Perfil 90° (Opcional)', 'View-Side', centerOffsetX, true, false, false, 'Legs-Side');
  slots.push(
    { internalPath: 'Prof/Face/Eye', defaultRawPath: 'View-Side/Eye-Side', label: 'Vista Perfil 90° · Ojo Único (Eye-Side)', category: 'Vista Perfil 90° (Opcional)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Prof/Face/Eyebrow', defaultRawPath: 'View-Side/Brow-Side', label: 'Vista Perfil 90° · Ceja Única (Brow-Side)', category: 'Vista Perfil 90° (Opcional)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Prof/Face/Mouth', defaultRawPath: 'View-Side/Mouth-Side', label: 'Vista Perfil 90° · Boca Lateral (Mouth-Side)', category: 'Vista Perfil 90° (Opcional)', dx: centerOffsetX, dy: 0, optional: true }
  );

  // Vista Espalda 3/4 y Vista Espalda 0 (Sin ojos, cejas, nariz ni boca)
  addViewSlots('Back34', 'Vista Espalda 3/4 (Opcional)', 'View-Back-3Q', centerOffsetX, true, false, true, 'Legs-Back-3Q');
  slots.push({
    internalPath: 'Back34/Right-Ear',
    defaultRawPath: 'View-Back-3Q/Ear-Far',
    label: 'Vista Espalda 3/4 · Oreja Lejana (Ear-Far, Opcional)',
    category: 'Vista Espalda 3/4 (Opcional)',
    dx: centerOffsetX,
    dy: 0,
    optional: true,
  });

  addViewSlots('Back0', 'Vista Espalda 0 (Opcional)', 'View-Back-0', centerOffsetX, true, false, true, 'Legs-Back-0');
  slots.push({
    internalPath: 'Back0/Right-Ear',
    defaultRawPath: 'View-Back-0/Ear-Right',
    label: 'Vista Espalda 0 · Oreja Derecha (Ear-Right)',
    category: 'Vista Espalda 0 (Opcional)',
    dx: centerOffsetX,
    dy: 0,
    optional: true,
  });

  // Reacciones y Secundarios compartidos (los brazos/manos se asignan por carpeta en Variantes)
  slots.push(
    { internalPath: 'Reactions/Blush', defaultRawPath: 'Shared/Reactions/Blush', label: 'Reacciones · Rubor (Blush)', category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Reactions/Forehead-Shadow', defaultRawPath: 'Shared/Reactions/Forehead-Shadow', label: 'Reacciones · Sombra Dramática', category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Reactions/Sweat-Drop', defaultRawPath: 'Shared/Reactions/Sweat-Drop', label: 'Reacciones · Gota de Sudor', category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Reactions/Anger-Vein', defaultRawPath: 'Shared/Reactions/Anger-Vein', label: 'Reacciones · Vena de Enojo', category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Secondary/Side-Hair-Right', defaultRawPath: 'Shared/Secondary/Side-Hair-Right', label: 'Secundario · Mechón Lateral Der', category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Secondary/Side-Hair-Left', defaultRawPath: 'Shared/Secondary/Side-Hair-Left', label: 'Secundario · Mechón Lateral Izq', category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Secondary/Cloak', defaultRawPath: 'Shared/Secondary/Cloak', label: 'Secundario · Capa / Chaqueta Trasera', category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true }
  );

  return slots;
}

function compactArmFolderToken(raw: string): string {
  return normalizeToken(raw).replace(/[-_\s]+/g, '');
}

function buildArmPoseDiscovery(
  nodes: Record<string, RigLayerAsset>,
  side: 'Left' | 'Right',
  hasSplit: boolean,
  hands: string[],
  customArmCombinations: CustomArmCombination[] = []
): { poses: DiscoveredArmPose[]; upperArms: DiscoveredUpperArm[] } {
  const poses: DiscoveredArmPose[] = [];
  const discoveredUpperArms: DiscoveredUpperArm[] = [];
  let hasUnifiedSplit = false;

  const baseDefs: Array<{ id: string; pass: 'Behind' | 'Front'; label: string; files: string[] }> = [
    { id: 'B.rest', pass: 'Behind', label: 'Descanso (0°)', files: ['Resting-Down-0°', '0°'] },
    { id: 'B.palm', pass: 'Behind', label: 'Palma arriba (45°)', files: ['45°', 'Palm-Up-45°'] },
    { id: 'B.point', pass: 'Behind', label: 'Señalando (75°)', files: ['75°', 'Pointing-Up-75°'] },
    { id: 'F.rest', pass: 'Front', label: 'Descanso (0°)', files: ['Resting-Down-0°', '0°'] },
    { id: 'F.palm', pass: 'Front', label: 'Palma arriba (45°)', files: ['45°', 'Palm-Up-45°'] },
    { id: 'F.waist', pass: 'Front', label: 'En cintura (75°)', files: ['On-Waist-75°', '75°'] },
  ];

  const viewRootEntries: Array<{ root: string; view: CharacterView | 'shared' }> = [
    { root: 'Body', view: 'shared' },
    { root: 'Frt/Body', view: 'fr' },
    { root: 'Aren/Body', view: 'q3' },
    { root: 'Prof/Body', view: 'profile' },
    { root: 'Back34/Body', view: 'back34' },
    { root: 'Back0/Body', view: 'back0' },
  ];
  const viewRoots = viewRootEntries.map((v) => v.root);
  const addedPoseIds = new Set<string>();
  const pushPose = (pose: DiscoveredArmPose) => {
    if (addedPoseIds.has(pose.id)) return;
    addedPoseIds.add(pose.id);
    poses.push(pose);
  };
  const toAvailableViews = (views: Set<CharacterView | 'shared'>): CharacterView[] | undefined => {
    if (views.size === 0 || views.has('shared')) return undefined;
    return Array.from(views) as CharacterView[];
  };
  const mergeViews = (
    target: Map<string, Set<CharacterView | 'shared'>>,
    key: string,
    view: CharacterView | 'shared'
  ) => {
    const s = target.get(key) || new Set<CharacterView | 'shared'>();
    s.add(view);
    target.set(key, s);
  };

  for (const def of baseDefs) {
    if (addedPoseIds.has(def.id)) continue;
    const foundViews = new Set<CharacterView | 'shared'>();
    for (const vr of viewRootEntries) {
      const hasFile = def.files.some((f) => {
        const asset = nodes[`${vr.root}/${side}-Arm-${def.pass}/${f}`];
        return Boolean(asset && asset.w > 0 && asset.h > 0);
      });
      if (hasFile) foundViews.add(vr.view);
    }
    if (foundViews.size > 0) {
      const paths = def.files
        .map((f) => `Body/${side}-Arm-${def.pass}/${f}`)
        .filter((p) =>
          viewRoots.some((root) => {
            const asset = nodes[`${root}/${p.slice('Body/'.length)}`] || nodes[p];
            return Boolean(asset && asset.w > 0 && asset.h > 0);
          })
        );
      if (paths.length > 0) {
        const availViews = toAvailableViews(foundViews);
        pushPose({
          id: def.id,
          side,
          pass: def.pass,
          label: def.label,
          layerPaths: [paths[0]],
          isExtra: false,
          ...(availViews ? { availableViews: availViews } : {}),
        });
      }
    }
  }

  // Discover unified poses inside each pass across shared Body/ and per-view ${pfx}/Body/ overrides:
  // - Full/* => 1-piece full arm swap
  // - Upper-Arm/* + Forearm/* (any hyphen/underscore variation) => 1:1 articulated forearm poses
  // - Hands/* => ignored here (handled separately only when a Hands folder exists)
  (['Behind', 'Front'] as const).forEach((pass) => {
    const grouped = new Map<string, string[]>();
    const groupedViews = new Map<string, Set<CharacterView | 'shared'>>();
    const fullEntries = new Map<string, string>();
    const fullViews = new Map<string, Set<CharacterView | 'shared'>>();
    const upperArms = new Map<string, { key: string; path: string; angle?: string }>();
    const forearms = new Map<string, { key: string; path: string; angle?: string }>();
    const forearmViews = new Map<string, Set<CharacterView | 'shared'>>();

    for (const vr of viewRootEntries) {
      const root = `${vr.root}/${side}-Arm-${pass}/`;
      for (const nodePath of Object.keys(nodes)) {
        if (!nodePath.startsWith(root)) continue;
        if (nodePath.endsWith('__Shadow') || nodePath.endsWith('__Line')) continue;
        const asset = nodes[nodePath];
        if (!asset || asset.w <= 0 || asset.h <= 0) continue;
        const rel = nodePath.slice(root.length);
        const canonicalPath = `Body/${side}-Arm-${pass}/${rel}`;
        const segments = rel.split('/');
        const topSegment = segments[0];
        const topCompact = compactArmFolderToken(topSegment);

        // Skip hands folder (handled by mapHandFolder / nested hand lift)
        if (topCompact === 'hands' || topCompact === 'hand' || topCompact === 'manos' || topCompact === 'mano') {
          continue;
        }

        // Upper-Arm/* (matches Upper-Arm, upper_arm, UpperArm, Brazo-Superior, etc.)
        if (
          topCompact === 'upperarm' ||
          topCompact === 'upper' ||
          topCompact === 'brazosuperior' ||
          topCompact === 'hombro'
        ) {
          const leafKey = segments.slice(1).join('/') || topSegment;
          if (!upperArms.has(leafKey)) {
            const angle = extractArmAngleToken(leafKey);
            upperArms.set(leafKey, {
              key: leafKey,
              path: canonicalPath,
              angle,
            });
            discoveredUpperArms.push({
              key: leafKey,
              path: canonicalPath,
              pass,
              ...(angle ? { angle } : {}),
            });
          }
          continue;
        }

        // Forearm/* (matches Fore-Arm, Forearm, fore_arm, Fore Arm, Antebrazo, etc.)
        if (
          topCompact === 'forearm' ||
          topCompact === 'antebrazo' ||
          topCompact === 'fore'
        ) {
          const leafKey = segments.slice(1).join('/') || topSegment;
          mergeViews(forearmViews, leafKey, vr.view);
          if (!forearms.has(leafKey)) {
            forearms.set(leafKey, {
              key: leafKey,
              path: canonicalPath,
              angle: extractArmAngleToken(leafKey),
            });
          }
          continue;
        }

        // Full/* explicit 1-piece arm swaps (acumular TODAS las vistas antes de registrar pose)
        if (topCompact === 'full' || topCompact === 'completo') {
          const leafKey = segments.slice(1).join('/') || topSegment;
          mergeViews(fullViews, leafKey, vr.view);
          if (!fullEntries.has(leafKey)) {
            fullEntries.set(leafKey, canonicalPath);
          }
          continue;
        }

        if (CANONICAL_ARM_LEAVES.has(rel) || CANONICAL_ARM_LEAVES.has(topSegment)) continue;
        mergeViews(groupedViews, topSegment, vr.view);
        mergeViews(groupedViews, canonicalPath, vr.view);
        const prev = grouped.get(topSegment) || [];
        if (!prev.includes(canonicalPath)) {
          grouped.set(topSegment, [...prev, canonicalPath]);
        }
      }
    }

    for (const [leafKey, canonicalPath] of fullEntries.entries()) {
      const friendly = PRO_ARM_LABELS[leafKey] || leafKey;
      const availViews = toAvailableViews(fullViews.get(leafKey) || new Set());
      pushPose({
        id: `ext:${pass}:Full/${leafKey}`,
        side,
        pass,
        label: `${friendly} (completo)`,
        layerPaths: [canonicalPath],
        isExtra: true,
        isSplit: false,
        ...(availViews ? { availableViews: availViews } : {}),
      });
    }

    // Extra / custom non-standard entries:
    // NEVER bundle multiple sibling variant layers into one stacked draw!
    for (const [groupName, layerPaths] of grouped.entries()) {
      const sorted = layerPaths.sort((a, b) => (nodes[a]?.zIndex || 0) - (nodes[b]?.zIndex || 0));
      if (sorted.length === 1) {
        const friendlyName = PRO_ARM_LABELS[groupName] || groupName;
        const availViews = toAvailableViews(groupedViews.get(sorted[0]) || new Set());
        pushPose({
          id: `ext:${pass}:${groupName}`,
          side,
          pass,
          label: friendlyName,
          layerPaths: [sorted[0]],
          isExtra: true,
          isSplit: false,
          ...(availViews ? { availableViews: availViews } : {}),
        });
      } else {
        for (const singlePath of sorted) {
          const leafName = singlePath.split('/').pop() || groupName;
          const friendlyLeaf = PRO_ARM_LABELS[leafName] || leafName;
          const friendlyGroup = PRO_ARM_LABELS[groupName] || groupName;
          const availViews = toAvailableViews(groupedViews.get(singlePath) || new Set());
          pushPose({
            id: `ext:${pass}:${groupName}/${leafName}`,
            side,
            pass,
            label: `${friendlyGroup} · ${friendlyLeaf}`,
            layerPaths: [singlePath],
            isExtra: true,
            isSplit: false,
            ...(availViews ? { availableViews: availViews } : {}),
          });
        }
      }
    }

    // 1:1 Forearm -> Upper-Arm poses (NO cartesian product explosion!)
    const upperList = Array.from(upperArms.values()).sort((a, b) =>
      a.key.localeCompare(b.key, undefined, { numeric: true })
    );
    const foreList = Array.from(forearms.values()).sort((a, b) =>
      a.key.localeCompare(b.key, undefined, { numeric: true })
    );

    if (foreList.length > 0) {
      hasUnifiedSplit = true;
      for (const fo of foreList) {
        // Default 1:1 Upper-Arm match: exact angle token first, else first available Upper-Arm
        const matchedUpper =
          (fo.angle ? upperList.find((u) => u.angle === fo.angle) : undefined) ||
          upperList[0] ||
          undefined;
        const matchAngle = matchedUpper?.angle && fo.angle === matchedUpper.angle
          ? fo.angle
          : fo.angle || matchedUpper?.angle;
        const friendlyFore = PRO_ARM_LABELS[fo.key] || fo.key;
        const availViews = toAvailableViews(forearmViews.get(fo.key) || new Set());
        pushPose({
          id: matchedUpper
            ? `split:${pass}:${matchedUpper.key}|${fo.key}`
            : `split:${pass}:none|${fo.key}`,
          side,
          pass,
          label: friendlyFore,
          layerPaths: matchedUpper ? [matchedUpper.path, fo.path] : [fo.path],
          isExtra: true,
          isSplit: true,
          ...(matchedUpper ? { upperArmPath: matchedUpper.path } : {}),
          forearmPath: fo.path,
          ...(matchAngle ? { matchAngle } : {}),
          ...(availViews ? { availableViews: availViews } : {}),
        });
      }
    }
  });

  // Legacy Arm-{Side}-Split support (only when no unified Upper-Arm+Forearm poses exist)
  if (hasSplit && !hasUnifiedSplit) {
    poses.push({
      id: 'split:Front',
      side,
      pass: 'Front',
      label: hands.length > 0 ? `Articulado · Codo + Mano (${hands.length})` : 'Articulado · Codo',
      layerPaths: [`Body/${side}-Upper-Arm`, `Body/${side}-Forearm`],
      isExtra: true,
      isSplit: true,
      upperArmPath: `Body/${side}-Upper-Arm`,
      forearmPath: `Body/${side}-Forearm`,
    });
  }

  // Register custom Upper-Arm + Forearm/PNG combinations created by the user in Studio
  for (const combo of customArmCombinations) {
    if (combo.side !== side) continue;
    const upperNode =
      nodes[combo.upperArmPath] ||
      nodes[`Frt/${combo.upperArmPath}`] ||
      nodes[`Aren/${combo.upperArmPath}`];
    const foreNode =
      nodes[combo.forearmPath] ||
      nodes[`Frt/${combo.forearmPath}`] ||
      nodes[`Aren/${combo.forearmPath}`];
    if (!foreNode && !upperNode) continue;
    const matchAngle =
      extractArmAngleToken(combo.upperArmPath) ||
      extractArmAngleToken(combo.forearmPath);
    const foreName =
      combo.label ||
      combo.forearmPath.split('/').pop() ||
      'Combinación';
    pushPose({
      id: combo.id,
      side,
      pass: combo.pass,
      label: foreName,
      layerPaths: [combo.upperArmPath, combo.forearmPath],
      isExtra: true,
      isSplit: true,
      upperArmPath: combo.upperArmPath,
      forearmPath: combo.forearmPath,
      ...(matchAngle ? { matchAngle } : {}),
    });
  }

  return { poses, upperArms: discoveredUpperArms };
}

export function autoComputePivotsFromNodes(
  nodes: Record<string, RigLayerAsset>,
  canvasWidth: number,
  canvasHeight: number
): {
  headPivot: { x: number; y: number };
  neckPivot: { x: number; y: number };
  bodySquashPivot: { x: number; y: number };
} {
  const head =
    nodes['Aren/Head-Base'] ||
    nodes['Frt/Head-Base'] ||
    nodes['Prof/Head-Base'] ||
    nodes['Back34/Head-Base'] ||
    nodes['Back0/Head-Base'];
  const neck =
    nodes['Aren/Neck/Base/Color'] ||
    nodes['Frt/Neck/Base/Color'] ||
    nodes['Prof/Neck/Base/Color'] ||
    nodes['Shared/Neck/Base/Color'] ||
    nodes['Aren/Neck/Base/Line'] ||
    nodes['Frt/Neck/Base/Line'];
  const torso =
    nodes['Body/Torso/Base'] ||
    nodes['Frt/Body/Torso/Base'] ||
    nodes['Aren/Body/Torso/Base'] ||
    nodes['Prof/Body/Torso/Base'];
  const legs =
    nodes['Body/Legs-S'] ||
    nodes['Body/Legs-F'] ||
    nodes['Body/Legs-Side'] ||
    nodes['Frt/Body/Legs-F'] ||
    nodes['Aren/Body/Legs-S'];

  const headPivot = head
    ? { x: Math.round(head.x + head.w * 0.5), y: Math.round(head.y + head.h * 0.88) }
    : { x: Math.round(canvasWidth * 0.5), y: Math.round(canvasHeight * 0.35) };

  const neckPivot = neck
    ? { x: Math.round(neck.x + neck.w * 0.5), y: Math.round(neck.y + neck.h * 0.85) }
    : {
        x: headPivot.x,
        y: Math.round(headPivot.y + (head ? head.h * 0.22 : canvasHeight * 0.04)),
      };

  const bodyAnchor = legs || torso;
  const bodySquashPivot = bodyAnchor
    ? { x: Math.round(bodyAnchor.x + bodyAnchor.w * 0.5), y: Math.round(bodyAnchor.y + bodyAnchor.h) }
    : { x: headPivot.x, y: Math.round(canvasHeight * 0.9) };

  return { headPivot, neckPivot, bodySquashPivot };
}

/**
 * Resolves the effective anatomical pivots for `ang`, falling back cleanly to the
 * global rig pivots (and RIG_CONSTANTS) when the view has no dedicated override.
 */
export function resolvePivotsForView(
  rigDef: Pick<RigDefinition, 'headPivot' | 'neckPivot' | 'bodySquashPivot' | 'pivotsByView'> | undefined,
  ang?: HeadAngle
): RigViewPivots {
  const globalHead = rigDef?.headPivot || RIG_CONSTANTS.headPivot;
  const globalNeck = rigDef?.neckPivot || RIG_CONSTANTS.neckPivot;
  const globalBody = rigDef?.bodySquashPivot || { x: globalNeck.x, y: 1120 };
  if (!ang) {
    return { headPivot: globalHead, neckPivot: globalNeck, bodySquashPivot: globalBody };
  }
  const viewOverride = rigDef?.pivotsByView?.[ang];
  if (!viewOverride) {
    return { headPivot: globalHead, neckPivot: globalNeck, bodySquashPivot: globalBody };
  }
  return {
    headPivot: viewOverride.headPivot || globalHead,
    neckPivot: viewOverride.neckPivot || globalNeck,
    bodySquashPivot: viewOverride.bodySquashPivot || globalBody,
  };
}

/**
 * Computes anatomical pivots strictly for a single view from its stable base layers
 * (`Head-Base`, `Neck/Base`, `Torso/Base`, `Legs`), ignoring hair/hats/accessories.
 * Returns `null` when the view lacks its own `Head-Base` and has no `Ref-Pivot-*` anchor.
 */
export function autoComputePivotsForView(
  nodes: Record<string, RigLayerAsset>,
  ang: HeadAngle,
  pfx: string,
  canvasWidth: number,
  canvasHeight: number,
  fallback: RigViewPivots,
  refOverride?: Partial<RigViewPivots>
): RigViewPivots | null {
  const head = nodes[`${pfx}/Head-Base`];
  if (!head && !refOverride?.headPivot && !refOverride?.neckPivot && !refOverride?.bodySquashPivot) {
    return null;
  }

  const neck =
    nodes[`${pfx}/Neck/Base/Color`] ||
    nodes[`${pfx}/Neck/Base/Line`] ||
    nodes['Shared/Neck/Base/Color'] ||
    nodes['Shared/Neck/Base/Line'];

  const legsKeyByAngle: Record<HeadAngle, string> = {
    fr: 'Legs-F',
    q3: 'Legs-S',
    profile: 'Legs-Side',
    back34: 'Legs-Back-3Q',
    back0: 'Legs-Back-0',
  };
  const legsKey = legsKeyByAngle[ang];
  const legs = nodes[`${pfx}/Body/${legsKey}`] || nodes[`Body/${legsKey}`];
  const torso = nodes[`${pfx}/Body/Torso/Base`] || nodes['Body/Torso/Base'];

  const headPivot = refOverride?.headPivot
    ? { ...refOverride.headPivot }
    : head
      ? { x: Math.round(head.x + head.w * 0.5), y: Math.round(head.y + head.h * 0.88) }
      : { ...fallback.headPivot };

  const neckPivot = refOverride?.neckPivot
    ? { ...refOverride.neckPivot }
    : neck
      ? { x: Math.round(neck.x + neck.w * 0.5), y: Math.round(neck.y + neck.h * 0.85) }
      : head
        ? {
            x: headPivot.x,
            y: Math.round(headPivot.y + head.h * 0.22),
          }
        : { ...fallback.neckPivot };

  const bodyAnchor = legs || torso;
  const bodySquashPivot = refOverride?.bodySquashPivot
    ? { ...refOverride.bodySquashPivot }
    : bodyAnchor
      ? { x: Math.round(bodyAnchor.x + bodyAnchor.w * 0.5), y: Math.round(bodyAnchor.y + bodyAnchor.h) }
      : { ...fallback.bodySquashPivot };

  // Keep values finite and clamped within a generous sanity margin around canvas
  const clamp = (v: number, fallbackVal: number, maxVal: number) =>
    Number.isFinite(v) ? Math.max(-maxVal, Math.min(maxVal * 2, v)) : fallbackVal;
  return {
    headPivot: {
      x: clamp(headPivot.x, fallback.headPivot.x, canvasWidth),
      y: clamp(headPivot.y, fallback.headPivot.y, canvasHeight),
    },
    neckPivot: {
      x: clamp(neckPivot.x, fallback.neckPivot.x, canvasWidth),
      y: clamp(neckPivot.y, fallback.neckPivot.y, canvasHeight),
    },
    bodySquashPivot: {
      x: clamp(bodySquashPivot.x, fallback.bodySquashPivot.x, canvasWidth),
      y: clamp(bodySquashPivot.y, fallback.bodySquashPivot.y, canvasHeight),
    },
  };
}

const mirroredCanvasCache = new WeakMap<
  HTMLImageElement | HTMLCanvasElement,
  { w: number; h: number; canvas: HTMLImageElement | HTMLCanvasElement }
>();

function createHorizontallyMirroredCanvas(
  img: HTMLImageElement | HTMLCanvasElement,
  w: number,
  h: number
): HTMLImageElement | HTMLCanvasElement {
  if (typeof document === 'undefined') return img;
  const targetW = Math.max(1, w);
  const targetH = Math.max(1, h);
  const cached = mirroredCanvasCache.get(img);
  if (cached && cached.w === targetW && cached.h === targetH) {
    return cached.canvas;
  }
  const c = document.createElement('canvas');
  c.width = targetW;
  c.height = targetH;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.translate(c.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0, c.width, c.height);
  }
  mirroredCanvasCache.set(img, { w: targetW, h: targetH, canvas: c });
  return c;
}

function prefixToHeadAngle(prefix: string): HeadAngle | undefined {
  if (prefix === 'Frt') return 'fr';
  if (prefix === 'Aren') return 'q3';
  if (prefix === 'Prof') return 'profile';
  if (prefix === 'Back34') return 'back34';
  if (prefix === 'Back0') return 'back0';
  return undefined;
}

export { headAngleToInternalPrefix } from './zStack';

export function buildRigBundleFromRaw(
  sourceName: string,
  isPsd: boolean,
  canvasWidth: number,
  canvasHeight: number,
  rawLayers: Record<string, RawLayerEntry>,
  rawImages: Record<string, HTMLImageElement | HTMLCanvasElement>,
  customSlotMap?: Record<string, string>,
  rigDefInput?: Partial<RigDefinition>
): RigAssetBundle {
  const rigMode = rigDefInput?.rigMode || 'aren_legacy';
  const defaultArenDef = createDefaultArenRigDefinition(canvasWidth, rigDefInput);
  const rigDefinition: RigDefinition =
    rigMode === 'aren_legacy'
      ? defaultArenDef
      : createFlexibleRigDefinition(
          rigDefInput?.id || `char_${Date.now()}`,
          rigDefInput?.name || sourceName.replace(/\.psd$/i, ''),
          rigDefInput?.variantFolders || {},
          rigDefInput?.customSlots || [],
          rigDefInput
        );
  if (rigDefInput?.viewVariantFolders) {
    rigDefinition.viewVariantFolders = rigDefInput.viewVariantFolders;
  }
  if (rigDefInput?.viewOverrides) {
    rigDefinition.viewOverrides = rigDefInput.viewOverrides;
  }
  if (rigDefInput?.parentHierarchy) {
    rigDefinition.parentHierarchy = rigDefInput.parentHierarchy;
    if (rigDefinition.customSlots.length > 0) {
      rigDefinition.customSlots = rigDefinition.customSlots.map((cs) => {
        const rule = rigDefInput.parentHierarchy?.[cs.id];
        return rule
          ? { ...cs, parentSlotId: rule.parentSlotId as CustomSlotParent }
          : cs;
      });
    }
  }
  if (rigDefInput?.parentHierarchyByView) {
    rigDefinition.parentHierarchyByView = rigDefInput.parentHierarchyByView;
  }
  rigDefinition.hierarchyCompensation =
    rigDefInput?.hierarchyCompensation ?? 'additive_from_bind';
  if (rigDefInput?.armRigConfig) {
    rigDefinition.armRigConfig = rigDefInput.armRigConfig;
  }
  if (rigDefInput?.customArmCombinations) {
    rigDefinition.customArmCombinations = rigDefInput.customArmCombinations;
  }
  if (rigDefInput?.bodyPoses) {
    rigDefinition.bodyPoses = rigDefInput.bodyPoses;
  }
  if (rigDefInput?.bridgePoses) {
    rigDefinition.bridgePoses = rigDefInput.bridgePoses;
  }
  if (rigDefInput?.turnCalibrationProfile) {
    rigDefinition.turnCalibrationProfile = rigDefInput.turnCalibrationProfile;
  }
  if (rigDefInput?.clipToHeadBase) {
    rigDefinition.clipToHeadBase = rigDefInput.clipToHeadBase;
  }
  if (rigDefInput?.facialRigRules) {
    rigDefinition.facialRigRules = rigDefInput.facialRigRules;
  }
  if (rigDefInput?.shadowRigRules) {
    rigDefinition.shadowRigRules = rigDefInput.shadowRigRules;
  }
  if (rigDefInput?.pivotsByView) {
    rigDefinition.pivotsByView = rigDefInput.pivotsByView;
  }
  if (rigDefInput?.disableFrontalAutoMirror !== undefined) {
    rigDefinition.disableFrontalAutoMirror = rigDefInput.disableFrontalAutoMirror;
  }
  if (rigDefInput?.variantAiNotes) {
    rigDefinition.variantAiNotes = rigDefInput.variantAiNotes;
  }

  const centerOffsetX = rigDefinition.viewAnchors.centerOffsetX;
  const nodes: Record<string, RigLayerAsset> = {};
  const slotMap: Record<string, string> = { ...(customSlotMap || {}) };

  const resolveProvenance = (
    dst: string,
    src: string,
    overrideAng?: HeadAngle
  ): { provenance: SlotProvenanceKind; detail: string } => {
    const pfx = dst.split('/')[0];
    const targetAng = overrideAng || prefixToHeadAngle(pfx);
    const ov = targetAng ? rigDefinition.viewOverrides?.[targetAng]?.[dst] : undefined;
    if (ov?.isPngSwap) {
      return { provenance: 'png_custom', detail: 'PNG reemplazado en herramienta' };
    }
    if (ov?.sharedFromView && ov.sharedFromView !== 'shared') {
      return {
        provenance: 'shared',
        detail: `Compartida desde ${HEAD_ANGLE_LABELS[ov.sharedFromView]}`,
      };
    }
    if (ov?.sharedFromView === 'shared') {
      return { provenance: 'shared', detail: 'Heredada de Base Compartida' };
    }
    if (rigMode === 'aren_legacy') {
      return { provenance: 'legacy', detail: 'Rig base Aren' };
    }

    const tokens = parseLayerNomenclature(src);
    if (tokens.view === 'shared') {
      return { provenance: 'shared', detail: 'Heredada de Base Compartida' };
    }
    if (targetAng && tokens.view === targetAng) {
      return { provenance: 'own', detail: 'Propia de esta vista' };
    }
    if (targetAng && tokens.view !== targetAng) {
      return {
        provenance: 'shared',
        detail: `Compartida desde ${HEAD_ANGLE_LABELS[tokens.view]}`,
      };
    }
    return { provenance: 'shared', detail: 'Base compartida' };
  };

  // Build folder-level [Color/Base, Shadow, Line] lookup so any component folder with [Color/Base, Shadow, Line]
  // automatically registers sibling render assets (canonical paths for Torso & Neck; `__Shadow`/`__Line` otherwise).
  const folderTriplets = new Map<string, { color?: string; shadow?: string; line?: string }>();
  for (const rawKey of Object.keys(rawLayers)) {
    const slashIdx = rawKey.lastIndexOf('/');
    if (slashIdx === -1) continue;
    const parentFolder = rawKey.slice(0, slashIdx);
    const leafNorm = normalizeToken(rawLayers[rawKey].name);
    if (leafNorm === 'color' || leafNorm === 'base' || leafNorm === 'fill' || leafNorm === 'relleno') {
      const entry = folderTriplets.get(parentFolder) || {};
      entry.color = entry.color || rawKey;
      folderTriplets.set(parentFolder, entry);
    } else if (leafNorm === 'shadow' || leafNorm === 'sombra') {
      const entry = folderTriplets.get(parentFolder) || {};
      entry.shadow = entry.shadow || rawKey;
      folderTriplets.set(parentFolder, entry);
    } else if (leafNorm === 'line' || leafNorm === 'linea' || leafNorm === 'lineart') {
      const entry = folderTriplets.get(parentFolder) || {};
      entry.line = entry.line || rawKey;
      folderTriplets.set(parentFolder, entry);
    }
  }

  const resolveEffectiveRawPath = (rawPath: string): string => {
    if (!rawPath) return '';
    if (rawLayers[rawPath]) return rawPath;
    const directFolder = folderTriplets.get(rawPath);
    if (directFolder) {
      return directFolder.color || directFolder.line || directFolder.shadow || '';
    }
    const nestedBase = folderTriplets.get(`${rawPath}/Base`) || folderTriplets.get(`${rawPath}/base`);
    if (nestedBase) {
      return nestedBase.color || nestedBase.line || nestedBase.shadow || '';
    }
    return '';
  };

  const attachTripletSiblings = (
    dst: string,
    src: string,
    dx: number,
    dy: number,
    prov: { provenance: SlotProvenanceKind; detail: string }
  ) => {
    if (
      dst.endsWith('__Shadow') ||
      dst.endsWith('__Line') ||
      dst.endsWith('/Shadow') ||
      dst.endsWith('/Line') ||
      dst.endsWith('/Eyelids') ||
      dst.includes('/Face/Eyes/')
    ) {
      return;
    }

    const isTorsoTripletRoot = dst === 'Body/Torso/Base' || dst.endsWith('/Body/Torso/Base');
    const isNeckTripletRoot = dst === 'Shared/Neck/Base/Color' || dst.endsWith('/Neck/Base/Color');

    if (
      !isTorsoTripletRoot &&
      !isNeckTripletRoot &&
      (dst.includes('/Neck/Base/') || dst.includes('/Torso/'))
    ) {
      return;
    }

    const slashIdx = src.lastIndexOf('/');
    if (slashIdx === -1) return;
    const leafNorm = normalizeToken(rawLayers[src]?.name || '');
    const isBaseLeaf =
      leafNorm === 'color' || leafNorm === 'base' || leafNorm === 'fill' || leafNorm === 'relleno';
    const isLineLeaf =
      leafNorm === 'line' || leafNorm === 'linea' || leafNorm === 'lineart';
    if (!isBaseLeaf && !((isTorsoTripletRoot || isNeckTripletRoot) && isLineLeaf)) {
      return;
    }

    const parentFolder = src.slice(0, slashIdx);
    const triplet = folderTriplets.get(parentFolder);
    const parentSlash = parentFolder.lastIndexOf('/');
    const grandParentFolder = parentSlash >= 0 ? parentFolder.slice(0, parentSlash) : '';
    const parentNameLower = parentSlash >= 0 ? parentFolder.slice(parentSlash + 1).toLowerCase() : '';
    const grandTriplet =
      isNeckTripletRoot && grandParentFolder && parentNameLower === 'base'
        ? folderTriplets.get(grandParentFolder)
        : undefined;
    if (!triplet && !grandTriplet) return;

    const pfx = dst.split('/')[0];
    const ang = prefixToHeadAngle(pfx);

    const registerCanonicalSibling = (siblingSrc: string | undefined, sibDst: string) => {
      if (!siblingSrc || siblingSrc === src) return;
      const ov = ang ? rigDefinition.viewOverrides?.[ang]?.[sibDst] : undefined;
      if (ov?.hidden || nodes[sibDst]) return;
      const sibLayer = rawLayers[siblingSrc];
      const sibImg = rawImages[siblingSrc];
      if (!sibLayer || !sibImg) return;
      nodes[sibDst] = {
        name: sibLayer.name,
        path: sibDst,
        sourcePath: siblingSrc,
        x: sibLayer.x + dx,
        y: sibLayer.y + dy,
        w: sibLayer.w,
        h: sibLayer.h,
        zIndex: sibLayer.zIndex ?? 0,
        image: sibImg,
        provenance: prov.provenance,
        provenanceDetail: prov.detail,
      };
    };

    const shadowSrc = triplet?.shadow || grandTriplet?.shadow;
    const lineSrc = triplet?.line || grandTriplet?.line;

    if (isTorsoTripletRoot) {
      registerCanonicalSibling(shadowSrc, dst.replace(/\/Base$/, '/Shadow'));
      registerCanonicalSibling(lineSrc, dst.replace(/\/Base$/, '/Line'));
      return;
    }

    if (isNeckTripletRoot) {
      registerCanonicalSibling(shadowSrc, dst.replace(/\/Color$/, '/Shadow'));
      registerCanonicalSibling(lineSrc, dst.replace(/\/Color$/, '/Line'));
      return;
    }

    if (triplet) {
      registerCanonicalSibling(triplet.shadow, `${dst}__Shadow`);
      registerCanonicalSibling(triplet.line, `${dst}__Line`);
    }
  };

  const setNodeFromRaw = (
    dst: string,
    src: string,
    dx: number,
    dy = 0,
    explicitProvenance?: { provenance: SlotProvenanceKind; detail: string }
  ) => {
    const layer = rawLayers[src];
    const img = rawImages[src];
    if (!layer || !img) return;
    const prov = explicitProvenance || resolveProvenance(dst, src);
    nodes[dst] = {
      name: layer.name,
      path: dst,
      sourcePath: src,
      x: layer.x + dx,
      y: layer.y + dy,
      w: layer.w,
      h: layer.h,
      zIndex: layer.zIndex ?? 0,
      image: img,
      provenance: prov.provenance,
      provenanceDetail: prov.detail,
    };
    attachTripletSiblings(dst, src, dx, dy, prov);
  };

  const resolveRaw = (internalPath: string, defaultRawPath: string): string => {
    const pfx = internalPath.split('/')[0];
    const ang = prefixToHeadAngle(pfx);
    const ov = ang ? rigDefinition.viewOverrides?.[ang]?.[internalPath] : undefined;
    if (ov?.hidden) return '';
    if (ov?.sourceRawPath) {
      const resolvedOv = resolveEffectiveRawPath(ov.sourceRawPath);
      if (resolvedOv) return resolvedOv;
    }
    if (slotMap[internalPath]) {
      const resolvedMapped = resolveEffectiveRawPath(slotMap[internalPath]);
      if (resolvedMapped) return resolvedMapped;
    }
    if (rigMode === 'aren_legacy' && rawLayers[defaultRawPath]) {
      slotMap[internalPath] = defaultRawPath;
      return defaultRawPath;
    }
    return '';
  };

  const mapNodeRecursive = (dst: string, src: string, dx: number, dy = 0): void => {
    const resolvedSrc = resolveRaw(dst, src);
    if (resolvedSrc) {
      setNodeFromRaw(dst, resolvedSrc, dx, dy);
    }

    if (rigMode === 'aren_legacy') {
      const prefix = `${src}/`;
      for (const key of Object.keys(rawLayers)) {
        if (key.startsWith(prefix)) {
          const suffix = key.slice(prefix.length);
          const childDst = `${dst}/${suffix}`;
          const childResolved = resolveRaw(childDst, key);
          if (childResolved) {
            setNodeFromRaw(childDst, childResolved, dx, dy);
          }
        }
      }
    }
  };

  // 1. Core + Optional Canonical Structural Slots
  for (const slot of getCanonicalSlots(centerOffsetX, rigDefinition.viewAnchors.q3FarEarOffsetX)) {
    mapNodeRecursive(slot.internalPath, slot.defaultRawPath, slot.dx, slot.dy);
  }

  // 1a. Backwards compatibility: honor legacy subchannel or uncanonical entries in slotMap / aren_legacy
  for (const [internalPath, mappedRaw] of Object.entries(slotMap)) {
    if (nodes[internalPath]) continue;
    const pfx = internalPath.split('/')[0];
    const ang = prefixToHeadAngle(pfx);
    const ov = ang ? rigDefinition.viewOverrides?.[ang]?.[internalPath] : undefined;
    if (ov?.hidden) continue;
    const effectiveSrc = resolveEffectiveRawPath(ov?.sourceRawPath || mappedRaw);
    if (!effectiveSrc) continue;
    const isLegacyOrSubchannel =
      internalPath === 'Body/Torso/Shadow' ||
      internalPath === 'Body/Torso/Line' ||
      internalPath.endsWith('/Body/Torso/Shadow') ||
      internalPath.endsWith('/Body/Torso/Line') ||
      internalPath === 'Shared/Neck/Base/Shadow' ||
      internalPath === 'Shared/Neck/Base/Line' ||
      internalPath.endsWith('/Neck/Base/Shadow') ||
      internalPath.endsWith('/Neck/Base/Line') ||
      internalPath.startsWith('Body/');
    if (isLegacyOrSubchannel) {
      setNodeFromRaw(internalPath, effectiveSrc, centerOffsetX, 0);
    }
  }
  if (rigMode === 'aren_legacy') {
    mapNodeRecursive('Body/Torso/Shadow', 'Shared/Torso/Shadow', centerOffsetX, 0);
    mapNodeRecursive('Body/Torso/Line', 'Shared/Torso/Line', centerOffsetX, 0);
    for (const [pfx, viewFolder] of [
      ['Frt', 'View-Front'],
      ['Aren', 'View-3Q'],
      ['Prof', 'View-Side'],
      ['Back34', 'View-Back-3Q'],
      ['Back0', 'View-Back-0'],
    ] as const) {
      mapNodeRecursive(`${pfx}/Neck/Base/Shadow`, `${viewFolder}/Neck/Shadow`, centerOffsetX, 0);
      mapNodeRecursive(`${pfx}/Neck/Base/Line`, `${viewFolder}/Neck/Line`, centerOffsetX, 0);
      mapNodeRecursive(`${pfx}/Body/Torso/Shadow`, `${viewFolder}/Torso/Shadow`, centerOffsetX, 0);
      mapNodeRecursive(`${pfx}/Body/Torso/Line`, `${viewFolder}/Torso/Line`, centerOffsetX, 0);
    }
  }

  // 1b. Per-view Body Overrides (e.g. if user swaps/links Body/Torso/Base only for 3/4 or Frontal)
  const viewPrefixPairs: Array<[HeadAngle, 'Frt' | 'Aren' | 'Prof' | 'Back34' | 'Back0']> = [
    ['fr', 'Frt'],
    ['q3', 'Aren'],
    ['profile', 'Prof'],
    ['back34', 'Back34'],
    ['back0', 'Back0'],
  ];
  const importWarnings: RigImportWarning[] = [];
  const hasViewOwned = (pfx: string) =>
    Boolean(
      nodes[`${pfx}/Head-Base`] ||
        nodes[`${pfx}/Back-Hair`] ||
        nodes[`${pfx}/Front-Hair`] ||
        (nodes[`${pfx}/Body/Torso/Base`] && nodes[`${pfx}/Body/Torso/Base`].provenance !== 'shared')
    );
  for (const [ang, pfx] of viewPrefixPairs) {
    const ovMap = rigDefinition.viewOverrides?.[ang];
    if (!ovMap) continue;
    for (const [slotKey, ov] of Object.entries(ovMap)) {
      if (!slotKey.startsWith('Body/') || ov.hidden || !ov.sourceRawPath) continue;
      const effectiveOvSrc = resolveEffectiveRawPath(ov.sourceRawPath);
      if (effectiveOvSrc && rawImages[effectiveOvSrc]) {
        const prov = resolveProvenance(slotKey, effectiveOvSrc, ang);
        setNodeFromRaw(`${pfx}/${slotKey}`, effectiveOvSrc, centerOffsetX, 0, prov);
      }
    }
  }

  // 1c. Shared Neck & Shared Facial Features fallback: if any flexible view lacks its own Neck or Nose/Mole/Face-Hair, inherit Shared/*
  if (rigMode === 'flexible_standard') {
    const viewsWithOwnNeck = new Set(
      viewPrefixPairs
        .filter(([, pfx]) => Boolean(nodes[`${pfx}/Neck/Base/Color`] || nodes[`${pfx}/Neck/Base/Line`]))
        .map(([ang]) => ang)
    );

    const sharedNeckCandidates: Array<[string, string[]]> = [
      ['Neck/Base/Color', ['Shared/Neck/Base/Color', 'Shared/Neck/Base', 'Neck/Base/Color', 'Neck/Base']],
      ['Neck/Base/Shadow', ['Shared/Neck/Base/Shadow', 'Neck/Base/Shadow']],
      ['Neck/Base/Line', ['Shared/Neck/Base/Line', 'Neck/Base/Line']],
      ['Neck/Shirt-Back', ['Shared/Neck/Shirt/Under', 'Shared/Shirt/Under', 'Neck/Shirt/Under']],
      ['Neck/Shirt-Front', ['Shared/Neck/Shirt/Over', 'Shared/Shirt/Over', 'Neck/Shirt/Over']],
    ];
    for (const [neckSuffix, rawCands] of sharedNeckCandidates) {
      const sharedNodeKey = `Shared/${neckSuffix}`;
      let sharedSourcePath = nodes[sharedNodeKey]?.sourcePath;
      if (!sharedSourcePath) {
        const foundRaw = rawCands.find((c) => Boolean(rawLayers[c] && rawImages[c]));
        if (foundRaw) {
          sharedSourcePath = foundRaw;
          setNodeFromRaw(sharedNodeKey, foundRaw, centerOffsetX, 0, {
            provenance: 'shared',
            detail: 'Heredada de Base Compartida',
          });
        }
      }
      if (!sharedSourcePath) continue;
      const isBaseChannel = neckSuffix.startsWith('Neck/Base/');
      for (const [ang, pfx] of viewPrefixPairs) {
        if (isBaseChannel && viewsWithOwnNeck.has(ang)) continue;
        const dstKey = `${pfx}/${neckSuffix}`;
        const ov = rigDefinition.viewOverrides?.[ang]?.[dstKey];
        if (ov?.hidden || nodes[dstKey]) continue;
        setNodeFromRaw(dstKey, sharedSourcePath, centerOffsetX, 0, {
          provenance: 'shared',
          detail: 'Heredada de Base Compartida',
        });
      }
    }

    const sharedFaceCandidates: Array<[string, string, string[]]> = [
      ['Shared/Face/Nose', 'Face/Nose', ['Shared/Nose', 'Shared/Nose/Color', 'Shared/Nose/Base', 'Shared/Face/Nose']],
      ['Shared/Mole', 'Mole', ['Shared/Facial-Features/Mole', 'Shared/Mole', 'Shared/Face/Mole']],
      ['Shared/Face/Resting-Mouth/Face-Hair', 'Face/Resting-Mouth/Face-Hair', ['Shared/Facial-Features/Face-Hair', 'Shared/Face-Hair', 'Shared/Face/Face-Hair']],
    ];
    for (const [sharedKey, viewSuffix, rawCands] of sharedFaceCandidates) {
      let sharedSourcePath = nodes[sharedKey]?.sourcePath;
      if (!sharedSourcePath) {
        const foundRaw = rawCands.find((c) => Boolean(rawLayers[c] && rawImages[c]));
        if (foundRaw) {
          sharedSourcePath = foundRaw;
          setNodeFromRaw(sharedKey, foundRaw, centerOffsetX, 0, {
            provenance: 'shared',
            detail: 'Heredada de Base Compartida',
          });
        }
      }
      if (!sharedSourcePath) continue;
      for (const [ang, pfx] of viewPrefixPairs) {
        if (ang === 'back34' || ang === 'back0') continue;
        const dstKey = `${pfx}/${viewSuffix}`;
        const ov = rigDefinition.viewOverrides?.[ang]?.[dstKey];
        if (ov?.hidden || nodes[dstKey]) continue;
        setNodeFromRaw(dstKey, sharedSourcePath, centerOffsetX, 0, {
          provenance: 'shared',
          detail: 'Heredada de Base Compartida',
        });
      }
    }
  }

  // 2. Arms & Hands (Shared Pool + Per-View Folder Overrides + Aren Legacy defaults)
  const vf = rigDefinition.variantFolders;
  const vvf = rigDefinition.viewVariantFolders || {};
  const mapArmFolder = (
    dstRoot: string,
    side: 'Left' | 'Right',
    pass: 'Behind' | 'Front',
    folderPath: string | undefined,
    provenance: { provenance: SlotProvenanceKind; detail: string }
  ) => {
    if (!folderPath) return;
    const discovered = scanSimpleFolder(rawLayers, folderPath);
    for (const item of discovered) {
      setNodeFromRaw(`${dstRoot}/${side}-Arm-${pass}/${item.key}`, item.rawPath, centerOffsetX, 0, provenance);
    }
  };

  const sharedArmProv: { provenance: SlotProvenanceKind; detail: string } = {
    provenance: rigMode === 'aren_legacy' ? 'legacy' : 'shared',
    detail: 'Heredada de Base Compartida',
  };
  mapArmFolder('Body', 'Left', 'Behind', vf.armsLeftBehindFolder || (rigMode === 'aren_legacy' ? 'Front-View/Left-Arm-Behind' : undefined), sharedArmProv);
  mapArmFolder('Body', 'Left', 'Front', vf.armsLeftFrontFolder || (rigMode === 'aren_legacy' ? 'Front-View/Left-Arm-Front' : undefined), sharedArmProv);
  mapArmFolder('Body', 'Right', 'Behind', vf.armsRightBehindFolder || (rigMode === 'aren_legacy' ? 'Front-View/Right-Arm-Behind' : undefined), sharedArmProv);
  mapArmFolder('Body', 'Right', 'Front', vf.armsRightFrontFolder || (rigMode === 'aren_legacy' ? 'Front-View/Right-Arm-Front' : undefined), sharedArmProv);

  const mapHandFolder = (
    dstRoot: string,
    side: 'Left' | 'Right',
    folderPath: string | undefined,
    provenance: { provenance: SlotProvenanceKind; detail: string }
  ) => {
    if (!folderPath) return;
    const discovered = scanSimpleFolder(rawLayers, folderPath);
    for (const item of discovered) {
      setNodeFromRaw(`${dstRoot}/${side}-Hand/${item.key}`, item.rawPath, centerOffsetX, 0, provenance);
    }
  };

  mapHandFolder('Body', 'Left', vf.handsLeftFolder || (rigMode === 'aren_legacy' ? 'Front-View/Left-Arm-Split/Hands' : undefined), sharedArmProv);
  mapHandFolder('Body', 'Right', vf.handsRightFolder || (rigMode === 'aren_legacy' ? 'Front-View/Right-Arm-Split/Hands' : undefined), sharedArmProv);

  // Also lift any Hands/* nested directly inside Body/{side}-Arm-{pass}/Hands/* into Body/{side}-Hand/*
  // so unified Over/Under arm folders always expose their hands without needing a separate Split folder.
  (['Left', 'Right'] as const).forEach((side) => {
    (['Behind', 'Front'] as const).forEach((pass) => {
      const handPfx = `Body/${side}-Arm-${pass}/Hands/`;
      for (const k of Object.keys(nodes)) {
        if (!k.startsWith(handPfx)) continue;
        const handName = k.slice(handPfx.length);
        const dst = `Body/${side}-Hand/${handName}`;
        if (!nodes[dst]) {
          nodes[dst] = nodes[k];
          slotMap[dst] = slotMap[k];
        }
      }
    });
  });

  for (const [ang, pfx] of viewPrefixPairs) {
    const viewVf = vvf[ang];
    if (!viewVf) continue;
    const ownProv: { provenance: SlotProvenanceKind; detail: string } = {
      provenance: 'own',
      detail: 'Propia de esta vista',
    };
    mapArmFolder(`${pfx}/Body`, 'Left', 'Behind', viewVf.armsLeftBehindFolder, ownProv);
    mapArmFolder(`${pfx}/Body`, 'Left', 'Front', viewVf.armsLeftFrontFolder, ownProv);
    mapArmFolder(`${pfx}/Body`, 'Right', 'Behind', viewVf.armsRightBehindFolder, ownProv);
    mapArmFolder(`${pfx}/Body`, 'Right', 'Front', viewVf.armsRightFrontFolder, ownProv);
    mapHandFolder(`${pfx}/Body`, 'Left', viewVf.handsLeftFolder, ownProv);
    mapHandFolder(`${pfx}/Body`, 'Right', viewVf.handsRightFolder, ownProv);

    // Lift Hands/* nested inside per-view arm folders too
    (['Left', 'Right'] as const).forEach((side) => {
      (['Behind', 'Front'] as const).forEach((pass) => {
        const handPfx = `${pfx}/Body/${side}-Arm-${pass}/Hands/`;
        for (const k of Object.keys(nodes)) {
          if (!k.startsWith(handPfx)) continue;
          const handName = k.slice(handPfx.length);
          const dst = `${pfx}/Body/${side}-Hand/${handName}`;
          if (!nodes[dst]) {
            nodes[dst] = nodes[k];
            slotMap[dst] = slotMap[k];
          }
        }
      });
    });
  }

  // 3. Mouths (from assigned shared mouthFolder + per-view mouthFolder overrides)
  const mapMouthsFromFolder = (prefix: 'Aren' | 'Frt' | 'Prof', dx: number, folderPath?: string) => {
    const effectiveFolder = folderPath || (rigMode === 'aren_legacy' ? 'Front-View/Mouth' : undefined);
    if (!effectiveFolder) return;
    const discovered = scanMouthFolder(rawLayers, effectiveFolder);
    for (const item of discovered) {
      if (item.kind === 'rest') {
        setNodeFromRaw(`${prefix}/Face/Resting-Mouth/${item.key}`, item.rawPath, dx);
      } else if (item.chart) {
        setNodeFromRaw(`${prefix}/Face/Mouth-${item.chart}/${item.key}`, item.rawPath, dx);
      }
    }
  };

  const hasQ3View = hasViewOwned('Aren');
  const hasProfView = hasViewOwned('Prof');

  mapMouthsFromFolder('Aren', rigDefinition.viewAnchors.q3MouthOffsetX, vvf.q3?.mouthFolder || vf.mouthFolder);
  mapMouthsFromFolder('Frt', centerOffsetX, vvf.fr?.mouthFolder || vf.mouthFolder);
  const profMouthFolder =
    vvf.profile?.mouthFolder ||
    (rigMode === 'flexible_standard' && hasProfView ? vf.mouthFolder : undefined);
  if (profMouthFolder) {
    mapMouthsFromFolder('Prof', centerOffsetX, profMouthFolder);
    if (rigMode === 'flexible_standard' && hasProfView && !vvf.profile?.mouthFolder && vf.mouthFolder) {
      importWarnings.push({
        code: 'profile_inherited_shared_mouth',
        view: 'profile',
        message:
          'Vista Perfil sin carpeta Mouth propia; hereda bocas de Shared/ (verifica que la perspectiva lateral sea adecuada).',
      });
    }
  }

  // 4. Eyes, Tears & Brows (Shared Pool + View Overrides + Frontal Symmetry Auto-Mirroring)
  const closedEyeStateSet = new Set<string>();
  const mapEyeFolderToPrefix = (
    prefix: 'Aren' | 'Frt' | 'Prof',
    side: 'Left' | 'Right',
    eyeFolder: string | undefined,
    browFolder: string | undefined,
    dx: number
  ) => {
    if (eyeFolder) {
      const eyeVariants = scanEyeFolder(rawLayers, eyeFolder);
      for (const ev of eyeVariants) {
        if (ev.isClosed) {
          closedEyeStateSet.add(ev.stateName);
        }
        if (ev.flatPath) {
          setNodeFromRaw(`${prefix}/Face/Eyes/${ev.stateName}/${side}`, ev.flatPath, dx);
        } else {
          if (ev.basePath) {
            setNodeFromRaw(`${prefix}/Face/Eyes/${ev.stateName}/${side}/Base`, ev.basePath, dx);
          }
          if (ev.eyelidsPath) {
            setNodeFromRaw(`${prefix}/Face/Eyes/${ev.stateName}/${side}/Eyelids`, ev.eyelidsPath, dx);
          }
          for (const pup of ev.pupilPaths) {
            setNodeFromRaw(`${prefix}/Face/Eyes/${ev.stateName}/${side}/${pup.name}`, pup.rawPath, dx);
          }
        }
      }

      // Check sibling/child Tear layers relative to eyeFolder parent
      const parentOfEye = eyeFolder.includes('/')
        ? eyeFolder.slice(0, eyeFolder.lastIndexOf('/'))
        : eyeFolder;
      for (const rawKey of Object.keys(rawLayers)) {
        if (!rawKey.startsWith(`${parentOfEye}/`)) continue;
        const normLeaf = normalizeToken(rawLayers[rawKey].name);
        if (normLeaf === 'small-tear' || normLeaf === 'small-tears') {
          setNodeFromRaw(`${prefix}/Face/Small-Tears/${side}`, rawKey, dx);
        } else if (
          normLeaf === 'tear' ||
          normLeaf === 'tears' ||
          normLeaf === 'big-tear' ||
          normLeaf === 'big-tears'
        ) {
          setNodeFromRaw(`${prefix}/Face/Tears/${side}`, rawKey, dx);
        }
      }
    }

    if (browFolder) {
      const brows = scanSimpleFolder(rawLayers, browFolder);
      for (const b of brows) {
        setNodeFromRaw(`${prefix}/Face/Eyebrows/${b.key}/${side}`, b.rawPath, dx);
      }
    }
  };

  // Detect optional view-specific eye/brow override folders (e.g. Head-3Q/Eye-Right, Head-Front/Eye-Right)
  const findViewSpecificFolder = (viewTokens: string[], roleTokens: string[]): string | undefined => {
    const folders = new Set<string>();
    for (const rp of Object.keys(rawLayers)) {
      const parts = rp.split('/');
      for (let i = 1; i < parts.length; i++) folders.add(parts.slice(0, i).join('/'));
    }
    for (const f of folders) {
      const nf = normalizeToken(f);
      const hasView = viewTokens.some((vt) => nf.includes(vt));
      const hasRole = roleTokens.some((rt) => nf.endsWith(rt));
      if (hasView && hasRole) return f;
    }
    return undefined;
  };

  const legacyRightEyeQ3 = 'Front-View/Far-Eye/Eyes';
  const legacyRightEyeFrt = 'Front-View/Right-Side/Eye';
  const legacyRightBrowQ3 = 'Front-View/Far-Eye/Eyebrows';
  const legacyRightBrowFrt = 'Front-View/Right-Side/Eyebrow';

  const q3LeftEyeOverride =
    vvf.q3?.eyesLeftFolder ||
    findViewSpecificFolder(['view-3q', 'head-3q', '3q-head', '3-4-head'], ['eye-near', 'eyes-near', 'eye-left', 'eyes-left']);
  const q3LeftBrowOverride =
    vvf.q3?.browsLeftFolder ||
    findViewSpecificFolder(['view-3q', 'head-3q', '3q-head', '3-4-head'], ['brow-near', 'brows-near', 'brow-left', 'brows-left']);

  const effectiveLeftEyeQ3 =
    q3LeftEyeOverride || vf.eyesLeftFolder || (rigMode === 'aren_legacy' ? 'Front-View/Left-Side/Eye' : undefined);
  const effectiveLeftEyeFrt =
    vvf.fr?.eyesLeftFolder || vf.eyesLeftFolder || (rigMode === 'aren_legacy' ? 'Front-View/Left-Side/Eye' : undefined);
  const effectiveLeftBrowQ3 =
    q3LeftBrowOverride || vf.browsLeftFolder || (rigMode === 'aren_legacy' ? 'Front-View/Left-Side/Eyebrow' : undefined);
  const effectiveLeftBrowFrt =
    vvf.fr?.browsLeftFolder || vf.browsLeftFolder || (rigMode === 'aren_legacy' ? 'Front-View/Left-Side/Eyebrow' : undefined);

  const q3RightEyeOverride =
    vvf.q3?.eyesRightFolder ||
    findViewSpecificFolder(['view-3q', 'head-3q', '3q-head', '3-4-head', 'far-eye'], ['eye-far', 'eyes-far', 'eye-right', 'eyes-right', '/eyes']);
  const q3RightBrowOverride =
    vvf.q3?.browsRightFolder ||
    findViewSpecificFolder(['view-3q', 'head-3q', '3q-head', '3-4-head', 'far-eye'], ['brow-far', 'brows-far', 'brow-right', 'brows-right', '/eyebrows']);
  const frRightEyeOverride =
    vvf.fr?.eyesRightFolder ||
    findViewSpecificFolder(['view-front', 'head-front', 'front-head', '0-head', 'right-side'], ['eye-right', 'eyes-right', '/eye']);
  const frRightBrowOverride =
    vvf.fr?.browsRightFolder ||
    findViewSpecificFolder(['view-front', 'head-front', 'front-head', '0-head', 'right-side'], ['brow-right', 'brows-right', '/eyebrow']);

  // En View-3Q nunca se toma Shared/Eye-Right ni Shared/Brow-Right (el lado lejano requiere escorzo propio).
  // Si falta Eye-Far / Brow-Far en 3/4, se usa Eye-Near / Brow-Near como respaldo temporal con advertencia explícita.
  const effectiveRightEyeQ3 =
    rigMode === 'aren_legacy'
      ? vf.eyesRightFolder || legacyRightEyeQ3
      : q3RightEyeOverride || effectiveLeftEyeQ3;

  const effectiveRightEyeFrt =
    rigMode === 'aren_legacy'
      ? rawLayers[legacyRightEyeFrt]
        ? legacyRightEyeFrt
        : vf.eyesRightFolder || legacyRightEyeQ3
      : frRightEyeOverride || vf.eyesRightFolder;

  const effectiveRightBrowQ3 =
    rigMode === 'aren_legacy'
      ? vf.browsRightFolder || legacyRightBrowQ3
      : q3RightBrowOverride || effectiveLeftBrowQ3;

  const effectiveRightBrowFrt =
    rigMode === 'aren_legacy'
      ? rawLayers[legacyRightBrowFrt]
        ? legacyRightBrowFrt
        : vf.browsRightFolder || legacyRightBrowQ3
      : frRightBrowOverride || vf.browsRightFolder;

  if (rigMode === 'flexible_standard' && hasQ3View) {
    if (!q3RightEyeOverride && effectiveLeftEyeQ3) {
      importWarnings.push({
        code: 'q3_missing_far_eye',
        view: 'q3',
        message:
          'Vista 3/4 sin Eye-Far propio; se usa temporalmente Eye-Near como respaldo (se recomienda arte con escorzo).',
      });
    }
    if (!q3RightBrowOverride && effectiveLeftBrowQ3) {
      importWarnings.push({
        code: 'q3_missing_far_brow',
        view: 'q3',
        message:
          'Vista 3/4 sin Brow-Far propio; se usa temporalmente Brow-Near como respaldo (se recomienda arte con escorzo).',
      });
    }
  }

  mapEyeFolderToPrefix('Aren', 'Left', effectiveLeftEyeQ3, effectiveLeftBrowQ3, rigDefinition.viewAnchors.q3NearEyeOffsetX);
  mapEyeFolderToPrefix('Aren', 'Right', effectiveRightEyeQ3, effectiveRightBrowQ3, centerOffsetX);
  mapEyeFolderToPrefix('Frt', 'Left', effectiveLeftEyeFrt, effectiveLeftBrowFrt, centerOffsetX);

  if (effectiveRightEyeFrt || effectiveRightBrowFrt) {
    mapEyeFolderToPrefix('Frt', 'Right', effectiveRightEyeFrt, effectiveRightBrowFrt, centerOffsetX);
  }

  // Perfil hereda Shared/ igual que cualquier otra vista si no define sus propias carpetas,
  // seleccionando un solo lado (Left/near por defecto, o Right si es el único disponible).
  const profEyeOwn = vvf.profile?.eyesLeftFolder || vvf.profile?.eyesRightFolder;
  const profBrowOwn = vvf.profile?.browsLeftFolder || vvf.profile?.browsRightFolder;
  const profEyeFolder =
    profEyeOwn ||
    (rigMode === 'flexible_standard' && hasProfView
      ? vf.eyesLeftFolder || vf.eyesRightFolder
      : undefined);
  const profBrowFolder =
    profBrowOwn ||
    (rigMode === 'flexible_standard' && hasProfView
      ? vf.browsLeftFolder || vf.browsRightFolder
      : undefined);

  if (profEyeFolder || profBrowFolder) {
    mapEyeFolderToPrefix('Prof', 'Left', profEyeFolder, profBrowFolder, centerOffsetX);
    if (rigMode === 'flexible_standard' && hasProfView) {
      if (!profEyeOwn && profEyeFolder) {
        importWarnings.push({
          code: 'profile_inherited_shared_eye',
          view: 'profile',
          message:
            'Vista Perfil sin carpeta Eye propia; hereda un ojo de Shared/ (verifica que el perfil lateral sea adecuado).',
        });
      }
      if (!profBrowOwn && profBrowFolder) {
        importWarnings.push({
          code: 'profile_inherited_shared_brow',
          view: 'profile',
          message:
            'Vista Perfil sin carpeta Brow propia; hereda una ceja de Shared/ (verifica que el perfil lateral sea adecuado).',
        });
      }
    }
  }

  // 4b. Apply flattened Ref-* position-anchor locators inside View-* folders
  // (e.g. View-3Q/Ref-Shared-Eye-Left, View-3Q/Ref-Mouth). Their pixels are never drawn;
  // only their bounding center shifts the inherited Shared/ group in that view.
  const refAnchors: Array<{ view: HeadAngle; target: string; rawPath: string; dx: number; dy: number }> = [];
  const viewPrefixByAngle: Record<HeadAngle, string> = {
    q3: 'Aren',
    fr: 'Frt',
    profile: 'Prof',
    back34: 'Back34',
    back0: 'Back0',
  };
  const refPivotOverrides: Partial<Record<HeadAngle, Partial<RigViewPivots>>> = {};
  for (const [rawPath, meta] of Object.entries(rawLayers)) {
    const parsedRef = parseRefAnchorLayer(rawPath);
    if (!parsedRef) continue;
    if (
      parsedRef.target === 'pivotHead' ||
      parsedRef.target === 'pivotNeck' ||
      parsedRef.target === 'pivotBody'
    ) {
      const pt = {
        x: Math.round(meta.x + meta.w / 2),
        y: Math.round(meta.y + meta.h / 2),
      };
      const cur = refPivotOverrides[parsedRef.view] || {};
      if (parsedRef.target === 'pivotHead') cur.headPivot = pt;
      else if (parsedRef.target === 'pivotNeck') cur.neckPivot = pt;
      else cur.bodySquashPivot = pt;
      refPivotOverrides[parsedRef.view] = cur;
      refAnchors.push({ view: parsedRef.view, target: parsedRef.target, rawPath, dx: pt.x, dy: pt.y });
      continue;
    }
    const pfx = viewPrefixByAngle[parsedRef.view];
    const targetKeys = Object.keys(nodes).filter((k) => {
      switch (parsedRef.target) {
        case 'eyeLeft':
          return k.startsWith(`${pfx}/Face/Eyes/`) && (k.includes('/Left/') || k.endsWith('/Left'));
        case 'eyeRight':
          return k.startsWith(`${pfx}/Face/Eyes/`) && (k.includes('/Right/') || k.endsWith('/Right'));
        case 'browLeft':
          return k.startsWith(`${pfx}/Face/Eyebrows/`) && k.endsWith('/Left');
        case 'browRight':
          return k.startsWith(`${pfx}/Face/Eyebrows/`) && k.endsWith('/Right');
        case 'mouth':
          return k.startsWith(`${pfx}/Face/Mouth-`) || (k.startsWith(`${pfx}/Face/Resting-Mouth/`) && !k.endsWith('/Face-Hair'));
        case 'nose':
          return k === `${pfx}/Face/Nose`;
        case 'mole':
          return k === `${pfx}/Mole`;
        case 'faceHair':
          return k === `${pfx}/Face/Resting-Mouth/Face-Hair`;
        default:
          return false;
      }
    });
    if (targetKeys.length === 0) continue;
    // Compute combined bounding box center of the target group in this view
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const tk of targetKeys) {
      const n = nodes[tk];
      if (!n) continue;
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.w);
      maxY = Math.max(maxY, n.y + n.h);
    }
    if (!Number.isFinite(minX)) continue;
    const curCx = (minX + maxX) / 2;
    const curCy = (minY + maxY) / 2;
    const refCx = meta.x + meta.w / 2;
    const refCy = meta.y + meta.h / 2;
    const shiftX = Math.round(refCx - curCx);
    const shiftY = Math.round(refCy - curCy);
    if (shiftX !== 0 || shiftY !== 0) {
      for (const tk of targetKeys) {
        const n = nodes[tk];
        if (!n) continue;
        nodes[tk] = { ...n, x: n.x + shiftX, y: n.y + shiftY };
      }
    }
    refAnchors.push({ view: parsedRef.view, target: parsedRef.target, rawPath, dx: shiftX, dy: shiftY });
  }

  // Apply explicit per-view overrides on non-canonical paths (eyes, brows, mouths, reactions, custom)
  for (const [ang] of viewPrefixPairs) {
    const ovMap = rigDefinition.viewOverrides?.[ang];
    if (!ovMap) continue;
    for (const [slotKey, ov] of Object.entries(ovMap)) {
      if (slotKey.startsWith('Body/')) continue;
      if (ov.hidden) {
        delete nodes[slotKey];
        continue;
      }
      if (ov.sourceRawPath && rawLayers[ov.sourceRawPath] && rawImages[ov.sourceRawPath]) {
        const prov = resolveProvenance(slotKey, ov.sourceRawPath, ang);
        setNodeFromRaw(slotKey, ov.sourceRawPath, centerOffsetX, 0, prov);
      }
    }
  }

  // Register any custom PNG arm combination nodes from rawLayers if not already mapped
  for (const combo of rigDefinition.customArmCombinations || []) {
    if (combo.forearmPath && !nodes[combo.forearmPath] && rawLayers[combo.forearmPath] && rawImages[combo.forearmPath]) {
      setNodeFromRaw(combo.forearmPath, combo.forearmPath, centerOffsetX, 0, {
        provenance: combo.isPngCustom ? 'png_custom' : 'own',
        detail: combo.isPngCustom ? 'PNG subido en Estudio (guardado en personaje)' : 'Combinación en Estudio',
      });
    }
    if (combo.upperArmPath && !nodes[combo.upperArmPath] && rawLayers[combo.upperArmPath] && rawImages[combo.upperArmPath]) {
      setNodeFromRaw(combo.upperArmPath, combo.upperArmPath, centerOffsetX, 0, {
        provenance: 'own',
        detail: 'Brazo superior en Estudio',
      });
    }
  }

  // Frontal (0°) Bidirectional Automatic Symmetry Mirroring (Left ↔ Right):
  // If ONLY one side exists in Frontal view (for eyes, tears, eyebrows, ears,
  // arms Over/Under, or hands), duplicate and mirror the existing side across
  // Frontal's horizontal center axis. Mirrored nodes are strictly independent
  // (own path, own flipped canvas, own transforms) and stay scoped to Frt/ so
  // 3/4 (Near/Far foreshortening), Profile, and Back views are never affected.
  if (rigMode === 'flexible_standard' && !rigDefinition.disableFrontalAutoMirror) {
    const frtHead = nodes['Frt/Head-Base'] || nodes['Frt/Front-Hair'] || nodes['Frt/Back-Hair'];
    const frtTorso = nodes['Frt/Body/Torso/Base'];
    const hasFrtView = Boolean(
      frtHead ||
        Object.keys(nodes).some((k) => k.startsWith('Frt/') && !k.startsWith('Frt/Face/'))
    );
    const frtHeadAxisX = frtHead ? frtHead.x + frtHead.w * 0.5 : canvasWidth * 0.5;
    const frtBodyAxisX = frtTorso
      ? frtTorso.x + frtTorso.w * 0.5
      : frtHeadAxisX;
    const frOv = rigDefinition.viewOverrides?.fr || {};
    const isFrontalOverrideBlocked = (key: string): boolean => {
      const exact = frOv[key];
      const base = frOv[`${key}/Base`];
      return Boolean(exact?.hidden || base?.hidden || exact?.sourceRawPath || base?.sourceRawPath);
    };

    const mirrorAssetNode = (
      srcKey: string,
      dstKey: string,
      detail: string,
      axisX = frtHeadAxisX
    ) => {
      const srcNode = nodes[srcKey];
      if (!srcNode || nodes[dstKey]) return;
      if (isFrontalOverrideBlocked(dstKey)) return;
      const mirroredImg = createHorizontallyMirroredCanvas(srcNode.image, srcNode.w, srcNode.h);
      nodes[dstKey] = {
        ...srcNode,
        path: dstKey,
        x: Math.round(2 * axisX - (srcNode.x + srcNode.w)),
        image: mirroredImg,
        provenance: 'mirrored',
        provenanceDetail: detail,
        isMirroredX: true,
      };
    };

    const swapLastSideSegment = (
      path: string,
      fromSide: 'Left' | 'Right',
      toSide: 'Left' | 'Right'
    ): string | null => {
      const parts = path.split('/');
      for (let i = parts.length - 1; i >= 0; i--) {
        if (parts[i] === fromSide) {
          parts[i] = toSide;
          return parts.join('/');
        }
      }
      return null;
    };

    const isEyeKeyForSide = (k: string, side: 'Left' | 'Right') =>
      (k.startsWith('Frt/Face/Eyes/') && k.split('/').includes(side)) ||
      k === `Frt/Face/Tears/${side}` ||
      k === `Frt/Face/Small-Tears/${side}`;

    const hasFrtLeftEye =
      Boolean(effectiveLeftEyeFrt) ||
      Object.keys(nodes).some((k) => isEyeKeyForSide(k, 'Left'));
    const hasFrtRightEye =
      Boolean(effectiveRightEyeFrt) ||
      Object.keys(nodes).some((k) => isEyeKeyForSide(k, 'Right'));

    if (hasFrtLeftEye && !hasFrtRightEye && !isFrontalOverrideBlocked('Frt/Right-Eye')) {
      for (const k of Object.keys(nodes)) {
        if (isEyeKeyForSide(k, 'Left')) {
          const dst = swapLastSideSegment(k, 'Left', 'Right');
          if (dst) {
            mirrorAssetNode(k, dst, 'Espejado simétrico desde Eye-Left', frtHeadAxisX);
          }
        }
      }
    } else if (hasFrtRightEye && !hasFrtLeftEye && !isFrontalOverrideBlocked('Frt/Left-Eye')) {
      for (const k of Object.keys(nodes)) {
        if (isEyeKeyForSide(k, 'Right')) {
          const dst = swapLastSideSegment(k, 'Right', 'Left');
          if (dst) {
            mirrorAssetNode(k, dst, 'Espejado simétrico desde Eye-Right', frtHeadAxisX);
          }
        }
      }
    }

    const isBrowKeyForSide = (k: string, side: 'Left' | 'Right') =>
      k.startsWith('Frt/Face/Eyebrows/') &&
      (k.endsWith(`/${side}`) || k.includes(`/${side}/`) || k.endsWith(`/${side}__Shadow`) || k.endsWith(`/${side}__Line`));

    const hasFrtLeftBrow =
      Boolean(effectiveLeftBrowFrt) ||
      Object.keys(nodes).some((k) => isBrowKeyForSide(k, 'Left'));
    const hasFrtRightBrow =
      Boolean(effectiveRightBrowFrt) ||
      Object.keys(nodes).some((k) => isBrowKeyForSide(k, 'Right'));

    if (hasFrtLeftBrow && !hasFrtRightBrow && !isFrontalOverrideBlocked('Frt/Right-Brow')) {
      for (const k of Object.keys(nodes)) {
        if (isBrowKeyForSide(k, 'Left')) {
          const dst = swapLastSideSegment(k, 'Left', 'Right');
          if (dst) {
            mirrorAssetNode(k, dst, 'Espejado simétrico desde Brow-Left', frtHeadAxisX);
          }
        }
      }
    } else if (hasFrtRightBrow && !hasFrtLeftBrow && !isFrontalOverrideBlocked('Frt/Left-Brow')) {
      for (const k of Object.keys(nodes)) {
        if (isBrowKeyForSide(k, 'Right')) {
          const dst = swapLastSideSegment(k, 'Right', 'Left');
          if (dst) {
            mirrorAssetNode(k, dst, 'Espejado simétrico desde Brow-Right', frtHeadAxisX);
          }
        }
      }
    }

    if (!nodes['Frt/Right-Ear'] && nodes['Frt/Left-Ear'] && !isFrontalOverrideBlocked('Frt/Right-Ear')) {
      mirrorAssetNode('Frt/Left-Ear', 'Frt/Right-Ear', 'Espejado simétrico desde Ear-Left', frtHeadAxisX);
    } else if (!nodes['Frt/Left-Ear'] && nodes['Frt/Right-Ear'] && !isFrontalOverrideBlocked('Frt/Left-Ear')) {
      mirrorAssetNode('Frt/Right-Ear', 'Frt/Left-Ear', 'Espejado simétrico desde Ear-Right', frtHeadAxisX);
    }

    // Arms (Behind/Under, Front/Over, Upper-Arm, Forearm) & Hands — strictly Frontal only!
    // Writing mirrored assets into Frt/Body/... guarantees 3/4, Profile, and Back never inherit them.
    if (hasFrtView) {
      const mirrorFrontalBodyPrefix = (
        suffixFn: (side: 'Left' | 'Right') => string,
        label: string
      ) => {
        const snapshotKeys = Object.keys(nodes);
        const collectEffective = (side: 'Left' | 'Right'): Array<{ key: string; rel: string }> => {
          const sfx = suffixFn(side);
          const frtPfx = `Frt/Body/${sfx}/`;
          const sharedPfx = `Body/${sfx}/`;
          const frtMatches = snapshotKeys
            .filter((k) => k.startsWith(frtPfx))
            .map((k) => ({ key: k, rel: k.slice(frtPfx.length) }));
          if (frtMatches.length > 0) return frtMatches;
          return snapshotKeys
            .filter((k) => k.startsWith(sharedPfx))
            .map((k) => ({ key: k, rel: k.slice(sharedPfx.length) }));
        };

        const leftEntries = collectEffective('Left');
        const rightEntries = collectEffective('Right');
        if (leftEntries.length > 0 && rightEntries.length === 0) {
          const dstSfx = suffixFn('Right');
          for (const entry of leftEntries) {
            const dstKey = `Frt/Body/${dstSfx}/${entry.rel}`;
            mirrorAssetNode(
              entry.key,
              dstKey,
              `Espejado simétrico desde ${label}-Left (solo Frontal)`,
              frtBodyAxisX
            );
          }
        } else if (rightEntries.length > 0 && leftEntries.length === 0) {
          const dstSfx = suffixFn('Left');
          for (const entry of rightEntries) {
            const dstKey = `Frt/Body/${dstSfx}/${entry.rel}`;
            mirrorAssetNode(
              entry.key,
              dstKey,
              `Espejado simétrico desde ${label}-Right (solo Frontal)`,
              frtBodyAxisX
            );
          }
        }
      };

      const mirrorFrontalBodyExact = (
        suffixFn: (side: 'Left' | 'Right') => string,
        label: string
      ) => {
        const getEffectiveKey = (side: 'Left' | 'Right'): string | null => {
          const sfx = suffixFn(side);
          const frtKey = `Frt/Body/${sfx}`;
          if (nodes[frtKey]) return frtKey;
          const sharedKey = `Body/${sfx}`;
          return nodes[sharedKey] ? sharedKey : null;
        };
        const leftKey = getEffectiveKey('Left');
        const rightKey = getEffectiveKey('Right');
        if (leftKey && !rightKey) {
          const dstKey = `Frt/Body/${suffixFn('Right')}`;
          mirrorAssetNode(leftKey, dstKey, `Espejado simétrico desde ${label}-Left (solo Frontal)`, frtBodyAxisX);
        } else if (rightKey && !leftKey) {
          const dstKey = `Frt/Body/${suffixFn('Left')}`;
          mirrorAssetNode(rightKey, dstKey, `Espejado simétrico desde ${label}-Right (solo Frontal)`, frtBodyAxisX);
        }
      };

      mirrorFrontalBodyPrefix((s) => `${s}-Arm-Behind`, 'Arm-Under');
      mirrorFrontalBodyPrefix((s) => `${s}-Arm-Front`, 'Arm-Over');
      mirrorFrontalBodyPrefix((s) => `${s}-Hand`, 'Hand');
      mirrorFrontalBodyExact((s) => `${s}-Upper-Arm`, 'Upper-Arm');
      mirrorFrontalBodyExact((s) => `${s}-Forearm`, 'Forearm');
    }

    // 3/4 (q3) and Back-3Q (back34) single-arm mirror fallback (Option A):
    // When only one arm side exists across the view or Shared Body, mirror it into
    // the missing opposite side inside that view's own prefix (never overwriting own assets).
    // When mirroring onto the FAR side:
    // - In 3/4 (q3), ONLY mirror Behind/Under poses (never inherit Over/Front poses on far).
    // - In Back-3Q (back34), fall back to Over poses rendered behind torso so the far arm never vanishes.
    const mirrorAngledViewArms = (
      ang: 'q3' | 'back34',
      pfx: 'Aren' | 'Back34',
      farSide: 'Right' | 'Left'
    ) => {
      const hasAngView = Boolean(
        nodes[`${pfx}/Head-Base`] ||
          nodes[`${pfx}/Body/Torso/Base`] ||
          Object.keys(nodes).some((k) => k.startsWith(`${pfx}/`))
      );
      if (!hasAngView) return;

      const viewTorso = nodes[`${pfx}/Body/Torso/Base`] || nodes['Body/Torso/Base'];
      const viewHead = nodes[`${pfx}/Head-Base`] || nodes[`${pfx}/Front-Hair`];
      const viewBodyAxisX = viewTorso
        ? viewTorso.x + viewTorso.w * 0.5
        : viewHead
          ? viewHead.x + viewHead.w * 0.5
          : canvasWidth * 0.5;
      const viewOv = rigDefinition.viewOverrides?.[ang] || {};
      const isBlockedInView = (key: string): boolean => {
        const exact = viewOv[key];
        const base = viewOv[`${key}/Base`];
        return Boolean(exact?.hidden || base?.hidden || exact?.sourceRawPath || base?.sourceRawPath);
      };
      const mirrorNodeInView = (srcKey: string, dstKey: string, detail: string) => {
        const srcNode = nodes[srcKey];
        if (!srcNode || nodes[dstKey] || isBlockedInView(dstKey)) return;
        const mirroredImg = createHorizontallyMirroredCanvas(srcNode.image, srcNode.w, srcNode.h);
        nodes[dstKey] = {
          ...srcNode,
          path: dstKey,
          x: Math.round(2 * viewBodyAxisX - (srcNode.x + srcNode.w)),
          image: mirroredImg,
          provenance: 'mirrored',
          provenanceDetail: detail,
          isMirroredX: true,
        };
      };

      const snapshotKeys = Object.keys(nodes);
      const collectArmPass = (
        side: 'Left' | 'Right',
        pass: 'Behind' | 'Front'
      ): Array<{ key: string; rel: string }> => {
        const viewPfx = `${pfx}/Body/${side}-Arm-${pass}/`;
        const sharedPfx = `Body/${side}-Arm-${pass}/`;
        const own = snapshotKeys
          .filter((k) => k.startsWith(viewPfx))
          .map((k) => ({ key: k, rel: k.slice(viewPfx.length) }));
        if (own.length > 0) return own;
        return snapshotKeys
          .filter((k) => k.startsWith(sharedPfx))
          .map((k) => ({ key: k, rel: k.slice(sharedPfx.length) }));
      };

      const leftBehind = collectArmPass('Left', 'Behind');
      const leftFront = collectArmPass('Left', 'Front');
      const rightBehind = collectArmPass('Right', 'Behind');
      const rightFront = collectArmPass('Right', 'Front');

      const hasLeftArm = leftBehind.length > 0 || leftFront.length > 0;
      const hasRightArm = rightBehind.length > 0 || rightFront.length > 0;
      if (hasLeftArm === hasRightArm) return; // both exist or neither exists

      const srcSide: 'Left' | 'Right' = hasLeftArm ? 'Left' : 'Right';
      const dstSide: 'Left' | 'Right' = hasLeftArm ? 'Right' : 'Left';
      const srcBehind = srcSide === 'Left' ? leftBehind : rightBehind;
      const srcFront = srcSide === 'Left' ? leftFront : rightFront;
      const isDstFar = dstSide === farSide;
      const viewLabel = ang === 'q3' ? '3/4' : 'Espalda 3/4';

      if (isDstFar) {
        const placedBehindRels = new Set<string>();
        for (const entry of srcBehind) {
          const dstKey = `${pfx}/Body/${dstSide}-Arm-Behind/${entry.rel}`;
          mirrorNodeInView(
            entry.key,
            dstKey,
            `Espejado automático hacia lado far (Under/Behind) en ${viewLabel}`
          );
          placedBehindRels.add(entry.rel);
        }
        // In Back-3Q (back34), poses that only exist in Arm-Over may still mirror behind torso.
        // In 3/4 (q3), by design decision, the far arm MUST NEVER inherit Arm-Over poses.
        if (ang !== 'q3') {
          for (const entry of srcFront) {
            if (placedBehindRels.has(entry.rel)) continue;
            const dstKey = `${pfx}/Body/${dstSide}-Arm-Behind/${entry.rel}`;
            mirrorNodeInView(
              entry.key,
              dstKey,
              `Espejado automático desde Arm-Over forzado detrás del torso (far) en ${viewLabel}`
            );
          }
        }
      } else {
        for (const entry of srcBehind) {
          mirrorNodeInView(
            entry.key,
            `${pfx}/Body/${dstSide}-Arm-Behind/${entry.rel}`,
            `Espejado automático hacia lado near (Under) en ${viewLabel}`
          );
        }
        for (const entry of srcFront) {
          mirrorNodeInView(
            entry.key,
            `${pfx}/Body/${dstSide}-Arm-Front/${entry.rel}`,
            `Espejado automático hacia lado near (Over) en ${viewLabel}`
          );
        }
      }

      // Mirror Hands / Upper-Arm / Forearm only when missing on dstSide in this view
      const collectPrefix = (side: 'Left' | 'Right', suffix: string) => {
        const viewPfx = `${pfx}/Body/${side}-${suffix}/`;
        const sharedPfx = `Body/${side}-${suffix}/`;
        const own = snapshotKeys
          .filter((k) => k.startsWith(viewPfx))
          .map((k) => ({ key: k, rel: k.slice(viewPfx.length) }));
        if (own.length > 0) return own;
        return snapshotKeys
          .filter((k) => k.startsWith(sharedPfx))
          .map((k) => ({ key: k, rel: k.slice(sharedPfx.length) }));
      };
      const srcHands = collectPrefix(srcSide, 'Hand');
      const dstHands = collectPrefix(dstSide, 'Hand');
      if (srcHands.length > 0 && dstHands.length === 0) {
        for (const entry of srcHands) {
          mirrorNodeInView(
            entry.key,
            `${pfx}/Body/${dstSide}-Hand/${entry.rel}`,
            `Espejado automático de mano en ${viewLabel}`
          );
        }
      }

      for (const suffix of ['Upper-Arm', 'Forearm'] as const) {
        const srcKey = nodes[`${pfx}/Body/${srcSide}-${suffix}`]
          ? `${pfx}/Body/${srcSide}-${suffix}`
          : nodes[`Body/${srcSide}-${suffix}`]
            ? `Body/${srcSide}-${suffix}`
            : null;
        const dstKey = `${pfx}/Body/${dstSide}-${suffix}`;
        if (srcKey && !nodes[dstKey] && !nodes[`Body/${dstSide}-${suffix}`]) {
          mirrorNodeInView(
            srcKey,
            dstKey,
            `Espejado automático de ${suffix} en ${viewLabel}`
          );
        }
      }
    };

    mirrorAngledViewArms('q3', 'Aren', 'Right');
    mirrorAngledViewArms('back34', 'Back34', 'Left');
  }

  // Also ensure any explicit slotMap mappings for Profile or custom face paths work
  if (rigMode === 'aren_legacy') {
    mapNodeRecursive('Prof/Face/Eye', 'Front-View/Profile-Head/Eye', centerOffsetX);
    mapNodeRecursive('Prof/Face/Eyebrow', 'Front-View/Profile-Head/Eyebrow', centerOffsetX);
    mapNodeRecursive('Prof/Face/Mouth', 'Front-View/Profile-Head/Mouth', centerOffsetX);
  }

  // 5. Custom Rig Slots
  for (const cSlot of rigDefinition.customSlots) {
    cSlot.sourcePaths.forEach((rawPath, idx) => {
      if (rawLayers[rawPath]) {
        setNodeFromRaw(`Custom/${cSlot.id}/${idx}`, rawPath, centerOffsetX, 0, {
          provenance: 'own',
          detail: 'Slot personalizado',
        });
      }
    });
  }

  // Auto-compute sensible global + per-view pivots for flexible characters
  if (rigMode === 'flexible_standard') {
    if (!rigDefInput?.headPivot) {
      const computed = autoComputePivotsFromNodes(nodes, canvasWidth, canvasHeight);
      rigDefinition.headPivot = computed.headPivot;
      rigDefinition.neckPivot = computed.neckPivot;
      rigDefinition.bodySquashPivot = computed.bodySquashPivot;
    }
    const fallbackPivots: RigViewPivots = {
      headPivot: rigDefinition.headPivot,
      neckPivot: rigDefinition.neckPivot,
      bodySquashPivot: rigDefinition.bodySquashPivot,
    };
    const nextPivotsByView: Partial<Record<HeadAngle, RigViewPivots>> = {
      ...(rigDefInput?.pivotsByView || {}),
    };
    for (const [ang, pfx] of viewPrefixPairs) {
      if (nextPivotsByView[ang] && !refPivotOverrides[ang]) continue;
      const computedView = autoComputePivotsForView(
        nodes,
        ang,
        pfx,
        canvasWidth,
        canvasHeight,
        fallbackPivots,
        refPivotOverrides[ang]
      );
      if (computedView) {
        nextPivotsByView[ang] = computedView;
      }
    }
    if (Object.keys(nextPivotsByView).length > 0) {
      rigDefinition.pivotsByView = nextPivotsByView;
    }

    // Warn when Head-Base centers diverge significantly between views (breaks turnaround alignment)
    const refHeadEntry =
      (nodes['Frt/Head-Base'] ? (['fr', nodes['Frt/Head-Base']] as const) : null) ||
      (nodes['Aren/Head-Base'] ? (['q3', nodes['Aren/Head-Base']] as const) : null) ||
      viewPrefixPairs
        .map(([ang, pfx]) => (nodes[`${pfx}/Head-Base`] ? ([ang, nodes[`${pfx}/Head-Base`]] as const) : null))
        .find((x): x is readonly [HeadAngle, RigLayerAsset] => Boolean(x)) ||
      null;
    if (refHeadEntry) {
      const [refAng, refHead] = refHeadEntry;
      const refCx = refHead.x + refHead.w * 0.5;
      const refCy = refHead.y + refHead.h * 0.5;
      const threshold = Math.max(40, Math.round(refHead.w * 0.25));
      for (const [ang, pfx] of viewPrefixPairs) {
        if (ang === refAng) continue;
        const head = nodes[`${pfx}/Head-Base`];
        if (!head) continue;
        const dx = Math.round(head.x + head.w * 0.5 - refCx);
        const dy = Math.round(head.y + head.h * 0.5 - refCy);
        if (Math.abs(dx) > threshold || Math.abs(dy) > threshold) {
          importWarnings.push({
            code: 'view_pivot_misaligned',
            view: ang,
            message: `Head-Base desalineado respecto a ${HEAD_ANGLE_LABELS[refAng]} (${dx >= 0 ? '+' : ''}${dx}, ${dy >= 0 ? '+' : ''}${dy}px). Se usa pivote propio por vista; puedes alinear el .PSD o añadir Ref-Pivot-Head.`,
          });
        }
      }
    }
  }

  // 6. Discover Dynamic Rig Capabilities from actual loaded nodes
  const nodeKeys = Object.keys(nodes);
  const collectHands = (side: 'Right' | 'Left'): string[] => {
    const set = new Set<string>();
    const rx = new RegExp(`^(?:(?:Frt|Aren|Prof|Back34|Back0)/)?Body/${side}-Hand/(.+)$`);
    for (const p of nodeKeys) {
      if (p.endsWith('__Shadow') || p.endsWith('__Line')) continue;
      const m = rx.exec(p);
      if (m) set.add(m[1]);
    }
    return Array.from(set);
  };
  const handsRight = collectHands('Right');
  const handsLeft = collectHands('Left');

  const hasSplitArms = (side: 'Right' | 'Left') =>
    Boolean(
      (nodes[`Body/${side}-Upper-Arm`] && nodes[`Body/${side}-Forearm`]) ||
        (['Frt', 'Aren', 'Prof', 'Back34', 'Back0'] as const).some(
          (pfx) => nodes[`${pfx}/Body/${side}-Upper-Arm`] && nodes[`${pfx}/Body/${side}-Forearm`]
        )
    );
  const hasSplitArmsRight = hasSplitArms('Right');
  const hasSplitArmsLeft = hasSplitArms('Left');

  const reactions: ReactionFlag[] = [];
  if (nodes['Reactions/Blush']) reactions.push('blush');
  if (nodes['Reactions/Forehead-Shadow']) reactions.push('foreheadShadow');
  if (nodes['Reactions/Sweat-Drop']) reactions.push('sweatDrop');
  if (nodes['Reactions/Anger-Vein']) reactions.push('angerVein');

  // Discover Eye States actually present
  const eyeStateSet = new Set<string>();
  for (const k of nodeKeys) {
    const m = /^(Aren|Frt|Prof)\/Face\/Eyes\/([^/]+)\/(Left|Right)/.exec(k);
    if (m) eyeStateSet.add(m[2]);
  }
  const canonicalEyesOrder: readonly string[] = RIG_CONSTANTS.eyes;
  const discoveredEyes = Array.from(eyeStateSet).sort((a, b) => {
    const ia = canonicalEyesOrder.indexOf(a);
    const ib = canonicalEyesOrder.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });
  const eyeStates = discoveredEyes.length > 0 ? discoveredEyes : [];
  const closedEyeStates = eyeStates.filter(
    (st) => closedEyeStateSet.has(st) || isClosedEyeStateName(st)
  );

  // Discover Brow States actually present
  const browStateSet = new Set<string>();
  for (const k of nodeKeys) {
    const m = /^(Aren|Frt|Prof)\/Face\/Eyebrows\/([^/]+)\/(Left|Right)/.exec(k);
    if (m) browStateSet.add(m[2]);
  }
  const canonicalBrowsOrder: readonly string[] = RIG_CONSTANTS.brows;
  const browStates = Array.from(browStateSet).sort((a, b) => {
    const ia = canonicalBrowsOrder.indexOf(a);
    const ib = canonicalBrowsOrder.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });

  // Discover Resting Mouths
  const restingMouthSet = new Set<string>();
  for (const k of nodeKeys) {
    const m = /^(Aren|Frt|Prof)\/Face\/Resting-Mouth\/(.+)$/.exec(k);
    if (m && m[2] !== 'Face-Hair') restingMouthSet.add(m[2]);
  }
  const canonicalRestOrder: readonly string[] = RIG_CONSTANTS.restingMouths;
  const restingMouths = Array.from(restingMouthSet).sort((a, b) => {
    const ia = canonicalRestOrder.indexOf(a);
    const ib = canonicalRestOrder.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });

  // Discover Mouth Charts & Letters dynamically (canonical charts first, custom charts alphabetically)
  const canonicalMouthChartOrder: readonly string[] = ['Neutral', 'Smirk', 'Angry', 'Disgust', 'Clenched'];
  const mouthChartSet = new Set<string>();
  for (const k of nodeKeys) {
    const m = /^(Aren|Frt|Prof)\/Face\/Mouth-([^/]+)\//.exec(k);
    if (m && m[2]) mouthChartSet.add(m[2]);
  }
  const mouthCharts: MouthChartId[] = Array.from(mouthChartSet).sort((a, b) => {
    const ia = canonicalMouthChartOrder.indexOf(a);
    const ib = canonicalMouthChartOrder.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });
  const mouthLetterSet = new Set<string>();
  for (const k of nodeKeys) {
    const m = /^(Aren|Frt|Prof)\/Face\/Mouth-[^/]+\/([A-Ha-h])$/.exec(k);
    if (m) mouthLetterSet.add(m[2].toUpperCase());
  }
  const mouthLetters = Array.from(mouthLetterSet).sort();

  const hasQ3 = hasViewOwned('Aren');
  const hasFront = hasViewOwned('Frt');
  const hasProfile = hasViewOwned('Prof');
  const hasBack34 = hasViewOwned('Back34');
  const hasBack0 = hasViewOwned('Back0');

  const detectedViewSet = new Set<HeadAngle>(detectViewsFromRawLayers(rawLayers));
  if (hasFront) detectedViewSet.add('fr');
  if (hasQ3) detectedViewSet.add('q3');
  if (hasProfile) detectedViewSet.add('profile');
  if (hasBack34) detectedViewSet.add('back34');
  if (hasBack0) detectedViewSet.add('back0');
  const orderedAngles: HeadAngle[] = ['fr', 'q3', 'profile', 'back34', 'back0'];
  const detectedViews = orderedAngles.filter((a) => detectedViewSet.has(a));
  rigDefinition.detectedViews = detectedViews;

  const scoreViewCompleteness = (ang: HeadAngle, pfx: string): number => {
    let score = 0;
    if (nodes[`${pfx}/Head-Base`]) score += 2;
    if (nodes[`${pfx}/Front-Hair`]) score += 1;
    if (nodes[`${pfx}/Back-Hair`]) score += 1;
    if (nodes[`${pfx}/Left-Ear`]) score += 1;
    if (ang !== 'profile' && nodes[`${pfx}/Right-Ear`]) score += 1;
    if (nodes[`${pfx}/Neck/Base/Color`] || nodes[`${pfx}/Neck/Base/Line`]) score += 1;
    if (nodes[`${pfx}/Body/Torso/Base`] || nodes['Body/Torso/Base']) score += 1;
    if (ang === 'back34' || ang === 'back0') return score;
    if (nodes[`${pfx}/Face/Nose`]) score += 1;

    const scoreEyeSide = (side: 'Left' | 'Right') => {
      const matches = nodeKeys.filter(
        (k) => k.startsWith(`${pfx}/Face/Eyes/`) && k.split('/').includes(side)
      );
      if (matches.length === 0) return 0;
      const hasOwn = matches.some((k) => nodes[k]?.provenance === 'own');
      return hasOwn ? 2 : 1;
    };
    score += scoreEyeSide('Left');
    if (ang !== 'profile') {
      score += scoreEyeSide('Right');
    }

    const hasBrowSide = (side: 'Left' | 'Right') =>
      nodeKeys.some(
        (k) => k.startsWith(`${pfx}/Face/Eyebrows/`) && (k.endsWith(`/${side}`) || k.includes(`/${side}/`))
      );
    if (hasBrowSide('Left')) score += 1;
    if (ang !== 'profile' && hasBrowSide('Right')) score += 1;

    const mouthKeys = nodeKeys.filter(
      (k) =>
        k.startsWith(`${pfx}/Face/Mouth-`) ||
        (k.startsWith(`${pfx}/Face/Resting-Mouth/`) && !k.endsWith('/Face-Hair'))
    );
    if (mouthKeys.length > 0) {
      const hasOwnMouth = mouthKeys.some((k) => nodes[k]?.provenance === 'own');
      score += hasOwnMouth ? 2 : 1;
    }
    return score;
  };

  const viewCompleteness: Partial<Record<HeadAngle, number>> = {};
  for (const [ang, pfx] of viewPrefixPairs) {
    if (detectedViewSet.has(ang) || hasViewOwned(pfx)) {
      viewCompleteness[ang] = scoreViewCompleteness(ang, pfx);
    }
  }

  const hasNose = Boolean(nodes['Aren/Face/Nose'] || nodes['Frt/Face/Nose'] || nodes['Prof/Face/Nose']);
  const hasEars = Boolean(
    nodes['Aren/Left-Ear'] ||
      nodes['Aren/Right-Ear'] ||
      nodes['Frt/Left-Ear'] ||
      nodes['Frt/Right-Ear'] ||
      nodes['Prof/Left-Ear'] ||
      nodes['Back34/Left-Ear'] ||
      nodes['Back0/Left-Ear']
  );
  const hasBrows = browStates.length > 0 || Boolean(nodes['Prof/Face/Eyebrow']);

  const discoveredRight = buildArmPoseDiscovery(
    nodes,
    'Right',
    hasSplitArmsRight,
    handsRight,
    rigDefinition.customArmCombinations || []
  );
  const discoveredLeft = buildArmPoseDiscovery(
    nodes,
    'Left',
    hasSplitArmsLeft,
    handsLeft,
    rigDefinition.customArmCombinations || []
  );
  const hydrateArmPoseIntents = (poses: DiscoveredArmPose[]): DiscoveredArmPose[] =>
    poses.map((p) => {
      const intent = detectArmPoseIntent(p);
      const intentLabel = intent ? ARM_INTENT_LABELS[intent] : undefined;
      return {
        ...p,
        ...(intent ? { intent } : {}),
        ...(intentLabel ? { intentLabel } : {}),
      };
    });
  const armPosesRight = hydrateArmPoseIntents(discoveredRight.poses);
  const armPosesLeft = hydrateArmPoseIntents(discoveredLeft.poses);
  const availableUpperArmsRight = discoveredRight.upperArms;
  const availableUpperArmsLeft = discoveredLeft.upperArms;
  const effectiveSplitArmsRight = hasSplitArmsRight || armPosesRight.some((p) => Boolean(p.isSplit));
  const effectiveSplitArmsLeft = hasSplitArmsLeft || armPosesLeft.some((p) => Boolean(p.isSplit));

  // Available Head & Body slots for Outliner / PoseInspector
  const availableHeadSlots: HeadSlotId[] = [];
  const checkHeadSlot = (slot: HeadSlotId, exists: boolean) => {
    if (exists) availableHeadSlots.push(slot);
  };
  const anyPrefixNode = (suffix: string) =>
    Boolean(
      nodes[`Aren/${suffix}`] ||
        nodes[`Frt/${suffix}`] ||
        nodes[`Prof/${suffix}`] ||
        nodes[`Back34/${suffix}`] ||
        nodes[`Back0/${suffix}`]
    );

  checkHeadSlot('backHair', anyPrefixNode('Back-Hair') || rigMode === 'aren_legacy');
  checkHeadSlot('farEar', anyPrefixNode('Right-Ear') || rigMode === 'aren_legacy');
  checkHeadSlot('headBase', anyPrefixNode('Head-Base') || rigMode === 'aren_legacy');
  checkHeadSlot('frontHair', anyPrefixNode('Front-Hair') || rigMode === 'aren_legacy');
  checkHeadSlot('middleLock', anyPrefixNode('Middle-Lock') || rigMode === 'aren_legacy');
  checkHeadSlot('nearEar', anyPrefixNode('Left-Ear') || rigMode === 'aren_legacy');
  checkHeadSlot('faceGroup', restingMouths.length > 0 || mouthCharts.length > 0 || Boolean(nodes['Prof/Face/Mouth']) || rigMode === 'aren_legacy');
  checkHeadSlot('mole', anyPrefixNode('Mole'));
  checkHeadSlot('faceHair', anyPrefixNode('Face/Resting-Mouth/Face-Hair'));
  checkHeadSlot('nose', hasNose || rigMode === 'aren_legacy');
  checkHeadSlot('farEye', eyeStates.length > 0 || rigMode === 'aren_legacy');
  checkHeadSlot('nearEye', eyeStates.length > 0 || Boolean(nodes['Prof/Face/Eye']) || rigMode === 'aren_legacy');
  checkHeadSlot('farBrow', browStates.length > 0 || rigMode === 'aren_legacy');
  checkHeadSlot('nearBrow', hasBrows || rigMode === 'aren_legacy');
  checkHeadSlot('sideHairRight', Boolean(nodes['Secondary/Side-Hair-Right']));
  checkHeadSlot('sideHairLeft', Boolean(nodes['Secondary/Side-Hair-Left']));
  checkHeadSlot('blush', Boolean(nodes['Reactions/Blush']));
  checkHeadSlot('foreheadShadow', Boolean(nodes['Reactions/Forehead-Shadow']));
  checkHeadSlot('sweatDrop', Boolean(nodes['Reactions/Sweat-Drop']));
  checkHeadSlot('angerVein', Boolean(nodes['Reactions/Anger-Vein']));
  checkHeadSlot('neck', anyPrefixNode('Neck/Base/Color') || anyPrefixNode('Neck/Base/Line') || rigMode === 'aren_legacy');
  checkHeadSlot(
    'neckShadow',
    anyPrefixNode('Neck/Base/Shadow') || Boolean(nodes['Shared/Neck/Base/Shadow'])
  );

  const hasLegsFront = Boolean(nodes['Body/Legs-F'] || nodes['Frt/Body/Legs-F']);
  const hasLegsQ3 = Boolean(nodes['Body/Legs-S'] || nodes['Aren/Body/Legs-S']);
  const hasLegsSide = Boolean(nodes['Body/Legs-Side'] || nodes['Prof/Body/Legs-Side']);

  const availableBodySlots: BodySlotId[] = [];
  if (nodes['Body/Torso/Base'] || anyPrefixNode('Body/Torso/Base') || rigMode === 'aren_legacy') availableBodySlots.push('torso');
  if (nodes['Body/Torso/Shadow'] || anyPrefixNode('Body/Torso/Shadow') || rigMode === 'aren_legacy') availableBodySlots.push('torsoShadow');
  if (armPosesRight.length > 0 || rigMode === 'aren_legacy') availableBodySlots.push('armRight');
  if (armPosesLeft.length > 0 || rigMode === 'aren_legacy') availableBodySlots.push('armLeft');
  const hasLegRight = Boolean(
    nodes['Body/Right-Leg'] ||
      nodes['Body/Legs/Right'] ||
      anyPrefixNode('Body/Right-Leg') ||
      anyPrefixNode('Body/Legs/Right')
  );
  const hasLegLeft = Boolean(
    nodes['Body/Left-Leg'] ||
      nodes['Body/Legs/Left'] ||
      anyPrefixNode('Body/Left-Leg') ||
      anyPrefixNode('Body/Legs/Left')
  );
  if (hasLegRight) availableBodySlots.push('legRight');
  if (hasLegLeft) availableBodySlots.push('legLeft');
  if (
    !hasLegRight &&
    !hasLegLeft &&
    (hasLegsFront ||
      hasLegsQ3 ||
      hasLegsSide ||
      nodes['Body/Legs-Back-3Q'] ||
      nodes['Body/Legs-Back-0'] ||
      anyPrefixNode('Body/Legs-Back-3Q') ||
      anyPrefixNode('Body/Legs-Back-0') ||
      rigMode === 'aren_legacy')
  ) {
    availableBodySlots.push('legs');
  }
  if (anyPrefixNode('Neck/Shirt-Front') || nodes['Shared/Neck/Shirt-Front'] || rigMode === 'aren_legacy') {
    availableBodySlots.push('neckBody');
  }
  if (anyPrefixNode('Neck/Shirt-Back') || nodes['Shared/Neck/Shirt-Back']) {
    availableBodySlots.push('shirtBack');
  }
  if (nodes['Secondary/Cloak']) {
    availableBodySlots.push('cloak');
  }

  let tripletNodesCount = 0;
  for (const k of nodeKeys) {
    if (hasNodeTriplet(nodes, k)) {
      tripletNodesCount++;
    }
  }

  const pupilTypeSet = new Set<string>();
  for (const nodeKey of nodeKeys) {
    const m = /\/Face\/Eyes\/[^/]+\/(?:Right|Left)\/([^/]+)$/.exec(nodeKey);
    if (!m) continue;
    const leaf = m[1];
    if (
      leaf === 'Base' ||
      leaf === 'Eyelids' ||
      leaf.endsWith('__Shadow') ||
      leaf.endsWith('__Line')
    ) {
      continue;
    }
    pupilTypeSet.add(leaf);
  }
  const canonicalPupilOrder = ['Pupils', 'Narrow-Pupils', 'Wide-Pupils'];
  const pupilTypes = Array.from(pupilTypeSet).sort((a, b) => {
    const ia = canonicalPupilOrder.indexOf(a);
    const ib = canonicalPupilOrder.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });
  const hasSeparatePupils = pupilTypes.length > 0;
  const hasSmallTears = nodeKeys.some((k) => /\/Face\/Small-Tears\/(?:Left|Right)/.test(k));
  const hasBigTears = nodeKeys.some((k) => /\/Face\/Tears\/(?:Left|Right)/.test(k));

  const anyHeadActive = hasQ3 || hasFront || hasProfile || hasBack34 || hasBack0;
  const capabilities: RigCapabilities = {
    hasQ3,
    hasFront: anyHeadActive ? hasFront : true,
    hasProfile,
    hasBack34,
    hasBack0,
    detectedViews,
    viewCompleteness,
    ...(importWarnings.length > 0 ? { importWarnings } : {}),
    hasSplitArmsRight: effectiveSplitArmsRight,
    hasSplitArmsLeft: effectiveSplitArmsLeft,
    handsRight,
    handsLeft,
    reactions,
    hasSideHair: Boolean(nodes['Secondary/Side-Hair-Right'] || nodes['Secondary/Side-Hair-Left']),
    hasCloak: Boolean(nodes['Secondary/Cloak']),
    hasNose,
    hasEars,
    hasBrows,
    hasSeparatePupils,
    pupilTypes,
    hasSmallTears,
    hasBigTears,
    hasLegsFront,
    hasLegsQ3,
    hasLegsSide,
    tripletNodesCount,
    eyeStates,
    closedEyeStates,
    browStates,
    restingMouths,
    mouthCharts: mouthCharts.length > 0 ? mouthCharts : rigMode === 'aren_legacy' ? ['Neutral', 'Smirk'] : [],
    mouthLetters: mouthLetters.length > 0 ? mouthLetters : rigMode === 'aren_legacy' ? ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] : [],
    armPosesRight,
    armPosesLeft,
    availableUpperArmsRight,
    availableUpperArmsLeft,
    availableHeadSlots,
    availableBodySlots,
    customSlots: rigDefinition.customSlots,
    ...(refAnchors.length > 0 ? { refAnchors } : {}),
  };

  return {
    sourceName,
    isPsd,
    canvasWidth,
    canvasHeight,
    centerOffsetX,
    rawLayers,
    rawImages,
    nodes,
    slotMap,
    rigDefinition,
    capabilities,
  };
}

export async function loadDefaultArenRig(
  onProgress?: (loaded: number, total: number) => void
): Promise<RigAssetBundle> {
  const res = await fetch('/rig/manifest.json');
  if (!res.ok) {
    throw new Error('No se pudo cargar /rig/manifest.json');
  }
  const manifest = (await res.json()) as {
    canvas: [number, number];
    children: RawManifestNode[];
  };

  const rawLayers: Record<string, RawLayerEntry> = {};
  const fileEntries: Array<{ path: string; file: string }> = [];
  let zCounter = 0;

  const indexNode = (node: RawManifestNode) => {
    if (node.file && node.x !== undefined && node.y !== undefined && node.w !== undefined && node.h !== undefined) {
      rawLayers[node.path] = {
        path: node.path,
        name: node.name,
        x: node.x,
        y: node.y,
        w: node.w,
        h: node.h,
        zIndex: zCounter++,
      };
      fileEntries.push({ path: node.path, file: node.file });
    }
    if (node.children) {
      node.children.forEach(indexNode);
    }
  };

  manifest.children.forEach(indexNode);

  const rawImages: Record<string, HTMLImageElement> = {};
  let loaded = 0;
  const total = fileEntries.length;

  await Promise.all(
    fileEntries.map(
      (entry) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => {
            loaded++;
            onProgress?.(loaded, total);
            resolve();
          };
          img.onerror = () => {
            loaded++;
            onProgress?.(loaded, total);
            resolve();
          };
          img.src = `/rig/${entry.file}`;
          rawImages[entry.path] = img;
        })
    )
  );

  return buildRigBundleFromRaw(
    'Aren Rig (GitHub Default)',
    false,
    manifest.canvas[0],
    manifest.canvas[1],
    rawLayers,
    rawImages,
    undefined,
    createDefaultArenRigDefinition(manifest.canvas[0])
  );
}

/**
 * Creates an empty flexible rig ready to be populated one full-canvas PNG at a time
 * (without needing Photoshop or a .PSD file).
 */
export function createEmptyPngRigBundle(
  name = 'Nuevo Personaje PNG',
  canvasWidth = 2048,
  canvasHeight = 2048
): RigAssetBundle {
  const id = `png_${Date.now()}`;
  const rigDef = createFlexibleRigDefinition(id, name.trim() || 'Nuevo Personaje PNG', {}, [], {
    headPivot: { x: Math.round(canvasWidth / 2), y: Math.round(canvasHeight * 0.34) },
    neckPivot: { x: Math.round(canvasWidth / 2), y: Math.round(canvasHeight * 0.42) },
    bodySquashPivot: { x: Math.round(canvasWidth / 2), y: Math.round(canvasHeight * 0.9) },
  });
  return buildRigBundleFromRaw(
    `${rigDef.name} (PNG)`,
    false,
    canvasWidth,
    canvasHeight,
    {},
    {},
    {},
    rigDef
  );
}
