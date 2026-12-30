import type { RigAssetBundle } from '../types/rig';

export interface BlueprintItem {
  path: string;
  tag: string;
  purpose: string;
  economyTip: string;
  matchPrefixes: string[];
}

export interface BlueprintTier {
  id: 'essential' | 'views' | 'expressive';
  title: string;
  summary: string;
  items: BlueprintItem[];
}

export const PSD_BLUEPRINT_TIERS: BlueprintTier[] = [
  {
    id: 'essential',
    title: '1. Base Compartida (Shared/) · Contrato oficial único (2048×2048)',
    summary:
      'En Shared/ van SOLO las piezas reutilizables entre vistas (torso, cuello, ojos, cejas, bocas A–H, brazos, rasgos faciales). Las piezas exclusivas de un ángulo van dentro de su View-*.',
    items: [
      {
        path: 'Shared/Torso/[Color, Shadow, Line]',
        tag: 'Shared/Torso',
        purpose: 'Cuerpo base del personaje. Sombra separada para simular giro 2.5D.',
        economyTip: 'Puedes añadir un Torso/ propio dentro de View-3Q/, View-Front/, etc. para sobreescribir Shared/.',
        matchPrefixes: ['Shared/Torso/Color', 'Shared/Torso/Line', 'Shared/Torso'],
      },
      {
        path: 'Shared/Neck/Base/[Color, Shadow, Line] + Shared/Neck/Shirt/[Under, Over]',
        tag: 'Shared/Neck (Base + Shirt)',
        purpose: 'Cuello base (C·S·L) y cuello de camisa (Over/Under) separados en subgrupos claros.',
        economyTip: 'Si una vista necesita un cuello distinto, añade Neck/Base o Neck/Shirt dentro de esa vista como override.',
        matchPrefixes: ['Shared/Neck/Base', 'Shared/Neck/Shirt'],
      },
      {
        path: 'View-Front/Legs-Front · View-3Q/Legs-3Q · View-Side/Legs-Side',
        tag: 'Piernas por Vista',
        purpose: 'Cada vista define sus piernas según la perspectiva del ángulo.',
        economyTip: 'Si deseas compartir unas piernas simples, puedes marcarlas como "Compartir" en el importador.',
        matchPrefixes: ['View-Front/Legs-Front', 'View-3Q/Legs-3Q', 'View-Side/Legs-Side', 'Shared/Legs'],
      },
      {
        path: 'Shared/Eye-Left/<Estado>/[Sclera, Pupil, Narrow-Pupils, Wide-Pupils, Lids]',
        tag: 'Ojos y Pupilas Estándar',
        purpose: 'Cada estado lleva Sclera, Lids y Pupil (opcionalmente Narrow-Pupils / Wide-Pupils para énfasis).',
        economyTip: 'En View-Front, si solo existe un ojo, puedes marcar "Espejar" para generar automáticamente el opuesto.',
        matchPrefixes: ['Shared/Eye-Left', 'Shared/Eye-Right'],
      },
      {
        path: 'Shared/Brow-Left/<Estado> (+ Brow-Right)',
        tag: 'Cejas Independientes',
        purpose: 'Carpeta hermana fuera de Eye-Left / Eye-Right para inclinar y subir cejas libremente.',
        economyTip: 'Estados estándar: Neutral, Raised, Upward, Downward, Furrowed, Furrowed-Frown.',
        matchPrefixes: ['Shared/Brow-Left', 'Shared/Brow-Right'],
      },
      {
        path: 'Shared/Mouth/[Resting/<Formas>, Neutral/<A-H>, Smirk/<A-H>, Teeth/<A-H>, Wide-Open/<A-H>, Downward/<A-H>]',
        tag: 'Bocas con Paridad A–H',
        purpose: 'Todos los mouth charts deben incluir las 8 letras A–H para evitar mezclas o saltos silenciosos.',
        economyTip: 'Guía rápida: A (m/b/p), B (consonantes/i), C (e), D (a), E (o), F (u), G (f/v), H (l).',
        matchPrefixes: ['Shared/Mouth'],
      },
    ],
  },
  {
    id: 'views',
    title: '2. Vistas de Personaje Completo (View-*) · Overrides por ángulo',
    summary:
      'Cada vista oficial (View-Front, View-3Q, View-Side, View-Back-3Q, View-Back-0) define el ángulo completo. Cualquier carpeta admite tripletes [Color, Shadow, Line].',
    items: [
      {
        path: 'View-Front/[Head-Base, Hair-Over, Middle-Lock, Hair-Under, Ear-Left, Ear-Right, Nose]',
        tag: 'View-Front (Vista 0)',
        purpose: 'Vista frontal simétrica usando exclusivamente Left / Right.',
        economyTip: 'Si tu PSD trae solo un lado, usa el botón "Espejar" en el importador.',
        matchPrefixes: ['View-Front/Head-Base'],
      },
      {
        path: 'View-3Q/[Head-Base, Hair-Over, Middle-Lock, Hair-Under, Ear-Near, Ear-Far, Nose, Eye-Near, Eye-Far, Brow-Near, Brow-Far]',
        tag: 'View-3Q (Vista 3/4)',
        purpose: 'Perspectiva relativa a cámara usando exclusivamente Near / Far.',
        economyTip: 'Al usar Espejo Horizontal en Estudio, Near y Far se invierten respecto a cámara.',
        matchPrefixes: ['View-3Q/Head-Base'],
      },
      {
        path: 'View-Side/[Head-Base, Hair-Over, Middle-Lock, Hair-Under, Ear-Side, Eye-Side/<Estados>, Brow-Side/<Estados>, Mouth-Side/[Resting, Neutral/A-H], Nose-Side]',
        tag: 'View-Side Completo (Perfil 90°)',
        purpose: 'Perfil completo con estados de ojo, ceja y boca A–H (no capas planas).',
        economyTip: 'Permite actuaciones y lip-sync reales de perfil al mismo nivel que Frente y 3/4.',
        matchPrefixes: ['View-Side/Head-Base', 'View-Side/Eye-Side', 'View-Side/Mouth-Side'],
      },
      {
        path: 'View-Back-3Q/[Head-Base, Hair-Over, Hair-Under, Ear-Near]',
        tag: 'View-Back-3Q (Espalda 3/4)',
        purpose: 'Vista trasera sin rostro; solo nuca, cabello y oreja cercana.',
        economyTip: 'Añade Torso/ o Neck/ dentro si el de Shared/ no funciona de espaldas.',
        matchPrefixes: ['View-Back-3Q/Head-Base'],
      },
      {
        path: 'View-Back-0/[Head-Base, Hair-Over, Hair-Under, Ear-Left, Ear-Right]',
        tag: 'View-Back-0 (Espalda 0)',
        purpose: 'Espalda simétrica completa sin rostro y ambas orejas visibles.',
        economyTip: 'Añade View-Back-0/Torso/[Color, Shadow, Line] para espalda detallada.',
        matchPrefixes: ['View-Back-0/Head-Base'],
      },
    ],
  },
  {
    id: 'expressive',
    title: '3. Brazos, Tripletes [Color/Shadow/Line] y Extras',
    summary:
      'Convención oficial única: Rol + Lado + Profundidad (Over/Under). Orden inferior→superior: Color → Shadow → Line.',
    items: [
      {
        path: 'Shared/Arm-{Left|Right}-{Over|Under}/[Full/*, Upper-Arm/*, Forearm/*, Hands/*]',
        tag: 'Brazos Over / Under',
        purpose: 'Full/ para brazo de 1 pieza o Upper-Arm/ + Forearm/ + Hands/ para brazo articulado.',
        economyTip: 'Usa siempre Over / Under (no sufijos locales ni nombres libres).',
        matchPrefixes: [
          'Shared/Arm-Left-Over',
          'Shared/Arm-Right-Over',
          'Shared/Arm-Left-Under',
          'Shared/Arm-Right-Under',
        ],
      },
      {
        path: 'Shared/Facial-Features/[Mole, Face-Hair, Scars]',
        tag: 'Rasgos Faciales',
        purpose: 'Lunar, vello facial, cicatrices y marcas separadas de Boca y Cabello.',
        economyTip: 'Admite override por vista dentro de View-Front/ o View-3Q/.',
        matchPrefixes: ['Shared/Facial-Features'],
      },
      {
        path: 'Shared/Reactions/[Blush, Forehead-Shadow, Sweat-Drop, Anger-Vein]',
        tag: 'Reacciones',
        purpose: 'Capas expresivas opcionales activadas por gestos o dirección.',
        economyTip: 'Si alguna falta, se omite de forma limpia.',
        matchPrefixes: ['Shared/Reactions'],
      },
      {
        path: 'Shared/Secondary/[Cloak, Side-Hair-Left, Side-Hair-Right]',
        tag: 'Secundario',
        purpose: 'Prendas o mechones con física secundaria / retraso.',
        economyTip: 'Accesorios extra pueden añadirse como Custom Rig Slots en el importador.',
        matchPrefixes: ['Shared/Secondary'],
      },
    ],
  },
];

