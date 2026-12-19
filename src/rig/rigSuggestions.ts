import { BODY_SLOT_META, HEAD_SLOT_META } from './defaultProfiles';
import { evaluateCurve, NEUTRAL_TRANSFORM } from './interpolation';
import type {
  BodyKeyMap,
  BodySlotId,
  HeadAngle,
  HeadKeyMap,
  HeadSlotId,
  KeyExtreme,
  LayerKeyTransform,
  Pivot9,
  PoseAxis,
  RigAssetBundle,
  RigSlotId,
} from '../types/rig';

/**
 * Computes real 2D animation & cylindrical rigging transforms based on actual
 * layer dimensions (width, height, center) in the active RigAssetBundle.
 *
 * Core 2D Rigging Principles Applied:
 * 1. Cylinder Radius (R): Derived from Head-Base width (R = w / 2).
 * 2. Depth Z-Ratio: Features further forward on the cylinder (Nose, Middle-Lock, Face)
 *    travel further horizontally (dx = Z * sin(theta)); Back-Hair sits behind the pivot
 *    axis (negative Z) and moves in counter-direction (-X when face moves +X).
 * 3. Directional Edge-Pivoted Foreshortening: Large masses (Head-Base, Front-Hair,
 *    Near-Ear) shrink along X anchored on the silhouette edge toward the turn, while
 *    Back-Hair shrinks anchored on its outer fleeing edge.
 * 4. Far-Eye Projection: In 3/4 view the far eye starts compressed (~35 deg).
 *    Turning toward +1 opens it toward camera (widening W%); turning toward -1
 *    rotates it further toward profile (compressing W%).
 */

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function getBoundsOrFallback(
  bundle: RigAssetBundle,
  path: string,
  fallbackW: number,
  fallbackH: number
) {
  const n = bundle.nodes[path];
  return n ? { w: n.w, h: n.h, x: n.x, y: n.y } : { w: fallbackW, h: fallbackH, x: 500, y: 300 };
}

function getEyeBoundsOrFallback(
  bundle: RigAssetBundle,
  pfx: string,
  side: 'Right' | 'Left',
  fallbackW: number,
  fallbackH: number
) {
  const candidates = [
    `${pfx}/Face/Eyes/Open/${side}/Base`,
    `${pfx}/Face/Eyes/Open/${side}`,
  ];
  for (const st of bundle.capabilities.eyeStates) {
    candidates.push(`${pfx}/Face/Eyes/${st}/${side}/Base`, `${pfx}/Face/Eyes/${st}/${side}`);
  }
  for (const c of candidates) {
    const n = bundle.nodes[c];
    if (n) return { w: n.w, h: n.h, x: n.x, y: n.y };
  }
  const anyEye = Object.values(bundle.nodes).find(
    (n) =>
      n.path.startsWith(`${pfx}/Face/Eyes/`) &&
      (n.path.includes(`/${side}/`) || n.path.endsWith(`/${side}`)) &&
      !n.path.endsWith('__Shadow') &&
      !n.path.endsWith('__Line')
  );
  return anyEye
    ? { w: anyEye.w, h: anyEye.h, x: anyEye.x, y: anyEye.y }
    : { w: fallbackW, h: fallbackH, x: 500, y: 300 };
}

export interface SuggestHeadOptions {
  /** Arco de rotación opcional para cabello frontal/mechón central (desactivado por defecto). */
  includeHairArcRotation?: boolean;
}

