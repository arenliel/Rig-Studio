import type { ParsedTranscript } from './elevenLabsParser';
import type { GestureBeat, SceneProject, ViewBeat } from './sceneDirector';
import type { SceneTracksSnapshot } from './sceneLocksAndEasing';

export interface ScopedBeatTarget {
  kind: 'view' | 'gesture';
  beatId: string;
}

export function isAiGeneratedTranscript(
  transcript?: ParsedTranscript | null,
  transcriptName?: string | null
): boolean {
  if (!transcript) return false;
  const name = (transcriptName || '').trim();
  return name.startsWith('IA:') || name.startsWith('Offline:');
}

/**
 * Resets audio, transcript, and timeline beats together while preserving visual output/background/FPS preferences.
 * Guarantees the mutual pairing rule: if JSON is removed, audio and scene are discarded, and vice versa.
 */
export function createClearedPairedScene(prev: SceneProject, defaultDurationSec = 12): SceneProject {
  const dur = Math.max(0.5, defaultDurationSec);
  return {
    ...prev,
    name: 'Escena 01',
    durationSec: dur,
    audioName: null,
    transcriptName: null,
    transcript: null,
    viewBeats: [
      {
        id: 'vb_0',
        startSec: 0,
        endSec: dur,
        ang: 'q3',
        flipX: false,
        framing: 'bust',
        transition: 'cut',
        transitionFrames: 6,
      },
    ],
    gestureBeats: [
      {
        id: 'gb_0',
        startSec: 0,
        endSec: dur,
        gestureId: 'escucha_neutro',
      },
    ],
    accents: [],
    sceneGestures: undefined,
    sceneAnimatedGestures: undefined,
    pinnedCastIds: [],
  };
}

export function extractTranscriptExcerpt(
  transcript: ParsedTranscript | null | undefined,
  startSec: number,
  endSec: number
): string {
  if (!transcript || !Array.isArray(transcript.words)) return '';
  return transcript.words
    .filter((w) => !w.isAmbientTag && w.endSec >= startSec - 0.05 && w.startSec <= endSec + 0.05)
    .map((w) => w.text)
    .join(' ')
    .trim();
}

export function buildScopedAiInstruction(
  scene: SceneProject,
  target: ScopedBeatTarget,
  userNote?: string
): string {
  const cleanNote = (userNote || '').trim();
  if (target.kind === 'view') {
    const idx = scene.viewBeats.findIndex((v) => v.id === target.beatId);
    const beat = idx >= 0 ? scene.viewBeats[idx] : undefined;
    if (!beat) return cleanNote;
    const prev = idx > 0 ? scene.viewBeats[idx - 1] : undefined;
    const next = idx >= 0 && idx < scene.viewBeats.length - 1 ? scene.viewBeats[idx + 1] : undefined;
    const excerpt = extractTranscriptExcerpt(scene.transcript, beat.startSec, beat.endSec);
    return [
      `REDACCIÓN ACOTADA A UN SOLO PLANO (NO modifiques tiempos ni otros bloques de la escena).`,
      `Plano objetivo: ${beat.id} en [${beat.startSec.toFixed(2)}s – ${beat.endSec.toFixed(2)}s].`,
      prev ? `Plano anterior: ${prev.ang}${prev.flipX ? ' Inv.' : ''} · ${prev.framing}.` : 'Sin plano anterior.',
      next ? `Plano siguiente: ${next.ang}${next.flipX ? ' Inv.' : ''} · ${next.framing}.` : 'Sin plano siguiente.',
      excerpt ? `Diálogo en este plano: "${excerpt}".` : '',
      cleanNote ? `Indicaciones del director: ${cleanNote}` : 'Mejora ángulo, encuadre y transición manteniendo continuidad.',
    ]
      .filter(Boolean)
      .join(' ');
  }

  const idx = scene.gestureBeats.findIndex((g) => g.id === target.beatId);
  const beat = idx >= 0 ? scene.gestureBeats[idx] : undefined;
  if (!beat) return cleanNote;
  const prev = idx > 0 ? scene.gestureBeats[idx - 1] : undefined;
  const next = idx >= 0 && idx < scene.gestureBeats.length - 1 ? scene.gestureBeats[idx + 1] : undefined;
  const excerpt = extractTranscriptExcerpt(scene.transcript, beat.startSec, beat.endSec);
  return [
    `REDACCIÓN ACOTADA A UNA SOLA LÍNEA / ACTUACIÓN (NO modifiques tiempos ni otros bloques de la escena).`,
    `Línea objetivo: ${beat.id} en [${beat.startSec.toFixed(2)}s – ${beat.endSec.toFixed(2)}s].`,
    prev ? `Línea anterior: gesto ${prev.gestureId}.` : 'Sin línea anterior.',
    next ? `Línea siguiente: gesto ${next.gestureId}.` : 'Sin línea siguiente.',
    excerpt ? `Diálogo en esta línea: "${excerpt}".` : '',
    cleanNote ? `Indicaciones del director: ${cleanNote}` : 'Mejora expresión y pose corporal manteniendo continuidad.',
  ]
    .filter(Boolean)
    .join(' ');
}

