import type {
  BodyKeyMap,
  BodySlotId,
  ExpressionState,
  HeadAngle,
  HeadKeyMap,
  HeadSlotId,
  LayerKeyTransform,
  Pivot9,
  RigPoseProfile,
} from '../types/rig';

export const HEAD_ANGLE_LABELS: Record<HeadAngle, string> = {
  q3: 'Vista 3/4',
  fr: 'Vista Frontal 0',
  profile: 'Vista Perfil 90°',
  back34: 'Vista Espalda 3/4',
  back0: 'Vista Espalda 0',
};
export const VIEW_LABELS = HEAD_ANGLE_LABELS;

export const HEAD_SLOT_META: Record<
  HeadSlotId,
  {
    label: string;
    group: 'Cabello & Cráneo' | 'Rasgos Faciales' | 'Cuello' | 'Secundarios & Reacciones';
    tip: string;
  }
> = {
  backHair: {
    label: 'Cabello Trasero (Hair-Under)',
    group: 'Cabello & Cráneo',
    tip: 'Se desplaza en sentido contrario al giro para dar volumen esférico/cilíndrico y se encoge hacia el borde de fuga.',
  },
  farEar: {
    label: 'Oreja Lejana / Derecha (Ear-Right)',
    group: 'Cabello & Cráneo',
    tip: 'En 3/4 se oculta o asoma según el giro; en Frontal es la oreja derecha simétrica.',
  },
  headBase: {
    label: 'Cabeza Base (Head-Base)',
    group: 'Cabello & Cráneo',
    tip: 'Movimiento sutil en dirección del giro y compresión ligera desde el borde hacia donde gira.',
  },
  frontHair: {
    label: 'Cabello Delantero (Hair-Over)',
    group: 'Cabello & Cráneo',
    tip: 'Pieza de gran volumen frontal; al encoger pivota desde su extremo en la dirección del giro.',
  },
  middleLock: {
    label: 'Mechón Central (Middle-Lock)',
    group: 'Cabello & Cráneo',
    tip: 'Elemento más saliente del cilindro craneal: mayor paralaje horizontal que la cabeza base.',
  },
  nearEar: {
    label: 'Oreja Cercana / Izquierda (Ear-Left)',
    group: 'Cabello & Cráneo',
    tip: 'En 3/4 gira alrededor del borde lateral; en Frontal es la oreja izquierda y en Perfil la oreja única.',
  },
  faceGroup: {
    label: 'Boca / Bloque Facial',
    group: 'Rasgos Faciales',
    tip: 'Superficie frontal de la boca y mentón; lleva el paralaje principal independiente del lunar y vello facial.',
  },
  mole: {
    label: 'Lunar Facial (Mole)',
    group: 'Rasgos Faciales',
    tip: 'Se adhiere al cráneo (Head-Base) de forma independiente a la boca para ajustar su paralaje o posición por vista.',
  },
  faceHair: {
    label: 'Vello Facial (Face-Hair)',
    group: 'Rasgos Faciales',
    tip: 'Barba, bigote o patillas separadas de la boca; sigue la mandíbula/cráneo sin deformarse con el lip-sync.',
  },
  nose: {
    label: 'Nariz (Nose)',
    group: 'Rasgos Faciales',
    tip: 'Elemento que más sobresale en Z: desplazamiento adicional sobre el bloque facial para sensación 3D.',
  },
  farEye: {
    label: 'Ojo Lejano / Derecho (Eye-Right)',
    group: 'Rasgos Faciales',
    tip: 'En 3/4 corresponde al ojo lejano en perspectiva; en Frontal es el ojo derecho simétrico.',
  },
  nearEye: {
    label: 'Ojo Cercano / Izquierdo (Eye-Left)',
    group: 'Rasgos Faciales',
    tip: 'En 3/4 corresponde al ojo cercano; en Frontal es el ojo izquierdo y en Perfil el ojo único.',
  },
  farBrow: {
    label: 'Ceja Lejana / Derecha (Brow-Right)',
    group: 'Rasgos Faciales',
    tip: 'En 3/4 acompaña al ojo lejano; en Frontal es la ceja derecha simétrica.',
  },
  nearBrow: {
    label: 'Ceja Cercana / Izquierda (Brow-Left)',
    group: 'Rasgos Faciales',
    tip: 'En 3/4 acompaña al ojo cercano; en Frontal es la ceja izquierda y en Perfil la ceja única.',
  },
  sideHairRight: {
    label: 'Mechón Lateral Der (Side-Hair-R)',
    group: 'Secundarios & Reacciones',
    tip: 'Mechón secundario derecho; sigue al cabello frontal con resorte y admite offset/escala independiente.',
  },
  sideHairLeft: {
    label: 'Mechón Lateral Izq (Side-Hair-L)',
    group: 'Secundarios & Reacciones',
    tip: 'Mechón secundario izquierdo; sigue al cabello frontal con resorte y admite offset/escala independiente.',
  },
  blush: {
    label: 'Rubor (Blush)',
    group: 'Secundarios & Reacciones',
    tip: 'Reacción anime sobre mejillas; calibra su encaje por vista aunque se comparta desde Shared/Reactions.',
  },
  foreheadShadow: {
    label: 'Sombra Dramática (Forehead)',
    group: 'Secundarios & Reacciones',
    tip: 'Sombra de frente para escenas tensas o dramáticas; editable por vista y jerarquía.',
  },
  sweatDrop: {
    label: 'Gota de Sudor (Sweat-Drop)',
    group: 'Secundarios & Reacciones',
    tip: 'Reacción de nerviosismo o pena en la sien; ajústala para que no flote fuera de la silueta en 3/4 o frontal.',
  },
  angerVein: {
    label: 'Vena de Enojo (Anger-Vein)',
    group: 'Secundarios & Reacciones',
    tip: 'Reacción cómica/enfado en la frente; editable y re-parentable por vista.',
  },
  neck: {
    label: 'Cuello (Neck)',
    group: 'Cuello',
    tip: 'Ancla la cabeza al torso con rotación y desplazamiento amortiguados.',
  },
  neckShadow: {
    label: 'Sombra del Cuello (Neck-Shadow)',
    group: 'Cuello',
    tip: 'Sombra proyectada bajo la barbilla sobre el cuello; sigue a la cabeza o al cuello según el toggle correspondiente.',
  },
};

