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
    title: '1. Base Compartida (Shared/) · Herencia universal para todo el cuerpo',
    summary:
      'Las piezas reutilizables (torso, cuello, piernas, ojos, cejas, bocas y brazos) viven en Shared/. Si cualquier carpeta de Vista (View-*) omite una pieza, se hereda automáticamente desde Shared/; si la incluye, la reemplaza solo en esa vista.',
    items: [
      {
        path: 'Shared/Torso/[Color, Shadow, Line]',
        tag: 'Shared/Torso',
        purpose: 'Cuerpo base del personaje. Sombra separada para simular giro 2.5D.',
        economyTip: 'Puedes poner un Torso/ propio dentro de View-3Q/, View-Front/, etc. para sobreescribir el de Shared/.',
        matchPrefixes: ['Shared/Torso/Color', 'Shared/Torso/Base', 'Front-View/Torso/Base'],
      },
      {
        path: 'Shared/Neck/[Shirt-Under, Color, Shadow, Line, Shirt-Over]',
        tag: 'Shared/Neck',
        purpose: 'Cuello y cuello de camisa con capas Over/Under separadas.',
        economyTip: 'Si una vista (ej. View-3Q) necesita un cuello distinto, añade Neck/ dentro de esa vista como override.',
        matchPrefixes: ['Shared/Neck/Color', 'Shared/Neck/Base', 'Front-View/3-4-Head/Neck/Base/Color'],
      },
      {
        path: 'Shared/[Legs-Front, Legs-3Q, Legs-Side] (cada una admite [Color, Shadow, Line])',
        tag: 'Piernas Separadas',
        purpose: 'Piernas explícitas para Frontal 0, 3/4 y Perfil 90° (1 pierna visible).',
        economyTip: 'Cualquier carpeta de piernas o extremidad admite subcapas [Color, Shadow, Line] para sombreado vivo.',
        matchPrefixes: ['Shared/Legs-Front', 'Shared/Legs-3Q', 'Shared/Legs-Side', 'Front-View/Legs-Front'],
      },
      {
        path: 'Shared/Eye-Left/<Estado>/[Sclera, Lids, Pupil] (+ Eye-Right opcional)',
        tag: 'Ojos y Simetría',
        purpose: 'Cada estado (Open, Narrowed, Closed...) lleva Sclera, Lids y Pupil dentro.',
        economyTip: 'En View-Front, si falta Eye-Right la herramienta duplica y espeja Eye-Left simétricamente.',
        matchPrefixes: ['Shared/Eye-Left', 'Shared/Eyes-Left', 'Front-View/Left-Side/Eye'],
      },
      {
        path: 'Shared/Brow-Left/<Estado> (+ Brow-Right opcional)',
        tag: 'Cejas Fuera de Ojos',
        purpose: 'Carpeta hermana independiente fuera de Eye-Left / Eye-Right.',
        economyTip: 'Mantener Brow-* fuera de Eye-* permite rotar e inclinar cejas sin mover pupilas ni párpados.',
        matchPrefixes: ['Shared/Brow-Left', 'Shared/Brows-Left', 'Front-View/Left-Side/Eyebrow'],
      },
      {
        path: 'Shared/Mouth/[Resting/<Moods>, Neutral/<A-H>, Angry/<A-H>...]',
        tag: 'Bocas y Lip-Sync',
        purpose: 'Subcarpetas de expresión al hablar (A–H) y estados en reposo.',
        economyTip: 'Con Resting + Neutral A–E ya funciona el lip-sync automático en Escenas.',
        matchPrefixes: ['Shared/Mouth', 'Front-View/Mouth'],
      },
    ],
  },
  {
    id: 'views',
    title: '2. Vistas de Personaje Completo (View-*) · Overrides por ángulo',
    summary:
      'Cada vista (View-Front, View-3Q, View-Side, View-Back-3Q, View-Back-0) define el ángulo completo del personaje. Todo lo que dibujes dentro (Torso/, Neck/, Legs/, Head-Base/, Hair-Over/...) reemplaza a Shared/ en esa vista; cualquier carpeta admite [Color, Shadow, Line].',
    items: [
      {
        path: 'View-Front/[Head-Base, Hair-Over, Middle-Lock, Hair-Under, Ear-Left, Ear-Right?, Nose, Torso?, Neck?, Legs?]',
        tag: 'View-Front (Vista 0)',
        purpose: 'Vista frontal simétrica Left/Right (sin Near/Far).',
        economyTip: 'Si omites Ear-Right, Eye-Right o Brow-Right, se espejan desde Left. También acepta Head-Front/.',
        matchPrefixes: ['View-Front/Head-Base', 'Head-Front/Head-Base', 'Front-View/0-Head/Head-Front/Head-Base'],
      },
      {
        path: 'View-3Q/[Head-Base, Hair-Over, Middle-Lock, Hair-Under, Ear-Left, Ear-Right, Nose, Eye-Right?, Torso?, Neck?, Legs?]',
        tag: 'View-3Q (Vista 3/4)',
        purpose: 'Vista 3/4 donde Left = Cercano (Near) y Right = Lejano (Far).',
        economyTip: 'Al usar Espejo Horizontal en Estudio, Near y Far se invierten dinámicamente. También acepta Head-3Q/.',
        matchPrefixes: ['View-3Q/Head-Base', 'Head-3Q/Head-Base', 'Front-View/3-4-Head/Front-Head/Head-Base'],
      },
      {
        path: 'View-Side/[Head-Base, Hair-Over, Middle-Lock, Hair-Under, Ear-Side, Eye-Side?, Brow-Side?, Nose-Side, Mouth-Side?, Legs?]',
        tag: 'View-Side (Perfil 90°)',
        purpose: 'Regla estricta de perfil: 1 único ojo, 1 ceja, 1 oreja, 1 nariz, 1 boca y piernas laterales.',
        economyTip: 'Usa Shared/Legs-Side o dibuja View-Side/Legs directamente para esa vista de 90°.',
        matchPrefixes: ['View-Side/Head-Base', 'Head-Side/Head-Base', 'Front-View/Profile-Head/Front-Head/Head-Base'],
      },
      {
        path: 'View-Back-3Q/[Head-Base, Hair-Over, Hair-Under, Ear-Left, Torso?, Neck?, Legs?]',
        tag: 'View-Back-3Q (Espalda 3/4)',
        purpose: 'Sin ojos, sin cejas, sin nariz y sin boca; 1 oreja visible y nuca sobre el cuello.',
        economyTip: 'Los rasgos faciales se ocultan y el orden Z coloca la nuca y el cabello por encima del cuello.',
        matchPrefixes: ['View-Back-3Q/Head-Base', 'Head-Back-3Q/Head-Base', 'Front-View/3-4-Back-Head/Head-Back/Head-Base'],
      },
      {
        path: 'View-Back-0/[Head-Base, Hair-Over, Hair-Under, Ear-Left, Ear-Right, Torso?, Neck?, Legs?]',
        tag: 'View-Back-0 (Espalda 0)',
        purpose: 'Espalda completa simétrica sin rostro y ambas orejas visibles.',
        economyTip: 'Si Shared/Torso no sirve de espaldas, añade View-Back-0/Torso/[Color, Shadow, Line].',
        matchPrefixes: ['View-Back-0/Head-Base', 'Head-Back-0/Head-Base', 'Front-View/0-Back-Head/Head-Back/Head-Base'],
      },
    ],
  },
  {
    id: 'expressive',
    title: '3. Brazos, Manos, Tripletes [Color/Shadow/Line] y Extras',
    summary:
      'Convención Rol + Lado + Profundidad (Over/Under). Cualquier carpeta de componente en Shared/ o View-* puede dividirse en subcapas Color, Shadow y Line.',
    items: [
      {
        path: 'Shared/Arm-Left-Over & Arm-Left-Under (+ Arm-Right-Over / Arm-Right-Under)',
        tag: 'Brazos Over / Under',
        purpose: 'Poses intercambiables delante (Over) y detrás (Under) del torso.',
        economyTip: 'Cada pose puede ser una capa plana o una subcarpeta con [Color, Shadow, Line].',
        matchPrefixes: ['Shared/Arm-Left-Over', 'Shared/Arm-Right-Over', 'Front-View/Left-Arm-Front'],
      },
      {
        path: 'Shared/Arm-Left-Split/[Upper-Arm, Forearm, Hands/*] (+ Arm-Right-Split)',
        tag: 'Brazo Articulado + Manos',
        purpose: 'Brazos divididos con rotación de antebrazo y manos separadas (opcional).',
        economyTip: 'Si no necesitas manos intercambiables, omite Hands/.',
        matchPrefixes: ['Shared/Arm-Left-Split/Upper-Arm', 'Front-View/Left-Arm-Split/Upper-Arm'],
      },
      {
        path: 'Cualquier carpeta/[Color, Shadow, Line]',
        tag: 'Triplete Dinámico C/S/L',
        purpose: 'Aplica sombra recortada (destination-in) con desplazamiento 2.5D y línea nítida encima.',
        economyTip: 'Funciona en Torso, Cuello, Piernas, Cráneo, Cabello, Brazos, Capa y Custom Slots.',
        matchPrefixes: ['Shared/Legs-Front/Color', 'Shared/Legs-3Q/Color', 'View-3Q/Head-Base/Color'],
      },
      {
        path: 'Shared/Reactions & Shared/Secondary',
        tag: 'Reacciones y Secundario',
        purpose: 'Blush, Forehead-Shadow, Sweat-Drop, Anger-Vein, Side-Hair y Cloak.',
        economyTip: 'Cualquier prenda o accesorio adicional puede añadirse como Custom Rig Slot al importar.',
        matchPrefixes: ['Shared/Reactions/Blush', 'Shared/Secondary/Cloak', 'Front-View/Reactions/Blush'],
      },
    ],
  },
];

