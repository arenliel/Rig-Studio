import {
  extractForearmRuleKey,
  formatArmPoseLabelClean,
  getArmPerspectiveRole,
  resolveForearmLinkRule,
} from './armResolver';
import { getSlotMeta } from './defaultProfiles';
import type {
  BodySlotId,
  CustomRigSlotDef,
  ExpressionState,
  HeadAngle,
  HeadSlotId,
  RigAssetBundle,
  RigLayerAsset,
  RigRole,
  RigSlotId,
} from '../types/rig';

export interface NodeTripletInfo {
  hasColor: boolean;
  hasShadow: boolean;
  hasLine: boolean;
  hasTriplet: boolean;
  colorKey?: string;
  shadowKey?: string;
  lineKey?: string;
}

const BASE_CHANNEL_LEAVES = ['Color', 'Base', 'Fill', 'Relleno'] as const;
const SHADOW_CHANNEL_LEAVES = ['Shadow', 'Sombra'] as const;
const LINE_CHANNEL_LEAVES = ['Line', 'Linea', 'Lineart'] as const;

const BASE_LEAF_SET = new Set<string>(BASE_CHANNEL_LEAVES.map((s) => s.toLowerCase()));
const SHADOW_LEAF_SET = new Set<string>(SHADOW_CHANNEL_LEAVES.map((s) => s.toLowerCase()));
const LINE_LEAF_SET = new Set<string>(LINE_CHANNEL_LEAVES.map((s) => s.toLowerCase()));

function findFolderSibling(
  nodes: Record<string, RigLayerAsset>,
  parentDir: string,
  candidates: readonly string[]
): string | undefined {
  for (const cand of candidates) {
    const k = `${parentDir}/${cand}`;
    if (nodes[k]) return k;
  }
  const prefix = `${parentDir}/`;
  const candSet = new Set(candidates.map((c) => c.toLowerCase()));
  for (const key of Object.keys(nodes)) {
    if (!key.startsWith(prefix)) continue;
    const rem = key.slice(prefix.length);
    if (rem.includes('/')) continue;
    if (candSet.has(rem.toLowerCase())) return key;
  }
  return undefined;
}

/**
 * Detects Color / Shadow / Line (C/S/L) triplets automatically from `bundle.nodes`
 * without hardcoding slot names:
 * 1) Synthetic `${nodeKey}__Shadow` / `${nodeKey}__Line` siblings attached by rigLoader.
 * 2) Folder-level sibling channels (`Base`/`Color`/`Fill`, `Shadow`, `Line`) in the same directory.
 */