export const BODY_SLOT_META: Record<
  BodySlotId,
  { label: string; tip: string }
> = {
  torso: {
    label: 'Torso (Base + Línea)',
    tip: 'Inclinación, rotación o compresión lateral del torso al girar el cuerpo.',
  },
  torsoShadow: {
    label: 'Sombra del Torso (Shadow)',
    tip: 'Desplazamiento de la sombra proyectada sobre el pecho según la orientación.',
  },
  armRight: {
    label: 'Brazo Derecho (Personaje)',
    tip: 'Ajuste de profundidad y desplazamiento del hombro derecho al rotar el torso.',
  },
  armLeft: {
    label: 'Brazo Izquierdo (Personaje)',
    tip: 'Ajuste de profundidad y desplazamiento del hombro izquierdo al rotar el torso.',
  },
  legs: {
    label: 'Piernas (Front / 3Q / Perfil)',
    tip: 'Desplazamiento de cadera/postura; selecciona automáticamente Legs-Front, Legs-3Q, Legs-Side o vista trasera según el ángulo.',
  },
  neckBody: {
    label: 'Cuello de Camisa Delantero (Shirt-Front)',
    tip: 'Transición frontal entre cuello y hombros del torso.',
  },
  shirtBack: {
    label: 'Cuello de Camisa Trasero (Shirt-Back)',
    tip: 'Borde interior/trasero del cuello de la camisa dibujado detrás del cuello.',
  },
  cloak: {
    label: 'Capa / Chaqueta Trasera (Cloak)',
    tip: 'Pieza secundaria trasera detrás de torso y cabello; permite calibrar su anclaje y balanceo.',
  },
};

export function k(
  dx: number,
  dy: number,
  scaleX = 1,
  scaleY = 1,
  rotation = 0,
  pivot9: Pivot9 = 'middle-center',
  curve: LayerKeyTransform['curve'] = 'smoothstep',
  midRatio = 0.5,
  note = ''
): LayerKeyTransform {
  return { dx, dy, scaleX, scaleY, rotation, pivot9, curve, midRatio, note };
}

export function neutralHeadMap(): HeadKeyMap {
  return {
    backHair: k(0, 0),
    farEar: k(0, 0),
    headBase: k(0, 0),
    frontHair: k(0, 0),
    middleLock: k(0, 0),
    nearEar: k(0, 0),
    faceGroup: k(0, 0),
    mole: k(0, 0),
    faceHair: k(0, 0),
    nose: k(0, 0),
    farEye: k(0, 0),
    nearEye: k(0, 0),
    farBrow: k(0, 0),
    nearBrow: k(0, 0),
    sideHairRight: k(0, 0),
    sideHairLeft: k(0, 0),
    blush: k(0, 0),
    foreheadShadow: k(0, 0),
    sweatDrop: k(0, 0),
    angerVein: k(0, 0),
    neck: k(0, 0),
    neckShadow: k(0, 0),
  };
}

export function neutralBodyMap(): BodyKeyMap {
  return {
    torso: k(0, 0, 1, 1, 0, 'bottom-center'),
    torsoShadow: k(0, 0, 1, 1, 0, 'middle-center'),
    armRight: k(0, 0, 1, 1, 0, 'top-right'),
    armLeft: k(0, 0, 1, 1, 0, 'top-left'),
    legs: k(0, 0, 1, 1, 0, 'top-center'),
    neckBody: k(0, 0, 1, 1, 0, 'bottom-center'),
    shirtBack: k(0, 0, 1, 1, 0, 'bottom-center'),
    cloak: k(0, 0, 1, 1, 0, 'top-center'),
  };
}

function fillHeadMap(overrides: Partial<HeadKeyMap>): HeadKeyMap {
  return { ...neutralHeadMap(), ...overrides };
}

function fillBodyMap(overrides: Partial<BodyKeyMap>): BodyKeyMap {
  return { ...neutralBodyMap(), ...overrides };
}

export function createNeutralPoseProfile(name = 'Perfil Flexible Base'): RigPoseProfile {
  return {
    name,
    updatedAt: new Date().toISOString(),
    head3qYaw: { minus1: neutralHeadMap(), zero: neutralHeadMap(), plus1: neutralHeadMap() },
    head3qPitch: { minus1: neutralHeadMap(), zero: neutralHeadMap(), plus1: neutralHeadMap() },
    headFrontYaw: { minus1: neutralHeadMap(), zero: neutralHeadMap(), plus1: neutralHeadMap() },
    headFrontPitch: { minus1: neutralHeadMap(), zero: neutralHeadMap(), plus1: neutralHeadMap() },
    bodyPose: {
      minus1: neutralBodyMap(),
      zero: neutralBodyMap(),
      plus1: neutralBodyMap(),
      torsoShadowBaseQ3: 0,
      torsoShadowBaseFr: 0,
      neckFollowHeadPos: 0.25,
      neckFollowHeadRot: 0.35,
    },
  };
}

