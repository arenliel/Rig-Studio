import {
  BookOpen,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileAudio,
  FileJson,
  Film,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatMouthLabel, HEAD_ANGLE_LABELS, RIG_CONSTANTS } from '../rig/defaultProfiles';
import {
  buildSpeechEnvelopeBars,
  decodeAudioWaveform,
  parseElevenLabsJson,
  type ParsedTranscript,
} from '../rig/elevenLabsParser';
import { getCameraViewsForBundle, paintRigStage, paintRigThumbnail } from '../rig/renderer';
import {
  autoDirectSceneFromTranscript,
  captureExpressionAsGesture,
  DEFAULT_GESTURES,
  directOyeAndreaFuriousScene,
  evaluateSceneFrame,
  GESTURE_CATEGORIES,
  GESTURE_CATEGORY_LABEL,
  GESTURE_DYNAMIC_LABELS,
  getSceneCastEntries,
  resolveEffectiveSceneGestures,
  VIEW_TRANSITION_LABELS,
  type GestureAction,
  type GestureBeat,
  type GestureCategory,
  type GestureEntryDynamic,
  type SceneProject,
  type ViewBeat,
  type ViewTransitionDynamic,
} from '../rig/sceneDirector';
import {
  buildAiSceneRecipeMarkdown,
  buildSceneExportJson,
  exportLosslessPngZip,
  exportWebmAlphaVideo,
} from '../rig/sceneExport';
import type {
  BrowState,
  CameraViewId,
  ExpressionState,
  EyeState,
  HeadAngle,
  MouthChartId,
  MouthLetter,
  RigAssetBundle,
  RigPoseProfile,
} from '../types/rig';

export interface SceneGestureEditRequest {
  gesture: GestureAction;
  sceneName: string;
  targetBeatId?: string;
  isNew: boolean;
  isMasterOverride: boolean;
  previewAng: HeadAngle;
  previewFlipX: boolean;
  previewFraming: CameraViewId;
}

export interface SceneGestureCommitSignal {
  nonce: number;
  action: 'save_scene' | 'save_library' | 'revert';
  gesture: GestureAction;
  targetBeatId?: string;
}

interface SceneDirectorViewProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  studioExpr: ExpressionState;
  library: GestureAction[];
  onEditGestureInStudio: (req: SceneGestureEditRequest) => void;
  pendingGestureCommit: SceneGestureCommitSignal | null;
}

const SCENE_STORAGE_KEY = 'aren-rig-studio-scene-v1';

