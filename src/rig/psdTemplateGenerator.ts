import { writePsd, type Layer, type Psd } from 'ag-psd';

export const OFFICIAL_PSD_CANVAS_SIZE = 2048;

export const OFFICIAL_MOUTH_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;

export const OFFICIAL_MOUTH_CHARTS = [
  'Neutral',
  'Smirk',
  'Teeth',
  'Wide-Open',
  'Downward',
] as const;

export const OFFICIAL_RESTING_MOUTHS = [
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
] as const;

export const OFFICIAL_EYE_STATES = [
  'Open',
  'Neutral',
  'Lower-Lifted',
  'Narrowed',
  'Wide-Open',
  'Softly-Closed',
  'Closed',
] as const;

export const OFFICIAL_CLOSED_EYE_STATES = new Set(['Softly-Closed', 'Closed', 'Tight-Closed']);

export const OFFICIAL_BROW_STATES = [
  'Neutral',
  'Raised',
  'Upward',
  'Downward',
  'Furrowed',
  'Furrowed-Frown',
] as const;

export const OFFICIAL_VIEW_FOLDERS = [
  'View-Front',
  'View-3Q',
  'View-Side',
  'View-Back-3Q',
  'View-Back-0',
] as const;

function folder(name: string, children: Layer[], opened = false): Layer {
  return {
    name,
    opened,
    children,
  };
}

function emptyLayer(name: string): Layer {
  return {
    name,
  };
}

// In ag-psd, children[0] is bottom-most and children[n-1] is top-most in Photoshop.
// Always stack: Color (bottom) -> Shadow (middle) -> Line (top).
function tripletFolder(name: string): Layer {
  return folder(name, [emptyLayer('Color'), emptyLayer('Shadow'), emptyLayer('Line')]);
}

function armPassFolder(name: string): Layer {
  return folder(name, [
    folder('Full', [emptyLayer('Resting-0°'), emptyLayer('On-Waist')]),
    folder('Upper-Arm', [emptyLayer('0°'), emptyLayer('45°'), emptyLayer('75°')]),
    folder('Forearm', [emptyLayer('Down-0°'), emptyLayer('Bent-45°'), emptyLayer('On-Waist-75°')]),
    folder('Hands', [emptyLayer('Relaxed'), emptyLayer('Open'), emptyLayer('Fist')]),
  ]);
}

function eyeStateFolder(name: string, closed = false): Layer {
  if (closed) {
    return folder(name, [emptyLayer('Lids')]);
  }
  return folder(name, [
    emptyLayer('Sclera'),
    emptyLayer('Pupil'),
    emptyLayer('Narrow-Pupils'),
    emptyLayer('Wide-Pupils'),
    emptyLayer('Lids'),
  ]);
}

function eyeGroupFolder(name: string, states: readonly string[] = OFFICIAL_EYE_STATES): Layer {
  return folder(
    name,
    states.map((st) => eyeStateFolder(st, OFFICIAL_CLOSED_EYE_STATES.has(st)))
  );
}

function browFolder(name: string): Layer {
  return folder(
    name,
    OFFICIAL_BROW_STATES.map((st) => emptyLayer(st))
  );
}

function fullMouthChartFolder(chartName: string): Layer {
  return folder(
    chartName,
    OFFICIAL_MOUTH_LETTERS.map((letter) => emptyLayer(letter))
  );
}

function mouthSystemFolder(name: string, includeExpressiveCharts = true): Layer {
  const resting = folder('Resting', [
    emptyLayer('Neutral'),
    emptyLayer('Smirk'),
    emptyLayer('Smile-Teeth'),
    emptyLayer('Downward-Smile'),
    emptyLayer('Downturned-Lips'),
    emptyLayer('Open-Jaw-Drop'),
    emptyLayer('Wide-Open-Jaw-Drop'),
  ]);
  const charts = includeExpressiveCharts ? OFFICIAL_MOUTH_CHARTS : (['Neutral'] as const);
  return folder(name, [resting, ...charts.map((chart) => fullMouthChartFolder(chart))]);
}

