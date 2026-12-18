import JSZip from 'jszip';
import { RIG_CONSTANTS } from './defaultProfiles';
import { buildPhotoshopPoseExport } from './photoshopExport';
import { paintRigExportFrame } from './renderer';
import {
  evaluateSceneFrame,
  resolveEffectiveSceneGestures,
  type GestureAction,
  type SceneProject,
} from './sceneDirector';
import type { CameraViewId, RigAssetBundle, RigPoseProfile } from '../types/rig';

export function buildAiSceneRecipeMarkdown(
  bundle: RigAssetBundle,
  gestures: GestureAction[]
): string {
  const caps = bundle.capabilities;
  const views: string[] = ['q3 (3/4)', 'fr (Frontal 0)'];
  if (caps.hasProfile) views.push('profile (Perfil 90°)');
  if (caps.hasBack34) views.push('back34 (Espalda 3/4)');
  if (caps.hasBack0) views.push('back0 (Espalda 0)');

  const gestureCatalog = gestures
    .map(
      (g) =>
        `- \`${g.id}\` (${g.category}): ${g.name} — ${g.description} [dinámica por defecto: ${g.entryDynamic}]`
    )
    .join('\n');

  const armsR = caps.armPosesRight.map((a) => `\`${a.id}\` (${a.label})`).join(', ');
  const armsL = caps.armPosesLeft.map((a) => `\`${a.id}\` (${a.label})`).join(', ');

  return `# Receta de Escena JSON — Aren Rig Studio

Usa esta guía para que cualquier IA o script externo redacte o modifique escenas compatibles con **Aren Rig Studio**.

## 1. Regla fundamental de separación
- **Pista de Vistas (\`viewBeats\`)**: Controla únicamente la vista de cabeza/cuerpo (\`ang\`), espejo horizontal (\`flipX\` manteniendo el lunar en el lado correcto), encuadre (\`framing\`) y transición de entrada (\`transition\`: \`"cut" | "anticipate_squash" | "smear_turn" | "soft_ease"\`).
- **Pista de Actuaciones (\`gestureBeats\`)**: Son **independientes de la vista**. Aplican gestos faciales, mouth charts, brazos/manos y micro-dinámicas sobre la vista activa.

## 2. Capacidades detectadas en el rig actual (${bundle.sourceName})
- **Vistas disponibles**: ${views.join(', ')}
- **Mouth Charts disponibles**: ${caps.mouthCharts.join(', ')}
- **Brazos Derechos disponibles**: ${armsR}
- **Brazos Izquierdos disponibles**: ${armsL}
- **Manos Derecho / Izquierdo**: ${caps.handsRight.join(', ') || 'integradas'} / ${caps.handsLeft.join(', ') || 'integradas'}
- **Reacciones faciales**: ${caps.reactions.join(', ') || 'ninguna'}

## 3. Catálogo de Expresiones de Biblioteca disponibles (\`gestureId\`)
${gestureCatalog}

## 4. Actuaciones exclusivas o editadas en escena (\`sceneGestures\`)
Si necesitas una emoción nueva que no esté en la Biblioteca Maestra (o ajustar una expresión solo para esta escena sin afectar el resto del proyecto), declárala en \`scene.sceneGestures\` con su \`id\` y úsala desde \`scene.gestureBeats\`.

## 5. Schema mínimo de \`scene.json\`
\`\`\`json
{
  "schemaVersion": "1.0.0",
  "exporter": "Aren Rig Studio",
  "scene": {
    "name": "Mi Escena",
    "fps": 24,
    "durationSec": 10.5,
    "viewBeats": [
      {
        "id": "vb_0",
        "startSec": 0,
        "endSec": 4.2,
        "ang": "q3",
        "flipX": false,
        "framing": "bust",
        "transition": "cut",
        "transitionFrames": 4
      },
      {
        "id": "vb_1",
        "startSec": 4.2,
        "endSec": 10.5,
        "ang": "fr",
        "flipX": false,
        "framing": "bust",
        "transition": "anticipate_squash",
        "transitionFrames": 4
      }
    ],
    "gestureBeats": [
      {
        "id": "gb_0",
        "startSec": 0,
        "endSec": 4.2,
        "gestureId": "reclamo_senalando",
        "entryDynamic": "snap_squash"
      }
    ],
    "sceneGestures": [],
    "accents": [
      { "id": "ac_1", "timeSec": 1.8, "kind": "blink", "durationSec": 0.16 },
      { "id": "ac_2", "timeSec": 4.2, "kind": "squash_pop", "durationSec": 0.22 }
    ]
  }
}
\`\`\`

## 6. Transformaciones compatibles con Photoshop / After Effects
Cada clave en \`sampledKeyTransforms\` incluye \`photoshopFreeTransform\` con \`deltaX_px\`, \`deltaY_px\`, \`scaleX_pct\`, \`scaleY_pct\`, \`rotation_deg\` y \`referencePoint9Grid\` respecto al lienzo PSD original (${bundle.canvasWidth}x${bundle.canvasHeight}px).
`;
}