export function getNodeTripletInfo(
  nodes: Record<string, RigLayerAsset>,
  nodeKey?: string
): NodeTripletInfo {
  if (!nodeKey || nodeKey.endsWith('__Shadow') || nodeKey.endsWith('__Line')) {
    return { hasColor: false, hasShadow: false, hasLine: false, hasTriplet: false };
  }

  const lastSlash = nodeKey.lastIndexOf('/');
  const parentDir = lastSlash >= 0 ? nodeKey.slice(0, lastSlash) : '';
  const leaf = lastSlash >= 0 ? nodeKey.slice(lastSlash + 1) : nodeKey;
  const leafLower = leaf.toLowerCase();

  // A dedicated Shadow channel node is a sub-component, not a C/S/L triplet owner.
  if (SHADOW_LEAF_SET.has(leafLower)) {
    return {
      hasColor: false,
      hasShadow: Boolean(nodes[nodeKey]),
      hasLine: false,
      hasTriplet: false,
      shadowKey: nodes[nodeKey] ? nodeKey : undefined,
    };
  }

  let colorKey: string | undefined = nodes[nodeKey] ? nodeKey : undefined;
  let shadowKey: string | undefined = nodes[`${nodeKey}__Shadow`] ? `${nodeKey}__Shadow` : undefined;
  let lineKey: string | undefined = nodes[`${nodeKey}__Line`] ? `${nodeKey}__Line` : undefined;

  if (parentDir && (BASE_LEAF_SET.has(leafLower) || LINE_LEAF_SET.has(leafLower))) {
    const siblingColor = findFolderSibling(nodes, parentDir, BASE_CHANNEL_LEAVES);
    const siblingShadow = findFolderSibling(nodes, parentDir, SHADOW_CHANNEL_LEAVES);
    const siblingLine = findFolderSibling(nodes, parentDir, LINE_CHANNEL_LEAVES);

    // If querying the Line leaf while a Base/Color sibling exists, the Line leaf is a sub-channel.
    if (LINE_LEAF_SET.has(leafLower) && siblingColor) {
      return {
        hasColor: true,
        hasShadow: Boolean(siblingShadow),
        hasLine: Boolean(nodes[nodeKey]),
        hasTriplet: false,
        colorKey: siblingColor,
        shadowKey: siblingShadow,
        lineKey: nodes[nodeKey] ? nodeKey : siblingLine,
      };
    }

    if (BASE_LEAF_SET.has(leafLower)) {
      colorKey = colorKey || siblingColor;
    } else if (LINE_LEAF_SET.has(leafLower)) {
      colorKey = siblingColor;
      lineKey = nodes[nodeKey] ? nodeKey : siblingLine;
    }

    if (!shadowKey && siblingShadow) shadowKey = siblingShadow;
    if (!lineKey && siblingLine) lineKey = siblingLine;
    if (!shadowKey && colorKey && nodes[`${colorKey}__Shadow`]) {
      shadowKey = `${colorKey}__Shadow`;
    }
    if (!lineKey && colorKey && nodes[`${colorKey}__Line`]) {
      lineKey = `${colorKey}__Line`;
    }
  }

  const hasColor = Boolean(colorKey);
  const hasShadow = Boolean(shadowKey);
  const hasLine = Boolean(lineKey);
  const hasTriplet = Boolean(
    (hasColor && (hasShadow || hasLine)) || (hasShadow && hasLine)
  );

  return {
    hasColor,
    hasShadow,
    hasLine,
    hasTriplet,
    ...(colorKey ? { colorKey } : {}),
    ...(shadowKey ? { shadowKey } : {}),
    ...(lineKey ? { lineKey } : {}),
  };
}

export function hasNodeTriplet(
  nodes: Record<string, RigLayerAsset>,
  nodeKey?: string
): boolean {
  return getNodeTripletInfo(nodes, nodeKey).hasTriplet;
}

export function formatTripletTooltip(info: NodeTripletInfo): string {
  const parts: string[] = [];
  if (info.hasColor) parts.push('Color');
  if (info.hasShadow) parts.push('Sombra');
  if (info.hasLine) parts.push('Línea');
  return parts.length > 0
    ? `Capa con triplete (${parts.join(' / ')})`
    : 'Capa con triplete Color / Sombra / Línea';
}

export interface OutlinerSlotFilterHint {
  roles?: RigRole[];
  side?: 'Left' | 'Right' | 'Center';
  armPass?: 'Behind' | 'Front';
  label?: string;
}

export function inferOutlinerSlotFilterHint(
  slot: RigSlotId,
  armEditTarget: 'upper' | 'forearm' = 'upper'
): OutlinerSlotFilterHint {
  switch (slot) {
    case 'headBase':
      return { roles: ['headBase'], label: 'Cráneo Base' };
    case 'backHair':
    case 'frontHair':
    case 'sideHairRight':
    case 'sideHairLeft':
      return { roles: ['hair', 'middleLock', 'secondary'], label: 'Cabello' };
    case 'middleLock':
      return { roles: ['middleLock', 'hair'], label: 'Mechón' };
    case 'nearEar':
      return { roles: ['ear'], side: 'Left', label: 'Oreja Izq / Cercana' };
    case 'farEar':
      return { roles: ['ear'], side: 'Right', label: 'Oreja Der / Lejana' };
    case 'nearEye':
      return { roles: ['eye'], side: 'Left', label: 'Ojo Izq / Cercano' };
    case 'farEye':
      return { roles: ['eye'], side: 'Right', label: 'Ojo Der / Lejano' };
    case 'nearBrow':
      return { roles: ['brow'], side: 'Left', label: 'Ceja Izq / Cercana' };
    case 'farBrow':
      return { roles: ['brow'], side: 'Right', label: 'Ceja Der / Lejana' };
    case 'nose':
      return { roles: ['nose'], label: 'Nariz' };
    case 'faceGroup':
      return { roles: ['mouth'], label: 'Boca' };
    case 'mole':
      return { roles: ['mole', 'faceHair'], label: 'Lunar / Marca' };
    case 'faceHair':
      return { roles: ['faceHair', 'mouth'], label: 'Vello Facial' };
    case 'neck':
    case 'neckShadow':
      return { roles: ['neck'], label: 'Cuello' };
    case 'neckBody':
    case 'shirtBack':
      return { roles: ['shirt', 'neck'], label: 'Cuello de Camisa' };
    case 'torso':
    case 'torsoShadow':
      return { roles: ['torso'], label: 'Torso' };
    case 'legs':
      return { roles: ['legs'], label: 'Piernas' };
    case 'cloak':
      return { roles: ['secondary'], label: 'Capa / Secundario' };
    case 'blush':
    case 'foreheadShadow':
    case 'sweatDrop':
    case 'angerVein':
      return { roles: ['reaction'], label: 'Reacción' };
    case 'armLeft':
      return {
        roles: armEditTarget === 'forearm' ? ['forearm', 'arm'] : ['upperArm', 'arm'],
        side: 'Left',
        label: armEditTarget === 'forearm' ? 'Antebrazo Izq' : 'Brazo Izq',
      };
    case 'armRight':
      return {
        roles: armEditTarget === 'forearm' ? ['forearm', 'arm'] : ['upperArm', 'arm'],
        side: 'Right',
        label: armEditTarget === 'forearm' ? 'Antebrazo Der' : 'Brazo Der',
      };
    default:
      return {};
  }
}