/**
 * Default calibrated RigPoseProfile for Aren:
 * Implements cylindrical 2D volume rules:
 * - Elements moving in one direction compress pivoted on the leading edge in that direction.
 * - Far-side hair moves counter-direction and compresses on its trailing outer edge.
 * - Far-Eye widens when turning toward +1 (opening toward front) and compresses when turning toward -1 (toward profile).
 */
export const DEFAULT_POSE_PROFILE: RigPoseProfile = {
  name: 'Aren Cilíndrico Base',
  updatedAt: new Date().toISOString(),
  head3qYaw: {
    // +1: personaje gira ligeramente hacia su propia izquierda (abriendo 3/4 hacia el centro, manteniendo lectura 3/4)
    plus1: fillHeadMap({
      backHair: k(
        -9,
        0,
        0.965,
        1,
        0,
        'middle-right',
        'twoStage',
        0.65,
        'Contramovimiento hacia borde derecho de fuga; encoge pivotando desde su extremo derecho.'
      ),
      farEar: k(
        -12,
        0,
        1.04,
        1,
        0,
        'middle-right',
        'twoStage',
        0.75,
        'Oreja lejana asoma ligeramente conforme la cabeza abre hacia el frente.'
      ),
      headBase: k(
        8.5,
        0,
        0.961,
        1,
        0,
        'middle-left',
        'twoStage',
        0.2,
        'Cabeza base avanza suavemente y encoge levemente pivotando desde su extremo izquierdo.'
      ),
      frontHair: k(
        12,
        0,
        0.985,
        1,
        3.2,
        'middle-left',
        'twoStage',
        0.8,
        'Cabello frontal acompaña el giro y encoge pivotando desde su extremo izquierdo para conservar silueta.'
      ),
      middleLock: k(
        34,
        0,
        0.97,
        1,
        1.2,
        'middle-left',
        'twoStage',
        0.48,
        'Mechón central con mayor paralaje por estar al frente del volumen craneal.'
      ),
      nearEar: k(
        10,
        0,
        0.955,
        1,
        0,
        'middle-left',
        'twoStage',
        0.85,
        'Oreja cercana encoge pivotando desde su borde izquierdo conforme rota alrededor del cilindro.'
      ),
      faceGroup: k(
        29,
        0,
        0.99,
        1,
        0,
        'middle-left',
        'twoStage',
        0.45,
        'Bloque facial (boca, mentón, lunar) sigue la curvatura frontal del cilindro.'
      ),
      nose: k(
        33,
        0,
        1,
        1,
        0,
        'middle-center',
        'twoStage',
        0.5,
        'Nariz sobresale en Z: mayor recorrido que el bloque facial.'
      ),
      farEye: k(
        24,
        0,
        1.18,
        1,
        0,
        'middle-right',
        'smoothstep',
        0.5,
        'Ojo lejano parte comprimido en 3/4 y se ensancha (+18%) al girar hacia +1.'
      ),
      nearEye: k(
        30,
        0,
        0.98,
        1,
        0,
        'middle-center',
        'smoothstep',
        0.5,
        'Ojo cercano mantiene volumen estable durante el giro.'
      ),
      farBrow: k(
        24,
        0,
        1.14,
        1,
        -1.5,
        'middle-right',
        'smoothstep',
        0.5,
        'Ceja lejana se ensancha proporcionalmente al ojo lejano.'
      ),
      nearBrow: k(
        30,
        0,
        0.98,
        1,
        0,
        'middle-center',
        'smoothstep',
        0.5,
        'Ceja cercana acompaña el plano de la frente.'
      ),
      neck: k(
        2,
        0,
        1,
        1,
        0,
        'bottom-center',
        'linear',
        0.5,
        'Desplazamiento mínimo de pivote cervical.'
      ),
    }),
    // -1: personaje gira hacia su propia derecha (cerrando 3/4 hacia perfil)
    minus1: fillHeadMap({
      backHair: k(
        11,
        0,
        0.975,
        1,
        0,
        'middle-left',
        'smoothstep',
        0.5,
        'Cabello trasero se desplaza en sentido contrario (+X) compensando el giro hacia perfil.'
      ),
      farEar: k(
        14,
        0,
        0.82,
        1,
        0,
        'middle-left',
        'smoothstep',
        0.5,
        'Oreja lejana se oculta detrás del cráneo.'
      ),
      headBase: k(
        -5,
        0,
        0.972,
        1,
        0,
        'middle-right',
        'smoothstep',
        0.5,
        'Cabeza base se comprime ligeramente desde su borde derecho.'
      ),
      frontHair: k(
        -14,
        0,
        0.96,
        1,
        -2.2,
        'middle-left',
        'smoothstep',
        0.5,
        'Cabello frontal gira y envuelve la frente hacia el perfil.'
      ),
      middleLock: k(
        -20,
        0,
        0.95,
        1,
        -1.5,
        'middle-left',
        'smoothstep',
        0.5,
        'Mechón proyectado al frente acompaña la rotación hacia perfil.'
      ),
      nearEar: k(
        -18,
        0,
        0.92,
        1,
        0,
        'middle-right',
        'smoothstep',
        0.5,
        'Oreja cercana avanza hacia el centro lateral y comprime levemente desde su borde derecho.'
      ),
      faceGroup: k(
        -18,
        0,
        0.96,
        1,
        0,
        'middle-left',
        'smoothstep',
        0.5,
        'Plano facial se aproxima al contorno izquierdo.'
      ),
      nose: k(
        -22,
        0,
        1.03,
        1,
        0,
        'middle-right',
        'smoothstep',
        0.5,
        'Nariz sobresale hacia la silueta al acercarse al perfil.'
      ),
      farEye: k(
        -12,
        0,
        0.74,
        1,
        0,
        'middle-left',
        'smoothstep',
        0.5,
        'Ojo lejano se comprime (-26%) al envolverse en el borde del cilindro facial.'
      ),
      nearEye: k(
        -18,
        0,
        0.96,
        1,
        0,
        'middle-left',
        'smoothstep',
        0.5,
        'Ojo cercano se desplaza con el plano facial.'
      ),
      farBrow: k(
        -12,
        0,
        0.78,
        1,
        1.5,
        'middle-left',
        'smoothstep',
        0.5,
        'Ceja lejana se comprime con el ojo lejano.'
      ),
      nearBrow: k(
        -18,
        0,
        0.96,
        1,
        0,
        'middle-left',
        'smoothstep',
        0.5,
        'Ceja cercana acompaña la frente.'
      ),
      neck: k(-1.5, 0, 1, 1, 0, 'bottom-center', 'linear', 0.5, ''),
    }),
  },
  head3qPitch: {
    // -1: mirar arriba
    minus1: fillHeadMap({
      backHair: k(0, 6, 1, 0.98, 0, 'top-center', 'smoothstep', 0.5, 'Cabello trasero baja en contramovimiento al inclinar arriba.'),
      farEar: k(0, 5, 1, 0.97, 0, 'middle-center', 'smoothstep', 0.5, 'Orejas descienden ligeramente cuando la barbilla sube.'),
      headBase: k(0, -3, 1, 0.975, 0, 'bottom-center', 'smoothstep', 0.5, 'Base craneal se acorta verticalmente desde la nuca.'),
      frontHair: k(0, -11, 1, 0.95, 0, 'top-center', 'smoothstep', 0.5, 'Flequillo sube y se acorta por escorzo superior.'),
      middleLock: k(0, -12, 1, 0.94, 0, 'top-center', 'smoothstep', 0.5, ''),
      nearEar: k(0, 5, 1, 0.97, 0, 'middle-center', 'smoothstep', 0.5, 'Oreja cercana baja como contrapeso de perspectiva.'),
      faceGroup: k(0, -14, 1, 0.95, 0, 'top-center', 'smoothstep', 0.5, 'Boca y mentón suben sobre la curva frontal.'),
      nose: k(0, -17, 1, 0.96, 0, 'top-center', 'smoothstep', 0.5, 'Nariz sube más que la boca para dar volumen.'),
      farEye: k(0, -13, 1, 0.94, 0, 'top-center', 'smoothstep', 0.5, ''),
      nearEye: k(0, -13, 1, 0.94, 0, 'top-center', 'smoothstep', 0.5, ''),
      farBrow: k(0, -15, 1, 0.95, 0, 'top-center', 'smoothstep', 0.5, ''),
      nearBrow: k(0, -15, 1, 0.95, 0, 'top-center', 'smoothstep', 0.5, ''),
      neck: k(0, -3, 1, 1, 0, 'bottom-center', 'linear', 0.5, ''),
    }),
    // +1: mirar abajo
    plus1: fillHeadMap({
      backHair: k(0, -6, 1, 0.98, 0, 'bottom-center', 'smoothstep', 0.5, 'Cabello trasero sube al bajar el rostro.'),
      farEar: k(0, -4, 1, 0.97, 0, 'middle-center', 'smoothstep', 0.5, ''),
      headBase: k(0, 3, 1, 0.98, 0, 'top-center', 'smoothstep', 0.5, ''),
      frontHair: k(0, 10, 1, 1.03, 0, 'top-center', 'smoothstep', 0.5, 'Flequillo cae sobre la frente al bajar la cabeza.'),
      middleLock: k(0, 11, 1, 1.04, 0, 'top-center', 'smoothstep', 0.5, ''),
      nearEar: k(0, -4, 1, 0.97, 0, 'middle-center', 'smoothstep', 0.5, 'Oreja cercana sube en perspectiva al bajar la barbilla.'),
      faceGroup: k(0, 13, 1, 0.95, 0, 'bottom-center', 'smoothstep', 0.5, ''),
      nose: k(0, 16, 1, 1.04, 0, 'top-center', 'smoothstep', 0.5, 'La punta de la nariz baja por delante del labio.'),
      farEye: k(0, 12, 1, 0.95, 0, 'bottom-center', 'smoothstep', 0.5, ''),
      nearEye: k(0, 12, 1, 0.95, 0, 'bottom-center', 'smoothstep', 0.5, ''),
      farBrow: k(0, 12, 1, 0.96, 0, 'bottom-center', 'smoothstep', 0.5, ''),
      nearBrow: k(0, 12, 1, 0.96, 0, 'bottom-center', 'smoothstep', 0.5, ''),
      neck: k(0, 4, 1, 0.98, 0, 'bottom-center', 'linear', 0.5, ''),
    }),
  },
  headFrontYaw: {
    // Vista Frontal "0": giro corto simétrico (eje izq/der invertido entre +1 y -1)
    plus1: fillHeadMap({
      backHair: k(-6, 0, 0.98, 1, 0, 'middle-right', 'smoothstep', 0.5, 'Cabello trasero en contramovimiento leve.'),
      farEar: k(-4, 0, 1.0, 1, 0, 'middle-right', 'smoothstep', 0.5, 'Oreja visible acompaña el contramovimiento de la cabeza.'),
      headBase: k(2, 0, 0.98, 1, 0, 'middle-left', 'smoothstep', 0.5, ''),
      frontHair: k(7, 0, 0.98, 1, 1.2, 'middle-left', 'smoothstep', 0.5, ''),
      middleLock: k(11, 0, 0.97, 1, 0.8, 'middle-left', 'smoothstep', 0.5, ''),
      nearEar: k(-6, 0, 0.78, 1, 0, 'middle-left', 'smoothstep', 0.5, 'Oreja del lado hacia donde gira se oculta y comprime detrás de la mejilla.'),
      faceGroup: k(11, 0, 0.97, 1, 0, 'middle-left', 'smoothstep', 0.5, ''),
      nose: k(14, 0, 1, 1, 0, 'middle-center', 'smoothstep', 0.5, ''),
      farEye: k(10, 0, 1.03, 1, 0, 'middle-right', 'smoothstep', 0.5, ''),
      nearEye: k(11, 0, 0.88, 1, 0, 'middle-left', 'smoothstep', 0.5, ''),
      farBrow: k(10, 0, 1.02, 1, 0, 'middle-right', 'smoothstep', 0.5, ''),
      nearBrow: k(11, 0, 0.9, 1, 0, 'middle-left', 'smoothstep', 0.5, ''),
      neck: k(1, 0, 1, 1, 0, 'bottom-center', 'linear', 0.5, ''),
    }),
    minus1: fillHeadMap({
      backHair: k(6, 0, 0.98, 1, 0, 'middle-left', 'smoothstep', 0.5, 'Simétrico hacia el lado contrario.'),
      farEar: k(6, 0, 0.78, 1, 0, 'middle-right', 'smoothstep', 0.5, 'Oreja del lado hacia donde gira se oculta y comprime detrás de la mejilla.'),
      headBase: k(-2, 0, 0.98, 1, 0, 'middle-right', 'smoothstep', 0.5, ''),
      frontHair: k(-7, 0, 0.98, 1, -1.2, 'middle-right', 'smoothstep', 0.5, ''),
      middleLock: k(-11, 0, 0.97, 1, -0.8, 'middle-right', 'smoothstep', 0.5, ''),
      nearEar: k(4, 0, 1.0, 1, 0, 'middle-left', 'smoothstep', 0.5, 'Oreja visible acompaña el contramovimiento de la cabeza.'),
      faceGroup: k(-11, 0, 0.97, 1, 0, 'middle-right', 'smoothstep', 0.5, ''),
      nose: k(-14, 0, 1, 1, 0, 'middle-center', 'smoothstep', 0.5, ''),
      farEye: k(-11, 0, 0.88, 1, 0, 'middle-right', 'smoothstep', 0.5, ''),
      nearEye: k(-10, 0, 1.03, 1, 0, 'middle-left', 'smoothstep', 0.5, ''),
      farBrow: k(-11, 0, 0.9, 1, 0, 'middle-right', 'smoothstep', 0.5, ''),
      nearBrow: k(-10, 0, 1.02, 1, 0, 'middle-left', 'smoothstep', 0.5, ''),
      neck: k(-1, 0, 1, 1, 0, 'bottom-center', 'linear', 0.5, ''),
    }),
  },
  headFrontPitch: {
    minus1: fillHeadMap({
      backHair: k(0, 6, 1, 0.98, 0, 'top-center', 'smoothstep', 0.5, ''),
      farEar: k(0, 4, 1, 0.97, 0, 'middle-center', 'smoothstep', 0.5, ''),
      headBase: k(0, -2, 1, 0.98, 0, 'bottom-center', 'smoothstep', 0.5, ''),
      frontHair: k(0, -10, 1, 0.95, 0, 'top-center', 'smoothstep', 0.5, ''),
      middleLock: k(0, -11, 1, 0.94, 0, 'top-center', 'smoothstep', 0.5, ''),
      nearEar: k(0, 4, 1, 0.97, 0, 'middle-center', 'smoothstep', 0.5, ''),
      faceGroup: k(0, -13, 1, 0.95, 0, 'top-center', 'smoothstep', 0.5, ''),
      nose: k(0, -16, 1, 0.95, 0, 'top-center', 'smoothstep', 0.5, ''),
      farEye: k(0, -12, 1, 0.95, 0, 'top-center', 'smoothstep', 0.5, ''),
      nearEye: k(0, -12, 1, 0.95, 0, 'top-center', 'smoothstep', 0.5, ''),
      farBrow: k(0, -14, 1, 0.95, 0, 'top-center', 'smoothstep', 0.5, ''),
      nearBrow: k(0, -14, 1, 0.95, 0, 'top-center', 'smoothstep', 0.5, ''),
      neck: k(0, -2, 1, 1, 0, 'bottom-center', 'linear', 0.5, ''),
    }),
    plus1: fillHeadMap({
      backHair: k(0, -5, 1, 0.98, 0, 'bottom-center', 'smoothstep', 0.5, ''),
      farEar: k(0, -4, 1, 0.97, 0, 'middle-center', 'smoothstep', 0.5, ''),
      headBase: k(0, 2, 1, 0.98, 0, 'top-center', 'smoothstep', 0.5, ''),
      frontHair: k(0, 9, 1, 1.03, 0, 'top-center', 'smoothstep', 0.5, ''),
      middleLock: k(0, 10, 1, 1.04, 0, 'top-center', 'smoothstep', 0.5, ''),
      nearEar: k(0, -4, 1, 0.97, 0, 'middle-center', 'smoothstep', 0.5, ''),
      faceGroup: k(0, 12, 1, 0.95, 0, 'bottom-center', 'smoothstep', 0.5, ''),
      nose: k(0, 15, 1, 1.04, 0, 'top-center', 'smoothstep', 0.5, ''),
      farEye: k(0, 11, 1, 0.95, 0, 'bottom-center', 'smoothstep', 0.5, ''),
      nearEye: k(0, 11, 1, 0.95, 0, 'bottom-center', 'smoothstep', 0.5, ''),
      farBrow: k(0, 11, 1, 0.96, 0, 'bottom-center', 'smoothstep', 0.5, ''),
      nearBrow: k(0, 11, 1, 0.96, 0, 'bottom-center', 'smoothstep', 0.5, ''),
      neck: k(0, 3, 1, 0.98, 0, 'bottom-center', 'linear', 0.5, ''),
    }),
  },
  bodyPose: {
    minus1: fillBodyMap({
      torso: k(-8, 2, 0.95, 1, -2.5, 'bottom-center', 'smoothstep', 0.5, 'Torso gira ligeramente a su derecha y se comprime desde la cadera.'),
      torsoShadow: k(-28, 0, 1, 1, 0, 'middle-center', 'smoothstep', 0.5, 'Sombra corporal acompaña el giro hacia la derecha del personaje.'),
      armRight: k(12, 2, 0.93, 1, -2, 'top-right', 'smoothstep', 0.5, 'Hombro derecho retrocede hacia atrás en profundidad.'),
      armLeft: k(-10, -1, 1.02, 1, 1.5, 'top-left', 'smoothstep', 0.5, 'Hombro izquierdo avanza hacia cámara.'),
      legs: k(-3, 0, 0.98, 1, 0, 'top-center', 'smoothstep', 0.5, 'Base de cadera estable.'),
      neckBody: k(-4, 1, 0.98, 1, -1.2, 'bottom-center', 'smoothstep', 0.5, ''),
    }),
    plus1: fillBodyMap({
      torso: k(8, 2, 0.95, 1, 2.5, 'bottom-center', 'smoothstep', 0.5, 'Torso gira ligeramente a su izquierda abriendo hombros.'),
      torsoShadow: k(28, 0, 1, 1, 0, 'middle-center', 'smoothstep', 0.5, 'Sombra del torso se desplaza acompañando el volumen del pecho.'),
      armRight: k(-10, -1, 1.02, 1, -1.5, 'top-right', 'smoothstep', 0.5, 'Hombro derecho avanza ligeramente.'),
      armLeft: k(12, 2, 0.93, 1, 2, 'top-left', 'smoothstep', 0.5, 'Hombro izquierdo retrocede y comprime desde la axila.'),
      legs: k(3, 0, 0.98, 1, 0, 'top-center', 'smoothstep', 0.5, ''),
      neckBody: k(4, 1, 0.98, 1, 1.2, 'bottom-center', 'smoothstep', 0.5, ''),
    }),
    torsoShadowBaseQ3: -80,
    torsoShadowBaseFr: 0,
    neckFollowHeadPos: 0.25,
    neckFollowHeadRot: 0.35,
  },
};

