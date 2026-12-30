import type {
  BodyKeyMap,
  BodySlotId,
  ExpressionState,
  FaceClusterDeformer,
  HeadAngle,
  HeadAxisKeySet,
  HeadKeyMap,
  HeadSlotId,
  KeyExtreme,
  LayerKeyTransform,
  Pivot9,
  RigDefinition,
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
  legRight: {
    label: 'Pierna Derecha (Personaje)',
    tip: 'Pierna derecha separada (solo si el PSD contiene piernas divididas); permite paralaje, escorzo y rotación espejada.',
  },
  legLeft: {
    label: 'Pierna Izquierda (Personaje)',
    tip: 'Pierna izquierda separada (solo si el PSD contiene piernas divididas); permite paralaje, escorzo y rotación espejada.',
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
    backHair: k(0, 0, 1, 1, 0, 'bottom-center'),
    farEar: k(0, 0, 1, 1, 0, 'middle-right'),
    headBase: k(0, 0, 1, 1, 0, 'bottom-center'),
    frontHair: k(0, 0, 1, 1, 0, 'top-center'),
    middleLock: k(0, 0),
    nearEar: k(0, 0, 1, 1, 0, 'middle-left'),
    faceGroup: k(0, 0),
    mole: k(0, 0),
    faceHair: k(0, 0),
    nose: k(0, 0, 1, 1, 0, 'top-center'),
    farEye: k(0, 0),
    nearEye: k(0, 0),
    farBrow: k(0, 0),
    nearBrow: k(0, 0),
    sideHairRight: k(0, 0),
    sideHairLeft: k(0, 0),
    blush: k(0, 0),
    foreheadShadow: k(0, 0, 1, 1, 0, 'top-center'),
    sweatDrop: k(0, 0),
    angerVein: k(0, 0),
    neck: k(0, 0, 1, 1, 0, 'bottom-center'),
    neckShadow: k(0, 0, 1, 1, 0, 'top-center'),
  };
}

export function neutralBodyMap(): BodyKeyMap {
  return {
    torso: k(0, 0, 1, 1, 0, 'bottom-center'),
    torsoShadow: k(0, 0, 1, 1, 0, 'bottom-center'),
    armRight: k(0, 0, 1, 1, 0, 'top-right'),
    armLeft: k(0, 0, 1, 1, 0, 'top-left'),
    legs: k(0, 0, 1, 1, 0, 'top-center'),
    legRight: k(0, 0, 1, 1, 0, 'top-center'),
    legLeft: k(0, 0, 1, 1, 0, 'top-center'),
    neckBody: k(0, 0, 1, 1, 0, 'bottom-center'),
    shirtBack: k(0, 0, 1, 1, 0, 'bottom-center'),
    cloak: k(0, 0, 1, 1, 0, 'top-center'),
  };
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

export const DEFAULT_EXPRESSION: ExpressionState = {
  ang: 'q3',
  view: 'bust',
  yaw: 0,
  pitch: 0,
  bodyTurn: 0,
  bodyPitch: 0,
  bodyPitchFollowHead: false,
  headRoll: 0,
  bodyRoll: 0,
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

export function resolveEffectiveBrowPivot(
  rigDef?: Pick<RigDefinition, 'facialRigRules'> | null,
  expr?: Pick<ExpressionState, 'bpivot'> | null
): 'center' | 'inner' {
  return rigDef?.facialRigRules?.browPivot ?? expr?.bpivot ?? 'center';
}

export function resolveEffectiveClipPupils(
  rigDef?: Pick<RigDefinition, 'facialRigRules'> | null,
  expr?: Pick<ExpressionState, 'clip'> | null
): boolean {
  return rigDef?.facialRigRules?.clipPupils ?? expr?.clip ?? true;
}

export function resolveEffectiveShadowFollow(
  rigDef?: Pick<RigDefinition, 'shadowRigRules'> | null,
  expr?: Pick<ExpressionState, 'shadowFollow'> | null
): boolean {
  return rigDef?.shadowRigRules?.neckShadowFollowHead ?? expr?.shadowFollow ?? true;
}

export function resolveEffectiveTorsoShadowOffsetX(
  rigDef?: Pick<RigDefinition, 'shadowRigRules'> | null,
  expr?: Pick<ExpressionState, 'tsh'> | null,
  ang?: HeadAngle | null
): number | null {
  const byView = ang ? rigDef?.shadowRigRules?.torsoShadowOffsetXByView?.[ang] : undefined;
  const manual =
    byView !== undefined
      ? byView
      : rigDef?.shadowRigRules?.torsoShadowOffsetX;
  const animTsh =
    typeof expr?.tsh === 'number' && Number.isFinite(expr.tsh) ? expr.tsh : null;
  if (typeof manual === 'number' && Number.isFinite(manual)) {
    return manual + (animTsh ?? 0);
  }
  return animTsh;
}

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
    'Closed-Lower-Lip',
    'Open-Jaw-Drop',
    'Wide-Open-Jaw-Drop',
    'Tongue-Out',
  ] as const,
  letters: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const,
  sounds: {
    A: 'm b p (labios cerrados)',
    B: 'd t s z c k g n r j ch y ñ ll i',
    C: 'e',
    D: 'a',
    E: 'o',
    F: 'u',
    G: 'f v (labio inferior bajo dientes)',
    H: 'l',
  } as Record<string, string>,
  pupilOptions: [
    ['auto', 'Propia del párpado'],
    ['Pupils', 'Normal'],
    ['Narrow-Pupils', 'Estrecha (tensión / impacto)'],
    ['Wide-Pupils', 'Amplia (sorpresa)'],
  ] as const,
  pupilSrc: {
    Pupils: 'Open',
    'Narrow-Pupils': 'Narrowed',
    'Wide-Pupils': 'Wide-Open',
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
    full: { x: 0, y: 80, w: 2048, h: 1968, label: 'Completo' },
    bust: { x: 205, y: 120, w: 1638, h: 1350, label: 'Busto' },
    face: { x: 700, y: 205, w: 648, h: 648, label: 'Cara' },
    head: { x: 640, y: 145, w: 768, h: 768, label: 'Cabeza' },
  },
  headPivot: { x: 1024, y: 696 },
  neckPivot: { x: 1024, y: 860 },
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
  return name;
}

