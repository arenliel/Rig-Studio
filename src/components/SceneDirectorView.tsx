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
  Compass,
  Copy,
  Download,
  FileAudio,
  FileJson,
  FileText,
  Film,
  GitCompare,
  Grid,
  Image as ImageIcon,
  Keyboard,
  Layers,
  Loader2,
  Lock,
  MapPin,
  Mic,
  Move,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Pencil,
  Play,
  Plus,
  Radio,
  Redo2,
  Repeat,
  Repeat1,
  RotateCcw,
  Scissors,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  Unlock,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  WifiOff,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useOnlineStatus } from '../hooks/usePWA';
import { InfoTip } from './InfoTip';
import { EasingPresetPicker } from './EasingPresetPicker';
import { SceneAiDiffModal } from './SceneAiDiffModal';
import { SceneHeaderOverflowMenu } from './SceneHeaderOverflowMenu';
import { SceneMobileQuickSheet } from './SceneMobileQuickSheet';
import { SceneMobileWorkspace } from './SceneMobileWorkspace';
import { SceneSecondaryAudioPanel } from './SceneSecondaryAudioPanel';
import { SceneSequencerPanel } from './SceneSequencerPanel';
import {
  mergeProposalWithLocks,
  type SceneProposalSelection,
  type SceneTrackLocks,
} from '../rig/sceneLocksAndEasing';
import {
  computeSecondaryAudioGainAtTime,
  resolveSecondaryAudioConfig,
  type SecondaryAudioConfig,
} from '../rig/sceneAudioMix';
import {
  applyScopedBeatProposal,
  buildScopedAiInstruction,
  buildScopedPreviewSnapshot,
  createClearedPairedScene,
  isAiGeneratedTranscript,
  type ScopedBeatTarget,
} from '../rig/scopedBeatDirection';
import {
  addSceneToSequence,
  deleteSceneFromSequence,
  duplicateSceneInSequence,
  loadStoredSceneSequence,
  moveSceneInSequence,
  renameSceneInSequence,
  saveStoredSceneSequence,
  updateSceneInSequence,
  type SceneSequenceStore,
} from '../rig/sceneSequencer';
import {
  extractOfflineLipSync,
  mergeOfflineLipSyncWithTranscript,
} from '../rig/offlineLipSync';
import {
  filterArmPosesForView,
  formatArmPoseLabelClean,
  getArmPoseIntentLabel,
  getAvailableAnglesFromCapabilities,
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
import {
  analyzeAudioDynamicsForAi,
  computeFullClipRmsEnvelope,
} from '../rig/audioLipSyncProbe';
import {
  assessAiTranscriptHealth,
  mergeChunkedAiTranscripts,
  planAudioChunksForLipSync,
  recoverAiWordsOntoAcousticBursts,
  snapWordsToAudio,
  type ChunkedAiTranscriptInput,
} from '../rig/acousticAlign';
import { LIP_SYNC_CONFIG } from '../rig/lipSyncConfig';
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
  copySceneMediaById,
  deleteSceneMediaById,
  loadActiveSceneMedia,
  loadSceneMediaById,
  type MediaStorageWriteResult,
  replaceAllActiveSceneMedia,
  saveActiveSceneAudio,
  saveActiveSceneBackground,
  saveActiveSceneCubemapFaces,
  saveActiveSceneSecondaryAudio,
  saveSceneMediaById,
} from '../rig/sceneMediaStorage';
import {
  auditSceneAnimatedGestures,
  autoDirectSceneFromTranscript,
  CAMERA_MOTION_LABELS,
  CAMERA_ZOOM_LABELS,
  captureExpressionAsGesture,
  clampEvenDimension,
  createDefaultSceneProject,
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
  computeTimelineFollowScrollLeft,
  computeTimelineRulerTicks,
  createSceneHistory,
  duplicateAccentInList,
  duplicateGestureBeatInList,
  duplicateViewBeatInList,
  findContiguousBeatAtTime,
  MAX_SCENE_HISTORY_STEPS,
  MIN_BEAT_DURATION_SEC,
  moveAccentMarkerTime,
  pushSceneHistory,
  reconcileSceneSelections,
  redoSceneHistory,
  resetSceneHistory,
  resizeAccentMarkerDuration,
  resizeAdjacentBeatBoundary,
  resolvePlaybackLoopBounds,
  snapTimeToFrame,
  undoSceneHistory,
  type PlaybackLoopMode,
  type SceneHistoryState,
} from '../rig/sceneHistory';
import type { LiveSceneMediaSnapshot } from '../rig/projectArchive';
import {
  buildAiSceneRecipeMarkdown,
  buildBakedSceneExportJson,
  buildSceneExportJson,
  exportLosslessPngZip,
  exportMp4WithAudio,
  exportStitchedSequenceWebm,
  exportWebmAlphaVideo,
  fetchMp4Capabilities,
  resolveSceneFps,
  VALID_EXPORT_FPS,
  type ExportFramingMode,
  type Mp4Capabilities,
  type SequenceExportSegment,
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
import {
  CUBEMAP_FACE_META,
  CUBEMAP_FACE_ORDER,
  MAX_FLOOR_HEIGHT_M,
  MIN_FLOOR_HEIGHT_M,
  computeLookAtAnglesForFloorPoint,
  matchCubemapFaceFromFilename,
  resolveScene360Config,
  screenPointToFloorXZ,
  type CubemapFaceId,
  type FloorWaypoint360,
  type Scene360Config,
  type Scene360FacingMode,
} from '../rig/scene360';
import { disposeSharedPanoramaRenderer360 } from '../rig/panoramaRenderer360';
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
  sourceSceneGestureId?: string;
}

export interface ExternalSceneLoadSignal {
  seq: number;
  scene: SceneProject;
  backgroundImageBlob: Blob | null;
  cubemapFaceBlobs?: Partial<Record<CubemapFaceId, Blob | null>>;
  audioBlob: Blob | null;
  secondaryAudioBlob?: Blob | null;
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

