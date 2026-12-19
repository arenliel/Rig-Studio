import { writePsd, type Layer, type Psd } from 'ag-psd';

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
  return folder(name, [emptyLayer('Sclera'), emptyLayer('Pupil'), emptyLayer('Lids')]);
}

function browFolder(name: string): Layer {
  return folder(name, [
    emptyLayer('Neutral'),
    emptyLayer('Raised'),
    emptyLayer('Upward'),
    emptyLayer('Downward'),
    emptyLayer('Furrowed'),
    emptyLayer('Furrowed-Frown'),
  ]);
}

export function buildOfficialPsdTemplateDocument(): Psd {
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
      folder('Mouth', [
        folder('Resting', [
          emptyLayer('Neutral'),
          emptyLayer('Smirk'),
          emptyLayer('Downward-Smile'),
          emptyLayer('Downturned-Lips'),
          emptyLayer('Open-Jaw-Drop'),
        ]),
        folder('Neutral', [
          emptyLayer('A'),
          emptyLayer('B'),
          emptyLayer('C'),
          emptyLayer('D'),
          emptyLayer('E'),
          emptyLayer('F'),
          emptyLayer('G'),
          emptyLayer('H'),
        ]),
        folder('Smirk', [emptyLayer('A'), emptyLayer('B'), emptyLayer('C'), emptyLayer('D')]),
        folder('Teeth', [emptyLayer('A'), emptyLayer('B'), emptyLayer('C'), emptyLayer('D')]),
        folder('Wide-Open', [emptyLayer('A'), emptyLayer('B'), emptyLayer('C'), emptyLayer('D')]),
        folder('Downward', [emptyLayer('A'), emptyLayer('B'), emptyLayer('C'), emptyLayer('D')]),
      ]),
      folder('Eye-Left', [
        eyeStateFolder('Open'),
        eyeStateFolder('Neutral'),
        eyeStateFolder('Lower-Lifted'),
        eyeStateFolder('Narrowed'),
        eyeStateFolder('Wide-Open'),
        eyeStateFolder('Softly-Closed', true),
        eyeStateFolder('Closed', true),
      ]),
      folder('Eye-Right', [
        eyeStateFolder('Open'),
        eyeStateFolder('Neutral'),
        eyeStateFolder('Lower-Lifted'),
        eyeStateFolder('Narrowed'),
        eyeStateFolder('Wide-Open'),
        eyeStateFolder('Softly-Closed', true),
        eyeStateFolder('Closed', true),
      ]),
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
      folder('Eye-Near', [
        eyeStateFolder('Open'),
        eyeStateFolder('Neutral'),
        eyeStateFolder('Narrowed'),
        eyeStateFolder('Closed', true),
      ]),
      folder('Eye-Far', [
        eyeStateFolder('Open'),
        eyeStateFolder('Closed', true),
      ]),
      browFolder('Brow-Near'),
      browFolder('Brow-Far'),
    ],
    true
  );

  const viewSideFolder = folder('View-Side', [
    tripletFolder('Legs-Side'),
    emptyLayer('Hair-Under'),
    tripletFolder('Head-Base'),
    emptyLayer('Ear-Side'),
    emptyLayer('Nose-Side'),
    emptyLayer('Eye-Side'),
    emptyLayer('Brow-Side'),
    emptyLayer('Mouth-Side'),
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
    width: 1274,
    height: 1274,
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
  const psd = buildOfficialPsdTemplateDocument();
  const buffer = writePsd(psd, {
    generateThumbnail: false,
    noBackground: true,
  });
  const blob = new Blob([buffer], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Personaje_Plantilla_Oficial.psd';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
