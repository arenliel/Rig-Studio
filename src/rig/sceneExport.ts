import JSZip from 'jszip';
import { buildPhotoshopPoseExport } from './photoshopExport';
import { paintRigCompositionFrame, type SceneCompositionOptions } from './renderer';
import {
  evaluateSceneFrame,
  resolveEffectiveAnimatedGestures,
  resolveEffectiveSceneGestures,
  resolveSceneBackground,
  resolveSceneOutput,
  type GestureAction,
  type SceneProject,
} from './sceneDirector';
import type { AudioDynamicsForAi } from './audioLipSyncProbe';
import {
  buildAiContextPackage,
  buildDynamicAiPromptText,
  SCENE_SCHEMA_VERSION,
} from './sceneSchema';
import { loadAnimatedGestureLibrary } from './animatedGestures';
import type { CubemapFaceId } from './scene360';
import { mixAudioBlobsToWav } from './sceneAudioMix';
import type {
  AnimatedGesturePreset,
  CameraViewId,
  RigAssetBundle,
  RigPoseProfile,
} from '../types/rig';

export type ExportFramingMode = 'auto' | CameraViewId;

export const MAX_EXPORT_FRAMES = 7200;

export const VALID_EXPORT_FPS = [12, 24, 25, 30] as const;
export type ValidExportFps = (typeof VALID_EXPORT_FPS)[number];

export function resolveSceneFps(scene?: { fps?: number } | null): ValidExportFps {
  const raw = scene?.fps;
  if (raw === 12 || raw === 24 || raw === 25 || raw === 30) return raw;
  return 24;
}

export function assertExportFrameLimit(totalFrames: number, fps: number): void {
  if (!Number.isFinite(totalFrames) || totalFrames > MAX_EXPORT_FRAMES) {
    const maxSec = Math.floor(MAX_EXPORT_FRAMES / Math.max(1, fps));
    throw new Error(
      `La escena (${totalFrames} fotogramas) supera el límite seguro de exportación (${MAX_EXPORT_FRAMES} fotogramas, aprox. ${maxSec}s a ${fps} fps).`
    );
  }
}

export interface Mp4Capabilities {
  mp4Available: boolean;
  aacAvailable: boolean;
  ffmpeg: boolean;
}

export async function fetchMp4Capabilities(): Promise<Mp4Capabilities> {
  try {
    const res = await fetch('/api/export/capabilities');
    if (!res.ok) return { mp4Available: false, aacAvailable: false, ffmpeg: false };
    return (await res.json()) as Mp4Capabilities;
  } catch {
    return { mp4Available: false, aacAvailable: false, ffmpeg: false };
  }
}

function buildCompositionOpts(
  scene: SceneProject,
  activeFraming: CameraViewId,
  framingMode: ExportFramingMode,
  backgroundImage?: HTMLImageElement | null,
  opaqueFallbackColor?: string,
  backgroundCubemapFaces?: Partial<Record<CubemapFaceId, HTMLImageElement | null>>
): SceneCompositionOptions {
  const out = resolveSceneOutput(scene);
  const bg = resolveSceneBackground(scene);
  return {
    framing: framingMode === 'auto' ? activeFraming : framingMode,
    charScale: out.charScale,
    charOffsetX: out.charOffsetX,
    charOffsetY: out.charOffsetY,
    backgroundMode: bg.mode,
    backgroundColor: bg.color,
    backgroundImage: backgroundImage ?? null,
    backgroundCubemapFaces,
    background360Format: bg.bg360?.format ?? 'equirectangular',
    backgroundFit: bg.imageFit,
    backgroundOpacity: bg.imageOpacity,
    backgroundBlurPx: bg.imageBlurPx,
    backgroundScale: bg.imageScale,
    backgroundOffsetX: bg.imageOffsetX,
    backgroundOffsetY: bg.imageOffsetY,
    backgroundParallax: bg.parallaxStrength ?? 0,
    opaqueFallbackColor,
    showSafeGuides: false,
  };
}

