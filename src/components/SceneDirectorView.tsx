import {
  AlertTriangle,
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCopy,
  Copy,
  Download,
  FileAudio,
  FileJson,
  FileText,
  Film,
  Grid,
  Image as ImageIcon,
  Loader2,
  Lock,
  Mic,
  Move,
  Pause,
  Pencil,
  Play,
  Plus,
  Radio,
  Redo2,
  RotateCcw,
  Scissors,
  Sparkles,
  Trash2,
  Undo2,
  Unlock,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { InfoTip } from './InfoTip';
import {
  extractOfflineLipSync,
  mergeOfflineLipSyncWithTranscript,
} from '../rig/offlineLipSync';
import {
  formatArmPoseLabelClean,
  getArmPoseIntentLabel,
  inferArmIntentFromCode,
  resolveArmPoseForIntentWithFallback,
  resolveBodyPosesForRig,
} from '../rig/armResolver';
import { formatMouthLabel, HEAD_ANGLE_LABELS, RIG_CONSTANTS } from '../rig/defaultProfiles';
import {
  buildDirectionCommandCatalog,
  DIRECTION_COMMAND_CATEGORY_LABELS,
  extractActiveMention,
  filterDirectionCommands,
  resolveExplicitDirectives,
  type DirectionCommandCategory,
  type DirectionCommandItem,
} from '../rig/directionCommands';
import {
  applyWordEmphasisToTranscript,
  clearWordEmphasisFromTranscript,
} from '../rig/audioEmphasis';
import { analyzeAudioDynamicsForAi } from '../rig/audioLipSyncProbe';
import {
  buildSpeechEnvelopeBars,
  decodeAudioWaveform,
  parseElevenLabsJson,
  type ParsedTranscript,
} from '../rig/elevenLabsParser';
import {
  getCameraViewsForBundle,
  paintRigCompositionFrame,
  paintRigThumbnail,
} from '../rig/renderer';
import {
  auditSceneAnimatedGestures,
  autoDirectSceneFromTranscript,
  CAMERA_MOTION_LABELS,
  CAMERA_ZOOM_LABELS,
  captureExpressionAsGesture,
  clampEvenDimension,
  DEFAULT_GESTURES,
  directOyeAndreaFuriousScene,
  evaluateSceneFrame,
  GESTURE_CATEGORIES,
  GESTURE_CATEGORY_LABEL,
  GESTURE_DYNAMIC_LABELS,
  getSceneCastEntries,
  loadStoredSceneProject,
  resolveEffectiveAnimatedGestures,
  resolveEffectiveSceneGestures,
  resolveMatchingRestMouthForChart,
  resolveSceneBackground,
  resolveSceneOutput,
  saveStoredSceneProject,
  SCENE_OUTPUT_PRESETS,
  STAGE_MOVE_STYLE_LABELS,
  STAGE_POSITION_LABELS,
  PIP_MODE_LABELS,
  PIP_SHAPE_LABELS,
  updateAnimatedGestureAccent,
  VIEW_TRANSITION_LABELS,
  type CameraMotionMode,
  type CameraZoomMode,
  type GestureAction,
  type GestureBeat,
  type GestureCategory,
  type GestureEntryDynamic,
  type PipMode,
  type PipShape,
  type SceneBackgroundConfig,
  type SceneBackgroundMode,
  type SceneOutputConfig,
  type SceneOutputPresetId,
  type SceneProject,
  type StageMoveStyle,
  type StagePositionPreset,
  type ViewBeat,
  type ViewTransitionDynamic,
} from '../rig/sceneDirector';
import {
  createSceneHistory,
  duplicateAccentInList,
  duplicateGestureBeatInList,
  duplicateViewBeatInList,
  MAX_SCENE_HISTORY_STEPS,
  pushSceneHistory,
  reconcileSceneSelections,
  redoSceneHistory,
  resetSceneHistory,
  undoSceneHistory,
  type SceneHistoryState,
} from '../rig/sceneHistory';
import type { LiveSceneMediaSnapshot } from '../rig/projectArchive';
import {
  buildAiSceneRecipeMarkdown,
  buildBakedSceneExportJson,
  buildSceneExportJson,
  exportLosslessPngZip,
  exportMp4WithAudio,
  exportWebmAlphaVideo,
  fetchMp4Capabilities,
  type ExportFramingMode,
  type Mp4Capabilities,
} from '../rig/sceneExport';
import {
  buildAiContextPackage,
  buildDynamicAiPromptText,
  normalizeDirectionForRig,
  parseExternalAiDirectionJson,
  validateSceneAgainstRig,
  type AiSceneDirectionResult,
  type SceneValidationReport,
} from '../rig/sceneSchema';
import {
  ANIMATION_CHANNEL_IDS,
  ANIMATION_CHANNEL_LABELS,
  ANIMATION_STYLE_LABELS,
  BASE_SCENE_FPS,
  resolveChannelCadenceTable,
  resolveSceneAnimationStyle,
  VALID_ANIMATION_STYLES,
} from '../rig/limitedAnimation';
import {
  DEFAULT_ANIMATED_GESTURES,
  filterSupportedAnimatedGestures,
  getAnimatedGestureDurationSec,
} from '../rig/animatedGestures';
import type {
  AnimatedGesturePreset,
  AnimationChannelId,
  AnimationStyle,
  BrowState,
  CameraViewId,
  ExpressionState,
  EyeState,
  HeadAngle,
  MouthChartId,
  MouthLetter,
  PupilChoice,
  ReactionFlag,
  RigAssetBundle,
  RigPoseProfile,
  TearLevel,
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

export interface ExternalSceneLoadSignal {
  seq: number;
  scene: SceneProject;
  backgroundImageBlob: Blob | null;
  audioBlob: Blob | null;
}

interface SceneDirectorViewProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  studioExpr: ExpressionState;
  library: GestureAction[];
  animatedGestures?: AnimatedGesturePreset[];
  onEditGestureInStudio: (req: SceneGestureEditRequest) => void;
  pendingGestureCommit: SceneGestureCommitSignal | null;
  externalSceneLoad?: ExternalSceneLoadSignal | null;
  onRegisterSnapshotGetter?: (getter: (() => LiveSceneMediaSnapshot) | null) => void;
}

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
  return loadStoredSceneProject();
}