export const DEFAULT_EXPRESSION: ExpressionState = {
  ang: 'q3',
  view: 'bust',
  yaw: 0,
  pitch: 0,
  bodyTurn: 0,
  neck: 0,
  hairX: 0,
  hairY: 0,
  shadowFollow: true,
  eyeR: 'Open',
  eyeL: 'Open',
  pupR: 'auto',
  pupL: 'auto',
  gx: 0,
  gy: 0,
  clip: true,
  browR: 'Neutral',
  browL: 'Neutral',
  browRy: 0,
  browLy: 0,
  browRr: 0,
  browLr: 0,
  bpivot: 'center',
  mouthMode: 'rest',
  rest: 'Neutral',
  letter: 'D',
  tears: 'none',
  armR: 'B.point',
  armL: 'F.palm',
  legsMode: 'auto',
  tsh: null,
  headDx: 0,
  headDy: 0,
  bodyDy: 0,
  hairDy: 0,
};

export const RIG_CONSTANTS = {
  eyes: [
    'Open',
    'Neutral',
    'Lower-Lifted',
    'Upper-Closed',
    'Narrowed',
    'Thin-Narrowed',
    'Wide-Open',
    'Softly-Closed',
    'Tight-Closed',
    'Closed',
  ] as const,
  closedEyes: ['Softly-Closed', 'Tight-Closed', 'Closed'] as const,
  brows: [
    'Neutral',
    'Raised',
    'Upward',
    'Downward',
    'Furrowed',
    'Furrowed-Frown',
  ] as const,
  restingMouths: [
    'Neutral',
    'Smirk',
    'Pouting',
    'Downturn-Pouting',
    'Nervous-Lips',
    'Downturned-Lips',
    'Smile-Teeth',
    'Downward-Smile',
    'Paint Layer 25',
    'Closed-Lower-Lip',
    'Open-Jaw-Drop',
    'Wide-Open-Jaw-Drop',
    'Tongue-Out',
  ] as const,
  letters: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const,
  sounds: {
    A: 'm b p v',
    B: 'd t s z c k g n r j ch y ñ ll i',
    C: 'e',
    D: 'a',
    E: 'o',
    F: 'u',
    G: 'f',
    H: 'l',
  } as Record<string, string>,
  pupilOptions: [
    ['auto', 'Propia del párpado'],
    ['Pupils', 'Normal'],
    ['Thin-Pupils-2', 'Thin 2'],
    ['Thin-Pupils', 'Thin (Wide-Open)'],
  ] as const,
  pupilSrc: {
    Pupils: 'Open',
    'Thin-Pupils-2': 'Thin-Narrowed',
    'Thin-Pupils': 'Wide-Open',
  } as Record<string, string>,
  armOptions: [
    ['B.rest', 'Detrás · Descanso'],
    ['B.palm', 'Detrás · Palma arriba 45°'],
    ['B.point', 'Detrás · Señalando 75°'],
    ['F.rest', 'Delante · Descanso'],
    ['F.palm', 'Delante · Palma arriba 45°'],
    ['F.waist', 'Delante · En cintura 75°'],
  ] as const,
  views: {
    full: { x: -40, y: 60, w: 1000, h: 1270, label: 'Completo' },
    bust: { x: -10, y: 90, w: 940, h: 840, label: 'Busto' },
    face: { x: 340, y: 120, w: 360, h: 360, label: 'Cara' },
    head: { x: 320, y: 100, w: 400, h: 400, label: 'Cabeza' },
  },
  headPivot: { x: 555, y: 445 },
  neckPivot: { x: 555, y: 505 },
};