function getScaledEvenDims(scene: SceneProject, scale: number): { outW: number; outH: number } {
  const out = resolveSceneOutput(scene);
  const rawW = Math.max(64, Math.round(out.width * scale));
  const rawH = Math.max(64, Math.round(out.height * scale));
  return {
    outW: rawW % 2 === 0 ? rawW : rawW - 1,
    outH: rawH % 2 === 0 ? rawH : rawH - 1,
  };
}

export function buildAiSceneRecipeMarkdown(
  bundle: RigAssetBundle,
  gestures: GestureAction[],
  scene?: SceneProject,
  userInstruction?: string,
  animatedGestures?: AnimatedGesturePreset[],
  audioDynamics?: AudioDynamicsForAi | null
): string {
  const placeholderScene: SceneProject = scene ?? {
    version: '1.0.0',
    name: 'Escena',
    fps: 24,
    durationSec: 10,
    audioName: null,
    transcriptName: null,
    transcript: null,
    viewBeats: [],
    gestureBeats: [],
    accents: [],
    enableAutoBlink: true,
    enableHeadBob: true,
    enableHairLag: true,
    enableSquashStretch: true,
    enableAudioPeakMouthScale: false,
  };
  const effectiveAnimated = resolveEffectiveAnimatedGestures(
    animatedGestures ?? loadAnimatedGestureLibrary(),
    placeholderScene
  );
  const pkg = buildAiContextPackage(
    placeholderScene,
    bundle,
    gestures,
    Boolean(scene),
    effectiveAnimated,
    audioDynamics
  );
  return buildDynamicAiPromptText(pkg, userInstruction);
}

/**
 * Clean editable scene JSON (source of truth ONLY — no redundant baked frame dumps).
 */
export function buildSceneExportJson(
  scene: SceneProject,
  bundle: RigAssetBundle,
  gestures: GestureAction[],
  animatedGestures: AnimatedGesturePreset[] = loadAnimatedGestureLibrary()
) {
  const fps = resolveSceneFps(scene);
  const effectiveAnimated = resolveEffectiveAnimatedGestures(animatedGestures, scene);
  const customAnimated = effectiveAnimated.filter((ag) => !ag.isBuiltIn);
  return {
    schemaVersion: SCENE_SCHEMA_VERSION,
    exporter: 'Aren Rig Studio',
    exportedAt: new Date().toISOString(),
    rigSource: bundle.sourceName,
    capabilities: bundle.capabilities,
    gestureLibrary: gestures,
    animatedGestureLibrary: customAnimated,
    scene: {
      name: scene.name,
      fps,
      legacyFps: scene.fps,
      animationStyle: scene.animationStyle ?? 'fluida',
      ...(scene.channelCadence ? { channelCadence: scene.channelCadence } : {}),
      durationSec: scene.durationSec,
      audioName: scene.audioName,
      transcriptName: scene.transcriptName,
      output: resolveSceneOutput(scene),
      background: resolveSceneBackground(scene),
      enableAutoBlink: scene.enableAutoBlink,
      enableHeadBob: scene.enableHeadBob,
      enableHairLag: scene.enableHairLag,
      enableSquashStretch: scene.enableSquashStretch,
      enableAudioPeakMouthScale: Boolean(scene.enableAudioPeakMouthScale),
      viewBeats: scene.viewBeats,
      gestureBeats: scene.gestureBeats,
      sceneGestures: scene.sceneGestures || [],
      sceneAnimatedGestures: scene.sceneAnimatedGestures || [],
      pinnedCastIds: scene.pinnedCastIds || [],
      accents: scene.accents,
      transcript: scene.transcript,
    },
  };
}

/**
 * Separate baked export containing evaluated per-frame states and Photoshop Free Transform snapshots
 * for After Effects / Photoshop automation pipelines.
 */