export function buildOfficialPsdTemplateDocument(
  canvasSize: number = OFFICIAL_PSD_CANVAS_SIZE
): Psd {
  // Bottom-to-top PSD order (in ag-psd children[0] is bottom-most layer, children[n-1] is top-most)
  const sharedFolder = folder(
    'Shared',
    [
      folder('Secondary', [
        tripletFolder('Cloak'),
        emptyLayer('Side-Hair-Left'),
        emptyLayer('Side-Hair-Right'),
      ]),
      armPassFolder('Arm-Left-Under'),
      armPassFolder('Arm-Right-Under'),
      tripletFolder('Torso'),
      armPassFolder('Arm-Right-Over'),
      armPassFolder('Arm-Left-Over'),
      folder('Neck', [
        emptyLayer('Shirt-Under'),
        emptyLayer('Color'),
        emptyLayer('Shadow'),
        emptyLayer('Line'),
        emptyLayer('Shirt-Over'),
      ]),
      mouthSystemFolder('Mouth', true),
      eyeGroupFolder('Eye-Left'),
      eyeGroupFolder('Eye-Right'),
      browFolder('Brow-Left'),
      browFolder('Brow-Right'),
      folder('Facial-Features', [
        emptyLayer('Mole'),
        emptyLayer('Face-Hair'),
        emptyLayer('Scars'),
      ]),
      folder('Reactions', [
        emptyLayer('Blush'),
        emptyLayer('Forehead-Shadow'),
        emptyLayer('Sweat-Drop'),
        emptyLayer('Anger-Vein'),
      ]),
    ],
    true
  );

  const viewFrontFolder = folder(
    'View-Front',
    [
      tripletFolder('Legs-Front'),
      emptyLayer('Hair-Under'),
      tripletFolder('Head-Base'),
      emptyLayer('Ear-Left'),
      emptyLayer('Ear-Right'),
      emptyLayer('Nose'),
      emptyLayer('Hair-Over'),
      emptyLayer('Middle-Lock'),
    ],
    true
  );

  const view3QFolder = folder(
    'View-3Q',
    [
      tripletFolder('Legs-3Q'),
      emptyLayer('Hair-Under'),
      emptyLayer('Ear-Far'),
      tripletFolder('Head-Base'),
      emptyLayer('Nose'),
      emptyLayer('Hair-Over'),
      emptyLayer('Middle-Lock'),
      emptyLayer('Ear-Near'),
      eyeGroupFolder('Eye-Near', ['Open', 'Neutral', 'Narrowed', 'Wide-Open', 'Softly-Closed', 'Closed']),
      eyeGroupFolder('Eye-Far', ['Open', 'Neutral', 'Narrowed', 'Softly-Closed', 'Closed']),
      browFolder('Brow-Near'),
      browFolder('Brow-Far'),
    ],
    true
  );

  // View-Side completo: carpetas de estado para ojo y ceja + charts A-H para boca lateral
  const viewSideFolder = folder('View-Side', [
    tripletFolder('Legs-Side'),
    emptyLayer('Hair-Under'),
    tripletFolder('Head-Base'),
    emptyLayer('Ear-Side'),
    emptyLayer('Nose-Side'),
    eyeGroupFolder('Eye-Side', ['Open', 'Neutral', 'Narrowed', 'Wide-Open', 'Softly-Closed', 'Closed']),
    browFolder('Brow-Side'),
    mouthSystemFolder('Mouth-Side', false),
    emptyLayer('Hair-Over'),
    emptyLayer('Middle-Lock'),
  ]);

  const viewBack3QFolder = folder('View-Back-3Q', [
    emptyLayer('Ear-Near'),
    tripletFolder('Head-Base'),
    emptyLayer('Hair-Under'),
    emptyLayer('Hair-Over'),
  ]);

  const viewBack0Folder = folder('View-Back-0', [
    emptyLayer('Ear-Left'),
    emptyLayer('Ear-Right'),
    tripletFolder('Head-Base'),
    emptyLayer('Hair-Under'),
    emptyLayer('Hair-Over'),
  ]);

  return {
    width: canvasSize,
    height: canvasSize,
    channels: 4,
    bitsPerChannel: 8,
    children: [
      sharedFolder,
      viewBack0Folder,
      viewBack3QFolder,
      viewSideFolder,
      view3QFolder,
      viewFrontFolder,
    ],
  };
}

export function downloadOfficialPsdTemplate(): void {
  const psd = buildOfficialPsdTemplateDocument(OFFICIAL_PSD_CANVAS_SIZE);
  const buffer = writePsd(psd, {
    generateThumbnail: false,
    noBackground: true,
  });
  const blob = new Blob([buffer], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Personaje_Plantilla_Oficial_${OFFICIAL_PSD_CANVAS_SIZE}px.psd`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