export function isBlueprintItemDetected(
  item: BlueprintItem,
  bundle: RigAssetBundle
): boolean {
  const rawKeys = Object.keys(bundle.rawLayers);
  return item.matchPrefixes.some((prefix) => {
    const pLow = prefix.toLowerCase();
    return rawKeys.some((k) => {
      const kLow = k.toLowerCase();
      return kLow === pLow || kLow.startsWith(`${pLow}/`);
    });
  });
}

export function buildPsdFolderChecklistText(): string {
  return `ESTÁNDAR OFICIAL PSD — RIG STUDIO 2D (LIENZO 2048×2048 px)

Reglas esenciales:
• Lienzo recomendado: 2048 × 2048 px, perfil sRGB, margen de seguridad del 5%.
• Tripletes de acabado (orden inferior→superior en Photoshop): Color → Shadow → Line. Una sombra independiente superpuesta (p. ej. Forehead-Shadow) NO es un canal C·S·L.
• Perspectiva anatómica Left / Right: siempre respecto al PERSONAJE, no al espectador. En View-Front, Left queda a la derecha de tu pantalla y Right a la izquierda.
• Planos Front / Mid / Back y Over / Under:
  - Cabello en 3 planos: Hair-Under (detrás), Middle-Lock (mechón medio), Hair-Over (delante).
  - Apilado físico fijo (no cambia al espejar): Over / Under (Arm-Left-Over, Neck/Shirt/Under).
  - Piezas personalizadas agrupables automáticamente: Nombre-Front / Nombre-Mid / Nombre-Back.
• Perspectiva en 3/4 (sí se invierte al espejar): Near / Far (Eye-Near/Far, Brow-Near/Far, Ear-Near/Far).
• Anclas invisibles Ref-* dentro de View-* (su centro recoloca grupos Shared/ o pivotes sin dibujarse):
  - Posición: Ref-Mouth, Ref-Nose, Ref-Mole, Ref-Face-Hair, Ref-Eye-Near/Far, Ref-Brow-Near/Far (o Ref-Shared-*).
  - Pivotes por vista: Ref-Pivot-Head, Ref-Pivot-Neck, Ref-Pivot-Body.
• Paridad de lip-sync obligatoria: TODOS los mouth charts (Neutral, Smirk, Teeth, Wide-Open, Downward) y View-Side/Mouth-Side/Neutral deben incluir las 8 letras A–H:
  - A: m, b, p (labios cerrados) · B: d, t, s, z, c, k, g, n, r, i (dientes cercanos)
  - C: e · D: a · E: o · F: u · G: f, v · H: l (lengua visible)
• Ojos y pupilas estándar: Sclera, Pupil (normal), Narrow-Pupils, Wide-Pupils, Lids; parpadeo en Softly-Closed / Closed.

Estructura de carpetas:
Shared/
  Torso/[Color, Shadow, Line]
  Neck/
    Base/[Color, Shadow, Line]
    Shirt/[Under, Over]
  Legs/Left, Legs/Right (opcional si separas piernas; si no, Legs-* por vista)
  Mouth/
    Resting/[Neutral, Smirk, Smile-Teeth, Downward-Smile, Downturned-Lips, Open-Jaw-Drop, Wide-Open-Jaw-Drop]
    Neutral/[A..H], Smirk/[A..H], Teeth/[A..H], Wide-Open/[A..H], Downward/[A..H]
  Eye-Left/<Estado>/[Sclera, Pupil, Narrow-Pupils, Wide-Pupils, Lids]
  Eye-Right/<Estado>/[Sclera, Pupil, Narrow-Pupils, Wide-Pupils, Lids]
  Brow-Left/[Neutral, Raised, Upward, Downward, Furrowed, Furrowed-Frown]
  Brow-Right/[Neutral, Raised, Upward, Downward, Furrowed, Furrowed-Frown]
  Arm-{Left|Right}-{Over|Under}/[Full/*, Upper-Arm/*, Forearm/*, Hands/*]
  Facial-Features/[Mole, Face-Hair, Scars]
  Reactions/[Blush, Forehead-Shadow, Sweat-Drop, Anger-Vein]
  Secondary/[Cloak, Side-Hair-Left, Side-Hair-Right]

View-Front/
  Legs-Front/[Color, Shadow, Line] (o Legs/Left + Legs/Right)
  Head-Base/[Color, Shadow, Line]
  Hair-Under, Hair-Over, Middle-Lock, Ear-Left, Ear-Right, Nose
  Ref-Pivot-Head, Ref-Pivot-Neck, Ref-Pivot-Body (opcionales)

View-3Q/
  Legs-3Q/[Color, Shadow, Line]
  Head-Base/[Color, Shadow, Line]
  Hair-Under, Hair-Over, Middle-Lock, Ear-Near, Ear-Far, Nose
  Eye-Near/<Estados>, Eye-Far/<Estados>, Brow-Near/<Estados>, Brow-Far/<Estados>
  Ref-Mouth, Ref-Eye-Near, Ref-Eye-Far, Ref-Pivot-Head (opcionales si hereda Shared/)

View-Side/
  Legs-Side/[Color, Shadow, Line]
  Head-Base/[Color, Shadow, Line]
  Hair-Under, Hair-Over, Middle-Lock, Ear-Side, Nose-Side
  Eye-Side/<Estados>, Brow-Side/<Estados>, Mouth-Side/[Resting/*, Neutral/A-H]

View-Back-3Q/
  Legs-Back-3Q (opcional), Head-Base/[Color, Shadow, Line], Hair-Under, Hair-Over, Ear-Near

View-Back-0/
  Legs-Back-0 (opcional), Head-Base/[Color, Shadow, Line], Hair-Under, Hair-Over, Ear-Left, Ear-Right`;
}