export function buildBakedSceneExportJson(
  scene: SceneProject,
  bundle: RigAssetBundle,
  profile: RigPoseProfile,
  gestures: GestureAction[],
  animatedGestures: AnimatedGesturePreset[] = loadAnimatedGestureLibrary()
) {
  const fps = resolveSceneFps(scene);
  const totalFrames = Math.max(1, Math.ceil(scene.durationSec * fps));
  assertExportFrameLimit(totalFrames, fps);
  const effectiveGestures = resolveEffectiveSceneGestures(gestures, scene);
  const effectiveAnimated = resolveEffectiveAnimatedGestures(animatedGestures, scene);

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
    const ev = evaluateSceneFrame(scene, t, effectiveGestures, bundle.capabilities, bundle.rigDefinition, effectiveAnimated);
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

  const keyTimes = Array.from(
    new Set([
      0,
      ...scene.viewBeats.map((v) => v.startSec),
      ...scene.gestureBeats.map((g) => g.startSec),
    ])
  ).sort((a, b) => a - b);

  const sampledKeyTransforms = keyTimes.map((t, idx) => {
    const ev = evaluateSceneFrame(scene, t, effectiveGestures, bundle.capabilities, bundle.rigDefinition, effectiveAnimated);
    const psPose = buildPhotoshopPoseExport(bundle, profile, {
      kind: 'live',
      ang: ev.expr.ang,
      yaw: ev.expr.yaw,
      pitch: ev.expr.pitch,
      bodyTurn: ev.expr.bodyTurn,
      bodyPitch: ev.expr.bodyPitch ?? 0,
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
    schemaVersion: SCENE_SCHEMA_VERSION,
    exporter: 'Aren Rig Studio (Baked AE/Photoshop)',
    exportedAt: new Date().toISOString(),
    rigSource: bundle.sourceName,
    canvasWidth: bundle.canvasWidth,
    canvasHeight: bundle.canvasHeight,
    fps,
    durationSec: scene.durationSec,
    totalFrames,
    frames,
    sampledKeyTransforms,
  };
}

export function sanitizeSafeZipEntryName(rawName: string): string {
  const normalized = rawName.replace(/\\/g, '/').replace(/\0/g, '');
  const base = normalized.split('/').pop() || 'audio.mp3';
  const cleaned = base
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^a-zA-Z0-9._ -]+/g, '_')
    .replace(/^\.+/, '')
    .trim();
  return cleaned.slice(0, 120) || 'audio.mp3';
}

export function escapeShellSingleQuoted(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

export function buildFfmpegScript(
  fps: number,
  audioFileName: string | null,
  outW: number,
  outH: number
): string {
  const safeAudioName = audioFileName ? sanitizeSafeZipEntryName(audioFileName) : null;
  const audioInput = safeAudioName
    ? `-i ${escapeShellSingleQuoted(safeAudioName)}`
    : '# (opcional) agrega -i tu_audio.mp3 para mezclar sonido';
  const audioMapMp4 = safeAudioName
    ? '-map 0:v:0 -map 1:a:0 -c:a aac -b:a 192k -ar 48000 -shortest'
    : '';
  const audioMapAlpha = safeAudioName ? '-map 0:v -map 1:a -c:a aac -shortest' : '';
  return `#!/usr/bin/env bash
# Ensambla la secuencia PNG (${outW}x${outH} @ ${fps}fps) en MP4 H.264, ProRes 4444 (alfa) o WebM (alfa)
set -e

# 1. MP4 compatible con YouTube / TikTok / Reels / Instagram (H.264 + AAC)
ffmpeg -y -framerate ${fps} -i frames/frame_%04d.png ${audioInput} -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" -c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p -movflags +faststart ${audioMapMp4} "scene_${outW}x${outH}.mp4"

# 2. Video profesional sin pérdida con canal Alfa (After Effects / Premiere / DaVinci)
# ffmpeg -y -framerate ${fps} -i frames/frame_%04d.png ${audioInput} -c:v prores_ks -profile:v 4444 -pix_fmt yuva444p10le ${audioMapAlpha} "scene_alpha_prores4444.mov"

# 3. Versión WebM transparente ligera (VP9 + Alfa)
# ffmpeg -y -framerate ${fps} -i frames/frame_%04d.png ${audioInput} -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 0 -crf 18 ${audioMapAlpha} "scene_alpha.webm"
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
  animatedGestures?: AnimatedGesturePreset[];
  framing: ExportFramingMode;
  scale?: number;
  backgroundImage?: HTMLImageElement | null;
  backgroundCubemapFaces?: Partial<Record<CubemapFaceId, HTMLImageElement | null>>;
  audioBlob?: Blob | null;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}): Promise<Blob> {
  const {
    scene,
    bundle,
    profile,
    gestures,
    animatedGestures,
    framing,
    scale = 1,
    backgroundImage,
    backgroundCubemapFaces,
    audioBlob,
    onProgress,
    signal,
  } = params;

  const fps = resolveSceneFps(scene);
  const totalFrames = Math.max(1, Math.ceil(scene.durationSec * fps));
  assertExportFrameLimit(totalFrames, fps);
  const effectiveGestures = resolveEffectiveSceneGestures(gestures, scene);
  const effectiveAnimated = resolveEffectiveAnimatedGestures(
    animatedGestures ?? loadAnimatedGestureLibrary(),
    scene
  );
  const { outW, outH } = getScaledEvenDims(scene, scale);

  const zip = new JSZip();
  const framesFolder = zip.folder('frames');
  if (!framesFolder) throw new Error('No se pudo inicializar la carpeta frames del ZIP.');

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) {
        throw new Error('Exportación cancelada por el usuario.');
      }
      const t = i / fps;
      const ev = evaluateSceneFrame(scene, t, effectiveGestures, bundle.capabilities, bundle.rigDefinition, effectiveAnimated);
      const compOpts = buildCompositionOpts(
        scene,
        ev.expr.view,
        framing,
        backgroundImage,
        undefined,
        backgroundCubemapFaces
      );
      paintRigCompositionFrame(canvas, bundle, ev.expr, profile, outW, outH, compOpts);

      const pngBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Fallo al codificar frame PNG.'))),
          'image/png'
        );
      });
      const idxStr = String(i + 1).padStart(4, '0');
      framesFolder.file(`frame_${idxStr}.png`, pngBlob);

      onProgress?.(i + 1, totalFrames);
      if (i % 4 === 0) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }
  } finally {
    releaseCanvas(canvas);
  }

  const safeAudioEntryName = scene.audioName ? sanitizeSafeZipEntryName(scene.audioName) : null;
  const sceneJson = buildSceneExportJson(scene, bundle, gestures, effectiveAnimated);
  const bakedJson = buildBakedSceneExportJson(scene, bundle, profile, gestures, effectiveAnimated);
  const aiPkg = buildAiContextPackage(scene, bundle, effectiveGestures, true, effectiveAnimated);
  zip.file('scene.json', JSON.stringify(sceneJson, null, 2));
  zip.file('bake_ae_ps.json', JSON.stringify(bakedJson, null, 2));
  zip.file('ai_context_package.json', JSON.stringify(aiPkg, null, 2));
  zip.file('assemble_ffmpeg.sh', buildFfmpegScript(fps, safeAudioEntryName, outW, outH));
  zip.file('after_effects_import.jsx', buildAfterEffectsScript(fps, scene.name));

  if (audioBlob && safeAudioEntryName) {
    zip.file(safeAudioEntryName, audioBlob);
  }

  return zip.generateAsync({ type: 'blob', compression: 'STORE' });
}

export async function exportWebmAlphaVideo(params: {
  scene: SceneProject;
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  gestures: GestureAction[];
  animatedGestures?: AnimatedGesturePreset[];
  framing: ExportFramingMode;
  scale?: number;
  backgroundImage?: HTMLImageElement | null;
  backgroundCubemapFaces?: Partial<Record<CubemapFaceId, HTMLImageElement | null>>;
  audioBlob?: Blob | null;
  secondaryAudioBlob?: Blob | null;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}): Promise<Blob> {
  const {
    scene,
    bundle,
    profile,
    gestures,
    animatedGestures,
    framing,
    scale = 0.75,
    backgroundImage,
    backgroundCubemapFaces,
    audioBlob,
    secondaryAudioBlob,
    onProgress,
    signal,
  } = params;
  const fps = resolveSceneFps(scene);
  const totalFrames = Math.max(1, Math.ceil(scene.durationSec * fps));
  assertExportFrameLimit(totalFrames, fps);
  const { outW, outH } = getScaledEvenDims(scene, scale);

  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
    ? 'video/webm;codecs=vp9,opus'
    : MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;

  const videoStream = canvas.captureStream(fps);
  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;
  const combinedTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

  const effectiveAudioBlob =
    audioBlob || secondaryAudioBlob
      ? await mixAudioBlobsToWav({
          primaryBlob: audioBlob,
          secondaryBlob: secondaryAudioBlob,
          secondaryConfig: scene.secondaryAudio,
          durationSec: scene.durationSec,
        }).catch(() => audioBlob ?? secondaryAudioBlob ?? null)
      : null;

  if (effectiveAudioBlob) {
    try {
      audioCtx = new AudioContext();
      const buf = await effectiveAudioBlob.arrayBuffer();
      const decoded = await audioCtx.decodeAudioData(buf);
      const dest = audioCtx.createMediaStreamDestination();
      audioSource = audioCtx.createBufferSource();
      audioSource.buffer = decoded;
      audioSource.connect(dest);
      const audioTrack = dest.stream.getAudioTracks()[0];
      if (audioTrack) combinedTracks.push(audioTrack);
    } catch {
      // Fallback gracefully to video-only WebM if browser cannot decode audio track
      if (audioCtx) {
        audioCtx.close().catch(() => {});
        audioCtx = null;
      }
      audioSource = null;
    }
  }

  const stream = new MediaStream(combinedTracks);
  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: 10_000_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  let cleanedUp = false;
  const cleanupMedia = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    if (audioSource) {
      try {
        audioSource.stop();
      } catch {
        // ignore
      }
      audioSource = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    for (const track of combinedTracks) {
      try {
        track.stop();
      } catch {
        // ignore
      }
    }
    for (const track of videoStream.getTracks()) {
      try {
        track.stop();
      } catch {
        // ignore
      }
    }
    releaseCanvas(canvas);
  };

  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      cleanupMedia();
      resolve(new Blob(chunks, { type: mime }));
    };
    recorder.onerror = () => {
      cleanupMedia();
      reject(new Error('Error grabando video WebM.'));
    };
  });

  try {
    recorder.start();
    if (audioSource && audioCtx) {
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }
      audioSource.start(0);
    }

    const frameMs = 1000 / fps;
    const effectiveGestures = resolveEffectiveSceneGestures(gestures, scene);
    const effectiveAnimated = resolveEffectiveAnimatedGestures(
      animatedGestures ?? loadAnimatedGestureLibrary(),
      scene
    );
    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) {
        if (recorder.state !== 'inactive') recorder.stop();
        cleanupMedia();
        throw new Error('Exportación WebM cancelada.');
      }
      const t = i / fps;
      const ev = evaluateSceneFrame(scene, t, effectiveGestures, bundle.capabilities, bundle.rigDefinition, effectiveAnimated);
      const compOpts = buildCompositionOpts(
        scene,
        ev.expr.view,
        framing,
        backgroundImage,
        undefined,
        backgroundCubemapFaces
      );
      paintRigCompositionFrame(canvas, bundle, ev.expr, profile, outW, outH, compOpts);
      onProgress?.(i + 1, totalFrames);
      await new Promise((r) => setTimeout(r, frameMs));
    }

    if (recorder.state !== 'inactive') recorder.stop();
    return await stopped;
  } catch (err) {
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    cleanupMedia();
    throw err;
  }
}

export async function exportMp4WithAudio(params: {
  scene: SceneProject;
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  gestures: GestureAction[];
  animatedGestures?: AnimatedGesturePreset[];
  framing: ExportFramingMode;
  scale?: number;
  backgroundImage?: HTMLImageElement | null;
  backgroundCubemapFaces?: Partial<Record<CubemapFaceId, HTMLImageElement | null>>;
  audioBlob?: Blob | null;
  secondaryAudioBlob?: Blob | null;
  onProgress?: (done: number, total: number, label: string) => void;
  signal?: AbortSignal;
}): Promise<Blob> {
  const {
    scene,
    bundle,
    profile,
    gestures,
    animatedGestures,
    framing,
    scale = 1,
    backgroundImage,
    backgroundCubemapFaces,
    audioBlob,
    secondaryAudioBlob,
    onProgress,
    signal,
  } = params;

  const fps = resolveSceneFps(scene);
  const totalFrames = Math.max(1, Math.ceil(scene.durationSec * fps));
  assertExportFrameLimit(totalFrames, fps);
  const outConfig = resolveSceneOutput(scene);
  const { outW, outH } = getScaledEvenDims(scene, scale);

  const sessionRes = await fetch('/api/export/mp4/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fps,
      width: outW,
      height: outH,
      totalFrames,
      frameFormat: 'jpg',
    }),
    signal,
  });

  if (!sessionRes.ok) {
    const errBody = await sessionRes.json().catch(() => ({} as { error?: string }));
    throw new Error(
      errBody.error ||
        'El codificador MP4 del servidor no está disponible. Puedes descargar la secuencia PNG con script FFmpeg.'
    );
  }

  const { sessionId } = (await sessionRes.json()) as { sessionId: string };
  let finished = false;

  const cleanupSession = () => {
    if (finished) return;
    fetch(`/api/export/mp4/session/${sessionId}`, { method: 'DELETE' }).catch(() => {});
  };

  try {
    const mixedAudioBlob =
      audioBlob || secondaryAudioBlob
        ? await mixAudioBlobsToWav({
            primaryBlob: audioBlob,
            secondaryBlob: secondaryAudioBlob,
            secondaryConfig: scene.secondaryAudio,
            durationSec: scene.durationSec,
          }).catch(() => audioBlob ?? secondaryAudioBlob ?? null)
        : null;

    if (mixedAudioBlob) {
      const uploadAudioName =
        secondaryAudioBlob && scene.secondaryAudio && !scene.secondaryAudio.muted
          ? 'mixed_audio.wav'
          : scene.audioName || 'audio.mp3';
      onProgress?.(0, totalFrames, 'Subiendo pista de audio…');
      const audioRes = await fetch(`/api/export/mp4/session/${sessionId}/audio`, {
        method: 'POST',
        headers: {
          'Content-Type': mixedAudioBlob.type || 'application/octet-stream',
          'X-Audio-Filename': uploadAudioName,
        },
        body: mixedAudioBlob,
        signal,
      });
      if (!audioRes.ok) {
        const errBody = await audioRes.json().catch(() => ({} as { error?: string }));
        throw new Error(errBody.error || 'No se pudo cargar la pista de audio en el servidor.');
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const effectiveGestures = resolveEffectiveSceneGestures(gestures, scene);
    const effectiveAnimated = resolveEffectiveAnimatedGestures(
      animatedGestures ?? loadAnimatedGestureLibrary(),
      scene
    );

    try {
      for (let i = 0; i < totalFrames; i++) {
        if (signal?.aborted) {
          throw new Error('Exportación MP4 cancelada por el usuario.');
        }
        const t = i / fps;
        const ev = evaluateSceneFrame(scene, t, effectiveGestures, bundle.capabilities, bundle.rigDefinition, effectiveAnimated);
        const compOpts = buildCompositionOpts(
          scene,
          ev.expr.view,
          framing,
          backgroundImage,
          outConfig.mp4FallbackColor,
          backgroundCubemapFaces
        );
        paintRigCompositionFrame(canvas, bundle, ev.expr, profile, outW, outH, compOpts);

        const frameBlob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('Fallo al codificar frame JPEG.'))),
            'image/jpeg',
            0.95
          );
        });

        const uploadRes = await fetch(`/api/export/mp4/session/${sessionId}/frame/${i}`, {
          method: 'POST',
          headers: { 'Content-Type': 'image/jpeg' },
          body: frameBlob,
          signal,
        });
        if (!uploadRes.ok) {
          const errBody = await uploadRes.json().catch(() => ({} as { error?: string }));
          throw new Error(errBody.error || `Error enviando frame ${i + 1}.`);
        }

        onProgress?.(i + 1, totalFrames, `Renderizando MP4 ${outW}×${outH}…`);
        if (i % 4 === 0) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }
    } finally {
      releaseCanvas(canvas);
    }

    onProgress?.(totalFrames, totalFrames, 'Codificando H.264 / AAC con FFmpeg…');
    const finalizeRes = await fetch(`/api/export/mp4/session/${sessionId}/finalize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: scene.name }),
      signal,
    });

    if (!finalizeRes.ok) {
      const errBody = await finalizeRes.json().catch(() => ({} as { error?: string }));
      throw new Error(errBody.error || 'FFmpeg falló al generar el MP4.');
    }

    finished = true;
    return await finalizeRes.blob();
  } catch (err) {
    cleanupSession();
    throw err;
  }
}