export function anglePrefixForHead(ang: HeadAngle): 'Frt' | 'Aren' | 'Prof' | 'Back34' | 'Back0' {
  if (ang === 'fr') return 'Frt';
  if (ang === 'profile') return 'Prof';
  if (ang === 'back34') return 'Back34';
  if (ang === 'back0') return 'Back0';
  return 'Aren';
}

export function resolveOutlinerSlotMapping(
  slot: RigSlotId,
  bundle: RigAssetBundle,
  expr: ExpressionState,
  isCustom: boolean,
  armEditTarget: 'upper' | 'forearm' = 'upper'
): { overrideKey: string; activeNodeKey: string; targetLabel: string } {
  const pfx = anglePrefixForHead(expr.ang);
  const slotLabelBase = getSlotMeta(
    slot,
    bundle.capabilities.customSlots,
    expr.ang
  ).label.split(' (')[0];
  if (isCustom) {
    const key = `Custom/${slot}/0`;
    return { overrideKey: key, activeNodeKey: key, targetLabel: slotLabelBase };
  }
  switch (slot) {
    case 'backHair':
      return { overrideKey: `${pfx}/Back-Hair`, activeNodeKey: `${pfx}/Back-Hair`, targetLabel: slotLabelBase };
    case 'headBase':
      return { overrideKey: `${pfx}/Head-Base`, activeNodeKey: `${pfx}/Head-Base`, targetLabel: slotLabelBase };
    case 'frontHair':
      return { overrideKey: `${pfx}/Front-Hair`, activeNodeKey: `${pfx}/Front-Hair`, targetLabel: slotLabelBase };
    case 'middleLock':
      return { overrideKey: `${pfx}/Middle-Lock`, activeNodeKey: `${pfx}/Middle-Lock`, targetLabel: slotLabelBase };
    case 'nearEar':
      return { overrideKey: `${pfx}/Left-Ear`, activeNodeKey: `${pfx}/Left-Ear`, targetLabel: slotLabelBase };
    case 'farEar':
      return { overrideKey: `${pfx}/Right-Ear`, activeNodeKey: `${pfx}/Right-Ear`, targetLabel: slotLabelBase };
    case 'neck': {
      const kColor = `${pfx}/Neck/Base/Color`;
      const kLine = `${pfx}/Neck/Base/Line`;
      return {
        overrideKey: bundle.nodes[kColor] ? kColor : bundle.nodes[kLine] ? kLine : kColor,
        activeNodeKey: bundle.nodes[kColor] ? kColor : kLine,
        targetLabel: slotLabelBase,
      };
    }
    case 'nose':
      return { overrideKey: `${pfx}/Face/Nose`, activeNodeKey: `${pfx}/Face/Nose`, targetLabel: slotLabelBase };
    case 'nearEye': {
      if (pfx === 'Prof') {
        return {
          overrideKey: 'Prof/Face/Eye',
          activeNodeKey: 'Prof/Face/Eye',
          targetLabel: `${slotLabelBase} · ${expr.eyeL || 'Perfil'}`,
        };
      }
      const flat = `${pfx}/Face/Eyes/${expr.eyeL}/Left`;
      const base = `${flat}/Base`;
      const eyelids = `${flat}/Eyelids`;
      const chosen = bundle.nodes[flat]
        ? flat
        : bundle.nodes[base]
          ? base
          : bundle.nodes[eyelids]
            ? eyelids
            : flat;
      return {
        overrideKey: chosen,
        activeNodeKey: chosen,
        targetLabel: `${slotLabelBase} · ${expr.eyeL}`,
      };
    }
    case 'farEye': {
      const flat = `${pfx}/Face/Eyes/${expr.eyeR}/Right`;
      const base = `${flat}/Base`;
      const eyelids = `${flat}/Eyelids`;
      const chosen = bundle.nodes[flat]
        ? flat
        : bundle.nodes[base]
          ? base
          : bundle.nodes[eyelids]
            ? eyelids
            : flat;
      return {
        overrideKey: chosen,
        activeNodeKey: chosen,
        targetLabel: `${slotLabelBase} · ${expr.eyeR}`,
      };
    }
    case 'nearBrow': {
      if (pfx === 'Prof') {
        return {
          overrideKey: 'Prof/Face/Eyebrow',
          activeNodeKey: 'Prof/Face/Eyebrow',
          targetLabel: `${slotLabelBase} · ${expr.browL || 'Perfil'}`,
        };
      }
      const bKey = `${pfx}/Face/Eyebrows/${expr.browL}/Left`;
      return {
        overrideKey: bKey,
        activeNodeKey: bKey,
        targetLabel: `${slotLabelBase} · ${expr.browL}`,
      };
    }
    case 'farBrow': {
      const bKey = `${pfx}/Face/Eyebrows/${expr.browR}/Right`;
      return {
        overrideKey: bKey,
        activeNodeKey: bKey,
        targetLabel: `${slotLabelBase} · ${expr.browR}`,
      };
    }
    case 'faceGroup': {
      if (pfx === 'Prof') {
        return {
          overrideKey: 'Prof/Face/Mouth',
          activeNodeKey: 'Prof/Face/Mouth',
          targetLabel: 'Boca de Perfil',
        };
      }
      const mKey =
        expr.mouthMode === 'rest'
          ? `${pfx}/Face/Resting-Mouth/${expr.rest}`
          : `${pfx}/Face/Mouth-${expr.mouthMode}/${expr.letter}`;
      const mouthDesc =
        expr.mouthMode === 'rest'
          ? `Reposo (${expr.rest})`
          : `${expr.mouthMode} · ${expr.letter}`;
      return {
        overrideKey: mKey,
        activeNodeKey: mKey,
        targetLabel: `Boca · ${mouthDesc}`,
      };
    }
    case 'torso': {
      const ovKey = 'Body/Torso/Base';
      const pfxKey = `${pfx}/${ovKey}`;
      return {
        overrideKey: ovKey,
        activeNodeKey: bundle.nodes[pfxKey] ? pfxKey : ovKey,
        targetLabel: slotLabelBase,
      };
    }
    case 'torsoShadow': {
      const ovKey = 'Body/Torso/Shadow';
      const pfxKey = `${pfx}/${ovKey}`;
      return {
        overrideKey: ovKey,
        activeNodeKey: bundle.nodes[pfxKey] ? pfxKey : ovKey,
        targetLabel: slotLabelBase,
      };
    }
    case 'legs': {
      const legsPath =
        expr.legsMode === 'front'
          ? 'Body/Legs-F'
          : expr.legsMode === 'q3'
            ? 'Body/Legs-S'
            : expr.legsMode === 'side'
              ? 'Body/Legs-Side'
              : expr.legsMode === 'back34'
                ? 'Body/Legs-Back-3Q'
                : expr.legsMode === 'back0'
                  ? 'Body/Legs-Back-0'
                  : expr.ang === 'fr'
                    ? 'Body/Legs-F'
                    : expr.ang === 'profile'
                      ? 'Body/Legs-Side'
                      : expr.ang === 'back34'
                        ? 'Body/Legs-Back-3Q'
                        : expr.ang === 'back0'
                          ? 'Body/Legs-Back-0'
                          : 'Body/Legs-S';
      const pfxKey = `${pfx}/${legsPath}`;
      const activeNodeKey = bundle.nodes[pfxKey] ? pfxKey : bundle.nodes[legsPath] ? legsPath : pfxKey;
      return { overrideKey: legsPath, activeNodeKey, targetLabel: `${slotLabelBase} (${legsPath.split('/').pop()})` };
    }
    case 'mole':
      return { overrideKey: `${pfx}/Mole`, activeNodeKey: `${pfx}/Mole`, targetLabel: slotLabelBase };
    case 'faceHair':
      return {
        overrideKey: `${pfx}/Face/Resting-Mouth/Face-Hair`,
        activeNodeKey: `${pfx}/Face/Resting-Mouth/Face-Hair`,
        targetLabel: slotLabelBase,
      };
    case 'neckShadow': {
      const pfxKey = `${pfx}/Neck/Base/Shadow`;
      const sharedKey = 'Shared/Neck/Base/Shadow';
      return {
        overrideKey: pfxKey,
        activeNodeKey: bundle.nodes[pfxKey] ? pfxKey : bundle.nodes[sharedKey] ? sharedKey : pfxKey,
        targetLabel: slotLabelBase,
      };
    }
    case 'sideHairRight':
      return { overrideKey: 'Secondary/Side-Hair-Right', activeNodeKey: 'Secondary/Side-Hair-Right', targetLabel: slotLabelBase };
    case 'sideHairLeft':
      return { overrideKey: 'Secondary/Side-Hair-Left', activeNodeKey: 'Secondary/Side-Hair-Left', targetLabel: slotLabelBase };
    case 'cloak':
      return { overrideKey: 'Secondary/Cloak', activeNodeKey: 'Secondary/Cloak', targetLabel: slotLabelBase };
    case 'blush':
      return { overrideKey: 'Reactions/Blush', activeNodeKey: 'Reactions/Blush', targetLabel: slotLabelBase };
    case 'foreheadShadow':
      return { overrideKey: 'Reactions/Forehead-Shadow', activeNodeKey: 'Reactions/Forehead-Shadow', targetLabel: slotLabelBase };
    case 'sweatDrop':
      return { overrideKey: 'Reactions/Sweat-Drop', activeNodeKey: 'Reactions/Sweat-Drop', targetLabel: slotLabelBase };
    case 'angerVein':
      return { overrideKey: 'Reactions/Anger-Vein', activeNodeKey: 'Reactions/Anger-Vein', targetLabel: slotLabelBase };
    case 'neckBody': {
      const pfxKey = `${pfx}/Neck/Shirt-Front`;
      const sharedKey = 'Shared/Neck/Shirt-Front';
      const activeNodeKey = bundle.nodes[pfxKey] ? pfxKey : bundle.nodes[sharedKey] ? sharedKey : pfxKey;
      return { overrideKey: `${pfx}/Neck/Shirt-Front`, activeNodeKey, targetLabel: slotLabelBase };
    }
    case 'shirtBack': {
      const pfxKey = `${pfx}/Neck/Shirt-Back`;
      const sharedKey = 'Shared/Neck/Shirt-Back';
      const activeNodeKey = bundle.nodes[pfxKey] ? pfxKey : bundle.nodes[sharedKey] ? sharedKey : pfxKey;
      return { overrideKey: `${pfx}/Neck/Shirt-Back`, activeNodeKey, targetLabel: slotLabelBase };
    }
    case 'armRight':
    case 'armLeft': {
      const side = slot === 'armRight' ? 'Right' : 'Left';
      const roleInfo = getArmPerspectiveRole(expr.ang, side);
      const sideLabel =
        roleInfo.role !== 'neutral'
          ? roleInfo.label
          : side === 'Right'
            ? 'Brazo Derecho'
            : 'Brazo Izquierdo';
      const list =
        side === 'Right'
          ? bundle.capabilities.armPosesRight
          : bundle.capabilities.armPosesLeft;
      const code = side === 'Right' ? expr.armR : expr.armL;
      const found = list.find((a) => a.id === code);
      if (!found) {
        const unassignedKey = `Body/${side}-Arm-Pose/${code || 'unassigned'}`;
        return {
          overrideKey: unassignedKey,
          activeNodeKey: `${pfx}/${unassignedKey}`,
          targetLabel: `${sideLabel} · ${code || 'Sin pose seleccionada'}`,
        };
      }
      const cleanName = formatArmPoseLabelClean(found);
      if (found.isSplit) {
        const foreKey = extractForearmRuleKey(found.forearmPath, found.id) || found.id;
        const link = resolveForearmLinkRule(
          bundle.rigDefinition,
          expr.ang,
          foreKey,
          found.upperArmPath,
          { side, armPoseId: found.id, forearmPath: found.forearmPath, label: found.label }
        );
        const resolvedUpper =
          link.upperArmPath && link.upperArmPath !== 'none'
            ? link.upperArmPath
            : found.upperArmPath || found.layerPaths[0];
        const ovKey =
          armEditTarget === 'forearm' && found.forearmPath
            ? found.forearmPath
            : resolvedUpper || found.forearmPath || `Body/${side}-Upper-Arm`;
        const pfxKey = `${pfx}/${ovKey}`;
        const activeNodeKey = bundle.nodes[pfxKey] ? pfxKey : bundle.nodes[ovKey] ? ovKey : pfxKey;
        const segTag = armEditTarget === 'forearm' && found.forearmPath ? 'Antebrazo' : 'Brazo superior';
        return {
          overrideKey: ovKey,
          activeNodeKey,
          targetLabel: `${sideLabel} · ${cleanName} (${segTag})`,
        };
      }
      const ovKey = found.layerPaths[0] || `Body/${side}-Arm-${found.pass}/${found.id}`;
      const pfxKey = `${pfx}/${ovKey}`;
      const activeNodeKey = bundle.nodes[pfxKey] ? pfxKey : bundle.nodes[ovKey] ? ovKey : pfxKey;
      return {
        overrideKey: ovKey,
        activeNodeKey,
        targetLabel: `${sideLabel} · ${cleanName}`,
      };
    }
    default:
      return { overrideKey: `${pfx}/${slot}`, activeNodeKey: `${pfx}/${slot}`, targetLabel: slotLabelBase };
  }
}