export const EXPRESSION_PRESETS: Array<{
  name: string;
  patch: Partial<ExpressionState>;
}> = [
  { name: 'Neutro 3/4', patch: { ang: 'q3', armR: 'B.point', armL: 'F.palm' } },
  { name: 'Frontal 0', patch: { ang: 'fr', armR: 'B.rest', armL: 'B.rest' } },
  { name: 'Frontal cintura', patch: { ang: 'fr', armR: 'B.rest', armL: 'F.waist', rest: 'Smirk', eyeL: 'Neutral' } },
  { name: 'Smirk', patch: { eyeL: 'Neutral', browR: 'Raised', rest: 'Smirk' } },
  { name: 'Fastidio', patch: { eyeL: 'Lower-Lifted', browL: 'Furrowed', rest: 'Closed-Lower-Lip' } },
  { name: 'Sorpresa', patch: { eyeR: 'Wide-Open', eyeL: 'Wide-Open', browR: 'Raised', browL: 'Raised', rest: 'Open-Jaw-Drop' } },
  { name: 'Grito', patch: { eyeR: 'Tight-Closed', eyeL: 'Tight-Closed', browR: 'Downward', browL: 'Downward', rest: 'Wide-Open-Jaw-Drop' } },
  { name: 'Enojo', patch: { eyeR: 'Narrowed', eyeL: 'Narrowed', browR: 'Downward', browL: 'Downward', rest: 'Downturn-Pouting' } },
  { name: 'Llanto', patch: { eyeR: 'Softly-Closed', eyeL: 'Softly-Closed', browR: 'Upward', browL: 'Upward', rest: 'Downturned-Lips', tears: 'big' } },
  { name: 'Sonrisa', patch: { eyeR: 'Neutral', eyeL: 'Neutral', browRy: -4, browLy: -4, rest: 'Smile-Teeth' } },
  { name: 'Sospecha', patch: { eyeR: 'Thin-Narrowed', eyeL: 'Thin-Narrowed', browR: 'Furrowed', browL: 'Furrowed', rest: 'Smirk', gx: 5 } },
  { name: 'Burla', patch: { eyeR: 'Neutral', eyeL: 'Neutral', browR: 'Raised', rest: 'Tongue-Out' } },
];