export interface SequenceExportSegment {
  scene: SceneProject;
  audioBlob?: Blob | null;
  secondaryAudioBlob?: Blob | null;
  backgroundImage?: HTMLImageElement | null;
  backgroundCubemapFaces?: Partial<Record<CubemapFaceId, HTMLImageElement | null>>;
}

/**
 * Renders multiple complete scenes sequentially into one stitched WebM video
 * with each scene's own background, beats, and mixed voice + BGM/SFX audio.
 */
export async function exportStitchedSequenceWebm(params: {
  segments: SequenceExportSegment[];
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  gestures: GestureAction[];
  animatedGestures?: AnimatedGesturePreset[];
  framing: ExportFramingMode;
  scale?: number;
  onProgress?: (done: number, total: number, label: string) => void;
  signal?: AbortSignal;
}): Promise<Blob> {
  const {
    segments,
    bundle,
    profile,
    gestures,
    animatedGestures,
    framing,
    scale = 0.75,
    onProgress,
    signal,
  } = params;
  if (segments.length === 0) {
    throw new Error('No hay escenas en la secuencia para exportar.');
  }

  const refScene = segments[0].scene;
  const fps = resolveSceneFps(refScene);
  const { outW, outH } = getScaledEvenDims(refScene, scale);
  const totalFrames = segments.reduce(
    (sum, seg) => sum + Math.max(1, Math.ceil(seg.scene.durationSec * fps)),
    0
  );
  assertExportFrameLimit(totalFrames, fps);

  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
    ? 'video/webm;codecs=vp9,opus'
    : MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const videoStream = canvas.captureStream(fps);
  const combinedTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

  // Mix each scene's audio onto a single stitched AudioBuffer
  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;
  const hasAnyAudio = segments.some((s) => s.audioBlob || s.secondaryAudioBlob);

  if (hasAnyAudio && typeof AudioContext !== 'undefined') {
    try {
      audioCtx = new AudioContext();
      const sampleRate = audioCtx.sampleRate || 48000;
      const totalSec = segments.reduce((sum, s) => sum + Math.max(0.1, s.scene.durationSec), 0);
      const stitched = audioCtx.createBuffer(2, Math.max(1, Math.ceil(totalSec * sampleRate)), sampleRate);
      let cursorSamples = 0;

      for (const seg of segments) {
        const segDur = Math.max(0.1, seg.scene.durationSec);
        const segSamples = Math.max(1, Math.ceil(segDur * sampleRate));
        if (seg.audioBlob || seg.secondaryAudioBlob) {
          const mixed = await mixAudioBlobsToWav({
            primaryBlob: seg.audioBlob,
            secondaryBlob: seg.secondaryAudioBlob,
            secondaryConfig: seg.scene.secondaryAudio,
            durationSec: segDur,
            sampleRate,
          }).catch(() => null);
          if (mixed) {
            const decoded = await audioCtx.decodeAudioData(await mixed.arrayBuffer()).catch(() => null);
            if (decoded) {
              for (let ch = 0; ch < 2; ch++) {
                const src = decoded.getChannelData(Math.min(ch, decoded.numberOfChannels - 1));
                const dst = stitched.getChannelData(ch);
                const copyLen = Math.min(src.length, segSamples, dst.length - cursorSamples);
                for (let i = 0; i < copyLen; i++) {
                  dst[cursorSamples + i] = src[i];
                }
              }
            }
          }
        }
        cursorSamples += segSamples;
      }

      const dest = audioCtx.createMediaStreamDestination();
      audioSource = audioCtx.createBufferSource();
      audioSource.buffer = stitched;
      audioSource.connect(dest);
      const track = dest.stream.getAudioTracks()[0];
      if (track) combinedTracks.push(track);
    } catch {
      if (audioCtx) {
        audioCtx.close().catch(() => {});
        audioCtx = null;
      }
      audioSource = null;
    }
  }

  const stream = new MediaStream(combinedTracks);
  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: 10_000_000,
  });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    try {
      audioSource?.stop();
    } catch {
      // ignore
    }
    audioCtx?.close().catch(() => {});
    for (const tr of combinedTracks) {
      try {
        tr.stop();
      } catch {
        // ignore
      }
    }
    for (const tr of videoStream.getTracks()) {
      try {
        tr.stop();
      } catch {
        // ignore
      }
    }
    releaseCanvas(canvas);
  };

  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      cleanup();
      resolve(new Blob(chunks, { type: mime }));
    };
    recorder.onerror = () => {
      cleanup();
      reject(new Error('Error grabando la secuencia de escenas en WebM.'));
    };
  });

  try {
    recorder.start();
    if (audioSource && audioCtx) {
      if (audioCtx.state === 'suspended') await audioCtx.resume().catch(() => {});
      audioSource.start(0);
    }

    const frameMs = 1000 / fps;
    let rendered = 0;

    for (let sIdx = 0; sIdx < segments.length; sIdx++) {
      const seg = segments[sIdx];
      const segFrames = Math.max(1, Math.ceil(seg.scene.durationSec * fps));
      const effGestures = resolveEffectiveSceneGestures(gestures, seg.scene);
      const effAnimated = resolveEffectiveAnimatedGestures(
        animatedGestures ?? loadAnimatedGestureLibrary(),
        seg.scene
      );

      for (let i = 0; i < segFrames; i++) {
        if (signal?.aborted) {
          if (recorder.state !== 'inactive') recorder.stop();
          cleanup();
          throw new Error('Exportación de secuencia cancelada.');
        }
        const t = i / fps;
        const ev = evaluateSceneFrame(
          seg.scene,
          t,
          effGestures,
          bundle.capabilities,
          bundle.rigDefinition,
          effAnimated
        );
        const compOpts = buildCompositionOpts(
          seg.scene,
          ev.expr.view,
          framing,
          seg.backgroundImage,
          undefined,
          seg.backgroundCubemapFaces
        );
        paintRigCompositionFrame(canvas, bundle, ev.expr, profile, outW, outH, compOpts);
        rendered += 1;
        onProgress?.(
          rendered,
          totalFrames,
          `Escena ${sIdx + 1}/${segments.length}: ${seg.scene.name}`
        );
        await new Promise((r) => setTimeout(r, frameMs));
      }
    }

    if (recorder.state !== 'inactive') recorder.stop();
    return await stopped;
  } catch (err) {
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    cleanup();
    throw err;
  }
}
