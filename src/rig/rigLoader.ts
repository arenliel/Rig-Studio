import { RIG_CONSTANTS } from './defaultProfiles';
import type {
  DiscoveredArmPose,
  MouthChartId,
  RawManifestNode,
  ReactionFlag,
  RigAssetBundle,
  RigCapabilities,
  RigLayerAsset,
} from '../types/rig';

export type RigSlotCategory =
  | 'Cabeza 3/4'
  | 'Cabeza Frontal (0)'
  | 'Perfil 90° (Opcional)'
  | 'Espalda 3/4 (Opcional)'
  | 'Espalda 0 (Opcional)'
  | 'Cuerpo'
  | 'Brazos, Manos y Reacciones';

export interface RemapSlotSpec {
  internalPath: string;
  defaultRawPath: string;
  label: string;
  category: RigSlotCategory;
  dx: number;
  dy: number;
  optional?: boolean;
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

const SH = -82;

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

/**
 * Generates all canonical internal rig paths and their default Front-View/... source paths.
 */
export function getCanonicalSlots(centerOffsetX = SH): RemapSlotSpec[] {
  const slots: RemapSlotSpec[] = [];

  const addHead = (
    prefix: 'Aren' | 'Frt' | 'Prof' | 'Back34' | 'Back0',
    cat: RigSlotCategory,
    headFolder: string,
    frontSubFolder: string,
    dx: number,
    optional = false
  ) => {
    slots.push(
      { internalPath: `${prefix}/Back-Hair`, defaultRawPath: `Front-View/${headFolder}/Back-Head`, label: `${cat} · Back-Head`, category: cat, dx, dy: 0, optional },
      { internalPath: `${prefix}/Head-Base`, defaultRawPath: `Front-View/${headFolder}/${frontSubFolder}/Head-Base`, label: `${cat} · Head-Base`, category: cat, dx, dy: 0, optional },
      { internalPath: `${prefix}/Front-Hair`, defaultRawPath: `Front-View/${headFolder}/${frontSubFolder}/Front-Hair`, label: `${cat} · Front-Hair`, category: cat, dx, dy: 0, optional },
      { internalPath: `${prefix}/Middle-Lock`, defaultRawPath: `Front-View/${headFolder}/${frontSubFolder}/Middle-Lock`, label: `${cat} · Middle-Lock`, category: cat, dx, dy: 0, optional },
      { internalPath: `${prefix}/Left-Ear`, defaultRawPath: `Front-View/${headFolder}/${frontSubFolder}/Left-Ear`, label: `${cat} · Left-Ear`, category: cat, dx, dy: 0, optional },
      { internalPath: `${prefix}/Neck/Shirt-Back`, defaultRawPath: `Front-View/${headFolder}/Neck/Back-Shirt`, label: `${cat} · Neck Back-Shirt`, category: cat, dx, dy: 0, optional },
      { internalPath: `${prefix}/Neck/Base/Color`, defaultRawPath: `Front-View/${headFolder}/Neck/Base/Color`, label: `${cat} · Neck Color`, category: cat, dx, dy: 0, optional },
      { internalPath: `${prefix}/Neck/Base/Shadow`, defaultRawPath: `Front-View/${headFolder}/Neck/Base/Shadow`, label: `${cat} · Neck Shadow`, category: cat, dx, dy: 0, optional },
      { internalPath: `${prefix}/Neck/Base/Line`, defaultRawPath: `Front-View/${headFolder}/Neck/Line`, label: `${cat} · Neck Line`, category: cat, dx, dy: 0, optional },
      { internalPath: `${prefix}/Neck/Shirt-Front`, defaultRawPath: `Front-View/${headFolder}/Neck/Front-Shirt`, label: `${cat} · Neck Front-Shirt`, category: cat, dx, dy: 0, optional },
      { internalPath: `${prefix}/Face/Resting-Mouth/Face-Hair`, defaultRawPath: `Front-View/${headFolder}/Face-Hair`, label: `${cat} · Face-Hair`, category: cat, dx, dy: 0, optional },
      { internalPath: `${prefix}/Mole`, defaultRawPath: `Front-View/${headFolder}/Mole`, label: `${cat} · Mole`, category: cat, dx, dy: 0, optional },
      { internalPath: `${prefix}/Face/Nose`, defaultRawPath: `Front-View/${headFolder}/Nose`, label: `${cat} · Nose`, category: cat, dx, dy: 0, optional }
    );
  };

  addHead('Aren', 'Cabeza 3/4', '3-4-Head', 'Front-Head', centerOffsetX);
  slots.push({
    internalPath: 'Aren/Right-Ear',
    defaultRawPath: 'Front-View/0-Head/Head-Front/Right-Ear',
    label: 'Cabeza 3/4 · Right-Ear (Oreja Lejana)',
    category: 'Cabeza 3/4',
    dx: centerOffsetX - 8,
    dy: 0,
  });

  addHead('Frt', 'Cabeza Frontal (0)', '0-Head', 'Head-Front', centerOffsetX);
  slots.push({
    internalPath: 'Frt/Right-Ear',
    defaultRawPath: 'Front-View/0-Head/Head-Front/Right-Ear',
    label: 'Cabeza Frontal (0) · Right-Ear',
    category: 'Cabeza Frontal (0)',
    dx: centerOffsetX,
    dy: 0,
  });

  // Body
  slots.push(
    { internalPath: 'Body/Torso/Base', defaultRawPath: 'Front-View/Torso/Base', label: 'Cuerpo · Torso Base', category: 'Cuerpo', dx: centerOffsetX, dy: 0 },
    { internalPath: 'Body/Torso/Shadow', defaultRawPath: 'Front-View/Torso/Shadow', label: 'Cuerpo · Torso Shadow', category: 'Cuerpo', dx: centerOffsetX, dy: 0 },
    { internalPath: 'Body/Torso/Line', defaultRawPath: 'Front-View/Torso/Line', label: 'Cuerpo · Torso Line', category: 'Cuerpo', dx: centerOffsetX, dy: 0 },
    { internalPath: 'Body/Legs-F', defaultRawPath: 'Front-View/Legs-Front-View', label: 'Cuerpo · Piernas Frontal', category: 'Cuerpo', dx: centerOffsetX, dy: 0 },
    { internalPath: 'Body/Legs-S', defaultRawPath: 'Front-View/Legs-Side-View', label: 'Cuerpo · Piernas 3/4', category: 'Cuerpo', dx: centerOffsetX, dy: 0 }
  );

  // Separated Optional Head Views (Perfil 90°, Espalda 3/4, Espalda 0)
  addHead('Prof', 'Perfil 90° (Opcional)', 'Profile-Head', 'Front-Head', centerOffsetX, true);
  slots.push(
    { internalPath: 'Prof/Right-Ear', defaultRawPath: 'Front-View/Profile-Head/Front-Head/Right-Ear', label: 'Perfil 90° · Oreja (Ear)', category: 'Perfil 90° (Opcional)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Prof/Face/Eye', defaultRawPath: 'Front-View/Profile-Head/Eye', label: 'Perfil 90° · Ojo de Perfil', category: 'Perfil 90° (Opcional)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Prof/Face/Eyebrow', defaultRawPath: 'Front-View/Profile-Head/Eyebrow', label: 'Perfil 90° · Ceja de Perfil', category: 'Perfil 90° (Opcional)', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Prof/Face/Mouth', defaultRawPath: 'Front-View/Profile-Head/Mouth', label: 'Perfil 90° · Boca de Perfil', category: 'Perfil 90° (Opcional)', dx: centerOffsetX, dy: 0, optional: true }
  );

  addHead('Back34', 'Espalda 3/4 (Opcional)', '3-4-Back-Head', 'Head-Back', centerOffsetX, true);
  slots.push({
    internalPath: 'Back34/Right-Ear',
    defaultRawPath: 'Front-View/3-4-Back-Head/Head-Back/Right-Ear',
    label: 'Espalda 3/4 · Right-Ear',
    category: 'Espalda 3/4 (Opcional)',
    dx: centerOffsetX,
    dy: 0,
    optional: true,
  });

  addHead('Back0', 'Espalda 0 (Opcional)', '0-Back-Head', 'Head-Back', centerOffsetX, true);
  slots.push({
    internalPath: 'Back0/Right-Ear',
    defaultRawPath: 'Front-View/0-Back-Head/Head-Back/Right-Ear',
    label: 'Espalda 0 · Right-Ear',
    category: 'Espalda 0 (Opcional)',
    dx: centerOffsetX,
    dy: 0,
    optional: true,
  });

  // Pro-Animator Optional Arm Angles, Split Forearms, 6 Swappable Hands, Reactions & Secondary
  (['Right', 'Left'] as const).forEach((side) => {
    const sideEs = side === 'Right' ? 'Der' : 'Izq';
    slots.push(
      { internalPath: `Body/${side}-Arm-Front/90°-Out`, defaultRawPath: `Front-View/${side}-Arm-Front/90°-Out`, label: `Brazos Pro ${sideEs} · 90° Horizontal (Delante)`, category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
      { internalPath: `Body/${side}-Arm-Front/135°-Raised`, defaultRawPath: `Front-View/${side}-Arm-Front/135°-Raised`, label: `Brazos Pro ${sideEs} · 135° Arriba / Saludo (Delante)`, category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
      { internalPath: `Body/${side}-Arm-Front/Crossed-Arms`, defaultRawPath: `Front-View/${side}-Arm-Front/Crossed-Arms`, label: `Brazos Pro ${sideEs} · Brazos Cruzados (Delante)`, category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
      { internalPath: `Body/${side}-Arm-Front/Hand-On-Chest`, defaultRawPath: `Front-View/${side}-Arm-Front/Hand-On-Chest`, label: `Brazos Pro ${sideEs} · Mano en el Pecho (Delante)`, category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
      { internalPath: `Body/${side}-Arm-Behind/90°-Out`, defaultRawPath: `Front-View/${side}-Arm-Behind/90°-Out`, label: `Brazos Pro ${sideEs} · 90° Horizontal (Detrás)`, category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
      { internalPath: `Body/${side}-Arm-Behind/135°-Raised`, defaultRawPath: `Front-View/${side}-Arm-Behind/135°-Raised`, label: `Brazos Pro ${sideEs} · 135° Arriba (Detrás)`, category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
      { internalPath: `Body/${side}-Arm-Behind/Behind-Back`, defaultRawPath: `Front-View/${side}-Arm-Behind/Behind-Back`, label: `Brazos Pro ${sideEs} · Detrás de la Espalda`, category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
      { internalPath: `Body/${side}-Upper-Arm`, defaultRawPath: `Front-View/${side}-Arm-Split/Upper-Arm`, label: `Brazo Articulado ${sideEs} · Brazo Superior`, category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
      { internalPath: `Body/${side}-Forearm`, defaultRawPath: `Front-View/${side}-Arm-Split/Forearm`, label: `Brazo Articulado ${sideEs} · Antebrazo`, category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true }
    );
    for (const h of STANDARD_HAND_SHAPES) {
      slots.push({
        internalPath: `Body/${side}-Hand/${h.key}`,
        defaultRawPath: `Front-View/${side}-Arm-Split/Hands/${h.key}`,
        label: `Manos ${sideEs} · ${h.label}`,
        category: 'Brazos, Manos y Reacciones',
        dx: centerOffsetX,
        dy: 0,
        optional: true,
      });
    }
  });

  slots.push(
    { internalPath: 'Reactions/Blush', defaultRawPath: 'Front-View/Reactions/Blush', label: 'Reacciones · Rubor (Blush)', category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Reactions/Forehead-Shadow', defaultRawPath: 'Front-View/Reactions/Forehead-Shadow', label: 'Reacciones · Sombra Dramática', category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Reactions/Sweat-Drop', defaultRawPath: 'Front-View/Reactions/Sweat-Drop', label: 'Reacciones · Gota de Sudor', category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Reactions/Anger-Vein', defaultRawPath: 'Front-View/Reactions/Anger-Vein', label: 'Reacciones · Vena de Enojo', category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Secondary/Side-Hair-Right', defaultRawPath: 'Front-View/Secondary/Side-Hair-Right', label: 'Secundario · Mechón Lateral Der', category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Secondary/Side-Hair-Left', defaultRawPath: 'Front-View/Secondary/Side-Hair-Left', label: 'Secundario · Mechón Lateral Izq', category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true },
    { internalPath: 'Secondary/Cloak', defaultRawPath: 'Front-View/Secondary/Cloak', label: 'Secundario · Capa / Chaqueta Trasera', category: 'Brazos, Manos y Reacciones', dx: centerOffsetX, dy: 0, optional: true }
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

export function buildRigBundleFromRaw(
  sourceName: string,
  isPsd: boolean,
  canvasWidth: number,
  canvasHeight: number,
  rawLayers: Record<string, RawLayerEntry>,
  rawImages: Record<string, HTMLImageElement | HTMLCanvasElement>,
  customSlotMap?: Record<string, string>
): RigAssetBundle {
  const centerOffsetX = Math.round(555 - canvasWidth / 2); // -82 for 1274px canvas
  const nodes: Record<string, RigLayerAsset> = {};
  const slotMap: Record<string, string> = { ...(customSlotMap || {}) };

  const resolveRaw = (internalPath: string, defaultRawPath: string): string => {
    if (slotMap[internalPath] && rawLayers[slotMap[internalPath]]) {
      return slotMap[internalPath];
    }
    if (rawLayers[defaultRawPath]) {
      slotMap[internalPath] = defaultRawPath;
      return defaultRawPath;
    }
    return defaultRawPath;
  };

  const mapNodeRecursive = (dst: string, src: string, dx: number, dy = 0): void => {
    const resolvedSrc = resolveRaw(dst, src);
    const layer = rawLayers[resolvedSrc];
    const img = rawImages[resolvedSrc];
    if (layer && img) {
      nodes[dst] = {
        name: layer.name,
        path: dst,
        sourcePath: resolvedSrc,
        x: layer.x + dx,
        y: layer.y + dy,
        w: layer.w,
        h: layer.h,
        zIndex: layer.zIndex ?? 0,
        image: img,
      };
    }

    const prefix = `${src}/`;
    for (const key of Object.keys(rawLayers)) {
      if (key.startsWith(prefix)) {
        const suffix = key.slice(prefix.length);
        const childDst = `${dst}/${suffix}`;
        const childResolved = resolveRaw(childDst, key);
        const childLayer = rawLayers[childResolved];
        const childImg = rawImages[childResolved];
        if (childLayer && childImg) {
          nodes[childDst] = {
            name: childLayer.name,
            path: childDst,
            sourcePath: childResolved,
            x: childLayer.x + dx,
            y: childLayer.y + dy,
            w: childLayer.w,
            h: childLayer.h,
            zIndex: childLayer.zIndex ?? 0,
            image: childImg,
          };
        }
      }
    }
  };

  // Core + Optional Canonical Slots
  for (const slot of getCanonicalSlots(centerOffsetX)) {
    mapNodeRecursive(slot.internalPath, slot.defaultRawPath, slot.dx, slot.dy);
  }

  // Arms (full poses)
  (['Left', 'Right'] as const).forEach((side) => {
    (['Behind', 'Front'] as const).forEach((pass) => {
      mapNodeRecursive(`Body/${side}-Arm-${pass}`, `Front-View/${side}-Arm-${pass}`, centerOffsetX);
    });
    // Split hand swap maps: Front-View/Right-Arm-Split/Hands/*
    mapNodeRecursive(`Body/${side}-Hand`, `Front-View/${side}-Arm-Split/Hands`, centerOffsetX);
  });

  // Mouths
  const mapMouths = (prefix: 'Aren' | 'Frt' | 'Prof', dx: number) => {
    const mouthGroups: Array<[string, string]> = [
      ['Resting-Moods', `${prefix}/Face/Resting-Mouth`],
      ['Smirk-Chart', `${prefix}/Face/Mouth-Smirk`],
      ['Neutral-Chart', `${prefix}/Face/Mouth-Neutral`],
      ['Angry-Chart', `${prefix}/Face/Mouth-Angry`],
      ['Angry-Tense-Chart', `${prefix}/Face/Mouth-Angry`],
      ['Disgust-Chart', `${prefix}/Face/Mouth-Disgust`],
      ['Disgust-Sad-Chart', `${prefix}/Face/Mouth-Disgust`],
      ['Clenched-Chart', `${prefix}/Face/Mouth-Clenched`],
    ];
    for (const [srcGroup, dstGroup] of mouthGroups) {
      const prefixKey = `Front-View/Mouth/${srcGroup}/`;
      for (const rawKey of Object.keys(rawLayers)) {
        if (rawKey.startsWith(prefixKey)) {
          const leaf = rawKey.slice(prefixKey.length);
          mapNodeRecursive(`${dstGroup}/${leaf}`, rawKey, dx);
        }
      }
    }
  };

  // Eyes, tears & brows
  const mapEyesAndBrows = (
    prefix: 'Aren' | 'Frt' | 'Prof',
    side: 'Left' | 'Right',
    srcEye: string,
    srcTear: string,
    srcBrow: string,
    dx: number
  ) => {
    RIG_CONSTANTS.eyes.forEach((st) => {
      mapNodeRecursive(`${prefix}/Face/Eyes/${st}/${side}`, `Front-View/${srcEye}/${st}`, dx);
    });
    mapNodeRecursive(`${prefix}/Face/Small-Tears/${side}`, `Front-View/${srcTear}/Small-Tear`, dx);
    mapNodeRecursive(`${prefix}/Face/Tears/${side}`, `Front-View/${srcTear}/Tear`, dx);
    RIG_CONSTANTS.brows.forEach((st) => {
      mapNodeRecursive(`${prefix}/Face/Eyebrows/${st}/${side}`, `Front-View/${srcBrow}/${st}`, dx);
    });
  };

  // 3/4 Head mouths & eyes
  mapMouths('Aren', centerOffsetX - 82);
  mapEyesAndBrows('Aren', 'Left', 'Left-Side/Eye', 'Left-Side', 'Left-Side/Eyebrow', centerOffsetX - 85);
  mapEyesAndBrows('Aren', 'Right', 'Far-Eye/Eyes', 'Far-Eye', 'Far-Eye/Eyebrows', centerOffsetX);

  // Front Head mouths & eyes
  mapMouths('Frt', centerOffsetX);
  mapEyesAndBrows('Frt', 'Left', 'Left-Side/Eye', 'Left-Side', 'Left-Side/Eyebrow', centerOffsetX);
  mapEyesAndBrows('Frt', 'Right', 'Right-Side/Eye', 'Right-Side', 'Right-Side/Eyebrow', centerOffsetX);

  // Profile optional eyes/mouths (if custom profile face layers exist under Front-View/Profile-Head/Face/...)
  mapNodeRecursive('Prof/Face/Eye', 'Front-View/Profile-Head/Eye', centerOffsetX);
  mapNodeRecursive('Prof/Face/Eyebrow', 'Front-View/Profile-Head/Eyebrow', centerOffsetX);
  mapNodeRecursive('Prof/Face/Mouth', 'Front-View/Profile-Head/Mouth', centerOffsetX);

  // Discover hands & capabilities dynamically
  const handsRight = Object.keys(nodes)
    .filter((p) => p.startsWith('Body/Right-Hand/'))
    .map((p) => p.slice('Body/Right-Hand/'.length));
  const handsLeft = Object.keys(nodes)
    .filter((p) => p.startsWith('Body/Left-Hand/'))
    .map((p) => p.slice('Body/Left-Hand/'.length));

  const hasSplitArmsRight = Boolean(nodes['Body/Right-Upper-Arm'] && nodes['Body/Right-Forearm']);
  const hasSplitArmsLeft = Boolean(nodes['Body/Left-Upper-Arm'] && nodes['Body/Left-Forearm']);

  const reactions: ReactionFlag[] = [];
  if (nodes['Reactions/Blush']) reactions.push('blush');
  if (nodes['Reactions/Forehead-Shadow']) reactions.push('foreheadShadow');
  if (nodes['Reactions/Sweat-Drop']) reactions.push('sweatDrop');
  if (nodes['Reactions/Anger-Vein']) reactions.push('angerVein');

  const mouthChartOrder: MouthChartId[] = ['Neutral', 'Smirk', 'Angry', 'Disgust', 'Clenched'];
  const nodeKeys = Object.keys(nodes);
  const mouthCharts = mouthChartOrder.filter((chart) =>
    nodeKeys.some(
      (k) =>
        k.startsWith(`Aren/Face/Mouth-${chart}/`) ||
        k.startsWith(`Frt/Face/Mouth-${chart}/`)
    )
  );

  const capabilities: RigCapabilities = {
    hasProfile: Boolean(nodes['Prof/Head-Base'] || nodes['Prof/Back-Hair']),
    hasBack34: Boolean(nodes['Back34/Head-Base'] || nodes['Back34/Back-Hair']),
    hasBack0: Boolean(nodes['Back0/Head-Base'] || nodes['Back0/Back-Hair']),
    hasSplitArmsRight,
    hasSplitArmsLeft,
    handsRight,
    handsLeft,
    reactions,
    hasSideHair: Boolean(nodes['Secondary/Side-Hair-Right'] || nodes['Secondary/Side-Hair-Left']),
    hasCloak: Boolean(nodes['Secondary/Cloak']),
    armPosesRight: buildArmPoseDiscovery(nodes, 'Right', hasSplitArmsRight, handsRight),
    armPosesLeft: buildArmPoseDiscovery(nodes, 'Left', hasSplitArmsLeft, handsLeft),
    mouthCharts: mouthCharts.length > 0 ? mouthCharts : ['Neutral', 'Smirk'],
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
    rawImages
  );
}
