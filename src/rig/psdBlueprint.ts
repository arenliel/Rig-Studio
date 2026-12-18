import type { RigAssetBundle } from '../types/rig';

export interface BlueprintItem {
  path: string;
  tag: string;
  purpose: string;
  economyTip: string;
  matchPrefixes: string[];
}

export interface BlueprintTier {
  id: 'essential' | 'expressive' | 'turnaround';
  title: string;
  summary: string;
  items: BlueprintItem[];
}

export const PSD_BLUEPRINT_TIERS: BlueprintTier[] = [
  {
    id: 'essential',
    title: 'Nivel 1 · Rig Base Económico (Lo estrictamente necesario)',
    summary:
      'La estructura actual de Aren. Permite cabeza 3/4 y Frontal 0 con giros cilíndricos (−1/0/+1), lip-sync completo y 3 poses de brazo.',
    items: [
      {
        path: 'Front-View/3-4-Head/Front-Head/Head-Base',
        tag: 'Head-Base',
        purpose: 'Silueta base del cráneo y mandíbula sin rasgos encima.',
        economyTip: 'Permite encoger el cráneo independientemente de nariz y ojos al girar.',
        matchPrefixes: ['Front-View/3-4-Head/Front-Head/Head-Base'],
      },
      {
        path: 'Front-View/3-4-Head/Front-Head/Front-Hair · Middle-Lock',
        tag: 'Front-Hair / Middle-Lock',
        purpose: 'Flequillo y mechón saliente delantero.',
        economyTip: 'El mechón central separado multiplica el paralaje 3D sin redibujar cabello.',
        matchPrefixes: ['Front-View/3-4-Head/Front-Head/Front-Hair'],
      },
      {
        path: 'Front-View/3-4-Head/Back-Head',
        tag: 'Back-Head',
        purpose: 'Masa trasera del cabello detrás del cuello y torso.',
        economyTip: 'Se mueve en dirección contraria al rostro al girar y simula profundidad.',
        matchPrefixes: ['Front-View/3-4-Head/Back-Head'],
      },
      {
        path: 'Front-View/0-Head/Head-Front/[Right-Ear, Left-Ear, Head-Base]',
        tag: 'Orden en Frontal 0',
        purpose: 'El orden en el grupo define automáticamente si las orejas van delante o detrás.',
        economyTip: 'Si bajas Right-Ear / Left-Ear debajo de Head-Base en Photoshop, la app lo respeta al instante.',
        matchPrefixes: ['Front-View/0-Head/Head-Front/Head-Base'],
      },
      {
        path: 'Front-View/Torso/[Base, Shadow, Line]',
        tag: 'Torso',
        purpose: 'Sombra separada recortada dentro de Base.',
        economyTip: 'Desplazar solo la sombra X gira visualmente el pecho sin dibujar otro torso.',
        matchPrefixes: ['Front-View/Torso/Base'],
      },
    ],
  },
  {
    id: 'expressive',
    title: 'Nivel 2 · Expresividad y Economía de Brazos (Recomendado Studio Bind/Trigger)',
    summary:
      'Con solo 1 antebrazo + 4 manos + 4 pegatinas faciales multiplicas las poses sin dibujar brazos enteros nuevos.',
    items: [
      {
        path: 'Front-View/Right-Arm-Front/[90°-Out, 135°-Raised, Crossed-Arms, Hand-On-Chest]',
        tag: 'Poses Pro de Brazo (Delante)',
        purpose: 'Ángulos y actuaciones clave que completan la expresión corporal además de 0°/45°/75°.',
        economyTip: 'También puedes añadir cualquier carpeta/capa con otro nombre y la herramienta la autodetecta sola.',
        matchPrefixes: ['Front-View/Right-Arm-Front/90°-Out', 'Front-View/Right-Arm-Front/Crossed-Arms', 'Front-View/Left-Arm-Front/90°-Out'],
      },
      {
        path: 'Front-View/Right-Arm-Behind/[90°-Out, 135°-Raised, Behind-Back]',
        tag: 'Poses Pro de Brazo (Detrás)',
        purpose: 'Poses detrás del torso (espalda, extensión lateral 90° o brazo alto detrás del hombro).',
        economyTip: 'Opcional: si no existen en el PSD no afectan ni rompen el rig base.',
        matchPrefixes: ['Front-View/Right-Arm-Behind/90°-Out', 'Front-View/Right-Arm-Behind/Behind-Back', 'Front-View/Left-Arm-Behind/Behind-Back'],
      },
      {
        path: 'Front-View/Right-Arm-Split/[Upper-Arm, Forearm, Hands/(Relaxed, Open, Fist, Point, Grip, Peace)]',
        tag: 'Brazo Articulado + 6 Manos',
        purpose: 'Brazo dividido con rotación en codo + 6 manos intercambiables (o cualquier mano custom extra).',
        economyTip: '1 brazo superior + 1 antebrazo + 6 manos reemplazan más de 18 dibujos completos de brazo.',
        matchPrefixes: ['Front-View/Right-Arm-Split/Upper-Arm', 'Front-View/Left-Arm-Split/Upper-Arm'],
      },
      {
        path: 'Front-View/Reactions/[Blush, Forehead-Shadow, Sweat-Drop, Anger-Vein]',
        tag: 'Reactions',
        purpose: 'Overlays clásicos anime anclados al bloque facial.',
        economyTip: 'Combinables sobre cualquier ojo y boca para multiplicar emociones sin tocar el rostro.',
        matchPrefixes: ['Front-View/Reactions/Blush', 'Front-View/Reactions/Forehead-Shadow'],
      },
      {
        path: 'Front-View/Mouth/[Angry-Chart, Disgust-Chart, Clenched-Chart]',
        tag: 'Mouth Charts Opcionales',
        purpose: 'Juegos de boca A–H para enojo/tensión, comisuras caídas (asco/tristeza) o dientes apretados.',
        economyTip: 'Si solo dibujas A–E o omites H, el motor completa automáticamente desde Neutral-Chart.',
        matchPrefixes: ['Front-View/Mouth/Angry-Chart', 'Front-View/Mouth/Disgust-Chart', 'Front-View/Mouth/Clenched-Chart'],
      },
      {
        path: 'Front-View/Secondary/[Side-Hair-Right, Side-Hair-Left, Cloak]',
        tag: 'Secondary',
        purpose: 'Mechones laterales o chaqueta/capa trasera con física de resorte independiente.',
        economyTip: 'Aportan sensación "humana" y de animación tradicional en respiraciones y pausas.',
        matchPrefixes: ['Front-View/Secondary/Side-Hair-Right', 'Front-View/Secondary/Cloak'],
      },
    ],
  },
  {
    id: 'turnaround',
    title: 'Nivel 3 · Turnaround Completo 360° (Perfil y Espaldas)',
    summary:
      'Solo necesitas dibujar 1 lado de perfil (la app puede espejar) y 2 siluetas traseras simples (sin ojos ni boca).',
    items: [
      {
        path: 'Front-View/Profile-Head/Front-Head/[Head-Base, Front-Hair, Middle-Lock, Left-Ear]',
        tag: 'Profile-Head (90°)',
        purpose: 'Vista lateral estricta con nariz integrada en contorno o capa Nose.',
        economyTip: 'Incluye opcionalmente Profile-Head/Eye y Profile-Head/Mouth; si faltan, usa la silueta limpia.',
        matchPrefixes: ['Front-View/Profile-Head/Front-Head/Head-Base', 'Front-View/Profile-Head/Back-Head'],
      },
      {
        path: 'Front-View/3-4-Back-Head/Head-Back/[Head-Base, Front-Hair, Left-Ear, Right-Ear] + Back-Head',
        tag: '3-4-Back-Head',
        purpose: 'Vista trasera 3/4 mostrando nuca, oreja cercana y masa de cabello.',
        economyTip: 'No requiere ojos, cejas ni bocas; reutiliza el Neck/Shirt estándar.',
        matchPrefixes: ['Front-View/3-4-Back-Head/Head-Back/Head-Base', 'Front-View/3-4-Back-Head/Back-Head'],
      },
      {
        path: 'Front-View/0-Back-Head/Head-Back/[Head-Base, Front-Hair, Left-Ear, Right-Ear] + Back-Head',
        tag: '0-Back-Head (180°)',
        purpose: 'Espalda completa simétrica para giros 360° y entradas de escena.',
        economyTip: 'Solo requiere cráneo trasero, cabello trasero y ambas orejas.',
        matchPrefixes: ['Front-View/0-Back-Head/Head-Back/Head-Base', 'Front-View/0-Back-Head/Back-Head'],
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
    return Boolean(bundle.rawLayers[pfx]);
  });
}

export function buildPsdFolderChecklistText(): string {
  return `Front-View/
├── 3-4-Head/
│   ├── Back-Head
│   ├── Neck/ (Back-Shirt, Base/[Color, Shadow], Line, Front-Shirt)
│   ├── Front-Head/ (Head-Base, Front-Hair, Middle-Lock, Left-Ear)
│   ├── Face-Hair · Mole · Nose
├── 0-Head/
│   ├── Back-Head
│   ├── Neck/
│   └── Head-Front/ (Orden Z real desde PSD: ej. Right-Ear, Left-Ear, Head-Base, Front-Hair, Middle-Lock)
├── [OPCIONAL] Profile-Head/
│   ├── Back-Head · Neck/ · Nose · Eye · Eyebrow · Mouth
│   └── Front-Head/ (Head-Base, Front-Hair, Middle-Lock, Left-Ear)
├── [OPCIONAL] 3-4-Back-Head/
│   ├── Back-Head · Neck/
│   └── Head-Back/ (Head-Base, Front-Hair, Left-Ear, Right-Ear)
├── [OPCIONAL] 0-Back-Head/
│   ├── Back-Head · Neck/
│   └── Head-Back/ (Head-Base, Front-Hair, Left-Ear, Right-Ear)
├── [OPCIONAL] Reactions/
│   ├── Blush · Forehead-Shadow · Sweat-Drop · Anger-Vein
├── [OPCIONAL] Mouth/
│   ├── Base: Neutral-Chart · Smirk-Chart · Resting-Moods
│   └── [OPCIONAL]: Angry-Chart · Disgust-Chart · Clenched-Chart (letras A–H o parcial A–E)
├── [OPCIONAL] Secondary/
│   ├── Side-Hair-Right · Side-Hair-Left · Cloak
├── Torso/ (Base, Shadow, Line) · Legs-Front-View · Legs-Side-View
├── Right-Arm-Behind/ & Left-Arm-Behind/
│   ├── Base: Resting-Down-0° · 45° · 75°
│   └── [OPCIONAL Pro]: 90°-Out · 135°-Raised · Behind-Back (o cualquier pose extra)
├── Right-Arm-Front/ & Left-Arm-Front/
│   ├── Base: Resting-Down-0° · 45° · On-Waist-75°
│   └── [OPCIONAL Pro]: 90°-Out · 135°-Raised · Crossed-Arms · Hand-On-Chest
└── [OPCIONAL] Right-Arm-Split/ & Left-Arm-Split/
    ├── Upper-Arm
    ├── Forearm
    └── Hands/ (Relaxed, Open, Fist, Point, Grip, Peace)`;
}