export function formatMouthLabel(name: string): string {
  return name === 'Paint Layer 25' ? 'Wide-Teeth-Smile' : name;
}

export function getHeadAxisKeys(
  profile: RigPoseProfile,
  ang: HeadAngle,
  axis: 'yaw' | 'pitch'
): RigPoseProfile['head3qYaw'] {
  if (ang === 'fr') {
    return axis === 'yaw' ? profile.headFrontYaw : profile.headFrontPitch;
  }
  if (ang === 'profile') {
    return (
      (axis === 'yaw' ? profile.headProfileYaw : profile.headProfilePitch) || {
        minus1: neutralHeadMap(),
        zero: neutralHeadMap(),
        plus1: neutralHeadMap(),
      }
    );
  }
  if (ang === 'back34') {
    return (
      (axis === 'yaw' ? profile.headBack34Yaw : profile.headBack34Pitch) || {
        minus1: neutralHeadMap(),
        zero: neutralHeadMap(),
        plus1: neutralHeadMap(),
      }
    );
  }
  if (ang === 'back0') {
    return (
      (axis === 'yaw' ? profile.headBack0Yaw : profile.headBack0Pitch) || {
        minus1: neutralHeadMap(),
        zero: neutralHeadMap(),
        plus1: neutralHeadMap(),
      }
    );
  }
  return axis === 'yaw' ? profile.head3qYaw : profile.head3qPitch;
}

