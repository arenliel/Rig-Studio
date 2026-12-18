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

function tripletFolder(name: string): Layer {
  return folder(name, [emptyLayer('Line'), emptyLayer('Shadow'), emptyLayer('Color')]);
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
      folder('Arm-Left-Under', [emptyLayer('Resting-Down-0°'), emptyLayer('45°'), emptyLayer('75°')]),
      folder('Arm-Right-Under', [emptyLayer('Resting-Down-0°'), emptyLayer('45°'), emptyLayer('75°')]),
      tripletFolder('Legs-Side'),
      tripletFolder('Legs-3Q'),
      tripletFolder('Legs-Front'),
      tripletFolder('Torso'),
      folder('Arm-Right-Over', [emptyLayer('Resting-Down-0°'), emptyLayer('45°'), emptyLayer('On-Waist-75°')]),
      folder('Arm-Left-Over', [emptyLayer('Resting-Down-0°'), emptyLayer('45°'), emptyLayer('On-Waist-75°')]),
      folder('Arm-Left-Split', [
        emptyLayer('Upper-Arm'),
        emptyLayer('Forearm'),
        folder('Hands', [emptyLayer('Relaxed'), emptyLayer('Open'), emptyLayer('Fist')]),
      ]),
      folder('Arm-Right-Split', [
        emptyLayer('Upper-Arm'),
        emptyLayer('Forearm'),
        folder('Hands', [emptyLayer('Relaxed'), emptyLayer('Open'), emptyLayer('Fist')]),
      ]),
      folder('Neck', [
        emptyLayer('Shirt-Under'),
        emptyLayer('Color'),
        emptyLayer('Shadow'),
        emptyLayer('Line'),
        emptyLayer('Shirt-Over'),
      ]),
      folder('Mouth', [
        folder('Resting', [emptyLayer('Neutral'), emptyLayer('Smile'), emptyLayer('Frown')]),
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
      ]),
      folder('Eye-Left', [
        folder('Open', [emptyLayer('Sclera'), emptyLayer('Pupil'), emptyLayer('Lids')]),
        folder('Narrowed', [emptyLayer('Sclera'), emptyLayer('Pupil'), emptyLayer('Lids')]),
        folder('Closed', [emptyLayer('Lids')]),
      ]),
      folder('Eye-Right', [
        folder('Open', [emptyLayer('Sclera'), emptyLayer('Pupil'), emptyLayer('Lids')]),
        folder('Narrowed', [emptyLayer('Sclera'), emptyLayer('Pupil'), emptyLayer('Lids')]),
        folder('Closed', [emptyLayer('Lids')]),
      ]),
      folder('Brow-Left', [emptyLayer('Neutral'), emptyLayer('Angry'), emptyLayer('Sad')]),
      folder('Brow-Right', [emptyLayer('Neutral'), emptyLayer('Angry'), emptyLayer('Sad')]),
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
      emptyLayer('Hair-Under'),
      emptyLayer('Ear-Right'),
      tripletFolder('Head-Base'),
      emptyLayer('Nose'),
      emptyLayer('Hair-Over'),
      emptyLayer('Middle-Lock'),
      emptyLayer('Ear-Left'),
      folder('Eye-Right', [
        folder('Open', [emptyLayer('Sclera'), emptyLayer('Pupil'), emptyLayer('Lids')]),
        folder('Closed', [emptyLayer('Lids')]),
      ]),
      folder('Brow-Right', [emptyLayer('Neutral'), emptyLayer('Angry')]),
    ],
    true
  );

  const viewSideFolder = folder('View-Side', [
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
    emptyLayer('Ear-Left'),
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
  URL.revokeObjectURL(url);
}
