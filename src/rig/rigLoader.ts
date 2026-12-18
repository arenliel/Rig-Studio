import { HEAD_ANGLE_LABELS, RIG_CONSTANTS } from './defaultProfiles';
import {
  detectViewsFromRawLayers,
  isClosedEyeStateName,
  normalizeToken,
  parseLayerNomenclature,
  scanEyeFolder,
  scanMouthFolder,
  scanSimpleFolder,
} from './nomenclature';
import type {
  BodySlotId,
  CustomRigSlotDef,
  DiscoveredArmPose,
  HeadAngle,
  HeadSlotId,
  MouthChartId,
  RawManifestNode,
  ReactionFlag,
  RigAssetBundle,
  RigCapabilities,
  RigDefinition,
  RigLayerAsset,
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
  '90°-Out': '90° Horizontal (Extendida)',
  '135°-Raised': '135° Arriba / Saludo',
  'Crossed-Arms': 'Brazos Cruzados',
  'Hand-On-Chest': 'Mano en el Pecho',
  'Behind-Back': 'Detrás de la Espalda',
};

const STANDARD_HAND_SHAPES: Array<{ key: string; label: string }> = [
  { key: 'Relaxed', label: 'Relajada (Relaxed)' },
  { key: 'Open', label: 'Palma Abierta (Open)' },
  { key: 'Fist', label: 'Puño Cerrado (Fist)' },
  { key: 'Point', label: 'Señalando (Point)' },
  { key: 'Grip', label: 'Agarre / Objeto (Grip)' },
  { key: 'Peace', label: 'Victoria / Paz (Peace)' },
];