export function isBlueprintItemDetected(
  item: BlueprintItem,
  bundle: RigAssetBundle
): boolean {
  const paths = Object.keys(bundle.rawLayers);
  return item.matchPrefixes.some((pfx) => {
    if (pfx.endsWith('/')) {
      return paths.some((p) => p.startsWith(pfx));
    }
    return Boolean(bundle.rawLayers[pfx]) || paths.some((p) => p.startsWith(`${pfx}/`));
  });
}

export function buildPsdFolderChecklistText(): string {
  return `GUÍA OFICIAL DE ESTRUCTURA .PSD — PERSONAJE COMPLETO (View-* + Shared/)
═══════════════════════════════════════════════════════════════════════════════
Reglas clave del estándar de Rigging:
• Las vistas son de CUERPO COMPLETO: View-Front, View-3Q, View-Side, View-Back-3Q, View-Back-0 (también acepta alias Head-*).
• Herencia Universal: todo lo que falte en una View-* se hereda automáticamente de Shared/. Si pones Torso/, Neck/ o Legs/ dentro de una View-*, sobreescribe a Shared/ solo en esa vista.
• Triplete [Color, Shadow, Line]: CUALQUIER carpeta (Torso, Neck, Legs, Head-Base, Hair-Over, Arms, Cloak, etc.) puede contener subcapas Color (o Base), Shadow y Line; la sombra se recorta dentro de Color con movimiento 2.5D.
• Cejas (Brow-Left / Brow-Right): SIEMPRE van como carpetas hermanas FUERA de Eye-Left / Eye-Right.
• Dentro de cada ojo: Sclera (o Base), Lids (o Eyelids), Pupil (o Pupils).
• View-Front (0): Simétrica Left/Right; si falta Eye-Right, Brow-Right o Ear-Right se espeja automáticamente desde Left.
• View-3Q (3/4): Left = Cercano (Near) y Right = Lejano (Far). Al voltear el rig se invierten dinámicamente.
• View-Side (90°): 1 único ojo, 1 ceja, 1 oreja, 1 nariz, 1 boca y Legs-Side.
• View-Back-3Q / View-Back-0: Sin rostro; las piernas y torso pueden heredarse o sobreescribirse dentro de cada vista trasera.

Personaje.psd
├── Shared/                         (Base compartida heredada en TODAS las vistas)
│   ├── Torso/ (Color, Shadow, Line)
│   ├── Neck/ (Shirt-Under, Color, Shadow, Line, Shirt-Over)
│   ├── Legs-Front/ (Color, Shadow, Line)  · o capa plana Legs-Front
│   ├── Legs-3Q/ (Color, Shadow, Line)     · o capa plana Legs-3Q
│   ├── Legs-Side/ (Color, Shadow, Line)   · piernas de perfil 90° (1 pierna)
│   ├── Eye-Left/<Estado>/ (Sclera, Lids, Pupil)
│   ├── [OPCIONAL] Eye-Right/<Estado>/ (si falta en View-Front, se espeja Eye-Left)
│   ├── Brow-Left/<Estado>          (FUERA de Eye-Left)
│   ├── [OPCIONAL] Brow-Right/<Estado>
│   ├── Mouth/ (Resting/..., Neutral/[A..H], Smirk/[A..H], Angry/[A..H])
│   ├── Arm-Left-Under/ & Arm-Left-Over/
│   ├── Arm-Right-Under/ & Arm-Right-Over/
│   ├── [OPCIONAL] Arm-Left-Split/ (Upper-Arm, Forearm, Hands/...)
│   ├── [OPCIONAL] Reactions/ (Blush, Forehead-Shadow, Sweat-Drop, Anger-Vein)
│   └── [OPCIONAL] Secondary/ (Side-Hair-Left, Side-Hair-Right, Cloak)
│
├── View-Front/                     (Vista Frontal 0 · Simetría Left/Right)
│   ├── Hair-Under · Head-Base · Hair-Over · Middle-Lock
│   ├── Ear-Left · [OPCIONAL] Ear-Right · Nose
│   └── [OPCIONAL Overrides] Torso/ · Neck/ · Legs/ · Eye-Right/ · Brow-Right/ · Mouth/
│
├── View-3Q/                        (Vista 3/4 · Left=Near, Right=Far)
│   ├── Hair-Under · Head-Base · Hair-Over · Middle-Lock
│   ├── Ear-Left · Ear-Right · Nose
│   └── [OPCIONAL Overrides] Torso/ · Neck/ · Legs/ · Eye-Right/ · Brow-Right/
│
├── [OPCIONAL] View-Side/           (Vista Perfil 90° · 1 ojo, 1 ceja, 1 oreja, 1 nariz, 1 boca)
│   ├── Hair-Under · Head-Base · Hair-Over · Middle-Lock
│   ├── Ear-Side · Eye-Side · Brow-Side · Nose-Side · Mouth-Side
│   └── [OPCIONAL Overrides] Torso/ · Neck/ · Legs/
│
├── [OPCIONAL] View-Back-3Q/        (Vista Espalda 3/4 · Sin rostro)
│   ├── Hair-Under · Head-Base · Hair-Over · Ear-Left
│   └── [OPCIONAL Overrides] Torso/ · Neck/ · Legs/
│
└── [OPCIONAL] View-Back-0/         (Vista Espalda 0 · Sin rostro · 2 orejas)
    ├── Hair-Under · Head-Base · Hair-Over · Ear-Left · Ear-Right
    └── [OPCIONAL Overrides] Torso/ · Neck/ · Legs/`;
}