function overlapSec(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
}

function pickBestMatchingView(
  target: ViewBeat,
  candidates: ViewBeat[]
): ViewBeat | undefined {
  if (candidates.length === 0) return undefined;
  const byId = candidates.find((c) => c.id === target.id);
  if (byId) return byId;
  let best = candidates[0];
  let bestOv = overlapSec(target.startSec, target.endSec, best.startSec, best.endSec);
  for (let i = 1; i < candidates.length; i++) {
    const ov = overlapSec(target.startSec, target.endSec, candidates[i].startSec, candidates[i].endSec);
    if (ov > bestOv) {
      bestOv = ov;
      best = candidates[i];
    }
  }
  return best;
}

function pickBestMatchingGesture(
  target: GestureBeat,
  candidates: GestureBeat[]
): GestureBeat | undefined {
  if (candidates.length === 0) return undefined;
  const byId = candidates.find((c) => c.id === target.id);
  if (byId) return byId;
  let best = candidates[0];
  let bestOv = overlapSec(target.startSec, target.endSec, best.startSec, best.endSec);
  for (let i = 1; i < candidates.length; i++) {
    const ov = overlapSec(target.startSec, target.endSec, candidates[i].startSec, candidates[i].endSec);
    if (ov > bestOv) {
      bestOv = ov;
      best = candidates[i];
    }
  }
  return best;
}

/**
 * Applies a scoped AI proposal ONLY to the target ViewBeat or GestureBeat,
 * strictly preserving its exact [startSec, endSec] time window, id, lock state,
 * and every other block in the scene.
 */
export function applyScopedBeatProposal(
  scene: SceneProject,
  target: ScopedBeatTarget,
  proposed: SceneTracksSnapshot
): { scene: SceneProject; applied: boolean; reason?: 'locked' | 'missing' | 'no_match' } {
  if (target.kind === 'view') {
    const cur = scene.viewBeats.find((v) => v.id === target.beatId);
    if (!cur) return { scene, applied: false, reason: 'missing' };
    if (cur.locked) return { scene, applied: false, reason: 'locked' };
    const match = pickBestMatchingView(cur, proposed.viewBeats);
    if (!match) return { scene, applied: false, reason: 'no_match' };
    const replaced: ViewBeat = {
      ...cur,
      ang: match.ang,
      flipX: match.flipX,
      framing: match.framing,
      transition: match.transition,
      transitionFrames: match.transitionFrames,
      cameraMotion: match.cameraMotion,
      zoomMode: match.zoomMode,
      zoomAmount: match.zoomAmount,
      stageFrom: match.stageFrom,
      stageTo: match.stageTo,
      stageMoveStyle: match.stageMoveStyle,
      stageMoveDurationSec: match.stageMoveDurationSec,
      // Strict window preservation
      id: cur.id,
      startSec: cur.startSec,
      endSec: cur.endSec,
      locked: cur.locked,
    };
    return {
      scene: {
        ...scene,
        viewBeats: scene.viewBeats.map((v) => (v.id === cur.id ? replaced : v)),
      },
      applied: true,
    };
  }

  const cur = scene.gestureBeats.find((g) => g.id === target.beatId);
  if (!cur) return { scene, applied: false, reason: 'missing' };
  if (cur.locked) return { scene, applied: false, reason: 'locked' };
  const match = pickBestMatchingGesture(cur, proposed.gestureBeats);
  if (!match) return { scene, applied: false, reason: 'no_match' };
  const replaced: GestureBeat = {
    ...cur,
    gestureId: match.gestureId,
    bodyPoseId: match.bodyPoseId,
    entryDynamic: match.entryDynamic,
    overrides: match.overrides,
    note: match.note,
    // Strict window preservation
    id: cur.id,
    startSec: cur.startSec,
    endSec: cur.endSec,
    locked: cur.locked,
  };
  return {
    scene: {
      ...scene,
      gestureBeats: scene.gestureBeats.map((g) => (g.id === cur.id ? replaced : g)),
    },
    applied: true,
  };
}

/**
 * Projects a scoped AI proposal onto a full SceneTracksSnapshot containing ONLY the changed
 * target beat while leaving every other beat identical, so SceneAiDiffModal shows the exact single-beat diff.
 */
export function buildScopedPreviewSnapshot(
  scene: SceneProject,
  target: ScopedBeatTarget,
  proposed: SceneTracksSnapshot
): SceneTracksSnapshot {
  const res = applyScopedBeatProposal(scene, target, proposed);
  return {
    viewBeats: res.scene.viewBeats,
    gestureBeats: res.scene.gestureBeats,
    accents: res.scene.accents,
  };
}
