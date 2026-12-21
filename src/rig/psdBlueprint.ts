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
      'En Shared/ van SOLO las piezas que pueden reutilizarse en distintas vistas sin verse mal (torso, cuello, ojos, cejas, bocas, brazos, rasgos faciales). Las piezas exclusivas de un ángulo (como las piernas) van dentro de su View-*.',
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
        path: 'View-Front/Legs-Front · View-3Q/Legs-3Q · View-Side/Legs-Side (o Shared/Legs simple)',
        tag: 'Piernas por Vista / Simple',
        purpose: 'Las piernas obedecen al ángulo de cada vista (por eso viven dentro de su View-*).',
        economyTip: 'Si tu personaje usa piernas simples para todo, basta poner Shared/Legs (plana o [Color, Shadow, Line]) y ninguna vista se rompe.',
        matchPrefixes: ['View-Front/Legs-Front', 'View-Front/Legs', 'View-3Q/Legs-3Q', 'View-3Q/Legs', 'View-Side/Legs-Side', 'View-Side/Legs', 'Shared/Legs', 'Shared/Legs-Front', 'Shared/Legs-3Q', 'Shared/Legs-Side'],
      },
      {
        path: 'Shared/Eye-Left/<Estado>/[Sclera, Lids, Pupil] (+ Eye-Right opcional)',
        tag: 'Ojos y Simetría',
        purpose: 'Cada estado (Open, Narrowed, Closed...) lleva Sclera, Lids y Pupil dentro.',
        economyTip: 'En View-Front, si solo existe un lado (Left o Right, o Eye sin lado), el programa espeja automáticamente el opuesto.',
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
        path: 'Shared/Mouth/[Resting/<Formas>, Neutral/<A-H>, Teeth/<A-H>, Wide-Open/<A-H>, Downward/<A-H>...]',
        tag: 'Bocas y Lip-Sync',
        purpose: 'Subcarpetas de mouth-charts (A–H) y estados en reposo. Admite cualquier nombre adicional.',
        economyTip: 'Con Resting + Neutral A–E ya funciona el lip-sync automático en Escenas; cualquier chart extra se detecta solo.',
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
        economyTip: 'Espejado bidireccional (Left ↔ Right) solo en Frontal para ojos, cejas, orejas, brazos (Over/Under) y manos; también acepta nombres sin lado por posición.',
        matchPrefixes: ['View-Front/Head-Base', 'Head-Front/Head-Base', 'Front-View/0-Head/Head-Front/Head-Base'],
      },
      {
        path: 'View-3Q/[Head-Base, Hair-Over, Middle-Lock, Hair-Under, Ear-Near, Ear-Far, Nose, Eye-Near?, Eye-Far?, Brow-Near?, Brow-Far?, Torso?, Neck?, Legs?]',
        tag: 'View-3Q (Vista 3/4)',
        purpose: 'Perspectiva relativa a cámara: Near (cercano) y Far (lejano), sin mezclar con Left/Right ni con Over/Under.',
        economyTip: 'Al usar Espejo Horizontal en Estudio, Near y Far se invierten dinámicamente respecto a la cámara.',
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
        path: 'View-Back-3Q/[Head-Base, Hair-Over, Hair-Under, Ear-Near, Ear-Far?, Torso?, Neck?, Legs?]',
        tag: 'View-Back-3Q (Espalda 3/4)',
        purpose: 'Vista trasera: 0 ojos, 0 cejas, 0 nariz, 0 boca; solo orejas relativas (Near/Far) y nuca sobre el cuello.',
        economyTip: 'Los rasgos faciales se omiten siempre en vistas traseras y el orden Z coloca la nuca y el cabello por encima del cuello.',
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
        path: 'Shared/Arm-{Left|Right}-{Over|Under}/[Full/*, Upper-Arm/*, Forearm/*, Hands/*]',
        tag: 'Brazos Over / Under Unificados',
        purpose: 'Full/ (o capas sueltas) = brazo completo de 1 pieza. Upper-Arm/ + Forearm/ (+ Hands/ opcional) = articulado automático.',
        economyTip: 'En Frontal, si solo existe un lado (Left o Right, o Arm-Over/Under sin lado), se espeja al opuesto como brazo independiente sin afectar 3/4. Cada pieza admite [Color, Shadow, Line].',
        matchPrefixes: ['Shared/Arm-Left-Over', 'Shared/Arm-Right-Over', 'Shared/Arm-Left-Under', 'Shared/Arm-Right-Under', 'Front-View/Left-Arm-Front'],
      },
      {
        path: 'Shared/Facial-Features/[Mole, Face-Hair, Scars...]',
        tag: 'Rasgos Faciales',
        purpose: 'Carpeta dedicada para lunar, vello facial, cicatrices y marcas (fuera de Mouth y Hair).',
        economyTip: 'También puedes poner Facial-Features/ dentro de View-Front o View-3Q como override por vista.',
        matchPrefixes: ['Shared/Facial-Features', 'Shared/Mole', 'Shared/Face-Hair', 'View-3Q/Facial-Features', 'View-Front/Facial-Features'],
      },
      {
        path: 'Cualquier carpeta/[Color, Shadow, Line] · <Parte>-[Front, Mid, Back]',
        tag: 'Triplete C/S/L y Frente / Medio / Trasero',
        purpose: 'Orden de acabado: Color (abajo) → Shadow (medio) → Line (arriba). Para profundidad usa sufijos Front / Mid / Back (también Frente / Medio / Trasero u Over / Under).',
        economyTip: 'Funciona en Torso, Cuello, Piernas, Cráneo, Cabello, Brazos, Capa y Custom Slots. El orden Z real de dibujo se organiza en Studio → Orden Z.',
        matchPrefixes: [
          'View-Front/Legs-Front/Color',
          'View-3Q/Legs-3Q/Color',
          'Shared/Torso/Color',
          'Shared/Neck/Color',
          'View-3Q/Head-Base/Color',
          'View-Front/Head-Base/Color',
        ],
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
Por qué existen Over/Under y Near/Far por separado (no mezclar conceptos):
• Over/Under es profundidad FÍSICA DE APILADO dentro del cuerpo: define si una pieza va delante o detrás de otra pieza del rig (ej. Shirt-Over/Shirt-Under respecto al cuello; Arm-Over/Arm-Under respecto al torso). Como es una relación estructural entre capas, NO cambia al rotar o voltear al personaje en espejo.
• Near/Far es PERSPECTIVA RESPECTO A LA CÁMARA en vistas 3/4 (ej. Eye-Near/Eye-Far, Brow-Near/Brow-Far, Ear-Near/Ear-Far). Existe porque al girar la cabeza o aplicar Espejo Horizontal, qué lado queda más cerca de la cámara SÍ cambia, mientras el orden Over/Under entre prendas/brazos sigue siendo independiente.

Reglas clave del estándar de Rigging:
• Las vistas son de CUERPO COMPLETO y usan siempre el prefijo View-*: View-Front, View-3Q, View-Side, View-Back-3Q, View-Back-0.
• Herencia Universal: todo lo que falte en una View-* se hereda automáticamente de Shared/. Si pones Torso/, Neck/ o Legs/ dentro de una View-*, sobreescribe a Shared/ solo en esa vista.
• Triplete [Color, Shadow, Line]: en Photoshop apila siempre Color abajo, Shadow en medio y Line arriba. CUALQUIER carpeta (Torso, Neck, Legs, Head-Base, Hair-Over, Arms, Cloak, etc.) lo soporta.
• Profundidad unificada Front / Mid / Back: para cualquier prenda o parte dividida por planos (cabello, cuello de camisa, bufandas, capas, capuchas), puedes usar Front/Mid/Back, Frente/Medio/Trasero u Over/Under. Studio los detecta y agrupa automáticamente manteniendo controles independientes por plano.
• Orden Z real en Studio: el orden de carpetas en el .psd sirve solo como punto de partida al importar; la pila real de dibujo (incluyendo intercalar rostro, mechones y brazos Delante/Detrás) se edita arrastrando capas en la pestaña «Orden Z» de Estudio.
• Nombres por forma/ángulo (sin emociones) + Variantes libres: los nombres canónicos son Open/Neutral/Lower-Lifted/Narrowed/Wide-Open/Softly-Closed/Closed (ojos), Neutral/Raised/Upward/Downward/Furrowed/Furrowed-Frown (cejas) y cualquier nombre adicional de ojo, ceja, boca en reposo o mouth-chart (ej. Teeth, Wide-Open, Downward) se importa y expone automáticamente.
• Cejas (Brow-Left / Brow-Right en Frontal, Brow-Near / Brow-Far en 3/4): SIEMPRE van como carpetas hermanas FUERA de Eyes.
• Dentro de cada ojo: Sclera (o Base), Lids (o Eyelids), Pupil (o Pupils).
• Facial-Features/ (Mole, Face-Hair, Scars): carpeta independiente para rasgos faciales (fuera de Mouth y Hair).
• Brazos unificados (Over / Under, sin carpeta Arm-*-Split aparte): dentro de Arm-{Left|Right}-{Over|Under}/ usa Full/ (o capas sueltas) para brazo completo de 1 pieza, y Upper-Arm/ (ángulos) + Forearm/ (poses con ángulo) + Hands/ (opcional) para brazo articulado.
• View-Front (0): Simétrica Left ↔ Right; si solo existe UN lado (Left o Right) de ojo, ceja, oreja, brazo (Over/Under) o mano, se espeja automáticamente el opuesto como capa independiente (pivote y movimiento propios). Esta simetría NO se aplica a 3/4 (que usa Near/Far con escorzo), Perfil ni Espalda.
• Respaldo sin lado (opcional, solo Frontal/Shared): si omites Left/Right (ej. Shared/Eye, Shared/Brow, View-Front/Ear, Shared/Arm-Over, Shared/Hands), el importador detecta de qué lado está dibujado respecto al eje central del personaje, lo asigna a ese lado y espeja el opuesto en Frontal. Conviene seguir usando Left/Right cuando la pieza esté cerca del centro o en 3/4.
• View-3Q (3/4): Perspectiva relativa a cámara — Eye-Near / Eye-Far, Brow-Near / Brow-Far, Ear-Near / Ear-Far. Si reutilizas ojos/boca de Shared/, ajusta su offset por vista en Studio.
• View-Side (90°): 1 único ojo, 1 ceja, 1 oreja, 1 nariz, 1 boca y Legs-Side.
• View-Back-3Q / View-Back-0: Vistas de espalda — 0 ojos, 0 cejas, 0 nariz, 0 boca. En View-Back-3Q usa Ear-Near / Ear-Far; en View-Back-0 usa Ear-Left / Ear-Right.
• Orden Z: el orden de carpetas raíz Shared/ vs View-* en el .psd es solo organización; el orden Z real de dibujo se controla y guarda por vista en Studio.
• Anclas de posición Ref- (opcional): si una vista (ej. View-3Q/) reutiliza ojos, cejas, boca o nariz de Shared/ en otra posición, añade una capa plana llamada Ref-Shared-Eye-Left, Ref-Shared-Eye-Right, Ref-Eye-Near o Ref-Mouth en el sitio exacto. Sus píxeles nunca se dibujan: solo se usa su centro para desplazar automáticamente la pieza heredada en esa vista.
• Piernas: se mantienen siempre como una sola pieza (Legs por vista o Shared/Legs simple, sin separar izquierda/derecha).

Personaje.psd
├── Shared/                         (Solo piezas reutilizables entre vistas)
│   ├── Torso/ (Color, Shadow, Line)
│   ├── Neck/ (Shirt-Under, Color, Shadow, Line, Shirt-Over)
│   ├── Eye-Left/<Estado>/ (Sclera, Lids, Pupil)  (o solo Eye-Right / Eye sin lado)
│   ├── [OPCIONAL] Eye-Right/<Estado>/ (en View-Front, el lado que falte se espeja)
│   ├── Brow-Left/<Forma>           (FUERA de Eye-Left; o solo Brow-Right / Brow sin lado)
│   ├── [OPCIONAL] Brow-Right/<Forma>
│   ├── Mouth/ (Resting/..., Neutral/[A..H], Smirk/[A..D], Teeth/[A..D], Wide-Open/[A..D], Downward/[A..D]...)
│   ├── [OPCIONAL] Facial-Features/ (Mole, Face-Hair, Scars)
│   ├── Arm-Left-Under/ & Arm-Left-Over/ (Full/, Upper-Arm/, Forearm/, Hands/)
│   ├── [OPCIONAL] Arm-Right-Under/ & Arm-Right-Over/ (en Frontal, el lado faltante se espeja)
│   ├── [OPCIONAL] Reactions/ (Blush, Forehead-Shadow, Sweat-Drop, Anger-Vein)
│   └── [OPCIONAL] Secondary/ (Side-Hair-Left, Side-Hair-Right, Cloak)
│
├── View-Front/                     (Vista Frontal 0 · Simetría Left/Right)
│   ├── Legs-Front/ (Color, Shadow, Line)
│   ├── Hair-Under · Head-Base · Hair-Over · Middle-Lock
│   ├── Ear-Left · [OPCIONAL] Ear-Right · Nose
│   └── [OPCIONAL Overrides] Torso/ · Neck/ · Eye-Right/ · Brow-Right/ · Mouth/ · Facial-Features/
│
├── View-3Q/                        (Vista 3/4 · Perspectiva relativa Near / Far)
│   ├── Legs-3Q/ (Color, Shadow, Line)
│   ├── Hair-Under · Head-Base · Hair-Over · Middle-Lock
│   ├── Ear-Near · Ear-Far · Nose
│   ├── Eye-Near/ · Eye-Far/ · Brow-Near/ · Brow-Far/
│   └── [OPCIONAL Overrides] Torso/ · Neck/ · Mouth/ · Facial-Features/
│
├── [OPCIONAL] View-Side/           (Vista Perfil 90° · 1 ojo, 1 ceja, 1 oreja, 1 nariz, 1 boca)
│   ├── Legs-Side/ (Color, Shadow, Line)
│   ├── Hair-Under · Head-Base · Hair-Over · Middle-Lock
│   ├── Ear-Side · Eye-Side · Brow-Side · Nose-Side · Mouth-Side
│   └── [OPCIONAL Overrides] Torso/ · Neck/
│
├── [OPCIONAL] View-Back-3Q/        (Vista Espalda 3/4 · Sin ojos, cejas, nariz ni boca)
│   ├── Hair-Under · Head-Base · Hair-Over · Ear-Near · [OPCIONAL] Ear-Far
│   └── [OPCIONAL Overrides] Torso/ · Neck/ · Legs-Back-3Q/
│
└── [OPCIONAL] View-Back-0/         (Vista Espalda 0 · Sin ojos, cejas, nariz ni boca)
    ├── Hair-Under · Head-Base · Hair-Over · Ear-Left · Ear-Right
    └── [OPCIONAL Overrides] Torso/ · Neck/ · Legs-Back-0/`;
}