export function suggestHeadLayerTransform(
  bundle: RigAssetBundle,
  ang: HeadAngle,
  axis: 'yaw' | 'pitch',
  extreme: KeyExtreme,
  slot: HeadSlotId,
  options: SuggestHeadOptions = {}
): LayerKeyTransform {
  if (extreme === 'zero') {
    return {
      ...NEUTRAL_TRANSFORM,
      pivot9: slot === 'neck' ? 'bottom-center' : 'middle-center',
      note: 'Pose neutra (0): posición base de descanso entre −1 y +1.',
    };
  }
  const pfx =
    ang === 'fr'
      ? 'Frt'
      : ang === 'profile'
        ? 'Prof'
        : ang === 'back34'
          ? 'Back34'
          : ang === 'back0'
            ? 'Back0'
            : 'Aren';
  const sign = extreme === 'plus1' ? 1 : -1;

  const headBox = getBoundsOrFallback(bundle, `${pfx}/Head-Base`, ang === 'fr' ? 238 : 310, 254);
  const backHairBox = getBoundsOrFallback(bundle, `${pfx}/Back-Hair`, 371, 342);
  const frontHairBox = getBoundsOrFallback(bundle, `${pfx}/Front-Hair`, 345, 175);
  const midLockBox = getBoundsOrFallback(bundle, `${pfx}/Middle-Lock`, 84, 117);
  const noseBox = getBoundsOrFallback(bundle, `${pfx}/Face/Nose`, 44, 36);
  const farEyeBox = getEyeBoundsOrFallback(bundle, pfx, 'Right', 41, 44);
  const nearEyeBox = getEyeBoundsOrFallback(bundle, pfx, 'Left', 54, 44);

  // Cylinder radius from actual Head-Base width
  const R = Math.max(80, headBox.w * 0.5);

  if (axis === 'yaw') {
    // Angle delta: 3/4 uses ~13 deg toward front (+1) or ~11 deg toward profile (-1);
    // Front uses symmetrical ~8 deg turn
    const thetaDeg = ang === 'fr' ? 8.5 : extreme === 'plus1' ? 13.5 : 10.5;
    const rad = (thetaDeg * Math.PI) / 180;
    const sinT = Math.sin(rad);
    const cosT = Math.cos(rad);

    // Base parallax amplitude scaled by cylinder radius
    const parallaxScale = R / 155; // 1.0 at Aren's 310px 3/4 head

    switch (slot) {
      case 'backHair': {
        // Moves opposite to face turn; wider back hair has stronger silhouette counter-shift
        const widthFactor = Math.min(1.25, Math.max(0.8, backHairBox.w / 360));
        const dx = round2(-sign * 0.28 * R * sinT * widthFactor);
        // Shrinks anchored on the outer edge toward which it shifts
        const pivot9: Pivot9 = dx <= 0 ? 'middle-right' : 'middle-left';
        const scaleX = round2(1 - (1 - cosT) * 1.15);
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9,
          curve: 'smoothstep',
          midRatio: 0.5,
          note: `Contramovimiento proporcional al radio craneal (R=${Math.round(R)}px); encoge desde su borde exterior de fuga.`,
        };
      }

      case 'farEar': {
        if (ang === 'fr') {
          const isTurnTowardThisEar = sign < 0;
          return {
            dx: round2(-sign * 4 * parallaxScale),
            dy: 0,
            scaleX: isTurnTowardThisEar ? 0.88 : 0.94,
            scaleY: 1,
            rotation: 0,
            pivot9: 'middle-right',
            curve: 'smoothstep',
            midRatio: 0.5,
            note: 'Oreja derecha proyectada alrededor del borde lateral del cráneo.',
          };
        }
        const dx = round2(-sign * 0.34 * R * sinT);
        const scaleX = extreme === 'plus1' ? 1.05 : 0.8;
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9: extreme === 'plus1' ? 'middle-right' : 'middle-left',
          curve: 'smoothstep',
          midRatio: 0.5,
          note:
            extreme === 'plus1'
              ? 'Asoma gradualmente al abrir el rostro hacia el frente.'
              : 'Se oculta y comprime detrás de la mandíbula al cerrar hacia perfil.',
        };
      }

      case 'headBase': {
        const dx = round2(sign * 0.22 * R * sinT);
        const scaleX = round2(1 - (1 - cosT) * 1.35);
        const pivot9: Pivot9 =
          ang === 'q3'
            ? extreme === 'plus1'
              ? 'middle-left'
              : 'middle-right'
            : sign > 0
              ? 'middle-left'
              : 'middle-right';
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9,
          curve: 'smoothstep',
          midRatio: 0.5,
          note: `Desplazamiento sutil (${dx}px) con compresión cilíndrica (${round2(scaleX * 100)}%) desde el borde de giro.`,
        };
      }

      case 'frontHair': {
        // Large frontal volume: moves forward along cylinder, compresses from turn-direction edge; arc rotation optional
        const dx = round2(sign * 0.38 * R * sinT);
        const hairAspect = frontHairBox.w / Math.max(80, frontHairBox.h);
        const scaleX = round2(1 - (1 - cosT) * 0.85);
        const rotation = options.includeHairArcRotation
          ? round2(sign * Math.min(3.5, 1.4 * hairAspect))
          : 0;
        const pivot9: Pivot9 =
          ang === 'q3' ? 'middle-left' : sign > 0 ? 'middle-left' : 'middle-right';
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation,
          pivot9,
          curve: 'smoothstep',
          midRatio: 0.5,
          note: options.includeHairArcRotation
            ? `Cabello frontal (${frontHairBox.w}px): pivote fijo en borde de giro y rotación de arco (${rotation}°).`
            : `Cabello frontal (${frontHairBox.w}px): pivote fijo en borde de giro sin rotación automática.`,
        };
      }

      case 'middleLock': {
        // Protruding central lock: highest hair parallax, subtle tip compression; arc rotation optional
        const lockFactor = Math.min(1.15, Math.max(0.85, midLockBox.h / 115));
        const dx = round2(sign * 0.88 * R * sinT * lockFactor);
        const scaleX = round2(1 - (1 - cosT) * 1.1);
        const rotation = options.includeHairArcRotation ? round2(sign * 1.3) : 0;
        const pivot9: Pivot9 =
          ang === 'q3' ? 'middle-left' : sign > 0 ? 'middle-left' : 'middle-right';
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation,
          pivot9,
          curve: 'smoothstep',
          midRatio: 0.5,
          note: 'Mechón frontal saliente: mayor paralaje horizontal para marcar la línea central del rostro.',
        };
      }

      case 'nearEar': {
        const dx = round2(sign * (ang === 'q3' ? (extreme === 'plus1' ? 0.3 : 0.62) : 0.28) * R * sinT);
        const scaleX = round2(1 - (1 - cosT) * 1.65);
        const pivot9: Pivot9 =
          ang === 'q3'
            ? extreme === 'plus1'
              ? 'middle-left'
              : 'middle-right'
            : sign > 0
              ? 'middle-left'
              : 'middle-right';
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9,
          curve: 'smoothstep',
          midRatio: 0.5,
          note: 'Oreja cercana pivota desde su borde de anclaje comprimiéndose al rodear el cráneo.',
        };
      }

      case 'faceGroup': {
        const dx = round2(sign * 0.78 * R * sinT);
        const scaleX = round2(1 - (1 - cosT) * 0.65);
        const pivot9: Pivot9 = sign > 0 ? 'middle-left' : 'middle-right';
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9,
          curve: 'smoothstep',
          midRatio: 0.5,
          note: 'Plano facial (boca y mentón) proyectado sobre la superficie frontal del cilindro.',
        };
      }

      case 'mole':
      case 'faceHair':
      case 'sideHairRight':
      case 'sideHairLeft':
      case 'blush':
      case 'foreheadShadow':
      case 'sweatDrop':
      case 'angerVein':
      case 'neckShadow':
        return {
          ...NEUTRAL_TRANSFORM,
          pivot9: 'middle-center',
          note: 'Hereda el movimiento de su padre en la jerarquía; ajusta ΔX/ΔY si deseas paralaje extra.',
        };

      case 'nose': {
        // Nose protrudes furthest in Z: slightly larger displacement than faceGroup
        const noseOffset = Math.max(1, noseBox.w * 0.08);
        const dx = round2(sign * (0.86 * R * sinT + noseOffset));
        const scaleX = ang === 'q3' && extreme === 'minus1' ? 1.04 : 1;
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9: ang === 'q3' && extreme === 'minus1' ? 'middle-right' : 'middle-center',
          curve: 'smoothstep',
          midRatio: 0.5,
          note: 'Nariz con mayor radio Z: supera el recorrido del plano facial para acentuar el volumen.',
        };
      }

      case 'farEye': {
        if (ang === 'fr') {
          const dx = round2(sign * 0.74 * R * sinT);
          const compressing = sign < 0;
          return {
            dx,
            dy: 0,
            scaleX: compressing ? 0.87 : 1.03,
            scaleY: 1,
            rotation: 0,
            pivot9: compressing ? 'middle-right' : 'middle-left',
            curve: 'smoothstep',
            midRatio: 0.5,
            note: 'Escorzo simétrico del ojo derecho según dirección del giro frontal.',
          };
        }
        // In 3/4, far eye starts compressed relative to near eye (ratio ~ nearEye.w / farEye.w)
        const baseRatio = Math.min(1.32, Math.max(1.12, nearEyeBox.w / Math.max(24, farEyeBox.w)));
        const dx = round2(sign * (extreme === 'plus1' ? 0.66 : 0.45) * R * sinT);
        const scaleX =
          extreme === 'plus1'
            ? round2(Math.min(1.25, 1 + (baseRatio - 1) * 0.68))
            : round2(0.74);
        const pivot9: Pivot9 = extreme === 'plus1' ? 'middle-right' : 'middle-left';
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9,
          curve: 'smoothstep',
          midRatio: 0.5,
          note:
            extreme === 'plus1'
              ? `Ensancha (${round2(scaleX * 100)}%) proporcionalmente a su compresión inicial (${farEyeBox.w}px vs ${nearEyeBox.w}px) al mirar hacia el frente.`
              : 'Se comprime al girar hacia perfil manteniendo el borde externo como ancla.',
        };
      }

      case 'nearEye': {
        const dx = round2(sign * 0.78 * R * sinT);
        const scaleX =
          ang === 'fr' ? (sign > 0 ? 0.87 : 1.03) : round2(1 - (1 - cosT) * 0.7);
        return {
          dx,
          dy: 0,
          scaleX,
          scaleY: 1,
          rotation: 0,
          pivot9: ang === 'fr' && sign > 0 ? 'middle-left' : 'middle-center',
          curve: 'smoothstep',
          midRatio: 0.5,
          note: 'Ojo cercano conserva proporción estable en 3/4 o comprime al acercarse al borde en vista frontal.',
        };
      }

      case 'farBrow': {
        const eyeT = suggestHeadLayerTransform(bundle, ang, 'yaw', extreme, 'farEye');
        return {
          ...eyeT,
          scaleX: round2(1 + (eyeT.scaleX - 1) * 0.8),
          rotation: ang === 'q3' ? round2(-sign * 1.4) : 0,
          note: 'Ceja lejana sigue la anchura y arco del ojo lejano.',
        };
      }

      case 'nearBrow': {
        const eyeT = suggestHeadLayerTransform(bundle, ang, 'yaw', extreme, 'nearEye');
        return {
          ...eyeT,
          note: 'Ceja cercana acompaña la curvatura superior de la frente.',
        };
      }

      case 'neck': {
        return {
          dx: round2(sign * 1.5 * parallaxScale),
          dy: 0,
          scaleX: 1,
          scaleY: 1,
          rotation: 0,
          pivot9: 'bottom-center',
          curve: 'linear',
          midRatio: 0.5,
          note: 'Eje cervical estable con traslación mínima.',
        };
      }
    }
  }

  // Vertical Pitch (-1 = up, +1 = down)
  const pitchRad = ((ang === 'fr' ? 11 : 12) * Math.PI) / 180;
  const sinP = Math.sin(pitchRad);
  const cosP = Math.cos(pitchRad);
  const Rv = Math.max(80, headBox.h * 0.45);
  const up = extreme === 'minus1';

  switch (slot) {
    case 'backHair':
      return {
        dx: 0,
        dy: round2(-sign * 0.25 * Rv * sinP),
        scaleX: 1,
        scaleY: round2(cosP),
        rotation: 0,
        pivot9: up ? 'top-center' : 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Contramovimiento vertical de la nuca/cabello trasero al inclinar la cabeza.',
      };
    case 'farEar':
    case 'nearEar':
      return {
        dx: 0,
        dy: round2(-sign * 0.22 * Rv * sinP),
        scaleX: 1,
        scaleY: round2(1 - (1 - cosP) * 0.8),
        rotation: 0,
        pivot9: 'middle-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Las orejas se mueven en sentido contrario a la nariz (suben al mirar abajo, bajan al mirar arriba).',
      };
    case 'headBase':
      return {
        dx: 0,
        dy: round2(sign * 0.12 * Rv * sinP),
        scaleX: 1,
        scaleY: round2(cosP),
        rotation: 0,
        pivot9: up ? 'bottom-center' : 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Ligero acortamiento vertical del cráneo manteniendo volumen de mandíbula.',
      };
    case 'frontHair':
    case 'middleLock':
      return {
        dx: 0,
        dy: round2(sign * 0.46 * Rv * sinP),
        scaleX: 1,
        scaleY: up ? round2(cosP * 0.97) : 1.03,
        rotation: 0,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Flequillo cae sobre la frente al bajar la cabeza y se acorta al mirar arriba.',
      };
    case 'nose':
      return {
        dx: 0,
        dy: round2(sign * 0.74 * Rv * sinP),
        scaleX: 1,
        scaleY: up ? 0.95 : 1.04,
        rotation: 0,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Mayor desplazamiento vertical en nariz por su proyección hacia adelante.',
      };
    case 'faceGroup':
      return {
        dx: 0,
        dy: round2(sign * 0.62 * Rv * sinP),
        scaleX: 1,
        scaleY: round2(1 - (1 - cosP) * 1.4),
        rotation: 0,
        pivot9: up ? 'top-center' : 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Bloque facial sigue la curvatura vertical de la esfera.',
      };
    case 'farEye':
    case 'nearEye':
    case 'farBrow':
    case 'nearBrow':
      return {
        dx: 0,
        dy: round2(sign * 0.56 * Rv * sinP),
        scaleX: 1,
        scaleY: round2(1 - (1 - cosP) * 1.5),
        rotation: 0,
        pivot9: up ? 'top-center' : 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Ojos y cejas se escorzan verticalmente en el eje de inclinación.',
      };
    case 'neck':
      return {
        dx: 0,
        dy: round2(sign * 3),
        scaleX: 1,
        scaleY: up ? 1.02 : 0.97,
        rotation: 0,
        pivot9: 'bottom-center',
        curve: 'linear',
        midRatio: 0.5,
        note: 'Compresión o estiramiento sutil del cuello.',
      };
    default:
      return {
        ...NEUTRAL_TRANSFORM,
        pivot9: 'middle-center',
        note: 'Hereda la inclinación de su padre en la jerarquía; añade ΔY si requieres ajuste fino.',
      };
  }
}