export function getBodyPoseKeys(
  profile: RigPoseProfile,
  ang: HeadAngle
): RigPoseProfile['bodyPose'] {
  return profile.bodyPoseByView?.[ang] || profile.bodyPose;
}

export function getProfileMapKey(
  ang: HeadAngle,
  axis: 'yaw' | 'pitch'
):
  | 'head3qYaw'
  | 'head3qPitch'
  | 'headFrontYaw'
  | 'headFrontPitch'
  | 'headProfileYaw'
  | 'headProfilePitch'
  | 'headBack34Yaw'
  | 'headBack34Pitch'
  | 'headBack0Yaw'
  | 'headBack0Pitch' {
  if (ang === 'fr') return axis === 'yaw' ? 'headFrontYaw' : 'headFrontPitch';
  if (ang === 'profile') return axis === 'yaw' ? 'headProfileYaw' : 'headProfilePitch';
  if (ang === 'back34') return axis === 'yaw' ? 'headBack34Yaw' : 'headBack34Pitch';
  if (ang === 'back0') return axis === 'yaw' ? 'headBack0Yaw' : 'headBack0Pitch';
  return axis === 'yaw' ? 'head3qYaw' : 'head3qPitch';
}

export function getSlotMeta(
  slot: string,
  customSlots?: Array<{ id: string; label: string; parentSlotId: string; axisGroup: 'head' | 'body' }>,
  ang?: HeadAngle
): { label: string; tip: string; isCustom: boolean } {
  if (ang === 'fr') {
    const frontOverrides: Partial<Record<HeadSlotId, { label: string; tip: string }>> = {
      farEye: {
        label: 'Ojo Derecho (Eye-Right)',
        tip: 'Ojo derecho anatómico en vista frontal. Si no está dibujado por separado en el PSD, se espeja automáticamente desde Eye-Left.',
      },
      nearEye: {
        label: 'Ojo Izquierdo (Eye-Left)',
        tip: 'Ojo izquierdo anatómico en vista frontal (plano simétrico).',
      },
      farBrow: {
        label: 'Ceja Derecha (Brow-Right)',
        tip: 'Ceja derecha en vista frontal. Si no está dibujada aparte, se espeja automáticamente desde Brow-Left.',
      },
      nearBrow: {
        label: 'Ceja Izquierda (Brow-Left)',
        tip: 'Ceja izquierda en vista frontal.',
      },
      farEar: {
        label: 'Oreja Derecha (Ear-Right)',
        tip: 'Oreja derecha simétrica en vista frontal.',
      },
      nearEar: {
        label: 'Oreja Izquierda (Ear-Left)',
        tip: 'Oreja izquierda en vista frontal.',
      },
    };
    const ov = frontOverrides[slot as HeadSlotId];
    if (ov) return { ...ov, isCustom: false };
  } else if (ang === 'profile') {
    const profOverrides: Partial<Record<HeadSlotId, { label: string; tip: string }>> = {
      nearEye: { label: 'Ojo de Perfil (Eye-Side)', tip: 'Ojo único visible en vista lateral de perfil 90°.' },
      nearBrow: { label: 'Ceja de Perfil (Brow-Side)', tip: 'Ceja única visible en vista lateral de perfil 90°.' },
      nearEar: { label: 'Oreja de Perfil (Ear-Side)', tip: 'Oreja única visible en vista lateral de perfil 90°.' },
    };
    const ov = profOverrides[slot as HeadSlotId];
    if (ov) return { ...ov, isCustom: false };
  } else if (ang === 'q3') {
    const q3Overrides: Partial<Record<HeadSlotId, { label: string; tip: string }>> = {
      farEye: {
        label: 'Ojo Lejano (Far / Eye-Right)',
        tip: 'En 3/4 parte comprimido en perspectiva: ensánchalo hacia +1 (frente) y encógelo hacia -1 (perfil).',
      },
      nearEye: {
        label: 'Ojo Cercano (Near / Eye-Left)',
        tip: 'Ojo cercano a cámara en vista 3/4.',
      },
      farBrow: {
        label: 'Ceja Lejana (Far / Brow-Right)',
        tip: 'Acompaña el ensanchamiento o compresión horizontal del ojo lejano en 3/4.',
      },
      nearBrow: {
        label: 'Ceja Cercana (Near / Brow-Left)',
        tip: 'Ceja cercana a cámara en vista 3/4.',
      },
      farEar: {
        label: 'Oreja Lejana (Far / Ear-Right)',
        tip: 'Se oculta detrás del cráneo hacia perfil o asoma al abrir hacia el frente.',
      },
      nearEar: {
        label: 'Oreja Cercana (Near / Ear-Left)',
        tip: 'Oreja cercana a cámara en vista 3/4.',
      },
    };
    const ov = q3Overrides[slot as HeadSlotId];
    if (ov) return { ...ov, isCustom: false };
  }

  if (slot in HEAD_SLOT_META) {
    const m = HEAD_SLOT_META[slot as HeadSlotId];
    return { label: m.label, tip: m.tip, isCustom: false };
  }
  if (slot in BODY_SLOT_META) {
    const m = BODY_SLOT_META[slot as BodySlotId];
    return { label: m.label, tip: m.tip, isCustom: false };
  }
  const found = customSlots?.find((c) => c.id === slot);
  if (found) {
    return {
      label: found.label,
      tip: `Slot personalizado adjunto a «${found.parentSlotId}» (${found.axisGroup === 'head' ? 'sigue cabeza' : 'sigue cuerpo'}). Calíbralo en Pose −1, 0 y +1 según la vista.`,
      isCustom: true,
    };
  }
  return {
    label: slot,
    tip: 'Capa personalizada del rig.',
    isCustom: true,
  };
}