export function createDefaultArenRigDefinition(
  canvasWidth = 1274,
  overrides?: Partial<RigDefinition>
): RigDefinition {
  const centerOffsetX = Math.round(555 - canvasWidth / 2);
  return {
    id: overrides?.id || 'aren-base',
    name: overrides?.name || 'Aren (Base)',
    isSystemDefault: overrides?.isSystemDefault ?? true,
    rigMode: 'aren_legacy',
    viewAnchors: {
      centerOffsetX,
      q3MouthOffsetX: centerOffsetX - 82,
      q3NearEyeOffsetX: centerOffsetX - 85,
      q3FarEarOffsetX: centerOffsetX - 8,
      ...(overrides?.viewAnchors || {}),
    },
    headPivot: overrides?.headPivot || { x: 555, y: 445 },
    neckPivot: overrides?.neckPivot || { x: 555, y: 505 },
    bodySquashPivot: overrides?.bodySquashPivot || { x: 555, y: 1120 },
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
    headPivot: overrides?.headPivot || { x: 640, y: 420 },
    neckPivot: overrides?.neckPivot || { x: 640, y: 480 },
    bodySquashPivot: overrides?.bodySquashPivot || { x: 640, y: 1100 },
    variantFolders,
    customSlots,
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
      { internalPath: `${prefix}/Left-Ear`, defaultRawPath: `${viewFolder}/${prefix === 'Prof' ? 'Ear-Side' : 'Ear-Left'}`, label: prefix === 'Prof' ? `${cat} · Oreja (Ear-Side)` : `${cat} · Oreja Izquierda (Ear-Left)`, category: cat, dx, dy: 0, optional: true },
      { internalPath: `${prefix}/Neck/Shirt-Back`, defaultRawPath: `${viewFolder}/Neck/Shirt-Under`, label: `${cat} · Cuello Camisa Detrás (Shirt-Under)`, category: cat, dx, dy: 0, optional: true },
      { internalPath: `${prefix}/Neck/Base/Color`, defaultRawPath: `${viewFolder}/Neck/Color`, label: `${cat} · Cuello Color (Neck/Color)`, category: cat, dx, dy: 0, optional: true },
      { internalPath: `${prefix}/Neck/Base/Shadow`, defaultRawPath: `${viewFolder}/Neck/Shadow`, label: `${cat} · Cuello Sombra (Neck/Shadow)`, category: cat, dx, dy: 0, optional: true },
      { internalPath: `${prefix}/Neck/Base/Line`, defaultRawPath: `${viewFolder}/Neck/Line`, label: `${cat} · Cuello Línea (Neck/Line)`, category: cat, dx, dy: 0, optional: true },
      { internalPath: `${prefix}/Neck/Shirt-Front`, defaultRawPath: `${viewFolder}/Neck/Shirt-Over`, label: `${cat} · Cuello Camisa Delante (Shirt-Over)`, category: cat, dx, dy: 0, optional: true },
      { internalPath: `${prefix}/Body/Torso/Base`, defaultRawPath: `${viewFolder}/Torso/Color`, label: `${cat} · Torso Propio (Opcional vs Shared)`, category: cat, dx, dy: 0, optional: true },
      { internalPath: `${prefix}/Body/Torso/Shadow`, defaultRawPath: `${viewFolder}/Torso/Shadow`, label: `${cat} · Torso Sombra Propia (Opcional)`, category: cat, dx, dy: 0, optional: true },
      { internalPath: `${prefix}/Body/Torso/Line`, defaultRawPath: `${viewFolder}/Torso/Line`, label: `${cat} · Torso Línea Propia (Opcional)`, category: cat, dx, dy: 0, optional: true },
      { internalPath: `${prefix}/Body/${legsKey}`, defaultRawPath: `${viewFolder}/Legs`, label: `${cat} · Piernas Propias (Opcional vs Shared)`, category: cat, dx, dy: 0, optional: true }
    );
    if (!isBack) {
      slots.push(
        { internalPath: `${prefix}/Face/Resting-Mouth/Face-Hair`, defaultRawPath: `${viewFolder}/Face-Hair`, label: `${cat} · Vello Facial (Face-Hair)`, category: cat, dx, dy: 0, optional: true },
        { internalPath: `${prefix}/Mole`, defaultRawPath: `${viewFolder}/Mole`, label: `${cat} · Lunar / Marca (Mole)`, category: cat, dx, dy: 0, optional: true },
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

  // Vista 3/4 (Near = Left, Far = Right dinámicamente)
  addViewSlots('Aren', 'Vista 3/4', 'View-3Q', centerOffsetX, true, false, false, 'Legs-S');
  slots.push({
    internalPath: 'Aren/Right-Ear',
    defaultRawPath: 'View-3Q/Ear-Right',
    label: 'Vista 3/4 · Oreja Lejana (Far / Ear-Right)',
    category: 'Vista 3/4',
    dx: farEarDx,
    dy: 0,
    optional: true,
  });

  // Cuerpo Compartido (Shared Base)
  slots.push(
    { internalPath: 'Body/Torso/Base', defaultRawPath: 'Shared/Torso/Color', label: 'Shared · Torso Base (Color)', category: 'Cuerpo Compartido (Shared)', dx: centerOffsetX, dy: 0, isMinimumViable: true },
    { internalPath: 'Body/Torso/Shadow', defaultRawPath: 'Shared/Torso/Shadow', label: 'Shared · Torso Sombra (Shadow)', category: 'Cuerpo Compartido (Shared)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Body/Torso/Line', defaultRawPath: 'Shared/Torso/Line', label: 'Shared · Torso Línea (Line)', category: 'Cuerpo Compartido (Shared)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Body/Legs-F', defaultRawPath: 'Shared/Legs-Front', label: 'Shared · Piernas Frontal (Legs-Front)', category: 'Cuerpo Compartido (Shared)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Body/Legs-S', defaultRawPath: 'Shared/Legs-3Q', label: 'Shared · Piernas 3/4 (Legs-3Q)', category: 'Cuerpo Compartido (Shared)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Body/Legs-Side', defaultRawPath: 'Shared/Legs-Side', label: 'Shared · Piernas Perfil 90° (Legs-Side)', category: 'Cuerpo Compartido (Shared)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Body/Legs-Back-3Q', defaultRawPath: 'Shared/Legs-Back-3Q', label: 'Shared · Piernas Espalda 3/4 (Opcional)', category: 'Cuerpo Compartido (Shared)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Body/Legs-Back-0', defaultRawPath: 'Shared/Legs-Back-0', label: 'Shared · Piernas Espalda 0 (Opcional)', category: 'Cuerpo Compartido (Shared)', dx: centerOffsetX, dy: 0, optional: true }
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
    defaultRawPath: 'View-Back-3Q/Ear-Right',
    label: 'Vista Espalda 3/4 · Oreja Lejana (Opcional)',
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

  // Pro-Animator Optional Arm Angles, Split Forearms, Swappable Hands, Reactions & Secondary
  (['Right', 'Left'] as const).forEach((side) => {
    const sideEs = side === 'Right' ? 'Der' : 'Izq';
    slots.push(
      { internalPath: `Body/${side}-Arm-Front/90°-Out`, defaultRawPath: `Shared/Arm-${side}-Over/90°-Out`, label: `Brazos ${sideEs} · 90° Horizontal (Over)`, category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
      { internalPath: `Body/${side}-Arm-Front/135°-Raised`, defaultRawPath: `Shared/Arm-${side}-Over/135°-Raised`, label: `Brazos ${sideEs} · 135° Arriba (Over)`, category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
      { internalPath: `Body/${side}-Arm-Front/Crossed-Arms`, defaultRawPath: `Shared/Arm-${side}-Over/Crossed-Arms`, label: `Brazos ${sideEs} · Cruzados (Over)`, category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
      { internalPath: `Body/${side}-Arm-Front/Hand-On-Chest`, defaultRawPath: `Shared/Arm-${side}-Over/Hand-On-Chest`, label: `Brazos ${sideEs} · Mano en Pecho (Over)`, category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
      { internalPath: `Body/${side}-Arm-Behind/90°-Out`, defaultRawPath: `Shared/Arm-${side}-Under/90°-Out`, label: `Brazos ${sideEs} · 90° Horizontal (Under)`, category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
      { internalPath: `Body/${side}-Arm-Behind/135°-Raised`, defaultRawPath: `Shared/Arm-${side}-Under/135°-Raised`, label: `Brazos ${sideEs} · 135° Arriba (Under)`, category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
      { internalPath: `Body/${side}-Arm-Behind/Behind-Back`, defaultRawPath: `Shared/Arm-${side}-Under/Behind-Back`, label: `Brazos ${sideEs} · Detrás Espalda (Under)`, category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
      { internalPath: `Body/${side}-Upper-Arm`, defaultRawPath: `Shared/Arm-${side}-Split/Upper-Arm`, label: `Brazo Articulado ${sideEs} · Brazo Superior`, category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
      { internalPath: `Body/${side}-Forearm`, defaultRawPath: `Shared/Arm-${side}-Split/Forearm`, label: `Brazo Articulado ${sideEs} · Antebrazo`, category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true }
    );
    for (const h of STANDARD_HAND_SHAPES) {
      slots.push({
        internalPath: `Body/${side}-Hand/${h.key}`,
        defaultRawPath: `Shared/Hands-${side}/${h.key}`,
        label: `Manos ${sideEs} · ${h.label}`,
        category: 'Brazos, Manos y Reacciones',
        dx: centerOffsetX,
        dy: 0,
        optional: true,
      });
    }
  });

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

function buildArmPoseDiscovery(
  nodes: Record<string, RigLayerAsset>,
  side: 'Left' | 'Right',
  hasSplit: boolean,
  hands: string[]
): DiscoveredArmPose[] {
  const poses: DiscoveredArmPose[] = [];

  const baseDefs: Array<{ id: string; pass: 'Behind' | 'Front'; label: string; files: string[] }> = [
    { id: 'B.rest', pass: 'Behind', label: 'Detrás · Descanso (0°)', files: ['Resting-Down-0°', '0°'] },
    { id: 'B.palm', pass: 'Behind', label: 'Detrás · Palma arriba (45°)', files: ['45°', 'Palm-Up-45°'] },
    { id: 'B.point', pass: 'Behind', label: 'Detrás · Señalando (75°)', files: ['75°', 'Pointing-Up-75°'] },
    { id: 'F.rest', pass: 'Front', label: 'Delante · Descanso (0°)', files: ['Resting-Down-0°', '0°'] },
    { id: 'F.palm', pass: 'Front', label: 'Delante · Palma arriba (45°)', files: ['45°', 'Palm-Up-45°'] },
    { id: 'F.waist', pass: 'Front', label: 'Delante · En cintura (75°)', files: ['On-Waist-75°', '75°'] },
  ];

  for (const def of baseDefs) {
    const paths = def.files
      .map((f) => `Body/${side}-Arm-${def.pass}/${f}`)
      .filter((p) => Boolean(nodes[p]));
    if (paths.length > 0) {
      poses.push({
        id: def.id,
        side,
        pass: def.pass,
        label: def.label,
        layerPaths: paths,
        isExtra: false,
      });
    }
  }

  // Discover pro optional poses AND any custom arm groups/layers added in PSD
  (['Behind', 'Front'] as const).forEach((pass) => {
    const root = `Body/${side}-Arm-${pass}/`;
    const grouped = new Map<string, string[]>();
    for (const nodePath of Object.keys(nodes)) {
      if (!nodePath.startsWith(root)) continue;
      const rel = nodePath.slice(root.length);
      const topSegment = rel.split('/')[0];
      if (CANONICAL_ARM_LEAVES.has(rel) || CANONICAL_ARM_LEAVES.has(topSegment)) continue;
      grouped.set(topSegment, [...(grouped.get(topSegment) || []), nodePath]);
    }
    for (const [groupName, layerPaths] of grouped.entries()) {
      const friendlyName = PRO_ARM_LABELS[groupName] || groupName;
      poses.push({
        id: `ext:${pass}:${groupName}`,
        side,
        pass,
        label: `${pass === 'Behind' ? 'Detrás' : 'Delante'} · ${friendlyName}`,
        layerPaths: layerPaths.sort((a, b) => (nodes[a]?.zIndex || 0) - (nodes[b]?.zIndex || 0)),
        isExtra: true,
      });
    }
  });

  if (hasSplit) {
    poses.push({
      id: 'split:Front',
      side,
      pass: 'Front',
      label: `Articulado · Codo + Mano (${hands.length || 1} manos)`,
      layerPaths: [`Body/${side}-Upper-Arm`, `Body/${side}-Forearm`],
      isExtra: true,
    });
  }

  return poses;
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
    : { x: headPivot.x, y: Math.round(headPivot.y + 55) };

  const bodyAnchor = legs || torso;
  const bodySquashPivot = bodyAnchor
    ? { x: Math.round(bodyAnchor.x + bodyAnchor.w * 0.5), y: Math.round(bodyAnchor.y + bodyAnchor.h) }
    : { x: headPivot.x, y: Math.round(canvasHeight * 0.9) };

  return { headPivot, neckPivot, bodySquashPivot };
}

function createHorizontallyMirroredCanvas(
  img: HTMLImageElement | HTMLCanvasElement,
  w: number,
  h: number
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.translate(c.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0, c.width, c.height);
  }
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

  // Build folder-level [Shadow, Line] lookup so any component folder with [Color/Base, Shadow, Line]
  // automatically registers `${dst}__Shadow` and `${dst}__Line` sibling render assets.
  const folderTriplets = new Map<string, { shadow?: string; line?: string }>();
  for (const rawKey of Object.keys(rawLayers)) {
    const slashIdx = rawKey.lastIndexOf('/');
    if (slashIdx === -1) continue;
    const parentFolder = rawKey.slice(0, slashIdx);
    const leafNorm = normalizeToken(rawLayers[rawKey].name);
    if (leafNorm === 'shadow' || leafNorm === 'sombra') {
      const entry = folderTriplets.get(parentFolder) || {};
      entry.shadow = entry.shadow || rawKey;
      folderTriplets.set(parentFolder, entry);
    } else if (leafNorm === 'line' || leafNorm === 'linea' || leafNorm === 'lineart') {
      const entry = folderTriplets.get(parentFolder) || {};
      entry.line = entry.line || rawKey;
      folderTriplets.set(parentFolder, entry);
    }
  }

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
      dst.includes('/Neck/Base/') ||
      dst.includes('/Torso/')
    ) {
      return;
    }
    const slashIdx = src.lastIndexOf('/');
    if (slashIdx === -1) return;
    const leafNorm = normalizeToken(rawLayers[src]?.name || '');
    if (leafNorm !== 'color' && leafNorm !== 'base' && leafNorm !== 'fill' && leafNorm !== 'relleno') {
      return;
    }
    // Inside Eye state folders, Base is Sclera and Line/Eyelids are eyelids (already handled explicitly)
    if (dst.includes('/Face/Eyes/')) return;

    const parentFolder = src.slice(0, slashIdx);
    const triplet = folderTriplets.get(parentFolder);
    if (!triplet) return;

    const registerSibling = (siblingSrc: string | undefined, suffix: '__Shadow' | '__Line') => {
      if (!siblingSrc) return;
      const sibLayer = rawLayers[siblingSrc];
      const sibImg = rawImages[siblingSrc];
      if (!sibLayer || !sibImg) return;
      const sibDst = `${dst}${suffix}`;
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

    registerSibling(triplet.shadow, '__Shadow');
    registerSibling(triplet.line, '__Line');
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
    if (ov?.sourceRawPath && rawLayers[ov.sourceRawPath]) {
      return ov.sourceRawPath;
    }
    if (slotMap[internalPath] && rawLayers[slotMap[internalPath]]) {
      return slotMap[internalPath];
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

  // 1b. Per-view Body Overrides (e.g. if user swaps/links Body/Torso/Base only for 3/4 or Frontal)
  const viewPrefixPairs: Array<[HeadAngle, 'Frt' | 'Aren' | 'Prof' | 'Back34' | 'Back0']> = [
    ['fr', 'Frt'],
    ['q3', 'Aren'],
    ['profile', 'Prof'],
    ['back34', 'Back34'],
    ['back0', 'Back0'],
  ];
  for (const [ang, pfx] of viewPrefixPairs) {
    const ovMap = rigDefinition.viewOverrides?.[ang];
    if (!ovMap) continue;
    for (const [slotKey, ov] of Object.entries(ovMap)) {
      if (!slotKey.startsWith('Body/') || ov.hidden || !ov.sourceRawPath) continue;
      if (rawLayers[ov.sourceRawPath] && rawImages[ov.sourceRawPath]) {
        const prov = resolveProvenance(slotKey, ov.sourceRawPath, ang);
        setNodeFromRaw(`${pfx}/${slotKey}`, ov.sourceRawPath, centerOffsetX, 0, prov);
      }
    }
  }

  // 1c. Shared Neck base fallback: if any flexible view has no view-specific Neck, inherit Shared/Neck/*
  if (rigMode === 'flexible_standard') {
    const sharedNeckCandidates: Array<[string, string[]]> = [
      ['Neck/Base/Color', ['Shared/Neck/Color', 'Shared/Neck/Base', 'Neck/Color', 'Neck/Base']],
      ['Neck/Base/Shadow', ['Shared/Neck/Shadow', 'Neck/Shadow']],
      ['Neck/Base/Line', ['Shared/Neck/Line', 'Neck/Line']],
      ['Neck/Shirt-Back', ['Shared/Neck/Shirt-Under', 'Shared/Shirt-Under', 'Neck/Shirt-Under']],
      ['Neck/Shirt-Front', ['Shared/Neck/Shirt-Over', 'Shared/Shirt-Over', 'Neck/Shirt-Over']],
    ];
    for (const [neckSuffix, rawCands] of sharedNeckCandidates) {
      const foundRaw = rawCands.find((c) => Boolean(rawLayers[c] && rawImages[c]));
      if (!foundRaw) continue;
      setNodeFromRaw(`Shared/${neckSuffix}`, foundRaw, centerOffsetX, 0, {
        provenance: 'shared',
        detail: 'Heredada de Base Compartida',
      });
      for (const [ang, pfx] of viewPrefixPairs) {
        const dstKey = `${pfx}/${neckSuffix}`;
        const ov = rigDefinition.viewOverrides?.[ang]?.[dstKey];
        if (ov?.hidden || nodes[dstKey]) continue;
        setNodeFromRaw(dstKey, foundRaw, centerOffsetX, 0, {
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

  mapMouthsFromFolder('Aren', rigDefinition.viewAnchors.q3MouthOffsetX, vvf.q3?.mouthFolder || vf.mouthFolder);
  mapMouthsFromFolder('Frt', centerOffsetX, vvf.fr?.mouthFolder || vf.mouthFolder);
  if (vvf.profile?.mouthFolder) {
    mapMouthsFromFolder('Prof', centerOffsetX, vvf.profile.mouthFolder);
  }

  // 4. Eyes, Tears & Brows (Shared Pool + View Overrides + Frontal Symmetry Auto-Mirroring)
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
        } else if (normLeaf === 'tear' || normLeaf === 'tears') {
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

  const effectiveLeftEyeQ3 = vvf.q3?.eyesLeftFolder || vf.eyesLeftFolder || (rigMode === 'aren_legacy' ? 'Front-View/Left-Side/Eye' : undefined);
  const effectiveLeftEyeFrt = vvf.fr?.eyesLeftFolder || vf.eyesLeftFolder || (rigMode === 'aren_legacy' ? 'Front-View/Left-Side/Eye' : undefined);
  const effectiveLeftBrowQ3 = vvf.q3?.browsLeftFolder || vf.browsLeftFolder || (rigMode === 'aren_legacy' ? 'Front-View/Left-Side/Eyebrow' : undefined);
  const effectiveLeftBrowFrt = vvf.fr?.browsLeftFolder || vf.browsLeftFolder || (rigMode === 'aren_legacy' ? 'Front-View/Left-Side/Eyebrow' : undefined);

  const q3RightEyeOverride = vvf.q3?.eyesRightFolder || findViewSpecificFolder(['view-3q', 'head-3q', '3q-head', '3-4-head', 'far-eye'], ['eye-right', 'eyes-right', 'eye-far', '/eyes']);
  const q3RightBrowOverride = vvf.q3?.browsRightFolder || findViewSpecificFolder(['view-3q', 'head-3q', '3q-head', '3-4-head', 'far-eye'], ['brow-right', 'brows-right', 'brow-far', '/eyebrows']);
  const frRightEyeOverride = vvf.fr?.eyesRightFolder || findViewSpecificFolder(['view-front', 'head-front', 'front-head', '0-head', 'right-side'], ['eye-right', 'eyes-right', '/eye']);
  const frRightBrowOverride = vvf.fr?.browsRightFolder || findViewSpecificFolder(['view-front', 'head-front', 'front-head', '0-head', 'right-side'], ['brow-right', 'brows-right', '/eyebrow']);

  const effectiveRightEyeQ3 =
    rigMode === 'aren_legacy'
      ? vf.eyesRightFolder || legacyRightEyeQ3
      : q3RightEyeOverride || vf.eyesRightFolder || effectiveLeftEyeQ3;

  const effectiveRightEyeFrt =
    rigMode === 'aren_legacy'
      ? rawLayers[legacyRightEyeFrt]
        ? legacyRightEyeFrt
        : vf.eyesRightFolder || legacyRightEyeQ3
      : frRightEyeOverride || vf.eyesRightFolder;

  const effectiveRightBrowQ3 =
    rigMode === 'aren_legacy'
      ? vf.browsRightFolder || legacyRightBrowQ3
      : q3RightBrowOverride || vf.browsRightFolder || effectiveLeftBrowQ3;

  const effectiveRightBrowFrt =
    rigMode === 'aren_legacy'
      ? rawLayers[legacyRightBrowFrt]
        ? legacyRightBrowFrt
        : vf.browsRightFolder || legacyRightBrowQ3
      : frRightBrowOverride || vf.browsRightFolder;

  mapEyeFolderToPrefix('Aren', 'Left', effectiveLeftEyeQ3, effectiveLeftBrowQ3, rigDefinition.viewAnchors.q3NearEyeOffsetX);
  mapEyeFolderToPrefix('Aren', 'Right', effectiveRightEyeQ3, effectiveRightBrowQ3, centerOffsetX);
  mapEyeFolderToPrefix('Frt', 'Left', effectiveLeftEyeFrt, effectiveLeftBrowFrt, centerOffsetX);

  if (effectiveRightEyeFrt || effectiveRightBrowFrt) {
    mapEyeFolderToPrefix('Frt', 'Right', effectiveRightEyeFrt, effectiveRightBrowFrt, centerOffsetX);
  }

  if (vvf.profile?.eyesLeftFolder || vvf.profile?.eyesRightFolder || vvf.profile?.browsLeftFolder || vvf.profile?.browsRightFolder) {
    mapEyeFolderToPrefix(
      'Prof',
      'Left',
      vvf.profile?.eyesLeftFolder || vvf.profile?.eyesRightFolder,
      vvf.profile?.browsLeftFolder || vvf.profile?.browsRightFolder,
      centerOffsetX
    );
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

  // Frontal (0) Automatic Symmetry Mirroring:
  // If Eye-Right, Brow-Right, or Ear-Right is missing in Frontal view,
  // duplicate and mirror Left across Frontal Head-Base's horizontal center axis.
  if (rigMode === 'flexible_standard') {
    const frtHead = nodes['Frt/Head-Base'] || nodes['Frt/Front-Hair'] || nodes['Frt/Back-Hair'];
    const frtAxisX = frtHead ? frtHead.x + frtHead.w * 0.5 : canvasWidth * 0.5;

    const mirrorAssetNode = (srcKey: string, dstKey: string, detail: string) => {
      const srcNode = nodes[srcKey];
      if (!srcNode || nodes[dstKey]) return;
      const mirroredImg = createHorizontallyMirroredCanvas(srcNode.image, srcNode.w, srcNode.h);
      nodes[dstKey] = {
        ...srcNode,
        path: dstKey,
        x: Math.round(2 * frtAxisX - (srcNode.x + srcNode.w)),
        image: mirroredImg,
        provenance: 'mirrored',
        provenanceDetail: detail,
        isMirroredX: true,
      };
    };

    if (!effectiveRightEyeFrt && !rigDefinition.viewOverrides?.fr?.['Frt/Right-Eye']) {
      for (const k of Object.keys(nodes)) {
        if (k.startsWith('Frt/Face/Eyes/') && k.includes('/Left')) {
          mirrorAssetNode(k, k.replace('/Left', '/Right'), 'Espejado simétrico desde Eye-Left');
        } else if ((k === 'Frt/Face/Tears/Left' || k === 'Frt/Face/Small-Tears/Left')) {
          mirrorAssetNode(k, k.replace('/Left', '/Right'), 'Espejado simétrico desde Eye-Left');
        }
      }
    }

    if (!effectiveRightBrowFrt) {
      for (const k of Object.keys(nodes)) {
        if (k.startsWith('Frt/Face/Eyebrows/') && k.endsWith('/Left')) {
          mirrorAssetNode(k, k.replace('/Left', '/Right'), 'Espejado simétrico desde Brow-Left');
        }
      }
    }

    if (!nodes['Frt/Right-Ear'] && nodes['Frt/Left-Ear'] && !rigDefinition.viewOverrides?.fr?.['Frt/Right-Ear']?.hidden) {
      mirrorAssetNode('Frt/Left-Ear', 'Frt/Right-Ear', 'Espejado simétrico desde Ear-Left');
    }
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

  // Auto-compute sensible pivots for flexible characters if not explicitly overridden
  if (rigMode === 'flexible_standard' && !rigDefInput?.headPivot) {
    const computed = autoComputePivotsFromNodes(nodes, canvasWidth, canvasHeight);
    rigDefinition.headPivot = computed.headPivot;
    rigDefinition.neckPivot = computed.neckPivot;
    rigDefinition.bodySquashPivot = computed.bodySquashPivot;
  }

  // 6. Discover Dynamic Rig Capabilities from actual loaded nodes
  const nodeKeys = Object.keys(nodes);
  const handsRight = nodeKeys
    .filter((p) => p.startsWith('Body/Right-Hand/'))
    .map((p) => p.slice('Body/Right-Hand/'.length));
  const handsLeft = nodeKeys
    .filter((p) => p.startsWith('Body/Left-Hand/'))
    .map((p) => p.slice('Body/Left-Hand/'.length));

  const hasSplitArmsRight = Boolean(nodes['Body/Right-Upper-Arm'] && nodes['Body/Right-Forearm']);
  const hasSplitArmsLeft = Boolean(nodes['Body/Left-Upper-Arm'] && nodes['Body/Left-Forearm']);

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
  const closedEyeStates = eyeStates.filter((st) => {
    if (isClosedEyeStateName(st)) return true;
    const hasChildPupilOrBase = Boolean(
      nodes[`Aren/Face/Eyes/${st}/Left/Base`] ||
        nodes[`Aren/Face/Eyes/${st}/Right/Base`] ||
        nodes[`Frt/Face/Eyes/${st}/Left/Base`] ||
        nodes[`Frt/Face/Eyes/${st}/Right/Base`] ||
        nodes[`Prof/Face/Eyes/${st}/Left/Base`]
    );
    return !hasChildPupilOrBase;
  });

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

  // Discover Mouth Charts & Letters
  const mouthChartOrder: MouthChartId[] = ['Neutral', 'Smirk', 'Angry', 'Disgust', 'Clenched'];
  const mouthCharts = mouthChartOrder.filter((chart) =>
    nodeKeys.some(
      (k) =>
        k.startsWith(`Aren/Face/Mouth-${chart}/`) ||
        k.startsWith(`Frt/Face/Mouth-${chart}/`) ||
        k.startsWith(`Prof/Face/Mouth-${chart}/`)
    )
  );
  const mouthLetterSet = new Set<string>();
  for (const k of nodeKeys) {
    const m = /^(Aren|Frt|Prof)\/Face\/Mouth-[^/]+\/([A-Ha-h])$/.exec(k);
    if (m) mouthLetterSet.add(m[2].toUpperCase());
  }
  const mouthLetters = Array.from(mouthLetterSet).sort();

  const hasQ3 = Boolean(nodes['Aren/Head-Base'] || nodes['Aren/Back-Hair'] || nodes['Aren/Front-Hair'] || nodes['Aren/Body/Torso/Base']);
  const hasFront = Boolean(nodes['Frt/Head-Base'] || nodes['Frt/Back-Hair'] || nodes['Frt/Front-Hair'] || nodes['Frt/Body/Torso/Base']);
  const hasProfile = Boolean(nodes['Prof/Head-Base'] || nodes['Prof/Back-Hair'] || nodes['Prof/Front-Hair'] || nodes['Prof/Body/Torso/Base']);
  const hasBack34 = Boolean(nodes['Back34/Head-Base'] || nodes['Back34/Back-Hair'] || nodes['Back34/Front-Hair'] || nodes['Back34/Body/Torso/Base']);
  const hasBack0 = Boolean(nodes['Back0/Head-Base'] || nodes['Back0/Back-Hair'] || nodes['Back0/Front-Hair'] || nodes['Back0/Body/Torso/Base']);

  const detectedViewSet = new Set<HeadAngle>(detectViewsFromRawLayers(rawLayers));
  if (hasFront) detectedViewSet.add('fr');
  if (hasQ3) detectedViewSet.add('q3');
  if (hasProfile) detectedViewSet.add('profile');
  if (hasBack34) detectedViewSet.add('back34');
  if (hasBack0) detectedViewSet.add('back0');
  const orderedAngles: HeadAngle[] = ['fr', 'q3', 'profile', 'back34', 'back0'];
  const detectedViews = orderedAngles.filter((a) => detectedViewSet.has(a));
  rigDefinition.detectedViews = detectedViews;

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

  const armPosesRight = buildArmPoseDiscovery(nodes, 'Right', hasSplitArmsRight, handsRight);
  const armPosesLeft = buildArmPoseDiscovery(nodes, 'Left', hasSplitArmsLeft, handsLeft);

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
  checkHeadSlot(
    'faceGroup',
    restingMouths.length > 0 || mouthCharts.length > 0 || Boolean(nodes['Prof/Face/Mouth']) || anyPrefixNode('Mole') || rigMode === 'aren_legacy'
  );
  checkHeadSlot('nose', hasNose || rigMode === 'aren_legacy');
  checkHeadSlot('farEye', eyeStates.length > 0 || rigMode === 'aren_legacy');
  checkHeadSlot('nearEye', eyeStates.length > 0 || Boolean(nodes['Prof/Face/Eye']) || rigMode === 'aren_legacy');
  checkHeadSlot('farBrow', browStates.length > 0 || rigMode === 'aren_legacy');
  checkHeadSlot('nearBrow', hasBrows || rigMode === 'aren_legacy');
  checkHeadSlot('neck', anyPrefixNode('Neck/Base/Color') || anyPrefixNode('Neck/Base/Line') || rigMode === 'aren_legacy');

  const hasLegsFront = Boolean(nodes['Body/Legs-F'] || nodes['Frt/Body/Legs-F']);
  const hasLegsQ3 = Boolean(nodes['Body/Legs-S'] || nodes['Aren/Body/Legs-S']);
  const hasLegsSide = Boolean(nodes['Body/Legs-Side'] || nodes['Prof/Body/Legs-Side']);

  const availableBodySlots: BodySlotId[] = [];
  if (nodes['Body/Torso/Base'] || anyPrefixNode('Body/Torso/Base') || rigMode === 'aren_legacy') availableBodySlots.push('torso');
  if (nodes['Body/Torso/Shadow'] || anyPrefixNode('Body/Torso/Shadow') || rigMode === 'aren_legacy') availableBodySlots.push('torsoShadow');
  if (armPosesRight.length > 0 || rigMode === 'aren_legacy') availableBodySlots.push('armRight');
  if (armPosesLeft.length > 0 || rigMode === 'aren_legacy') availableBodySlots.push('armLeft');
  if (
    hasLegsFront ||
    hasLegsQ3 ||
    hasLegsSide ||
    nodes['Body/Legs-Back-3Q'] ||
    nodes['Body/Legs-Back-0'] ||
    anyPrefixNode('Body/Legs-Back-3Q') ||
    anyPrefixNode('Body/Legs-Back-0') ||
    rigMode === 'aren_legacy'
  ) {
    availableBodySlots.push('legs');
  }
  if (anyPrefixNode('Neck/Shirt-Front') || nodes['Shared/Neck/Shirt-Front'] || rigMode === 'aren_legacy') {
    availableBodySlots.push('neckBody');
  }

  let tripletNodesCount = 0;
  for (const k of nodeKeys) {
    if (k.endsWith('__Shadow') || k.endsWith('__Line')) continue;
    if (nodes[`${k}__Shadow`] || nodes[`${k}__Line`]) {
      tripletNodesCount++;
    }
  }

  const anyHeadActive = hasQ3 || hasFront || hasProfile || hasBack34 || hasBack0;
  const capabilities: RigCapabilities = {
    hasQ3,
    hasFront: anyHeadActive ? hasFront : true,
    hasProfile,
    hasBack34,
    hasBack0,
    detectedViews,
    hasSplitArmsRight,
    hasSplitArmsLeft,
    handsRight,
    handsLeft,
    reactions,
    hasSideHair: Boolean(nodes['Secondary/Side-Hair-Right'] || nodes['Secondary/Side-Hair-Left']),
    hasCloak: Boolean(nodes['Secondary/Cloak']),
    hasNose,
    hasEars,
    hasBrows,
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
    availableHeadSlots,
    availableBodySlots,
    customSlots: rigDefinition.customSlots,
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