export function suggestBodyLayerTransform(
  bundle: RigAssetBundle,
  extreme: KeyExtreme,
  slot: BodySlotId,
  ang: HeadAngle = 'q3'
): LayerKeyTransform {
  if (extreme === 'zero') {
    return {
      ...NEUTRAL_TRANSFORM,
      pivot9:
        slot === 'torso' || slot === 'neckBody'
          ? 'bottom-center'
          : slot === 'armRight'
            ? 'top-right'
            : slot === 'armLeft'
              ? 'top-left'
              : slot === 'legs'
                ? 'top-center'
                : 'middle-center',
      note: 'Pose neutra corporal (0): posición base de descanso entre −1 y +1.',
    };
  }
  const sign = extreme === 'plus1' ? 1 : -1;
  const pfx =
    ang === 'fr'
      ? 'Frt'
      : ang === 'profile'
        ? 'Prof'
        : ang === 'back34'
          ? 'Back34'
          : ang === 'back0'
            ? 'Back0'
            : 'Aren';
  const torsoNode = bundle.nodes[`${pfx}/Body/Torso/Base`] || bundle.nodes['Body/Torso/Base'];
  const torsoBox = torsoNode
    ? { w: torsoNode.w, h: torsoNode.h, x: torsoNode.x, y: torsoNode.y }
    : getBoundsOrFallback(bundle, 'Body/Torso/Base', 392, 471);
  const torsoR = torsoBox.w * 0.5;
  const rad = (7.5 * Math.PI) / 180;
  const sinT = Math.sin(rad);
  const cosT = Math.cos(rad);

  switch (slot) {
    case 'torso':
      return {
        dx: round2(sign * 0.28 * torsoR * sinT),
        dy: 2,
        scaleX: round2(1 - (1 - cosT) * 2.2),
        scaleY: 1,
        rotation: round2(sign * 2.4),
        pivot9: 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Torso rota desde la cintura con leve compresión lateral de hombros.',
      };
    case 'torsoShadow':
      return {
        dx: round2(sign * 0.95 * torsoR * sinT),
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        pivot9: 'middle-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Sombra proyectada recorre el ancho del pecho según el giro corporal.',
      };
    case 'armRight': {
      const recedes = sign > 0 ? false : true;
      return {
        dx: round2(-sign * 0.42 * torsoR * sinT),
        dy: recedes ? 2 : -1,
        scaleX: recedes ? 0.93 : 1.02,
        scaleY: 1,
        rotation: round2(-sign * 1.8),
        pivot9: 'top-right',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Hombro derecho avanza o retrocede en profundidad acompañando la línea de clavícula.',
      };
    }
    case 'armLeft': {
      const recedes = sign > 0 ? true : false;
      return {
        dx: round2(sign * 0.42 * torsoR * sinT),
        dy: recedes ? 2 : -1,
        scaleX: recedes ? 0.93 : 1.02,
        scaleY: 1,
        rotation: round2(sign * 1.8),
        pivot9: 'top-left',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Hombro izquierdo avanza o retrocede en profundidad opuesta al hombro derecho.',
      };
    }
    case 'legs':
      return {
        dx: round2(sign * 3),
        dy: 0,
        scaleX: 0.98,
        scaleY: 1,
        rotation: 0,
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Estabilidad de cadera con leve traslado de peso.',
      };
    case 'neckBody':
      return {
        dx: round2(sign * 4),
        dy: 1,
        scaleX: 0.98,
        scaleY: 1,
        rotation: round2(sign * 1.2),
        pivot9: 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Cuello de camisa sigue la rotación superior del torso.',
      };
    case 'shirtBack':
      return {
        dx: round2(sign * 2),
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        pivot9: 'bottom-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Borde trasero de camisa acompaña al torso con desplazamiento amortiguado.',
      };
    case 'cloak':
      return {
        dx: round2(-sign * 6),
        dy: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: round2(-sign * 1.5),
        pivot9: 'top-center',
        curve: 'smoothstep',
        midRatio: 0.5,
        note: 'Capa/chaqueta trasera reacciona en leve contramovimiento al giro del torso.',
      };
  }
}