function formatTimecode(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(2).padStart(5, '0')}`;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function createInitialScene(): SceneProject {
  try {
    const raw = localStorage.getItem(SCENE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SceneProject;
      if (parsed && Array.isArray(parsed.viewBeats) && Array.isArray(parsed.gestureBeats)) {
        return parsed;
      }
    }
  } catch {
    // ignore corrupted localStorage
  }
  return {
    version: '1.0.0',
    name: 'Escena 01',
    fps: 24,
    durationSec: 12,
    audioName: null,
    transcriptName: null,
    transcript: null,
    viewBeats: [
      {
        id: 'vb_0',
        startSec: 0,
        endSec: 12,
        ang: 'q3',
        flipX: false,
        framing: 'bust',
        transition: 'cut',
        transitionFrames: 4,
      },
    ],
    gestureBeats: [
      {
        id: 'gb_0',
        startSec: 0,
        endSec: 12,
        gestureId: 'escucha_neutro',
      },
    ],
    accents: [
      { id: 'ac_init_blk', timeSec: 2.2, kind: 'blink', durationSec: 0.16 },
    ],
    enableAutoBlink: true,
    enableHeadBob: true,
    enableHairLag: true,
    enableSquashStretch: true,
  };
}

interface GestureThumbCardProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  gesture: GestureAction;
  previewAng: HeadAngle;
  previewFlipX: boolean;
  isActive: boolean;
  statusText?: string;
  onApply: () => void;
  onEdit: () => void;
  onDelete?: () => void;
}

function GestureThumbCard({
  bundle,
  profile,
  gesture,
  previewAng,
  previewFlipX,
  isActive,
  statusText,
  onApply,
  onEdit,
  onDelete,
}: GestureThumbCardProps) {
  const cvRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    paintRigThumbnail(
      cv,
      bundle,
      {
        ...gesture.patch,
        ang: previewAng,
        view: 'bust',
        flipX: previewFlipX,
        preserveMoleSide: true,
        yaw: gesture.patch.headYaw,
        pitch: gesture.patch.headPitch,
        neck: 0,
        hairX: 0,
        hairY: 0,
        shadowFollow: true,
        clip: true,
        bpivot: 'center',
        mouthMode: 'rest',
        rest: gesture.patch.restMouth,
        letter: 'A',
        legsMode: 'auto',
        tsh: null,
        bodyDy: 0,
        hairDy: 0,
      },
      profile,
      getCameraViewsForBundle(bundle).face,
      110
    );
  }, [bundle, profile, gesture, previewAng, previewFlipX]);

  return (
    <div
      className={`rounded-md border overflow-hidden transition-colors flex flex-col ${
        isActive
          ? 'border-blue-500 bg-blue-600/15'
          : 'border-slate-800 bg-[#0F172A] hover:border-slate-700'
      }`}
    >
      <button
        type="button"
        onClick={onApply}
        className="w-full text-left cursor-pointer flex-1"
        title={`${gesture.description} (clic para aplicar al beat)`}
      >
        <div className="stage-checker aspect-square flex items-center justify-center p-1">
          <canvas ref={cvRef} className="max-w-full max-h-full object-contain" />
        </div>
        <div className="px-2 py-1.5 border-t border-slate-800/80">
          <div className="text-[11px] font-medium text-slate-100 truncate">
            {gesture.name}
          </div>
          <div className="text-[10px] text-slate-400 truncate">
            {GESTURE_CATEGORY_LABEL[gesture.category] ?? gesture.category} ·{' '}
            {GESTURE_DYNAMIC_LABELS[gesture.entryDynamic]}
          </div>
          {statusText && (
            <div className="text-[10px] text-amber-300/90 truncate mt-0.5">{statusText}</div>
          )}
        </div>
      </button>
      <div className="flex border-t border-slate-800/80 divide-x divide-slate-800/80">
        <button
          type="button"
          onClick={onEdit}
          className="flex-1 py-1 text-[10px] text-slate-300 hover:bg-slate-800 hover:text-white flex items-center justify-center gap-1 cursor-pointer"
        >
          <Pencil className="w-2.5 h-2.5" />
          Editar
        </button>
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="px-2 py-1 text-[10px] text-red-300 hover:bg-red-500/15 cursor-pointer"
            title="Quitar de esta escena"
          >
            <Trash2 className="w-2.5 h-2.5" />
          </button>
        )}
      </div>
    </div>
  );
}

export function SceneDirectorView({
  bundle,
  profile,
  studioExpr,
  library,
  onEditGestureInStudio,
  pendingGestureCommit,
}: SceneDirectorViewProps) {
  const [scene, setScene] = useState<SceneProject>(createInitialScene);
  const [inspectorTab, setInspectorTab] = useState<'gestures' | 'view' | 'beat'>('gestures');
  const [showLibraryPicker, setShowLibraryPicker] = useState(false);
  const [pickerCategory, setPickerCategory] = useState<'all' | GestureCategory>('all');

  const [selectedViewBeatId, setSelectedViewBeatId] = useState<string>(
    scene.viewBeats[0]?.id ?? 'vb_0'
  );
  const [selectedGestureBeatId, setSelectedGestureBeatId] = useState<string>(
    scene.gestureBeats[0]?.id ?? 'gb_0'
  );
  const [selectedWordIdx, setSelectedWordIdx] = useState<number | null>(null);

  const [playing, setPlaying] = useState(false);
  const [timeSec, setTimeSec] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [waveformBars, setWaveformBars] = useState<number[]>(() =>
    new Array(180).fill(0.08)
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [newGestureName, setNewGestureName] = useState('');
  const lastProcessedCommitRef = useRef<number>(0);

  // Export UI state
  const [showExportPanel, setShowExportPanel] = useState(false);
  const [exportFraming, setExportFraming] = useState<CameraViewId>('bust');
  const [exportScale, setExportScale] = useState<0.5 | 0.75 | 1>(0.75);
  const [exportProgress, setExportProgress] = useState<{
    active: boolean;
    label: string;
    done: number;
    total: number;
  } | null>(null);

  const stageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastRafRef = useRef<number>(0);

  // Persist scene locally (Master Library is persisted in App)
  useEffect(() => {
    try {
      localStorage.setItem(SCENE_STORAGE_KEY, JSON.stringify(scene));
    } catch {
      // ignore quota
    }
  }, [scene]);

  const effectiveGestures = useMemo(
    () => resolveEffectiveSceneGestures(library, scene),
    [library, scene]
  );

  const sceneCast = useMemo(
    () => getSceneCastEntries(library, scene),
    [library, scene]
  );

  // Cleanup audio URL on unmount
  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  // Playback sync loop (locks to <audio> clock when audio is loaded, RAF otherwise)
  useEffect(() => {
    if (!playing) return;
    lastRafRef.current = performance.now();
    let rafId = 0;

    const audioEl = audioRef.current;
    if (audioEl && audioUrl) {
      audioEl.currentTime = Math.min(timeSec, scene.durationSec);
      audioEl.play().catch(() => {});
    }

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastRafRef.current) / 1000);
      lastRafRef.current = now;

      if (audioEl && audioUrl && !audioEl.paused) {
        const cur = audioEl.currentTime;
        if (cur >= scene.durationSec) {
          audioEl.pause();
          setTimeSec(0);
          setPlaying(false);
          return;
        }
        setTimeSec(cur);
      } else {
        setTimeSec((prev) => {
          const next = prev + dt;
          if (next >= scene.durationSec) {
            setPlaying(false);
            return 0;
          }
          return next;
        });
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (audioEl && !audioEl.paused) audioEl.pause();
    };
  }, [playing, audioUrl, scene.durationSec]);

  const seekTo = (nextSec: number) => {
    const clamped = Math.max(0, Math.min(scene.durationSec, nextSec));
    setTimeSec(clamped);
    if (audioRef.current && audioUrl) {
      audioRef.current.currentTime = clamped;
    }
  };

  const frameEval = useMemo(
    () => evaluateSceneFrame(scene, timeSec, effectiveGestures, bundle.capabilities),
    [scene, timeSec, effectiveGestures, bundle.capabilities]
  );

  // Paint stage canvas
  useEffect(() => {
    const cv = stageCanvasRef.current;
    if (!cv) return;
    paintRigStage(cv, bundle, frameEval.expr, profile, {
      view: frameEval.expr.view,
      onionSkinZero: false,
      showGizmo: false,
    });
  }, [bundle, profile, frameEval.expr]);

  // Apply parsed transcript & run local rules director (or furious Oye Andrea preset)
  const applyParsedTranscript = (
    parsed: ParsedTranscript,
    sourceName: string,
    keepAudioDuration?: number
  ) => {
    const finalDur = keepAudioDuration
      ? Math.max(keepAudioDuration, parsed.durationSec)
      : parsed.durationSec;
    const isOyeAndrea = sourceName === 'Oye-Andrea_e1949f48.json';
    const normalizedTranscript = { ...parsed, durationSec: finalDur };
    const directed = isOyeAndrea
      ? directOyeAndreaFuriousScene(
          normalizedTranscript,
          bundle.capabilities,
          effectiveGestures
        )
      : autoDirectSceneFromTranscript(
          normalizedTranscript,
          bundle.capabilities,
          effectiveGestures
        );
    setScene((prev) => ({
      ...prev,
      name: isOyeAndrea ? 'Oye Andrea (Furia)' : prev.name,
      transcriptName: sourceName,
      durationSec: finalDur,
      transcript: normalizedTranscript,
      viewBeats: directed.viewBeats,
      gestureBeats: directed.gestureBeats,
      accents: directed.accents,
      pinnedCastIds: [],
    }));
    if (!audioUrl) {
      setWaveformBars(buildSpeechEnvelopeBars(parsed.words, finalDur, 180));
    }
    setSelectedViewBeatId(directed.viewBeats[0]?.id ?? 'vb_0');
    setSelectedGestureBeatId(directed.gestureBeats[0]?.id ?? 'gb_0');
    setTimeSec(0);
    setPlaying(false);
    setNotice(
      isOyeAndrea
        ? 'Demo "Oye Andrea" dirigido: inicia Frontal (0) + Neutral y escala a furia contenida y explosiva.'
        : `Transcritas ${parsed.words.filter((w) => !w.isAmbientTag).length} palabras y autogenerados ${directed.gestureBeats.length} bloques de actuación + ${directed.viewBeats.length} cambios de vista.`
    );
  };

  const handleLoadAudioFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const buf = await file.arrayBuffer();
      const { durationSec, bars } = await decodeAudioWaveform(buf, 180);
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      const url = URL.createObjectURL(file);
      setAudioUrl(url);
      setAudioBlob(file);
      setWaveformBars(bars);
      setScene((prev) => {
        const nextDur = Math.max(durationSec, prev.transcript?.durationSec ?? 0);
        const updatedViews = prev.viewBeats.map((v, i) =>
          i === prev.viewBeats.length - 1 ? { ...v, endSec: nextDur } : v
        );
        const updatedGestures = prev.gestureBeats.map((g, i) =>
          i === prev.gestureBeats.length - 1 ? { ...g, endSec: nextDur } : g
        );
        return {
          ...prev,
          audioName: file.name,
          durationSec: nextDur,
          viewBeats: updatedViews,
          gestureBeats: updatedGestures,
        };
      });
      setNotice(`Audio "${file.name}" cargado (${durationSec.toFixed(2)}s).`);
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : 'No se pudo decodificar el archivo de audio.'
      );
    }
  };

  const handleLoadJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const text = await file.text();
      const parsedJson = JSON.parse(text) as Record<string, unknown>;
      // Support re-importing an exported or AI-modified Aren Rig Studio scene.json cleanly!
      if (parsedJson.exporter === 'Aren Rig Studio' && parsedJson.scene) {
        const importedScene = parsedJson.scene as SceneProject;
        const masterMap = new Map(library.map((g) => [g.id, g]));
        const nextSceneGestures = new Map<string, GestureAction>(
          (importedScene.sceneGestures || []).map((g) => [g.id, g])
        );
        // Any custom or modified expressions inside exported gestureLibrary become scene-local
        // so importing an AI scene never overwrites the user's Master Library automatically.
        if (Array.isArray(parsedJson.gestureLibrary)) {
          for (const g of parsedJson.gestureLibrary as GestureAction[]) {
            const masterMatch = masterMap.get(g.id);
            if (!masterMatch || JSON.stringify(masterMatch.patch) !== JSON.stringify(g.patch)) {
              if (!nextSceneGestures.has(g.id)) {
                nextSceneGestures.set(g.id, g);
              }
            }
          }
        }
        const normalizedScene: SceneProject = {
          ...importedScene,
          version: '1.0.0',
          sceneGestures: Array.from(nextSceneGestures.values()),
        };
        setScene(normalizedScene);
        if (!audioUrl && normalizedScene.transcript) {
          setWaveformBars(
            buildSpeechEnvelopeBars(
              normalizedScene.transcript.words,
              normalizedScene.durationSec,
              180
            )
          );
        }
        setSelectedViewBeatId(normalizedScene.viewBeats[0]?.id ?? 'vb_0');
        setSelectedGestureBeatId(normalizedScene.gestureBeats[0]?.id ?? 'gb_0');
        setTimeSec(0);
        setNotice(
          `Escena "${normalizedScene.name}" importada (las actuaciones nuevas/editadas quedaron aisladas en esta escena).`
        );
        return;
      }

      const parsedTranscript = parseElevenLabsJson(parsedJson);
      applyParsedTranscript(
        parsedTranscript,
        file.name,
        audioRef.current?.duration && Number.isFinite(audioRef.current.duration)
          ? audioRef.current.duration
          : undefined
      );
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : 'Error leyendo el JSON de ElevenLabs.'
      );
    }
  };

  const handleLoadDemoOyeAndrea = async () => {
    try {
      const res = await fetch('/assets/aistudio/Oye-Andrea_e1949f48.json');
      if (!res.ok) throw new Error('No se encontró el archivo demo.');
      const raw = await res.json();
      const parsed = parseElevenLabsJson(raw);
      applyParsedTranscript(
        parsed,
        'Oye-Andrea_e1949f48.json',
        audioRef.current?.duration && Number.isFinite(audioRef.current.duration)
          ? audioRef.current.duration
          : undefined
      );
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : 'Error cargando el demo de ElevenLabs.'
      );
    }
  };

  const handleAutoDirect = () => {
    if (!scene.transcript) {
      setNotice('Primero carga un JSON de ElevenLabs o el Demo para autodirigir.');
      return;
    }
    const isOyeAndrea = scene.transcriptName === 'Oye-Andrea_e1949f48.json';
    const directed = isOyeAndrea
      ? directOyeAndreaFuriousScene(scene.transcript, bundle.capabilities, effectiveGestures)
      : autoDirectSceneFromTranscript(
          scene.transcript,
          bundle.capabilities,
          effectiveGestures
        );
    setScene((prev) => ({
      ...prev,
      viewBeats: directed.viewBeats,
      gestureBeats: directed.gestureBeats,
      accents: directed.accents,
    }));
    setSelectedViewBeatId(directed.viewBeats[0]?.id ?? 'vb_0');
    setSelectedGestureBeatId(directed.gestureBeats[0]?.id ?? 'gb_0');
    setNotice(
      isOyeAndrea
        ? 'Dirección furiosa de "Oye Andrea" reaplicada (inicio Frontal + Neutral).'
        : 'Reglas locales reaplicadas a la escena.'
    );
  };

  // Active selected beats (falling back to beat at playhead)
  const activeViewBeat =
    scene.viewBeats.find((v) => v.id === selectedViewBeatId) ??
    frameEval.activeViewBeat ??
    scene.viewBeats[0];

  const activeGestureBeat =
    scene.gestureBeats.find((g) => g.id === selectedGestureBeatId) ??
    frameEval.activeGestureBeat ??
    scene.gestureBeats[0];

  const updateViewBeat = (id: string, patch: Partial<ViewBeat>) => {
    setScene((prev) => ({
      ...prev,
      viewBeats: prev.viewBeats.map((v) => (v.id === id ? { ...v, ...patch } : v)),
    }));
  };

  const splitViewBeatAtPlayhead = () => {
    const t = Number(timeSec.toFixed(3));
    const idx = scene.viewBeats.findIndex((v) => t > v.startSec + 0.15 && t < v.endSec - 0.15);
    if (idx < 0) {
      setNotice('Coloca el cabezal dentro de un bloque de vista para dividirlo.');
      return;
    }
    const target = scene.viewBeats[idx];
    const newId = `vb_${Date.now()}`;
    const left: ViewBeat = { ...target, endSec: t };
    const right: ViewBeat = {
      ...target,
      id: newId,
      startSec: t,
      ang: target.ang === 'q3' ? 'fr' : 'q3',
      transition: 'anticipate_squash',
    };
    const next = [...scene.viewBeats];
    next.splice(idx, 1, left, right);
    setScene((prev) => ({ ...prev, viewBeats: next }));
    setSelectedViewBeatId(newId);
    setInspectorTab('view');
  };

  const deleteViewBeat = (id: string) => {
    if (scene.viewBeats.length <= 1) return;
    const idx = scene.viewBeats.findIndex((v) => v.id === id);
    if (idx < 0) return;
    const removed = scene.viewBeats[idx];
    const next = scene.viewBeats.filter((v) => v.id !== id);
    if (idx > 0) {
      next[idx - 1] = { ...next[idx - 1], endSec: removed.endSec };
      setSelectedViewBeatId(next[idx - 1].id);
    } else {
      next[0] = { ...next[0], startSec: removed.startSec };
      setSelectedViewBeatId(next[0].id);
    }
    setScene((prev) => ({ ...prev, viewBeats: next }));
  };

  const updateGestureBeat = (id: string, patch: Partial<GestureBeat>) => {
    setScene((prev) => ({
      ...prev,
      gestureBeats: prev.gestureBeats.map((g) => (g.id === id ? { ...g, ...patch } : g)),
    }));
  };

  const splitGestureBeatAtPlayhead = (gestureIdOverride?: string) => {
    const t = Number(timeSec.toFixed(3));
    const idx = scene.gestureBeats.findIndex(
      (g) => t > g.startSec + 0.15 && t < g.endSec - 0.15
    );
    if (idx < 0) {
      if (gestureIdOverride && activeGestureBeat) {
        updateGestureBeat(activeGestureBeat.id, { gestureId: gestureIdOverride });
      }
      return;
    }
    const target = scene.gestureBeats[idx];
    const newId = `gb_${Date.now()}`;
    const left: GestureBeat = { ...target, endSec: t };
    const right: GestureBeat = {
      ...target,
      id: newId,
      startSec: t,
      gestureId: gestureIdOverride ?? target.gestureId,
      overrides: undefined,
    };
    const next = [...scene.gestureBeats];
    next.splice(idx, 1, left, right);
    setScene((prev) => ({ ...prev, gestureBeats: next }));
    setSelectedGestureBeatId(newId);
  };

  const deleteGestureBeat = (id: string) => {
    if (scene.gestureBeats.length <= 1) return;
    const idx = scene.gestureBeats.findIndex((g) => g.id === id);
    if (idx < 0) return;
    const removed = scene.gestureBeats[idx];
    const next = scene.gestureBeats.filter((g) => g.id !== id);
    if (idx > 0) {
      next[idx - 1] = { ...next[idx - 1], endSec: removed.endSec };
      setSelectedGestureBeatId(next[idx - 1].id);
    } else {
      next[0] = { ...next[0], startSec: removed.startSec };
      setSelectedGestureBeatId(next[0].id);
    }
    setScene((prev) => ({ ...prev, gestureBeats: next }));
  };

  const handleCaptureStudioAsGesture = () => {
    const g = captureExpressionAsGesture(
      studioExpr,
      newGestureName || `Actuación Escena ${sceneCast.length + 1}`,
      'Personalizado',
      {
        id: `scene_${Date.now()}`,
        description: 'Capturada desde Estudio exclusivamente para esta escena.',
      }
    );
    setScene((prev) => ({
      ...prev,
      sceneGestures: [...(prev.sceneGestures || []), g],
      gestureBeats: activeGestureBeat
        ? prev.gestureBeats.map((b) =>
            b.id === activeGestureBeat.id
              ? { ...b, gestureId: g.id, overrides: undefined }
              : b
          )
        : prev.gestureBeats,
    }));
    setNewGestureName('');
    setNotice(`"${g.name}" agregada solo a esta escena (puedes guardarla en Biblioteca desde Editar).`);
  };

  // Apply commits returned from Estudio Scene-Gesture editing session
  useEffect(() => {
    if (!pendingGestureCommit || pendingGestureCommit.nonce === lastProcessedCommitRef.current) {
      return;
    }
    lastProcessedCommitRef.current = pendingGestureCommit.nonce;
    const { action, gesture, targetBeatId } = pendingGestureCommit;

    if (action === 'revert') {
      setScene((prev) => ({
        ...prev,
        sceneGestures: (prev.sceneGestures || []).filter((g) => g.id !== gesture.id),
      }));
      setNotice(`"${gesture.name}" restaurada a su versión original de Biblioteca.`);
      return;
    }

    if (action === 'save_library') {
      const oldId = gesture.id.startsWith('scene_') ? undefined : gesture.id;
      setScene((prev) => ({
        ...prev,
        sceneGestures: (prev.sceneGestures || []).filter(
          (g) => g.id !== gesture.id && (!oldId || g.id !== oldId)
        ),
        pinnedCastIds: Array.from(new Set([...(prev.pinnedCastIds || []), gesture.id])),
        gestureBeats: prev.gestureBeats.map((b) =>
          (targetBeatId && b.id === targetBeatId) || (oldId && b.gestureId === oldId)
            ? { ...b, gestureId: gesture.id, overrides: undefined }
            : b
        ),
      }));
      setNotice(
        `"${gesture.name}" guardada en la Biblioteca Maestra y aplicada en esta escena.`
      );
      return;
    }

    // action === 'save_scene'
    setScene((prev) => {
      const existing = prev.sceneGestures || [];
      const has = existing.some((item) => item.id === gesture.id);
      const nextSceneGestures = has
        ? existing.map((item) => (item.id === gesture.id ? gesture : item))
        : [...existing, gesture];
      const nextBeats = targetBeatId
        ? prev.gestureBeats.map((b) =>
            b.id === targetBeatId ? { ...b, gestureId: gesture.id, overrides: undefined } : b
          )
        : prev.gestureBeats;
      return {
        ...prev,
        sceneGestures: nextSceneGestures,
        gestureBeats: nextBeats,
      };
    });
    setNotice(`"${gesture.name}" guardada solo para esta escena.`);
  }, [pendingGestureCommit]);

  const handleOpenGestureInStudio = (gesture: GestureAction, isNew: boolean) => {
    setPlaying(false);
    const isMasterOverride =
      !isNew && library.some((m) => m.id === gesture.id);
    onEditGestureInStudio({
      gesture: {
        ...gesture,
        patch: {
          ...gesture.patch,
          reactions: gesture.patch.reactions ? { ...gesture.patch.reactions } : {},
        },
      },
      sceneName: scene.name,
      targetBeatId: activeGestureBeat?.id,
      isNew,
      isMasterOverride,
      previewAng: frameEval.expr.ang,
      previewFlipX: Boolean(frameEval.expr.flipX),
      previewFraming: frameEval.expr.view,
    });
  };

  const handleOpenNewGesture = () => {
    const base = activeBaseGesture ?? DEFAULT_GESTURES[0];
    const draftName =
      newGestureName.trim() || `Actuación Escena ${sceneCast.length + 1}`;
    setNewGestureName('');
    handleOpenGestureInStudio(
      {
        ...base,
        id: `scene_${Date.now()}`,
        name: draftName,
        category: 'Personalizado',
        description: 'Creada exclusivamente para esta escena (sin vista fija).',
        isBuiltIn: false,
        patch: {
          ...base.patch,
          reactions: base.patch.reactions ? { ...base.patch.reactions } : {},
        },
      },
      true
    );
  };

  const handleAddFromLibraryToScene = (item: GestureAction, applyToBeat: boolean) => {
    setScene((prev) => ({
      ...prev,
      pinnedCastIds: Array.from(new Set([...(prev.pinnedCastIds || []), item.id])),
      gestureBeats:
        applyToBeat && activeGestureBeat
          ? prev.gestureBeats.map((b) =>
              b.id === activeGestureBeat.id
                ? { ...b, gestureId: item.id, overrides: undefined }
                : b
            )
          : prev.gestureBeats,
    }));
    setShowLibraryPicker(false);
    setNotice(`"${item.name}" agregada al elenco de la escena.`);
  };

  const handleRemoveFromSceneCast = (id: string) => {
    setScene((prev) => ({
      ...prev,
      pinnedCastIds: (prev.pinnedCastIds || []).filter((pid) => pid !== id),
      sceneGestures: (prev.sceneGestures || []).filter((sg) => sg.id !== id),
    }));
  };

  const handleClearAudio = () => {
    if (audioRef.current && !audioRef.current.paused) audioRef.current.pause();
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioUrl(null);
    setAudioBlob(null);
    setPlaying(false);
    setScene((prev) => ({ ...prev, audioName: null }));
    if (scene.transcript) {
      setWaveformBars(buildSpeechEnvelopeBars(scene.transcript.words, scene.durationSec, 180));
    } else {
      setWaveformBars(new Array(180).fill(0.08));
    }
  };

  const handleClearTranscript = () => {
    setScene((prev) => ({
      ...prev,
      transcriptName: null,
      transcript: null,
    }));
    if (!audioUrl) {
      setWaveformBars(new Array(180).fill(0.08));
    }
  };

  const stepGestureBeat = (delta: -1 | 1) => {
    if (scene.gestureBeats.length === 0) return;
    const curIdx = scene.gestureBeats.findIndex((g) => g.id === activeGestureBeat?.id);
    const baseIdx = curIdx >= 0 ? curIdx : 0;
    const nextIdx = Math.max(0, Math.min(scene.gestureBeats.length - 1, baseIdx + delta));
    const target = scene.gestureBeats[nextIdx];
    if (target) {
      setSelectedGestureBeatId(target.id);
      seekTo(target.startSec + 0.01);
    }
  };

  const stepViewBeat = (delta: -1 | 1) => {
    if (scene.viewBeats.length === 0) return;
    const curIdx = scene.viewBeats.findIndex((v) => v.id === activeViewBeat?.id);
    const baseIdx = curIdx >= 0 ? curIdx : 0;
    const nextIdx = Math.max(0, Math.min(scene.viewBeats.length - 1, baseIdx + delta));
    const target = scene.viewBeats[nextIdx];
    if (target) {
      setSelectedViewBeatId(target.id);
      seekTo(target.startSec + 0.01);
    }
  };

  const handleOverridePhoneme = (phonemeId: string, nextLetter: MouthLetter | 'X') => {
    setScene((prev) => {
      if (!prev.transcript) return prev;
      const phonemes = prev.transcript.phonemes.map((p) =>
        p.id === phonemeId ? { ...p, customOverride: nextLetter } : p
      );
      const words = prev.transcript.words.map((w) => ({
        ...w,
        phonemes: w.phonemes.map((p) =>
          p.id === phonemeId ? { ...p, customOverride: nextLetter } : p
        ),
      }));
      return {
        ...prev,
        transcript: { ...prev.transcript, phonemes, words },
      };
    });
  };

  const handleAddAccentAtPlayhead = (kind: 'blink' | 'squash_pop' | 'impact_bw') => {
    setScene((prev) => ({
      ...prev,
      accents: [
        ...prev.accents,
        {
          id: `ac_${Date.now()}`,
          timeSec: Number(timeSec.toFixed(3)),
          kind,
          durationSec: kind === 'blink' ? 0.16 : 0.24,
        },
      ],
    }));
  };

  const handleTimelineScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = timelineRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekTo(ratio * scene.durationSec);
  };

  // Exports (use library + scene-local gestures cleanly)
  const handleDownloadSceneJson = () => {
    const payload = buildSceneExportJson(scene, bundle, profile, library);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    downloadBlob(blob, `${scene.name.replace(/\s+/g, '_')}.scene.json`);
  };

  const handleDownloadAiRecipe = () => {
    const md = buildAiSceneRecipeMarkdown(bundle, library);
    const blob = new Blob([md], { type: 'text/markdown' });
    downloadBlob(blob, 'AREN_AI_SCENE_RECIPE.md');
  };

  const handleExportPngZip = async () => {
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const total = Math.max(1, Math.ceil(scene.durationSec * scene.fps));
    setExportProgress({
      active: true,
      label: 'Renderizando PNG RGBA sin pérdida…',
      done: 0,
      total,
    });
    try {
      const zipBlob = await exportLosslessPngZip({
        scene,
        bundle,
        profile,
        gestures: library,
        framing: exportFraming,
        scale: exportScale,
        audioBlob,
        signal: ctrl.signal,
        onProgress: (done, t) =>
          setExportProgress({
            active: true,
            label: 'Renderizando PNG RGBA sin pérdida…',
            done,
            total: t,
          }),
      });
      downloadBlob(zipBlob, `${scene.name.replace(/\s+/g, '_')}_png_alpha.zip`);
      setNotice('ZIP con secuencia PNG transparente, scene.json y scripts exportado.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Exportación cancelada.');
    } finally {
      setExportProgress(null);
      abortRef.current = null;
    }
  };

  const handleExportWebm = async () => {
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const total = Math.max(1, Math.ceil(scene.durationSec * scene.fps));
    setExportProgress({
      active: true,
      label: 'Codificando WebM con canal alfa…',
      done: 0,
      total,
    });
    try {
      const blob = await exportWebmAlphaVideo({
        scene,
        bundle,
        profile,
        gestures: library,
        framing: exportFraming,
        scale: exportScale,
        signal: ctrl.signal,
        onProgress: (done, t) =>
          setExportProgress({
            active: true,
            label: 'Codificando WebM con canal alfa…',
            done,
            total: t,
          }),
      });
      downloadBlob(blob, `${scene.name.replace(/\s+/g, '_')}_alpha.webm`);
      setNotice('Video WebM transparente exportado.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Error exportando WebM.');
    } finally {
      setExportProgress(null);
      abortRef.current = null;
    }
  };

  const activeWordForEditor =
    (selectedWordIdx !== null && scene.transcript?.words[selectedWordIdx]) ||
    frameEval.activeWord ||
    scene.transcript?.words.find((w) => !w.isAmbientTag) ||
    null;

  const activeBaseGesture =
    effectiveGestures.find((g) => g.id === activeGestureBeat?.gestureId) ??
    effectiveGestures[0];

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-5 space-y-4">
      {audioUrl && <audio ref={audioRef} src={audioUrl} preload="auto" className="hidden" />}

      {/* Top Header & Media Importers */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">
            Director de Escenas y Lip-Sync
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-1 tabular-nums">
            <span>{scene.name}</span>
            <span aria-hidden="true">·</span>
            <span>{scene.durationSec.toFixed(2)}s</span>
            <span aria-hidden="true">·</span>
            <span>{scene.fps} fps</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label
            className={`px-3 py-1.5 text-xs font-medium rounded-md border flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              scene.audioName
                ? 'border-emerald-500/60 bg-emerald-600/15 text-emerald-100'
                : 'border-slate-700 bg-[#141C2B] hover:bg-slate-800 text-slate-200'
            }`}
          >
            {scene.audioName ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <FileAudio className="w-3.5 h-3.5 text-blue-400" />
            )}
            {scene.audioName ? 'Audio Cargado' : 'Importar Audio'}
            <input
              type="file"
              accept="audio/*"
              onChange={handleLoadAudioFile}
              className="hidden"
            />
          </label>

          <label
            className={`px-3 py-1.5 text-xs font-medium rounded-md border flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              scene.transcriptName && scene.transcriptName !== 'Oye-Andrea_e1949f48.json'
                ? 'border-emerald-500/60 bg-emerald-600/15 text-emerald-100'
                : 'border-slate-700 bg-[#141C2B] hover:bg-slate-800 text-slate-200'
            }`}
          >
            {scene.transcriptName && scene.transcriptName !== 'Oye-Andrea_e1949f48.json' ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <FileJson className="w-3.5 h-3.5 text-emerald-400" />
            )}
            {scene.transcriptName && scene.transcriptName !== 'Oye-Andrea_e1949f48.json'
              ? 'JSON Activo'
              : 'Importar ElevenLabs JSON'}
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleLoadJsonFile}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={handleLoadDemoOyeAndrea}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              scene.transcriptName === 'Oye-Andrea_e1949f48.json'
                ? 'border-emerald-500/60 bg-emerald-600/15 text-emerald-100'
                : 'border-slate-700 bg-[#141C2B] hover:bg-slate-800 text-slate-200'
            }`}
          >
            Demo: Oye Andrea
          </button>

          <button
            type="button"
            onClick={handleAutoDirect}
            disabled={!scene.transcript}
            className="px-3 py-1.5 text-xs font-medium rounded-md border border-blue-500/40 bg-blue-600/15 hover:bg-blue-600/25 disabled:opacity-40 text-blue-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Wand2 className="w-3.5 h-3.5" />
            Autodirigir (Reglas)
          </button>

          <label className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-700 bg-[#141C2B] hover:bg-slate-800 text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
            <Upload className="w-3.5 h-3.5 text-sky-400" />
            Importar Escena (.json)
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleLoadJsonFile}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => setShowExportPanel((v) => !v)}
            className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar Escena
          </button>
        </div>
      </div>

      {/* Active Media & Quick Gesture Navigation Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2 rounded-lg border border-slate-800 bg-[#141C2B] text-xs">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div
            className={`flex items-center gap-2 px-2.5 py-1 rounded border ${
              scene.audioName
                ? 'border-emerald-500/45 bg-emerald-500/10 text-emerald-200'
                : 'border-slate-800 bg-[#0F172A] text-slate-400'
            }`}
          >
            <FileAudio className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate max-w-[200px]">
              {scene.audioName ? `Audio: ${scene.audioName}` : 'Sin audio importado'}
            </span>
            {scene.audioName && (
              <button
                type="button"
                onClick={handleClearAudio}
                className="hover:text-white cursor-pointer"
                title="Quitar audio"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div
            className={`flex items-center gap-2 px-2.5 py-1 rounded border ${
              scene.transcriptName
                ? 'border-blue-500/45 bg-blue-500/10 text-blue-200'
                : 'border-slate-800 bg-[#0F172A] text-slate-400'
            }`}
          >
            <FileJson className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate max-w-[220px]">
              {scene.transcriptName
                ? `JSON: ${scene.transcriptName} (${
                    scene.transcript?.words.filter((w) => !w.isAmbientTag).length ?? 0
                  } palabras)`
                : 'Sin JSON de transcripción'}
            </span>
            {scene.transcriptName && (
              <button
                type="button"
                onClick={handleClearTranscript}
                className="hover:text-white cursor-pointer"
                title="Quitar JSON"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Left/Right Gesture Navigation */}
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[11px] text-slate-400 mr-1">Actuación en escena:</span>
          <button
            type="button"
            onClick={() => stepGestureBeat(-1)}
            className="p-1.5 rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 cursor-pointer"
            title="Actuación anterior"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="px-2 py-1 rounded bg-[#0F172A] border border-slate-800 text-[11px] text-slate-200 tabular-nums max-w-[190px] truncate">
            {Math.max(
              1,
              scene.gestureBeats.findIndex((g) => g.id === activeGestureBeat?.id) + 1
            )}{' '}
            / {scene.gestureBeats.length} · {activeBaseGesture?.name ?? 'Base'}
          </span>
          <button
            type="button"
            onClick={() => stepGestureBeat(1)}
            className="p-1.5 rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 cursor-pointer"
            title="Siguiente actuación"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-3.5 py-2 rounded-md border border-slate-700/80 bg-[#141C2B] text-xs text-slate-200 flex items-center justify-between gap-4">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-slate-400 hover:text-slate-100 cursor-pointer whitespace-nowrap"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Export Drawer */}
      {showExportPanel && (
        <div className="bg-[#141C2B] border border-slate-800 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-slate-100">
                Exportación de Escena (Sin Pérdida + JSON + Scripts IA)
              </div>
              <div className="text-xs text-slate-400">
                El ZIP incluye los PNG RGBA con fondo transparente, scene.json, receta para IA, script FFmpeg (ProRes 4444) y script de After Effects.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-2 text-slate-300">
                <span>Encuadre:</span>
                <select
                  value={exportFraming}
                  onChange={(e) => setExportFraming(e.target.value as CameraViewId)}
                  className="px-2 py-1 bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                >
                  <option value="full">Completo</option>
                  <option value="bust">Busto</option>
                  <option value="face">Cara</option>
                  <option value="head">Cabeza</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-slate-300">
                <span>Resolución:</span>
                <select
                  value={exportScale}
                  onChange={(e) => setExportScale(Number(e.target.value) as 0.5 | 0.75 | 1)}
                  className="px-2 py-1 bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                >
                  <option value={0.5}>50% (Rápido)</option>
                  <option value={0.75}>75% (Equilibrado)</option>
                  <option value={1}>100% Nativo</option>
                </select>
              </label>
            </div>
          </div>

          {exportProgress?.active ? (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs text-slate-200 tabular-nums">
                <span>{exportProgress.label}</span>
                <span>
                  {exportProgress.done} / {exportProgress.total} frames
                </span>
              </div>
              <div className="h-2 w-full bg-[#0F172A] rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-500 transition-all duration-100"
                  style={{
                    width: `${Math.round(
                      (exportProgress.done / Math.max(1, exportProgress.total)) * 100
                    )}%`,
                  }}
                />
              </div>
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="px-3 py-1 text-xs rounded border border-red-500/40 text-red-300 hover:bg-red-500/15 cursor-pointer"
              >
                Cancelar render
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={handleExportPngZip}
                className="px-3.5 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white cursor-pointer whitespace-nowrap"
              >
                Descargar Secuencia PNG Alfa (.zip)
              </button>
              <button
                type="button"
                onClick={handleExportWebm}
                className="px-3.5 py-2 text-xs font-medium rounded-md border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Film className="w-3.5 h-3.5 text-amber-400" />
                Descargar WebM Transparente
              </button>
              <button
                type="button"
                onClick={handleDownloadSceneJson}
                className="px-3.5 py-2 text-xs font-medium rounded-md border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 cursor-pointer whitespace-nowrap"
              >
                Descargar scene.json
              </button>
              <button
                type="button"
                onClick={handleDownloadAiRecipe}
                className="px-3.5 py-2 text-xs font-medium rounded-md border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 cursor-pointer whitespace-nowrap"
              >
                Descargar Receta IA (.md)
              </button>
            </div>
          )}
        </div>
      )}

      {/* Upper Split: Stage Preview + Contextual Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Live Stage + Transport */}
        <div className="lg:col-span-7 bg-[#141C2B] border border-slate-800 rounded-lg overflow-hidden flex flex-col">
          <div className="stage-checker relative h-[430px] flex items-center justify-center">
            <canvas ref={stageCanvasRef} className="w-full h-full block" />

            {/* Live Subtitle & Context Scrim */}
            <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-transparent flex flex-wrap items-end justify-between gap-2 pointer-events-none">
              <div className="space-y-0.5 max-w-[75%]">
                <div className="text-sm font-medium text-white truncate">
                  {frameEval.activeWord
                    ? frameEval.activeWord.isAmbientTag
                      ? `${frameEval.activeWord.text} (silencio)`
                      : frameEval.activeWord.text
                    : 'Reposo'}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300 tabular-nums">
                  <span>
                    Vista: {HEAD_ANGLE_LABELS[frameEval.expr.ang]}
                    {frameEval.expr.flipX ? ' Inv.' : ''}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Actuación: {frameEval.activeGesture?.name ?? 'Base'}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Boca:{' '}
                    {frameEval.expr.mouthMode === 'rest'
                      ? `Reposo (${formatMouthLabel(frameEval.expr.rest)})`
                      : `${frameEval.expr.mouthMode} · ${frameEval.expr.letter}`}
                  </span>
                  {frameEval.transitionNote && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-blue-300">{frameEval.transitionNote}</span>
                    </>
                  )}
                </div>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-200">
                {formatTimecode(timeSec)} / {formatTimecode(scene.durationSec)}
              </div>
            </div>
          </div>

          {/* Transport Bar */}
          <div className="px-4 py-2.5 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {playing ? 'Pausar' : 'Reproducir'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  seekTo(0);
                }}
                className="p-1.5 rounded-md border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-300 cursor-pointer"
                title="Volver al inicio"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center gap-1 p-0.5 bg-[#0F172A] border border-slate-800 rounded ml-1">
                {([12, 24] as const).map((fpsVal) => (
                  <button
                    key={fpsVal}
                    type="button"
                    onClick={() => setScene((prev) => ({ ...prev, fps: fpsVal }))}
                    className={`px-2 py-1 text-[11px] font-mono rounded cursor-pointer whitespace-nowrap ${
                      scene.fps === fpsVal
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {fpsVal}fps
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
              {(
                [
                  ['enableAutoBlink', 'Parpadeo'],
                  ['enableHeadBob', 'Acento Cabeza'],
                  ['enableHairLag', 'Retraso Pelo'],
                  ['enableSquashStretch', 'Squash'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={scene[key]}
                    onChange={(e) =>
                      setScene((prev) => ({ ...prev, [key]: e.target.checked }))
                    }
                    className="accent-blue-500"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Contextual Inspector (Gestures vs Views vs Beat/Phoneme) */}
        <div className="lg:col-span-5 bg-[#141C2B] border border-slate-800 rounded-lg flex flex-col h-[492px]">
          <div className="flex items-center gap-1 p-1.5 border-b border-slate-800 bg-[#0F172A]/60">
            {(
              [
                ['gestures', 'Actuaciones (Gestos)'],
                ['view', 'Vista y Transición'],
                ['beat', 'Beat y Fonemas'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setInspectorTab(id)}
                className={`flex-1 py-1.5 px-2 text-xs font-medium rounded cursor-pointer whitespace-nowrap transition-colors ${
                  inspectorTab === id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-4">
            {inspectorTab === 'gestures' && (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-medium text-slate-200 tabular-nums">
                      Elenco en esta Escena ({sceneCast.length})
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowLibraryPicker((v) => !v)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded border flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                        showLibraryPicker
                          ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                          : 'border-blue-500/40 bg-blue-600/10 hover:bg-blue-600/20 text-blue-200'
                      }`}
                    >
                      <BookOpen className="w-3 h-3" />
                      {showLibraryPicker ? 'Cerrar Biblioteca' : 'Elegir de Biblioteca'}
                    </button>
                  </div>

                  {showLibraryPicker && (
                    <div className="p-2.5 rounded-md border border-slate-700 bg-[#0F172A] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-300">
                          Biblioteca Maestra ({library.length} variantes)
                        </span>
                        <select
                          value={pickerCategory}
                          onChange={(e) =>
                            setPickerCategory(e.target.value as 'all' | GestureCategory)
                          }
                          className="px-2 py-0.5 text-[11px] bg-[#141C2B] border border-slate-700 rounded text-slate-200"
                        >
                          <option value="all">Todas</option>
                          {GESTURE_CATEGORIES.filter((c) =>
                            library.some((item) => item.category === c.id)
                          ).map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="max-h-44 overflow-y-auto studio-scroll grid grid-cols-1 gap-1.5 pr-0.5">
                        {library
                          .filter(
                            (item) =>
                              pickerCategory === 'all' || item.category === pickerCategory
                          )
                          .map((item) => (
                            <div
                              key={item.id}
                              className="px-2.5 py-1.5 rounded border border-slate-800 bg-[#141C2B] flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="text-[11px] font-medium text-slate-100 truncate">
                                  {item.name}
                                </div>
                                <div className="text-[10px] text-slate-400 truncate">
                                  {GESTURE_CATEGORY_LABEL[item.category]} ·{' '}
                                  {item.patch.mouthChart}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleAddFromLibraryToScene(item, false)}
                                  className="px-2 py-1 text-[10px] rounded border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                                >
                                  + Elenco
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleAddFromLibraryToScene(item, true)}
                                  className="px-2 py-1 text-[10px] rounded bg-blue-600 hover:bg-blue-500 text-white cursor-pointer whitespace-nowrap"
                                >
                                  Aplicar al beat
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newGestureName}
                      onChange={(e) => setNewGestureName(e.target.value)}
                      placeholder="Nombre para nueva o captura…"
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={handleCaptureStudioAsGesture}
                      className="px-2.5 py-1.5 text-xs font-medium rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      title="Captura la expresión actual de Estudio solo para esta escena"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      De Estudio
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenNewGesture}
                      title="Abrir Estudio para esculpir una actuación nueva de escena"
                      className="px-2.5 py-1.5 text-xs font-medium rounded bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Nueva en Estudio
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  {sceneCast.map(({ gesture: g, isSceneOverride, isSceneOnly, beatCount }) => {
                    const statusParts: string[] = [];
                    if (isSceneOnly) statusParts.push('Solo escena');
                    else if (isSceneOverride) statusParts.push('Editada en escena');
                    statusParts.push(
                      beatCount > 0 ? `${beatCount} beat${beatCount > 1 ? 's' : ''}` : 'En elenco'
                    );
                    return (
                      <GestureThumbCard
                        key={g.id}
                        bundle={bundle}
                        profile={profile}
                        gesture={g}
                        previewAng={frameEval.expr.ang}
                        previewFlipX={Boolean(frameEval.expr.flipX)}
                        isActive={activeGestureBeat?.gestureId === g.id}
                        statusText={statusParts.join(' · ')}
                        onApply={() => {
                          if (activeGestureBeat) {
                            updateGestureBeat(activeGestureBeat.id, {
                              gestureId: g.id,
                              overrides: undefined,
                            });
                          }
                        }}
                        onEdit={() => handleOpenGestureInStudio(g, false)}
                        onDelete={
                          beatCount === 0
                            ? () => handleRemoveFromSceneCast(g.id)
                            : undefined
                        }
                      />
                    );
                  })}
                </div>
              </>
            )}

            {inspectorTab === 'view' && activeViewBeat && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => stepViewBeat(-1)}
                      className="p-1 rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 cursor-pointer"
                      title="Vista anterior"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <div className="text-xs font-medium text-slate-200 tabular-nums px-1">
                      Vista ({formatTimecode(activeViewBeat.startSec)} –{' '}
                      {formatTimecode(activeViewBeat.endSec)})
                    </div>
                    <button
                      type="button"
                      onClick={() => stepViewBeat(1)}
                      className="p-1 rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 cursor-pointer"
                      title="Vista siguiente"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={splitViewBeatAtPlayhead}
                      className="px-2.5 py-1 text-[11px] rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Scissors className="w-3 h-3" />
                      Corte aquí
                    </button>
                    {scene.viewBeats.length > 1 && (
                      <button
                        type="button"
                        onClick={() => deleteViewBeat(activeViewBeat.id)}
                        className="p-1.5 rounded border border-red-500/30 text-red-300 hover:bg-red-500/15 cursor-pointer"
                        title="Eliminar corte de vista"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] text-slate-400">Vista de Personaje</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['q3', '3/4 Base', true],
                        ['fr', 'Frontal 0', true],
                        ['profile', 'Perfil 90°', bundle.capabilities.hasProfile],
                        ['back34', 'Espalda 3/4', bundle.capabilities.hasBack34],
                        ['back0', 'Espalda 0', bundle.capabilities.hasBack0],
                      ] as const
                    ).map(([angId, lbl, avail]) => (
                      <button
                        key={angId}
                        type="button"
                        disabled={!avail}
                        onClick={() => updateViewBeat(activeViewBeat.id, { ang: angId })}
                        className={`py-1.5 px-2 text-xs rounded border cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap ${
                          activeViewBeat.ang === angId
                            ? 'border-blue-500 bg-blue-600/20 text-blue-100'
                            : 'border-slate-700/70 bg-[#0F172A] text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center justify-between gap-2 px-3 py-2 rounded border border-slate-800 bg-[#0F172A] text-xs text-slate-200 cursor-pointer">
                  <span>Espejo Horizontal (3/4 Invertido · conserva lunar)</span>
                  <input
                    type="checkbox"
                    checked={activeViewBeat.flipX}
                    onChange={(e) =>
                      updateViewBeat(activeViewBeat.id, { flipX: e.target.checked })
                    }
                    className="accent-blue-500"
                  />
                </label>

                <div className="space-y-1.5">
                  <div className="text-[11px] text-slate-400">Encuadre de Cámara</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(Object.keys(getCameraViewsForBundle(bundle)) as CameraViewId[]).map((vId) => (
                      <button
                        key={vId}
                        type="button"
                        onClick={() => updateViewBeat(activeViewBeat.id, { framing: vId })}
                        className={`py-1.5 text-xs rounded border cursor-pointer whitespace-nowrap ${
                          activeViewBeat.framing === vId
                            ? 'border-blue-500 bg-blue-600/20 text-blue-100'
                            : 'border-slate-700/70 bg-[#0F172A] text-slate-300'
                        }`}
                      >
                        {getCameraViewsForBundle(bundle)[vId].label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-800">
                  <div className="text-[11px] text-slate-400">
                    Dinámica de entrada al pasar a esta vista
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(Object.keys(VIEW_TRANSITION_LABELS) as ViewTransitionDynamic[]).map(
                      (tr) => (
                        <button
                          key={tr}
                          type="button"
                          onClick={() =>
                            updateViewBeat(activeViewBeat.id, { transition: tr })
                          }
                          className={`py-1.5 px-2 text-[11px] text-left rounded border cursor-pointer ${
                            activeViewBeat.transition === tr
                              ? 'border-blue-500 bg-blue-600/20 text-blue-100'
                              : 'border-slate-700/70 bg-[#0F172A] text-slate-300 hover:bg-slate-800'
                          }`}
                        >
                          {VIEW_TRANSITION_LABELS[tr]}
                        </button>
                      )
                    )}
                  </div>

                  {activeViewBeat.transition !== 'cut' && (
                    <label className="block space-y-1 pt-1">
                      <div className="flex justify-between text-[11px] text-slate-400 tabular-nums">
                        <span>Duración de transición</span>
                        <span className="font-mono text-slate-200">
                          {activeViewBeat.transitionFrames} frames
                        </span>
                      </div>
                      <input
                        type="range"
                        min={2}
                        max={10}
                        step={1}
                        value={activeViewBeat.transitionFrames}
                        onChange={(e) =>
                          updateViewBeat(activeViewBeat.id, {
                            transitionFrames: Number(e.target.value),
                          })
                        }
                        className="studio-slider"
                      />
                    </label>
                  )}
                </div>
              </div>
            )}

            {inspectorTab === 'beat' && activeGestureBeat && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => stepGestureBeat(-1)}
                      className="p-1 rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 cursor-pointer shrink-0"
                      title="Actuación anterior"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <div className="text-xs font-medium text-slate-200 tabular-nums truncate px-1">
                      {activeBaseGesture?.name} ({formatTimecode(activeGestureBeat.startSec)} –{' '}
                      {formatTimecode(activeGestureBeat.endSec)})
                    </div>
                    <button
                      type="button"
                      onClick={() => stepGestureBeat(1)}
                      className="p-1 rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 cursor-pointer shrink-0"
                      title="Siguiente actuación"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {activeBaseGesture && (
                      <button
                        type="button"
                        onClick={() => handleOpenGestureInStudio(activeBaseGesture, false)}
                        className="px-2.5 py-1 text-[11px] rounded border border-blue-500/45 bg-blue-600/15 hover:bg-blue-600/25 text-blue-200 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        title="Editar esta actuación y su lenguaje corporal en el Estudio sin tocar poses ±1"
                      >
                        <Pencil className="w-3 h-3" />
                        Editar en Estudio
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => splitGestureBeatAtPlayhead()}
                      className="px-2.5 py-1 text-[11px] rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Scissors className="w-3 h-3" />
                      Dividir aquí
                    </button>
                    {scene.gestureBeats.length > 1 && (
                      <button
                        type="button"
                        onClick={() => deleteGestureBeat(activeGestureBeat.id)}
                        className="p-1.5 rounded border border-red-500/30 text-red-300 hover:bg-red-500/15 cursor-pointer"
                        title="Eliminar beat de actuación"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400">Dinámica de entrada</span>
                    <select
                      value={
                        activeGestureBeat.entryDynamic ??
                        activeBaseGesture?.entryDynamic ??
                        'smooth'
                      }
                      onChange={(e) =>
                        updateGestureBeat(activeGestureBeat.id, {
                          entryDynamic: e.target.value as GestureEntryDynamic,
                        })
                      }
                      className="w-full px-2 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                    >
                      {(Object.keys(GESTURE_DYNAMIC_LABELS) as GestureEntryDynamic[]).map(
                        (d) => (
                          <option key={d} value={d}>
                            {GESTURE_DYNAMIC_LABELS[d]}
                          </option>
                        )
                      )}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400">Mouth Chart</span>
                    <select
                      value={
                        activeGestureBeat.overrides?.mouthChart ??
                        activeBaseGesture?.patch.mouthChart ??
                        'Neutral'
                      }
                      onChange={(e) =>
                        updateGestureBeat(activeGestureBeat.id, {
                          overrides: {
                            ...activeGestureBeat.overrides,
                            mouthChart: e.target.value as MouthChartId,
                          },
                        })
                      }
                      className="w-full px-2 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                    >
                      {bundle.capabilities.mouthCharts.map((mc) => (
                        <option key={mc} value={mc}>
                          {mc}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400">Ojo Derecho</span>
                    <select
                      value={
                        activeGestureBeat.overrides?.eyeR ??
                        activeBaseGesture?.patch.eyeR ??
                        'Open'
                      }
                      onChange={(e) =>
                        updateGestureBeat(activeGestureBeat.id, {
                          overrides: {
                            ...activeGestureBeat.overrides,
                            eyeR: e.target.value as EyeState,
                          },
                        })
                      }
                      className="w-full px-2 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                    >
                      {(bundle.capabilities.eyeStates.length > 0
                        ? bundle.capabilities.eyeStates
                        : RIG_CONSTANTS.eyes
                      ).map((eye) => (
                        <option key={eye} value={eye}>
                          {eye}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400">Ojo Izquierdo</span>
                    <select
                      value={
                        activeGestureBeat.overrides?.eyeL ??
                        activeBaseGesture?.patch.eyeL ??
                        'Open'
                      }
                      onChange={(e) =>
                        updateGestureBeat(activeGestureBeat.id, {
                          overrides: {
                            ...activeGestureBeat.overrides,
                            eyeL: e.target.value as EyeState,
                          },
                        })
                      }
                      className="w-full px-2 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                    >
                      {(bundle.capabilities.eyeStates.length > 0
                        ? bundle.capabilities.eyeStates
                        : RIG_CONSTANTS.eyes
                      ).map((eye) => (
                        <option key={eye} value={eye}>
                          {eye}
                        </option>
                      ))}
                    </select>
                  </label>

                  {bundle.capabilities.hasBrows && (
                    <>
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-400">Ceja Derecha</span>
                        <select
                          value={
                            activeGestureBeat.overrides?.browR ??
                            activeBaseGesture?.patch.browR ??
                            bundle.capabilities.browStates[0] ??
                            'Neutral'
                          }
                          onChange={(e) =>
                            updateGestureBeat(activeGestureBeat.id, {
                              overrides: {
                                ...activeGestureBeat.overrides,
                                browR: e.target.value as BrowState,
                              },
                            })
                          }
                          className="w-full px-2 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                        >
                          {bundle.capabilities.browStates.map((br) => (
                            <option key={br} value={br}>
                              {br}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-400">Ceja Izquierda</span>
                        <select
                          value={
                            activeGestureBeat.overrides?.browL ??
                            activeBaseGesture?.patch.browL ??
                            bundle.capabilities.browStates[0] ??
                            'Neutral'
                          }
                          onChange={(e) =>
                            updateGestureBeat(activeGestureBeat.id, {
                              overrides: {
                                ...activeGestureBeat.overrides,
                                browL: e.target.value as BrowState,
                              },
                            })
                          }
                          className="w-full px-2 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                        >
                          {bundle.capabilities.browStates.map((br) => (
                            <option key={br} value={br}>
                              {br}
                            </option>
                          ))}
                        </select>
                      </label>
                    </>
                  )}

                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400">Brazo Derecho</span>
                    <select
                      value={
                        activeGestureBeat.overrides?.armR ??
                        activeBaseGesture?.patch.armR ??
                        'B.rest'
                      }
                      onChange={(e) =>
                        updateGestureBeat(activeGestureBeat.id, {
                          overrides: {
                            ...activeGestureBeat.overrides,
                            armR: e.target.value,
                          },
                        })
                      }
                      className="w-full px-2 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                    >
                      {bundle.capabilities.armPosesRight.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400">Brazo Izquierdo</span>
                    <select
                      value={
                        activeGestureBeat.overrides?.armL ??
                        activeBaseGesture?.patch.armL ??
                        'B.rest'
                      }
                      onChange={(e) =>
                        updateGestureBeat(activeGestureBeat.id, {
                          overrides: {
                            ...activeGestureBeat.overrides,
                            armL: e.target.value,
                          },
                        })
                      }
                      className="w-full px-2 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                    >
                      {bundle.capabilities.armPosesLeft.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Phoneme Overrides for Active / Selected Word */}
                <div className="pt-2 border-t border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-400">
                      Bocas de la palabra:{' '}
                      <strong className="text-slate-100">
                        {activeWordForEditor?.text ?? '—'}
                      </strong>
                    </span>
                  </div>

                  {activeWordForEditor && activeWordForEditor.phonemes.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {activeWordForEditor.phonemes.map((ph) => {
                        const eff = ph.customOverride ?? ph.v;
                        return (
                          <div
                            key={ph.id}
                            className="px-2 py-1 rounded border border-slate-700 bg-[#0F172A] flex items-center gap-1.5"
                          >
                            <span className="text-[11px] text-slate-400">{ph.txt}</span>
                            <select
                              value={eff}
                              onChange={(e) =>
                                handleOverridePhoneme(
                                  ph.id,
                                  e.target.value as MouthLetter | 'X'
                                )
                              }
                              className="text-xs font-mono bg-transparent text-amber-300 cursor-pointer"
                            >
                              {[
                                ...(bundle.capabilities.mouthLetters.length > 0
                                  ? bundle.capabilities.mouthLetters
                                  : RIG_CONSTANTS.letters),
                                'X',
                              ].map((lt) => (
                                <option key={lt} value={lt} className="bg-slate-900">
                                  {lt}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-500">
                      Selecciona una palabra en el guion inferior para editar sus fonemas A–H.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Interactive Transcript + Multi-Track Timeline */}
      <div className="bg-[#141C2B] border border-slate-800 rounded-lg p-4 space-y-3">
        {/* Clickable Transcript Ribbon */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-medium text-slate-200">
              Guion Sincronizado (clic para saltar y editar boca)
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={splitViewBeatAtPlayhead}
                className="px-2 py-1 text-[11px] rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3 h-3" />
                Corte de Vista aquí
              </button>
              <button
                type="button"
                onClick={() => splitGestureBeatAtPlayhead()}
                className="px-2 py-1 text-[11px] rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3 h-3" />
                Actuación aquí
              </button>
              <button
                type="button"
                onClick={() => handleAddAccentAtPlayhead('squash_pop')}
                className="px-2 py-1 text-[11px] rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3 h-3 text-amber-400" />
                + Squash Pop
              </button>
              <button
                type="button"
                onClick={() => handleAddAccentAtPlayhead('impact_bw')}
                className="px-2 py-1 text-[11px] rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 cursor-pointer whitespace-nowrap"
              >
                + Impacto B/N
              </button>
            </div>
          </div>

          <div className="max-h-24 overflow-y-auto studio-scroll p-2.5 rounded border border-slate-800 bg-[#0F172A] flex flex-wrap gap-1.5 text-xs">
            {!scene.transcript ? (
              <span className="text-slate-400">
                Carga un archivo JSON de ElevenLabs o haz clic en "Demo: Oye Andrea" para ver el guion sincronizado al milisegundo.
              </span>
            ) : (
              scene.transcript.words.map((w) => {
                const isNow = timeSec >= w.startSec && timeSec < w.endSec;
                const isSelected = selectedWordIdx === w.index;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      setSelectedWordIdx(w.index);
                      seekTo(w.startSec);
                    }}
                    className={`px-1.5 py-0.5 rounded cursor-pointer transition-colors ${
                      w.isAmbientTag
                        ? 'italic text-slate-400 border border-slate-800'
                        : isNow
                          ? 'bg-blue-600 text-white'
                          : isSelected
                            ? 'bg-slate-700 text-slate-100'
                            : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {w.text}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Multi-Track Visual Timeline */}
        <div className="space-y-1.5 select-none">
          <div
            ref={timelineRef}
            onClick={handleTimelineScrub}
            className="relative rounded border border-slate-800 bg-[#0F172A] p-2 space-y-2 cursor-pointer overflow-hidden"
          >
            {/* Playhead line */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-red-400 z-20 pointer-events-none"
              style={{
                left: `${Math.min(100, Math.max(0, (timeSec / Math.max(0.1, scene.durationSec)) * 100))}%`,
              }}
            />

            {/* Waveform Envelope */}
            <div className="h-9 flex items-center gap-px">
              {waveformBars.map((v, i) => (
                <div
                  key={i}
                  className="flex-1 bg-blue-500/45 rounded-xs"
                  style={{ height: `${Math.max(10, Math.round(v * 100))}%` }}
                />
              ))}
            </div>

            {/* Track 1: Vistas (Exclusive View Track) */}
            <div className="space-y-0.5">
              <div className="text-[10px] text-slate-400 font-medium">
                Pista 1 · Vistas y Transiciones (independientes de los gestos)
              </div>
              <div className="relative h-7 bg-slate-900/80 rounded overflow-hidden">
                {scene.viewBeats.map((vb) => {
                  const leftPct = (vb.startSec / scene.durationSec) * 100;
                  const widthPct = ((vb.endSec - vb.startSec) / scene.durationSec) * 100;
                  const selected = activeViewBeat?.id === vb.id;
                  return (
                    <button
                      key={vb.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedViewBeatId(vb.id);
                        setInspectorTab('view');
                        seekTo(vb.startSec);
                      }}
                      style={{ left: `${leftPct}%`, width: `${Math.max(2, widthPct)}%` }}
                      className={`absolute top-0.5 bottom-0.5 px-2 text-left text-[11px] rounded border truncate cursor-pointer ${
                        selected
                          ? 'border-sky-400 bg-sky-600/35 text-white'
                          : 'border-slate-700 bg-slate-800/90 text-slate-200 hover:bg-slate-700/80'
                      }`}
                    >
                      {HEAD_ANGLE_LABELS[vb.ang]}
                      {vb.flipX ? ' Inv.' : ''} · {vb.transition === 'cut' ? 'Corte' : vb.transition}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Track 2: Actuaciones (Reusable View-Agnostic Gestures) */}
            <div className="space-y-0.5">
              <div className="text-[10px] text-slate-400 font-medium">
                Pista 2 · Actuaciones y Gestos (se adaptan a cualquier vista)
              </div>
              <div className="relative h-7 bg-slate-900/80 rounded overflow-hidden">
                {scene.gestureBeats.map((gb) => {
                  const leftPct = (gb.startSec / scene.durationSec) * 100;
                  const widthPct = ((gb.endSec - gb.startSec) / scene.durationSec) * 100;
                  const g = effectiveGestures.find((item) => item.id === gb.gestureId);
                  const selected = activeGestureBeat?.id === gb.id;
                  return (
                    <button
                      key={gb.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedGestureBeatId(gb.id);
                        setInspectorTab('beat');
                        seekTo(gb.startSec);
                      }}
                      style={{ left: `${leftPct}%`, width: `${Math.max(2, widthPct)}%` }}
                      className={`absolute top-0.5 bottom-0.5 px-2 text-left text-[11px] rounded border truncate cursor-pointer ${
                        selected
                          ? 'border-amber-400 bg-amber-600/30 text-amber-100'
                          : 'border-slate-700 bg-slate-800/90 text-slate-300 hover:bg-slate-700/80'
                      }`}
                    >
                      {g?.name ?? gb.gestureId}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Track 3: Accents (Blinks, Squash, Impact) */}
            <div className="space-y-0.5">
              <div className="text-[10px] text-slate-400 font-medium">
                Pista 3 · Acentos (Parpadeos, Head Bob y Golpes)
              </div>
              <div className="relative h-4 bg-slate-900/80 rounded overflow-hidden">
                {scene.accents.map((ac) => {
                  const leftPct = (ac.timeSec / scene.durationSec) * 100;
                  const color =
                    ac.kind === 'impact_bw'
                      ? 'bg-rose-400'
                      : ac.kind === 'squash_pop'
                        ? 'bg-amber-400'
                        : ac.kind === 'head_bob'
                          ? 'bg-emerald-400'
                          : 'bg-sky-400';
                  return (
                    <span
                      key={ac.id}
                      title={`${ac.kind} (${ac.timeSec.toFixed(2)}s)`}
                      style={{ left: `${leftPct}%` }}
                      className={`absolute top-0.5 bottom-0.5 w-1 rounded-full ${color}`}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