export const STANDARD_CANVAS_SIZE = 2048;

export function computeProportionalPivots(canvasWidth: number, canvasHeight: number) {
  const cx = Math.round(canvasWidth / 2);
  return {
    headPivot: { x: cx, y: Math.round(canvasHeight * 0.34) },
    neckPivot: { x: cx, y: Math.round(canvasHeight * 0.42) },
    bodySquashPivot: { x: cx, y: Math.round(canvasHeight * 0.9) },
  };
}

export function computeProportionalViews(canvasWidth: number, canvasHeight: number) {
  return {
    full: {
      x: 0,
      y: Math.round(canvasHeight * 0.04),
      w: canvasWidth,
      h: Math.round(canvasHeight * 0.96),
      label: 'Completo',
    },
    bust: {
      x: Math.round(canvasWidth * 0.1),
      y: Math.round(canvasHeight * 0.06),
      w: Math.round(canvasWidth * 0.8),
      h: Math.round(canvasHeight * 0.66),
      label: 'Busto',
    },
    face: {
      x: Math.round(canvasWidth * 0.34),
      y: Math.round(canvasHeight * 0.1),
      w: Math.round(canvasWidth * 0.32),
      h: Math.round(canvasHeight * 0.32),
      label: 'Cara',
    },
    head: {
      x: Math.round(canvasWidth * 0.31),
      y: Math.round(canvasHeight * 0.07),
      w: Math.round(canvasWidth * 0.38),
      h: Math.round(canvasHeight * 0.38),
      label: 'Cabeza',
    },
  };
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

export function getBodyPitchKeys(
  profile: RigPoseProfile,
  ang: HeadAngle
): NonNullable<RigPoseProfile['bodyPitch']> {
  return (
    profile.bodyPitchByView?.[ang] ||
    profile.bodyPitch || {
      minus1: neutralBodyMap(),
      zero: neutralBodyMap(),
      plus1: neutralBodyMap(),
    }
  );
}

/** Natural coupling fraction when bodyPitchFollowHead is enabled */
export const BODY_PITCH_FOLLOW_HEAD_FACTOR = 0.42;

export function resolveEffectiveBodyPitch(
  expr: Pick<ExpressionState, 'bodyPitch' | 'bodyPitchFollowHead' | 'pitch'>
): number {
  const manual = expr.bodyPitch ?? 0;
  const follow = expr.bodyPitchFollowHead ? (expr.pitch || 0) * BODY_PITCH_FOLLOW_HEAD_FACTOR : 0;
  return Math.max(-1, Math.min(1, manual + follow));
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
        tip: 'Ojo derecho anatómico en vista frontal. Si solo existe el izquierdo, se espeja automáticamente como capa independiente.',
      },
      nearEye: {
        label: 'Ojo Izquierdo (Eye-Left)',
        tip: 'Ojo izquierdo anatómico en vista frontal. Si solo existe el derecho, se espeja automáticamente como capa independiente.',
      },
      farBrow: {
        label: 'Ceja Derecha (Brow-Right)',
        tip: 'Ceja derecha en vista frontal. Si solo existe la izquierda, se espeja automáticamente como capa independiente.',
      },
      nearBrow: {
        label: 'Ceja Izquierda (Brow-Left)',
        tip: 'Ceja izquierda en vista frontal. Si solo existe la derecha, se espeja automáticamente como capa independiente.',
      },
      farEar: {
        label: 'Oreja Derecha (Ear-Right)',
        tip: 'Oreja derecha simétrica en vista frontal. Si solo existe la izquierda, se espeja automáticamente.',
      },
      nearEar: {
        label: 'Oreja Izquierda (Ear-Left)',
        tip: 'Oreja izquierda en vista frontal. Si solo existe la derecha, se espeja automáticamente.',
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

export const NEUTRAL_FACE_CLUSTER: Required<FaceClusterDeformer> = {
  dx: 0,
  dy: 0,
  scaleX: 1,
  scaleY: 1,
};

export function normalizeFaceCluster(
  raw?: FaceClusterDeformer | null
): Required<FaceClusterDeformer> {
  return {
    dx: typeof raw?.dx === 'number' && Number.isFinite(raw.dx) ? raw.dx : 0,
    dy: typeof raw?.dy === 'number' && Number.isFinite(raw.dy) ? raw.dy : 0,
    scaleX: typeof raw?.scaleX === 'number' && Number.isFinite(raw.scaleX) ? raw.scaleX : 1,
    scaleY: typeof raw?.scaleY === 'number' && Number.isFinite(raw.scaleY) ? raw.scaleY : 1,
  };
}

export function getFaceClusterDeformer(
  axisKeys: HeadAxisKeySet | undefined,
  extreme: KeyExtreme
): Required<FaceClusterDeformer> {
  if (!axisKeys || extreme === 'zero') return { ...NEUTRAL_FACE_CLUSTER };
  return normalizeFaceCluster(axisKeys.faceCluster?.[extreme]);
}

const HEAD_AXIS_MAP_KEYS: Array<
  | 'head3qYaw'
  | 'head3qPitch'
  | 'headFrontYaw'
  | 'headFrontPitch'
  | 'headProfileYaw'
  | 'headProfilePitch'
  | 'headBack34Yaw'
  | 'headBack34Pitch'
  | 'headBack0Yaw'
  | 'headBack0Pitch'
> = [
  'head3qYaw',
  'head3qPitch',
  'headFrontYaw',
  'headFrontPitch',
  'headProfileYaw',
  'headProfilePitch',
  'headBack34Yaw',
  'headBack34Pitch',
  'headBack0Yaw',
  'headBack0Pitch',
];

function isStaleMoleOffset(
  mole: LayerKeyTransform,
  faceGroup?: LayerKeyTransform
): boolean {
  const hasOffset =
    Math.abs(mole.dx) > 1e-4 ||
    Math.abs(mole.dy) > 1e-4 ||
    Math.abs(mole.scaleX - 1) > 1e-4 ||
    Math.abs(mole.scaleY - 1) > 1e-4;
  if (!hasOffset) return false;
  // Auto-rigged legacy offset (not manually edited in Piece mode)
  if (!mole.editedManually) return true;
  // Legacy unified `face` group edit copied dx/dy/scale onto mole alongside faceGroup
  if (faceGroup) {
    const dupDx =
      Math.abs(mole.dx) > 1e-4 &&
      Math.abs(faceGroup.dx) > 1e-4 &&
      Math.sign(mole.dx) === Math.sign(faceGroup.dx) &&
      Math.abs(mole.dx - faceGroup.dx) <= Math.max(4, Math.abs(faceGroup.dx) * 0.45);
    const dupDy =
      Math.abs(mole.dy) > 1e-4 &&
      Math.abs(faceGroup.dy) > 1e-4 &&
      Math.sign(mole.dy) === Math.sign(faceGroup.dy) &&
      Math.abs(mole.dy - faceGroup.dy) <= Math.max(4, Math.abs(faceGroup.dy) * 0.45);
    const dupScale =
      (Math.abs(mole.scaleX - 1) > 0.005 && Math.abs(mole.scaleX - faceGroup.scaleX) < 0.08) ||
      (Math.abs(mole.scaleY - 1) > 0.005 && Math.abs(mole.scaleY - faceGroup.scaleY) < 0.08);
    if (dupDx || dupDy || dupScale) return true;
  }
  return false;
}

/**
 * Cleans stale pre-hierarchy `mole` double-offsets from saved profiles while
 * preserving intentional single-piece tweaks and returning the original profile
 * reference when no changes are needed.
 */
export function sanitizeStaleMoleOffsetsInProfile(profile: RigPoseProfile): RigPoseProfile {
  let changed = false;
  const next: RigPoseProfile = { ...profile };

  for (const mapKey of HEAD_AXIS_MAP_KEYS) {
    const axisSet = profile[mapKey];
    if (!axisSet) continue;
    let axisChanged = false;
    const nextAxisSet: HeadAxisKeySet = { ...axisSet };
    for (const ext of ['minus1', 'plus1'] as const) {
      const extMap = axisSet[ext];
      const mole = extMap?.mole;
      if (!mole) continue;
      if (isStaleMoleOffset(mole, extMap.faceGroup)) {
        axisChanged = true;
        changed = true;
        nextAxisSet[ext] = {
          ...extMap,
          mole: {
            ...mole,
            dx: 0,
            dy: 0,
            scaleX: 1,
            scaleY: 1,
            rotation: 0,
            editedManually: false,
          },
        };
      }
    }
    if (axisChanged) {
      next[mapKey] = nextAxisSet;
    }
  }

  return changed ? next : profile;
}