export function suggestSingleSlotTransform(
  bundle: RigAssetBundle,
  ang: HeadAngle,
  axis: PoseAxis,
  extreme: KeyExtreme,
  slot: RigSlotId,
  options: SuggestHeadOptions = {}
): LayerKeyTransform {
  const customSlot = bundle.capabilities.customSlots.find((c) => c.id === slot);
  if (customSlot || (!(slot in HEAD_SLOT_META) && !(slot in BODY_SLOT_META))) {
    return {
      ...NEUTRAL_TRANSFORM,
      pivot9: customSlot?.defaultPivot9 || 'middle-center',
      note: customSlot
        ? `Slot personalizado adjunto a «${customSlot.parentSlotId}»: ya hereda su movimiento; añade ΔX/ΔY o escala para paralaje extra.`
        : 'Pose neutra base.',
    };
  }
  if (axis === 'body') {
    return suggestBodyLayerTransform(bundle, extreme, slot as BodySlotId, ang);
  }
  return suggestHeadLayerTransform(bundle, ang, axis, extreme, slot as HeadSlotId, options);
}

export function suggestFullHeadPose(
  bundle: RigAssetBundle,
  ang: HeadAngle,
  axis: 'yaw' | 'pitch',
  extreme: KeyExtreme,
  options: SuggestHeadOptions = {}
): HeadKeyMap {
  const slots: HeadSlotId[] = [
    'backHair',
    'farEar',
    'headBase',
    'frontHair',
    'middleLock',
    'nearEar',
    'faceGroup',
    'mole',
    'faceHair',
    'nose',
    'farEye',
    'nearEye',
    'farBrow',
    'nearBrow',
    'sideHairRight',
    'sideHairLeft',
    'blush',
    'foreheadShadow',
    'sweatDrop',
    'angerVein',
    'neck',
    'neckShadow',
  ];
  const result = {} as HeadKeyMap;
  for (const s of slots) {
    result[s] = suggestHeadLayerTransform(bundle, ang, axis, extreme, s, options);
  }
  return result;
}

export function suggestFullBodyPose(
  bundle: RigAssetBundle,
  extreme: KeyExtreme,
  ang: HeadAngle = 'q3'
): BodyKeyMap {
  const slots: BodySlotId[] = [
    'torso',
    'torsoShadow',
    'armRight',
    'armLeft',
    'legs',
    'neckBody',
    'shirtBack',
    'cloak',
  ];
  const result = {} as BodyKeyMap;
  for (const s of slots) {
    result[s] = suggestBodyLayerTransform(bundle, extreme, s, ang);
  }
  return result;
}

export { evaluateCurve };
