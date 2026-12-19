import {
  extractForearmRuleKey,
  formatArmPoseLabelClean,
  getArmPerspectiveRole,
  resolveForearmLinkRule,
} from './armResolver';
import { getSlotMeta } from './defaultProfiles';
import type {
  ExpressionState,
  HeadAngle,
  RigAssetBundle,
  RigRole,
  RigSlotId,
} from '../types/rig';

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
        const segTag = armEditTarget === 'forearm' && found.forearmPath ? 'Antebrazo' : 'Brazo sup.';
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