const BG_COLOR_SWATCHES = [
  { hex: '#0F172A', label: 'Pizarra Estudio' },
  { hex: '#000000', label: 'Negro' },
  { hex: '#FFFFFF', label: 'Blanco' },
  { hex: '#1E293B', label: 'Gris Azulado' },
  { hex: '#00B140', label: 'Croma Verde' },
  { hex: '#0047BB', label: 'Croma Azul' },
];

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
          ? 'border-md-primary bg-md-secondary-container/70'
          : 'border-md-outline-variant bg-md-surface-low hover:border-md-outline'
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
        <div className="px-2 py-1.5 border-t border-md-outline-variant/80">
          <div className="text-[11px] font-medium text-md-on-surface truncate">
            {gesture.name}
          </div>
          <div className="text-[10px] text-md-on-surface-variant truncate">
            {GESTURE_CATEGORY_LABEL[gesture.category] ?? gesture.category} ·{' '}
            {GESTURE_DYNAMIC_LABELS[gesture.entryDynamic]}
          </div>
          {statusText && (
            <div className="text-[10px] text-amber-700 dark:text-amber-300/90 truncate mt-0.5">{statusText}</div>
          )}
        </div>
      </button>
      <div className="flex border-t border-md-outline-variant/80 divide-x divide-md-outline-variant/80">
        <button
          type="button"
          onClick={onEdit}
          className="flex-1 py-1 text-[10px] text-md-on-surface hover:bg-md-surface-container flex items-center justify-center gap-1 cursor-pointer"
        >
          <Pencil className="w-2.5 h-2.5" />
          Editar
        </button>
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="px-2 py-1 text-[10px] text-red-700 dark:text-red-300 hover:bg-red-500/15 cursor-pointer"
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
  animatedGestures,
  onEditGestureInStudio,
  pendingGestureCommit,
  externalSceneLoad,
  onRegisterSnapshotGetter,
}: SceneDirectorViewProps) {
  const [scene, setSceneRaw] = useState<SceneProject>(createInitialScene);
  const [sceneHistory, setSceneHistory] = useState<SceneHistoryState>(createSceneHistory);
  const sceneRef = useRef<SceneProject>(scene);
  sceneRef.current = scene;
  const sceneHistoryRef = useRef<SceneHistoryState>(sceneHistory);
  sceneHistoryRef.current = sceneHistory;

  const replaceSceneWithoutHistory = (nextScene: SceneProject) => {
    sceneRef.current = nextScene;
    const cleared = resetSceneHistory();
    sceneHistoryRef.current = cleared;
    setSceneRaw(nextScene);
    setSceneHistory(cleared);
  };

  const setScene = (
    updater: SceneProject | ((prev: SceneProject) => SceneProject),
    opts?: { coalesceKey?: string }
  ) => {
    const prev = sceneRef.current;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    if (Object.is(prev, next)) return;
    const nextHistory = pushSceneHistory(sceneHistoryRef.current, prev, next, opts);
    sceneRef.current = next;
    sceneHistoryRef.current = nextHistory;
    setSceneRaw(next);
    setSceneHistory(nextHistory);
  };

  const [inspectorTab, setInspectorTab] = useState<'bloque' | 'escena' | 'ai'>('bloque');
  const [bloqueSubTab, setBloqueSubTab] = useState<'beat' | 'view' | 'gestures'>('beat');
  const [showLibraryPicker, setShowLibraryPicker] = useState(false);
  const [pickerCategory, setPickerCategory] = useState<'all' | GestureCategory>('all');

  const [selectedViewBeatId, setSelectedViewBeatId] = useState<string>(
    scene.viewBeats[0]?.id ?? 'vb_0'
  );
  const [selectedGestureBeatId, setSelectedGestureBeatId] = useState<string>(
    scene.gestureBeats[0]?.id ?? 'gb_0'
  );
  const [selectedAccentId, setSelectedAccentId] = useState<string | null>(null);
  const [selectedWordIdx, setSelectedWordIdx] = useState<number | null>(null);

  const [playing, setPlaying] = useState(false);
  const [timeSec, setTimeSec] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [bgImageEl, setBgImageEl] = useState<HTMLImageElement | null>(null);
  const [bgImageBlob, setBgImageBlob] = useState<Blob | null>(null);
  const bgImageUrlRef = useRef<string | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const bgUploadSeqRef = useRef<number>(0);
  const audioUploadSeqRef = useRef<number>(0);
  const decodedAudioRef = useRef<{ pcm: Float32Array; sampleRate: number } | null>(null);
  const lipSyncAbortRef = useRef<AbortController | null>(null);
  const lastAppliedExternalSeqRef = useRef<number>(0);
  const [dragMode, setDragMode] = useState<'off' | 'char' | 'bg'>('off');
  const [mp4Caps, setMp4Caps] = useState<Mp4Capabilities | null>(null);
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [aiMode, setAiMode] = useState<'new' | 'refine'>('new');
  const [aiInstruction, setAiInstruction] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const aiInputRef = useRef<HTMLInputElement | null>(null);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionRange, setMentionRange] = useState<{ start: number; end: number } | null>(null);
  const [mentionCategory, setMentionCategory] = useState<'all' | DirectionCommandCategory>('all');
  const [mentionIndex, setMentionIndex] = useState(0);
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteJsonText, setPasteJsonText] = useState('');
  const [aiProposal, setAiProposal] = useState<{
    result: AiSceneDirectionResult;
    report: SceneValidationReport;
    sourceLabel: string;
  } | null>(null);
  const [importValidation, setImportValidation] = useState<SceneValidationReport | null>(null);
  const [waveformBars, setWaveformBars] = useState<number[]>(() =>
    new Array(180).fill(0.08)
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [newGestureName, setNewGestureName] = useState('');
  const lastProcessedCommitRef = useRef<number>(0);
  const [showLipSyncModal, setShowLipSyncModal] = useState(false);
  const [lipSyncLoading, setLipSyncLoading] = useState(false);
  const [lipSyncMode, setLipSyncMode] = useState<'idle' | 'ai' | 'offline'>('idle');
  const [lipSyncError, setLipSyncError] = useState<string | null>(null);
  const [lipSyncRegenerateBeats, setLipSyncRegenerateBeats] = useState(true);
  const [showAdvancedJsonOption, setShowAdvancedJsonOption] = useState(false);

  const hasCustomSceneDirection = (s: SceneProject): boolean =>
    Boolean(
      s.transcript &&
        (s.viewBeats.length > 1 || s.gestureBeats.length > 1 || s.accents.length > 0)
    );

  const openLipSyncModal = () => {
    setLipSyncError(null);
    setLipSyncRegenerateBeats(!hasCustomSceneDirection(sceneRef.current));
    setShowLipSyncModal(true);
  };

  // Export UI state
  const [showExportPanel, setShowExportPanel] = useState(false);
  const [exportFraming, setExportFraming] = useState<ExportFramingMode>('auto');
  const [exportScale, setExportScale] = useState<0.5 | 0.75 | 1>(1);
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
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    target: 'char' | 'bg';
  } | null>(null);

  const outputCfg = useMemo(() => resolveSceneOutput(scene), [scene]);
  const bgCfg = useMemo(() => resolveSceneBackground(scene), [scene]);

  useEffect(() => {
    let alive = true;
    fetchMp4Capabilities().then((caps) => {
      if (alive) setMp4Caps(caps);
    });
    fetch('/api/scene/ai-status')
      .then((r) => (r.ok ? r.json() : { configured: false }))
      .then((d: { configured?: boolean }) => {
        if (alive) setAiConfigured(Boolean(d.configured));
      })
      .catch(() => {
        if (alive) setAiConfigured(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const replaceBgImageUrl = (nextUrl: string | null) => {
    const prev = bgImageUrlRef.current;
    if (prev && prev !== nextUrl) {
      URL.revokeObjectURL(prev);
    }
    bgImageUrlRef.current = nextUrl;
  };

  const replaceAudioUrl = (nextUrl: string | null) => {
    const prev = audioUrlRef.current;
    if (prev && prev !== nextUrl) {
      URL.revokeObjectURL(prev);
    }
    audioUrlRef.current = nextUrl;
    setAudioUrl(nextUrl);
  };

  useEffect(() => {
    return () => {
      lipSyncAbortRef.current?.abort();
      lipSyncAbortRef.current = null;
      if (bgImageUrlRef.current) {
        URL.revokeObjectURL(bgImageUrlRef.current);
        bgImageUrlRef.current = null;
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
    };
  }, []);

  const updateOutput = (patch: Partial<SceneOutputConfig>) => {
    setScene(
      (prev) => {
        const cur = resolveSceneOutput(prev);
        return { ...prev, output: { ...cur, ...patch } };
      },
      { coalesceKey: 'out' }
    );
  };

  const updateBackground = (patch: Partial<SceneBackgroundConfig>) => {
    setScene(
      (prev) => {
        const cur = resolveSceneBackground(prev);
        return { ...prev, background: { ...cur, ...patch } };
      },
      { coalesceKey: 'bg' }
    );
  };

  const handleSelectOutputPreset = (presetId: SceneOutputPresetId) => {
    const found = SCENE_OUTPUT_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    if (presetId === 'custom') {
      updateOutput({ preset: 'custom' });
    } else {
      updateOutput({ preset: presetId, width: found.width, height: found.height });
    }
  };

  const handleUploadBgImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const reqSeq = ++bgUploadSeqRef.current;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (reqSeq !== bgUploadSeqRef.current) {
        URL.revokeObjectURL(url);
        return;
      }
      replaceBgImageUrl(url);
      setBgImageEl(img);
      setBgImageBlob(file);
      updateBackground({
        mode: 'image',
        imageName: file.name,
        imageOffsetX: 0,
        imageOffsetY: 0,
        imageScale: 1,
      });
      setNotice(`Fondo "${file.name}" cargado (${img.naturalWidth}×${img.naturalHeight}px).`);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      if (reqSeq === bgUploadSeqRef.current) {
        setNotice('No se pudo cargar la imagen de fondo.');
      }
    };
    img.src = url;
  };

  const handleClearBgImage = () => {
    bgUploadSeqRef.current += 1;
    replaceBgImageUrl(null);
    setBgImageEl(null);
    setBgImageBlob(null);
    updateBackground({ mode: 'transparent', imageName: null, imageOffsetX: 0, imageOffsetY: 0, imageScale: 1 });
    if (dragMode === 'bg') setDragMode('off');
  };

  // Persist scene locally (Master Library is persisted in App)
  useEffect(() => {
    saveStoredSceneProject(scene);
  }, [scene]);

  // Expose live scene + media blobs to App for full project export
  const liveSnapshotRef = useRef<LiveSceneMediaSnapshot>({
    scene,
    backgroundImageBlob: bgImageBlob,
    audioBlob,
  });
  liveSnapshotRef.current = {
    scene,
    backgroundImageBlob: bgImageBlob,
    audioBlob,
  };

  useEffect(() => {
    if (!onRegisterSnapshotGetter) return;
    onRegisterSnapshotGetter(() => liveSnapshotRef.current);
    return () => {
      onRegisterSnapshotGetter(null);
    };
  }, [onRegisterSnapshotGetter]);

  // Hydrate imported project scene, background image, and audio when triggered from App
  useEffect(() => {
    if (!externalSceneLoad || externalSceneLoad.seq === 0) return;
    if (lastAppliedExternalSeqRef.current === externalSceneLoad.seq) return;
    lastAppliedExternalSeqRef.current = externalSceneLoad.seq;

    let cancelled = false;
    setPlaying(false);
    setTimeSec(0);
    replaceSceneWithoutHistory(externalSceneLoad.scene);
    saveStoredSceneProject(externalSceneLoad.scene);
    setSelectedViewBeatId(externalSceneLoad.scene.viewBeats[0]?.id ?? 'vb_0');
    setSelectedGestureBeatId(externalSceneLoad.scene.gestureBeats[0]?.id ?? 'gb_0');
    setSelectedAccentId(null);
    setSelectedWordIdx(null);
    setAiProposal(null);

    const bgSeq = ++bgUploadSeqRef.current;
    if (externalSceneLoad.backgroundImageBlob) {
      const bgBlob = externalSceneLoad.backgroundImageBlob;
      const nextBgUrl = URL.createObjectURL(bgBlob);
      const img = new Image();
      img.onload = () => {
        if (cancelled || bgSeq !== bgUploadSeqRef.current) {
          URL.revokeObjectURL(nextBgUrl);
          return;
        }
        replaceBgImageUrl(nextBgUrl);
        setBgImageEl(img);
        setBgImageBlob(bgBlob);
      };
      img.onerror = () => {
        URL.revokeObjectURL(nextBgUrl);
      };
      img.src = nextBgUrl;
    } else {
      replaceBgImageUrl(null);
      setBgImageEl(null);
      setBgImageBlob(null);
    }

    const audioSeq = ++audioUploadSeqRef.current;
    lipSyncAbortRef.current?.abort();
    lipSyncAbortRef.current = null;
    if (externalSceneLoad.audioBlob) {
      const aBlob = externalSceneLoad.audioBlob;
      const nextAudioUrl = URL.createObjectURL(aBlob);
      replaceAudioUrl(nextAudioUrl);
      setAudioBlob(aBlob);
      aBlob
        .arrayBuffer()
        .then((buf) => decodeAudioWaveform(buf, 180))
        .then(({ bars, pcm, sampleRate }) => {
          if (cancelled || audioSeq !== audioUploadSeqRef.current) return;
          decodedAudioRef.current = { pcm, sampleRate };
          setWaveformBars(bars);
          // Preserve emphasis already saved in .rigproj.zip; only compute if missing.
          setScene((prev) => {
            if (!prev.transcript) return prev;
            const hasSavedEmphasis = prev.transcript.words.some(
              (w) => w.emphasis !== undefined
            );
            if (hasSavedEmphasis) return prev;
            return {
              ...prev,
              transcript: applyWordEmphasisToTranscript(prev.transcript, pcm, sampleRate),
            };
          });
        })
        .catch(() => {
          // keep fallback waveform bars
        });
    } else {
      if (audioRef.current && !audioRef.current.paused) audioRef.current.pause();
      decodedAudioRef.current = null;
      replaceAudioUrl(null);
      setAudioBlob(null);
      setWaveformBars(new Array(180).fill(0.08));
    }

    return () => {
      cancelled = true;
    };
  }, [externalSceneLoad]);

  const [sceneBrowsUnlocked, setSceneBrowsUnlocked] = useState(false);

  const effectiveGestures = useMemo(
    () => resolveEffectiveSceneGestures(library, scene),
    [library, scene]
  );

  const sceneCast = useMemo(
    () => getSceneCastEntries(library, scene),
    [library, scene]
  );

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

  const effectiveAllAnimatedGestures = useMemo(
    () =>
      resolveEffectiveAnimatedGestures(
        animatedGestures ?? DEFAULT_ANIMATED_GESTURES,
        scene
      ),
    [animatedGestures, scene]
  );

  const supportedAnimatedGestures = useMemo(
    () =>
      filterSupportedAnimatedGestures(
        effectiveAllAnimatedGestures,
        bundle.capabilities,
        bundle.nodes
      ),
    [effectiveAllAnimatedGestures, bundle.capabilities, bundle.nodes]
  );

  const animatedGestureAudit = useMemo(
    () =>
      auditSceneAnimatedGestures(
        scene,
        bundle.capabilities,
        effectiveAllAnimatedGestures
      ),
    [scene, bundle.capabilities, effectiveAllAnimatedGestures]
  );

  const frameEval = useMemo(
    () =>
      evaluateSceneFrame(
        scene,
        timeSec,
        effectiveGestures,
        bundle.capabilities,
        bundle.rigDefinition,
        effectiveAllAnimatedGestures
      ),
    [scene, timeSec, effectiveGestures, bundle.capabilities, bundle.rigDefinition, effectiveAllAnimatedGestures]
  );

  // Paint exact aspect-ratio composition stage canvas
  useEffect(() => {
    const cv = stageCanvasRef.current;
    if (!cv) return;
    const maxPreviewEdge = 960;
    const aspect = outputCfg.width / Math.max(1, outputCfg.height);
    let pw: number;
    let ph: number;
    if (aspect >= 1) {
      pw = Math.min(maxPreviewEdge, outputCfg.width);
      ph = Math.max(2, Math.round(pw / aspect));
    } else {
      ph = Math.min(maxPreviewEdge, outputCfg.height);
      pw = Math.max(2, Math.round(ph * aspect));
    }
    paintRigCompositionFrame(cv, bundle, frameEval.expr, profile, pw, ph, {
      framing: frameEval.expr.view,
      charScale: outputCfg.charScale,
      charOffsetX: outputCfg.charOffsetX,
      charOffsetY: outputCfg.charOffsetY,
      backgroundMode: bgCfg.mode,
      backgroundColor: bgCfg.color,
      backgroundImage: bgImageEl,
      backgroundFit: bgCfg.imageFit,
      backgroundOpacity: bgCfg.imageOpacity,
      backgroundBlurPx: bgCfg.imageBlurPx,
      backgroundScale: bgCfg.imageScale,
      backgroundOffsetX: bgCfg.imageOffsetX,
      backgroundOffsetY: bgCfg.imageOffsetY,
      backgroundParallax: bgCfg.parallaxStrength ?? 0,
      showSafeGuides: outputCfg.showSafeGuides,
    });
  }, [bundle, profile, frameEval.expr, outputCfg, bgCfg, bgImageEl]);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragMode === 'off') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: dragMode === 'char' ? outputCfg.charOffsetX : bgCfg.imageOffsetX,
      origY: dragMode === 'char' ? outputCfg.charOffsetY : bgCfg.imageOffsetY,
      target: dragMode,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ds = dragStateRef.current;
    if (!ds || !ds.active) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dxNorm = ((e.clientX - ds.startX) / Math.max(1, rect.width)) * 2;
    const dyNorm = ((e.clientY - ds.startY) / Math.max(1, rect.height)) * 2;
    const nextX = Math.max(-1, Math.min(1, Number((ds.origX + dxNorm).toFixed(3))));
    const nextY = Math.max(-1, Math.min(1, Number((ds.origY + dyNorm).toFixed(3))));
    if (ds.target === 'char') {
      updateOutput({ charOffsetX: nextX, charOffsetY: nextY });
    } else {
      updateBackground({ imageOffsetX: nextX, imageOffsetY: nextY });
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragStateRef.current?.active) {
      dragStateRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  // Apply parsed transcript & optionally run local rules director (or furious Oye Andrea preset)
  const applyParsedTranscript = (
    parsed: ParsedTranscript,
    sourceName: string,
    keepAudioDuration?: number,
    opts?: { preserveExistingBeats?: boolean; noticeOverride?: string }
  ) => {
    const finalDur = keepAudioDuration
      ? Math.max(keepAudioDuration, parsed.durationSec)
      : parsed.durationSec;
    const isOyeAndrea = sourceName === 'Oye-Andrea_e1949f48.json';
    const baseTranscript = { ...parsed, durationSec: finalDur };
    const normalizedTranscript = decodedAudioRef.current
      ? applyWordEmphasisToTranscript(
          baseTranscript,
          decodedAudioRef.current.pcm,
          decodedAudioRef.current.sampleRate
        )
      : baseTranscript;

    if (opts?.preserveExistingBeats && !isOyeAndrea) {
      setScene((prev) => ({
        ...prev,
        transcriptName: sourceName,
        durationSec: finalDur,
        transcript: normalizedTranscript,
        viewBeats: prev.viewBeats.map((v, i) =>
          i === prev.viewBeats.length - 1 ? { ...v, endSec: Math.max(v.endSec, finalDur) } : v
        ),
        gestureBeats: prev.gestureBeats.map((g, i) =>
          i === prev.gestureBeats.length - 1 ? { ...g, endSec: Math.max(g.endSec, finalDur) } : g
        ),
      }));
      if (!audioUrlRef.current) {
        setWaveformBars(buildSpeechEnvelopeBars(parsed.words, finalDur, 180));
      }
      setNotice(
        opts.noticeOverride ||
          `Lip-sync actualizado (${parsed.phonemes.length} fonemas) conservando tus bloques de actuación y cámara.`
      );
      return;
    }

    const directed = isOyeAndrea
      ? directOyeAndreaFuriousScene(
          normalizedTranscript,
          bundle.capabilities,
          effectiveGestures
        )
      : autoDirectSceneFromTranscript(
          normalizedTranscript,
          bundle.capabilities,
          effectiveGestures,
          effectiveAllAnimatedGestures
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
    if (!audioUrlRef.current) {
      setWaveformBars(buildSpeechEnvelopeBars(parsed.words, finalDur, 180));
    }
    setSelectedViewBeatId(directed.viewBeats[0]?.id ?? 'vb_0');
    setSelectedGestureBeatId(directed.gestureBeats[0]?.id ?? 'gb_0');
    setTimeSec(0);
    setPlaying(false);
    setNotice(
      opts?.noticeOverride ||
        (isOyeAndrea
          ? 'Demo "Oye Andrea" dirigido: inicia Frontal (0) + Neutral y escala a furia contenida y explosiva.'
          : `Transcritas ${parsed.words.filter((w) => !w.isAmbientTag).length} palabras y autogenerados ${directed.gestureBeats.length} bloques de actuación + ${directed.viewBeats.length} cambios de vista.`)
    );
  };

  const handleLoadAudioFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const reqSeq = ++audioUploadSeqRef.current;
    lipSyncAbortRef.current?.abort();
    lipSyncAbortRef.current = null;
    setLipSyncError(null);
    setLipSyncLoading(false);
    setLipSyncMode('idle');
    try {
      const buf = await file.arrayBuffer();
      const { durationSec, bars, pcm, sampleRate } = await decodeAudioWaveform(buf, 180);
      if (reqSeq !== audioUploadSeqRef.current) return;
      decodedAudioRef.current = { pcm, sampleRate };
      const url = URL.createObjectURL(file);
      replaceAudioUrl(url);
      setAudioBlob(file);
      setWaveformBars(bars);
      const hadTranscript = Boolean(sceneRef.current.transcript);
      setScene((prev) => {
        const nextDur = Math.max(durationSec, prev.transcript?.durationSec ?? 0);
        const updatedViews = prev.viewBeats.map((v, i) =>
          i === prev.viewBeats.length - 1 ? { ...v, endSec: nextDur } : v
        );
        const updatedGestures = prev.gestureBeats.map((g, i) =>
          i === prev.gestureBeats.length - 1 ? { ...g, endSec: nextDur } : g
        );
        const nextTranscript = prev.transcript
          ? applyWordEmphasisToTranscript(prev.transcript, pcm, sampleRate)
          : prev.transcript;
        return {
          ...prev,
          audioName: file.name,
          durationSec: nextDur,
          transcript: nextTranscript,
          viewBeats: updatedViews,
          gestureBeats: updatedGestures,
        };
      });
      setNotice(
        hadTranscript
          ? `Audio "${file.name}" cargado (${durationSec.toFixed(2)}s). Usa "Sincronizar Boca" si deseas recalcular fonemas.`
          : `Audio "${file.name}" cargado (${durationSec.toFixed(2)}s).`
      );
      if (!hadTranscript) {
        setLipSyncRegenerateBeats(true);
        setShowLipSyncModal(true);
      }
    } catch (err) {
      if (reqSeq !== audioUploadSeqRef.current) return;
      setNotice(
        err instanceof Error ? err.message : 'No se pudo decodificar el archivo de audio.'
      );
    }
  };

  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = reader.result;
        if (typeof res !== 'string') {
          reject(new Error('No se pudo leer el archivo de audio.'));
          return;
        }
        const commaIdx = res.indexOf(',');
        resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
      };
      reader.onerror = () => reject(reader.error ?? new Error('Error leyendo archivo de audio.'));
      reader.readAsDataURL(blob);
    });

  const handleRunAiLipSync = async () => {
    const targetBlob = audioBlob;
    if (!targetBlob) {
      const msg = 'Primero carga un archivo de audio para sincronizar.';
      setLipSyncError(msg);
      setNotice(msg);
      return;
    }
    const MAX_CLIENT_AUDIO_BYTES = 18 * 1024 * 1024;
    if (targetBlob.size > MAX_CLIENT_AUDIO_BYTES) {
      const msg =
        'El audio supera los 18 MB permitidos para el servidor. Usa "Generar Local (Offline)" o comprime el archivo (MP3/M4A).';
      setLipSyncError(msg);
      setNotice(msg);
      return;
    }

    const reqSeq = audioUploadSeqRef.current;
    const targetAudioName = sceneRef.current.audioName || 'audio';
    lipSyncAbortRef.current?.abort();
    const controller = new AbortController();
    lipSyncAbortRef.current = controller;
    setLipSyncError(null);
    setLipSyncLoading(true);
    setLipSyncMode('ai');
    try {
      const base64 = await blobToBase64(targetBlob);
      if (reqSeq !== audioUploadSeqRef.current || controller.signal.aborted) return;
      const mimeType = targetBlob.type || 'audio/mp3';
      const res = await fetch('/api/audio/lipsync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audioBase64: base64, mimeType }),
        signal: controller.signal,
      });
      if (reqSeq !== audioUploadSeqRef.current || controller.signal.aborted) return;
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `Error del servidor (${res.status})`);
      }
      const data = await res.json();
      if (reqSeq !== audioUploadSeqRef.current || controller.signal.aborted) return;
      const parsedTranscript = parseElevenLabsJson(data);
      const keepDur =
        audioRef.current?.duration && Number.isFinite(audioRef.current.duration)
          ? audioRef.current.duration
          : undefined;
      const preserveBeats =
        hasCustomSceneDirection(sceneRef.current) && !lipSyncRegenerateBeats;
      applyParsedTranscript(parsedTranscript, `IA: ${targetAudioName}`, keepDur, {
        preserveExistingBeats: preserveBeats,
        noticeOverride: `Lip-sync con IA completado para "${targetAudioName}". Transcripción y fonemas listos.`,
      });
      setShowLipSyncModal(false);
    } catch (err) {
      if (controller.signal.aborted || reqSeq !== audioUploadSeqRef.current) return;
      const msg =
        err instanceof Error
          ? `${err.message} Puedes usar "Generar Local (Offline)" sin conexión.`
          : 'Error procesando lip-sync con IA.';
      setLipSyncError(msg);
      setNotice(msg);
    } finally {
      if (lipSyncAbortRef.current === controller) {
        lipSyncAbortRef.current = null;
      }
      if (reqSeq === audioUploadSeqRef.current) {
        setLipSyncLoading(false);
        setLipSyncMode('idle');
      }
    }
  };

  const handleRunOfflineLipSync = () => {
    const decoded = decodedAudioRef.current;
    if (!decoded) {
      const msg = 'No hay datos de audio PCM decodificados disponibles.';
      setLipSyncError(msg);
      setNotice(msg);
      return;
    }
    const targetAudioName = sceneRef.current.audioName || 'audio';
    setLipSyncError(null);
    setLipSyncLoading(true);
    setLipSyncMode('offline');
    try {
      const offlineTranscript = extractOfflineLipSync(decoded.pcm, decoded.sampleRate);
      if (offlineTranscript.phonemes.length === 0) {
        const msg =
          'No se detectó voz audible en el audio. Verifica el volumen de la pista o prueba el modo IA.';
        setLipSyncError(msg);
        setNotice(msg);
        return;
      }
      const keepDur =
        audioRef.current?.duration && Number.isFinite(audioRef.current.duration)
          ? audioRef.current.duration
          : undefined;
      const preserveBeats =
        hasCustomSceneDirection(sceneRef.current) && !lipSyncRegenerateBeats;
      applyParsedTranscript(offlineTranscript, `Offline: ${targetAudioName}`, keepDur, {
        preserveExistingBeats: preserveBeats,
        noticeOverride: `Lip-sync offline generado (${offlineTranscript.phonemes.length} fonemas detectados). Puedes integrar un JSON en opciones avanzadas para ver las palabras.`,
      });
      setShowLipSyncModal(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error en análisis offline.';
      setLipSyncError(msg);
      setNotice(msg);
    } finally {
      setLipSyncLoading(false);
      setLipSyncMode('idle');
    }
  };

  const handleIntegrateAdvancedJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setLipSyncError(null);
    try {
      const text = await file.text();
      const parsedJson = JSON.parse(text) as Record<string, unknown>;
      const parsedTranscript = parseElevenLabsJson(parsedJson);
      if (parsedTranscript.words.length === 0 && parsedTranscript.phonemes.length === 0) {
        throw new Error('El JSON no contiene palabras ni fonemas válidos de ElevenLabs o transcripción.');
      }
      const curScene = sceneRef.current;
      const keepDur =
        audioRef.current?.duration && Number.isFinite(audioRef.current.duration)
          ? audioRef.current.duration
          : undefined;
      const isCurrentOffline = Boolean(
        curScene.transcript &&
          (curScene.transcriptName?.startsWith('Offline') ||
            curScene.transcript.words.some((w) => w.id.startsWith('off_w_')))
      );
      const preserveBeats = hasCustomSceneDirection(curScene) && !lipSyncRegenerateBeats;

      if (curScene.transcript && isCurrentOffline) {
        const merged = mergeOfflineLipSyncWithTranscript(curScene.transcript, parsedTranscript, {
          preferAcousticPhonemes: true,
        });
        applyParsedTranscript(merged, `Offline + ${file.name}`, keepDur, {
          preserveExistingBeats: preserveBeats,
          noticeOverride: `Guion de "${file.name}" integrado sobre el lip-sync offline para ubicar expresiones.`,
        });
      } else {
        applyParsedTranscript(parsedTranscript, file.name, keepDur, {
          preserveExistingBeats: preserveBeats,
          noticeOverride: `JSON de "${file.name}" cargado en la línea de tiempo.`,
        });
      }
      setShowLipSyncModal(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error cargando archivo JSON.';
      setLipSyncError(msg);
      setNotice(msg);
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
        const masterAnimatedMap = new Map(
          (animatedGestures ?? DEFAULT_ANIMATED_GESTURES).map((ag) => [ag.id, ag])
        );
        const nextSceneAnimated = new Map<string, AnimatedGesturePreset>(
          (importedScene.sceneAnimatedGestures || []).map((ag) => [ag.id, ag])
        );
        if (Array.isArray(parsedJson.animatedGestureLibrary)) {
          for (const ag of parsedJson.animatedGestureLibrary as AnimatedGesturePreset[]) {
            if (!ag || typeof ag.id !== 'string' || !Array.isArray(ag.keyframes)) continue;
            const masterMatch = masterAnimatedMap.get(ag.id);
            if (
              !masterMatch ||
              JSON.stringify(masterMatch.keyframes) !== JSON.stringify(ag.keyframes)
            ) {
              if (!nextSceneAnimated.has(ag.id)) {
                nextSceneAnimated.set(ag.id, { ...ag, isBuiltIn: false });
              }
            }
          }
        }
        const normalizedScene: SceneProject = {
          ...importedScene,
          version: '1.0.0',
          sceneGestures: Array.from(nextSceneGestures.values()),
          ...(nextSceneAnimated.size > 0
            ? { sceneAnimatedGestures: Array.from(nextSceneAnimated.values()) }
            : {}),
        };
        const mergedGestures = resolveEffectiveSceneGestures(library, normalizedScene);
        const mergedAnimated = resolveEffectiveAnimatedGestures(
          animatedGestures ?? DEFAULT_ANIMATED_GESTURES,
          normalizedScene
        );
        const report = validateSceneAgainstRig(
          normalizedScene,
          bundle,
          mergedGestures,
          normalizedScene.durationSec,
          mergedAnimated
        );
        setImportValidation(report.errors.length > 0 || report.warnings.length > 0 ? report : null);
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
        const warnCount = report.errors.length + report.warnings.length;
        setNotice(
          warnCount > 0
            ? `Escena "${normalizedScene.name}" importada con ${warnCount} aviso(s) frente al rig actual.`
            : `Escena "${normalizedScene.name}" importada y validada contra el rig actual.`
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
          effectiveGestures,
          effectiveAllAnimatedGestures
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

  useEffect(() => {
    setSceneBrowsUnlocked(false);
  }, [activeGestureBeat?.id]);

  const handleUndoScene = () => {
    const res = undoSceneHistory(sceneHistoryRef.current, sceneRef.current);
    if (!res) return;
    sceneRef.current = res.scene;
    sceneHistoryRef.current = res.history;
    setSceneRaw(res.scene);
    setSceneHistory(res.history);
    const reconciled = reconcileSceneSelections(
      res.scene,
      selectedViewBeatId,
      selectedGestureBeatId,
      selectedAccentId
    );
    setSelectedViewBeatId(reconciled.viewBeatId);
    setSelectedGestureBeatId(reconciled.gestureBeatId);
    setSelectedAccentId(reconciled.accentId);
    setNotice(`Cambio deshecho (${res.history.past.length}/${MAX_SCENE_HISTORY_STEPS} en historial).`);
  };

  const handleRedoScene = () => {
    const res = redoSceneHistory(sceneHistoryRef.current, sceneRef.current);
    if (!res) return;
    sceneRef.current = res.scene;
    sceneHistoryRef.current = res.history;
    setSceneRaw(res.scene);
    setSceneHistory(res.history);
    const reconciled = reconcileSceneSelections(
      res.scene,
      selectedViewBeatId,
      selectedGestureBeatId,
      selectedAccentId
    );
    setSelectedViewBeatId(reconciled.viewBeatId);
    setSelectedGestureBeatId(reconciled.gestureBeatId);
    setSelectedAccentId(reconciled.accentId);
    setNotice(`Cambio rehecho (${res.history.future.length} restante(s) para rehacer).`);
  };

  const updateViewBeat = (id: string, patch: Partial<ViewBeat>) => {
    setScene(
      (prev) => ({
        ...prev,
        viewBeats: prev.viewBeats.map((v) => (v.id === id ? { ...v, ...patch } : v)),
      }),
      { coalesceKey: `vb:${id}` }
    );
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
    setInspectorTab('bloque');
    setBloqueSubTab('view');
    setNotice(`Vista dividida en ${formatTimecode(t)}.`);
  };

  const duplicateViewBeat = (id: string) => {
    const res = duplicateViewBeatInList(sceneRef.current.viewBeats, id, `vb_dup_${Date.now()}`);
    if (!res) {
      setNotice('El bloque de vista es demasiado corto para duplicarse aquí.');
      return;
    }
    setScene((prev) => ({ ...prev, viewBeats: res.viewBeats }));
    setSelectedViewBeatId(res.duplicatedId);
    setInspectorTab('bloque');
    setBloqueSubTab('view');
    setNotice('Bloque de vista duplicado.');
  };

  const deleteViewBeat = (id: string) => {
    if (scene.viewBeats.length <= 1) {
      setNotice('Debe quedar al menos un bloque de vista en la escena.');
      return;
    }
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
    setNotice('Bloque de vista eliminado.');
  };

  const updateGestureBeat = (id: string, patch: Partial<GestureBeat>) => {
    setScene(
      (prev) => ({
        ...prev,
        gestureBeats: prev.gestureBeats.map((g) => (g.id === id ? { ...g, ...patch } : g)),
      }),
      { coalesceKey: `gb:${id}` }
    );
  };

  const splitGestureBeatAtPlayhead = (gestureIdOverride?: string) => {
    const t = Number(timeSec.toFixed(3));
    const idx = scene.gestureBeats.findIndex(
      (g) => t > g.startSec + 0.15 && t < g.endSec - 0.15
    );
    if (idx < 0) {
      if (gestureIdOverride && activeGestureBeat) {
        updateGestureBeat(activeGestureBeat.id, { gestureId: gestureIdOverride });
      } else {
        setNotice('Coloca el cabezal dentro de un bloque de actuación para dividirlo.');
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
    setNotice(`Actuación dividida en ${formatTimecode(t)}.`);
  };

  const duplicateGestureBeat = (id: string) => {
    const res = duplicateGestureBeatInList(
      sceneRef.current.gestureBeats,
      id,
      `gb_dup_${Date.now()}`
    );
    if (!res) {
      setNotice('El bloque de actuación es demasiado corto para duplicarse aquí.');
      return;
    }
    setScene((prev) => ({ ...prev, gestureBeats: res.gestureBeats }));
    setSelectedGestureBeatId(res.duplicatedId);
    setInspectorTab('bloque');
    setBloqueSubTab('beat');
    setNotice('Bloque de actuación duplicado.');
  };

  const deleteGestureBeat = (id: string) => {
    if (scene.gestureBeats.length <= 1) {
      setNotice('Debe quedar al menos un bloque de actuación en la escena.');
      return;
    }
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
    setNotice('Bloque de actuación eliminado.');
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
    audioUploadSeqRef.current += 1;
    decodedAudioRef.current = null;
    if (audioRef.current && !audioRef.current.paused) audioRef.current.pause();
    replaceAudioUrl(null);
    setAudioBlob(null);
    setPlaying(false);
    setScene((prev) => ({
      ...prev,
      audioName: null,
      transcript: prev.transcript
        ? clearWordEmphasisFromTranscript(prev.transcript)
        : prev.transcript,
    }));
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

  const handleAddAccentAtPlayhead = (
    kind:
      | 'blink'
      | 'squash_pop'
      | 'impact_bw'
      | 'cam_shake'
      | 'cam_shake_heavy'
      | 'jump_pop'
      | 'cam_zoom_pop'
  ) => {
    const defaultDur =
      kind === 'blink'
        ? 0.16
        : kind === 'cam_shake'
          ? 0.36
          : kind === 'cam_shake_heavy'
            ? 0.55
            : kind === 'jump_pop'
              ? 0.62
              : kind === 'cam_zoom_pop'
                ? 0.38
                : 0.24;
    const newId = `ac_${Date.now()}`;
    setScene((prev) => ({
      ...prev,
      accents: [
        ...prev.accents,
        {
          id: newId,
          timeSec: Number(timeSec.toFixed(3)),
          kind,
          durationSec: defaultDur,
        },
      ],
    }));
    setSelectedAccentId(newId);
  };

  const handleAddAnimatedGestureAtPlayhead = (presetId: string) => {
    const preset = supportedAnimatedGestures.find((p) => p.id === presetId);
    if (!preset) return;
    const reps = preset.defaultRepeats ?? 1;
    const dur = Number(getAnimatedGestureDurationSec(preset, reps).toFixed(3));
    setScene((prev) => ({
      ...prev,
      accents: [
        ...prev.accents,
        {
          id: `ag_ac_${Date.now()}`,
          timeSec: Number(timeSec.toFixed(3)),
          kind: 'animated_gesture',
          gesturePresetId: preset.id,
          repeatCount: reps,
          durationSec: dur,
        },
      ],
    }));
    setNotice(`Acción "${preset.name}" añadida en ${formatTimecode(timeSec)}.`);
  };

  const handleUpdateAccent = (
    id: string,
    patch: { timeSec?: number; durationSec?: number; repeatCount?: number; blinkEyeState?: EyeState | null }
  ) => {
    setScene(
      (prev) => {
        const target = prev.accents.find((a) => a.id === id);
        if (!target) return prev;
        if (target.kind === 'animated_gesture') {
          return {
            ...prev,
            accents: updateAnimatedGestureAccent(
              prev.accents,
              id,
              patch,
              prev.durationSec,
              effectiveAllAnimatedGestures
            ),
          };
        }
        return {
          ...prev,
          accents: prev.accents.map((ac) => {
            if (ac.id !== id) return ac;
            const nextTime =
              typeof patch.timeSec === 'number' && Number.isFinite(patch.timeSec)
                ? Number(Math.max(0, Math.min(prev.durationSec, patch.timeSec)).toFixed(3))
                : ac.timeSec;
            const nextDur =
              typeof patch.durationSec === 'number' && Number.isFinite(patch.durationSec)
                ? Number(Math.max(0.08, Math.min(2.0, patch.durationSec)).toFixed(3))
                : ac.durationSec;
            const updated = { ...ac, timeSec: nextTime, durationSec: nextDur };
            if ('blinkEyeState' in patch) {
              if (patch.blinkEyeState) {
                updated.blinkEyeState = patch.blinkEyeState;
              } else {
                delete updated.blinkEyeState;
              }
            }
            return updated;
          }),
        };
      },
      { coalesceKey: `ac:${id}` }
    );
  };

  const handleDuplicateAccent = (id: string) => {
    const res = duplicateAccentInList(
      sceneRef.current.accents,
      id,
      sceneRef.current.durationSec,
      `ac_dup_${Date.now()}`
    );
    if (!res) return;
    setScene((prev) => ({ ...prev, accents: res.accents }));
    setSelectedAccentId(res.duplicatedId);
    setNotice('Marcador de acento duplicado.');
  };

  const handleDeleteAccent = (id: string) => {
    setScene((prev) => ({
      ...prev,
      accents: prev.accents.filter((a) => a.id !== id),
    }));
    setSelectedAccentId((cur) => (cur === id ? null : cur));
    setNotice('Marcador eliminado.');
  };

  const handleDuplicateSelected = () => {
    if (selectedAccentId && sceneRef.current.accents.some((a) => a.id === selectedAccentId)) {
      handleDuplicateAccent(selectedAccentId);
    } else if (inspectorTab === 'bloque' && bloqueSubTab === 'view' && activeViewBeat) {
      duplicateViewBeat(activeViewBeat.id);
    } else if (activeGestureBeat) {
      duplicateGestureBeat(activeGestureBeat.id);
    } else if (activeViewBeat) {
      duplicateViewBeat(activeViewBeat.id);
    }
  };

  const handleSplitSelectedAtPlayhead = () => {
    if (inspectorTab === 'bloque' && bloqueSubTab === 'view') {
      splitViewBeatAtPlayhead();
    } else {
      splitGestureBeatAtPlayhead();
    }
  };

  const handleDeleteSelected = () => {
    if (selectedAccentId && sceneRef.current.accents.some((a) => a.id === selectedAccentId)) {
      handleDeleteAccent(selectedAccentId);
    } else if (inspectorTab === 'bloque' && bloqueSubTab === 'view' && activeViewBeat) {
      deleteViewBeat(activeViewBeat.id);
    } else if (activeGestureBeat) {
      deleteGestureBeat(activeGestureBeat.id);
    }
  };

  // Global keyboard shortcuts for Scenes (ignored while typing or exporting)
  const shortcutsRef = useRef({
    undo: handleUndoScene,
    redo: handleRedoScene,
    split: handleSplitSelectedAtPlayhead,
    duplicate: handleDuplicateSelected,
    remove: handleDeleteSelected,
    togglePlay: () => setPlaying((p) => !p),
    stepFrames: (deltaFrames: number) => {
      setPlaying(false);
      const nextT = Math.max(
        0,
        Math.min(sceneRef.current.durationSec, timeSec + deltaFrames / BASE_SCENE_FPS)
      );
      seekTo(Number(nextT.toFixed(3)));
    },
    exporting: Boolean(exportProgress?.active),
    modalBlocked: showLipSyncModal,
    closeLipSyncModal: () => {
      if (!lipSyncLoading) setShowLipSyncModal(false);
    },
  });
  shortcutsRef.current = {
    undo: handleUndoScene,
    redo: handleRedoScene,
    split: handleSplitSelectedAtPlayhead,
    duplicate: handleDuplicateSelected,
    remove: handleDeleteSelected,
    togglePlay: () => setPlaying((p) => !p),
    stepFrames: (deltaFrames: number) => {
      setPlaying(false);
      const nextT = Math.max(
        0,
        Math.min(sceneRef.current.durationSec, timeSec + deltaFrames / BASE_SCENE_FPS)
      );
      seekTo(Number(nextT.toFixed(3)));
    },
    exporting: Boolean(exportProgress?.active),
    modalBlocked: showLipSyncModal,
    closeLipSyncModal: () => {
      if (!lipSyncLoading) setShowLipSyncModal(false);
    },
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (shortcutsRef.current.modalBlocked) {
        if (e.key === 'Escape') {
          e.preventDefault();
          shortcutsRef.current.closeLipSyncModal();
        }
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable
        ) {
          return;
        }
      }
      if (shortcutsRef.current.exporting) return;

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) shortcutsRef.current.redo();
        else shortcutsRef.current.undo();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        shortcutsRef.current.redo();
        return;
      }
      if (mod || e.altKey) return;

      if (e.code === 'Space') {
        e.preventDefault();
        shortcutsRef.current.togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        shortcutsRef.current.stepFrames(e.shiftKey ? -12 : -1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        shortcutsRef.current.stepFrames(e.shiftKey ? 12 : 1);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        shortcutsRef.current.remove();
      } else if (key === 's') {
        e.preventDefault();
        shortcutsRef.current.split();
      } else if (key === 'd') {
        e.preventDefault();
        shortcutsRef.current.duplicate();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleTimelineScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = timelineRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekTo(ratio * scene.durationSec);
  };

  // Exports (clean source-of-truth scene.json, separate baked AE/PS dump, unified AI Context Package)
  const handleDownloadSceneJson = () => {
    const payload = buildSceneExportJson(
      scene,
      bundle,
      library,
      effectiveAllAnimatedGestures
    );
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    downloadBlob(blob, `${scene.name.replace(/\s+/g, '_')}.scene.json`);
  };

  const handleDownloadBakedJson = () => {
    const payload = buildBakedSceneExportJson(
      scene,
      bundle,
      profile,
      library,
      effectiveAllAnimatedGestures
    );
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    downloadBlob(blob, `${scene.name.replace(/\s+/g, '_')}.bake_ae_ps.json`);
    setNotice('Exportación de cuadros y transformaciones AE/Photoshop descargada.');
  };

  const getAudioDynamicsForAi = () => {
    const audio = decodedAudioRef.current;
    if (!audio) return null;
    return analyzeAudioDynamicsForAi(
      audio.pcm,
      audio.sampleRate,
      scene.transcript?.words || []
    );
  };

  const handleDownloadAiPackage = () => {
    const pkg = buildAiContextPackage(
      scene,
      bundle,
      effectiveGestures,
      aiMode === 'refine',
      effectiveAllAnimatedGestures,
      getAudioDynamicsForAi()
    );
    const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `${scene.name.replace(/\s+/g, '_')}.ai_package.json`);
  };

  const handleDownloadAiRecipe = () => {
    const md = buildAiSceneRecipeMarkdown(
      bundle,
      effectiveGestures,
      scene,
      aiInstruction,
      effectiveAllAnimatedGestures,
      getAudioDynamicsForAi()
    );
    const blob = new Blob([md], { type: 'text/markdown' });
    downloadBlob(blob, 'PAQUETE_DIRECCION_IA.md');
  };

  const directionCommandCatalog = useMemo(
    () =>
      buildDirectionCommandCatalog(
        bundle,
        effectiveGestures,
        effectiveAllAnimatedGestures
      ),
    [bundle, effectiveGestures, effectiveAllAnimatedGestures]
  );

  const filteredDirectionCommands = useMemo(
    () => filterDirectionCommands(directionCommandCatalog, mentionQuery, mentionCategory),
    [directionCommandCatalog, mentionQuery, mentionCategory]
  );

  const activeExplicitDirectives = useMemo(
    () => resolveExplicitDirectives(aiInstruction, directionCommandCatalog),
    [aiInstruction, directionCommandCatalog]
  );

  const handleAiInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    const cursor = e.target.selectionStart ?? val.length;
    setAiInstruction(val);
    const active = extractActiveMention(val, cursor);
    if (active) {
      setMentionOpen(true);
      setMentionQuery(active.query);
      setMentionRange({ start: active.start, end: active.end });
      setMentionIndex(0);
    } else {
      setMentionOpen(false);
      setMentionRange(null);
    }
  };

  const handleInsertDirectionCommand = (item: DirectionCommandItem) => {
    const input = aiInputRef.current;
    let nextText: string;
    let nextCursor: number;
    if (mentionRange) {
      const before = aiInstruction.slice(0, mentionRange.start);
      const after = aiInstruction.slice(mentionRange.end);
      const needsSpace = after.length === 0 || !/^\s/.test(after);
      const insert = `${item.token}${needsSpace ? ' ' : ''}`;
      nextText = `${before}${insert}${after}`;
      nextCursor = before.length + insert.length;
    } else {
      const sep = aiInstruction.length > 0 && !/\s$/.test(aiInstruction) ? ' ' : '';
      nextText = `${aiInstruction}${sep}${item.token} `;
      nextCursor = nextText.length;
    }
    setAiInstruction(nextText);
    setMentionOpen(false);
    setMentionQuery('');
    setMentionRange(null);
    setMentionIndex(0);
    requestAnimationFrame(() => {
      if (input) {
        input.focus();
        input.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const handleToggleCommandPicker = () => {
    if (mentionOpen) {
      setMentionOpen(false);
      return;
    }
    setMentionQuery('');
    setMentionRange(null);
    setMentionCategory('all');
    setMentionIndex(0);
    setMentionOpen(true);
    aiInputRef.current?.focus();
  };

  const handleCopyAiPackage = async () => {
    const pkg = buildAiContextPackage(
      scene,
      bundle,
      effectiveGestures,
      aiMode === 'refine',
      effectiveAllAnimatedGestures,
      getAudioDynamicsForAi()
    );
    const directivesBlock =
      activeExplicitDirectives.length > 0
        ? `\n\n## Directivas explícitas (@comandos)\n\`\`\`json\n${JSON.stringify(activeExplicitDirectives, null, 2)}\n\`\`\``
        : '';
    const text = `${buildDynamicAiPromptText(pkg, aiInstruction)}${directivesBlock}`;
    try {
      await navigator.clipboard.writeText(text);
      setNotice('Paquete de contexto + esquema real copiado al portapapeles para pegar en otra IA.');
    } catch {
      handleDownloadAiRecipe();
      setNotice('No se pudo acceder al portapapeles; descargué el paquete en Markdown.');
    }
  };

  const handleRunAiDirector = async () => {
    const instruction = aiInstruction.trim();
    if (!instruction) {
      setAiError('Escribe una frase indicando cómo dirigir la escena (ej. "termina enojado, casi todo en 3/4").');
      return;
    }
    setAiLoading(true);
    setAiError(null);
    try {
      const pkg = buildAiContextPackage(
        scene,
        bundle,
        effectiveGestures,
        aiMode === 'refine',
        effectiveAllAnimatedGestures,
        getAudioDynamicsForAi()
      );
      const res = await fetch('/api/scene/direct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instruction,
          contextPackage: pkg,
          mode: aiMode,
          ...(activeExplicitDirectives.length > 0
            ? { explicitDirectives: activeExplicitDirectives }
            : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        direction?: Partial<AiSceneDirectionResult>;
        error?: string;
        model?: string;
      };
      if (!res.ok || !data.direction) {
        throw new Error(data.error || 'No se pudo obtener una propuesta de dirección.');
      }
      const report = validateSceneAgainstRig(
        data.direction,
        bundle,
        effectiveGestures,
        scene.durationSec,
        effectiveAllAnimatedGestures
      );
      const normalized = normalizeDirectionForRig(
        data.direction,
        bundle,
        effectiveGestures,
        scene.durationSec
      );
      setAiProposal({
        result: normalized,
        report,
        sourceLabel: `Propuesta IA (${data.model || 'Gemini'})`,
      });
      setNotice('Propuesta de dirección IA lista para revisar antes de aplicar.');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Error consultando al Director IA.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleValidatePastedAiJson = () => {
    if (!pasteJsonText.trim()) {
      setAiError('Pega primero el JSON devuelto por la IA.');
      return;
    }
    try {
      const raw = parseExternalAiDirectionJson(pasteJsonText);
      const report = validateSceneAgainstRig(
        raw,
        bundle,
        effectiveGestures,
        scene.durationSec,
        effectiveAllAnimatedGestures
      );
      const normalized = normalizeDirectionForRig(
        raw,
        bundle,
        effectiveGestures,
        scene.durationSec
      );
      setAiProposal({
        result: normalized,
        report,
        sourceLabel: 'JSON externo validado',
      });
      setShowPasteModal(false);
      setPasteJsonText('');
      setAiError(null);
      setNotice(
        report.warnings.length + report.errors.length > 0
          ? `JSON validado con ${report.errors.length} error(es) y ${report.warnings.length} advertencia(s). Revisa antes de aplicar.`
          : 'JSON externo validado sin errores contra el rig actual.'
      );
    } catch (err) {
      setAiError(
        err instanceof Error ? `JSON inválido: ${err.message}` : 'No se pudo leer el JSON pegado.'
      );
    }
  };

  const handleApplyAiProposal = () => {
    if (!aiProposal) return;
    const next = aiProposal.result;
    setScene((prev) => ({
      ...prev,
      viewBeats: next.viewBeats,
      gestureBeats: next.gestureBeats,
      accents: next.accents,
    }));
    setSelectedViewBeatId(next.viewBeats[0]?.id ?? 'vb_0');
    setSelectedGestureBeatId(next.gestureBeats[0]?.id ?? 'gb_0');
    setImportValidation(null);
    setAiProposal(null);
    setTimeSec(0);
    setPlaying(false);
    setNotice('Propuesta aplicada a la línea de tiempo. Usa Deshacer (Ctrl+Z) si deseas revertirla.');
  };

  const handleAutoFixCurrentScene = () => {
    const fixed = normalizeDirectionForRig(
      {
        viewBeats: scene.viewBeats,
        gestureBeats: scene.gestureBeats,
        accents: scene.accents,
      },
      bundle,
      effectiveGestures,
      scene.durationSec
    );
    setScene((prev) => ({
      ...prev,
      viewBeats: fixed.viewBeats,
      gestureBeats: fixed.gestureBeats,
      accents: fixed.accents,
    }));
    setImportValidation(null);
    setNotice('Correcciones seguras aplicadas según las capacidades del rig actual.');
  };

  const exportOutW = useMemo(() => {
    const raw = Math.max(64, Math.round(outputCfg.width * exportScale));
    return raw % 2 === 0 ? raw : raw - 1;
  }, [outputCfg.width, exportScale]);

  const exportOutH = useMemo(() => {
    const raw = Math.max(64, Math.round(outputCfg.height * exportScale));
    return raw % 2 === 0 ? raw : raw - 1;
  }, [outputCfg.height, exportScale]);

  const handleExportMp4 = async () => {
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const total = Math.max(1, Math.ceil(scene.durationSec * BASE_SCENE_FPS));
    setExportProgress({
      active: true,
      label: `Preparando MP4 ${exportOutW}×${exportOutH}…`,
      done: 0,
      total,
    });
    try {
      const mp4Blob = await exportMp4WithAudio({
        scene,
        bundle,
        profile,
        gestures: library,
        animatedGestures: effectiveAllAnimatedGestures,
        framing: exportFraming,
        scale: exportScale,
        backgroundImage: bgImageEl,
        audioBlob,
        signal: ctrl.signal,
        onProgress: (done, t, label) =>
          setExportProgress({
            active: true,
            label,
            done,
            total: t,
          }),
      });
      const safeName = scene.name.replace(/\s+/g, '_');
      downloadBlob(mp4Blob, `${safeName}_${exportOutW}x${exportOutH}.mp4`);
      setNotice(
        audioBlob
          ? `MP4 H.264/AAC (${exportOutW}×${exportOutH}) con audio exportado.`
          : `MP4 H.264 (${exportOutW}×${exportOutH}) exportado.`
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Error exportando MP4.');
    } finally {
      setExportProgress(null);
      abortRef.current = null;
    }
  };

  const handleExportPngZip = async () => {
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const total = Math.max(1, Math.ceil(scene.durationSec * BASE_SCENE_FPS));
    setExportProgress({
      active: true,
      label: `Renderizando PNG ${exportOutW}×${exportOutH} sin pérdida…`,
      done: 0,
      total,
    });
    try {
      const zipBlob = await exportLosslessPngZip({
        scene,
        bundle,
        profile,
        gestures: library,
        animatedGestures: effectiveAllAnimatedGestures,
        framing: exportFraming,
        scale: exportScale,
        backgroundImage: bgImageEl,
        audioBlob,
        signal: ctrl.signal,
        onProgress: (done, t) =>
          setExportProgress({
            active: true,
            label: `Renderizando PNG ${exportOutW}×${exportOutH} sin pérdida…`,
            done,
            total: t,
          }),
      });
      downloadBlob(zipBlob, `${scene.name.replace(/\s+/g, '_')}_png_${exportOutW}x${exportOutH}.zip`);
      setNotice(`ZIP con secuencia PNG (${exportOutW}×${exportOutH}), scene.json y scripts exportado.`);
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
    const total = Math.max(1, Math.ceil(scene.durationSec * BASE_SCENE_FPS));
    setExportProgress({
      active: true,
      label: `Codificando WebM ${exportOutW}×${exportOutH}…`,
      done: 0,
      total,
    });
    try {
      const blob = await exportWebmAlphaVideo({
        scene,
        bundle,
        profile,
        gestures: library,
        animatedGestures: effectiveAllAnimatedGestures,
        framing: exportFraming,
        scale: exportScale,
        backgroundImage: bgImageEl,
        audioBlob,
        signal: ctrl.signal,
        onProgress: (done, t) =>
          setExportProgress({
            active: true,
            label: `Codificando WebM ${exportOutW}×${exportOutH}…`,
            done,
            total: t,
          }),
      });
      downloadBlob(blob, `${scene.name.replace(/\s+/g, '_')}_${exportOutW}x${exportOutH}.webm`);
      setNotice(
        audioBlob
          ? `Video WebM (${exportOutW}×${exportOutH}) con audio exportado.`
          : `Video WebM (${exportOutW}×${exportOutH}) exportado.`
      );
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

  const activeAnimationStyle = resolveSceneAnimationStyle(scene);
  const activeCadenceTable = resolveChannelCadenceTable(scene);

  const handleSelectAnimationStyle = (nextStyle: AnimationStyle) => {
    setScene((prev) => {
      if (nextStyle === 'personalizada') {
        const seedTable = resolveChannelCadenceTable(prev);
        return {
          ...prev,
          animationStyle: nextStyle,
          fps: BASE_SCENE_FPS,
          channelCadence: prev.channelCadence ?? seedTable,
        };
      }
      return { ...prev, animationStyle: nextStyle, fps: BASE_SCENE_FPS };
    });
  };

  const handleUpdateChannelCadence = (
    channel: AnimationChannelId,
    patch: { cadence?: 1 | 2 | 3 | 4; phase?: number }
  ) => {
    setScene((prev) => {
      const currentTable = resolveChannelCadenceTable(prev);
      const prevEntry = currentTable[channel];
      const nextCadence = (patch.cadence ?? prevEntry.cadence) as 1 | 2 | 3 | 4;
      const rawPhase = patch.phase ?? prevEntry.phase;
      const nextPhase = ((Math.round(rawPhase) % nextCadence) + nextCadence) % nextCadence;
      return {
        ...prev,
        animationStyle: 'personalizada',
        fps: BASE_SCENE_FPS,
        channelCadence: {
          ...currentTable,
          [channel]: { cadence: nextCadence, phase: nextPhase },
        },
      };
    });
  };

  const renderAiDirectorContent = () => (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-sm font-medium text-md-on-surface flex items-center gap-1.5">
            <span>Director IA (Esquema Estricto + Validador de Rig)</span>
            <InfoTip
              title="Director IA"
              text="Genera cortes de cámara, actuaciones, miradas, parpadeos y gestos sincronizados al diálogo usando exclusivamente las piezas reales de tu rig."
            />
          </div>
          <div className="text-xs text-md-on-surface-variant">
            Usa únicamente las vistas, brazos y gestos de <span className="text-md-on-surface font-medium">{bundle.sourceName}</span>. Lo que el personaje no tenga se lista aparte como sugerencia.
          </div>
        </div>
        <div className="flex items-center gap-1 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded text-xs shrink-0">
          <button
            type="button"
            onClick={() => setAiMode('new')}
            title="Crea una dirección completa desde cero sobre el guion actual"
            className={`px-2.5 py-1 rounded cursor-pointer whitespace-nowrap ${
              aiMode === 'new' ? 'bg-md-primary text-md-on-primary font-medium' : 'text-md-on-surface-variant hover:text-md-on-surface'
            }`}
          >
            Primera versión IA
          </button>
          <button
            type="button"
            onClick={() => setAiMode('refine')}
            title="Conserva la estructura base de tu escena y aplica solo los ajustes que pidas"
            className={`px-2.5 py-1 rounded cursor-pointer whitespace-nowrap ${
              aiMode === 'refine' ? 'bg-md-primary text-md-on-primary font-medium' : 'text-md-on-surface-variant hover:text-md-on-surface'
            }`}
          >
            Mejorar mi escena
          </button>
        </div>
      </div>

      <div className="relative space-y-1.5">
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            ref={aiInputRef}
            type="text"
            value={aiInstruction}
            onChange={handleAiInputChange}
            onKeyDown={(e) => {
              if (mentionOpen) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setMentionIndex((i) =>
                    filteredDirectionCommands.length > 0
                      ? (i + 1) % filteredDirectionCommands.length
                      : 0
                  );
                  return;
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setMentionIndex((i) =>
                    filteredDirectionCommands.length > 0
                      ? (i - 1 + filteredDirectionCommands.length) % filteredDirectionCommands.length
                      : 0
                  );
                  return;
                }
                if ((e.key === 'Enter' || e.key === 'Tab') && filteredDirectionCommands[mentionIndex]) {
                  e.preventDefault();
                  handleInsertDirectionCommand(filteredDirectionCommands[mentionIndex]);
                  return;
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setMentionOpen(false);
                  return;
                }
              }
              if (e.key === 'Enter' && !aiLoading) handleRunAiDirector();
            }}
            placeholder='Ej.: "@inclinacion-adelante en la pregunta y usa @asentir al final"'
            className="flex-1 min-w-0 px-3 py-2 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:ring-1 focus:ring-md-primary focus:border-md-primary"
          />
          <button
            type="button"
            onClick={handleToggleCommandPicker}
            className={`px-3 py-2 text-xs font-medium rounded-md border flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              mentionOpen
                ? 'bg-md-secondary-container border-md-primary text-md-on-secondary-container'
                : 'bg-md-surface-lowest border-md-outline-variant text-md-on-surface hover:bg-md-surface-container'
            }`}
            title="Insertar comandos de movimientos, gestos del Taller o variantes"
          >
            @ Comandos
          </button>
          <button
            type="button"
            onClick={handleRunAiDirector}
            disabled={aiLoading || aiConfigured === false}
            className="px-4 py-2 text-xs font-medium rounded-md bg-md-primary hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed text-md-on-primary flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {aiLoading ? 'Dirigiendo…' : 'Dirigir con IA'}
          </button>
        </div>

        {activeExplicitDirectives.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-md-on-surface-variant">
            <span>Directivas detectadas:</span>
            {activeExplicitDirectives.map((d, idx) => (
              <span key={d.token} className="text-md-on-surface">
                {idx > 0 && <span className="text-md-outline mr-2">·</span>}
                <span className="font-mono text-md-primary">{d.token}</span>
              </span>
            ))}
          </div>
        )}

        {mentionOpen && (
          <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-md-surface-high border border-md-outline rounded-md overflow-hidden shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 bg-md-surface-low border-b border-md-outline-variant">
              <div className="flex flex-wrap items-center gap-1">
                {(['all', 'movimiento', 'gesto_taller', 'expresion', 'variante'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setMentionCategory(cat);
                      setMentionIndex(0);
                    }}
                    className={`px-2 py-1 text-[11px] rounded cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                      mentionCategory === cat
                        ? 'bg-md-primary text-md-on-primary font-medium'
                        : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-container'
                    }`}
                  >
                    {DIRECTION_COMMAND_CATEGORY_LABELS[cat]}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setMentionOpen(false)}
                className="text-[11px] text-md-on-surface-variant hover:text-md-on-surface px-1.5 py-0.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                Esc cerrar
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto divide-y divide-md-outline-variant/70">
              {filteredDirectionCommands.length === 0 ? (
                <div className="px-3 py-4 text-xs text-md-on-surface-variant">
                  Sin coincidencias para «{mentionQuery}». Prueba con palabras como inclinacion, ladeo, giro, mirada o boca.
                </div>
              ) : (
                filteredDirectionCommands.slice(0, 40).map((item, idx) => {
                  const isActive = idx === mentionIndex;
                  return (
                    <button
                      key={item.slug}
                      type="button"
                      onMouseEnter={() => setMentionIndex(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleInsertDirectionCommand(item);
                      }}
                      className={`w-full px-3 py-2 text-left flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                        isActive ? 'bg-md-secondary-container text-md-on-secondary-container' : 'text-md-on-surface hover:bg-md-surface-container'
                      }`}
                    >
                      <div className="min-w-0 flex items-center gap-2 truncate text-xs">
                        <span className="font-mono text-md-primary whitespace-nowrap shrink-0">
                          {item.token}
                        </span>
                        <span className="text-md-outline" aria-hidden="true">·</span>
                        <span className="font-medium truncate">{item.label}</span>
                      </div>
                      <span className="text-[11px] text-md-on-surface-variant truncate max-w-[46%] shrink-0">
                        {item.meta}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyAiPackage}
            title="Copia al portapapeles el catálogo exacto de tu rig + transcripción + prompt listo para pegar en ChatGPT, Claude o Gemini externo"
            className="px-2.5 py-1.5 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <ClipboardCopy className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            Copiar paquete para otra IA
          </button>
          <button
            type="button"
            onClick={() => {
              setAiError(null);
              setShowPasteModal(true);
            }}
            title="Pega la respuesta JSON generada por una IA externa y valídala antes de aplicarla"
            className="px-2.5 py-1.5 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer whitespace-nowrap"
          >
            Pegar y validar JSON IA
          </button>
          <button
            type="button"
            onClick={handleDownloadAiPackage}
            title="Descarga el paquete completo de contexto de tu rig en archivo .json"
            className="px-2.5 py-1.5 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer whitespace-nowrap"
          >
            Descargar paquete (.json)
          </button>
          <InfoTip
            title="Flujo con IA externa"
            text="Si prefieres usar otro chat de IA, copia o descarga el paquete, pídele que responda con el JSON de dirección y pégalo con 'Pegar y validar JSON IA'."
          />
        </div>
        {aiConfigured === false && (
          <span className="text-[11px] text-amber-700 dark:text-amber-300">
            API directa no configurada en este entorno; usa copiar/pegar con tu IA preferida.
          </span>
        )}
      </div>

      {aiError && (
        <div className="px-3 py-2 rounded border border-red-600/35 dark:border-red-500/40 bg-red-500/12 text-xs text-red-700 dark:text-red-200">
          {aiError}
        </div>
      )}

      {showPasteModal && (
        <div className="p-3 rounded-md border border-md-outline-variant bg-md-surface-low space-y-2">
          <div className="flex items-center justify-between text-xs text-md-on-surface">
            <span className="font-medium">Pega la respuesta JSON de la IA</span>
            <button
              type="button"
              onClick={() => setShowPasteModal(false)}
              className="text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
            >
              Cerrar
            </button>
          </div>
          <textarea
            value={pasteJsonText}
            onChange={(e) => setPasteJsonText(e.target.value)}
            rows={5}
            placeholder='{"schemaVersion":"2.0.0","summary":"...","viewBeats":[...],"gestureBeats":[...],"accents":[],"suggestions":[]}'
            className="w-full p-2 text-xs font-mono bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={handleValidatePastedAiJson}
              className="px-3 py-1.5 text-xs font-medium rounded bg-md-primary hover:brightness-110 text-md-on-primary cursor-pointer"
            >
              Validar y previsualizar propuesta
            </button>
          </div>
        </div>
      )}

      {aiProposal && (
        <div className="p-3 rounded-md border border-md-primary/45 bg-md-secondary-container/40 space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-0.5">
              <div className="text-xs font-medium text-md-on-surface">
                {aiProposal.sourceLabel} · {aiProposal.result.viewBeats.length} vistas ·{' '}
                {aiProposal.result.gestureBeats.length} actuaciones ·{' '}
                {aiProposal.result.accents.length} acentos
              </div>
              <div className="text-xs text-md-on-surface-variant">{aiProposal.result.summary}</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleApplyAiProposal}
                className="px-3 py-1.5 text-xs font-medium rounded bg-md-primary hover:brightness-110 text-md-on-primary cursor-pointer whitespace-nowrap"
              >
                Aplicar a la escena
              </button>
              <button
                type="button"
                onClick={() => setAiProposal(null)}
                className="px-2.5 py-1.5 text-xs rounded border border-md-outline-variant text-md-on-surface hover:bg-md-surface-container cursor-pointer whitespace-nowrap"
              >
                Descartar
              </button>
            </div>
          </div>

          {(aiProposal.report.errors.length > 0 || aiProposal.report.warnings.length > 0) && (
            <div className="text-[11px] text-amber-800 dark:text-amber-200 space-y-0.5 border-t border-md-outline-variant pt-2">
              <div className="font-medium">
                Ajustes aplicados por el validador ({aiProposal.report.errors.length} error(es),{' '}
                {aiProposal.report.warnings.length} advertencia(s)):
              </div>
              {[...aiProposal.report.errors, ...aiProposal.report.warnings].slice(0, 6).map((iss, idx) => (
                <div key={idx}>
                  <span className="font-mono">{iss.path}</span>: {iss.message}{' '}
                  {iss.suggestion ? `→ ${iss.suggestion}` : ''}
                </div>
              ))}
            </div>
          )}

          {aiProposal.result.suggestions.length > 0 && (
            <div className="text-[11px] text-md-on-surface space-y-1 border-t border-md-outline-variant pt-2">
              <div className="font-medium text-md-primary">
                Sugerencias de piezas que mejorarían esta escena ({aiProposal.result.suggestions.length})
              </div>
              <ul className="space-y-0.5">
                {aiProposal.result.suggestions.map((sug, idx) => (
                  <li key={idx}>
                    <span className="text-md-on-surface font-medium">{sug.title}</span>
                    {typeof sug.timeSec === 'number' ? ` (${sug.timeSec}s)` : ''} —{' '}
                    <span className="text-md-on-surface-variant">{sug.reason}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </>
  );

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-5 space-y-4">
      {audioUrl && <audio ref={audioRef} src={audioUrl} preload="auto" className="hidden" />}

      {/* Top Header & Media Importers */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-md-outline-variant pb-4">
        <div>
          <h1 className="text-xl font-semibold text-md-on-surface">
            Director de Escenas y Lip-Sync
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-md-on-surface-variant mt-1 tabular-nums">
            <span>{scene.name}</span>
            <span aria-hidden="true">·</span>
            <span>
              {outputCfg.width}×{outputCfg.height}
            </span>
            <span aria-hidden="true">·</span>
            <span>{scene.durationSec.toFixed(2)}s</span>
            <span aria-hidden="true">·</span>
            <span>{BASE_SCENE_FPS} fps</span>
            <span aria-hidden="true">·</span>
            <span className="text-md-primary font-medium">{ANIMATION_STYLE_LABELS[activeAnimationStyle]}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center rounded-md border border-md-outline-variant bg-md-surface-low overflow-hidden shrink-0">
            <button
              type="button"
              onClick={handleUndoScene}
              disabled={sceneHistory.past.length === 0}
              aria-label="Deshacer cambio en escena"
              title={`Deshacer (Ctrl+Z) · ${sceneHistory.past.length}/${MAX_SCENE_HISTORY_STEPS} pasos`}
              className="px-2.5 py-1.5 text-xs font-medium text-md-on-surface hover:bg-md-surface-container disabled:opacity-35 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer whitespace-nowrap border-r border-md-outline-variant"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Deshacer</span>
            </button>
            <button
              type="button"
              onClick={handleRedoScene}
              disabled={sceneHistory.future.length === 0}
              aria-label="Rehacer cambio en escena"
              title={`Rehacer (Ctrl+Y) · ${sceneHistory.future.length} disponible(s)`}
              className="px-2.5 py-1.5 text-xs font-medium text-md-on-surface hover:bg-md-surface-container disabled:opacity-35 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Redo2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Rehacer</span>
            </button>
          </div>

          <label
            title={
              audioUrl
                ? `Audio activo: ${scene.audioName}`
                : scene.audioName
                  ? `Pista previa "${scene.audioName}" (selecciona el archivo para reproducir o sincronizar audio)`
                  : 'Cargar archivo de audio (MP3, WAV, M4A)'
            }
            className={`px-3 py-1.5 text-xs font-medium rounded-md border flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              audioUrl
                ? 'border-emerald-600/45 dark:border-emerald-500/50 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                : 'border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface'
            }`}
          >
            {audioUrl ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <FileAudio className="w-3.5 h-3.5 text-md-primary" />
            )}
            {audioUrl ? 'Audio Cargado' : scene.audioName ? 'Reimportar Audio' : 'Importar Audio'}
            <input
              type="file"
              accept="audio/*"
              onChange={handleLoadAudioFile}
              className="hidden"
            />
          </label>

          {audioUrl && (
            <button
              type="button"
              onClick={openLipSyncModal}
              title="Sincronizar boca desde audio (con IA o modo local offline)"
              className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-md-primary/45 bg-md-secondary-container text-md-on-secondary-container hover:brightness-105 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <Mic className="w-3.5 h-3.5 text-md-primary" />
              <span>Sincronizar Boca</span>
            </button>
          )}

          <label
            className={`px-3 py-1.5 text-xs font-medium rounded-md border flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              scene.transcriptName && scene.transcriptName !== 'Oye-Andrea_e1949f48.json'
                ? 'border-emerald-600/45 dark:border-emerald-500/50 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                : 'border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface'
            }`}
          >
            {scene.transcriptName && scene.transcriptName !== 'Oye-Andrea_e1949f48.json' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <FileJson className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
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
                ? 'border-emerald-600/45 dark:border-emerald-500/50 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                : 'border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface'
            }`}
          >
            Demo: Oye Andrea
          </button>

          <button
            type="button"
            onClick={() => setShowAiPanel((v) => !v)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              showAiPanel
                ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container'
                : 'border-md-primary/40 bg-md-secondary-container/50 hover:bg-md-secondary-container text-md-on-secondary-container'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Director IA
          </button>

          <button
            type="button"
            onClick={handleAutoDirect}
            disabled={!scene.transcript}
            className="px-3 py-1.5 text-xs font-medium rounded-md border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container disabled:opacity-40 text-md-on-surface flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Wand2 className="w-3.5 h-3.5" />
            Reglas locales
          </button>

          <label className="px-3 py-1.5 text-xs font-medium rounded-md border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
            <Upload className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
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
            className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-md-primary hover:brightness-110 text-md-on-primary flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar Escena
          </button>
        </div>
      </div>

      {/* Active Media & Quick Gesture Navigation Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2 rounded-lg border border-md-outline-variant bg-md-surface-low text-xs">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div
            className={`flex items-center gap-2 px-2.5 py-1 rounded border ${
              scene.audioName
                ? 'border-emerald-600/40 dark:border-emerald-500/45 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant'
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
                className="hover:text-md-on-surface cursor-pointer"
                title="Quitar audio"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div
            className={`flex items-center gap-2 px-2.5 py-1 rounded border ${
              scene.transcriptName
                ? 'border-md-primary/45 bg-md-secondary-container/60 text-md-on-secondary-container'
                : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant'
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
                className="hover:text-md-on-surface cursor-pointer"
                title="Quitar JSON"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Left/Right Gesture Navigation */}
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[11px] text-md-on-surface-variant mr-1">Actuación en escena:</span>
          <button
            type="button"
            onClick={() => stepGestureBeat(-1)}
            className="p-1.5 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
            title="Actuación anterior"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="px-2 py-1 rounded bg-md-surface-lowest border border-md-outline-variant text-[11px] text-md-on-surface tabular-nums max-w-[190px] truncate">
            {Math.max(
              1,
              scene.gestureBeats.findIndex((g) => g.id === activeGestureBeat?.id) + 1
            )}{' '}
            / {scene.gestureBeats.length} · {activeBaseGesture?.name ?? 'Base'}
          </span>
          <button
            type="button"
            onClick={() => stepGestureBeat(1)}
            className="p-1.5 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
            title="Siguiente actuación"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-3.5 py-2 rounded-md border border-md-outline-variant bg-md-surface-low text-xs text-md-on-surface flex items-center justify-between gap-4">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-md-on-surface-variant hover:text-md-on-surface cursor-pointer whitespace-nowrap"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Import Validation Banner */}
      {importValidation && (
        <div className="px-3.5 py-2.5 rounded-md border border-amber-600/40 dark:border-amber-500/45 bg-amber-500/12 text-xs text-amber-900 dark:text-amber-100 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium tabular-nums">
              Validación contra el rig: {importValidation.errors.length} error(es) ·{' '}
              {importValidation.warnings.length} advertencia(s)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAutoFixCurrentScene}
                className="px-2.5 py-1 rounded bg-amber-500/20 border border-amber-600/40 dark:border-amber-400/50 hover:bg-amber-500/30 text-amber-900 dark:text-amber-100 cursor-pointer whitespace-nowrap"
              >
                Aplicar correcciones seguras
              </button>
              <button
                type="button"
                onClick={() => setImportValidation(null)}
                className="text-amber-800 dark:text-amber-200/80 hover:text-amber-950 dark:hover:text-white cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
          <ul className="space-y-0.5 text-[11px] text-amber-800/90 dark:text-amber-100/90 max-h-24 overflow-y-auto studio-scroll">
            {[...importValidation.errors, ...importValidation.warnings].slice(0, 8).map((iss, idx) => (
              <li key={idx}>
                <span className="font-mono text-amber-900 dark:text-amber-200">{iss.path}</span>: {iss.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Missing / Incompatible Animated Gesture Warning Banner */}
      {animatedGestureAudit.length > 0 && (
        <div className="px-3.5 py-2.5 rounded-md border border-amber-600/40 dark:border-amber-500/45 bg-amber-500/12 text-xs text-amber-900 dark:text-amber-100 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium inline-flex items-center gap-1.5 tabular-nums">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300 shrink-0" />
              {animatedGestureAudit.length} acción(es) animada(s) en la escena no están disponibles o son incompatibles con este rig
            </span>
            {animatedGestureAudit.some((it) => it.reason === 'missing') && (
              <button
                type="button"
                onClick={() => {
                  const missingIds = new Set(
                    animatedGestureAudit
                      .filter((it) => it.reason === 'missing')
                      .map((it) => it.accentId)
                  );
                  setScene((prev) => ({
                    ...prev,
                    accents: prev.accents.filter((a) => !missingIds.has(a.id)),
                  }));
                  setNotice('Se limpiaron las acciones animadas faltantes de la línea de tiempo.');
                }}
                className="px-2.5 py-1 rounded bg-amber-500/20 border border-amber-600/40 dark:border-amber-400/50 hover:bg-amber-500/30 text-amber-900 dark:text-amber-100 cursor-pointer whitespace-nowrap"
              >
                Quitar faltantes
              </button>
            )}
          </div>
          <ul className="space-y-0.5 text-[11px] text-amber-800/90 dark:text-amber-100/90 max-h-20 overflow-y-auto studio-scroll">
            {animatedGestureAudit.slice(0, 6).map((iss) => (
              <li key={iss.accentId} className="tabular-nums">
                <span className="font-mono text-amber-900 dark:text-amber-200">{formatTimecode(iss.timeSec)}</span>:{' '}
                {iss.reason === 'missing'
                  ? `Falta el gesto animado "${iss.gesturePresetId}" en este navegador.`
                  : `"${iss.presetName ?? iss.gesturePresetId}" requiere piezas/canales no presentes en este rig.`}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* AI Director Panel */}
      {showAiPanel && (
        <div className="bg-md-surface-low border border-md-outline-variant rounded-lg p-4 space-y-3">
          {renderAiDirectorContent()}
        </div>
      )}

      {/* Export Drawer */}
      {showExportPanel && (
        <div className="bg-md-surface-low border border-md-outline-variant rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="text-sm font-medium text-md-on-surface">
                Exportación de Escena
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-md-on-surface-variant tabular-nums">
                <span>
                  Salida: {exportOutW}×{exportOutH} ({outputCfg.preset === 'custom' ? 'Libre' : outputCfg.preset})
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Fondo:{' '}
                  {bgCfg.mode === 'transparent'
                    ? 'Transparente'
                    : bgCfg.mode === 'color'
                      ? `Color ${bgCfg.color}`
                      : bgCfg.imageName || 'Imagen'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{audioBlob ? `Audio: ${scene.audioName}` : 'Sin audio'}</span>
              </div>
              {bgCfg.mode === 'transparent' && (
                <div className="text-[11px] text-md-on-surface-variant">
                  H.264 MP4 no soporta transparencia: usará el color de respaldo{' '}
                  <span className="font-mono text-md-on-surface">{outputCfg.mp4FallbackColor}</span>{' '}
                  (configurable en la pestaña Escena). PNG y WebM conservan alfa.
                </div>
              )}
              {mp4Caps && !mp4Caps.mp4Available && (
                <div className="text-[11px] text-amber-700 dark:text-amber-300">
                  Codificador MP4 del servidor no disponible; descarga la secuencia PNG y ejecuta assemble_ffmpeg.sh.
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-2 text-md-on-surface">
                <span>Encuadre:</span>
                <select
                  value={exportFraming}
                  onChange={(e) => setExportFraming(e.target.value as ExportFramingMode)}
                  className="px-2 py-1 bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
                >
                  <option value="auto">Auto (según pista Vista)</option>
                  <option value="full">Completo</option>
                  <option value="bust">Busto</option>
                  <option value="face">Cara</option>
                  <option value="head">Cabeza</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-md-on-surface">
                <span>Escala:</span>
                <select
                  value={exportScale}
                  onChange={(e) => setExportScale(Number(e.target.value) as 0.5 | 0.75 | 1)}
                  className="px-2 py-1 bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface tabular-nums focus:outline-none focus:border-md-primary"
                >
                  <option value={1}>100% ({outputCfg.width}×{outputCfg.height})</option>
                  <option value={0.75}>75% ({Math.round(outputCfg.width * 0.75)}×{Math.round(outputCfg.height * 0.75)})</option>
                  <option value={0.5}>50% ({Math.round(outputCfg.width * 0.5)}×{Math.round(outputCfg.height * 0.5)})</option>
                </select>
              </label>
            </div>
          </div>

          {exportProgress?.active ? (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs text-md-on-surface tabular-nums">
                <span>{exportProgress.label}</span>
                <span>
                  {exportProgress.done} / {exportProgress.total} frames
                </span>
              </div>
              <div className="h-2 w-full bg-md-surface-lowest rounded-full overflow-hidden">
                <div
                  className="h-full bg-md-primary transition-all duration-100"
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
                className="px-3 py-1 text-xs rounded border border-red-600/40 dark:border-red-500/40 text-red-700 dark:text-red-300 hover:bg-red-500/15 cursor-pointer"
              >
                Cancelar render
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={handleExportMp4}
                disabled={mp4Caps !== null && !mp4Caps.mp4Available}
                className="px-3.5 py-2 text-xs font-medium rounded-md bg-md-primary hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed text-md-on-primary flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Film className="w-3.5 h-3.5" />
                Exportar MP4 {exportOutW}×{exportOutH}
                {audioBlob ? ' + Audio' : ''}
              </button>
              <button
                type="button"
                onClick={handleExportPngZip}
                className="px-3.5 py-2 text-xs font-medium rounded-md border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer whitespace-nowrap"
              >
                Secuencia PNG (.zip)
              </button>
              <button
                type="button"
                onClick={handleExportWebm}
                className="px-3.5 py-2 text-xs font-medium rounded-md border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Film className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                WebM{audioBlob ? ' + Audio' : ' (Alfa)'}
              </button>
              <button
                type="button"
                onClick={handleDownloadSceneJson}
                className="px-3.5 py-2 text-xs font-medium rounded-md border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer whitespace-nowrap"
                title="Solo la escena fuente editable (sin volcado de cuadros ni transforms)"
              >
                scene.json (limpio)
              </button>
              <button
                type="button"
                onClick={handleDownloadBakedJson}
                className="px-3.5 py-2 text-xs font-medium rounded-md border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer whitespace-nowrap"
                title="Volcado cuadro por cuadro y transformaciones para After Effects / Photoshop"
              >
                bake_ae_ps.json
              </button>
              <button
                type="button"
                onClick={handleDownloadAiRecipe}
                className="px-3.5 py-2 text-xs font-medium rounded-md border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer whitespace-nowrap"
                title="Paquete de contexto y esquema real generado dinámicamente"
              >
                Paquete IA (.md)
              </button>
            </div>
          )}
        </div>
      )}

      {/* Upper Split: Stage Preview + Contextual Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Live Stage + Transport */}
        <div className="lg:col-span-7 bg-md-surface-low border border-md-outline-variant rounded-lg overflow-hidden flex flex-col">
          <div className="relative h-[430px] bg-md-surface-lowest flex items-center justify-center p-4 pb-14 overflow-hidden">
            {/* Exact aspect-ratio composition frame surrounded by studio matte */}
            <div
              className={`relative max-w-full max-h-full shadow-lg border border-md-outline-variant ${
                bgCfg.mode === 'transparent' ? 'stage-checker' : 'bg-md-surface-lowest'
              }`}
              style={{
                aspectRatio: `${outputCfg.width} / ${outputCfg.height}`,
                height: outputCfg.height >= outputCfg.width ? '100%' : 'auto',
                width: outputCfg.width > outputCfg.height ? '100%' : 'auto',
              }}
            >
              <canvas
                ref={stageCanvasRef}
                onPointerDown={handleStagePointerDown}
                onPointerMove={handleStagePointerMove}
                onPointerUp={handleStagePointerUp}
                onPointerCancel={handleStagePointerUp}
                className={`w-full h-full block touch-none ${
                  dragMode !== 'off' ? 'cursor-grab active:cursor-grabbing' : ''
                }`}
              />
            </div>

            {/* Subtle top-left composition toolbar */}
            <div className="absolute top-2.5 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
              <div className="text-[11px] font-mono tabular-nums text-md-on-surface bg-md-surface-low/90 px-2 py-0.5 rounded border border-md-outline-variant">
                {outputCfg.width}×{outputCfg.height} · {outputCfg.preset === 'custom' ? 'Libre' : outputCfg.preset}
              </div>
              <div className="flex items-center gap-1 pointer-events-auto">
                <button
                  type="button"
                  onClick={() => updateOutput({ showSafeGuides: !outputCfg.showSafeGuides })}
                  className={`px-2 py-1 text-[11px] rounded border flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                    outputCfg.showSafeGuides
                      ? 'border-sky-600/50 dark:border-sky-500/60 bg-sky-500/15 text-sky-900 dark:text-sky-100'
                      : 'border-md-outline-variant bg-md-surface-low/90 text-md-on-surface hover:bg-md-surface-container'
                  }`}
                  title="Mostrar/ocultar guías de margen seguro (Acción 90%, Título 80% y UI vertical 9:16)"
                >
                  <Grid className="w-3 h-3" />
                  Guías
                </button>
                <button
                  type="button"
                  onClick={() => setDragMode((m) => (m === 'char' ? 'off' : 'char'))}
                  className={`px-2 py-1 text-[11px] rounded border flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                    dragMode === 'char'
                      ? 'border-md-primary bg-md-primary text-md-on-primary'
                      : 'border-md-outline-variant bg-md-surface-low/90 text-md-on-surface hover:bg-md-surface-container'
                  }`}
                  title="Arrastrar el lienzo para mover al personaje"
                >
                  <Move className="w-3 h-3" />
                  Encuadrar
                </button>
                {bgCfg.mode === 'image' && (
                  <button
                    type="button"
                    onClick={() => setDragMode((m) => (m === 'bg' ? 'off' : 'bg'))}
                    className={`px-2 py-1 text-[11px] rounded border flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                      dragMode === 'bg'
                        ? 'border-amber-600 bg-amber-600 text-white'
                        : 'border-md-outline-variant bg-md-surface-low/90 text-md-on-surface hover:bg-md-surface-container'
                    }`}
                    title="Arrastrar el lienzo para mover la imagen de fondo"
                  >
                    <ImageIcon className="w-3 h-3" />
                    Fondo
                  </button>
                )}
              </div>
            </div>

            {/* Live Subtitle & Context Scrim */}
            <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/85 via-black/55 to-transparent flex flex-wrap items-end justify-between gap-2 pointer-events-none">
              <div className="space-y-0.5 max-w-[75%]">
                <div className="text-sm font-medium text-white truncate">
                  {frameEval.activeWord
                    ? frameEval.activeWord.isAmbientTag
                      ? `${frameEval.activeWord.text} (silencio)`
                      : frameEval.activeWord.text
                    : 'Reposo'}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-white/80 tabular-nums">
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
                      <span className="text-sky-300">{frameEval.transitionNote}</span>
                    </>
                  )}
                </div>
              </div>
              <div className="text-xs font-mono tabular-nums text-white/90">
                {formatTimecode(timeSec)} / {formatTimecode(scene.durationSec)}
              </div>
            </div>
          </div>

          {/* Transport Bar */}
          <div className="px-4 py-2.5 border-t border-md-outline-variant flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-md-primary hover:brightness-110 text-md-on-primary flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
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
                className="p-1.5 rounded-md border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                title="Volver al inicio"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <div
                className="flex items-center gap-0.5 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded ml-1"
                title="Estilo de animación (siempre exporta a 24 fps)"
              >
                {(['limitada', 'fluida', 'personalizada'] as AnimationStyle[]).map((styleId) => (
                  <button
                    key={styleId}
                    type="button"
                    onClick={() => {
                      handleSelectAnimationStyle(styleId);
                      if (styleId === 'personalizada') setInspectorTab('escena');
                    }}
                    className={`px-2 py-1 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap transition-colors ${
                      activeAnimationStyle === styleId
                        ? 'bg-md-primary text-md-on-primary'
                        : 'text-md-on-surface-variant hover:text-md-on-surface'
                    }`}
                  >
                    {ANIMATION_STYLE_LABELS[styleId]}
                  </button>
                ))}
              </div>
              <span className="text-[11px] font-mono text-md-on-surface-variant pl-0.5 whitespace-nowrap">
                24fps
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-md-on-surface">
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
                    className="accent-md-primary"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Contextual Inspector (Gestures / Views / Scene Format & BG / Beat & Phoneme) */}
        <div className="lg:col-span-5 bg-md-surface-low border border-md-outline-variant rounded-lg flex flex-col h-[492px]">
          <div className="flex items-center gap-1 p-1.5 border-b border-md-outline-variant bg-md-surface-lowest/60">
            {(
              [
                ['bloque', 'Bloque / Actuación'],
                ['escena', 'Escena y Fondo'],
                ['ai', 'Director IA'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setInspectorTab(id)}
                className={`flex-1 py-1.5 px-2 text-xs font-medium rounded cursor-pointer whitespace-nowrap transition-colors ${
                  inspectorTab === id
                    ? 'bg-md-primary text-md-on-primary'
                    : 'text-md-on-surface-variant hover:text-md-on-surface'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-4">
            {inspectorTab === 'bloque' && (
              <>
                <div className="grid grid-cols-3 gap-1 p-1 bg-md-surface-lowest border border-md-outline-variant rounded-md">
                  {(
                    [
                      ['beat', 'Actuación'],
                      ['view', 'Vista'],
                      ['gestures', 'Elenco'],
                    ] as const
                  ).map(([subId, subLabel]) => (
                    <button
                      key={subId}
                      type="button"
                      onClick={() => setBloqueSubTab(subId)}
                      className={`py-1 px-2 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap transition-colors ${
                        bloqueSubTab === subId
                          ? 'bg-md-secondary-container text-md-on-secondary-container'
                          : 'text-md-on-surface-variant hover:text-md-on-surface'
                      }`}
                    >
                      {subLabel}
                    </button>
                  ))}
                </div>
                {bloqueSubTab === 'gestures' && (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-medium text-md-on-surface tabular-nums">
                      Elenco en esta Escena ({sceneCast.length})
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowLibraryPicker((v) => !v)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded border flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                        showLibraryPicker
                          ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container'
                          : 'border-md-primary/40 bg-md-secondary-container/50 hover:bg-md-secondary-container text-md-on-secondary-container'
                      }`}
                    >
                      <BookOpen className="w-3 h-3" />
                      {showLibraryPicker ? 'Cerrar Biblioteca' : 'Elegir de Biblioteca'}
                    </button>
                  </div>

                  {showLibraryPicker && (
                    <div className="p-2.5 rounded-md border border-md-outline-variant bg-md-surface-lowest space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-md-on-surface">
                          Biblioteca Maestra ({library.length} variantes)
                        </span>
                        <select
                          value={pickerCategory}
                          onChange={(e) =>
                            setPickerCategory(e.target.value as 'all' | GestureCategory)
                          }
                          className="px-2 py-0.5 text-[11px] bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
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
                              className="px-2.5 py-1.5 rounded border border-md-outline-variant bg-md-surface-low flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="text-[11px] font-medium text-md-on-surface truncate">
                                  {item.name}
                                </div>
                                <div className="text-[10px] text-md-on-surface-variant truncate">
                                  {GESTURE_CATEGORY_LABEL[item.category]} ·{' '}
                                  {item.patch.mouthChart}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleAddFromLibraryToScene(item, false)}
                                  className="px-2 py-1 text-[10px] rounded border border-md-outline-variant text-md-on-surface hover:bg-md-surface-container cursor-pointer whitespace-nowrap"
                                >
                                  + Elenco
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleAddFromLibraryToScene(item, true)}
                                  className="px-2 py-1 text-[10px] rounded bg-md-primary hover:brightness-110 text-md-on-primary cursor-pointer whitespace-nowrap"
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
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary"
                    />
                    <button
                      type="button"
                      onClick={handleCaptureStudioAsGesture}
                      className="px-2.5 py-1.5 text-xs font-medium rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      title="Captura la expresión actual de Estudio solo para esta escena"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      De Estudio
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenNewGesture}
                      title="Abrir Estudio para esculpir una actuación nueva de escena"
                      className="px-2.5 py-1.5 text-xs font-medium rounded bg-md-primary hover:brightness-110 text-md-on-primary flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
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

                {bloqueSubTab === 'view' && activeViewBeat && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => stepViewBeat(-1)}
                      className="p-1 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                      title="Vista anterior"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <div className="text-xs font-medium text-md-on-surface tabular-nums px-1">
                      Vista ({formatTimecode(activeViewBeat.startSec)} –{' '}
                      {formatTimecode(activeViewBeat.endSec)})
                    </div>
                    <button
                      type="button"
                      onClick={() => stepViewBeat(1)}
                      className="p-1 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                      title="Vista siguiente"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={splitViewBeatAtPlayhead}
                      title="Dividir vista en el cabezal (S)"
                      className="px-2.5 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Scissors className="w-3 h-3" />
                      Corte aquí
                    </button>
                    <button
                      type="button"
                      onClick={() => duplicateViewBeat(activeViewBeat.id)}
                      title="Duplicar bloque de vista (D)"
                      className="px-2 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Copy className="w-3 h-3" />
                      Duplicar
                    </button>
                    {scene.viewBeats.length > 1 && (
                      <button
                        type="button"
                        onClick={() => deleteViewBeat(activeViewBeat.id)}
                        className="p-1.5 rounded border border-red-600/35 dark:border-red-500/30 text-red-700 dark:text-red-300 hover:bg-red-500/15 cursor-pointer"
                        title="Eliminar corte de vista (Supr)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] text-md-on-surface-variant">Vista de Personaje</div>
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
                        className={`py-1.5 px-2 text-xs rounded border cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap transition-colors ${
                          activeViewBeat.ang === angId
                            ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                            : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-container'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center justify-between gap-2 px-3 py-2 rounded border border-md-outline-variant bg-md-surface-lowest text-xs text-md-on-surface cursor-pointer">
                  <span className="flex items-center gap-1.5">
                    <span>Espejo Horizontal (3/4 Invertido · conserva lunar)</span>
                    <InfoTip
                      title="Espejo inteligente"
                      text="Voltea el personaje hacia el lado opuesto de la pantalla manteniendo intactos rasgos asimétricos del diseño original, como el lado correcto del lunar."
                    />
                  </span>
                  <input
                    type="checkbox"
                    checked={activeViewBeat.flipX}
                    onChange={(e) =>
                      updateViewBeat(activeViewBeat.id, { flipX: e.target.checked })
                    }
                    className="accent-md-primary"
                  />
                </label>

                <div className="space-y-1.5">
                  <div className="text-[11px] text-md-on-surface-variant">Encuadre de Cámara</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(Object.keys(getCameraViewsForBundle(bundle)) as CameraViewId[]).map((vId) => (
                      <button
                        key={vId}
                        type="button"
                        onClick={() => updateViewBeat(activeViewBeat.id, { framing: vId })}
                        className={`py-1.5 text-xs rounded border cursor-pointer whitespace-nowrap transition-colors ${
                          activeViewBeat.framing === vId
                            ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                            : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-container'
                        }`}
                      >
                        {getCameraViewsForBundle(bundle)[vId].label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-md-outline-variant">
                  <div className="text-[11px] text-md-on-surface-variant">Movimiento de cámara</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(Object.keys(CAMERA_MOTION_LABELS) as CameraMotionMode[]).map((cm) => {
                      const active = (activeViewBeat.cameraMotion ?? 'static') === cm;
                      return (
                        <button
                          key={cm}
                          type="button"
                          onClick={() => updateViewBeat(activeViewBeat.id, { cameraMotion: cm })}
                          className={`py-1.5 px-1.5 text-[11px] rounded border cursor-pointer whitespace-nowrap transition-colors ${
                            active
                              ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                              : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-container'
                          }`}
                        >
                          {CAMERA_MOTION_LABELS[cm]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] text-md-on-surface-variant">Zoom del plano</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(Object.keys(CAMERA_ZOOM_LABELS) as CameraZoomMode[]).map((zm) => {
                      const active = (activeViewBeat.zoomMode ?? 'none') === zm;
                      return (
                        <button
                          key={zm}
                          type="button"
                          onClick={() =>
                            updateViewBeat(activeViewBeat.id, {
                              zoomMode: zm,
                              ...(zm !== 'none' && !activeViewBeat.zoomAmount
                                ? { zoomAmount: zm === 'punch_in' ? 1.16 : 1.14 }
                                : {}),
                            })
                          }
                          className={`py-1.5 px-2 text-[11px] rounded border cursor-pointer whitespace-nowrap transition-colors ${
                            active
                              ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                              : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-container'
                          }`}
                        >
                          {CAMERA_ZOOM_LABELS[zm]}
                        </button>
                      );
                    })}
                  </div>
                  {(activeViewBeat.zoomMode ?? 'none') !== 'none' && (
                    <label className="block space-y-1 pt-1">
                      <div className="flex justify-between text-[11px] text-md-on-surface-variant tabular-nums">
                        <span>Intensidad de zoom</span>
                        <span className="font-mono text-md-on-surface">
                          {Math.round((activeViewBeat.zoomAmount ?? 1.14) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1.04}
                        max={1.35}
                        step={0.01}
                        value={activeViewBeat.zoomAmount ?? 1.14}
                        onChange={(e) =>
                          updateViewBeat(activeViewBeat.id, {
                            zoomAmount: Number(e.target.value),
                          })
                        }
                        className="studio-slider"
                      />
                    </label>
                  )}
                </div>

                <div className="space-y-2 pt-2 border-t border-md-outline-variant">
                  <div className="text-[11px] text-md-on-surface-variant">
                    Posición y entrada en cámara (Vlog)
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="space-y-1 text-[10px] text-md-on-surface-variant">
                      <span>Origen</span>
                      <select
                        value={activeViewBeat.stageFrom ?? 'center'}
                        onChange={(e) =>
                          updateViewBeat(activeViewBeat.id, {
                            stageFrom: e.target.value as StagePositionPreset,
                            ...(activeViewBeat.stageTo ? {} : { stageTo: 'center' }),
                          })
                        }
                        className="w-full px-1.5 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest text-md-on-surface focus:outline-none focus:border-md-primary"
                      >
                        {(Object.keys(STAGE_POSITION_LABELS) as StagePositionPreset[]).map((pos) => (
                          <option key={pos} value={pos}>
                            {STAGE_POSITION_LABELS[pos]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1 text-[10px] text-md-on-surface-variant">
                      <span>Destino</span>
                      <select
                        value={activeViewBeat.stageTo ?? 'center'}
                        onChange={(e) =>
                          updateViewBeat(activeViewBeat.id, {
                            stageTo: e.target.value as StagePositionPreset,
                          })
                        }
                        className="w-full px-1.5 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest text-md-on-surface focus:outline-none focus:border-md-primary"
                      >
                        {(Object.keys(STAGE_POSITION_LABELS) as StagePositionPreset[]).map((pos) => (
                          <option key={pos} value={pos}>
                            {STAGE_POSITION_LABELS[pos]}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(Object.keys(STAGE_MOVE_STYLE_LABELS) as StageMoveStyle[]).map((ms) => {
                      const active = (activeViewBeat.stageMoveStyle ?? 'static') === ms;
                      return (
                        <button
                          key={ms}
                          type="button"
                          onClick={() => updateViewBeat(activeViewBeat.id, { stageMoveStyle: ms })}
                          className={`py-1.5 px-1 text-[11px] rounded border cursor-pointer whitespace-nowrap transition-colors ${
                            active
                              ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                              : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-container'
                          }`}
                        >
                          {STAGE_MOVE_STYLE_LABELS[ms]}
                        </button>
                      );
                    })}
                  </div>
                  {(activeViewBeat.stageMoveStyle ?? 'static') !== 'static' && (
                    <label className="block space-y-1 pt-0.5">
                      <div className="flex justify-between text-[11px] text-md-on-surface-variant tabular-nums">
                        <span>Duración del movimiento</span>
                        <span className="font-mono text-md-on-surface">
                          {(
                            activeViewBeat.stageMoveDurationSec ??
                            (activeViewBeat.stageMoveStyle === 'walk'
                              ? 2.0
                              : activeViewBeat.stageMoveStyle === 'hop'
                                ? 0.75
                                : activeViewBeat.stageMoveStyle === 'drop'
                                  ? 0.55
                                  : activeViewBeat.stageMoveStyle === 'pop'
                                    ? 0.26
                                    : 0.65)
                          ).toFixed(2)}
                          s
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.2}
                        max={4.0}
                        step={0.05}
                        value={
                          activeViewBeat.stageMoveDurationSec ??
                          (activeViewBeat.stageMoveStyle === 'walk'
                            ? 2.0
                            : activeViewBeat.stageMoveStyle === 'hop'
                              ? 0.75
                              : activeViewBeat.stageMoveStyle === 'drop'
                                ? 0.55
                                : activeViewBeat.stageMoveStyle === 'pop'
                                  ? 0.26
                                  : 0.65)
                        }
                        onChange={(e) =>
                          updateViewBeat(activeViewBeat.id, {
                            stageMoveDurationSec: Number(e.target.value),
                          })
                        }
                        className="studio-slider"
                      />
                    </label>
                  )}

                  <div className="space-y-2 pt-2 border-t border-md-outline-variant/70">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-md-on-surface-variant">
                        Modo Picture-in-Picture (Reacción)
                      </span>
                      {(activeViewBeat.pipMode ?? 'none') !== 'none' && (
                        <div className="flex gap-1">
                          {(Object.keys(PIP_SHAPE_LABELS) as PipShape[]).map((sh) => {
                            const activeShape = (activeViewBeat.pipShape ?? 'rounded') === sh;
                            return (
                              <button
                                key={sh}
                                type="button"
                                onClick={() =>
                                  updateViewBeat(activeViewBeat.id, { pipShape: sh })
                                }
                                className={`px-1.5 py-0.5 text-[10px] rounded border cursor-pointer transition-colors ${
                                  activeShape
                                    ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                                    : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant hover:text-md-on-surface'
                                }`}
                              >
                                {PIP_SHAPE_LABELS[sh]}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-1">
                      {(Object.keys(PIP_MODE_LABELS) as PipMode[]).map((pm) => {
                        const active = (activeViewBeat.pipMode ?? 'none') === pm;
                        return (
                          <button
                            key={pm}
                            type="button"
                            onClick={() => updateViewBeat(activeViewBeat.id, { pipMode: pm })}
                            className={`py-1.5 px-1 text-[10px] rounded border cursor-pointer whitespace-nowrap transition-colors ${
                              active
                                ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                                : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-container'
                            }`}
                          >
                            {pm === 'none' ? 'Off' : PIP_MODE_LABELS[pm]}
                          </button>
                        );
                      })}
                    </div>

                    <label className="block space-y-1 pt-0.5">
                      <div className="flex justify-between text-[11px] text-md-on-surface-variant tabular-nums">
                        <span>Paralaje del fondo (este plano)</span>
                        <span className="font-mono text-md-on-surface">
                          {activeViewBeat.bgParallax === undefined
                            ? `Global (${Math.round((bgCfg.parallaxStrength ?? 0) * 100)}%)`
                            : `${Math.round(activeViewBeat.bgParallax * 100)}%`}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={activeViewBeat.bgParallax ?? bgCfg.parallaxStrength ?? 0}
                        onChange={(e) =>
                          updateViewBeat(activeViewBeat.id, {
                            bgParallax: Number(e.target.value),
                          })
                        }
                        className="studio-slider"
                      />
                      {activeViewBeat.bgParallax !== undefined && (
                        <button
                          type="button"
                          onClick={() =>
                            updateViewBeat(activeViewBeat.id, { bgParallax: undefined })
                          }
                          className="text-[10px] text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                        >
                          Usar paralaje global del fondo
                        </button>
                      )}
                    </label>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-md-outline-variant">
                  <div className="text-[11px] text-md-on-surface-variant">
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
                          className={`py-1.5 px-2 text-[11px] text-left rounded border cursor-pointer transition-colors ${
                            activeViewBeat.transition === tr
                              ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                              : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-container'
                          }`}
                        >
                          {VIEW_TRANSITION_LABELS[tr]}
                        </button>
                      )
                    )}
                  </div>

                  {activeViewBeat.transition !== 'cut' && (
                    <label className="block space-y-1 pt-1">
                      <div className="flex justify-between text-[11px] text-md-on-surface-variant tabular-nums">
                        <span>Duración de transición</span>
                        <span className="font-mono text-md-on-surface">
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
              </>
            )}

            {inspectorTab === 'escena' && (
              <div className="space-y-4">
                {/* Estilo de Animación y Cadencia por Canal */}
                <div className="space-y-2 pb-3 border-b border-md-outline-variant">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-md-on-surface flex items-center gap-1.5">
                      <span>Estilo de Animación (Exportación fija a 24 fps)</span>
                      <InfoTip
                        title="Ritmo por canales (24 fps)"
                        text="En Limitada, cuerpo y cabeza avanzan cada 2 fotogramas (2s) y el cabello cada 3 (3s), mientras la boca queda en 1s (24 fps) para no perder ninguna consonante. En Fluida todo corre en 1s continuo."
                      />
                    </span>
                    <span className="text-[10px] font-mono text-md-on-surface-variant">
                      {ANIMATION_STYLE_LABELS[activeAnimationStyle]}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded">
                    {VALID_ANIMATION_STYLES.map((styleId) => (
                      <button
                        key={styleId}
                        type="button"
                        onClick={() => handleSelectAnimationStyle(styleId)}
                        className={`py-1.5 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap transition-colors ${
                          activeAnimationStyle === styleId
                            ? 'bg-md-primary text-md-on-primary'
                            : 'text-md-on-surface-variant hover:text-md-on-surface'
                        }`}
                      >
                        {ANIMATION_STYLE_LABELS[styleId]}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-md-on-surface-variant leading-snug">
                    {activeAnimationStyle === 'limitada'
                      ? 'Cadencias mixtas (cuerpo/cabeza en 2s, cabello en 3s con desfase, pestañeo en tabla, pose puente y smear limpio en brazo). Lip-sync desacoplado en 1s (24 fps) para máxima expresividad sin omitir letras.'
                      : activeAnimationStyle === 'fluida'
                        ? 'Movimiento continuo en 1s con respiración orgánica, rebote sutil en gestos y arrastre continuo del cabello.'
                        : 'Ajusta manualmente cada canal (1s a 4s) y su desfase en frames.'}
                  </p>
                  {activeAnimationStyle === 'personalizada' && (
                    <div className="space-y-1.5 pt-1 p-2 rounded border border-md-outline-variant bg-md-surface-lowest">
                      <div className="grid grid-cols-[1fr_auto_auto] gap-x-2 text-[10px] text-md-on-surface-variant/80 px-0.5 pb-0.5 border-b border-md-outline-variant/80">
                        <span>Canal</span>
                        <span className="w-[62px] text-center flex items-center justify-center gap-0.5">
                          Cadencia
                          <InfoTip
                            title="Cadencia (1s – 4s)"
                            text="Cada cuántos fotogramas (sobre base 24 fps) cambia la pose del canal: 1s = fluido (24 cambios/s), 2s = clásico animado (12 cambios/s), 3s = pausado (8 cambios/s)."
                          />
                        </span>
                        <span className="w-[62px] text-center flex items-center justify-center gap-0.5">
                          Fase
                          <InfoTip
                            title="Desfase (+0f – +3f)"
                            text="Retrasa el refresco de este canal en frames para crear acción secundaria (por ejemplo, que el cabello reaccione 1 frame después que la cabeza)."
                          />
                        </span>
                      </div>
                      {ANIMATION_CHANNEL_IDS.map((ch) => {
                        const cfg = activeCadenceTable[ch];
                        return (
                          <div
                            key={ch}
                            className="grid grid-cols-[1fr_auto_auto] items-center gap-x-2"
                          >
                            <span className="text-[11px] text-md-on-surface truncate">
                              {ANIMATION_CHANNEL_LABELS[ch]}
                            </span>
                            <select
                              aria-label={`Cadencia de ${ANIMATION_CHANNEL_LABELS[ch]}`}
                              value={cfg.cadence}
                              onChange={(e) =>
                                handleUpdateChannelCadence(ch, {
                                  cadence: Number(e.target.value) as 1 | 2 | 3 | 4,
                                })
                              }
                              className="w-[62px] px-1.5 py-1 text-[11px] font-mono bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
                            >
                              {([1, 2, 3, 4] as const).map((c) => (
                                <option key={c} value={c}>
                                  {c}s
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label={`Fase de ${ANIMATION_CHANNEL_LABELS[ch]}`}
                              value={cfg.phase}
                              disabled={cfg.cadence === 1}
                              onChange={(e) =>
                                handleUpdateChannelCadence(ch, {
                                  phase: Number(e.target.value),
                                })
                              }
                              className="w-[62px] px-1.5 py-1 text-[11px] font-mono bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary disabled:opacity-45"
                            >
                              {Array.from({ length: cfg.cadence }, (_, p) => (
                                <option key={p} value={p}>
                                  +{p}f
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Formato de Salida (Presets estándar redes) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-md-on-surface flex items-center gap-1.5">
                      <span>Formato de Escena (Lienzo de Salida)</span>
                      <InfoTip
                        title="Resolución y dimensiones pares"
                        text="Define las proporciones del video final (16:9 horizontal, 9:16 vertical o 1:1). En formato personalizado se redondea automáticamente a píxeles pares porque el códec MP4/H.264 los exige."
                      />
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-md-on-surface-variant">
                      {outputCfg.width}×{outputCfg.height}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {SCENE_OUTPUT_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectOutputPreset(preset.id)}
                        className={`py-1.5 px-2 text-left rounded border cursor-pointer transition-colors ${
                          outputCfg.preset === preset.id
                            ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                            : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-container'
                        }`}
                      >
                        <div className="text-[11px] font-medium whitespace-nowrap">
                          {preset.shortLabel}{' '}
                          <span className="text-[10px] opacity-70 font-normal">
                            {preset.id === 'custom' ? '' : `${preset.width}×${preset.height}`}
                          </span>
                        </div>
                        <div className="text-[10px] text-md-on-surface-variant truncate">{preset.hint}</div>
                      </button>
                    ))}
                  </div>

                  {outputCfg.preset === 'custom' && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <label className="space-y-1">
                        <span className="text-[11px] text-md-on-surface-variant">Ancho (px par)</span>
                        <input
                          type="number"
                          min={256}
                          max={3840}
                          step={2}
                          value={outputCfg.width}
                          onChange={(e) =>
                            updateOutput({
                              width: clampEvenDimension(Number(e.target.value), outputCfg.width),
                            })
                          }
                          className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] text-md-on-surface-variant">Alto (px par)</span>
                        <input
                          type="number"
                          min={256}
                          max={3840}
                          step={2}
                          value={outputCfg.height}
                          onChange={(e) =>
                            updateOutput({
                              height: clampEvenDimension(Number(e.target.value), outputCfg.height),
                            })
                          }
                          className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
                        />
                      </label>
                    </div>
                  )}

                  <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-md-outline-variant bg-md-surface-lowest text-xs text-md-on-surface cursor-pointer">
                    <span className="flex items-center gap-1.5">
                      <span>
                        Guías seguras (Acción 90% · Título 80%
                        {outputCfg.height / Math.max(1, outputCfg.width) > 1.35 ? ' · UI Reels/TikTok' : ''})
                      </span>
                      <InfoTip
                        title="Guías seguras"
                        text="Superpone marcos de referencia solo en pantalla (no se exportan) para evitar que pantallas de TV o botones de TikTok/Reels tapen al personaje o textos."
                      />
                    </span>
                    <input
                      type="checkbox"
                      checked={outputCfg.showSafeGuides}
                      onChange={(e) => updateOutput({ showSafeGuides: e.target.checked })}
                      className="accent-md-primary"
                    />
                  </label>
                </div>

                {/* Encuadre del Personaje */}
                <div className="space-y-2.5 pt-3 border-t border-md-outline-variant">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-md-on-surface">
                      Encuadre del Personaje en Escena
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateOutput({ charScale: 1, charOffsetX: 0, charOffsetY: 0 })
                      }
                      className="text-[11px] text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                    >
                      Restablecer
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        ['Izq.', { charOffsetX: -0.35 }],
                        ['Centro', { charOffsetX: 0, charOffsetY: 0 }],
                        ['Der.', { charOffsetX: 0.35 }],
                        ['Base', { charOffsetY: 0.25 }],
                      ] as const
                    ).map(([label, patch]) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => updateOutput(patch)}
                        className="py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer whitespace-nowrap"
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-md-on-surface-variant tabular-nums">
                      <span>Escala del personaje</span>
                      <span className="font-mono text-md-on-surface">
                        {Math.round(outputCfg.charScale * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.4}
                      max={2.4}
                      step={0.02}
                      value={outputCfg.charScale}
                      onChange={(e) => updateOutput({ charScale: Number(e.target.value) })}
                      className="studio-slider"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <div className="flex justify-between text-[11px] text-md-on-surface-variant tabular-nums">
                        <span>Posición X</span>
                        <span className="font-mono text-md-on-surface">
                          {Math.round(outputCfg.charOffsetX * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.01}
                        value={outputCfg.charOffsetX}
                        onChange={(e) => updateOutput({ charOffsetX: Number(e.target.value) })}
                        className="studio-slider"
                      />
                    </label>
                    <label className="block space-y-1">
                      <div className="flex justify-between text-[11px] text-md-on-surface-variant tabular-nums">
                        <span>Posición Y</span>
                        <span className="font-mono text-md-on-surface">
                          {Math.round(outputCfg.charOffsetY * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.01}
                        value={outputCfg.charOffsetY}
                        onChange={(e) => updateOutput({ charOffsetY: Number(e.target.value) })}
                        className="studio-slider"
                      />
                    </label>
                  </div>
                </div>

                {/* Fondo de Escena */}
                <div className="space-y-2.5 pt-3 border-t border-md-outline-variant">
                  <div className="text-xs font-medium text-md-on-surface">Fondo de Escena</div>
                  <div className="grid grid-cols-3 gap-1 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded">
                    {(
                      [
                        ['transparent', 'Transparente'],
                        ['color', 'Color sólido'],
                        ['image', 'Imagen'],
                      ] as Array<[SceneBackgroundMode, string]>
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => updateBackground({ mode })}
                        className={`py-1.5 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap transition-colors ${
                          bgCfg.mode === mode
                            ? 'bg-md-primary text-md-on-primary'
                            : 'text-md-on-surface-variant hover:text-md-on-surface'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {bgCfg.mode === 'transparent' && (
                    <div className="space-y-2 p-2.5 rounded border border-md-outline-variant bg-md-surface-lowest">
                      <div className="text-[11px] text-md-on-surface-variant">
                        PNG y WebM conservan canal alfa. Para exportar MP4 (sin alfa), elige el color de respaldo:
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={outputCfg.mp4FallbackColor}
                          onChange={(e) => updateOutput({ mp4FallbackColor: e.target.value })}
                          className="w-8 h-7 bg-transparent border border-md-outline-variant rounded cursor-pointer"
                        />
                        <span className="text-xs font-mono text-md-on-surface tabular-nums">
                          {outputCfg.mp4FallbackColor.toUpperCase()}
                        </span>
                        <div className="flex items-center gap-1 ml-auto">
                          {BG_COLOR_SWATCHES.slice(0, 5).map((sw) => (
                            <button
                              key={sw.hex}
                              type="button"
                              onClick={() => updateOutput({ mp4FallbackColor: sw.hex })}
                              title={sw.label}
                              className={`w-5 h-5 rounded border cursor-pointer ${
                                outputCfg.mp4FallbackColor.toLowerCase() === sw.hex.toLowerCase()
                                  ? 'border-md-primary scale-110'
                                  : 'border-md-outline'
                              }`}
                              style={{ backgroundColor: sw.hex }}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {bgCfg.mode === 'color' && (
                    <div className="space-y-2 p-2.5 rounded border border-md-outline-variant bg-md-surface-lowest">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {BG_COLOR_SWATCHES.map((sw) => (
                          <button
                            key={sw.hex}
                            type="button"
                            onClick={() => updateBackground({ color: sw.hex })}
                            className={`px-2 py-1 text-[10px] rounded border flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                              bgCfg.color.toLowerCase() === sw.hex.toLowerCase()
                                ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                                : 'border-md-outline-variant bg-md-surface-low text-md-on-surface hover:bg-md-surface-container'
                            }`}
                          >
                            <span
                              className="w-3 h-3 rounded-xs border border-md-outline shrink-0"
                              style={{ backgroundColor: sw.hex }}
                            />
                            {sw.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="color"
                          value={bgCfg.color}
                          onChange={(e) => updateBackground({ color: e.target.value })}
                          className="w-9 h-7 bg-transparent border border-md-outline-variant rounded cursor-pointer"
                        />
                        <span className="text-xs font-mono text-md-on-surface">{bgCfg.color}</span>
                      </div>
                    </div>
                  )}

                  {bgCfg.mode === 'image' && (
                    <div className="space-y-2.5 p-2.5 rounded border border-md-outline-variant bg-md-surface-lowest">
                      <div className="flex items-center gap-2">
                        <label className="flex-1 py-1.5 px-2.5 text-xs font-medium rounded border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap">
                          <Upload className="w-3.5 h-3.5 text-md-primary" />
                          {bgImageEl ? 'Cambiar imagen' : 'Subir imagen de fondo'}
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleUploadBgImage}
                            className="hidden"
                          />
                        </label>
                        {bgImageEl && (
                          <button
                            type="button"
                            onClick={handleClearBgImage}
                            className="p-1.5 rounded border border-red-600/35 dark:border-red-500/30 text-red-700 dark:text-red-300 hover:bg-red-500/15 cursor-pointer"
                            title="Quitar imagen"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {!bgImageEl && bgCfg.imageName && (
                        <div className="text-[11px] text-amber-700 dark:text-amber-300">
                          La escena recuerda "{bgCfg.imageName}". Vuelve a seleccionar el archivo para previsualizar y exportar.
                        </div>
                      )}

                      {bgImageEl && (
                        <>
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-md-on-surface-variant truncate">{bgCfg.imageName}</span>
                            <div className="flex items-center gap-1 shrink-0">
                              {(['cover', 'contain'] as const).map((fit) => (
                                <button
                                  key={fit}
                                  type="button"
                                  onClick={() => updateBackground({ imageFit: fit })}
                                  className={`px-2 py-0.5 rounded border cursor-pointer ${
                                    bgCfg.imageFit === fit
                                      ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                                      : 'border-md-outline-variant text-md-on-surface hover:bg-md-surface-container'
                                  }`}
                                >
                                  {fit === 'cover' ? 'Rellenar' : 'Ajustar'}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-3">
                            <label className="block space-y-1">
                              <div className="flex justify-between text-[11px] text-md-on-surface-variant tabular-nums">
                                <span>Opacidad</span>
                                <span className="font-mono text-md-on-surface">
                                  {Math.round(bgCfg.imageOpacity * 100)}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.1}
                                max={1}
                                step={0.05}
                                value={bgCfg.imageOpacity}
                                onChange={(e) =>
                                  updateBackground({ imageOpacity: Number(e.target.value) })
                                }
                                className="studio-slider"
                              />
                            </label>
                            <label className="block space-y-1">
                              <div className="flex justify-between text-[11px] text-md-on-surface-variant tabular-nums">
                                <span>Desenfoque</span>
                                <span className="font-mono text-md-on-surface">
                                  {bgCfg.imageBlurPx}px
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={24}
                                step={1}
                                value={bgCfg.imageBlurPx}
                                onChange={(e) =>
                                  updateBackground({ imageBlurPx: Number(e.target.value) })
                                }
                                className="studio-slider"
                              />
                            </label>
                          </div>

                          <label className="block space-y-1">
                            <div className="flex justify-between text-[11px] text-md-on-surface-variant tabular-nums">
                              <span>Zoom fondo</span>
                              <span className="font-mono text-md-on-surface">
                                {Math.round(bgCfg.imageScale * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.5}
                              max={2.4}
                              step={0.02}
                              value={bgCfg.imageScale}
                              onChange={(e) =>
                                updateBackground({ imageScale: Number(e.target.value) })
                              }
                              className="studio-slider"
                            />
                          </label>

                          <label className="block space-y-1">
                            <div className="flex justify-between text-[11px] text-md-on-surface-variant tabular-nums">
                              <span>Paralaje del fondo (global)</span>
                              <span className="font-mono text-md-on-surface">
                                {Math.round((bgCfg.parallaxStrength ?? 0) * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={1}
                              step={0.05}
                              value={bgCfg.parallaxStrength ?? 0}
                              onChange={(e) =>
                                updateBackground({ parallaxStrength: Number(e.target.value) })
                              }
                              className="studio-slider"
                            />
                          </label>

                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-md-on-surface-variant">
                              Color detrás (si Ajustar o opacidad &lt; 100%)
                            </span>
                            <input
                              type="color"
                              value={bgCfg.color}
                              onChange={(e) => updateBackground({ color: e.target.value })}
                              className="w-7 h-5 bg-transparent border border-md-outline-variant rounded cursor-pointer"
                            />
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              updateBackground({ imageScale: 1, imageOffsetX: 0, imageOffsetY: 0 })
                            }
                            className="text-[11px] text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                          >
                            Centrar imagen de fondo
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {inspectorTab === 'bloque' && bloqueSubTab === 'beat' && activeGestureBeat && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => stepGestureBeat(-1)}
                      className="p-1 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer shrink-0"
                      title="Actuación anterior"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <div className="text-xs font-medium text-md-on-surface tabular-nums truncate px-1">
                      {activeBaseGesture?.name} ({formatTimecode(activeGestureBeat.startSec)} –{' '}
                      {formatTimecode(activeGestureBeat.endSec)})
                    </div>
                    <button
                      type="button"
                      onClick={() => stepGestureBeat(1)}
                      className="p-1 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer shrink-0"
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
                        className="px-2.5 py-1 text-[11px] rounded border border-md-primary/45 bg-md-secondary-container hover:brightness-110 text-md-on-secondary-container flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        title="Editar esta actuación y su lenguaje corporal en el Estudio sin tocar poses ±1"
                      >
                        <Pencil className="w-3 h-3" />
                        Editar en Estudio
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => splitGestureBeatAtPlayhead()}
                      title="Dividir actuación en el cabezal (S)"
                      className="px-2.5 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Scissors className="w-3 h-3" />
                      Dividir aquí
                    </button>
                    <button
                      type="button"
                      onClick={() => duplicateGestureBeat(activeGestureBeat.id)}
                      title="Duplicar bloque de actuación (D)"
                      className="px-2 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Copy className="w-3 h-3" />
                      Duplicar
                    </button>
                    {scene.gestureBeats.length > 1 && (
                      <button
                        type="button"
                        onClick={() => deleteGestureBeat(activeGestureBeat.id)}
                        className="p-1.5 rounded border border-red-600/35 dark:border-red-500/30 text-red-700 dark:text-red-300 hover:bg-red-500/15 cursor-pointer"
                        title="Eliminar beat de actuación (Supr)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-2.5">
                  <div className="space-y-1">
                    <span className="text-[11px] text-md-on-surface-variant flex items-center gap-1">
                      <span>Postura Corporal Base (Actuación y Ficha)</span>
                      <InfoTip
                        title="Postura Corporal Base"
                        text="Combina la expresión facial del bloque con una postura completa de cuerpo y brazos guardada en Actuación y Ficha, sin tener que editar los brazos manualmente."
                      />
                    </span>
                    <select
                      value={activeGestureBeat.bodyPoseId ?? ''}
                      onChange={(e) =>
                        updateGestureBeat(activeGestureBeat.id, {
                          bodyPoseId: e.target.value || undefined,
                        })
                      }
                      className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
                    >
                      <option value="">Usar brazos propios de la actuación</option>
                      {resolveBodyPosesForRig(bundle.rigDefinition, bundle.capabilities).map((bp) => (
                        <option key={bp.id} value={bp.id}>
                          {bp.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="space-y-1">
                    <span className="text-[11px] text-md-on-surface-variant flex items-center gap-1">
                      <span>Ritmo del beat</span>
                      <InfoTip
                        title="Ritmo del bloque"
                        text="Anula temporalmente la cadencia general solo en este bloque: Golpe (1s) para impactos rápidos, Gesto (2s) para actuación normal o Reposo (3s) para pausas."
                      />
                    </span>
                    <select
                      value={activeGestureBeat.cadence ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value;
                        updateGestureBeat(activeGestureBeat.id, {
                          cadence: raw ? (Number(raw) as 1 | 2 | 3) : undefined,
                        });
                      }}
                      title="En estilo Limitada o Personalizada, ajusta la cadencia de cuerpo y cabeza para este tramo"
                      className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
                    >
                      <option value="">Auto (estilo)</option>
                      <option value="3">Reposo (3s)</option>
                      <option value="2">Gesto (2s)</option>
                      <option value="1">Golpe (1s)</option>
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="text-[11px] text-md-on-surface-variant flex items-center gap-1">
                      <span>Dinámica de entrada</span>
                      <InfoTip
                        title="Curva de transición"
                        text="Define cómo llega el personaje a esta pose al iniciar el bloque: suave, golpe seco (snap), con anticipación o con rebote elástico."
                      />
                    </span>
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
                      className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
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
                    <span className="text-[11px] text-md-on-surface-variant flex items-center gap-1">
                      <span>Mouth Chart</span>
                      <InfoTip
                        title="Mouth Chart (Al hablar)"
                        text="Familia emocional de fonemas A–H que se dibuja mientras el personaje está hablando (Neutral, Alegre, Enojado, Triste, etc.)."
                      />
                    </span>
                    <select
                      value={
                        activeGestureBeat.overrides?.mouthChart ??
                        activeBaseGesture?.patch.mouthChart ??
                        'Neutral'
                      }
                      onChange={(e) => {
                        const nextChart = e.target.value as MouthChartId;
                        const matchingRest = resolveMatchingRestMouthForChart(
                          nextChart,
                          bundle.capabilities,
                          activeGestureBeat.overrides?.restMouth ??
                            activeBaseGesture?.patch.restMouth
                        );
                        updateGestureBeat(activeGestureBeat.id, {
                          overrides: {
                            ...activeGestureBeat.overrides,
                            mouthChart: nextChart,
                            restMouth: matchingRest,
                          },
                        });
                      }}
                      className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
                    >
                      {bundle.capabilities.mouthCharts.map((mc) => (
                        <option key={mc} value={mc}>
                          {mc}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-md-on-surface-variant flex items-center gap-1">
                      <span>Ojos (Override)</span>
                      <InfoTip
                        title="Override de ambos ojos"
                        text="Aplica una variante rápida a ambos ojos a la vez solo en este tramo, o deja 'Según gesto base' para respetar la expresión original."
                      />
                    </span>
                    <select
                      value={activeGestureBeat.overrides?.eyeR ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        const nextOv = { ...activeGestureBeat.overrides };
                        if (!val) {
                          delete nextOv.eyeR;
                          delete nextOv.eyeL;
                        } else {
                          nextOv.eyeR = val;
                          nextOv.eyeL = val;
                        }
                        updateGestureBeat(activeGestureBeat.id, {
                          overrides: Object.keys(nextOv).length > 0 ? nextOv : undefined,
                        });
                      }}
                      className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
                    >
                      <option value="">Según gesto base</option>
                      {bundle.capabilities.eyeStates.map((es) => (
                        <option key={es} value={es}>
                          {es}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-md-on-surface-variant flex items-center gap-1">
                      <span>Boca Reposo (Mood)</span>
                      <InfoTip
                        title="Boca en Reposo"
                        text="Forma de la boca cuando el personaje está en silencio o en pausa entre frases. A diferencia de Mouth Chart, no se usa para vocales/consonantes."
                      />
                    </span>
                    <select
                      value={
                        activeGestureBeat.overrides?.restMouth ??
                        activeBaseGesture?.patch.restMouth ??
                        bundle.capabilities.restingMouths[0] ??
                        'Neutral'
                      }
                      onChange={(e) =>
                        updateGestureBeat(activeGestureBeat.id, {
                          overrides: {
                            ...activeGestureBeat.overrides,
                            restMouth: e.target.value,
                          },
                        })
                      }
                      className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
                    >
                      {(bundle.capabilities.restingMouths.length > 0
                        ? bundle.capabilities.restingMouths
                        : RIG_CONSTANTS.restingMouths
                      ).map((rm) => (
                        <option key={rm} value={rm}>
                          {formatMouthLabel(rm)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-md-on-surface-variant">Ojo Derecho</span>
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
                      className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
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
                    <span className="text-[11px] text-md-on-surface-variant">Ojo Izquierdo</span>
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
                      className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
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

                  {bundle.capabilities.hasBrows && (() => {
                    const browRyVal =
                      activeGestureBeat.overrides?.browRy ?? activeBaseGesture?.patch.browRy ?? 0;
                    const browLyVal =
                      activeGestureBeat.overrides?.browLy ?? activeBaseGesture?.patch.browLy ?? 0;
                    const browRrVal =
                      activeGestureBeat.overrides?.browRr ?? activeBaseGesture?.patch.browRr ?? 0;
                    const browLrVal =
                      activeGestureBeat.overrides?.browLr ?? activeBaseGesture?.patch.browLr ?? 0;
                    const isAsym = browRyVal !== browLyVal || browRrVal !== browLrVal;
                    const unlocked = sceneBrowsUnlocked || isAsym;

                    return (
                      <>
                        <label className="space-y-1">
                          <span className="text-[11px] text-md-on-surface-variant">Ceja Derecha</span>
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
                            className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
                          >
                            {bundle.capabilities.browStates.map((br) => (
                              <option key={br} value={br}>
                                {br}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="space-y-1">
                          <span className="text-[11px] text-md-on-surface-variant">Ceja Izquierda</span>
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
                            className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
                          >
                            {bundle.capabilities.browStates.map((br) => (
                              <option key={br} value={br}>
                                {br}
                              </option>
                            ))}
                          </select>
                        </label>

                        <div className="col-span-2 pt-1.5 border-t border-md-outline-variant/80 space-y-2">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="text-md-on-surface-variant">
                              {unlocked
                                ? 'Cejas independientes (altura y ángulo)'
                                : 'Altura y ángulo de cejas (vinculadas)'}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                if (unlocked) {
                                  setSceneBrowsUnlocked(false);
                                  updateGestureBeat(activeGestureBeat.id, {
                                    overrides: {
                                      ...activeGestureBeat.overrides,
                                      browLy: browRyVal,
                                      browLr: browRrVal,
                                    },
                                  });
                                } else {
                                  setSceneBrowsUnlocked(true);
                                }
                              }}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border cursor-pointer transition-colors ${
                                unlocked
                                  ? 'border-amber-600/40 dark:border-amber-500/40 bg-amber-500/12 text-amber-800 dark:text-amber-200 hover:bg-amber-500/20'
                                  : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-container'
                              }`}
                            >
                              {unlocked ? (
                                <>
                                  <Unlock className="w-3 h-3" />
                                  Separadas
                                </>
                              ) : (
                                <>
                                  <Lock className="w-3 h-3" />
                                  Vinculadas
                                </>
                              )}
                            </button>
                          </div>

                          {unlocked ? (
                            <div className="grid grid-cols-2 gap-2">
                              <label className="space-y-0.5">
                                <div className="flex justify-between text-[10px]">
                                  <span className="text-md-on-surface-variant">Altura Der</span>
                                  <span className="font-mono tabular-nums text-md-on-surface">{browRyVal}px</span>
                                </div>
                                <input
                                  type="range"
                                  min={-16}
                                  max={16}
                                  step={1}
                                  value={browRyVal}
                                  onChange={(e) =>
                                    updateGestureBeat(activeGestureBeat.id, {
                                      overrides: {
                                        ...activeGestureBeat.overrides,
                                        browRy: parseFloat(e.target.value),
                                      },
                                    })
                                  }
                                  className="studio-slider"
                                />
                              </label>
                              <label className="space-y-0.5">
                                <div className="flex justify-between text-[10px]">
                                  <span className="text-md-on-surface-variant">Altura Izq</span>
                                  <span className="font-mono tabular-nums text-md-on-surface">{browLyVal}px</span>
                                </div>
                                <input
                                  type="range"
                                  min={-16}
                                  max={16}
                                  step={1}
                                  value={browLyVal}
                                  onChange={(e) =>
                                    updateGestureBeat(activeGestureBeat.id, {
                                      overrides: {
                                        ...activeGestureBeat.overrides,
                                        browLy: parseFloat(e.target.value),
                                      },
                                    })
                                  }
                                  className="studio-slider"
                                />
                              </label>
                              <label className="space-y-0.5">
                                <div className="flex justify-between text-[10px]">
                                  <span className="text-md-on-surface-variant">Ángulo Der</span>
                                  <span className="font-mono tabular-nums text-md-on-surface">{browRrVal}°</span>
                                </div>
                                <input
                                  type="range"
                                  min={-28}
                                  max={28}
                                  step={1}
                                  value={browRrVal}
                                  onChange={(e) =>
                                    updateGestureBeat(activeGestureBeat.id, {
                                      overrides: {
                                        ...activeGestureBeat.overrides,
                                        browRr: parseFloat(e.target.value),
                                      },
                                    })
                                  }
                                  className="studio-slider"
                                />
                              </label>
                              <label className="space-y-0.5">
                                <div className="flex justify-between text-[10px]">
                                  <span className="text-md-on-surface-variant">Ángulo Izq</span>
                                  <span className="font-mono tabular-nums text-md-on-surface">{browLrVal}°</span>
                                </div>
                                <input
                                  type="range"
                                  min={-28}
                                  max={28}
                                  step={1}
                                  value={browLrVal}
                                  onChange={(e) =>
                                    updateGestureBeat(activeGestureBeat.id, {
                                      overrides: {
                                        ...activeGestureBeat.overrides,
                                        browLr: parseFloat(e.target.value),
                                      },
                                    })
                                  }
                                  className="studio-slider"
                                />
                              </label>
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-2">
                              <label className="space-y-0.5">
                                <div className="flex justify-between text-[10px]">
                                  <span className="text-md-on-surface-variant">Altura Der / Izq</span>
                                  <span className="font-mono tabular-nums text-md-on-surface">{browRyVal}px</span>
                                </div>
                                <input
                                  type="range"
                                  min={-16}
                                  max={16}
                                  step={1}
                                  value={browRyVal}
                                  onChange={(e) => {
                                    const v = parseFloat(e.target.value);
                                    updateGestureBeat(activeGestureBeat.id, {
                                      overrides: {
                                        ...activeGestureBeat.overrides,
                                        browRy: v,
                                        browLy: v,
                                      },
                                    });
                                  }}
                                  className="studio-slider"
                                />
                              </label>
                              <label className="space-y-0.5">
                                <div className="flex justify-between text-[10px]">
                                  <span className="text-md-on-surface-variant">Ángulo Der / Izq</span>
                                  <span className="font-mono tabular-nums text-md-on-surface">{browRrVal}°</span>
                                </div>
                                <input
                                  type="range"
                                  min={-28}
                                  max={28}
                                  step={1}
                                  value={browRrVal}
                                  onChange={(e) => {
                                    const v = parseFloat(e.target.value);
                                    updateGestureBeat(activeGestureBeat.id, {
                                      overrides: {
                                        ...activeGestureBeat.overrides,
                                        browRr: v,
                                        browLr: v,
                                      },
                                    });
                                  }}
                                  className="studio-slider"
                                />
                              </label>
                            </div>
                          )}
                        </div>
                      </>
                    );
                  })()}

                  <label className="space-y-1">
                    <span className="text-[11px] text-md-on-surface-variant">Brazo Derecho</span>
                    <select
                      value={
                        activeGestureBeat.overrides?.armR ??
                        activeBaseGesture?.patch.armR ??
                        bundle.capabilities.armPosesRight[0]?.id ??
                        ''
                      }
                      onChange={(e) =>
                        updateGestureBeat(activeGestureBeat.id, {
                          overrides: {
                            ...activeGestureBeat.overrides,
                            armR: e.target.value,
                          },
                        })
                      }
                      className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
                    >
                      {bundle.capabilities.armPosesRight.map((a) => {
                        const clean = formatArmPoseLabelClean(a);
                        const il = getArmPoseIntentLabel(a, bundle.rigDefinition);
                        return (
                          <option key={a.id} value={a.id}>
                            {il && !clean.toLowerCase().includes(il.toLowerCase())
                              ? `${clean} · [${il}]`
                              : clean}
                          </option>
                        );
                      })}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-md-on-surface-variant">Brazo Izquierdo</span>
                    <select
                      value={
                        activeGestureBeat.overrides?.armL ??
                        activeBaseGesture?.patch.armL ??
                        bundle.capabilities.armPosesLeft[0]?.id ??
                        ''
                      }
                      onChange={(e) =>
                        updateGestureBeat(activeGestureBeat.id, {
                          overrides: {
                            ...activeGestureBeat.overrides,
                            armL: e.target.value,
                          },
                        })
                      }
                      className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
                    >
                      {bundle.capabilities.armPosesLeft.map((a) => {
                        const clean = formatArmPoseLabelClean(a);
                        const il = getArmPoseIntentLabel(a, bundle.rigDefinition);
                        return (
                          <option key={a.id} value={a.id}>
                            {il && !clean.toLowerCase().includes(il.toLowerCase())
                              ? `${clean} · [${il}]`
                              : clean}
                          </option>
                        );
                      })}
                    </select>
                  </label>

                  {(() => {
                    const reqIntentR =
                      activeBaseGesture?.patch.armIntentR ??
                      inferArmIntentFromCode(activeGestureBeat.overrides?.armR ?? activeBaseGesture?.patch.armR);
                    const reqIntentL =
                      activeBaseGesture?.patch.armIntentL ??
                      inferArmIntentFromCode(activeGestureBeat.overrides?.armL ?? activeBaseGesture?.patch.armL);
                    const warnings: string[] = [];
                    const warningView = activeViewBeat?.ang ?? bundle.capabilities.detectedViews?.[0];
                    if (reqIntentR) {
                      const res = resolveArmPoseForIntentWithFallback(
                        bundle.capabilities,
                        'Right',
                        reqIntentR,
                        warningView
                      );
                      if (res.usedFallback && res.warning) warnings.push(res.warning);
                    }
                    if (reqIntentL) {
                      const res = resolveArmPoseForIntentWithFallback(
                        bundle.capabilities,
                        'Left',
                        reqIntentL,
                        warningView
                      );
                      if (res.usedFallback && res.warning) warnings.push(res.warning);
                    }
                    if (warnings.length === 0) return null;
                    return (
                      <div className="col-span-2 px-2 py-1 rounded border border-amber-600/35 dark:border-amber-500/30 bg-amber-500/12 text-[10px] text-amber-800 dark:text-amber-200">
                        {warnings.join(' · ')}
                      </div>
                    );
                  })()}

                  {/* Gaze (gx/gy), Camera Contact, Pupils, Tears & Reactions */}
                  {(() => {
                    const gxVal =
                      activeGestureBeat.overrides?.gx ?? activeBaseGesture?.patch.gx ?? 0;
                    const gyVal =
                      activeGestureBeat.overrides?.gy ?? activeBaseGesture?.patch.gy ?? 0;
                    const pupRVal =
                      activeGestureBeat.overrides?.pupR ??
                      activeBaseGesture?.patch.pupR ??
                      'auto';
                    const pupLVal =
                      activeGestureBeat.overrides?.pupL ??
                      activeBaseGesture?.patch.pupL ??
                      'auto';
                    const tearsVal: TearLevel =
                      activeGestureBeat.overrides?.tears ??
                      activeBaseGesture?.patch.tears ??
                      'none';
                    const effectiveReactions =
                      activeGestureBeat.overrides?.reactions ??
                      activeBaseGesture?.patch.reactions ??
                      {};

                    const pupilChoices: Array<[PupilChoice, string]> = (() => {
                      const base: Array<[PupilChoice, string]> = [['auto', 'Propia del párpado']];
                      const seen = new Set<string>(['auto']);
                      const discovered = bundle.capabilities.pupilTypes ?? [];
                      for (const p of discovered) {
                        if (!seen.has(p)) {
                          seen.add(p);
                          base.push([p, p]);
                        }
                      }
                      if (
                        discovered.length === 0 ||
                        bundle.rigDefinition.rigMode === 'aren_legacy'
                      ) {
                        for (const [val, lbl] of RIG_CONSTANTS.pupilOptions) {
                          if (!seen.has(val)) {
                            seen.add(val);
                            base.push([val, lbl]);
                          }
                        }
                      }
                      return base;
                    })();

                    const REACTION_LABEL_MAP: Record<ReactionFlag, string> = {
                      blush: 'Rubor (Blush)',
                      foreheadShadow: 'Sombra Frente',
                      sweatDrop: 'Gota Sudor',
                      angerVein: 'Vena Enojo',
                    };

                    return (
                      <div className="col-span-2 pt-2 border-t border-md-outline-variant/80 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-md-on-surface">
                            Mirada, Pupilas y Lágrimas
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateGestureBeat(activeGestureBeat.id, {
                                overrides: {
                                  ...activeGestureBeat.overrides,
                                  gx: 0,
                                  gy: 0,
                                },
                              })
                            }
                            className={`px-2 py-0.5 text-[10px] rounded border cursor-pointer whitespace-nowrap transition-colors ${
                              gxVal === 0 && gyVal === 0
                                ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                                : 'border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface'
                            }`}
                          >
                            Mirar a cámara (0,0)
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <label className="space-y-1">
                            <div className="flex justify-between text-[11px]">
                              <span className="text-md-on-surface-variant">Mirada X</span>
                              <span className="font-mono tabular-nums text-md-on-surface">
                                {gxVal}px
                              </span>
                            </div>
                            <input
                              type="range"
                              min={-14}
                              max={14}
                              step={1}
                              value={gxVal}
                              onChange={(e) =>
                                updateGestureBeat(activeGestureBeat.id, {
                                  overrides: {
                                    ...activeGestureBeat.overrides,
                                    gx: parseFloat(e.target.value),
                                  },
                                })
                              }
                              className="studio-slider"
                            />
                          </label>

                          <label className="space-y-1">
                            <div className="flex justify-between text-[11px]">
                              <span className="text-md-on-surface-variant">Mirada Y</span>
                              <span className="font-mono tabular-nums text-md-on-surface">
                                {gyVal}px
                              </span>
                            </div>
                            <input
                              type="range"
                              min={-10}
                              max={10}
                              step={1}
                              value={gyVal}
                              onChange={(e) =>
                                updateGestureBeat(activeGestureBeat.id, {
                                  overrides: {
                                    ...activeGestureBeat.overrides,
                                    gy: parseFloat(e.target.value),
                                  },
                                })
                              }
                              className="studio-slider"
                            />
                          </label>

                          <label className="space-y-1">
                            <span className="text-[11px] text-md-on-surface-variant">Pupila Der</span>
                            <select
                              value={pupRVal}
                              onChange={(e) =>
                                updateGestureBeat(activeGestureBeat.id, {
                                  overrides: {
                                    ...activeGestureBeat.overrides,
                                    pupR: e.target.value as PupilChoice,
                                  },
                                })
                              }
                              className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
                            >
                              {pupilChoices.map(([v, lbl]) => (
                                <option key={v} value={v}>
                                  {lbl}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="space-y-1">
                            <span className="text-[11px] text-md-on-surface-variant">Pupila Izq</span>
                            <select
                              value={pupLVal}
                              onChange={(e) =>
                                updateGestureBeat(activeGestureBeat.id, {
                                  overrides: {
                                    ...activeGestureBeat.overrides,
                                    pupL: e.target.value as PupilChoice,
                                  },
                                })
                              }
                              className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
                            >
                              {pupilChoices.map(([v, lbl]) => (
                                <option key={v} value={v}>
                                  {lbl}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>

                        <div className="space-y-1">
                          <span className="text-[11px] text-md-on-surface-variant">Lágrimas</span>
                          <div className="grid grid-cols-3 gap-1 p-1 bg-md-surface-lowest border border-md-outline-variant rounded-md">
                            {(
                              [
                                ['none', 'Sin lágrimas'],
                                ['small', 'Small-Tears'],
                                ['big', 'Tears'],
                              ] as const
                            ).map(([lvl, lbl]) => (
                              <button
                                key={lvl}
                                type="button"
                                onClick={() =>
                                  updateGestureBeat(activeGestureBeat.id, {
                                    overrides: {
                                      ...activeGestureBeat.overrides,
                                      tears: lvl,
                                    },
                                  })
                                }
                                className={`py-1 text-[11px] rounded cursor-pointer transition-colors ${
                                  tearsVal === lvl
                                    ? 'bg-md-primary text-md-on-primary'
                                    : 'text-md-on-surface-variant hover:text-md-on-surface'
                                }`}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>

                        {bundle.capabilities.reactions.length > 0 && (
                          <div className="space-y-1">
                            <span className="text-[11px] text-md-on-surface-variant">
                              Reacciones Faciales
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {bundle.capabilities.reactions.map((flag) => {
                                const active = Boolean(effectiveReactions[flag]);
                                return (
                                  <button
                                    key={flag}
                                    type="button"
                                    onClick={() =>
                                      updateGestureBeat(activeGestureBeat.id, {
                                        overrides: {
                                          ...activeGestureBeat.overrides,
                                          reactions: {
                                            ...effectiveReactions,
                                            [flag]: !active,
                                          },
                                        },
                                      })
                                    }
                                    className={`px-2 py-1 text-[11px] rounded border cursor-pointer transition-colors ${
                                      active
                                        ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                                        : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-container'
                                    }`}
                                  >
                                    {REACTION_LABEL_MAP[flag]}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Phoneme Overrides for Active / Selected Word */}
                <div className="pt-2 border-t border-md-outline-variant space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-md-on-surface-variant">
                      Bocas de la palabra:{' '}
                      <strong className="text-md-on-surface">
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
                            className="px-2 py-1 rounded border border-md-outline-variant bg-md-surface-lowest flex items-center gap-1.5"
                          >
                            <span className="text-[11px] text-md-on-surface-variant">{ph.txt}</span>
                            <select
                              value={eff}
                              onChange={(e) =>
                                handleOverridePhoneme(
                                  ph.id,
                                  e.target.value as MouthLetter | 'X'
                                )
                              }
                              className="text-xs font-mono bg-transparent text-amber-700 dark:text-amber-300 cursor-pointer focus:outline-none"
                            >
                              {[
                                ...(bundle.capabilities.mouthLetters.length > 0
                                  ? bundle.capabilities.mouthLetters
                                  : RIG_CONSTANTS.letters),
                                'X',
                              ].map((lt) => (
                                <option key={lt} value={lt} className="bg-md-surface-low text-md-on-surface">
                                  {lt}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-[11px] text-md-on-surface-variant/80">
                      Selecciona una palabra en el guion inferior para editar sus fonemas A–H.
                    </div>
                  )}
                </div>
              </div>
            )}

            {inspectorTab === 'ai' && (
              <div className="space-y-3">{renderAiDirectorContent()}</div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Interactive Transcript + Multi-Track Timeline */}
      <div className="bg-md-surface-low border border-md-outline-variant rounded-xl p-4 space-y-3">
        {/* Clickable Transcript Ribbon */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-medium text-md-on-surface">
              Guion Sincronizado (clic para saltar y editar boca)
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={splitViewBeatAtPlayhead}
                title="Dividir vista en el cabezal"
                className="px-2 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Scissors className="w-3 h-3" />
                Dividir vista
              </button>
              <button
                type="button"
                onClick={() => splitGestureBeatAtPlayhead()}
                title="Dividir actuación en el cabezal"
                className="px-2 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Scissors className="w-3 h-3" />
                Dividir gesto
              </button>
              <button
                type="button"
                onClick={handleDuplicateSelected}
                title="Duplicar elemento seleccionado (D)"
                className="px-2 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Copy className="w-3 h-3" />
                Duplicar
              </button>
              <button
                type="button"
                onClick={() => handleAddAccentAtPlayhead('squash_pop')}
                title="Añade un estiramiento y rebote elástico (Squash & Stretch) en el cabezal"
                className="px-2 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                + Squash Pop
              </button>
              <button
                type="button"
                onClick={() => handleAddAccentAtPlayhead('impact_bw')}
                title="Flash de impacto en blanco y negro de alto contraste en el cabezal"
                className="px-2 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer whitespace-nowrap"
              >
                + Impacto B/N
              </button>
              <button
                type="button"
                onClick={() => handleAddAccentAtPlayhead('cam_shake')}
                title="Vibración suave de cámara en el punto del cabezal"
                className="px-2 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer whitespace-nowrap"
              >
                + Sacudida
              </button>
              <button
                type="button"
                onClick={() => handleAddAccentAtPlayhead('cam_shake_heavy')}
                title="Sacudida intensa de cámara ideal para golpes o gritos"
                className="px-2 py-1 text-[11px] rounded border border-rose-600/40 dark:border-rose-500/40 bg-rose-500/12 hover:bg-rose-500/20 text-rose-800 dark:text-rose-200 cursor-pointer whitespace-nowrap"
              >
                + Golpe fuerte
              </button>
              <button
                type="button"
                onClick={() => handleAddAccentAtPlayhead('jump_pop')}
                title="Pequeño salto vertical con rebote en el punto del cabezal"
                className="px-2 py-1 text-[11px] rounded border border-emerald-600/40 dark:border-emerald-500/40 bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 cursor-pointer whitespace-nowrap"
              >
                + Salto
              </button>
              <button
                type="button"
                onClick={() => handleAddAccentAtPlayhead('cam_zoom_pop')}
                title="Acercamiento rápido (punch-in) de cámara para enfatizar una palabra"
                className="px-2 py-1 text-[11px] rounded border border-cyan-600/40 dark:border-cyan-500/40 bg-cyan-500/12 hover:bg-cyan-500/20 text-cyan-800 dark:text-cyan-200 cursor-pointer whitespace-nowrap"
              >
                + Zoom golpe
              </button>
              <button
                type="button"
                onClick={() => handleAddAccentAtPlayhead('blink')}
                title="Inserta un parpadeo natural (con posible variante cerrada) en el cabezal"
                className="px-2 py-1 text-[11px] rounded border border-sky-600/40 dark:border-sky-500/40 bg-sky-500/12 hover:bg-sky-500/20 text-sky-800 dark:text-sky-200 cursor-pointer whitespace-nowrap"
              >
                + Parpadeo
              </button>
              {supportedAnimatedGestures.length > 0 && (
                <select
                  aria-label="Añadir gesto animado en el cabezal"
                  title="Dispara un gesto animado de fotograma clave del Taller en el punto actual"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) handleAddAnimatedGestureAtPlayhead(e.target.value);
                  }}
                  className="px-2 py-1 text-[11px] rounded border border-violet-600/40 dark:border-violet-500/45 bg-violet-500/12 hover:bg-violet-500/20 text-violet-800 dark:text-violet-100 cursor-pointer whitespace-nowrap focus:outline-none focus:border-md-primary"
                >
                  <option value="" className="bg-md-surface-low text-md-on-surface">
                    + Acción (Taller)…
                  </option>
                  {supportedAnimatedGestures.map((ag) => (
                    <option key={ag.id} value={ag.id} className="bg-md-surface-low text-md-on-surface">
                      {ag.name} ({getAnimatedGestureDurationSec(ag).toFixed(2)}s)
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="max-h-24 overflow-y-auto studio-scroll p-2.5 rounded border border-md-outline-variant bg-md-surface-lowest flex flex-wrap gap-1.5 text-xs">
            {!scene.transcript ? (
              <span className="text-md-on-surface-variant">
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
                        ? 'italic text-md-on-surface-variant border border-md-outline-variant/60'
                        : isNow
                          ? 'bg-md-primary text-md-on-primary font-medium'
                          : isSelected
                            ? 'bg-md-secondary-container text-md-on-secondary-container font-medium'
                            : 'text-md-on-surface hover:bg-md-surface-container'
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
            className="relative rounded border border-md-outline-variant bg-md-surface-lowest p-2 space-y-2 cursor-pointer overflow-hidden"
          >
            {/* Playhead line */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-red-500 dark:bg-red-400 z-20 pointer-events-none"
              style={{
                left: `${Math.min(100, Math.max(0, (timeSec / Math.max(0.1, scene.durationSec)) * 100))}%`,
              }}
            />

            {/* Waveform Envelope */}
            <div className="h-9 flex items-center gap-px">
              {waveformBars.map((v, i) => (
                <div
                  key={i}
                  className="flex-1 bg-md-primary/45 rounded-xs"
                  style={{ height: `${Math.max(10, Math.round(v * 100))}%` }}
                />
              ))}
            </div>

            {/* Track 1: Vistas (Exclusive View Track) */}
            <div className="space-y-0.5">
              <div className="text-[10px] text-md-on-surface-variant font-medium">
                Pista 1 · Vistas y Transiciones (independientes de los gestos)
              </div>
              <div className="relative h-7 bg-md-surface-container/60 border border-md-outline-variant/60 rounded overflow-hidden">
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
                        setInspectorTab('bloque');
                        setBloqueSubTab('view');
                        seekTo(vb.startSec);
                      }}
                      style={{ left: `${leftPct}%`, width: `${Math.max(2, widthPct)}%` }}
                      className={`absolute top-0.5 bottom-0.5 px-2 text-left text-[11px] rounded border truncate cursor-pointer ${
                        selected
                          ? 'border-sky-600/50 dark:border-sky-400 bg-sky-500/20 text-sky-900 dark:text-sky-100 font-medium'
                          : 'border-md-outline-variant bg-md-surface-low text-md-on-surface hover:bg-md-surface-high'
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
              <div className="text-[10px] text-md-on-surface-variant font-medium">
                Pista 2 · Actuaciones y Gestos (se adaptan a cualquier vista)
              </div>
              <div className="relative h-7 bg-md-surface-container/60 border border-md-outline-variant/60 rounded overflow-hidden">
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
                        setInspectorTab('bloque');
                        setBloqueSubTab('beat');
                        seekTo(gb.startSec);
                      }}
                      style={{ left: `${leftPct}%`, width: `${Math.max(2, widthPct)}%` }}
                      className={`absolute top-0.5 bottom-0.5 px-2 text-left text-[11px] rounded border truncate cursor-pointer ${
                        selected
                          ? 'border-amber-600/50 dark:border-amber-400 bg-amber-500/20 text-amber-900 dark:text-amber-100 font-medium'
                          : 'border-md-outline-variant bg-md-surface-low text-md-on-surface hover:bg-md-surface-high'
                      }`}
                    >
                      {g?.name ?? gb.gestureId}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Track 3: Unified Actions & Accents (Blinks, Squash, Impact, Animated Gestures) */}
            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-[10px] text-md-on-surface-variant font-medium">
                <span>Pista 3 · Acciones y Acentos (clic en acción para editar tiempo o repeticiones)</span>
                <span className="text-md-on-surface-variant/80">
                  {scene.accents.filter((a) => a.kind === 'animated_gesture').length} acciones
                </span>
              </div>
              <div className="relative h-6 bg-md-surface-container/60 border border-md-outline-variant/60 rounded overflow-hidden">
                {scene.accents.map((ac) => {
                  const leftPct = (ac.timeSec / scene.durationSec) * 100;
                  if (ac.kind === 'animated_gesture') {
                    const widthPct = Math.max(
                      1.8,
                      (ac.durationSec / Math.max(0.1, scene.durationSec)) * 100
                    );
                    const preset = effectiveAllAnimatedGestures.find(
                      (p) => p.id === ac.gesturePresetId
                    );
                    const auditIssue = animatedGestureAudit.find(
                      (iss) => iss.accentId === ac.id
                    );
                    const baseLabel = preset?.name ?? ac.gesturePresetId ?? 'Acción';
                    const label = auditIssue
                      ? auditIssue.reason === 'missing'
                        ? `⚠ Falta: ${baseLabel}`
                        : `⚠ Incomp.: ${baseLabel}`
                      : baseLabel;
                    const isSelected = selectedAccentId === ac.id;
                    return (
                      <button
                        key={ac.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedAccentId(ac.id);
                          seekTo(ac.timeSec);
                        }}
                        title={
                          auditIssue
                            ? `${auditIssue.reason === 'missing' ? 'Gesto animado no encontrado' : 'Incompatible con este rig'}: ${baseLabel} (${ac.timeSec.toFixed(2)}s)`
                            : `${baseLabel} (${ac.timeSec.toFixed(2)}s · ${ac.durationSec.toFixed(2)}s · ${ac.repeatCount ?? 1}x) — clic para editar`
                        }
                        style={{ left: `${leftPct}%`, width: `${Math.min(widthPct, 100 - leftPct)}%` }}
                        className={`absolute top-0.5 bottom-0.5 px-1 rounded text-[9px] font-medium text-white truncate flex items-center gap-0.5 cursor-pointer transition-colors border ${
                          auditIssue
                            ? isSelected
                              ? 'bg-amber-600 border-amber-200 ring-1 ring-amber-300'
                              : 'bg-amber-700/90 hover:bg-amber-600 border-amber-300/70'
                            : isSelected
                              ? 'bg-violet-600 border-violet-200 ring-1 ring-violet-300'
                              : 'bg-violet-600/85 hover:bg-violet-500 border-violet-300/40'
                        }`}
                      >
                        {auditIssue && <AlertTriangle className="w-2.5 h-2.5 shrink-0" />}
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  }
                  const color =
                    ac.kind === 'impact_bw'
                      ? 'bg-rose-500 dark:bg-rose-400'
                      : ac.kind === 'cam_shake_heavy'
                        ? 'bg-red-500'
                        : ac.kind === 'cam_shake'
                          ? 'bg-orange-500 dark:bg-orange-400'
                          : ac.kind === 'jump_pop'
                            ? 'bg-emerald-500 dark:bg-emerald-400'
                            : ac.kind === 'cam_zoom_pop'
                              ? 'bg-cyan-500 dark:bg-cyan-400'
                              : ac.kind === 'squash_pop'
                                ? 'bg-amber-500 dark:bg-amber-400'
                                : ac.kind === 'head_bob'
                                  ? 'bg-teal-500 dark:bg-teal-400'
                                  : 'bg-sky-500 dark:bg-sky-400';
                  const isSelected = selectedAccentId === ac.id;
                  const accentLabelMap: Record<string, string> = {
                    cam_shake: 'Sacudida de cámara',
                    cam_shake_heavy: 'Golpe fuerte',
                    impact_bw: 'Impacto B/N',
                    cam_zoom_pop: 'Zoom golpe',
                    jump_pop: 'Salto',
                    squash_pop: 'Squash Pop',
                    head_bob: 'Cabeceo',
                  };
                  const accentTitle =
                    ac.kind === 'blink'
                      ? `Parpadeo (${ac.timeSec.toFixed(2)}s · ${ac.blinkEyeState || 'Automático'}) — clic para editar`
                      : `${accentLabelMap[ac.kind] || ac.kind} (${ac.timeSec.toFixed(2)}s · ${ac.durationSec.toFixed(2)}s) — clic para editar`;
                  if (ac.kind === 'blink') {
                    return (
                      <button
                        key={ac.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedAccentId(ac.id);
                          seekTo(ac.timeSec);
                        }}
                        title={accentTitle}
                        style={{ left: `${leftPct}%` }}
                        className={`absolute top-0.5 bottom-0.5 w-2 -ml-0.5 rounded-sm cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-sky-400 ring-1 ring-md-on-surface'
                            : 'bg-sky-500/90 dark:bg-sky-400/90 hover:bg-sky-400'
                        }`}
                      />
                    );
                  }
                  const widthPct = Math.max(
                    1.2,
                    (ac.durationSec / Math.max(0.1, scene.durationSec)) * 100
                  );
                  return (
                    <button
                      key={ac.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedAccentId(ac.id);
                        seekTo(ac.timeSec);
                      }}
                      title={accentTitle}
                      style={{ left: `${leftPct}%`, width: `${Math.min(widthPct, 100 - leftPct)}%` }}
                      className={`absolute top-0.5 bottom-0.5 rounded-sm cursor-pointer transition-colors ${color} ${
                        isSelected ? 'ring-1 ring-md-on-surface brightness-110' : 'opacity-90 hover:opacity-100'
                      }`}
                    />
                  );
                })}
              </div>
              {(() => {
                const selectedAccent = selectedAccentId
                  ? scene.accents.find((a) => a.id === selectedAccentId)
                  : undefined;
                if (!selectedAccent) return null;

                if (selectedAccent.kind !== 'animated_gesture' && selectedAccent.kind !== 'blink') {
                  const accentNames: Record<string, string> = {
                    cam_shake: 'Sacudida de cámara',
                    cam_shake_heavy: 'Golpe fuerte / Explosión',
                    impact_bw: 'Impacto B/N',
                    cam_zoom_pop: 'Zoom de golpe',
                    jump_pop: 'Salto',
                    squash_pop: 'Squash Pop',
                    head_bob: 'Cabeceo',
                  };
                  return (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="mt-1.5 px-2.5 py-1.5 rounded border border-md-outline bg-md-surface-low flex flex-wrap items-center justify-between gap-2 text-[11px]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-medium text-md-on-surface">
                          {accentNames[selectedAccent.kind] || selectedAccent.kind}
                        </span>
                        <span className="font-mono tabular-nums text-[10px] text-md-on-surface-variant">
                          {selectedAccent.timeSec.toFixed(2)}s
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-1 text-[10px] text-md-on-surface-variant">
                          Inicio (s)
                          <input
                            type="number"
                            min={0}
                            max={Number(scene.durationSec.toFixed(2))}
                            step={0.04}
                            value={selectedAccent.timeSec}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              if (Number.isFinite(val)) {
                                handleUpdateAccent(selectedAccent.id, { timeSec: val });
                                seekTo(Math.max(0, Math.min(scene.durationSec, val)));
                              }
                            }}
                            className="w-16 px-1.5 py-0.5 rounded border border-md-outline-variant bg-md-surface-lowest text-md-on-surface font-mono tabular-nums focus:outline-none focus:border-md-primary"
                          />
                        </label>
                        <label className="flex items-center gap-1 text-[10px] text-md-on-surface-variant">
                          Duración (s)
                          <input
                            type="number"
                            min={0.08}
                            max={2.0}
                            step={0.04}
                            value={selectedAccent.durationSec}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              if (Number.isFinite(val)) {
                                handleUpdateAccent(selectedAccent.id, { durationSec: val });
                              }
                            }}
                            className="w-16 px-1.5 py-0.5 rounded border border-md-outline-variant bg-md-surface-lowest text-md-on-surface font-mono tabular-nums focus:outline-none focus:border-md-primary"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => handleDuplicateAccent(selectedAccent.id)}
                          className="px-2 py-0.5 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface flex items-center gap-1 cursor-pointer"
                          title="Duplicar marcador (D)"
                        >
                          <Copy className="w-3 h-3" />
                          Duplicar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAccent(selectedAccent.id)}
                          className="px-2 py-0.5 rounded border border-rose-600/40 dark:border-rose-500/40 bg-rose-500/12 hover:bg-rose-500/25 text-rose-800 dark:text-rose-200 flex items-center gap-1 cursor-pointer"
                          title="Eliminar marcador (Supr)"
                        >
                          <Trash2 className="w-3 h-3" />
                          Quitar
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedAccentId(null)}
                          className="p-0.5 text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                          title="Cerrar editor"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                }

                if (selectedAccent.kind === 'blink') {
                  const closedChoices =
                    bundle.capabilities.closedEyeStates.length > 0
                      ? bundle.capabilities.closedEyeStates
                      : ['Closed', 'Tight-Closed', 'Softly-Closed'];
                  return (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="mt-1.5 px-2.5 py-1.5 rounded border border-sky-600/40 dark:border-sky-500/40 bg-md-surface-low flex flex-wrap items-center justify-between gap-2 text-[11px]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-medium text-sky-800 dark:text-sky-200">Parpadeo expresivo</span>
                        <span className="font-mono tabular-nums text-[10px] text-md-on-surface-variant">
                          {selectedAccent.timeSec.toFixed(2)}s
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-1.5 text-[10px] text-md-on-surface-variant">
                          Ojo cerrado
                          <select
                            value={selectedAccent.blinkEyeState ?? ''}
                            onChange={(e) =>
                              handleUpdateAccent(selectedAccent.id, {
                                blinkEyeState: e.target.value
                                  ? (e.target.value as EyeState)
                                  : null,
                              })
                            }
                            className="px-2 py-0.5 rounded border border-md-outline-variant bg-md-surface-lowest text-md-on-surface text-[11px] focus:outline-none focus:border-md-primary"
                          >
                            <option value="">Automático según beat</option>
                            {closedChoices.map((cs) => (
                              <option key={cs} value={cs}>
                                {cs}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex items-center gap-1 text-[10px] text-md-on-surface-variant">
                          Inicio (s)
                          <input
                            type="number"
                            min={0}
                            max={Number(scene.durationSec.toFixed(2))}
                            step={0.04}
                            value={selectedAccent.timeSec}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              if (Number.isFinite(val)) {
                                handleUpdateAccent(selectedAccent.id, { timeSec: val });
                                seekTo(Math.max(0, Math.min(scene.durationSec, val)));
                              }
                            }}
                            className="w-16 px-1.5 py-0.5 rounded border border-md-outline-variant bg-md-surface-lowest text-md-on-surface font-mono tabular-nums focus:outline-none focus:border-md-primary"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => handleDuplicateAccent(selectedAccent.id)}
                          className="px-2 py-0.5 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface flex items-center gap-1 cursor-pointer"
                          title="Duplicar marcador (D)"
                        >
                          <Copy className="w-3 h-3" />
                          Duplicar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAccent(selectedAccent.id)}
                          className="px-2 py-0.5 rounded border border-rose-600/40 dark:border-rose-500/40 bg-rose-500/12 hover:bg-rose-500/25 text-rose-800 dark:text-rose-200 flex items-center gap-1 cursor-pointer"
                          title="Eliminar parpadeo (Supr)"
                        >
                          <Trash2 className="w-3 h-3" />
                          Quitar
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedAccentId(null)}
                          className="p-0.5 text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                          title="Cerrar editor"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                }

                const selectedPreset = effectiveAllAnimatedGestures.find(
                  (p) => p.id === selectedAccent.gesturePresetId
                );
                return (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="mt-1.5 px-2.5 py-1.5 rounded border border-violet-600/40 dark:border-violet-500/40 bg-md-surface-low flex flex-wrap items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-medium text-violet-800 dark:text-violet-200 truncate">
                        {selectedPreset?.name ?? selectedAccent.gesturePresetId}
                      </span>
                      <span className="font-mono tabular-nums text-[10px] text-md-on-surface-variant">
                        Duración {selectedAccent.durationSec.toFixed(2)}s
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1 text-[10px] text-md-on-surface-variant">
                        Inicio (s)
                        <input
                          type="number"
                          min={0}
                          max={Number(scene.durationSec.toFixed(2))}
                          step={0.04}
                          value={selectedAccent.timeSec}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (Number.isFinite(val)) {
                              handleUpdateAccent(selectedAccent.id, { timeSec: val });
                              seekTo(Math.max(0, Math.min(scene.durationSec, val)));
                            }
                          }}
                          className="w-16 px-1.5 py-0.5 rounded border border-md-outline-variant bg-md-surface-lowest text-md-on-surface font-mono tabular-nums focus:outline-none focus:border-md-primary"
                        />
                      </label>
                      <label className="flex items-center gap-1 text-[10px] text-md-on-surface-variant">
                        Repeticiones
                        <input
                          type="number"
                          min={1}
                          max={6}
                          step={1}
                          value={selectedAccent.repeatCount ?? 1}
                          onChange={(e) => {
                            const reps = parseInt(e.target.value, 10);
                            if (Number.isFinite(reps)) {
                              handleUpdateAccent(selectedAccent.id, { repeatCount: reps });
                            }
                          }}
                          className="w-12 px-1.5 py-0.5 rounded border border-md-outline-variant bg-md-surface-lowest text-md-on-surface font-mono tabular-nums focus:outline-none focus:border-md-primary"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => handleDuplicateAccent(selectedAccent.id)}
                        className="px-2 py-0.5 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface flex items-center gap-1 cursor-pointer"
                        title="Duplicar marcador (D)"
                      >
                        <Copy className="w-3 h-3" />
                        Duplicar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteAccent(selectedAccent.id)}
                        className="px-2 py-0.5 rounded border border-rose-600/40 dark:border-rose-500/40 bg-rose-500/12 hover:bg-rose-500/25 text-rose-800 dark:text-rose-200 flex items-center gap-1 cursor-pointer"
                        title="Eliminar marcador de acción (Supr)"
                      >
                        <Trash2 className="w-3 h-3" />
                        Quitar
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedAccentId(null)}
                        className="p-0.5 text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                        title="Cerrar editor"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Floating Ergonomic Toolbar */}
      <div className="block sm:hidden fixed bottom-3 left-3 right-3 z-30 p-2 rounded-xl border border-md-outline bg-md-surface-high/95 backdrop-blur shadow-2xl flex items-center justify-around gap-1.5">
        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          className={`flex-1 py-2 px-3 text-xs font-medium rounded-lg flex items-center justify-center gap-1 cursor-pointer ${
            playing ? 'bg-amber-600 text-white' : 'bg-md-primary text-md-on-primary'
          }`}
        >
          {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          {playing ? 'Pausa' : 'Play'}
        </button>
        <button
          type="button"
          onClick={handleUndoScene}
          disabled={sceneHistory.past.length === 0}
          className="p-2.5 rounded-lg border border-md-outline-variant bg-md-surface-low disabled:opacity-35 text-md-on-surface cursor-pointer flex items-center justify-center"
          title="Deshacer"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleRedoScene}
          disabled={sceneHistory.future.length === 0}
          className="p-2.5 rounded-lg border border-md-outline-variant bg-md-surface-low disabled:opacity-35 text-md-on-surface cursor-pointer flex items-center justify-center"
          title="Rehacer"
        >
          <Redo2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleSplitSelectedAtPlayhead}
          className="p-2.5 rounded-lg border border-md-outline-variant bg-md-surface-low text-md-on-surface cursor-pointer flex items-center justify-center"
          title="Dividir en cabezal"
        >
          <Scissors className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleDuplicateSelected}
          className="p-2.5 rounded-lg border border-md-outline-variant bg-md-surface-low text-md-on-surface cursor-pointer flex items-center justify-center"
          title="Duplicar"
        >
          <Copy className="w-4 h-4" />
        </button>
      </div>

      {/* Sincronización Labial desde Audio Modal */}
      {showLipSyncModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
          onClick={() => {
            if (!lipSyncLoading) setShowLipSyncModal(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="lipsync-modal-title"
            className="bg-md-surface-container border border-md-outline-variant rounded-2xl shadow-2xl max-w-lg w-full p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-md-outline-variant/60 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-md-primary/10 text-md-primary">
                  <Mic className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="lipsync-modal-title" className="text-sm font-semibold text-md-on-surface flex items-center gap-1.5">
                    <span>Sincronización Labial desde Audio</span>
                    <InfoTip
                      title="¿IA Online o Local Offline?"
                      text="IA Online transcribe palabras reales en inglés/español para colocar gestos por frase. Local Offline analiza energía y frecuencias al instante sin conexión, y permite fusionar un JSON de ElevenLabs después."
                    />
                  </h3>
                  <p className="text-[11px] text-md-on-surface-variant">
                    {scene.audioName || 'Pista de audio'} •{' '}
                    {(audioRef.current?.duration && Number.isFinite(audioRef.current.duration)
                      ? audioRef.current.duration
                      : scene.durationSec
                    ).toFixed(1)}
                    s
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={lipSyncLoading}
                onClick={() => setShowLipSyncModal(false)}
                className="p-1 rounded-lg text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                title="Cerrar (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {lipSyncError && (
              <div className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-snug">{lipSyncError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Option 1: AI (Online) */}
              <button
                type="button"
                onClick={handleRunAiLipSync}
                disabled={lipSyncLoading}
                className="p-3.5 rounded-xl border border-md-primary/40 bg-md-secondary-container/30 hover:bg-md-secondary-container/60 hover:border-md-primary transition-all text-left flex flex-col justify-between gap-2.5 cursor-pointer disabled:opacity-50"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 font-medium text-xs text-md-on-surface">
                      <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>Generar con IA (Online)</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-md-on-surface-variant leading-snug">
                    Reconoce inglés y español. Transcribe palabras a texto y genera fonemas exactos (A–H).
                  </p>
                  {aiConfigured === false && (
                    <p className="text-[10px] font-medium text-amber-700 dark:text-amber-300 pt-0.5">
                      IA del servidor sin configurar; usa el modo Local Offline.
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1 text-[11px] font-medium text-md-primary pt-1">
                  {lipSyncLoading && lipSyncMode === 'ai' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Procesando audio...</span>
                    </>
                  ) : (
                    <span>Usar IA del servidor &rarr;</span>
                  )}
                </div>
              </button>

              {/* Option 2: Local Offline (Web Audio API) */}
              <button
                type="button"
                onClick={handleRunOfflineLipSync}
                disabled={lipSyncLoading}
                className="p-3.5 rounded-xl border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-high/70 hover:border-md-outline transition-all text-left flex flex-col justify-between gap-2.5 cursor-pointer disabled:opacity-50"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 font-medium text-xs text-md-on-surface">
                    <Radio className="w-4 h-4 text-sky-500 shrink-0" />
                    <span>Generar Local (Offline)</span>
                  </div>
                  <p className="text-[11px] text-md-on-surface-variant leading-snug">
                    100% en el navegador con Web Audio API. Análisis acústico instantáneo sin internet ni IA.
                  </p>
                </div>
                <div className="flex items-center gap-1 text-[11px] font-medium text-sky-600 dark:text-sky-400 pt-1">
                  {lipSyncLoading && lipSyncMode === 'offline' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Analizando onda...</span>
                    </>
                  ) : (
                    <span>Analizar en navegador &rarr;</span>
                  )}
                </div>
              </button>
            </div>

            {hasCustomSceneDirection(scene) && (
              <label className="flex items-start gap-2 rounded-xl border border-md-outline-variant/60 bg-md-surface-low px-3 py-2 text-[11px] text-md-on-surface-variant cursor-pointer">
                <input
                  type="checkbox"
                  checked={lipSyncRegenerateBeats}
                  onChange={(e) => setLipSyncRegenerateBeats(e.target.checked)}
                  disabled={lipSyncLoading}
                  className="mt-0.5 rounded border-md-outline-variant accent-md-primary cursor-pointer"
                />
                <span>
                  Regenerar automáticamente bloques de cámara y expresiones (desmárcalo para actualizar solo el lip-sync y conservar tus poses actuales).
                </span>
              </label>
            )}

            {/* Advanced Section: Integrate ElevenLabs / Transcript JSON */}
            <div className="pt-2 border-t border-md-outline-variant/60">
              <button
                type="button"
                onClick={() => setShowAdvancedJsonOption((v) => !v)}
                className="w-full flex items-center justify-between text-xs text-md-on-surface-variant hover:text-md-on-surface py-1 cursor-pointer font-medium"
              >
                <span className="flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" />
                  Opciones avanzadas: Integrar guion / JSON de ElevenLabs
                </span>
                {showAdvancedJsonOption ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>

              {showAdvancedJsonOption && (
                <div className="mt-2.5 p-3 rounded-xl border border-md-outline-variant/70 bg-md-surface-lowest space-y-2">
                  <p className="text-[11px] text-md-on-surface-variant leading-relaxed">
                    Si utilizas el modo offline (que no produce texto escrito) o deseas sincronizar un guion específico para ubicar expresiones en la línea de tiempo, puedes integrar un archivo JSON de ElevenLabs o transcripción:
                  </p>
                  <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface cursor-pointer transition-colors">
                    <FileJson className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Seleccionar archivo JSON</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      disabled={lipSyncLoading}
                      onChange={handleIntegrateAdvancedJson}
                      className="hidden"
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                disabled={lipSyncLoading}
                onClick={() => setShowLipSyncModal(false)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Saltar por ahora (solo cargar audio)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