export function buildSceneExportJson(
  scene: SceneProject,
  bundle: RigAssetBundle,
  profile: RigPoseProfile,
  gestures: GestureAction[]
) {
  const fps = scene.fps || 24;
  const totalFrames = Math.max(1, Math.ceil(scene.durationSec * fps));
  const effectiveGestures = resolveEffectiveSceneGestures(gestures, scene);

  // Sample compact per-frame state + Photoshop transform snapshots at View/Gesture beat starts
  const frames: Array<{
    frame: number;
    timeSec: number;
    ang: string;
    flipX: boolean;
    framing: CameraViewId;
    gestureId: string | null;
    mouthMode: string;
    mouthLetter: string;
    eyeR: string;
    eyeL: string;
    armR: string;
    armL: string;
    yaw: number;
    pitch: number;
    bodyTurn: number;
  }> = [];

  for (let i = 0; i < totalFrames; i++) {
    const t = i / fps;
    const ev = evaluateSceneFrame(scene, t, effectiveGestures, bundle.capabilities);
    frames.push({
      frame: i,
      timeSec: Number(t.toFixed(4)),
      ang: ev.expr.ang,
      flipX: Boolean(ev.expr.flipX),
      framing: ev.expr.view,
      gestureId: ev.activeGestureBeat?.gestureId ?? null,
      mouthMode: ev.expr.mouthMode,
      mouthLetter: ev.expr.mouthMode === 'rest' ? ev.expr.rest : ev.expr.letter,
      eyeR: ev.expr.eyeR,
      eyeL: ev.expr.eyeL,
      armR: ev.expr.armR,
      armL: ev.expr.armL,
      yaw: Number(ev.expr.yaw.toFixed(3)),
      pitch: Number(ev.expr.pitch.toFixed(3)),
      bodyTurn: Number(ev.expr.bodyTurn.toFixed(3)),
    });
  }

  // Build Photoshop-compatible transform snapshots at every ViewBeat & GestureBeat start
  const keyTimes = Array.from(
    new Set([
      0,
      ...scene.viewBeats.map((v) => v.startSec),
      ...scene.gestureBeats.map((g) => g.startSec),
    ])
  ).sort((a, b) => a - b);

  const sampledKeyTransforms = keyTimes.map((t, idx) => {
    const ev = evaluateSceneFrame(scene, t, effectiveGestures, bundle.capabilities);
    const psPose = buildPhotoshopPoseExport(bundle, profile, {
      kind: 'live',
      ang: ev.expr.ang,
      yaw: ev.expr.yaw,
      pitch: ev.expr.pitch,
      bodyTurn: ev.expr.bodyTurn,
    });
    return {
      keyIndex: idx,
      timeSec: Number(t.toFixed(3)),
      view: ev.expr.ang,
      flipX: Boolean(ev.expr.flipX),
      gestureId: ev.activeGestureBeat?.gestureId ?? null,
      photoshopLayers: psPose.layers,
    };
  });

  return {
    schemaVersion: '1.0.0',
    exporter: 'Aren Rig Studio',
    exportedAt: new Date().toISOString(),
    rigSource: bundle.sourceName,
    capabilities: bundle.capabilities,
    gestureLibrary: gestures,
    scene: {
      name: scene.name,
      fps,
      durationSec: scene.durationSec,
      audioName: scene.audioName,
      transcriptName: scene.transcriptName,
      enableAutoBlink: scene.enableAutoBlink,
      enableHeadBob: scene.enableHeadBob,
      enableHairLag: scene.enableHairLag,
      enableSquashStretch: scene.enableSquashStretch,
      viewBeats: scene.viewBeats,
      gestureBeats: scene.gestureBeats,
      sceneGestures: scene.sceneGestures || [],
      pinnedCastIds: scene.pinnedCastIds || [],
      accents: scene.accents,
      transcript: scene.transcript,
    },
    frames,
    sampledKeyTransforms,
  };
}

function buildFfmpegScript(fps: number, audioFileName: string | null): string {
  const audioInput = audioFileName
    ? `-i "${audioFileName}"`
    : '# (opcional) agrega -i tu_audio.mp3 para mezclar sonido';
  const audioMap = audioFileName ? '-map 0:v -map 1:a -c:a aac -shortest' : '';
  return `#!/usr/bin/env bash
# Ensambla la secuencia PNG transparente sin pérdida a ProRes 4444 (.mov con alfa) o MP4
set -e

# 1. Video profesional sin pérdida con canal Alfa (After Effects / Premiere / DaVinci)
ffmpeg -y -framerate ${fps} -i frames/frame_%04d.png ${audioInput} -c:v prores_ks -profile:v 4444 -pix_fmt yuva444p10le ${audioMap} "${'scene_alpha_prores4444.mov'}"

# 2. Versión WebM transparente ligera (VP9 + Alfa)
# ffmpeg -y -framerate ${fps} -i frames/frame_%04d.png ${audioInput} -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 0 -crf 18 ${audioMap} "scene_alpha.webm"
`;
}