  const [inspectorTab, setInspectorTab] = useState<'bloque' | 'escena'>('bloque');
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
  const [loopMode, setLoopMode] = useState<PlaybackLoopMode>('off');
  const [playbackRate, setPlaybackRate] = useState<0.5 | 0.75 | 1 | 1.25>(1);
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [followPlayhead, setFollowPlayhead] = useState(true);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [showMobileQuickSheet, setShowMobileQuickSheet] = useState(false);
  const [isMobileLayout, setIsMobileLayout] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 1023px)').matches : false
  );
  const [mobileSelectedBlockKind, setMobileSelectedBlockKind] = useState<null | 'view' | 'gesture'>(null);
  const [showAiDiffModal, setShowAiDiffModal] = useState(false);
  const [showSequencerModal, setShowSequencerModal] = useState(false);
  const [onionSkinEnabled, setOnionSkinEnabled] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 1023px)');
    const onChange = (ev: MediaQueryListEvent) => setIsMobileLayout(ev.matches);
    setIsMobileLayout(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const [sequenceStore, setSequenceStore] = useState<SceneSequenceStore>(() =>
    loadStoredSceneSequence(scene)
  );
  const sequenceStoreRef = useRef<SceneSequenceStore>(sequenceStore);
  sequenceStoreRef.current = sequenceStore;
  const activeSceneIdRef = useRef<string>(sequenceStore.activeSceneId);
  const sceneTransitionSeqRef = useRef<number>(0);
  const [secondaryAudioUrl, setSecondaryAudioUrl] = useState<string | null>(null);
  const [secondaryAudioBlob, setSecondaryAudioBlob] = useState<Blob | null>(null);
  const secondaryAudioBlobRef = useRef<Blob | null>(null);
  secondaryAudioBlobRef.current = secondaryAudioBlob;
  const secondaryAudioRef = useRef<HTMLAudioElement | null>(null);
  const secondaryAudioUrlRef = useRef<string | null>(null);
  const secondaryAudioSeqRef = useRef<number>(0);
  const onionCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const playbackRateRef = useRef<number>(1);
  playbackRateRef.current = playbackRate;
  const loopBoundsRef = useRef<{ startSec: number; endSec: number; isLooped: boolean }>({
    startSec: 0,
    endSec: scene.durationSec,
    isLooped: false,
  });
  const [timeSec, setTimeSec] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const audioBlobRef = useRef<Blob | null>(null);
  audioBlobRef.current = audioBlob;
  const [bgImageEl, setBgImageEl] = useState<HTMLImageElement | null>(null);
  const [bgImageBlob, setBgImageBlob] = useState<Blob | null>(null);
  const bgImageBlobRef = useRef<Blob | null>(null);
  bgImageBlobRef.current = bgImageBlob;
  const [cubemapFaceEls, setCubemapFaceEls] = useState<
    Partial<Record<CubemapFaceId, HTMLImageElement | null>>
  >({});
  const [cubemapFaceBlobs, setCubemapFaceBlobs] = useState<
    Partial<Record<CubemapFaceId, Blob | null>>
  >({});
  const cubemapFaceBlobsRef = useRef<Partial<Record<CubemapFaceId, Blob | null>>>({});
  cubemapFaceBlobsRef.current = cubemapFaceBlobs;
  const cubemapFaceUrlsRef = useRef<Partial<Record<CubemapFaceId, string>>>({});
  const cubemapSeqRef = useRef<number>(0);
  const [floorEdit360Mode, setFloorEdit360Mode] = useState<'orbit' | 'place_waypoint'>('orbit');
  const [movingWaypointId360, setMovingWaypointId360] = useState<string | null>(null);
  const [inspectOrbit360, setInspectOrbit360] = useState<{
    yawDeg: number;
    pitchDeg: number;
  } | null>(null);
  const [showFloorGrid360, setShowFloorGrid360] = useState<boolean>(false);
  const [calibratingFloor360, setCalibratingFloor360] = useState<boolean>(false);
  const [hoverFloorHit360, setHoverFloorHit360] = useState<{ x: number; z: number } | null>(null);
  const bgImageUrlRef = useRef<string | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const bgUploadSeqRef = useRef<number>(0);
  const audioUploadSeqRef = useRef<number>(0);
  const decodedAudioRef = useRef<{ pcm: Float32Array; sampleRate: number } | null>(null);
  const lipSyncAbortRef = useRef<AbortController | null>(null);
  const lastAppliedExternalSeqRef = useRef<number>(0);
  const isTrimmingBeatRef = useRef<boolean>(false);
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
    scopedTarget?: ScopedBeatTarget;
  } | null>(null);
  const [scopedPromptTarget, setScopedPromptTarget] = useState<ScopedBeatTarget | null>(null);
  const [scopedPromptNote, setScopedPromptNote] = useState('');
  const [scopedAiLoading, setScopedAiLoading] = useState(false);
  const audioUndoCacheRef = useRef<Map<string, { blob: Blob; name: string }>>(new Map());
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
  const [isEditingSceneName, setIsEditingSceneName] = useState(false);
  const [sceneNameDraft, setSceneNameDraft] = useState(scene.name);
  const [showNewSceneModal, setShowNewSceneModal] = useState(false);
  const [newSceneNameDraft, setNewSceneNameDraft] = useState('Escena 01');
  const [keepVisualSetupOnNew, setKeepVisualSetupOnNew] = useState(true);
  const [pendingAudioReplace, setPendingAudioReplace] = useState<{
    file: File;
    url: string;
    durationSec: number;
    bars: number[];
    pcm: Float32Array;
    sampleRate: number;
  } | null>(null);
  const pendingAudioUrlRef = useRef<string | null>(null);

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
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  const [timelineZoom, setTimelineZoom] = useState<number>(1);
  const timelinePinchRef = useRef<{ startDist: number; startZoom: number } | null>(null);
  const isOnline = useOnlineStatus();
  const [timelineDragTooltip, setTimelineDragTooltip] = useState<{
    label: string;
    timeSec: number;
  } | null>(null);
  const timelineCleanupDragRef = useRef<(() => void) | null>(null);
  const suppressTimelineClickRef = useRef<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);
  const lastRafRef = useRef<number>(0);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    target: 'char' | 'bg' | 'orbit360' | 'place_orbit360';
    origYaw?: number;
    origPitch?: number;
    fovDeg?: number;
    beatId?: string;
    hasMoved?: boolean;
  } | null>(null);

  const outputCfg = useMemo(() => resolveSceneOutput(scene), [scene]);
  const bgCfg = useMemo(() => resolveSceneBackground(scene), [scene]);
  const bg360Cfg = useMemo(() => resolveScene360Config(bgCfg.bg360), [bgCfg.bg360]);

  const hasLoadedAudio = Boolean(audioUrl && audioBlob);
  const hasTranscriptJson = Boolean(
    scene.transcript &&
      (scene.transcript.words.length > 0 || scene.transcript.phonemes.length > 0)
  );
  const isSceneReadyForProduction = hasLoadedAudio && hasTranscriptJson;
  const hasMissingAudioAfterReload = Boolean(scene.audioName && !audioUrl);
  const hasMissingBgAfterReload = Boolean(
    ((bgCfg.mode === 'image' ||
      (bgCfg.mode === 'bg360' && bg360Cfg.format === 'equirectangular')) &&
      bgCfg.imageName &&
      !bgImageEl) ||
      (bgCfg.mode === 'bg360' &&
        bg360Cfg.format === 'cubemap' &&
        bg360Cfg.cubemapFaceNames &&
        Object.values(bg360Cfg.cubemapFaceNames).some(Boolean) &&
        !CUBEMAP_FACE_ORDER.some((f) => Boolean(cubemapFaceEls[f])))
  );
  const missingPrerequisiteLabels: string[] = [
    ...(!hasLoadedAudio
      ? [
          hasMissingAudioAfterReload
            ? `Audio pendiente (${scene.audioName})`
            : 'Archivo de audio',
        ]
      : []),
    ...(!hasTranscriptJson ? ['JSON de transcripción / lip-sync'] : []),
  ];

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

  const replaceCubemapFaceUrl = (face: CubemapFaceId, nextUrl: string | null) => {
    const prev = cubemapFaceUrlsRef.current[face];
    if (prev && prev !== nextUrl) {
      URL.revokeObjectURL(prev);
    }
    if (nextUrl) {
      cubemapFaceUrlsRef.current[face] = nextUrl;
    } else {
      delete cubemapFaceUrlsRef.current[face];
    }
  };

  const replaceAudioUrl = (nextUrl: string | null) => {
    const prev = audioUrlRef.current;
    if (prev && prev !== nextUrl) {
      URL.revokeObjectURL(prev);
    }
    audioUrlRef.current = nextUrl;
    setAudioUrl(nextUrl);
  };

  const replaceSecondaryAudioUrl = (nextUrl: string | null) => {
    const prev = secondaryAudioUrlRef.current;
    if (prev && prev !== nextUrl) {
      URL.revokeObjectURL(prev);
    }
    secondaryAudioUrlRef.current = nextUrl;
    setSecondaryAudioUrl(nextUrl);
  };

  const noticeIfStorageFailed = (res: MediaStorageWriteResult, context: string) => {
    if (res.ok) return;
    if (res.error === 'quota') {
      setNotice(
        `Espacio insuficiente en el navegador para guardar ${context}. Libera espacio o exporta el proyecto.`
      );
      return;
    }
    setNotice(`No se pudo guardar ${context} en almacenamiento local.`);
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
      if (pendingAudioUrlRef.current) {
        URL.revokeObjectURL(pendingAudioUrlRef.current);
        pendingAudioUrlRef.current = null;
      }
      if (timelineCleanupDragRef.current) {
        timelineCleanupDragRef.current();
        timelineCleanupDragRef.current = null;
      }
      for (const face of CUBEMAP_FACE_ORDER) {
        const u = cubemapFaceUrlsRef.current[face];
        if (u) URL.revokeObjectURL(u);
      }
      cubemapFaceUrlsRef.current = {};
      disposeSharedPanoramaRenderer360();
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

  const updateBg360Config = (patch: Partial<Scene360Config>, coalesceKey = 'bg360') => {
    setScene(
      (prev) => {
        const curBg = resolveSceneBackground(prev);
        const cur360 = resolveScene360Config(curBg.bg360);
        return {
          ...prev,
          background: {
            ...curBg,
            bg360: resolveScene360Config({ ...cur360, ...patch }),
          },
        };
      },
      { coalesceKey }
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
      void saveActiveSceneBackground(file, file.name);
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

  const handleUploadEquirect360 = (e: React.ChangeEvent<HTMLInputElement>) => {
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
      void saveActiveSceneBackground(file, file.name);
      const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
      const cur360 = resolveScene360Config(resolveSceneBackground(sceneRef.current).bg360);
      updateBackground({
        mode: 'bg360',
        imageName: file.name,
        bg360: { ...cur360, format: 'equirectangular' },
      });
      if (ratio < 1.65 || ratio > 2.35) {
        setNotice(
          `Panorama "${file.name}" cargado (${img.naturalWidth}×${img.naturalHeight}). Nota: equirectangular ideal usa proporción 2:1.`
        );
      } else {
        setNotice(
          `Entorno 360° "${file.name}" cargado (${img.naturalWidth}×${img.naturalHeight}).`
        );
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      if (reqSeq === bgUploadSeqRef.current) {
        setNotice('No se pudo cargar la imagen panorámica 360°.');
      }
    };
    img.src = url;
  };

  const loadCubemapFaceFiles = (
    assignments: Array<{ face: CubemapFaceId; file: File }>,
    switchMode = true
  ) => {
    if (assignments.length === 0) return;
    const reqSeq = ++cubemapSeqRef.current;
    Promise.all(
      assignments.map(
        ({ face, file }) =>
          new Promise<{ face: CubemapFaceId; file: File; url: string; img: HTMLImageElement } | null>(
            (resolve) => {
              const url = URL.createObjectURL(file);
              const img = new Image();
              img.onload = () => resolve({ face, file, url, img });
              img.onerror = () => {
                URL.revokeObjectURL(url);
                resolve(null);
              };
              img.src = url;
            }
          )
      )
    ).then((loaded) => {
      const valid = loaded.filter(
        (x): x is { face: CubemapFaceId; file: File; url: string; img: HTMLImageElement } =>
          Boolean(x)
      );
      if (reqSeq !== cubemapSeqRef.current) {
        for (const item of valid) URL.revokeObjectURL(item.url);
        return;
      }
      if (valid.length === 0) {
        setNotice('No se pudieron leer las imágenes de cubemap.');
        return;
      }
      setCubemapFaceEls((prev) => {
        const next = { ...prev };
        for (const item of valid) {
          replaceCubemapFaceUrl(item.face, item.url);
          next[item.face] = item.img;
        }
        return next;
      });
      const nextMergedBlobs: Partial<Record<CubemapFaceId, Blob | null>> = {
        ...cubemapFaceBlobsRef.current,
      };
      for (const item of valid) nextMergedBlobs[item.face] = item.file;
      cubemapFaceBlobsRef.current = nextMergedBlobs;
      setCubemapFaceBlobs(nextMergedBlobs);

      const curBgSnapshot = resolveSceneBackground(sceneRef.current);
      const cur360Snapshot = resolveScene360Config(curBgSnapshot.bg360);
      const nextNamesMerged = { ...(cur360Snapshot.cubemapFaceNames || {}) };
      for (const item of valid) {
        nextNamesMerged[item.face] = item.file.name;
      }
      void saveActiveSceneCubemapFaces(nextMergedBlobs, nextNamesMerged);

      setScene((prev) => {
        const curBg = resolveSceneBackground(prev);
        const cur360 = resolveScene360Config(curBg.bg360);
        const nextNames = { ...(cur360.cubemapFaceNames || {}) };
        for (const item of valid) {
          nextNames[item.face] = item.file.name;
        }
        return {
          ...prev,
          background: {
            ...curBg,
            ...(switchMode ? { mode: 'bg360' as const } : {}),
            bg360: {
              ...cur360,
              format: 'cubemap',
              cubemapFaceNames: nextNames,
            },
          },
        };
      });
      setNotice(
        valid.length === 6
          ? 'Cubemap de 6 caras cargado correctamente.'
          : `${valid.length} cara(s) de cubemap cargadas (${valid.map((v) => CUBEMAP_FACE_META[v.face].short).join(', ')}).`
      );
    });
  };

  const handleUploadCubemapBatch = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const assignedMap = new Map<CubemapFaceId, File>();
    const unmatched: File[] = [];

    for (const file of files) {
      const matched = matchCubemapFaceFromFilename(file.name);
      if (matched && !assignedMap.has(matched)) {
        assignedMap.set(matched, file);
      } else {
        unmatched.push(file);
      }
    }

    const freeFaces = CUBEMAP_FACE_ORDER.filter((f) => !assignedMap.has(f));
    for (const file of unmatched) {
      const nextFace = freeFaces.shift();
      if (nextFace) assignedMap.set(nextFace, file);
    }

    const assignments = Array.from(assignedMap.entries()).map(([face, file]) => ({
      face,
      file,
    }));
    loadCubemapFaceFiles(assignments, true);
  };

  const handleUploadSingleCubemapFace = (
    face: CubemapFaceId,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    loadCubemapFaceFiles([{ face, file }], true);
  };

  const handleClearCubemap = () => {
    cubemapSeqRef.current += 1;
    for (const face of CUBEMAP_FACE_ORDER) {
      replaceCubemapFaceUrl(face, null);
    }
    setCubemapFaceEls({});
    setCubemapFaceBlobs({});
    void saveActiveSceneCubemapFaces({}, {});
    updateBg360Config({ cubemapFaceNames: {} }, 'bg360:clear_cubemap');
    setNotice('Caras de cubemap limpiadas.');
  };

  const handleClearBgImage = () => {
    bgUploadSeqRef.current += 1;
    replaceBgImageUrl(null);
    setBgImageEl(null);
    setBgImageBlob(null);
    void saveActiveSceneBackground(null, null);
    updateBackground({
      mode: bgCfg.mode === 'bg360' ? 'bg360' : 'transparent',
      imageName: null,
      imageOffsetX: 0,
      imageOffsetY: 0,
      imageScale: 1,
    });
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
    cubemapFaceBlobs,
    audioBlob,
    secondaryAudioBlob,
  });
  liveSnapshotRef.current = {
    scene,
    backgroundImageBlob: bgImageBlob,
    cubemapFaceBlobs,
    audioBlob,
    secondaryAudioBlob,
  };

  useEffect(() => {
    if (!onRegisterSnapshotGetter) return;
    onRegisterSnapshotGetter(() => liveSnapshotRef.current);
    return () => {
      onRegisterSnapshotGetter(null);
    };
  }, [onRegisterSnapshotGetter]);

  // Hydrate imported project scene, background image, cubemap faces, and audio when triggered from App
  useEffect(() => {
    if (!externalSceneLoad || externalSceneLoad.seq === 0) return;
    if (lastAppliedExternalSeqRef.current === externalSceneLoad.seq) return;
    lastAppliedExternalSeqRef.current = externalSceneLoad.seq;

    let cancelled = false;
    sceneTransitionSeqRef.current += 1;
    setPlaying(false);
    setTimeSec(0);
    setFloorEdit360Mode('orbit');
    setHoverFloorHit360(null);
    decodedAudioRef.current = null;
    setWaveformBars(new Array(180).fill(0.08));
    secondaryAudioSeqRef.current += 1;
    const extSecBlob = externalSceneLoad.secondaryAudioBlob ?? null;
    if (extSecBlob) {
      replaceSecondaryAudioUrl(URL.createObjectURL(extSecBlob));
      setSecondaryAudioBlob(extSecBlob);
    } else {
      replaceSecondaryAudioUrl(null);
      setSecondaryAudioBlob(null);
    }
    replaceSceneWithoutHistory(externalSceneLoad.scene);
    saveStoredSceneProject(externalSceneLoad.scene);
    setSelectedViewBeatId(externalSceneLoad.scene.viewBeats[0]?.id ?? 'vb_0');
    setSelectedGestureBeatId(externalSceneLoad.scene.gestureBeats[0]?.id ?? 'gb_0');
    setSelectedAccentId(null);
    setSelectedWordIdx(null);
    setAiProposal(null);

    void replaceAllActiveSceneMedia({
      audioBlob: externalSceneLoad.audioBlob,
      audioName: externalSceneLoad.scene.audioName || null,
      secondaryAudioBlob: extSecBlob,
      secondaryAudioName: extSecBlob
        ? (externalSceneLoad.scene.secondaryAudio?.name ?? null)
        : null,
      backgroundImageBlob: externalSceneLoad.backgroundImageBlob,
      backgroundImageName: externalSceneLoad.scene.background?.imageName || null,
      cubemapFaceBlobs: externalSceneLoad.cubemapFaceBlobs,
      cubemapFaceNames: externalSceneLoad.scene.background?.bg360?.cubemapFaceNames,
    }).then((res) => noticeIfStorageFailed(res, 'medios del proyecto importado'));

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

    const cmSeq = ++cubemapSeqRef.current;
    const extFaces = externalSceneLoad.cubemapFaceBlobs || {};
    const presentFaces = CUBEMAP_FACE_ORDER.filter((f) => Boolean(extFaces[f]));
    if (presentFaces.length > 0) {
      Promise.all(
        presentFaces.map(
          (face) =>
            new Promise<{
              face: CubemapFaceId;
              blob: Blob;
              url: string;
              img: HTMLImageElement;
            } | null>((resolve) => {
              const blob = extFaces[face];
              if (!blob) return resolve(null);
              const url = URL.createObjectURL(blob);
              const img = new Image();
              img.onload = () => resolve({ face, blob, url, img });
              img.onerror = () => {
                URL.revokeObjectURL(url);
                resolve(null);
              };
              img.src = url;
            })
        )
      ).then((loaded) => {
        const valid = loaded.filter(
          (
            x
          ): x is { face: CubemapFaceId; blob: Blob; url: string; img: HTMLImageElement } =>
            Boolean(x)
        );
        if (cancelled || cmSeq !== cubemapSeqRef.current) {
          for (const item of valid) URL.revokeObjectURL(item.url);
          return;
        }
        for (const f of CUBEMAP_FACE_ORDER) replaceCubemapFaceUrl(f, null);
        const nextEls: Partial<Record<CubemapFaceId, HTMLImageElement | null>> = {};
        const nextBlobs: Partial<Record<CubemapFaceId, Blob | null>> = {};
        for (const item of valid) {
          replaceCubemapFaceUrl(item.face, item.url);
          nextEls[item.face] = item.img;
          nextBlobs[item.face] = item.blob;
        }
        setCubemapFaceEls(nextEls);
        setCubemapFaceBlobs(nextBlobs);
      });
    } else {
      for (const f of CUBEMAP_FACE_ORDER) replaceCubemapFaceUrl(f, null);
      setCubemapFaceEls({});
      setCubemapFaceBlobs({});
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

  // Restore persisted scene media blobs (audio, background, cubemap) from IndexedDB on initial mount
  useEffect(() => {
    let cancelled = false;
    const initAudioSeq = audioUploadSeqRef.current;
    const initSecAudioSeq = secondaryAudioSeqRef.current;
    const initBgSeq = bgUploadSeqRef.current;
    const initCmSeq = cubemapSeqRef.current;

    loadActiveSceneMedia().then((saved) => {
      if (cancelled || !saved || lastAppliedExternalSeqRef.current > 0) return;

      const curScene = sceneRef.current;
      const curBg = resolveSceneBackground(curScene);
      const cur360 = resolveScene360Config(curBg.bg360);

      if (
        initBgSeq === bgUploadSeqRef.current &&
        saved.backgroundImageBlob &&
        curBg.imageName &&
        (!saved.backgroundImageName || saved.backgroundImageName === curBg.imageName)
      ) {
        const bgBlob = saved.backgroundImageBlob;
        const nextBgUrl = URL.createObjectURL(bgBlob);
        const img = new Image();
        img.onload = () => {
          if (cancelled || initBgSeq !== bgUploadSeqRef.current || lastAppliedExternalSeqRef.current > 0) {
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
      }

      const savedFaces = saved.cubemapFaceBlobs || {};
      const presentFaces = CUBEMAP_FACE_ORDER.filter((f) => Boolean(savedFaces[f]));
      if (
        initCmSeq === cubemapSeqRef.current &&
        presentFaces.length > 0 &&
        curBg.mode === 'bg360' &&
        cur360.format === 'cubemap'
      ) {
        Promise.all(
          presentFaces.map(
            (face) =>
              new Promise<{
                face: CubemapFaceId;
                blob: Blob;
                url: string;
                img: HTMLImageElement;
              } | null>((resolve) => {
                const blob = savedFaces[face];
                if (!blob) return resolve(null);
                const url = URL.createObjectURL(blob);
                const img = new Image();
                img.onload = () => resolve({ face, blob, url, img });
                img.onerror = () => {
                  URL.revokeObjectURL(url);
                  resolve(null);
                };
                img.src = url;
              })
          )
        ).then((loaded) => {
          const valid = loaded.filter(
            (
              x
            ): x is { face: CubemapFaceId; blob: Blob; url: string; img: HTMLImageElement } =>
              Boolean(x)
          );
          if (cancelled || initCmSeq !== cubemapSeqRef.current || lastAppliedExternalSeqRef.current > 0) {
            for (const item of valid) URL.revokeObjectURL(item.url);
            return;
          }
          const nextEls: Partial<Record<CubemapFaceId, HTMLImageElement | null>> = {};
          const nextBlobs: Partial<Record<CubemapFaceId, Blob | null>> = {};
          for (const item of valid) {
            replaceCubemapFaceUrl(item.face, item.url);
            nextEls[item.face] = item.img;
            nextBlobs[item.face] = item.blob;
          }
          setCubemapFaceEls(nextEls);
          setCubemapFaceBlobs(nextBlobs);
        });
      }

      if (
        initAudioSeq === audioUploadSeqRef.current &&
        saved.audioBlob &&
        curScene.audioName &&
        (!saved.audioName || saved.audioName === curScene.audioName)
      ) {
        const aBlob = saved.audioBlob;
        const nextAudioUrl = URL.createObjectURL(aBlob);
        replaceAudioUrl(nextAudioUrl);
        setAudioBlob(aBlob);
        aBlob
          .arrayBuffer()
          .then((buf) => decodeAudioWaveform(buf, 180))
          .then(({ bars, pcm, sampleRate }) => {
            if (
              cancelled ||
              initAudioSeq !== audioUploadSeqRef.current ||
              lastAppliedExternalSeqRef.current > 0
            ) {
              return;
            }
            decodedAudioRef.current = { pcm, sampleRate };
            setWaveformBars(bars);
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
      }
      if (
        initSecAudioSeq === secondaryAudioSeqRef.current &&
        saved.secondaryAudioBlob &&
        curScene.secondaryAudio?.name &&
        (!saved.secondaryAudioName || saved.secondaryAudioName === curScene.secondaryAudio.name)
      ) {
        const nextSecUrl = URL.createObjectURL(saved.secondaryAudioBlob);
        replaceSecondaryAudioUrl(nextSecUrl);
        setSecondaryAudioBlob(saved.secondaryAudioBlob);
      }
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [sceneBrowsUnlocked, setSceneBrowsUnlocked] = useState(false);

  const effectiveGestures = useMemo(
    () => resolveEffectiveSceneGestures(library, scene),
    [library, scene]
  );

  const sceneCast = useMemo(
    () => getSceneCastEntries(library, scene),
    [library, scene]
  );

  // Sync audio element playbackRate & mute state
  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl) return;
    audioEl.playbackRate = playbackRate;
    audioEl.muted = isAudioMuted;
  }, [playbackRate, isAudioMuted, audioUrl]);

  // Sync active scene edits strictly into the sceneId currently bound to `scene`
  useEffect(() => {
    const boundId = activeSceneIdRef.current;
    setSequenceStore((prev) => {
      if (!prev.entries.some((e) => e.id === boundId)) return prev;
      const next = updateSceneInSequence(prev, boundId, scene);
      sequenceStoreRef.current = next;
      saveStoredSceneSequence(next);
      return next;
    });
  }, [scene]);

  // Sync secondary BGM/SFX audio playback & fade envelope
  useEffect(() => {
    const secEl = secondaryAudioRef.current;
    if (!secEl || !secondaryAudioUrl) return;
    const cfg = resolveSecondaryAudioConfig(scene.secondaryAudio);
    secEl.loop = cfg.loop;
    secEl.playbackRate = playbackRate;
    const gain = isAudioMuted
      ? 0
      : computeSecondaryAudioGainAtTime(timeSec, scene.durationSec, cfg);
    secEl.volume = Math.max(0, Math.min(1, gain));
    secEl.muted = isAudioMuted || cfg.muted;

    if (playing && timeSec >= cfg.offsetSec && timeSec < scene.durationSec) {
      const hasFiniteDur = Number.isFinite(secEl.duration) && secEl.duration > 0;
      const targetTime =
        cfg.loop && hasFiniteDur
          ? (timeSec - cfg.offsetSec) % secEl.duration
          : Math.max(0, timeSec - cfg.offsetSec);
      if (secEl.readyState >= 1 && Math.abs(secEl.currentTime - targetTime) > 0.35) {
        try {
          secEl.currentTime = targetTime;
        } catch {
          // ignore
        }
      }
      if (secEl.paused) secEl.play().catch(() => {});
    } else if (!secEl.paused) {
      secEl.pause();
    }
  }, [playing, timeSec, playbackRate, isAudioMuted, secondaryAudioUrl, scene.secondaryAudio, scene.durationSec]);

  useEffect(() => {
    return () => {
      if (secondaryAudioUrlRef.current) {
        URL.revokeObjectURL(secondaryAudioUrlRef.current);
        secondaryAudioUrlRef.current = null;
      }
    };
  }, []);

  // Playback sync loop (locks to <audio> clock when audio is loaded, RAF otherwise)
  useEffect(() => {
    if (!playing) return;
    lastRafRef.current = performance.now();
    let rafId = 0;

    const audioEl = audioRef.current;
    const initBounds = loopBoundsRef.current;
    const curDur = sceneRef.current.durationSec;
    if (audioEl && audioUrl) {
      audioEl.playbackRate = playbackRateRef.current;
      audioEl.muted = isAudioMuted;
      const startAt =
        initBounds.isLooped && (timeSec < initBounds.startSec || timeSec >= initBounds.endSec - 0.02)
          ? initBounds.startSec
          : timeSec >= curDur - 0.02
            ? initBounds.startSec
            : Math.min(timeSec, curDur);
      if (audioEl.readyState >= 1) {
        try {
          audioEl.currentTime = startAt;
        } catch {
          // ignore
        }
      }
      setTimeSec(startAt);
      audioEl.play().catch(() => {});
    } else if (
      initBounds.isLooped &&
      (timeSec < initBounds.startSec || timeSec >= initBounds.endSec - 0.02)
    ) {
      setTimeSec(initBounds.startSec);
    }

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastRafRef.current) / 1000);
      lastRafRef.current = now;
      const bounds = loopBoundsRef.current;

      if (audioEl && audioUrl && !audioEl.paused) {
        const cur = audioEl.currentTime;
        if (cur >= bounds.endSec) {
          if (bounds.isLooped) {
            if (audioEl.readyState >= 1) {
              try {
                audioEl.currentTime = bounds.startSec;
              } catch {
                // ignore
              }
            }
            setTimeSec(bounds.startSec);
          } else {
            audioEl.pause();
            setTimeSec(bounds.startSec);
            setPlaying(false);
            return;
          }
        } else {
          setTimeSec(cur);
        }
      } else {
        setTimeSec((prev) => {
          const next = prev + dt * playbackRateRef.current;
          if (next >= bounds.endSec) {
            if (bounds.isLooped) return bounds.startSec;
            setPlaying(false);
            return bounds.startSec;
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
  }, [playing, audioUrl]);

  // Keep zoomed timeline scrolled smoothly around the moving playhead during playback
  useEffect(() => {
    if (!playing || !followPlayhead || timelineZoom <= 1) return;
    const scroller = timelineScrollRef.current;
    if (!scroller) return;
    const frac = timeSec / Math.max(0.1, scene.durationSec);
    const nextScroll = computeTimelineFollowScrollLeft(
      frac,
      scroller.scrollWidth,
      scroller.clientWidth,
      scroller.scrollLeft
    );
    if (nextScroll !== null) {
      scroller.scrollLeft = nextScroll;
    }
  }, [timeSec, playing, followPlayhead, timelineZoom, scene.durationSec]);

  const syncSelectionToTime = (sec: number) => {
    const curScene = sceneRef.current;
    const vb = findContiguousBeatAtTime(curScene.viewBeats, sec);
    if (vb) {
      setSelectedViewBeatId((prev) => (prev === vb.id ? prev : vb.id));
    }
    const gb = findContiguousBeatAtTime(curScene.gestureBeats, sec);
    if (gb) {
      setSelectedGestureBeatId((prev) => (prev === gb.id ? prev : gb.id));
    }
  };

  useEffect(() => {
    if (isTrimmingBeatRef.current) return;
    syncSelectionToTime(timeSec);
  }, [timeSec]);

  const seekTo = (nextSec: number, opts?: { syncBeats?: boolean }) => {
    if (!Number.isFinite(nextSec)) return;
    const clamped = Math.max(0, Math.min(sceneRef.current.durationSec, nextSec));
    setTimeSec(clamped);
    const audioEl = audioRef.current;
    if (audioEl && audioUrl && audioEl.readyState >= 1) {
      try {
        audioEl.currentTime = clamped;
      } catch {
        // ignore seek errors before metadata/buffering is ready
      }
    }
    if (opts?.syncBeats !== false && !isTrimmingBeatRef.current) {
      syncSelectionToTime(clamped);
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

  useEffect(() => {
    if (floorEdit360Mode !== 'place_waypoint' || bgCfg.mode !== 'bg360') {
      setInspectOrbit360(null);
    }
  }, [floorEdit360Mode, bgCfg.mode]);

  const exprForStage = useMemo(() => {
    if (
      bgCfg.mode === 'bg360' &&
      floorEdit360Mode === 'place_waypoint' &&
      inspectOrbit360 &&
      frameEval.expr.bg360?.active
    ) {
      return {
        ...frameEval.expr,
        bg360: {
          ...frameEval.expr.bg360,
          camYawDeg: inspectOrbit360.yawDeg,
          camPitchDeg: inspectOrbit360.pitchDeg,
        },
      };
    }
    return frameEval.expr;
  }, [frameEval.expr, bgCfg.mode, floorEdit360Mode, inspectOrbit360]);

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
    const overlayVisible =
      bgCfg.mode === 'bg360' &&
      (floorEdit360Mode === 'place_waypoint' || showFloorGrid360 || calibratingFloor360);
    const activeBeat =
      scene.viewBeats.find((v) => v.id === selectedViewBeatId) ??
      frameEval.activeViewBeat ??
      scene.viewBeats[0];
    paintRigCompositionFrame(cv, bundle, exprForStage, profile, pw, ph, {
      framing: exprForStage.view,
      charScale: outputCfg.charScale,
      charOffsetX: outputCfg.charOffsetX,
      charOffsetY: outputCfg.charOffsetY,
      backgroundMode: bgCfg.mode,
      backgroundColor: bgCfg.color,
      backgroundImage: bgImageEl,
      backgroundCubemapFaces: cubemapFaceEls,
      background360Format: bg360Cfg.format,
      backgroundFit: bgCfg.imageFit,
      backgroundOpacity: bgCfg.imageOpacity,
      backgroundBlurPx: bgCfg.imageBlurPx,
      backgroundScale: bgCfg.imageScale,
      backgroundOffsetX: bgCfg.imageOffsetX,
      backgroundOffsetY: bgCfg.imageOffsetY,
      backgroundParallax: bgCfg.parallaxStrength ?? 0,
      showSafeGuides: outputCfg.showSafeGuides,
      bg360EditOverlay: overlayVisible
        ? {
            showFloorGrid: true,
            floorHeightM: bg360Cfg.floorHeightM,
            waypoints: bg360Cfg.waypoints,
            activeWaypointId: activeBeat?.bg360?.waypointToId ?? bg360Cfg.waypoints[0]?.id,
            fromWaypointId: activeBeat?.bg360?.waypointFromId,
            hoverHit: floorEdit360Mode === 'place_waypoint' ? hoverFloorHit360 : null,
          }
        : undefined,
    });
    const onionCv = onionCanvasRef.current;
    if (onionCv) {
      onionCv.width = pw;
      onionCv.height = ph;
      const oCtx = onionCv.getContext('2d');
      if (oCtx) {
        oCtx.clearRect(0, 0, pw, ph);
        if (onionSkinEnabled) {
          const fps = resolveSceneFps(scene);
          const offsets: Array<{ delta: number; alpha: number; tint: string }> = [
            { delta: -2, alpha: 0.14, tint: '#0ea5e9' },
            { delta: -1, alpha: 0.24, tint: '#0ea5e9' },
            { delta: 1, alpha: 0.24, tint: '#f59e0b' },
            { delta: 2, alpha: 0.14, tint: '#f59e0b' },
          ];
          const tmpCv = document.createElement('canvas');
          tmpCv.width = pw;
          tmpCv.height = ph;
          const tCtx = tmpCv.getContext('2d');
          if (tCtx) {
            for (const step of offsets) {
              const sampleT = Math.max(0, Math.min(scene.durationSec, timeSec + step.delta / fps));
              if (Math.abs(sampleT - timeSec) < 0.0005) continue;
              const sampleEval = evaluateSceneFrame(
                scene,
                sampleT,
                effectiveGestures,
                bundle.capabilities,
                bundle.rigDefinition,
                effectiveAllAnimatedGestures
              );
              tCtx.clearRect(0, 0, pw, ph);
              paintRigCompositionFrame(tmpCv, bundle, sampleEval.expr, profile, pw, ph, {
                framing: sampleEval.expr.view,
                charScale: outputCfg.charScale,
                charOffsetX: outputCfg.charOffsetX,
                charOffsetY: outputCfg.charOffsetY,
                backgroundMode: 'transparent',
                backgroundColor: 'transparent',
              });
              tCtx.globalCompositeOperation = 'source-in';
              tCtx.fillStyle = step.tint;
              tCtx.fillRect(0, 0, pw, ph);
              tCtx.globalCompositeOperation = 'source-over';
              oCtx.globalAlpha = step.alpha;
              oCtx.drawImage(tmpCv, 0, 0);
            }
            oCtx.globalAlpha = 1;
          }
          tmpCv.width = 0;
          tmpCv.height = 0;
        }
      }
    }
  }, [
    bundle,
    profile,
    exprForStage,
    frameEval.activeViewBeat,
    scene,
    scene.viewBeats,
    selectedViewBeatId,
    outputCfg,
    bgCfg,
    bg360Cfg,
    bgImageEl,
    cubemapFaceEls,
    floorEdit360Mode,
    showFloorGrid360,
    calibratingFloor360,
    hoverFloorHit360,
    onionSkinEnabled,
    timeSec,
    effectiveGestures,
    effectiveAllAnimatedGestures,
    isMobileLayout,
  ]);

  const raycastCanvasPointToFloor = (
    canvas: HTMLCanvasElement,
    clientX: number,
    clientY: number
  ) => {
    const cam = exprForStage.bg360;
    const rect = canvas.getBoundingClientRect();
    const outW = Math.max(2, canvas.width || Math.round(rect.width));
    const outH = Math.max(2, canvas.height || Math.round(rect.height));
    const sx = ((clientX - rect.left) / Math.max(1, rect.width)) * outW;
    const sy = ((clientY - rect.top) / Math.max(1, rect.height)) * outH;
    return screenPointToFloorXZ({
      screenX: sx,
      screenY: sy,
      outWidth: outW,
      outHeight: outH,
      floorHeightM: bg360Cfg.floorHeightM,
      camYawDeg: cam?.camYawDeg ?? bg360Cfg.defaultYawDeg,
      camPitchDeg: cam?.camPitchDeg ?? bg360Cfg.defaultPitchDeg,
      camRollDeg: cam?.camRollDeg ?? 0,
      fovDeg: cam?.fovDeg ?? bg360Cfg.defaultFovDeg,
    });
  };

  const handleAddFloorWaypoint = (x: number, z: number) => {
    const nextIdx = bg360Cfg.waypoints.length + 1;
    const newId = `wp_${Date.now()}`;
    const newWp: FloorWaypoint360 = {
      id: newId,
      label: `Punto ${nextIdx}`,
      x: Number(x.toFixed(2)),
      z: Number(z.toFixed(2)),
    };
    const nextWaypoints = [...bg360Cfg.waypoints, newWp].slice(0, 32);
    setScene(
      (prev) => {
        const curBg = resolveSceneBackground(prev);
        const cur360 = resolveScene360Config(curBg.bg360);
        const targetBeatId = activeViewBeat?.id;
        return {
          ...prev,
          background: {
            ...curBg,
            bg360: {
              ...cur360,
              waypoints: nextWaypoints,
            },
          },
          viewBeats: prev.viewBeats.map((vb) => {
            if (vb.id !== targetBeatId) return vb;
            const prevTo = vb.bg360?.waypointToId ?? cur360.waypoints[0]?.id;
            return {
              ...vb,
              bg360: {
                ...vb.bg360,
                waypointFromId: vb.bg360?.waypointFromId ?? prevTo,
                waypointToId: newId,
              },
            };
          }),
        };
      },
      { coalesceKey: 'bg360:add_wp' }
    );
    setHoverFloorHit360(null);
    setNotice(
      `"${newWp.label}" marcado a ${Math.hypot(x, z).toFixed(1)} m y asignado como destino del bloque actual.`
    );
  };

  const handleRenameFloorWaypoint = (id: string, label: string) => {
    updateBg360Config(
      {
        waypoints: bg360Cfg.waypoints.map((w) =>
          w.id === id ? { ...w, label: label.slice(0, 36) } : w
        ),
      },
      `bg360:wp_lbl:${id}`
    );
  };

  const handleMoveFloorWaypoint = (id: string, x: number, z: number) => {
    const existing = bg360Cfg.waypoints.find((w) => w.id === id);
    if (!existing) {
      setMovingWaypointId360(null);
      setFloorEdit360Mode('orbit');
      return;
    }
    const nx = Number(x.toFixed(2));
    const nz = Number(z.toFixed(2));
    updateBg360Config(
      {
        waypoints: bg360Cfg.waypoints.map((w) =>
          w.id === id ? { ...w, x: nx, z: nz } : w
        ),
      },
      `bg360:wp_move:${id}`
    );
    setMovingWaypointId360(null);
    setFloorEdit360Mode('orbit');
    setHoverFloorHit360(null);
    setNotice(
      `"${existing.label}" reubicado en el suelo (${Math.hypot(nx, nz).toFixed(1)} m).`
    );
  };

  const handleDeleteFloorWaypoint = (id: string) => {
    if (bg360Cfg.waypoints.length <= 1) {
      setNotice('Debe quedar al menos un punto caminable en el suelo.');
      return;
    }
    if (movingWaypointId360 === id) {
      setMovingWaypointId360(null);
      setFloorEdit360Mode('orbit');
    }
    const nextWps = bg360Cfg.waypoints.filter((w) => w.id !== id);
    const fallbackId = nextWps[0].id;
    setScene((prev) => {
      const curBg = resolveSceneBackground(prev);
      const cur360 = resolveScene360Config(curBg.bg360);
      return {
        ...prev,
        background: {
          ...curBg,
          bg360: { ...cur360, waypoints: nextWps },
        },
        viewBeats: prev.viewBeats.map((vb) =>
          vb.bg360
            ? {
                ...vb,
                bg360: {
                  ...vb.bg360,
                  waypointFromId:
                    vb.bg360.waypointFromId === id ? fallbackId : vb.bg360.waypointFromId,
                  waypointToId:
                    vb.bg360.waypointToId === id ? fallbackId : vb.bg360.waypointToId,
                },
              }
            : vb
        ),
      };
    });
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragMode !== 'off') {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStateRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        origX: dragMode === 'char' ? outputCfg.charOffsetX : bgCfg.imageOffsetX,
        origY: dragMode === 'char' ? outputCfg.charOffsetY : bgCfg.imageOffsetY,
        target: dragMode,
      };
      return;
    }

    if (bgCfg.mode !== 'bg360') return;

    if (floorEdit360Mode === 'place_waypoint') {
      if (e.button !== 0) return;
      const cam = exprForStage.bg360;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStateRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        origX: 0,
        origY: 0,
        target: 'place_orbit360',
        origYaw: cam?.camYawDeg ?? bg360Cfg.defaultYawDeg,
        origPitch: cam?.camPitchDeg ?? bg360Cfg.defaultPitchDeg,
        fovDeg: cam?.fovDeg ?? bg360Cfg.defaultFovDeg,
        hasMoved: false,
      };
      return;
    }

    // Orbit 360° camera directly on canvas
    const cam = frameEval.expr.bg360;
    const targetBeat = activeViewBeat ?? frameEval.activeViewBeat ?? scene.viewBeats[0];
    if (!targetBeat) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: 0,
      origY: 0,
      target: 'orbit360',
      origYaw: cam?.camYawDeg ?? bg360Cfg.defaultYawDeg,
      origPitch: cam?.camPitchDeg ?? bg360Cfg.defaultPitchDeg,
      fovDeg: cam?.fovDeg ?? bg360Cfg.defaultFovDeg,
      beatId: targetBeat.id,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ds = dragStateRef.current;
    if (ds && ds.active) {
      const rect = e.currentTarget.getBoundingClientRect();
      if (ds.target === 'place_orbit360') {
        const dxPx = e.clientX - ds.startX;
        const dyPx = e.clientY - ds.startY;
        if (!ds.hasMoved && Math.hypot(dxPx, dyPx) < 5) {
          return;
        }
        ds.hasMoved = true;
        setHoverFloorHit360(null);
        const fov = ds.fovDeg ?? 62;
        const dYaw = -(dxPx / Math.max(1, rect.height)) * fov * 1.15;
        const dPitch = (dyPx / Math.max(1, rect.height)) * fov * 1.15;
        const rawYaw = (ds.origYaw ?? 0) + dYaw;
        const wrappedYaw = (((rawYaw + 180) % 360) + 360) % 360 - 180;
        const nextYaw = Number(wrappedYaw.toFixed(1));
        const nextPitch = Number(
          Math.max(-65, Math.min(65, (ds.origPitch ?? -8) + dPitch)).toFixed(1)
        );
        setInspectOrbit360({ yawDeg: nextYaw, pitchDeg: nextPitch });
        return;
      }
      if (ds.target === 'orbit360' && ds.beatId) {
        const fov = ds.fovDeg ?? 62;
        const dxPx = e.clientX - ds.startX;
        const dyPx = e.clientY - ds.startY;
        const dYaw = -(dxPx / Math.max(1, rect.height)) * fov * 1.15;
        const dPitch = (dyPx / Math.max(1, rect.height)) * fov * 1.15;
        const rawYaw = (ds.origYaw ?? 0) + dYaw;
        const wrappedYaw = (((rawYaw + 180) % 360) + 360) % 360 - 180;
        const nextYaw = Number(wrappedYaw.toFixed(1));
        const nextPitch = Number(
          Math.max(-65, Math.min(65, (ds.origPitch ?? -8) + dPitch)).toFixed(1)
        );
        updateViewBeat(ds.beatId, {
          bg360: {
            ...(sceneRef.current.viewBeats.find((v) => v.id === ds.beatId)?.bg360 || {}),
            cameraMode: 'manual',
            camYawDeg: nextYaw,
            camPitchDeg: nextPitch,
          },
        });
        return;
      }
      const dxNorm = ((e.clientX - ds.startX) / Math.max(1, rect.width)) * 2;
      const dyNorm = ((e.clientY - ds.startY) / Math.max(1, rect.height)) * 2;
      const nextX = Math.max(-1, Math.min(1, Number((ds.origX + dxNorm).toFixed(3))));
      const nextY = Math.max(-1, Math.min(1, Number((ds.origY + dyNorm).toFixed(3))));
      if (ds.target === 'char') {
        updateOutput({ charOffsetX: nextX, charOffsetY: nextY });
      } else if (ds.target === 'bg') {
        updateBackground({ imageOffsetX: nextX, imageOffsetY: nextY });
      }
      return;
    }

    if (bgCfg.mode === 'bg360' && dragMode === 'off' && floorEdit360Mode === 'place_waypoint') {
      const hit = raycastCanvasPointToFloor(e.currentTarget, e.clientX, e.clientY);
      setHoverFloorHit360(hit.hit ? { x: hit.x, z: hit.z } : null);
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ds = dragStateRef.current;
    if (ds?.active) {
      dragStateRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      if (ds.target === 'place_orbit360' && !ds.hasMoved && e.type !== 'pointercancel') {
        const hit = raycastCanvasPointToFloor(e.currentTarget, e.clientX, e.clientY);
        if (!hit.hit) {
          setNotice('Haz clic debajo de la línea del horizonte para marcar un punto en el suelo.');
          return;
        }
        if (movingWaypointId360) {
          handleMoveFloorWaypoint(movingWaypointId360, hit.x, hit.z);
        } else {
          handleAddFloorWaypoint(hit.x, hit.z);
        }
      }
    }
  };

  // Apply parsed transcript & only auto-direct once Audio + JSON are both present (or explicit Demo)
  const applyParsedTranscript = (
    parsed: ParsedTranscript,
    sourceName: string,
    keepAudioDuration?: number,
    opts?: { preserveExistingBeats?: boolean; noticeOverride?: string; skipSnap?: boolean }
  ) => {
    const finalDur = keepAudioDuration
      ? Math.max(keepAudioDuration, parsed.durationSec)
      : parsed.durationSec;
    const isOyeAndrea = sourceName === 'Oye-Andrea_e1949f48.json';
    const hasAudioNow = Boolean(audioUrlRef.current && decodedAudioRef.current);
    const decoded = decodedAudioRef.current;

    const enrichWithAudio = (input: ParsedTranscript): { transcript: ParsedTranscript; adjustedCount: number } => {
      if (!decoded) return { transcript: input, adjustedCount: 0 };
      const env = computeFullClipRmsEnvelope(decoded.pcm, decoded.sampleRate, LIP_SYNC_CONFIG.alignStepSec);
      const withRate: ParsedTranscript =
        env.syllableRatePerSec > 0
          ? { ...input, audioSyllableRatePerSec: Number(env.syllableRatePerSec.toFixed(2)) }
          : input;
      const shouldSnap =
        !opts?.skipSnap &&
        withRate.sourceFormat !== 'elevenlabs_tts_alignment' &&
        !sourceName.startsWith('Offline:');
      const snapRes = shouldSnap
        ? snapWordsToAudio(withRate, decoded.pcm, decoded.sampleRate)
        : { transcript: withRate, adjustedCount: 0 };
      const emphasized = applyWordEmphasisToTranscript(
        snapRes.transcript,
        decoded.pcm,
        decoded.sampleRate
      );
      return { transcript: emphasized, adjustedCount: snapRes.adjustedCount };
    };

    const baseTranscript = { ...parsed, durationSec: finalDur };
    const { transcript: normalizedTranscript, adjustedCount } = enrichWithAudio(baseTranscript);
    const adjustSuffix = adjustedCount > 0 ? ` (${adjustedCount} palabras corregidas)` : '';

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
        opts.noticeOverride
          ? `${opts.noticeOverride}${adjustSuffix}`
          : `Lip-sync actualizado (${normalizedTranscript.phonemes.length} fonemas) conservando tus bloques de actuación y cámara.${adjustSuffix}`
      );
      return;
    }

    // Do not auto-build full direction from standalone JSON if audio is still missing
    if (!hasAudioNow && !isOyeAndrea) {
      setScene((prev) => ({
        ...prev,
        transcriptName: sourceName,
        durationSec: finalDur,
        transcript: normalizedTranscript,
        viewBeats: [
          {
            id: 'vb_0',
            startSec: 0,
            endSec: finalDur,
            ang: prev.viewBeats[0]?.ang ?? 'q3',
            flipX: prev.viewBeats[0]?.flipX ?? false,
            framing: prev.viewBeats[0]?.framing ?? 'bust',
            transition: 'cut',
            transitionFrames: 6,
          },
        ],
        gestureBeats: [
          {
            id: 'gb_0',
            startSec: 0,
            endSec: finalDur,
            gestureId: 'escucha_neutro',
          },
        ],
        accents: [],
      }));
      setWaveformBars(buildSpeechEnvelopeBars(parsed.words, finalDur, 180));
      setSelectedViewBeatId('vb_0');
      setSelectedGestureBeatId('gb_0');
      setTimeSec(0);
      setPlaying(false);
      const wordCount = parsed.words.filter((w) => !w.isAmbientTag).length;
      setNotice(
        `JSON "${sourceName}" cargado (${wordCount} palabras). Carga ahora el archivo de audio para completar los requisitos y construir la escena.`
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
      opts?.noticeOverride
        ? `${opts.noticeOverride}${adjustSuffix}`
        : isOyeAndrea
          ? 'Demo "Oye Andrea" cargado (solo vista previa JSON). Carga un audio si deseas dirigir con IA/Reglas o exportar video.'
          : `Transcritas ${normalizedTranscript.words.filter((w) => !w.isAmbientTag).length} palabras${adjustSuffix} y autogenerados ${directed.gestureBeats.length} bloques de actuación + ${directed.viewBeats.length} cambios de vista.`
    );
  };

  type DecodedAudioPayload = {
    file: File;
    url: string;
    durationSec: number;
    bars: number[];
    pcm: Float32Array;
    sampleRate: number;
  };

  const applyLoadedAudioToScene = (
    payload: DecodedAudioPayload,
    mode: 'replace_scene' | 'audio_only'
  ) => {
    pendingAudioUrlRef.current = null;
    setPendingAudioReplace(null);
    const prevSceneSnap = sceneRef.current;
    if (audioBlob && prevSceneSnap.audioName) {
      audioUndoCacheRef.current.set(prevSceneSnap.audioName, {
        blob: audioBlob,
        name: prevSceneSnap.audioName,
      });
    }
    audioUndoCacheRef.current.set(payload.file.name, {
      blob: payload.file,
      name: payload.file.name,
    });
    const mustReplaceBecauseAiJson =
      isAiGeneratedTranscript(prevSceneSnap.transcript, prevSceneSnap.transcriptName);
    const effectiveMode =
      mode === 'audio_only' && mustReplaceBecauseAiJson ? 'replace_scene' : mode;
    decodedAudioRef.current = { pcm: payload.pcm, sampleRate: payload.sampleRate };
    replaceAudioUrl(payload.url);
    setAudioBlob(payload.file);
    void saveActiveSceneAudio(payload.file, payload.file.name);
    setWaveformBars(payload.bars);

    if (effectiveMode === 'replace_scene') {
      const freshBaseName =
        payload.file.name.replace(/\.[^/.]+$/, '').trim().slice(0, 42) || 'Escena 01';
      setScene((prev) => ({
        ...prev,
        name:
          prev.name === 'Escena 01' || prev.name === 'Oye Andrea (Furia)'
            ? freshBaseName
            : prev.name,
        audioName: payload.file.name,
        transcriptName: null,
        transcript: null,
        durationSec: payload.durationSec,
        viewBeats: [
          {
            id: 'vb_0',
            startSec: 0,
            endSec: payload.durationSec,
            ang: prev.viewBeats[0]?.ang ?? 'q3',
            flipX: prev.viewBeats[0]?.flipX ?? false,
            framing: prev.viewBeats[0]?.framing ?? 'bust',
            transition: 'cut',
            transitionFrames: 6,
          },
        ],
        gestureBeats: [
          {
            id: 'gb_0',
            startSec: 0,
            endSec: payload.durationSec,
            gestureId: 'escucha_neutro',
          },
        ],
        accents: [],
        sceneGestures: undefined,
        sceneAnimatedGestures: undefined,
        pinnedCastIds: [],
      }));
      setSelectedViewBeatId('vb_0');
      setSelectedGestureBeatId('gb_0');
      setSelectedAccentId(null);
      setSelectedWordIdx(null);
      setAiProposal(null);
      setImportValidation(null);
      setTimeSec(0);
      setPlaying(false);
      setLipSyncRegenerateBeats(true);
      setShowLipSyncModal(true);
      setNotice(
        `Escena reemplazada con "${payload.file.name}" (${payload.durationSec.toFixed(2)}s). Genera o importa el JSON de lip-sync para construir la escena.`
      );
      return;
    }

    const cur = sceneRef.current;
    const hadTranscript = Boolean(cur.transcript);
    const shouldBuildInitialFromPendingJson =
      hadTranscript &&
      !hasCustomSceneDirection(cur) &&
      cur.transcriptName !== 'Oye-Andrea_e1949f48.json';

    if (shouldBuildInitialFromPendingJson && cur.transcript) {
      const nextDur = Math.max(payload.durationSec, cur.transcript.durationSec);
      const env = computeFullClipRmsEnvelope(payload.pcm, payload.sampleRate, LIP_SYNC_CONFIG.alignStepSec);
      const baseWithRate: ParsedTranscript = {
        ...cur.transcript,
        durationSec: nextDur,
        ...(env.syllableRatePerSec > 0 ? { audioSyllableRatePerSec: Number(env.syllableRatePerSec.toFixed(2)) } : {}),
      };
      const aligned =
        baseWithRate.sourceFormat !== 'elevenlabs_tts_alignment' && !cur.transcriptName?.startsWith('Offline:')
          ? snapWordsToAudio(baseWithRate, payload.pcm, payload.sampleRate).transcript
          : baseWithRate;
      const emphasized = applyWordEmphasisToTranscript(
        aligned,
        payload.pcm,
        payload.sampleRate
      );
      const directed = autoDirectSceneFromTranscript(
        emphasized,
        bundle.capabilities,
        effectiveGestures,
        effectiveAllAnimatedGestures
      );
      setScene((prev) => ({
        ...prev,
        audioName: payload.file.name,
        durationSec: nextDur,
        transcript: emphasized,
        viewBeats: directed.viewBeats,
        gestureBeats: directed.gestureBeats,
        accents: directed.accents,
      }));
      setSelectedViewBeatId(directed.viewBeats[0]?.id ?? 'vb_0');
      setSelectedGestureBeatId(directed.gestureBeats[0]?.id ?? 'gb_0');
      setNotice(
        `Audio "${payload.file.name}" vinculado al JSON previo (${nextDur.toFixed(2)}s). Escena base construida y lista.`
      );
      return;
    }

    setScene((prev) => {
      const nextDur = prev.transcript
        ? Math.max(payload.durationSec, prev.transcript.durationSec)
        : payload.durationSec;
      const updatedViews = prev.viewBeats.map((v, i) =>
        i === prev.viewBeats.length - 1 ? { ...v, endSec: nextDur } : v
      );
      const updatedGestures = prev.gestureBeats.map((g, i) =>
        i === prev.gestureBeats.length - 1 ? { ...g, endSec: nextDur } : g
      );
      let nextTranscript = prev.transcript;
      if (nextTranscript) {
        const env = computeFullClipRmsEnvelope(payload.pcm, payload.sampleRate, LIP_SYNC_CONFIG.alignStepSec);
        const withRate: ParsedTranscript =
          env.syllableRatePerSec > 0
            ? { ...nextTranscript, audioSyllableRatePerSec: Number(env.syllableRatePerSec.toFixed(2)) }
            : nextTranscript;
        const aligned =
          withRate.sourceFormat !== 'elevenlabs_tts_alignment' && !prev.transcriptName?.startsWith('Offline:')
            ? snapWordsToAudio(withRate, payload.pcm, payload.sampleRate).transcript
            : withRate;
        nextTranscript = applyWordEmphasisToTranscript(aligned, payload.pcm, payload.sampleRate);
      }
      return {
        ...prev,
        audioName: payload.file.name,
        durationSec: nextDur,
        transcript: nextTranscript,
        viewBeats: updatedViews,
        gestureBeats: updatedGestures,
      };
    });

    if (!hadTranscript) {
      setNotice(
        `Audio "${payload.file.name}" cargado (${payload.durationSec.toFixed(2)}s). Completa el JSON con Sincronizar Boca.`
      );
      setLipSyncRegenerateBeats(true);
      setShowLipSyncModal(true);
    } else {
      setNotice(
        `Pista de audio actualizada a "${payload.file.name}" (${payload.durationSec.toFixed(2)}s) conservando la dirección actual.`
      );
    }
  };

  const handleDismissPendingAudioReplace = () => {
    if (pendingAudioUrlRef.current) {
      URL.revokeObjectURL(pendingAudioUrlRef.current);
      pendingAudioUrlRef.current = null;
    }
    setPendingAudioReplace(null);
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
      const url = URL.createObjectURL(file);
      const cur = sceneRef.current;
      const isRelinkSameFileAfterReload = Boolean(
        !audioUrlRef.current && cur.audioName && cur.audioName === file.name
      );
      const hasExistingSceneContent = Boolean(
        audioUrlRef.current || cur.transcript || hasCustomSceneDirection(cur)
      );

      const forceReplaceForAiJson = isAiGeneratedTranscript(cur.transcript, cur.transcriptName);
      if (hasExistingSceneContent && !isRelinkSameFileAfterReload && !forceReplaceForAiJson) {
        if (pendingAudioUrlRef.current) {
          URL.revokeObjectURL(pendingAudioUrlRef.current);
        }
        pendingAudioUrlRef.current = url;
        setPendingAudioReplace({ file, url, durationSec, bars, pcm, sampleRate });
        return;
      }

      applyLoadedAudioToScene(
        { file, url, durationSec, bars, pcm, sampleRate },
        forceReplaceForAiJson ? 'replace_scene' : 'audio_only'
      );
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
    const reqSeq = audioUploadSeqRef.current;
    const targetAudioName = sceneRef.current.audioName || 'audio';
    const decoded = decodedAudioRef.current;
    const audioDurSec =
      decoded && decoded.sampleRate > 0
        ? decoded.pcm.length / decoded.sampleRate
        : audioRef.current?.duration && Number.isFinite(audioRef.current.duration)
          ? audioRef.current.duration
          : undefined;
    const MAX_CLIENT_AUDIO_BYTES = 18 * 1024 * 1024;
    const shouldChunkOrDownsample = Boolean(
      decoded &&
        ((audioDurSec && audioDurSec > LIP_SYNC_CONFIG.aiChunkThresholdSec) ||
          targetBlob.size > MAX_CLIENT_AUDIO_BYTES)
    );
    if (targetBlob.size > MAX_CLIENT_AUDIO_BYTES && !shouldChunkOrDownsample) {
      const msg =
        'El audio supera los 18 MB permitidos para el servidor. Usa "Generar Local (Offline)" o comprime el archivo (MP3/M4A).';
      setLipSyncError(msg);
      setNotice(msg);
      return;
    }

    lipSyncAbortRef.current?.abort();
    const controller = new AbortController();
    lipSyncAbortRef.current = controller;
    setLipSyncError(null);
    setLipSyncLoading(true);
    setLipSyncMode('ai');
    try {
      const requestLipSyncChunk = async (
        chunkBlob: Blob,
        mime: string,
        chunkDur?: number
      ): Promise<ParsedTranscript> => {
        const base64 = await blobToBase64(chunkBlob);
        if (reqSeq !== audioUploadSeqRef.current || controller.signal.aborted) {
          throw new Error('Abortado');
        }
        const res = await fetch('/api/audio/lipsync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: base64,
            mimeType: mime,
            ...(chunkDur ? { durationSec: Number(chunkDur.toFixed(3)) } : {}),
          }),
          signal: controller.signal,
        });
        if (reqSeq !== audioUploadSeqRef.current || controller.signal.aborted) {
          throw new Error('Abortado');
        }
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || `Error del servidor (${res.status})`);
        }
        const data = await res.json();
        return parseElevenLabsJson(data);
      };

      let parsedTranscript: ParsedTranscript;
      if (decoded && shouldChunkOrDownsample) {
        const chunks = planAudioChunksForLipSync(decoded.pcm, decoded.sampleRate);
        const chunkResults: ChunkedAiTranscriptInput[] = [];
        for (const ch of chunks) {
          const parsedChunk = await requestLipSyncChunk(ch.wavBlob, 'audio/wav', ch.durationSec);
          chunkResults.push({
            chunkStartSec: ch.chunkStartSec,
            coreStartSec: ch.coreStartSec,
            coreEndSec: ch.coreEndSec,
            transcript: parsedChunk,
          });
        }
        parsedTranscript = mergeChunkedAiTranscripts(chunkResults, audioDurSec);
      } else {
        const mimeType = targetBlob.type || 'audio/mp3';
        parsedTranscript = await requestLipSyncChunk(targetBlob, mimeType, audioDurSec);
      }

      if (reqSeq !== audioUploadSeqRef.current || controller.signal.aborted) return;

      const preserveBeats =
        hasCustomSceneDirection(sceneRef.current) && !lipSyncRegenerateBeats;

      let finalTranscript = parsedTranscript;
      let noticeText = `Lip-sync con IA completado para "${targetAudioName}".`;
      let usedSkipSnap = false;

      if (decoded) {
        const snapRes = snapWordsToAudio(parsedTranscript, decoded.pcm, decoded.sampleRate);
        const health = assessAiTranscriptHealth(snapRes.transcript, decoded.pcm, decoded.sampleRate);
        if (health.exceedsSilenceThreshold) {
          const offlineFallback = extractOfflineLipSync(decoded.pcm, decoded.sampleRate);
          const spokenCount = parsedTranscript.words.filter((w) => !w.isAmbientTag && !w.isWhitespace).length;
          if (health.hasRealSpeechInAudio && spokenCount >= 2 && offlineFallback.words.length > 0) {
            finalTranscript = recoverAiWordsOntoAcousticBursts(
              parsedTranscript,
              offlineFallback,
              decoded.pcm,
              decoded.sampleRate
            );
            usedSkipSnap = true;
            noticeText = `Desfase alto en IA detectado; diálogo re-anclado al audio real (${spokenCount} palabras).`;
          } else if (offlineFallback.phonemes.length > 0) {
            finalTranscript = offlineFallback;
            usedSkipSnap = true;
            noticeText = 'La respuesta de IA no coincidía con el audio; se aplicó respaldo Offline.';
          }
        } else {
          finalTranscript = snapRes.transcript;
          usedSkipSnap = true;
          noticeText =
            snapRes.adjustedCount > 0
              ? `Lip-sync con IA completado para "${targetAudioName}" (${snapRes.adjustedCount} palabras corregidas).`
              : `Lip-sync con IA completado para "${targetAudioName}".`;
        }
      }

      applyParsedTranscript(finalTranscript, `IA: ${targetAudioName}`, audioDurSec, {
        preserveExistingBeats: preserveBeats,
        noticeOverride: noticeText,
        skipSnap: usedSkipSnap,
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
    if (!hasLoadedAudio || !scene.transcript) {
      setNotice(
        'Requisitos incompletos: necesitas tener cargados tanto el Audio como el JSON de transcripción para construir la escena.'
      );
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
    const merged = mergeProposalWithLocks(
      {
        viewBeats: scene.viewBeats,
        gestureBeats: scene.gestureBeats,
        accents: scene.accents,
      },
      directed,
      scene.trackLocks
    );
    setScene((prev) => ({
      ...prev,
      viewBeats: merged.viewBeats,
      gestureBeats: merged.gestureBeats,
      accents: merged.accents,
    }));
    setSelectedViewBeatId(merged.viewBeats[0]?.id ?? 'vb_0');
    setSelectedGestureBeatId(merged.gestureBeats[0]?.id ?? 'gb_0');
    const lockNote =
      merged.keptLockedCount > 0 ? ` (${merged.keptLockedCount} bloque(s) protegidos conservados).` : '.';
    setNotice(
      isOyeAndrea
        ? `Dirección furiosa de "Oye Andrea" reaplicada${lockNote}`
        : `Reglas locales reaplicadas a la escena${lockNote}`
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

  const activeLoopBeat =
    inspectorTab === 'bloque' && bloqueSubTab === 'view' ? activeViewBeat : activeGestureBeat;
  const playbackLoopBounds = useMemo(
    () => resolvePlaybackLoopBounds(loopMode, scene.durationSec, activeLoopBeat),
    [loopMode, scene.durationSec, activeLoopBeat]
  );
  loopBoundsRef.current = playbackLoopBounds;

  const cycleLoopMode = () => {
    setLoopMode((prev) => (prev === 'off' ? 'scene' : prev === 'scene' ? 'beat' : 'off'));
  };

  useEffect(() => {
    setSceneBrowsUnlocked(false);
  }, [activeGestureBeat?.id]);

  const syncAudioWithHistoryScene = (nextScene: SceneProject) => {
    const targetName = nextScene.audioName;
    if (!targetName) {
      if (audioRef.current && !audioRef.current.paused) audioRef.current.pause();
      replaceAudioUrl(null);
      setAudioBlob(null);
      void saveActiveSceneAudio(null, null);
      decodedAudioRef.current = null;
      setWaveformBars(new Array(180).fill(0.08));
      return;
    }
    const cached = audioUndoCacheRef.current.get(targetName);
    if (cached) {
      const nextUrl = URL.createObjectURL(cached.blob);
      replaceAudioUrl(nextUrl);
      setAudioBlob(cached.blob);
      void saveActiveSceneAudio(cached.blob, cached.name);
      cached.blob
        .arrayBuffer()
        .then((buf) => decodeAudioWaveform(buf, 180))
        .then(({ bars, pcm, sampleRate }) => {
          decodedAudioRef.current = { pcm, sampleRate };
          setWaveformBars(bars);
        })
        .catch(() => {});
    }
  };

  const handleUndoScene = () => {
    const prevName = sceneRef.current.audioName;
    const res = undoSceneHistory(sceneHistoryRef.current, sceneRef.current);
    if (!res) return;
    sceneRef.current = res.scene;
    sceneHistoryRef.current = res.history;
    setSceneRaw(res.scene);
    setSceneHistory(res.history);
    if (res.scene.audioName !== prevName) {
      syncAudioWithHistoryScene(res.scene);
    }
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
    const prevName = sceneRef.current.audioName;
    const res = redoSceneHistory(sceneHistoryRef.current, sceneRef.current);
    if (!res) return;
    sceneRef.current = res.scene;
    sceneHistoryRef.current = res.history;
    setSceneRaw(res.scene);
    setSceneHistory(res.history);
    if (res.scene.audioName !== prevName) {
      syncAudioWithHistoryScene(res.scene);
    }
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
      transitionFrames: Math.max(6, Math.min(12, target.transitionFrames || 6)),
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
    const dupVb = res.viewBeats.find((v) => v.id === res.duplicatedId);
    if (dupVb) {
      seekTo(Math.min(dupVb.endSec - 0.001, dupVb.startSec + 0.005), { syncBeats: false });
    }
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
    const dupGb = res.gestureBeats.find((g) => g.id === res.duplicatedId);
    if (dupGb) {
      seekTo(Math.min(dupGb.endSec - 0.001, dupGb.startSec + 0.005), { syncBeats: false });
    }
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
    const { action, gesture, targetBeatId, sourceSceneGestureId } = pendingGestureCommit;

    if (action === 'revert') {
      setScene((prev) => ({
        ...prev,
        sceneGestures: (prev.sceneGestures || []).filter((g) => g.id !== gesture.id),
      }));
      setNotice(`"${gesture.name}" restaurada a su versión original de Biblioteca.`);
      return;
    }

    if (action === 'save_library') {
      const oldId =
        sourceSceneGestureId || (gesture.id.startsWith('scene_') ? undefined : gesture.id);
      setScene((prev) => ({
        ...prev,
        sceneGestures: (prev.sceneGestures || []).filter(
          (g) => g.id !== gesture.id && (!oldId || g.id !== oldId)
        ),
        pinnedCastIds: Array.from(
          new Set([
            ...(prev.pinnedCastIds || []).filter(
              (id) => !sourceSceneGestureId || id !== sourceSceneGestureId
            ),
            gesture.id,
          ])
        ),
        gestureBeats: prev.gestureBeats.map((b) => {
          if (targetBeatId && b.id === targetBeatId) {
            return { ...b, gestureId: gesture.id, overrides: undefined };
          }
          if (oldId && oldId !== gesture.id && b.gestureId === oldId) {
            return { ...b, gestureId: gesture.id };
          }
          return b;
        }),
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

  const handleOpenGestureInStudio = (
    gesture: GestureAction,
    isNew: boolean,
    options?: { targetBeatId?: string }
  ) => {
    setPlaying(false);
    const isMasterOverride =
      !isNew && library.some((m) => m.id === gesture.id);
    const resolvedTargetBeatId = options
      ? options.targetBeatId
      : isNew || activeGestureBeat?.gestureId === gesture.id
        ? activeGestureBeat?.id
        : undefined;
    onEditGestureInStudio({
      gesture: {
        ...gesture,
        patch: {
          ...gesture.patch,
          reactions: gesture.patch.reactions ? { ...gesture.patch.reactions } : {},
        },
      },
      sceneName: scene.name,
      targetBeatId: resolvedTargetBeatId,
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

  const handleOpenNewSceneDialog = () => {
    setNewSceneNameDraft(
      scene.name && scene.name !== 'Oye Andrea (Furia)' ? 'Escena 01' : 'Escena 01'
    );
    setShowNewSceneModal(true);
  };

  const handleCommitSceneName = () => {
    const trimmed = sceneNameDraft.trim() || 'Escena 01';
    setIsEditingSceneName(false);
    if (trimmed !== scene.name) {
      setScene((prev) => ({ ...prev, name: trimmed }));
    }
  };

  const handleResetSceneLifecycle = (mode: 'blank' | 'discard_direction') => {
    setPlaying(false);
    setTimeSec(0);
    setSelectedWordIdx(null);
    setSelectedAccentId(null);
    setAiProposal(null);
    setImportValidation(null);
    setShowNewSceneModal(false);

    if (mode === 'discard_direction') {
      const dur = Math.max(0.5, sceneRef.current.durationSec || 12);
      setScene((prev) => ({
        ...prev,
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
      }));
      setSelectedViewBeatId('vb_0');
      setSelectedGestureBeatId('gb_0');
      setNotice(
        'Montaje descartado: pistas de vista, actuación y acentos restablecidos conservando tu audio, guion y escenario.'
      );
      return;
    }

    audioUploadSeqRef.current += 1;
    lipSyncAbortRef.current?.abort();
    lipSyncAbortRef.current = null;
    decodedAudioRef.current = null;
    if (audioRef.current && !audioRef.current.paused) audioRef.current.pause();
    replaceAudioUrl(null);
    setAudioBlob(null);
    void saveActiveSceneAudio(null, null);
    setLipSyncLoading(false);
    setLipSyncMode('idle');
    setLipSyncError(null);
    setWaveformBars(new Array(180).fill(0.08));

    const fresh = createDefaultSceneProject();
    fresh.name = newSceneNameDraft.trim() || 'Escena 01';
    if (keepVisualSetupOnNew) {
      fresh.output = resolveSceneOutput(sceneRef.current);
      fresh.background = resolveSceneBackground(sceneRef.current);
      fresh.animationStyle = sceneRef.current.animationStyle;
      fresh.channelCadence = sceneRef.current.channelCadence;
    } else {
      handleClearBgImage();
      handleClearCubemap();
    }

    const cleanHistory = resetSceneHistory();
    sceneRef.current = fresh;
    sceneHistoryRef.current = cleanHistory;
    setSceneRaw(fresh);
    setSceneHistory(cleanHistory);
    setSelectedViewBeatId(fresh.viewBeats[0]?.id ?? 'vb_0');
    setSelectedGestureBeatId(fresh.gestureBeats[0]?.id ?? 'gb_0');
    setShowExportPanel(false);
    setShowAiPanel(false);
    setNotice(
      `Nueva escena "${fresh.name}" iniciada. Sube un archivo de audio y su JSON de sincronización para construirla.`
    );
  };

  const discardScenePairWithUndo = (reason: 'audio' | 'json') => {
    const cur = sceneRef.current;
    if (audioBlob && cur.audioName) {
      audioUndoCacheRef.current.set(cur.audioName, {
        blob: audioBlob,
        name: cur.audioName,
      });
    }
    audioUploadSeqRef.current += 1;
    decodedAudioRef.current = null;
    if (audioRef.current && !audioRef.current.paused) audioRef.current.pause();
    replaceAudioUrl(null);
    setAudioBlob(null);
    void saveActiveSceneAudio(null, null);
    setPlaying(false);
    setTimeSec(0);
    setSelectedWordIdx(null);
    setSelectedAccentId(null);
    setSelectedViewBeatId('vb_0');
    setSelectedGestureBeatId('gb_0');
    setAiProposal(null);
    setImportValidation(null);
    setWaveformBars(new Array(180).fill(0.08));
    setScene((prev) => createClearedPairedScene(prev, 12));
    setNotice(
      reason === 'audio'
        ? 'Audio eliminado: también se descartó el JSON y la escena. Usa Ctrl+Z para revertir.'
        : 'JSON eliminado: también se descartó el audio y la escena. Usa Ctrl+Z para revertir.'
    );
  };

  const handleClearAudio = () => {
    discardScenePairWithUndo('audio');
  };

  const handleClearTranscript = () => {
    discardScenePairWithUndo('json');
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
    cycleLoop: cycleLoopMode,
    toggleMute: () => setIsAudioMuted((m) => !m),
    toggleShortcuts: () => setShowShortcutsModal((v) => !v),
    jumpBoundary: (toEnd: boolean) => {
      setPlaying(false);
      const b = loopBoundsRef.current;
      seekTo(toEnd ? b.endSec : b.startSec);
    },
    stepFrames: (deltaFrames: number) => {
      setPlaying(false);
      const nextT = Math.max(
        0,
        Math.min(sceneRef.current.durationSec, timeSec + deltaFrames / BASE_SCENE_FPS)
      );
      seekTo(Number(nextT.toFixed(3)));
    },
    exporting: Boolean(exportProgress?.active),
    modalBlocked:
      showLipSyncModal ||
      showNewSceneModal ||
      Boolean(pendingAudioReplace) ||
      showShortcutsModal,
    closeActiveModal: () => {
      if (showShortcutsModal) {
        setShowShortcutsModal(false);
      } else if (pendingAudioReplace) {
        handleDismissPendingAudioReplace();
      } else if (showNewSceneModal) {
        setShowNewSceneModal(false);
      } else if (showLipSyncModal && !lipSyncLoading) {
        setShowLipSyncModal(false);
      }
    },
  });
  shortcutsRef.current = {
    undo: handleUndoScene,
    redo: handleRedoScene,
    split: handleSplitSelectedAtPlayhead,
    duplicate: handleDuplicateSelected,
    remove: handleDeleteSelected,
    togglePlay: () => setPlaying((p) => !p),
    cycleLoop: cycleLoopMode,
    toggleMute: () => setIsAudioMuted((m) => !m),
    toggleShortcuts: () => setShowShortcutsModal((v) => !v),
    jumpBoundary: (toEnd: boolean) => {
      setPlaying(false);
      const b = loopBoundsRef.current;
      seekTo(toEnd ? b.endSec : b.startSec);
    },
    stepFrames: (deltaFrames: number) => {
      setPlaying(false);
      const nextT = Math.max(
        0,
        Math.min(sceneRef.current.durationSec, timeSec + deltaFrames / BASE_SCENE_FPS)
      );
      seekTo(Number(nextT.toFixed(3)));
    },
    exporting: Boolean(exportProgress?.active),
    modalBlocked:
      showLipSyncModal ||
      showNewSceneModal ||
      Boolean(pendingAudioReplace) ||
      showShortcutsModal,
    closeActiveModal: () => {
      if (showShortcutsModal) {
        setShowShortcutsModal(false);
      } else if (pendingAudioReplace) {
        handleDismissPendingAudioReplace();
      } else if (showNewSceneModal) {
        setShowNewSceneModal(false);
      } else if (showLipSyncModal && !lipSyncLoading) {
        setShowLipSyncModal(false);
      }
    },
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (shortcutsRef.current.modalBlocked) {
        if (e.key === 'Escape') {
          e.preventDefault();
          shortcutsRef.current.closeActiveModal();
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
      } else if (e.key === 'Home') {
        e.preventDefault();
        shortcutsRef.current.jumpBoundary(false);
      } else if (e.key === 'End') {
        e.preventDefault();
        shortcutsRef.current.jumpBoundary(true);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        shortcutsRef.current.remove();
      } else if (key === 's') {
        e.preventDefault();
        shortcutsRef.current.split();
      } else if (key === 'd') {
        e.preventDefault();
        shortcutsRef.current.duplicate();
      } else if (key === 'l') {
        e.preventDefault();
        shortcutsRef.current.cycleLoop();
      } else if (key === 'm') {
        e.preventDefault();
        shortcutsRef.current.toggleMute();
      } else if (e.key === '?') {
        e.preventDefault();
        shortcutsRef.current.toggleShortcuts();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const timelineRuler = useMemo(
    () => computeTimelineRulerTicks(scene.durationSec, timelineZoom),
    [scene.durationSec, timelineZoom]
  );

  const clientXToTimelineSec = (clientX: number): number => {
    const el = timelineRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * sceneRef.current.durationSec;
  };

  const handleSetTimelineZoom = (nextZoomRaw: number) => {
    const nextZoom = Number(Math.max(1, Math.min(8, nextZoomRaw)).toFixed(2));
    setTimelineZoom(nextZoom);
    const scroller = timelineScrollRef.current;
    if (!scroller) return;
    const playFrac = Math.min(
      1,
      Math.max(0, timeSec / Math.max(0.1, sceneRef.current.durationSec))
    );
    window.requestAnimationFrame(() => {
      const s = timelineScrollRef.current;
      if (!s) return;
      const targetCenter = playFrac * s.scrollWidth;
      s.scrollLeft = Math.max(0, targetCenter - s.clientWidth * 0.5);
    });
  };

  type ActiveTimelineDrag =
    | { kind: 'scrub'; startX: number; hasMoved: boolean }
    | {
        kind: 'trim_beat';
        track: 'view' | 'gesture';
        leftBeatId: string;
        startX: number;
        hasMoved: boolean;
      }
    | {
        kind: 'drag_accent';
        accentId: string;
        startX: number;
        hasMoved: boolean;
      }
    | {
        kind: 'resize_accent';
        accentId: string;
        origTimeSec: number;
        startX: number;
        hasMoved: boolean;
      };

  const beginTimelineDrag = (
    initial: ActiveTimelineDrag,
    e: React.PointerEvent<HTMLElement>
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (timelineCleanupDragRef.current) {
      timelineCleanupDragRef.current();
      timelineCleanupDragRef.current = null;
    }
    const drag: ActiveTimelineDrag = { ...initial };
    isTrimmingBeatRef.current = drag.kind === 'trim_beat';
    if (drag.kind === 'scrub') {
      const t = clientXToTimelineSec(e.clientX);
      seekTo(t);
      setTimelineDragTooltip({
        label: `${formatTimecode(t)} · f${Math.round(t * BASE_SCENE_FPS)}`,
        timeSec: t,
      });
    }

    const onMove = (ev: PointerEvent) => {
      const movedPx = Math.abs(ev.clientX - drag.startX);
      if (movedPx >= 3) {
        drag.hasMoved = true;
      }
      if (drag.kind === 'scrub') {
        const t = clientXToTimelineSec(ev.clientX);
        seekTo(t);
        setTimelineDragTooltip({
          label: `${formatTimecode(t)} · f${Math.round(t * BASE_SCENE_FPS)}`,
          timeSec: t,
        });
        return;
      }
      if (drag.kind === 'trim_beat') {
        if (!drag.hasMoved && movedPx < 2) return;
        drag.hasMoved = true;
        const rawT = clientXToTimelineSec(ev.clientX);
        let boundaryT = rawT;
        if (drag.track === 'view') {
          const nextViewList = resizeAdjacentBeatBoundary(
            sceneRef.current.viewBeats,
            drag.leftBeatId,
            rawT,
            MIN_BEAT_DURATION_SEC,
            BASE_SCENE_FPS
          );
          boundaryT = nextViewList.find((b) => b.id === drag.leftBeatId)?.endSec ?? rawT;
          setScene(
            (prev) => ({
              ...prev,
              viewBeats: resizeAdjacentBeatBoundary(
                prev.viewBeats,
                drag.leftBeatId,
                rawT,
                MIN_BEAT_DURATION_SEC,
                BASE_SCENE_FPS
              ),
            }),
            { coalesceKey: `trim:vb:${drag.leftBeatId}` }
          );
        } else {
          const nextGestureList = resizeAdjacentBeatBoundary(
            sceneRef.current.gestureBeats,
            drag.leftBeatId,
            rawT,
            MIN_BEAT_DURATION_SEC,
            BASE_SCENE_FPS
          );
          boundaryT = nextGestureList.find((b) => b.id === drag.leftBeatId)?.endSec ?? rawT;
          setScene(
            (prev) => ({
              ...prev,
              gestureBeats: resizeAdjacentBeatBoundary(
                prev.gestureBeats,
                drag.leftBeatId,
                rawT,
                MIN_BEAT_DURATION_SEC,
                BASE_SCENE_FPS
              ),
            }),
            { coalesceKey: `trim:gb:${drag.leftBeatId}` }
          );
        }
        setTimelineDragTooltip({
          label: `Corte ${formatTimecode(boundaryT)} · f${Math.round(boundaryT * BASE_SCENE_FPS)}`,
          timeSec: boundaryT,
        });
        seekTo(boundaryT, { syncBeats: false });
        return;
      }
      if (drag.kind === 'drag_accent') {
        if (!drag.hasMoved) return;
        const rawT = clientXToTimelineSec(ev.clientX);
        setScene(
          (prev) => ({
            ...prev,
            accents: moveAccentMarkerTime(
              prev.accents,
              drag.accentId,
              rawT,
              prev.durationSec,
              BASE_SCENE_FPS
            ),
          }),
          { coalesceKey: `drag_ac:${drag.accentId}` }
        );
        const snappedT = snapTimeToFrame(
          Math.max(0, Math.min(sceneRef.current.durationSec - 0.04, rawT)),
          BASE_SCENE_FPS
        );
        setTimelineDragTooltip({
          label: `Marcador ${formatTimecode(snappedT)} · f${Math.round(snappedT * BASE_SCENE_FPS)}`,
          timeSec: snappedT,
        });
        seekTo(snappedT);
        return;
      }
      if (drag.kind === 'resize_accent') {
        if (!drag.hasMoved && movedPx < 2) return;
        drag.hasMoved = true;
        const endT = clientXToTimelineSec(ev.clientX);
        const desiredDur = Math.max(0.08, endT - drag.origTimeSec);
        setScene(
          (prev) => ({
            ...prev,
            accents: resizeAccentMarkerDuration(
              prev.accents,
              drag.accentId,
              desiredDur,
              0.08,
              2.0,
              BASE_SCENE_FPS
            ),
          }),
          { coalesceKey: `res_ac:${drag.accentId}` }
        );
        const clampedDur = Math.max(0.08, Math.min(2.0, snapTimeToFrame(desiredDur, BASE_SCENE_FPS)));
        setTimelineDragTooltip({
          label: `Duración ${clampedDur.toFixed(2)}s`,
          timeSec: Math.min(sceneRef.current.durationSec, drag.origTimeSec + clampedDur),
        });
      }
    };

    const cleanup = () => {
      isTrimmingBeatRef.current = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      timelineCleanupDragRef.current = null;
    };

    const onUp = () => {
      if (drag.hasMoved) {
        suppressTimelineClickRef.current = true;
        window.setTimeout(() => {
          suppressTimelineClickRef.current = false;
        }, 50);
      }
      setTimelineDragTooltip(null);
      cleanup();
    };

    timelineCleanupDragRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleTimelineScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressTimelineClickRef.current) return;
    seekTo(clientXToTimelineSec(e.clientX));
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
    if (!isSceneReadyForProduction) {
      setAiError(
        `Faltan requisitos obligatorios (${missingPrerequisiteLabels.join(' y ')}). Carga el Audio y el JSON antes de dirigir con IA.`
      );
      return;
    }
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

  const handleRunScopedAi = async (target: ScopedBeatTarget, note?: string) => {
    if (!isSceneReadyForProduction) {
      setNotice(
        `Faltan requisitos (${missingPrerequisiteLabels.join(' y ')}) para dirigir este bloque con IA.`
      );
      return;
    }
    const targetBeat =
      target.kind === 'view'
        ? scene.viewBeats.find((v) => v.id === target.beatId)
        : scene.gestureBeats.find((g) => g.id === target.beatId);
    if (!targetBeat) return;
    if (targetBeat.locked) {
      setNotice('Este bloque está bloqueado. Quita el candado antes de regenerarlo con IA.');
      return;
    }
    setScopedAiLoading(true);
    try {
      const instruction = buildScopedAiInstruction(scene, target, note);
      const pkg = buildAiContextPackage(
        scene,
        bundle,
        effectiveGestures,
        true,
        effectiveAllAnimatedGestures,
        getAudioDynamicsForAi()
      );
      const res = await fetch('/api/scene/direct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instruction,
          contextPackage: pkg,
          mode: 'refine',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        direction?: Partial<AiSceneDirectionResult>;
        error?: string;
        model?: string;
      };
      if (!res.ok || !data.direction) {
        throw new Error(data.error || 'No se pudo obtener una propuesta para este bloque.');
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
      const scopedSnapshot = buildScopedPreviewSnapshot(scene, target, normalized);
      const labelPrefix = target.kind === 'view' ? 'Plano' : 'Línea';
      setAiProposal({
        result: {
          ...normalized,
          viewBeats: scopedSnapshot.viewBeats,
          gestureBeats: scopedSnapshot.gestureBeats,
          accents: scopedSnapshot.accents,
        },
        report,
        sourceLabel: `${labelPrefix} ${targetBeat.startSec.toFixed(2)}s–${targetBeat.endSec.toFixed(2)}s (${data.model || 'IA'})`,
        scopedTarget: target,
      });
      setScopedPromptTarget(null);
      setScopedPromptNote('');
      setShowAiDiffModal(true);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Error consultando a la IA para este bloque.');
    } finally {
      setScopedAiLoading(false);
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

  const handleToggleTrackLock = (track: keyof SceneTrackLocks) => {
    setScene((prev) => ({
      ...prev,
      trackLocks: {
        ...(prev.trackLocks || {}),
        [track]: !prev.trackLocks?.[track],
      },
    }));
  };

  const handleUploadSecondaryAudio = (file: File) => {
    secondaryAudioSeqRef.current += 1;
    const nextUrl = URL.createObjectURL(file);
    replaceSecondaryAudioUrl(nextUrl);
    setSecondaryAudioBlob(file);
    setScene((prev) => ({
      ...prev,
      secondaryAudio: {
        ...resolveSecondaryAudioConfig(prev.secondaryAudio),
        name: file.name,
      },
    }));
    void saveActiveSceneSecondaryAudio(file, file.name).then((res) =>
      noticeIfStorageFailed(res, 'audio BGM/SFX')
    );
    setNotice(`Pista adicional cargada: ${file.name}`);
  };

  const handleUpdateSecondaryAudio = (patch: Partial<SecondaryAudioConfig>) => {
    setScene((prev) => ({
      ...prev,
      secondaryAudio: {
        ...resolveSecondaryAudioConfig(prev.secondaryAudio),
        ...patch,
      },
    }));
  };

  const handleRemoveSecondaryAudio = () => {
    secondaryAudioSeqRef.current += 1;
    replaceSecondaryAudioUrl(null);
    setSecondaryAudioBlob(null);
    setScene((prev) => ({
      ...prev,
      secondaryAudio: undefined,
    }));
    void saveActiveSceneSecondaryAudio(null, null).then((res) =>
      noticeIfStorageFailed(res, 'la eliminación del audio BGM/SFX')
    );
    setNotice('Pista BGM/SFX eliminada de la escena.');
  };

  const persistCurrentSceneMedia = async (sceneId: string) => {
    const curScene = sceneRef.current;
    const curBg = resolveSceneBackground(curScene);
    const cur360 = resolveScene360Config(curBg.bg360);
    const res = await saveSceneMediaById(sceneId, {
      audioBlob: audioBlobRef.current,
      audioName: curScene.audioName,
      secondaryAudioBlob: secondaryAudioBlobRef.current,
      secondaryAudioName: curScene.secondaryAudio?.name ?? null,
      backgroundImageBlob: bgImageBlobRef.current,
      backgroundImageName: curBg.imageName ?? null,
      cubemapFaceBlobs: cubemapFaceBlobsRef.current,
      cubemapFaceNames: cur360.cubemapFaceNames,
    });
    noticeIfStorageFailed(res, 'los medios de la escena');
    return res;
  };

  const applyActiveSceneTransition = (
    targetId: string,
    nextScene: SceneProject,
    nextStore: SceneSequenceStore
  ) => {
    const cloned = structuredClone(nextScene);
    bgUploadSeqRef.current += 1;
    cubemapSeqRef.current += 1;
    audioUploadSeqRef.current += 1;
    secondaryAudioSeqRef.current += 1;
    lipSyncAbortRef.current?.abort();
    lipSyncAbortRef.current = null;
    setLipSyncLoading(false);
    setLipSyncMode('idle');
    setLipSyncError(null);

    setPlaying(false);
    setTimeSec(0);
    setFloorEdit360Mode('orbit');
    setHoverFloorHit360(null);
    decodedAudioRef.current = null;
    setWaveformBars(new Array(180).fill(0.08));
    handleDismissPendingAudioReplace();
    setSelectedViewBeatId(cloned.viewBeats[0]?.id ?? 'vb_0');
    setSelectedGestureBeatId(cloned.gestureBeats[0]?.id ?? 'gb_0');
    setSelectedAccentId(null);
    setSelectedWordIdx(null);
    setAiProposal(null);

    replaceAudioUrl(null);
    setAudioBlob(null);
    replaceSecondaryAudioUrl(null);
    setSecondaryAudioBlob(null);
    replaceBgImageUrl(null);
    setBgImageEl(null);
    setBgImageBlob(null);
    for (const face of CUBEMAP_FACE_ORDER) {
      replaceCubemapFaceUrl(face, null);
    }
    setCubemapFaceEls({});
    setCubemapFaceBlobs({});

    activeSceneIdRef.current = targetId;
    sequenceStoreRef.current = nextStore;
    setSequenceStore(nextStore);
    saveStoredSceneSequence(nextStore);
    replaceSceneWithoutHistory(cloned);
    saveStoredSceneProject(cloned);
  };

  const hydrateSceneMediaIntoActive = async (
    sceneId: string,
    targetScene: SceneProject,
    transitionSeq: number
  ) => {
    const bgSeq = bgUploadSeqRef.current;
    const cmSeq = cubemapSeqRef.current;
    const audioSeq = audioUploadSeqRef.current;
    const secAudioSeq = secondaryAudioSeqRef.current;

    const rec = await loadSceneMediaById(sceneId);
    if (transitionSeq !== sceneTransitionSeqRef.current) return;

    const targetBg = resolveSceneBackground(targetScene);
    const target360 = resolveScene360Config(targetBg.bg360);

    const matchedAudioBlob =
      rec?.audioBlob &&
      targetScene.audioName &&
      (!rec.audioName || rec.audioName === targetScene.audioName)
        ? rec.audioBlob
        : null;
    const matchedSecAudioBlob =
      rec?.secondaryAudioBlob &&
      targetScene.secondaryAudio?.name &&
      (!rec.secondaryAudioName || rec.secondaryAudioName === targetScene.secondaryAudio.name)
        ? rec.secondaryAudioBlob
        : null;
    const matchedBgBlob =
      rec?.backgroundImageBlob &&
      targetBg.imageName &&
      (!rec.backgroundImageName || rec.backgroundImageName === targetBg.imageName)
        ? rec.backgroundImageBlob
        : null;
    const savedFaces = rec?.cubemapFaceBlobs || {};
    const presentFaces =
      targetBg.mode === 'bg360' && target360.format === 'cubemap'
        ? CUBEMAP_FACE_ORDER.filter((f) => Boolean(savedFaces[f]))
        : [];
    const matchedCubemapBlobs: Partial<Record<CubemapFaceId, Blob>> = {};
    for (const face of presentFaces) {
      const b = savedFaces[face];
      if (b) matchedCubemapBlobs[face] = b;
    }

    if (
      bgSeq === bgUploadSeqRef.current &&
      cmSeq === cubemapSeqRef.current &&
      audioSeq === audioUploadSeqRef.current &&
      secAudioSeq === secondaryAudioSeqRef.current
    ) {
      void replaceAllActiveSceneMedia({
        audioBlob: matchedAudioBlob,
        audioName: matchedAudioBlob ? targetScene.audioName : null,
        secondaryAudioBlob: matchedSecAudioBlob,
        secondaryAudioName: matchedSecAudioBlob ? (targetScene.secondaryAudio?.name ?? null) : null,
        backgroundImageBlob: matchedBgBlob,
        backgroundImageName: matchedBgBlob ? (targetBg.imageName ?? null) : null,
        cubemapFaceBlobs: matchedCubemapBlobs,
        cubemapFaceNames: presentFaces.length > 0 ? target360.cubemapFaceNames : {},
      }).then((res) => noticeIfStorageFailed(res, 'medios de la escena activa'));
    }

    if (audioSeq === audioUploadSeqRef.current && matchedAudioBlob) {
      replaceAudioUrl(URL.createObjectURL(matchedAudioBlob));
      setAudioBlob(matchedAudioBlob);
      matchedAudioBlob
        .arrayBuffer()
        .then((buf) => decodeAudioWaveform(buf, 180))
        .then(({ bars, pcm, sampleRate }) => {
          if (
            transitionSeq !== sceneTransitionSeqRef.current ||
            audioSeq !== audioUploadSeqRef.current
          ) {
            return;
          }
          decodedAudioRef.current = { pcm, sampleRate };
          setWaveformBars(bars);
          setScene((prev) => {
            if (!prev.transcript) return prev;
            const hasSavedEmphasis = prev.transcript.words.some((w) => w.emphasis !== undefined);
            if (hasSavedEmphasis) return prev;
            return {
              ...prev,
              transcript: applyWordEmphasisToTranscript(prev.transcript, pcm, sampleRate),
            };
          });
        })
        .catch(() => {
          // keep reset fallback waveform bars
        });
    }

    if (secAudioSeq === secondaryAudioSeqRef.current && matchedSecAudioBlob) {
      replaceSecondaryAudioUrl(URL.createObjectURL(matchedSecAudioBlob));
      setSecondaryAudioBlob(matchedSecAudioBlob);
    }

    if (bgSeq === bgUploadSeqRef.current && matchedBgBlob) {
      const nextBgUrl = URL.createObjectURL(matchedBgBlob);
      const img = new Image();
      img.onload = () => {
        if (
          transitionSeq !== sceneTransitionSeqRef.current ||
          bgSeq !== bgUploadSeqRef.current
        ) {
          URL.revokeObjectURL(nextBgUrl);
          return;
        }
        replaceBgImageUrl(nextBgUrl);
        setBgImageEl(img);
        setBgImageBlob(matchedBgBlob);
      };
      img.onerror = () => {
        URL.revokeObjectURL(nextBgUrl);
      };
      img.src = nextBgUrl;
    }

    if (cmSeq === cubemapSeqRef.current && presentFaces.length > 0) {
      Promise.all(
        presentFaces.map(
          (face) =>
            new Promise<{
              face: CubemapFaceId;
              blob: Blob;
              url: string;
              img: HTMLImageElement;
            } | null>((resolve) => {
              const blob = matchedCubemapBlobs[face];
              if (!blob) return resolve(null);
              const url = URL.createObjectURL(blob);
              const img = new Image();
              img.onload = () => resolve({ face, blob, url, img });
              img.onerror = () => {
                URL.revokeObjectURL(url);
                resolve(null);
              };
              img.src = url;
            })
        )
      ).then((loaded) => {
        const valid = loaded.filter(
          (
            x
          ): x is { face: CubemapFaceId; blob: Blob; url: string; img: HTMLImageElement } =>
            Boolean(x)
        );
        if (
          transitionSeq !== sceneTransitionSeqRef.current ||
          cmSeq !== cubemapSeqRef.current
        ) {
          for (const item of valid) URL.revokeObjectURL(item.url);
          return;
        }
        const nextEls: Partial<Record<CubemapFaceId, HTMLImageElement | null>> = {};
        const nextBlobs: Partial<Record<CubemapFaceId, Blob | null>> = {};
        for (const item of valid) {
          replaceCubemapFaceUrl(item.face, item.url);
          nextEls[item.face] = item.img;
          nextBlobs[item.face] = item.blob;
        }
        setCubemapFaceEls(nextEls);
        setCubemapFaceBlobs(nextBlobs);
      });
    }
  };

  const getSequenceStoreSyncedWithActive = (): SceneSequenceStore => {
    const curStore = sequenceStoreRef.current;
    const boundId = activeSceneIdRef.current;
    if (!curStore.entries.some((e) => e.id === boundId)) return curStore;
    return updateSceneInSequence(curStore, boundId, sceneRef.current);
  };

  const handleSelectSequenceScene = async (targetId: string) => {
    if (targetId === activeSceneIdRef.current) {
      setShowSequencerModal(false);
      return;
    }
    const transitionSeq = ++sceneTransitionSeqRef.current;
    const prevActiveId = activeSceneIdRef.current;
    await persistCurrentSceneMedia(prevActiveId);
    if (transitionSeq !== sceneTransitionSeqRef.current) return;

    const baseStore = getSequenceStoreSyncedWithActive();
    const targetEntry = baseStore.entries.find((e) => e.id === targetId);
    if (!targetEntry) return;
    const nextStore: SceneSequenceStore = { ...baseStore, activeSceneId: targetId };
    applyActiveSceneTransition(targetId, targetEntry.scene, nextStore);
    setShowSequencerModal(false);
    setNotice(`Escena abierta: ${targetEntry.scene.name}`);
    await hydrateSceneMediaIntoActive(targetId, targetEntry.scene, transitionSeq);
  };

  const handleAddSequenceScene = async () => {
    const transitionSeq = ++sceneTransitionSeqRef.current;
    const prevActiveId = activeSceneIdRef.current;
    await persistCurrentSceneMedia(prevActiveId);
    if (transitionSeq !== sceneTransitionSeqRef.current) return;

    const baseStore = getSequenceStoreSyncedWithActive();
    const nextNum = baseStore.entries.length + 1;
    const blank = createDefaultSceneProject();
    blank.name = `Escena ${String(nextNum).padStart(2, '0')}`;
    const nextStore = addSceneToSequence(baseStore, blank);
    applyActiveSceneTransition(nextStore.activeSceneId, blank, nextStore);
    void replaceAllActiveSceneMedia({
      audioBlob: null,
      audioName: null,
      secondaryAudioBlob: null,
      secondaryAudioName: null,
      backgroundImageBlob: null,
      backgroundImageName: null,
    }).then((res) => noticeIfStorageFailed(res, 'la nueva escena'));
    setNotice(`Nueva escena creada: ${blank.name}`);
  };

  const handleDuplicateSequenceScene = async (id: string) => {
    const transitionSeq = ++sceneTransitionSeqRef.current;
    if (id === activeSceneIdRef.current) {
      await persistCurrentSceneMedia(id);
      if (transitionSeq !== sceneTransitionSeqRef.current) return;
    }

    const baseStore = getSequenceStoreSyncedWithActive();
    const nextStore = duplicateSceneInSequence(baseStore, id);
    const added = nextStore.entries.find((e) => e.id === nextStore.activeSceneId);
    if (!added || added.id === baseStore.activeSceneId) return;

    const copyRes = await copySceneMediaById(id, added.id);
    noticeIfStorageFailed(copyRes, 'los medios duplicados de la escena');
    if (transitionSeq !== sceneTransitionSeqRef.current) return;

    applyActiveSceneTransition(added.id, added.scene, nextStore);
    setNotice(`Escena duplicada: ${added.scene.name}`);
    await hydrateSceneMediaIntoActive(added.id, added.scene, transitionSeq);
  };

  const handleRenameSequenceScene = (id: string, name: string) => {
    const baseStore = getSequenceStoreSyncedWithActive();
    const nextStore = renameSceneInSequence(baseStore, id, name);
    sequenceStoreRef.current = nextStore;
    setSequenceStore(nextStore);
    saveStoredSceneSequence(nextStore);
    if (id === activeSceneIdRef.current) {
      setScene((prev) => ({ ...prev, name }));
    }
  };

  const handleMoveSequenceScene = (id: string, dir: -1 | 1) => {
    const baseStore = getSequenceStoreSyncedWithActive();
    const nextStore = moveSceneInSequence(baseStore, id, dir);
    sequenceStoreRef.current = nextStore;
    setSequenceStore(nextStore);
    saveStoredSceneSequence(nextStore);
  };

  const handleDeleteSequenceScene = async (id: string) => {
    if (sequenceStoreRef.current.entries.length <= 1) return;
    const wasActive = id === activeSceneIdRef.current;
    const transitionSeq = wasActive ? ++sceneTransitionSeqRef.current : sceneTransitionSeqRef.current;
    const delRes = await deleteSceneMediaById(id);
    noticeIfStorageFailed(delRes, 'el borrado de medios de la escena');
    if (wasActive && transitionSeq !== sceneTransitionSeqRef.current) return;

    const baseStore = getSequenceStoreSyncedWithActive();
    if (baseStore.entries.length <= 1) return;
    const nextStore = deleteSceneFromSequence(baseStore, id);
    if (wasActive) {
      const nextActive = nextStore.entries.find((e) => e.id === nextStore.activeSceneId);
      if (nextActive) {
        applyActiveSceneTransition(nextActive.id, nextActive.scene, nextStore);
        await hydrateSceneMediaIntoActive(nextActive.id, nextActive.scene, transitionSeq);
      }
      return;
    }
    sequenceStoreRef.current = nextStore;
    setSequenceStore(nextStore);
    saveStoredSceneSequence(nextStore);
  };

  const handleExportStitchedSequence = async () => {
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setShowSequencerModal(false);
    setExportProgress({
      active: true,
      label: `Preparando secuencia (${sequenceStore.entries.length} escenas)…`,
      done: 0,
      total: 100,
    });
    try {
      const activeId = activeSceneIdRef.current;
      const entries = sequenceStoreRef.current.entries;
      await persistCurrentSceneMedia(activeId);
      const loadImg = (blob?: Blob | null): Promise<HTMLImageElement | null> =>
        new Promise((resolve) => {
          if (!blob) return resolve(null);
          const url = URL.createObjectURL(blob);
          const img = new Image();
          img.onload = () => {
            URL.revokeObjectURL(url);
            resolve(img);
          };
          img.onerror = () => {
            URL.revokeObjectURL(url);
            resolve(null);
          };
          img.src = url;
        });

      const loadCubemapFaces = async (
        blobs?: Partial<Record<CubemapFaceId, Blob | null>>
      ): Promise<Partial<Record<CubemapFaceId, HTMLImageElement | null>> | undefined> => {
        if (!blobs) return undefined;
        const out: Partial<Record<CubemapFaceId, HTMLImageElement | null>> = {};
        let hasAny = false;
        await Promise.all(
          CUBEMAP_FACE_ORDER.map(async (face) => {
            const img = await loadImg(blobs[face]);
            if (img) {
              out[face] = img;
              hasAny = true;
            }
          })
        );
        return hasAny ? out : undefined;
      };

      const segments: SequenceExportSegment[] = [];
      for (const entry of entries) {
        const isCurrent = entry.id === activeId;
        const segScene = isCurrent ? sceneRef.current : entry.scene;
        const segBgCfg = resolveSceneBackground(segScene);
        const seg360Cfg = resolveScene360Config(segBgCfg.bg360);
        const rec = isCurrent ? null : await loadSceneMediaById(entry.id);
        const segBg = isCurrent ? bgImageEl : await loadImg(rec?.backgroundImageBlob);
        const segCubemap =
          segBgCfg.mode === 'bg360' && seg360Cfg.format === 'cubemap'
            ? isCurrent
              ? cubemapFaceEls
              : await loadCubemapFaces(rec?.cubemapFaceBlobs)
            : undefined;
        segments.push({
          scene: segScene,
          audioBlob: isCurrent ? audioBlobRef.current : rec?.audioBlob,
          secondaryAudioBlob: isCurrent ? secondaryAudioBlobRef.current : rec?.secondaryAudioBlob,
          backgroundImage: segBg,
          ...(segCubemap ? { backgroundCubemapFaces: segCubemap } : {}),
        });
      }

      const webmBlob = await exportStitchedSequenceWebm({
        segments,
        bundle,
        profile,
        gestures: library,
        animatedGestures: effectiveAllAnimatedGestures,
        framing: exportFraming,
        scale: exportScale,
        signal: ctrl.signal,
        onProgress: (done, total, label) =>
          setExportProgress({ active: true, label, done, total }),
      });
      downloadBlob(webmBlob, `Secuencia_${segments.length}_Escenas.webm`);
      setNotice(`Secuencia unida de ${segments.length} escenas exportada en WebM.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Error exportando la secuencia unida.');
    } finally {
      setExportProgress(null);
      abortRef.current = null;
    }
  };

  const handleApplyAiProposal = (selection?: SceneProposalSelection) => {
    if (!aiProposal) return;
    if (aiProposal.scopedTarget) {
      const scopedRes = applyScopedBeatProposal(
        scene,
        aiProposal.scopedTarget,
        aiProposal.result
      );
      if (!scopedRes.applied) {
        setNotice(
          scopedRes.reason === 'locked'
            ? 'El bloque está bloqueado y no se modificó.'
            : 'No se encontró una propuesta compatible para este bloque.'
        );
        setAiProposal(null);
        setShowAiDiffModal(false);
        return;
      }
      setScene(scopedRes.scene);
      setImportValidation(null);
      setAiProposal(null);
      setShowAiDiffModal(false);
      setNotice(
        `${aiProposal.scopedTarget.kind === 'view' ? 'Plano' : 'Línea'} actualizado sin alterar el resto de la escena. Usa Deshacer (Ctrl+Z) para revertir.`
      );
      return;
    }
    const merged = mergeProposalWithLocks(
      {
        viewBeats: scene.viewBeats,
        gestureBeats: scene.gestureBeats,
        accents: scene.accents,
      },
      aiProposal.result,
      scene.trackLocks,
      selection
    );
    setScene((prev) => ({
      ...prev,
      viewBeats: merged.viewBeats,
      gestureBeats: merged.gestureBeats,
      accents: merged.accents,
    }));
    setSelectedViewBeatId(merged.viewBeats[0]?.id ?? 'vb_0');
    setSelectedGestureBeatId(merged.gestureBeats[0]?.id ?? 'gb_0');
    setImportValidation(null);
    setAiProposal(null);
    setShowAiDiffModal(false);
    setTimeSec(0);
    setPlaying(false);
    setNotice(
      merged.keptLockedCount > 0
        ? `Propuesta aplicada (${merged.keptLockedCount} bloque(s) protegidos intactos). Usa Ctrl+Z para revertir.`
        : 'Propuesta aplicada a la línea de tiempo. Usa Deshacer (Ctrl+Z) si deseas revertirla.'
    );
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
        backgroundCubemapFaces: cubemapFaceEls,
        audioBlob,
        secondaryAudioBlob,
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
        backgroundCubemapFaces: cubemapFaceEls,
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
        backgroundCubemapFaces: cubemapFaceEls,
        audioBlob,
        secondaryAudioBlob,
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

      {!isSceneReadyForProduction && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-md border border-amber-600/40 dark:border-amber-500/45 bg-amber-500/10 text-xs text-amber-900 dark:text-amber-100">
          <div className="flex items-center gap-2 min-w-0">
            <Lock className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-300" />
            <span>
              <strong>Requisitos incompletos:</strong> falta{' '}
              {missingPrerequisiteLabels.join(' y ')}. El Director IA no construirá la escena hasta contar con Audio + JSON.
            </span>
          </div>
          {hasLoadedAudio && !hasTranscriptJson && (
            <button
              type="button"
              onClick={openLipSyncModal}
              className="px-2.5 py-1 text-[11px] font-medium rounded border border-md-primary/45 bg-md-secondary-container text-md-on-secondary-container hover:brightness-105 cursor-pointer whitespace-nowrap"
            >
              Sincronizar Boca ahora
            </button>
          )}
        </div>
      )}

      <div className="relative space-y-1.5">
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            ref={aiInputRef}
            type="text"
            value={aiInstruction}
            disabled={!isSceneReadyForProduction}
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
            className="flex-1 min-w-0 px-3 py-2 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:ring-1 focus:ring-md-primary focus:border-md-primary disabled:opacity-50"
          />
          <button
            type="button"
            disabled={!isSceneReadyForProduction}
            onClick={handleToggleCommandPicker}
            className={`px-3 py-2 text-xs font-medium rounded-md border flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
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
            disabled={aiLoading || aiConfigured === false || !isSceneReadyForProduction || !isOnline}
            title={
              !isOnline
                ? 'Requiere conexión a internet'
                : !isSceneReadyForProduction
                  ? `Requiere: ${missingPrerequisiteLabels.join(' + ')}`
                  : 'Generar propuesta de dirección con IA'
            }
            className="px-4 py-2 text-xs font-medium rounded-md bg-md-primary hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed text-md-on-primary flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            {!isOnline ? (
              <>
                <WifiOff className="w-3.5 h-3.5" />
                Sin conexión
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                {aiLoading ? 'Dirigiendo…' : 'Dirigir con IA'}
              </>
            )}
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
                onClick={() => setShowAiDiffModal(true)}
                className="px-2.5 py-1.5 text-xs font-medium rounded border border-md-primary/50 bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <GitCompare className="w-3.5 h-3.5" />
                Revisar diff
              </button>
              <button
                type="button"
                onClick={() => handleApplyAiProposal()}
                className="px-3 py-1.5 text-xs font-medium rounded bg-md-primary hover:brightness-110 text-md-on-primary cursor-pointer whitespace-nowrap"
              >
                Aplicar todo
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
    <div
      className={
        isMobileLayout
          ? 'w-full h-[calc(100dvh-52px)] overflow-hidden'
          : 'max-w-[1440px] mx-auto px-3 sm:px-6 py-3 sm:py-5 pb-24 md:pb-5 space-y-3 sm:space-y-4'
      }
    >
      {audioUrl && (
        <audio ref={audioRef} src={audioUrl} muted={isAudioMuted} preload="auto" className="hidden" />
      )}
      {secondaryAudioUrl && (
        <audio ref={secondaryAudioRef} src={secondaryAudioUrl} preload="auto" className="hidden" />
      )}

      {isMobileLayout ? (
        <SceneMobileWorkspace
          scene={scene}
          stageCanvasRef={stageCanvasRef}
          onionCanvasRef={onionCanvasRef}
          outputWidth={outputCfg.width}
          outputHeight={outputCfg.height}
          outputPresetLabel={
            SCENE_OUTPUT_PRESETS.find((p) => p.id === outputCfg.preset)?.shortLabel ??
            `${outputCfg.width}×${outputCfg.height}`
          }
          showSafeGuides={Boolean(outputCfg.showSafeGuides)}
          onToggleSafeGuides={() => updateOutput({ showSafeGuides: !outputCfg.showSafeGuides })}
          onionSkinEnabled={onionSkinEnabled}
          onToggleOnionSkin={() => setOnionSkinEnabled((v) => !v)}
          playing={playing}
          onTogglePlay={() => setPlaying((p) => !p)}
          timeSec={timeSec}
          onSeek={(sec) => seekTo(sec)}
          isLooped={playbackLoopBounds.isLooped}
          onCycleLoop={cycleLoopMode}
          waveformBars={waveformBars}
          sequenceCount={sequenceStore.entries.length}
          onOpenSequencer={() => setShowSequencerModal(true)}
          canUndo={sceneHistory.past.length > 0}
          canRedo={sceneHistory.future.length > 0}
          onUndo={handleUndoScene}
          onRedo={handleRedoScene}
          isDemoActive={scene.transcriptName === 'Oye-Andrea_e1949f48.json'}
          hasCustomTranscript={
            hasTranscriptJson && scene.transcriptName !== 'Oye-Andrea_e1949f48.json'
          }
          onNewScene={handleOpenNewSceneDialog}
          onDiscardScene={handleOpenNewSceneDialog}
          onLoadJsonFile={handleLoadJsonFile}
          onLoadAudioFile={handleLoadAudioFile}
          onClearAudio={handleClearAudio}
          onClearTranscript={handleClearTranscript}
          onLoadDemo={handleLoadDemoOyeAndrea}
          onOpenShortcuts={() => setShowShortcutsModal(true)}
          hasLoadedAudio={hasLoadedAudio}
          hasTranscriptJson={hasTranscriptJson}
          onOpenLipSync={openLipSyncModal}
          isAudioMuted={isAudioMuted}
          onToggleMute={() => setIsAudioMuted((m) => !m)}
          playbackRate={playbackRate}
          onChangePlaybackRate={(rate) => setPlaybackRate(rate as 0.5 | 0.75 | 1 | 1.25)}
          hasSecondaryAudio={Boolean(secondaryAudioBlob)}
          onUploadSecondaryAudio={handleUploadSecondaryAudio}
          onUpdateSecondaryAudio={handleUpdateSecondaryAudio}
          onRemoveSecondaryAudio={handleRemoveSecondaryAudio}
          onToggleAudioPeakMouthScale={() =>
            setScene((prev) => ({
              ...prev,
              enableAudioPeakMouthScale: !prev.enableAudioPeakMouthScale,
            }))
          }
          availableViews={getAvailableAnglesFromCapabilities(bundle.capabilities)}
          mouthCharts={bundle.capabilities.mouthCharts}
          gestures={effectiveGestures}
          activeViewBeat={activeViewBeat}
          activeGestureBeat={activeGestureBeat}
          selectedBlockKind={mobileSelectedBlockKind}
          onSelectViewBeat={(id) => {
            setSelectedViewBeatId(id);
            setMobileSelectedBlockKind('view');
            const beat = scene.viewBeats.find((v) => v.id === id);
            if (beat) seekTo(Math.max(0, beat.startSec + 0.01));
          }}
          onSelectGestureBeat={(id) => {
            setSelectedGestureBeatId(id);
            setMobileSelectedBlockKind('gesture');
            const beat = scene.gestureBeats.find((g) => g.id === id);
            if (beat) seekTo(Math.max(0, beat.startSec + 0.01));
          }}
          onClearSelectedBlock={() => setMobileSelectedBlockKind(null)}
          onUpdateViewBeat={updateViewBeat}
          onUpdateGestureBeat={updateGestureBeat}
          onSplitAtPlayhead={(kind) => {
            if (kind === 'view') splitViewBeatAtPlayhead();
            else splitGestureBeatAtPlayhead();
          }}
          onDuplicateBlock={(kind, id) => {
            if (kind === 'view') duplicateViewBeat(id);
            else duplicateGestureBeat(id);
          }}
          onDeleteBlock={(kind, id) => {
            if (kind === 'view') deleteViewBeat(id);
            else deleteGestureBeat(id);
          }}
          onToggleTrackLock={handleToggleTrackLock}
          onChangeFps={(fps) => setScene((prev) => ({ ...prev, fps }))}
          bgMode={bgCfg.mode}
          bgColor={bgCfg.color}
          onChangeBgMode={(mode) => updateBackground({ mode })}
          onChangeBgColor={(color) => updateBackground({ color })}
          onUploadBgImage={handleUploadBgImage}
          aiInstruction={aiInstruction}
          onChangeAiInstruction={setAiInstruction}
          aiLoading={aiLoading}
          hasAiProposal={Boolean(aiProposal)}
          isSceneReadyForProduction={isSceneReadyForProduction}
          onRunAiDirector={handleRunAiDirector}
          onOpenAiDiff={() => setShowAiDiffModal(true)}
          onAutoDirectLocal={handleAutoDirect}
          onRunScopedAi={(kind, beatId, note) => handleRunScopedAi({ kind, beatId }, note)}
          scopedAiLoading={scopedAiLoading}
          onExportWebm={handleExportWebm}
          onExportMp4={handleExportMp4}
          onExportPngZip={handleExportPngZip}
          mp4Available={Boolean(mp4Caps?.mp4Available)}
          exportProgress={exportProgress}
          notice={notice}
          onDismissNotice={() => setNotice(null)}
        />
      ) : (
        <>

      {/* Top Header & Media Importers */}
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 border-b border-md-outline-variant pb-3 sm:pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg sm:text-xl font-semibold text-md-on-surface">
              Director de Escenas y Lip-Sync
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-md-on-surface-variant mt-1 tabular-nums">
            {isEditingSceneName ? (
              <input
                type="text"
                autoFocus
                value={sceneNameDraft}
                onChange={(e) => setSceneNameDraft(e.target.value)}
                onBlur={handleCommitSceneName}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCommitSceneName();
                  if (e.key === 'Escape') {
                    setSceneNameDraft(scene.name);
                    setIsEditingSceneName(false);
                  }
                }}
                aria-label="Nombre de la escena"
                className="px-2 py-0.5 text-xs font-medium rounded border border-md-primary bg-md-surface-lowest text-md-on-surface focus:outline-none w-44"
              />
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSceneNameDraft(scene.name);
                  setIsEditingSceneName(true);
                }}
                title="Clic para renombrar la escena"
                className="inline-flex items-center gap-1 font-medium text-md-on-surface hover:text-md-primary cursor-pointer"
              >
                <span>{scene.name}</span>
                <Pencil className="w-3 h-3 opacity-60" />
              </button>
            )}
            <span aria-hidden="true">·</span>
            <span>
              {outputCfg.width}×{outputCfg.height}
            </span>
            <span aria-hidden="true">·</span>
            <span>{scene.durationSec.toFixed(2)}s</span>
            <span aria-hidden="true">·</span>
            <span>{resolveSceneFps(scene)} fps</span>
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
                ? `Audio activo: ${scene.audioName} (clic para reemplazar o actualizar pista)`
                : scene.audioName
                  ? `Pista previa "${scene.audioName}" sin vincular tras recargar: selecciona el archivo para restaurarla o reemplazarla`
                  : 'Cargar archivo de audio (MP3, WAV, M4A)'
            }
            className={`px-3 py-1.5 text-xs font-medium rounded-md border flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              hasLoadedAudio
                ? 'border-emerald-600/45 dark:border-emerald-500/50 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                : hasMissingAudioAfterReload
                  ? 'border-amber-600/50 dark:border-amber-500/55 bg-amber-500/12 text-amber-800 dark:text-amber-200'
                  : 'border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface'
            }`}
          >
            {hasLoadedAudio ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <FileAudio className="w-3.5 h-3.5 text-md-primary" />
            )}
            {hasLoadedAudio ? 'Audio listo' : hasMissingAudioAfterReload ? 'Re-vincular Audio' : 'Subir Audio'}
            <input
              type="file"
              accept="audio/*"
              onChange={handleLoadAudioFile}
              className="hidden"
            />
          </label>

          {hasLoadedAudio && (
            <button
              type="button"
              onClick={openLipSyncModal}
              title="Generar o actualizar JSON de lip-sync desde el audio (IA o local offline)"
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md border flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                !hasTranscriptJson
                  ? 'border-md-primary bg-md-primary text-md-on-primary hover:brightness-110'
                  : 'border-md-primary/45 bg-md-secondary-container text-md-on-secondary-container hover:brightness-105'
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              <span>Sincronizar Boca</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowSequencerModal(true)}
            title="Gestionar múltiples escenas completas y exportar secuencia unida"
            className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Film className="w-3.5 h-3.5" />
            <span>Escenas ({sequenceStore.entries.length})</span>
          </button>

          <SceneHeaderOverflowMenu
            isDemoActive={scene.transcriptName === 'Oye-Andrea_e1949f48.json'}
            hasCustomTranscript={hasTranscriptJson && scene.transcriptName !== 'Oye-Andrea_e1949f48.json'}
            onNewScene={handleOpenNewSceneDialog}
            onDiscardScene={handleOpenNewSceneDialog}
            onLoadJsonFile={handleLoadJsonFile}
            onLoadDemo={handleLoadDemoOyeAndrea}
            onOpenShortcuts={() => setShowShortcutsModal(true)}
          />

          <button
            type="button"
            onClick={() => setShowAiPanel((v) => !v)}
            title={
              isSceneReadyForProduction
                ? 'Abrir Director IA'
                : `Requiere Audio + JSON para dirigir (${missingPrerequisiteLabels.join(', ')})`
            }
            className={`px-3 py-1.5 text-xs font-medium rounded-md border flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              showAiPanel
                ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container'
                : isSceneReadyForProduction
                  ? 'border-md-primary/40 bg-md-secondary-container/50 hover:bg-md-secondary-container text-md-on-secondary-container'
                  : 'border-md-outline-variant bg-md-surface-low text-md-on-surface-variant hover:bg-md-surface-container'
            }`}
          >
            {isSceneReadyForProduction ? (
              <Sparkles className="w-3.5 h-3.5" />
            ) : (
              <Lock className="w-3.5 h-3.5 opacity-75" />
            )}
            Director IA
          </button>

          <button
            type="button"
            onClick={handleAutoDirect}
            disabled={!isSceneReadyForProduction}
            title={
              isSceneReadyForProduction
                ? 'Aplicar dirección automática por reglas locales'
                : `Bloqueado: falta ${missingPrerequisiteLabels.join(' y ')}`
            }
            className="px-3 py-1.5 text-xs font-medium rounded-md border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container disabled:opacity-40 disabled:cursor-not-allowed text-md-on-surface flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Wand2 className="w-3.5 h-3.5" />
            Reglas locales
          </button>

          <button
            type="button"
            onClick={() => setShowExportPanel((v) => !v)}
            title={
              isSceneReadyForProduction
                ? 'Opciones de exportación y render'
                : `Falta ${missingPrerequisiteLabels.join(' y ')} para renderizar video`
            }
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              isSceneReadyForProduction
                ? 'bg-md-primary hover:brightness-110 text-md-on-primary'
                : 'border border-md-outline-variant bg-md-surface-container text-md-on-surface hover:bg-md-surface-high'
            }`}
          >
            {isSceneReadyForProduction ? (
              <Download className="w-3.5 h-3.5" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            )}
            Exportar
          </button>
        </div>
      </div>

      {/* Active Media Readiness Checklist & Quick Gesture Navigation Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2 rounded-lg border border-md-outline-variant bg-md-surface-low text-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {hasLoadedAudio ? (
            <div className="flex items-center gap-2 px-2.5 py-1 rounded border border-emerald-600/40 dark:border-emerald-500/45 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200">
              <FileAudio className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate max-w-[200px]">1. Audio: {scene.audioName}</span>
              <button
                type="button"
                onClick={handleClearAudio}
                className="hover:text-md-on-surface cursor-pointer"
                title="Quitar audio"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <label
              title="Clic para subir o re-vincular archivo de audio"
              className={`flex items-center gap-2 px-2.5 py-1 rounded border cursor-pointer transition-colors ${
                hasMissingAudioAfterReload
                  ? 'border-amber-600/45 dark:border-amber-500/45 bg-amber-500/12 hover:bg-amber-500/20 text-amber-800 dark:text-amber-200'
                  : 'border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface'
              }`}
            >
              <FileAudio className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate max-w-[200px]">
                {hasMissingAudioAfterReload
                  ? `1. Re-vincular: ${scene.audioName}`
                  : '1. Subir audio'}
              </span>
              <input
                type="file"
                accept="audio/*"
                onChange={handleLoadAudioFile}
                className="hidden"
              />
            </label>
          )}

          {hasTranscriptJson ? (
            <div className="flex items-center gap-2 px-2.5 py-1 rounded border border-emerald-600/40 dark:border-emerald-500/45 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200">
              <FileJson className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate max-w-[220px]">
                2. JSON: {scene.transcriptName || 'Guion'} (
                {scene.transcript?.words.filter((w) => !w.isAmbientTag).length ?? 0} palabras)
              </span>
              <button
                type="button"
                onClick={handleClearTranscript}
                className="hover:text-md-on-surface cursor-pointer"
                title="Quitar JSON"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ) : hasLoadedAudio ? (
            <button
              type="button"
              onClick={openLipSyncModal}
              title="Generar sincronización labial desde el audio cargado"
              className="flex items-center gap-1.5 px-2.5 py-1 rounded border border-md-primary/50 bg-md-secondary-container/70 hover:bg-md-secondary-container text-md-on-secondary-container cursor-pointer transition-colors"
            >
              <Mic className="w-3.5 h-3.5 shrink-0" />
              <span>2. Sincronizar JSON ahora</span>
            </button>
          ) : (
            <label
              title="Importar JSON de transcripción (ElevenLabs) o escena guardada"
              className="flex items-center gap-2 px-2.5 py-1 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface cursor-pointer transition-colors"
            >
              <FileJson className="w-3.5 h-3.5 shrink-0" />
              <span>2. Importar JSON / Lip-sync</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleLoadJsonFile}
                className="hidden"
              />
            </label>
          )}

          {isSceneReadyForProduction ? (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/12 border border-emerald-600/35 text-emerald-800 dark:text-emerald-200 text-[11px] font-medium">
              <Check className="w-3 h-3" />
              Escena lista
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-500/10 border border-amber-600/35 text-amber-800 dark:text-amber-200 text-[11px]">
              <Lock className="w-3 h-3 shrink-0" />
              Falta {missingPrerequisiteLabels.join(' + ')}
            </span>
          )}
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

      {/* Recovery Banner after reload when browser dropped local binary files */}
      {(hasMissingAudioAfterReload || hasMissingBgAfterReload) && (
        <div className="px-3.5 py-2.5 rounded-md border border-amber-600/40 dark:border-amber-500/45 bg-amber-500/12 text-xs text-amber-900 dark:text-amber-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" />
            <span>
              Se recuperó la estructura de <strong>{scene.name}</strong>, pero tras recargar faltan archivo(s) locales (
              {[
                hasMissingAudioAfterReload ? `audio "${scene.audioName}"` : null,
                hasMissingBgAfterReload ? `fondo "${bgCfg.imageName || '360°'}"` : null,
              ]
                .filter(Boolean)
                .join(' y ')}
              ). Vuelve a vincularlos o empieza una escena nueva.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {hasMissingAudioAfterReload && (
              <label className="px-2.5 py-1 text-[11px] font-medium rounded border border-amber-600/45 bg-amber-500/20 hover:bg-amber-500/30 text-amber-950 dark:text-amber-100 cursor-pointer whitespace-nowrap">
                Re-vincular audio
                <input
                  type="file"
                  accept="audio/*"
                  onChange={handleLoadAudioFile}
                  className="hidden"
                />
              </label>
            )}
            <button
              type="button"
              onClick={handleOpenNewSceneDialog}
              className="px-2.5 py-1 text-[11px] font-medium rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer whitespace-nowrap"
            >
              Nueva escena
            </button>
          </div>
        </div>
      )}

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
              {!isOnline && (
                <div className="text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                  <WifiOff className="w-3.5 h-3.5 shrink-0" />
                  <span>Sin conexión: la exportación MP4 del servidor requiere red; Secuencia PNG (.zip) y WebM siguen disponibles en local.</span>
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

          {!isSceneReadyForProduction && (
            <div className="px-3 py-2 rounded-md border border-amber-600/40 dark:border-amber-500/45 bg-amber-500/10 text-xs text-amber-900 dark:text-amber-100 flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-300" />
                <span>
                  Render final bloqueado: falta <strong>{missingPrerequisiteLabels.join(' y ')}</strong>. Solo se exporta video cuando Audio + JSON están completos.
                </span>
              </span>
              {hasLoadedAudio && !hasTranscriptJson && (
                <button
                  type="button"
                  onClick={openLipSyncModal}
                  className="px-2.5 py-1 text-[11px] font-medium rounded border border-md-primary/45 bg-md-secondary-container text-md-on-secondary-container hover:brightness-105 cursor-pointer whitespace-nowrap"
                >
                  Sincronizar Boca ahora
                </button>
              )}
            </div>
          )}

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
                disabled={!isOnline || !isSceneReadyForProduction || (mp4Caps !== null && !mp4Caps.mp4Available)}
                title={!isOnline ? 'Requiere conexión al servidor' : undefined}
                className="px-3.5 py-2 text-xs font-medium rounded-md bg-md-primary hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed text-md-on-primary flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {!isOnline ? <WifiOff className="w-3.5 h-3.5" /> : <Film className="w-3.5 h-3.5" />}
                Exportar MP4 {exportOutW}×{exportOutH}
                {audioBlob ? ' + Audio' : ''}
                {!isOnline ? ' (Requiere red)' : ''}
              </button>
              <button
                type="button"
                onClick={handleExportPngZip}
                disabled={!isSceneReadyForProduction}
                className="px-3.5 py-2 text-xs font-medium rounded-md border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container disabled:opacity-45 disabled:cursor-not-allowed text-md-on-surface cursor-pointer whitespace-nowrap"
              >
                Secuencia PNG (.zip)
              </button>
              <button
                type="button"
                onClick={handleExportWebm}
                disabled={!isSceneReadyForProduction}
                className="px-3.5 py-2 text-xs font-medium rounded-md border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container disabled:opacity-45 disabled:cursor-not-allowed text-md-on-surface flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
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
                disabled={!isSceneReadyForProduction}
                className="px-3.5 py-2 text-xs font-medium rounded-md border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container disabled:opacity-45 disabled:cursor-not-allowed text-md-on-surface cursor-pointer whitespace-nowrap"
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
        <div
          className={`${
            inspectorCollapsed ? 'lg:col-span-12' : 'lg:col-span-7'
          } bg-md-surface-low border border-md-outline-variant rounded-lg overflow-hidden flex flex-col relative`}
        >
          {inspectorCollapsed && (
            <button
              type="button"
              onClick={() => setInspectorCollapsed(false)}
              title="Mostrar panel lateral del inspector"
              className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border border-md-outline-variant bg-md-surface-high/95 hover:bg-md-surface-highest text-md-on-surface shadow-md cursor-pointer absolute top-2.5 right-2.5 z-20"
            >
              <PanelRightOpen className="w-3.5 h-3.5 text-md-primary" />
              <span>Inspector</span>
            </button>
          )}
          <div className="relative h-[280px] sm:h-[360px] lg:h-[430px] bg-md-surface-lowest flex items-center justify-center p-2.5 sm:p-4 pb-14 pt-12 sm:pt-11 overflow-hidden">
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
                onPointerLeave={() => setHoverFloorHit360(null)}
                className={`w-full h-full block touch-none ${
                  dragMode !== 'off'
                    ? 'cursor-grab active:cursor-grabbing'
                    : bgCfg.mode === 'bg360' && floorEdit360Mode === 'place_waypoint'
                      ? 'cursor-crosshair'
                      : bgCfg.mode === 'bg360'
                        ? 'cursor-grab active:cursor-grabbing'
                        : ''
                }`}
              />
              <canvas
                ref={onionCanvasRef}
                className={`absolute inset-0 w-full h-full pointer-events-none ${
                  onionSkinEnabled ? 'opacity-100' : 'opacity-0'
                }`}
              />
            </div>

            {/* Subtle top-left composition toolbar */}
            <div className="absolute top-2 left-2 right-2 sm:top-2.5 sm:left-3 sm:right-3 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 pointer-events-none">
              <div className="text-[10px] sm:text-[11px] font-mono tabular-nums text-md-on-surface bg-md-surface-low/90 px-1.5 sm:px-2 py-0.5 rounded border border-md-outline-variant">
                {outputCfg.width}×{outputCfg.height} · {outputCfg.preset === 'custom' ? 'Libre' : outputCfg.preset}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-1 pointer-events-auto">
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
                  onClick={() => setOnionSkinEnabled((v) => !v)}
                  className={`px-2 py-1 text-[11px] rounded border flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                    onionSkinEnabled
                      ? 'border-amber-500/60 bg-amber-500/20 text-amber-900 dark:text-amber-100'
                      : 'border-md-outline-variant bg-md-surface-low/90 text-md-on-surface hover:bg-md-surface-container'
                  }`}
                  title="Onion skin ±2 fotogramas (azul = anteriores, ámbar = siguientes)"
                >
                  <Layers className="w-3 h-3" />
                  Onion ±2
                </button>
                {bgCfg.mode !== 'bg360' ? (
                  <>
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
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setDragMode('off');
                        setMovingWaypointId360(null);
                        setFloorEdit360Mode((m) =>
                          m === 'place_waypoint' ? 'orbit' : 'place_waypoint'
                        );
                      }}
                      className={`px-2 py-1 text-[11px] rounded border flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                        floorEdit360Mode === 'place_waypoint'
                          ? 'border-md-primary bg-md-primary text-md-on-primary'
                          : 'border-md-outline-variant bg-md-surface-low/90 text-md-on-surface hover:bg-md-surface-container'
                      }`}
                      title="Haz clic sobre el suelo 360° para añadir un punto caminable sin atravesar paredes"
                    >
                      <MapPin className="w-3 h-3" />
                      Marcar suelo
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowFloorGrid360((v) => !v)}
                      className={`px-2 py-1 text-[11px] rounded border flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                        showFloorGrid360
                          ? 'border-sky-600/50 dark:border-sky-500/60 bg-sky-500/15 text-sky-900 dark:text-sky-100'
                          : 'border-md-outline-variant bg-md-surface-low/90 text-md-on-surface hover:bg-md-surface-container'
                      }`}
                      title="Mostrar rejilla de piso virtual 360° y puntos guardados"
                    >
                      <Compass className="w-3 h-3" />
                      Rejilla
                    </button>
                    {activeViewBeat && (
                      <button
                        type="button"
                        onClick={() =>
                          updateViewBeat(activeViewBeat.id, {
                            bg360: {
                              ...activeViewBeat.bg360,
                              cameraMode:
                                (activeViewBeat.bg360?.cameraMode ?? 'follow') === 'follow'
                                  ? 'manual'
                                  : 'follow',
                            },
                          })
                        }
                        className={`px-2 py-1 text-[11px] rounded border flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                          (activeViewBeat.bg360?.cameraMode ?? 'follow') === 'follow'
                            ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container'
                            : 'border-md-outline-variant bg-md-surface-low/90 text-md-on-surface hover:bg-md-surface-container'
                        }`}
                        title="Alternar cámara 360° entre Seguir al personaje y Encuadre manual"
                      >
                        <Camera className="w-3 h-3" />
                        {(activeViewBeat.bg360?.cameraMode ?? 'follow') === 'follow'
                          ? 'Seguir'
                          : 'Manual'}
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {bgCfg.mode === 'bg360' && floorEdit360Mode === 'place_waypoint' && (
              <div className="absolute top-11 left-1/2 -translate-x-1/2 px-3 py-1 rounded bg-md-surface-low/95 border border-md-primary text-[11px] text-md-on-surface flex items-center gap-2 shadow-md max-w-[92%]">
                <span className="truncate">
                  {movingWaypointId360
                    ? `Arrastra para mirar 360° · Clic en el suelo para reubicar «${
                        bg360Cfg.waypoints.find((w) => w.id === movingWaypointId360)?.label ?? 'punto'
                      }»`
                    : 'Arrastra para mirar 360° · Clic en el suelo para colocar punto'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMovingWaypointId360(null);
                    setFloorEdit360Mode('orbit');
                  }}
                  className="px-1.5 py-0.5 rounded bg-md-primary text-md-on-primary text-[10px] font-medium cursor-pointer shrink-0"
                >
                  {movingWaypointId360 ? 'Cancelar' : 'Listo'}
                </button>
              </div>
            )}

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
          <div className="px-4 py-2.5 border-t border-md-outline-variant space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  title="Reproducir / Pausar (Espacio)"
                  className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-md-primary hover:brightness-110 text-md-on-primary flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {playing ? 'Pausar' : 'Reproducir'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    seekTo(playbackLoopBounds.startSec);
                  }}
                  className="p-1.5 rounded-md border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                  title={
                    loopMode === 'beat'
                      ? 'Ir al inicio del bloque en bucle (Inicio)'
                      : 'Volver al inicio (Inicio)'
                  }
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    seekTo(Math.max(0, timeSec - 1 / BASE_SCENE_FPS));
                  }}
                  className="p-1.5 rounded-md border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                  title="Retroceder 1 fotograma (←)"
                >
                  <SkipBack className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    seekTo(Math.min(scene.durationSec, timeSec + 1 / BASE_SCENE_FPS));
                  }}
                  className="p-1.5 rounded-md border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                  title="Avanzar 1 fotograma (→)"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={cycleLoopMode}
                  title="Alternar bucle: Desactivado → Escena → Bloque activo (L)"
                  className={`px-2 py-1 text-[11px] font-medium rounded-md border flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                    loopMode !== 'off'
                      ? 'border-md-primary/50 bg-md-secondary-container text-md-on-secondary-container'
                      : 'border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface'
                  }`}
                >
                  {loopMode === 'beat' ? (
                    <Repeat1 className="w-3.5 h-3.5" />
                  ) : (
                    <Repeat className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {loopMode === 'off' ? 'Sin bucle' : loopMode === 'scene' ? 'Bucle escena' : 'Bucle bloque'}
                  </span>
                </button>

                <select
                  aria-label="Velocidad de reproducción"
                  title="Velocidad de reproducción para revisar lip-sync y movimiento"
                  value={playbackRate}
                  onChange={(e) => setPlaybackRate(Number(e.target.value) as 0.5 | 0.75 | 1 | 1.25)}
                  className="px-1.5 py-1 text-[11px] font-mono tabular-nums rounded-md border border-md-outline-variant bg-md-surface-lowest text-md-on-surface cursor-pointer focus:outline-none focus:border-md-primary"
                >
                  <option value={0.5}>0.5×</option>
                  <option value={0.75}>0.75×</option>
                  <option value={1}>1×</option>
                  <option value={1.25}>1.25×</option>
                </select>

                <button
                  type="button"
                  onClick={() => setIsAudioMuted((m) => !m)}
                  title={isAudioMuted ? 'Activar audio (M)' : 'Silenciar audio (M)'}
                  className={`p-1.5 rounded-md border cursor-pointer transition-colors ${
                    isAudioMuted
                      ? 'border-amber-600/45 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                      : 'border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface'
                  }`}
                >
                  {isAudioMuted ? (
                    <VolumeX className="w-3.5 h-3.5" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <div
                  className="flex items-center gap-0.5 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded"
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
                <button
                  type="button"
                  onClick={() => setShowShortcutsModal(true)}
                  title="Ver atajos de teclado de Escenas (?)"
                  className="p-1.5 rounded-md border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                >
                  <Keyboard className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-md-on-surface pt-0.5">
              {(
                [
                  ['enableAutoBlink', 'Parpadeo'],
                  ['enableHeadBob', 'Acento Cabeza'],
                  ['enableHairLag', 'Retraso Pelo'],
                  ['enableSquashStretch', 'Squash'],
                  ['enableAudioPeakMouthScale', 'Escalar boca en picos'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  title={
                    key === 'enableAudioPeakMouthScale'
                      ? 'Ajusta el tamaño de la boca ante picos fuertes de audio (desactivado por defecto para evitar saltos de tamaño en frases contundentes)'
                      : undefined
                  }
                >
                  <input
                    type="checkbox"
                    checked={Boolean(scene[key])}
                    onChange={(e) =>
                      setScene((prev) => ({ ...prev, [key]: e.target.checked }))
                    }
                    className="accent-md-primary"
                  />
                  <span>{label}</span>
                </label>
              ))}
              {isAudioMuted && (
                <span className="ml-auto text-[10px] text-amber-700 dark:text-amber-300">
                  Audio silenciado
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right: Contextual Inspector (Gestures / Views / Scene Format & BG) */}
        <div
          className={`${
            inspectorCollapsed ? 'lg:hidden' : 'lg:flex lg:col-span-5'
          } bg-md-surface-low border border-md-outline-variant rounded-lg flex flex-col lg:h-[492px]`}
        >
          <div className="flex items-center gap-1 p-1.5 border-b border-md-outline-variant bg-md-surface-lowest/60">
            {(
              [
                ['bloque', 'Bloque / Actuación'],
                ['escena', 'Escena y Fondo'],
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
            <button
              type="button"
              onClick={() => setInspectorCollapsed(true)}
              title="Contraer panel lateral para ampliar el escenario"
              aria-label="Contraer inspector"
              className="hidden lg:inline-flex items-center justify-center p-1.5 rounded text-md-on-surface-variant hover:bg-md-surface-container hover:text-md-on-surface cursor-pointer shrink-0"
            >
              <PanelRightClose className="w-3.5 h-3.5" />
            </button>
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
                        onEdit={() =>
                          handleOpenGestureInStudio(g, false, { targetBeatId: undefined })
                        }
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
                      onClick={() =>
                        updateViewBeat(activeViewBeat.id, { locked: !activeViewBeat.locked })
                      }
                      title={
                        activeViewBeat.locked
                          ? 'Desbloquear plano (la IA podrá modificarlo)'
                          : 'Bloquear plano para protegerlo de IA/reglas'
                      }
                      className={`p-1 rounded border cursor-pointer ${
                        activeViewBeat.locked
                          ? 'border-amber-500/60 bg-amber-500/20 text-amber-800 dark:text-amber-200'
                          : 'border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface'
                      }`}
                    >
                      {activeViewBeat.locked ? (
                        <Lock className="w-3 h-3" />
                      ) : (
                        <Unlock className="w-3 h-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(activeViewBeat.locked) || scopedAiLoading || !isSceneReadyForProduction}
                      onClick={() => {
                        setScopedPromptTarget((cur) =>
                          cur?.kind === 'view' && cur.beatId === activeViewBeat.id
                            ? null
                            : { kind: 'view', beatId: activeViewBeat.id }
                        );
                        setScopedPromptNote('');
                      }}
                      title={
                        activeViewBeat.locked
                          ? 'Desbloquea este plano para editarlo con IA'
                          : 'Pedir a la IA que rehaga solo este plano sin mover el resto'
                      }
                      className="px-2 py-1 text-[11px] rounded border border-md-primary/45 bg-md-secondary-container/60 hover:bg-md-secondary-container text-md-on-secondary-container flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {scopedAiLoading &&
                      scopedPromptTarget?.kind === 'view' &&
                      scopedPromptTarget.beatId === activeViewBeat.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      IA plano
                    </button>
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

                {scopedPromptTarget?.kind === 'view' &&
                  scopedPromptTarget.beatId === activeViewBeat.id && (
                    <div className="p-2 rounded-lg border border-md-primary/40 bg-md-secondary-container/30 flex items-center gap-1.5">
                      <input
                        autoFocus
                        type="text"
                        value={scopedPromptNote}
                        onChange={(e) => setScopedPromptNote(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            void handleRunScopedAi(
                              { kind: 'view', beatId: activeViewBeat.id },
                              scopedPromptNote
                            );
                          } else if (e.key === 'Escape') {
                            setScopedPromptTarget(null);
                          }
                        }}
                        placeholder="Indicación opcional para este plano (ej. 3/4 más cerrado)…"
                        className="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-md-outline-variant bg-md-surface text-md-on-surface focus:outline-none focus:border-md-primary"
                      />
                      <button
                        type="button"
                        disabled={scopedAiLoading}
                        onClick={() =>
                          void handleRunScopedAi(
                            { kind: 'view', beatId: activeViewBeat.id },
                            scopedPromptNote
                          )
                        }
                        className="px-2.5 py-1 text-xs font-medium rounded bg-md-primary text-md-on-primary hover:brightness-110 cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        {scopedAiLoading ? 'Generando…' : 'Generar'}
                      </button>
                    </div>
                  )}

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
                  <div className="text-[11px] text-md-on-surface-variant flex items-center gap-1">
                    <span>Encuadre de Cámara</span>
                    <InfoTip
                      title="Planos de cámara"
                      text="En fondos 2D recorta el plano y en Entorno 360° ajusta ópticamente el lente y la inclinación para encuadrar cuerpo completo, plano medio, rostro o cabeza, combinándose con Zoom y Movimiento."
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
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

                {bgCfg.mode === 'bg360' ? (
                  <div className="space-y-2.5 pt-2 border-t border-md-outline-variant">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-md-on-surface flex items-center gap-1.5">
                        <Compass className="w-3.5 h-3.5 text-md-primary" />
                        Recorrido y Cámara 360°
                        <InfoTip
                          title="Recorrido sobre suelo 360°"
                          text="Elige origen y destino entre tus puntos marcados en el suelo. Mientras camina entre dos puntos distintos, el rig activa el ciclo de caminata y adapta su vista automáticamente."
                        />
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setInspectorTab('escena');
                          setFloorEdit360Mode('place_waypoint');
                        }}
                        className="text-[10px] text-md-primary hover:underline cursor-pointer whitespace-nowrap"
                      >
                        + Marcar suelo
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="space-y-1 text-[10px] text-md-on-surface-variant">
                        <span>Origen en suelo</span>
                        <select
                          value={activeViewBeat.bg360?.waypointFromId ?? bg360Cfg.waypoints[0]?.id}
                          onChange={(e) =>
                            updateViewBeat(activeViewBeat.id, {
                              bg360: {
                                ...activeViewBeat.bg360,
                                waypointFromId: e.target.value,
                                waypointToId:
                                  activeViewBeat.bg360?.waypointToId ?? bg360Cfg.waypoints[0]?.id,
                              },
                            })
                          }
                          className="w-full px-1.5 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest text-md-on-surface focus:outline-none focus:border-md-primary"
                        >
                          {bg360Cfg.waypoints.map((wp) => (
                            <option key={wp.id} value={wp.id}>
                              {wp.label} ({Math.hypot(wp.x, wp.z).toFixed(1)}m)
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-1 text-[10px] text-md-on-surface-variant">
                        <span>Destino en suelo</span>
                        <select
                          value={activeViewBeat.bg360?.waypointToId ?? bg360Cfg.waypoints[0]?.id}
                          onChange={(e) =>
                            updateViewBeat(activeViewBeat.id, {
                              bg360: {
                                ...activeViewBeat.bg360,
                                waypointToId: e.target.value,
                              },
                            })
                          }
                          className="w-full px-1.5 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest text-md-on-surface focus:outline-none focus:border-md-primary"
                        >
                          {bg360Cfg.waypoints.map((wp) => (
                            <option key={wp.id} value={wp.id}>
                              {wp.label} ({Math.hypot(wp.x, wp.z).toFixed(1)}m)
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    {(() => {
                      const fromId =
                        activeViewBeat.bg360?.waypointFromId ?? bg360Cfg.waypoints[0]?.id;
                      const toId =
                        activeViewBeat.bg360?.waypointToId ?? bg360Cfg.waypoints[0]?.id;
                      const wpA = bg360Cfg.waypoints.find((w) => w.id === fromId) ?? bg360Cfg.waypoints[0];
                      const wpB = bg360Cfg.waypoints.find((w) => w.id === toId) ?? wpA;
                      const isRoute = Boolean(wpA && wpB && wpA.id !== wpB.id);
                      const distM = wpA && wpB ? Math.hypot(wpB.x - wpA.x, wpB.z - wpA.z) : 0;
                      const radialDelta = wpA && wpB ? Math.hypot(wpB.x, wpB.z) - Math.hypot(wpA.x, wpA.z) : 0;
                      const defWalk = Math.max(0.45, Math.min(4.5, Number((distM * 0.85).toFixed(2))));

                      const applyDepthWalk = (direction: 'closer' | 'farther') => {
                        const anchorWp = wpB ?? wpA ?? bg360Cfg.waypoints[0];
                        if (!anchorWp) return;
                        const r = Math.hypot(anchorWp.x, anchorWp.z);
                        const ux = r > 0.05 ? anchorWp.x / r : 0;
                        const uz = r > 0.05 ? anchorWp.z / r : -1;
                        const targetR =
                          direction === 'closer'
                            ? Number(Math.max(1.35, Math.min(r * 0.52, r - 1.4)).toFixed(2))
                            : Number(Math.min(11.5, Math.max(r * 1.8, r + 2.6)).toFixed(2));
                        if (Math.abs(targetR - r) < 0.35) {
                          setNotice(
                            direction === 'closer'
                              ? 'El personaje ya está muy cerca de la cámara.'
                              : 'El personaje ya está cerca del límite lejano.'
                          );
                          return;
                        }
                        const nx = Number((ux * targetR).toFixed(2));
                        const nz = Number((uz * targetR).toFixed(2));
                        const existingMatch = bg360Cfg.waypoints.find(
                          (w) => w.id !== anchorWp.id && Math.hypot(w.x - nx, w.z - nz) < 0.55
                        );
                        const destWp: FloorWaypoint360 = existingMatch ?? {
                          id: `wp_${Date.now()}`,
                          label: `${direction === 'closer' ? 'Cerca' : 'Lejos'} ${targetR.toFixed(1)}m`,
                          x: nx,
                          z: nz,
                        };
                        const nextWaypoints = existingMatch
                          ? bg360Cfg.waypoints
                          : [...bg360Cfg.waypoints, destWp].slice(0, 32);
                        setScene((prev) => {
                          const curBg = resolveSceneBackground(prev);
                          const cur360 = resolveScene360Config(curBg.bg360);
                          return {
                            ...prev,
                            background: {
                              ...curBg,
                              bg360: { ...cur360, waypoints: nextWaypoints },
                            },
                            viewBeats: prev.viewBeats.map((vb) =>
                              vb.id === activeViewBeat.id
                                ? {
                                    ...vb,
                                    bg360: {
                                      ...vb.bg360,
                                      waypointFromId: anchorWp.id,
                                      waypointToId: destWp.id,
                                      facingMode: 'walk_dir',
                                    },
                                  }
                                : vb
                            ),
                          };
                        });
                      };

                      return (
                        <div className="space-y-1.5">
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => applyDepthWalk('closer')}
                              className="py-1 px-2 text-[10px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer whitespace-nowrap"
                              title="Crear/usar punto más cerca de la cámara para caminar hacia ella y agrandarse en perspectiva"
                            >
                              Caminar más cerca
                            </button>
                            <button
                              type="button"
                              onClick={() => applyDepthWalk('farther')}
                              className="py-1 px-2 text-[10px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer whitespace-nowrap"
                              title="Crear/usar punto más lejos de la cámara para alejarse de espalda y achicarse en perspectiva"
                            >
                              Alejarse al fondo
                            </button>
                          </div>

                          {isRoute && (
                            <>
                              <div className="text-[10px] text-md-on-surface-variant tabular-nums">
                                Ruta {distM.toFixed(1)} m ·{' '}
                                {radialDelta < -0.4
                                  ? 'Se acerca a cámara (escala +)'
                                  : radialDelta > 0.4
                                    ? 'Se aleja de cámara (escala −)'
                                    : 'Desplazamiento lateral'}
                              </div>
                              <label className="block space-y-1">
                                <div className="flex justify-between text-[11px] text-md-on-surface-variant tabular-nums">
                                  <span>Duración de caminata</span>
                                  <span className="font-mono text-md-on-surface">
                                    {(activeViewBeat.stageMoveDurationSec ?? defWalk).toFixed(2)}s
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={0.35}
                                  max={6.0}
                                  step={0.05}
                                  value={activeViewBeat.stageMoveDurationSec ?? defWalk}
                                  onChange={(e) =>
                                    updateViewBeat(activeViewBeat.id, {
                                      stageMoveDurationSec: Number(e.target.value),
                                    })
                                  }
                                  className="studio-slider"
                                />
                              </label>
                            </>
                          )}
                        </div>
                      );
                    })()}

                    <div className="space-y-1">
                      <div className="text-[11px] text-md-on-surface-variant">
                        Orientación del personaje
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            ['walk_dir', 'Al caminar'],
                            ['camera', 'Hacia cámara'],
                            ['custom', 'Ángulo fijo'],
                          ] as Array<[Scene360FacingMode, string]>
                        ).map(([fm, lbl]) => {
                          const hasRoute =
                            (activeViewBeat.bg360?.waypointFromId ?? bg360Cfg.waypoints[0]?.id) !==
                            (activeViewBeat.bg360?.waypointToId ?? bg360Cfg.waypoints[0]?.id);
                          const curFm =
                            activeViewBeat.bg360?.facingMode ?? (hasRoute ? 'walk_dir' : 'camera');
                          return (
                            <button
                              key={fm}
                              type="button"
                              onClick={() =>
                                updateViewBeat(activeViewBeat.id, {
                                  bg360: { ...activeViewBeat.bg360, facingMode: fm },
                                })
                              }
                              className={`py-1 px-1 text-[10px] rounded border cursor-pointer whitespace-nowrap transition-colors ${
                                curFm === fm
                                  ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                                  : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-container'
                              }`}
                            >
                              {lbl}
                            </button>
                          );
                        })}
                      </div>
                      {activeViewBeat.bg360?.facingMode === 'custom' && (
                        <label className="block space-y-1 pt-1">
                          <div className="flex justify-between text-[11px] text-md-on-surface-variant tabular-nums">
                            <span>Ángulo mundial</span>
                            <span className="font-mono text-md-on-surface">
                              {Math.round(activeViewBeat.bg360?.facingYawDeg ?? 0)}°
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-180}
                            max={180}
                            step={5}
                            value={activeViewBeat.bg360?.facingYawDeg ?? 0}
                            onChange={(e) =>
                              updateViewBeat(activeViewBeat.id, {
                                bg360: {
                                  ...activeViewBeat.bg360,
                                  facingYawDeg: Number(e.target.value),
                                },
                              })
                            }
                            className="studio-slider"
                          />
                        </label>
                      )}
                    </div>

                    <div className="space-y-2 pt-2 border-t border-md-outline-variant/70">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-md-on-surface-variant">Cámara 360°</span>
                        <div className="grid grid-cols-2 gap-1 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded">
                          {(
                            [
                              ['follow', 'Seguir suave'],
                              ['manual', 'Manual'],
                            ] as const
                          ).map(([cm, lbl]) => {
                            const active = (activeViewBeat.bg360?.cameraMode ?? 'follow') === cm;
                            return (
                              <button
                                key={cm}
                                type="button"
                                onClick={() => {
                                  const liveCam = frameEval.expr.bg360;
                                  updateViewBeat(activeViewBeat.id, {
                                    bg360: {
                                      ...activeViewBeat.bg360,
                                      cameraMode: cm,
                                      ...(cm === 'manual' &&
                                      activeViewBeat.bg360?.camYawDeg === undefined
                                        ? {
                                            camYawDeg: Number(
                                              (liveCam?.camYawDeg ?? bg360Cfg.defaultYawDeg).toFixed(
                                                1
                                              )
                                            ),
                                            camPitchDeg: Number(
                                              (
                                                liveCam?.camPitchDeg ?? bg360Cfg.defaultPitchDeg
                                              ).toFixed(1)
                                            ),
                                          }
                                        : {}),
                                    },
                                  });
                                }}
                                className={`px-2 py-0.5 text-[10px] rounded cursor-pointer whitespace-nowrap transition-colors ${
                                  active
                                    ? 'bg-md-primary text-md-on-primary font-medium'
                                    : 'text-md-on-surface-variant hover:text-md-on-surface'
                                }`}
                              >
                                {lbl}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {(activeViewBeat.bg360?.cameraMode ?? 'follow') === 'follow' ? (
                        <div className="grid grid-cols-2 gap-2.5">
                          <label className="block space-y-1">
                            <div className="flex justify-between text-[11px] text-md-on-surface-variant tabular-nums">
                              <span>Desvío encuadre</span>
                              <span className="font-mono text-md-on-surface">
                                {Math.round(activeViewBeat.bg360?.followYawOffsetDeg ?? 0)}°
                              </span>
                            </div>
                            <input
                              type="range"
                              min={-30}
                              max={30}
                              step={1}
                              value={activeViewBeat.bg360?.followYawOffsetDeg ?? 0}
                              onChange={(e) =>
                                updateViewBeat(activeViewBeat.id, {
                                  bg360: {
                                    ...activeViewBeat.bg360,
                                    followYawOffsetDeg: Number(e.target.value),
                                  },
                                })
                              }
                              className="studio-slider"
                            />
                          </label>
                          <label className="block space-y-1">
                            <div className="flex justify-between text-[11px] text-md-on-surface-variant tabular-nums">
                              <span>Lente (FOV)</span>
                              <span className="font-mono text-md-on-surface">
                                {Math.round(
                                  activeViewBeat.bg360?.fovDeg ?? bg360Cfg.defaultFovDeg
                                )}
                                °
                              </span>
                            </div>
                            <input
                              type="range"
                              min={35}
                              max={95}
                              step={1}
                              value={activeViewBeat.bg360?.fovDeg ?? bg360Cfg.defaultFovDeg}
                              onChange={(e) =>
                                updateViewBeat(activeViewBeat.id, {
                                  bg360: {
                                    ...activeViewBeat.bg360,
                                    fovDeg: Number(e.target.value),
                                  },
                                })
                              }
                              className="studio-slider"
                            />
                          </label>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="grid grid-cols-2 gap-2.5">
                            <label className="block space-y-1">
                              <div className="flex justify-between text-[11px] text-md-on-surface-variant tabular-nums">
                                <span>Giro (Yaw)</span>
                                <span className="font-mono text-md-on-surface">
                                  {Math.round(
                                    activeViewBeat.bg360?.camYawDeg ?? bg360Cfg.defaultYawDeg
                                  )}
                                  °
                                </span>
                              </div>
                              <input
                                type="range"
                                min={-180}
                                max={180}
                                step={1}
                                value={activeViewBeat.bg360?.camYawDeg ?? bg360Cfg.defaultYawDeg}
                                onChange={(e) =>
                                  updateViewBeat(activeViewBeat.id, {
                                    bg360: {
                                      ...activeViewBeat.bg360,
                                      cameraMode: 'manual',
                                      camYawDeg: Number(e.target.value),
                                    },
                                  })
                                }
                                className="studio-slider"
                              />
                            </label>
                            <label className="block space-y-1">
                              <div className="flex justify-between text-[11px] text-md-on-surface-variant tabular-nums">
                                <span>Inclinación</span>
                                <span className="font-mono text-md-on-surface">
                                  {Math.round(
                                    activeViewBeat.bg360?.camPitchDeg ?? bg360Cfg.defaultPitchDeg
                                  )}
                                  °
                                </span>
                              </div>
                              <input
                                type="range"
                                min={-55}
                                max={45}
                                step={1}
                                value={
                                  activeViewBeat.bg360?.camPitchDeg ?? bg360Cfg.defaultPitchDeg
                                }
                                onChange={(e) =>
                                  updateViewBeat(activeViewBeat.id, {
                                    bg360: {
                                      ...activeViewBeat.bg360,
                                      cameraMode: 'manual',
                                      camPitchDeg: Number(e.target.value),
                                    },
                                  })
                                }
                                className="studio-slider"
                              />
                            </label>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <label className="flex-1 block space-y-1">
                              <div className="flex justify-between text-[11px] text-md-on-surface-variant tabular-nums">
                                <span>Lente (FOV)</span>
                                <span className="font-mono text-md-on-surface">
                                  {Math.round(
                                    activeViewBeat.bg360?.fovDeg ?? bg360Cfg.defaultFovDeg
                                  )}
                                  °
                                </span>
                              </div>
                              <input
                                type="range"
                                min={35}
                                max={95}
                                step={1}
                                value={activeViewBeat.bg360?.fovDeg ?? bg360Cfg.defaultFovDeg}
                                onChange={(e) =>
                                  updateViewBeat(activeViewBeat.id, {
                                    bg360: {
                                      ...activeViewBeat.bg360,
                                      fovDeg: Number(e.target.value),
                                    },
                                  })
                                }
                                className="studio-slider"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                const toId =
                                  activeViewBeat.bg360?.waypointToId ?? bg360Cfg.waypoints[0]?.id;
                                const wp =
                                  bg360Cfg.waypoints.find((w) => w.id === toId) ??
                                  bg360Cfg.waypoints[0];
                                if (!wp) return;
                                const look = computeLookAtAnglesForFloorPoint(
                                  wp.x,
                                  wp.z,
                                  bg360Cfg.floorHeightM
                                );
                                updateViewBeat(activeViewBeat.id, {
                                  bg360: {
                                    ...activeViewBeat.bg360,
                                    cameraMode: 'manual',
                                    camYawDeg: Number(look.yawDeg.toFixed(1)),
                                    camPitchDeg: Number(look.pitchDeg.toFixed(1)),
                                  },
                                });
                              }}
                              className="px-2 py-1 mt-3 text-[10px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer whitespace-nowrap"
                              title="Centrar la cámara hacia el punto destino"
                            >
                              Apuntar al punto
                            </button>
                          </div>
                        </div>
                      )}
                      <div className="text-[10px] text-md-on-surface-variant">
                        También puedes arrastrar directamente sobre el lienzo para girar la cámara 360°.
                      </div>
                    </div>
                  </div>
                ) : (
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
                  </div>
                )}

                <div className="space-y-2 pt-2 border-t border-md-outline-variant">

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
                        max={12}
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

                  <div className="pt-1.5">
                    <EasingPresetPicker
                      label="Curva de cámara / zoom del plano"
                      value={activeViewBeat.easing}
                      onChange={(easing) => updateViewBeat(activeViewBeat.id, { easing })}
                    />
                  </div>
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
                      <span>Estilo de Animación ({resolveSceneFps(scene)} fps)</span>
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

                  {/* Selector real de FPS para exportación */}
                  <div className="pt-1.5 space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-md-on-surface font-medium">Cuadros por segundo (FPS)</span>
                      <span className="font-mono text-md-on-surface-variant">{resolveSceneFps(scene)} fps</span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {VALID_EXPORT_FPS.map((fpsOption) => {
                        const active = resolveSceneFps(scene) === fpsOption;
                        return (
                          <button
                            key={fpsOption}
                            type="button"
                            onClick={() => setScene((prev) => ({ ...prev, fps: fpsOption }))}
                            className={`py-1.5 text-[11px] font-mono rounded border cursor-pointer transition-colors ${
                              active
                                ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-semibold'
                                : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-container'
                            }`}
                          >
                            {fpsOption} fps
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <SceneSecondaryAudioPanel
                    config={scene.secondaryAudio}
                    durationSec={scene.durationSec}
                    hasBlob={Boolean(secondaryAudioBlob && secondaryAudioUrl)}
                    onUploadFile={handleUploadSecondaryAudio}
                    onUpdateConfig={handleUpdateSecondaryAudio}
                    onRemove={handleRemoveSecondaryAudio}
                  />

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
                      {bgCfg.mode === 'bg360'
                        ? 'Escala del Personaje en 360°'
                        : 'Encuadre del Personaje en Escena'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateOutput(
                          bgCfg.mode === 'bg360'
                            ? { charScale: 1 }
                            : { charScale: 1, charOffsetX: 0, charOffsetY: 0 }
                        )
                      }
                      className="text-[11px] text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                    >
                      Restablecer
                    </button>
                  </div>

                  {bgCfg.mode !== 'bg360' && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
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
                  )}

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

                  {bgCfg.mode === 'bg360' ? (
                    <div className="text-[10px] leading-snug text-md-on-surface-variant">
                      En Entorno 360°, la ubicación sobre el piso se define con{' '}
                      <span className="text-md-on-surface font-medium">Puntos en el suelo</span> y el plano (cuerpo/rostro) desde{' '}
                      <span className="text-md-on-surface font-medium">Encuadre de Cámara</span> en cada bloque.
                    </div>
                  ) : (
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
                  )}
                </div>

                {/* Fondo de Escena */}
                <div className="space-y-2.5 pt-3 border-t border-md-outline-variant">
                  <div className="text-xs font-medium text-md-on-surface">Fondo de Escena</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded">
                    {(
                      [
                        ['transparent', 'Transparente'],
                        ['color', 'Color'],
                        ['image', 'Imagen'],
                        ['bg360', 'Entorno 360°'],
                      ] as Array<[SceneBackgroundMode, string]>
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          if (mode !== 'bg360') {
                            setMovingWaypointId360(null);
                            setFloorEdit360Mode('orbit');
                            setHoverFloorHit360(null);
                          } else {
                            setDragMode('off');
                          }
                          updateBackground({ mode });
                        }}
                        className={`py-1.5 px-1 text-[10px] font-medium rounded cursor-pointer whitespace-nowrap transition-colors ${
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

                  {bgCfg.mode === 'bg360' && (
                    <div className="space-y-3 p-2.5 rounded border border-md-outline-variant bg-md-surface-lowest">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-md-on-surface-variant flex items-center gap-1">
                          <span>Formato 360°</span>
                          <InfoTip
                            title="Formatos 360° compatibles"
                            text="Equirectangular 2:1 carga una sola imagen panorámica. Cubemap de 6 caras acepta las 6 vistas (+X, -X, +Y, -Y, +Z, -Z) autodetectando sus nombres."
                          />
                        </span>
                        <div className="grid grid-cols-2 gap-1 p-0.5 bg-md-surface-low border border-md-outline-variant rounded">
                          {(
                            [
                              ['equirectangular', 'Equirectangular 2:1'],
                              ['cubemap', 'Cubemap 6 caras'],
                            ] as const
                          ).map(([fmt, lbl]) => (
                            <button
                              key={fmt}
                              type="button"
                              onClick={() => updateBg360Config({ format: fmt })}
                              className={`px-2 py-1 text-[10px] rounded cursor-pointer whitespace-nowrap transition-colors ${
                                bg360Cfg.format === fmt
                                  ? 'bg-md-primary text-md-on-primary font-medium'
                                  : 'text-md-on-surface-variant hover:text-md-on-surface'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>

                      {bg360Cfg.format === 'equirectangular' ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2">
                            <label className="flex-1 py-1.5 px-2.5 text-xs font-medium rounded border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap">
                              <Upload className="w-3.5 h-3.5 text-md-primary" />
                              {bgImageEl ? 'Cambiar panorama 360°' : 'Subir panorama 2:1'}
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handleUploadEquirect360}
                                className="hidden"
                              />
                            </label>
                            {bgImageEl && (
                              <button
                                type="button"
                                onClick={handleClearBgImage}
                                className="p-1.5 rounded border border-red-600/35 dark:border-red-500/30 text-red-700 dark:text-red-300 hover:bg-red-500/15 cursor-pointer"
                                title="Quitar panorama"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          {bgImageEl && (
                            <div className="text-[10px] text-md-on-surface-variant flex items-center justify-between gap-2 tabular-nums">
                              <span className="truncate">{bgCfg.imageName}</span>
                              <span className="font-mono shrink-0">
                                {bgImageEl.naturalWidth}×{bgImageEl.naturalHeight}
                              </span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="flex items-center gap-2">
                            <label className="flex-1 py-1.5 px-2.5 text-xs font-medium rounded border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap">
                              <Upload className="w-3.5 h-3.5 text-md-primary" />
                              Subir 6 caras (lote)
                              <input
                                type="file"
                                accept="image/*"
                                multiple
                                onChange={handleUploadCubemapBatch}
                                className="hidden"
                              />
                            </label>
                            {CUBEMAP_FACE_ORDER.some((f) => Boolean(cubemapFaceEls[f])) && (
                              <button
                                type="button"
                                onClick={handleClearCubemap}
                                className="p-1.5 rounded border border-red-600/35 dark:border-red-500/30 text-red-700 dark:text-red-300 hover:bg-red-500/15 cursor-pointer"
                                title="Limpiar 6 caras"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            {CUBEMAP_FACE_ORDER.map((face) => {
                              const loaded = Boolean(cubemapFaceEls[face]);
                              const meta = CUBEMAP_FACE_META[face];
                              return (
                                <label
                                  key={face}
                                  title={`${meta.label} — ${meta.hint}. Clic para cargar o reemplazar`}
                                  className={`px-2 py-1.5 rounded border text-left cursor-pointer transition-colors ${
                                    loaded
                                      ? 'border-md-primary/60 bg-md-secondary-container/45 text-md-on-surface'
                                      : 'border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface-variant'
                                  }`}
                                >
                                  <div className="flex items-center justify-between text-[10px] font-medium">
                                    <span>{meta.short}</span>
                                    {loaded && <Check className="w-3 h-3 text-md-primary" />}
                                  </div>
                                  <div className="text-[9px] truncate opacity-80">
                                    {meta.label.split(' ')[0]}
                                  </div>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    onChange={(e) => handleUploadSingleCubemapFace(face, e)}
                                    className="hidden"
                                  />
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Live Floor Calibration Slider */}
                      <label className="block space-y-1 pt-2 border-t border-md-outline-variant/70">
                        <div className="flex justify-between items-center text-[11px] text-md-on-surface-variant tabular-nums">
                          <span className="flex items-center gap-1">
                            <span>Altura del suelo</span>
                            <InfoTip
                              title="Calibrar escala y suelo"
                              text="Ajusta la altura virtual de la cámara respecto al suelo (0.5m a 4.0m) mientras ves la rejilla hasta que los pies del personaje pisen naturalmente el piso de la foto."
                            />
                          </span>
                          <span className="font-mono text-md-on-surface">
                            {bg360Cfg.floorHeightM.toFixed(2)} m
                          </span>
                        </div>
                        <input
                          type="range"
                          min={MIN_FLOOR_HEIGHT_M}
                          max={MAX_FLOOR_HEIGHT_M}
                          step={0.05}
                          value={bg360Cfg.floorHeightM}
                          onPointerDown={() => setCalibratingFloor360(true)}
                          onPointerUp={() => setCalibratingFloor360(false)}
                          onBlur={() => setCalibratingFloor360(false)}
                          onChange={(e) =>
                            updateBg360Config(
                              { floorHeightM: Number(e.target.value) },
                              'bg360:floor_h'
                            )
                          }
                          className="studio-slider"
                        />
                      </label>

                      {/* Walkable Floor Waypoints */}
                      <div className="space-y-1.5 pt-2 border-t border-md-outline-variant/70">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-md-on-surface flex items-center gap-1">
                            <span>Puntos en el suelo ({bg360Cfg.waypoints.length})</span>
                            <InfoTip
                              title="Zonas caminables"
                              text="Define puntos seguros sobre el suelo donde el personaje puede pararse o caminar sin atravesar muebles ni paredes."
                            />
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setDragMode('off');
                              setMovingWaypointId360(null);
                              setFloorEdit360Mode((m) =>
                                m === 'place_waypoint' ? 'orbit' : 'place_waypoint'
                              );
                            }}
                            className={`px-2 py-1 text-[10px] font-medium rounded border flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                              floorEdit360Mode === 'place_waypoint' && !movingWaypointId360
                                ? 'border-md-primary bg-md-primary text-md-on-primary'
                                : 'border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface'
                            }`}
                          >
                            <MapPin className="w-3 h-3" />
                            {floorEdit360Mode === 'place_waypoint' && !movingWaypointId360
                              ? 'Terminar marcado'
                              : 'Marcar en lienzo'}
                          </button>
                        </div>

                        <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
                          {bg360Cfg.waypoints.map((wp) => {
                            const isBeatTarget = activeViewBeat?.bg360?.waypointToId === wp.id;
                            const isMovingThis =
                              floorEdit360Mode === 'place_waypoint' &&
                              movingWaypointId360 === wp.id;
                            return (
                              <div
                                key={wp.id}
                                className={`flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] ${
                                  isMovingThis
                                    ? 'border-md-primary bg-md-primary/10 ring-1 ring-md-primary/35'
                                    : isBeatTarget
                                      ? 'border-md-primary bg-md-secondary-container/45'
                                      : 'border-md-outline-variant bg-md-surface-low'
                                }`}
                              >
                                <input
                                  type="text"
                                  value={wp.label}
                                  onChange={(e) =>
                                    handleRenameFloorWaypoint(wp.id, e.target.value)
                                  }
                                  title="Clic para renombrar punto"
                                  aria-label="Nombre de punto en el suelo"
                                  className="flex-1 min-w-0 bg-md-surface-lowest border border-md-outline-variant/80 focus:border-md-primary px-1.5 py-0.5 rounded text-md-on-surface text-[11px] focus:outline-none"
                                />
                                <span className="text-[10px] font-mono tabular-nums text-md-on-surface-variant shrink-0">
                                  {Math.hypot(wp.x, wp.z).toFixed(1)}m
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDragMode('off');
                                    if (isMovingThis) {
                                      setMovingWaypointId360(null);
                                      setFloorEdit360Mode('orbit');
                                    } else {
                                      setMovingWaypointId360(wp.id);
                                      setFloorEdit360Mode('place_waypoint');
                                    }
                                  }}
                                  className={`px-1.5 py-0.5 text-[10px] rounded border flex items-center gap-1 cursor-pointer shrink-0 transition-colors ${
                                    isMovingThis
                                      ? 'border-md-primary bg-md-primary text-md-on-primary'
                                      : 'border-md-outline-variant hover:bg-md-surface-container text-md-on-surface'
                                  }`}
                                  title="Reubicar este punto haciendo clic en otro lugar del suelo 360°"
                                >
                                  <Move className="w-2.5 h-2.5" />
                                  {isMovingThis ? 'Elegir' : 'Mover'}
                                </button>
                                {activeViewBeat && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateViewBeat(activeViewBeat.id, {
                                        bg360: {
                                          ...activeViewBeat.bg360,
                                          waypointToId: wp.id,
                                        },
                                      })
                                    }
                                    className="px-1.5 py-0.5 text-[10px] rounded border border-md-outline-variant hover:bg-md-surface-container text-md-on-surface cursor-pointer shrink-0"
                                    title="Ubicar personaje en este punto en el bloque actual"
                                  >
                                    Ir
                                  </button>
                                )}
                                {bg360Cfg.waypoints.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteFloorWaypoint(wp.id)}
                                    className="p-0.5 text-red-700 dark:text-red-300 hover:bg-red-500/15 rounded cursor-pointer shrink-0"
                                    title="Eliminar punto"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 pt-2 border-t border-md-outline-variant/70">
                        <label className="block space-y-1">
                          <div className="flex justify-between text-[11px] text-md-on-surface-variant tabular-nums">
                            <span>Opacidad 360°</span>
                            <span className="font-mono text-md-on-surface">
                              {Math.round(bgCfg.imageOpacity * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.15}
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
                            max={20}
                            step={1}
                            value={bgCfg.imageBlurPx}
                            onChange={(e) =>
                              updateBackground({ imageBlurPx: Number(e.target.value) })
                            }
                            className="studio-slider"
                          />
                        </label>
                      </div>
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
                    <button
                      type="button"
                      onClick={() =>
                        updateGestureBeat(activeGestureBeat.id, {
                          locked: !activeGestureBeat.locked,
                        })
                      }
                      title={
                        activeGestureBeat.locked
                          ? 'Desbloquear actuación (la IA podrá modificarla)'
                          : 'Bloquear actuación para protegerla de IA/reglas'
                      }
                      className={`p-1 rounded border cursor-pointer ${
                        activeGestureBeat.locked
                          ? 'border-amber-500/60 bg-amber-500/20 text-amber-800 dark:text-amber-200'
                          : 'border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface'
                      }`}
                    >
                      {activeGestureBeat.locked ? (
                        <Lock className="w-3 h-3" />
                      ) : (
                        <Unlock className="w-3 h-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(activeGestureBeat.locked) || scopedAiLoading || !isSceneReadyForProduction}
                      onClick={() => {
                        setScopedPromptTarget((cur) =>
                          cur?.kind === 'gesture' && cur.beatId === activeGestureBeat.id
                            ? null
                            : { kind: 'gesture', beatId: activeGestureBeat.id }
                        );
                        setScopedPromptNote('');
                      }}
                      title={
                        activeGestureBeat.locked
                          ? 'Desbloquea esta línea para editarla con IA'
                          : 'Pedir a la IA que rehaga solo esta línea sin mover el resto'
                      }
                      className="px-2 py-1 text-[11px] rounded border border-md-primary/45 bg-md-secondary-container/60 hover:bg-md-secondary-container text-md-on-secondary-container flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {scopedAiLoading &&
                      scopedPromptTarget?.kind === 'gesture' &&
                      scopedPromptTarget.beatId === activeGestureBeat.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      IA línea
                    </button>
                    {activeBaseGesture && (
                      <button
                        type="button"
                        onClick={() => handleOpenGestureInStudio(activeBaseGesture, false)}
                        className="px-2.5 py-1 text-[11px] rounded border border-md-primary/45 bg-md-secondary-container hover:brightness-110 text-md-on-secondary-container flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        title="Editar esta actuación y su lenguaje corporal en Actuación sin tocar poses ±1"
                      >
                        <Pencil className="w-3 h-3" />
                        Editar en Actuación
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

                {scopedPromptTarget?.kind === 'gesture' &&
                  scopedPromptTarget.beatId === activeGestureBeat.id && (
                    <div className="p-2 rounded-lg border border-md-primary/40 bg-md-secondary-container/30 flex items-center gap-1.5">
                      <input
                        autoFocus
                        type="text"
                        value={scopedPromptNote}
                        onChange={(e) => setScopedPromptNote(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            void handleRunScopedAi(
                              { kind: 'gesture', beatId: activeGestureBeat.id },
                              scopedPromptNote
                            );
                          } else if (e.key === 'Escape') {
                            setScopedPromptTarget(null);
                          }
                        }}
                        placeholder="Indicación opcional para esta línea (ej. más sorprendido)…"
                        className="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-md-outline-variant bg-md-surface text-md-on-surface focus:outline-none focus:border-md-primary"
                      />
                      <button
                        type="button"
                        disabled={scopedAiLoading}
                        onClick={() =>
                          void handleRunScopedAi(
                            { kind: 'gesture', beatId: activeGestureBeat.id },
                            scopedPromptNote
                          )
                        }
                        className="px-2.5 py-1 text-xs font-medium rounded bg-md-primary text-md-on-primary hover:brightness-110 cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        {scopedAiLoading ? 'Generando…' : 'Generar'}
                      </button>
                    </div>
                  )}

                <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-2.5">
                  <div className="space-y-1">
                    <span className="text-[11px] text-md-on-surface-variant flex items-center gap-1">
                      <span>Postura Corporal Base (Taller y Ficha)</span>
                      <InfoTip
                        title="Postura Corporal Base"
                        text="Combina la expresión facial del bloque con una postura completa de cuerpo y brazos guardada en Actuación o Taller y Ficha, sin tener que editar los brazos manualmente."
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
                  <div className="sm:col-span-2 pt-0.5">
                    <EasingPresetPicker
                      label="Curva de entrada del gesto"
                      value={activeGestureBeat.easing}
                      onChange={(easing) => updateGestureBeat(activeGestureBeat.id, { easing })}
                    />
                  </div>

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

                  {(() => {
                    const beatView =
                      activeViewBeat?.ang ?? bundle.capabilities.detectedViews?.[0] ?? 'q3';
                    const armOptionsR = filterArmPosesForView(bundle.capabilities, 'Right', beatView);
                    const armOptionsL = filterArmPosesForView(bundle.capabilities, 'Left', beatView);
                    return (
                      <>
                        <label className="space-y-1">
                          <span className="text-[11px] text-md-on-surface-variant">Brazo Derecho</span>
                          <select
                            value={
                              activeGestureBeat.overrides?.armR ??
                              activeBaseGesture?.patch.armR ??
                              armOptionsR[0]?.id ??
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
                            {armOptionsR.length === 0 ? (
                              <option value="" disabled>
                                Sin poses disponibles en esta vista
                              </option>
                            ) : (
                              armOptionsR.map((a) => {
                                const clean = formatArmPoseLabelClean(a);
                                const il = getArmPoseIntentLabel(a, bundle.rigDefinition);
                                return (
                                  <option key={a.id} value={a.id}>
                                    {il && !clean.toLowerCase().includes(il.toLowerCase())
                                      ? `${clean} · [${il}]`
                                      : clean}
                                  </option>
                                );
                              })
                            )}
                          </select>
                        </label>

                        <label className="space-y-1">
                          <span className="text-[11px] text-md-on-surface-variant">Brazo Izquierdo</span>
                          <select
                            value={
                              activeGestureBeat.overrides?.armL ??
                              activeBaseGesture?.patch.armL ??
                              armOptionsL[0]?.id ??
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
                            {armOptionsL.length === 0 ? (
                              <option value="" disabled>
                                Sin poses disponibles en esta vista
                              </option>
                            ) : (
                              armOptionsL.map((a) => {
                                const clean = formatArmPoseLabelClean(a);
                                const il = getArmPoseIntentLabel(a, bundle.rigDefinition);
                                return (
                                  <option key={a.id} value={a.id}>
                                    {il && !clean.toLowerCase().includes(il.toLowerCase())
                                      ? `${clean} · [${il}]`
                                      : clean}
                                  </option>
                                );
                              })
                            )}
                          </select>
                        </label>
                      </>
                    );
                  })()}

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

                {/* Phoneme Overrides Hint */}
                <div className="pt-2 border-t border-md-outline-variant text-[11px] text-md-on-surface-variant">
                  Las bocas A–H de cada palabra ahora se editan directamente debajo del <strong>Guion Sincronizado</strong> al hacer clic en cualquier palabra.
                </div>
              </div>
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
                Sube un audio y usa &quot;Sincronizar Boca&quot; o importa un JSON para ver el guion sincronizado al milisegundo.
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

          {activeWordForEditor && activeWordForEditor.phonemes.length > 0 && (
            <div className="px-2.5 py-2 rounded border border-md-outline-variant/80 bg-md-surface-lowest flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[11px] text-md-on-surface-variant shrink-0">
                Bocas de <strong className="text-md-on-surface">{activeWordForEditor.text}</strong>:
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {activeWordForEditor.phonemes.map((ph) => {
                  const eff = ph.customOverride ?? ph.v;
                  return (
                    <div
                      key={ph.id}
                      className="px-2 py-0.5 rounded border border-md-outline-variant bg-md-surface-low flex items-center gap-1.5"
                    >
                      <span className="text-[11px] text-md-on-surface-variant">{ph.txt}</span>
                      <select
                        aria-label={`Boca para ${ph.txt} en ${activeWordForEditor.text}`}
                        value={eff}
                        onChange={(e) =>
                          handleOverridePhoneme(ph.id, e.target.value as MouthLetter | 'X')
                        }
                        className="text-xs font-mono bg-transparent text-amber-700 dark:text-amber-300 cursor-pointer focus:outline-none"
                      >
                        {[
                          ...(bundle.capabilities.mouthLetters.length > 0
                            ? bundle.capabilities.mouthLetters
                            : RIG_CONSTANTS.letters),
                          'X',
                        ].map((lt) => (
                          <option
                            key={lt}
                            value={lt}
                            className="bg-md-surface-low text-md-on-surface"
                          >
                            {lt}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Multi-Track Visual Timeline */}
        <div className="space-y-1.5 select-none">
          {/* Timeline Zoom & Precision Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-md-on-surface-variant">
            <div className="flex items-center gap-2">
              <span className="font-mono tabular-nums text-md-on-surface">
                {formatTimecode(timeSec)} / {formatTimecode(scene.durationSec)} · f
                {Math.round(timeSec * BASE_SCENE_FPS)}
              </span>
              <span className="hidden md:inline text-md-on-surface-variant/80">
                Arrastra bordes en Pista 1–2 o mueve marcadores en Pista 3
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleSetTimelineZoom(timelineZoom - 0.5)}
                disabled={timelineZoom <= 1}
                className="p-1 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container disabled:opacity-40 text-md-on-surface cursor-pointer"
                title="Alejar zoom del timeline"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                aria-label="Zoom horizontal de la línea de tiempo"
                min={1}
                max={8}
                step={0.25}
                value={timelineZoom}
                onChange={(e) => handleSetTimelineZoom(Number(e.target.value))}
                className="w-24 studio-slider"
              />
              <button
                type="button"
                onClick={() => handleSetTimelineZoom(timelineZoom + 0.5)}
                disabled={timelineZoom >= 8}
                className="p-1 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container disabled:opacity-40 text-md-on-surface cursor-pointer"
                title="Acercar zoom del timeline (o Ctrl + Rueda)"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono tabular-nums w-9 text-right text-md-on-surface">
                {timelineZoom.toFixed(1).replace(/\.0$/, '')}x
              </span>
              {timelineZoom > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => setFollowPlayhead((v) => !v)}
                    title="Seguir automáticamente el cabezal al reproducir con zoom"
                    className={`px-2 py-0.5 text-[10px] rounded border cursor-pointer transition-colors ${
                      followPlayhead
                        ? 'border-md-primary/50 bg-md-secondary-container text-md-on-secondary-container'
                        : 'border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface-variant'
                    }`}
                  >
                    Seguir
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetTimelineZoom(1)}
                    className="px-2 py-0.5 text-[10px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                  >
                    Ajustar
                  </button>
                </>
              )}
            </div>
          </div>

          <div
            ref={timelineScrollRef}
            onWheel={(e) => {
              if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                handleSetTimelineZoom(timelineZoom * (e.deltaY < 0 ? 1.18 : 0.85));
              }
            }}
            onTouchStart={(e) => {
              if (e.touches.length === 2) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                timelinePinchRef.current = {
                  startDist: Math.max(10, Math.hypot(dx, dy)),
                  startZoom: timelineZoom,
                };
              }
            }}
            onTouchMove={(e) => {
              if (e.touches.length === 2 && timelinePinchRef.current) {
                e.preventDefault();
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                const dist = Math.hypot(dx, dy);
                handleSetTimelineZoom(
                  timelinePinchRef.current.startZoom * (dist / timelinePinchRef.current.startDist)
                );
              }
            }}
            onTouchEnd={() => {
              timelinePinchRef.current = null;
            }}
            onTouchCancel={() => {
              timelinePinchRef.current = null;
            }}
            className="rounded border border-md-outline-variant bg-md-surface-lowest px-2 py-2 overflow-x-auto studio-scroll"
          >
            <div
              ref={timelineRef}
              onClick={handleTimelineScrub}
              style={{ width: `${Math.round(timelineZoom * 100)}%` }}
              className="relative min-w-full space-y-2 cursor-pointer"
            >
              {/* Active Beat Loop Range Overlay */}
              {loopMode === 'beat' && (
                <div
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 bg-md-primary/10 border-x border-md-primary/55 z-10 pointer-events-none"
                  style={{
                    left: `${(playbackLoopBounds.startSec / Math.max(0.1, scene.durationSec)) * 100}%`,
                    width: `${Math.max(
                      0.5,
                      ((playbackLoopBounds.endSec - playbackLoopBounds.startSec) /
                        Math.max(0.1, scene.durationSec)) *
                        100
                    )}%`,
                  }}
                />
              )}

              {/* Playhead line */}
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-red-500 dark:bg-red-400 z-20 pointer-events-none"
                style={{
                  left: `${Math.min(100, Math.max(0, (timeSec / Math.max(0.1, scene.durationSec)) * 100))}%`,
                }}
              />

              {/* Live Drag Guide + Time Tooltip */}
              {timelineDragTooltip && (
                <div
                  className="absolute -top-0.5 z-30 pointer-events-none -translate-x-1/2 px-1.5 py-0.5 rounded bg-md-primary text-md-on-primary text-[10px] font-mono tabular-nums shadow-md whitespace-nowrap"
                  style={{
                    left: `${Math.min(
                      96,
                      Math.max(4, (timelineDragTooltip.timeSec / Math.max(0.1, scene.durationSec)) * 100)
                    )}%`,
                  }}
                >
                  {timelineDragTooltip.label}
                </div>
              )}

              {/* Interactive Time Ruler */}
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  beginTimelineDrag({ kind: 'scrub', startX: e.clientX, hasMoved: false }, e);
                }}
                title="Clic o arrastra en la regla para mover el cabezal"
                className="relative h-6 sm:h-5 border-b border-md-outline-variant/70 cursor-ew-resize touch-none"
              >
                {timelineRuler.ticks.map((tk) => {
                  const pct = (tk.timeSec / Math.max(0.1, scene.durationSec)) * 100;
                  const alignCls =
                    pct < 2 ? 'translate-x-0' : pct > 97 ? '-translate-x-full' : '-translate-x-1/2';
                  return (
                    <div
                      key={tk.timeSec}
                      style={{ left: `${pct}%` }}
                      className="absolute bottom-0 pointer-events-none"
                    >
                      <div
                        className={`w-px ${
                          tk.isMajor
                            ? 'h-2.5 bg-md-on-surface-variant/75'
                            : 'h-1.5 bg-md-outline-variant'
                        }`}
                      />
                      {tk.label && (
                        <span
                          className={`absolute bottom-2.5 left-0 ${alignCls} text-[9px] font-mono tabular-nums text-md-on-surface-variant whitespace-nowrap`}
                        >
                          {tk.label}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Waveform Envelope (drag-to-scrub) */}
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  beginTimelineDrag({ kind: 'scrub', startX: e.clientX, hasMoved: false }, e);
                }}
                className="h-9 flex items-center gap-px cursor-ew-resize touch-none"
              >
                {waveformBars.map((v, i) => (
                  <div
                    key={i}
                    className="flex-1 bg-md-primary/45 rounded-xs"
                    style={{ height: `${Math.max(10, Math.round(v * 100))}%` }}
                  />
                ))}
              </div>

              {/* Track 1: Planos / Vistas (Exclusive View Track with Direct Edge Resize) */}
              <div className="space-y-0.5">
                <div className="flex items-center justify-between text-[10px] text-md-on-surface-variant font-medium">
                  <span className="truncate">
                    Pista 1 · Planos y Transiciones (arrastra bordes para ajustar corte)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleToggleTrackLock('views')}
                    title={
                      scene.trackLocks?.views
                        ? 'Desbloquear pista de Planos'
                        : 'Bloquear pista de Planos (protege contra IA y reglas)'
                    }
                    className={`px-1.5 py-0.5 rounded border flex items-center gap-1 text-[9px] cursor-pointer shrink-0 ${
                      scene.trackLocks?.views
                        ? 'border-amber-500/60 bg-amber-500/20 text-amber-800 dark:text-amber-200'
                        : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant hover:text-md-on-surface'
                    }`}
                  >
                    {scene.trackLocks?.views ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                    <span>{scene.trackLocks?.views ? 'Bloqueada' : 'Libre'}</span>
                  </button>
                </div>
                <div className="relative h-7 bg-md-surface-container/60 border border-md-outline-variant/60 rounded overflow-hidden">
                  {scene.viewBeats.map((vb, idx) => {
                    const leftPct = (vb.startSec / scene.durationSec) * 100;
                    const widthPct = ((vb.endSec - vb.startSec) / scene.durationSec) * 100;
                    const selected = activeViewBeat?.id === vb.id;
                    const hasRightNeighbor = idx < scene.viewBeats.length - 1;
                    return (
                      <React.Fragment key={vb.id}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (suppressTimelineClickRef.current) return;
                            setSelectedViewBeatId(vb.id);
                            setInspectorTab('bloque');
                            setBloqueSubTab('view');
                            seekTo(Math.min(vb.endSec - 0.001, vb.startSec + 0.002), {
                              syncBeats: false,
                            });
                          }}
                          style={{ left: `${leftPct}%`, width: `${Math.max(1.2, widthPct)}%` }}
                          className={`absolute top-0.5 bottom-0.5 px-2 text-left text-[11px] rounded border truncate cursor-pointer ${
                            selected
                              ? 'border-sky-600/50 dark:border-sky-400 bg-sky-500/20 text-sky-900 dark:text-sky-100 font-medium'
                              : 'border-md-outline-variant bg-md-surface-low text-md-on-surface hover:bg-md-surface-high'
                          }`}
                        >
                          {HEAD_ANGLE_LABELS[vb.ang]}
                          {vb.flipX ? ' Inv.' : ''} · {vb.transition === 'cut' ? 'Corte' : vb.transition}
                        </button>
                        {hasRightNeighbor && (
                          <div
                            role="separator"
                            aria-orientation="vertical"
                            aria-label="Ajustar límite entre vistas"
                            title="Arrastra para ajustar el momento del cambio de vista"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              setSelectedViewBeatId(vb.id);
                              setInspectorTab('bloque');
                              setBloqueSubTab('view');
                              beginTimelineDrag(
                                {
                                  kind: 'trim_beat',
                                  track: 'view',
                                  leftBeatId: vb.id,
                                  startX: e.clientX,
                                  hasMoved: false,
                                },
                                e
                              );
                            }}
                            onClick={(e) => e.stopPropagation()}
                            style={{ left: `${(vb.endSec / scene.durationSec) * 100}%` }}
                            className="absolute top-0 bottom-0 w-6 -ml-3 sm:w-3.5 sm:-ml-1.75 z-10 cursor-ew-resize touch-none group flex items-center justify-center"
                          >
                            <span className="w-0.5 h-4 rounded-full bg-sky-500/70 group-hover:bg-sky-400 group-hover:w-1 transition-all" />
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>

              {/* Track 2: Actuaciones / Líneas (Reusable View-Agnostic Gestures with Direct Edge Resize) */}
              <div className="space-y-0.5">
                <div className="flex items-center justify-between text-[10px] text-md-on-surface-variant font-medium">
                  <span className="truncate">
                    Pista 2 · Actuaciones y Líneas (arrastra bordes para ajustar duración)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleToggleTrackLock('gestures')}
                    title={
                      scene.trackLocks?.gestures
                        ? 'Desbloquear pista de Actuaciones'
                        : 'Bloquear pista de Actuaciones (protege contra IA y reglas)'
                    }
                    className={`px-1.5 py-0.5 rounded border flex items-center gap-1 text-[9px] cursor-pointer shrink-0 ${
                      scene.trackLocks?.gestures
                        ? 'border-amber-500/60 bg-amber-500/20 text-amber-800 dark:text-amber-200'
                        : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant hover:text-md-on-surface'
                    }`}
                  >
                    {scene.trackLocks?.gestures ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                    <span>{scene.trackLocks?.gestures ? 'Bloqueada' : 'Libre'}</span>
                  </button>
                </div>
                <div className="relative h-7 bg-md-surface-container/60 border border-md-outline-variant/60 rounded overflow-hidden">
                  {scene.gestureBeats.map((gb, idx) => {
                    const leftPct = (gb.startSec / scene.durationSec) * 100;
                    const widthPct = ((gb.endSec - gb.startSec) / scene.durationSec) * 100;
                    const g = effectiveGestures.find((item) => item.id === gb.gestureId);
                    const selected = activeGestureBeat?.id === gb.id;
                    const hasRightNeighbor = idx < scene.gestureBeats.length - 1;
                    return (
                      <React.Fragment key={gb.id}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (suppressTimelineClickRef.current) return;
                            setSelectedGestureBeatId(gb.id);
                            setInspectorTab('bloque');
                            setBloqueSubTab('beat');
                            seekTo(Math.min(gb.endSec - 0.001, gb.startSec + 0.002), {
                              syncBeats: false,
                            });
                          }}
                          style={{ left: `${leftPct}%`, width: `${Math.max(1.2, widthPct)}%` }}
                          className={`absolute top-0.5 bottom-0.5 px-2 text-left text-[11px] rounded border truncate cursor-pointer ${
                            selected
                              ? 'border-amber-600/50 dark:border-amber-400 bg-amber-500/20 text-amber-900 dark:text-amber-100 font-medium'
                              : 'border-md-outline-variant bg-md-surface-low text-md-on-surface hover:bg-md-surface-high'
                          }`}
                        >
                          {g?.name ?? gb.gestureId}
                        </button>
                        {hasRightNeighbor && (
                          <div
                            role="separator"
                            aria-orientation="vertical"
                            aria-label="Ajustar límite entre actuaciones"
                            title="Arrastra para ajustar cuándo cambia la actuación"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              setSelectedGestureBeatId(gb.id);
                              setInspectorTab('bloque');
                              setBloqueSubTab('beat');
                              beginTimelineDrag(
                                {
                                  kind: 'trim_beat',
                                  track: 'gesture',
                                  leftBeatId: gb.id,
                                  startX: e.clientX,
                                  hasMoved: false,
                                },
                                e
                              );
                            }}
                            onClick={(e) => e.stopPropagation()}
                            style={{ left: `${(gb.endSec / scene.durationSec) * 100}%` }}
                            className="absolute top-0 bottom-0 w-6 -ml-3 sm:w-3.5 sm:-ml-1.75 z-10 cursor-ew-resize touch-none group flex items-center justify-center"
                          >
                            <span className="w-0.5 h-4 rounded-full bg-amber-500/70 group-hover:bg-amber-400 group-hover:w-1 transition-all" />
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>

              {/* Track 3: Unified Actions & Accents (Draggable Markers + Optional Edge Resize) */}
              <div className="space-y-0.5">
                <div className="flex items-center justify-between gap-2 text-[10px] text-md-on-surface-variant font-medium">
                  <span className="truncate">
                    Pista 3 · Acciones y Acentos (arrastra marcadores o clic para editar)
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-md-on-surface-variant/80">
                      {scene.accents.filter((a) => a.kind === 'animated_gesture').length} acciones
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleTrackLock('accents')}
                      title={
                        scene.trackLocks?.accents
                          ? 'Desbloquear pista de Acentos'
                          : 'Bloquear pista de Acentos (protege contra IA y reglas)'
                      }
                      className={`px-1.5 py-0.5 rounded border flex items-center gap-1 text-[9px] cursor-pointer ${
                        scene.trackLocks?.accents
                          ? 'border-amber-500/60 bg-amber-500/20 text-amber-800 dark:text-amber-200'
                          : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant hover:text-md-on-surface'
                      }`}
                    >
                      {scene.trackLocks?.accents ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                      <span>{scene.trackLocks?.accents ? 'Bloqueada' : 'Libre'}</span>
                    </button>
                  </div>
                </div>
                <div className="relative h-8 sm:h-6 bg-md-surface-container/60 border border-md-outline-variant/60 rounded overflow-hidden">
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
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setSelectedAccentId(ac.id);
                            beginTimelineDrag(
                              {
                                kind: 'drag_accent',
                                accentId: ac.id,
                                startX: e.clientX,
                                hasMoved: false,
                              },
                              e
                            );
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (suppressTimelineClickRef.current) return;
                            setSelectedAccentId(ac.id);
                            seekTo(ac.timeSec);
                          }}
                          title={
                            auditIssue
                              ? `${auditIssue.reason === 'missing' ? 'Gesto animado no encontrado' : 'Incompatible con este rig'}: ${baseLabel} (${ac.timeSec.toFixed(2)}s)`
                              : `${baseLabel} (${ac.timeSec.toFixed(2)}s · ${ac.durationSec.toFixed(2)}s · ${ac.repeatCount ?? 1}x) — arrastra para mover`
                          }
                          style={{ left: `${leftPct}%`, width: `${Math.min(widthPct, 100 - leftPct)}%` }}
                          className={`absolute top-0.5 bottom-0.5 px-1 rounded text-[9px] font-medium text-white truncate flex items-center gap-0.5 cursor-grab active:cursor-grabbing touch-none transition-colors border ${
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
                        ? `Parpadeo (${ac.timeSec.toFixed(2)}s · ${ac.blinkEyeState || 'Automático'}) — arrastra para mover`
                        : `${accentLabelMap[ac.kind] || ac.kind} (${ac.timeSec.toFixed(2)}s · ${ac.durationSec.toFixed(2)}s) — arrastra para mover`;
                    if (ac.kind === 'blink') {
                      return (
                        <button
                          key={ac.id}
                          type="button"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setSelectedAccentId(ac.id);
                            beginTimelineDrag(
                              {
                                kind: 'drag_accent',
                                accentId: ac.id,
                                startX: e.clientX,
                                hasMoved: false,
                              },
                              e
                            );
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (suppressTimelineClickRef.current) return;
                            setSelectedAccentId(ac.id);
                            seekTo(ac.timeSec);
                          }}
                          title={accentTitle}
                          style={{ left: `${leftPct}%` }}
                          className={`absolute top-0.5 bottom-0.5 w-3.5 -ml-1.75 sm:w-2.5 sm:-ml-1 rounded-sm cursor-grab active:cursor-grabbing touch-none transition-colors ${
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
                      <div
                        key={ac.id}
                        style={{ left: `${leftPct}%`, width: `${Math.min(widthPct, 100 - leftPct)}%` }}
                        className="absolute top-0.5 bottom-0.5"
                      >
                        <button
                          type="button"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setSelectedAccentId(ac.id);
                            beginTimelineDrag(
                              {
                                kind: 'drag_accent',
                                accentId: ac.id,
                                startX: e.clientX,
                                hasMoved: false,
                              },
                              e
                            );
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (suppressTimelineClickRef.current) return;
                            setSelectedAccentId(ac.id);
                            seekTo(ac.timeSec);
                          }}
                          title={accentTitle}
                          className={`w-full h-full rounded-sm cursor-grab active:cursor-grabbing touch-none transition-colors ${color} ${
                            isSelected ? 'ring-1 ring-md-on-surface brightness-110' : 'opacity-90 hover:opacity-100'
                          }`}
                        />
                        {isSelected && (
                          <div
                            role="separator"
                            aria-orientation="vertical"
                            aria-label="Ajustar duración de acento"
                            title="Arrastra el borde derecho para ajustar duración"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              beginTimelineDrag(
                                {
                                  kind: 'resize_accent',
                                  accentId: ac.id,
                                  origTimeSec: ac.timeSec,
                                  startX: e.clientX,
                                  hasMoved: false,
                                },
                                e
                              );
                            }}
                            onClick={(e) => e.stopPropagation()}
                            className="absolute top-0 bottom-0 -right-1 w-2 cursor-ew-resize bg-white/80 dark:bg-white/70 rounded-r-sm z-10"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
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

      {/* Mobile Floating Ergonomic Toolbar */}
      <div className="flex md:hidden fixed bottom-3 left-3 right-3 z-30 p-2 pb-safe rounded-xl border border-md-outline bg-md-surface-high/95 backdrop-blur shadow-2xl items-center justify-around gap-1.5">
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
          onClick={() => setShowMobileQuickSheet(true)}
          className="py-2 px-2.5 text-xs font-medium rounded-lg border border-md-primary/45 bg-md-secondary-container text-md-on-secondary-container flex items-center justify-center gap-1 cursor-pointer shrink-0"
          title="Abrir Director rápido"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Rápido</span>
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

      <SceneMobileQuickSheet
        isOpen={showMobileQuickSheet}
        onClose={() => setShowMobileQuickSheet(false)}
        activeViewBeat={activeViewBeat ?? null}
        activeGestureBeat={activeGestureBeat ?? null}
        availableViews={getAvailableAnglesFromCapabilities(bundle.capabilities)}
        gestures={effectiveGestures}
        mouthCharts={bundle.capabilities.mouthCharts}
        onUpdateViewBeat={(patch) => {
          if (activeViewBeat) updateViewBeat(activeViewBeat.id, patch);
        }}
        onUpdateGestureBeat={(patch) => {
          if (activeGestureBeat) updateGestureBeat(activeGestureBeat.id, patch);
        }}
        onUpdateMouthChart={(chart) => {
          if (!activeGestureBeat) return;
          updateGestureBeat(activeGestureBeat.id, {
            overrides: {
              ...(activeGestureBeat.overrides || {}),
              mouthChart: chart,
            },
          });
        }}
        onOpenAi={() => setShowAiPanel(true)}
      />
        </>
      )}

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
            className="bg-md-surface-container border border-md-outline-variant rounded-2xl shadow-2xl max-w-lg w-full max-h-[90dvh] overflow-y-auto studio-scroll p-4 sm:p-5 space-y-4"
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
                disabled={lipSyncLoading || !isOnline}
                className="p-3.5 rounded-xl border border-md-primary/40 bg-md-secondary-container/30 hover:bg-md-secondary-container/60 hover:border-md-primary transition-all text-left flex flex-col justify-between gap-2.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 font-medium text-xs text-md-on-surface">
                      {!isOnline ? (
                        <WifiOff className="w-4 h-4 text-amber-500 shrink-0" />
                      ) : (
                        <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                      )}
                      <span>Generar con IA (Online)</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-md-on-surface-variant leading-snug">
                    Reconoce inglés y español. Transcribe palabras a texto y genera fonemas exactos (A–H).
                  </p>
                  {!isOnline ? (
                    <p className="text-[10px] font-medium text-amber-700 dark:text-amber-300 pt-0.5">
                      Sin conexión a internet; usa el modo Local Offline a la derecha.
                    </p>
                  ) : aiConfigured === false ? (
                    <p className="text-[10px] font-medium text-amber-700 dark:text-amber-300 pt-0.5">
                      IA del servidor sin configurar; usa el modo Local Offline.
                    </p>
                  ) : null}
                </div>
                <div className="flex items-center gap-1 text-[11px] font-medium text-md-primary pt-1">
                  {lipSyncLoading && lipSyncMode === 'ai' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Procesando audio...</span>
                    </>
                  ) : !isOnline ? (
                    <span>Requiere conexión</span>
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

      {/* Nueva Escena / Descartar Montaje Modal */}
      {showNewSceneModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
          onClick={() => setShowNewSceneModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-scene-modal-title"
            className="bg-md-surface-container border border-md-outline-variant rounded-2xl shadow-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto studio-scroll p-4 sm:p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-md-outline-variant/60 pb-3">
              <div>
                <h3 id="new-scene-modal-title" className="text-sm font-semibold text-md-on-surface">
                  Gestionar Escena Actual
                </h3>
                <p className="text-[11px] text-md-on-surface-variant mt-0.5">
                  Escena activa: <strong className="text-md-on-surface">{scene.name}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewSceneModal(false)}
                className="p-1 rounded-lg text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high cursor-pointer"
                title="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-md-on-surface">
                Nombre para nueva escena
              </span>
              <input
                type="text"
                value={newSceneNameDraft}
                onChange={(e) => setNewSceneNameDraft(e.target.value)}
                placeholder="Escena 01"
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-md-outline-variant bg-md-surface-lowest text-md-on-surface focus:outline-none focus:border-md-primary"
              />
            </label>

            <label className="flex items-start gap-2 rounded-xl border border-md-outline-variant/70 bg-md-surface-low px-3 py-2 text-xs text-md-on-surface-variant cursor-pointer">
              <input
                type="checkbox"
                checked={keepVisualSetupOnNew}
                onChange={(e) => setKeepVisualSetupOnNew(e.target.checked)}
                className="mt-0.5 rounded border-md-outline-variant accent-md-primary cursor-pointer"
              />
              <span>
                Conservar escenario/fondo, formato de salida y estilo de animación en la nueva escena
              </span>
            </label>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => handleResetSceneLifecycle('blank')}
                className="w-full p-3 rounded-xl border border-red-600/35 dark:border-red-500/40 bg-red-500/10 hover:bg-red-500/18 text-left cursor-pointer transition-colors"
              >
                <div className="text-xs font-semibold text-red-800 dark:text-red-200 flex items-center gap-1.5">
                  <Trash2 className="w-3.5 h-3.5" />
                  Empezar nueva escena en blanco
                </div>
                <div className="text-[11px] text-red-900/80 dark:text-red-200/80 mt-0.5">
                  Descarta audio, JSON, vistas, actuaciones y acentos de la escena actual.
                </div>
              </button>

              {(hasCustomSceneDirection(scene) || scene.accents.length > 0) && (
                <button
                  type="button"
                  onClick={() => handleResetSceneLifecycle('discard_direction')}
                  className="w-full p-3 rounded-xl border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-high text-left cursor-pointer transition-colors"
                >
                  <div className="text-xs font-semibold text-md-on-surface flex items-center gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5 text-md-primary" />
                    Solo descartar dirección / montaje
                  </div>
                  <div className="text-[11px] text-md-on-surface-variant mt-0.5">
                    Limpia vistas, actuaciones y acentos a 1 bloque base, conservando tu audio y JSON actuales.
                  </div>
                </button>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowNewSceneModal(false)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reimport Audio: Replace Scene vs Update Track Only Modal */}
      {pendingAudioReplace && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
          onClick={handleDismissPendingAudioReplace}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="replace-audio-modal-title"
            className="bg-md-surface-container border border-md-outline-variant rounded-2xl shadow-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto studio-scroll p-4 sm:p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-md-outline-variant/60 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-md-primary/10 text-md-primary">
                  <FileAudio className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="replace-audio-modal-title" className="text-sm font-semibold text-md-on-surface">
                    ¿Reemplazar escena con el nuevo audio?
                  </h3>
                  <p className="text-[11px] text-md-on-surface-variant">
                    {pendingAudioReplace.file.name} • {pendingAudioReplace.durationSec.toFixed(2)}s
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDismissPendingAudioReplace}
                className="p-1 rounded-lg text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high cursor-pointer"
                title="Cancelar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-md-on-surface-variant leading-relaxed">
              Ya tienes contenido en <strong className="text-md-on-surface">{scene.name}</strong>. Elige si quieres iniciar una escena limpia para este audio o conservar tu guion y montaje actuales.
            </p>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => applyLoadedAudioToScene(pendingAudioReplace, 'replace_scene')}
                className="w-full p-3 rounded-xl border border-md-primary/50 bg-md-secondary-container/45 hover:bg-md-secondary-container/75 text-left cursor-pointer transition-colors"
              >
                <div className="text-xs font-semibold text-md-on-surface">
                  Reemplazar escena completa (Recomendado)
                </div>
                <div className="text-[11px] text-md-on-surface-variant mt-0.5">
                  Borra guion previo, vistas, gestos y acentos, ajusta la duración a {pendingAudioReplace.durationSec.toFixed(2)}s y abre Sincronización Labial.
                </div>
              </button>

              {!isAiGeneratedTranscript(scene.transcript, scene.transcriptName) && (
                <button
                  type="button"
                  onClick={() => applyLoadedAudioToScene(pendingAudioReplace, 'audio_only')}
                  className="w-full p-3 rounded-xl border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-high text-left cursor-pointer transition-colors"
                >
                  <div className="text-xs font-semibold text-md-on-surface">
                    Solo actualizar pista de audio (JSON ElevenLabs)
                  </div>
                  <div className="text-[11px] text-md-on-surface-variant mt-0.5">
                    El JSON de ElevenLabs es externo (no está anidado al audio) y puede conservarse al cambiar la pista.
                  </div>
                </button>
              )}
              {isAiGeneratedTranscript(scene.transcript, scene.transcriptName) && (
                <div className="p-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 text-[11px] text-amber-800 dark:text-amber-200">
                  El JSON actual fue generado por IA para el audio anterior, por lo que se reemplazará automáticamente junto con la escena.
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleDismissPendingAudioReplace}
                className="px-3 py-1.5 text-xs font-medium rounded-lg text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Keyboard Shortcuts Reference Modal */}
      {showShortcutsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          onClick={() => setShowShortcutsModal(false)}
        >
          <div
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto studio-scroll rounded-2xl border border-md-outline bg-md-surface-container shadow-2xl p-4 sm:p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-md-on-surface">
                <Keyboard className="w-4 h-4 text-md-primary" />
                <span>Atajos de teclado — Escenas</span>
              </div>
              <button
                type="button"
                onClick={() => setShowShortcutsModal(false)}
                className="p-1 rounded-md text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high cursor-pointer"
                aria-label="Cerrar atajos"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-xs">
              {(
                [
                  ['Espacio', 'Reproducir o pausar'],
                  ['← / →', 'Retroceder o avanzar 1 fotograma'],
                  ['Shift + ← / →', 'Saltar 12 fotogramas (0.5 s)'],
                  ['Inicio / Fin', 'Ir al principio o final (o del bloque en bucle)'],
                  ['L', 'Alternar bucle: Sin bucle → Escena → Bloque'],
                  ['M', 'Silenciar o activar audio'],
                  ['S', 'Dividir bloque seleccionado en el cabezal'],
                  ['D', 'Duplicar bloque o marcador seleccionado'],
                  ['Supr / Retroceso', 'Eliminar bloque o marcador seleccionado'],
                  ['Ctrl/Cmd + Z / Y', 'Deshacer y rehacer cambios'],
                  ['Ctrl/Cmd + Rueda', 'Zoom horizontal en la línea de tiempo'],
                  ['?', 'Abrir o cerrar esta guía'],
                ] as const
              ).map(([keys, desc]) => (
                <React.Fragment key={keys}>
                  <kbd className="px-2 py-0.5 rounded border border-md-outline-variant bg-md-surface-lowest font-mono text-[11px] text-md-on-surface whitespace-nowrap">
                    {keys}
                  </kbd>
                  <span className="text-md-on-surface-variant self-center">{desc}</span>
                </React.Fragment>
              ))}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowShortcutsModal(false)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-md-primary text-md-on-primary hover:brightness-110 cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}

      {aiProposal && (
        <SceneAiDiffModal
          isOpen={showAiDiffModal}
          sourceLabel={aiProposal.sourceLabel}
          summary={aiProposal.result.summary}
          current={{
            viewBeats: scene.viewBeats,
            gestureBeats: scene.gestureBeats,
            accents: scene.accents,
          }}
          proposed={aiProposal.result}
          locks={scene.trackLocks ?? {}}
          validatorErrorsCount={aiProposal.report.errors.length}
          validatorWarningsCount={aiProposal.report.warnings.length}
          onApply={(selection) => handleApplyAiProposal(selection)}
          onDiscard={() => setShowAiDiffModal(false)}
        />
      )}

      <SceneSequencerPanel
        isOpen={showSequencerModal}
        onClose={() => setShowSequencerModal(false)}
        entries={sequenceStore.entries}
        activeSceneId={sequenceStore.activeSceneId}
        isExporting={Boolean(exportProgress?.active)}
        onSelectScene={handleSelectSequenceScene}
        onAddScene={handleAddSequenceScene}
        onDuplicateScene={handleDuplicateSequenceScene}
        onRenameScene={handleRenameSequenceScene}
        onMoveScene={handleMoveSequenceScene}
        onDeleteScene={handleDeleteSequenceScene}
        onExportStitched={handleExportStitchedSequence}
      />
    </div>
  );
}