export interface FrontBackPairInfo {
  pairId: string;
  label: string;
  frontSlot: RigSlotId;
  backSlot: RigSlotId;
  middleSlots: RigSlotId[];
  axisGroup: 'head' | 'body';
  isCustom: boolean;
  /** True for Shirt Collar where front & back share scaleX compression; false for Hair/custom where back keeps independent scaleX */
  shareHorizontalScale: boolean;
}

const FRONT_TOKEN_RE =
  /(^|[\s_\-/.])(front|frente|delantero|delantera|adelante|frontal|over)($|[\s_\-/.])/gi;
const MID_TOKEN_RE =
  /(^|[\s_\-/.])(mid|middle|medio|media|intermedio|intermedia|central|center)($|[\s_\-/.])/gi;
const BACK_TOKEN_RE =
  /(^|[\s_\-/.])(back|trasero|trasera|detras|detrás|atras|atrás|rear|posterior|under)($|[\s_\-/.])/gi;

function normalizeAccents(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function stripFrontBackToken(nameOrPath: string): {
  role: 'front' | 'mid' | 'back' | null;
  stem: string;
  displayStem: string;
} {
  const leaf = nameOrPath.split('/').pop() || nameOrPath;
  const normalized = normalizeAccents(leaf);
  FRONT_TOKEN_RE.lastIndex = 0;
  MID_TOKEN_RE.lastIndex = 0;
  BACK_TOKEN_RE.lastIndex = 0;
  const hasFront = FRONT_TOKEN_RE.test(normalized);
  const hasMid = MID_TOKEN_RE.test(normalized);
  const hasBack = BACK_TOKEN_RE.test(normalized);
  FRONT_TOKEN_RE.lastIndex = 0;
  MID_TOKEN_RE.lastIndex = 0;
  BACK_TOKEN_RE.lastIndex = 0;

  const activeCount = (hasFront ? 1 : 0) + (hasMid ? 1 : 0) + (hasBack ? 1 : 0);
  if (activeCount === 1) {
    const role: 'front' | 'mid' | 'back' = hasFront ? 'front' : hasMid ? 'mid' : 'back';
    const re = hasFront ? FRONT_TOKEN_RE : hasMid ? MID_TOKEN_RE : BACK_TOKEN_RE;
    const cleaned = leaf
      .replace(re, ' ')
      .replace(/[-_./\s]+/g, ' ')
      .trim();
    return {
      role,
      stem: normalizeAccents(cleaned).toLowerCase(),
      displayStem: cleaned || leaf,
    };
  }
  return {
    role: null,
    stem: normalizeAccents(leaf).toLowerCase().replace(/[-_./\s]+/g, ' ').trim(),
    displayStem: leaf,
  };
}

/**
 * Automatically detects Front / Mid / Back depth groups across:
 * 1) Hair (`frontHair` + `backHair`, plus optional `middleLock`)
 * 2) Shirt Collar (`neckBody` + `shirtBack`)
 * 3) Any Custom / PSD layers whose names share a stem with Front/Mid/Back/Over/Under tokens
 *    (e.g. "Bufanda Frente" + "Bufanda Medio" + "Bufanda Trasero", "Cape-Front" + "Cape-Back").
 */
export function detectFrontBackPairs(
  availableHeadSlots: HeadSlotId[],
  availableBodySlots: BodySlotId[],
  customSlots: CustomRigSlotDef[] = []
): FrontBackPairInfo[] {
  const pairs: FrontBackPairInfo[] = [];

  if (availableHeadSlots.includes('frontHair') && availableHeadSlots.includes('backHair')) {
    const middleSlots: RigSlotId[] = [];
    if (availableHeadSlots.includes('middleLock')) middleSlots.push('middleLock');
    pairs.push({
      pairId: 'hair',
      label: 'Cabello',
      frontSlot: 'frontHair',
      backSlot: 'backHair',
      middleSlots,
      axisGroup: 'head',
      isCustom: false,
      shareHorizontalScale: false,
    });
  }

  if (availableBodySlots.includes('neckBody') && availableBodySlots.includes('shirtBack')) {
    pairs.push({
      pairId: 'shirt_collar',
      label: 'Cuello de Camisa',
      frontSlot: 'neckBody',
      backSlot: 'shirtBack',
      middleSlots: [],
      axisGroup: 'body',
      isCustom: false,
      shareHorizontalScale: true,
    });
  }

  // Group custom slots automatically by normalized stem when Front + Back layers exist
  const customBuckets = new Map<
    string,
    {
      axisGroup: 'head' | 'body';
      displayStem: string;
      front?: CustomRigSlotDef;
      mid: CustomRigSlotDef[];
      back?: CustomRigSlotDef;
    }
  >();

  for (const cs of customSlots) {
    const fromLabel = stripFrontBackToken(cs.label);
    const fromPath = cs.sourcePaths[0]
      ? stripFrontBackToken(cs.sourcePaths[0])
      : { role: null, stem: '', displayStem: '' };
    const picked = fromLabel.role ? fromLabel : fromPath.role ? fromPath : null;
    if (!picked || !picked.role || !picked.stem) continue;

    const key = `${cs.axisGroup}:${picked.stem}`;
    const existing = customBuckets.get(key) || {
      axisGroup: cs.axisGroup,
      displayStem: picked.displayStem,
      mid: [],
    };
    if (picked.role === 'front' && !existing.front) existing.front = cs;
    if (picked.role === 'mid') existing.mid.push(cs);
    if (picked.role === 'back' && !existing.back) existing.back = cs;
    customBuckets.set(key, existing);
  }

  for (const [key, bucket] of customBuckets.entries()) {
    if (bucket.front && bucket.back) {
      const pretty =
        bucket.displayStem.charAt(0).toUpperCase() + bucket.displayStem.slice(1);
      pairs.push({
        pairId: `custom_pair:${key}`,
        label: pretty,
        frontSlot: bucket.front.id,
        backSlot: bucket.back.id,
        middleSlots: bucket.mid.map((m) => m.id),
        axisGroup: bucket.axisGroup,
        isCustom: true,
        shareHorizontalScale: false,
      });
    }
  }

  return pairs;
}

export function findFrontBackPairForSelection(
  selectedSlots: RigSlotId[] | undefined,
  pairs: FrontBackPairInfo[]
): FrontBackPairInfo | null {
  if (!selectedSlots || selectedSlots.length < 2) return null;
  const selSet = new Set(selectedSlots);
  for (const pair of pairs) {
    const pairMembers = [pair.frontSlot, pair.backSlot, ...pair.middleSlots];
    if (
      selSet.has(pair.frontSlot) &&
      selSet.has(pair.backSlot) &&
      selectedSlots.every((s) => pairMembers.includes(s))
    ) {
      return pair;
    }
  }
  return null;
}