function buildAfterEffectsScript(fps: number, sceneName: string): string {
  return `// ExtendScript para Adobe After Effects (File > Scripts > Run Script File...)
(function () {
  var folder = Folder.selectDialog("Selecciona la carpeta 'frames' extraída del ZIP");
  if (!folder) return;
  var files = folder.getFiles("frame_*.png");
  if (!files || files.length === 0) {
    alert("No se encontraron archivos frame_*.png en la carpeta seleccionada.");
    return;
  }
  files.sort();
  var io = new ImportOptions(files[0]);
  io.sequence = true;
  io.forceAlphabetical = true;
  var item = app.project.importFile(io);
  item.mainSource.conformFrameRate = ${fps};
  var comp = app.project.items.addComp(
    ${JSON.stringify(sceneName || 'Aren_Escena')},
    item.width,
    item.height,
    1,
    files.length / ${fps},
    ${fps}
  );
  comp.layers.add(item);
  comp.openInViewer();
})();
`;
}

export async function exportLosslessPngZip(params: {
  scene: SceneProject;
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  gestures: GestureAction[];
  framing: CameraViewId;
  scale?: number;
  audioBlob?: Blob | null;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}): Promise<Blob> {
  const {
    scene,
    bundle,
    profile,
    gestures,
    framing,
    scale = 1,
    audioBlob,
    onProgress,
    signal,
  } = params;

  const fps = scene.fps || 24;
  const totalFrames = Math.max(1, Math.ceil(scene.durationSec * fps));
  const effectiveGestures = resolveEffectiveSceneGestures(gestures, scene);
  const viewBox = RIG_CONSTANTS.views[framing];
  const outW = Math.max(64, Math.round(viewBox.w * scale));
  const outH = Math.max(64, Math.round(viewBox.h * scale));

  const zip = new JSZip();
  const framesFolder = zip.folder('frames');
  if (!framesFolder) throw new Error('No se pudo inicializar la carpeta frames del ZIP.');

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;

  for (let i = 0; i < totalFrames; i++) {
    if (signal?.aborted) {
      throw new Error('Exportación cancelada por el usuario.');
    }
    const t = i / fps;
    const ev = evaluateSceneFrame(scene, t, effectiveGestures, bundle.capabilities);
    paintRigExportFrame(canvas, bundle, ev.expr, profile, outW, outH, framing);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Fallo al codificar frame PNG.'))),
        'image/png'
      );
    });
    const idxStr = String(i + 1).padStart(4, '0');
    framesFolder.file(`frame_${idxStr}.png`, pngBlob);

    onProgress?.(i + 1, totalFrames);
    // Yield to browser UI every 4 frames so progress bar stays fluid
    if (i % 4 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const sceneJson = buildSceneExportJson(scene, bundle, profile, gestures);
  zip.file('scene.json', JSON.stringify(sceneJson, null, 2));
  zip.file('AI_RECIPE.md', buildAiSceneRecipeMarkdown(bundle, gestures));
  zip.file('assemble_ffmpeg.sh', buildFfmpegScript(fps, scene.audioName));
  zip.file('after_effects_import.jsx', buildAfterEffectsScript(fps, scene.name));

  if (audioBlob && scene.audioName) {
    zip.file(scene.audioName, audioBlob);
  }

  return zip.generateAsync({ type: 'blob', compression: 'STORE' });
}

export async function exportWebmAlphaVideo(params: {
  scene: SceneProject;
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  gestures: GestureAction[];
  framing: CameraViewId;
  scale?: number;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}): Promise<Blob> {
  const { scene, bundle, profile, gestures, framing, scale = 0.75, onProgress, signal } = params;
  const fps = scene.fps || 24;
  const totalFrames = Math.max(1, Math.ceil(scene.durationSec * fps));
  const viewBox = RIG_CONSTANTS.views[framing];
  const outW = Math.max(64, Math.round(viewBox.w * scale));
  const outH = Math.max(64, Math.round(viewBox.h * scale));

  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;

  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: 8_000_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
    recorder.onerror = () => reject(new Error('Error grabando video WebM.'));
  });

  recorder.start();

  const frameMs = 1000 / fps;
  const effectiveGestures = resolveEffectiveSceneGestures(gestures, scene);
  for (let i = 0; i < totalFrames; i++) {
    if (signal?.aborted) {
      recorder.stop();
      throw new Error('Exportación WebM cancelada.');
    }
    const t = i / fps;
    const ev = evaluateSceneFrame(scene, t, effectiveGestures, bundle.capabilities);
    paintRigExportFrame(canvas, bundle, ev.expr, profile, outW, outH, framing);
    onProgress?.(i + 1, totalFrames);
    await new Promise((r) => setTimeout(r, frameMs));
  }

  recorder.stop();
  return stopped;
}
